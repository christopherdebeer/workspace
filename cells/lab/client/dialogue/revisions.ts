/**
 * What the blockout proposes to change in the production sheet. The sheet itself (sheet.ts) stays
 * verbatim; these sit over it, each with the measurement that prompted it, and the film plays them
 * by default. `?rev=0` plays the sheet as written, so the two can be compared shot by shot.
 *
 * Every number here is checked by `node cells/lab/devtools/dialogue.test.mjs`, which places each
 * shot's subject in its camera across the shot and names the framing it actually gets.
 */

/** whether the film plays the revisions (the page's `?rev=0` turns them off; a harness can set `globalThis.__dialogueRev`) */
export const REVISED: boolean = (() => {
  const g = (globalThis as { __dialogueRev?: boolean }).__dialogueRev;
  if (typeof g === 'boolean') return g;
  if (typeof location === 'undefined') return true;
  return new URLSearchParams(location.search).get('rev') !== '0';
})();

export interface Revision {
  id: string;
  title: string;
  shots: number[];
  /** what the sheet says */
  was: string;
  /** what the blockout plays instead */
  now: string;
  /** what was measured */
  why: string;
}

export const REVISIONS: Revision[] = [
  {
    id: 'lens', title: 'The lens rule, inside the bay', shots: [4, 5, 7, 8, 9, 10, 11, 12, 15, 16, 17, 18, 19, 20, 23, 25],
    was: 'Wides on 35mm, mediums and two-shots on 50mm, close-ups on 85mm.',
    now: 'For C2, C3, C4 and C7, the cameras on the facing seats: two-shots and medium close-ups on 35mm, close-ups on 50mm. 85mm stays for the inserts and the glass.',
    why: 'C2–C4 and C7 are 1.3–1.4 m from the faces, as far as the bay allows. On a full-frame sensor cropped to 2.39:1, 85mm there frames 0.25 m (a face edge to edge: an extreme close-up) and 50mm frames 0.42 m (a close-up). The sizes the sheet names need one lens wider.',
  },
  {
    id: 'window', title: 'Shot 7: where the window is', shots: [7],
    was: 'Side by side, facing forward, black window behind.',
    now: 'Side by side, facing forward, the black window at William’s shoulder.',
    why: 'C2 looks at the two men from the seat facing them, so behind them is their own seat back. The window is beside William, at the left of the frame. The wording should not lead a generation to put glass behind their heads.',
  },
  {
    id: 'exit', title: 'Shot 22: a camera that holds William leaving', shots: [22],
    was: 'Medium, static · C2.',
    now: 'Medium, static · C8, a new position: over the aisle seat one bay forward, looking back at the bay. William stands, edges out past the Stranger’s knees, and comes up the aisle past the camera on its left, towards the doors.',
    why: 'From C2 William is out of frame as soon as he stands: halfway through the shot he is 0.9 m from the lens, at the edge of the picture. C8 keeps both men in a medium shot at about 2.8 m, and William leaves past camera left, as R03 has him.',
  },
  {
    id: 'platform', title: 'Shot 26: holding William as the train pulls away', shots: [24, 25, 26],
    was: 'Medium, through the window as the train pulls away · C6 (the Stranger’s seat, looking straight out, at 50mm).',
    now: 'C6 moves to the window seat of the front bay, its lens against the glass, turned 70° towards the back of the train; still 50mm. William has walked five metres back along the platform from the doors, and stands there.',
    why: 'Looking straight out, William slides out of the side of the frame in about 2.5 s of the 6 s shot: he is wiped past, not left behind. Seen from ahead of him, nearly along the train, he stays on almost the same line of sight as it pulls away: a medium shot that shrinks to a full figure. C6 was also inside the Stranger’s head, which made the last shot his point of view; the front bay has nobody in it.',
  },
  {
    id: 'arrival', title: 'Shots 21–22: the arrival as an ellipsis', shots: [21, 22],
    was: 'The train slows from 65 km/h to a stop within shot 21 (5 s).',
    now: 'The cut into 21 skips time: the train is already slowing, at 29 km/h, and brakes at 1 m/s² to stop 3 s into shot 22, while William is getting up.',
    why: 'Stopping from 18 m/s in 5 s is 3.6 m/s², about three times a service brake, and shot 22 then opened with the train already still. An announcement for the next stop comes minutes before it anyway.',
  },
  {
    id: 'pace', title: 'Shots 10 and 18: time to say the lines', shots: [10, 18],
    was: 'Shot 10: 8 s for 28 words. Shot 18: 10 s for 27 words with three pauses.',
    now: 'Shot 10: 11 s. Shot 18: 12 s. The film runs 2:24 instead of 2:19.',
    why: '28 words in 8 s is 3.5 words a second; easy and unbothered is nearer 2.5. The ledger line needs its pauses.',
  },
  {
    id: 'cues', title: 'Shots 6 and 22: the lines where the blocking puts them', shots: [6, 22],
    was: 'Each shot’s lines spread evenly across it from its first frame: the Stranger says “Oh... excuse me” while still walking up the aisle, 1.5 m short of the bay, and William answers while he is still on his way; in 22 William says “This is where my trip ends. Good evening.” as one line over the whole shot, the last of it after he has passed the Stranger and gone.',
    now: 'Lines placed on the blocking. 6: “Oh...” as the Stranger stops beside the bay, “excuse me” as he turns to sit, William’s “Hmm?” as he glances up and “It’s fine” as the Stranger lowers himself in. 22: “Um...” still seated, “This is where my trip ends” as he stands, “Good evening” as he edges past the Stranger’s knees.',
    why: '“Excuse me” asks for the seat: it is said at the seat. A goodbye is said to someone, at arm’s length, not over a shoulder from the aisle.',
  },
  {
    id: 'voices', title: 'Shots 6, 11, 15 and 19: long enough for the recorded lines', shots: [6, 11, 15, 19],
    was: 'Shot 6: 6 s. Shot 11: 3 s. Shot 15: 12 s. Shot 19: 3 s. With the cast recorded (William, Bob; the Stranger, Brooks), “Oh... excuse me” and “Hmm? It’s fine” overlapped in 6; “Um, well, I’ve been a bit distracted” is 3.3 s in a 3 s shot; “Urgh... Work, I guess...” ran 1.3 s past the end of 15, even with its pauses tightened.',
    now: 'Shot 6: 7.5 s (his line as he arrives at the bay, William’s as he lowers himself in). Shot 11: 4 s. Shot 15: 14.5 s. Shot 19: 3.5 s. The film runs 2:29.',
    why: 'The voices set the pace once there are voices: the cut makes room for the lines as said, as it made room in 10 and 18 for the lines as written.',
  },
  {
    id: 'watch', title: 'Shots 7 and 8: the Stranger looks at the man he talks to', shots: [7, 8],
    was: 'The Stranger faces straight ahead in 7 and 8, and turns his head to William only from 10, while asking “So what you reading, eh?” and saying “So... I’ve been watching you.”',
    now: 'His head is turned to William from 7, the first thing he says once seated. William stays on his book until “I’ve been watching you” turns him (9).',
    why: 'The line is about watching; said facing the seat in front, it isn’t. The C2 card was already made that way: his attention on William at screen left.',
  },
];

