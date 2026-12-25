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
// another hand size (2026-12-25): size 1 is the usual hand, a uniformly larger hand is the same hand drawn larger, contact included, and
// the field of a scaled hand with scaled rings read at a scaled place falls with the cube
{
  const {handPose, fieldAt, THUMB} = await import('../client/simcap/pose.mjs'), {GESTURES} = await import('../client/simcap/gestures.mjs'), {builtRig} = await import('../client/simcap/built.mjs');
  const rig = builtRig({polarity: 'aligned', puck: 'real', without: ['stalls'], fit: 'worn'}), s = rig.builtSession(900), c = {...s.rig, mounts: s.mounts}, k = 1.1, dist = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
  const big = {...c, hand: {palm: k, fingers: k}, field: 'point', mounts: c.mounts.map((m) => ({...m, slide: m.slide * k, radius: m.radius * k}))}, at = [[.002, .04, .025]];
  for (const [name,, p] of GESTURES) {
    const a = handPose(p, c), one = handPose(p, {...c, hand: {palm: 1, fingers: 1}}), b = handPose(p, big);
    a.forEach((f, i) => f.pts.forEach((q, j) => { if (dist(q, one[i].pts[j]) > 1e-12) throw Error(`${name}: size 1 differs`); if (dist(q.map((v) => v * k), b[i].pts[j]) > 1e-9) throw Error(`${name}: a larger hand is not the same hand`); }));
    const fa = fieldAt(p, at, {...c, field: 'point'}, [0, 0, 0]).field[0], fb = fieldAt(p, [at[0].map((v) => v * k)], big, [0, 0, 0]).field[0];
    if (dist(fa, fb.map((v) => v * k ** 3)) > 1e-6 * Math.hypot(...fa)) throw Error(`${name}: field does not fall with the cube`);
  }
  const any = builtRig({polarity: 'aligned', puck: 'real', fit: 'worn', hand: 'any'}), H = Array.from({length: 400}, (_, i) => any.builtSession(i).rig.hand);
  if (H.some((h) => h.palm < .87 || h.palm > 1.13 || Math.abs(h.fingers / h.palm - 1) > .0501) || new Set(H.map((h) => h.palm)).size < 390) throw Error('hand sizes');
  if (any.builtSession(7).mounts.some((m, i) => m.clock !== rig.builtSession(7).mounts[i].clock)) throw Error('a size changes the other draws');
  console.log('simcap hand sizes ok');
}
