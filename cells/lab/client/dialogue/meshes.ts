/**
 * The carriage's furniture as real forms, not boxes (the second geometry, `?geo=2`, the default): the forms that
 * change a silhouette, an occlusion or a shadow, and nothing finer. Materials stay plain on purpose: weave, grain,
 * scuffs and wear are for the generated photographs to supply.
 *
 * - seats: a tapered moulded base, a crowned cushion with rolled edges, a plastic shell, and an upholstered pad
 *   inside it (the panel line between them), reclined 5°, with a lumbar curve;
 * - the table: a rounded-cornered top with a bullnose edge, on a wall plate and gusset;
 * - the windows: a moulded surround round a rounded opening, its recess back to the glass, and the seal;
 * - the walls: the cove between wall and ceiling, panel seams, skirting; the racks' front rail and brackets.
 *
 * Every mesh is built at the origin in metres (y absolute, from the floor), drawn as an instance at a centre and a
 * yaw like a box. Normals are smoothed across shallow angles and kept sharp across creases (> 40°); each mesh also
 * keeps its edges with the faces either side, so line art can draw its creases and, per camera, its silhouettes.
 */
import type { V3 } from './m';

export interface MeshEdge { a: V3; b: V3; n1: V3; n2: V3 | null; crease: boolean }
export interface Mesh { id: string; verts: Float32Array; count: number; edges: MeshEdge[]; min: V3; max: V3 }

type Tri = [V3, V3, V3];
const sub3 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross3 = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm3 = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const dot3 = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const CREASE = Math.cos((40 * Math.PI) / 180);

/** triangles to a mesh: welded, normals smoothed within 40° and split across creases, edges with their faces */
function build(id: string, tris: Tri[]): Mesh {
  const key = (p: V3) => `${Math.round(p[0] * 1e4)},${Math.round(p[1] * 1e4)},${Math.round(p[2] * 1e4)}`;
  const fn = tris.map((t) => norm3(cross3(sub3(t[1], t[0]), sub3(t[2], t[0]))));
  const area = tris.map((t) => Math.hypot(...cross3(sub3(t[1], t[0]), sub3(t[2], t[0]))));
  const at = new Map<string, number[]>();
  tris.forEach((t, f) => t.forEach((p) => { const k = key(p); (at.get(k) ?? at.set(k, []).get(k)!).push(f); }));
  const verts = new Float32Array(tris.length * 18);
  const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity];
  tris.forEach((t, f) => t.forEach((p, k) => {
    let n: V3 = [0, 0, 0];
    for (const g of at.get(key(p))!) if (dot3(fn[g], fn[f]) >= CREASE) n = [n[0] + fn[g][0] * area[g], n[1] + fn[g][1] * area[g], n[2] + fn[g][2] * area[g]];
    n = norm3(n);
    verts.set([p[0], p[1], p[2], n[0], n[1], n[2]], (f * 3 + k) * 6);
    for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], p[i]); max[i] = Math.max(max[i], p[i]); }
  }));
  // (edges: each welded pair, with the faces either side; a crease where they meet at more than 40°, or an open edge)
  const em = new Map<string, { a: V3; b: V3; f: number[] }>();
  tris.forEach((t, f) => {
    for (let i = 0; i < 3; i++) {
      const a = t[i], b = t[(i + 1) % 3], ka = key(a), kb = key(b), k = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      const e = em.get(k) ?? em.set(k, { a, b, f: [] }).get(k)!;
      e.f.push(f);
    }
  });
  const edges: MeshEdge[] = [];
  for (const e of em.values()) {
    const n1 = fn[e.f[0]], n2 = e.f.length > 1 ? fn[e.f[1]] : null;
    if (n2 && dot3(n1, n2) > 0.9995) continue; // (flat: the diagonal of a quad, never drawn)
    edges.push({ a: e.a, b: e.b, n1, n2, crease: !n2 || dot3(n1, n2) < CREASE });
  }
  return { id, verts, count: tris.length * 3, edges, min, max };
}

const quad = (out: Tri[], a: V3, b: V3, c: V3, d: V3) => { out.push([a, b, c], [a, c, d]); };

