import { lerp, seeded, smooth } from '../kit/rng';
import { add, cross, dot, mul, sub, unit, type Vec } from './insect-study/model';
import { createFungi, type Bed } from './fungi';
import { topAt, type Rock, type Rocks } from './rocks';
import { createTrack, trackBoulder } from './track';

type Station = [x: number, y: number, height: number, radius: number];
type Frame = { centre: Vec; tangent: Vec; side: Vec; up: Vec; radius: number; along: number };
export interface WoodMesh {
  vertices: Float32Array;
  indices: Uint16Array;
  bounds: [number, number, number, number];
}
const TAU = Math.PI * 2;
const STRIDE = 9;

/** The far end lies in the grass. The thick end leans on the actual upper surface of the stone. */
function fallenLimb(rock: Rock) {
  const weight = (x: number) => 1 - smooth(0.04, 1.03, x);
  const trunk: Station[] = [
    [-0.062, -0.148, 0.016, 0.059],
    [0.008, -0.041, 0.006, 0.058],
    [0.14, 0.01, 0, 0.052],
    [0.29, 0.048, 0.014, 0.048],
    [0.43, 0.032, 0.028, 0.044],
    [0.54, 0.052, 0.049, 0.042],
    [0.67, 0.114, 0.064, 0.031],
    [0.81, 0.136, 0.043, 0.026],
    [0.93, 0.17, 0.044, 0.02],
    [1.035, 0.23, 0.018, 0.013],
    [1.16, 0.258, 0.007, 0.008],
  ];
  let lift = 0;
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 8; j++) {
      const [x, y, z, r] = trunk[i].map((v, k) => lerp(v, trunk[i + 1][k], j / 8));
      for (const offset of [-0.65, 0, 0.65]) {
        const surface = topAt(rock, rock.x + x, rock.y + y + r * offset);
        if (surface !== null) lift = Math.max(lift, (surface + r * Math.sqrt(1 - offset * offset) - z) / weight(x));
      }
    }
  const point = ([x, y, z]: Station): Vec => [rock.x + x, rock.y + y, z + lift * weight(x)];
  // One fracture field across the entire cut, including its bark boundary.
  function fracture(u: number, v: number) {
    const edge = smooth(0.68, 1, Math.hypot(u, v));
    const theta = Math.atan2(v, u);
    return (
      0.036 * v +
      0.0028 * Math.sin(8 * u + 2 * v) +
      0.0015 * Math.sin(19 * u - 3 * v) +
      edge * (0.004 * Math.sin(5 * theta + 0.9) - 0.009 * Math.pow(Math.max(0, Math.sin(9 * theta + 0.3)), 8))
    );
  }
  const vertices: number[] = [],
    indices: number[] = [];
  const vertex = (p: Vec, n: Vec, u: number, v: number, material: number) => {
    const index = vertices.length / STRIDE;
    vertices.push(...p, ...n, u, v, material);
    return index;
  };
  const quad = (a: number, b: number, c: number, d: number) => indices.push(a, b, c, a, c, d);
  const girth = (f: Frame, a: number) =>
    f.radius *
    (1 +
      0.06 * Math.cos(3 * a + f.along * 4) +
      0.033 * Math.sin(7 * a - f.along * 8) +
      0.029 * Math.cos(14 * a + Math.sin(f.along * 13)));
  // Smooth the centreline through the knots. A local frame keeps grain running around bends.
  function limb(stations: Station[], torn = false): Frame[] {
    const sides = torn ? 64 : stations[0][3] >= 0.03 ? 32 : 20;
    const centres = stations.map(point),
      frames: Frame[] = [];
    const steps = (stations.length - 1) * 4;
    for (let k = 0; k <= steps; k++) {
      const i = Math.min(stations.length - 2, Math.floor(k / 4)),
        t = k / 4 - i;
      const a = centres[i],
        b = centres[i + 1];
      const m = mul(sub(b, centres[Math.max(0, i - 1)]), i === 0 ? 1 : 0.5);
      const n = mul(sub(centres[Math.min(centres.length - 1, i + 2)], a), i + 2 === centres.length ? 1 : 0.5);
      const t2 = t * t,
        t3 = t2 * t;
      const centre = add(
        add(mul(a, 2 * t3 - 3 * t2 + 1), mul(b, 3 * t2 - 2 * t3)),
        add(mul(m, t3 - 2 * t2 + t), mul(n, t3 - t2)),
      );
      const tangent = unit(add(add(mul(sub(b, a), 6 * t - 6 * t2), mul(m, 3 * t2 - 4 * t + 1)), mul(n, 3 * t2 - 2 * t)));
      const side = unit(cross([0, 0, 1], tangent)),
        up = unit(cross(tangent, side));
      const prev = frames[k - 1];
      frames.push({
        centre,
        tangent,
        side,
        up,
        radius: lerp(stations[i][3], stations[i + 1][3], t),
        along: prev ? prev.along + Math.hypot(...sub(centre, prev.centre)) : 0,
      });
    }
    const rings: number[][] = [],
      edges: Vec[][] = [];
    for (const [k, f] of frames.entries()) {
      const ring = [],
        edge = [];
      for (let j = 0; j <= sides; j++) {
        const a = ((j % sides) * TAU) / sides,
          normal = add(mul(f.side, Math.cos(a)), mul(f.up, Math.sin(a)));
        const r = girth(f, a);
        // Ragged fibres along the grain and a slanted fracture at the heavy end.
        const split = torn && k < 4 ? (1 - k / 4) * fracture(Math.cos(a), Math.sin(a)) : 0;
        const p = add(add(f.centre, mul(normal, r)), mul(f.tangent, split));
        ring.push(vertex(p, normal, j / sides, f.along, 0));
        edge.push(p);
      }
      if (k) for (let j = 0; j < sides; j++) quad(rings[k - 1][j], rings[k - 1][j + 1], ring[j + 1], ring[j]);
      rings.push(ring);
      edges.push(edge);
    }
    for (const k of [0, steps]) {
      const f = frames[k],
        facing = k === 0 ? -1 : 1;
      const broken = torn && k === 0;
      const n = broken ? unit(add(mul(f.tangent, -1), mul(f.up, 0.6))) : mul(f.tangent, facing);
      const heart = vertex(f.centre, n, 0, 0, 1);
      const bands = broken ? 16 : 1;
      let inner: number[] = [];
      for (let band = 1; band <= bands; band++) {
        const t = band / bands;
        const rim = edges[k].map((edge, j) => {
          const a = (j * TAU) / sides,
            u = t * Math.cos(a),
            v = t * Math.sin(a);
          const ridge = broken ? fracture(u, v) - t * fracture(Math.cos(a), Math.sin(a)) : 0;
          const p = add(add(f.centre, mul(sub(edge, f.centre), t)), mul(f.tangent, ridge));
          let normal = n;
          if (broken) {
            const e = 0.012,
              scale = 1 / (2 * e * f.radius);
            const dx = (fracture(u + e, v) - fracture(u - e, v)) * scale;
            const dy = (fracture(u, v + e) - fracture(u, v - e)) * scale;
            normal = unit(add(mul(f.tangent, -1), add(mul(f.side, dx), mul(f.up, dy))));
          }
          return vertex(p, normal, u, v, 1);
        });
        for (let j = 0; j < sides; j++) {
          if (band === 1) indices.push(heart, rim[j], rim[j + 1]);
          else quad(inner[j], inner[j + 1], rim[j + 1], rim[j]);
        }
        inner = rim;
      }
    }
    return frames;
  }
  const main = limb(trunk, true);
  limb([
    [0.47, 0.037, 0.035, 0.035],
    [0.57, -0.005, 0.056, 0.029],
    [0.68, -0.095, 0.074, 0.024],
    [0.78, -0.18, 0.058, 0.02],
    [0.88, -0.226, 0.04, 0.014],
    [0.99, -0.29, 0.033, 0.01],
    [1.065, -0.374, 0.018, 0.006],
  ]);
  limb([
    [0.79, -0.183, 0.057, 0.015],
    [0.838, -0.231, 0.086, 0.011],
    [0.862, -0.267, 0.116, 0.007],
    [0.907, -0.277, 0.138, 0.005],
  ]);
  limb([
    [0.28, 0.047, 0.013, 0.024],
    [0.31, 0.098, 0.048, 0.021],
    [0.349, 0.128, 0.088, 0.018],
    [0.37, 0.149, 0.106, 0.014],
  ]);
  limb([
    [0.922, 0.166, 0.044, 0.012],
    [0.95, 0.216, 0.069, 0.009],
    [0.968, 0.255, 0.096, 0.005],
    [1.005, 0.276, 0.107, 0.0035],
  ]);

  // A strip of bark curls away from the broken end; its inner and outer skins meet at the torn edges.
  const skins: number[][][] = [];
  for (const inside of [false, true]) {
    const rows: number[][] = [];
    for (let k = 0; k <= 10; k++) {
      const f = main[k],
        free = 1 - k / 10,
        row = [];
      for (let j = 0; j <= 5; j++) {
        const v = j / 5,
          a = 1.98 + 0.72 * v + 0.2 * free + 0.055 * Math.sin(k * 1.7 + j);
        const n = add(mul(f.side, Math.cos(a)), mul(f.up, Math.sin(a)));
        const r = f.radius * 1.025 + 0.019 * free * free * (0.5 + 0.5 * v) - (inside ? 0.0025 : 0);
        const p = add(add(f.centre, mul(n, r)), mul(f.tangent, free * free * (-0.035 + 0.016 * Math.sin(v * 10))));
        row.push(vertex(p, inside ? mul(n, -1) : n, a / TAU, f.along, inside ? 2 : 3));
      }
      if (k) for (let j = 0; j < 5; j++) quad(rows[k - 1][j], rows[k - 1][j + 1], row[j + 1], row[j]);
      rows.push(row);
    }
    skins.push(rows);
  }
  for (let j = 0; j < 5; j++) quad(skins[0][0][j], skins[0][0][j + 1], skins[1][0][j + 1], skins[1][0][j]);
  for (const j of [0, 5])
    for (let i = 0; i < 10; i++) quad(skins[0][i][j], skins[0][i + 1][j], skins[1][i + 1][j], skins[1][i][j]);
  // Bundles pull out along the grain on the tension side of the break.
  const f = main[0],
    random = seeded(31);
  for (let i = 0; i < 31; i++) {
    const a = 2.72 + 3.05 * random(),
      r = Math.sqrt(0.08 + 0.9 * random());
    const u = Math.cos(a) * r,
      v = Math.sin(a) * r;
    const n = add(mul(f.side, Math.cos(a)), mul(f.up, Math.sin(a))),
      across = unit(cross(n, f.tangent));
    const base = add(
      add(f.centre, mul(f.side, u * f.radius)),
      add(mul(f.up, v * f.radius), mul(f.tangent, fracture(u, v) + 0.003)),
    );
    const width = 0.0008 + 0.0032 * random(),
      length = 0.004 + 0.022 * Math.pow(random(), 1.8);
    const tip = add(add(base, mul(f.tangent, -length)), mul(across, width * (random() - 0.5)));
    const corners = [add(base, mul(across, width)), add(base, mul(n, width * 0.8)), add(base, mul(across, -width))];
    for (let j = 0; j < 3; j++) {
      const next = corners[(j + 1) % 3],
        normal = unit(cross(sub(next, corners[j]), sub(tip, corners[j])));
      indices.push(
        vertex(corners[j], normal, u, v, 2),
        vertex(next, normal, u + 0.015, v, 2),
        vertex(tip, normal, u + 0.005, v - length, 2),
      );
    }
  }
  const bounds: WoodMesh['bounds'] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < vertices.length; i += STRIDE) {
    bounds[0] = Math.min(bounds[0], vertices[i]);
    bounds[1] = Math.min(bounds[1], vertices[i + 1]);
    bounds[2] = Math.max(bounds[2], vertices[i]);
    bounds[3] = Math.max(bounds[3], vertices[i + 1]);
  }
  /** The bark of the main limb, for what grows on it. */
  const bark: Bed = (along, around) => {
    const k = Math.max(0, Math.min(0.9999, along)) * (main.length - 1), i = Math.floor(k), t = k - i;
    const on = (f: Frame) => {
      const n = add(mul(f.side, Math.cos(around)), mul(f.up, Math.sin(around)));
      return { p: add(f.centre, mul(n, girth(f, around))), n };
    };
    const a = on(main[i]), b = on(main[i + 1]);
    return { p: add(mul(a.p, 1 - t), mul(b.p, t)), n: unit(add(mul(a.n, 1 - t), mul(b.n, t))) };
  };
  return { mesh: { vertices: new Float32Array(vertices), indices: new Uint16Array(indices), bounds }, breakAt: f.centre, bark };
}

