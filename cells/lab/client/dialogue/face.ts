/**
 * What a card's face does at a moment: its controls' weights (actors.ts, `controls`), from four sources.
 * - **Blinks:** every few seconds, each man at his own rate, a 0.18 s close and open, where the card has a blink.
 * - **Lines:** while he speaks, a mouth shape per syllable from the line's own words, spread over the line's time:
 *   a vowel's syllable opens to its shape (a: "ah", o and u: "oo", e, i and y: "ee"), an m, b or p before it closes
 *   the lips first ("mm"); punctuation rests. A card whose own mouth is open (the Stranger's glass card) holds its
 *   closed control instead, and lets go of it on each syllable.
 * - **Tracks:** a shot's standing direction for a face (takes.ts, `TRACKS`): the Stranger's public smile in 23, going
 *   in 25.
 * - **A take**, where one is directed: the eyes and brows (William's "he heard"), the turn (W5, in 22).
 * At most three controls draw at once (the shader's slots): eyes, then brows or body, then mouth, as they're asked.
 */
import type { ActorPlate } from './actors';
import type { Cue } from './shots';

export type Weights = Record<string, number>;
/** whether this cast has a take for a cue (set by the player): a voiced line between syllables is silent, not text-timed */
export let hasTake: (who: string, c: Cue) => boolean = () => false;
export function setHasTake(f: typeof hasTake) { hasTake = f; }

/** a blink's weight for this man at time t (0 open, 1 closed) */
export function blinkAt(who: string, t: number) {
  const period = who === 'william' ? 4.3 : 3.6, phase = who === 'william' ? 1.1 : 2.7;
  // (the interval varies a little, beat to beat, so it doesn't tick)
  const n = Math.floor((t + phase) / period), jitter = 0.6 * Math.sin(n * 12.9898) , x = t + phase - n * period - (1.2 + jitter);
  return x >= 0 && x <= 0.18 ? Math.sin((Math.PI * x) / 0.18) : 0;
}

type Syl = { at: number; len: number; shape: 'ah' | 'oo' | 'ee' | 'mm' | 'rest' };
const cache = new Map<string, Syl[]>();
/** a line's syllables as fractions of its time */
function syllables(text: string): Syl[] {
  const hit = cache.get(text); if (hit) return hit;
  const toks: Syl['shape'][] = [];
  const s = text.toLowerCase();
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (/[.,!?…;:]/.test(ch)) { if (toks[toks.length - 1] !== 'rest') toks.push('rest'); continue; }
    if (/[aeiouy]/.test(ch) && !/[aeiouy]/.test(s[i - 1] ?? '')) {
      if (/[mbp]/.test(s[i - 1] ?? '')) toks.push('mm');
      toks.push(ch === 'a' ? 'ah' : ch === 'o' || ch === 'u' ? 'oo' : 'ee');
    }
  }
  while (toks[toks.length - 1] === 'rest') toks.pop();
  const w = (k: Syl['shape']) => (k === 'mm' ? 0.4 : k === 'rest' ? 1.2 : 1);
  const total = toks.reduce((a, k) => a + w(k), 0) || 1;
  let acc = 0; const out = toks.map((k) => { const sy = { at: acc / total, len: w(k) / total, shape: k }; acc += w(k); return sy; });
  cache.set(text, out); return out;
}

/** the mouth's shape and openness while he speaks (null when he doesn't): the cue he's in, at its syllable */
export function speaking(who: string, t: number, cues: Cue[]) {
  const c = cues.find((x) => x.who.toLowerCase().includes(who) && t >= x.from && t <= x.to && x.text);
  if (!c) return null;
  // (said at about 15 characters a second, from the cue's start, however long the cue's caption is held)
  const dur = Math.min(c.to - c.from, Math.max(0.5, c.text.length / 15)), u = (t - c.from) / dur;
  if (u > 1) return null;
  const sy = syllables(c.text).find((x) => u >= x.at && u < x.at + x.len);
  if (!sy || sy.shape === 'rest') return { shape: 'rest' as const, open: 0 };
  const k = (u - sy.at) / sy.len;
  return { shape: sy.shape, open: sy.shape === 'mm' ? 1 : Math.sin(Math.PI * k) };
}

/** a card's control weights at time t; `take` the take's channels if one directs it, `track` the shot's standing ones */
/** the mouth from the recorded take sounding (voice.ts, `mouthAt`), where there is one */
export type MouthSource = (who: string, t: number) => { open: number; shape: string; onset: number } | null;
export function faceAt(card: ActorPlate, who: string, t: number, cues: Cue[], take: { eyes: number; brows: number; chest: number } | null, track: Weights, voiced?: MouthSource, life = t) {
  const ctl = card.controls; if (!ctl) return [];
  const w: Weights = {};
  // (eyes: the take's, else a blink)
  if (take && take.eyes > 0 && ctl.heard) w.heard = take.eyes;
  else if (ctl.blink) w.blink = blinkAt(who, life);
  if (take && take.brows > 0 && ctl.heardbrows) w.heardbrows = take.brows;
  if (take && ctl.turned) w.turned = Math.min(1, Math.max(0, take.chest / 20));
  // (the mouth: his line, else the track's, else at rest)
  // (the recorded take's loudness and syllables where it's sounding; an m, b or p closes the lips for the first 70 ms of
  // its syllable; the text's own timing only where no take of this cast exists)
  const vm = card.visemes && voiced ? voiced(who, t) : null;
  const sp = vm ? (vm.shape === 'mm' && vm.onset < 0.07 ? { shape: 'mm' as const, open: 1 } : { shape: (vm.shape === 'mm' ? 'ah' : vm.shape) as 'ah' | 'oo' | 'ee', open: vm.open })
    : card.visemes && (!voiced || !cues.some((c) => c.who.toLowerCase().includes(who) && t >= c.from && t <= c.to && hasTake(who, c))) ? speaking(who, t, cues) : null;
  if (sp && card.visemes) {
    if (card.openMouth) { if (card.rest) w[card.rest] = sp.shape === 'mm' ? 1 : 1 - sp.open; }
    else { const id = sp.shape === 'rest' ? undefined : card.visemes[sp.shape]; if (id) w[id] = sp.open; }
  } else {
    for (const [k, v] of Object.entries(track)) if (ctl[k]) w[k] = v;
    if (card.rest && w[card.rest] === undefined) w[card.rest] = 1;
  }
  // (three slots: the mouth first, then the eyes, then whatever's left (brows, body), so speech is never the one dropped)
  const rank = (id: string) => (card.rest === id || Object.values(card.visemes ?? {}).includes(id) || id === 'smile' ? 0 : id === 'blink' || id === 'heard' || id === 'lens' || id === 'lookup' ? 1 : 2);
  return Object.entries(w).filter(([, v]) => v > 0.01).sort((a, b) => rank(a[0]) - rank(b[0])).slice(0, 3).map(([id, v]) => ({ img: `${card.id}:${id}`, map: `${card.id}:${id}:map`, w: v }));
}
