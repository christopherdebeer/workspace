/**
 * What's round a build on the page, whoever draws it: the buttons (undo, take, see all, begin again, sound), the line of
 * words at the top, the keys, and the click of a block set or taken.
 */
import type { Hand } from './hand';

const $ = (id: string) => document.getElementById(id);
export interface Does { undo(): void; fit(): void; /** false if there was nothing to do */ again(): boolean }

/**
 * A button that acts as the finger lifts from it. A browser takes two quick taps for a zoom now and then, when it's busy,
 * and then there's no click for the second: so an `undo` tapped quickly would miss some. A mouse and keys click as ever.
 */
export function press(el: HTMLElement | null, act: () => void) {
  let touched = false; if (!el) return;
  el.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'touch') touched = false; });
  el.addEventListener('pointerup', (e) => { if (e.pointerType !== 'touch' || (el as HTMLButtonElement).disabled || !el.contains(document.elementFromPoint(e.clientX, e.clientY))) return; touched = true; act(); });
  // (the click that follows a touch has been answered; one from a key has no count)
  el.addEventListener('click', (e) => { if (!(touched && e.detail)) act(); });
}

export class Bar {
  private soundOn = true;
  private ac: AudioContext | null = null;
  private timer = 0;
  constructor(hand: Hand, does: Does) {
    press($('undo'), does.undo);
    press($('all'), does.fit);
    const take = $('take'), taking = (on: boolean) => { hand.taking = on; take?.classList.toggle('on', on); hand.away(); };
    press(take, () => taking(!hand.taking));
    /** begin again: your own, from bare ground; a demo, as it came */
    press($('again'), () => { if (!does.again()) return; this.click(0, 0.8, true); this.say('begun again · undo brings back what was here', 6000); });
    try { this.soundOn = localStorage.getItem('blocks:sound') !== 'off'; } catch { /* default */ }
    const sound = $('sound'), show = () => { if (sound) sound.textContent = `sound · ${this.soundOn ? 'on' : 'off'}`; };
    show();
    press(sound, () => { this.soundOn = !this.soundOn; try { localStorage.setItem('blocks:sound', this.soundOn ? 'on' : 'off'); } catch { /* not kept */ } show(); });
    addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'z') { e.preventDefault(); does.undo(); }
      else if (e.key === 'x' || e.key === 'e') taking(!hand.taking);
    });
  }
  /** is there anything to undo */
  steps(n: number) { $('undo')?.classList.toggle('none', !n); }
  say(text: string, ms: number) { const hint = $('hint'); if (!hint) return; hint.textContent = text; hint.classList.add('on'); clearTimeout(this.timer); this.timer = window.setTimeout(() => hint.classList.remove('on'), ms); }

  /** a finger came down: sound may begin */
  audio() { if (this.ac) return; try { this.ac = new AudioContext(); } catch { this.ac = null; } }
  /** a click of stone on stone, higher up the higher it's set. `tone`: the stone's own (higher for a slender one, deeper
   * in a mass) */
  click(y: number, tone: number, down: boolean) {
    const { ac } = this;
    if (!ac || !this.soundOn) return;
    if (ac.state === 'suspended') void ac.resume();
    const t = ac.currentTime, f = (down ? 180 : 320) * Math.pow(2, Math.min(y, 14) / 14) * tone;
    // (the knock: a short burst of noise through a band, and the stone's own note under it)
    const n = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.04), ac.sampleRate), ch = n.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / ch.length, 3);
    const src = ac.createBufferSource(); src.buffer = n;
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f * 4; bp.Q.value = 3;
    const g = ac.createGain(); g.gain.value = 0.35;
    src.connect(bp).connect(g).connect(ac.destination); src.start(t);
    const o = ac.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * (down ? 0.6 : 0.92), t + 0.12);
    const og = ac.createGain(); og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(0.28, t + 0.004); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    o.connect(og).connect(ac.destination); o.start(t); o.stop(t + 0.16);
  }
  buzz(ms: number) { try { navigator.vibrate?.(ms); } catch { /* none */ } }
}
