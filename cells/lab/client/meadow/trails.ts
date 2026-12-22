import { hash, lerp, noise1, seeded, smooth } from '../kit/rng';
import type { Ecology } from './meadow';
import type { Rock, Rocks } from './rocks';
import type { TrackQuery, TrackSample } from './track';

const REGION = 16,
  MAX_WIDTH = 0.38,
  STEP = 0.34;
type Knot = { x: number; y: number; dx: number; dy: number; wear: number; width: number };
type Span = { a: Knot; b: Knot; vx: number; vy: number; length2: number };

function foot(span: Span, x: number, y: number) {
  return Math.max(0, Math.min(1, ((x - span.a.x) * span.vx + (y - span.a.y) * span.vy) / span.length2));
}

function blocked(span: Span, stone: Rock) {
  const t = foot(span, stone.x, stone.y);
  const clearance = 1.4 * Math.max(stone.a, stone.b) + Math.max(span.a.width, span.b.width);
  return Math.hypot(stone.x - span.a.x - t * span.vx, stone.y - span.a.y - t * span.vy) < clearance;
}

/** One region can own a single walkable curve. Ends taper within the region; adjacent plant tiles sample the same spans. */
function growTrail(seed: number, i: number, j: number, rocks: Rocks, eco: Ecology): Span[] {
  const key = hash(seed, 0x70617468, i, j),
    random = seeded(key);
  if (random() > 0.72) return [];
  const left = i * REGION,
    bottom = j * REGION;
  const cx = left + REGION * (0.31 + 0.38 * random()),
    cy = bottom + REGION * (0.31 + 0.38 * random());
  const stones = rocks.near(left, bottom, left + REGION, bottom + REGION).filter((k) => k.a >= 0.15);
  const anchors = stones.filter((k) => k.a >= 0.22 && Math.hypot(k.x - cx, k.y - cy) < 3.2);
  anchors.sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy));
  const rock = anchors[0],
    x = rock?.x ?? cx,
    y = rock?.y ?? cy;
  const bearing = random() * Math.PI * 2,
    phase = random() * Math.PI * 2;
  const halfLength = 4.7 + 2.2 * random(),
    count = Math.ceil((2 * halfLength) / STEP);
  const intensity = 0.68 + 0.28 * random();
  let bestScore = -Infinity,
    best: Span[] = [];
  // Try different passages by the same landmark. Reject a tread crossing stone and favour open, drier ground.
  for (let choice = 0; choice < 12; choice++) {
    const angle = bearing + choice * 2.39996323,
      ux = Math.cos(angle),
      uy = Math.sin(angle);
    const side = choice % 2 === 0 ? 1 : -1;
    const shoulder = rock ? (1.4 * rock.a + 0.47) * side : 0;
    const spans: Span[] = [];
    let previous: Knot | undefined,
      score = 0;
    for (let n = 0; n <= count; n++) {
      const u = ((2 * n) / count - 1) * halfLength;
      const skirt = Math.exp(-0.34 * u * u);
      const bend = 0.52 * (Math.sin(0.6 * u + phase) - Math.sin(phase)) + 0.14 * Math.sin(1.17 * u);
      const v = shoulder * skirt + bend;
      const slope = -0.68 * u * shoulder * skirt + 0.312 * Math.cos(0.6 * u + phase) + 0.1638 * Math.cos(1.17 * u);
      const norm = Math.hypot(1, slope);
      const px = x + ux * u - uy * v,
        py = y + uy * u + ux * v;
      if (Math.min(px - left, py - bottom, left + REGION - px, bottom + REGION - py) < MAX_WIDTH) break;
      const fade = smooth(0, 1.25, halfLength - Math.abs(u));
      const traffic = 0.47 + 0.54 * Math.cos(0.59 * u + phase);
      const wear = fade * Math.min(1, Math.max(0.32, intensity * (0.48 + traffic * 0.61) + 0.17 * noise1(key, u * 0.83)));
      const knot = {
        x: px,
        y: py,
        dx: (ux - uy * slope) / norm,
        dy: (uy + ux * slope) / norm,
        wear,
        width: 0.16 + 0.1 * wear + 0.085 * noise1(key + 3, u * 1.4),
      };
      if (previous) {
        const vx = px - previous.x,
          vy = py - previous.y;
        const span = { a: previous, b: knot, vx, vy, length2: vx * vx + vy * vy };
        if (stones.some((k) => blocked(span, k))) break;
        spans.push(span);
      }
      if (n % 4 === 0) {
        const w = eco.weights(px, py);
        score += 1.3 * w[4] + 0.35 * w[1] - 0.8 * w[3];
      }
      previous = knot;
    }
    if (spans.length === count && score > bestScore) {
      bestScore = score;
      best = spans;
    }
  }
  return best;
}

export function createWorldTrails(seed: number, rocks: Rocks, eco: Ecology): TrackQuery {
  const regions = new Map<string, Span[]>();
  return (x0, y0, x1, y1) => {
    const near: Span[] = [];
    for (let i = Math.floor(x0 / REGION); i < Math.ceil(x1 / REGION); i++) {
      for (let j = Math.floor(y0 / REGION); j < Math.ceil(y1 / REGION); j++) {
        const key = `${i},${j}`;
        let spans = regions.get(key);
        if (!spans) {
          spans = growTrail(seed, i, j, rocks, eco);
          if (regions.size >= 64) regions.delete(regions.keys().next().value!);
          regions.set(key, spans);
        }
        for (const s of spans) {
          if (
            Math.max(s.a.x, s.b.x) + MAX_WIDTH < x0 ||
            Math.min(s.a.x, s.b.x) - MAX_WIDTH > x1 ||
            Math.max(s.a.y, s.b.y) + MAX_WIDTH < y0 ||
            Math.min(s.a.y, s.b.y) - MAX_WIDTH > y1
          )
            continue;
          near.push(s);
        }
      }
    }
    if (!near.length) return undefined;
    return (x, y) => {
      let strongest: TrackSample | null = null;
      for (const s of near) {
        const t = foot(s, x, y),
          ox = x - s.a.x - t * s.vx,
          oy = y - s.a.y - t * s.vy;
        const width = lerp(s.a.width, s.b.width, t),
          d2 = ox * ox + oy * oy;
        if (d2 >= width * width) continue;
        const wear = (1 - smooth(width * 0.19, width, Math.sqrt(d2))) * lerp(s.a.wear, s.b.wear, t);
        if (wear <= (strongest?.wear ?? 0)) continue;
        const dx = lerp(s.a.dx, s.b.dx, t),
          dy = lerp(s.a.dy, s.b.dy, t),
          n = Math.hypot(dx, dy);
        strongest = { wear, dx: dx / n, dy: dy / n };
      }
      return strongest;
    };
  };
}
