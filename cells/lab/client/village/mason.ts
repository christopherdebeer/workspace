/**
 * The mason: keeps a build, its reading and the plan of every piece of it, and for each change says which pieces have to
 * be made again. A piece is a house, a tower by itself, a `CH`-sided cube of everything else, or the ground. What a piece is
 * comes only from its plan, so one whose plan is as it was is left alone: however a build came to be, the same build is the
 * same place.
 *
 * Several can share the work: each keeps the whole build, and makes only its own share of the pieces.
 */
import { World, key, unkey } from '../blocks/world';
import { Reads } from '../blocks/rules';
import type { Building } from '../blocks/town';
import { begin, finish, hash, type Meshed } from './kit';
import { planHouse, drawHouse, type HousePlan } from './house';
import { CH, Site, THIN, MARGIN, chunkOf, type Bounds, type Part } from './site';
import { drawSite } from './stone';
import { drawRock, type Rock } from './earth';
import { Ways, type Walk } from './ways';

export type Plan = { house: HousePlan } | { parts: Part[] } | { rock: Rock };
/** how near a change has to be, along x and along z, to change a piece that isn't read differently */
const NEAR = 8;

export class Mason {
  readonly world = new World();
  readonly reads = new Reads((x, y, z) => this.world.has(x, y, z));
  readonly site = new Site((x, y, z) => this.world.has(x, y, z), this.reads);
  /** every piece of its share, and its plan as it was last made known */
  private had = new Map<string, string>();
  /** what's been changed since: the columns of the blocks set and taken, and everything read differently (all: null) */
  private near: Array<[number, number]> = []; private reread: Set<number> | null = null; private edges = ''; private ways: Ways | null = null;
  constructor(private share = 0, private of = 1) {}

