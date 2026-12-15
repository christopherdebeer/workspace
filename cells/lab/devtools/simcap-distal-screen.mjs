// A paired, virtual little-finger DIP sensitivity screen. Run with node and redirect stdout to JSON.
import {rng,norm,sub} from '../client/simcap/model.js';
import {fieldAt,index,LAYOUTS,synergy} from '../client/simcap/pose.mjs';
import {singleSession} from '../client/simcap/single.mjs';
import {worn,wearSession} from '../client/simcap/wear.mjs';
const site=LAYOUTS.A[0], age=120;
function read(pose,rig){
  const sample=fieldAt(pose,[site],rig,[0,0,0]);
  return {b:sample.field[0],clear:Math.min(...sample.fingers.map(f=>norm(sub(f.marker.centre,site))))};
}
const quantile=(a,q)=>[...a].sort((x,y)=>x-y)[Math.floor((a.length-1)*q)];
const summary=a=>({p10:quantile(a,.1),median:quantile(a,.5),p90:quantile(a,.9)});
const designs=[];
for(const segment of [1,2]) for(const shift of [-2,0,2]) for(const flip of [1,-1]){
  const signals=[],wear=[],ratios=[];
  let excluded=0;
  for(let seed=93501;seed<=93524;seed++){
    const r=rng(seed+100), s=singleSession(seed,{side:'dorsal'});
    const mounts=s.mounts.map((m,i)=>i===4?{...m,segment,slide:m.slide+shift,sign:m.sign*flip}:m);
    const fresh={...s.rig,mounts},aged={...s.rig,mounts:worn(mounts,wearSession(seed+90000),age)};
    for(let i=0;i<24;i++){
      const pose=synergy(Array.from({length:5},()=>r()*.8+.05));
      pose[index["little.dip"]]=30;
      const bent=[...pose];bent[index["little.dip"]]=50;
      const a=read(pose,fresh),b=read(pose,aged),c=read(bent,aged);
      if([a,b,c].some(f=>f.clear<.006 || f.b.some(v=>Math.abs(v)>3100))){excluded++;continue}
      const motion=norm(sub(c.b,b.b)), drift=norm(sub(b.b,a.b));
      signals.push(motion);wear.push(drift);ratios.push(motion/Math.hypot(drift,.5));
    }
  }
  designs.push({segment,shiftMm:shift,polarityMultiplier:flip,pairs:signals.length,excluded,
    signalUT:summary(signals),wearUT:summary(wear),signalOverWearAndNoise:summary(ratios)});
}
console.log(JSON.stringify({rigs:24,posesPerRig:24,minutes:age,dipDegrees:[30,50],designs},null,1));
