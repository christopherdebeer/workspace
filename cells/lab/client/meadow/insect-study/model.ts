import { seeded } from '../../kit/rng';
import type { Wings } from '../wings';
import { SOLID, type Plan } from './species';

export type Vec = [number, number, number];
export const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const unit = (a: Vec): Vec => mul(a, 1 / (Math.hypot(...a) || 1));

export interface Model {
  solids: number[];
  surfaces: number[];
  /** 9 vertices a hair, the hairs in no order: any first part of them is an even coat */
  hairs: Float32Array;
  membranes: number[];
}
type Vertex = { p: Vec; n: Vec; u: number; v: number };
const TAU = 2 * Math.PI;
/** A hair's three triangles: how far along each corner is (root, middle, tip), and on which side. */
const RIB = [0, 0, 1, 0, 1, 1, 1, 1, 2],
  SIDE = [-1, 1, -1, 1, 1, -1, -1, 1, 0];

/** Where a foot rests, for the insect in this place in SOLID. */
export function restingToe(species: number, index: number): [number, number] {
  const i = index % 3,
    side = index < 3 ? -1 : 1,
    L = SOLID[species].legs;
  const hip = L.x + (1 - i) * L.step;
  return [hip + 0.21 - i * L.back + 0.102 - i * 0.101, side * (L.foot + i * L.splay + 0.069)];
}
/** Whose a hair is, for its colour (shaders.ts); 0 a butterfly's, 1 the honeybee's: the bumblebee's three, the hoverfly's. */
const BLACK = 2,
  YELLOW = 3,
  PALE = 4,
  GOLD = 5;
