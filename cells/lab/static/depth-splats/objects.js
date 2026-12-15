// Objects across a set. Each frame's object masks (SAM2, one per thing SegFormer found) are linked to the objects of
// the frames before it: an object's pixels, lifted through the frame's depth into the room and projected into an
// earlier frame, land on that frame's object where the depths agree. Linked objects share one label ("chair 3"),
// so a label means the same thing in every frame, and each object can be gathered from all the frames that saw it.
import { movingClass, stuffClass } from './segment.js';

const rad = Math.PI / 180;
// (a view's pixel i, lifted into the room)
export function lift(o, i, z = o.z[i]) {
  const k = 2 * Math.tan((o.pose.f * rad) / 2),
    x = (((i % o.w) + 0.5) / o.w - 0.5) * k * z,
    y = ((((i / o.w) | 0) + 0.5) / o.h - 0.5) * k * z / o.aspect,
    R = o.pose.R, s = o.pose.s ?? 1, t = o.pose.t;
  return [
    t[0] + s * (R[0][0] * x + R[0][1] * y + R[0][2] * z),
    t[1] + s * (R[1][0] * x + R[1][1] * y + R[1][2] * z),
    t[2] + s * (R[2][0] * x + R[2][1] * y + R[2][2] * z),
  ];
}
// (a point in the room, in a view: its pixel and its depth there, or null outside the picture)
export function project(o, p) {
  const R = o.pose.R, s = o.pose.s ?? 1, d = [p[0] - o.pose.t[0], p[1] - o.pose.t[1], p[2] - o.pose.t[2]];
  const x = (R[0][0] * d[0] + R[1][0] * d[1] + R[2][0] * d[2]) / s,
    y = (R[0][1] * d[0] + R[1][1] * d[1] + R[2][1] * d[2]) / s,
    z = (R[0][2] * d[0] + R[1][2] * d[1] + R[2][2] * d[2]) / s;
  if (z <= 0) return null;
  const k = 2 * Math.tan((o.pose.f * rad) / 2),
    u = 0.5 + x / (z * k),
    v = 0.5 + (y * o.aspect) / (z * k);
  if (u < 0 || v < 0 || u >= 1 || v >= 1) return null;
  return { i: Math.floor(v * o.h) * o.w + Math.floor(u * o.w), z };
}

// The labels of one frame's pixels. classLabel(k) names SegFormer class k; earlier frames are already labelled.
// Things become objects, linked to an earlier frame's object of the same class where enough of their pixels land on
// it; stuff (walls, floor) and people keep class labels (people are told apart by the performance tracker).
export function labelObjects(o, earlier, { classNames, objectClasses, labels, labelFor, cache = new Map(), key = '', budget = 240 }) {
  const m = Uint8Array.from(o.classes, (k) => labelFor(classNames[k]));
  if (!o.objects || !objectClasses?.length) return m;
  const K = objectClasses.length, pixels = Array.from({ length: K + 1 }, () => []);
  for (let i = 0; i < o.objects.length; i++) if (o.objects[i]) pixels[o.objects[i]].push(i);
  for (let k = 1; k <= K; k++) {
    const name = classNames[objectClasses[k - 1]];
    if (!name || movingClass(name) || stuffClass(name) || pixels[k].length < 12) continue;
    // (a frame published again, as a live build grows, keeps what it was given)
    if (cache.has(key + k)) {
      const label = cache.get(key + k);
      if (label) for (const i of pixels[k]) m[i] = label;
      continue;
    }
    // Votes are counted per earlier frame, as a share of the pixels that frame could see: most earlier frames can't
    // see the object at all, and one good view of it is enough. Any object label may take the votes, not only one
    // of the same class: SegFormer calls the same thing a table in one frame and a bar in the next.
    const tried = new Array(earlier.length).fill(0), hits = earlier.map(() => new Map());
    const step = Math.max(1, Math.floor(pixels[k].length / 300));
    for (let n = 0; n < pixels[k].length; n += step) {
      const i = pixels[k][n];
      if (o.valid && !o.valid[i]) continue;
      const p = lift(o, i);
      earlier.forEach((b, f) => {
        const q = project(b, p);
        if (!q || (b.valid && !b.valid[q.i])) return;
        tried[f]++;
        if (Math.abs(q.z / b.z[q.i] - 1) > 0.1) return;
        const l = b.m[q.i];
        if (labels[l]?.object) hits[f].set(l, (hits[f].get(l) || 0) + 1);
      });
    }
    let best = 0, share = 0;
    hits.forEach((votes, f) => {
      for (const [l, c] of votes) {
        const r = c / Math.max(tried[f], 12) + (labels[l].cls === name ? 0.05 : 0);
        if (c >= 6 && r > share) { best = l; share = r; }
      }
    });
    let label = share >= 0.3 ? best : 0;
    if (!label) {
      let n = 1;
      while (labels.some((l) => l.name === `${name} ${n}`)) n++;
      // (a label merged away is free: no frame uses it any more)
      const free = labels.findIndex((l) => l.merged);
      if (free >= 0) Object.assign(labels[free], { name: `${name} ${n}`, on: true, merged: false });
      label = free >= 0 ? free : labels.length < budget ? labelFor(`${name} ${n}`) : 0;
      if (label) Object.assign(labels[label], { object: true, cls: name });
    }
    if (label) for (const i of pixels[k]) m[i] = label;
    cache.set(key + k, label);
  }
  return m;
}

