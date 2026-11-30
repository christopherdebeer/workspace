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
 * - "More like an accountant" (20) stays on William, who likes the man despite himself;
 * - two endings (`&end=`): `stranger`, on the Stranger alone after his entry, the smile going, as the draft ends;
 *   `platform`, the train leaving William on the platform.
 * The performance frames are Sol's sheets (pf-*.webp): William, the Stranger and the two-shot, row by row.
 */
import { SHOTS, STARTS } from './shots';

export interface Frame { file: string; at: number; until?: number }
/** a travelling camera's key: at source second t, where it is, what it looks at, its lens */
export interface PathKey { t: number; eye: [number, number, number]; target: [number, number, number]; mm?: number }
export interface Clip {
  n: number; src: [number, number]; cam?: string; mm?: number; secs?: number; frames?: Frame[];
  /** actor cards this clip uses in place of the choice by angle, from a point `from` of it (actors.ts, `forced` ones) */
  cards?: { william?: string; stranger?: string; from?: number };
  /** one continuous camera through the clip, in place of the shots' (cut C): keys in source seconds, eased between */
  path?: PathKey[];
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
    { n: 20, src: S(20), cam: 'C3', mm: 50, frames: [f('w', 3, 2, 0), f('w', 3, 3, 0.6)], note: '“More like an accountant”, on William: he likes him' },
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
export function cutC(stay = false): Cut {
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

/** the cut a page asks for (`?cut=b&end=platform|stranger|exit`, `?cut=c`), or none: the revised film as the sheet has it */
export function cutFor(q: URLSearchParams): Cut | null {
  if (q.get('cut') === 'c') return cutC(q.get('end') === 'stay');
  if (q.get('cut') !== 'b') return null;
  const e = q.get('end');
  return cutB(e === 'platform' ? 'platform' : e === 'exit' ? 'exit' : 'stranger');
}

/** a cut laid out: each clip's start in cut time, and the whole length */
export function layout(cut: Cut) {
  const starts: number[] = []; let acc = 0;
  for (const c of cut.clips) { starts.push(acc); acc += c.secs ?? c.src[1] - c.src[0]; }
  return { starts, total: acc };
}
