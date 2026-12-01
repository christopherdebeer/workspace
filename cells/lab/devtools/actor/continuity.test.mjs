// The actor's head never snaps (research.md, 7n). Before 7n, take 4's head re-aimed its share of the turn at each new
// target in one frame: frames 49→50 (the door), 56→57 (back to the Stranger), 65→66 (the book) of shot 8. Every actor
// take is resolved over shot 8's 72 frames (3 s at 24 fps) with stand-in target directions; the head may change by at
// most 0.05 rad (about 3°) a frame; seeking in any order gives what playing gives; and the old mechanism, simulated,
// fails the same bound (so the test can see the fault it guards against).
// (node --test cells/lab/devtools/actor/continuity.test.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const dir = new URL('../../client/dialogue/', import.meta.url).pathname;
const out = await build({ stdin: { contents: "export * from './takes';", resolveDir: dir, loader: 'ts' }, bundle: true, write: false, format: 'esm', platform: 'node' });
const T = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
const SECS = 3, N = 72, MAX = 0.05;
// (stand-in directions at the shot's own magnitudes: the Stranger to his left and a little up, the door to his front right, the book the rest)
const DIR = { stranger: [1.3, 0.25], door: [-0.9, 0.3], book: [0, 0] };       // (the Stranger about 1.3 rad round, as in shot 8)
const angles = (k) => [DIR[k.face][0] * (k.share ?? 0), DIR[k.face][1] * (k.share ?? 0)];
const pose = (take, u) => { const a = T.attentionAt(take.actor, u, SECS); return T.headAt(a.heads, u, SECS, angles); };
const actorTakes = T.TAKES.filter((t) => t.actor);
test('every actor take: the head changes by at most 0.05 rad a frame', () => {
  assert.ok(actorTakes.length >= 3);
  for (const take of actorTakes) {
    let prev = pose(take, 0);
    for (let f = 1; f < N; f++) {
      const p = pose(take, f / (N - 1)); const d = Math.hypot(p[0] - prev[0], p[1] - prev[1]);
      assert.ok(d <= MAX, `take ${take.id}: frame ${f - 1}→${f} moved ${d.toFixed(3)} rad`); prev = p;
    }
  }
});
test("take 4x: Astra's three frame pairs are continuous", () => {
  const take = actorTakes.find((t) => t.id === '4x');
  for (const [a, b] of [[49, 50], [56, 57], [65, 66]]) {
    const p = pose(take, a / (N - 1)), q = pose(take, b / (N - 1));
    assert.ok(Math.hypot(q[0] - p[0], q[1] - p[1]) <= MAX, `frames ${a}→${b}`);
  }
});
test('seeking in any order gives what playing gives', () => {
  for (const take of actorTakes) {
    const play = Array.from({ length: N }, (_, f) => pose(take, f / (N - 1)));
    const order = Array.from({ length: N }, (_, f) => f).sort(() => Math.random() - 0.5);
    for (const f of order) assert.deepEqual(pose(take, f / (N - 1)), play[f]);
  }
});
test('the old mechanism (the share re-aimed at each new target in one frame) fails the bound', () => {
  const old = (u) => { const a = T.attentionAt(actorTakes.find((t) => t.id === '4x').actor, u, SECS); return [DIR[a.look][0] * 0.45, DIR[a.look][1] * 0.45]; };
  let worst = 0, prev = old(0);
  for (let f = 1; f < N; f++) { const p = old(f / (N - 1)); worst = Math.max(worst, Math.hypot(p[0] - prev[0], p[1] - prev[1])); prev = p; }
  assert.ok(worst > MAX, `the simulated old mechanism's worst frame moved ${worst.toFixed(3)} rad`);
});
