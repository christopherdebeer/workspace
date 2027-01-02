/**
 * Flights of steps (planned in ways.ts), drawn: a cell of steps or a landing at a time, each on its own stonework down to the
 * floor it stands on. On an open side there's a wall that climbs with the steps; against rock or a house, there's none.
 */
import { at, add, mul, norm, rng, hash, chance, quad, box, wall, doorIn, pot, tint, MAT, UP, TRIM, RUB, PAVE, GERAN, GREEN, type V3, type Frame, type Col } from './kit';
import { sideOf } from './stone';

/** how many steps to a cell; how high the wall beside them is, over them and beside the lowest */
const STEPS = 13, RAIL = 0.22, KERB = 0.05, THICK = 0.11, TREAD: Col = [198, 184, 158];

/** a cell of steps up to its side s. `l`, `r`: what's at its left and right as you climb (0 a drop, 1 something it's built
 * against, 2 the floor it stands on); `foot`: it's the lowest */
export function steps(x: number, y: number, z: number, s: number, base: number, l: number, r: number, foot: number) {
  // (left as you climb is the frame's right: it faces back down at you)
  const F = sideOf(x, y, z, s), R = rng(hash(x, y, z, s, 12)), a0 = r === 1 ? -0.06 : THICK, a1 = l === 1 ? 1.06 : 1 - THICK, n = STEPS;
  for (let k = 0; k < n; k++) {
    const t0 = k / n - 1, t1 = (k + 1) / n - 1, h = (k + 1) / n, c = tint(TREAD, 0.07, R), worn = R() * 0.006, out = R() * 0.006;
    quad(F, [a1, h - 0.02, t0], [a0, h - 0.02, t0], [a0, k / n, t0], [a1, k / n, t0], [0, 0, -1], tint(RUB, 0.1, R), MAT.trim);
    box(F, a0, a1, h - 0.022, h - worn, t0 - 0.01 - out, t1 + 0.012, c, MAT.trim, 255, 1 | 2 | 16);
  }
  const low = base === y;
  for (const [side, a] of [[r, 0], [l, 1 - THICK]]) {
    if (side === 1) continue; const h = side === 2 && low ? KERB : RAIL, b = base - y, c = 1 / Math.SQRT2;
    quad(F, [a + THICK, b, -1], [a + THICK, b, 0], [a + THICK, 1 + h, 0], [a + THICK, h, -1], [1, 0, 0], RUB, MAT.rubble); quad(F, [a, b, 0], [a, b, -1], [a, h, -1], [a, 1 + h, 0], [-1, 0, 0], RUB, MAT.rubble);
    const S: Frame = { o: at(F, a, h, -1), r: F.r, u: norm(add(mul(UP, c), mul(F.n, -c))), n: norm(add(mul(UP, c), mul(F.n, c))) }; box(S, -0.018, THICK + 0.018, -0.005, 0.03, 0, Math.SQRT2, TRIM, MAT.trim);
    // (where it starts, or its wall grows: a post)
    if (foot || h === RAIL) { const q = foot ? h + 0.1 : 0; if (foot) { box(F, a - 0.02, a + THICK + 0.02, b, q, -1.02, -0.88, RUB, MAT.rubble, 255, 8); box(F, a - 0.035, a + THICK + 0.035, q, q + 0.035, -1.035, -0.865, TRIM, MAT.trim); if (h === RAIL && R() < 0.5) pot(at(F, a + THICK / 2, q + 0.035, -0.95), 0.09, R, R() < 0.5 ? GERAN : GREEN); } }
  }
}
/** a landing at y. `sides`: what each leads to (0 a drop, 1 something it's built against, 2 the way on) */
export function landing(x: number, y: number, z: number, base: number, sides: number[]) {
  const R = rng(hash(x, y, z, 14)); quad(sideOf(x, y, z, 2), [-0.0, 0, 0], [1, 0, 0], [1, 0, -1], [0, 0, -1], [0, 1, 0], PAVE, MAT.paving); let door = false;
  sides.forEach((w, s) => {
    if (w) return; const F = sideOf(x, base, z, s), h = y - base, t = 0.12;
    // (under a high one there's room for a store)
    if (!door && h >= 1 && chance(x, z, s, 15) < 0.6) { door = true; const o = { x: 0.36, y: 0.04, w: 0.28, h: 0.62, arch: true, kind: 'door' as const }; wall(F, 0, 1, 0, h, [o], RUB, MAT.rubble, 1); doorIn(F, o, R, { shutter: TRIM, door: [58, 92, 74], lit: 0, shut: 0 }); }
    else quad(F, [0, 0, 0], [1, 0, 0], [1, h, 0], [0, h, 0], [0, 0, 1], RUB, MAT.rubble);
    box(F, 0, 1, h, h + RAIL, -t, 0, RUB, MAT.rubble, 255, 4 | 8); box(F, -0.02, 1.02, h + RAIL, h + RAIL + 0.035, -t - 0.02, 0.02, TRIM, MAT.trim, 255, 8);
    if (R() < 0.5) pot(at(F, 0.25 + R() * 0.5, h + RAIL + 0.035, -t / 2), 0.09, R, R() < 0.5 ? GERAN : GREEN);
  });
}
/** posts either side of where a flight leaves a walled edge */
export function posts(x: number, y: number, z: number, s: number) {
  const F = sideOf(x, y, z, s), P: V3 = [0.15, 0.4, 0.15]; for (const a of [-0.02, 1 - P[0] + 0.02]) { box(F, a, a + P[0], 0, P[1], -P[2] + 0.01, 0.01, RUB, MAT.rubble, 255, 8); box(F, a - 0.02, a + P[0] + 0.02, P[1], P[1] + 0.04, -P[2] - 0.01, 0.03, TRIM, MAT.trim); }
}
