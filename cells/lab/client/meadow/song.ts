/**
 * The birds round the meadow: who sings, when and what, worked out as notes (sound.ts plays them).
 *
 * After Sentinels (github.com/christopherdebeer/sentinels, MIT): its UK garden birds and how each one's song is built
 * (audio/voices.md there: how long, how high, how often, from the literature), none of it recorded or looped. Its rules
 * for a chorus too: a bird tends to wait for another to finish, is stirred to sing by one that has, and leaves gaps now
 * short, now long.
 *
 * Added here: the hour and the weather. Before it is light a blackbird begins, then a robin, and the others join in one
 * by one in the order they are known to, until all are singing at once as the sun comes up: the most there is all day.
 * It thins out through the morning. In the afternoon a call now and then; toward sunset most of them sing again; then
 * they leave off, the other way about, a robin and a blackbird last. At night, nothing.
 */
import type { Rand } from '../kit/rng';
import { smooth } from './weather';

type Range = [number, number];
/** One note: when (s) and how long; its pitch along it ([how far, Hz] …); how loud; its overtones' shares; how long it
 *  takes to come in, and how much of it is held. */
export interface Note { at: number; dur: number; pitch: [number, number][]; amp: number; partials: number[]; attack: number; hold: number }
/** One bird's song: where it is (-1 left … 1 right; 0 near … 1 far). */
export interface Song { bird: string; at: number; end: number; pan: number; far: number; notes: Note[] }
interface Bird {
  /** how much of the singing is its; how long it leaves between songs (s) when all are singing */
  share: number; gap: Range; amp: number; partials: number[];
  /** how readily another's song sets it off, and holds it back */
  stirred: number; polite: number;
  /** where: to the left or right, near or far, and how much that varies */
  pan: Range; far: Range;
  /** the hour it begins, before dawn, and the hour it leaves off for the night */
  first: number;
  last: number;
  song: (b: Singer) => void;
}
/** What a song is written with. */
interface Singer { r: Rand; between: (r: Range) => number; count: (r: Range) => number; t: number; note: (dur: number, pitch: [number, number][], loud?: number, attack?: number, hold?: number) => void }

