/**
 * Takes: a performance directed after the fact, on one card, by its face's two controls (eyes and brows: the morph to
 * its "he heard" card, devtools/relief/morph.py) and its head on the neck (the relief's turn and nod). The first test
 * is Sol's: one line, one camera, three takes. "So... I've been watching you" (shot 8) in cut B's two-shot (C2): the
 * voice, the framing and the book fixed; only William's response directed.
 *  1. He looks at him: the eyes go, the brows draw in, the head turns to the Stranger and the chin lifts.
 *  2. Only his eyes move (the "he heard" card, as the cut has it now, but reached in a saccade, not cut to).
 *  3. He thinks better of it: the eyes go, the chin starts to follow, then he catches himself and looks back down.
 * Keys are points of the shot (u, 0–1): eyes and brows 0–1, turn (toward the Stranger, +) and nod (down, +) in
 * degrees, and the chest: the trunk's twist on the hips, the shoulders turned toward the Stranger (+), the head
 * going with them.
 *
 * And Sol's second test, a body: "Good evening" (22, C8), William squeezing out past the Stranger with his bag.
 *  22a. He spares him early: the shoulders turn to the Stranger as he starts to pass, he says it to his face, then
 *       turns back to the aisle.
 *  22b. He keeps them square until the last moment: the turn comes only where he must squeeze, brief, eyes down. Each channel eases from one key that names it to the next.
 */
import { FIT_19, PATCH_19 } from './perf-19';
export interface Key { u: number; eyes?: number; brows?: number; turn?: number; nod?: number; chest?: number }
/** the canonical actor's attention (take 4, 7n): the eyes and the head directed apart. An eye key: what he looks at from a
 * point of the shot (his eyes go there in a saccade, about 0.15 s, solved against the target as the head moves). A head
 * key: what his head faces, how far (the share of the full turn toward it), and over how long (seconds), starting from
 * wherever the head is on screen at that moment. So the eyes can glance away while the head holds, and a head turn never
 * jumps: every key starts from the orientation already there */
export type Target = 'book' | 'stranger' | 'door';
export interface AttentionKey { u: number; look?: Target; face?: Target; share?: number; d?: number }
export interface Take { id: string; title: string; shot: number; who: 'william' | 'stranger'; card: string; keys: Key[];
  /** played by the canonical head (actor.ts), not the card's face: its attention */
  actor?: AttentionKey[];
  /** or played by the canonical head channel by channel over time, through one or more shots (the pilot) */
  perf?: Perf }

/**
 * A performance by channel (plan-takes.md part 1, the shot 19 pilot): times in seconds from the start of the first of
 * its `shots`, on the event's clock (a held clip holds it); `yaw` and `pitch` the head's turn and nod in degrees from
 * the card's head (+ toward his left, toward the Stranger; + down), `look` what the eyes are on, `smile` and `blink`
 * 0-1. Keys are eased between; `dense` samples (a fit, one per frame) are interpolated linearly. `patch`: frames of the
 * source take registered into the card round the mouth (devtools/actor/smile.py --atlas), shown at the take's own
 * frame for each moment (`t0`: the perf time of the take's frame 0).
 */
export interface PerfSample { t: number; yaw?: number; pitch?: number; smile?: number; blink?: number; look?: Target }
export interface Perf {
  shots: number[]; samples: PerfSample[]; dense?: boolean; source?: string;
  patch?: { atlas: string; rect: [number, number, number, number]; cols: number; rows: number; frames: number; fps: number; t0: number };
}
/** a performance's channels at time t (seconds from its first shot's start); `smileDelay` moves the smile later (the
 * half-second test: can the director delay the moment he starts to like him and still believe it?) */
