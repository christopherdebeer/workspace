// SIMCAP equal-volume single-package co-design. Node devtools/simcap-minimal-codesign.mjs > result.json
import {add,sub,mul,dot,norm,rng,dipole} from '../client/simcap/model.js';
import {rigDefaults,cylinder,moment} from '../client/simcap/physics.mjs';
import {handPose,synergy,JOINTS} from '../client/simcap/pose.mjs';
const A=[0,.033,.010],rad=d=>d*Math.PI/180,clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],unit=a=>mul(a,1/Math.max(norm(a),1e-14));
const rotate=(v,k,a)=>add(add(mul(v,Math.cos(a)),mul(cross(k,v),Math.sin(a))),mul(k,dot(k,v)*(1-Math.cos(a))));
const designs=[
 {id:'radial-dorsal',kind:'radial',side:0},{id:'radial-palmar',kind:'radial',side:180},
 {id:'axial-pair',kind:'pair',side:0},{id:'axial-six',kind:'six',side:0},{id:'annulus',kind:'annulus',side:0},
 {id:'thumb-radial',kind:'hybrid',side:0},{id:'thumb-index-radial',kind:'hybrid2',side:0}];
const arms={loose:{translation:2,rotation:5,clock:15,slide:2,tilt:5,radius:.5},package:{translation:.5,rotation:1,clock:15,slide:2,tilt:5,radius:.5},rings:{translation:2,rotation:5,clock:3,slide:.5,tilt:1,radius:.15},both:{translation:.5,rotation:1,clock:3,slide:.5,tilt:1,radius:.15}};
const mixed=[1,1,-1,1,-1],to5=q=>[q[0],q[1],q[2],q[2],q[2]];
// Uniform volume integration in ring coordinates. Total volume per marker = 27*pi mm³,
// equal remanence and dipole moment to the original 6x3 mm disc. Annulus centred on phalanx.
function nodes(kind,radius,phase=0,na=24,nr=3){
 if(kind==='annulus'){
  const ri=radius-.001,ro=radius+.001,h=.003*.003*.003/(ro*ro-ri*ri);
  return Array.from({length:na*nr*2},(_,j)=>{const z=j%2,k=Math.floor(j/2),a=2*Math.PI*(k%na+.5)/na+phase,r=Math.sqrt(ri*ri+(ro*ro-ri*ri)*(Math.floor(k/na)+.5)/nr);return [r*Math.cos(a),r*Math.sin(a),(z?1:-1)*h/(2*Math.sqrt(3))]});
 }
 const n=kind==='pair'?2:6,R=.003/Math.sqrt(n);
 return Array.from({length:n*3*8*2},(_,j)=>{const z=j%2,k=Math.floor(j/2),a=2*Math.PI*(k%8+.5)/8,b=2*Math.PI*Math.floor(k/24)/n+phase,r=R*Math.sqrt((Math.floor(k/8)%3+.5)/3);return [radius*Math.cos(b)+r*Math.cos(a+b),radius*Math.sin(b)+r*Math.sin(a+b),(z?1:-1)*.003/(2*Math.sqrt(3))]});
}
function markerField(f,m,kind,site,sign){
 if(kind==='radial')return cylinder(f.marker,site);
 const j=f.ringSegment,t=unit(sub(f.pts[j+1],f.pts[j])),center=add(mul(add(f.pts[j],f.pts[j+1]),.5),mul(t,m.slide/1000));
 // stable frame from tangent, not marker; clock rotates an entire assembly. Tilt is a rigid ring tilt.
 const axis0=unit(sub(f.marker.lateral,mul(t,dot(t,f.marker.lateral)))),axis=rotate(t,axis0,rad(m.tilt));
 const a=axis0,b=cross(axis,a),p=nodes(kind,m.radius/1000,0);
 // centre-based enclosing-sphere rejection, conservative for all axial ring shapes.
 if(norm(sub(site,center))<m.radius/1000+.008)throw new RangeError('axial clearance');
 const R=sub(site,center),X=dot(R,a),Y=dot(R,b),Z=dot(R,axis),w=.1*sign*moment/p.length;let bx=0,by=0,bz=0;
 for(const [x,y,z] of p){const dx=X-x,dy=Y-y,dz=Z-z,d2=dx*dx+dy*dy+dz*dz,c=w/(d2*Math.sqrt(d2)),k=3*dz/d2;bx+=c*k*dx;by+=c*k*dy;bz+=c*(k*dz-1);}return add(add(mul(a,bx),mul(b,by)),mul(axis,bz));
}
function field(pose,mounts,design,site){
 const f=handPose(pose,{...rigDefaults,anatomy:'v2',mounts});
 return f.reduce((B,x,i)=>{let kind=design.kind;if(kind==='hybrid')kind=i===0?'radial':'annulus';if(kind==='hybrid2')kind=i<2?'radial':'annulus';return add(B,markerField(x,mounts[i],kind,site,mixed[i]));},[0,0,0]);
}
function solve(J,y){
 const a=Array.from({length:3},(_,i)=>[...Array.from({length:3},(_,j)=>J.reduce((s,r)=>s+r[i]*r[j],0)+(i===j?25:0)),J.reduce((s,r,k)=>s+r[i]*y[k],0)]);
 for(let j=0;j<3;j++){let k=j;for(let i=j+1;i<3;i++)if(Math.abs(a[i][j])>Math.abs(a[k][j]))k=i;[a[j],a[k]]=[a[k],a[j]];const d=a[j][j];for(let l=j;l<4;l++)a[j][l]/=d;for(let i=0;i<3;i++)if(i!==j){const f=a[i][j];for(let l=j;l<4;l++)a[i][l]-=f*a[j][l];}}return a.map(x=>x[3]);
}
function sample(seed,design){
 const r=rng(seed),u=()=>2*r()-1,g=()=>Math.sqrt(-2*Math.log(Math.max(1e-12,r())))*Math.cos(2*Math.PI*r());
 const q=Array.from({length:3},()=>.18+.64*r()),dq=Array.from({length:3},()=>.08*u()),goal=add(q,dq),p0=synergy(to5(q)),p1=synergy(to5(goal));
 const mounts=mixed.map((sign,i)=>({clock:design.side+15*u(),slide:1.5*u()+(i===4?2:0),radius:7+.7*u(),tilt:8*u(),sign:sign*(design.side===180?-1:1),segment:i===4?2:1}));
 const digit=Math.floor(r()*5),slip=Array.from({length:4},u),dir=unit([g(),g(),g()]),axis=unit([g(),g(),g()]),amb=mul(unit([g(),g(),g()]),50),noise=[g()*.5,g()*.5,g()*.5];
 const natural=p1.slice(); // independent MCP/PIP disagreement, abduction and zero-mean M/R/L deviations
 const off=[u(),u(),u()],mean=off.reduce((a,b)=>a+b,0)/3;
 for(let i=0;i<4;i++){const j=3+4*i,d=8*u(),z=i===0?0:.12*(off[i-1]-mean);natural[j]+=d+66*z;natural[j+1]-=d;natural[j+1]+=76*z;natural[j+2]+=47*z;natural[j+3]+=5*u();}
 // Scale departures uniformly to remain inside the authored joint limits, preserving mean flexion.
 let k=1;for(let j=0;j<natural.length;j++){const d=natural[j]-p1[j];if(d>0)k=Math.min(k,(JOINTS[j].max-p1[j])/d);else if(d<0)k=Math.min(k,(JOINTS[j].min-p1[j])/d);}for(let j=0;j<natural.length;j++)natural[j]=p1[j]+k*(natural[j]-p1[j]);
 const baseline=field(p0,mounts,design,A),target=field(p1,mounts,design,A);
 const cols=q.map((_,j)=>{const x=q.slice(),y=q.slice();x[j]+=.001;y[j]-=.001;return mul(sub(field(synergy(to5(x)),mounts,design,A),field(synergy(to5(y)),mounts,design,A)),500)});
 const J=[0,1,2].map(k=>cols.map(v=>v[k])),data={signal:norm(sub(target,baseline))};
 const clock=mounts.map((m,i)=>i===digit?{...m,clock:m.clock+15}:m);
 data.clockUT=norm(sub(field(p1,clock,design,A),target));
 const quant=x=>Math.round(x/(100/1024))*(100/1024),b0=add(baseline,amb).map(quant);
 function err(B){if(B.some(x=>Math.abs(x)>=3199))throw new RangeError('rail');const y=sub(B.map((x,k)=>quant(x+noise[k])),b0),d=solve(J,y);return q.map((x,j)=>Math.abs(clamp(x+d[j],0,1)-goal[j]));}
 data.quiet=err(add(target,amb));data.natural=err(add(field(natural,mounts,design,A),amb));
 for(const [name,a] of Object.entries(arms)){
  const mm=mounts.map((m,i)=>i===digit?{...m,clock:m.clock+a.clock*slip[0],slide:clamp(m.slide+a.slide*slip[1],-4.5,4.5),tilt:m.tilt+a.tilt*slip[2],radius:m.radius+a.radius*slip[3]}:m);
  const site=add(A,mul(dir,a.translation/1000));
  data[name]=err(rotate(add(field(p1,mm,design,site),amb),axis,-rad(a.rotation)));
  data[name+'Natural']=err(rotate(add(field(natural,mm,design,site),amb),axis,-rad(a.rotation)));
 }
 return data;
}
const qt=(a,q)=>a.slice().sort((x,y)=>x-y)[Math.floor(q*(a.length-1))]??null;
function summary(rows){
 const good=rows.filter(x=>x.data),keys=['quiet','natural',...Object.keys(arms).flatMap(k=>[k,k+'Natural'])];
 return {valid:good.length,total:rows.length,signalMedian:qt(good.map(x=>x.data.signal),.5),clockMedian:qt(good.map(x=>x.data.clockUT),.5),metrics:Object.fromEntries(keys.map(k=>{const a=good.flatMap(x=>x.data[k]);return [k,{median:qt(a,.5),p90:qt(a,.9),mean:a.reduce((s,x)=>s+x,0)/Math.max(1,a.length)}]}))};
}
function run(){
 // Numerical symmetry check under pure clock rotation, zero tilt; equal total volume is analytic.
 const f=handPose(synergy([.4,.4,.4,.4,.4]),{...rigDefaults,anatomy:'v2'})[2],m={clock:0,slide:0,radius:7,tilt:0};
 const f2={...f,marker:{...f.marker,lateral:rotate(f.marker.lateral,unit(sub(f.pts[f.ringSegment+1],f.pts[f.ringSegment])),rad(37))}};
 const symmetry=norm(sub(markerField(f,m,'annulus',A,1),markerField(f2,{...m,clock:37},'annulus',A,1)));
 const groups={};for(const d of designs){groups[d.id]={};for(const [split,start,n] of [['screen',150001,40],['test',151001,80]]){
 const rows=Array.from({length:n},(_,i)=>{try{return {seed:start+i,data:sample(start+i,d)}}catch(e){if(!(e instanceof RangeError))throw e;return {seed:start+i,invalid:e.message}}});
 groups[d.id][split]={rows,summary:summary(rows)};
 }}
 const selected=designs.map(d=>d.id).filter(k=>groups[k].screen.summary.valid===40).sort((a,b)=>groups[a].screen.summary.metrics.bothNatural.p90-groups[b].screen.summary.metrics.bothNatural.p90)[0];
 return {protocol:{designs,arms,screen:[150001,40],test:[151001,80],site:A,volumeMm3:27*Math.PI,noiseUT:.5,stepMax:.08,ridge:25,placement:'little distal +2 mm; thumb proximal; others middle',selection:'lowest screen bothNatural p90 among fully valid designs'},symmetry,selected,groups};
}
console.log(JSON.stringify(run()));
