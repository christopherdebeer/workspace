import { BEE, BLUE, BUMBLE, COPPER, HOVER, WHITE } from '../life';

type V3 = [number, number, number];
/** Six legs, the front pair first: where each hip is (x of the middle pair, forward by `step`), how far out and high
 *  hips and knees are, how far out the feet, each pair further out by `splay` and further back by `back`. */
export interface Legs { x: number; step: number; hip: [number, number]; knee: [number, number]; foot: number; splay: number; back: number; ankle: number; r: number; hind: number }
export interface Plan {
  /** abdomen, thorax and head: each a centre and its radii */
  a: V3; ar: V3; t: V3; tr: V3; h: V3; hr: V3;
  /** hairs on the thorax, head and abdomen: how many, how long; how thick; how upright */
  coat: { counts: V3; lengths: V3; width: number; stand: number };
  /** each side's clear wings, the forewing first: its root, how far it reaches (back, out), how far it drops, its
   *  half-width, how far that lies square to it (1) and not to the body (0) */
  wings: { root: V3; reach: [number, number]; drop: number; width: number; square: number }[];
  /** how far forward the wings swing to fly (radians) */
  sweep: number;
}

const HONEY: Plan = {
  a: [-0.405, 0, 0.26], ar: [0.44, 0.203, 0.19], t: [0.035, 0, 0.292], tr: [0.258, 0.216, 0.213], h: [0.355, 0, 0.248], hr: [0.166, 0.178, 0.16],
  coat: { counts: [6600, 600, 10500], lengths: [0.047, 0.021, 0.027], width: 0.00145, stand: 0.65 },
  wings: [
    { root: [0.135, 0.124, 0.445], reach: [0.91, 0.255], drop: 0.103, width: 0.144, square: 0 },
    { root: [0.055, 0.124, 0.445], reach: [0.68, 0.342], drop: 0.14, width: 0.108, square: 0 },
  ],
  sweep: 0.98,
};
// (round and deep, in a long, upright pile that hides where its thorax ends and its abdomen begins)
const BUMBLEBEE: Plan = {
  a: [-0.345, 0, 0.335], ar: [0.41, 0.27, 0.245], t: [0.075, 0, 0.385], tr: [0.245, 0.225, 0.215], h: [0.36, 0, 0.3], hr: [0.13, 0.145, 0.145],
  coat: { counts: [10500, 1500, 14500], lengths: [0.1, 0.055, 0.085], width: 0.0017, stand: 0.95 },
  wings: [
    { root: [0.115, 0.15, 0.565], reach: [0.84, 0.36], drop: 0.05, width: 0.135, square: 0.5 },
    { root: [0.04, 0.15, 0.555], reach: [0.58, 0.36], drop: 0.08, width: 0.095, square: 0.5 },
  ],
  sweep: 0.85,
};
// (flat-bellied and nearly bare; a fly: one pair of wings, held half open)
const HOVERFLY: Plan = {
  a: [-0.36, 0, 0.205], ar: [0.43, 0.19, 0.082], t: [0.13, 0, 0.245], tr: [0.215, 0.17, 0.155], h: [0.415, 0, 0.235], hr: [0.074, 0.16, 0.136],
  coat: { counts: [2600, 260, 1500], lengths: [0.03, 0.02, 0.012], width: 0.0011, stand: 0.8 },
  wings: [{ root: [0.12, 0.115, 0.335], reach: [0.7, 0.5], drop: 0.035, width: 0.145, square: 1 }],
  sweep: 0.64,
};
const BUTTERFLY_LEGS: Legs = { x: 0.16, step: 0.065, hip: [0.045, 0.17], knee: [0.141, 0.14], foot: 0.15, splay: 0.042, back: 0.14, ankle: 0.023, r: 0.009, hind: 0.009 };

/** The solid insects: which kind each model is; a butterfly's wing maps (wings.ts: its forewing, then its hindwing);
 *  its legs; the bees' and the fly's plan. */
export const SOLID: { kind: number; name: string; wings: number; abdomen: number; fringe: number; legs: Legs; plan?: Plan }[] = [
  { kind: BLUE, name: 'blue', wings: 2, abdomen: 1, fringe: 1, legs: BUTTERFLY_LEGS },
  { kind: BEE, name: 'bee', wings: 2, abdomen: 1, fringe: 1, plan: HONEY, legs: { x: 0.035, step: 0.128, hip: [0.115, 0.22], knee: [0.277, 0.195], foot: 0.24, splay: 0.073, back: 0.23, ankle: 0.043, r: 0.018, hind: 0.026 } },
  { kind: WHITE, name: 'white', wings: 0, abdomen: 1.06, fringe: 0.4, legs: BUTTERFLY_LEGS },
  { kind: COPPER, name: 'copper', wings: 4, abdomen: 1.2, fringe: 0.7, legs: BUTTERFLY_LEGS },
  { kind: BUMBLE, name: 'bumblebee', wings: 2, abdomen: 1, fringe: 1, plan: BUMBLEBEE, legs: { x: 0.075, step: 0.125, hip: [0.13, 0.27], knee: [0.335, 0.255], foot: 0.3, splay: 0.08, back: 0.24, ankle: 0.046, r: 0.021, hind: 0.032 } },
  { kind: HOVER, name: 'hoverfly', wings: 2, abdomen: 1, fringe: 1, plan: HOVERFLY, legs: { x: 0.13, step: 0.085, hip: [0.085, 0.17], knee: [0.215, 0.175], foot: 0.19, splay: 0.06, back: 0.205, ankle: 0.03, r: 0.0115, hind: 0.013 } },
];
/** A kind's place among them; -1: only ever a card. */
export const modelOf = (kind: number) => SOLID.findIndex((s) => s.kind === kind);
/** How high its head is, in its own size: what following it focuses on. */
export const headHeight = (kind: number) => SOLID[modelOf(kind)]?.plan?.h[2] ?? 0.23;
