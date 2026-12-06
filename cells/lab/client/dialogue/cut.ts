/**
 * Cuts: the film re-edited without re-blocking it. A cut is an edit decision list of clips, each a span of the
 * revised film's own timeline (`src`, seconds), seen through its own shot's camera or another (`cam`), played at
 * its own speed or held longer (`secs`), and, in the Projected pass, shown as a sequence of performance frames
 * where there are some (`frames`, each from a point `at` of the clip). The blocking, the voices, the carriage's
 * sound and the captions all run on the source clock, so whatever the order, a line is said where it was said.
 *
 * Cut B (`?cut=b`, from the review of the first cut against the 2009 draft, and what the director kept):
 * - it keeps cut A's opening, the glass (1) and the wide with the Stranger watching (2), each held longer: 8 s and 9 s;
 * - it starts close to the brush: the book, William, and then the wide, the Stranger leaning in to ask and lowering
 *   himself into the seat beside William with every other seat empty;
 * - it stays in the two-shot through "I've been watching you" (8): William's eyes go first, his head after (9);
 * - his going back to the page (14) is held long enough to be rude;
 * - the ledger speech (18) plays over William's face, not on a push in to the Stranger;
 * - "More like an accountant" (20) stays on William, who likes the man despite himself, held a beat after the line;
 * - a held clip pauses the event (no line slows, nobody's blocking creeps) while life goes on: blinks, the heads'
 *   drift, the ride, the train's sound (`hold`, clipTime);
 * - two endings (`&end=`): `stranger`, on the Stranger alone after his entry, the smile going, as the draft ends;
 *   `platform`, the train leaving William on the platform.
 * The performance frames are Sol's sheets (pf-*.webp): William, the Stranger and the two-shot, row by row.
 */
import { CUES, SHOTS, STARTS } from './shots';

export interface Frame { file: string; at: number; until?: number }
/** a travelling camera's key: at source second t, where it is, what it looks at, its lens */
export interface PathKey { t: number; eye: [number, number, number]; target: [number, number, number]; mm?: number }
export interface Clip {
  /**
   * `src`, the span of the event it shows (source seconds: what happens and what's heard); `secs`, how long it's on
   * screen. Longer than its span, it's held: the event pauses (no line is said, nobody's blocking moves) while life
   * goes on (blinks, breath, the heads' drift, the ride, the train's sound), at `hold` (a point of its span, 0–1; by
   * default its end), moved off any line it would fall in. `stretch` slows the event instead (slow motion).
   * `picture`: the picture taken from another moment of the event, this many seconds off (a cutaway, a reaction
   * stolen from elsewhere) while the sound stays on the event: what's heard never jumps.
   */
  n: number; src: [number, number]; cam?: string; mm?: number; secs?: number; frames?: Frame[]; hold?: number; stretch?: boolean; picture?: number;
  /**
   * a generated take in place of the projection (cut G): the video file, muted (the film speaks its own recorded
   * lines), and where its lips are: `speech`, the second in the video where the generated delivery of the clip's first
   * line starts (measured from the video's own audio), so the video is offset to put it on that line's cue. Without a
   * line, `offset` (seconds into the video at the clip's start, default 0).
   */
  video?: { file: string; speech?: number | number[]; offset?: number; fps?: number };
  /** actor cards this clip uses in place of the choice by angle, from a point `from` of it (actors.ts, `forced` ones) */
  cards?: { william?: string; stranger?: string; from?: number };
  /** one continuous camera through the clip, in place of the shots' (cut C): keys in source seconds, eased between */
  path?: PathKey[];
  /** the camera turns to keep someone in view (the study's platform: a passenger watching William as the train leaves):
   * from the path's aim toward where he was `lag` seconds ago, at most `max` degrees */
  follow?: { who: 'william'; lag: number; max: number };
  note: string;
}
export interface Cut { id: string; title: string; clips: Clip[] }