/**
 * A box with rounded edges and corners (radius r), its faces subdivided n × n; `warp` bends it afterwards (a
 * crown, a recline, a lumbar curve), given the point and the unbent point's side of each axis.
 */
function roundedBox(size: V3, r: number, n = 8, warp?: (p: V3, u: V3) => V3): Tri[] {
  const h: V3 = [size[0] / 2, size[1] / 2, size[2] / 2], out: Tri[] = [];
  const inner: V3 = [h[0] - r, h[1] - r, h[2] - r];
  // (each axis sampled evenly in angle round its rounded edges, and in n steps across its flat)
  const K = 4;
  const axis = (i: number): number[] => {
    const arc = Array.from({ length: K }, (_, j) => inner[i] + r * Math.tan((((j + 1) / K) * Math.PI) / 4));
    const flat = Array.from({ length: n + 1 }, (_, j) => -inner[i] + (2 * inner[i] * j) / n);
    return [...arc.slice().reverse().map((v) => -v), ...flat, ...arc];
  };
  const S = [axis(0), axis(1), axis(2)];
  const place = (q: V3): V3 => {
    const c: V3 = [Math.max(-inner[0], Math.min(inner[0], q[0])), Math.max(-inner[1], Math.min(inner[1], q[1])), Math.max(-inner[2], Math.min(inner[2], q[2]))];
    const d = norm3(sub3(q, c));
    const p: V3 = [c[0] + d[0] * r, c[1] + d[1] * r, c[2] + d[2] * r];
    return warp ? warp(p, [q[0] / h[0], q[1] / h[1], q[2] / h[2]]) : p;
  };
  for (const ax of [0, 1, 2]) for (const sgn of [1, -1]) {
    const a1 = (ax + 1) % 3, a2 = (ax + 2) % 3, A1 = S[a1], A2 = S[a2];
    for (let i = 0; i < A1.length - 1; i++) for (let j = 0; j < A2.length - 1; j++) {
      const pt = (ii: number, jj: number): V3 => { const q: V3 = [0, 0, 0]; q[ax] = sgn * h[ax]; q[a1] = A1[ii]; q[a2] = A2[jj]; return place(q); };
      const A = pt(i, j), B = pt(i + 1, j), Cc = pt(i + 1, j + 1), D = pt(i, j + 1);
      const nrm = cross3(sub3(B, A), sub3(Cc, A));
      if (nrm[ax] * sgn >= 0) quad(out, A, B, Cc, D); else quad(out, A, D, Cc, B);
    }
  }
  return out;
}

const shift = (tris: Tri[], d: V3): Tri[] => tris.map((t) => t.map((p) => [p[0] + d[0], p[1] + d[1], p[2] + d[2]]) as Tri);

/** a rounded rectangle's outline in a plane: half sizes a × b, corner radius r, k points to a corner, anticlockwise */
function roundedRect(a: number, b: number, r: number, k = 8): [number, number][] {
  const pts: [number, number][] = [];
  const cs: [number, number, number][] = [[a - r, b - r, 0], [-a + r, b - r, 90], [-a + r, -b + r, 180], [a - r, -b + r, 270]];
  for (const [cx, cy, s] of cs) for (let i = 0; i <= k; i++) { const t = ((s + (90 * i) / k) * Math.PI) / 180; pts.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]); }
  return pts;
}

/** a slab whose plan is a rounded rectangle, lofted through an edge profile: [inset, height] from bottom to top */
function loftedSlab(a: number, b: number, r: number, profile: [number, number][], y0: number): Tri[] {
  const rings = profile.map(([inset, y]) => roundedRect(a - inset, b - inset, Math.max(0.004, r - inset)).map(([x, z]) => [x, y0 + y, z] as V3));
  const out: Tri[] = [];
  for (let k = 0; k < rings.length - 1; k++) {
    const A = rings[k], B = rings[k + 1];
    for (let i = 0; i < A.length; i++) { const j = (i + 1) % A.length; quad(out, A[i], A[j], B[j], B[i]); }
  }
  // (caps: a fan from the middle, up on top, down beneath)
  const top = rings[rings.length - 1], bot = rings[0], cT: V3 = [0, top[0][1], 0], cB: V3 = [0, bot[0][1], 0];
  for (let i = 0; i < top.length; i++) { const j = (i + 1) % top.length; out.push([cT, top[j], top[i]]); out.push([cB, bot[i], bot[j]]); }
  return fixWinding(out, [0, y0 + profile[Math.floor(profile.length / 2)][1], 0]);
}

