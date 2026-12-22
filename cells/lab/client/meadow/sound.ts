/**
 * The meadow's sound: birds round it (song.ts), the wind in the grass, the insects near by. All of it is made here as it
 * plays; nothing is recorded. Off until asked for: a page may not sound before it is touched, and nor should this one.
 *
 * - **Birds** stand about the meadow, not in it: each to one side, near or far. A far one is quieter, duller, and has
 *   more of the air's echo to it.
 * - **Wind:** a low breath, and over it the hiss of blades and leaves. Left and right are each as strong as the wind is
 *   at that side of the screen, so a gust is heard to cross as it is seen to.
 * - **Insects** hum while they fly, as loud as they look large, where they are on the screen: the bumblebee low, the
 *   honeybee over it, the hoverfly thin and high. A butterfly makes no sound.
 */
import { seeded } from '../kit/rng';
import { BEE, BUMBLE, HOVER } from './life';
import { createChorus, type Song, type Weather } from './song';
import { smooth, vnoise } from './weather';

/** An insect in the air: which (its own number), its kind, how long it is on the screen (of the screen's height), where
 *  across it (-1 … 1). */
export interface Hum { id: number; kind: number; size: number; pan: number }
export interface Scene extends Weather {
  /** the wind now at the left and right of the screen (1: an ordinary breeze's gusts) */
  sides: [number, number];
  hums: Hum[];
}
/** each kind's wingbeats a second, how loud it is, and how bright */
const WINGS: Record<number, { beat: number; amp: number; bright: number }> = {
  [BEE]: { beat: 232, amp: .8, bright: 1900 }, [BUMBLE]: { beat: 152, amp: 1, bright: 1400 }, [HOVER]: { beat: 268, amp: .5, bright: 2600 },
};
/** how loud an insect so large on the screen is */
export const humOf = (h: Hum) => (WINGS[h.kind]?.amp ?? 0) * Math.pow(smooth(.008, .2, h.size), .8);
/** how loud the wind's two parts are, for so much wind: the breath, the hiss */
export const windOf = (w: number): [number, number] => [.05 + .2 * smooth(.1, 2.6, w), .012 + .115 * Math.pow(smooth(.1, 2.8, w), 1.4)];
const VOICES = 3, AHEAD = 1.5;

