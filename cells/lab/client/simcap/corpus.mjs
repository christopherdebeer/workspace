// All channels are in hand-frame µT. Exposure is a causal boxcar, sampled before ADC.
import {scenario,stateAt,durationTicks} from './timeline.mjs';
import {plant,measure} from './physics.mjs';
import {rng,bits} from './model.js';
export const splits={train:Array.from({length:24},(_,i)=>1101+i),validation:Array.from({length:8},(_,i)=>2101+i),test:Array.from({length:12},(_,i)=>3101+i)};
export function subject(seed){
  const s=scenario(seed),r=rng(seed+4500),sym=()=>2*r()-1;
  s.rig={...s.rig,selected:Math.floor(5*r()),remount:4*sym(),tilt:24*sym(),sensorZ:10+2*sym()};
  s.endpoints=s.order.map(mask=>bits(mask).map(x=>x?1-.10*r():.06*r()));
  s.gradient=350*sym(); // µT/m, world-frame symmetric, trace-free diag(g,-g,0)
  s.gain=Array.from({length:2},()=>Array.from({length:3},()=>1+.025*sym()));
  s.bias=Array.from({length:2},()=>Array.from({length:3},()=>4*sym()));
  return s;
}
export function analog(s,tick,rich){
  const {rig,truth}=stateAt(s,tick),{segment}=truth;
  let flex=truth.flex;
  if(rich){
    const start=segment?s.endpoints[segment-1]:[0,0,0,0,0],end=s.endpoints[segment],age=tick%120;
    flex=end.map((v,i)=>{const u=Math.max(0,Math.min(1,(age-s.delay[i])/s.travel[i]));return start[i]+(v-start[i])*u*u*(3-2*u)});
  }
  const field=plant(flex,rig).field;
  if(!rich)return field;
  const [a,b,g]=[rig.handYaw,rig.handPitch,rig.handRoll].map(v=>v*Math.PI/180);
  const ca=Math.cos(a),sa=Math.sin(a),cb=Math.cos(b),sb=Math.sin(b),cg=Math.cos(g),sg=Math.sin(g);
  // First two rows of Rz Ry Rx. For the baseline along hand X, return R^T G R baseline.
  const x=[ca*cb,ca*sb*sg-sa*cg,ca*sb*cg+sa*sg],y=[sa*cb,sa*sb*sg+ca*cg,sa*sb*cg-ca*sg];
  return field.map((v,i)=>v.map((u,k)=>s.gain[i][k]*(u+i*s.gradient*rig.baseline/1000*(x[k]*x[0]-y[k]*y[0]))+s.bias[i][k]));
}
export function exposure(s,tick,n){
  const sum=[[0,0,0],[0,0,0]];
  for(let j=0;j<n;j++){
    const field=analog(s,tick-3+(j+.5)*3/n,true);
    for(let i=0;i<2;i++)for(let k=0;k<3;k++)sum[i][k]+=field[i][k]/n;
  }
  return sum;
}
export function sessionRows(seed,rich=true,n=4,mounts=null){
  const s=subject(seed),rows=[];
  if(mounts)s.rig.mounts=mounts;
  for(let tick=3;tick<durationTicks;tick+=4){
    const {truth}=stateAt(s,tick), field=rich?exposure(s,tick,n):analog(s,tick,false);
    const obs=measure(field,s.rig.noise,rng((Math.imul(seed,16777619)^tick)>>>0));
    // Training holds must have been settled for the full exposure, including onset for unchanged digits.
    const settled=tick%120>=3+Math.max(...s.travel.map((v,i)=>v+s.delay[i]));
    rows.push([seed,tick,...obs.flatMap(r=>r.uT),+obs.some(r=>r.rail),truth.target,+settled]);
  }
  return rows;
}
export const header='seed,tick,ax_uT,ay_uT,az_uT,bx_uT,by_uT,bz_uT,rail,chord,settled';
