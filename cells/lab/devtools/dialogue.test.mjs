// A Dialogue, on its own (no page): every shot's subject placed in its camera across the shot, the framing it
// actually gets named from the frame's height at the subject (ECU < 0.3 m, CU < 0.48, MCU < 0.75, medium < 1.3,
// wider beyond), whether it stays in frame, whether the carriage hides it; the train's braking, the doors, and how
// fast the lines have to be said. The sheet as written is measured beside it, for the record, and only the
// revised film (client/dialogue/revisions.ts) has to pass.
// (node cells/lab/devtools/dialogue.test.mjs [--quiet])
import { build } from 'esbuild';
import { checks } from './harness.mjs';
const dir = new URL('../client/dialogue/', import.meta.url).pathname;
const quiet = process.argv.includes('--quiet');

/** the blockout's modules, as written or revised (revisions.ts reads the flag as it loads) */
async function load(rev) {
  const out = await build({ stdin: { contents: `export const MODE = '${rev ? 'revised' : 'as written'}';\nexport * from './world'; export * from './shots'; export * from './m'; export * from './revisions';`, resolveDir: dir, loader: 'ts' }, bundle: true, write: false, format: 'esm', platform: 'node' });
  globalThis.__dialogueRev = rev;
  return import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
}

const SIZES = [['ECU', 0.3], ['CU', 0.48], ['MCU', 0.75], ['Medium', 1.3], ['Wide', Infinity]];
const sizeOf = (h) => SIZES.find(([, m]) => h < m)[0];
/** the size the Camera column asks for, at the start and the end of the shot */
const asked = (size) => {
  const m = /^(ECU|MCU|CU|Medium)(?: to (ECU|MCU|CU))?/.exec(size);
  return m ? [m[1], m[2] ?? m[1]] : null;
};

/** does the segment a→b pass through a box (yaw 0: the carriage's own boxes are all square to it)? */
function hits(a, b, box) {
  let t0 = 0, t1 = 1;
  for (let k = 0; k < 3; k++) {
    const lo = box.c[k] - box.s[k] / 2, hi = box.c[k] + box.s[k] / 2, d = b[k] - a[k];
    if (Math.abs(d) < 1e-9) { if (a[k] < lo || a[k] > hi) return false; continue; }
    let u = (lo - a[k]) / d, v = (hi - a[k]) / d;
    if (u > v) [u, v] = [v, u];
    t0 = Math.max(t0, u); t1 = Math.min(t1, v);
    if (t0 > t1) return false;
  }
  return t1 > 0.02 && t0 < 0.97;
}

function measure(M) {
  const { SHOTS, STARTS, shotCam, state, carriage, lookAt, perspective, mul, vfovFor, project, sub, norm, dot, WALL } = M;
  const solid = carriage().filter((b) => b.tag === 'int' && !b.mesh?.startsWith('window'));
  const rows = [];
  SHOTS.forEach((s, i) => {
    if (s.cam === 'BLACK' || s.setup === 'Insert') return;
    const who = s.setup === 'William single' || s.setup === 'Platform' ? ['william'] : s.setup === 'Stranger single' ? ['stranger'] : s.setup === 'Reflection' && !s.says.some((l) => /^[A-Z ]+:/.test(l)) ? [] : ['william', 'stranger'];
    const mirror = s.setup === 'Reflection';
    const samples = [];
    for (let u = 0.05; u < 0.96; u += 0.05) {
      const t = STARTS[i] + u * s.secs, cam = shotCam(i, u), st = state(t);
      const vp = mul(perspective(vfovFor(cam.mm), 2.39, 0.03, 300), lookAt(cam.eye, cam.target, [0, 1, 0]));
      const fwd = norm(sub(cam.target, cam.eye));
      const per = who.map((k) => {
        let p = st.heads[k];
        if (!p) return { inFrame: false, hidden: false, h: NaN };
        if (mirror) p = [p[0], p[1], 2 * WALL - p[2]];
        const q = project(vp, p), depth = dot(sub(p, cam.eye), fwd);
        const inFrame = !!q && Math.abs(q[0]) <= 0.9 && Math.abs(q[1]) <= 0.9;
        // (seen in the glass, the carriage between the camera and the pane is what could hide it)
        const to = mirror ? [p[0], p[1], WALL - 0.04] : p;
        const hidden = solid.some((b) => hits(cam.eye, to, b));
        return { inFrame, hidden, h: 2 * depth * Math.tan(vfovFor(cam.mm) / 2) };
      });
      samples.push({ u, per });
    }
    const frac = (f) => samples.filter((x) => x.per.every(f)).length / samples.length;
    const first = samples[1].per[0], last = samples[samples.length - 2].per[0];
    rows.push({
      n: s.n, setup: s.setup, cam: s.cam, mm: s.mm, size: s.size, secs: s.secs, who,
      inFrame: who.length ? frac((p) => p.inFrame) : 1,
      inFrameUntil: (() => { const k = samples.findIndex((x) => !x.per.every((p) => p.inFrame)); return k < 0 ? 1 : samples[k].u; })(),
      clear: who.length ? frac((p) => !p.hidden) : 1,
      got: first && Number.isFinite(first.h) ? [sizeOf(first.h), sizeOf(last.h)] : null,
      h: first ? [first.h, last.h] : null,
      want: who.length === 1 ? asked(s.size) : null,
    });
  });
  return rows;
}