export function createDeadwood(rocks: Rocks) {
  const support = trackBoulder(rocks);
  if (!support) return null;
  const { x, y } = support, { mesh, breakAt, bark } = fallenLimb(support);
  // Turkey tail along the flank away from the sun, a troop of sulphur tuft, and bonnets out of the moss on top.
  const fungi = createFungi(47);
  fungi.brackets(bark, 0.27, 2.75, [0.14, 0.8], 46, 0.026);
  fungi.brackets(bark, 0.52, 2.95, [0.09, 0.65], 22, 0.02);
  fungi.brackets(bark, 0.7, 2.6, [0.06, 0.5], 12, 0.014);
  fungi.tuft(bark, 0.41, 2.1, [0.03, 0.5], 22, 0.0122);
  fungi.tuft(bark, 0.17, 1.5, [0.05, 0.6], 5, 0.0062, true);
  fungi.tuft(bark, 0.6, 1.6, [0.05, 0.5], 6, 0.0055, true);
  const growth = fungi.mesh();
  const track = createTrack(support);
  return {
    support,
    mesh,
    growth,
    /** how far along a ray the wood is, or what grows on it (null: neither) */
    depth: (eye: Vec, dir: Vec): number | null => {
      const d = Math.min(woodDepth(mesh, eye, dir) ?? Infinity, woodDepth(growth, eye, dir) ?? Infinity);
      return d < Infinity ? d : null;
    },
    track,
    wear: (x: number, y: number) => track.sample(x, y)?.wear ?? 0,
    views: {
      overhead: { at: [x + 0.32, y, 0.1] as Vec, cam: 3.25, tilt: 0, width: 1.75 },
      side: { at: [x + 0.49, y + 0.02, breakAt[2] * 0.6] as Vec, cam: 1.72, tilt: 57, width: 1.55 },
      detail: { at: add(breakAt, [0.026, 0.008, 0.012]), cam: 0.56, tilt: 49, width: 0.18 },
      fungi: { at: add(bark(0.335, 2.4).p, [0, -0.008, 0.004]), cam: 0.78, tilt: 47, width: 0.3 },
    },
  };
}

