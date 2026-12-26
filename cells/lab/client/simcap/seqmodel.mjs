// SIMCAP learned single-sensor estimator: the sequence benchmark's causal GRU (2026-12-16 sequence-benchmark note),
// run in plain JS. Input per 25 Hz step: raw magnetometer µT, gyro °/s, accelerometer m/s², rail flag — no rig, Earth
// field or attitude. Output: five finger flexions with a standard deviation each (the model's stated uncertainty),
// 19 joint angles (°) and five fingertips (mm, palm frame). Weights: static/simcap/2026-12-16-seqbench-gru.json,
// exported by devtools/simcap-seqbench-export.py; parity with PyTorch: devtools/simcap-seqmodel.test.mjs.
import {limitPose} from './pose.mjs';

/** half-precision numbers (2026-12-24: the 384-unit models, which are over the 6 MB a response may be at full precision) */
const halves = (u16) => Float32Array.from(u16, (h) => { const e = h >> 10 & 31, m = h & 1023, s = h >> 15 ? -1 : 1; return e ? s * (1 + m / 1024) * 2 ** (e - 15) : s * m * 2 ** -24; });
const decode = (b64, type) => {
  const bin = typeof atob === 'function' ? atob(b64) : Buffer.from(b64, 'base64').toString('binary');
  const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return type === 'f16' ? halves(new Uint16Array(u8.buffer)) : new Float32Array(u8.buffer);
};
// erf (Abramowitz & Stegun 7.1.26 is too coarse for parity; this is W. J. Cody's rational form to ~1e-7 relative)
function erf(x) {
  const t = 1 / (1 + .5 * Math.abs(x));
  const y = 1 - t * Math.exp(-x * x - 1.26551223 + t * (1.00002368 + t * (.37409196 + t * (.09678418 + t * (-.18628806 + t * (.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-.82215223 + t * .17087277)))))))));
  return x >= 0 ? y : -y;
}
const gelu = (v) => .5 * v * (1 + erf(v / Math.SQRT2));
const sig = (v) => 1 / (1 + Math.exp(-v));

/** y = W x + b for W [out, in] row-major */
function linear(W, b, x, out, nin) {
  const y = new Float32Array(out);
  for (let o = 0; o < out; o++) { let s = b[o]; const r = o * nin; for (let i = 0; i < nin; i++) s += W[r + i] * x[i]; y[o] = s; }
  return y;
}

/** the network's 44 numbers as a hand. Separate so a test can send perfect predictions through it (simcap-seqmodel.test.mjs) */
export function readOutput(o, os) {
  const lv = Array.from(o.slice(5, 10), (v) => Math.max(-9, Math.min(3, v)));
  return {
    raw: o, logvar: lv,
    flexion: Array.from(o.slice(0, 5)), sd: lv.map((v) => Math.exp(v / 2)),
    joints: limitPose(Array.from(o.slice(10, 29), (v, i) => v * os.jointStd[i] + os.jointMean[i])),
    tipsMm: Array.from(o.slice(29, 44), (v, i) => v * os.tipStd[i] + os.tipMean[i]),
  };
}

/** a model from the exported asset (parsed JSON) */
export function loadSeqModel(asset) {
  const T = Object.fromEntries(Object.entries(asset.tensors).map(([k, v]) => [k, decode(v.data, v.type)]));
  const H = asset.architecture.gru.hidden, L = asset.architecture.gru.layers, sc = asset.inputScale, os = asset.outputScale;
  const NIN = asset.architecture.nin;                       // more than 10: a model told the exact set-up, already scaled
  const layer = (l, nin) => ({Wi: T[`gru.weight_ih_l${l}`], Wh: T[`gru.weight_hh_l${l}`], bi: T[`gru.bias_ih_l${l}`], bh: T[`gru.bias_hh_l${l}`], nin});
  const gru = Array.from({length: L}, (_, l) => layer(l, l ? H : 128));
  /** fresh recurrent state */
  const init = () => gru.map(() => new Float32Array(H));
  /** one step: raw inputs [mx,my,mz, gx,gy,gz, ax,ay,az, rail] and the state (updated in place) */
  function step(raw, h) {
    const x = Float32Array.from([raw[0] / sc.mag, raw[1] / sc.mag, raw[2] / sc.mag, raw[3] / sc.gyro, raw[4] / sc.gyro, raw[5] / sc.gyro, raw[6] / sc.accel, raw[7] / sc.accel, raw[8] / sc.accel, ...raw.slice(9, NIN)]);
    let a = linear(T['inp.0.weight'], T['inp.0.bias'], x, 128, NIN).map(gelu);
    a = linear(T['inp.2.weight'], T['inp.2.bias'], a, 128, 128).map(gelu);
    gru.forEach((g, l) => {
      const gi = linear(g.Wi, g.bi, a, 3 * H, g.nin), gh = linear(g.Wh, g.bh, h[l], 3 * H, H), hn = new Float32Array(H);
      for (let j = 0; j < H; j++) {
        const r = sig(gi[j] + gh[j]), z = sig(gi[H + j] + gh[H + j]), n = Math.tanh(gi[2 * H + j] + r * gh[2 * H + j]);
        hn[j] = (1 - z) * n + z * h[l][j];
      }
      h[l] = hn; a = hn;
    });
    const o = linear(T['head.2.weight'], T['head.2.bias'], linear(T['head.0.weight'], T['head.0.bias'], a, 192, H).map(gelu), 44, 192);
    return readOutput(o, os);
  }
  /** a whole stream: per-step outputs; `every` > 1 feeds every n-th input (a 50 Hz stream to this 25 Hz model) and
   *  holds each output for the skipped steps */
  function run(stream, {every = 1} = {}) {
    const h = init(), out = []; let last = null;
    stream.forEach((raw, k) => { if (k % every === 0) last = step(raw, h); out.push(last); });
    return out;
  }
  return {nin: NIN, hz: asset.hz, sha256: asset.sha256, init, step, run};
}