/** a path's camera at source second t */
export function pathAt(path: PathKey[], t: number) {
  const ease = (x: number) => { const u = Math.min(1, Math.max(0, x)); return u * u * (3 - 2 * u); };
  let i = path.findIndex((k) => k.t > t);
  if (i < 0) i = path.length; if (i === 0) i = 1;
  const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i)], k = b.t > a.t ? ease((t - a.t) / (b.t - a.t)) : 0;
  const L = (x: number[], y: number[]) => x.map((v, j) => v + (y[j] - v) * k) as [number, number, number];
  return { eye: L(a.eye, b.eye), target: L(a.target, b.target), mm: (a.mm ?? 35) + ((b.mm ?? 35) - (a.mm ?? 35)) * k };
}

/** where a held clip's pause falls (source seconds), off any spoken line */
export function pauseAt(c: Clip): number {
  const [a, b] = c.src;
  let p = a + (c.hold ?? 1) * (b - a);
  for (let i = 0; i < 4; i++) {
    const cue = CUES.find((x) => !x.sound && x.text && p > x.from + 1e-3 && p < x.to - 1e-3);
    if (!cue) break;
    p = cue.to <= b ? cue.to : cue.from >= a ? cue.from : p;
    if (p === cue.to || p === cue.from) continue;
    break;
  }
  return Math.min(b, Math.max(a, p));
}
/** a clip at x seconds into it: the event's time (`ets`, sound and lines), the picture's (`pts`), and whether it's held */
export function clipTime(c: Clip, x: number): { ets: number; pts: number; held: boolean } {
  const [a, b] = c.src, L = b - a, dur = c.secs ?? L;
  let ets: number, held = false;
  if (c.stretch || dur < L) ets = a + (x / dur) * L;
  else { const p = pauseAt(c) - a, E = dur - L; if (x < p) ets = a + x; else if (x < p + E) { ets = a + p; held = true; } else ets = a + x - E; }
  ets = Math.min(b - 1e-4, Math.max(a, ets));
  return { ets, pts: ets + (c.picture ?? 0), held };
}
/** the inverse: x seconds into the clip where the event is at `ets` (the pause's start, if it's held there) */
export function clipX(c: Clip, ets: number): number {
  const [a, b] = c.src, L = b - a, dur = c.secs ?? L, e = ets - a;
  if (c.stretch || dur < L) return (e / L) * dur;
  const p = pauseAt(c) - a;
  return e <= p ? e : e + (dur - L);
}

/** a span of shot n, from u0 to u1 of it, in source seconds */
const S = (n: number, u0 = 0, u1 = 1): [number, number] => { const i = n - 1; return [STARTS[i] + u0 * SHOTS[i].secs, STARTS[i] + u1 * SHOTS[i].secs]; };
const f = (sheet: 'w' | 's' | 'two', r: number, c: number, at: number): Frame => ({ file: `pf-${sheet}-r${r}c${c}.webp`, at });

