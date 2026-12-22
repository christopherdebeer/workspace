import { BEE, BLUE, LIFE } from '../life';

/** An insect is drawn solid from so many CSS pixels long, and stays so until it is somewhat smaller. */
const ENTER = 44,
  LEAVE = 36;
/** How many are solid at once, and how many are drawn so, counting those just fading away. */
export const MODELS = 4,
  DRAWN = 8;
/** Seconds from one drawing of it to the other. */
const FADE = 0.4;
/** What tells one insect from another from frame to frame, whatever its row: its own random number. */
const idOf = (data: Float32Array, row: number) => data[row * LIFE + 11];

/** The insects near enough to be solid: distant and unsupported ones keep their card. `held`: those that are already. */
export function selectInsects(
  data: Float32Array,
  count: number,
  vp: Float32Array,
  cssHeight: number,
  fovy: number,
  followedRow = -1,
  held: (id: number) => boolean = () => false,
) {
  const candidates: { row: number; pixels: number; priority: number }[] = [];
  for (let row = 0; row < count; row++) {
    const o = row * LIFE,
      kind = data[o + 4];
    if (kind !== BLUE && kind !== BEE) continue;
    const x = data[o],
      y = data[o + 1],
      z = data[o + 2],
      size = data[o + 7],
      was = held(idOf(data, row));
    const w = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
    if (w <= 0.05) continue;
    const pixels = lengthOf(data, row, vp, cssHeight, fovy);
    if (pixels < (was ? LEAVE : ENTER)) continue;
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
    // (one already solid gives up its place only to one clearly larger)
    candidates.push({ row, pixels: was ? pixels * 1.25 : pixels, priority });
  }
  return candidates
    .sort((a, b) => b.priority - a.priority || b.pixels - a.pixels || a.row - b.row)
    .slice(0, MODELS)
    .map((c) => c.row);
}

/** How long an insect is on the screen, in the pixels `height` is given in. */
export function lengthOf(data: Float32Array, row: number, vp: Float32Array, height: number, fovy: number) {
  const o = row * LIFE,
    w = vp[3] * data[o] + vp[7] * data[o + 1] + vp[11] * data[o + 2] + vp[15];
  return (data[o + 7] * height) / (Math.tan(fovy / 2) * Math.max(w, 1e-3));
}

/** Which are solid, from frame to frame, and how far each has turned from its card (0) to its model (1). */
export function createInsectLod() {
  let turned = new Map<number, number>();
  /** `dt`: seconds since the last frame; Infinity to be at once what they should be. */
  return (dt: number, data: Float32Array, count: number, select: (held: (id: number) => boolean) => number[]) => {
    const solid = select((id) => (turned.get(id) ?? 0) > 0),
      next = new Map<number, number>(),
      models: { row: number; turned: number }[] = [];
    for (let row = 0; row < count; row++) {
      const id = idOf(data, row),
        to = solid.includes(row) ? 1 : 0,
        was = turned.get(id);
      // (one not seen before is at once what it should be)
      const k = was === undefined ? to : to ? Math.min(1, was + dt / FADE) : Math.max(0, was - dt / FADE);
      next.set(id, k);
      if (k > 0) models.push({ row, turned: k });
    }
    turned = next;
    if (models.length <= DRAWN) return models;
    return models.sort((a, b) => b.turned - a.turned).slice(0, DRAWN);
  };
}
/**
 * The card lies in front of the model, so first the model comes in behind it, then the card goes; one of them is always
 * whole. How much of each is drawn, and which casts the shadow.
 */
export const crossing = (turned: number) => ({
  model: Math.min(1, 2 * turned),
  card: Math.min(1, 2 - 2 * turned),
  modelShades: turned >= 0.5,
});
