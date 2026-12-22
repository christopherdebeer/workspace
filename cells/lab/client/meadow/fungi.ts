/**
 * Fungi, as solid meshes on something they can grow from. They know nothing of what that is: a `Bed` gives them a place
 * on its surface and which way is out, so what grows on a fallen limb now can grow on a stump or the soil later.
 *
 * - **Turkey tail** (`brackets`): thin fans in tiers, level whatever the slope they stand on, zoned in brown, ochre and
 *   slate with a pale growing edge.
 * - **Sulphur tuft** (`tuft`): a crowd of yellow caps from one place, their stems bending out from the bark and then up.
 * - **Bonnets** (`tuft` with `bonnet`): small, grey-brown, bell-shaped, lined where the gills show through.
 */
import { seeded, lerp } from '../kit/rng';
import { add, cross, mul, sub, unit, type Vec } from './insect-study/model';
import type { WoodMesh } from './deadwood';

/** a place on a surface: `along` it (0 … 1) and `around` it (radians; a quarter turn is the top) */
export type Bed = (along: number, around: number) => { p: Vec; n: Vec };
/** what a vertex is of (the shader's materials) */
export const FLESH = { zoned: 0, pores: 1, tuft: 2, gills: 3, stem: 4, bonnet: 5, pale: 6, waxcap: 7, waxgill: 8, waxstem: 9, champignon: 10, palegill: 11, palestem: 12 } as const;
const UP: Vec = [0, 0, 1], TAU = Math.PI * 2;

/** a mesh made of sheets (9 numbers to a vertex: where, its normal, and out, round and flesh for the material) */
export function createMesh() {
  const vertices: number[] = [], indices: number[] = [];
  /** a sheet of points, rows by columns, its normals from its own shape; `turn`: seen from the other side */
  function sheet(points: Vec[][], uv: (i: number, j: number) => [number, number], flesh: number, tone: number, turn: boolean, round: boolean) {
    const base = vertices.length / 9, rows = points.length, cols = points[0].length;
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      const j0 = j ? j - 1 : round ? cols - 2 : 0, j1 = j < cols - 1 ? j + 1 : round ? 1 : j;
      // (a row drawn in to a point: the way across is taken from the next row)
      const k = i === 0 ? 1 : i, across = sub(points[k][j1], points[k][j0]), out = sub(points[Math.min(rows - 1, i + 1)][j], points[Math.max(0, i - 1)][j]);
      const n = mul(unit(cross(out, across)), turn ? -1 : 1), [u, v] = uv(i, j);
      vertices.push(...points[i][j], ...n, u, v, flesh + .05 + .9 * tone);
      if (i && j) { const a = base + (i - 1) * cols + j - 1, b = a + 1, c = a + cols, d = c + 1; indices.push(a, c, b, b, c, d); }
    }
  }
  return { vertices, indices, sheet };
}

