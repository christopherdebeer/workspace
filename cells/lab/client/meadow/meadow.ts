/**
 * The meadow, grown from a seed: every plant in a patch of ground, as instance data for the renderer.
 *
 * World: metres, x right, y up the screen, z up out of the ground (the camera looks straight down from above).
 * Three kinds of part, each one instanced draw:
 *  - blades: a quadratic curve (root, control, tip) with a width: grass, needles, stems, pedicels, dry straw
 *  - leaves: a bent card painted from its kind's map (leaves.ts): clover, plantain, dandelion, feathery yarrow …
 *  - heads: a flower, a disc drawn petal by petal in the fragment shader
 * Every part carries its plant (x, y, phase, stiffness): the wind bends a plant as one, by height, so a head stays on
 * its stem and a leaflet on its sprig (render.ts SWAY).
 */
import type { SampleTrack } from './track';
import { seeded, hash, smooth, type Rand } from '../kit/rng';
import { CLOVER, DANDELION, FEATHER, LANCE, LOBED, PLANTAIN, THREAD, TOOTHED } from './leaves';

export type V3 = [number, number, number];
/** floats per instance (render.ts reads them as vec4s) */
export const BLADE = 20, LEAF = 16, HEAD = 20;
/** blade kinds */
export const GRASS = 0, STEM = 1, NEEDLE = 2;
/** flower species (render.ts FLOWER) */
/** the way the sun lies across the ground (light.ts), which the flowers turn toward */
const SUN_AZ = Math.atan2(.5, -.42);
export const COSMOS = 0, SCARLET = 1, GOLDEN = 2, FORGET = 3, FLORET = 4, PURPLE = 5, CHAMOMILE = 6;

export interface Meadow {
  /** the ground the plants cover: [x0, y0, x1, y1] */
  bounds: [number, number, number, number];
  blades: Float32Array; nBlades: number;
  leaves: Float32Array; nLeaves: number;
  heads: Float32Array; nHeads: number;
  /** how much the plants cover the ground at its middle (1 dense … toward 0 bare earth) */
  cover: number;
  /** how many of each flower (for the README and the tests) */
  census: Record<string, number>;
}

// linear-light colours (the renderer tone-maps)
const lin = (hex: number): V3 => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255].map((c) => Math.pow(c, 2.2)) as V3;
/** root, middle (a control point), tip */
type Curve = [V3, V3, V3];
const mix3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const vary = (c: V3, r: Rand, k: number): V3 => { const f = 1 + (r() - .5) * k; return [c[0] * f, c[1] * f * (1 + (r() - .5) * k * .3), c[2] * f]; };

const GREENS = { grass: lin(0x4f7d2c), deep: lin(0x2b4a1e), clover: lin(0x3f6e2a), bright: lin(0x8fbf3a), needle: lin(0x7fae38), blue: lin(0x3d6650), stem: lin(0x557a32), sage: lin(0x5f7f56), fresh: lin(0x6d9a33), straw: lin(0xb39a5c), seed: lin(0x9a7f62) };
const PETALS: Record<number, V3[]> = {
  [COSMOS]: [lin(0xe8337f), lin(0xf06aa6), lin(0xf7b6d0), lin(0xfbf2f4), lin(0xc4162b)],
  [SCARLET]: [lin(0xd41a1a), lin(0xe0301c), lin(0xb80f22)],
  [GOLDEN]: [lin(0xf5a300), lin(0xf07a0a), lin(0xf8c21c), lin(0xe8560c)],
  [FORGET]: [lin(0x3f7ee8), lin(0x5b95f0), lin(0x2f63d6)],
  [FLORET]: [lin(0xf6f6f0), lin(0xeef0ea)],
  [PURPLE]: [lin(0x6a2bd0), lin(0x7d3fe0), lin(0x5521a8)],
  [CHAMOMILE]: [lin(0xf8f8f2)],
};
const CENTRES: Record<number, V3> = {
  [COSMOS]: lin(0xdca514), [SCARLET]: lin(0x221510), [GOLDEN]: lin(0xb4520a), [FORGET]: lin(0xf6d23a),
  [FLORET]: lin(0xd8dc9a), [PURPLE]: lin(0xe9e0f0), [CHAMOMILE]: lin(0xf2c014),
};
export const SPECIES_NAMES = ['cosmos', 'scarlet', 'golden', 'forget-me-not', 'floret', 'purple', 'chamomile'];

/** smooth value noise 0..1 on a seeded lattice (where each kind grows thickest) */
export function field(seed: number, scale: number) {
  const at = (i: number, j: number) => hash(seed, i, j) / 4294967296;
  return (x: number, y: number) => {
    const u = x / scale, v = y / scale, i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
    const s = fu * fu * (3 - 2 * fu), t = fv * fv * (3 - 2 * fv);
    const a = at(i, j) + (at(i + 1, j) - at(i, j)) * s, b = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * s;
    return a + (b - a) * t;
  };
}

/**
 * The meadow's ecology, at three scales over the plants' own:
 *  - **the lie of the land** (tens of metres): how damp the ground is, and how open (thin soil, trodden);
 *  - **communities** (a few metres): grassland, a clover lawn, a bed of tall wildflowers, a damp hollow of
 *    forget-me-nots, and clearings of bare earth. Each is a noise, warped, nudged by the land, the strongest winning
 *    with a soft edge (a soft-max), so one walks from one into the next;
 *  - **colonies** (tens of centimetres): each kind's own drifts (below), within its community.
 * Every kind's abundance is the mix of its communities' (AFFINITY) times its colony; the numbers grown follow them,
 * so a kind can be absent from a place, or crowd it.
 */
