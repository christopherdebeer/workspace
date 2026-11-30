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
export interface Clip {
  n: number; src: [number, number]; cam?: string; mm?: number; secs?: number; frames?: Frame[];
  /** actor cards this clip uses in place of the choice by angle, from a point `from` of it (actors.ts, `forced` ones) */
  cards?: { william?: string; stranger?: string; from?: number };
  note: string;
}
export interface Cut { id: string; title: string; clips: Clip[] }

/** a span of shot n, from u0 to u1 of it, in source seconds */
const S = (n: number, u0 = 0, u1 = 1): [number, number] => { const i = n - 1; return [STARTS[i] + u0 * SHOTS[i].secs, STARTS[i] + u1 * SHOTS[i].secs]; };
const f = (sheet: 'w' | 's' | 'two', r: number, c: number, at: number): Frame => ({ file: `pf-${sheet}-r${r}c${c}.webp`, at });

export function cutB(end: 'stranger' | 'platform'): Cut {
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
  if (end === 'stranger') {
    clips.push({ n: 25, src: S(25), secs: 5.5, frames: [{ file: 'r3-25.webp', at: 0.3 }], note: 'his public face a beat longer, then it goes (Astra, round 3): the end' });
  } else {
    clips.push({ n: 25, src: S(25), frames: [{ file: 'r3-25.webp', at: 0.4 }], note: 'the Stranger after the entry' });
    clips.push({ n: 26, src: S(26), note: 'the platform: the train leaves him' });
  }
  clips.push({ n: 27, src: S(27), note: 'black' });
  return { id: `b-${end}`, title: `Cut B, ${end === 'stranger' ? 'ending on the Stranger' : 'ending on the platform'}`, clips };
}

/** the cut a page asks for (`?cut=b&end=platform`), or none: the revised film as the sheet has it */
export function cutFor(q: URLSearchParams): Cut | null {
  if (q.get('cut') !== 'b') return null;
  return cutB(q.get('end') === 'platform' ? 'platform' : 'stranger');
}

/** a cut laid out: each clip's start in cut time, and the whole length */
export function layout(cut: Cut) {
  const starts: number[] = []; let acc = 0;
  for (const c of cut.clips) { starts.push(acc); acc += c.secs ?? c.src[1] - c.src[0]; }
  return { starts, total: acc };
}
