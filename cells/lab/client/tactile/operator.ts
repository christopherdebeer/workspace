/**
 * A scripted operator: a closed loop that reads what the device shows and moves the hand, as a
 * person doing the v0.7 acceptance task would: read forward, stop on a chosen word, and if the
 * stop overshoots, turn back gently until the word returns, then centre on it. It drives the
 * quiet preview and the end-to-end test; it knows nothing the screen does not say, apart from
 * whether reading has stopped (which a reader sees).
 */
import type { Frame, ReaderState } from './core';

export interface Intent { roll: number; pitch: number }
const NEUTRAL: Intent = { roll: 0, pitch: 0 };
const DEG = Math.PI / 180;
/** a comfortable reading turn (≈0.7× at the firmware's defaults) and a slow reverse creep (≈0.2×) */
const READ = 20 * DEG, CREEP = 14 * DEG;

export interface Found { word: string; seconds: number; overshot: boolean }

export class Operator {
  private i = 0;
  private phase: 'seek' | 'settle' | 'back' | 'dwell' = 'seek';
  private since = 0;
  private started = 0;
  private overshot = false;
  found: Found[] = [];
  overshoots = 0;

  constructor(private targets: string[] = ['garden', 'bridge', 'water', 'leaves']) {}

  get target(): string { return this.targets[this.i % this.targets.length]; }

  next(t: number, f: Frame, s: ReaderState): Intent {
    if (!s.ready) { this.since = t; return NEUTRAL; }
    const onTarget = f.word === this.target;
    switch (this.phase) {
      case 'seek':
        if (onTarget) { this.phase = 'settle'; this.since = t; return NEUTRAL; }
        return { roll: READ, pitch: 0 };
      case 'back':
        if (onTarget) { this.phase = 'settle'; this.since = t; return NEUTRAL; }
        return { roll: -CREEP, pitch: 0 };
      case 'settle':
        if (s.rate !== 0 || t - this.since < 0.4) return NEUTRAL;
        if (onTarget) {
          this.found.push({ word: this.target, seconds: t - this.started, overshot: this.overshot });
          this.phase = 'dwell'; this.since = t;
        } else {
          this.overshoots++; this.overshot = true; this.phase = 'back';
        }
        return NEUTRAL;
      case 'dwell':
        if (t - this.since < 1) return NEUTRAL;
        this.i++; this.phase = 'seek'; this.started = t; this.overshot = false;
        return NEUTRAL;
    }
  }
}
