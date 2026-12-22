/**
 * The fungi of the open ground, where the meadow's own seed puts them.
 *
 * - **Waxcaps**: troops of a few, greasy and bright (scarlet, orange, yellow, now and then ivory), in short turf: the
 *   grassland, the clearings, and most of all along a footpath's edge, where the grass is kept down.
 * - **Fairy rings**: the fairy ring champignon, tan, in a circle a pace or two across that has gaps in it. Under it the
 *   grass grows longer and darker, fed by what the ring has rotted; the caps stand along the outside of that band.
 *
 * Each cap is one of a few shapes (`CAPS`), turned, sized and leant its own way. Round each the turf is thinned, as
 * where they are found; everything else grows as it would have.
 */
import { hash, noise1, seeded, smooth } from '../kit/rng';
import { FLESH, createMesh } from './fungi';
import { add, cross, mul, sub, unit, type Vec } from './insect-study/model';
import type { Ecology } from './meadow';
import { under, type Rocks } from './rocks';
import type { TrackQuery } from './track';

const TAU = Math.PI * 2;
/** a cap in the ground: where, its radius (m), turned how, which shape, its colour's place in its kind's (0 … 1), its
 *  lean (metres at a height of one), how tall for its kind */
export interface Cap { x: number; y: number; r: number; turn: number; shape: number; tone: number; lean: [number, number]; tall: number }
/** numbers to a cap, for the renderer */
export const CAP = 8;

interface Shape { waxcap: boolean; stem: number; thick: number; dome: (q: number) => number; wave: number }
const bell = (h: number, p: number, e: number) => (q: number) => h * Math.pow(Math.max(0, 1 - Math.pow(q, p)), e);
/** the shapes, for a cap one across its radius: three ages of waxcap, three of champignon */
const SHAPES: Shape[] = [
  { waxcap: true, stem: 2.5, thick: .19, dome: bell(.95, 1.5, .85), wave: .02 },
  { waxcap: true, stem: 2.2, thick: .17, dome: bell(.58, 2, .72), wave: .04 },
  { waxcap: true, stem: 1.9, thick: .17, dome: (q) => .2 + .2 * Math.exp(-q * q * 7) + .16 * q * q - .2 * Math.pow(q, 7), wave: .07 },
  { waxcap: false, stem: 3, thick: .1, dome: bell(.72, 2.2, .62), wave: .02 },
  { waxcap: false, stem: 2.9, thick: .1, dome: (q) => .3 * Math.pow(1 - q ** 2.6, .8) + .13 * Math.exp(-q * q * 16), wave: .06 },
  { waxcap: false, stem: 2.7, thick: .1, dome: (q) => .16 + .1 * q * q + .15 * Math.exp(-q * q * 18) - .06 * q ** 8, wave: .13 },
];
export const CAPS = SHAPES.length;
/** the shapes' meshes, standing at the origin, each a cap of radius 1 (fungi.ts: 9 numbers to a vertex) */
export function capMeshes() {
  return SHAPES.map((s, k) => {
    const m = createMesh(), r = seeded(911 + k), a1 = r() * TAU, a2 = r() * TAU, S = 24;
    const ring = (q: number, z: number): Vec[] => Array.from({ length: S + 1 }, (_, j) => {
      const a = (j % S) / S * TAU, w = q * (1 + q * q * s.wave * (.5 * Math.sin(2 * a + a1) + .4 * Math.sin(3 * a + a2) + .22 * Math.sin(7 * a - a1)));
      return [Math.cos(a) * w, Math.sin(a) * w, s.stem + z + q * q * s.wave * .8 * Math.sin(3 * a + a1)];
    });
    const rows = [0, .1, .26, .45, .64, .81, .93, 1], low = [1, .82, .5, .13];
    const [cap, gills, stem] = s.waxcap ? [FLESH.waxcap, FLESH.waxgill, FLESH.waxstem] : [FLESH.champignon, FLESH.palegill, FLESH.palestem];
    m.sheet(rows.map((q) => ring(q, s.dome(q))), (i, j) => [rows[i], j / S], cap, 0, false, true);
    m.sheet(low.map((q) => ring(q, s.dome(q) - s.thick * 2 * (1 - q) ** .8 - .02 * (1 - q))), (i, j) => [low[i], j / S], gills, 0, false, true);
    const N = 5, top = s.stem + s.dome(0) - s.thick * 1.6, foot: Vec = [0, 0, -.4], knee: Vec = [(r() - .5) * .5, (r() - .5) * .5, top * .5], tip: Vec = [0, 0, top];
    m.sheet(Array.from({ length: N + 1 }, (_, i) => {
      const t = i / N, c = add(add(mul(foot, (1 - t) * (1 - t)), mul(knee, 2 * t * (1 - t))), mul(tip, t * t)), d = unit(add(mul(sub(knee, foot), 1 - t), mul(sub(tip, knee), t)));
      const e = unit(cross(d, [.3, 1, .1])), f = cross(d, e), w = (s.waxcap ? .2 : .13) * (1.1 - .25 * Math.sin(t * 3.1));
      return Array.from({ length: 9 }, (_, j) => { const a = (j % 8) / 8 * TAU; return add(c, add(mul(e, Math.cos(a) * w), mul(f, Math.sin(a) * w))); });
    }), (i, j) => [i / N, j / 8], stem, 0, true, true);
    return { vertices: new Float32Array(m.vertices), indices: new Uint16Array(m.indices) };
  });
}