/** Distance to the nearest triangle along the camera ray. The ray's x is constant in Meadow at every tilt. */
export function woodDepth(mesh: WoodMesh, eye: Vec, dir: Vec): number | null {
  const [x0, y0, x1, y1] = mesh.bounds;
  if (eye[0] < x0 || eye[0] > x1 || (dir[1] === 0 && (eye[1] < y0 || eye[1] > y1))) return null;
  const v = mesh.vertices,
    idx = mesh.indices;
  let depth = Infinity;
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * STRIDE,
      b = idx[i + 1] * STRIDE,
      c = idx[i + 2] * STRIDE;
    if (eye[0] < Math.min(v[a], v[b], v[c]) || eye[0] > Math.max(v[a], v[b], v[c])) continue;
    const edge1: Vec = [v[b] - v[a], v[b + 1] - v[a + 1], v[b + 2] - v[a + 2]];
    const edge2: Vec = [v[c] - v[a], v[c + 1] - v[a + 1], v[c + 2] - v[a + 2]];
    const p = cross(dir, edge2),
      det = dot(edge1, p);
    if (Math.abs(det) < 1e-11) continue;
    const t: Vec = [eye[0] - v[a], eye[1] - v[a + 1], eye[2] - v[a + 2]],
      u = dot(t, p) / det;
    if (u < 0 || u > 1) continue;
    const q = cross(t, edge1),
      w = dot(dir, q) / det,
      d = dot(edge2, q) / det;
    if (w >= 0 && u + w <= 1 && d > 0) depth = Math.min(depth, d);
  }
  return Number.isFinite(depth) ? depth : null;
}
