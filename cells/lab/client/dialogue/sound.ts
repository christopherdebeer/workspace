/**
 * The carriage's sound, made in the browser from the film's own clock: nothing recorded, nothing licensed, and all
 * of it following the train (world.ts: `travelled`, `speedAt`). The captions name these sounds; here they are heard.
 *
 * - the rumble: brown noise through a low-pass that opens with speed, louder with speed;
 * - the rail joints: every 18.3 m of track (a jointed rail's length), the two wheelsets of one bogie and then the
 *   next, 2.5 m and 16 m behind: the four-beat clatter of a carriage at speed, at the train's speed in real time
 *   (so a clip a cut holds longer still clatters at the train's pace);
 * - the brakes: a hiss and a faint squeal that rise as the train slows into Waverley, gone as it stops;
 * - the chime before the announcement (21), the doors' hiss and thump and the platform under them (23), the pen on
 *   paper (24);
 * - under the voices it ducks a little, as a mix does, so a line in a noisy carriage is still heard.
 *
 * It runs through the voices' Web Audio context, so the same first tap that arms the voices arms it.
 */
import { speedAt } from './world';

const RAIL = 18.3;
type Events = { chime: number; doors: number; pen: [number, number]; brakeFrom: number; brakeTo: number };

export class Ambience {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private rumble: { src: AudioBufferSourceNode; lp: BiquadFilterNode; g: GainNode } | null = null;
  private brake: { src: AudioBufferSourceNode; bp: BiquadFilterNode; g: GainNode } | null = null;
  private noise: AudioBuffer | null = null;
  private brown: AudioBuffer | null = null;
  level = 1;
  /** metres of track under the carriage, as heard: the source's speed times real time, so a held clip clatters at the train's own pace */
  private odo = 0;
  constructor(private ev: Events) {}