/** Many short notes, no two alike, sliding: robin, dunnock. */
const warble = (long: Range, notes: Range, high: Range, dur: Range, gap: Range) => (b: Singer) => {
  const end = b.t + b.between(long);
  for (let n = b.count(notes); n > 0 && b.t < end; n--) {
    const from = b.between(high), to = b.between(high), d = b.between(dur);
    b.note(d, [[0, from], [.4, (from + to) / 2 + (b.r() - .5) * 400], [1, to]]);
    b.t += d + b.between(gap);
  }
};
const BIRDS: Record<string, Bird> = {
  robin: { share: .2, gap: [2, 6], amp: .16, partials: [1, .4, .2], stirred: .5, polite: .6, pan: [0, .4], far: [.35, .2], first: 4.05, last: 22.6,
    song: warble([2, 2.8], [4, 10], [3200, 6500], [.08, .18], [.08, .16]) },
  // (a slow, fluting line, a breath, and a quick high scribble)
  blackbird: { share: .18, gap: [3, 10], amp: .18, partials: [1, .3, .08], stirred: .5, polite: .7, pan: [.55, .25], far: [.3, .15], first: 3.9, last: 22.2,
    song: (b) => {
      const start = b.t, long = b.between([1.5, 2.5]), n = b.count([3, 5]);
      for (let i = 0; i < n; i++) { b.t = start + i / n * long; b.note(long / n * .65, [[0, b.between([1500, 3000])], [1, b.between([1500, 3000])]], 1.1, .04, .7); }
      b.t = start + long + b.between([.2, .5]);
      const quick = b.between([.4, .8]), m = b.count([3, 6]), from = b.t;
      for (let i = 0; i < m; i++) { b.t = from + i / m * quick; const f = b.between([4000, 6000]); b.note(quick / m * .7, [[0, f], [1, f * b.between([.85, 1.15])]], .6); }
      b.t = from + quick;
    } },
  // (a phrase sung two to four times over, just the same, then another)
  thrush: { share: .1, gap: [4, 12], amp: .15, partials: [1, .4, .2], stirred: .3, polite: .4, pan: [-.4, .2], far: [.3, .15], first: 4.3, last: 21.9,
    song: (b) => {
      for (let p = b.count([3, 6]); p > 0; p--) {
        const long = b.between([.4, .9]), n = b.count([2, 4]), phrase = Array.from({ length: n }, () => { const f = b.between([1900, 5000]); return [f, Math.max(1500, Math.min(6000, f * b.between([.72, 1.35])))]; });
        for (let k = b.count([2, 4]); k > 0; k--) {
          const start = b.t;
          phrase.forEach(([f, g], i) => { b.t = start + i / n * long; b.note(.7 / n * long, [[0, f], [1, g]]); });
          b.t = start + long + b.between([.25, .5]);
        }
        b.t += b.between([.15, .4]);
      }
    } },
  // ("teacher, teacher")
  greatTit: { share: .14, gap: [3, 6], amp: .13, partials: [1, .4, .2], stirred: .6, polite: .5, pan: [-.3, .3], far: [.45, .2], first: 4.9, last: 20.6,
    song: (b) => {
      const high = b.between([4500, 5000]), low = b.between([3500, 4300]);
      for (let n = b.count([4, 8]); n > 0; n--) { const s = b.t; b.note(.18, [[0, high], [1, high * .95]]); b.t = s + .216; b.note(.18, [[0, low], [1, low]]); b.t = s + .5; }
    } },
  // (a few clicks, then a loud, rattling trill that rises and falls)
  wren: { share: .1, gap: [5, 15], amp: .1, partials: [1, .4], stirred: .5, polite: .9, pan: [.75, .25], far: [.45, .2], first: 4.6, last: 21,
    song: (b) => {
      for (let n = b.count([3, 5]); n > 0; n--) { const f = b.between([3500, 8500]); b.note(.04, [[0, f], [1, f * .9]], .9); b.t += b.between([.06, .1]); }
      const end = b.t + b.between([3, 4.6]), beat = 1 / b.between([12, 18]), d = b.between([.04, .055]);
      for (let i = 0; b.t < end; i++, b.t += beat) { const f = 6000 + (Math.sin(i * .4) + Math.sin(i * .13)) * 750; b.note(d, [[0, f - 200], [1, f + 200]]); }
    } },
  blueTit: { share: .1, gap: [3, 8], amp: .09, partials: [1, .4], stirred: .4, polite: .5, pan: [.25, .35], far: [.5, .2], first: 5.1, last: 20.3,
    song: (b) => {
      const high = b.between([.93, 1.05]);
      for (let n = b.count([2, 3]); n > 0; n--) { b.note(.15, [[0, 6500 * high], [1, 6175 * high]]); b.t += .21; }
      b.t += .1;
      const beat = 1 / b.between([10, 14]), n = b.count([6, 14]);
      for (let i = 0; i < n; i++, b.t += beat) { const f = (6000 - 1000 * i / n) * high; b.note(.06, [[0, f], [1, f * .95]]); }
    } },
  dunnock: { share: .08, gap: [3, 8], amp: .1, partials: [1, .4], stirred: .3, polite: .4, pan: [-.8, .2], far: [.5, .2], first: 5.3, last: 20.5,
    song: warble([2, 3], [6, 12], [4000, 7000], [.06, .14], [.05, .1]) },
  // (no one bird: short calls from anywhere about)
  calls: { share: .1, gap: [4, 12], amp: .09, partials: [1, .4], stirred: .2, polite: .3, pan: [0, .85], far: [.65, .25], first: 4.8, last: 21.5,
    song: (b) => {
      for (let n = b.r() < .5 ? 2 : 1; n > 0; n--) { const f = b.between([4000, 8000]), d = b.between([.05, .15]); b.note(d, [[0, f], [1, f * .92]]); b.t += d + .1; }
    } },
};
export const BIRD_NAMES = Object.keys(BIRDS);
const TOP = Math.max(...Object.values(BIRDS).map((b) => b.share));

