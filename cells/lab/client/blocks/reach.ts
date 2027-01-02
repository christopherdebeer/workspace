/**
 * What has to be drawn: every cell that may hold something, for a build seen from nothing (`drawnOf`: a page opened, a
 * build loaded), and every cell whose shape may have changed, for reads that changed (`around`). A cell's shape is made
 * from the reads of the cells two each way round it (shape.ts), so what changes a read may change a shape two cells off.
 */
import { key, unkey, type World } from './world';
import { courtsOf, type Reads } from './rules';
import { DOME_UP } from './tops';

/** every cell that may hold something */
export function drawnOf(world: World, reads: Reads): Set<number> {
  const out = new Set<number>();
  for (const k of world.cells) {
    const [x, y, z] = unkey(k);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) if (y + b >= 0) out.add(key(x + a, y + b, z + c));
    // (the ground of the courts and harbours it bounds, and over it, where trees grow)
    if (y === 0) for (const c of courtsOf(x, y, z)) out.add(key(...c));
    // (and a dome, where it stands under one)
    if (!world.has(x, y + 1, z)) for (let up = 2; up <= DOME_UP && reads.at(x, y + up - 1, z).dome; up++) out.add(key(x, y + up, z));
  }
  return out;
}

/** every cell whose shape may have changed, these cells' reads having changed: those two each way round them */
export function around(changed: Iterable<number>): Set<number> {
  let out = new Set(changed);
  // (an axis at a time: the same box round each, in far fewer steps)
  for (const ax of [0, 1, 2]) {
    const next = new Set(out);
    for (const k of out) { const c = unkey(k); for (const d of [-2, -1, 1, 2]) { const q = [...c] as [number, number, number]; q[ax] += d; if (q[1] >= 0) next.add(key(...q)); } }
    out = next;
  }
  return out;
}
