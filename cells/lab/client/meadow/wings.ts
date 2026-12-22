/**
 * The butterflies' wings, as distance maps. Each wing is drawn by hand here as points (its outline, its veins, its
 * dark spots) and baked once into a small texture of distances, which the shader (LIFE_FS) paints from: its edge,
 * margins and fringe from the distance to the outline, its veins as ridges, its spots as how thickly the dark scales
 * lie. Distances stay smooth however close the lens, so a small map does.
 *
 * Points are in a sheet's own units, y down, with the butterfly's head and tail given; `bake` puts them in the card's:
 * x forward along the body, y out from it, the head's front at HEAD and the tail's tip at TAIL.
 */
type P = [number, number];
interface Wing {
  /** closed: from the root along the front edge (a hindwing's goes on under the forewing), round the outer edge, and back along the inner edge */
  outline: P[];
  /** the outer edge: from which point of the outline to which */
  outer: [number, number];
  veins: P[][];
  /** dark spots: x, y, and radii along x and y */
  spots: [number, number, number, number][];
}
interface Sheet { head: P; tail: P; fore: Wing; hind: Wing }

export const HEAD = .51, TAIL = -.42;

const WHITE: Sheet = {
  head: [457, 224], tail: [690, 536],
  fore: {
    outline: [[486, 330], [462, 296], [430, 287], [380, 286], [300, 300], [210, 335], [120, 385], [62, 430], [28, 482], [45, 515], [90, 550], [150, 585], [210, 612], [268, 627], [312, 620], [338, 590], [366, 538], [402, 468], [445, 395]],
    outer: [8, 14],
    veins: [
      [[468, 308], [380, 303], [290, 322], [190, 362]],
      [[466, 318], [360, 338], [262, 372], [235, 392]], [[464, 328], [390, 380], [320, 440], [300, 455]], [[235, 392], [258, 420], [300, 455]],
      [[262, 372], [150, 402], [62, 448]], [[235, 392], [130, 440], [50, 505]], [[235, 392], [140, 470], [88, 547]],
      [[245, 405], [180, 500], [140, 580]], [[272, 432], [225, 530], [200, 608]], [[300, 455], [265, 550], [255, 625]], [[350, 415], [315, 530], [296, 624]],
      [[460, 336], [410, 440], [345, 575]],
    ],
    spots: [[62, 466, 32, 26], [98, 425, 30, 34], [92, 498, 30, 28], [132, 550, 19, 18], [181, 581, 14, 13], [227, 475, 18, 21], [315, 517, 16, 14], [376, 508, 9, 22]],
  },
  hind: {
    outline: [[490, 325], [445, 350], [400, 405], [352, 485], [322, 560], [316, 618], [326, 662], [345, 705], [385, 740], [440, 753], [500, 752], [560, 732], [610, 697], [642, 650], [652, 600], [640, 545], [615, 490], [580, 425], [545, 370]],
    outer: [5, 15],
    veins: [
      [[486, 352], [455, 440], [440, 520], [445, 555]], [[492, 352], [512, 440], [508, 520], [480, 585]], [[445, 555], [480, 585]],
      [[484, 355], [420, 470], [335, 640]], [[440, 520], [385, 600], [350, 700]], [[445, 555], [410, 650], [405, 745]], [[480, 585], [465, 670], [455, 753]],
      [[480, 585], [510, 680], [520, 748]], [[508, 520], [555, 630], [580, 718]], [[512, 460], [585, 580], [632, 665]], [[498, 355], [570, 470], [642, 580]],
    ],
    spots: [[365, 582, 14, 17]],
  },
};
const BLUE: Sheet = {
  head: [492, 578], tail: [383, 180],
  fore: {
    outline: [[505, 505], [520, 522], [540, 533], [590, 536], [660, 531], [740, 519], [820, 500], [880, 478], [915, 450], [922, 415], [905, 370], [875, 325], [835, 285], [795, 255], [760, 240], [725, 255], [690, 285], [640, 335], [590, 390], [545, 440], [515, 475]],
    outer: [8, 15],
    veins: [
      [[530, 512], [640, 488], [720, 455], [740, 445]], [[530, 500], [620, 435], [690, 385]], [[740, 445], [725, 410], [690, 385]],
      [[640, 488], [750, 488], [860, 478]], [[720, 455], [820, 448], [908, 425]], [[735, 430], [820, 400], [894, 368]], [[725, 410], [800, 360], [862, 322]],
      [[690, 385], [760, 325], [820, 283]], [[650, 412], [715, 335], [775, 258]], [[527, 492], [610, 400], [715, 285]],
    ],
    spots: [[738, 452, 8, 14]],
  },
  hind: {
    outline: [[492, 490], [530, 485], [590, 440], [650, 390], [697, 335], [722, 277], [720, 220], [717, 160], [703, 110], [670, 75], [625, 53], [575, 50], [525, 66], [480, 98], [445, 140], [426, 190], [425, 240], [440, 300], [455, 360], [470, 430]],
    outer: [5, 16],
    veins: [
      [[505, 455], [560, 370], [600, 290], [598, 260]], [[498, 445], [505, 340], [525, 270]], [[598, 260], [560, 250], [525, 270]],
      [[560, 370], [640, 290], [702, 215]], [[600, 290], [665, 210], [710, 140]], [[598, 260], [640, 160], [674, 82]], [[575, 253], [598, 150], [610, 55]],
      [[545, 258], [545, 160], [540, 64]], [[525, 270], [495, 180], [470, 110]], [[505, 340], [468, 260], [430, 195]],
    ],
    // (the dark dots where the spaces between the veins meet the edge)
    spots: [[690, 178, 7, 9], [680, 112, 8, 8], [640, 82, 9, 7], [576, 75, 9, 7], [508, 98, 8, 7], [462, 150, 7, 8]],
  },
};
const COPPER: Sheet = {
  head: [590, 480], tail: [148, 484],
  fore: {
    outline: [[455, 525], [480, 526], [505, 530], [540, 545], [572, 598], [598, 670], [620, 760], [636, 850], [642, 920], [636, 965], [612, 988], [560, 985], [500, 970], [440, 945], [390, 915], [350, 880], [331, 845], [335, 805], [355, 745], [390, 680], [420, 615], [442, 560]],
    outer: [9, 17],
    veins: [
      [[490, 545], [540, 640], [575, 740], [578, 775]], [[482, 548], [480, 660], [500, 770]], [[578, 775], [540, 785], [500, 770]],
      [[540, 640], [590, 760], [624, 880]], [[575, 740], [605, 850], [624, 950]], [[578, 775], [585, 880], [588, 986]], [[555, 782], [555, 880], [545, 982]],
      [[525, 780], [515, 870], [490, 966]], [[500, 770], [470, 860], [435, 943]], [[487, 700], [430, 810], [375, 902]], [[475, 552], [420, 680], [342, 830]],
    ],
    spots: [[528, 688, 22, 15], [546, 760, 27, 19], [593, 830, 11, 16], [565, 855, 14, 18], [530, 868, 12, 17], [498, 820, 14, 14], [452, 832, 20, 18], [420, 778, 27, 14],
      // (the dark teeth of the brown edge, between the veins)
      [605, 915, 7, 16], [567, 935, 9, 18], [520, 925, 11, 16], [477, 908, 12, 16], [430, 888, 14, 15], [382, 848, 16, 18]],
  },
  hind: {
    outline: ([[425, 520], [390, 520], [330, 520], [250, 525], [175, 538], [115, 560], [88, 582], [92, 610], [70, 636], [66, 668], [83, 690], [75, 724], [93, 748], [97, 778], [123, 794], [136, 816], [165, 829], [186, 850], [215, 852], [264, 848], [318, 832], [368, 795], [408, 725], [438, 645], [455, 570]] as P[]).reverse(),
    outer: [6, 18],
    veins: [
      [[425, 555], [360, 620], [310, 670], [295, 672]], [[415, 545], [340, 570], [270, 610]], [[295, 672], [275, 645], [270, 610]],
      [[360, 620], [310, 740], [275, 840]], [[310, 670], [260, 750], [215, 850]], [[295, 672], [225, 745], [165, 828]], [[283, 658], [195, 710], [95, 762]],
      [[272, 628], [180, 660], [74, 680]], [[270, 610], [180, 605], [90, 600]], [[340, 570], [220, 555], [120, 560]],
    ],
    spots: [[117, 620, 13, 22], [114, 690, 16, 13], [130, 742, 18, 13], [157, 781, 19, 14], [190, 808, 14, 12], [178, 668, 17, 14], [190, 710, 17, 13], [208, 743, 17, 13], [234, 767, 14, 12], [263, 735, 14, 9], [243, 700, 11, 9], [300, 658, 13, 8], [327, 670, 17, 8]],
  },
};
const SHEETS = [WHITE, BLUE, COPPER];

