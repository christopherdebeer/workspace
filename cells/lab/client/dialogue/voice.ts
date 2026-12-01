/**
 * The voices: recorded lines played at their cues as the film plays (`voices.json` among the assets: the shortlist,
 * and every take recorded so far). Each part is cast by name, `?william=bob&stranger=brooks`, or by default the
 * first on its shortlist; a cue speaks if a take of its line exists in that voice. A take is matched to the cue
 * its line starts with (the words alone: case, punctuation and curly quotes don't count), so a line the captions
 * break into sentences (6, 22) plays once, from its first sentence. Lines with no take stay captions only.
 *
 * Sound goes through one Web Audio context, every take decoded up front. Browsers start sound only from a person's
 * own tap or key, and iOS only for what was unlocked inside one: `unlock()` is called from the first interaction
 * (and from Play), resumes the context with a silent buffer, and from then on any take can start at its cue.
 */
import type { Cue } from './shots';

export interface Take { who: 'william' | 'stranger' | 'announcer'; voice: string; text: string; file: string; secs: number; /** its shot */ n?: number }
interface Voices { william: { name: string }[]; stranger: { name: string }[]; takes?: Take[]; cast?: { william?: string; stranger?: string; announcer?: string } }

const words = (s: string) => s.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

export class Voice {
  private takes: Take[] = [];
  private short: Voices | null = null;
  private plan: { at: number; take: Take }[] = [];
  private playing: AudioBufferSourceNode[] = [];
  private ctx: AudioContext | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private bytes = new Map<string, ArrayBuffer>();
  private cues: Cue[] = [];
  /** each take's mouth track (devtools/voice/envelopes.py): loudness every 10 ms, and its syllables' onsets and shapes */
  private env = new Map<string, { env: number[]; syl: [number, string][] }>();
  cast: { william: string; stranger: string; announcer: string } = { william: '', stranger: '', announcer: '' };
  private shotOf: (t: number) => number = () => 0;
  constructor(private base: string, q: URLSearchParams) {
    this.cast = { william: (q.get('william') ?? '').toLowerCase(), stranger: (q.get('stranger') ?? '').toLowerCase(), announcer: '' };
  }
  /** `shotOf`: which shot (its number) a time falls in, so a take is matched to a cue in its own shot */
  async load(cues: Cue[], shotOf: (t: number) => number) {
    this.cues = cues; this.shotOf = shotOf;
    try {
      const r = await fetch(`${this.base}voices.json`);
      this.short = await r.json();
      this.takes = this.short?.takes ?? [];
      try { const e = await (await fetch(`${this.base}vo-env.json`)).json(); for (const [f, v] of Object.entries(e)) this.env.set(f, v as { env: number[]; syl: [number, string][] }); } catch { /* lips from the text, then */ }
      // (fetched now, decoded once there's a context to decode them with)
      await Promise.all(this.takes.map(async (k) => { try { this.bytes.set(k.file, await (await fetch(this.base + k.file)).arrayBuffer()); } catch { /* a take that won't load stays silent */ } }));
      this.decode();
    } catch { this.takes = []; }
    // (the cast as recorded in voices.json, else the first on each shortlist)
    this.cast.william ||= (this.short?.cast?.william ?? this.short?.william[0]?.name ?? '').toLowerCase();
    this.cast.stranger ||= (this.short?.cast?.stranger ?? this.short?.stranger[0]?.name ?? '').toLowerCase();
    this.cast.announcer = (this.short?.cast?.announcer ?? '').toLowerCase();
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
      // (in its own shot: William says "Sorry" in 7, 13 and 15, and a take found by its words alone went to 7)
      const who = take.who === 'announcer' ? 'TRAIN ANNOUNCEMENT' : take.who.toUpperCase();
      const w = words(take.text), c = this.cues.find((x) => x.who === who && (take.n === undefined || this.shotOf(x.from + 1e-3) === take.n) && words(x.text) && w.startsWith(words(x.text)));
      if (c) this.plan.push({ at: c.from, take });
    }
  }
  /**
   * The mouth of `who` at film time t, from the take of this cast that's sounding there (whether or not sound is on:
   * a muted film still moves its lips): how open (0–1, from the take's loudness) and the syllable's shape. Null where
   * no take of his is under way.
   */
  mouthAt(who: string, t: number): { open: number; shape: string; onset: number } | null {
    for (const p of this.plan) {
      if (p.take.who !== who || t < p.at || t >= p.at + p.take.secs) continue;
      const e = this.env.get(p.take.file); if (!e) return null;
      const x = t - p.at, i = Math.min(e.env.length - 1, Math.max(0, Math.floor(x / 0.01)));
      const level = e.env[i] / 255, open = Math.min(1, Math.max(0, (level - 0.4) / 0.42));
      let shape = 'ah', onset = -1;
      for (const [at, sh] of e.syl) { if (at <= x + 0.02) { shape = sh; onset = at; } else break; }
      return { open, shape, onset: onset < 0 ? 1 : x - onset };
    }
    return null;
  }
  /** whether this cast has a take of `who` for the cue starting at `from` */
  covers(who: string, from: number) { return this.plan.some((p) => p.take.who === who && Math.abs(p.at - from) < 1e-3); }
  /** how many of the film's spoken lines this cast has a take for */
  get coverage() { return this.plan.length; }
  /** the one audio context (made on the first tap), for the carriage's sound to share */
  get context() { return this.ctx; }
  /** whether sound can play yet (the context made and running, which takes a person's tap or key) */
  get armed() { return this.ctx?.state === 'running'; }
  /** call from a tap or key: make (or resume) the one context, inside the gesture, and play a silent buffer */
  unlock() {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    if (!this.ctx) this.ctx = new AC();
    const c = this.ctx, b = c.createBuffer(1, 1, 22050), src = c.createBufferSource();
    src.buffer = b; src.connect(c.destination); src.start(0);
    if (c.state !== 'running') c.resume().catch(() => {});
    this.decode();
  }
  private decode() {
    const c = this.ctx;
    if (!c) return;
    for (const [f, ab] of this.bytes) {
      if (this.buffers.has(f)) continue;
      this.buffers.set(f, null as unknown as AudioBuffer);
      c.decodeAudioData(ab.slice(0)).then((buf) => this.buffers.set(f, buf), () => this.buffers.delete(f));
    }
  }
  /** the clock moved from `from` to `to` while playing: start what begins between them, from where it should be */
  /** sound off: nothing starts (the viewer's Sound button) */
  muted = false;
  advance(from: number, to: number) {
    const c = this.ctx;
    if (!c || c.state !== 'running' || this.muted) return;
    for (const p of this.plan) {
      if (p.at > from && p.at <= to) {
        const buf = this.buffers.get(p.take.file);
        if (!buf) continue;
        const src = c.createBufferSource();
        src.buffer = buf; src.connect(c.destination);
        src.start(0, Math.max(0, to - p.at));
        src.onended = () => { this.playing = this.playing.filter((x) => x !== src); };
        this.playing.push(src);
      }
    }
  }
  /** playing from `t`: start any take already under way there, from the right place in it (once the context runs) */
  startAt(t: number) {
    const c = this.ctx;
    if (!c) return;
    const go = () => { for (const p of this.plan) if (p.at <= t && t < p.at + p.take.secs) this.advance(p.at - 1e-3, t); };
    if (c.state === 'running') go(); else c.resume().then(go, () => {});
  }
  /** how many takes are sounding now */
  get sounding() { return this.playing.length; }
  stop() { for (const x of this.playing) { try { x.stop(); } catch { /* already ended */ } } this.playing = []; }
}