export function perfAt(p: Perf, t: number, smileDelay = 0) {
  const ch = (name: 'yaw' | 'pitch' | 'smile' | 'blink', x: number) => {
    const ks = p.samples.filter((k) => k[name] !== undefined); if (!ks.length) return 0;
    const i = ks.findIndex((k) => k.t > x);
    if (i === 0) return ks[0][name]!; if (i < 0) return ks[ks.length - 1][name]!;
    const a = ks[i - 1], b = ks[i], s = (x - a.t) / (b.t - a.t);
    return a[name]! + (b[name]! - a[name]!) * (p.dense ? s : ease(s));
  };
  const looks = p.samples.filter((k) => k.look);
  let i = looks.findIndex((k) => k.t > t); i = i < 0 ? looks.length - 1 : i - 1;
  const now = looks[Math.max(0, i)], before = looks[Math.max(0, i - 1)];
  return {
    yaw: ch('yaw', t), pitch: ch('pitch', t), smile: Math.min(1, Math.max(0, ch('smile', t - smileDelay))), blink: Math.min(1, Math.max(0, ch('blink', t))),
    look: now?.look ?? 'stranger', before: i > 0 ? before.look! : now?.look ?? 'stranger', sacc: now ? ease((t - now.t) / 0.15) : 1,
    patchFrame: p.patch ? Math.min(p.patch.frames - 1, Math.max(0, Math.floor((t - p.patch.t0) * p.patch.fps))) : -1,
    // (the patch only where there's footage: it fades out over 0.3 s after the take's last frame, to the smile card)
    patchW: p.patch ? Math.min(1, Math.max(0, 1 - (t - (p.patch.t0 + p.patch.frames / p.patch.fps)) / 0.3)) : 0,
  };
}
/** whether a take plays in this shot */
export const takeIn = (take: Take, shot: number) => (take.perf ? take.perf.shots.includes(shot) : take.shot === shot);