  /** the ground's edges; null if there's nothing built */
  bounds(): Bounds | null {
    let b: Bounds | null = null;
    for (const k of this.world.cells) { const [x, , z] = unkey(k); if (!b) b = { x0: x, x1: x, z0: z, z1: z }; else { if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; if (z < b.z0) b.z0 = z; if (z > b.z1) b.z1 = z; } }
    return b && { x0: b.x0 - MARGIN, x1: b.x1 + MARGIN, z0: b.z0 - MARGIN, z1: b.z1 + MARGIN };
  }
  /** change the build */
  edit(add: number[], del: number[]) {
    for (const k of del) this.world.cells.delete(k); for (const k of add) this.world.cells.add(k);
    const all = [...add, ...del];
    if (all.length < 400) { const r = this.reads.changed(all); if (this.reread) for (const k of r) this.reread.add(k); for (const k of all) { const [x, , z] = unkey(k); this.near.push([x, z]); } }
    else { this.reads.clear(); this.reread = null; }
    this.site.forget();
  }
  /** the pieces of its share to make again, and those gone. Only what could have changed is planned again: near a block
   * set or taken (an arch reaches six), or read differently */
  due(): { todo: Array<{ id: string; plan: Plan }>; gone: string[] } {
    const now = new Map<string, string>(), todo: Array<{ id: string; plan: Plan }> = [], gone: string[] = [], has = (x: number, y: number, z: number) => this.world.has(x, y, z);
    const B = this.bounds() ?? { x0: -3, x1: 3, z0: -3, z1: 3 }, edges = Object.values(B).join(), { reread } = this, all = !reread, moved = edges !== this.edges, touched = new Set<string>();
    const close = (x0: number, x1: number, z0: number, z1: number) => this.near.some(([x, z]) => x >= x0 - NEAR && x < x1 + NEAR && z >= z0 - NEAR && z < z1 + NEAR);
    if (reread) for (const k of reread) { const [x, y, z] = unkey(k); for (const a of [-3, 3]) for (const c of [-3, 3]) for (const b of [-1, 1]) touched.add(chunkOf(x + a, y + b, z + c)); }
    const mine = (id: string) => this.of < 2 || hash(...Array.from(id, (c) => c.charCodeAt(0))) % this.of === this.share;
    const piece = (id: string, stale: () => boolean, plan: () => Plan) => {
      if (!mine(id)) return;
      const was = this.had.get(id); if (was !== undefined && !all && !stale()) { now.set(id, was); return; }
      const p = plan(); if ('parts' in p && !p.parts.length) return;
      const s = JSON.stringify(p); now.set(id, s); if (was !== s) todo.push({ id, plan: p });
    };
    const chunks = new Set<string>(), rocks = new Set<string>(), homes = new Map<Building, string>(), lone = new Set<string>();
    // (the houses, and then how you'd get about among them: which changes what's made wherever it's changed)
    for (const k of this.world.cells) { const [x, y, z] = unkey(k), t = this.reads.town.at(x, y, z); if (t) { if (!homes.has(t)) { let id = Infinity; for (const b of t.blocks) if (b < id) id = b; homes.set(t, `h${id}`); } } else if (this.site.kind(x, y, z) === THIN) { const l = this.site.lone(x, y, z); if (l) { homes.set(l, `t${k}`); if (y > 0) lone.add(`t${k}`); } } }
    const was = this.ways, ways = (this.ways = this.site.ways = new Ways(this.site, B, homes.keys(), this.world.cells));
    if (was && !all) for (const [a, b] of [[was.built, ways.built], [was.lanes, ways.lanes], [was.gaps, ways.gaps]] as Array<[Map<number, unknown>, Map<number, unknown>]>) for (const [p, q] of [[a, b], [b, a]]) for (const [k, v] of p) { const o = q.get(k); if (o !== v && (o === undefined || typeof v === 'number' || JSON.stringify(o) !== JSON.stringify(v))) { const [x, , z] = unkey(k); this.near.push([x, z]); } }
    const house = (id: string, t: Building, stone: boolean) => piece(id, () => {
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const b of t.blocks) { if (reread!.has(b)) return true; const [x, , z] = unkey(b); x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); z0 = Math.min(z0, z); z1 = Math.max(z1, z + 1); }
      return close(x0, x1, z0, z1);
    }, () => ({ house: planHouse(has, t, stone, (x, y, z) => ways.taken.has(key(x, y, z))) }));
    for (const [t, id] of homes) house(id, t, lone.has(id));
    for (const k of this.world.cells) {
      const [x, y, z] = unkey(k);
      chunks.add(chunkOf(x, y, z)); for (const d of [-1, 1]) { chunks.add(chunkOf(x + d, y, z)); chunks.add(chunkOf(x, y, z + d)); }
      // (rock may stand out of its own cube into the next)
      if (this.site.rocky(x, y, z) && [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, -1]].some(([p, q, r]) => !this.site.rocky(x + p, y + q, z + r))) for (let p = -1; p <= 1; p++) for (let r = -1; r <= 1; r++) for (let q = -1; q <= 1; q++) if (y + q >= 0) rocks.add(chunkOf(x + p, y + q, z + r));
    }
    for (let x = B.x0; x <= B.x1; x++) for (let z = B.z0; z <= B.z1; z++) chunks.add(chunkOf(x, 0, z));
    for (const c of ways.built.values()) chunks.add(chunkOf(c.x, c.y, c.z));
    for (const c of chunks) { const [a, b, d] = c.split(',').map((v) => Number(v) * CH); piece(`s${c}`, () => touched.has(c) || (moved && b <= 0) || close(a, a + CH, d, d + CH), () => ({ parts: this.site.plan(c, B) })); }
    for (const c of rocks) { const [a, , d] = c.split(',').map((v) => Number(v) * CH); piece(`r${c}`, () => close(a, a + CH, d, d + CH), () => ({ rock: this.site.rock(c) })); }
    piece('slab', () => true, () => ({ parts: this.site.slab(B) }));
    for (const id of this.had.keys()) if (!now.has(id)) gone.push(id);
    this.had = now; this.near = []; this.reread = new Set(); this.edges = edges;
    return { todo, gone };
  }
  /** where people can go, as last planned */
  get walk(): Walk | null { return this.ways?.walk() ?? null; }
  /** every piece's plan, as now known */
  get plans(): ReadonlyMap<string, string> { return this.had; }
}
/** make a piece */
export function make(p: Plan): Meshed | null { begin(); if ('house' in p) drawHouse(p.house); else if ('rock' in p) drawRock(p.rock); else drawSite(p.parts); return finish(); }
