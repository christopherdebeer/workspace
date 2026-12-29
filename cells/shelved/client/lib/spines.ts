/** What a book looks like from the side: its size, and colours from its cover. */
import * as React from 'react';
import type { BookCopy, Edition, PhotoKind, PhotoRef } from '../../shared/types';

/** Any copy that can stand on a shelf. */
export type ShelvedBook = Edition & Pick<BookCopy, 'id'> & { photos?: Partial<Record<PhotoKind, PhotoRef>>; /** Only known for the reader's own. */ readingState?: BookCopy['readingState'] };

export const hash = (text: string): number => [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

/** Millimetres. Catalogues rarely give a size, so the height is one of the usual
 *  paperback ones, always the same for a given book. */
export function sizeOf(book: ShelvedBook): { h: number; w: number } {
  const seed = hash(book.isbn + book.title);
  const h = [181, 198, 198, 198, 210, 216][seed % 6];
  const ratio = book.photos?.spine?.ratio;
  const w = ratio ? h * ratio : book.pages ? book.pages * 0.062 + 2 : 16 + seed % 15;
  return { h, w: Math.min(90, Math.max(9, w)) };
}

/** How far back a book goes, which is how wide its cover is. */
export const depthOf = (book: ShelvedBook): number => sizeOf(book).h * (book.photos?.cover?.ratio ?? 0.65);
/** Boards or paper. Nobody tells us, so thick books and some others get boards. */
export const isHardback = (book: ShelvedBook): boolean => sizeOf(book).h > 205 || hash(book.title) % 5 === 0;

export interface Colours { back: string; text: string }
const cloths: Colours[] = [
  { back: '#315448', text: '#f3e6c4' }, { back: '#7a2f22', text: '#f3d9a4' }, { back: '#3d6a7d', text: '#f4ead2' }, { back: '#d8c7a3', text: '#3a2b20' },
  { back: '#4b3a52', text: '#ecdcc0' }, { back: '#8c6a2e', text: '#fff4dc' }, { back: '#2c3440', text: '#d9c79c' }, { back: '#b5563f', text: '#fff1dc' },
];
export const clothFor = (book: ShelvedBook): Colours => cloths[hash(book.title) % cloths.length];

const KEY = 'shelved-spine-colours';
const known: Record<string, Colours> = (() => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, Colours>; } catch { return {}; } })();
const asking = new Map<string, Promise<Colours | undefined>>();

const channel = (v: number): number => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const light = (c: number[]): number => 0.2126 * channel(c[0]) + 0.7152 * channel(c[1]) + 0.0722 * channel(c[2]);
export const contrast = (a: number[], b: number[]): number => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const css = (c: number[]): string => `rgb(${c.map(Math.round).join(',')})`;

/** Cloth from the cover's spine-side edge, lettering from whatever on the cover stands out best against it. */
export function coloursFrom(pixels: ArrayLike<number>, width: number, height: number): Colours {
  const pick = (from: number, to: number): Array<{ n: number; c: number[] }> => {
    const bins = new Map<number, { n: number; c: number[] }>();
    for (let y = 0; y < height; y++) for (let x = Math.floor(from * width); x < to * width; x++) {
      const i = (y * width + x) * 4; const c = [pixels[i], pixels[i + 1], pixels[i + 2]];
      const key = (c[0] >> 5) << 6 | (c[1] >> 5) << 3 | c[2] >> 5;
      const bin = bins.get(key) ?? { n: 0, c: [0, 0, 0] };
      bin.n++; bin.c = bin.c.map((v, k) => v + c[k]); bins.set(key, bin);
    }
    return [...bins.values()].map((bin) => ({ n: bin.n, c: bin.c.map((v) => v / bin.n) })).sort((a, b) => b.n - a.n);
  };
  const back = pick(0.03, 0.22)[0].c;
  const vivid = (c: number[]): number => (Math.max(...c) - Math.min(...c)) / 255;
  const best = pick(0, 1).filter((bin) => bin.n > width * height * 0.01)
    .map((bin) => ({ c: bin.c, score: Math.min(contrast(bin.c, back), 8) * (1 + 0.8 * vivid(bin.c)) })).sort((a, b) => b.score - a.score)[0]?.c;
  return { back: css(back), text: best && contrast(best, back) >= 4.5 ? css(best) : light(back) < 0.25 ? '#fff8e9' : '#28211d' };
}

function ask(url: string): Promise<Colours | undefined> {
  const now = asking.get(url);
  if (now) return now;
  const work = (async () => {
    try {
      const image = new Image();
      if (!url.startsWith('data:')) image.crossOrigin = 'anonymous';
      image.src = url; await image.decode();
      const canvas = document.createElement('canvas'); canvas.width = 40; canvas.height = 60;
      const context = canvas.getContext('2d', { willReadFrequently: true })!;
      context.drawImage(image, 0, 0, 40, 60);
      const colours = coloursFrom(context.getImageData(0, 0, 40, 60).data, 40, 60);
      if (!url.startsWith('data:')) { known[url] = colours; try { localStorage.setItem(KEY, JSON.stringify(known)); } catch { /* only a head start for next time */ } }
      return colours;
    } catch { return undefined; } // not every cover's host lets a page read it
  })();
  asking.set(url, work);
  return work;
}

export function useSpineColours(book: ShelvedBook, cover?: string): Colours {
  const [found, setFound] = React.useState<Colours | undefined>(cover ? known[cover] : undefined);
  React.useEffect(() => {
    let here = true;
    setFound(cover ? known[cover] : undefined);
    if (cover && !known[cover]) void ask(cover).then((colours) => { if (here) setFound(colours); });
    return () => { here = false; };
  }, [cover]);
  return found ?? clothFor(book);
}