export const TAKES: Take[] = [
  {
    id: '1', title: 'Take 1 · he looks at him', shot: 8, who: 'william', card: 'william-direct',
    keys: [{ u: 0, eyes: 0, brows: 0, turn: 0, nod: 0 }, { u: 0.5, eyes: 0, brows: 0, turn: 0, nod: 0 }, { u: 0.56, eyes: 1 }, { u: 0.66, brows: 0.8 }, { u: 0.82, turn: 12, nod: -6 }],
  },
  {
    id: '2', title: 'Take 2 · only his eyes', shot: 8, who: 'william', card: 'william-direct',
    keys: [{ u: 0, eyes: 0, brows: 0 }, { u: 0.52, eyes: 0, brows: 0 }, { u: 0.57, eyes: 1 }, { u: 0.68, brows: 0.6 }],
  },
  {
    id: '3', title: 'Take 3 · he thinks better of it', shot: 8, who: 'william', card: 'william-direct',
    keys: [
      { u: 0, eyes: 0, brows: 0, turn: 0, nod: 0 }, { u: 0.46, eyes: 0, brows: 0 }, { u: 0.51, eyes: 1 }, { u: 0.56, turn: 0, nod: 0 },
      { u: 0.62, brows: 0.7 }, { u: 0.71, turn: 5, nod: -3, eyes: 1 }, { u: 0.76, eyes: 0 }, { u: 0.78, turn: 5, nod: -3, brows: 0.7 },
      { u: 0.95, turn: 0, nod: 0, brows: 0.15 },
    ],
  },
  {
    // (take 4, Astra's direction (7n): one decision on "I've been watching you". He keeps reading until the line turns
    // personal ("you", about 1.6 s in); his eyes leave the page; a little later his chin lifts and he turns only far
    // enough to acknowledge the man beside him; the shot cuts while he's still looking)
    id: '4', title: 'Take 4 · the actor: one decision', shot: 8, who: 'william', card: 'william-direct', keys: [],
    actor: [{ u: 0, look: 'book', face: 'book', share: 0, d: 0.01 }, { u: 0.56, look: 'stranger' }, { u: 0.68, face: 'stranger', share: 0.35, d: 0.75 }],
  },
  {
    // (take 4b: a glance, and back: his eyes lift late, his head barely follows, and he returns to the book, the head
    // easing back over half a second)
    id: '4b', title: 'Take 4b · the actor: a glance, and back', shot: 8, who: 'william', card: 'william-direct', keys: [],
    actor: [{ u: 0, look: 'book', face: 'book', share: 0, d: 0.01 }, { u: 0.5, look: 'stranger' }, { u: 0.62, face: 'stranger', share: 0.15, d: 0.6 }, { u: 0.86, look: 'book' }, { u: 0.88, face: 'book', share: 0, d: 0.5 }],
  },
  {
    // (take 4x, the regression test: 7j's beats (up, him, the door, back, down), now with the eyes and head apart: the
    // door is a glance of the eyes while the head holds toward the Stranger. Frames 49→50, 56→57 and 65→66 snapped
    // before 7n: dialogue.test.mjs scrubs them)
    id: '4x', title: 'Take 4x · regression: him, the door, back, down', shot: 8, who: 'william', card: 'william-direct', keys: [],
    actor: [{ u: 0, look: 'book', face: 'book', share: 0, d: 0.01 }, { u: 0.36, look: 'stranger' }, { u: 0.42, face: 'stranger', share: 0.45, d: 0.9 },
      { u: 0.7, look: 'door' }, { u: 0.8, look: 'stranger' }, { u: 0.92, look: 'book' }, { u: 0.78, face: 'book', share: 0, d: 1.0 }],
  },
  {
    // (the pilot, version 1, directed by hand: a few keys by eye. He's turned to the Stranger for his line; the smile
    // starts on "philosopher", eases as he waits; on "Haha, no..." it comes back, and on "accountant" it's there, held:
    // he likes him despite himself. Through 19 and 20 on his C3 close-up, as cut B holds it)
    id: '19h', title: 'Pilot 19 · directed by hand', shot: 19, who: 'william', card: 'william-direct', keys: [],
    perf: { shots: [19, 20], samples: [
      { t: 0, yaw: 40, pitch: -15, smile: 0.1, look: 'stranger' }, { t: 1.6, smile: 0.15 }, { t: 2.4, smile: 0.5 }, { t: 3.4, smile: 0.35, yaw: 40 },
      { t: 3.9, smile: 0.35 }, { t: 4.4, smile: 0.7 }, { t: 5.6, smile: 0.75 }, { t: 6.4, smile: 1, yaw: 38, pitch: -13 }, { t: 8.5, smile: 1 },
    ] },
  },
  {
    // (version 2, fitted from the footage: take 191's head, smile and blink, frame by frame, through the edit and the
    // rig's measured response (devtools/takes/fit.py); 20 from the hand version's keys, where there's no footage)
    id: '19f', title: 'Pilot 19 · fitted from take 191', shot: 19, who: 'william', card: 'william-direct', keys: [],
    perf: { shots: [19, 20], samples: FIT_19, dense: true, source: 'g191' },
  },
  {
    // (version 3, fitted plus the take's own mouth and cheeks: each frame registered into his card round the mouth
    // (devtools/actor/smile.py --atlas), the speech and smile as the take has them, fading to the smile card after it)
    id: '19p', title: 'Pilot 19 · fitted, with the take’s mouth', shot: 19, who: 'william', card: 'william-direct', keys: [],
    perf: { shots: [19, 20], samples: FIT_19, dense: true, source: 'g191', patch: PATCH_19 },
  },
  {
    id: '22a', title: 'Take 22a · he spares him early', shot: 22, who: 'william', card: 'william-leaving',
    keys: [{ u: 0, chest: 0, turn: 0, nod: 0 }, { u: 0.3, chest: 0, turn: 0 }, { u: 0.38, chest: 20 }, { u: 0.36, turn: 0 }, { u: 0.43, turn: 6 },
      { u: 0.56, turn: 6, chest: 20 }, { u: 0.64, turn: 0 }, { u: 0.7, chest: 0 }],
  },
  {
    id: '22b', title: 'Take 22b · square to the last', shot: 22, who: 'william', card: 'william-leaving',
    keys: [{ u: 0, chest: 0, turn: 0, nod: 0 }, { u: 0.4, nod: 0 }, { u: 0.45, nod: 5 }, { u: 0.5, chest: 0 }, { u: 0.55, chest: 20 },
      { u: 0.58, chest: 20 }, { u: 0.64, chest: 0, nod: 5 }, { u: 0.72, nod: 0 }],
  },
];