/** a map's side, texels, and how far past the wing it reaches (card units) */
export const WING_N = 256;
const PAST = .05;

export interface Wings {
  /** six maps one after another (white's forewing and hindwing, the blue's, the copper's), 4 floats a texel: the
   *  distance to the outline (below 0 inside), to the nearest vein, how far along the outline the nearest point of it
   *  is, and the distance to the nearest dark spot (below 0 inside); all in card units */
  data: Float32Array;
  /** per map: its corner (x, y), its side, and the outline's length */
  box: Float32Array;
  /** per map: the outer edge from and to (along the outline), and the root (x, y) */
  marks: Float32Array;
  /** The outer margin in wing coordinates, used to attach the 3D fringe to the baked silhouette. */
  margins: P[][];
}

/** through the points, smoothly (Catmull-Rom), `n` steps between each two; `at` keeps where each point landed */
function smooth(ps: P[], closed: boolean, n: number, at?: number[]): P[] {
  const out: P[] = [], N = ps.length, g = (i: number) => closed ? ps[(i + N) % N] : ps[Math.max(0, Math.min(N - 1, i))];
  for (let i = 0; i < (closed ? N : N - 1); i++) {
    const a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2); at?.push(out.length);
    for (let k = 0; k < n; k++) {
      const t = k / n, f = (j: 0 | 1) => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t);
      out.push([f(0), f(1)]);
    }
  }
  if (!closed) out.push(ps[N - 1]);
  return out;
}