  /** made inside the voices' context, once it exists */
  attach(ctx: AudioContext) {
    if (this.ctx) return;
    this.ctx = ctx;
    this.out = ctx.createGain(); this.out.gain.value = 0; this.out.connect(ctx.destination);
    const n = ctx.sampleRate * 3;
    this.noise = ctx.createBuffer(1, n, ctx.sampleRate); this.brown = ctx.createBuffer(1, n, ctx.sampleRate);
    const w = this.noise.getChannelData(0), b = this.brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < n; i++) { w[i] = Math.random() * 2 - 1; last = (last + 0.02 * w[i]) / 1.02; b[i] = last * 3.5; }
  }
  private loop(buf: AudioBuffer) { const s = this.ctx!.createBufferSource(); s.buffer = buf; s.loop = true; return s; }
  /** start the beds (rumble, brakes) */
  start() {
    const c = this.ctx;
    if (!c || this.rumble) return;
    const src = this.loop(this.brown!), lp = c.createBiquadFilter(), g = c.createGain();
    lp.type = 'lowpass'; lp.frequency.value = 120; g.gain.value = 0;
    src.connect(lp).connect(g).connect(this.out!); src.start();
    this.rumble = { src, lp, g };
    const bs = this.loop(this.noise!), bp = c.createBiquadFilter(), bg = c.createGain();
    bp.type = 'bandpass'; bp.frequency.value = 2600; bp.Q.value = 6; bg.gain.value = 0;
    bs.connect(bp).connect(bg).connect(this.out!); bs.start();
    this.brake = { src: bs, bp, g: bg };
    this.out!.gain.setTargetAtTime(0.9, c.currentTime, 0.3);
  }
  stop() {
    if (!this.ctx || !this.rumble) return;
    for (const x of [this.rumble, this.brake]) try { x!.src.stop(); } catch { /* stopped */ }
    this.rumble = null; this.brake = null;
    this.out!.gain.cancelScheduledValues(this.ctx.currentTime); this.out!.gain.value = 0;
  }
  /** a short burst of filtered noise: a wheel over a joint, a thump, a scratch */
  private burst(at: number, f: number, q: number, dur: number, gain: number, type: BiquadFilterType = 'bandpass') {
    const c = this.ctx!, s = c.createBufferSource(), bq = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; bq.type = type; bq.frequency.value = f; bq.Q.value = q;
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(gain, at + 0.004); g.gain.exponentialRampToValueAtTime(1e-4, at + dur);
    s.connect(bq).connect(g).connect(this.out!); s.start(at, Math.random() * 2); s.stop(at + dur + 0.05);
  }
  private tone(at: number, f: number, dur: number, gain: number) {
    const c = this.ctx!, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(gain, at + 0.01); g.gain.exponentialRampToValueAtTime(1e-4, at + dur);
    o.connect(g).connect(this.out!); o.start(at); o.stop(at + dur + 0.05);
  }
  /** the clock moved from `from` to `to` while playing: set the beds to the train's speed and schedule what happens */
  advance(from: number, to: number, ducked: boolean, real = to - from) {
    const c = this.ctx;
    if (!c || !this.rumble || c.state !== 'running') return;
    const now = c.currentTime, v = Math.max(0, speedAt(to)), k = Math.min(1, v / 18);
    // (sound off: the beds down, nothing new scheduled; the odometer still runs, so the joints resume in step)
    if (this.level === 0) { this.rumble.g.gain.setTargetAtTime(0, now, 0.05); this.brake!.g.gain.setTargetAtTime(0, now, 0.05); this.odo += v * Math.max(0, real); return; }
    const duck = ducked ? 0.6 : 1;
    this.rumble.g.gain.setTargetAtTime(this.level * duck * (0.05 + 0.35 * k), now, 0.15);
    this.rumble.lp.frequency.setTargetAtTime(90 + 260 * k, now, 0.2);
    // (the brakes: from the announcement's slowing until the stop, strongest just before it)
    const br = to > this.ev.brakeFrom && to < this.ev.brakeTo && v > 0.3 ? Math.min(1, (this.ev.brakeTo - to) < 3 ? 1 : 0.4) * (1 - k * 0.6) : 0;
    this.brake!.g.gain.setTargetAtTime(this.level * duck * 0.05 * br, now, 0.3);
    this.brake!.bp.frequency.setTargetAtTime(2200 + 900 * (1 - k), now, 0.4);
    // (the joints passed between the two times, each heard four times as the wheelsets cross it)
    const d0 = this.odo, d1 = this.odo + v * Math.max(0, real);
    this.odo = d1;
    if (v > 0.5) for (let j = Math.ceil(d0 / RAIL) * RAIL; j < d1; j += RAIL) {
      const lag = (j - d0) / Math.max(0.5, v), g = this.level * duck * (0.05 + 0.25 * k);
      for (const off of [0, 2.5, 16, 18.5]) this.burst(now + lag + off / v, 900 + 500 * k, 1.2, 0.07, g);
    }
    const crossed = (x: number) => from < x && to >= x;
    if (crossed(this.ev.chime)) { this.tone(now + 0.05, 659, 0.9, 0.08); this.tone(now + 0.55, 523, 1.2, 0.08); }
    if (crossed(this.ev.doors)) {
      this.burst(now, 3500, 0.7, 1.1, 0.12, 'highpass');       // the hiss
      this.burst(now + 0.9, 140, 1.5, 0.25, 0.5, 'lowpass');   // the thump of the doors open
      for (let i = 0; i < 6; i++) this.burst(now + 1 + i * 0.4, 600 + Math.random() * 600, 0.8, 1.2, 0.03); // the platform, under
    }
    const [p0, p1] = this.ev.pen;
    if (to > p0 && from < p1) for (let x = Math.max(from, p0); x < Math.min(to, p1); x += 0.11) {
      if (Math.random() < 0.7) this.burst(now + (x - from), 4200 + Math.random() * 1800, 3, 0.05 + Math.random() * 0.06, 0.05);
    }
  }
}
