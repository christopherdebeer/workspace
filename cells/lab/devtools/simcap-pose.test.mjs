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
  // hands with measurements of their own (2026-12-26): the same sizes; every measurement varies by itself; bones as long as they say; the thumb still kept out of palm and fingers; other draws untouched
  const own = builtRig({polarity: 'aligned', puck: 'real', fit: 'worn', hand: 'own'}), W = Array.from({length: 400}, (_, i) => own.builtSession(i)), O = W.map((q) => q.rig.hand), sd = (v) => { const m = v.reduce((a, b) => a + b) / v.length; return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length); };
  O.forEach((h, i) => { if (h.palm !== H[i].palm || h.fingers !== H[i].fingers) throw Error('own changes the size'); });
  const parts = [(h) => h.palm, (h) => h.wide, (h) => h.thick, ...[0, 1, 2, 3, 4].flatMap((i) => [(h) => h.digits[i].reduce((a, b) => a + b) / 3, (h) => h.digits[i][0] / h.digits[i][2], (h) => h.fan[i]])].map((f) => O.map(f));
  parts.forEach((a, i) => parts.forEach((b, j) => { if (j < i) { const ma = a.reduce((x, y) => x + y) / 400, mb = b.reduce((x, y) => x + y) / 400, r = a.reduce((t, v, k) => t + (v - ma) * (b[k] - mb), 0) / 400 / sd(a) / sd(b); if (Math.abs(r) > .2) throw Error(`measurements ${i} and ${j} go together, ${r.toFixed(2)}`); } }));
  const ratio = sd(O.map((h) => { const p = handPose(GESTURES[1][2], {...c, hand: h}), l = (f) => f.pts.slice(1).reduce((t, q, j) => t + dist(q, f.pts[j]), 0); return l(p[1]) / l(p[3]); })); if (ratio < .03 || ratio > .07) throw Error(`index to ring ratio varies by ${ratio}`);   // .022 on 3 172 radiographs: at least as varied as people
  const plain = {palm: 1.05, fingers: 1.03}, same = {...plain, wide: 1, thick: 1, digits: Array(5).fill([1, 1, 1]), fan: [0, 0, 0, 0, 0]}, {thumbClearance} = await import('../client/simcap/pose.mjs'); let jam = 0, usual = 0, thumb = 0;
  for (const [name,, p] of GESTURES) { const a = handPose(p, {...c, hand: plain}), b = handPose(p, {...c, hand: same}); a.forEach((f, i) => f.pts.forEach((q, j) => { const off = dist(q, b[i].pts[j]); if (i === 0) thumb = Math.max(thumb, off); else if (off > 1e-12) throw Error(`${name}: no measurements of its own, yet another hand`); }));   // its thumb is kept out of the fingers more exactly
    const u = handPose(p, c); usual = Math.min(usual, thumbClearance(u[0], u.slice(1)));
    for (const h of O.slice(0, 60)) { const f = handPose(p, {...c, hand: h}); f.slice(1).forEach((q, i) => q.pts.slice(1).forEach((v, j) => { if (Math.abs(dist(v, q.pts[j]) / dist(handPose(p, {...c, hand: {palm: 1, fingers: 1}})[i + 1].pts[j + 1], u[i + 1].pts[j]) - h.fingers * h.digits[i + 1][j]) > 1e-9) throw Error(`${name}: a bone of another length`); })); jam = Math.min(jam, thumbClearance(f[0], f.slice(1)) / h.palm); if (f.some((q) => q.pts.flat().some((v) => !Number.isFinite(v)))) throw Error(name); } }
  if (thumb > .004) throw Error(`the thumb lies ${(1000 * thumb).toFixed(1)} mm elsewhere`);
  if (jam < usual - .006) throw Error(`the thumb goes ${(-1000 * jam).toFixed(1)} mm into a hand, ${(-1000 * usual).toFixed(1)} mm on the usual one`);
  W.forEach((q, i) => { const r = any.builtSession(i); if (q.mounts.some((m, j) => m.clock !== r.mounts[j].clock || m.radius !== r.mounts[j].radius) || q.built.spin !== r.built.spin) throw Error('proportions change the other draws'); });
  console.log(`simcap hand sizes ok; own proportions: index to ring ±${(100 * ratio).toFixed(1)} %, thumb ${(1000 * thumb).toFixed(1)} mm off at most for its better contact, into the hand at most ${(-1000 * jam).toFixed(1)} mm (usual hand ${(-1000 * usual).toFixed(1)})`);
}
