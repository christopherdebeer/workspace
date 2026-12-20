/**
 * The meadow, grown from a seed: every plant in a patch of ground, as instance data for the renderer.
 *
 * World: metres, x right, y up the screen, z up out of the ground (the camera looks straight down from above).
 * Three kinds of part, each one instanced draw:
 *  - blades: a quadratic curve (root, control, tip) with a width: grass, needles, stems, pedicels, sprig leaflets
 *  - leaves: a bent card with a shape drawn in the fragment shader: clover leaflets, lobed leaves, lance leaves
 *  - heads: a flower, a disc drawn petal by petal in the fragment shader
 * Every part carries its plant (x, y, phase, stiffness): the wind bends a plant as one, by height, so a head stays on
 * its stem and a leaflet on its sprig (render.ts SWAY).
 */
import { seeded, hash, type Rand } from '../kit/rng';

export type V3 = [number, number, number];
/** floats per instance (render.ts reads them as vec4s) */
export const BLADE = 20, LEAF = 16, HEAD = 20;
/** blade kinds */
export const GRASS = 0, STEM = 1, NEEDLE = 2;
/** leaf kinds */
export const CLOVER = 0, LOBED = 1, LANCE = 2;
/** flower species (render.ts FLOWER) */
export const COSMOS = 0, SCARLET = 1, GOLDEN = 2, FORGET = 3, FLORET = 4, PURPLE = 5, CHAMOMILE = 6;

export interface Meadow {
  /** the ground the plants cover: [x0, y0, x1, y1] */
  bounds: [number, number, number, number];
  blades: Float32Array; nBlades: number;
  leaves: Float32Array; nLeaves: number;
  heads: Float32Array; nHeads: number;
  /** how many of each flower (for the README and the tests) */
  census: Record<string, number>;
}

// linear-light colours (the renderer tone-maps)
const lin = (hex: number): V3 => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255].map((c) => Math.pow(c, 2.2)) as V3;
const mix3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const vary = (c: V3, r: Rand, k: number): V3 => { const f = 1 + (r() - .5) * k; return [c[0] * f, c[1] * f * (1 + (r() - .5) * k * .3), c[2] * f]; };

const GREENS = { grass: lin(0x4f7d2c), deep: lin(0x2b4a1e), clover: lin(0x3f6e2a), bright: lin(0x8fbf3a), needle: lin(0x7fae38), blue: lin(0x3d6650), stem: lin(0x557a32) };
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
  [COSMOS]: lin(0xf4c20d), [SCARLET]: lin(0x221510), [GOLDEN]: lin(0xb4520a), [FORGET]: lin(0xf6d23a),
  [FLORET]: lin(0xd8dc9a), [PURPLE]: lin(0xe9e0f0), [CHAMOMILE]: lin(0xf2c014),
};
export const SPECIES_NAMES = ['cosmos', 'scarlet', 'golden', 'forget-me-not', 'floret', 'purple', 'chamomile'];

/** smooth value noise 0..1 on a seeded lattice (where each kind grows thickest) */
function field(seed: number, scale: number) {
  const at = (i: number, j: number) => hash(seed, i, j) / 4294967296;
  return (x: number, y: number) => {
    const u = x / scale, v = y / scale, i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
    const s = fu * fu * (3 - 2 * fu), t = fv * fv * (3 - 2 * fv);
    const a = at(i, j) + (at(i + 1, j) - at(i, j)) * s, b = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * s;
    return a + (b - a) * t;
  };
}

class Out {
  data: number[] = []; n = 0;
  constructor(readonly stride: number) {}
  push(...v: number[]) { if (v.length !== this.stride) throw Error(`stride ${this.stride}, got ${v.length}`); for (const x of v) this.data.push(x); this.n++; }
  done() { return Float32Array.from(this.data); }
}

/**
 * A meadow over [x0, x1] × [y0, y1] (metres). `density` scales every count (1 for a phone's patch in full detail).
 * `tile` ([i, j]) seeds the plants of one tile of an endless meadow: its own plants, rooted in its own square, while
 * the drifts (where each kind is thickest) are the whole meadow's, so they run on across the tiles' edges.
 */
