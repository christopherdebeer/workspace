/**
 * The voices: recorded lines played at their cues as the film plays (`voices.json` among the assets: the shortlist,
 * and every take recorded so far). Each part is cast by name, `?william=bob&stranger=brooks`, or by default the
 * first on its shortlist; a cue speaks if a take of its line exists in that voice. A take is matched to the cue
 * its line starts with (the words alone: case, punctuation and curly quotes don't count), so a line the captions
 * break into sentences (6, 22) plays once, from its first sentence. Lines with no take stay captions only.
 */
import type { Cue } from './shots';

export interface Take { who: 'william' | 'stranger'; voice: string; text: string; file: string; secs: number }
interface Voices { william: { name: string }[]; stranger: { name: string }[]; takes?: Take[] }

const words = (s: string) => s.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

export class Voice {
  private takes: Take[] = [];
  private short: Voices | null = null;
  private plan: { at: number; take: Take }[] = [];
  private playing: { a: HTMLAudioElement; at: number; take: Take }[] = [];
  private cues: Cue[] = [];
  cast: { william: string; stranger: string } = { william: '', stranger: '' };
  constructor(private base: string, q: URLSearchParams) {
    this.cast = { william: (q.get('william') ?? '').toLowerCase(), stranger: (q.get('stranger') ?? '').toLowerCase() };
  }
  async load(cues: Cue[]) {
    this.cues = cues;
    try {
      const r = await fetch(`${this.base}voices.json`);
      this.short = await r.json();
      this.takes = this.short?.takes ?? [];
    } catch { this.takes = []; }
    this.cast.william ||= this.short?.william[0]?.name.toLowerCase() ?? '';
    this.cast.stranger ||= this.short?.stranger[0]?.name.toLowerCase() ?? '';
    this.replan();
  }
  /** the shortlist for a part, by name */
  list(who: 'william' | 'stranger') { return (this.short?.[who] ?? []).map((v) => v.name.toLowerCase()); }
  setCast(who: 'william' | 'stranger', name: string) { this.cast[who] = name.toLowerCase(); this.stop(); this.replan(); }
  /** when each take starts: at the first cue of its speaker whose words its line begins with */
  private replan() {
    this.plan = [];
    for (const take of this.takes) {
      if (take.voice.toLowerCase() !== this.cast[take.who]) continue;
      const w = words(take.text), c = this.cues.find((x) => x.who === take.who.toUpperCase() && words(x.text) && w.startsWith(words(x.text)));
      if (c) this.plan.push({ at: c.from, take });
    }
  }
  /** how many of the film's spoken lines this cast has a take for */
  get coverage() { return this.plan.length; }
  /** the clock moved from `from` to `to` while playing: start what begins between them */
  advance(from: number, to: number) {
    for (const p of this.plan) {
      if (p.at > from && p.at <= to) {
        const a = new Audio(this.base + p.take.file);
        a.currentTime = Math.max(0, to - p.at);
        a.play().catch(() => {});
        this.playing.push({ a, at: p.at, take: p.take });
      }
    }
    this.playing = this.playing.filter((x) => !x.a.ended);
  }
  stop() { for (const x of this.playing) x.a.pause(); this.playing = []; }
}
