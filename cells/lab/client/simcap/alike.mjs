// Look-alikes: other hands that give the palm sensor the same reading as this one, the wearing known exactly (2026-12-29).
// Three numbers cannot fix five fingers, so every hand has some. As devtools/simcap-collisions.py: hands of every kind are drawn, those with the nearest
// readings are moved as little as possible until theirs is the same, and any that cannot get there, or would run into the puck, are dropped.
import {rng} from './model.js';
import {REACH} from './pose.mjs';
import {fingerFlexion} from './single.mjs';

export const CLOSE = .3;                                       // uT on every axis: about the noise of a quarter second's average
const EASY = [10, 10, 10, ...[0, 1, 2, 3].flatMap(() => [10, 10, 4, 3])];     // how readily each joint is moved, degrees
const squash = (v) => v.map((x) => Math.asinh(x / 30)), clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), gap = (a, b) => Math.hypot(...a.map((v, j) => v - b[j]));

/** any hand: each finger straight, part-way or curled, as often (simcap_live.py even_hands) */
export function anyHand(r) {
  const n = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()), bend = () => [r() * .25, .25 + r() * .5, .75 + r() * .35][Math.floor(3 * r())], t = Math.min(1, bend()), fan = 2 * r() - 1;
  const thumb = t > .75 && r() < .5 ? [25 + 32 * r(), 55 + 35 * r(), 10 + 65 * r()] : [12 + 45 * t, 35 * t + 6 * n(), 5 + 58 * t + 12 * n()];
  const p = [...thumb, ...[-9, -3, 5, 12].flatMap((f) => { const b = bend(), d = 12.5 * n(), pip = clamp(5 + 76 * b - d * 76 / 66, 0, 110); return [4 + 66 * b + d, pip, .64 * pip + 4 * n(), fan * f * (b > .75 ? .2 : 1) + 3 * n()]; })];
  return p.map((v, i) => clamp(v, REACH[i].min, REACH[i].max));
}
/** x of a 3 by 3 system */
function solve3(A, b) {
  const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]), d = det(A);
  return [0, 1, 2].map((j) => det(A.map((row, i) => row.map((v, k) => (k === j ? b[i] : v)))) / d);
}
/** the hand, moved as little as possible until it reads as target; null if it cannot, or if read says null on the way */
export function moveTo(pose, target, read, rounds = 6) {
  let p = pose;
  for (let n = 0; ; n++) {
    const s = read(p); if (!s) return null;
    const miss = target.map((v, j) => v - s[j]);
    if (miss.every((v) => Math.abs(v) < CLOSE)) return p;
    if (n === rounds) return null;
    const beside = p.map((_, i) => { const q = p.slice(); q[i] += 1; return read(q); }); if (!beside.every(Boolean)) return null;
    const J = beside.map((w, i) => w.map((v, j) => (v - s[j]) * EASY[i])), G = [0, 1, 2].map((a) => [0, 1, 2].map((b) => J.reduce((t, row) => t + row[a] * row[b], 0))), top = Math.max(G[0][0], G[1][1], G[2][2]);
    G.forEach((row, a) => { row[a] += 1e-6 * top + 1e-6; });
    const x = solve3(G, miss), d = J.map((row) => row[0] * x[0] + row[1] * x[1] + row[2] * x[2]), cut = Math.min(1, 2.5 / Math.max(...d.map(Math.abs)));
    p = p.map((v, i) => clamp(v + d[i] * cut * EASY[i], REACH[i].min, REACH[i].max));
  }
}
const apart = (a, b) => Math.max(...a.map((v, j) => Math.abs(v - b[j])));
/** hands that read as `pose` does with at least one finger more than .2 away (the same .2 as in the score): {reading, twins: [{pose, fingers, reading, apart}]},
 *  `show` of them, each as unlike this hand and the ones before it as can be */
export function alikes(pose, {read: reads, reach}, {seed = 1, tries = 6000, near = 50, show = 6} = {}) {
  // a magnet within 6 mm of the sensor cannot be simulated: such a hand has no reading, and is left out rather than ending the search
  const read = (p) => { try { return reads(p); } catch (e) { if (e instanceof RangeError) return null; throw e; } };
  const r = rng(seed * 7919 + 3), target = read(pose); if (!target) return {reading: null, twins: []};
  const z = squash(target), here = fingerFlexion(pose), other = (p) => apart(fingerFlexion(p), here) > .2;
  // two kinds of start: any hand at all, and this hand with some of its fingers changed, so that a hand out at an edge is looked for from its own side too
  const some = () => { const h = anyHand(r), keep = [0, 1, 2, 3, 4].map(() => r() < .6); return h.map((v, i) => (keep[i < 3 ? 0 : 1 + ((i - 3) >> 2)] ? pose[i] : v)); };
  const nearest = (n, make) => reach(Array.from({length: n}, make)).filter(other).map((p) => ({p, s: read(p)})).filter(({s}) => s).map(({p, s}) => ({p, d: gap(squash(s), z)})).sort((a, b) => a.d - b.d).slice(0, near);
  // (a finger that runs into the puck is stopped there, and the hand moved again from there)
  const settle = (p) => { for (let n = 0; n < 3 && p; n++) { const q = moveTo(p, target, read); if (!q) return null; [p] = reach([q]); if (gap(p, q) < .5) return q; } return null; };
  const pool = [...nearest(tries * 2 / 3, () => anyHand(r)), ...nearest(tries / 3, some)].map(({p}) => settle(p)).filter((p) => p && other(p)).map((p) => { const fingers = fingerFlexion(p); return {pose: p, fingers, reading: read(p), apart: apart(fingers, here)}; }), twins = [];
  while (twins.length < show && pool.length) { const far = pool.map((t) => Math.min(t.apart, ...twins.map((q) => apart(q.fingers, t.fingers)))), i = far.indexOf(Math.max(...far)); twins.push(...pool.splice(i, 1)); }
  return {reading: target, twins};
}
