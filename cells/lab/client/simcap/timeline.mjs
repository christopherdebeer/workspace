import {bits,rng} from './model.js';
import {rigDefaults,plant,measure,calibrate,encode,closest} from './physics.mjs';
// Integer ticks support arbitrary access; rendering never advances the simulator.
export const clockHz=120;
export const durationTicks=32*clockHz;
export function scenario(seed){
  const random=rng(seed),order=Array.from({length:32},(_,i)=>i);
  for(let i=31;i>0;i--){const j=Math.floor(random()*(i+1));[order[i],order[j]]=[order[j],order[i]]}
  return {seed,order,delay:Array.from({length:5},()=>Math.floor(12*random())),
    travel:Array.from({length:5},()=>24+Math.floor(24*random())),phase:6.28*random(),
    rig:{...rigDefaults,coupling:.15*random(),sensorY:30+6*random(),closure:.94+.12*random()}};
}
export function frameAt(s,tick){
  if(!Number.isInteger(tick)||tick<0||tick>=durationTicks)throw RangeError('Invalid simulation tick');
  const {truth,rig}=stateAt(s,tick);
  const flex=truth.flex;
  const field=plant(flex,rig).field;
  const readings=measure(field,rig.noise,rng((Math.imul(s.seed,16777619)^tick)>>>0));
  return {truth,observation:{tick,readings}};
}
export function evaluate(frames,bank,hz,mode){
  if(!Number.isInteger(clockHz/hz)||hz<=0)throw RangeError('Rate must divide 120');
  let settled=0,correct=0,transition=0,other=0,previous=null,streak=0;
  const delays=[],seen=new Set(),settleTicks=new Map();
  for(const {truth,observation} of frames){
    if(!truth.moving&&!settleTicks.has(truth.segment))settleTicks.set(truth.segment,truth.tick);
    if(observation.tick%(clockHz/hz))continue;
    const guess=closest(encode(observation.readings,mode),bank[mode])[0].mask;
    streak=guess===previous?streak+1:1;previous=guess;
    if(truth.moving){transition++;if(truth.segment&&guess!==truth.target&&guess!==frames[(truth.segment-1)*clockHz].truth.target)other++;continue}
    settled++;correct+=Number(guess===truth.target);
    if(guess===truth.target&&streak>=2&&!seen.has(truth.segment)){
      seen.add(truth.segment);delays.push((truth.tick-settleTicks.get(truth.segment))*1000/clockHz);
    }
  }
  return {hz,mode,settled,correct,transition,other,confirmed:seen.size,delays};
}
export function run(seed){
  const s=scenario(seed),bank=calibrate(s.rig,seed+1000);
  const frames=Array.from({length:durationTicks},(_,tick)=>frameAt(s,tick));
  return [10,30,60,120].flatMap(hz=>['A','diff','AB'].map(mode=>evaluate(frames,bank,hz,mode)));
}

export function stateAt(s,tick){
  if(!Number.isFinite(tick)||tick<0||tick>=durationTicks)throw RangeError("Invalid simulation time");
  const segment=Math.floor(tick/clockHz),age=tick%clockHz,target=s.order[segment],prev=segment?s.order[segment-1]:0;
  const start=bits(prev),end=bits(target);
  const flex=end.map((b,i)=>{const u=Math.max(0,Math.min(1,(age-s.delay[i])/s.travel[i]));return start[i]+(b-start[i])*u*u*(3-2*u)});
  const moving=end.some((b,i)=>b!==start[i]&&age<s.delay[i]+s.travel[i]);
  const t=tick/clockHz,angle=s.phase;
  const rig={...s.rig,handRoll:50*Math.sin(1.9*t+angle),handPitch:28*Math.sin(1.3*t-angle),handYaw:72*Math.sin(.83*t+angle)};
  return {truth:{target,segment,tick,flex,moving},rig};
}
