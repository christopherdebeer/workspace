import { smooth } from '../kit/rng';
import type { Ecology, V3 } from './meadow';
import type { Geology, Rock, Rocks } from './rocks';

export type Traffic = 'faint' | 'worn' | 'heavy';
export interface TrackSample {
  wear: number;
  dx: number;
  dy: number;
}
export type SampleTrack = (x: number, y: number) => TrackSample | null;

export type TrackQuery = (x0: number, y0: number, x1: number, y1: number) => SampleTrack | undefined;

export function trackBoulder(rocks: Rocks) {
  const distance = (r: Rock) => Math.hypot(r.x - 0.57, r.y - 3.54);
  for (const radius of [2, 5, 12, 28]) {
    const boulders = rocks.near(0.57 - radius, 3.54 - radius, 0.57 + radius, 3.54 + radius).filter((r) => r.a >= 0.25);
    if (boulders.length) return boulders.sort((a, b) => distance(a) - distance(b))[0];
  }
  return null;
}

/** A single bend in world coordinates. Both roots and the ground material sample its cross-section. */
export function createTrack(rock: Rock, traffic?: Traffic) {
  const { x, y, a } = rock;
  const strength = traffic === 'faint' ? 0.5 : traffic === 'worn' ? 0.84 : 1;
  const sample: SampleTrack = (px, py) => {
    const d = py - y;
    if (Math.abs(d) >= 2.7 || Math.abs(px - x) > 2) return null;
    const centre = x + a + 0.13 + 0.23 * d + 0.28 * Math.sin(d * 2.1 - 0.5) + 0.028 * Math.sin(6 * d);
    const slope = 0.23 + 0.588 * Math.cos(d * 2.1 - 0.5) + 0.168 * Math.cos(6 * d),
      norm = Math.hypot(1, slope);
    const lateral = Math.abs(px - centre) / norm;
    const width = 0.105 + 0.025 * Math.cos(d * 3.1) + 0.02 * Math.sin(d * 15) + 0.012 * Math.cos(d * 29 + px * 8);
    const spread = traffic === 'heavy' ? 1.36 : 1;
    const profile = 1 - smooth(width * 0.25 * spread, (width + 0.15) * spread, lateral);
    const variation = traffic === 'worn' ? 0.23 : 0.14;
    const patches = traffic ? 1 - variation * (1 - Math.cos(d * 4.7 + Math.sin(d * 7))) : 1;
    const wear = strength * profile * patches * (1 - smooth(1.7, 2.7, Math.abs(d)));
    return wear > 0 ? { wear, dx: slope / norm, dy: 1 / norm } : null;
  };
  return {
    sample,
    overlaps: (x0: number, y0: number, x1: number, y1: number) => x1 >= x - 2 && x0 <= x + 2 && y1 >= y - 2.7 && y0 <= y + 2.7,
  };
}

export function terrainViews({ x, y }: Rock) {
  return {
    overhead: { at: [x + 0.22, y, 0.12] as V3, cam: 3.45, tilt: 0, width: 1.65 },
    side: { at: [x + 0.025, y, 0.115] as V3, cam: 1.37, tilt: 63, width: 0.99 },
    detail: { at: [x + 0.01, y - 0.08, 0.115] as V3, cam: 0.64, tilt: 45, width: 0.31 },
  };
}

/** One metre of terrain per page. Aligning texel centres to world coordinates keeps bilinear filtering
 * continuous at page borders. Empty pages carry no pixel data. */
export const TRACK_RESOLUTION = 50;
export function createTrackSurface(query: TrackQuery, geology: Geology, eco: Ecology) {
  const cache = new Map<string, Uint8Array | null>();
  return (i: number, j: number) => {
    const key = `${i},${j}`, cached = cache.get(key);
    if (cached !== undefined) return cached;
    const sample = query(i,j,i+1,j+1), n = TRACK_RESOLUTION;
    let data: Uint8Array | null = null;
    if (sample) {
      for (let row = 0; row < n; row++) for (let col = 0; col < n; col++) {
        const x = i+(col+.5)/n, y = j+(row+.5)/n;
        const weight = Math.round(255*(sample(x,y)?.wear ?? 0));
        if (!weight) continue;
        data ??= new Uint8Array(n*n*4);
        const at = 4*(row*n+col);
        data[at] = weight;
        data[at+1] = geology(x,y) === 'slate' ? 255 : 0;
        data[at+2] = Math.round(255*eco.damp(x,y));
      }
    }
    if (cache.size >= 192) cache.delete(cache.keys().next().value!);
    cache.set(key,data);
    return data;
  };
}