export function cutB(end: 'stranger' | 'platform' | 'exit'): Cut {
  const clips: Clip[] = [
    { n: 1, src: S(1), secs: 8, note: 'the black glass, held: the train before anyone in it' },
    { n: 2, src: S(2), secs: 9, note: 'the carriage, nearly empty, held: the Stranger watching William from across it' },
    { n: 3, src: S(3), note: 'the book' },
    { n: 4, src: S(4), note: 'William reading' },
    { n: 6, src: S(6, 0.45, 1), frames: [{ file: 'r3-06-lean.webp', at: 0.12 }, { file: 'r3-06-sit.webp', at: 0.72 }], note: 'the brush, in the wide, every other seat empty: he leans in to ask, then lowers himself in beside him (Astra, round 3)' },
    { n: 7, src: S(7), note: 'the two-shot' },
    { n: 8, src: S(8), cam: 'C2', mm: 35, cards: { william: 'william-heard', from: 0.5 }, note: '“I’ve been watching you” held in the two-shot: his eyes go first (Astra’s card, round 3)' },
    { n: 9, src: S(9), note: 'and his head: “Excuse me!?”' },
    { n: 10, src: S(10), frames: [f('s', 1, 1, 0), f('s', 1, 2, 0.35), f('s', 1, 3, 0.75)], note: 'the Stranger explains, hoping to be known' },
    { n: 11, src: S(11), note: 'William, distracted' },
    { n: 12, src: S(12), cam: 'C3', mm: 50, frames: [f('w', 2, 1, 0), f('w', 2, 2, 0.5)], note: '“I can imagine” on William' },
    { n: 13, src: S(13), note: 'the glass' },
    { n: 14, src: S(14), secs: 5, note: 'back to the page, held until it’s rude' },
    { n: 15, src: S(15), note: 'the two-shot' },
    { n: 16, src: S(16), frames: [f('s', 2, 2, 0), f('s', 2, 3, 0.35), f('s', 2, 1, 0.62)], note: '“Life, it’ll kill ya”, then the intimate claim' },
    { n: 17, src: S(17), note: '“I doubt it.”' },
    { n: 18, src: S(18), cam: 'C3', mm: 50, frames: [f('w', 1, 3, 0), f('w', 2, 1, 0.3), f('w', 2, 2, 0.55), f('w', 2, 3, 0.8)], note: 'the ledger speech over William’s face' },
    { n: 19, src: S(19), frames: [f('w', 3, 1, 0)], note: '“You some kind of philosopher?”' },
    { n: 20, src: S(20), secs: 6.5, cam: 'C3', mm: 50, frames: [f('w', 3, 2, 0), f('w', 3, 3, 0.6)], note: '“More like an accountant”, on William: he likes him; held a beat after the line (the event paused, life going on) to see it land' },
    { n: 21, src: S(21), note: 'the announcement' },
    { n: 22, src: S(22, 0, 0.7), frames: [{ file: 'r3-22-a.webp', at: 0.514, until: 0.943 }], note: '“Good evening”: he squeezes past the man who owes him the apology (Astra, round 3); cut as he clears him, before he turns up the aisle to the lens' },
    { n: 23, src: S(23), frames: [f('s', 3, 1, 0)], note: 'the Stranger alone' },
    { n: 24, src: S(24), note: 'the entry' },
  ];
  if (end === 'exit') {
    // (the platform without the Stranger's ending: from William clearing him straight to the platform; no notebook, no
    // smile going. The same decision as cut C, found outside rather than accompanied there. 23 and 24, the Stranger
    // alone and his entry, come out of the shared list)
    clips.splice(clips.findIndex((c) => c.n === 23), 2);
    clips.push({ n: 26, src: S(26), note: 'the platform: the train leaves him' });
    clips.push({ n: 27, src: S(27), note: 'black' });
    return { id: 'b-exit', title: 'Cut B, straight to the platform', clips };
  }
  if (end === 'stranger') {
    clips.push({ n: 25, src: S(25), secs: 5.5, frames: [{ file: 'r3-25.webp', at: 0.3 }], note: 'his public face a beat longer, then it goes (Astra, round 3): the end' });
  } else {
    clips.push({ n: 25, src: S(25), frames: [{ file: 'r3-25.webp', at: 0.4 }], note: 'the Stranger after the entry' });
    clips.push({ n: 26, src: S(26), note: 'the platform: the train leaves him' });
  }
  clips.push({ n: 27, src: S(27), note: 'black' });
  return { id: `b-${end}`, title: `Cut B, ${end === 'stranger' ? 'ending on the Stranger' : 'ending on the platform'}`, clips };
}