export const COMMUNITIES = ['grassland', 'clover lawn', 'wildflowers', 'damp hollow', 'clearing'] as const;
/** the kinds whose abundance an ecology gives */
export type Kind = 'clover' | 'lobed' | 'grass' | 'tussock' | 'needle' | 'sprig' | 'plantain' | 'dandelion' | 'toothed' | 'yarrow' | 'straw' | 'cosmos' | 'golden' | 'scarlet' | 'purple' | 'chamomile' | 'forget' | 'floret';
/** each community's abundance of each kind (1: the meadow's old mean), and how much it covers the ground */
const AFFINITY: Record<Kind | 'cover', number[]> = {
  //           grass  clover  wild   damp  clear
  clover:    [ .22,   2.1,    .8,    1.1,   .12],
  lobed:     [ .45,   .9,     .8,    1.9,   .15],
  grass:     [ 2.4,   .45,    .85,   .7,    .2 ],
  tussock:   [ 2.4,   .2,     .9,    .5,    .5 ],
  needle:    [ 1.5,   .3,     1.1,   .6,    .25],
  plantain:  [ 1.1,   1.0,    .6,    .5,    1.6],
  dandelion: [ .8,    1.3,    .7,    .5,    1.4],
  toothed:   [ .5,    .9,     1.5,   1.0,   .5 ],
  yarrow:    [ 1.4,   .8,     1.4,   .3,    .7 ],
  straw:     [ 1.8,   .4,     .9,    .3,    1.2],
  sprig:     [ 1.4,   .5,     .9,    1.6,   .15],
  cosmos:    [ .05,   .02,    4.2,   .05,   .02],
  golden:    [ .5,    .15,    2.8,   .05,   .15],
  scarlet:   [ .45,   .1,     2.8,   .1,    .3 ],
  purple:    [ .5,    .3,     1.1,   2.2,   .05],
  chamomile: [ .3,    2.6,    .4,    .1,    .8 ],
  forget:    [ .05,   .7,     .3,    5.0,   .02],
  floret:    [ 1.3,   .4,     1.2,   1.1,   .1 ],
  cover:     [ 1,     1,      1,     1,     .12],
};
export interface Ecology {
  damp(x: number, y: number): number;
  /** the communities' weights at a point (summing to 1) */
  weights(x: number, y: number): number[];
  /** a kind's abundance at a point (1: the meadow's old mean) */
  abundance(kind: Kind, x: number, y: number): number;
  /** how much the plants cover the ground at a point: 1 dense (the ground in deep shade), toward 0 bare earth */
  cover(x: number, y: number): number;
}
export function ecology(seed: number): Ecology {
  const damp = field(hash(seed, 101), 14), open = field(hash(seed, 102), 9);
  const warpX = field(hash(seed, 103), 3.7), warpY = field(hash(seed, 104), 3.7);
  const comm = COMMUNITIES.map((_, k) => field(hash(seed, 110 + k), 2.6));
  const weights = (x: number, y: number) => {
    const wx = x + (warpX(x, y) - .5) * 1.6, wy = y + (warpY(x, y) - .5) * 1.6, m = damp(x, y), o = open(x, y);
    const bias = [.06, .08 * m, .22 * (1 - m) - .04, .55 * (m - .58), .6 * (o - .62) - .03];
    const sc = comm.map((f, k) => (f(wx, wy) + bias[k]) * 11), top = Math.max(...sc), e = sc.map((v) => Math.exp(v - top)), t = e.reduce((a, b) => a + b, 0);
    return e.map((v) => v / t);
  };
  const mixOf = (row: number[], w: number[]) => row.reduce((a, v, k) => a + v * w[k], 0);
  return {
    weights, damp,
    abundance: (kind, x, y) => mixOf(AFFINITY[kind], weights(x, y)),
    cover: (x, y) => mixOf(AFFINITY.cover, weights(x, y)),
  };
}
/** the mean chance a colony accepts a plant, for each bias (so the numbers tried keep the abundance asked) */
const acceptMean = new Map<number, number>();
function meanAccept(bias: number) {
  let m = acceptMean.get(bias);
  if (m === undefined) {
    const f = field(0x5eed, 1); let s = 0;
    for (let i = 0; i < 4000; i++) s += Math.min(1, Math.pow(f(i * .37 + .13, i * .71 % 97), bias) * 1.6);
    acceptMean.set(bias, m = s / 4000);
  }
  return m;
}

class Out {
  data: number[] = []; n = 0;
  constructor(readonly stride: number) {}
  push(...v: number[]) { if (v.length !== this.stride) throw Error(`stride ${this.stride}, got ${v.length}`); for (const x of v) this.data.push(x); this.n++; }
  /** all of it; from the highest down, if `height` tells how high each is (drawn so, the hidden ones cost least) */
  done(height?: (at: number, d: number[]) => number) {
    if (!height) return Float32Array.from(this.data);
    const { data, stride, n } = this, h = Float32Array.from({ length: n }, (_, k) => height(k * stride, data)), out = new Float32Array(n * stride);
    Array.from({ length: n }, (_, k) => k).sort((a, b) => h[b] - h[a]).forEach((k, to) => { for (let i = 0; i < stride; i++) out[to * stride + i] = data[k * stride + i]; });
    return out;
  }
}

/**
 * A meadow over [x0, x1] × [y0, y1] (metres). `density` scales every count (1 for a phone's patch in full detail).
 * `tile` ([i, j]) seeds the plants of one tile of an endless meadow: its own plants, rooted in its own square, while
 * the drifts (where each kind is thickest) are the whole meadow's, so they run on across the tiles' edges.
 * `rocks` (rocks.ts): `avoid`, ground where nothing roots (under a rock: a plant rooted there is still drawn from the
 * seed, and dropped, so every other plant is as it would have been); `cushions`, where mossy saxifrage sits on a
 * boulder ([x, y, z, size]: grown last, so again nothing else moves).
 */