// ─── merging. Linking frame to frame misses where two frames' depths or poses disagree a little, and the same clock
// becomes "clock 1" and "clock 3". Gathered from all frames into the room, the two occupy the same space: objects
// whose cells (a few pixels' footprint) mostly coincide are one object. The earlier label is kept; frames are
// relabelled in place, and the later label is freed. Returns the merges, label → kept label.
export function mergeObjects(views, labels) {
  const cell = 4 * footprint(views), cells = new Map(), owners = new Map();
  for (const o of views) {
    const { w, h, z, m } = o;
    for (let y = 1; y < h - 1; y += 2)
      for (let x = 1; x < w - 1; x += 2) {
        const i = y * w + x, l = m[i];
        if (!labels[l]?.object || (o.valid && !o.valid[i]) || (o.violations && o.violations[i] >= 2 && o.violations[i] > (o.support?.[i] || 0))) continue;
        if (Math.abs(z[i - 1] / z[i] - 1) > 0.06 || Math.abs(z[i + 1] / z[i] - 1) > 0.06 || Math.abs(z[i - w] / z[i] - 1) > 0.06 || Math.abs(z[i + w] / z[i] - 1) > 0.06) continue;
        const p = lift(o, i),
          key = ((Math.floor(p[0] / cell) + 4096) * 8192 + (Math.floor(p[1] / cell) + 4096)) * 8192 + (Math.floor(p[2] / cell) + 4096);
        if (!cells.has(l)) cells.set(l, new Set());
        cells.get(l).add(key);
      }
  }
  for (const [l, set] of cells) for (const key of set) {
    if (!owners.has(key)) owners.set(key, []);
    owners.get(key).push(l);
  }
  const shared = new Map();
  for (const ls of owners.values())
    for (let a = 0; a < ls.length; a++)
      for (let b = a + 1; b < ls.length; b++) {
        const k = Math.min(ls[a], ls[b]) * 256 + Math.max(ls[a], ls[b]);
        shared.set(k, (shared.get(k) || 0) + 1);
      }
  const root = new Map(), find = (l) => (root.has(l) ? (root.set(l, find(root.get(l))), root.get(l)) : l);
  // (most overlap first, so a chain of merges follows the strongest evidence)
  const pairs = [...shared].map(([k, c]) => {
    const a = Math.floor(k / 256), b = k % 256, small = Math.min(cells.get(a).size, cells.get(b).size);
    return { a, b, r: small >= 6 ? c / small : 0 };
  }).sort((p, q) => q.r - p.r);
  for (const { a, b, r } of pairs) {
    if (r < 0.35) break;
    if (labels[a].cls !== labels[b].cls && r < 0.55) continue;
    const ra = find(a), rb = find(b);
    if (ra !== rb) root.set(Math.max(ra, rb), Math.min(ra, rb));
  }
  const merges = new Map();
  for (const l of root.keys()) merges.set(l, find(l));
  if (!merges.size) return merges;
  for (const o of views) for (let i = 0; i < o.m.length; i++) if (merges.has(o.m[i])) o.m[i] = merges.get(o.m[i]);
  for (const l of merges.keys()) labels[l].merged = true;
  return merges;
}
// (about one pixel's footprint in the room, at the depth most of the room is seen)
function footprint(views) {
  const zs = [], feet = [];
  for (const o of views) {
    const k = 2 * Math.tan((o.pose.f * rad) / 2);
    for (let i = 0; i < o.z.length; i += 97) if (!o.valid || o.valid[i]) { zs.push(o.z[i] * (o.pose.s ?? 1)); feet.push((k / o.w) * (o.pose.s ?? 1)); }
  }
  zs.sort((a, b) => a - b);
  feet.sort((a, b) => a - b);
  return (zs[zs.length >> 1] || 2) * (feet[feet.length >> 1] || 0.005);
}

