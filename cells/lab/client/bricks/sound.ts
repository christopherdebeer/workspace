/** Bricks' sounds: a click as one's pressed on, a soft tone, a low drone under it all. */
const KEPT = 'bricks:v1:sound';
let ac: AudioContext | null = null;
let master: GainNode | null = null;
let space: AudioNode | null = null;
let noise: AudioBuffer | null = null;
let on = (() => { try { return localStorage.getItem(KEPT) !== '0'; } catch { return true; } })();
export const soundOn = () => on;
export function setSound(v: boolean) {
  on = v;
  try { localStorage.setItem(KEPT, on ? '1' : '0'); } catch { /* not kept */ }
  if (master && ac) master.gain.setTargetAtTime(on ? 1 : 0, ac.currentTime, 0.3);
}
/** (a browser lets sound begin only once the page is touched) */
export function wake() {
  if (ac) return;
  try { ac = new AudioContext(); } catch { return; }
  master = ac.createGain();
  master.gain.value = on ? 1 : 0;
  master.connect(ac.destination);
  const delay = ac.createDelay(1);
  delay.delayTime.value = 0.27;
  const fb = ac.createGain();
  fb.gain.value = 0.3;
  const dark = ac.createBiquadFilter();
  dark.type = 'lowpass';
  dark.frequency.value = 1600;
  const wet = ac.createGain();
  wet.gain.value = 0.28;
  delay.connect(dark).connect(fb).connect(delay);
  dark.connect(wet).connect(master);
  const input = ac.createGain();
  input.connect(master);
  input.connect(delay);
  space = input;
  noise = ac.createBuffer(1, ac.sampleRate * 0.05, ac.sampleRate);
  const ch = noise.getChannelData(0);
  for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ac.sampleRate * 0.004));
  const lp = ac.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 300;
  const lfo = ac.createOscillator();
  lfo.frequency.value = 0.05;
  const amt = ac.createGain();
  amt.gain.value = 120;
  lfo.connect(amt).connect(lp.frequency);
  lfo.start();
  const g = ac.createGain();
  g.gain.value = 0;
  g.gain.setTargetAtTime(0.035, ac.currentTime, 3);
  for (const f of [73.4, 110.2, 146.4]) {
    const o = ac.createOscillator();
    o.type = f > 140 ? 'sine' : 'triangle';
    o.frequency.value = f;
    o.connect(lp);
    o.start();
  }
  lp.connect(g).connect(master);
}
export function tone(freq: number, when: number, dur: number, gain: number) {
  if (!ac || !space) return;
  const t = ac.currentTime + when;
  const env = ac.createGain();
  env.gain.setValueAtTime(0, t);
  env.gain.linearRampToValueAtTime(gain, t + 0.006);
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  for (const [mult, k] of [[1, 1], [2, 0.15]] as const) {
    const o = ac.createOscillator();
    o.frequency.value = freq * mult;
    const og = ac.createGain();
    og.gain.value = k;
    o.connect(og).connect(env);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  env.connect(space);
}
function snap(freq: number, gain: number) {
  if (!ac || !space || !noise) return;
  const s = ac.createBufferSource();
  s.buffer = noise;
  const bp = ac.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = freq;
  bp.Q.value = 3;
  const g = ac.createGain();
  g.gain.value = gain;
  s.connect(bp).connect(g).connect(space);
  s.start();
}
const SCALE = [0, 2, 4, 7, 9];
export const note = (step: number) => 196 * Math.pow(2, (SCALE[((step % 5) + 5) % 5] + 12 * Math.floor(step / 5)) / 12);
let lastTick = 0;
export function tick(k = 1) {
  if (!ac) return;
  const now = performance.now();
  if (now - lastTick < 60) return;
  lastTick = now;
  snap(5200, 0.05 * k);
}
export function clickSound(y: number, colour: number) {
  snap(2600, 0.5);
  setTimeout(() => snap(3400, 0.3), 28);
  tone(note((colour % 14) + Math.floor(y / 3)), 0.02, 1.4, 0.07);
}
export function popSound(colour: number) {
  snap(1500, 0.35);
  tone(noteOf(colour) / 2, 0, 0.8, 0.04);
}
/** the base has grown: a low knock, as a strip's pushed up against it */
export function knock() { snap(700, 0.5); tone(98, 0.03, 0.5, 0.05); }
/** it won't go */
export function thud() { snap(420, 0.3); }
/** the note of a colour: any number will do */
export const noteOf = (colour: number) => note(colour % 14);
/** loose bricks, knocking together: so hard, from hardly (0) to well (1) */
export function rattle(k: number) { snap(1500 + Math.random() * 3800, 0.04 + 0.4 * k * (0.6 + Math.random() * 0.4)); if (k > 0.5) snap(700 + Math.random() * 500, 0.16 * k); }