/** turn every triangle to face away from a point inside it (for shapes built without minding their winding) */
function fixWinding(tris: Tri[], inside: V3): Tri[] {
  return tris.map((t) => {
    const n = cross3(sub3(t[1], t[0]), sub3(t[2], t[0])), c: V3 = [(t[0][0] + t[1][0] + t[2][0]) / 3, (t[0][1] + t[1][1] + t[2][1]) / 3, (t[0][2] + t[1][2] + t[2][2]) / 3];
    return dot3(n, sub3(c, inside)) >= 0 ? t : [t[0], t[2], t[1]];
  });
}

/** a convex polygon in the z–y plane, extruded `depth` along x (centred on x = 0) */
function extrudeZY(poly: [number, number][], depth: number): Tri[] {
  const out: Tri[] = [], h = depth / 2;
  const F = poly.map(([z, y]) => [h, y, z] as V3), B = poly.map(([z, y]) => [-h, y, z] as V3);
  for (let i = 1; i < poly.length - 1; i++) { out.push([F[0], F[i], F[i + 1]]); out.push([B[0], B[i + 1], B[i]]); }
  for (let i = 0; i < poly.length; i++) { const j = (i + 1) % poly.length; quad(out, F[i], F[j], B[j], B[i]); }
  const c = poly.reduce((a, [z, y]) => [a[0] + z / poly.length, a[1] + y / poly.length], [0, 0]);
  return fixWinding(out, [0, c[1], c[0]]);
}

// ─── the meshes ───
const RECLINE = Math.tan((5 * Math.PI) / 180);
/** the seat back leans back from its foot (y 0.45); x is the seat's forward */
const recline = (p: V3): V3 => [p[0] - Math.max(0, p[1] - 0.45) * RECLINE, p[1], p[2]];

export const SEAT_GEO = {
  /** the cushion's top, and the seat back's top front edge at its top (for the landmarks): local to the seat's middle */
  cushionTop: 0.51, backTop: 1.25, backTopX: -0.28 - (1.25 - 0.45) * RECLINE,
};

