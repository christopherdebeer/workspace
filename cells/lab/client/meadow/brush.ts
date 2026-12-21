/**
 * The meadow's memory of being touched: a field over the ground of how far the plants there are bent (a lean, in
 * radians, x and y) and how fast that lean is changing. A finger brushing through pushes the plants aside to its rim,
 * and drags them a little after it; let go, they spring back, overshooting a little, each patch passing some of its
 * motion to its neighbours (plants touching plants), so a disturbance spreads and a wake lingers behind the finger.
 * Brushed again and again, they stay flattened a while (a slow memory of the lean, its rest), then lift, the flatter the
 * more slowly.
 *
 * A grid of cells over a square of ground around the camera; when the camera wanders, the grid moves with it by whole
 * cells (the plants' state goes with the ground). Pure (no DOM, no GL): main.ts steps it, render.ts uploads it.
 *
 * The plants read it in the shaders (shaders.ts touched): each plant at its root, leaning by it about its root, softer
 * plants more, and the softest a little behind it (so a heavy head swings after its stem). Right under the finger the
 * shaders push each plant away from it themselves, from its own root (sharper than the grid).
 */

/** cells across the grid, and the size of one (metres): 160 × 1.8 cm ≈ 2.9 m, more than the most ground in view. (Finer
 *  than a finger, but not by much: the parting right under the finger is the shaders' own, plant by plant, from where
 *  the finger is; this keeps what it leaves behind.) */
export const FIELD_N = 160, FIELD_CELL = .018;

/** the spring of a patch of plants (rad/s), its damping (a fraction of critical), how strongly a patch pulls on its
 *  neighbours, how fast a flattened patch lifts (1/s), how fast brushing flattens it (1/s), the most a plant leans */
const OMEGA = 2 * Math.PI * .32, ZETA = .45, COUPLE = (OMEGA * .7) ** 2, LIFT = 1 / 4, SET = 2.5, MAX_LEAN = 1.25;
/** how strongly a moving patch drags its neighbours along (1/s): motion spreads, but a gap at rest is not pulled shut */
const DRAG = 5;

export interface Stroke {
  /** where the finger was and is (metres, at the plants' mid-height) */
  from: [number, number]; to: [number, number];
  /** its reach (metres): about a finger's width on the screen */
  radius: number;
  /** how hard (1 a finger, less for a mouse passing over) */
  strength: number;
}