export function createFungi(seed: number) {
  const r = seeded(seed), { vertices, indices, sheet } = createMesh();
  const caps: { p: Vec; r: number }[] = [];
  /** one bracket: a fan out from the surface, level, a little dished, its edge waved */
  function bracket({ p, n }: { p: Vec; n: Vec }, size: number) {
    const flat = Math.hypot(n[0], n[1]); if (flat < .3) return;
    const out: Vec = [n[0] / flat, n[1] / flat, 0], side = cross(UP, out), tone = r(), s = r() * TAU, s2 = r() * TAU;
    const lift = .12 + .25 * r(), droop = .15 + .3 * r(), wave = .035 + .05 * r(), wide = 1.05 + .25 * r(), R = size > .013 ? 8 : 6, A = size > .013 ? 34 : 22, folds = 5 + Math.floor(r() * 5), foot = sub(p, mul(n, .0045));
    const at = (t: number, j: number, under: number): Vec => {
      const a = (j / A * 2 - 1) * 1.5, edge = size * (.22 + .78 * Math.pow(Math.max(0, Math.cos(a)), .5)) * (1 + .055 * Math.sin(a * 4 + s) + .03 * Math.sin(a * folds * 1.6 + s2));
      const z = size * (lift * t - droop * t * t + wave * t * t * (Math.sin(a * folds + s2) + .6 * Math.sin(a * 2.3 + s))) - under * (.0004 + .0016 * (1 - t));
      return add(add(add(foot, mul(out, edge * t * Math.cos(a))), mul(side, edge * t * Math.sin(a) * wide)), [0, 0, z]);
    };
    // (the underside, seen only past the edge, in three rows)
    const grid = (rows: number, under: number) => Array.from({ length: rows + 1 }, (_, i) => Array.from({ length: A + 1 }, (_, j) => at(i / rows, j, under)));
    const top = grid(R, 0), low = grid(2, 1), uv = (rows: number) => (i: number, j: number): [number, number] => [i / rows, j / A * 3];
    sheet(top, uv(R), FLESH.zoned, tone, false, false); sheet(low, uv(2), FLESH.pores, tone, true, false);
    sheet([top[R], low[2]], (_, j) => [1, j / A * 3], FLESH.pores, tone, false, false);
  }
  /** tiers of brackets about a place, the biggest in the middle of them */
  function brackets(bed: Bed, along: number, around: number, spread: [number, number], count: number, size: number) {
    const set: { p: Vec; r: number }[] = [];
    for (let k = 0; k < count * 14 && set.length < count; k++) {
      const u = (r() + r() - 1), v = (r() + r() - 1), at = bed(along + u * spread[0], around + v * spread[1]), R = size * lerp(1, .42, Math.min(1, Math.hypot(u, v) * 1.2)) * (.75 + .5 * r());
      // (they crowd sideways, their edges meeting, and stand clear of the tier above)
      if (set.some((o) => { const d = sub(o.p, at.p); return Math.hypot(d[0], d[1]) < (o.r + R) * .55 && Math.abs(d[2]) < .0048; })) continue;
      set.push({ p: at.p, r: R }); bracket(at, R);
    }
  }
  /** one toadstool: from the surface out, then up */
  function toadstool({ p, n }: { p: Vec; n: Vec }, lean: Vec, R: number, tall: number, bonnet: boolean) {
    const tone = r(), young = r(), s = r() * TAU, foot = sub(p, mul(n, .002));
    const knee = add(foot, add(mul(n, tall * .38), mul(lean, tall * .3))), tip = add(knee, add(mul(UP, tall * .72), mul(lean, tall * .22)));
    const axis = unit(add(add(UP, mul(lean, .38)), [(r() - .5) * .3, (r() - .5) * .3, 0])), high = R * (bonnet ? 1.15 : lerp(.3, .85, young));
    const a0 = unit(cross(axis, [.3, 1, .1])), b0 = cross(axis, a0), seat = sub(tip, mul(axis, high * .42));
    if (caps.some((c) => { const d = sub(c.p, tip); return Math.hypot(d[0], d[1]) < (c.r + R) * .74 && Math.abs(d[2]) < (c.r + R) * .5; })) return false;
    caps.push({ p: tip, r: R });
    const S = 28, ring = (q: number, z: number): Vec[] => Array.from({ length: S + 1 }, (_, j) => {
      const a = (j % S) / S * TAU, w = R * q * (1 + q * q * ((.03 + .05 * (1 - young)) * Math.sin(2 * a + s) + .035 * Math.sin(3 * a - s) + .018 * Math.sin(7 * a - s)));
      return add(seat, add(add(mul(a0, Math.cos(a) * w), mul(b0, Math.sin(a) * w)), mul(axis, z + q * q * R * (.03 + .1 * (1 - young)) * Math.sin(3 * a + s))));
    });
    const dome = (q: number) => high * (Math.pow(1 - Math.pow(q, bonnet ? 1.7 : 2.3), bonnet ? .9 : .62) + (bonnet ? 0 : .06 * Math.exp(-q * q * 30)));
    const rows = [0, .14, .32, .5, .67, .82, .93, 1], uv = (list: number[]) => (i: number, j: number): [number, number] => [list[i], j / S];
    sheet(rows.map((q) => ring(q, dome(q))), uv(rows), bonnet ? FLESH.bonnet : FLESH.tuft, tone, false, true);
    const under = [1, .8, .5, .12];
    sheet(under.map((q) => ring(q, high * .5 * (1 - q * q))), uv(under), bonnet ? FLESH.pale : FLESH.gills, tone, false, true);
    // the stem: a curve through the knee
    const N = 7, thick = R * (bonnet ? .1 : .17), stem: Vec[][] = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, c = add(add(mul(foot, (1 - t) * (1 - t)), mul(knee, 2 * t * (1 - t))), mul(tip, t * t)), d = unit(add(mul(sub(knee, foot), 1 - t), mul(sub(tip, knee), t)));
      const e = unit(cross(d, [.3, 1, .1])), f = cross(d, e), w = thick * (1.15 - .25 * t);
      stem.push(Array.from({ length: 9 }, (_, j) => { const a = (j % 8) / 8 * TAU; return add(c, add(mul(e, Math.cos(a) * w), mul(f, Math.sin(a) * w))); }));
    }
    sheet(stem, (i, j) => [i / N, j / 8], bonnet ? FLESH.pale : FLESH.stem, tone, true, true);
    return true;
  }
  /** a crowd of toadstools from one place: tall in the middle, leaning out round the edge */
  function tuft(bed: Bed, along: number, around: number, spread: [number, number], count: number, size: number, bonnet = false) {
    const mid = bed(along, around).p;
    for (let k = 0, got = 0; k < count * 10 && got < count; k++) {
      const a = r() * TAU, d = Math.sqrt(r()), at = bed(along + Math.cos(a) * d * spread[0], around + Math.sin(a) * d * spread[1]);
      const away = sub(at.p, mid), l = Math.hypot(away[0], away[1]) || 1, lean: Vec = [away[0] / l * d, away[1] / l * d, 0];
      if (toadstool(at, lean, size * lerp(1.12, .34, Math.pow(r(), 1.3) * (.4 + .6 * d)), size * (bonnet ? 3.4 : 2.7) * lerp(1.1, .7, d) * (.85 + .3 * r()), bonnet)) got++;
    }
  }
  return {
    brackets, tuft,
    mesh(): WoodMesh {
      if (vertices.length / 9 > 65535) throw new Error('fungi: more vertices than 16-bit indices can name');
      const b: WoodMesh['bounds'] = [Infinity, Infinity, -Infinity, -Infinity];
      for (let i = 0; i < vertices.length; i += 9) { b[0] = Math.min(b[0], vertices[i]); b[1] = Math.min(b[1], vertices[i + 1]); b[2] = Math.max(b[2], vertices[i]); b[3] = Math.max(b[3], vertices[i + 1]); }
      return { vertices: new Float32Array(vertices), indices: new Uint16Array(indices), bounds: b };
    },
  };
}
