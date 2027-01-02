/**
 * What walls make of the ground they stand round: how far off they are, each of the four ways along a level. Three ways
 * or more within COURT is a court; on the ground, walled three ways within FAR and wide between two facing walls, a
 * harbour; and water stands in either, where nothing's near.
 */
export type Look = (x: number, y: number, z: number) => boolean;
/** the four sides: +x −x +z −z, as (dx, dz) */
export const SIDES: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
/** how far an empty cell's court reaches, each way along its level */
export const COURT = 6;
/** how far along the ground a cell looks for the walls of a harbour, and how wide a basin between two facing walls
 * has to be to be one */
export const FAR = 10, HARBOUR_WIDE = 9;

/** how many of the four ways along its level, from a cell, meet stone within COURT */
export function courtAt(has: Look, x: number, y: number, z: number): number {
  let n = 0;
  for (const [dx, dz] of SIDES) for (let d = 1; d <= COURT; d++) if (has(x + dx * d, y, z + dz * d)) { n++; break; }
  return n;
}
/** an empty cell on the ground in a harbour: open water right up to its walls */
export function harbourAt(has: Look, x: number, z: number): boolean {
  if (has(x, 1, z)) return false;
  const d = SIDES.map(([dx, dz]) => { let k = 1; while (k <= FAR && !has(x + dx * k, 0, z + dz * k)) k++; return k; });
  const wide = (d[0] <= FAR && d[1] <= FAR && d[0] + d[1] - 1 >= HARBOUR_WIDE) || (d[2] <= FAR && d[3] <= FAR && d[2] + d[3] - 1 >= HARBOUR_WIDE);
  return wide && d.filter((k) => k <= FAR).length >= 3;
}
/** the boat moored in a cell of harbour water, or 0: along a straight quay, in about one space in three, and never two
 * side by side. 1 or 2 lies with its bow to the quay, 3 or 4 alongside it; odd or even, its colour */
export function mooredAt(has: Look, x: number, z: number): number {
  const at = SIDES.map(([dx, dz]) => has(x + dx, 0, z + dz)), n = at.filter(Boolean).length;
  if (n !== 1) return 0;
  const draw = (a: number, c: number) => { let h = Math.imul(a + 509, 0x27d4eb2d) ^ Math.imul(c + 1021, 0x165667b1); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); return (h ^ (h >>> 15)) >>> 0; };
  const [dx, dz] = SIDES[at.indexOf(true)], h = draw(x, z);
  return h < draw(x + dz, z + dx) && h < draw(x - dz, z - dx) ? 1 + ((h >>> 3) & 3) : 0;
}
/** an empty cell on the ground that holds water: in a court, nothing within two; or in a harbour */
export function waterAt(has: Look, x: number, z: number): boolean {
  let clear = courtAt(has, x, 0, z) >= 3;
  for (let a = -2; a <= 2 && clear; a++) for (let c = -2; c <= 2 && clear; c++) clear = !has(x + a, 0, z + c) && !has(x + a, 1, z + c);
  return clear || harbourAt(has, x, z);
}
/** the cells whose court a change at a cell can change: along its level within COURT each way (and on the ground, as
 * far as a harbour's walls, and the two cells over each, where a tree may grow) */
export function courtsOf(x: number, y: number, z: number): Array<[number, number, number]> {
  const out: Array<[number, number, number]> = [];
  for (const [dx, dz] of SIDES) for (let d = 1; d <= (y === 0 ? FAR : COURT); d++) for (let b = 0; b <= (y === 0 ? 2 : 0); b++) out.push([x + dx * d, y + b, z + dz * d]);
  return out;
}