export const MESHES: Record<string, Mesh> = {
  'seat-base': build('seat-base', shift(roundedBox([0.4, 0.38, 0.42], 0.03, 6, (p, u) => {
    // (narrower at the floor: a moulded pedestal)
    const k = 0.86 + 0.14 * (u[1] * 0.5 + 0.5);
    return [p[0] * k, p[1], p[2] * (0.94 + 0.06 * (u[1] * 0.5 + 0.5))];
  }), [-0.02, 0.2, 0])),
  'seat-cushion': build('seat-cushion', shift(roundedBox([0.5, 0.12, 0.46], 0.045, 8, (p, u) => {
    // (a crown across the top, a little higher at the front edge)
    const crown = u[1] > 0 ? 0.012 * (1 - (p[2] / 0.23) ** 2) + 0.006 * Math.max(0, p[0] / 0.25) : 0;
    return [p[0], p[1] + crown, p[2]];
  }), [0, 0.45, 0])),
  'seat-shell': build('seat-shell', roundedBox([0.06, 0.82, 0.48], 0.022, 6).map((t) => t.map((p) => recline([p[0] - 0.31, p[1] + 0.84, p[2]])) as Tri)),
  'seat-pad': build('seat-pad', roundedBox([0.08, 0.74, 0.43], 0.035, 8).map((t) => t.map((p) => {
    const q: V3 = [p[0] - 0.24, p[1] + 0.86, p[2]];
    // (the lumbar curve, on the front only, and a slight roll forward at the head)
    if (p[0] > 0) q[0] += 0.022 * Math.exp(-(((q[1] - 0.7) / 0.11) ** 2)) + 0.012 * Math.max(0, Math.min(1, (q[1] - 1.08) / 0.12));
    return recline(q);
  }) as Tri)),
  // the table: a rounded-cornered top with a bullnose edge, its underside at 0.69; and its bracket on the wall end
  'table-top': build('table-top', loftedSlab(0.2, 0.535, 0.04, [[0.008, 0], [0.002, 0.004], [0, 0.012], [0, 0.02], [0.003, 0.027], [0.009, 0.03]], 0.69)),
  'table-bracket': build('table-bracket', [
    ...shift(roundedBox([0.16, 0.3, 0.014], 0.006, 2), [0, 0.54, 0.528]),
    ...extrudeZY([[0.522, 0.69], [0.522, 0.43], [0.49, 0.43], [0.27, 0.69]], 0.024),
  ]),
  // a window's surround (its side +z; the other side is the same turned round): the moulded frame on the wall face,
  // the recess back to the glass, and the seal at the glass
  'window-surround': build('window-surround', (() => {
    const out: Tri[] = [], cy = 1.3, zf = 1.345, zw = 1.352, zg = 1.395;
    const O = roundedRect(0.86, 0.51, 0.13), I = roundedRect(0.8, 0.45, 0.09);
    const P = (pts: [number, number][], z: number) => pts.map(([x, y]) => [x, cy + y, z] as V3);
    const Of = P(O, zf), Ow = P(O, zw), If = P(I, zf), Ig = P(I, zg);
    for (let i = 0; i < O.length; i++) {
      const j = (i + 1) % O.length;
      quad(out, Of[i], Of[j], If[j], If[i]); // (the face)
      quad(out, Ow[i], Ow[j], Of[j], Of[i]); // (its outer edge, to the wall)
      quad(out, If[i], If[j], Ig[j], Ig[i]); // (the recess)
    }
    // (wound toward the carriage: the face looks −z, the recess inward)
    return out.map((t) => {
      const n = cross3(sub3(t[1], t[0]), sub3(t[2], t[0])), c = t.reduce((a, p) => [a[0] + p[0] / 3, a[1] + p[1] / 3, a[2] + p[2] / 3] as V3, [0, 0, 0] as V3);
      const want: V3 = Math.abs(c[2] - zf) < 1e-6 ? [0, 0, -1] : c[2] < 1.356 ? [c[0], c[1] - cy, 0] : [-c[0], cy - c[1], 0];
      return dot3(n, want) >= 0 ? t : [t[0], t[2], t[1]];
    });
  })()),
  'window-seal': build('window-seal', (() => {
    const out: Tri[] = [], cy = 1.3, z = 1.393;
    const A = roundedRect(0.8, 0.45, 0.09).map(([x, y]) => [x, cy + y, z] as V3), B = roundedRect(0.786, 0.436, 0.08).map(([x, y]) => [x, cy + y, z] as V3);
    for (let i = 0; i < A.length; i++) { const j = (i + 1) % A.length; quad(out, A[i], A[j], B[j], B[i]); }
    return out.map((t) => (cross3(sub3(t[1], t[0]), sub3(t[2], t[0]))[2] <= 0 ? t : [t[0], t[2], t[1]]));
  })()),
  // the cove where the wall meets the ceiling (side +z), along the saloon's length
  cove: build('cove', (() => {
    const out: Tri[] = [], r = 0.16, cy = 2.11 - r, cz = 1.35 - r, x0 = -5.05, x1 = 5.05, k = 10;
    for (let i = 0; i < k; i++) {
      const t0 = ((i / k) * Math.PI) / 2, t1 = (((i + 1) / k) * Math.PI) / 2;
      const p = (x: number, t: number): V3 => [x, cy + r * Math.sin(t), cz + r * Math.cos(t)];
      quad(out, p(x0, t0), p(x0, t1), p(x1, t1), p(x1, t0));
    }
    // (facing into the carriage: toward its own axis)
    return out.map((t) => { const n = cross3(sub3(t[1], t[0]), sub3(t[2], t[0])); const c = t[0]; return dot3(n, [0, cy - c[1], cz - c[2]]) >= 0 ? t : [t[0], t[2], t[1]]; });
  })()),
  'rack-rail': build('rack-rail', roundedBox([10, 0.032, 0.032], 0.015, 4)),
  'rack-bracket': build('rack-bracket', extrudeZY([[1.35, 1.84], [1.35, 1.6], [1.32, 1.6], [0.98, 1.84]], 0.03)),
};
