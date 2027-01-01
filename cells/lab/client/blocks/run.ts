/**
 * A run of blocks laid by a dragged finger: straight, with square corners. A finger wanders, and a run that followed it
 * cell by cell would come out as steps. So it keeps to a line, until the finger has plainly turned: gone three cells to
 * the side with hardly any more along. Then there's a corner, and the next stretch begins from it. A slanting drag makes
 * one corner, not a stair. Drawn back, the finger takes the run back with it, corners and all.
 */
type Cell = [number, number, number];
/** how far to the side is a turn: first shown, and then kept as a corner */
const TURN = 2, KEPT = 3;

export class Run {
  /** where each stretch begins, across the plane; which way the last one goes (0 or 1); where the finger is */
  private pins: Array<[number, number]>; private way: 0 | 1 = 0; private f: [number, number];
  /** where it was when it last went on along this stretch: along it, and aside */
  private along = 0; private aside = 0;
  private u: number; private v: number;
  /** `axis`: the one the plane's square to. `low`, `high`: as far as it may go */
  constructor(private from: Cell, axis: number, private low: Cell, private high: Cell) {
    [this.u, this.v] = axis === 0 ? [1, 2] : axis === 1 ? [0, 2] : [0, 1];
    this.f = [from[this.u], from[this.v]]; this.pins = [[...this.f]]; this.mark();
  }
  private mark() { this.along = this.f[this.way]; this.aside = this.f[1 - this.way]; }
  private get last() { return this.pins[this.pins.length - 1]; }
  /** the finger's over this cell now */
  to(c: Cell) {
    const clamp = (i: number) => Math.max(Math.min(this.low[i], this.from[i]), Math.min(Math.max(this.high[i], this.from[i]), c[i])), to: [number, number] = [clamp(this.u), clamp(this.v)];
    // (a cell at a time, so a quick finger comes to the same as a slow one)
    const a = this.f, n = Math.max(Math.abs(to[0] - a[0]), Math.abs(to[1] - a[1]));
    for (let i = 1; i <= n; i++) this.step([a[0] + Math.round(((to[0] - a[0]) * i) / n), a[1] + Math.round(((to[1] - a[1]) * i) / n)]);
  }
  private step(f: [number, number]) {
    this.f = f; let p = this.last; const near = () => Math.max(Math.abs(f[0] - p[0]), Math.abs(f[1] - p[1]));
    // (back at a corner: it's undone)
    if (this.pins.length > 1 && near() < 2) { this.pins.pop(); this.way = (1 - this.way) as 0 | 1; this.mark(); return; }
    // (still by where it began: it may go either way yet)
    if (this.pins.length === 1 && near() <= 2) { const d = Math.abs(f[1] - p[1]) - Math.abs(f[0] - p[0]); if (d) this.way = d > 0 ? 1 : 0; this.mark(); return; }
    if (Math.abs(f[this.way] - this.along) >= 2) this.mark();
    else if (Math.abs(f[1 - this.way] - this.aside) >= KEPT && Math.abs(f[this.way] - p[this.way]) >= 1) {
      const c: [number, number] = [0, 0]; c[this.way] = f[this.way]; c[1 - this.way] = p[1 - this.way]; this.pins.push(c); p = c; this.way = (1 - this.way) as 0 | 1; this.mark();
    }
  }
  /** its stretches, end to end: each from one cell to another */
  get legs(): Array<[Cell, Cell]> {
    const { f, way } = this, p = this.last, side = f[1 - way] - p[1 - way], out = [...this.pins], c: [number, number] = [0, 0]; c[way] = f[way]; c[1 - way] = p[1 - way]; out.push(c);
    // (off to the side: as a turn, or as the slant of the whole of it)
    if (Math.abs(f[1 - way] - this.aside) >= TURN || Math.abs(side) >= Math.max(TURN, 0.4 * Math.abs(f[way] - p[way]))) out.push([...f]);
    const at = (q: [number, number]) => { const o = [...this.from] as Cell; o[this.u] = q[0]; o[this.v] = q[1]; return o; }, legs: Array<[Cell, Cell]> = [];
    for (let i = 1; i < out.length; i++) if (i === 1 || out[i].join() !== out[i - 1].join()) legs.push([at(out[i - 1]), at(out[i])]);
    return legs;
  }
  /** every cell of it, each once, from where it began */
  get cells(): Cell[] {
    const seen = new Set<string>(), out: Cell[] = [];
    for (const [a, b] of this.legs) { const n = Math.max(...a.map((v, i) => Math.abs(b[i] - v))); for (let i = 0; i <= n; i++) { const c = a.map((v, k) => v + Math.sign(b[k] - v) * Math.min(i, Math.abs(b[k] - v))) as Cell; if (!seen.has(c.join())) { seen.add(c.join()); out.push(c); } } }
    return out;
  }
}