/**
 * Cut C (Sol's): the empty seat opposite. One camera, the whole scene, from the aisle end of the empty facing bench
 * at seated eye height on 35 mm (where C2, C3 and C4 stand, so most of it runs through angles the cards were made
 * for). It travels about a seat's width along the bench, pans, and rests. Then it leaves with William.
 * - It begins on William reading. The Stranger gets up and comes down the aisle out of frame; his coat enters from the
 *   aisle side and he sits before we've had a good look at him. "I've been watching you" lands on a quiet opening
 *   we've just sat through: we learn he was watching when William does.
 * - It eases back to an untidy two-shot as he sits, more room on William's side, and holds through "watching you".
 * - When William breaks to his book after "Do I know you?", it moves toward the window end: his shoulder, the page,
 *   the glass. It stays on his side of the two-shot through the ledger and "accountant".
 * - On "Good evening" it slides back to the aisle end to keep the gap between his body and the Stranger's knees,
 *   catches his shoulder as he clears the seat, turns with him toward the vestibule (the Stranger falls out of frame
 *   on the way), and travels a little way down the aisle behind him. Seat backs and the door jamb cost us sight of
 *   him. It comes level with a window and finds him on the platform, bag on his shoulder, and rests there. The train
 *   makes the last move. Black while he's still plainly there, the train carrying on under it.
 */
export function cutC(stay: boolean | 'notebook' = false): Cut {
  const B = -0.05, H = 1.25;
  const path: PathKey[] = [
    { t: 14, eye: [B, H, 0.6], target: [-1.38, 1.18, 0.98] },               // William reading; the empty aisle seat beside him
    { t: 24.6, eye: [B, H, 0.6], target: [-1.38, 1.18, 0.98] },
    { t: 27.8, eye: [-0.02, H, 0.66], target: [-1.4, 1.22, 0.84] },          // ease back and pan as the coat comes in: the two-shot
    { t: 71.2, eye: [-0.02, H, 0.66], target: [-1.4, 1.22, 0.84] },          // held: "watching you", "I can imagine", "Do I know you?"
    { t: 74.2, eye: [B, 1.24, 0.98], target: [-1.3, 1.06, 1.0] },            // he breaks to his book: the window end, shoulder, page, glass
    { t: 77.5, eye: [B, 1.24, 0.98], target: [-1.3, 1.06, 1.0] },
    { t: 81, eye: [B, H, 0.9], target: [-1.4, 1.22, 0.86] },                 // William's side of the two-shot, the ledger, "accountant"
    { t: 124.9, eye: [B, H, 0.9], target: [-1.4, 1.22, 0.86] },
    { t: 125.9, eye: [B, H, 0.55], target: [-1.3, 1.22, 0.74] },             // he stands: back to the aisle end, the gap at the knees
    { t: 127.3, eye: [B, H, 0.55], target: [-1.0, 1.3, 0.25] },              // his shoulder as he clears the seat
    { t: 128.6, eye: [0.0, 1.27, 0.5], target: [1.6, 1.35, -0.1] },          // he passes us in the aisle; we turn with him (the Stranger falls out of frame)
    { t: 130.0, eye: [0.0, 1.4, 0.2], target: [3.2, 1.38, 0.2] },            // up and into the aisle behind him (round 6: the forward view)
    { t: 132.2, eye: [1.5, 1.42, 0.25], target: [4.8, 1.33, 0.6] },          // a little way down it; seat backs, the door jamb, we lose him
    { t: 134.6, eye: [2.9, 1.32, 0.95], target: [1.0, 1.4, 2.6] },           // level with a window: he's on the platform
    { t: 137, eye: [3.3, 1.27, 1.15], target: [0.6, 1.42, 2.35] },           // and rests, at the front bay's window. The train makes the last move.
  ];
  // (the camera that stays (the second review's alternative): it never leaves its seat. It keeps the gap at the knees
  // as William squeezes out, lets him go out of frame, and holds on the Stranger beside the empty seat until black;
  // the absence William leaves becomes the last image)
  if (stay) {
    const k = path.findIndex((p) => p.t === 125.9);
    path.splice(k + 1, path.length, { t: 127.3, eye: [B, H, 0.55], target: [-1.25, 1.24, 0.6] }, { t: 130, eye: [B, H, 0.7], target: [-1.4, 1.2, 0.78] }, { t: 132.4, eye: [B, H, 0.7], target: [-1.4, 1.2, 0.78] });
    // (with the notebook, take 232: the camera has settled on the Stranger by the time 23 begins; from there the take
    // plays, from the same seat: he sits alone beside the empty place, writes a line, shakes his head; then black)
    if (stay === 'notebook') return {
      id: 'c-stay-note', title: 'Cut C, the camera stays, with the notebook',
      clips: [
        { n: 4, src: [14, 129.5], path, note: 'one camera from the empty facing seat; when William leaves, it stays with the Stranger and the empty seat' },
        { n: 23, src: [129.5, 139.5], video: vid('g232'), note: 'take 232, from the same seat: the Stranger alone, the notebook, the head shake' },
        { n: 27, src: [145.5, 149.5], note: 'black' },
      ],
    };
    return {
      id: 'c-stay', title: 'Cut C, the camera stays',
      clips: [
        { n: 4, src: [14, 132.4], path, note: 'one camera from the empty facing seat; when William leaves, it stays with the Stranger and the empty seat, and goes to black before he reaches for his notebook' },
        { n: 27, src: [145.5, 149.5], note: 'black' },
      ],
    };
  }
  return {
    id: 'c', title: 'Cut C, the empty seat opposite',
    clips: [
      { n: 4, src: [14, 141.8], path, note: 'one camera from the empty facing bench: William, the Stranger arriving, the scene, the exit, the platform' },
      { n: 27, src: [145.5, 149.5], note: 'black, the train carrying on' },
    ],
  };
}