const TROOPS = 3, RINGS = 11;   // (the squares of ground, metres, each of which may have one)
interface Ring { x: number; y: number; r: number; key: number }
/** what a square of ground has: its caps; the ring they are of, or the lawn they stand in (a troop's: kept short) */
interface Patch { caps: Cap[]; ring?: Ring; lawn?: { x: number; y: number; r: number } }
/** how much of a ring there is this way round it, 0 … 1: it has gaps */
const arc = (g: Ring, a: number) => smooth(.24, .42, .5 * noise1(g.key, 3 + 2.2 * Math.cos(a)) + .5 * noise1(g.key + 1, 3 + 2.2 * Math.sin(a)));

export function createTurfFungi(seed: number, eco: Ecology, rocks: Rocks, trails?: TrackQuery) {
  const cells = new Map<string, Patch>();
  const kept = <T extends Patch>(key: string, make: () => T) => {
    let c = cells.get(key);
    if (!c) { c = make(); if (cells.size > 400) cells.delete(cells.keys().next().value!); cells.set(key, c); }
    return c;
  };
  /** whether one can stand here: not in a rock, nor where feet go */
  const room = (x: number, y: number, r: number, wear: (x: number, y: number) => number) =>
    wear(x, y) < .42 && !rocks.near(x - r, y - r, x + r, y + r).some((k) => under(k, x, y, r + .01));
  const lies = (caps: Cap[], x: number, y: number, r: number) => caps.some((o) => Math.hypot(o.x - x, o.y - y) < (o.r + r) * .95);

  function troop(i: number, j: number) {
    const r = seeded(hash(seed, 0x77617863, i, j)), x0 = i * TROOPS, y0 = j * TROOPS, track = trails?.(x0, y0, x0 + TROOPS, y0 + TROOPS), wear = (x: number, y: number) => track?.(x, y)?.wear ?? 0;
    const rings = over(RINGS, 'r', fairyRing, [x0, y0, x0 + TROOPS, y0 + TROOPS]).flatMap((c) => c.ring ? [c.ring] : []);
    let x = 0, y = 0, best = -1;
    for (let k = 0; k < 24; k++) {
      const px = x0 + TROOPS * (.15 + .7 * r()), py = y0 + TROOPS * (.15 + .7 * r()), w = eco.weights(px, py), t = wear(px, py);
      const score = .7 * w[0] + w[4] + .2 * w[1] - .6 * w[3] + (t > .04 && t < .4 ? .55 : 0) + .1 * r()
        - (rings.some((g) => Math.abs(Math.hypot(px - g.x, py - g.y) - g.r) < .45) ? 2 : 0);   // (clear of a ring)
      if (score > best) { best = score; x = px; y = py; }
    }
    const caps: Cap[] = [];
    if (best < .3 || r() > .25 + .75 * smooth(.45, .9, best)) return { caps };
    const h = r(), hue = h < .48 ? .04 + .2 * r() : h < .8 ? .36 + .2 * r() : h < .93 ? .66 + .12 * r() : .95, size = .013 + .01 * r(), n = 6 + Math.floor(10 * r()), wide = .06 + .1 * r();
    for (let k = 0; k < n * 4 && caps.length < n; k++) {
      const a = r() * TAU, d = wide * Math.sqrt(-2 * Math.log(1 - .9 * r())), px = x + Math.cos(a) * d, py = y + Math.sin(a) * d, young = r(), R = size * (young < .35 ? .45 + .3 * r() : .8 + .5 * r());
      if (Math.abs(px - x) > TROOPS * .14 || Math.abs(py - y) > TROOPS * .14 || !room(px, py, R, wear) || lies(caps, px, py, R)) continue;
      caps.push({ x: px, y: py, r: R, turn: r() * TAU, shape: young < .35 ? 0 : young < .72 ? 1 : 2, tone: Math.min(1, Math.max(0, hue + (r() - .5) * .08)), lean: [(r() - .5) * .5, (r() - .5) * .5], tall: .85 + .45 * r() });
    }
    return caps.length ? { caps, lawn: { x, y, r: wide * 1.5 + .05 } } : { caps };
  }
  function fairyRing(i: number, j: number) {
    const key = hash(seed, 0x72696e67, i, j), r = seeded(key), x0 = i * RINGS, y0 = j * RINGS, R = .5 + .6 * r(), caps: Cap[] = [];
    const track = trails?.(x0, y0, x0 + RINGS, y0 + RINGS), wear = (x: number, y: number) => track?.(x, y)?.wear ?? 0;
    if (r() > .62) return { caps };
    let ring: Ring | undefined, best = .42;
    for (let k = 0; k < 40; k++) {
      const x = x0 + RINGS * (.2 + .6 * r()), y = y0 + RINGS * (.2 + .6 * r()); let s = 0;
      for (let q = 0; q < 8; q++) { const a = q / 8 * TAU, px = x + Math.cos(a) * R, py = y + Math.sin(a) * R, w = eco.weights(px, py); s += (w[0] + .5 * w[4] + .35 * w[1] - w[3] - (wear(px, py) > .1 ? .5 : 0)) / 8; }
      if (s > best) { best = s; ring = { x, y, r: R, key }; }
    }
    if (!ring) return { caps };
    for (let a = 0; a < TAU; a += (.02 + .036 * r()) / R) {
      const d = R + (r() - .5) * .08, x = ring.x + Math.cos(a) * d, y = ring.y + Math.sin(a) * d, young = r(), size = (.011 + .012 * r()) * (young < .3 ? .6 : 1), go = r();
      if (go > arc(ring, a) * .9 || !room(x, y, size, wear) || lies(caps, x, y, size)) continue;
      caps.push({ x, y, r: size, turn: r() * TAU, shape: 3 + (young < .3 ? 0 : young < .72 ? 1 : 2), tone: r(), lean: [(r() - .5) * .5, (r() - .5) * .5], tall: .85 + .4 * r() });
    }
    return { caps, ring };
  }
  const over = (size: number, name: string, grow: (i: number, j: number) => Patch, [x0, y0, x1, y1]: number[]) => {
    const out: Patch[] = [];
    for (let i = Math.floor(x0 / size); i <= Math.floor(x1 / size); i++) for (let j = Math.floor(y0 / size); j <= Math.floor(y1 / size); j++) out.push(kept(`${name}${i},${j}`, () => grow(i, j)));
    return out;
  };
  const near = (x0: number, y0: number, x1: number, y1: number) => {
    const b = [x0, y0, x1, y1], rings = over(RINGS, 'r', fairyRing, b), troops = over(TROOPS, 't', troop, b), all = [...troops, ...rings];
    return { caps: all.flatMap((c) => c.caps.filter((k) => k.x >= x0 && k.x <= x1 && k.y >= y0 && k.y <= y1)), rings: rings.flatMap((c) => c.ring ? [c.ring] : []), lawns: troops.flatMap((c) => c.lawn ? [c.lawn] : []) };
  };
  return {
    /** the caps standing in a rectangle */
    caps: (x0: number, y0: number, x1: number, y1: number) => near(x0, y0, x1, y1).caps,
    /** what they do to what grows in a rectangle: how thinned it is round them, and how rank the grass is under a ring
     *  (both 0 … 1; undefined: nothing here) */
    turf(x0: number, y0: number, x1: number, y1: number) {
      const M = .1, { caps, rings, lawns: allLawns } = near(x0 - M, y0 - M, x1 + M, y1 + M);
      const here = rings.filter((g) => { const dx = Math.max(x0 - g.x, g.x - x1, 0), dy = Math.max(y0 - g.y, g.y - y1, 0), far = Math.hypot(Math.max(Math.abs(x0 - g.x), Math.abs(x1 - g.x)), Math.max(Math.abs(y0 - g.y), Math.abs(y1 - g.y))); return Math.hypot(dx, dy) < g.r + .2 && far > g.r - .4; });
      const lawns = allLawns.filter((l) => l.x + l.r + M > x0 && l.x - l.r - M < x1 && l.y + l.r + M > y0 && l.y - l.r - M < y1);
      const lawn = (x: number, y: number) => lawns.reduce((m, l) => Math.max(m, 1 - smooth(l.r * .8, l.r + .08, Math.hypot(x - l.x, y - l.y) * (1 + .25 * Math.sin(3 * Math.atan2(y - l.y, x - l.x) + l.x * 9)))), 0);
      return {
        lawn: lawns.length ? lawn : undefined,
        // (close round each cap; over a troop's lawn; and along the line a ring stands on)
        thin: caps.length || lawns.length || here.length ? (x: number, y: number) => {
          let m = 0;
          for (const c of caps) m = Math.max(m, .95 * (1 - smooth(c.r * 1.4, c.r * 1.4 + .05, Math.hypot(x - c.x, y - c.y))));
          if (lawns.length) m = Math.max(m, .94 * lawn(x, y));
          for (const g of here) { const d = (Math.hypot(x - g.x, y - g.y) - g.r - .015) / .075; if (d * d < 6) m = Math.max(m, .88 * Math.exp(-d * d * d * d) * arc(g, Math.atan2(y - g.y, x - g.x))); }
          return m;
        } : undefined,
        rank: here.length ? (x: number, y: number) => here.reduce((m, g) => { const dx = x - g.x, dy = y - g.y, d = (Math.hypot(dx, dy) - g.r + .16) / .075; return Math.max(m, d * d > 9 ? 0 : Math.exp(-d * d) * (.45 + .55 * arc(g, Math.atan2(dy, dx)))); }, 0) : undefined,
      };
    },
    /** the troop of waxcaps or the ring nearest a place: its middle, and how far across it is (null: none within 40 m) */
    nearest(kind: 'waxcaps' | 'ring', x: number, y: number): { x: number; y: number; wide: number } | null {
      const size = kind === 'ring' ? RINGS : TROOPS; let best: { x: number; y: number; wide: number } | null = null, bestD = 40;
      for (let n = 0, i0 = Math.floor(x / size), j0 = Math.floor(y / size); n * size < bestD + size && n * size < 44; n++) for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== n) continue;
        const { caps, ring } = kept(`${kind === 'ring' ? 'r' : 't'}${i0 + i},${j0 + j}`, () => (kind === 'ring' ? fairyRing : troop)(i0 + i, j0 + j));
        if (caps.length < (kind === 'ring' ? 12 : 4)) continue;
        const cx = ring?.x ?? caps.reduce((s, c) => s + c.x, 0) / caps.length, cy = ring?.y ?? caps.reduce((s, c) => s + c.y, 0) / caps.length, d = Math.hypot(cx - x, cy - y);
        if (d < bestD) { bestD = d; best = { x: cx, y: cy, wide: ring ? ring.r * 2 + .2 : .5 }; }
      }
      return best;
    },
    /** how high a cap stands right under a point seen from straight above (null: none does) */
    topAt(x: number, y: number): number | null {
      let z: number | null = null;
      for (const c of near(x - .06, y - .06, x + .06, y + .06).caps) if (Math.hypot(c.x - x, c.y - y) < c.r * 1.3) z = Math.max(z ?? 0, c.r * SHAPES[c.shape].stem * c.tall + c.r * .4);
      return z;
    },
    /** the middle of a cap's top */
    top: (c: Cap): Vec => { const z = c.r * (SHAPES[c.shape].stem * c.tall + .3); return [c.x + c.lean[0] * z, c.y + c.lean[1] * z, z]; },
    pack(caps: Cap[]) {
      const d = new Float32Array(caps.length * CAP);
      caps.forEach((c, n) => d.set([c.x, c.y, c.r, c.turn, c.tone, c.lean[0], c.lean[1], c.tall], n * CAP));
      return d;
    },
  };
}
export type TurfFungi = ReturnType<typeof createTurfFungi>;
