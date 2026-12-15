// Mote as a sack of liquid (client/mote/flow.ts), without a page: a smooth body with skin tension and slow flow,
// against what the reference films show. node mote-flow.mjs [rest|squash|pull|all]
//   rest    settles into a drop: wider than tall (W/H 1.3–2.2), at rest
//   squash  pressed to 60% of its height for 0.2 s and let go: back to 90% in under 0.5 s, little overshoot, volume kept
//   pull    a soft pad at its side (SIGMA·R wide) drawn out 3 body radii over 2 s, its far end held, held 1 s: long
//           while held; let go, a quarter of it stays a moment, and it is drawn back in within 4 s
// SOLVER=tiny|nedo: the learned solvers (their CPU references) in the classical one's place, fed the same skin and flow
// (TINY_BIN=file: other tinyNeDO weights, as devtools/mote-tiny-train.py writes them)
// env: F_<key> overrides FLOW (gamma, skinK, tau, yield); E (Young's modulus), H (mesh cell, m), EVERY (log steps)
import { build } from 'esbuild';
import { checks } from './harness.mjs';
const dir = new URL('../client/mote/', import.meta.url).pathname;
const out = await build({ stdin: { contents: `export * from './flow'; export * from './mesh'; export { Hand, LIQUID } from './hand'; export { MATTER, topology } from './creature'; export { PHYS, CpuNedo, parseWeights } from './nedo'; export { parseTiny } from './tiny'; export { Ball, FLOOR } from './solver';`, resolveDir: dir, loader: 'ts' }, bundle: true, write: false, format: 'esm', platform: 'node' });
const M = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
for (const k of Object.keys(M.FLOW)) if (process.env['F_' + k]) M.FLOW[k] = Number(process.env['F_' + k]);
const which = process.argv[2] ?? 'all', c = checks();
const EVERY = Number(process.env.EVERY ?? 0);
const dt = M.PHYS.dt;
if (process.env.MU) M.FLOOR.mu = Number(process.env.MU);

