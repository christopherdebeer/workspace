import { bundle } from './bundle.js';
import {
  identity,
  tr,
  mv,
  mm,
  dot,
  scale,
  add,
  unit,
  project,
  triangulate,
  seedPose,
  inverse3,
  median,
} from './pose.js';
const release = (objects) => objects.forEach((x) => x?.delete());
export class NoBaselineError extends Error {}
export async function loadCV() {
  if (!window.cv) {
    await new Promise((ok, fail) => {
      const s = document.createElement('script');
      s.src = 'https://docs.opencv.org/4.12.0/opencv.js';
      s.onload = ok;
      s.onerror = () => fail(Error('OpenCV could not load'));
      document.head.append(s);
    });
  }
  // Emscripten's Module is itself thenable. Do not resolve a native promise with it.
  await new Promise((ok) => window.cv.then(() => ok()));
}
function features(cv, img, mask, model) {
  const rgba = cv.matFromImageData(img),
    gray = new cv.Mat(),
    m = cv.matFromArray(img.height, img.width, cv.CV_8U, mask),
    keys = new cv.KeyPointVector(),
    desc = new cv.Mat();
  try {
    cv.cvtColor(rgba, gray, cv.COLOR_RGBA2GRAY);
    model.detectAndCompute(gray, m, keys, desc);
    const pixels = Array.from({ length: keys.size() }, (_, i) => {
      const p = keys.get(i).pt;
      return [p.x, p.y];
    });
    // Intersection of local intensity-gradient normals gives subpixel corner positions.
    const data = gray.data,
      W = gray.cols;
    for (const p of pixels) {
      const cx = Math.round(p[0]),
        cy = Math.round(p[1]);
      let xx = 0,
        xy = 0,
        yy = 0,
        bx = 0,
        by = 0;
      for (let y = -3; y <= 3; y++)
        for (let x = -3; x <= 3; x++) {
          const i = (cy + y) * W + cx + x,
            gx = data[i + 1] - data[i - 1],
            gy = data[i + W] - data[i - W],
            weight = Math.exp(-(x * x + y * y) / 8),
            projection = gx * x + gy * y;
          xx += weight * gx * gx;
          xy += weight * gx * gy;
          yy += weight * gy * gy;
          bx += weight * gx * projection;
          by += weight * gy * projection;
        }
      const det = xx * yy - xy * xy;
      if (det > 1) {
        const dx = (yy * bx - xy * by) / det,
          dy = (xx * by - xy * bx) / det;
        if (Math.hypot(dx, dy) < 2.5) {
          p[0] = cx + dx;
          p[1] = cy + dy;
        }
      }
    }
    return { pixels, desc, gray: gray.clone() };
  } catch (e) {
    desc.delete();
    throw e;
  } finally {
    release([rgba, gray, m, keys]);
  }
}
function match(cv, matcher, a, b) {
  if (a.rows < 2 || b.rows < 2) return [];
  const rows = new cv.DMatchVectorVector();
  try {
    matcher.knnMatch(a, b, rows, 2);
    const matches = [];
    for (let i = 0; i < rows.size(); i++) {
      const row = rows.get(i);
      if (row.size() === 2) {
        const p = row.get(0),
          q = row.get(1);
        if (p.distance < 0.77 * q.distance && p.distance < 68)
          matches.push([p.queryIdx, p.trainIdx, p.distance]);
      }
      row.delete();
    }
    const seen = new Set();
    return matches
      .sort((x, y) => x[2] - y[2])
      .filter(([, b]) => {
        if (seen.has(b)) return false;
        seen.add(b);
        return true;
      });
  } finally {
    rows.delete();
  }
}
function pnp(cv, pairs, f, guess) {
  if (pairs.length < 8) return null;
  const make = (n, t, data) => cv.matFromArray(n, 1, t, data),
    objects = make(
      pairs.length,
      cv.CV_64FC3,
      pairs.flatMap((p) => p.X),
    ),
    pixels = make(
      pairs.length,
      cv.CV_64FC2,
      pairs.flatMap((p) => scale(p.xy, f)),
    ),
    K = cv.matFromArray(3, 3, cv.CV_64F, [f, 0, 0, 0, f, 0, 0, 0, 1]),
    dist = new cv.Mat(),
    rv = new cv.Mat(),
    tv = new cv.Mat(),
    inliers = new cv.Mat(),
    rot = new cv.Mat();
  const mats = [objects, pixels, K, dist, rv, tv, inliers, rot];
  try {
    let used = pairs;
    if (!guess) {
      if (
        !cv.solvePnPRansac(
          objects,
          pixels,
          K,
          dist,
          rv,
          tv,
          false,
          350,
          2.5,
          0.999,
          inliers,
          cv.SOLVEPNP_EPNP,
        ) ||
        inliers.rows < 12
      )
        return null;
      used = Array.from(inliers.data32S, (i) => pairs[i]);
    } else {
      const r = cv.matFromArray(3, 3, cv.CV_64F, tr(guess.R));
      mats.push(r);
      cv.Rodrigues(r, rv);
      tv.create(3, 1, cv.CV_64F);
      tv.data64F.set(scale(mv(tr(guess.R), guess.C), -1));
    }
    const obj = make(
        used.length,
        cv.CV_64FC3,
        used.flatMap((p) => p.X),
      ),
      pix = make(
        used.length,
        cv.CV_64FC2,
        used.flatMap((p) => scale(p.xy, f)),
      );
    mats.push(obj, pix);
    if (!cv.solvePnP(obj, pix, K, dist, rv, tv, true, cv.SOLVEPNP_ITERATIVE)) return null;
    cv.Rodrigues(rv, rot);
    const R = tr(Array.from(rot.data64F));
    return { R, C: scale(mv(R, Array.from(tv.data64F)), -1) };
  } finally {
    release(mats);
  }
}
function poseError(p, X, xy) {
  const q = project(p, X);
  return q[2] > 0 ? Math.hypot(q[0] - xy[0], q[1] - xy[1]) : Infinity;
}
function fixedRotation(R, pairs, f) {
  const b = [0, 0, 0],
    A = Array(9).fill(0);
  for (const { xy, X } of pairs) {
    const ray = unit(mv(R, [...xy, 1]));
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++) {
        const h = identity[3 * i + j] - ray[i] * ray[j];
        A[3 * i + j] += h;
        b[i] += h * X[j];
      }
  }
  const C = inverse3(A, b);
  if (!C) return null;
  const p = { R, C };
  return median(pairs.map(({ xy, X }) => poseError(p, X, xy) * f)) < 2 ? p : null;
}
function sensorTranslation(R, pairs, f) {
  if (pairs.length < 12) return null;
  let best = [];
  for (let i = 0; i < 120; i++) {
    const a = pairs[(37 * i + 3) % pairs.length],
      b = pairs[(i * i + 19) % pairs.length],
      pose = fixedRotation(R, [a, b], f);
    if (!pose) continue;
    const inliers = pairs.filter((p) => poseError(pose, p.X, p.xy) * f < 2.5);
    if (inliers.length > best.length) best = inliers;
  }
  return best.length >= Math.max(12, 0.45 * pairs.length) ? fixedRotation(R, best, f) : null;
}
function* startingPairs(n, exhaustiveFirst, progress) {
  const tried = new Set();
  for (let i = 0; i < n - 1; i += exhaustiveFirst ? 1 : 3) {
    const steps = new Set([Math.min(12, n - i - 1), 6, 3, 1]);
    if (exhaustiveFirst) for (let gap = n - i - 1; gap > 0; gap--) steps.add(gap);
    for (const step of steps) {
      const j = i + step;
      if (j >= n) continue;
      tried.add(i * n + j);
      yield [i, j];
    }
  }
  if (tried.size === n * (n - 1) / 2) return;
  progress('Checking remaining frame pairs for camera motion');
  // A short interval may be the only part with both parallax and overlapping background.
  for (let gap = 1; gap < n; gap++)
    for (let j = gap; j < n; j++) {
      const i = j - gap;
      if (!tried.has(i * n + j)) yield [i, j];
    }
}
export class Tracker {
  constructor(cv, w, h, fov = 50) {
    this.cv = cv;
    this.w = w;
    this.h = h;
    this.f = w / 2 / Math.tan((fov * Math.PI) / 360);
    this.orb = new cv.ORB();
    this.orb.setMaxFeatures(3400);
    this.orb.setFastThreshold(10);
    this.matcher = new cv.BFMatcher(cv.NORM_HAMMING, false);
    this.frames = [];
    this.points = [];
    this.cache = new Map();
  }
  add(image, mask, id, orientation) {
    const { pixels, desc, gray } = features(this.cv, image, mask, this.orb);
    const frame = {
      id,
      pixels,
      desc,
      gray,
      xy: pixels.map(([x, y]) => [(x - this.w / 2) / this.f, (y - this.h / 2) / this.f]),
      ids: new Map(),
      orientation,
    };
    this.frames.push(frame);
  }
  matches(i, j) {
    if (i > j) return this.matches(j, i).map(([a, b, d]) => [b, a, d]);
    const key = i + ',' + j;
    if (!this.cache.has(key))
      this.cache.set(key, match(this.cv, this.matcher, this.frames[i].desc, this.frames[j].desc));
    return this.cache.get(key);
  }
  connect(i, j, matches) {
    const a = this.frames[i],
      b = this.frames[j];
    for (const [u, v] of matches) {
      const id = a.ids.get(u),
        other = b.ids.get(v);
      if (id !== undefined && other !== undefined) {
        if (id === other) continue;
        const p = this.points[id],
          q = this.points[other];
        if ([...q.obs].some(([v, k]) => p.obs.has(v) && p.obs.get(v) !== k)) continue;
        const combined = new Map([...p.obs, ...q.obs]),
          views = Array.from(combined, ([v, k]) => [this.frames[v].pose, this.frames[v].xy[k]]),
          X = triangulate(views);
        if (X && views.every(([p, xy]) => poseError(p, X, xy) * this.f < 2.5)) {
          p.X = X;
          p.obs = combined;
          for (const [v, k] of q.obs) this.frames[v].ids.set(k, id);
          q.obs.clear();
        }
        continue;
      }
      if (id !== undefined || other !== undefined) {
        const k = id ?? other,
          p = this.points[k],
          view = id !== undefined ? b : a,
          idx = id !== undefined ? v : u,
          vid = id !== undefined ? j : i;
        if (!p.obs.has(vid) && poseError(view.pose, p.X, view.xy[idx]) * this.f < 2.5) {
          p.obs.set(vid, idx);
          view.ids.set(idx, k);
        }
        continue;
      }
      const d = unit(mv(a.pose.R, [...a.xy[u], 1])),
        e = unit(mv(b.pose.R, [...b.xy[v], 1]));
      if (dot(d, e) > 0.99992) continue;
      const X = triangulate([
        [a.pose, a.xy[u]],
        [b.pose, b.xy[v]],
      ]);
      if (!X || Math.max(poseError(a.pose, X, a.xy[u]), poseError(b.pose, X, b.xy[v])) * this.f > 2) continue;
      const k = this.points.length;
      this.points.push({
        X,
        obs: new Map([
          [i, u],
          [j, v],
        ]),
      });
      a.ids.set(u, k);
      b.ids.set(v, k);
    }
  }
  refine(indices, passes) {
    const points = new Set(indices.flatMap((i) => [...this.frames[i].ids.values()]));
    for (let n = 0; n < passes; n++) {
      for (const id of points) {
        const p = this.points[id],
          obs = Array.from(p.obs, ([i, k]) => [this.frames[i].pose, this.frames[i].xy[k]]);
        const inliers = obs.filter(([pose, xy]) => poseError(pose, p.X, xy) * this.f < 4);
        if (inliers.length < 2) continue;
        const X = triangulate(inliers);
        if (X && inliers.every(([pose, xy]) => poseError(pose, X, xy) * this.f < 5)) p.X = X;
      }
      for (const i of indices) {
        if (i === this.anchor) continue;
        const v = this.frames[i],
          pairs = Array.from(v.ids, ([k, id]) => ({ xy: v.xy[k], X: this.points[id].X })).filter(
            (p) => poseError(v.pose, p.X, p.xy) * this.f < 3,
          );
        if (pairs.length < 12) continue;
        const p = v.imu ? fixedRotation(v.pose.R, pairs, this.f) : pnp(this.cv, pairs, this.f, v.pose);
        if (p) v.pose = p;
      }
    }
  }
  refineMeasurements() {
    // Follow the same patch centre across each landmark track. ORB may choose a slightly different
    // corner at a different pyramid level. Keep descriptor coordinates for flow outliers.
    const cv = this.cv,
      groups = new Map();
    for (const point of this.points) {
      if (point.obs.size < 3) continue;
      const obs = [...point.obs].sort((a, b) => a[0] - b[0]),
        [i, k] = obs[Math.floor(obs.length / 2)];
      for (const [j, l] of obs) {
        if (j === i) continue;
        const key = i + ',' + j;
        if (!groups.has(key)) groups.set(key, { i, j, pairs: [] });
        groups.get(key).pairs.push([k, l]);
      }
    }
    for (const { i, j, pairs } of groups.values()) {
      const a = this.frames[i],
        b = this.frames[j],
        coords = (frame, which) =>
          cv.matFromArray(
            pairs.length,
            1,
            cv.CV_32FC2,
            pairs.flatMap((p) => frame.pixels[p[which]]),
          );
      const first = coords(a, 0),
        next = coords(b, 1),
        back = first.clone(),
        status = new cv.Mat(),
        reverse = new cv.Mat(),
        err = new cv.Mat(),
        win = new cv.Size(15, 15),
        term = new cv.TermCriteria(3, 18, 0.015);
      try {
        cv.calcOpticalFlowPyrLK(a.gray, b.gray, first, next, status, err, win, 1, term, 4);
        cv.calcOpticalFlowPyrLK(b.gray, a.gray, next, back, reverse, err, win, 1, term, 4);
        pairs.forEach(([k, l], v) => {
          const x = next.data32F[2 * v],
            y = next.data32F[2 * v + 1],
            p = b.pixels[l];
          if (
            status.data[v] &&
            reverse.data[v] &&
            Math.hypot(
              back.data32F[2 * v] - first.data32F[2 * v],
              back.data32F[2 * v + 1] - first.data32F[2 * v + 1],
            ) < 0.6 &&
            Math.hypot(x - p[0], y - p[1]) < 3
          ) {
            b.pixels[l] = [x, y];
            b.xy[l] = [(x - this.w / 2) / this.f, (y - this.h / 2) / this.f];
          }
        });
      } finally {
        release([first, next, back, status, reverse, err]);
      }
    }
  }
  async solve(progress = () => {}, acceptSeed, exhaustiveFirst = false) {
    const frames = this.frames,
      n = frames.length;
    let seed;
    // Start with a separated pair and advance through the clip if its opening is static or blurred.
    for (const [i, j] of startingPairs(n, exhaustiveFirst, progress)) {
      const matches = this.matches(i, j),
        p = seedPose(
          this.cv,
          matches.map(([a, b]) => [frames[i].xy[a], frames[j].xy[b]]),
          this.f,
        );
      if (p) {
        let accepted = true;
        if (acceptSeed) {
          const anchor = { R: identity, C: [0, 0, 0] };
          const observations = p.valid.map((k) => {
            const [u, v] = matches[k],
              first = frames[i],
              second = frames[j],
              X = triangulate([
                [anchor, first.xy[u]],
                [p.p, second.xy[v]],
              ]);
            return [
              first.pixels[u][0] / this.w,
              first.pixels[u][1] / this.h,
              1 / X[2],
              second.pixels[v][0] / this.w,
              second.pixels[v][1] / this.h,
              1 / project(p.p, X)[2],
            ];
          });
          accepted = await acceptSeed(i, j, observations);
        }
        if (accepted) {
          seed = [i, j, p, matches];
          break;
        }
      }
      await new Promise((r) => setTimeout(r, 0));
    }
    if (!seed) throw new NoBaselineError('No triangulable pair. Move sideways past static details and try again.');
    const [a, b, p, matches] = seed;
    this.anchor = a;
    frames[a].pose = { R: identity, C: [0, 0, 0] };
    frames[b].pose = p.p;
    this.connect(
      a,
      b,
      p.valid.map((i) => matches[i]),
    );
    if (frames[a].orientation && frames[b].orientation) {
      const R = mm(tr(frames[a].orientation), frames[b].orientation),
        pairs = Array.from(frames[b].ids, ([k, id]) => ({ X: this.points[id].X, xy: frames[b].xy[k] }));
      const sensor = sensorTranslation(R, pairs, this.f);
      if (sensor) {
        frames[b].pose = sensor;
        frames[b].imu = true;
      }
    }
    const order = [a, b];
    let added = true;
    while (added) {
      added = false;
      for (let i = 0; i < n; i++) {
        const v = frames[i];
        if (v.pose) continue;
        const neighbours = [...order].sort((a, b) => Math.abs(i - a) - Math.abs(i - b)).slice(0, 6),
          pairs = [],
          keys = new Set(),
          points = new Set();
        const links = neighbours.map((j) => [j, this.matches(j, i)]);
        for (const [j, m] of links)
          for (const [k, u] of m) {
            const id = frames[j].ids.get(k);
            if (id === undefined || points.has(id) || keys.has(u)) continue;
            points.add(id);
            keys.add(u);
            pairs.push({ X: this.points[id].X, xy: v.xy[u] });
          }
        const relative =
          frames[a].orientation && v.orientation && mm(tr(frames[a].orientation), v.orientation);
        const sensor = relative && sensorTranslation(relative, pairs, this.f);
        v.pose = sensor || pnp(this.cv, pairs, this.f);
        if (!v.pose) continue;
        v.imu = !!sensor;
        for (const [j, m] of links) this.connect(j, i, m);
        order.push(i);
        this.refine(order.slice(-5), 2);
        added = true;
        progress(`Registered ${order.length} / ${n} keyframes`);
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    for (const i of order) {
      for (const step of [5, 9, 14, 20]) {
        const j = i + step;
        if (frames[j]?.pose) this.connect(i, j, this.matches(i, j));
      }
      await new Promise((r) => setTimeout(r, 0));
    }
    this.refineMeasurements();
    this.refine(order, 2);
    progress('Refining camera intrinsics and poses');
    await bundle(this, order);
    // Freeze the first robust solution while rejecting individual descriptor/flow outliers.
    // A long track with one bad match can still constrain the shared focal length after pruning.
    for (const p of this.points) {
      const obs = [...p.obs];
      if (obs.length < 3) continue;
      const views = obs.map(([i, k]) => [frames[i].pose, frames[i].xy[k]]);
      const X = triangulate(views);
      if (!X) continue;
      p.X = X;
      const errors = views.map(([pose, xy]) => poseError(pose, X, xy) * this.f),
        limit = Math.max(0.85, 2.5 * median(errors));
      for (const [j, [i, k]] of obs.entries())
        if (errors[j] > limit) {
          p.obs.delete(i);
          frames[i].ids.delete(k);
        }
    }
    this.refine(order, 2);
    await bundle(this, order);
    for (const p of this.points) {
      const X = triangulate(Array.from(p.obs, ([i, k]) => [frames[i].pose, frames[i].xy[k]]));
      if (X) p.X = X;
    }
    return frames.map((v) =>
      v.pose
        ? {
            id: v.id,
            fov: (2 * Math.atan(this.w / (2 * this.f)) * 180) / Math.PI,
            ...v.pose,
            imu: !!v.imu,
            landmarks: Array.from(v.ids, ([k, id]) => {
              const q = project(v.pose, this.points[id].X);
              return [
                v.pixels[k][0] / this.w,
                v.pixels[k][1] / this.h,
                q[2],
                poseError(v.pose, this.points[id].X, v.xy[k]) * this.f,
              ];
            }).filter((p) => p[2] > 0 && p[3] < 3),
          }
        : null,
    );
  }
  close() {
    release([this.orb, this.matcher, ...this.frames.flatMap((v) => [v.desc, v.gray])]);
  }
}
