// The continuous hand (client/simcap/pose.mjs) reproduces the archived physics.mjs hand at its synergy.
import assert from 'node:assert/strict';
import {hand, rigDefaults, sensorSites, plant} from '../client/simcap/physics.mjs';
import {rng, norm, sub} from '../client/simcap/model.js';
import {synergy, handPose, LAYOUTS, fieldAt, randomPose, JOINTS} from '../client/simcap/pose.mjs';
const r=rng(5); let worst=0;
for(const extra of [{}, {side:'palmar'}, {polarity:'same'}, {remount:3, tilt:15, selected:2}]){
  const c={...rigDefaults, anatomy:"legacy", ...extra};
  for(let k=0;k<50;k++){
    const q=[0,1,2,3,4].map(()=>r()), a=hand(q,c), b=handPose(synergy(q),c);
    a.forEach((f,i)=>{ worst=Math.max(worst, norm(sub(f.marker.centre,b[i].marker.centre)), norm(sub(f.marker.axis,b[i].marker.axis)));
      f.pts.forEach((p,j)=>worst=Math.max(worst,norm(sub(p,b[i].pts[j])))); });
    const fa=plant(q,c).field, fb=fieldAt(synergy(q),LAYOUTS.AB,c).field;
    fa.forEach((v,s)=>worst=Math.max(worst,norm(sub(v,fb[s]))));
  }
}
assert.deepEqual(LAYOUTS.AB, sensorSites(rigDefaults));
assert.ok(worst<1e-12, 'synergy mismatch '+worst);
for(let k=0;k<200;k++){ const p=randomPose(r); JOINTS.forEach((j,i)=>assert.ok(p[i]>=j.min&&p[i]<=j.max)); }
console.log('ok  continuous hand = physics.mjs at the synergy (worst difference', worst.toExponential(1)+')');
// nominal ring mounts (clock 0 dorsal / 180 palmar, radius 7 mm) are the plain rig
import {session, nominalRig, frames} from '../client/simcap/trajectory.mjs';
for(const side of ['dorsal','palmar']){
  const s=session(3,{side}), q=[.2,.4,.6,.8,.5], p=synergy(q);
  const a=fieldAt(p,LAYOUTS.hex,{...rigDefaults,side}).field, b=fieldAt(p,LAYOUTS.hex,nominalRig(s)).field;
  const d=Math.max(...a.map((v,i)=>norm(sub(v,b[i]))));
  assert.ok(d<1e-9, side+' nominal mounts differ by '+d);
  const z=session(3,{side,spread:0}), f=frames(z,{seconds:.2,hz:50,noise:0});
  assert.ok(f.length===10 && f.every(x=>x.reading.length===6));
}
console.log('ok  nominal mounts reproduce the plain rig; sessions generate');
// v2 thumb: contact keeps it continuous along a moving session (no snaps through fingers)
import {singleSession, singleFrames} from '../client/simcap/single.mjs';
{
  const s=singleSession(101,{side:'dorsal',coupling:'exact'}), c={...s.rig,mounts:s.mounts}, fr=singleFrames(s,{seconds:20,hz:50});
  let prev=null, worst=0; for(const f of fr){ const m=handPose(f.pose,c)[0].marker.centre; if(prev) worst=Math.max(worst,norm(sub(m,prev))); prev=m; }
  assert.ok(worst<.006, 'thumb ring jumps '+(worst*1e3).toFixed(1)+' mm in one frame');
  console.log('ok  v2 thumb moves continuously (largest step', (worst*1e3).toFixed(1), 'mm per 20 ms frame)');
}
