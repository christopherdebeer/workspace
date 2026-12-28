import { arrange, cleanLayout, place, turn } from '../cells/shelved/shared/shelves';
import { isFourSided, perspective, shapeOf, type Point } from '../cells/shelved/client/lib/straighten';
import { coloursFrom, contrast } from '../cells/shelved/client/lib/spines';

const books = (...ids: string[]) => ids.map((id) => ({ id }));
const two = { version: 3, shelves: [{ id: 'a', name: 'A', books: ['1', '2'] }, { id: 'b', name: 'B', books: ['3'] }], pose: { 3: 'flat' as const } };
const placed = (layout: { shelves: Array<{ books: string[] }> }) => layout.shelves.map((s) => s.books.join(''));

describe('arranging shelves', () => {
  test('a reader who has never arranged anything gets one shelf, oldest book first', () => {
    expect(placed(arrange(undefined, books('new', 'old')))).toEqual(['oldnew']);
  });
  test('new books arrive on the first shelf, gone ones leave, none appears twice', () => {
    expect(placed(arrange(two, books('9', '3', '1')))).toEqual(['19', '3']);
    expect(placed(arrange({ ...two, shelves: [two.shelves[0], { ...two.shelves[1], books: ['1', '3'] }] }, books('1', '2', '3')))).toEqual(['12', '3']);
  });
  test('moves within and between shelves', () => {
    expect(placed(place(two, '3', 'a', '2'))).toEqual(['132', '']);
    expect(placed(place(two, '1', 'a'))).toEqual(['21', '3']);
    expect(turn(two, '3', 'spine').pose).toEqual({});
  });
  test('what is stored is only ever a layout', () => {
    expect(cleanLayout({ version: 1, shelves: [{ id: 'a', name: `  ${'x'.repeat(99)}`, books: ['1', '1', 7, 'no spaces'], extra: 1 }], pose: { 1: 'face', 2: 'flat', 3: 'odd' } }))
      .toEqual({ version: 1, shelves: [{ id: 'a', name: 'x'.repeat(40), books: ['1'] }], pose: { 1: 'face' } });
    expect(() => cleanLayout({ shelves: [] })).toThrow('required');
    expect(() => cleanLayout({ shelves: [{ id: 'a' }, { id: 'a' }] })).toThrow('invalid');
  });
});

describe('straightening a photo', () => {
  const corners: Point[] = [[352, 120], [560, 96], [618, 1085], [378, 1110]];
  test('each corner of the result comes from the corner that was marked', () => {
    const from: Point[] = [[0, 0], [100, 0], [100, 400], [0, 400]];
    const m = perspective(from, corners);
    from.forEach(([x, y], i) => {
      const z = m[6] * x + m[7] * y + 1;
      expect((m[0] * x + m[1] * y + m[2]) / z).toBeCloseTo(corners[i][0], 4);
      expect((m[3] * x + m[4] * y + m[5]) / z).toBeCloseTo(corners[i][1], 4);
    });
  });
  test('refuses crossed corners, and measures the shape', () => {
    expect(isFourSided(corners)).toBe(true);
    expect(isFourSided([corners[1], corners[0], corners[2], corners[3]])).toBe(false);
    expect(shapeOf([[0, 0], [20, 0], [20, 100], [0, 100]])).toBeCloseTo(0.2);
  });
});

test('spine lettering can always be read', () => {
  const numbers = (css: string) => css.startsWith('#') ? [1, 3, 5].map((i) => parseInt(css.slice(i, i + 2), 16)) : css.match(/\d+/g)!.map(Number);
  for (const [r, g, b] of [[0, 0, 0], [255, 255, 255], [128, 128, 128], [200, 30, 30], [120, 118, 50], [240, 200, 40]]) {
    const { back, text } = coloursFrom(Array.from({ length: 2400 }, () => [r, g, b, 255]).flat(), 40, 60);
    expect(contrast(numbers(back), numbers(text))).toBeGreaterThan(3.5);
  }
});