export function growMeadow(seed: number, bounds: [number, number, number, number], density = 1, tile: [number, number] | null = null): Meadow {
  const [x0, y0, x1, y1] = bounds, area = (x1 - x0) * (y1 - y0);
  const r = seeded(tile ? hash(seed, 0x6d656164, tile[0], tile[1]) : hash(seed, 0x6d656164));
  const blades = new Out(BLADE), leaves = new Out(LEAF), heads = new Out(HEAD);
  const census: Record<string, number> = Object.fromEntries(SPECIES_NAMES.map((n) => [n, 0]));
  const where = () => [x0 + r() * (x1 - x0), y0 + r() * (y1 - y0)] as const;
  /** a plant's sway identity: where it stands, its phase, how stiff */
  const plant = (x: number, y: number, stiff: number) => [x, y, r() * Math.PI * 2, stiff * (.8 + .4 * r())];
  // (each kind thickest in its own drifts)
  const drift = (k: number, scale: number) => field(hash(seed, k), scale);
  const dClover = drift(1, .22), dGrass = drift(2, .3), dNeedle = drift(3, .35), dBlue = drift(4, .28), dWhite = drift(5, .3);
  const dPink = drift(6, .4), dGold = drift(7, .35), dRed = drift(8, .3), dPurple = drift(9, .3), dSprig = drift(10, .25);
  // (a fraction of a plant left over is grown or not by chance: a small tile keeps the meadow's mean)
  const count = (perM2: number) => { const n = perM2 * area * density; return Math.floor(n) + (r() < n - Math.floor(n) ? 1 : 0); };
  /** places n plants by rejection against a drift (dense where it is high) */
  const scatter = (n: number, d: (x: number, y: number) => number, bias: number, each: (x: number, y: number) => void) => {
    for (let k = 0, tries = 0; k < n && tries < n * 12; tries++) {
      const [x, y] = where(), p = d(x, y);
      if (r() < Math.pow(p, bias) * 1.6) { each(x, y); k++; }
    }
  };

  const blade = (R: V3, M: V3, T: V3, width: number, kind: number, col: V3, pl: number[]) =>
    blades.push(R[0], R[1], R[2], width, M[0], M[1], M[2], kind, T[0], T[1], T[2], r(), col[0], col[1], col[2], 0, pl[0], pl[1], pl[2], pl[3]);
  const leaf = (P: V3, az: number, elev: number, len: number, curl: number, fold: number, kind: number, col: V3, pl: number[]) =>
    leaves.push(P[0], P[1], P[2], az, elev, len, curl, fold, col[0], col[1], col[2], kind + r() * .98, pl[0], pl[1], pl[2], pl[3]);
  const head = (C: V3, n: V3, size: number, species: number, pl: number[], base?: V3) => {
    const cols = PETALS[species], col = vary(base ?? cols[Math.floor(r() * cols.length)], r, base ? .06 : .18), c2 = vary(CENTRES[species], r, .15);
    heads.push(C[0], C[1], C[2], size, n[0], n[1], n[2], r() * Math.PI * 2, col[0], col[1], col[2], species, c2[0], c2[1], c2[2], r(), pl[0], pl[1], pl[2], pl[3]);
    census[SPECIES_NAMES[species]]++;
  };
  const up = (lean: number, az: number): V3 => { const s = Math.sin(lean); return [Math.cos(az) * s, Math.sin(az) * s, Math.cos(lean)]; };
  /** a stem from R to T, bowed a little to one side */
  const stem = (R: V3, T: V3, width: number, pl: number[], bow = .15) => {
    const a = r() * Math.PI * 2, L = Math.hypot(T[0] - R[0], T[1] - R[1], T[2] - R[2]) * bow * r();
    const M: V3 = [(R[0] + T[0]) / 2 + Math.cos(a) * L, (R[1] + T[1]) / 2 + Math.sin(a) * L, (R[2] + T[2]) / 2];
    blade(R, M, T, width, STEM, vary(GREENS.stem, r, .3), pl);
  };
  /** a point along a stem's straight line (for leaves and branches off it) */
  const along = (R: V3, T: V3, s: number): V3 => [R[0] + (T[0] - R[0]) * s, R[1] + (T[1] - R[1]) * s, R[2] + (T[2] - R[2]) * s];
  /** a needle burst: thin blades fanned out from a point, up and outward */
  const burst = (P: V3, n: number, len: number, col: V3, pl: number[], rise = .5, width = .0011) => {
    for (let k = 0; k < n; k++) {
      const az = r() * Math.PI * 2, el = (rise + (r() - .5) * .7) * Math.PI / 2, L = len * (.6 + .5 * r());
      const d: V3 = [Math.cos(az) * Math.cos(el), Math.sin(az) * Math.cos(el), Math.sin(el)];
      const T: V3 = [P[0] + d[0] * L, P[1] + d[1] * L, Math.max(.004, P[2] + d[2] * L - .25 * L * L * 4)];
      const M: V3 = [P[0] + d[0] * L * .5, P[1] + d[1] * L * .5, P[2] + d[2] * L * .55];
      blade(P, M, T, width * (.8 + .4 * r()), NEEDLE, vary(col, r, .35), pl);
    }
  };

  // ── the ground cover: clover, lobed leaves, grass ──
  scatter(count(2400), dClover, .9, (x, y) => {
    const pl = plant(x, y, 2.5), h = .015 + .06 * r(), lean = .5 * r(), a = r() * Math.PI * 2;
    const T: V3 = [x + Math.cos(a) * h * lean, y + Math.sin(a) * h * lean, h];
    blade([x, y, 0], along([x, y, 0], T, .5), T, .0012, STEM, vary(GREENS.stem, r, .3), pl);
    const rot = r() * Math.PI * 2, len = .012 + .012 * r(), col = vary(mix3(GREENS.clover, GREENS.blue, .4 * r()), r, .35);
    for (let k = 0; k < 3; k++) leaf(T, rot + k * Math.PI * 2 / 3 + (r() - .5) * .3, .15 + .25 * r(), len, .25 * r(), .25 + .2 * r(), CLOVER, col, pl);
  });
  scatter(count(260), dClover, .6, (x, y) => {
    const pl = plant(x, y, 2), h = .02 + .09 * r(), T: V3 = [x + (r() - .5) * .03, y + (r() - .5) * .03, h];
    blade([x, y, 0], along([x, y, 0], T, .5), T, .0018, STEM, vary(GREENS.stem, r, .3), pl);
    leaf(T, r() * Math.PI * 2, (r() - .5) * .4, .025 + .025 * r(), .1 + .25 * r(), .1, LOBED, vary(mix3(GREENS.deep, GREENS.clover, .7 * r()), r, .3), pl);
  });
  scatter(count(1300), dGrass, 1.1, (x, y) => {
    const pl = plant(x, y, 1.2), L = .05 + .14 * r(), lean = (.3 + .7 * r()), az = r() * Math.PI * 2, d = up(lean, az);
    const T: V3 = [x + d[0] * L * 1.1, y + d[1] * L * 1.1, Math.max(.01, d[2] * L - .2 * L)];
    blade([x, y, 0], [x + d[0] * L * .35, y + d[1] * L * .35, d[2] * L * .7], T, .003 + .003 * r(), GRASS, vary(mix3(GREENS.grass, GREENS.deep, .3 + r() * .6), r, .35), pl);
  });

  // ── needle bursts (seedling pines and fennel-like tufts: the fine bright green that catches the light) ──
  scatter(count(28), dNeedle, 1.5, (x, y) => {
    const pl = plant(x, y, 1.6), h = .04 + .2 * r(), T: V3 = [x + (r() - .5) * .04, y + (r() - .5) * .04, h];
    stem([x, y, 0], T, .003, pl, .05);
    const col = mix3(GREENS.needle, GREENS.bright, r() * .7), len = .05 + .05 * r();
    burst(T, 40 + Math.floor(40 * r()), len, col, pl, .45);
    if (h > .1) burst(along([x, y, 0], T, .55), 20 + Math.floor(20 * r()), len * 1.1, mix3(col, GREENS.deep, .3), pl, .2);
  });
  // ── feathery sprigs: an arching midrib with pairs of small leaflets ──
  scatter(count(70), dSprig, 1, (x, y) => {
    const pl = plant(x, y, 1.4), az = r() * Math.PI * 2, L = .12 + .14 * r(), col = vary(mix3(GREENS.clover, GREENS.bright, .35 * r()), r, .25);
    const R: V3 = [x, y, 0], T: V3 = [x + Math.cos(az) * L, y + Math.sin(az) * L, .04 + .12 * r()];
    const M: V3 = [x + Math.cos(az) * L * .3, y + Math.sin(az) * L * .3, T[2] * 1.4];
    blade(R, M, T, .0016, STEM, vary(GREENS.stem, r, .3), pl);
    const q = (s: number): V3 => [0, 1, 2].map((i) => (1 - s) * (1 - s) * R[i] + 2 * s * (1 - s) * M[i] + s * s * T[i]) as V3;
    for (let s = .18; s < .98; s += .045) {
      const P = q(s), ll = .022 * (1.15 - s) + .006;
      for (const side of [-1, 1]) {
        const a = az + side * (1.0 + .3 * r()), Tl: V3 = [P[0] + Math.cos(a) * ll, P[1] + Math.sin(a) * ll, P[2] + ll * (.2 + .2 * r())];
        blade(P, along(P, Tl, .5), Tl, .0018, NEEDLE, col, pl);
      }
    }
  });

  // ── flowers ──
  /** one flower plant: a stem to each head, a few leaves on it */
  /** the flower heads grown so far on this tile (x, y, z, radius): a head finds its own room among them */
  const placed: number[][] = [];
  const crowded = (C: V3, rad: number) => placed.some((o) => Math.hypot(o[0] - C[0], o[1] - C[1]) < (o[3] + rad) * .92 && Math.abs(o[2] - C[2]) < .045);
  const flowerPlant = (x: number, y: number, species: number, h: number, size: number, heads_: number, leafKind: number | 'needles') => {
    const pl = plant(x, y, 1), cols = PETALS[species], hue = cols[Math.floor(r() * cols.length)];
    const R: V3 = [x, y, 0], fork: V3 = [x + (r() - .5) * .03, y + (r() - .5) * .03, h * (.45 + .2 * r())];
    if (heads_ > 1) stem(R, fork, .0035, pl, .08);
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
      const hh = C[2], from = heads_ > 1 ? fork : R;
      // (the head faces up, leaning a little the way its stem leans, and toward the light)
      const n = up(.12 + .3 * r(), a + (r() - .5));
      const base: V3 = [C[0] - n[0] * .004, C[1] - n[1] * .004, C[2] - n[2] * .004];
      stem(from, base, .0028, pl);
      head(C, n, hs, species, pl, hue);
      if (species === COSMOS && r() < .5) {   // (a bud beside it)
        const b: V3 = [C[0] + (r() - .5) * .08, C[1] + (r() - .5) * .08, hh * (.85 + .1 * r())];
        stem(from, b, .002, pl); blade(b, [b[0], b[1], b[2] + .006], [b[0] + .001, b[1], b[2] + .012], .007, GRASS, lin(0x6b7f2a), pl);
      }
    }
    // leaves on the stem
    const top: V3 = heads_ > 1 ? fork : [x, y, h];
    if (leafKind === 'needles') for (let s = .25; s < .9; s += .2) burst(along(R, top, s), 6 + Math.floor(6 * r()), .05 + .04 * r(), vary(GREENS.needle, r, .3), pl, .25, .0009);
    else for (let k = 0; k < 2 + Math.floor(3 * r()); k++) leaf(along(R, top, .1 + .5 * r()), r() * Math.PI * 2, .1 + .4 * r(), .022 + .028 * r(), .3 * r(), .3, leafKind, vary(mix3(GREENS.stem, GREENS.deep, .5), r, .3), pl);
  };
  scatter(count(14), dPink, 1.3, (x, y) => flowerPlant(x, y, COSMOS, .34 + .3 * r(), .036, 1 + Math.floor(r() * 2.4), 'needles'));
  scatter(count(16), dGold, 1.3, (x, y) => flowerPlant(x, y, GOLDEN, .22 + .25 * r(), .022, 1 + Math.floor(r() * 2), LANCE));
  scatter(count(22), dRed, 1.3, (x, y) => flowerPlant(x, y, SCARLET, .18 + .22 * r(), .016, 1 + Math.floor(r() * 3), LANCE));
  scatter(count(14), dPurple, 1.4, (x, y) => flowerPlant(x, y, PURPLE, .14 + .2 * r(), .014, 1 + Math.floor(r() * 3), LANCE));
  scatter(count(12), dWhite, 1.2, (x, y) => flowerPlant(x, y, CHAMOMILE, .2 + .2 * r(), .011, 2 + Math.floor(r() * 4), 'needles'));
  // clusters: forget-me-nots (a domed head of small blue flowers) and white sprays (loose branching florets)
  const cluster = (x: number, y: number, species: number, h: number, n: number, radius: number, size: number, branches: number) => {
    const pl = plant(x, y, 1.1), R: V3 = [x, y, 0];
    for (let b = 0; b < branches; b++) {
      const a = r() * Math.PI * 2, off = branches > 1 ? radius * (.6 + 1.2 * r()) : 0;
      const C: V3 = [x + Math.cos(a) * off, y + Math.sin(a) * off, h * (.8 + .3 * r())];
      stem(R, C, .0022, pl);
      for (let k = 0; k < n; k++) {
        const t = r() * Math.PI * 2, d = radius * Math.sqrt(r()), F: V3 = [C[0] + Math.cos(t) * d, C[1] + Math.sin(t) * d, C[2] + .012 * (1 - d / radius) - .004];
        blade(C, along(C, F, .5), F, .0008, STEM, vary(GREENS.stem, r, .3), pl);
        head(F, up(.25 * r() + .6 * d / radius, t), size * (.8 + .4 * r()), species, pl);
      }
      leaf(along(R, C, .3 + .3 * r()), r() * Math.PI * 2, .3, .03 + .02 * r(), .2, .3, LANCE, vary(GREENS.blue, r, .3), pl);
    }
  };
  scatter(count(26), dBlue, 1.6, (x, y) => cluster(x, y, FORGET, .1 + .15 * r(), 6 + Math.floor(9 * r()), .022, .0048, 1 + Math.floor(r() * 2)));
  scatter(count(22), dWhite, 1.5, (x, y) => cluster(x, y, FLORET, .2 + .25 * r(), 5 + Math.floor(6 * r()), .028, .0034, 3 + Math.floor(r() * 3)));

  return { bounds, blades: blades.done(), nBlades: blades.n, leaves: leaves.done(), nLeaves: leaves.n, heads: heads.done(), nHeads: heads.n, census };
}
