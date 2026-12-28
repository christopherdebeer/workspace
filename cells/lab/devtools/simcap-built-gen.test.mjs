// SIMCAP_RIG=built: shapes, determinism, polarity draws, the puck's rotation applied alike to every sensor, fingers stopped at the puck.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
const gen = new URL('./simcap-seqbench-gen.mjs', import.meta.url).pathname, dir = mkdtempSync(tmpdir() + '/sbb-');
const run = (out, env) => execFileSync('node', [gen, 'train', '0', '3', out, '10'], {stdio: 'pipe', env: {...process.env, SIMCAP_RIG: 'built', ...env}});
const f32 = (p) => { const b = readFileSync(p); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
try {
  run(dir + '/a', {SIMCAP_POLARITY: 'random'}); run(dir + '/b', {SIMCAP_POLARITY: 'random'}); run(dir + '/c', {SIMCAP_POLARITY: 'aligned'});
  const X = f32(dir + '/a/train-0000.X.f32'), R = f32(dir + '/a/train-0000.ref14.f32'), T = 250;
  assert.equal(X.length, 3 * T * 10); assert.equal(R.length, 3 * T * 3); assert.deepEqual(X, f32(dir + '/b/train-0000.X.f32'));
  assert.ok(X.every(Number.isFinite) && R.every(Number.isFinite));
  const pol = (d) => JSON.parse(readFileSync(`${dir}/${d}/train-0000.json`)).sessions.map((s) => s.polarity.join());
  assert.ok(new Set(pol('a')).size > 1, 'random polarity varies'); assert.equal(new Set(pol('c')).size, 1);
  // same seeds, other polarity: the same hand, puck and IMU
  const C = f32(dir + '/c/train-0000.X.f32'); for (let k = 0; k < 3 * T; k++) for (let j = 3; j < 9; j++) assert.equal(X[k * 10 + j], C[k * 10 + j]);
  // the real puck: same hand and rotation, other readings; stalls repeat a sample; the correction nearly undoes the steel
  run(dir + '/r', {SIMCAP_POLARITY: 'aligned', SIMCAP_PUCK: 'real'}); run(dir + '/u', {SIMCAP_POLARITY: 'aligned', SIMCAP_PUCK: 'uncorrected'});
  const Q = f32(dir + '/r/train-0000.X.f32'), U = f32(dir + '/u/train-0000.X.f32'), row = (A, k) => [...A.subarray(k * 10, k * 10 + 10)];
  assert.ok(Q.every(Number.isFinite)); let stalls = 0, same = 0;
  for (let k = 1; k < T; k++) { if (row(Q, k).join() === row(Q, k - 1).join()) { stalls++; continue; } if (row(Q, k).slice(3, 9).join() === row(C, k).slice(3, 9).join()) same++; }
  assert.ok(stalls > 5 && stalls < 80, `stalled frames ${stalls}`); assert.equal(same + stalls, T - 1, 'the IMU differs outside stalls');
  const {STEEL, mulMV, inv3} = await import('../client/simcap/puck.mjs'), Mi = inv3(STEEL); let off = 0, big = 0;
  for (let k = 0; k < T; k++) { const w = mulMV(Mi, row(U, k).slice(0, 3)), q = row(Q, k); off += Math.hypot(...w.map((v, j) => v - q[j])); big += Math.hypot(...w); }
  assert.ok(off / big < .15 && off / big > .005, `calibration error ${off / big}`);
  // set-ups: only what is named changes. IMU unless walking; one session's magnet field unless puck or field differ
  const kinds = ['earth', 'metal', 'place', 'flip', 'motion'], N = 12, gen12 = (o, e) => execFileSync('node', [gen, 'train', '0', String(N), o, '10'], {stdio: 'pipe', env: {...process.env, SIMCAP_RIG: 'built', SIMCAP_POLARITY: 'aligned', SIMCAP_PUCK: 'real', ...e}});
  for (const k of ['', ...kinds, 'all']) gen12(`${dir}/s-${k}`, {SIMCAP_SETUP: k});
  const X0 = f32(`${dir}/s-/train-0000.X.f32`); assert.deepEqual(X0.slice(0, Q.length), Q);
  const used = JSON.parse(readFileSync(`${dir}/s-all/train-0000.json`)).sessions.map((q) => q.setup);
  for (const k of [...kinds, 'all']) {
    const A = f32(`${dir}/s-${k}/train-0000.X.f32`), meta = JSON.parse(readFileSync(`${dir}/s-${k}/train-0000.json`)); assert.ok(A.every(Number.isFinite), k);
    for (let i = 0; i < N; i++) { let mag = 0, imu = 0; for (let t = i * T; t < (i + 1) * T; t++) for (let j = 0; j < 9; j++) { const d = Math.abs(A[t * 10 + j] - X0[t * 10 + j]); if (j < 3) mag = Math.max(mag, d); else imu = Math.max(imu, d); }
      const q = meta.sessions[i].setup; if (k !== 'all') { const f = k === 'motion' ? 'gait' : k; assert.deepEqual(q[f], used[i][f], `${k}: its draws depend on what else is on`); }
      const on = k === 'flip' ? q.flip : k === 'motion' ? !!q.gait : true; assert.equal(mag > 0, on, `${k} ${i} magnetometer`); assert.equal(imu > 0, (k === 'motion' || k === 'all') && !!q.gait, `${k} ${i} IMU`); }
  }
  assert.ok(used.some((q) => q.flip) && used.some((q) => !q.flip) && used.some((q) => q.gait) && used.some((q) => !q.gait));
  assert.throws(() => run(dir + '/x', {SIMCAP_POLARITY: 'aligned', SIMCAP_SETUP: 'earth'}));
  // one property of the puck removed
  for (const k of ['stalls', 'limit']) run(`${dir}/w-${k}`, {SIMCAP_POLARITY: 'aligned', SIMCAP_PUCK: 'real', SIMCAP_WITHOUT: k});
  const W = f32(dir + '/w-stalls/train-0000.X.f32'); for (let k = 1; k < T; k++) assert.notEqual(row(W, k).join(), row(W, k - 1).join(), 'a stall left');
  assert.ok(f32(dir + '/w-limit/train-0000.X.f32').every((v, i) => i % 10 !== 9 || v === 0), 'an overload left');
  // the puck nudged by the fingers: targets as before; as big when unrelated; and the gyro agrees with the turn it is given
  for (const k of ['pose', 'unrelated']) run(`${dir}/n-${k}`, {SIMCAP_POLARITY: 'aligned', SIMCAP_PUCK: 'real', SIMCAP_SEAT: k});
  assert.throws(() => run(dir + '/x', {SIMCAP_POLARITY: 'aligned', SIMCAP_SEAT: 'pose'}));
  for (const k of ['pose', 'unrelated']) { const A = f32(`${dir}/n-${k}/train-0000.X.f32`); assert.ok(A.every(Number.isFinite)); assert.notDeepEqual(A, Q); assert.deepEqual(f32(`${dir}/n-${k}/train-0000.Y.f32`), f32(dir + '/r/train-0000.Y.f32')); }
  // wide poses: every other session is a deliberate hand, the rest as before, and none of the scene's test poses is among them
  run(`${dir}/wide`, {SIMCAP_POLARITY: 'aligned', SIMCAP_PUCK: 'real', SIMCAP_POSES: 'wide'});
  { const m = JSON.parse(readFileSync(`${dir}/wide/train-0000.json`, 'utf8')); assert.ok(m.sessions.every((q, i) => (q.family === 'wide') === (i % 2 === 1))); assert.equal(m.poses, 'wide');
    const A = f32(`${dir}/wide/train-0000.X.f32`), n = A.length / m.sessions.length; assert.ok(A.every(Number.isFinite)); assert.deepEqual(A.slice(0, n), Q.slice(0, n)); assert.notDeepEqual(A.slice(n, 2 * n), Q.slice(n, 2 * n)); }
  // rings as worn, any speed, tips that follow the middle joint
  run(`${dir}/worn`, {SIMCAP_POLARITY: 'aligned', SIMCAP_PUCK: 'real', SIMCAP_FIT: 'worn'}); run(`${dir}/pace`, {SIMCAP_POLARITY: 'aligned', SIMCAP_PUCK: 'real', SIMCAP_FIT: 'worn', SIMCAP_PACE: 'wide', SIMCAP_POSES: 'linked'});
  for (const k of ['worn', 'pace']) assert.ok(f32(`${dir}/${k}/train-0000.X.f32`).every(Number.isFinite));
  { const Y = f32(dir + '/pace/train-0000.Y.f32'); for (let k = T; k < 2 * T; k++) for (const o of [9, 13, 17, 21]) assert.ok(Y[k * 39 + o + 1] - .64 * Y[k * 39 + o] < 25, 'a tip bent on its own'); }
  { const {builtRig} = await import('../client/simcap/built.mjs'), w = builtRig({polarity: 'aligned', puck: 'real', fit: 'worn'}), o = builtRig({polarity: 'aligned', puck: 'real'});
    for (let i = 0; i < 300; i++) { const a = w.builtSession(900000 + i), b = o.builtSession(900000 + i); a.mounts.forEach((m, j) => assert.ok(Math.abs(m.clock - 180) <= 15 && Math.abs(m.slide) <= 8 && m.tilt === b.mounts[j].tilt && Math.abs(a.creep[j]) <= 2)); assert.deepEqual(a.built.sites, b.built.sites); assert.equal(b.creep, undefined); } }
  // a fixed place for the puck: the chip always on the thumb's side of the middle, along the strap; rings, hand and motion as the loose rig draws them
  { const {builtRig, PLACES, PLACE_SLOP} = await import('../client/simcap/built.mjs'), o = {polarity: 'aligned', puck: 'real', fit: 'worn', setup: ['earth', 'metal', 'motion']}, w = builtRig({...o, place: 'thumbward'}), l = builtRig(o), any = builtRig({...o, place: 'thumbward', hand: 'any'}), strap = builtRig({...o, place: 'strap'}); let far = 0, round = 0;
    for (let i = 0; i < 300; i++) { const a = w.builtSession(900000 + i), b = l.builtSession(900000 + i), [c, p] = [a.built.centre, a.built.sites[0]], way = Math.atan2(p[1] - c[1], p[0] - c[0]) * 180 / Math.PI; assert.deepEqual(a.mounts, b.mounts); assert.deepEqual(a.built.setup, b.built.setup);
      assert.ok(Math.abs(way - PLACES.thumbward.chip) <= PLACE_SLOP.turn + 1, `chip ${way}°`); assert.ok(Math.abs(c[0]) <= .002 && Math.abs(c[1] - .045) <= .002 && a.built.tilt <= 5 && !a.built.setup.flip); const D = a.built.D; for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) assert.ok(Math.abs(D[x].reduce((t, v, j) => t + v * D[y][j], 0) - (x === y)) < 1e-9);
      const q = strap.builtSession(900000 + i).built, dx = Math.max(Math.abs(q.centre[0] + .004), Math.abs(q.centre[1] - .045)), dt = Math.abs(Math.atan2(q.sites[0][1] - q.centre[1], q.sites[0][0] - q.centre[0]) * 180 / Math.PI - PLACES.strap.chip); assert.ok(dx <= .004 && dt <= 21); far = Math.max(far, dx); round = Math.max(round, dt);
      const h = any.builtSession(900000 + i); assert.ok(Math.abs(h.built.centre[1] - a.built.centre[1] * h.rig.hand.palm) < 1e-9); }
    assert.ok(far > .0035 && round > 17, 'the strap place varies as much as it says'); assert.throws(() => builtRig({...o, setup: ['place'], place: 'thumbward'})); assert.throws(() => builtRig({...o, place: 'nowhere'}));
    run(`${dir}/fixed`, {SIMCAP_POLARITY: 'aligned', SIMCAP_PUCK: 'real', SIMCAP_FIT: 'worn', SIMCAP_SETUP: 'earth,metal,motion', SIMCAP_PLACE: 'thumbward', SIMCAP_HAND: 'own'}); const m = JSON.parse(readFileSync(`${dir}/fixed/train-0000.json`)); assert.ok(m.place === 'thumbward' && m.hand === 'own' && f32(`${dir}/fixed/train-0000.X.f32`).every(Number.isFinite));
    assert.throws(() => run(dir + '/x', {SIMCAP_POLARITY: 'aligned', SIMCAP_PLACE: 'thumbward'})); }
  // either hand: a right hand is the left mirrored. With the chip on the strap's line, a turn of the same puck puts it at the mirrored place, and its reading is the left one's with
  // the board's axis across that line flipped. So one model serves both
  { const {builtRig} = await import('../client/simcap/built.mjs'), {handPose} = await import('../client/simcap/pose.mjs'), {cylinder} = await import('../client/simcap/physics.mjs'), {PUCK_V21} = await import('../client/simcap/puck.mjs'), {GESTURES} = await import('../client/simcap/gestures.mjs');
    const M = (v) => [-v[0], v[1], v[2]], dot = (a, b) => a.reduce((t, v, i) => t + v * b[i], 0), mv = (A, v) => A.map((q) => dot(q, v)), chip = [...PUCK_V21.chip.at, 0], l = Math.hypot(...chip), across = [-chip[1] / l, chip[0] / l, 0], F = (v) => { const d = dot(v, across); return v.map((q, i) => q - 2 * d * across[i]); };
    const w = builtRig({polarity: 'aligned', puck: 'real', fit: 'worn', place: 'strap'}), sum = (ms, p) => ms.reduce((v, m) => cylinder(m, p).map((x, j) => x + v[j]), [0, 0, 0]);
    for (let i = 0; i < 10; i++) { const s = w.builtSession(700000 + i), c = {...s.rig, mounts: s.mounts}, {D, centre} = s.built, site = s.built.sites[0], E = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], R = [0, 1, 2].map((r) => [0, 1, 2].map((q) => F(mv(D, M(E[q])))[r]));
      const det = dot(R[0], [R[1][1] * R[2][2] - R[1][2] * R[2][1], R[1][2] * R[2][0] - R[1][0] * R[2][2], R[1][0] * R[2][1] - R[1][1] * R[2][0]]), at = M(centre).map((v, j) => v + R[0][j] * chip[0] + R[1][j] * chip[1]);
      assert.ok(Math.abs(det - 1) < 1e-9 && at.every((v, j) => Math.abs(v - M(site)[j]) < 1e-9), 'the same puck, only turned');
      for (const pose of w.stopAtPuck(GESTURES.map((g) => g[2]), s)) { const f = handPose(pose, c).map((q) => q.marker), left = mv(D, sum(f, site)), right = mv(R, sum(f.map((q) => ({centre: M(q.centre), axis: M(q.axis), lateral: M(q.lateral)})), at)); F(right).forEach((v, j) => assert.ok(Math.abs(v - left[j]) < 1e-9 * Math.hypot(...left), 'right hand')); } } }
  process.argv.splice(2, 9, 'train', '0', '1', dir + '/none', '2');
  process.env.SIMCAP_RIG = 'built'; const {builtSession, stopAtPuck, seedOf} = await import('./simcap-seqbench-gen.mjs');
  { const seen = new Set(); for (let i = 0; i < 50000; i++) seen.add(seedOf('train', i)); assert.equal(seen.size, 50000); for (const k of ['val', 'test', 'null']) for (let i = 0; i < 2000; i++) assert.ok(!seen.has(seedOf(k, i)), `${k} hand ${i} is also a training hand`); }
  { const {widePose} = await import('./simcap-seqbench-gen.mjs'), {GESTURES} = await import('../client/simcap/gestures.mjs'), {JOINTS, THUMB} = await import('../client/simcap/pose.mjs'), {rng} = await import('../client/simcap/model.js');
    const r = rng(3), g = () => Math.sqrt(-2 * Math.log(Math.max(1e-12, r()))) * Math.cos(2 * Math.PI * r());
    for (let i = 0; i < 20000; i++) { const p = widePose(r, g); p.forEach((v, j) => assert.ok(v >= JOINTS[j].min && v <= (j === 1 ? THUMB.wrap.max : JOINTS[j].max), JOINTS[j].name)); assert.ok(GESTURES.every((q) => q[2].some((v, j) => Math.abs(v - p[j]) > 1))); } }
  const {synergy, handPose, clearance} = await import('../client/simcap/pose.mjs');
  for (let i = 0; i < 40; i++) {
    const s = builtSession(900000 + i), D = s.built.D, c = {...s.rig, mounts: s.mounts};
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) assert.ok(Math.abs(D[a].reduce((t, v, j) => t + v * D[b][j], 0) - (a === b)) < 1e-9, 'rotation');
    const [open, fist] = stopAtPuck([synergy([0, 0, 0, 0, 0]), synergy([1, 1, 1, 1, 1])], s), p = s.built.sites[0];
    assert.ok(open.every(Number.isFinite)); assert.ok(clearance(fist, [p], c) > .010, 'a magnet inside the puck');
    handPose(fist, c).forEach((f, j) => { const m = f.marker.centre; assert.ok(!(m[2] < p[2] + .012 && Math.hypot(m[0] - p[0], m[1] - p[1]) < .0204), `finger ${j} in the puck, session ${i}`); });
  }
  Object.assign(process.env, {SIMCAP_POLARITY: 'aligned', SIMCAP_PUCK: 'real', SIMCAP_SEAT: 'pose'}); const {seatPath, builtSession: worn} = await import('./simcap-seqbench-gen.mjs?seat');
  { const s = worn(900001), path = seatPath(Array.from({length: 26}, (_, k) => synergy([.05, .05, .05, k / 25, .05])), s, 'pose');
    let sum = [0, 0, 0]; path.forEach((q) => q.rate.forEach((v, j) => (sum[j] += v / 25))); const R = path.at(-1).R, R0 = path[0].R, tiltY = Math.asin(-R[2][0]) + Math.asin(R0[2][0]);
    assert.ok(Math.abs(sum[1] - tiltY * 180 / Math.PI) < .15 && Math.abs(tiltY) > .01, `gyro turn ${sum[1]} against ${tiltY * 180 / Math.PI}`); }
  { // recorded motion: session i plays path i mod R; without it nothing changes (the first runs above)
    const N = 250, P = new Float32Array(2 * N * 19); for (let i = 0; i < 2; i++) for (let k = 0; k < N; k++) for (let f = 0; f < 4; f++) P[(i * N + k) * 19 + 3 + 4 * f] = i ? 20 : 20 * k / N;
    writeFileSync(dir + '/motion.f32', Buffer.from(P.buffer)); run(dir + '/m', {SIMCAP_POLARITY: 'aligned', SIMCAP_PUCK: 'real', SIMCAP_MOTION: dir + '/motion.f32'});
    const Y = f32(dir + '/m/train-0000.Y.f32'); [[0, 0], [1, 1], [2, 0]].forEach(([s, r]) => { for (const k of [30, 249]) assert.ok(Math.abs(Y[(s * N + k) * 39 + 5 + 3] - P[(r * N + k) * 19 + 3]) < 1e-4, `session ${s} plays path ${r}`); }); }
  console.log('simcap built gen ok: deterministic, polarity varies, rotations proper, fingers stop at the puck');
} finally { rmSync(dir, {recursive: true}); }
