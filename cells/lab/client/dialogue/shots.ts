/**
 * The shots the film plays, read from the production sheet (sheet.ts): each row's setup, length,
 * camera number, what we see, notes, and its dialogue and sound, which become the captions. The
 * lens comes from the Bible's rule (wides on 35mm, mediums on 50mm, close-ups on 85mm).
 */
import { SHOT_LIST, type ShotRow } from './sheet';
import { BAY_CAMS, CUE_AT, REVISED, SHOT_EDITS } from './revisions';
import { STUDY_SECS } from './study';

export type Cam = 'C1' | 'C2' | 'C3' | 'C4' | 'C5' | 'C6' | 'C7' | 'C8' | 'BOOK' | 'NOTE' | 'BLACK';
export type Setup = 'Wide' | 'Two-shot' | 'William single' | 'Stranger single' | 'Reflection' | 'Insert' | 'Platform' | 'Post';

export interface Shot {
  n: number;
  setup: Setup;
  cam: Cam;
  /** the size, as the Camera column starts */
  size: string;
  mm: number;
  /** the lens the Bible's rule gives, as written (mm may differ: revisions.ts) */
  bibleMm: number;
  /** the Camera column as played (the sheet's, or a revision's) */
  camera: string;
  secs: number;
  see: string;
  says: string[];
  note: string;
  row: ShotRow;
}

const camOf = (r: ShotRow, camera: string): Cam => {
  const m = /· (C[1-8])\s*$/.exec(camera);
  if (m) return m[1] as Cam;
  if (r.setup === 'Insert') return /notebook/i.test(r.see) ? 'NOTE' : 'BOOK';
  return 'BLACK';
};
/** the Bible's lens rule, by the size the Camera column gives */
export const lensFor = (size: string) => (/^Wide/.test(size) ? 35 : /^E?CU/.test(size) ? 85 : 50);
/** the revised rule for the cameras on the facing seats: one lens wider (revisions.ts, 'lens') */
const bayLens = (size: string) => (/^E?CU/.test(size) ? 50 : 35);

export const SHOTS: Shot[] = SHOT_LIST.map((r) => {
  const ed = REVISED ? SHOT_EDITS[r.n] ?? {} : {};
  const camera = ed.camera ?? r.camera;
  const size = camera.split(/,| ·/)[0].trim() || r.setup;
  const cam = (ed.cam as Cam | undefined) ?? camOf(r, camera);
  const bibleMm = lensFor(size);
  const mm = ed.mm ?? (REVISED && BAY_CAMS.has(cam) ? bayLens(size) : bibleMm);
  return {
    n: r.n, setup: r.setup as Setup, cam, size, mm, bibleMm, camera, secs: STUDY_SECS[r.n] ?? ed.secs ?? r.secs,
    see: ed.see ?? r.see, says: r.says ? r.says.split('\n') : [], note: r.notes, row: r,
  };
});

/** each shot's start on the film's clock */
export const STARTS: number[] = [];
let acc = 0;
for (const s of SHOTS) { STARTS.push(acc); acc += s.secs; }
export const TOTAL = acc;

export function shotAt(t: number): number {
  for (let i = SHOTS.length - 1; i >= 0; i--) if (t >= STARTS[i]) return i;
  return 0;
}

/** a speaker's name as a caption shows it: TRAIN ANNOUNCEMENT, Train announcement */
export const speaker = (who: string) => who.charAt(0) + who.slice(1).toLowerCase();

export interface Cue { from: number; to: number; who: string; text: string; sound: boolean }

/** a long line in caption-sized pieces, broken where its sentences end */
function pieces(text: string, max = 64): string[] {
  const parts = text.split(/(?<=[.?!]) +/), out: string[] = [];
  for (const p of parts) {
    const last = out.length - 1;
    if (last >= 0 && out[last].length + 1 + p.length <= max) out[last] += ' ' + p;
    else out.push(p);
  }
  return out;
}

/** captions: each shot's lines laid out across it, in proportion to their length */
export const CUES: Cue[] = [];
for (let i = 0; i < SHOTS.length; i++) {
  const s = SHOTS[i], t0 = STARTS[i];
  let who = '';
  const lines: { who: string; text: string; sound: boolean; w: number; beat: boolean }[] = [];
  for (const raw of s.says) {
    const line = raw.trim();
    if (line === '(beat)' || line === '...') { lines.push({ who: '', text: '', sound: false, w: 3.5, beat: true }); continue; }
    const m = /^([A-Z][A-Z ]*[A-Z]):[ ]*(.*)$/.exec(line);
    // a line with no name after a named one is the same speaker going on
    const text = m ? m[2] : line;
    if (m) who = m[1];
    if (!m && !who) { lines.push({ who: '', text, sound: true, w: 0, beat: false }); continue; }
    for (const p of pieces(text)) lines.push({ who, text: p, sound: false, w: p.split(/ +/).length + 2.5, beat: false });
  }
  for (const l of lines.filter((x) => x.sound)) CUES.push({ from: t0, to: t0 + Math.min(s.secs, 2.6), who: '', text: l.text, sound: true });
  const speech = lines.filter((x) => !x.sound);
  const total = speech.reduce((a, l) => a + l.w, 0);
  const anchors = REVISED ? CUE_AT[s.n] : undefined;
  if (anchors) {
    // (placed on the blocking: each sentence at its own start, held until the next or as long as it takes to say)
    const said = speech.filter((l) => !l.beat).flatMap((l) => l.text.split(/(?<=[.?!]) +/).map((text) => ({ who: l.who, text })));
    if (said.length !== anchors.length) throw new Error(`shot ${s.n}: ${said.length} sentences, ${anchors.length} cue starts`);
    said.forEach((l, k) => {
      const from = t0 + anchors[k] * s.secs, end = k + 1 < said.length ? t0 + anchors[k + 1] * s.secs : t0 + s.secs - 0.15;
      const words = l.text.split(/ +/).length;
      CUES.push({ from, to: Math.min(end - 0.06, from + 0.6 + 0.42 * words), who: l.who, text: l.text, sound: false });
    });
  } else if (total > 0) {
    const lead = 0.25, span = s.secs - lead - 0.15;
    let at = t0 + lead;
    for (const l of speech) {
      const d = (l.w / total) * span;
      if (!l.beat) CUES.push({ from: at, to: at + d - 0.08, who: l.who, text: l.text, sound: false });
      at += d;
    }
  }
}
