// SIMCAP continuous sessions: smooth joint and wrist motion with every joint's truth, and what the sensors read.
// Deterministic per seed. For training and testing estimators; nothing here is fitted to a wearer.
import {rng} from './model.js';
import {rigDefaults, measure, earthInHand} from './physics.mjs';
import {JOINTS, LAYOUTS, randomPose, fieldAt, clearance} from './pose.mjs';

/** a session's fixed conditions: ring mounts (each ring's clock, tilt, slide, radius about its phalanx), per-sensor
 *  residual offset (µT) and gain left after calibration, and the wrist motion's frequencies and phases. `spread`
 *  scales every nuisance (0: the nominal rig exactly). Ranges are authored, not measured. */
/** ring polarities, thumb to little: 'current' (+ + − + −) or 'aligned' (+ + + + +; 2026-12-18 polarity note) */
export const POLARITY={current:[1,1,-1,1,-1], aligned:[1,1,1,1,1]};
export function session(seed, {layout='hex', side='palmar', spread=1, polarity:pol='current'}={}){
  const r=rng(seed), u=(a)=>(r()*2-1)*a*spread, sites=LAYOUTS[layout];
  const polarity=POLARITY[pol]; if(!polarity) throw new Error(`polarity: ${Object.keys(POLARITY).join(' | ')}`);
  const home=side==='palmar'?180:0;
  const mounts=[0,1,2,3,4].map(i=>({clock:home+u(15), tilt:u(12), slide:u(3), radius:7+u(1), sign:polarity[i]*(side==='dorsal'?1:-1)}));
  const sensors=sites.map(()=>({offset:[u(8),u(8),u(8)], gain:[1+u(.02),1+u(.02),1+u(.02)]}));
  const wrist=[0,1,2].map(k=>({amp:[160,55,50][k], f:.04+.2*r(), phase:2*Math.PI*r(), bias:[360*r()-180,0,0][k]}));
  return {seed, layout, side, spread, sites, mounts, sensors, wrist, rig:{...rigDefaults, side}};
}
/** the rig as the solver assumes it (nominal mounts) or as it is (the session's own) */
export const rigOf = (s, actual=true) => actual ? {...s.rig, mounts:s.mounts.map(m=>({...m}))} : nominalRig(s);
export function nominalRig(s){ return {...s.rig, mounts:[0,1,2,3,4].map(i=>({clock:s.side==='palmar'?180:0, tilt:0, slide:0, radius:7, sign:s.mounts[i].sign}))}; }

const ease = t => t*t*t*(10-15*t+6*t*t);   // minimum-jerk
/** the session's motion sampled at `hz` for `seconds`: a frame per sample with time, all joint angles, wrist attitude,
 *  the clean field and the reading at every site, rail flags, and the nearest magnet (m) */
export function frames(s, {seconds=20, hz=50, free=.3, noise=rigDefaults.noise}={}){
  const r=rng(s.seed*7919+1), nr=rng(s.seed*104729+3), out=[], c=rigOf(s,true);
  let t0=0, from=randomPose(r,free), to=randomPose(r,free), dur=.4+.8*r(), hold=r()<.3 ? .3+.5*r() : 0;
  for(let k=0;k<Math.round(seconds*hz);k++){
    const t=k/hz;
    while(t>t0+dur+hold){ t0+=dur+hold; from=to; to=randomPose(r,free); dur=.4+.8*r(); hold=r()<.3 ? .3+.5*r() : 0; }
    const a=ease(Math.min(1,(t-t0)/dur)), pose=from.map((v,i)=>v+(to[i]-v)*a);
    const att=s.wrist.map(w=>w.bias+w.amp*Math.sin(2*Math.PI*w.f*t+w.phase));
    const ambient=earthInHand({...c, handYaw:att[0], handPitch:att[1], handRoll:att[2]});
    const {field}=fieldAt(pose, s.sites, c, ambient);
    const biased=field.map((v,i)=>v.map((x,j)=>x*s.sensors[i].gain[j]+s.sensors[i].offset[j]));
    const m=measure(biased, noise, nr);
    out.push({t, pose, attitude:att, ambient, field, reading:m.map(x=>x.uT), rail:m.some(x=>x.rail), clearance:clearance(pose,s.sites,c)});
  }
  return out;
}
/** CSV of frames: t, every joint (degrees), wrist yaw/pitch/roll, each site's reading (µT), rail, nearest magnet (mm) */
export function csv(s, fr){
  const head=['t',...JOINTS.map(j=>j.name),'yaw','pitch','roll',...s.sites.flatMap((_,i)=>['x','y','z'].map(a=>`s${i}_${a}_uT`)),'rail','clearance_mm'];
  const rows=fr.map(f=>[f.t.toFixed(4),...f.pose.map(v=>v.toFixed(3)),...f.attitude.map(v=>v.toFixed(2)),...f.reading.flat().map(v=>v.toFixed(3)),+f.rail,(1000*f.clearance).toFixed(1)].join(','));
  return [head.join(','),...rows].join('\n')+'\n';
}

/** a wearer going through the calibration routine: each asked pose held roughly (±poseSigma per joint), `average`
 *  readings averaged, at a varied but known wrist attitude; with `turns`>1 each pose is held through that many wrist
 *  attitudes (frames share a `group` and one set of joint angles). Returns calibrate()'s frames, with the actual poses kept. */
const RAIL=32767*100/1024-.01;   // µT: an axis that touched the 16-bit packet limit in any averaged reading is flagged
export function calibrationFrames(s, asked, {seed=s.seed+5000, poseSigma=8, average=8, turns=1, noise=rigDefaults.noise}={}){
  const truthRig=rigOf(s,true), r=rng(seed), nr=rng(seed+1000), gauss=()=>Math.sqrt(-2*Math.log(Math.max(1e-12,r())))*Math.cos(2*Math.PI*r());
  return asked.flatMap((a,group)=>{
    const actual=a.map((v,i)=>Math.max(JOINTS[i].min,Math.min(JOINTS[i].max,v+poseSigma*gauss())));
    return Array.from({length:turns},()=>{        // the pose held while the wrist turns: same joints, new attitude
      const ambient=earthInHand({...truthRig, handYaw:360*r()-180, handPitch:120*r()-60, handRoll:90*r()-45});
      const field=fieldAt(actual,s.sites,truthRig,ambient).field.map((v,i)=>v.map((x,j)=>x*s.sensors[i].gain[j]+s.sensors[i].offset[j]));
      const sum=new Array(3*s.sites.length).fill(0), use=new Array(3*s.sites.length).fill(1);
      for(let k=0;k<average;k++) measure(field,noise,nr).flatMap(m=>m.uT).forEach((v,i)=>{ sum[i]+=v/average; if(Math.abs(v)>=RAIL) use[i]=0; });
      return {y:sum, use, ambient, asked:a, actual, group};
    });
  });
}
