// The sleeve on trial, measured (node cells/lab/devtools/piste-sleeve-probe.mjs [query …]): the same extension
// (study=near: the arm out from guard, stopping at 2.0 s, held), one uninterrupted run per variant, the weapon sleeve's
// cloth read back off the card every frame from 1.5 s to 3.0 s. Reported apart: the inside of the elbow (the quarter of
// the sleeve's columns that the bent arm shortens most, within four rows of the elbow), the upper sleeve (its first
// third, from the shoulder), and the whole sleeve:
// - moves against the arm: the path its offset from the skin travels (mm, mean a point), during the extension
//   (1.5–2.0 s) and after the hand has stopped (2.0–3.0 s): a fold that swings and comes back counts both ways;
// - stretch held: the upper sleeve's p90 stretch (its lengths against the pattern's) as the hand stops and a second on:
//   the pull from the shoulder kept, or let go;
// - sharper than the skin: p90 of each point's offset from its four neighbours' middle, less the skin's (mm).
process.env.EXPERIMENT = 'piste'; process.env.READY = '__piste';
const { withWood } = await import('./harness.mjs');
const variants = process.argv.slice(2).length ? process.argv.slice(2).map((q) => [q || 'as is', q]) : [
  ['as is', ''], ['curvature pull ×0.3', '&sleevethick=0.3'], ['curvature pull ×0.3, unfold off', '&sleevethick=0.3&sleeveunfold=0'], ['curvature pull off', '&sleevethick=0'],
];
const T0 = 1.5, STOP = 2.0, T1 = 3.0;
const pct = (a, q) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))] ?? 0; };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], len = (v) => Math.hypot(v[0], v[1], v[2]);
await withWood(async (lab) => {
  for (const [name, q] of variants) {
    const page = await lab.open(`study=near&t=0.1&still&creases=off${q}`, { width: 320, height: 320 });
    await page.waitForTimeout(600);
    await page.evaluate((t) => window.__piste.runFor(t), T0 - 0.1);
    const frames = [];
    for (let k = 0; ; k++) {
      const f = await page.evaluate(() => {
        const p = window.__piste.clothProbe(); if (!p) return null;
        const pc = p.pieces.find((q) => q.kind === 'sleeveW'), n = pc.R * pc.S, o = pc.off * 4;
        return { pc, x: Array.from(p.x.subarray(o, o + n * 4)), a: Array.from(p.a.subarray(o, o + n * 4)), rest: Array.from(p.rest.subarray(o, o + n * 4)) };
      });
      const t = await page.evaluate(() => window.__piste.runFor(0) );
      if (!f) { console.log(name, 'no cloth'); break; }
      frames.push({ t: T0 + k / 60, ...f });
      if (T0 + k / 60 >= T1 - 1e-6) break;
      await page.evaluate(() => window.__piste.runFor(1 / 60));
    }
    await page.close();
    if (!frames.length) continue;
    const { pc } = frames[0], S = pc.S, R = pc.R, J = Math.round(pc.joint * (R - 1));
    const P = (F, k, r, c) => { const i = (r * S + ((c + S) % S)) * 4; return [F[k][i], F[k][i + 1], F[k][i + 2]]; };
    const at = (fr, r, c) => P(fr, 'x', r, c), an = (fr, r, c) => P(fr, 'a', r, c);
    // (the inside of the elbow, as the hand stops: the columns whose skin over the elbow is shortest)
    const stop = frames.find((f) => f.t >= STOP - 1e-6);
    const r0 = Math.max(0, J - 4), r1 = Math.min(R - 1, J + 4);
    const colLen = [...Array(S).keys()].map((c) => { let L = 0; for (let r = r0; r < r1; r++) L += len(sub(an(stop, r + 1, c), an(stop, r, c))); return [L, c]; }).sort((a, b) => a[0] - b[0]);
    const innerCols = new Set(colLen.slice(0, Math.ceil(S / 4)).map((v) => v[1]));
    const sets = { 'inside elbow': [], 'upper sleeve': [], 'whole sleeve': [] };
    for (let r = 0; r < R; r++) for (let c = 0; c < S; c++) {
      sets['whole sleeve'].push([r, c]); if (r <= R * 0.33) sets['upper sleeve'].push([r, c]);
      if (r >= r0 && r <= r1 && innerCols.has(c)) sets['inside elbow'].push([r, c]);
    }
    const path = (pts, from, to) => {
      let L = 0; const fs = frames.filter((f) => f.t >= from - 1e-6 && f.t <= to + 1e-6);
      for (let k = 1; k < fs.length; k++) for (const [r, c] of pts) L += len(sub(sub(at(fs[k], r, c), an(fs[k], r, c)), sub(at(fs[k - 1], r, c), an(fs[k - 1], r, c))));
      return (1000 * L) / pts.length;
    };
    const stretch = (fr, pts) => { const v = []; for (const [r, c] of pts) { const i = (r * S + c) * 4; if (r + 1 < R && fr.rest[i] > 0) v.push(len(sub(at(fr, r + 1, c), at(fr, r, c))) / fr.rest[i]); if (fr.rest[i + 2] > 0) v.push(len(sub(at(fr, r, c + 1), at(fr, r, c))) / fr.rest[i + 2]); } return pct(v, 0.9); };
    const sharp = (fr, pts) => { const v = []; for (const [r, c] of pts) if (r > 0 && r < R - 1) { const lap = (F) => len(sub(F(fr, r, c), [0, 1, 2].map((k) => (F(fr, r + 1, c)[k] + F(fr, r - 1, c)[k] + F(fr, r, c + 1)[k] + F(fr, r, c - 1)[k]) / 4))); v.push(lap(at) - lap(an)); } return 1000 * pct(v, 0.9); };
    // (a tremor or a sway: the same path taken a frame at a time, two at a time, and start to end)
    const lag = (pts, from, to, g) => { let L = 0; const fs = frames.filter((f) => f.t >= from - 1e-6 && f.t <= to + 1e-6); for (let k = g; k < fs.length; k += g) for (const [r, c] of pts) L += len(sub(sub(at(fs[k], r, c), an(fs[k], r, c)), sub(at(fs[k - g], r, c), an(fs[k - g], r, c)))); return (1000 * L) / pts.length; };
    const ie = sets['inside elbow'];
    console.log(`  inside elbow after the stop, path by 1 frame ${lag(ie, STOP, T1, 1).toFixed(1)} mm, by 2 ${lag(ie, STOP, T1, 2).toFixed(1)}, by 6 ${lag(ie, STOP, T1, 6).toFixed(1)}, start to end ${lag(ie, STOP, T1, 60).toFixed(1)}`);
    { let L = 0; const fs = frames.filter((f) => f.t >= STOP - 1e-6); for (let k = 1; k < fs.length; k++) for (const [r, c] of ie) L += len(sub(an(fs[k], r, c), an(fs[k - 1], r, c))); console.log(`  the arm itself (the skin under the inside elbow) after the stop: ${(1000 * L / ie.length).toFixed(1)} mm`); }
    const late = frames.find((f) => f.t >= STOP + 1 - 1e-6) ?? frames[frames.length - 1];
    console.log(`\n${name}  (sleeve ${R}×${S}, elbow row ${J})`);
    for (const [k, pts] of Object.entries(sets)) console.log(`  ${k.padEnd(13)} moves against the arm: extending ${path(pts, T0, STOP).toFixed(1)} mm, after the stop ${path(pts, STOP, T1).toFixed(1)} mm · sharper than the skin ${sharp(stop, pts).toFixed(2)} mm`);
    console.log(`  upper sleeve stretch p90: at the stop ${(100 * (stretch(stop, sets['upper sleeve']) - 1)).toFixed(1)}%, a second on ${(100 * (stretch(late, sets['upper sleeve']) - 1)).toFixed(1)}%`);
  }
});