/**
 * cut G: the sheet's shots in order, each on its own camera, with the generated takes where there are winners (the
 * generation channel's verdicts, research.md 7o): blocked-out start and end frames plus identity references, the beats
 * timed in the prompt. The rest stay the projection until their takes land.
 */
/** (`until`: the shot ends at this point of its span, where a take must stop short: 26 before William leaves the frame) */
/**
 * Cut G's take per shot: derived from the takes ledger (static/dialogue/takes.json, written with takes-g.ts by
 * devtools/takes/ledger.mjs), never written by hand. `speech`: the take's generated onset of the clip's first line, or
 * of each line in turn (a list: the video is eased between them so each line's lips start on its cue). `until`: the
 * shot ends at this point of its span, where a take must stop short (26, before William leaves the frame).
 */
import TAKES_G_JSON, { TAKES_BY_ID } from './takes-g';
/** a take from the ledger as a clip's video (by id); `takes=0` on the page leaves the engine's rehearsal in its place */
const useTakes = () => typeof location === 'undefined' || new URLSearchParams(location.search).get('takes') !== '0';
const vid = (id: string, offset?: number): Clip['video'] | undefined => { const t = TAKES_BY_ID[id]; return t && useTakes() ? { file: t.file, ...(t.speech !== undefined ? { speech: t.speech } : {}), ...((offset ?? t.offset) ? { offset: offset ?? t.offset } : {}), fps: t.fps } as Clip['video'] : undefined; };
/**
 * Each take's frame rate (`fps`; every take so far is 24), and an editorial option to start its shot early (`lead`):
 * the frame of the take where the shot would begin instead, to let a turn play that cut G's alignment enters after
 * (shot 9: William looks up and turns between frames 24 and 36; aligned on his line, cut G enters at frame 47).
 * Measured in the take's own frames (devtools/takes/tools/turns.py), never in the screened cut.
 */
export interface TakeG { id: string; file: string; fps?: number; speech?: number | number[]; offset?: number; until?: number; provisional?: boolean; lead?: { frame: number; why: string } }
export const TAKES_G: Record<number, TakeG> = TAKES_G_JSON as never;

/**
 * Where a clip's take is at x seconds into the clip: the take's time `t` (and its `frame`, shown from frame/fps to
 * (frame+1)/fps), and the playback `rate`. Lips anchor the alignment: the take's generated onset of each line is put on
 * that line's cue in the film; between two anchors the take is eased (rate ≠ 1), outside them it runs at speed.
 * Without a line, `offset` places it. The player and the takes ledger both use this one function.
 */
