// Lengths in metres, field in µT. Hand frame: +x little-finger side, +y distal, +z palmar.
import {add, sub, mul, dot, norm, bits, rng, dipole, EARTH} from './model.js';
const rad = d => d*Math.PI/180;
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit = v => mul(v,1/norm(v));
const zero = () => [0,0,0];
export const scale = 100/1024; // GAMBIT board-frame µT per transmitted count
export const rigDefaults = {side:'dorsal', polarity:'mixed', coupling:0, remount:0, tilt:0,
  handRoll:0, handPitch:0, handYaw:0, baseline:28, sensorY:33, sensorZ:10, closure:1, selected:3, noise:.5, field:'cylinder', seed:17};
const roots = [[-.035,.022,0],[-.024,.058,0],[-.006,.064,0],[.012,.061,0],[.028,.052,0]];
const lengths = [[.033,.024],[.040,.024,.017],[.044,.028,.019],[.041,.025,.018],[.032,.020,.015]];
const spread = [-55,-8,-2,6,14];
const polarities = [1,1,-1,1,-1];
export const disc = {radius:.003, height:.003, br:1.4}; // Br is assumed, uniform axial magnetization.
export function hand(commands,c) {
  return commands.map((command,i)=>{
    const neighbours = i===0 ? [] : [i-1,i+1].filter(j=>j>=1 && j<=4);
    const adjacent = neighbours.length ? neighbours.reduce((s,j)=>s+commands[j],0)/neighbours.length : 0;
    const q = c.closure*(command + c.coupling*(1-command)*adjacent);
    const yaw=rad(spread[i]+(i===0?35*q:0)), lateral=[Math.cos(yaw),-Math.sin(yaw),0];
    const angles=i===0?[12+45*q,17+103*q]:[4+66*q,9+142*q,14+189*q];
    const pts=[roots[i]];
    let marker;
    for(let j=0;j<angles.length;j++){
      const a=rad(angles[j]), tangent=[Math.sin(yaw)*Math.cos(a),Math.cos(yaw)*Math.cos(a),Math.sin(a)];
      const normal=unit(cross(lateral,tangent));
      const start=pts[j], len=lengths[i][j];
      pts.push(add(start,mul(tangent,len)));
      if(j===(i===0?0:1)){
        const shift=i===c.selected?c.remount/1000:0, tilt=rad(i===c.selected?c.tilt:0);
        const centre=add(add(start,mul(tangent,len/2+shift)),mul(normal,c.side==='dorsal'?-.007:.007));
        const axis=mul(add(mul(normal,Math.cos(tilt)),mul(tangent,Math.sin(tilt))),c.polarity==='mixed'?polarities[i]:1);
        marker={centre,axis,lateral};
        const mount=c.mounts?.[i];
        if(mount){
          // Clock rotates the complete ring about the phalanx. The disc normal
          // follows the ring; tilt inclines it toward the distal tangent.
          const angle=rad(mount.clock), incline=rad(mount.tilt);
          const radial=add(mul(normal,Math.cos(angle)),mul(lateral,Math.sin(angle)));
          const transverse=sub(mul(lateral,Math.cos(angle)),mul(normal,Math.sin(angle)));
          marker={
            centre:add(add(start,mul(tangent,len/2+mount.slide/1000)),mul(radial,-mount.radius/1000)),
            axis:mul(add(mul(radial,Math.cos(incline)),mul(tangent,Math.sin(incline))),mount.sign),
            lateral:transverse
          };
        }
      }
    }
    return {pts,marker};
  });
}
// Integrate a uniformly magnetized cylinder as a volume of dipoles. Composite midpoint
// in squared radius (equal area), two-point Gauss along its height, periodic azimuth.
function quadrature(nr,na,nz) {
  const points=[];
  for(let r=0;r<nr;r++) for(let a=0;a<na;a++) for(let z=0;z<nz;z++){
    const rho=disc.radius*Math.sqrt((r+.5)/nr), phi=2*Math.PI*(a+.5)/na;
    const height=nz===2?(z===0?-1:1)*disc.height/(2*Math.sqrt(3)):disc.height*((z+.5)/nz-.5);
    points.push([rho*Math.cos(phi),rho*Math.sin(phi),height]);
  }
  return points;
}
const nodes=quadrature(5,12,2);
export const moment = disc.br*Math.PI*disc.radius**2*disc.height/(4e-7*Math.PI);
export function cylinder(marker,sensor,method='cylinder',samples=nodes){
  const {centre,axis,lateral}=marker, r=sub(sensor,centre);
  // A point sensor closer than two radii to the centre is outside our validated domain.
  if(norm(r)<2*disc.radius) throw new RangeError('Sensor within 6 mm of a magnet centre');
  if(method==='point') return dipole(centre,mul(axis,moment),sensor);
  const other=cross(axis,lateral), x=dot(r,lateral), y=dot(r,other), z=dot(r,axis);
  let bx=0,by=0,bz=0;
  for(const [sx,sy,sz] of samples){
    const dx=x-sx,dy=y-sy,dz=z-sz,d2=dx*dx+dy*dy+dz*dz;
    const weight=.1*moment/(samples.length*d2*Math.sqrt(d2)), angle=3*dz/d2;
    bx+=weight*angle*dx; by+=weight*angle*dy; bz+=weight*(angle*dz-1);
  }
  return add(add(mul(lateral,bx),mul(other,by)),mul(axis,bz));
}
export const sensorSites=c=>[[0,c.sensorY/1000,c.sensorZ/1000],[c.baseline/1000,c.sensorY/1000,c.sensorZ/1000]];
export function earthInHand(c){
  const [x,y,z]=EARTH, a=rad(c.handYaw), b=rad(c.handPitch), g=rad(c.handRoll);
  const x1=x*Math.cos(a)+y*Math.sin(a), y1=-x*Math.sin(a)+y*Math.cos(a);
  const x2=x1*Math.cos(b)-z*Math.sin(b), z2=x1*Math.sin(b)+z*Math.cos(b);
  return [x2,y1*Math.cos(g)+z2*Math.sin(g),-y1*Math.sin(g)+z2*Math.cos(g)];
}
export function plant(commands,c){
  const fingers=hand(commands,c), earth=earthInHand(c), sites=sensorSites(c);
  const fingerFields=sites.map(site=>fingers.reduce((v,f)=>add(v,cylinder(f.marker,site,c.field)),zero()));
  const minDistance=Math.min(...sites.flatMap(s=>fingers.map(f=>norm(sub(s,f.marker.centre)))));
  return {fingers,sites,minDistance,fingerFields,ambient:earth,field: fingerFields.map(v=>add(v,earth))};
}
function gaussian(random){return Math.sqrt(-2*Math.log(Math.max(1e-12,random())))*Math.cos(2*Math.PI*random());}
export function measure(field,noise,random){
  return field.map(v=>{
    const counts=v.map(x=>Math.round((x+noise*gaussian(random))/scale));
    return {uT:counts.map(n=>scale*Math.max(-32768,Math.min(32767,n))),rail:counts.some(n=>n<=-32768||n>=32767)};
  });
}
export function encode(readings,mode){
  const [a,b]=readings.map(r=>r.uT);
  if(mode==='AB') return [...a,...b];
  if(mode==='diff') return sub(a,b);
  return a.slice();
}
const modes=['A','diff','AB'];
const anchorMasks=[0,1,2,4,8,16];
export function calibrate(c,seed=c.seed){
  const random=rng(seed), n=16;
  const clipped=[false,false];
  const records=anchorMasks.map(mask=>{
    const field=plant(bits(mask),c).field, sums=[zero(),zero()];
    for(let i=0;i<n;i++){
      const sample=measure(field,c.noise,random);
      sample.forEach((v,j)=>{clipped[j] ||= v.rail});
      sample.forEach((v,j)=>{sums[j]=add(sums[j],v.uT)});
    }
    return sums.map(v=>({uT:mul(v,1/n)}));
  });
  return Object.fromEntries(modes.map(mode=>{
    if(clipped[0] || (mode!=='A' && clipped[1])) return [mode,null];
    const bank=records.map(r=>encode(r,mode)), base=bank[0];
    return [mode,Array.from({length:32},(_,mask)=>bits(mask).reduce((v,on,i)=>on?add(v,sub(bank[i+1],base)):v,base.slice()))];
  }));
}
export function closest(value,templates){
  const sorted=templates.map((t,mask)=>({mask,distance:norm(sub(value,t))})).sort((a,b)=>a.distance-b.distance);
  return sorted.slice(0,2);
}
export function rezero(bank, fresh){
  return Object.fromEntries(modes.map(m=>[m,bank[m] && fresh[m] ? bank[m].map(v=>add(v,sub(fresh[m][0],bank[m][0]))) : null]));
}
export function openReference(c,seed){
  const field=plant(bits(0),c).field, random=rng(seed), sums=[zero(),zero()], clipped=[false,false];
  for(let i=0;i<16;i++) measure(field,c.noise,random).forEach((s,j)=>{
    clipped[j] ||= s.rail;
    sums[j]=add(sums[j],s.uT);
  });
  const obs=sums.map(v=>({uT:mul(v,1/16)}));
  return Object.fromEntries(modes.map(m=>[m,clipped[0] || (m!=='A' && clipped[1]) ? null : [encode(obs,m)]]));
}
export function sweep(c,bank,seed=c.seed+1009){
  const random=rng(seed), rows=Object.fromEntries(modes.map(m=>[m,{correct:0,n:0,rails:0,
    fingerCorrect:[0,0,0,0,0],confusion:Array.from({length:32},()=>Array(32).fill(0))}]));
  for(let mask=0;mask<32;mask++){
    const field=plant(bits(mask),c).field;
    for(let i=0;i<16;i++){
      const readings=measure(field,c.noise,random);
      for(const m of modes){
        if(!bank[m])continue;
        const row=rows[m], p=closest(encode(readings,m),bank[m])[0].mask;
        row.n++; row.correct+=Number(p===mask);row.confusion[mask][p]++;
        row.rails+=Number((m==='A'?[readings[0]]:readings).some(r=>r.rail));
        bits(p^mask).forEach((bit,k)=>{row.fingerCorrect[k]+=1-bit});
      }
    }
  }
  return rows;
}