function table(label, rows) {
  if (quiet) return;
  console.log(`\n${label}`);
  console.log(' shot  setup             cam  lens  asked        got (frame height)          in frame  clear');
  for (const r of rows) {
    const want = r.want ? (r.want[0] === r.want[1] ? r.want[0] : r.want.join('→')) : '·';
    const got = r.got ? `${r.got[0] === r.got[1] ? r.got[0] : r.got.join('→')} (${r.h.map((x) => x.toFixed(2)).join('→')} m)` : '·';
    console.log(` ${String(r.n).padStart(3)}   ${r.setup.padEnd(17)} ${r.cam.padEnd(4)} ${String(r.mm).padStart(3)}   ${want.padEnd(12)} ${got.padEnd(27)} ${(r.inFrame * 100).toFixed(0).padStart(5)}%  ${(r.clear * 100).toFixed(0).padStart(4)}%`);
  }
}

const words = (s) => s.says.filter((l) => !/^\(beat\)$|^\.\.\.$/.test(l)).join(' ').replace(/^[A-Z ]+:/gm, '').split(/\s+/).filter((w) => /[a-z]/i.test(w)).length;
const speaks = (s) => s.says.some((l) => /^[A-Z ]+:/.test(l));

const W = await load(false), R = await load(true);
const was = measure(W), now = measure(R);
table('As written', was);
table('Revised', now);

const c = checks();
const byN = (rows, n) => rows.find((r) => r.n === n);

// (the record: what the sheet as written gets wrong, so the revisions stay honest)
c.ok('as written, the close-ups on 85mm in the bay are extreme close-ups', [9, 11, 17, 19].every((n) => byN(was, n).got[0] === 'ECU'), [9, 11, 17, 19].map((n) => byN(was, n).got));
c.ok('as written, William leaves C2’s frame early in shot 22', byN(was, 22).inFrameUntil < 0.5, byN(was, 22).inFrameUntil);
c.ok('as written, William is out of C6’s frame before shot 26 ends', byN(was, 26).inFrame < 0.8, byN(was, 26).inFrame);