const ease = (t: number) => { const u = Math.min(1, Math.max(0, t)); return u * u * (3 - 2 * u); };
/** a take's controls at a point of its shot */
export function takeAt(take: Take, u: number) {
  const out = { eyes: 0, brows: 0, turn: 0, nod: 0, chest: 0 };
  for (const ch of ['eyes', 'brows', 'turn', 'nod', 'chest'] as const) {
    const ks = take.keys.filter((k) => k[ch] !== undefined);
    if (!ks.length) continue;
    // (the first key after u, and the one before it; exactly on a key, that key's value)
    const i = ks.findIndex((k) => k.u > u);
    if (i === 0) out[ch] = ks[0][ch]!;
    else if (i < 0) out[ch] = ks[ks.length - 1][ch]!;
    else { const a = ks[i - 1], b = ks[i]; out[ch] = a[ch]! + (b[ch]! - a[ch]!) * ease((u - a.u) / (b.u - a.u)); }
  }
  return out;
}

/** a shot's standing direction for a face: control weights by point of the shot, eased (face.ts) */
export interface Track { shot: number; who: 'william' | 'stranger'; keys: ({ u: number } & Record<string, number>)[] }
export const TRACKS: Track[] = [
  // (the public face: his pleasant smile through his entry's aftermath in 23, and in 25 it goes, as the draft ends)
  { shot: 23, who: 'stranger', keys: [{ u: 0, smile: 0.8 }] },
  // (the announcement: William looks up at "Next stop, Edinburgh Waverley": Astra's edit of her both-seated frame,
  // round 6, on his C1 card. Her second edit, the book closing, happens behind the seat back in front of him there)
  { shot: 21, who: 'william', keys: [{ u: 0, lookup: 0 }, { u: 0.28, lookup: 0 }, { u: 0.42, lookup: 1 }] },
  { shot: 25, who: 'stranger', keys: [{ u: 0, smile: 0.8 }, { u: 0.25, smile: 0.8 }, { u: 0.65, smile: 0 }] },
];
export function trackAt(shot: number, who: string, u: number): Record<string, number> {
  const tr = TRACKS.find((x) => x.shot === shot && x.who === who); if (!tr) return {};
  const out: Record<string, number> = {};
  for (const ch of new Set(tr.keys.flatMap((k) => Object.keys(k).filter((c) => c !== 'u')))) {
    const ks = tr.keys.filter((k) => k[ch] !== undefined);
    const i = ks.findIndex((k) => k.u > u);
    if (i === 0) out[ch] = ks[0][ch];
    else if (i < 0) out[ch] = ks[ks.length - 1][ch];
    else { const a = ks[i - 1], b = ks[i]; out[ch] = a[ch] + (b[ch] - a[ch]) * ease((u - a.u) / (b.u - a.u)); }
  }
  return out;
}

/** the attention at a point of the shot: the eyes' target now and before and how far through the saccade; and the head's
 * keys, resolved by the caller against the targets (headAt) */
export function attentionAt(keys: AttentionKey[], u: number, secs: number) {
  const looks = keys.filter((k) => k.look).sort((a, b) => a.u - b.u);
  let i = looks.findIndex((k) => k.u > u); i = i < 0 ? looks.length - 1 : i - 1;
  const now = looks[Math.max(0, i)], before = looks[Math.max(0, i - 1)];
  const sacc = Math.min(1, Math.max(0, (u - now.u) * secs / 0.15));
  return { look: now.look!, before: i > 0 ? before.look! : now.look!, sacc: ease(sacc), heads: keys.filter((k) => k.face).sort((a, b) => a.u - b.u), u, secs };
}
/** the head's orientation at u: each head key eases from the orientation on screen when it starts to its own (`angles`
 * gives a key's yaw and pitch), over its duration; a pure function of u, so seeking and playing agree */
export function headAt(heads: AttentionKey[], u: number, secs: number, angles: (k: AttentionKey) => [number, number]): [number, number] {
  let from: [number, number] = [0, 0], to: [number, number] = [0, 0], t0 = -1, d = 1e-6;
  const at = (t: number): [number, number] => { const s = t0 < 0 ? 1 : ease((t - t0) * secs / d); return [from[0] + (to[0] - from[0]) * s, from[1] + (to[1] - from[1]) * s]; };
  for (const k of heads) {
    if (k.u > u) break;
    from = at(k.u); to = angles(k); t0 = k.u; d = Math.max(1e-3, k.d ?? 0.5);
  }
  return at(u);
}