/** The whole of it, on any audio context (a page's, or one drawn to a file to be measured). */
export function createMix(ctx: BaseAudioContext, seed: number) {
  const r = seeded(seed), chorus = createChorus(r);
  const gainOf = (v: number) => { const g = ctx.createGain(); g.gain.value = v; return g; };
  const filter = (type: BiquadFilterType, f: number, Q = .7) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = Q; return b; };
  const panned = (p: number) => { const s = ctx.createStereoPanner(); s.pan.value = p; return s; };
  const master = gainOf(0), limit = ctx.createDynamicsCompressor();
  Object.assign(limit.threshold, { value: -14 }); limit.knee.value = 10; limit.ratio.value = 8; limit.attack.value = .004; limit.release.value = .25;
  master.connect(limit).connect(ctx.destination);
  const noise = (seconds: number) => {
    const b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = 2 * r() - 1;
    return b;
  };

  // ── the air's echo: a second and a half of thinning, darkening noise, different at each ear ──
  const birds = gainOf(1), echo = ctx.createConvolver();
  {
    const n = Math.floor(ctx.sampleRate * 1.5), ir = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c); let low = 0;
      for (let i = 0; i < n; i++) { const t = i / n; low += (2 * r() - 1 - low) * (.55 - .42 * t); d[i] = t < .012 ? 0 : low * Math.pow(1 - t, 3.2); }
    }
    echo.buffer = ir;
  }
  birds.connect(master); echo.connect(gainOf(.5)).connect(master);
  const sing = (s: Song) => {
    const near = gainOf(1 - .7 * s.far), dull = filter('lowpass', 11000 - 7600 * s.far), send = gainOf(.12 + .5 * s.far), pan = panned(s.pan);
    near.connect(dull).connect(pan).connect(birds); dull.connect(send).connect(echo);
    let last: OscillatorNode | undefined;
    for (const n of s.notes) {
      const env = gainOf(0), end = n.at + n.dur;
      env.gain.setValueAtTime(0, n.at); env.gain.linearRampToValueAtTime(n.amp, n.at + n.attack);
      env.gain.setValueAtTime(n.amp, n.at + Math.max(n.attack, n.dur * n.hold)); env.gain.exponentialRampToValueAtTime(8e-4, end);
      env.connect(near);
      n.partials.forEach((share, h) => {
        if (Math.max(...n.pitch.map((p) => p[1])) * (h + 1) > 11000) return;
        const o = ctx.createOscillator(), g = gainOf(share);
        n.pitch.forEach(([k, f], i) => o.frequency[i ? 'exponentialRampToValueAtTime' : 'setValueAtTime'](f * (h + 1), n.at + k * n.dur));
        o.connect(g).connect(env); o.start(n.at); o.stop(end + .02);
        if (!last || end >= s.end - 1e-6) last = o;
      });
    }
    // (done with, it is let go)
    if (last) last.onended = () => { near.disconnect(); dull.disconnect(); send.disconnect(); pan.disconnect(); };
  };

  // ── the wind: two loops of noise a side, their lengths unlike, so they never fall into step ──
  const sides = [-.8, .8].map((p, i) => {
    const src = ctx.createBufferSource(); src.buffer = noise(i ? 7.3 : 6.1); src.loop = true;
    const breath = filter('bandpass', 320, .45), a = gainOf(0), hiss = filter('bandpass', 3400, .5), b = gainOf(0), pan = panned(p);
    src.connect(breath).connect(a).connect(pan); src.connect(hiss).connect(b).connect(pan); pan.connect(master); src.start();
    return { breath, a, hiss, b };
  });

  // ── the insects: a voice each for the three largest, its pitch never quite steady ──
  const buzz = ctx.createPeriodicWave(new Float32Array(17), Float32Array.from({ length: 17 }, (_, h) => h ? (h % 2 ? 1 : .8) / Math.pow(h, 1.05) : 0));
  const voices = Array.from({ length: VOICES }, () => {
    const o = ctx.createOscillator(), low = filter('lowpass', 1500, .5), g = gainOf(0), pan = panned(0);
    o.setPeriodicWave(buzz); o.connect(low).connect(g).connect(pan).connect(master); o.start();
    return { o, low, g, pan, id: -1, free: 0 };
  });

  let planned = 0;
  return {
    master, sing,
    /** the picture as it is now; `now`: the context's time (on a page, its own) */
    update(s: Scene, now = ctx.currentTime) {
      // (planned a second and a half ahead, so a slow frame leaves no hole in a song)
      if (now + AHEAD > planned) { for (const song of chorus(now, now + AHEAD + .5, s)) sing(song); planned = now + AHEAD + .5; }
      sides.forEach((v, i) => {
        const w = Math.max(0, s.sides[i]), [breath, hiss] = windOf(w);
        v.a.gain.setTargetAtTime(breath, now, .25); v.b.gain.setTargetAtTime(hiss, now, .18);
        v.breath.frequency.setTargetAtTime(260 + 170 * Math.min(2, w), now, .4); v.hiss.frequency.setTargetAtTime(2900 + 700 * Math.min(2, w), now, .4);
      });
      const loud = s.hums.map((h) => ({ h, v: humOf(h) })).filter((x) => x.v > .01).sort((a, b) => b.v - a.v).slice(0, VOICES);
      for (const v of voices) if (v.id >= 0 && !loud.some((x) => x.h.id === v.id)) { v.g.gain.setTargetAtTime(0, now, .07); v.id = -1; v.free = now + .35; }
      for (const { h, v: amp } of loud) {
        const k = WINGS[h.kind]; let v = voices.find((q) => q.id === h.id);
        const fresh = !v;
        // (a voice still dying away under another is not taken yet)
        if (!v) { v = voices.find((q) => q.id < 0 && q.free <= now); if (!v) continue; v.id = h.id; }
        const f = k.beat * (.96 + .08 * vnoise(h.id * 91, 3)) * (.97 + .06 * vnoise(now * 1.7, h.id * 37) + .015 * vnoise(now * 11, h.id * 53));
        const T = fresh ? .001 : .08;
        v.o.frequency.setTargetAtTime(f, now, T); v.low.frequency.setTargetAtTime(k.bright * (.7 + .6 * amp), now, T); v.pan.pan.setTargetAtTime(.8 * Math.max(-1, Math.min(1, h.pan)), now, T);
        v.g.gain.setTargetAtTime(.1 * amp * (.85 + .3 * vnoise(now * 5, h.id * 71)), now, .08);
      }
    },
  };
}

/** The page's sound: `level` 0 (off) … 1. */
export function createSound(seed: number) {
  let ctx: AudioContext | null = null, mix: ReturnType<typeof createMix> | null = null, level = 0, resting: ReturnType<typeof setTimeout> | undefined;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  /** (on a touch, or it stays silent) */
  const wake = () => {
    if (!level || !AC || document.hidden) return;
    clearTimeout(resting);
    if (!ctx) { ctx = new AC(); mix = createMix(ctx, seed); }
    if (ctx.state !== 'running') void ctx.resume().catch(() => { /* (the next touch) */ });
    // (twice as loud to the ear is about ten times the power)
    mix!.master.gain.setTargetAtTime(1.5 * Math.pow(level, 1.7), ctx.currentTime, .5);
  };
  const rest = (after: number) => {
    if (!ctx) return;
    mix!.master.gain.setTargetAtTime(0, ctx.currentTime, .2); clearTimeout(resting);
    resting = setTimeout(() => void ctx?.suspend().catch(() => { /* closed */ }), after);
  };
  for (const e of ['pointerup', 'touchend', 'click', 'keydown']) window.addEventListener(e, () => { if (level && ctx?.state !== 'running') wake(); }, { passive: true, capture: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) rest(0); else wake(); });
  return {
    get on() { return level > 0 && ctx?.state === 'running'; },
    /** asked for, and waiting for a touch */
    get waiting() { return level > 0 && ctx?.state !== 'running'; },
    set(v: number, touched = true) { level = Math.max(0, Math.min(1, v)); if (!level) rest(1200); else if (touched) wake(); },
    update(s: Scene) { mix?.update(s); },
  };
}
