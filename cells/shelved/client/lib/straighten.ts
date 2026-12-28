/** Four corners in, a straight picture out. */
export type Point = [number, number];

/** The perspective that carries each `from` onto its `to`: eight unknowns, eight equations. */
export function perspective(from: Point[], to: Point[]): number[] {
  const rows: number[][] = [];
  from.forEach(([x, y], i) => { const [u, v] = to[i]; rows.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]); });
  for (let c = 0; c < 8; c++) {
    let pivot = c;
    for (let r = c; r < 8; r++) if (Math.abs(rows[r][c]) > Math.abs(rows[pivot][c])) pivot = r;
    [rows[c], rows[pivot]] = [rows[pivot], rows[c]];
    for (let r = 0; r < 8; r++) if (r !== c) { const f = rows[r][c] / rows[c][c]; for (let k = c; k < 9; k++) rows[r][k] -= f * rows[c][k]; }
  }
  return rows.map((row, i) => row[8] / row[i]);
}

const length = (a: Point, b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const shapeOf = (q: Point[]): number => (length(q[0], q[1]) + length(q[3], q[2])) / (length(q[0], q[3]) + length(q[1], q[2]));

/** Corners go clockwise from top left; anything crossed or folded is no picture. */
export const isFourSided = (q: Point[]): boolean => q.every((a, i) => { const b = q[(i + 1) % 4]; const c = q[(i + 2) % 4]; return (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) > 120; });

export function straighten(source: ImageData, q: Point[], height: number): HTMLCanvasElement {
  const width = Math.max(8, Math.round(height * shapeOf(q)));
  const m = perspective([[0, 0], [width, 0], [width, height], [0, height]], q);
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
  const context = canvas.getContext('2d')!;
  const out = context.createImageData(width, height);
  const { data, width: w, height: h } = source;
  for (let y = 0, n = 0; y < height; y++) for (let x = 0; x < width; x++, n += 4) {
    const X = x + 0.5, Y = y + 0.5, z = m[6] * X + m[7] * Y + 1;
    const u = Math.min(w - 1.001, Math.max(0, (m[0] * X + m[1] * Y + m[2]) / z - 0.5)), v = Math.min(h - 1.001, Math.max(0, (m[3] * X + m[4] * Y + m[5]) / z - 0.5));
    const x0 = u | 0, y0 = v | 0, fx = u - x0, fy = v - y0, p = (y0 * w + x0) * 4;
    for (let k = 0; k < 3; k++) out.data[n + k] = (data[p + k] * (1 - fx) + data[p + 4 + k] * fx) * (1 - fy) + (data[p + w * 4 + k] * (1 - fx) + data[p + w * 4 + 4 + k] * fx) * fy;
    out.data[n + 3] = 255;
  }
  context.putImageData(out, 0, 0);
  return canvas;
}