/** How much singing there is (0 none … 1 all of them at once): the hour's, less under cloud and in a wind. */
export const singing = (hour: number, cover = 0, wind = 0) =>
  (.045 + .62 * smooth(3.8, 5.2, hour) * (1 - smooth(6, 8.6, hour)) + .1 * smooth(6, 8, hour) * (1 - smooth(9, 11.5, hour)) + .345 * smooth(16.5, 20, hour) + .22 * smooth(20.2, 21.4, hour)) * (1 - .35 * cover) * (1 - .55 * smooth(.9, 2.6, wind));
/** Whether a bird is singing at this hour (1), or has not begun, or has left off (0). */
export const awake = (bird: string, hour: number) => smooth(BIRDS[bird].first, BIRDS[bird].first + .4, hour) * (1 - smooth(BIRDS[bird].last - .6, BIRDS[bird].last, hour));

export interface Weather { hour: number; cover: number; wind: number }
export function createChorus(r: Rand) {
  const normal = () => Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(2 * Math.PI * r());
  const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
  const perch = (b: Bird) => ({ pan: clamp(b.pan[0] + normal() * b.pan[1], -.95, .95), far: clamp(b.far[0] + normal() * b.far[1], .05, 1) });
  const state = new Map<string, { next: number; until: number; pan: number; far: number; moves: number }>();
  let ended = -99;
  /** The songs that begin before `until` (s), planned from `now`. */
  return (now: number, until: number, w: Weather): Song[] => {
    const much = singing(w.hour, w.cover, w.wind), out: Song[] = [];
    for (const name of BIRD_NAMES) {
      const b = BIRDS[name]; let s = state.get(name);
      if (!s) state.set(name, s = { next: now + 1 + r() * (4 + 26 * (1 - much)), until: 0, ...perch(b), moves: now + 20 + 30 * r() });
      // (left behind, after a silence: not all at once)
      if (s.next < now) s.next = now + r() * 4;
      while (s.next < until) {
        const busy = [...state].reduce((m, [k, o]) => k === name ? m : Math.max(m, o.until), 0);
        if (busy > s.next && r() < b.polite * (1 - .4 * much)) { s.next = busy + .3 + .8 * r(); continue; }
        const stir = s.next > ended && s.next - ended < 6 ? .8 * Math.exp((ended - s.next) / 2.5) * b.stirred : 0;
        if (r() > much * (.3 + .7 * much) * (1 + stir) * b.share / TOP * 1.6 * awake(name, w.hour)) { s.next += .5 + 1.5 * r(); continue; }
        // (it keeps to a perch for half a minute or so; calls come from anywhere)
        if (name === 'calls' || s.next > s.moves) Object.assign(s, perch(b), { moves: s.next + 20 + 30 * r() });
        const notes: Note[] = [], between = (q: Range) => q[0] + r() * (q[1] - q[0]);
        const singer: Singer = { r, between, count: (q) => Math.floor(q[0] + r() * (q[1] - q[0] + 1)), t: s.next,
          note(dur, pitch, loud = 1, attack = .01, hold = .85) { notes.push({ at: singer.t, dur, pitch, amp: b.amp * loud, partials: b.partials, attack: Math.min(attack, dur * .4), hold }); } };
        b.song(singer);
        const end = notes.reduce((m, n) => Math.max(m, n.at + n.dur), s.next);
        out.push({ bird: name, at: s.next, end, pan: clamp(s.pan + (r() - .5) * .1, -1, 1), far: clamp(s.far + (r() - .5) * .06, 0, 1), notes });
        s.until = end; ended = Math.max(ended, end);
        // (gaps: most about the middle of their range, a few much longer)
        const slow = 5 - 4.6 * much, lo = Math.log(b.gap[0] * slow), hi = Math.log(b.gap[1] * slow);
        s.next = end + clamp(Math.exp((lo + hi) / 2 + normal() * (hi - lo) / 2.564), b.gap[0] * slow * .4, b.gap[1] * slow * 2.5);
      }
    }
    return out.sort((a, b) => a.at - b.at);
  };
}