// the revised film
for (const r of now) {
  // (where the subject travels, toward the lens in 22 and 5, away from it in 26, the size asked is the one it starts at)
  // (and in 5 the Stranger stands toward the lens: his head comes 20 cm nearer as it goes over his feet, and out of the top)
  const travels = r.n === 22 || r.n === 26 || r.n === 5;
  if (r.want) c.ok(`shot ${r.n} (${r.setup}, ${r.cam}, ${r.mm}mm) frames ${travels ? `${r.want[0]} as it starts` : r.want.join(' to ')}`, r.got && r.got[0] === r.want[0] && (travels || r.got[1] === r.want[1]), r.got);
  // (William leaves past the camera at the end of 22; the Stranger rises out of the top of 5 as he stands)
  const until = { 22: 0.75, 5: 0.55 }[r.n];
  const need = until ?? (r.setup === 'Wide' ? 0.75 : 1), saw = until ? r.inFrameUntil : r.inFrame;
  c.ok(`shot ${r.n}: ${r.who.join(' and ') || 'the glass'} in frame ${until ? `until ${until * 100}% of the way through` : need < 1 ? `for ${need * 100}% of it` : 'throughout'}`, saw >= need - 1e-9, saw);
  if (r.setup !== 'Wide' && r.who.length) c.ok(`shot ${r.n}: the carriage doesn’t hide ${r.who.join(' or ')}`, r.clear >= 0.9, r.clear);
}
// the train: braking a train can do, still before the doors open, moving as William stands
{
  const { SHOTS, STARTS, TOTAL, travelled, speedAt, BEATS, state } = R;
  let worst = 0;
  for (let t = 0.1; t < TOTAL - 0.1; t += 0.05) { const a = (speedAt(t + 0.05) - speedAt(t - 0.05)) / 0.1; if (STARTS[BEATS.arrive - 1] + 0.2 < t) worst = Math.min(worst, a); }
  c.ok('the train brakes at no more than 1.5 m/s² into Waverley', worst > -1.5, worst);
  const t22 = STARTS[BEATS.leaves - 1];
  c.ok('the train is still moving as shot 22 begins (William gets up as it slows)', speedAt(t22 + 0.2) > 0.5, speedAt(t22 + 0.2));
  c.ok('and stopped before shot 22 ends', speedAt(t22 + SHOTS[BEATS.leaves - 1].secs - 0.3) < 0.05, speedAt(t22 + SHOTS[BEATS.leaves - 1].secs - 0.3));
  let open = true;
  for (let t = STARTS[BEATS.doors - 1]; t < STARTS[BEATS.departs - 1]; t += 0.1) if (state(t).doors > 0.01 && speedAt(t) > 0.05) open = false;
  c.ok('the doors open only with the train stopped', open);
  c.ok('the train is travelling forwards throughout', (() => { for (let t = 0.1; t < TOTAL; t += 0.1) if (travelled(t) < travelled(t - 0.1) - 1e-6) return false; return true; })());
}
// the lines on the blocking: said by someone there, within reach of the man they're said to, and (the Stranger,
// who seeks the conversation) facing him; William may keep his eyes on his book, which is the point of 7
function cueChecks(M) {
  const out = [];
  for (const c of M.CUES.filter((x) => !x.sound && (x.who === 'WILLIAM' || x.who === 'STRANGER'))) {
    const t = (c.from + c.to) / 2, st = M.state(t), n = M.SHOTS[M.shotAt(t)].n;
    const me = c.who === 'WILLIAM' ? st.william : st.stranger, them = c.who === 'WILLIAM' ? st.stranger : st.william;
    const d = me && them ? Math.hypot(me.x - them.x, me.z - them.z) : Infinity;
    out.push({ n, who: c.who, text: c.text, there: !!me, d, faces: c.who !== 'STRANGER' || me.sit < 0.9 || Math.abs(me.head ?? 0) > 0.1 });
  }
  return out;
}
{
  const was = cueChecks(W), now = cueChecks(R);
  c.ok('as written, the Stranger says “excuse me” from 1.5 m away, still walking', was.some((x) => x.n === 6 && x.who === 'STRANGER' && x.d > 1.2), was.filter((x) => x.n === 6).map((x) => x.d.toFixed(2)));
  for (const x of now) {
    c.ok(`shot ${x.n}: ${x.who.toLowerCase()} is there and within reach (1.2 m: the aisle beside his seat) to say “${x.text}”`, x.there && x.d <= 1.2, x.d);
    if (!x.faces) c.ok(`shot ${x.n}: the Stranger faces William to say “${x.text}”`, false);
  }
  c.ok('the Stranger faces William for every line he says to him seated', now.every((x) => x.faces));
}

// the lines: no more than three words a second
for (const s of R.SHOTS.filter(speaks)) c.ok(`shot ${s.n}: ${words(s)} words in ${s.secs} s (${(words(s) / s.secs).toFixed(1)}/s)`, words(s) / s.secs <= 3.0, words(s) / s.secs);
c.done();