export function takeFrameAt(c: Clip, x: number): { t: number; frame: number; rate: number } {
  const v = c.video!, fps = (v as TakeG).fps ?? 24;
  const out = (t: number, rate = 1) => ({ t: Math.max(0, t), frame: Math.floor(Math.max(0, t) * fps + 1e-6), rate });
  const on = v.speech === undefined ? [] : Array.isArray(v.speech) ? v.speech : [v.speech];
  const cues = CUES.filter((k) => !k.sound && k.text && k.from >= c.src[0] - 1e-3 && k.from < c.src[1]);
  const pts: [number, number][] = [];
  for (let k = 0; k < Math.min(on.length, cues.length); k++) pts.push([clipX(c, cues[k].from), on[k]]);
  if (!pts.length) return out((v.offset ?? 0) + x);
  if (pts.length === 1 || x <= pts[0][0]) return out(pts[0][1] + x - pts[0][0]);
  let k = 0; while (k + 2 < pts.length && x > pts[k + 1][0]) k++;
  const [a, b] = [pts[k], pts[k + 1]];
  if (x >= b[0] && k + 2 >= pts.length) return out(b[1] + x - b[0]);
  const rate = (b[1] - a[1]) / Math.max(1e-3, b[0] - a[0]);
  return out(a[1] + (x - a[0]) * rate, rate);
}

/** a take's frame shown at its centre (a seek to a frame's edge can land on either neighbour) */
export const frameTime = (frame: number, fps = 24) => (frame + 0.5) / fps;

/**
 * Cut G. `leads`: shots to start early, seconds taken from the end of the shot before (`?cut=g&lead=9`, the take's
 * own option; `&lead=9:1.2`, seconds). The sound stays on the event, so the previous shot's line carries on under the
 * new picture (a J-cut); the previous shot keeps at least half a second.
 */
export function cutG(leads: Record<number, number> = {}): Cut {
  const clips: Clip[] = SHOTS.filter((s) => s.n <= 26).map((s) => ({ n: s.n, src: S(s.n, 0, TAKES_G[s.n]?.until ?? 1), video: TAKES_G[s.n], note: TAKES_G[s.n] ? 'generated take' : 'projection (no take yet)' }));
  const applied: string[] = [];
  for (const [n, want] of Object.entries(leads)) {
    const k = clips.findIndex((c) => c.n === Number(n));
    if (k < 1 || !(want > 0)) continue;
    const prev = clips[k - 1], L = Math.min(want, prev.src[1] - prev.src[0] - 0.5);
    if (L <= 0) continue;
    clips[k] = { ...clips[k], src: [clips[k].src[0] - L, clips[k].src[1]], note: `${clips[k].note}; starts ${L.toFixed(2)} s early, over the end of shot ${prev.n}` };
    clips[k - 1] = { ...prev, src: [prev.src[0], prev.src[0] + (prev.src[1] - prev.src[0]) - L] };
    applied.push(`${n}`);
  }
  return applied.length
    ? { id: 'g-turn', title: `Cut G, shot${applied.length > 1 ? 's' : ''} ${applied.join(', ')} starting early`, clips }
    : { id: 'g', title: 'Cut G: the generated takes', clips };
}
/** the leads a page asks for: `9` (the take's own option, its `lead` frame), `9:1.2` (seconds), comma separated */
export function leadsFrom(spec: string | null): Record<number, number> {
  const out: Record<number, number> = {};
  if (!spec) return out;
  const base = cutG();
  for (const part of spec.split(',')) {
    const [n, secs] = part.split(':').map(Number), tk = TAKES_G[n];
    if (!tk) continue;
    if (secs) { out[n] = secs; continue; }
    const c = base.clips.find((x) => x.n === n);
    if (!tk.lead || !c?.video) continue;
    out[n] = takeFrameAt(c, 0).t - tk.lead.frame / (tk.fps ?? 24);
  }
  return out;
}
/** the takes that have a start-early option: the cut G variant that uses them all */
export const cutGTurns = () => cutG(leadsFrom(Object.entries(TAKES_G).filter(([, v]) => v.lead).map(([n]) => n).join(',')));

