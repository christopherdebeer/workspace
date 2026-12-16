// Lower-order research plant. Generalized displacement is [mm, radians * lever(mm)].
import {add,sub,mul,norm,dot} from '../client/simcap/model.js';
import {handPose,JOINTS,LAYOUTS} from '../client/simcap/pose.mjs';
import {cylinder,moment} from '../client/simcap/physics.mjs';
import {rotation,apply} from '../client/simcap/imu.mjs';
import {solveLinear} from '../client/simcap/estimate.mjs';

export const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=v=>mul(v,1/norm(v));
export const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
export const gauss=r=>Math.sqrt(-2*Math.log(Math.max(r(),1e-12)))*Math.cos(2*Math.PI*r());
export const tr=M=>M[0].map((_,j)=>M.map(row=>row[j]));
export const product=(A,B)=>tr(tr(B).map(v=>apply(A,v)));
const rad=Math.PI/180, lever=16;
const zeros=n=>Array(n).fill(0);
const modes=[1,.88,1.35,.7,.68,.6];
// A pair of opposed sidewalls at two stations, heel stop, and two vertical supports.
// Each signed wall pair has a dead zone. Its force and moment follow from its contact point.
const constraints=[
  [[0,-12,0],[1,0,0]],[[0,12,0],[1,0,0]],[[0,-12,-4],[0,1,0]],
  [[-10,-6,0],[0,0,1]],[[10,8,0],[0,0,1]],[[0,12,0],[0,0,1]]
].map(([pos,n])=>[...n,...mul(cross(pos,n),1/lever)]);
export const newSeat=()=>({x:zeros(6),skin:zeros(6)});
export function advanceSeat(state,design,fit,load,dt,substeps=12){
  const {x,skin}=state,h=dt/substeps;
  for(let tick=0;tick<substeps;tick++){
    const force=load.slice();
    for(let j=0;j<6;j++){
      const k=.36*fit.stiff*modes[j], limit=.22*fit.friction*fit.preload;
      const elastic=clamp(k*(x[j]-skin[j]),-limit,limit);
      skin[j]=x[j]-elastic/k;
      force[j]-=elastic+.12*fit.stiff*modes[j]*x[j];
    }
    if(design==='saddle')for(const row of constraints){
      const gap=fit.gap, u=dot(row,x), penetration=u-clamp(u,-gap,gap);
      const normal=1.45*fit.stiff*penetration;
      for(let j=0;j<6;j++)force[j]-=row[j]*normal;
    }
    for(let j=0;j<6;j++)x[j]+=h*force[j]/(.18*fit.damping);
  }
}
export function placement(state,home,size){
  const z=add(state.x,home), d=z.slice(0,3), angles=z.slice(3).map(x=>x/(lever*rad));
  return {site:add(mul(LAYOUTS.A[0],size),mul(d,.001)),relative:rotation(angles[2],angles[1],angles[0]),d,angles};
}
export function sampleHand(q,rig,family,markers){
  const mounts=markers.map((m,i)=>{
    const sign=family==='hybrid'?[1,1,-1,-1,-1][i]:[1,1,-1,1,-1][i];
    if(i!==4)return {...m,sign};
    const halfLength=7.5*rig.size*rig.length[i];
    return {...m,sign,segment:2,slide:clamp(m.slide+2,-halfLength+3,halfLength-3)};
  });
  const bones=handPose(q,{...rig.config,mounts});
  return bones.map((f,i)=>{
    const base=f.pts[0], factor=rig.size*rig.length[i];
    const pts=f.pts.map(p=>add(mul(base,rig.size),mul(sub(p,base),factor)));
    const j=f.ringSegment,m=mounts[i],t=unit(sub(pts[j+1],pts[j]));
    const mid=mul(add(f.pts[j],f.pts[j+1]),.5),newMid=mul(add(pts[j],pts[j+1]),.5);
    const centre=add(newMid,sub(f.marker.centre,mid));
    const transverse=unit(sub(f.marker.lateral,mul(t,dot(f.marker.lateral,t))));
    const angle=m.tilt*rad;
    const axis=add(mul(t,Math.cos(angle)),mul(cross(transverse,t),Math.sin(angle)));
    return {pts,marker:{...f.marker,centre},mid:add(newMid,mul(t,m.slide*.001)),axis,
      transverse,across:cross(axis,transverse),mount:m};
  });
}
export const tips=f=>f.flatMap(x=>mul(x.pts.at(-1),1000));
const annuli=new Map();
function annulus(radius){
  if(annuli.has(radius))return annuli.get(radius);
  const ri=(radius-1)*.001,ro=(radius+1)*.001,height=.003**3/(ro*ro-ri*ri),p=[];
  for(let i=0;i<3;i++)for(let k=0;k<24;k++)for(const s of [-1,1]){
    const a=(k+.5)*Math.PI/12,r=Math.sqrt(ri*ri+(ro*ro-ri*ri)*(i+.5)/3);
    p.push([r*Math.cos(a),r*Math.sin(a),s*height/(2*Math.sqrt(3))]);
  }
  annuli.set(radius,p);return p;
}
function axial(f,site){
  const R=sub(site,f.mid),x=dot(R,f.transverse),y=dot(R,f.across),z=dot(R,f.axis);
  if(norm(R)<f.mount.radius*.001+.008)throw Error('annulus clearance');
  const nodes=annulus(f.mount.radius),w=.1*f.mount.sign*moment/nodes.length;
  let bx=0,by=0,bz=0;
  for(const [px,py,pz] of nodes){
    const dx=x-px,dy=y-py,dz=z-pz,sq=dx*dx+dy*dy+dz*dz;
    const c=w/(sq*Math.sqrt(sq)),a=3*dz/sq;
    bx+=c*a*dx;by+=c*a*dy;bz+=c*(a*dz-1);
  }
  return add(add(mul(f.transverse,bx),mul(f.across,by)),mul(f.axis,bz));
}
export function boardField(fingers,family,seat,ambient,sensor){
  const b=fingers.reduce((sum,f,i)=>add(sum,family==='hybrid'&&i>0?axial(f,seat.site):cylinder(f.marker,seat.site)),ambient);
  return apply(seat.relative,b).map((v,j)=>v*sensor.gain[j]+sensor.offset[j]);
}
// Quasi-static fixture equilibrium, with angular preference and compliant fingertip contacts.
// The flat support is one common palm-facing plane. The form has paired stops per tip axis.
export function settlePose(free,rig,targets,fixture,contact){
  if(fixture==='free')return free.slice();
  const geometry=q=>tips(sampleHand(q,rig,'dorsal',rig.mounts));
  const plane=Math.max(...targets.filter((_,j)=>j%3===2)) - contact.preload;
  const residual=xyz=>xyz.map((v,j)=>{
    if(fixture==='flat')return j%3===2?Math.max(0,v-plane-contact.offset[2]):0;
    const e=v-targets[j]-contact.offset[j%3]-contact.pad[j];
    return e-clamp(e,-contact.gap,contact.gap);
  });
  const cost=(q,e)=>dot(sub(q,free),sub(q,free))+contact.weight*dot(e,e);
  let q=free.slice();
  for(let k=0;k<7;k++){
    const e=residual(geometry(q)),err=cost(q,e);
    const cols=q.map((_,j)=>{const p=q.slice();p[j]+=.07;return mul(sub(residual(geometry(p)),e),1/.07)});
    const A=cols.map((c,i)=>cols.map((v,j)=>(i===j?1.01:0)+contact.weight*dot(c,v)));
    const move=solveLinear(A,cols.map((v,j)=>free[j]-q[j]-contact.weight*dot(v,e)));
    if(!move||norm(move)<.008)break;
    let better=false;
    for(const step of [1,.5,.25,.125]){
      const test=q.map((v,j)=>clamp(v+step*move[j],JOINTS[j].min,JOINTS[j].max));
      if(cost(test,residual(geometry(test)))<err){q=test;better=true;break}
    }
    if(!better)break;
  }
  return q;
}