const SOLVER = process.env.SOLVER ?? '';
const stats = { residual: [], cut: [], worst: 0 };
process.on('exit', () => {
  if (!SOLVER) return;
  const r = stats.residual.sort((a, b) => a - b), q = (f) => r[Math.floor(f * (r.length - 1))] ?? NaN, cu = stats.cut.sort((a, b) => a - b);
  console.log(`${SOLVER}: residual (N) median ${q(0.5).toExponential(2)}  p90 ${q(0.9).toExponential(2)}  worst ${stats.worst.toExponential(2)}; residual cut over a step, median ${cu[cu.length >> 1]?.toFixed(2)}×`);
});
/** tinyNeDO or NeDO (CPU) dressed as a Ball: x, v, B, adjR, adjStart, hold, inverted, step */
function learned(mesh, mat) {
  const top = M.topology(mesh, mat.rho), crt = { mesh, ...top };
  const file = SOLVER === 'tiny' ? 'tiny_nedo_v2.bin' : 'nedo.bin', bin = readFileSync(SOLVER === 'tiny' && process.env.TINY_BIN ? process.env.TINY_BIN : new URL('../static/mote/' + file, import.meta.url));
  const ab = bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength);
  const net = SOLVER === 'tiny' ? M.parseTiny(ab) : M.parseWeights(ab), its = Number(process.env.IT ?? (SOLVER === 'tiny' ? 8 : M.PHYS.iterations));
  const world = { waves: new Float32Array(20), grains: new Float32Array(0) };
  const nd = new M.CpuNedo(crt, world, net, mat);
  const T = mesh.tets, Bm = top.B;
  const o = {
    get x() { return nd.x; }, get v() { return nd.v; }, mass: top.mass, B: Bm, adjR: top.adjR, adjStart: top.adjStart, inverted: 0,
    set hold(h) { nd.hold = h; }, get hold() { return nd.hold; },
    step() {
      nd.step(its);
      stats.residual.push(nd.residual); stats.cut.push(nd.residualStart / Math.max(nd.residual, 1e-12)); stats.worst = Math.max(stats.worst, nd.residual);
      let inv = 0; const x = nd.x;
      for (let t = 0; t < mesh.nt; t++) {
        const a = 3 * T[4 * t], d = [1, 2, 3].map((k) => [x[3 * T[4 * t + k]] - x[a], x[3 * T[4 * t + k] + 1] - x[a + 1], x[3 * T[4 * t + k] + 2] - x[a + 2]]);
        const det = d[0][0] * (d[1][1] * d[2][2] - d[1][2] * d[2][1]) - d[0][1] * (d[1][0] * d[2][2] - d[1][2] * d[2][0]) + d[0][2] * (d[1][0] * d[2][1] - d[1][1] * d[2][0]);
        if (det <= 0) inv++;
      }
      o.inverted = inv;
    },
  };
  return o;
}
function body() {
  // the creature's core, without its spines: an ellipsoid nearly round (makeCreature's a, b, c, about)
  const a = 0.059, b = 0.051, cc = 0.053, h = Number(process.env.H ?? 0.016);
  const shape = (x, y, z) => 1 / Math.sqrt((x * x) / (a * a) + (y * y) / (b * b) + (z * z) / (cc * cc));
  const mesh = M.blobMesh(shape, a * 1.05, h);
  const mat = { ...M.MATTER, E: Number(process.env.E ?? M.FLOW.E), nu: Number(process.env.NU ?? (SOLVER ? M.FLOW.netNu : M.FLOW.nu)) };
  const B = SOLVER ? learned(mesh, mat) : new M.Ball(mesh, mat); B.gravity = -M.PHYS.gravity; B.drag = M.PHYS.drag;
  B.hold = { k: new Float64Array(mesh.n), kt: new Float64Array(3 * mesh.n) };
  let lo = Infinity; for (let i = 0; i < mesh.n; i++) lo = Math.min(lo, mesh.rest[3 * i + 1]);
  for (let i = 0; i < mesh.n; i++) for (let q = 0; q < 3; q++) B.x[3 * i + q] = mesh.rest[3 * i + q] - (q === 1 ? lo - 0.002 : 0);
  const fl = new M.Flow(mesh);
  let t = 0, inv = 0;
  const ext = () => { const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = 0; i < mesh.n; i++) for (let q = 0; q < 3; q++) { mn[q] = Math.min(mn[q], B.x[3 * i + q]); mx[q] = Math.max(mx[q], B.x[3 * i + q]); } return { W: (mx[0] - mn[0] + mx[2] - mn[2]) / 2, H: mx[1] - mn[1], X: mx[0] - mn[0], mn, mx }; };
  const step = (extra) => {
    B.hold.k.fill(0); B.hold.kt.fill(0);
    fl.skin(B.x, B.hold.k, B.hold.kt, 1, process.env.COAST === '0' ? undefined : B.v, dt);
    if (extra) extra(B.hold.k, B.hold.kt);
    B.step(dt, 10);
    fl.flow(B.x, B.B, B.adjR, B.adjStart, dt);
    inv = Math.max(inv, B.inverted); t += dt;
    if (!B.x.every(Number.isFinite)) throw new Error('NaN at ' + t.toFixed(2));
  };
  return { mesh, B, fl, step, ext, get t() { return t; }, get inv() { return inv; }, vol: () => M.enclosed(mesh, B.x) };
}
// (SNAP=file.json: the skin's points, side on, at every logged step, for a picture: devtools/mote-flow-plot.py)
const snaps = [];
import { writeFileSync, readFileSync } from 'node:fs';
process.on('exit', () => { if (process.env.SNAP) writeFileSync(process.env.SNAP, JSON.stringify(snaps)); });
const log = (s, tag, extra = '') => {
  if (process.env.SNAP) snaps.push({ tag, t: +s.t.toFixed(2), x: Array.from(s.mesh.surfPts, (i) => [+s.B.x[3 * i].toFixed(4), +s.B.x[3 * i + 1].toFixed(4), +s.B.x[3 * i + 2].toFixed(4)]) }); if (EVERY) { const e = s.ext(); console.log(`${tag} t ${s.t.toFixed(2)}  W ${e.W.toFixed(4)}  H ${e.H.toFixed(4)}  X ${e.X.toFixed(4)}  vol ${(s.vol() * 1e6).toFixed(1)}cm³ ${extra}`); } };