/**
 * The passenger study's cut (`?study=passenger&cut=p&exit=wide|thumb`, study.ts): cut G as it stands, but the window
 * held half a minute in the engine (shot 1, no take: the take was made for five seconds of black glass), then one of
 * two exits auditioned from the same opening: the wide of the Stranger watching (2), which tells us how to read what
 * we've just seen, or William's thumb on the page (3, 2 left out), which lets the impression stay uncertain. At the
 * end, straight from William leaving (22) to the platform (23-25 left out: no return to the Stranger), half a minute
 * aboard, the camera keeping him in view as the train leaves him; then black with the train under it (27).
 */
export function cutStudy(exit: 'wide' | 'thumb'): Cut {
  const g = cutG().clips;
  const at26 = S(26)[0], X = SEAT_W_X;
  const clips: Clip[] = [];
  // (the window: from William's seat, looking out and a little back, so the glass holds his own face at the edge and,
  // further back across the aisle, the Stranger, while the outside fills the frame. `&ste=x,y,z&stt=x,y,z&stm=mm`
  // try another camera)
  const qp = typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search);
  const v3 = (k: string, d: [number, number, number]) => (qp.get(k)?.split(',').map(Number) as [number, number, number] | undefined) ?? d;
  const winEye = v3('ste', [X - 0.1, 1.25, 1.12]), winAim = v3('stt', [X - 0.95, 1.27, 3.4]), winMm = Number(qp.get('stm') ?? 28);
  const pe = v3('spe', [X, 1.24, 1.24]), pt = v3('spt', [X + 0.6, 1.2, 3.4]);
  for (const c of g) {
    // (\`&open=pan\`: the gaze starts forward and out, on the scenery and the train's movement alone, holds 3 s, then
    // turns slowly back over 12 s until the glass holds the carriage behind: the reflections come into view by the turn,
    // not from the first frame. It arrives at the window's framing by 15 s, where the second half of the window begins)
    if (c.n === 1) {
      const t0 = S(1)[0], pan = qp.get('open') === 'pan';
      const engine: Clip = pan
        ? { n: 1, src: S(1), path: [{ t: t0, eye: winEye, target: v3('sto', [X + 0.85, 1.36, 3.4]), mm: winMm }, { t: t0 + 3, eye: winEye, target: v3('sto', [X + 0.85, 1.36, 3.4]), mm: winMm }, { t: t0 + 15, eye: winEye, target: winAim, mm: winMm }],
            note: 'the window: the scenery first, then the gaze turns back to the carriage in the glass (engine)' }
        : { n: 1, src: S(1), path: [{ t: t0, eye: winEye, target: winAim, mm: winMm }], note: 'the window, held: something outside to follow, then the carriage in the glass (engine)' };
      // (round 2's takes: 15 (the pan) or 13 (from 4.7 s: its first seconds still show the grey stand-in, so the engine
      // holds the window until then), and 14 for the second half, which follows either: 13 and 15 end on the same frame)
      if (!useTakes()) { clips.push(engine); continue; }
      if (pan) clips.push({ n: 1, src: [t0, t0 + 15], video: vid('g15'), note: 'the window, take 15: the scenery first, the gaze turning to the carriage in the glass' });
      else clips.push({ ...engine, src: [t0, t0 + 4.7], note: 'the window (engine), until take 13 is clean' }, { n: 1, src: [t0 + 4.7, t0 + 15], video: vid('g13'), note: 'the window, take 13 (from 4.7 s): both men faint in the glass' });
      clips.push({ n: 1, src: [t0 + 15, S(1)[1]], video: vid('g14'), note: 'the window, take 14: the darker stretch, then lights again' });
    }
    else if (c.n === 2 && exit === 'thumb') continue;
    else if (c.n >= 23 && c.n <= 25) continue;
    else if (c.n === 14 && useTakes()) clips.push({ n: 14, src: S(14), secs: 8, video: vid('g143'), note: 'take 143: back to the page, held on the two-shot: the Stranger stays (the event paused, life going on)' });
    else if (c.n === 26) {
      const engine: Clip = { n: 26, src: S(26), note: 'the platform, aboard: William walking; the train keeps level with him, then leaves him (engine)',
        path: [{ t: at26, eye: pe, target: pt, mm: Number(qp.get('spmm') ?? 28) }], follow: { who: 'william', lag: 0.5, max: Number(qp.get('spm') ?? 55) } };
      // (take 263 for the first 14.5 s (in its last 0.3 s it turns him back into the end frame's grey stand-in); the
      // engine after it (264 failed: its stand-in was never replaced))
      if (!useTakes()) clips.push(engine);
      else clips.push({ n: 26, src: [at26, at26 + 14.5], video: vid('g263'), note: 'the platform, take 263: William walking, the train keeping level with him' }, { ...engine, src: [at26 + 14.5, S(26)[1]], note: 'the platform (engine): the train leaves him' });
    }
    else clips.push(c);
  }
  clips.push({ n: 27, src: S(27), note: 'black, the train going on under it, before the first credit' });
  return { id: exit === 'thumb' ? 'p-thumb' : 'p-wide', title: `The passenger study${qp.get('open') === 'pan' ? ' (the window turning to the glass)' : ''}, out of the window to ${exit === 'thumb' ? 'the thumb' : 'the wide'}`, clips };
}
/** (William's seat along the train: where our window is in the study's ending; world.ts SEAT_W) */
/** (the middle of William's bay window along the train, where our window is in the study's ending: world.ts STUDY_WINDOW_X) */
const SEAT_W_X = -5.5 + 2 * 1.9 + 1.9 / 2;