// ─── fusion. Every static pixel of every placed frame, lifted into the room and gathered into voxels of about one
// pixel's footprint, one set of voxels per label: an object becomes one cloud seen from all its frames, not a stack
// of overlapping pictures. Left out: people (the performance), pixels another frame sees straight through
// (contradicted), and pixels on a depth break, which belong to neither side.
export function fuse(views, labels, colours) {
  const keep = (l) => !movingClass((labels[l]?.name || '').split(' · ')[0].replace(/\s+\d+$/, ''));
  const voxel = footprint(views);
  const index = new Map(), acc = [];
  views.forEach((o, f) => {
    const rgb = colours(o), { w, h, z, m } = o;
    for (let i = 0; i < z.length; i++) {
      if ((o.valid && !o.valid[i]) || !keep(m[i])) continue;
      if (o.violations && o.violations[i] >= 2 && o.violations[i] > (o.support?.[i] || 0)) continue;
      const x = i % w, y = (i / w) | 0;
      let edge = false;
      for (const j of [x > 0 ? i - 1 : i, x < w - 1 ? i + 1 : i, y > 0 ? i - w : i, y < h - 1 ? i + w : i])
        if (Math.abs(z[j] / z[i] - 1) > 0.06) edge = true;
      if (edge) continue;
      const p = lift(o, i),
        key = (((Math.floor(p[0] / voxel) + 4096) * 8192 + (Math.floor(p[1] / voxel) + 4096)) * 8192 + (Math.floor(p[2] / voxel) + 4096)) * 256 + m[i];
      let a = index.get(key);
      if (a === undefined) { a = acc.length; index.set(key, a); acc.push([0, 0, 0, 0, 0, 0, 0, m[i], -1, 0]); }
      const v = acc[a];
      v[0] += p[0]; v[1] += p[1]; v[2] += p[2];
      v[3] += rgb[4 * i]; v[4] += rgb[4 * i + 1]; v[5] += rgb[4 * i + 2];
      v[6]++;
      if (v[8] !== f) { v[8] = f; v[9]++; }
    }
  });
  const n = acc.length, pos = new Float32Array(3 * n), col = new Uint8Array(4 * n), seen = new Uint8Array(n), count = new Map();
  acc.forEach((v, a) => {
    pos.set([v[0] / v[6], v[1] / v[6], v[2] / v[6]], 3 * a);
    col.set([v[3] / v[6], v[4] / v[6], v[5] / v[6], v[7]], 4 * a);
    seen[a] = Math.min(255, v[9]);
    count.set(v[7], (count.get(v[7]) || 0) + 1);
  });
  return { n, pos, col, seen, voxel, count, frames: views.length };
}

