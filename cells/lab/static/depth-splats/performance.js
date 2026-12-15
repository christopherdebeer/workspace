// Project the current segment into several earlier cameras. Multiple fragments
// may inherit one ID. Regions without convincing support stay generic unless
// large enough to establish a new tentative track.
export function associatePeople(o, history, person, allocate) {
  const { w, h, m } = o,
    seen = new Uint8Array(m.length),
    groups = [];
  for (let i = 0; i < m.length; i++) {
    if (seen[i] || m[i] !== person || !o.actorZ[i]) continue;
    const stack = [i],
      g = [];
    seen[i] = 1;
    while (stack.length) {
      const j = stack.pop();
      g.push(j);
      for (const k of [j - w, j + w, j % w ? j - 1 : -1, j % w < w - 1 ? j + 1 : -1]) {
        // (and, where the frame has object masks, within one person's mask: touching people stay apart)
        if (k >= 0 && k < m.length && !seen[k] && m[k] === person && o.actorZ[k] && (!o.objects || o.objects[k] === o.objects[j])) {
          seen[k] = 1;
          stack.push(k);
        }
      }
    }
    if (g.length >= 12) groups.push(g);
  }
  const prior = Array.isArray(history) ? history : history ? [history] : [],
    used = new Set(),
    f = w / (2 * Math.tan((o.pose.f * Math.PI) / 360));
  const mv = (R, v) => R.map((row) => row[0] * v[0] + row[1] * v[1] + row[2] * v[2]);
  const refs = prior
    .slice(-5)
    .reverse()
    .map((b) => ({
      b,
      R: b.pose.R[0].map((_, i) => b.pose.R.map((r) => r[i])),
      f: b.w / (2 * Math.tan((b.pose.f * Math.PI) / 360)),
    }));
  for (const g of groups.sort((a, b) => b.length - a.length)) {
    const votes = new Map();
    for (let j = 0; j < g.length; j += 2) {
      const i = g[j],
        z = o.actorZ[i] * o.pose.s,
        P = mv(o.pose.R, [
          (((i % w) + 0.5 - w / 2) * z) / f,
          ((Math.floor(i / w) + 0.5 - h / 2) * z) / f,
          z,
        ]).map((x, k) => x + o.pose.t[k]);
      for (let r = 0; r < refs.length; r++) {
        const { b, R, f: bf } = refs[r],
          q = mv(
            R,
            P.map((x, k) => x - b.pose.t[k]),
          );
        if (q[2] <= 0) continue;
        const x = Math.floor(b.w / 2 + (bf * q[0]) / q[2]),
          y = Math.floor(b.h / 2 + (bf * q[1]) / q[2]);
        let hit = 0;
        for (const [dx, dy] of [
          [0, 0],
          [-3, 0],
          [3, 0],
          [0, -3],
          [0, 3],
        ]) {
          if (x + dx < 0 || x + dx >= b.w || y + dy < 0 || y + dy >= b.h) continue;
          const t = (y + dy) * b.w + x + dx,
            k = b.m[t];
          if (b.personIds.includes(k) && Math.abs((b.actorZ[t] * b.pose.s) / q[2] - 1) < 0.32) {
            hit = k;
            break;
          }
        }
        if (hit) {
          votes.set(hit, (votes.get(hit) || 0) + 1 / (1 + r * 0.2));
          break;
        }
      }
    }
    const [candidate, n] = [...votes].sort((a, b) => b[1] - a[1])[0] || [0, 0];
    const k =
      n > g.length * 0.09 ? candidate : g.length >= Math.max(32, m.length * 0.006) ? allocate() : person;
    if (k !== person) used.add(k);
    for (const j of g) m[j] = k;
  }
  o.personIds = [...used];
}

// Sample playback independently of inference. Each successful solve replaces
// only this run's preview. Never join coordinates from independent solves.
export async function followVideo(video, solve, stopped, report, preview) {
  const frames = [],
    loop = video.loop,
    oldMute = video.muted,
    thumb = document.createElement('canvas');
  thumb.width = 64;
  thumb.height = 36;
  const x = thumb.getContext('2d', { willReadFrequently: true });
  let last = null,
    lastT = -Infinity,
    finished = false,
    error = null,
    latest = null,
    attempted = 0;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  function sample(t) {
    x.drawImage(video, 0, 0, 64, 36);
    const pixels = x.getImageData(0, 0, 64, 36).data;
    // play() can resolve before drawImage paints the first decoded picture.
    // Retry at the next poll, including when the actual scene starts on black.
    if (!last && !pixels.some((value, i) => i % 4 === 3 && value)) return;
    lastT = t;
    if (preview) preview.getContext('2d').drawImage(video, 0, 0, preview.width, preview.height);
    let delta = 0;
    if (last)
      for (let j = 0; j < pixels.length; j += 4) delta += Math.abs(pixels[j + 1] - last[j + 1]);
    if (!last || delta / 2304 > 1.4) {
      const im = document.createElement('canvas'),
        s = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight));
      im.width = Math.round(video.videoWidth * s);
      im.height = Math.round(video.videoHeight * s);
      im.getContext('2d').drawImage(video, 0, 0, im.width, im.height);
      frames.push({ id: t, t, im });
      last = pixels;
    }
  }
  video.loop = false;
  video.muted = true;
  try {
    if (video.ended) video.currentTime = 0;
    await video.play();
    const collect = (async () => {
      try {
        while (!finished && !stopped() && !video.ended && frames.length < 40) {
          if (video.error) throw Error('Video decoding failed');
          const t = video.currentTime;
          if (video.readyState >= 2 && t - lastT >= 0.24) sample(t);
          if (video.paused) break;
          await sleep(36);
        }
      } catch (e) {
        error = e;
      } finally {
        finished = true;
        video.pause();
      }
    })();
    let next = 5,
      lastError;
    while (!finished || attempted < frames.length) {
      if (frames.length < next && !finished) {
        await sleep(90);
        continue;
      }
      if (frames.length < 2) break;
      const batch = frames.slice();
      attempted = batch.length;
      next = attempted + Math.max(5, Math.floor(attempted / 2));
      try {
        latest = await solve(batch, (s) => report(frames.length + ' sampled · ' + s));
      } catch (e) {
        lastError = e;
        report('Waiting for more camera movement · ' + e.message);
      }
    }
    await collect;
    if (error) throw error;
    if (!latest) throw lastError || Error('Too few different frames. Move sideways or try Build set.');
    if (latest.frames < frames.length) latest.warning = 'Kept the last reliable solve. ' + lastError?.message;
    return latest;
  } finally {
    finished = true;
    video.pause();
    video.loop = loop;
    video.muted = oldMute;
  }
}