const settle = (s, secs, tag) => { for (let k = 0; k < secs / dt; k++) { s.step(); if (EVERY && k % EVERY === 0) log(s, tag); } };

console.log('FLOW', JSON.stringify(M.FLOW), 'E', process.env.E ?? M.FLOW.E);
if (which === 'rest' || which === 'all') {
  const s = body(); const v0 = s.vol();
  settle(s, Number(process.env.SETTLE ?? 6), "rest");
  const e = s.ext(), v1 = s.vol();
  // still at rest? its shape a second on
  settle(s, 1, 'rest'); const e2 = s.ext();
  console.log(`rest: W ${e.W.toFixed(4)} H ${e.H.toFixed(4)} W/H ${(e.W / e.H).toFixed(2)}  volume ${(100 * (v1 / v0 - 1)).toFixed(1)}%  drift over 1 s ${(1000 * Math.abs(e2.H - e.H)).toFixed(2)} mm  inverted ${s.inv}`);
  c.ok('rest: a drop, wider than tall (W/H 1.3–2.2)', e.W / e.H > 1.3 && e.W / e.H < 2.2, e.W / e.H);
  c.ok('rest: settled (height drifts < 1 mm a second)', Math.abs(e2.H - e.H) < 0.001, e2.H - e.H);
  c.ok('rest: volume kept (±5%)', Math.abs(v1 / v0 - 1) < 0.05, v1 / v0);
}
if (which === 'squash' || which === 'all') {
  const s = body(); settle(s, Number(process.env.SETTLE ?? 6), "pre");
  const e0 = s.ext(), H0 = e0.H, v0 = s.vol(), floor = e0.mn[1];
  // a plate from above: every point over it pushed down to it (stiffly), lowered to 60% over 0.15 s, held 0.2 s
  let plate = e0.mx[1], vmin = v0;
  const press = (to) => (k, kt) => { for (let i = 0; i < s.mesh.n; i++) { const y = s.B.x[3 * i + 1]; if (y > to) { const K = 4000; k[i] += K; kt[3 * i] += K * s.B.x[3 * i]; kt[3 * i + 1] += K * to; kt[3 * i + 2] += K * s.B.x[3 * i + 2]; } } };
  const target = floor + 0.6 * H0;
  for (let k = 0; k < 0.15 / dt; k++) { plate = e0.mx[1] + (target - e0.mx[1]) * (k * dt / 0.15); s.step(press(plate)); vmin = Math.min(vmin, s.vol()); if (EVERY && k % EVERY === 0) log(s, 'press'); }
  for (let k = 0; k < 0.2 / dt; k++) { s.step(press(target)); vmin = Math.min(vmin, s.vol()); if (EVERY && k % EVERY === 0) log(s, 'hold'); }
  const Hs = s.ext().H;
  let back = -1, peak = 0, t0 = s.t;
  for (let k = 0; k < 2 / dt; k++) { s.step(); const H = s.ext().H; if (back < 0 && H >= 0.9 * H0) back = s.t - t0; peak = Math.max(peak, H); if (EVERY && k % EVERY === 0) log(s, 'free'); }
  const Hend = s.ext().H;
  console.log(`squash: H ${H0.toFixed(4)} → ${Hs.toFixed(4)} (${(100 * Hs / H0).toFixed(0)}%), back to 90% in ${back < 0 ? 'never' : back.toFixed(2) + ' s'}, peak ${(100 * peak / H0).toFixed(0)}%, after 2 s ${(100 * Hend / H0).toFixed(0)}%, volume dipped ${(100 * (1 - vmin / v0)).toFixed(1)}%, inverted ${s.inv}`);
  c.ok('squash: pressed to about 60%', Hs / H0 < 0.7, Hs / H0);
  c.ok('squash: back to 90% of its height in under 0.5 s', back >= 0 && back < 0.5, back);
  c.ok('squash: little overshoot (peak ≤ 108%)', peak / H0 <= 1.08, peak / H0);
  c.ok('squash: volume kept under the press (dip ≤ 5%)', 1 - vmin / v0 <= 0.05, 1 - vmin / v0);
}
if (which === 'pull' || which === 'all') {
  const s = body(); settle(s, Number(process.env.SETTLE ?? 6), "pre");
  const e0 = s.ext(), R = e0.X / 2, X0 = e0.X;
  // the patch: the points within 0.3 R of its +x end, held by springs to where they were, moved out along +x
  const pts = []; for (let i = 0; i < s.mesh.n; i++) if (s.B.x[3 * i] > e0.mx[0] - Number(process.env.PATCH ?? 0.3) * R) pts.push(i);
  const home = pts.map((i) => [s.B.x[3 * i], s.B.x[3 * i + 1], s.B.x[3 * i + 2]]);
  // (SIGMA=s: a soft pad instead, every point held in proportion to a bell of width s·R about the tip, as a finger
  //  pressed into it pulls a region, most at the tip)
  let wts = pts.map(() => 1);
  if ((process.env.SIGMA ?? '0.5') !== '0') {
    let tip = 0; for (let i = 0; i < s.mesh.n; i++) if (s.B.x[3 * i] > s.B.x[3 * tip]) tip = i;
    const sg = Number(process.env.SIGMA ?? 0.5) * R; pts.length = 0; home.length = 0; wts = [];
    for (let i = 0; i < s.mesh.n; i++) { const d = Math.hypot(s.B.x[3 * i] - s.B.x[3 * tip], s.B.x[3 * i + 1] - s.B.x[3 * tip + 1], s.B.x[3 * i + 2] - s.B.x[3 * tip + 2]) / sg; const w = Math.exp(-d * d); if (w > 0.02) { pts.push(i); home.push([s.B.x[3 * i], s.B.x[3 * i + 1], s.B.x[3 * i + 2]]); wts.push(w); } }
  }
  const wsum = wts.reduce((a, b) => a + b, 0), K = 3000 / wsum;
  // (its far end holds, as its own grip on the ground would, or a strand caught between stones: ANCHOR=0 lets it slide)
  const back = []; if (process.env.ANCHOR !== '0') for (let i = 0; i < s.mesh.n; i++) if (s.B.x[3 * i] < e0.mn[0] + 0.3 * R && s.B.x[3 * i + 1] < e0.mn[1] + 0.3 * R) back.push(i);
  const bhome = back.map((i) => [s.B.x[3 * i], s.B.x[3 * i + 1], s.B.x[3 * i + 2]]);
  const pull = (d) => (k, kt) => {
    pts.forEach((i, j) => { const Kj = K * wts[j]; k[i] += Kj; kt[3 * i] += Kj * (home[j][0] + d); kt[3 * i + 1] += Kj * home[j][1]; kt[3 * i + 2] += Kj * home[j][2]; });
    back.forEach((i, j) => { k[i] += K; for (let q = 0; q < 3; q++) kt[3 * i + q] += K * bhome[j][q]; });
  };
  for (let k = 0; k < 2 / dt; k++) { s.step(pull(3 * R * k * dt / 2)); if (EVERY && k % EVERY === 0) log(s, 'pull'); }
  for (let k = 0; k < 1 / dt; k++) { s.step(pull(3 * R)); if (EVERY && k % EVERY === 0) log(s, 'held'); }
  const Xh = s.ext().X;
  let X03 = 0, t0 = s.t;
  for (let k = 0; k < 4 / dt; k++) { s.step(); if (!X03 && s.t - t0 >= 0.3) X03 = s.ext().X; if (EVERY && k % EVERY === 0) log(s, 'let go'); if (Math.abs(s.t - t0 - 2) < dt / 2) var X2 = s.ext().X; }
  const X4 = s.ext().X;
  console.log(`pull: length ${X0.toFixed(4)} → held ${Xh.toFixed(4)} (+${((Xh - X0) / R).toFixed(1)} R); let go: +0.3 s ${((X03 - X0) / R).toFixed(1)} R, +2 s ${((X2 - X0) / R).toFixed(1)} R, +4 s ${((X4 - X0) / R).toFixed(1)} R over its rest length; inverted ${s.inv}`);
  c.ok('pull: drawn out at least 2 body radii while held', (Xh - X0) / R >= 2, (Xh - X0) / R);
  c.ok('pull: the arm stays a moment (at +0.3 s, still ≥ a quarter of it)', (X03 - X0) >= (Xh - X0) / 4, (X03 - X0) / (Xh - X0));
  c.ok('pull: drawn back in 4 s (within 0.5 R of its rest length)', (X4 - X0) / R <= 0.5, (X4 - X0) / R);
  c.ok('pull: whole (≤ 3 tetrahedra inside out at once)', s.inv <= 3, s.inv);
}
if (which === 'drag' || which === 'all') {
  const s = body(); settle(s, 2, 'pre');
  const hand = new M.Hand({ mesh: s.mesh, mass: s.B.mass });
  const ooze = new M.Ooze(s.mesh,s.mesh.R);
  const contactRadius = SOLVER ? M.PHYS.contactR : 0;
  const floorGap = (_x, y) => y - contactRadius;
  ooze.dir = null; hand.liquid = true;
  const width = s.ext().X;
  const tip = s.mesh.surfPts.reduce((best,i) => s.B.x[3*i] > s.B.x[3*best] ? i : best);
  const start = Array.from(s.B.x.subarray(3*tip,3*tip+3));
  hand.grab(1,start,s.B.x,0,s.t);
  let peak = width;
  for (let i = 1; i <= 120; i++) {
    const ms = 1000*i*dt;
    hand.move(1,[start[0]+width*1.3*i/120,start[1],start[2]],ms);
    s.step((k,kt) => {
      hand.springs(s.B.x,dt,s.t,k,kt,undefined,ms);
      ooze.step(dt,s.B.x,s.B.B,s.B.adjR,s.B.adjStart,k,kt,floorGap,true,hand.pullDirection());
    });
    peak = Math.max(peak,s.ext().X);
  }
  hand.release(1,s.t,2000);
  s.step((k,kt) => ooze.step(dt,s.B.x,s.B.B,s.B.adjR,s.B.adjStart,k,kt,floorGap,true,hand.pullDirection()));
  settle(s, 2, 'released');
  console.log('finger drag', { peak: peak/width, released: s.ext().X/width, inverted: s.inv });
  c.ok('a finger drawing the side forms a lobe', peak > width*1.4, peak/width);
  c.ok('release frees the rear contacts and the lobe retracts', ooze.glue.size===0 && s.ext().X < (width+peak)/2);
  c.ok('the drag keeps the mesh whole',s.inv <= 3,s.inv);
}
if (which === 'far' || which === 'all') {
  // a finger drawn far off (four widths in 3 s): the strand stops at its length and the body follows, not drawn out after it
  for (const k of Object.keys(M.LIQUID)) if (process.env['L_' + k]) M.LIQUID[k] = Number(process.env['L_' + k]);
  if (process.env.ARM) M.LIQUID.arm = Number(process.env.ARM); if (process.env.DRAG) M.LIQUID.drag = Number(process.env.DRAG);
  const s = body(); settle(s, 2, 'pre');
  const hand = new M.Hand({ mesh: s.mesh, mass: s.B.mass }), ooze = new M.Ooze(s.mesh, s.mesh.R);
  const floorGap = (_x, y) => y - (SOLVER ? M.PHYS.contactR : 0);
  ooze.dir = null; hand.liquid = true;
  const e0 = s.ext(), width = e0.X, mid = () => { let x = 0; for (let i = 0; i < s.mesh.n; i++) x += s.B.x[3 * i] / s.mesh.n; return x; }, m0 = mid();
  const tip = s.mesh.surfPts.reduce((best, i) => s.B.x[3 * i] > s.B.x[3 * best] ? i : best), start = Array.from(s.B.x.subarray(3 * tip, 3 * tip + 3));
  hand.grab(1, start, s.B.x, 0, s.t);
  let peak = width; const N = Math.round(Number(process.env.FAR_S ?? 3) / dt);
  for (let i = 1; i <= N; i++) {
    const ms = 1000 * i * dt;
    hand.move(1, [start[0] + width * 4 * i / N, start[1], start[2]], ms);
    s.step((k, kt) => { hand.springs(s.B.x, dt, s.t, k, kt, undefined, ms); ooze.step(dt, s.B.x, s.B.B, s.B.adjR, s.B.adjStart, k, kt, floorGap, true, hand.pullDirection()); });
    peak = Math.max(peak, s.ext().X);
    if (process.env.DBG && i % Math.round(0.25 / dt) === 0) { const e = s.ext(); console.log('t', (i * dt).toFixed(2), 'X/w', (e.X / width).toFixed(2), 'mn', ((e.mn[0] - e0.mn[0]) / width).toFixed(2), 'mx', ((e.mx[0] - e0.mn[0]) / width).toFixed(2), 'finger', ((start[0] + width * 4 * i / N - e0.mn[0]) / width).toFixed(2), 'mid', ((mid() - m0) / width).toFixed(2), 'patch', (() => { const g = hand.grips.get(1); if (!g) return '-'; let px = 0; g.pts.forEach((j, q) => px += g.w[q] * s.B.x[3 * j]); return ((px - e0.mn[0]) / width).toFixed(2) + ' n' + g.pts.length; })(), 'regrip', hand.regrips); }
  }
  const moved = (mid() - m0) / width;
  hand.release(1, s.t, 4000); settle(s, 2, 'released');
  console.log('far pull', { peak: +(peak / width).toFixed(2), moved: +moved.toFixed(2), released: +(s.ext().X / width).toFixed(2), inverted: s.inv });
  c.ok('far pull: drawn out, not on and on (longest ≤ 2.6 widths; it was 5.5)', peak <= 2.6 * width, peak / width);
  c.ok('far pull: let go, it gathers back (≤ 1.4 widths)', s.ext().X <= 1.4 * width, s.ext().X / width);
  c.ok('far pull: the body follows the finger (its middle at least 2 widths on)', moved >= 2, moved);
  c.ok('far pull: whole', s.inv <= 3, s.inv);
}
if (which === 'crawl' || which === 'all') {
  for (const k of Object.keys(M.OOZE)) if (process.env['O_' + k]) M.OOZE[k] = Number(process.env['O_' + k]);
  const s = body(); settle(s, Number(process.env.SETTLE ?? 6), 'pre');
  const e0 = s.ext(), R = e0.X / 2, oz = new M.Ooze(s.mesh, R);
  const cen = () => { let x = 0, z = 0; for (let i = 0; i < s.mesh.n; i++) { x += s.B.x[3 * i] / s.mesh.n; z += s.B.x[3 * i + 2] / s.mesh.n; } return [x, z]; };
  const a = cen(), secs = Number(process.env.SECS ?? 8); let maxX = 0;
  for (let k = 0; k < secs / dt; k++) {
    s.step((kk, kt) => oz.step(dt, s.B.x, s.B.B, s.B.adjR, s.B.adjStart, kk, kt, (x, y) => y));
    maxX = Math.max(maxX, s.ext().X);
    if (EVERY && k % EVERY === 0) log(s, 'ooze', `glued ${oz.glue.size} went ${(cen()[0] - a[0]).toFixed(3)}`);
  }
  const b = cen(), went = b[0] - a[0], e1 = s.ext();
  console.log(`crawl: went ${went.toFixed(3)} m (${(went / R).toFixed(1)} R) in ${secs} s, sideways ${(b[1] - a[1]).toFixed(3)}; longest ${(maxX / (2 * R)).toFixed(2)}× its rest length; after W/H ${(e1.W / e1.H).toFixed(2)}; slips ${oz.slips}; inverted ${s.inv}`);
  c.ok('crawl: goes (at least 1 body radius in 8 s)', went / R >= 1 * secs / 8, went / R);
  c.ok('crawl: an arm reaches (at least 1.3× its rest length at its longest)', maxX / (2 * R) >= 1.3, maxX / (2 * R));
  c.ok('crawl: whole (≤ 3 tetrahedra inside out at once)', s.inv <= 3, s.inv);
}
c.done();
