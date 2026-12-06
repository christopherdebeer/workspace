/**
 * The AtomS3R's 128×128 LCD, drawn the way firmware/main/display.cpp draws the reader: the same
 * colours, rows, text sizes and the LGFX default font's 6×8 cell per character at size 1, so
 * where a word sits, where its recognition letter falls and when it drops a size all match the
 * device. Glyph shapes are the browser's monospace rather than the GLCD bitmap font.
 */
import type { Frame } from './core';

export const LCD = 128;
const BG = '#08141c', TEXT = '#f2f7f5', MUTED = '#84a3ad', TEAL = '#26d0a8', CORAL = '#f06f62';
const CELL_W = 6, CELL_H = 8;

const width = (s: string, size: number) => s.length * CELL_W * size;

export function fixationIndex(word: string): number {
  // (the firmware's aw_fixation_index, here only for drawing; the core reports it too)
  const n = word.length;
  if (n <= 1) return 0;
  const i = Math.round((n + 1) * 0.4) - 1;
  return Math.max(0, Math.min(n - 1, i));
}

function text(g: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, colour: string, align: 'center' | 'left') {
  const w = width(s, size);
  let left = align === 'center' ? Math.round(x - w / 2) : x;
  const top = Math.round(y - (CELL_H * size) / 2);
  g.fillStyle = colour;
  g.font = `${7 * size}px ui-monospace, "SF Mono", Menlo, Consolas, monospace`;
  g.textBaseline = 'top';
  g.textAlign = 'center';
  for (const ch of s) {
    g.fillText(ch, left + (CELL_W * size) / 2 - size * 0.5, top + size * 0.5);
    left += CELL_W * size;
  }
}

export interface Backlight { level: number }

let inner: HTMLCanvasElement | null = null;

/**
 * Draw one reader frame as display.cpp does from 0.7: the label, word, recognition letter, ticks,
 * hint and status go on a second 128×128 canvas, which is composited onto the screen rotated by
 * the firmware's text rotation (degrees, clockwise positive, as M5GFX's pushRotateZoomWithAA).
 * `anchor` is the core's fixation index for the word.
 */
export function drawReader(g: CanvasRenderingContext2D, f: Frame, anchor: number, degrees: number, label: string, light: Backlight = { level: 1 }) {
  inner ??= Object.assign(document.createElement('canvas'), { width: LCD, height: LCD });
  const c = inner.getContext('2d')!;
  c.save();
  c.fillStyle = BG;
  c.fillRect(0, 0, LCD, LCD);
  text(c, label, 64, 28, 1, MUTED, 'center');
  text(c, f.hint, 64, 94, 1, MUTED, 'center');
  text(c, f.status, 64, 106, 1, TEAL, 'center');

  const word = f.word;
  const a = anchor >= 0 && anchor < word.length ? anchor : 0;
  const prefix = word.slice(0, a), pivot = word.slice(a, a + 1), suffix = word.slice(a + 1);
  // both sides of the anchor stay inside 52 px, so all ink is within a 60 px radius at any angle
  let size = 3;
  for (; size > 1; size--) {
    const pw = width(pivot, size);
    if (Math.max(width(prefix, size) + pw / 2, width(suffix, size) + pw / 2) <= 52) break;
  }
  const start = 64 - width(prefix, size) - Math.floor(width(pivot, size) / 2);
  c.fillStyle = CORAL;
  c.fillRect(64, 43, 1, 4);
  c.fillRect(64, 81, 1, 4);
  text(c, prefix, start, 64, size, TEXT, 'left');
  text(c, pivot, start + width(prefix, size), 64, size, CORAL, 'left');
  text(c, suffix, start + width(prefix, size) + width(pivot, size), 64, size, TEXT, 'left');
  c.restore();

  g.save();
  g.fillStyle = BG;
  g.fillRect(0, 0, LCD, LCD);
  g.translate(64, 64);
  g.rotate((degrees * Math.PI) / 180);
  g.imageSmoothingEnabled = true;
  g.drawImage(inner, -64, -64);
  g.restore();
  if (light.level < 1) {
    g.fillStyle = `rgba(0,0,0,${1 - light.level})`;
    g.fillRect(0, 0, LCD, LCD);
  }
}