/** where a shot's spoken lines start, as fractions of the shot (revised only): each sentence in order, one u each,
 * in place of the even spread; a sentence ends at the next one's start, or as long as it takes to say */
export const CUE_AT: Record<number, number[]> = {
  6: [0.53, 0.6, 0.78, 0.86],
  22: [0.04, 0.14, 0.42],
};

/** the cameras on the facing seats, 1.3–1.4 m from the faces */
export const BAY_CAMS = new Set(['C2', 'C3', 'C4', 'C7']);

/** per shot, what the revisions change (secs, the camera, the lens, the words) */
export interface ShotEdit { secs?: number; cam?: string; camera?: string; see?: string; mm?: number }
export const SHOT_EDITS: Record<number, ShotEdit> = {
  7: { see: 'Side by side, facing forward, the black window at William’s shoulder.' },
  6: { secs: 7.5 },
  10: { secs: 11 },
  11: { secs: 4 },
  15: { secs: 14.5 },
  19: { secs: 3.5 },
  18: { secs: 12 },
  22: { cam: 'C8', camera: 'Medium, static · C8' },
  // (the book's insert over his right shoulder, on 50 mm: both pages, both thumbs and his lap, so a picture made over
  // its plate has the hands that hold the book to hold on to; on 85 it was a page and a thumb)
  3: { mm: 50, camera: 'CU, static, over his right shoulder · insert' },
  14: { mm: 50, camera: 'CU, static, over his right shoulder · insert' },
};

/** the revisions that touch a shot */
export const revisionsFor = (n: number) => (REVISED ? REVISIONS.filter((r) => r.shots.includes(n)) : []);