/** (`thin`: how much is missing round the fungi, the grass left there being short, `lawn`: where it is cropped close, and `rank`: how rank the grass is over a fairy ring: turf-fungi.ts) */
export interface OnRocks { thin?: (x: number, y: number) => number; rank?: (x: number, y: number) => number; lawn?: (x: number, y: number) => number; track?: SampleTrack; wear?: (x: number, y: number) => number; avoid?: (x: number, y: number) => boolean; cushions?: [number, number, number, number][] }
/** where a tile's big flower heads would stand by themselves ([x, y, z, radius]), kept: each tile asks for its neighbours' */
const drafts = new Map<string, number[][]>();
function draftOf(seed: number, [x0, y0, x1, y1]: [number, number, number, number], density: number, tile: [number, number]): number[][] {
  const key = [seed, density, x0, y0, x1, ...tile].join(); let d = drafts.get(key);
  if (!d) {
    growMeadow(seed, [x0, y0, x1, y1], density, tile, {}, d = []); drafts.set(key, d);
    if (drafts.size > 6000) drafts.delete(drafts.keys().next().value!);
  }
  return d;
}
const DRAFTED: Kind[] = ['cosmos', 'golden', 'scarlet', 'purple', 'chamomile'];
/** (`draft`: only the big flowers are laid out, their heads put there) */
export function growMeadow(seed: number, bounds: [number, number, number, number], density = 1, tile: [number, number] | null = null, rocks: OnRocks = {}, draft?: number[][]): Meadow {
  const avoid = rocks.avoid;
  const [x0, y0, x1, y1] = bounds, area = (x1 - x0) * (y1 - y0);
  // (each kind of plant is drawn from a stream of its own, so growing one differently leaves every other where it was)
  const stream = (k: number) => seeded(tile ? hash(seed, 0x6d656164, tile[0], tile[1], k) : hash(seed, 0x6d656164, k));
  let r = stream(0);
  const blades = new Out(BLADE), leaves = new Out(LEAF), heads = new Out(HEAD);
  const census: Record<string, number> = Object.fromEntries(SPECIES_NAMES.map((n) => [n, 0]));
  let muted = false, pressed = 0, leanX = 0, leanY = 1, laid = 0;
  const where = () => [x0 + r() * (x1 - x0), y0 + r() * (y1 - y0)] as const;
  /** a plant's sway identity: where it stands, its phase, how stiff */
  const plant = (x: number, y: number, stiff: number) => [x, y, r() * Math.PI * 2, stiff * (.8 + .4 * r())];
  // (each kind thickest in its own drifts)
  const drift = (k: number, scale: number) => field(hash(seed, k), scale);
  const dClover = drift(1, .22), dGrass = drift(2, .3), dNeedle = drift(3, .35), dBlue = drift(4, .28), dWhite = drift(5, .3);
  const dPink = drift(6, .4), dGold = drift(7, .35), dRed = drift(8, .3), dPurple = drift(9, .3), dSprig = drift(10, .25);
  const dRosette = drift(11, .5), dToothed = drift(12, .35), dYarrow = drift(13, .45), any = () => .75;
  /** a green as it is here: whole stretches yellower or bluer than others, and patches within them */
  const warm = drift(20, 1.3), warmer = drift(21, .16);
  const here = (c: V3, x: number, y: number): V3 => {
    const w = Math.max(-1, Math.min(1, (warm(x, y) * .65 + warmer(x, y) * .35 - .5) * 3)), k = Math.abs(w);
    return w > 0 ? [c[0] * (1 + .55 * k), c[1] * (1 + .16 * k), c[2] * (1 - .25 * k)] : [c[0] * (1 - .28 * k), c[1] * (1 - .1 * k), c[2] * (1 + .4 * k)];
  };
  /** the rosettes on the ground ([x, y, radius]): the low plants keep off them, as they do off a real one */
  const rosettes: [number, number, number][] = [];
  const shaded = (x: number, y: number) => rosettes.some((o) => Math.hypot(o[0] - x, o[1] - y) < o[2]);
  const eco = ecology(seed), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  /** the communities here: from the ground's corners, between them by their share (so a tile's edge is its
   *  neighbour's, and nothing steps there); a bigger patch asks the ecology at each plant */
  const small = area < .1, corner = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => eco.weights(x, y));
  const weightsAt = (x: number, y: number) => {
    if (!small) return eco.weights(x, y);
    const u = (x - x0) / (x1 - x0), v = (y - y0) / (y1 - y0);
    return corner[0].map((_, k) => (corner[0][k] * (1 - u) + corner[1][k] * u) * (1 - v) + (corner[2][k] * (1 - u) + corner[3][k] * u) * v);
  };
  const abundAt = (kind: Kind, x: number, y: number) => AFFINITY[kind].reduce((a, v, k) => a + v * weightsAt(x, y)[k], 0);
  /** the most of a kind anywhere here (at a corner, for a tile; a bound for a bigger patch) */
  const peak = (kind: Kind) => small ? Math.max(...corner.map((c) => AFFINITY[kind].reduce((a, v, k) => a + v * c[k], 0))) : Math.max(...AFFINITY[kind]);
  // (a fraction of a plant left over is tried or not by chance: a small tile keeps the meadow's mean)
  const count = (perM2: number) => { const n = perM2 * area * density; return Math.floor(n) + (r() < n - Math.floor(n) ? 1 : 0); };
  /** tries as many plants as the kind's most abundance here asks, each kept by its abundance where it falls and its
   *  colony (dense where its drift is high): so the numbers follow the communities and the drifts, and a kind can be
   *  missing from a place, or crowd it */
  let grown = 0;
  const scatter = (kind: Kind, perM2: number, d: (x: number, y: number) => number, bias: number, each: (x: number, y: number) => void, low = false) => {
    r = stream(++grown);
    if (draft && !DRAFTED.includes(kind)) return;
    const top = peak(kind); if (top <= 0) return;
    const n = count(perM2 * top / meanAccept(bias));
    for (let k = 0; k < n; k++) {
      const [x, y] = where();
      if (r() < Math.pow(d(x, y), bias) * 1.6 && r() * top < abundAt(kind, x, y)) {
        muted = !!avoid?.(x, y) || (low && shaded(x, y)) || (!!rocks.thin && own([x, y, 0], grown + 57) < rocks.thin(x, y) * (kind === 'grass' ? .3 : kind === 'clover' ? .86 : 1));
        const track = rocks.track?.(x, y);
        const wear = track?.wear ?? rocks.wear?.(x, y) ?? 0;
        if (wear > 0) {
          const grass = kind === 'grass' || kind === 'tussock', creeping = kind === 'clover';
          const retained = grass ? .21 : creeping ? .09 : kind === 'straw' ? .39 : 0;
          const loss = track ? smooth(.14, .92, wear) : wear;
          muted ||= own([x, y, 0], grown) < loss * (1 - retained);
          const lowLeaves = track && (kind === 'lobed' || kind === 'toothed' || kind === 'plantain' || kind === 'dandelion');
          pressed = grass || creeping || lowLeaves ? (track ? Math.min(1, 1.8 * wear) : wear) : 0;
          laid = track ? pressed : 0;
          leanX = track?.dx ?? 0; leanY = track?.dy ?? 1;
        }
        each(x, y);
        muted = false; pressed = 0; laid = 0;
      }
    }
  };

  // (a plant rooted where nothing grows is drawn all the same, and not kept)
  const pressPoint = (v: number[], i: number, pl: number[]) => {
    const lean = v[i + 2] * (.63 + .42 * laid) * pressed;
    const across = ((v[i] - pl[0]) * leanY - (v[i + 1] - pl[1]) * leanX) * .64 * laid;
    v[i] += lean * leanX - across * leanY;
    v[i + 1] += lean * leanY + across * leanX;
    v[i + 2] *= 1 - .89 * pressed;
  };
  const blade = (R: V3, M: V3, T: V3, width: number, kind: number, col: V3, pl: number[]) => {
    const v = [R[0], R[1], R[2], width, M[0], M[1], M[2], kind, T[0], T[1], T[2], r(), col[0], col[1], col[2], 0, pl[0], pl[1], pl[2], pl[3]];
    if (pressed) {
      for (const i of [0, 4, 8]) pressPoint(v, i, pl);
      v[12] *= 1 + .36 * pressed;
      // Backlit and bruised blades expose some of the pale underside in the direction of travel.
      v[12] += .096 * laid; v[13] += .064 * laid; v[14] += .024 * laid;
    }
    if (!muted) blades.push(...v);
  };
  const leaf = (P: V3, az: number, elev: number, len: number, curl: number, fold: number, kind: number, col: V3, pl: number[]) => {
    const v = [P[0], P[1], P[2], az, elev, len, curl, fold, col[0], col[1], col[2], kind + r() * .98, pl[0], pl[1], pl[2], pl[3]];
    if (pressed) {
      pressPoint(v, 0, pl);
      v[5] *= 1 - .25 * laid;
      v[8] += .048 * laid; v[9] += .039 * laid; v[10] += .013 * laid;
      v[4] *= 1 - .7 * pressed;
    }
    if (!muted) leaves.push(...v);
  };
  const head = (C: V3, n: V3, size: number, species: number, pl: number[], base?: V3) => {
    const cols = PETALS[species], col = vary(base ?? cols[Math.floor(r() * cols.length)], r, base ? .06 : .18), c2 = vary(CENTRES[species], r, .15);
    const v = [C[0], C[1], C[2], size, n[0], n[1], n[2], r() * Math.PI * 2, col[0], col[1], col[2], species, c2[0], c2[1], c2[2], r(), pl[0], pl[1], pl[2], pl[3]];
    if (!muted) { heads.push(...v); census[SPECIES_NAMES[species]]++; }
  };
  const up = (lean: number, az: number): V3 => { const s = Math.sin(lean); return [Math.cos(az) * s, Math.sin(az) * s, Math.cos(lean)]; };
  /** a number of a place's own, 0 … 1 (k: which): for shaping a thing without disturbing the draws that lay the rest out */
  const own = (P: V3, k: number) => { const s = Math.sin(P[0] * 127.1 + P[1] * 311.7 + P[2] * 74.7 + k * 19.19) * 43758.5453; return s - Math.floor(s); };
  /** a stem from R to T, bowed to one side; coming into a head's back the way the head faces (n), if it bears one. It
   *  gives back its curve, for what grows on it */
  const stem = (R: V3, T: V3, width: number, pl: number[], bow = .15, n?: V3): Curve => {
    const a = r() * Math.PI * 2, H = Math.hypot(T[0] - R[0], T[1] - R[1], T[2] - R[2]), L = H * bow * r();
    let M: V3 = [(R[0] + T[0]) / 2 + Math.cos(a) * L, (R[1] + T[1]) / 2 + Math.sin(a) * L, (R[2] + T[2]) / 2];
    if (n) {
      const e = Math.max(n[2], .3), k = H * (.24 + .2 * e) / Math.hypot(n[0], n[1], e);
      M = mix3(M, [T[0] - n[0] * k, T[1] - n[1] * k, T[2] - e * k], .8);
    }
    M[2] = Math.max(M[2], .003);
    blade(R, M, T, width, STEM, vary(GREENS.stem, r, .3), pl);
    return [R, M, T];
  };
  /** a point on a curve */
  const on = ([R, M, T]: Curve, s: number) => [0, 1, 2].map((i) => (1 - s) * (1 - s) * R[i] + 2 * s * (1 - s) * M[i] + s * s * T[i]) as V3;
  /** a leaf's stalk: up out of the ground, then over to where the leaf is */
  const stalk = (R: V3, T: V3): V3 => { const b = (T[2] - R[2]) * .35, a = own(T, 1) * 6.283; return [R[0] + (T[0] - R[0]) * .3 + Math.cos(a) * b, R[1] + (T[1] - R[1]) * .3 + Math.sin(a) * b, R[2] + (T[2] - R[2]) * .68]; };
  /** a point along a stem's straight line (for leaves and branches off it) */
  const along = (R: V3, T: V3, s: number): V3 => [R[0] + (T[0] - R[0]) * s, R[1] + (T[1] - R[1]) * s, R[2] + (T[2] - R[2]) * s];
  /** a needle burst: thin blades fanned out from a point, up and outward, each drooping by its length */
  const burst = (P: V3, n: number, len: number, col: V3, pl: number[], rise = .5, width = .0011) => {
    for (let k = 0; k < n; k++) {
      const az = r() * Math.PI * 2, el = (rise + (r() - .5) * .8) * Math.PI / 2, L = len * (.35 + .8 * r()), a2 = az + (r() - .5) * .5;
      const d: V3 = [Math.cos(az) * Math.cos(el), Math.sin(az) * Math.cos(el), Math.sin(el)];
      const T: V3 = [P[0] + Math.cos(a2) * Math.cos(el) * L, P[1] + Math.sin(a2) * Math.cos(el) * L, Math.max(.004, P[2] + d[2] * L - .3 * L)];
      const M: V3 = [P[0] + d[0] * L * .5, P[1] + d[1] * L * .5, Math.max(.004, P[2] + d[2] * L * .6)];
      blade(P, M, T, width * (.8 + .4 * r()), NEEDLE, vary(col, r, .35), pl);
    }
  };
  /** cut leaves out round a point on a stem, arching over: a cosmos's threads, a yarrow's feathers */
  const fronds = (P: V3, n: number, len: number, kind: number, col: V3, pl: number[], rise = .5) => {
    const a = r() * Math.PI * 2;
    for (let k = 0; k < n; k++) leaf(P, a + (k + (r() - .5) * .6) * Math.PI * 2 / n, rise + (r() - .5) * .5, len * (.7 + .5 * r()), .15 + .45 * r(), .1 * r(), kind, vary(col, r, .25), pl);
  };
  /** a rosette flat on the ground: leaves all round, the outer ones longer, lying lower */
  const rosette = (x: number, y: number, n: number, len: number, kind: number, col: V3) => {
    const pl = plant(x, y, 3), a = r() * Math.PI * 2;
    for (let k = 0; k < n; k++) {
      const out = 1 - k / n;   // (from the outermost in, round by the golden angle)
      leaf([x, y, .006 + .012 * (1 - out)], a + k * 2.39996 + (r() - .5) * .4, .22 + .75 * (1 - out) + .2 * r(), len * (.5 + .5 * out) * (.85 + .3 * r()), .25 + .3 * r(), .12 + .2 * r(), kind, vary(mix3(col, GREENS.fresh, .35 * (1 - out)), r, .25), pl);
    }
    rosettes.push([x, y, len * .62]);
  };

  // ── the rosettes: plantain, dandelion (first: the low plants grow round them) ──
  scatter('plantain', 7, dRosette, 1.2, (x, y) => rosette(x, y, 6 + Math.floor(5 * r()), .06 + .035 * r(), PLANTAIN, here(mix3(GREENS.clover, GREENS.fresh, .3 * r()), x, y)));
  scatter('dandelion', 7, (x, y) => 1 - dRosette(x, y), 1.2, (x, y) => rosette(x, y, 8 + Math.floor(7 * r()), .075 + .045 * r(), DANDELION, here(mix3(GREENS.grass, GREENS.clover, r()), x, y)));

  // ── the ground cover: clover, lobed leaves, strawberries, yarrow, grass ──
  scatter('clover', 2400, dClover, .9, (x, y) => {
    const pl = plant(x, y, 2.5), h = .015 + .06 * r(), lean = .5 * r(), a = r() * Math.PI * 2;
    const T: V3 = [x + Math.cos(a) * h * lean, y + Math.sin(a) * h * lean, h];
    blade([x, y, 0], stalk([x, y, 0], T), T, .0012, STEM, vary(GREENS.stem, r, .3), pl);
    const rot = r() * Math.PI * 2, len = .012 + .012 * r(), col = vary(here(mix3(GREENS.clover, GREENS.blue, .4 * r()), x, y), r, .4);
    for (let k = 0; k < 3; k++) leaf(T, rot + k * Math.PI * 2 / 3 + (r() - .5) * .3, .1 + .4 * r(), len * (.9 + .2 * r()), .5 * r(), .2 + .35 * r(), CLOVER, col, pl);
  }, true);
  scatter('lobed', 260, dClover, .6, (x, y) => {
    const pl = plant(x, y, 2), h = .02 + .09 * r(), T: V3 = [x + (r() - .5) * .03, y + (r() - .5) * .03, h];
    blade([x, y, 0], stalk([x, y, 0], T), T, .0018, STEM, vary(GREENS.stem, r, .3), pl);
    leaf(T, r() * Math.PI * 2, (r() - .5) * .4, .03 + .03 * r(), -.15 + .5 * r(), .1, LOBED, vary(here(mix3(GREENS.blue, GREENS.sage, .7 * r()), x, y), r, .3), pl);
  }, true);
  scatter('toothed', 90, dToothed, 1.8, (x, y) => {
    const pl = plant(x, y, 2), h = .035 + .06 * r(), T: V3 = [x + (r() - .5) * .04, y + (r() - .5) * .04, h], rot = r() * Math.PI * 2, len = .014 + .012 * r();
    blade([x, y, 0], stalk([x, y, 0], T), T, .0015, STEM, vary(mix3(GREENS.stem, GREENS.seed, .5 * r()), r, .3), pl);
    const col = vary(here(mix3(GREENS.clover, GREENS.fresh, .1 + .4 * r()), x, y), r, .3);
    for (let k = 0; k < 3; k++) leaf(T, rot + (k - 1) * 1.75 + (r() - .5) * .25, .1 + .3 * r(), len * (k === 1 ? 1.1 : .95), .15 + .3 * r(), .2 + .3 * r(), TOOTHED, col, pl);
  }, true);
  scatter('yarrow', 30, dYarrow, 1.6, (x, y) => fronds([x, y, .008], 4 + Math.floor(5 * r()), .06 + .05 * r(), FEATHER, here(mix3(GREENS.sage, GREENS.grass, .3 + .5 * r()), x, y), plant(x, y, 2), .75));
  // (last year's stalks, bleached, lying about under it all)
  scatter('straw', 170, any, 1, (x, y) => {
    const a = r() * Math.PI * 2, L = .03 + .09 * r(), z = .003 + .02 * r(), b = (r() - .5) * .3 * L, T: V3 = [x + Math.cos(a) * L, y + Math.sin(a) * L, z + .012 * r()];
    blade([x, y, z], [x + Math.cos(a) * L * .5 - Math.sin(a) * b, y + Math.sin(a) * L * .5 + Math.cos(a) * b, z + .008], T, .0012 + .0012 * r(), STEM, vary(mix3(GREENS.straw, GREENS.seed, r()), r, .5), plant(x, y, 5));
  });
  scatter('grass', 1300, dGrass, 1.1, (x, y) => {
    // (where grass rules, it grows long and stands up: a sward; among the others it is short and lies down)
    const rule = Math.min(1, Math.max(0, (abundAt('grass', x, y) - 1) / 1.2));
    const rank = rocks.rank?.(x, y) ?? 0, dark = rank * .85, short = rocks.thin?.(x, y) ?? 0;
    const pl = plant(x, y, 1.2 - .3 * rule), L = (.05 + .14 * r()) * (1 + .9 * rule) * (1 + .45 * rank) * (1 - .68 * short), lean = (.3 + .7 * r()) * (1 - .45 * rule), az = r() * Math.PI * 2, d = up(lean, az);
    const T: V3 = [x + d[0] * L * 1.1, y + d[1] * L * 1.1, Math.max(.01, d[2] * L - .2 * L)];
    blade([x, y, 0], [x + d[0] * L * .35, y + d[1] * L * .35, d[2] * L * .7], T, .0025 + .004 * r() * r(), GRASS, vary(mix3(here(mix3(mix3(GREENS.grass, GREENS.bright, .35 * rule), GREENS.deep, (.3 + r() * .6) * (1 - .5 * rule)), x, y), GREENS.deep, dark), r, .35), pl);
  }, true);
  // (tussocks: fine blades from one root, up and arching over all round; in some, the grass in seed)
  scatter('tussock', 20, dNeedle, 1.4, (x, y) => {
    const pl = plant(x, y, 1.1), size = .6 + .6 * r(), col = here(mix3(GREENS.grass, mix3(GREENS.bright, GREENS.sage, r()), .2 + .5 * r()), x, y);
    for (let k = 22 + Math.floor(30 * r() * size); k > 0; k--) {
      const a = r() * Math.PI * 2, o = .014 * size * Math.sqrt(r()), out = (.25 + .75 * r()), L = (.09 + .12 * r()) * size, R: V3 = [x + Math.cos(a) * o, y + Math.sin(a) * o, 0], b = a + (r() - .5) * .9;
      const M: V3 = [R[0] + Math.cos(a) * L * .4 * out, R[1] + Math.sin(a) * L * .4 * out, L * (1.05 - .35 * out)];
      blade(R, M, [M[0] + Math.cos(b) * L * .75 * out, M[1] + Math.sin(b) * L * .75 * out, Math.max(.008, M[2] + L * (.45 - 1.05 * out))], .0016 + .0016 * r(), GRASS, vary(col, r, .4), pl);
    }
    for (let k = Math.floor(r() * 3.4 - .4); k > 0; k--) {
      const a = r() * Math.PI * 2, h = .2 + .16 * r(), lean = .03 + .06 * r(), R: V3 = [x, y, 0], T: V3 = [x + Math.cos(a) * lean, y + Math.sin(a) * lean, h], sc = mix3(GREENS.seed, GREENS.straw, r());
      const M: V3 = [x + Math.cos(a) * lean * .25, y + Math.sin(a) * lean * .25, h * .6]; blade(R, M, T, .0011, STEM, mix3(GREENS.stem, GREENS.straw, .4), pl);
      // (the panicle: fine branches in tiers, shorter toward the top, a spikelet at each one's end and one along it)
      for (let t = 0; t < 1; t += .11) {
        const P = [0, 1, 2].map((i) => { const u = .62 + .38 * t; return (1 - u) * (1 - u) * R[i] + 2 * u * (1 - u) * M[i] + u * u * T[i]; }) as V3, l = (.028 * (1 - t) + .006) * (.7 + .5 * r()), a0 = r() * 6.283;
        for (let j = 0; j < 2; j++) {
          const b = a0 + j * 2.6 + r(), E: V3 = [P[0] + Math.cos(b) * l, P[1] + Math.sin(b) * l, P[2] + l * .35];
          blade(P, along(P, E, .5), E, .0005, STEM, sc, pl);
          for (const u of [.85, .5]) leaf(along(P, E, u), b + (r() - .5) * .8, .1 + .5 * r(), .0055 + .002 * r(), .1, .3, LANCE, vary(sc, r, .4), pl);
        }
      }
    }
  });

  // ── needle bursts (seedling pines: a few, their fine bright green catching the light) ──
  scatter('needle', 2.5, dNeedle, 1.5, (x, y) => {
    const pl = plant(x, y, 1.6), h = .04 + .2 * r(), T: V3 = [x + (r() - .5) * .04, y + (r() - .5) * .04, h];
    stem([x, y, 0], T, .003, pl, .05);
    const col = here(mix3(GREENS.needle, GREENS.fresh, r()), x, y), len = .04 + .035 * r();
    burst(T, 26 + Math.floor(24 * r()), len, col, pl, .4);
    if (h > .1) burst(along([x, y, 0], T, .55), 14 + Math.floor(14 * r()), len * 1.1, mix3(col, GREENS.deep, .3), pl, .2);
  });
  // ── vetch: an arching midrib with pairs of small leaflets and one at its end ──
  scatter('sprig', 70, dSprig, 1, (x, y) => {
    const pl = plant(x, y, 1.4), az = r() * Math.PI * 2, L = .12 + .14 * r(), col = vary(here(mix3(GREENS.clover, GREENS.fresh, .6 * r()), x, y), r, .25);
    const R: V3 = [x, y, 0], T: V3 = [x + Math.cos(az) * L, y + Math.sin(az) * L, .04 + .12 * r()];
    // (the rib curving off to one side; the leaflets in pairs, or on some plants one by one, not quite evenly, a few still small)
    const side_ = (own(T, 1) - .5) * .55 * L, step = own(T, 2) < .5 ? .031 : 0, M: V3 = [x + Math.cos(az) * L * .4 - Math.sin(az) * side_, y + Math.sin(az) * L * .4 + Math.cos(az) * side_, T[2] * 1.4];
    blade(R, M, T, .0016, STEM, vary(GREENS.stem, r, .3), pl);
    for (let s = .16; s < .97; s += .062) {
      const at = on([R, M, T], s), ll = .02 * (1.2 - s) + .007, way = Math.atan2((1 - s) * (M[1] - y) + s * (T[1] - M[1]), (1 - s) * (M[0] - x) + s * (T[0] - M[0]));
      for (const side of [-1, 1]) leaf(on([R, M, T], Math.min(.99, s + (side > 0 ? step : 0) + (own(at, side) - .5) * .024)), way + side * (.95 + .5 * r()), .2 + .3 * r(), ll * (.9 + .2 * r()) * (own(at, side + 5) < .1 ? .5 : 1), .3 * r(), .15 + .25 * r(), LANCE, col, pl);
    }
    leaf(T, Math.atan2(T[1] - M[1], T[0] - M[0]), .1, .013, .2, .2, LANCE, col, pl);
  });

  // ── flowers ──
  /** one flower plant: a stem to each head, a few leaves on it */
  /** the flower heads grown so far on this tile (x, y, z, radius): a head finds its own room among them */
  const placed: number[][] = draft ?? [];
  /** those of the tiles round about, that reach this one's. Where two would cut through each other the smaller doesn't
   *  grow: each tile sees the same, whichever is grown first, and nothing else moves */
  const rivals: number[][] = [];
  if (tile && !draft) {
    const w = x1 - x0, h = y1 - y0, reach = .35;
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if (i || j) for (const o of draftOf(seed, [x0 + i * w, y0 + j * h, x1 + i * w, y1 + j * h], density, [tile[0] + i, tile[1] + j]))
      if (o[0] > x0 - reach && o[0] < x1 + reach && o[1] > y0 - reach && o[1] < y1 + reach) rivals.push(o);
  }
  const outdone = (C: V3, rad: number) => rivals.some((o) => (o[3] > rad || (o[3] === rad && o[0] > C[0])) && Math.hypot(o[0] - C[0], o[1] - C[1]) < (o[3] + rad) * .92 && Math.abs(o[2] - C[2]) < .045);
  const crowded = (C: V3, rad: number) => placed.some((o) => Math.hypot(o[0] - C[0], o[1] - C[1]) < (o[3] + rad) * .92 && Math.abs(o[2] - C[2]) < .045);
  const flowerPlant = (x: number, y: number, species: number, h: number, size: number, heads_: number, leafKind: number) => {
    const pl = plant(x, y, 1), cols = PETALS[species], hue = cols[Math.floor(r() * cols.length)];
    const R: V3 = [x, y, 0], fork: V3 = [x + (r() - .5) * .03, y + (r() - .5) * .03, h * (.45 + .2 * r())];
    // (its main stem's curve: the leaves grow on it)
    let main: Curve | null = heads_ > 1 ? stem(R, fork, .0036, pl, .3) : null;
    const kept = muted;
    for (let k = 0; k < heads_; k++) {
      // (a head crowding one already there, at about its height, leans its stem another way; failing that it stands
      // clear above or below it, as flowers jostling for the light do)
      const hs = size * (.85 + .3 * r());
      let a = 0, C: V3 = [x, y, h];
      for (let tries = 0; tries < 6; tries++) {
        a = r() * Math.PI * 2;
        const spread = (heads_ > 1 ? .04 + .07 * r() : .03 * r()) * (1 + tries * .3), hh = h * (heads_ > 1 ? .8 + .3 * r() : 1);
        C = [x + Math.cos(a) * spread, y + Math.sin(a) * spread, hh];
        if (!crowded(C, hs)) break;
      }
      for (let lift = 0; lift < 8 && crowded(C, hs); lift++) C[2] += lift % 2 ? -.05 * lift : .05 * lift;
      C[2] = Math.min(.66, Math.max(.08, C[2]));
      placed.push([C[0], C[1], C[2], hs]);
      muted = kept || outdone(C, hs);
      const hh = C[2], from = heads_ > 1 ? fork : R;
      // (how the head faces: about half look up, leaning a little the way the stem leans or toward the sun; a third tilt
      // well over; and a few, the heavy heads on long stems most, nod far over to one side)
      // (from two draws, as the heads always took, so the meadow's layout stays as it was)
      const q1 = r(), q2 = r(), q3 = (q1 * 9.73) % 1, q4 = (q2 * 13.1) % 1, heavy = species === COSMOS || species === GOLDEN || species === SCARLET;
      const lean = q1 < .5 ? .06 + .26 * q3 : q1 < (heavy ? .86 : .94) ? .34 + .42 * q3 : .8 + .5 * q3;
      const n = up(lean, q2 < .55 ? SUN_AZ + (q4 - .5) * 1.4 : a + (q4 - .5));
      // (right up under the disc, which stands a twentieth of the head's radius over its middle: seen from the side, a gap shows)
      const in_ = .04 * hs, base: V3 = [C[0] + n[0] * in_, C[1] + n[1] * in_, C[2] + n[2] * in_];
      { const c = stem(from, base, .003, pl, .15, n); main ??= c; }
      head(C, n, hs, species, pl, hue);
      if (species === COSMOS && r() < .5) {   // (a bud beside it)
        const b: V3 = [C[0] + (r() - .5) * .08, C[1] + (r() - .5) * .08, hh * (.85 + .1 * r())];
        stem(from, b, .002, pl); blade(b, [b[0], b[1], b[2] + .006], [b[0] + .001, b[1], b[2] + .012], .007, GRASS, lin(0x6b7f2a), pl);
      }
    }
    if (heads_ > 1) muted = kept;   // (a plant of one flower goes with it)
    // leaves on the stem
    if (leafKind === THREAD || leafKind === FEATHER) for (let s = .2; s < .92; s += .17) fronds(on(main!, .2 + (s - .2) * .8), 2 + Math.floor(2 * r()), (.06 + .045 * r()) * (1.15 - .5 * s), leafKind, here(mix3(GREENS.fresh, GREENS.grass, .3 + .5 * r()), x, y), pl, .45);
    else for (let k = 0; k < 2 + Math.floor(3 * r()); k++) leaf(on(main!, .1 + .5 * r()), r() * Math.PI * 2, .1 + .4 * r(), .022 + .028 * r(), .3 * r(), .3, leafKind, vary(mix3(GREENS.stem, GREENS.deep, .5), r, .3), pl);
  };
  scatter('cosmos', 14, dPink, 2.2, (x, y) => flowerPlant(x, y, COSMOS, .34 + .3 * r(), .036, 1 + Math.floor(r() * 2.4), THREAD));
  scatter('golden', 16, dGold, 2, (x, y) => flowerPlant(x, y, GOLDEN, .22 + .25 * r(), .022, 1 + Math.floor(r() * 2), LANCE));
  scatter('scarlet', 22, dRed, 2, (x, y) => flowerPlant(x, y, SCARLET, .18 + .22 * r(), .016, 1 + Math.floor(r() * 3), LANCE));
  scatter('purple', 14, dPurple, 2, (x, y) => flowerPlant(x, y, PURPLE, .14 + .2 * r(), .014, 1 + Math.floor(r() * 3), LANCE));
  scatter('chamomile', 12, dWhite, 1.8, (x, y) => flowerPlant(x, y, CHAMOMILE, .2 + .2 * r(), .011, 2 + Math.floor(r() * 4), FEATHER));
  // clusters: forget-me-nots (a domed head of small blue flowers) and white sprays (loose branching florets)
  const cluster = (x: number, y: number, species: number, h: number, n: number, radius: number, size: number, branches: number) => {
    const pl = plant(x, y, 1.1), R: V3 = [x, y, 0]; let trunk: Curve | null = null;
    for (let b = 0; b < branches; b++) {
      const a = r() * Math.PI * 2, off = branches > 1 ? radius * (.6 + 1.2 * r()) : 0;
      const C: V3 = [x + Math.cos(a) * off, y + Math.sin(a) * off, h * (.8 + .3 * r())];
      // (the first from the root, the others branching off it partway up; each opening into its spray from a little below)
      const hub: V3 = [C[0], C[1], C[2] - radius * .7], c = stem(trunk ? on(trunk, .3 + .4 * own(C, 1)) : R, hub, trunk ? .0017 : .0024, pl, .3); trunk ??= c;
      for (let k = 0; k < n; k++) {
        const t = r() * Math.PI * 2, d = radius * Math.sqrt(r()), F: V3 = [C[0] + Math.cos(t) * d, C[1] + Math.sin(t) * d, C[2] + .012 * (1 - d / radius) - .004];
        const w = (own(F, 1) - .5) * .5, A: V3 = [hub[0] + (F[0] - hub[0]) * .5 - (F[1] - hub[1]) * w, hub[1] + (F[1] - hub[1]) * .5 + (F[0] - hub[0]) * w, hub[2] + (F[2] - hub[2]) * .4];
        blade(hub, A, F, .0008, STEM, vary(GREENS.stem, r, .3), pl);
        head(F, up(.25 * r() + .6 * d / radius, t), size * (.8 + .4 * r()), species, pl);
      }
      leaf(on(c, .3 + .3 * r()), r() * Math.PI * 2, .3, .03 + .02 * r(), .2, .3, LANCE, vary(here(mix3(GREENS.clover, GREENS.blue, .5), x, y), r, .3), pl);
    }
  };
  // (in a damp hollow forget-me-nots run together into a carpet: more heads to a spray, wider)
  scatter('forget', 26, dBlue, 2.2, (x, y) => { const k = Math.min(1, abundAt('forget', x, y) / 4); cluster(x, y, FORGET, .1 + .15 * r(), 6 + Math.floor((9 + 14 * k) * r()), .022 + .02 * k, .0048 * (1 + .25 * k), 1 + Math.floor(r() * (2 + 2 * k))); });
  scatter('floret', 22, dWhite, 1.8, (x, y) => cluster(x, y, FLORET, .2 + .25 * r(), 5 + Math.floor(6 * r()), .028, .0034, 3 + Math.floor(r() * 3)));

  // ── the cropped turf fungi stand in: fine short grass, close together (last but the boulders', and drawn from its own
  // stream, so nothing else moves) ──
  if (rocks.lawn) {
    r = stream(901);
    for (let n = Math.round(27000 * area * density); n > 0; n--) {
      const [x, y] = where(), keep = r() < rocks.lawn(x, y) * (.55 + .8 * warmer(x, y)) && !avoid?.(x, y);
      const pl = plant(x, y, 3), L = .013 + .027 * r() * r(), az = r() * Math.PI * 2, d = up(.25 + .9 * r(), az), col = vary(here(mix3(GREENS.grass, mix3(GREENS.bright, GREENS.deep, r()), .55), x, y), r, .4);
      muted = !keep;
      blade([x, y, 0], [x + d[0] * L * .4, y + d[1] * L * .4, d[2] * L * .75], [x + d[0] * L * 1.1, y + d[1] * L * 1.1, Math.max(.004, d[2] * L * .85)], .0016 + .0016 * r(), GRASS, col, pl);
    }
    muted = false;
  }

  // ── mossy saxifrage on the boulders: a tight cushion of tiny bright leaves, white flowers on thin stalks over it ──
  // (stiff, so it hardly sways, and not leant by a finger: it is rooted in the stone, not the ground)
  r = stream(++grown);
  for (const [x, y, z, size] of rocks.cushions ?? []) {
    const pl = plant(x, y, 9), dome = size * .45, col = mix3(GREENS.needle, GREENS.clover, .35 + .3 * r());
    // (packed rosettes of tiny leaves over a low dome, darker down its sides)
    for (let k = Math.floor(size * size * 1.1e5); k > 0; k--) {
      const t = r() * Math.PI * 2, d = size * Math.sqrt(r()), e = d / size, h = dome * Math.sqrt(Math.max(0, 1 - e * e));
      const P: V3 = [x + Math.cos(t) * d, y + Math.sin(t) * d, z + h], rot = r() * Math.PI * 2, c = vary(mix3(col, GREENS.deep, (1 - h / dome) * .6), r, .25);
      for (let l = 0; l < 6; l++) leaf(P, rot + l * Math.PI / 3, .35 + .5 * (1 - e), .005 + .003 * r(), .2, .2, LANCE, c, pl);
    }
    for (let k = 2 + Math.floor(r() * size * 160); k > 0; k--) {
      const t = r() * Math.PI * 2, d = size * .8 * Math.sqrt(r()), R: V3 = [x + Math.cos(t) * d, y + Math.sin(t) * d, z + dome * .6];
      const C: V3 = [R[0] + (r() - .5) * .01, R[1] + (r() - .5) * .01, z + dome + .025 + .04 * r()];
      blade(R, along(R, C, .5), C, .0007, STEM, vary(GREENS.stem, r, .3), pl);
      head(C, up(.15 + .35 * r(), r() * Math.PI * 2), .0045 * (.8 + .4 * r()), FLORET, pl);
    }
  }

  // A thin sward of low, traffic-tolerant grass survives along the tread. The locations are drawn
  // independently of wear so the same tufts show through a faint route and persist along a worn shoulder.
  if (rocks.track) {
    const sites = stream(0x74757266), n = Math.floor(360 * area * density + sites());
    for (let i = 0; i < n; i++) {
      const x = x0 + sites()*(x1-x0), y = y0 + sites()*(y1-y0), chance = sites();
      const track = rocks.track(x,y);
      if (!track || chance >= smooth(.09,.35,track.wear)*(1-smooth(.53,.92,track.wear)) || avoid?.(x,y)) continue;
      r = stream(0x74750000+i);
      const pl = plant(x,y,2.4), length = .07+.075*r(), height = .021+.024*r();
      const angle = Math.atan2(track.dy,track.dx) + (r()-.5)*.46;
      const col = here(mix3(GREENS.sage, GREENS.straw, .16+.38*r()),x,y);
      for (let bladeIndex = 0; bladeIndex < 5; bladeIndex++) {
        const turn = angle + (r()-.5)*.76, len = length*(.52+.65*r());
        const dx = len*Math.cos(turn), dy = len*Math.sin(turn);
        blade([x,y,.002], [x+dx*.34,y+dy*.34,height], [x+dx,y+dy,.012+height*.5*r()],
          .0025+.002*r(), GRASS, vary(col,r,.25), pl);
      }
    }
  }
  return { bounds, cover: eco.cover(cx, cy), blades: blades.done((o, d) => Math.max(d[o + 2], d[o + 10])), nBlades: blades.n, leaves: leaves.done((o, d) => d[o + 2]), nLeaves: leaves.n, heads: heads.done(), nHeads: heads.n, census };
}