/** `species`: its place in SOLID. */
export function specimen(species: number, atlas: Pick<Wings, 'box' | 'marks' | 'margins'>, withFlower = true, coatOf = 1): Model {
  // (`bee`: built as one, whether honeybee, bumblebee or hoverfly; the others are butterflies)
  const { name, wings, abdomen, fringe, legs, plan } = SOLID[species],
    bee = !!plan,
    honey = name === 'bee',
    bumble = name === 'bumblebee',
    hover = name === 'hoverfly';
  const solids: number[] = [],
    surfaces: number[] = [],
    membranes: number[] = [];
  const random = seeded(bee ? 547 : 319);
  const axes: Vec[] = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  let leg = 0;
  function ellipsoid(p: Vec, radii: Vec, material: number, pitch = 0) {
    const c = Math.cos(pitch),
      s = Math.sin(pitch);
    solids.push(
      ...p,
      material,
      c * radii[0],
      0,
      s * radii[0],
      0,
      0,
      radii[1],
      0,
      leg,
      -s * radii[2],
      0,
      c * radii[2],
      0,
    );
  }
  function limb(a: Vec, b: Vec, r: number, material: number) {
    const axis = unit(sub(b, a)),
      across = unit(cross(axis, Math.abs(axis[2]) > 0.94 ? axes[1] : axes[2])),
      up = cross(axis, across);
    const half = Math.hypot(...sub(b, a)) * 0.5;
    solids.push(
      ...mul(add(a, b), 0.5),
      material,
      ...mul(across, r),
      half / r,
      ...mul(up, r),
      leg,
      ...mul(axis, half + r),
      0,
    );
  }
  function chain(points: Vec[], radii: number[], material: number) {
    for (let i = 0; i < points.length - 1; i++) limb(points[i], points[i + 1], radii[i], material);
  }
  function mesh(
    nx: number,
    ny: number,
    sample: (u: number, v: number) => Vertex,
    material: number,
    side = 0,
    variation = 0,
    dest = surfaces,
  ) {
    const nodes: Vertex[] = [];
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) nodes.push(sample(i / nx, j / ny));
    const emit = (k: number) => {
      const a = nodes[k];
      dest.push(...a.p, ...a.n, a.u, a.v, material, side, variation);
    };
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const k = j * (nx + 1) + i;
        [k, k + 1, k + nx + 1, k + 1, k + nx + 2, k + nx + 1].forEach(emit);
      }
  }
  const flowerX = bee ? 0.4 : 0.35,
    discR = bee ? 0.57 : 0.47;
  function flowerTop(x: number, y: number) {
    const r = Math.hypot(x - flowerX, y) / discR;
    return 0.042 - 0.118 * Math.min(1, r * r) - 0.018 * Math.max(0, r - 1);
  }
  // Ray florets curl across their width, arch along their length, and meet the receptacle under the disc.
  if (withFlower) {
    const rows = bee ? 2 : 1,
      rays = bee ? 22 : 8;
    for (let row = 0; row < rows; row++)
      for (let i = 0; i < rays; i++) {
        const angle = ((i + 0.5 * row + 0.16 * (random() - 0.5)) * TAU) / rays,
          len = (bee ? 1.03 : 1.12) * (0.9 + 0.2 * random()) * (1 - 0.14 * row);
        const wide = (bee ? 0.109 : 0.45) * (0.86 + 0.32 * random()),
          fall = 0.15 + 0.23 * random(),
          sweep = (random() - 0.5) * 0.27,
          tint = random();
        const start = discR * (0.7 + 0.04 * random());
        const position = (v: number, u: number): Vec => {
          const width =
            wide * (bee ? 0.11 + 0.89 * Math.sin(2.04 * u) ** 0.73 : 0.17 + 0.83 * Math.sin(1.77 * u) ** 0.83);
          const tooth = (bee ? 0.027 : 0.055) * (0.5 + 0.5 * Math.cos(v * (bee ? 9 : 17) + tint)) * u ** 9;
          const rad = start + len * u - tooth - (bee ? 0.095 : 0.14) * v * v * u ** 4,
            a = angle + sweep * u;
          const z =
            -0.096 +
            row * 0.031 +
            0.105 * Math.sin(u * 2.85) -
            fall * u * u +
            0.07 * v * v * Math.sin(Math.PI * u) +
            0.013 * Math.cos(v * 12 + tint) * u;
          return [
            flowerX + Math.cos(a) * rad - Math.sin(a) * width * v,
            Math.sin(a) * rad + Math.cos(a) * width * v,
            z,
          ];
        };
        mesh(
          10,
          9,
          (s, u) => {
            const v = 2 * s - 1,
              p = position(v, u),
              n = unit(cross(sub(position(v, u + 0.001), p), sub(position(v + 0.001, u), p)));
            return { p, n, u, v };
          },
          bee ? 1 : 0,
          0,
          tint,
        );
      }
    // A capitulum with individual tubular disc florets, each with a five-lobed rim and a dark throat.
    mesh(
      50,
      14,
      (u, v) => {
        const angle = u * TAU,
          r = v * discR,
          x = flowerX + r * Math.cos(angle),
          y = r * Math.sin(angle);
        return {
          p: [x, y, flowerTop(x, y) - 0.018],
          n: unit([0.25 * v * Math.cos(angle), 0.25 * v * Math.sin(angle), 1]),
          u,
          v,
        };
      },
      12,
    );
    const florets = bee ? 560 : 375;
    for (let i = 0; i < florets; i++) {
      const f = Math.sqrt((i + 0.5) / florets),
        phi = i * 2.399963 + 0.05 * random(),
        x = flowerX + discR * f * Math.cos(phi),
        y = discR * f * Math.sin(phi);
      const base = flowerTop(x, y) - 0.035,
        rad = (discR / Math.sqrt(florets)) * (0.99 + 0.22 * random()),
        rotation = random() * TAU,
        tint = random();
      mesh(
        10,
        3,
        (u, v) => {
          const a = rotation + u * TAU,
            ring = Math.round(v * 3),
            crown = 0.5 + 0.5 * Math.cos(5 * TAU * u);
          const r = rad * [0.62, 0.95, 1.07, 0.34][ring],
            z = base + [0, 0.027, 0.041 + 0.014 * crown, 0.033][ring];
          const n: Vec =
            ring === 3 ? [0, 0, 1] : unit([Math.cos(a) * 0.54, Math.sin(a) * 0.54, 0.35 + ring * 0.21]);
          return { p: [x + r * Math.cos(a), y + r * Math.sin(a), z], n, u: crown, v: ring / 3 };
        },
        2,
        0,
        tint,
      );
      if (random() < 0.52 * f + 0.1) {
        const lean = (random() - 0.5) * 0.018;
        for (const sign of [-1, 1])
          mesh(
            5,
            3,
            (u, v) => {
              const a = TAU * u,
                width = rad * 0.175 * (0.62 + 0.5 * Math.sin(2.3 * v));
              return {
                p: [
                  x + lean * v + sign * rad * 0.39 * v * v + width * Math.cos(a),
                  y + width * Math.sin(a),
                  base + 0.034 + (0.019 + 0.013 * tint) * v,
                ],
                n: unit([Math.cos(a), Math.sin(a), v * 0.6]),
                u,
                v,
              };
            },
            13,
            0,
            tint,
          );
      }
    }
    // Peduncle and the ring of green bracts, visible when the eye drops below the flower.
    mesh(
      18,
      12,
      (u, v) => {
        const a = u * TAU,
          r = 0.065 + 0.035 * v,
          dx = 0.24 * (1 - v) ** 2;
        return {
          p: [flowerX + dx + r * Math.cos(a), r * Math.sin(a), -2.5 + 2.33 * v],
          n: unit([Math.cos(a), Math.sin(a), 0.05]),
          u,
          v,
        };
      },
      3,
    );
    mesh(
      36,
      10,
      (u, v) => {
        const a = u * TAU,
          r = 0.08 + (discR - 0.04) * Math.sin(v * 1.54);
        return {
          p: [flowerX + r * Math.cos(a), r * Math.sin(a), -0.34 + 0.235 * v],
          n: unit([Math.cos(a) * v, Math.sin(a) * v, -1 + v * 0.8]),
          u,
          v,
        };
      },
      3,
    );
    for (let i = 0; i < 13; i++) {
      const a = (i * TAU) / 13;
      mesh(
        4,
        8,
        (s, v) => {
          const w = (2 * s - 1) * 0.085 * Math.sin(Math.PI * v),
            r = 0.13 + discR * 0.99 * v;
          return {
            p: [
              flowerX + r * Math.cos(a) - w * Math.sin(a),
              r * Math.sin(a) + w * Math.cos(a),
              -0.31 + 0.2 * v + 0.026 * (1 - (2 * s - 1) ** 2),
            ],
            n: unit([Math.cos(a) * 0.4, Math.sin(a) * 0.4, -1]),
            u: s,
            v,
          };
        },
        4,
        0,
        random(),
      );
    }
  }
  // Cast down onto the flower mesh. Outside the disc the tarsus often lands on a raised petal.
  function contactHeight(x: number, y: number) {
    if (!withFlower) return 0;
    let highest = -Infinity;
    for (let i = 0; i < surfaces.length; i += 33) {
      const ax = surfaces[i],
        ay = surfaces[i + 1],
        bx = surfaces[i + 11] - ax,
        by = surfaces[i + 12] - ay,
        cx = surfaces[i + 22] - ax,
        cy = surfaces[i + 23] - ay;
      const det = bx * cy - by * cx;
      if (Math.abs(det) < 1e-9) continue;
      const u = ((x - ax) * cy - (y - ay) * cx) / det,
        v = (bx * (y - ay) - by * (x - ax)) / det;
      if (u >= 0 && v >= 0 && u + v <= 1)
        highest = Math.max(
          highest,
          surfaces[i + 2] + u * (surfaces[i + 13] - surfaces[i + 2]) + v * (surfaces[i + 24] - surfaces[i + 2]),
        );
    }
    return Number.isFinite(highest) ? highest : flowerTop(x, y);
  }
  const body: Omit<Plan, 'coat' | 'wings' | 'sweep'> =
    plan ?? {
        a: [-0.165, 0, 0.184] as Vec,
        ar: [0.29, 0.052 * abdomen, 0.06 * abdomen] as Vec,
        t: [0.16, 0, 0.205] as Vec,
        tr: [0.155, 0.081, 0.093] as Vec,
        h: [0.357, 0, 0.214] as Vec,
        hr: [0.092, 0.086, 0.084] as Vec,
      };
  ellipsoid(body.a, body.ar, bee ? 6 : 0);
  ellipsoid(body.t, body.tr, bee ? 7 : 1);
  ellipsoid(body.h, body.hr, bee ? 8 : 1);
  if (hover) {
    // A fly's face: the yellow knob between the eyes, the dark dot of the ocelli behind where they meet, the scutellum.
    ellipsoid([0.478, 0, 0.187], [0.04, 0.066, 0.088], 15, -0.1);
    ellipsoid([0.505, 0, 0.185], [0.024, 0.026, 0.026], 15);
    ellipsoid([0.375, 0, 0.372], [0.02, 0.018, 0.012], 16);
    ellipsoid([-0.065, 0, 0.335], [0.05, 0.092, 0.034], 17, 0.12);
  } else if (bumble) {
    ellipsoid([body.h[0] + 0.1, 0, body.h[2] - 0.03], [0.045, 0.07, 0.08], 15, -0.13);
  } else if (bee) {
    // The convex facial plate sits between the compound eyes, above the mandibles.
    ellipsoid([0.481, 0, 0.227], [0.05, 0.087, 0.075], 15, -0.13);
    for (const [x, y, z] of [
      [0.405, 0, 0.401],
      [0.377, -0.045, 0.402],
      [0.377, 0.045, 0.402],
    ])
      ellipsoid([x, y, z], [0.014, 0.012, 0.01], 2);
  }
  for (const side of [-1, 1]) {
    if (hover) {
      // (they fill the head and meet on top)
      ellipsoid([0.424, side * 0.074, 0.247], [0.094, 0.103, 0.146], 2, -0.16);
      // The halteres, where a bee has its hindwings: a stalk and a knob.
      const stalk: Vec = [0.035, side * 0.135, 0.25],
        knob: Vec = [-0.01, side * 0.185, 0.243];
      limb(stalk, knob, 0.005, 17);
      ellipsoid(knob, [0.021, 0.013, 0.014], 17);
    } else if (bumble) ellipsoid([body.h[0] + 0.04, side * 0.112, body.h[2] + 0.008], [0.072, 0.044, 0.104], 2, -0.23);
    else ellipsoid(
      [body.h[0] + (bee ? 0.044 : 0.037), side * (bee ? 0.132 : 0.068), body.h[2] + 0.013],
      bee ? [0.087, 0.055, 0.127] : [0.052, 0.041, 0.055],
      2,
      bee ? -0.23 : 0.04,
    );
    // Long pale palps frame the butterfly face, with a dark tip on each.
    if (!bee) {
      const base: Vec = [0.395, side * 0.046, 0.175],
        top: Vec = [0.458, side * 0.043, 0.243];
      limb(base, top, 0.015, 14);
      limb(top, [0.472, side * 0.043, 0.261], 0.006, 3);
    }
    for (let i = 0; i < 3; i++) {
      leg = 1 + i + (side > 0 ? 3 : 0);
      const hip: Vec = [
        legs.x + (1 - i) * legs.step,
        side * legs.hip[0],
        legs.hip[1],
      ];
      const knee: Vec = [hip[0] + (0.085 - i * 0.048), side * legs.knee[0], legs.knee[1]];
      const footX = hip[0] + (0.21 - i * legs.back),
        footY = side * (legs.foot + i * legs.splay);
      const ankle: Vec = [footX, footY, contactHeight(footX, footY) + legs.ankle];
      const [toeX, toeY] = restingToe(species, leg - 1);
      const toe: Vec = [toeX, toeY, contactHeight(toeX, toeY) + 0.006],
        instep: Vec = add(mul(ankle, 0.6), mul(toe, 0.4));
      instep[2] += 0.008;
      const r = i === 2 ? legs.hind : legs.r;
      chain([hip, knee, ankle, instep, toe], [r * 0.9, r * (i === 2 ? 1 : 0.72), r * 0.62, r * 0.38], bee ? 9 : 3);
      if (bee && !hover) {
        const tibia = mul(add(knee, ankle), 0.5);
        ellipsoid(tibia, [i === 2 ? 0.046 : 0.024, 0.019, i === 2 ? 0.058 : 0.034], 9, -0.42);
        for (let t = 1; t <= 8; t++) {
          const q = add(mul(knee, 1 - t / 10), mul(ankle, t / 10));
          limb(q, add(q, [-0.022, side * 0.018, -0.009]), 0.0028, 4);
        }
      }
      if (bee && !hover && i === 2) {
        const p = add(mul(knee, 0.52), mul(ankle, 0.48));
        ellipsoid([p[0], p[1] + side * 0.018, p[2]], [0.038, 0.026, 0.074], 10, -0.59);
        for (let grain = 0; grain < 42; grain++) {
          const az = grain * 2.39996,
            z = 1 - (2 * (grain + 0.5)) / 42,
            ring = Math.sqrt(1 - z * z);
          ellipsoid(
            [
              p[0] + 0.029 * Math.cos(az) * ring + 0.033 * z,
              p[1] + side * (0.018 + 0.024 * Math.sin(az) * ring),
              p[2] + z * 0.059 - 0.014 * Math.cos(az) * ring,
            ],
            [0.008, 0.006, 0.007],
            10,
          );
        }
      }
    }
    leg = 0;
    if (hover) {
      // Short antennae: two small joints, a round last one, and the bristle on it.
      const socket: Vec = [0.497, side * 0.018, 0.253],
        last: Vec = [0.545, side * 0.034, 0.253];
      limb(socket, last, 0.0095, 4);
      ellipsoid(last, [0.026, 0.013, 0.018], 18, 0.35);
      limb([0.55, side * 0.036, 0.268], [0.605, side * 0.062, 0.285], 0.0024, 4);
      continue;
    }
    const mandible: Vec = bumble
      ? [body.h[0] + 0.1, side * 0.05, body.h[2] - 0.075]
      : bee ? [0.47, side * 0.063, 0.201] : [0.421, side * 0.032, 0.184];
    chain(
      [
        mandible,
        [mandible[0] + 0.037, mandible[1], mandible[2] - 0.04],
        [mandible[0] + 0.048, side * 0.02, mandible[2] - 0.052],
      ],
      [bee ? 0.015 : 0.009, bee ? 0.009 : 0.005],
      5,
    );
    const root: Vec = [
      body.h[0] + (bee ? 0.101 : 0.061),
      side * (bee ? 0.05 : 0.028),
      body.h[2] + (bee ? 0.075 : 0.041),
    ];
    const joint: Vec = [
      root[0] + (bee ? 0.073 : 0.14),
      side * (bee ? 0.103 : 0.087),
      root[2] + (bee ? 0.134 : 0.128),
    ];
    const tip: Vec = [
      joint[0] + (bee ? 0.126 : 0.175),
      side * (bee ? 0.193 : 0.202),
      joint[2] + (bee ? -0.044 : 0.086),
    ];
    const feeler = add(mul(joint, 0.45), mul(tip, 0.55));
    feeler[2] += bee ? 0.014 : 0.022;
    chain([root, joint, feeler, tip], bee ? [0.013, 0.011, 0.008] : [0.0065, 0.0054, 0.0044], 4);
    if (!bee) ellipsoid(tip, [0.028, 0.009, 0.009], 11, 0.25);
  }
  chain(
    hover
      ? [
          [0.487, 0, 0.12],
          [0.503, 0, 0.066],
          [0.522, 0, 0.024],
        ]
      : bee
      ? [
          [0.47, 0, 0.194],
          [0.53, 0, 0.111],
          [0.56, 0.012, 0.048],
        ]
      : [
          [0.415, 0, 0.165],
          [0.467, 0.014, 0.106],
          [0.499, 0.017, 0.049],
        ],
    hover ? [0.014, 0.018] : bee ? [0.012, 0.007] : [0.006, 0.004],
    5,
  );

  // Tapered, curved guard hairs grow from the 3D surface. Their ribbon width faces the eye in the shader.
  const counts = plan?.coat.counts ?? [2400, 300, 900],
    grown = new Float32Array(counts.reduce((a, b) => a + b) * 99);
  let at = 0;
  function coat(c: Vec, r: Vec, count: number, length: number, kind: number) {
    count = Math.round(count * coatOf);
    for (let k = 0; k < count; k++) {
      const x = 2 * random() - 1,
        t = random() * TAU,
        s = Math.sqrt(1 - x * x),
        q: Vec = [x, s * Math.cos(t), s * Math.sin(t)];
      const p = add(c, [r[0] * q[0], r[1] * q[1], r[2] * q[2]]),
        normal = unit([q[0] / r[0], q[1] / r[1], q[2] / r[2]]);
      const down: Vec = [
          -0.62 + 0.28 * Math.sin(q[1] * 4),
          0.2 * Math.sin(q[0] * 6 + 2 * q[2]) + 0.16 * (random() - 0.5),
          -0.26 * q[1] * q[1],
        ],
        tangent = sub(down, mul(normal, dot(down, normal)));
      const dir = unit(add(mul(normal, (plan?.coat.stand ?? 0.65) + 0.48 * random()), mul(tangent, bumble ? 0.7 : 1))),
        len = length * (0.32 + 0.75 * random()),
        variation = random();
      const color =
        kind === 0
          ? (q[0] > 0.13 ? 0.32 : 0.58) + variation * 0.35
          : kind === 1
            ? 0.34 + 0.65 * variation
            : 0.13 + 0.42 * variation;
      // (whose hair it is: the honeybee's 1; the bumblebee's bands, ragged where they meet; the hoverfly's gold)
      const ragged = bumble ? (variation - 0.5) * 0.07 : 0,
        back = (1 - q[0]) / 2 + ragged;
      const coloured = hover ? GOLD
        : !bumble ? Number(bee)
        : kind === 0 ? (q[0] + ragged * 2 > 0.42 && q[2] > -0.45 ? YELLOW : BLACK)
        : kind === 1 ? (back > 0.19 && back < 0.4 ? YELLOW : back > 0.7 ? PALE : BLACK)
        : BLACK;
      // The pale bands on the abdomen are trailing fringes of hair over overlapping tergites.
      if (
        kind === 1 &&
        !bumble && !hover &&
        Math.abs(Math.sin(((1 - q[0]) * 0.5 * 5.85 + 0.105 * Math.cos(Math.atan2(q[2], q[1]))) * Math.PI)) >
          0.58 &&
        variation > 0.13
      )
        continue;
      const hbase = sub(p, mul(normal, 0.001)),
        mid = add(hbase, mul(dir, len * 0.52)),
        end = add(add(hbase, mul(dir, len)), mul(tangent, 0.19 * len));
      const width = (plan?.coat.width ?? 0.00125) * (0.6 + 0.6 * random());
      const shade = color + (bee ? (kind === 2 ? 2 : kind === 1 ? 4 : 0) : 0);
      for (let i = 0; i < 9; i++) {
        const j = RIB[i],
          q = j === 0 ? hbase : j === 1 ? mid : end;
        grown[at++] = q[0];
        grown[at++] = q[1];
        grown[at++] = q[2];
        grown[at++] = dir[0];
        grown[at++] = dir[1];
        grown[at++] = dir[2];
        grown[at++] = SIDE[i] * width * (1 - j * 0.45);
        grown[at++] = j / 2;
        grown[at++] = 9;
        grown[at++] = coloured;
        grown[at++] = shade;
      }
    }
  }
  coat(body.t, body.tr, counts[0], plan?.coat.lengths[0] ?? 0.038, 0);
  coat(body.h, body.hr, counts[1], plan?.coat.lengths[1] ?? 0.014, 2);
  coat(body.a, body.ar, counts[2], plan?.coat.lengths[2] ?? 0.018, 1);
  const hairs = new Float32Array(at),
    n = at / 99,
    order = Uint32Array.from({ length: n }, (_, i) => i),
    pick = seeded(bee ? 71 : 72);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(pick() * (i + 1)),
      o = order[i];
    order[i] = order[j];
    order[j] = o;
  }
  order.forEach((from, i) => hairs.set(grown.subarray(from * 99, from * 99 + 99), i * 99));

  for (const side of [-1, 1])
    for (const fore of [false, true]) {
      if (!bee) {
        const layer = wings + (fore ? 0 : 1),
          b = atlas.box.subarray(layer * 4, layer * 4 + 4);
        mesh(
          22,
          22,
          (s, t) => {
            const x = b[0] + s * b[2],
              y = b[1] + t * b[2];
            return { p: [x, side * y, 0], n: [0, 0, 1], u: x, v: y };
          },
          fore ? 5 : 6,
          side,
        );
        // The long scales at a blue's outer margin lift off the membrane and break its silhouette.
        const edge = atlas.margins[layer],
          root = atlas.marks.subarray(layer * 4 + 2, layer * 4 + 4);
        for (let i = 1; i < edge.length; i++) {
          const [x0, y0] = edge[i - 1],
            dx = edge[i][0] - x0,
            dy = edge[i][1] - y0;
          const length = Math.hypot(dx, dy),
            tx = dx / length,
            ty = dy / length;
          const exterior = Math.sign(ty * (x0 - root[0]) - tx * (y0 - root[1]));
          const count = Math.max(1, Math.ceil(length / 0.0034));
          for (let j = 0; j < count; j++) {
            const t = (j + 0.15 + 0.7 * random()) / count,
              x = x0 + dx * t,
              y = y0 + dy * t;
            const tip = (0.009 + 0.012 * random()) * fringe,
              lean = 0.006 * (random() - 0.3);
            const curl = 0.003 + 0.005 * random(),
              tint = random();
            for (const [out, across, z] of [
              [-0.007, -0.0026, 0.001],
              [-0.007, 0.0026, 0.001],
              [tip, lean, curl],
            ]) {
              surfaces.push(
                x + exterior * ty * out + tx * across,
                side * (y - exterior * tx * out + ty * across),
                z,
                0,
                0,
                1,
                0,
                0,
                fore ? 16 : 17,
                side,
                tint,
              );
            }
          }
        }
      } else if (plan.wings[fore ? 0 : 1]) {
        const w = plan.wings[fore ? 0 : 1],
          far = Math.hypot(...w.reach);
        // Thin membranes, a pair on each side (a fly has one). Parametric span increases toward the tip.
        mesh(
          30,
          12,
          (u, t) => {
            const v = t * 2 - 1,
              envelope = Math.pow(Math.max(0.0001, Math.sin(Math.PI * u)), 0.59) * (0.8 + 0.29 * u);
            const width = w.width * envelope,
              x = w.root[0] - w.reach[0] * u + (w.square * width * v * w.reach[1]) / far;
            const y = w.root[1] + w.reach[1] * u + width * v * (1 - w.square + (w.square * w.reach[0]) / far);
            const z = w.root[2] - w.drop * u + 0.036 * Math.sin(Math.PI * u) - 0.025 * v * v * envelope;
            return { p: [x, side * y, z], n: unit([-0.12, side * 0.18 * v, 1]), u, v };
          },
          fore ? 7 : 8,
          side,
          0,
          membranes,
        );
      }
    }
  return { solids, surfaces, hairs, membranes };
}