// ─── structure. Walls, floor and ceiling are planes: fitted to their fused points (RANSAC, a few planes per label),
// then carried on behind what stands in front of them. A cell of the plane is filled only where some frame saw
// something nearer in its place (occluded) and no frame saw through it (a doorway, a window, the room beyond); cells
// no frame looked at stay empty. Filled cells take their colour from the plane around them (diffusion), and are
// marked, so they can be shown apart.
const STRUCTURE = /^(wall|floor|ceiling)\b/i;
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  unit3 = (a) => { const n = Math.hypot(...a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
export function structure(cloud, views, labels) {
  const { n, pos, col, voxel } = cloud;
  const byLabel = new Map();
  for (let a = 0; a < n; a++) {
    const l = col[4 * a + 3];
    if (!STRUCTURE.test(labels[l]?.name || '')) continue;
    if (!byLabel.has(l)) byLabel.set(l, []);
    byLabel.get(l).push(a);
  }
  const P = (a) => [pos[3 * a], pos[3 * a + 1], pos[3 * a + 2]];
  const depthOf = (o, i) => (o.photoZ ? o.photoZ[i] : o.z[i]) * (o.pose.s ?? 1);
  const scale = (() => { const z = []; for (const o of views) for (let i = 0; i < o.z.length; i += 211) z.push(depthOf(o, i)); z.sort((a, b) => a - b); return z[z.length >> 1] || 2; })();
  const thr = 0.012 * scale, grid = 2 * voxel;
  const out = { pos: [], col: [], planes: [] };
  let seed = 7;
  const rand = (k) => ((seed = (seed * 1103515245 + 12345) >>> 0) % k);
  for (const [l, list] of byLabel) {
    let rest = list;
    for (let round = 0; round < 4 && rest.length >= Math.max(1500, 0.1 * list.length); round++) {
      // (hypotheses from triples, scored on a sample)
      const sample = rest.length > 4000 ? Array.from({ length: 4000 }, () => rest[rand(rest.length)]) : rest;
      let best = null, bestN = 0;
      for (let it = 0; it < 300; it++) {
        const a = P(sample[rand(sample.length)]), b = P(sample[rand(sample.length)]), c = P(sample[rand(sample.length)]);
        const nrm = cross3(sub3(b, a), sub3(c, a)), len = Math.hypot(...nrm);
        if (len < 1e-9) continue;
        const nn = [nrm[0] / len, nrm[1] / len, nrm[2] / len], d = dot3(nn, a);
        let k = 0;
        for (const s of sample) if (Math.abs(dot3(nn, P(s)) - d) < thr) k++;
        if (k > bestN) { bestN = k; best = { nn, d }; }
      }
      if (!best || bestN < 0.3 * sample.length) break;
      // (refit on all its inliers: the normal of their covariance's smallest axis)
      let inl = rest.filter((a) => Math.abs(dot3(best.nn, P(a)) - best.d) < thr);
      const o = [0, 0, 0];
      for (const a of inl) { const p = P(a); o[0] += p[0]; o[1] += p[1]; o[2] += p[2]; }
      o[0] /= inl.length; o[1] /= inl.length; o[2] /= inl.length;
      const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
      for (const a of inl) { const q = sub3(P(a), o); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) C[r][c] += q[r] * q[c]; }
      let nn = best.nn;
      for (let k = 0; k < 30; k++) {
        // (inverse iteration towards the smallest eigenvector, via the adjugate of C + εI)
        const M = C.map((row, r) => row.map((v, c) => v + (r === c ? 1e-9 : 0)));
        const adj = [cross3(M[1], M[2]), cross3(M[2], M[0]), cross3(M[0], M[1])];
        const next = unit3([dot3(adj[0], nn), dot3(adj[1], nn), dot3(adj[2], nn)]);
        if (Math.abs(dot3(next, nn)) > 1 - 1e-12) { nn = next; break; }
        nn = next;
      }
      const d = dot3(nn, o);
      inl = rest.filter((a) => Math.abs(dot3(nn, P(a)) - d) < thr);
      const inSet = new Set(inl);
      rest = rest.filter((a) => !inSet.has(a));
      // (the plane's own grid: what its points cover, and their colour)
      const u = unit3(cross3(Math.abs(nn[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], nn)), v = cross3(nn, u);
      let a0 = Infinity, b0 = Infinity, a1 = -Infinity, b1 = -Infinity;
      const cells = new Map();
      for (const a of inl) {
        const q = sub3(P(a), o), A = Math.floor(dot3(q, u) / grid), B = Math.floor(dot3(q, v) / grid);
        a0 = Math.min(a0, A); a1 = Math.max(a1, A); b0 = Math.min(b0, B); b1 = Math.max(b1, B);
        const key = A * 65536 + B, c = cells.get(key) || [0, 0, 0, 0];
        c[0] += col[4 * a]; c[1] += col[4 * a + 1]; c[2] += col[4 * a + 2]; c[3]++;
        cells.set(key, c);
      }
      const W = a1 - a0 + 1, H = b1 - b0 + 1;
      if (W * H > 1.5e6) continue;
      const known = new Uint8Array(W * H), fill = new Uint8Array(W * H), rgb = new Float32Array(3 * W * H);
      for (const [key, c] of cells) {
        const A = Math.round(key / 65536), B = key - A * 65536, g = (B - b0) * W + (A - a0);
        known[g] = 1; rgb[3 * g] = c[0] / c[3]; rgb[3 * g + 1] = c[1] / c[3]; rgb[3 * g + 2] = c[2] / c[3];
      }
      // (which empty cells some frame saw covered, and none saw through)
      let filled = 0;
      for (let g = 0; g < W * H; g++) {
        if (known[g]) continue;
        const A = (g % W) + a0 + 0.5, B = ((g / W) | 0) + b0 + 0.5,
          p = [o[0] + u[0] * A * grid + v[0] * B * grid, o[1] + u[1] * A * grid + v[1] * B * grid, o[2] + u[2] * A * grid + v[2] * B * grid];
        let covered = false, through = false;
        for (const f of views) {
          const q = project(f, p);
          if (!q) continue;
          const z = depthOf(f, q.i) / (f.pose.s ?? 1);
          if (z > q.z * 1.06) { through = true; break; }
          if (z < q.z * 0.94) covered = true;
        }
        if (covered && !through) { fill[g] = 1; filled++; }
      }
      if (filled) {
        // (colour: diffuse the known cells' colours into the filled ones)
        const idx = [];
        for (let g = 0; g < W * H; g++) if (fill[g]) idx.push(g);
        for (const g of idx) { let s = [0, 0, 0], k = 0; for (const h of [g - 1, g + 1, g - W, g + W]) if (h >= 0 && h < W * H && known[h]) { s[0] += rgb[3 * h]; s[1] += rgb[3 * h + 1]; s[2] += rgb[3 * h + 2]; k++; } if (k) { rgb[3 * g] = s[0] / k; rgb[3 * g + 1] = s[1] / k; rgb[3 * g + 2] = s[2] / k; } }
        const mean = [0, 0, 0]; let mk = 0;
        for (const [, c] of cells) { mean[0] += c[0] / c[3]; mean[1] += c[1] / c[3]; mean[2] += c[2] / c[3]; mk++; }
        for (const g of idx) if (!rgb[3 * g] && !rgb[3 * g + 1] && !rgb[3 * g + 2]) { rgb[3 * g] = mean[0] / mk; rgb[3 * g + 1] = mean[1] / mk; rgb[3 * g + 2] = mean[2] / mk; }
        for (let it = 0; it < 80; it++)
          for (const g of idx) {
            let s0 = 0, s1 = 0, s2 = 0, k = 0;
            for (const h of [g % W ? g - 1 : -1, g % W < W - 1 ? g + 1 : -1, g - W, g + W])
              if (h >= 0 && h < W * H && (known[h] || fill[h])) { s0 += rgb[3 * h]; s1 += rgb[3 * h + 1]; s2 += rgb[3 * h + 2]; k++; }
            if (k) { rgb[3 * g] = s0 / k; rgb[3 * g + 1] = s1 / k; rgb[3 * g + 2] = s2 / k; }
          }
        for (const g of idx) {
          const A = (g % W) + a0 + 0.5, B = ((g / W) | 0) + b0 + 0.5;
          out.pos.push(o[0] + u[0] * A * grid + v[0] * B * grid, o[1] + u[1] * A * grid + v[1] * B * grid, o[2] + u[2] * A * grid + v[2] * B * grid);
          out.col.push(rgb[3 * g], rgb[3 * g + 1], rgb[3 * g + 2], l);
        }
      }
      out.planes.push({ label: l, normal: nn, d, points: inl.length, filled });
    }
  }
  // (the cloud with the filled cells appended; filled[a] marks them)
  const m = out.pos.length / 3;
  if (!m) return { ...cloud, filled: new Uint8Array(n), planes: out.planes };
  const pos2 = new Float32Array(3 * (n + m)), col2 = new Uint8Array(4 * (n + m)), filled = new Uint8Array(n + m);
  pos2.set(pos); pos2.set(out.pos, 3 * n);
  col2.set(col); col2.set(out.col, 4 * n);
  filled.fill(1, n);
  return { ...cloud, n: n + m, pos: pos2, col: col2, filled, planes: out.planes, synthetic: m };
}
