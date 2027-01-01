/**
 * The colours plastic comes in. A brick's colour is a number: a place in this list (the first fourteen are the ones there
 * were at first, so builds kept since then look the same), or, for any other, its red, green and blue above `ANY`.
 */
export type C3 = [number, number, number];
const c = (name: string, hex: string) => ({ name, rgb: [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as C3 });

export const COLOURS: Array<{ name: string; rgb: C3 }> = [
  c('white', '#f2f2ec'), c('light grey', '#a3a8a8'), c('dark grey', '#5f6467'), c('black', '#24252a'), c('red', '#c81e1a'), c('orange', '#f07a1c'), c('yellow', '#f7c912'),
  c('tan', '#dcc796'), c('brown', '#6e3a20'), c('lime', '#a4c71e'), c('green', '#1b8a47'), c('azure', '#45a9de'), c('blue', '#1457b5'), c('dark blue', '#1b3a66'),
  c('cream', '#f4ecd2'), c('dark tan', '#a08c62'), c('dark brown', '#3d2517'), c('nougat', '#d9976b'), c('dark red', '#7c1620'), c('coral', '#f4695c'), c('pink', '#ee8fb6'), c('magenta', '#b3216f'),
  c('rust', '#b4501b'), c('amber', '#f9a825'), c('pale yellow', '#fbe98f'), c('olive', '#85853f'), c('pale green', '#c3dd95'), c('dark green', '#1d4a33'), c('bright green', '#43b340'), c('sage', '#7f9f86'),
  c('mint', '#a6dccb'), c('teal', '#14868a'), c('sky', '#8fcdee'), c('slate blue', '#6c8bab'), c('pale blue', '#bcd2ea'), c('lavender', '#b6a0d8'), c('purple', '#7a3f9e'), c('dark purple', '#43295f'), c('pale pink', '#f7c9d6'), c('silver blue', '#8796a3'),
];
/** as they're laid out to choose from, eight across: neighbours go together */
export const SHEET: number[] = [
  0, 14, 1, 39, 2, 3, 7, 15,
  17, 8, 16, 18, 4, 19, 20, 38,
  22, 5, 23, 6, 24, 26, 9, 25,
  28, 10, 27, 29, 30, 31, 11, 32,
  34, 33, 12, 13, 35, 36, 37, 21,
];
/** how many come out of the bag most often: the everyday ones */
export const EVERYDAY = 14;
const ANY = 0x1000000;

export const anyColour = (hex: string) => ANY + parseInt(hex.slice(1), 16);
export const isAny = (k: number) => k >= ANY;
export const rgbOf = (k: number): C3 => (k >= ANY ? ([16, 8, 0].map((s) => (((k - ANY) >> s) & 255) / 255) as C3) : (COLOURS[k] ?? COLOURS[0]).rgb);
export const hexOf = (k: number) => '#' + rgbOf(k).map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
export const nameOf = (k: number) => (k >= ANY ? hexOf(k) : (COLOURS[k] ?? COLOURS[0]).name);
/** as light adds up (the numbers above are as a screen's sent them) */
export const linear = (v: C3) => v.map((x) => Math.pow(x, 2.2)) as C3;