/** the cut a page asks for (`?cut=b&end=platform|stranger|exit`, `?cut=c`, `?cut=g`), or none: the revised film as the sheet has it */
export function cutFor(q: URLSearchParams): Cut | null {
  if (q.get('cut') === 'p') return cutStudy(q.get('exit') === 'thumb' ? 'thumb' : 'wide');
  if (q.get('cut') === 'g') return cutG(leadsFrom(q.get('lead')));
  if (q.get('cut') === 'c') return cutC(q.get('end') === 'stay-notebook' ? 'notebook' : q.get('end') === 'stay');
  if (q.get('cut') !== 'b') return null;
  const e = q.get('end');
  const b = cutB(e === 'platform' ? 'platform' : e === 'exit' ? 'exit' : 'stranger');
  // (the pilot's second view, `&pilotcam=C2`: 19 and 20 through another camera (the two-shot), to see whether the
  // performance travels; Sol's frames are for C3, so they're left out there)
  // (round 2: William's face under the ledger speech (182) and on "accountant" (202), the takes cut B's choice asked for)
  b.clips = b.clips.map((c) => (c.n === 18 && vid('g182') ? { ...c, video: vid('g182'), note: `${c.note} (take 182)` } : c.n === 20 && vid('g202') ? { ...c, video: vid('g202'), note: `${c.note} (take 202)` } : c));
  const pc = q.get('pilotcam');
  if (pc) b.clips = b.clips.map((c) => (c.n === 19 || c.n === 20 ? { ...c, cam: pc, mm: SHOTS.find((x) => x.cam === pc)?.mm ?? 50, frames: undefined, note: `${c.note} (through ${pc})` } : c));
  // (`&camfor=14:C2,18:C2`: any of its shots through another camera, for a request's frames or a comparison)
  for (const part of (q.get('camfor') ?? '').split(',').filter(Boolean)) {
    const [n, cam] = part.split(':');
    b.clips = b.clips.map((c) => (c.n === Number(n) ? { ...c, cam, mm: SHOTS.find((x) => x.cam === cam)?.mm ?? 50, frames: undefined, note: `${c.note} (through ${cam})` } : c));
  }
  return b;
}

/** a cut laid out: each clip's start in cut time, and the whole length */
export function layout(cut: Cut) {
  const starts: number[] = []; let acc = 0;
  for (const c of cut.clips) { starts.push(acc); acc += c.secs ?? c.src[1] - c.src[0]; }
  return { starts, total: acc };
}
