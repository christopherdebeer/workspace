// SIMCAP first-principles sandbox. SI geometry, dipole moments in A m², fields in µT.
export const NAMES=['Thumb','Index','Middle','Ring','Little'];
// Written out for plain triples, which nearly all are: the same sums in the same order, to the last bit, several times faster (2026-12-26)
const triple=a=>a.length===3&&Array.isArray(a);
export const add=(a,b)=>triple(a)?[a[0]+b[0],a[1]+b[1],a[2]+b[2]]:a.map((x,i)=>x+b[i]);
export const sub=(a,b)=>triple(a)?[a[0]-b[0],a[1]-b[1],a[2]-b[2]]:a.map((x,i)=>x-b[i]);
export const mul=(a,s)=>triple(a)?[a[0]*s,a[1]*s,a[2]*s]:a.map(x=>x*s);
export const dot=(a,b)=>triple(a)?0+a[0]*b[0]+a[1]*b[1]+a[2]*b[2]:a.reduce((s,x,i)=>s+x*b[i],0);
export const norm=a=>triple(a)?Math.hypot(a[0],a[1],a[2]):Math.hypot(...a);
const rad=d=>d*Math.PI/180;
export const rng=seed=>{let s=seed>>>0;return()=>{s=(s+0x6d2b79f5)>>>0;let t=s;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296}};
const gaussian=r=>Math.sqrt(-2*Math.log(Math.max(1e-12,r())))*Math.cos(2*Math.PI*r());
export const bits=m=>NAMES.map((_,i)=>(m>>i)&1);
export const label=m=>bits(m).map(x=>x?'F':'E').join('');
const base=[[-.037,.012,0],[-.024,.058,0],[-.007,.064,0],[.011,.061,0],[.027,.052,0]];
const lengths=[[.032,.025,.018],[.038,.023,.017],[.043,.027,.019],[.040,.025,.018],[.031,.019,.015]];
export const sensors=[[0,0,0],[.028,0,0]];
export const EARTH=[20, -8, -44];
export function rig(mask,shift=0, moment=.08){
 return base.map((b,i)=>{
  const flex=(mask>>i)&1, a=i===0?rad(-49):rad((i-2.3)*5);
  let p=[...b], pts=[p], axis=[Math.sin(a),Math.cos(a),0], magnet;
  for(let j=0;j<3;j++){
   const ang=rad(flex?[48,108,153][j]:[5,9,13][j]);
   axis=[Math.sin(a)*Math.cos(ang),Math.cos(a)*Math.cos(ang),Math.sin(ang)];
   p=add(p,mul(axis,lengths[i][j]));pts.push(p);
   if(j===1)magnet={p:add(add(p,[0,0,.006]),mul(axis,shift)),m:mul(axis,moment)};
  }
  return {pts,magnet};
 });
}
export function dipole(p,m,s){
 const r=sub(s,p),d=norm(r);if(d<1e-5)throw Error('coincident dipole');
 const u=mul(r,1/d);
 return mul(sub(mul(u,3*dot(m,u)),m),.1/(d*d*d));
}
export function magnetic(mask,shift=0,moment=.08){
 const hand=rig(mask,shift,moment);
 return sensors.map(s=>hand.map(f=>dipole(f.magnet.p,f.magnet.m,s)).reduce(add,[0,0,0]));
}
// world -> hand: R = Rz(yaw) Ry(pitch), inverse R^T
export function earth(yaw,pitch){
 const a=rad(yaw),b=rad(pitch),[x,y,z]=EARTH;
 const X=x*Math.cos(a)+y*Math.sin(a),Y=-x*Math.sin(a)+y*Math.cos(a);
 return [X*Math.cos(b)-z*Math.sin(b),Y,X*Math.sin(b)+z*Math.cos(b)];
}
export const defaults={yaw:0,pitch:0,noise:.5,drift:5,attitude:5,gradient:2,shift:0,moment:.08,range:1300,seed:17};
const clip=(v,r)=>v.map(x=>Math.max(-r,Math.min(r,x)));
export function observe(mask,c,r=rng(c.seed)){
 const fields=magnetic(mask,c.shift/1000,c.moment), e=earth(c.yaw,c.pitch);
 const common=[c.drift,-c.drift*.7,c.drift*.4], biases=[[0,0,0],[1,-1,2]];
 const raw=fields.map((f,i)=>clip(add(add(add(add(f,e),common),biases[i]),[c.gradient*i,0,-c.gradient*i]).map(x=>x+c.noise*gaussian(r)),c.range));
 const estimate=earth(c.yaw+c.attitude,c.pitch-c.attitude*.6);
 return {fields,e,raw,estimate,saturated:raw.some(a=>a.some(x=>Math.abs(x)>=c.range))};
}
export const features=(o,mode)=>mode==='differential'?sub(sub(o.raw[0],o.raw[1]),[-1,1,-2]):mode==='attitude'?sub(o.raw[0],o.estimate):o.raw[0];
export function templates(mode,c){
 const base={...c,yaw:0,pitch:0,noise:0,drift:0,attitude:0,gradient:0,shift:0};
 return Array.from({length:32},(_,mask)=>features(observe(mask,base),mode));
}
export function infer(f,t){
 const d=t.map((v,i)=>({i,d:norm(sub(v,f))})).sort((a,b)=>a.d-b.d);
 return {mask:d[0].i,error:d[0].d,margin:d[1].d-d[0].d,second:d[1].i};
}
export function benchmark(c){
 const modes=['fixed','attitude','differential'], t=modes.map(m=>templates(m,c));
 const rows=modes.map(m=>({mode:m,correct:0,fingers:0,total:0,saturated:0,confusion:Array.from({length:32},()=>Array(32).fill(0))}));
 const r=rng(c.seed+998);
 for(let j=0;j<24;j++){
  const yaw=(r()*2-1)*180,pitch=(r()*2-1)*75;
  for(let k=0;k<32;k++){
   const env={...c,yaw,pitch,drift:c.drift*(r()*2-1),gradient:c.gradient*(r()*2-1),attitude:c.attitude*(r()*2-1),shift:c.shift*(r()*2-1)};
   const o=observe(k,env,r);
   rows.forEach((row,i)=>{const p=infer(features(o,row.mode),t[i]).mask;row.total++;row.correct+=+(p===k);row.fingers+=bits(p^k).filter(x=>!x).length;row.saturated+=+o.saturated;row.confusion[k][p]++});
  }
 }
 return rows.map((row,i)=>{let closest=[0,1,Infinity];for(let a=0;a<32;a++)for(let b=a+1;b<32;b++){let d=norm(sub(t[i][a],t[i][b]));if(d<closest[2])closest=[a,b,d]}return {...row,closest}});
}
export function selfTest(){
 const d=dipole([0,0,0],[0,0,.08],[0,0,.1]);if(Math.abs(d[2]-16)>1e-8)throw Error('dipole axial units');
 if(Math.abs(norm(earth(37,51))-norm(EARTH))>1e-9)throw Error('rotation changes field norm');
 for(const m of ['fixed','attitude','differential']){
 const c={...defaults,noise:0,drift:0,attitude:0,gradient:0};const t=templates(m,c);
 for(let k=0;k<32;k++)if(infer(features(observe(k,c),m),t).mask!==k)throw Error('ideal template mismatch '+m+' '+k);
 }
 return true;
}
