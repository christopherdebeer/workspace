import { BEE, BLUE, LIFE } from '../life';

/** The same selection feeds the colour and sun passes. Distant and unsupported insects keep their original card. */
export function selectInsects(
  data: Float32Array,
  count: number,
  vp: Float32Array,
  cssHeight: number,
  fovy: number,
  followedRow = -1,
) {
  const candidates: { row: number; pixels: number; priority: number }[] = [];
  const focal = cssHeight / (2 * Math.tan(fovy / 2));
  for (let row = 0; row < count; row++) {
    const o = row * LIFE,
      kind = data[o + 4];
    if (kind !== BLUE && kind !== BEE) continue;
    const x = data[o],
      y = data[o + 1],
      z = data[o + 2],
      size = data[o + 7];
    const w = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
    if (w <= 0.05) continue;
    const pixels = (2 * size * focal) / w;
    if (pixels < 44) continue;
    const clipX = vp[0] * x + vp[4] * y + vp[8] * z + vp[12],
      clipY = vp[1] * x + vp[5] * y + vp[9] * z + vp[13];
    // Allow for wings and for the wind to move a tall flower into the frame.
    const reach = 2 * size + 0.1 * data[o + 6];
    if (
      Math.abs(clipX) > w + reach * Math.hypot(vp[0], vp[4], vp[8]) ||
      Math.abs(clipY) > w + reach * Math.hypot(vp[1], vp[5], vp[9])
    )
      continue;
    const priority = row === followedRow ? 2 : Number(Math.abs(clipX) <= w && Math.abs(clipY) <= w);
    candidates.push({ row, pixels, priority });
  }
  return candidates
    .sort((a, b) => b.priority - a.priority || b.pixels - a.pixels || a.row - b.row)
    .slice(0, 4)
    .map((c) => c.row);
}
