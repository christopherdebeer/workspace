import { BEE, BLUE, COPPER, WHITE } from '../life';

/** The solid insects: which kind each model is, and which of the wing maps (wings.ts) are its forewing and hindwing. */
export const SOLID = [
  { kind: BLUE, name: 'blue', wings: 2, abdomen: 1, fringe: 1 },
  { kind: BEE, name: 'bee', wings: 2, abdomen: 1, fringe: 1 },
  { kind: WHITE, name: 'white', wings: 0, abdomen: 1.06, fringe: 0.4 },
  { kind: COPPER, name: 'copper', wings: 4, abdomen: 1.2, fringe: 0.7 },
];
/** The honeybee's place among them: the one that is not a butterfly. */
export const BEE_MODEL = 1;
/** A kind's place among them; -1: only ever a card. */
export const modelOf = (kind: number) => SOLID.findIndex((s) => s.kind === kind);