export function createField() {
  const N = FIELD_N, C = FIELD_CELL, n = N * N;
  // lean, its rate, its rest (where it springs back to: 0, or a flattening that lifts slowly)
  let dx = new Float32Array(n), dy = new Float32Array(n), vx = new Float32Array(n), vy = new Float32Array(n);
  let rx = new Float32Array(n), ry = new Float32Array(n);
  const ax = new Float32Array(n), ay = new Float32Array(n);
  /** the grid's corner, in whole cells of the world */
  let oi = -N / 2, oj = -N / 2;
  /** whether anything is moving (when nothing is, stepping and uploading are skipped) */
  let awake = false, energy = 0;
  /** the cells that are moving (a box, inclusive; empty when bi0 > bi1): only those are stepped */
  let bi0 = N, bi1 = -1, bj0 = N, bj1 = -1;
  const upload = new Float32Array(n * 4);

  /** keeps the grid centred near (x, y), moving its contents by whole cells */
  function follow(x: number, y: number) {
    const ci = Math.round(x / C) - N / 2, cj = Math.round(y / C) - N / 2;
    const si = ci - oi, sj = cj - oj;
    if (Math.abs(si) < N / 8 && Math.abs(sj) < N / 8) return;
    const shift = (a: Float32Array) => {
      const b = new Float32Array(n);
      for (let j = 0; j < N; j++) { const sj2 = j + sj; if (sj2 < 0 || sj2 >= N) continue;
        for (let i = 0; i < N; i++) { const si2 = i + si; if (si2 >= 0 && si2 < N) b[j * N + i] = a[sj2 * N + si2]; } }
      return b;
    };
    dx = shift(dx); dy = shift(dy); vx = shift(vx); vy = shift(vy); rx = shift(rx); ry = shift(ry);
    oi = ci; oj = cj;
    if (bi0 <= bi1) { bi0 = Math.max(0, bi0 - si); bi1 = Math.min(N - 1, bi1 - si); bj0 = Math.max(0, bj0 - sj); bj1 = Math.min(N - 1, bj1 - sj); }
  }

  /** a finger's pass over the plants this step: those within its reach are pushed out to its rim (from the nearest
   *  point of its path), and dragged a little after it; held there, they settle a little flattened */
  function brush(s: Stroke, dt: number) {
    const [x0, y0] = s.from, [x1, y1] = s.to, R = s.radius;
    const sx = x1 - x0, sy = y1 - y0, L2 = sx * sx + sy * sy, L = Math.sqrt(L2);
    const speed = L / Math.max(dt, 1e-3), drag = Math.min(1.2, speed / .35) * .55;
    const i0 = Math.max(0, Math.floor((Math.min(x0, x1) - R) / C) - oi), i1 = Math.min(N - 1, Math.ceil((Math.max(x0, x1) + R) / C) - oi);
    const j0 = Math.max(0, Math.floor((Math.min(y0, y1) - R) / C) - oj), j1 = Math.min(N - 1, Math.ceil((Math.max(y0, y1) + R) / C) - oj);
    const k = 1 - Math.exp(-dt * 26 * s.strength), set = 1 - Math.exp(-dt * SET * s.strength);
    if (i0 <= i1 && j0 <= j1) { bi0 = Math.min(bi0, i0); bi1 = Math.max(bi1, i1); bj0 = Math.min(bj0, j0); bj1 = Math.max(bj1, j1); }
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const cx = (i + oi + .5) * C, cy = (j + oj + .5) * C;
      const t = L2 > 0 ? Math.max(0, Math.min(1, ((cx - x0) * sx + (cy - y0) * sy) / L2)) : 0;
      const qx = cx - (x0 + sx * t), qy = cy - (y0 + sy * t), d = Math.hypot(qx, qy);
      if (d >= R) continue;
      const f = 1 - d / R, c = j * N + i;
      // (away from the path, the more the nearer; a plant right on it is pushed the way the finger goes)
      const ox = d > 1e-5 ? qx / d : (L > 0 ? sx / L : 0), oy = d > 1e-5 ? qy / d : (L > 0 ? sy / L : 0);
      const part = MAX_LEAN * .7 * Math.sqrt(f) * s.strength;
      const tx = ox * part + (L > 0 ? sx / L : 0) * drag * f * s.strength, ty = oy * part + (L > 0 ? sy / L : 0) * drag * f * s.strength;
      // pull the lean toward the push, and its rate with it (so it lets go with the motion it had)
      const ex = (tx - dx[c]) * k * f, ey = (ty - dy[c]) * k * f;
      dx[c] += ex; dy[c] += ey; vx[c] += ex / Math.max(dt, 1e-3) * .35; vy[c] += ey / Math.max(dt, 1e-3) * .35;
      // brushed again and again, it stays flattened a while
      rx[c] += (dx[c] * .7 - rx[c]) * set * f; ry[c] += (dy[c] * .7 - ry[c]) * set * f;
    }
    awake = true;
  }

  /** moves the plants on by dt (seconds): each springs toward its rest, damped, pulled by its neighbours */
  function step(dt: number) {
    if (!awake) return false;
    const h = Math.min(dt, 1 / 20), sub = h > 1 / 50 ? 2 : 1, hs = h / sub, lift = Math.exp(-h * LIFT);
    let e = 0;
    for (let s = 0; s < sub; s++) {
      // (what moves reaches a cell further each step: the box grows by one, and shrinks to what is still moving)
      bi0 = Math.max(0, bi0 - 1); bi1 = Math.min(N - 1, bi1 + 1); bj0 = Math.max(0, bj0 - 1); bj1 = Math.min(N - 1, bj1 + 1);
      for (let j = bj0; j <= bj1; j++) for (let i = bi0; i <= bi1; i++) {
        const c = j * N + i;
        const l = i > 0 ? c - 1 : c, r = i < N - 1 ? c + 1 : c, d = j > 0 ? c - N : c, u = j < N - 1 ? c + N : c;
        const lapx = (dx[l] + dx[r] + dx[d] + dx[u]) * .25 - dx[c], lapy = (dy[l] + dy[r] + dy[d] + dy[u]) * .25 - dy[c];
        const lvx = (vx[l] + vx[r] + vx[d] + vx[u]) * .25 - vx[c], lvy = (vy[l] + vy[r] + vy[d] + vy[u]) * .25 - vy[c];
        ax[c] = -OMEGA * OMEGA * (dx[c] - rx[c]) - 2 * ZETA * OMEGA * vx[c] + COUPLE * lapx + DRAG * lvx;
        ay[c] = -OMEGA * OMEGA * (dy[c] - ry[c]) - 2 * ZETA * OMEGA * vy[c] + COUPLE * lapy + DRAG * lvy;
      }
      e = 0; let ni0 = N, ni1 = -1, nj0 = N, nj1 = -1;
      for (let j = bj0; j <= bj1; j++) for (let i = bi0; i <= bi1; i++) {
        const c = j * N + i;
        vx[c] += ax[c] * hs; vy[c] += ay[c] * hs;
        dx[c] = Math.max(-MAX_LEAN, Math.min(MAX_LEAN, dx[c] + vx[c] * hs)); dy[c] = Math.max(-MAX_LEAN, Math.min(MAX_LEAN, dy[c] + vy[c] * hs));
        const q = dx[c] * dx[c] + dy[c] * dy[c] + (vx[c] * vx[c] + vy[c] * vy[c]) * .02;
        e += q;
        if (q + rx[c] * rx[c] + ry[c] * ry[c] > 1e-8) { if (i < ni0) ni0 = i; if (i > ni1) ni1 = i; if (j < nj0) nj0 = j; if (j > nj1) nj1 = j; }
      }
      bi0 = ni0; bi1 = ni1; bj0 = nj0; bj1 = nj1;
      if (bi0 > bi1) break;
    }
    energy = e;
    // (a flattening lifts, the more slowly the flatter: trodden grass takes its time)
    for (let j = bj0; j <= bj1; j++) for (let i = bi0; i <= bi1; i++) { const c = j * N + i; const k = Math.pow(lift, 1 / (1 + 5 * Math.hypot(rx[c], ry[c]))); rx[c] *= k; ry[c] *= k; }
    // (all still again: put it to sleep, at exactly rest)
    if (energy < 3e-5) { dx.fill(0); dy.fill(0); vx.fill(0); vy.fill(0); rx.fill(0); ry.fill(0); awake = false; energy = 0; bi0 = bj0 = N; bi1 = bj1 = -1; }
    return true;
  }

  return {
    follow, brush, step,
    /** the field as RGBA (lean x, lean y, rate x, rate y), row by row from the grid's corner, for a texture */
    texels() { for (let c = 0; c < n; c++) { const o = c * 4; upload[o] = dx[c]; upload[o + 1] = dy[c]; upload[o + 2] = vx[c]; upload[o + 3] = vy[c]; } return upload; },
    /** the ground the grid covers: its corner (metres) and its size */
    get origin(): [number, number] { return [oi * C, oj * C]; },
    size: N * C,
    get awake() { return awake; },
    get energy() { return energy; },
    /** the lean at a point (for tests) */
    leanAt(x: number, y: number): [number, number] {
      const i = Math.floor(x / C) - oi, j = Math.floor(y / C) - oj;
      if (i < 0 || j < 0 || i >= N || j >= N) return [0, 0];
      return [dx[j * N + i], dy[j * N + i]];
    },
  };
}
export type Field = ReturnType<typeof createField>;