export function bakeWings(N = WING_N): Wings {
  const data = new Float32Array(6 * N * N * 4), box = new Float32Array(24), marks = new Float32Array(24);
  const margins: P[][] = [];
  SHEETS.forEach((sh, si) => {
    const [hx, hy] = sh.head, L = Math.hypot(hx - sh.tail[0], hy - sh.tail[1]), k = (HEAD - TAIL) / L;
    const fx = (hx - sh.tail[0]) / L, fy = (hy - sh.tail[1]) / L;
    // (which side of the body the wings were drawn on: put on +y)
    const s0 = Math.sign((sh.fore.outline[8][0] - hx) * -fy + (sh.fore.outline[8][1] - hy) * fx);
    const to = ([x, y]: P): P => [HEAD + ((x - hx) * fx + (y - hy) * fy) * k, s0 * ((x - hx) * -fy + (y - hy) * fx) * k];
    [sh.fore, sh.hind].forEach((w, wi) => {
      const m = si * 2 + wi, at: number[] = [], o = smooth(w.outline.map(to), true, 4, at), n = o.length;
      margins[m] = o.slice(at[w.outer[0]], at[w.outer[1]] + 1);
      const len = [0]; for (let i = 0; i < n; i++) { const a = o[i], b = o[(i + 1) % n]; len.push(len[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
      let x0 = 9, y0 = 9, x1 = -9, y1 = -9; for (const [x, y] of o) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
      const side = Math.max(x1 - x0, y1 - y0) + 2 * PAST, h = side / N; x0 -= PAST; y0 -= PAST;
      box.set([x0, y0, side, len[n]], m * 4); marks.set([len[at[w.outer[0]]], len[at[w.outer[1]]], ...to(w.outline[0])], m * 4);
      // the segments, 5 numbers each: x, y, dx, dy, 1 / length²
      const segs = (ls: P[][]) => new Float64Array(ls.flatMap(([a, b]) => { const dx = b[0] - a[0], dy = b[1] - a[1]; return [a[0], a[1], dx, dy, 1 / Math.max(dx * dx + dy * dy, 1e-12)]; }));
      const edge = segs(o.map((a, i) => [a, o[(i + 1) % n]]));
      const vein = segs(w.veins.flatMap((v) => { const c = smooth(v.map(to), false, 4); return c.slice(1).map((b, i) => [c[i], b]); }));
      // the nearest of the segments ss[0 … cnt) to (x, y): its distance squared; which, and how far along it, kept
      let which = 0, along = 0;
      const nearest = (g: Float64Array, ss: Int32Array, cnt: number, x: number, y: number) => {
        let best = 1e9;
        for (let q = 0; q < cnt; q++) {
          const e = ss[q], px = x - g[e], py = y - g[e + 1], dx = g[e + 2], dy = g[e + 3];
          let t = (px * dx + py * dy) * g[e + 4]; t = t < 0 ? 0 : t > 1 ? 1 : t;
          const ex = px - dx * t, ey = py - dy * t, d = ex * ex + ey * ey;
          if (d < best) { best = d; which = e / 5; along = t; }
        }
        return best;
      };
      // (block by block: only the segments that can be the nearest somewhere in the block)
      const B = 16, r = B * h * .7072, one = new Int32Array(1), es = new Int32Array(edge.length / 5), vs = new Int32Array(vein.length / 5), dist = new Float64Array(256);
      const few = (g: Float64Array, into: Int32Array, cx: number, cy: number) => {
        let top = 1e9, c = 0; const N5 = g.length / 5;
        for (let e = 0; e < N5; e++) { one[0] = e * 5; const d = Math.sqrt(nearest(g, one, 1, cx, cy)); dist[e] = d; if (d < top) top = d; }
        for (let e = 0; e < N5; e++) if (dist[e] <= top + 2 * r) into[c++] = e * 5;
        return c;
      };
      // (inside or out: each row's crossings of the outline, in order)
      const rows = Array.from({ length: N }, (_, j) => {
        const y = y0 + (j + .5) * h, xs: number[] = [];
        for (let e = 0; e < n; e++) { const a = o[e], b = o[(e + 1) % n]; if ((a[1] > y) !== (b[1] > y)) xs.push((b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]); }
        return xs.sort((a, b) => a - b);
      });
      for (let by = 0; by < N; by += B) for (let bx = 0; bx < N; bx += B) {
        const cx = x0 + (bx + B / 2) * h, cy = y0 + (by + B / 2) * h, ne = few(edge, es, cx, cy), nv = few(vein, vs, cx, cy);
        for (let j = by; j < by + B; j++) for (let i = bx; i < bx + B; i++) {
          const x = x0 + (i + .5) * h, y = y0 + (j + .5) * h, xs = rows[j], O = ((m * N + j) * N + i) * 4;
          const v = Math.sqrt(nearest(vein, vs, nv, x, y)), d = Math.sqrt(nearest(edge, es, ne, x, y));
          let c = 0; while (c < xs.length && xs[c] < x) c++;
          data[O] = c & 1 ? -d : d; data[O + 1] = v; data[O + 2] = len[which] + (len[which + 1] - len[which]) * along;
          // (the spots, in the sheet's own units)
          const A = (x - HEAD) / k, C = s0 * y / k, sx = hx + A * fx - C * fy, sy = hy + A * fy + C * fx;
          let sp = .3; for (const q of w.spots) { const ex = (sx - q[0]) / q[2], ey = (sy - q[1]) / q[3], z = (Math.sqrt(ex * ex + ey * ey) - 1) * Math.min(q[2], q[3]) * k; if (z < sp) sp = z; }
          data[O + 3] = sp;
        }
      }
    });
  });
  return { data, box, marks, margins };
}
