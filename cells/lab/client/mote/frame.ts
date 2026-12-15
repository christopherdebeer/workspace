/**
 * Mote: the creature's frame. The creature is always solved at the one size its feel was tuned at (the mesh's own);
 * what grows or shrinks is the world about it. A point of the world (true, metres) is a point of the creature's
 * frame (sim) by
 *
 *   true = O + S · sim
 *
 * S is the creature's size against its mesh, O where the frame's origin lies in the world. The solvers meet the world
 * in the frame: the floor's waves made over (each wave's number times S, its height over S, its phase from O, and a
 * lift for O's height) and the grains near it, their places and radii over S. Everything else (the critters, the
 * food, the drawing) stays in the world, and meets the creature's points made true.
 *
 * A change of size keeps the creature's middle where it is in the frame (and so in the world): O moves, and the
 * world's image in the frame grows or shrinks about it.
 */
import type { World } from './world';

export class Frame {
  S = 1;
  O: [number, number, number] = [0, 0, 0];
  /** the world as the solvers meet it: its waves (four, then the lift) and the grains near the creature, in the frame */
  readonly sim: World;

  constructor(readonly world: World) {
    this.sim = { ...world, waves: new Float32Array(20), grains: new Float32Array(0) };
    this.update();
  }

  /** start the frame afresh: size S, origin O */
  reset(S: number, O: [number, number, number]) { this.S = S; this.O = [O[0], O[1], O[2]]; this.update(); }
  /** a new size, about `c` (a point in the frame: the creature's middle), which stays put */
  resize(S: number, c: ArrayLike<number>) {
    const t = this.toTrue(c);
    this.S = S;
    this.O = [t[0] - S * c[0], t[1] - S * c[1], t[2] - S * c[2]];
    this.update();
  }
  /** the waves and grains in the frame, from the world's */
  update() {
    const W = this.world.waves, w = this.sim.waves, S = this.S, O = this.O;
    for (let k = 0; k < 16; k += 4) {
      w[k] = W[k] * S; w[k + 1] = W[k + 1] * S; w[k + 2] = W[k + 2] / S;
      w[k + 3] = (W[k + 3] + W[k] * O[0] + W[k + 1] * O[2]) % (2 * Math.PI);
    }
    w[16] = -O[1] / S;
    this.grains();
  }
  /** the grains the world has gathered near the creature, into the frame */
  grains() {
    const G = this.world.grains, g = new Float32Array(G.length), S = this.S, O = this.O;
    for (let q = 0; q < G.length; q += 4) { g[q] = (G[q] - O[0]) / S; g[q + 1] = (G[q + 1] - O[1]) / S; g[q + 2] = (G[q + 2] - O[2]) / S; g[q + 3] = G[q + 3] / S; }
    this.sim.grains = g;
  }

  toTrue(p: ArrayLike<number>): number[] { return [this.O[0] + this.S * p[0], this.O[1] + this.S * p[1], this.O[2] + this.S * p[2]]; }
  toSim(p: ArrayLike<number>): [number, number, number] { return [(p[0] - this.O[0]) / this.S, (p[1] - this.O[1]) / this.S, (p[2] - this.O[2]) / this.S]; }
  /** every point of `x` (frame, flat xyz) into `out` (world) */
  allTrue(x: ArrayLike<number>, out: Float64Array) {
    const S = this.S, [a, b, c] = this.O;
    for (let i = 0; i < out.length; i += 3) { out[i] = a + S * x[i]; out[i + 1] = b + S * x[i + 1]; out[i + 2] = c + S * x[i + 2]; }
    return out;
  }
}
