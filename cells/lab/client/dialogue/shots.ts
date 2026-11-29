/**
 * The shots the film plays, read from the production sheet (sheet.ts): each row's setup, length,
 * camera number, what we see, notes, and its dialogue and sound, which become the captions. The
 * lens comes from the Bible's rule (wides on 35mm, mediums on 50mm, close-ups on 85mm).
 */
import { SHOT_LIST, type ShotRow } from './sheet';

export type Cam = 'C1' | 'C2' | 'C3' | 'C4' | 'C5' | 'C6' | 'C7' | 'BOOK' | 'NOTE' | 'BLACK';
export type Setup = 'Wide' | 'Two-shot' | 'William single' | 'Stranger single' | 'Reflection' | 'Insert' | 'Platform' | 'Post';

export interface Shot {
  n: number;
  setup: Setup;
  cam: Cam;
  /** the size, as the Camera column starts */
  size: string;
  mm: number;
  secs: number;
  see: string;
  says: string[];
  note: string;
  row: ShotRow;
}

const camOf = (r: ShotRow): Cam => {
  const m = /· (C[1-7])\s*$/.exec(r.camera);
  if (m) return m[1] as Cam;
  if (r.setup === 'Insert') return /notebook/i.test(r.see) ? 'NOTE' : 'BOOK';
  return 'BLACK';
};
/** the Bible's lens rule, by the size the Camera column gives */
export const lensFor = (size: string) => (/^Wide/.test(size) ? 35 : /^E?CU/.test(size) ? 85 : 50);

export const SHOTS: Shot[] = SHOT_LIST.map((r) => {
  const size = r.camera.split(/,| ·/)[0].trim() || r.setup;
  return {
    n: r.n, setup: r.setup as Setup, cam: camOf(r), size, mm: lensFor(size), secs: r.secs,
    see: r.see, says: r.says ? r.says.split('\n') : [], note: r.notes, row: r,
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
  if (total > 0) {
    const lead = 0.25, span = s.secs - lead - 0.15;
    let at = t0 + lead;
    for (const l of speech) {
      const d = (l.w / total) * span;
      if (!l.beat) CUES.push({ from: at, to: at + d - 0.08, who: l.who, text: l.text, sound: false });
      at += d;
    }
  }
}
