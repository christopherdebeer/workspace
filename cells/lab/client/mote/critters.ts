/**
 * Mote: the wild things, and the loose matter of the floor. Neither is solved like the creature: a critter is a few
 * linked spheres, a piece of matter one, each moving by simple rules over the same floor and grains, meeting the
 * creature's skin point by point and each other.
 *
 * They have lives of their own, not only the creature's:
 *
 * - **Prey** (ciliates, about 2 cm) graze the world's food and loose organic scraps, and divide when they have eaten
 *   enough. They flee what hunts them (the creature or a predator), fast but not for long. To catch one, roll into it;
 *   hit hard or held against the skin, it is engulfed.
 * - **Predators** (about 4.5 cm, dense, amber) hunt prey first and the creature if nothing better is near, stalking
 *   and lunging; sated, they rest. A bite costs the creature vigour. Rolled into hard, a predator is stunned, and flees.
 * - **Phages** (specks, in swarms) drift to a host (the creature, a ciliate, a predator) and latch on. On the creature
 *   they drain a little; a fast roll shakes them off. Three on a ciliate for long enough burst it: more phages, and
 *   scraps of it left on the floor.
 * - **Loose matter**: grit (sediment, some of it large) and organic scraps, lying where the world made them, per
 *   chunk, and staying where they are moved to. Rolled over, pieces stick to the skin (scraps more readily) and ride
 *   round with it: their weight tilts its balance, and a large piece meeting the floor is a lump it rolls over. A fast
 *   roll flings them off, and the floor scrapes them off; scraps are drawn in and digested after a while.
 *
 * Everything runs on the creature's own time (dt): rates, not chances an update, so it plays the same at 30 or 120.
 *
 * Vigour is its metabolism, not a clock running out: a slow basal cost, crawling costs more, phages and bites cost;
 * food, prey and scraps restore it. Low, it crawls weakly and hunts food harder, but it always can.
 *
 * The creature feels all of it as forces on its points (contacts, bites, the weight and floor of what it carries),
 * added to the solvers' springs.
 */
import type { Creature } from './creature';
import { CHUNK, FINE1, FOOD_R, floorHeight, type Food, type World } from './world';
import { seeded } from '../kit/rng';
import { Soft } from './soft';

export type Kind = 'prey' | 'predator' | 'phage' | 'rival';
const KIND_ID: Record<Kind, number> = { prey: 0, predator: 1, phage: 2, rival: 5 };

export const CRITTERS = {
  /** how many of each about the creature (within `range`, m); rates of arrival (a second) */
  prey: 7, predators: 1, phages: 16, range: 1.4, spawnNear: 0.6, spawnFar: 1.2, forget: 2.6,
  preyRate: 0.5, predatorRate: 0.07, swarmRate: 0.03, predatorAfter: 12,
  /** prey: radii, speeds (m/s), fear (m), burst (s), how far it sees food (m), food to divide, most nearby */
  preyR: [0.0075, 0.0055], preyGraze: 0.022, preyFlee: 0.11, preyFear: 0.14, preyBurst: 2.2, preySee: 0.3, preyDivide: 2, preyMax: 12,
  /** predators: radii, speeds, sight, lunge reach, lunge (s), rest (s), rest sated (s) */
  predR: [0.015, 0.012, 0.009], predStalk: 0.045, predLunge: 0.24, predSee: 0.8, predStrike: 0.05, predLungeT: 0.35, predRest: 2.5, predSated: 12,
  /** a bite (vigour), its shove (N), a stun (the skin's own speed into it, m/s; how long, s) */
  bite: 0.1, biteForce: 2.5, stunSpeed: 0.22, stunT: 3,
  /** phages: radius, drift, sight, drain on the creature (vigour/s), skin speed that shakes one off; how many burst a ciliate, after (s) */
  phageR: 0.0028, phageDrift: 0.04, phageSee: 1.4, phageDrain: 0.0015, shake: 0.16, maxLatched: 10, lyse: 3, lyseT: 4, phageMax: 30, latchLife: 22,
  /** vigour: basal cost a second, crawling's, worth of food, prey, a scrap */
  basal: 0.0005, crawling: 0.003, food: 0.25, preyWorth: 0.3, scrapWorth: 0.03,
  /** growth: its size is exp(g) of the mesh's. What it eats beyond full goes to growing (g a unit of vigour), and so
   *  does a share of what it eats while well fed; starving, it lives on itself (g a second, and the vigour it gets for
   *  each unit of g); the bounds of g. What a piece is worth goes as its volume against the body's (see worth) */
  grow: 0.4, growShare: 0.35, growFrom: 0.8, shrink: 0.006, selfWorth: 3, gMin: Math.log(0.03), gMax: Math.log(2.5),
  /** rivals (amoebae, like the creature but smaller): how many, arrival rate, crawl (m/s), sight (m), radius at birth,
   *  growth a meal, radius at which it divides, most at once */
  rivals: 2, rivalRate: 0.05, rivalCrawl: 0.014, rivalSee: 0.8, rivalBirth: 0.022, rivalGrow: 0.004, rivalDivide: 0.036, rivalMax: 5,
  /** phages as a flock: neighbourhood (m), separation, alignment, cohesion, seeking weights */
  flock: 0.05, sep: 1.6, align: 0.6, cohere: 0.5, seek: 1.0,
  /** contact stiffness between a critter and the skin (N/m of overlap) */
  push: 60,
  /** loose matter: pieces a chunk (scaled by its crowding), sticking rates (/s, at speed), flung off above (m/s), most carried */
  matter: 70, stickGrit: 2.5, stickScrap: 7, flingGrit: 0.35, flingScrap: 0.5, scrape: 4, carried: 60, digest: 8,
  /** its weight a piece (kg, at 4 mm; as the cube of size; in water, about half of it), the floor under a carried piece:
   *  its stiffness (N/m), the most it pushes (N), its rolling resistance (a share of that push); all it carries weighs at
   *  most this share of the body's own weight */
  pieceMass: 0.002, pieceWet: 0.5, pieceFloorK: 120, pieceFloorMax: 0.12, pieceRoll: 0.08, carriedMax: 0.15,
};

interface Critter {
  /** its size class: the world's own critters 1, smaller kinds of them a third, a ninth… (lengths and speeds scale
   *  with it; see Critters.of) */
  z: number;
  id: number; kind: Kind; seg: number[][]; r: number[]; spacing: number;
  heading: number; vel: number[]; state: string; t: number; stamina: number; phase: number;
  touch: number; stuns: number; fed: number;
  /** its soft body (prey, predators, rivals), and its size (rivals: radius, m) */
  soft: Soft | null; size: number;
  /** latched (phage): on the creature (a skin point), or on a critter (its id, at its head), and the offset */
  latch: { pt: number; host: number; off: number[]; at: number } | null;
  /** eaten (prey, by the creature): the skin point it went in by, since when */
  eaten: { pt: number; at: number } | null;
  alpha: number; dead: boolean;
}
interface Piece {
  x: number; y: number; z: number; r: number; scrap: boolean;
  v: number[]; awake: boolean;
  stuck: { pt: number; off: number[]; at: number } | null; gone: number;
}

export type CritterEvent = { kind: 'ate' | 'bitten' | 'stunned' | 'latched' | 'shaken' | 'depleted' | 'hunted' | 'lysed' | 'rivalAte' | 'grew' | 'shrank'; what: Kind; near: boolean };
/** the world's food, as main.ts keeps it (pieces eaten by anyone are gone for all) */
export interface FoodSource { near: (x: number, z: number, r: number, rMin: number, rMax: number) => Food[]; take: (id: number) => void }

/** the lengths and speeds of CRITTERS (m, m/s), which a size class scales; and its bite, a weight, as the cube */
const LENGTHS = ['range', 'spawnNear', 'spawnFar', 'forget', 'preyR', 'preyGraze', 'preyFlee', 'preyFear', 'preySee', 'predR', 'predStalk', 'predLunge', 'predSee', 'predStrike', 'phageR', 'phageDrift', 'phageSee', 'rivalCrawl', 'rivalSee', 'rivalBirth', 'rivalGrow', 'rivalDivide', 'flock'] as const;
/** the size classes there are (z = 3^−k), and which live about a creature of size S: from a sixth of it to four times */
export const CLASSES = [1, 1 / 3, 1 / 9, 1 / 27, 1 / 81];
export const classesFor = (S: number) => CLASSES.filter((z) => z >= S / 6 && z <= S * 4);

export class Critters {
  readonly list: Critter[] = [];
  readonly matter: Piece[] = [];
  vigour = 1;
  /** log of its size against the mesh (main.ts saves it between visits) */
  g = 0; private toldG = 0;
  get size() { return Math.exp(this.g); }
  /** what it carries weighs at most carriedMax of its own weight: their weights scaled down to that */
  private carriedScale = 1;
  caught = 0; bites = 0; picked = 0; shed = 0;
  /** the force on each creature point this frame (N, in the creature's frame: see frame.ts. A contact's push, a
   * spring on a true overlap, over its size; a weight or a shove over the cube of its size, so it is the same share of
   * the body's own weight as it would be in the world) */
  readonly force: Float64Array;
  /** for the renderer: per sphere (x, y, z, r), and (kind, phase, glow, alpha) */
  readonly inst: Float32Array; readonly look: Float32Array; count = 0; matterStart = 0;
  food: FoodSource | null = null;
  private prev: Float64Array | null = null; private vel: Float64Array; private rnd: () => number; private nextId = 1; private time = 0;
  private seeded = new Set<string>(); private cache = new Map<string, Float32Array>();
  private saidDepleted = false;
  static readonly MAX = 640;
  /** soft bodies for the renderer: points (world), their place on the body (for texture), look (kind, phase, glow, alpha) a point, and how many bodies */
  static readonly SOFTS = 40;
  readonly softPos: Float32Array; readonly softRest: Float32Array; readonly softLook: Float32Array; readonly softTris: Uint32Array; softCount = 0; readonly softN: number; readonly softMax = Critters.SOFTS;
  private press: Float64Array;

  constructor(readonly world: World, readonly c: Creature, readonly seed: number) {
    const n = c.mesh.n;
    this.force = new Float64Array(3 * n); this.vel = new Float64Array(3 * n);
    this.inst = new Float32Array(4 * Critters.MAX); this.look = new Float32Array(4 * Critters.MAX);
    this.rnd = seeded(seed * 7919 + 3);
    const probe = new Soft(() => 0.5);
    this.softN = probe.n;
    this.softPos = new Float32Array(3 * probe.n * Critters.SOFTS).fill(-50); this.softRest = new Float32Array(3 * probe.n * Critters.SOFTS); this.softLook = new Float32Array(4 * probe.n * Critters.SOFTS);
    this.softTris = new Uint32Array(probe.tris.length * Critters.SOFTS);
    for (let k = 0; k < Critters.SOFTS; k++) for (let i = 0; i < probe.tris.length; i++) this.softTris[k * probe.tris.length + i] = probe.tris[i] + k * probe.n;
    this.press = new Float64Array(3 * c.mesh.surfPts.length);
  }

  /** the constants for size class z (cached; remade when the dials change them) */
  private kz = new Map<number, typeof CRITTERS>(); private kzOf: string = '';
  of(z: number): typeof CRITTERS {
    const sig = `${CRITTERS.preyR[0]},${CRITTERS.predSee},${CRITTERS.phageSee},${CRITTERS.preyGraze},${CRITTERS.rivalCrawl},${CRITTERS.range}`;
    if (sig !== this.kzOf) { this.kz.clear(); this.kzOf = sig; }
    let k = this.kz.get(z);
    if (!k) {
      const o: Record<string, unknown> = { ...CRITTERS };
      for (const key of LENGTHS) { const v = CRITTERS[key] as number | number[]; o[key] = Array.isArray(v) ? v.map((x) => x * z) : v * z; }
      o.biteForce = CRITTERS.biteForce * z ** 3;
      k = o as typeof CRITTERS; this.kz.set(z, k);
    }
    return k;
  }
  /** start at size exp(g) (a saved visit) */
  grown(g: number) { this.g = this.toldG = Math.max(CRITTERS.gMin, Math.min(CRITTERS.gMax, g)); }
  reset() { this.list.length = 0; this.matter.length = 0; this.seeded.clear(); this.vigour = 1; this.caught = this.bites = this.picked = this.shed = 0; this.prev = null; this.time = 0; this.saidDepleted = false; }
  latchedOf(z: number) { let k = 0; for (const q of this.list) if (q.latch && q.latch.host === 0 && q.z === z) k++; return k; }
  get latched() { let k = 0; for (const q of this.list) if (q.latch && q.latch.host === 0) k++; return k; }
  get carried() { let k = 0; for (const p of this.matter) if (p.stuck) k++; return k; }
  /** its metabolic state, for the page and the crawl */
  get mood() { return this.vigour > 0.7 ? 'well fed' : this.vigour > 0.35 ? 'hungry' : this.vigour > 0.12 ? 'depleted' : 'starving'; }
  /** how hard it can work (0.4–1) */
  get power() { const t = Math.min(1, this.vigour / 0.4); return 0.4 + 0.6 * t * t * (3 - 2 * t); }
  fed(worth = CRITTERS.food) {
    const K = CRITTERS;
    // (well fed, a share goes to growing; beyond full, all of it)
    const share = this.vigour > K.growFrom ? worth * K.growShare : 0, rest = worth - share;
    const over = Math.max(0, this.vigour + rest - 1);
    this.vigour = Math.min(1, this.vigour + rest);
    this.g = Math.min(K.gMax, this.g + (share + over) * K.grow);
    if (this.vigour > 0.3) this.saidDepleted = false;
  }
  /** its body's radius (m, in the world) */
  get bodyR() { return 0.05 * this.size; }
  /** what a piece of radius r is worth: `base` for one `r0` across at its first size, as the cube of r against its body */
  worth(r: number, base: number, r0: number) { return base * Math.max(0.04, Math.min(1.5, ((r / this.bodyR) / (r0 / 0.05)) ** 3)); }
  /** whether it can take in a thing of radius r (much bigger, it is only a thing to push against) */
  canEat(r: number) { return r < 0.55 * this.bodyR; }
  /** in the menu: the world goes on, but nothing costs it anything */
  harmless = false;
  spend(v: number) { if (this.harmless) return; this.vigour = Math.max(0, this.vigour - v); }
  predatorNear(c: number[], r: number): number[] | null {
    let best: number[] | null = null, bd = r;
    for (const q of this.list) if (q.kind === 'predator' && (q.state === 'stalk' || q.state === 'lunge')) { const d = Math.hypot(q.seg[0][0] - c[0], q.seg[0][2] - c[2]); if (d < bd) { bd = d; best = q.seg[0]; } }
    return best;
  }

  // ─── the terrain, each critter's own (not only the grains the creature's solver has) ─────────────────────
  private grains(x: number, z: number): Float32Array[] {
    const out: Float32Array[] = [], i0 = Math.floor(x / CHUNK), j0 = Math.floor(z / CHUNK);
    const fx = x / CHUNK - i0, fz = z / CHUNK - j0;
    for (const di of [-1, 0, 1]) for (const dj of [-1, 0, 1]) {
      if ((di === -1 && fx > 0.1) || (di === 1 && fx < 0.9) || (dj === -1 && fz > 0.1) || (dj === 1 && fz < 0.9)) continue;
      const key = `${i0 + di},${j0 + dj}`;
      let g = this.cache.get(key);
      if (!g) { g = this.world.chunk(i0 + di, j0 + dj).grains; this.cache.set(key, g); }
      out.push(g);
    }
    return out;
  }
  /** pushed out of any grain; true if it touched one */
  private outOfGrains(p: number[], r: number): boolean {
    let hit = false;
    for (const G of this.grains(p[0], p[2])) for (let q = 0; q < G.length; q += 4) {
      const dx = p[0] - G[q], dy = p[1] - G[q + 1], dz = p[2] - G[q + 2], d = Math.hypot(dx, dy, dz), m = G[q + 3] + r - d;
      if (m > 0 && d > 1e-9) { p[0] += (dx / d) * m; p[2] += (dz / d) * m; p[1] = Math.max(p[1], p[1] + (dy / d) * m * 0.3); hit = true; }
    }
    return hit;
  }

  /** advance `dt` seconds of the creature's time; x: its points (true, in the world); crawling: whether it is crawling now */
  tick(dt: number, x: ArrayLike<number>, crawling: boolean, on: (e: CritterEvent) => void) {
    if (dt <= 0) return;
    dt = Math.min(dt, 0.05);
    this.time += dt;
    const c = this.c, n = c.mesh.n, K = CRITTERS;
    if (this.prev) for (let o = 0; o < 3 * n; o++) this.vel[o] = (x[o] - this.prev[o]) / dt;
    this.prev = Float64Array.from(x as ArrayLike<number>);
    const cen = [0, 0, 0];
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) cen[k] += x[3 * i + k] / n;
    this.force.fill(0);
    if (this.cache.size > 64) this.cache.clear();
    this.spend((K.basal + (crawling ? K.crawling : 0)) * dt);

    { const sp = this.c.mesh.surfPts; for (let k = 0; k < sp.length; k++) { const i = sp[k]; this.press[3 * k] = x[3 * i]; this.press[3 * k + 1] = x[3 * i + 1]; this.press[3 * k + 2] = x[3 * i + 2]; } }
    this.spawn(cen, dt);
    this.lay(cen);
    const byId = new Map(this.list.map((q) => [q.id, q]));
    for (const q of this.list) { this.live(q, dt, x, cen, byId, on); if (!q.dead) this.body(q, dt, cen); }
    for (let i = this.list.length - 1; i >= 0; i--) if (this.list[i].dead) this.list.splice(i, 1);
    this.loose(dt, x, cen);
    if (this.vigour < 0.12 && !this.saidDepleted) { this.saidDepleted = true; on({ kind: 'depleted', what: 'prey', near: true }); }
    // (starving: it lives on its own body, and shrinks)
    if (this.vigour < 0.05 && this.g > K.gMin) { const d = Math.min(this.g - K.gMin, K.shrink * dt); this.g -= d; this.vigour += d * K.selfWorth; }
    // (each tenth bigger or smaller, said)
    if (this.g - this.toldG > 0.0953) { this.toldG = this.g; on({ kind: 'grew', what: 'prey', near: true }); }
    else if (this.toldG - this.g > 0.0953) { this.toldG = this.g; on({ kind: 'shrank', what: 'prey', near: true }); }
    this.pack(cen);
  }

  // ─── one critter's moment ─────────────────────────────────────────────────────────────────────────────────
  private live(q: Critter, dt: number, x: ArrayLike<number>, cen: number[], byId: Map<number, Critter>, on: (e: CritterEvent) => void) {
    const K = this.of(q.z), z = q.z, S = this.size, R = this.c.mesh.R * S, h = q.seg[0];
    const nearMe = Math.hypot(h[0] - cen[0], h[2] - cen[2]) < 0.6 * Math.max(z, S);
    if (!q.latch && !q.eaten && Math.hypot(h[0] - cen[0], h[2] - cen[2]) > K.forget) { q.dead = true; return; }
    q.t += dt; q.phase += dt;
    if (q.eaten) {
      const k = this.time - q.eaten.at, p = q.eaten.pt, s = Math.min(1, k / 0.6) * 0.5;
      for (const sg of q.seg) for (let d = 0; d < 3; d++) sg[d] = x[3 * p + d] + (cen[d] - x[3 * p + d]) * s;
      q.alpha = Math.max(0, 1 - k / 8);
      if (q.alpha <= 0) q.dead = true;
      return;
    }
    if (q.latch) {
      if (q.latch.host === 0) {
        const p = q.latch.pt, sp = Math.hypot(this.vel[3 * p], this.vel[3 * p + 1], this.vel[3 * p + 2]);
        for (let d = 0; d < 3; d++) h[d] = x[3 * p + d] + q.latch.off[d];
        this.spend(K.phageDrain * dt);
        // (spent: a phage on the skin gives out after a while and drops off, dead)
        if (this.time - q.latch.at > K.latchLife * (0.7 + 0.6 * ((q.id * 0.618) % 1))) { q.dead = true; return; }
        if (sp > K.shake * S && this.rnd() < 1 - Math.exp(-dt * 8 * (sp / (K.shake * S)))) {
          q.latch = null; q.state = 'tumble'; q.t = 0;
          q.vel = [this.vel[3 * p] * 1.3, Math.abs(this.vel[3 * p + 1]) + 0.05 * z, this.vel[3 * p + 2] * 1.3];
          on({ kind: 'shaken', what: 'phage', near: true });
        }
      } else {
        const host = byId.get(q.latch.host);
        if (!host || host.dead || host.eaten) { q.latch = null; q.state = 'tumble'; q.t = 0; q.vel = [(this.rnd() - 0.5) * 0.05 * z, 0.03 * z, (this.rnd() - 0.5) * 0.05 * z]; return; }
        for (let d = 0; d < 3; d++) h[d] = host.seg[0][d] + q.latch.off[d];
      }
      return;
    }
    // what's about: the creature (its skin, roughly), hunters, prey
    const dx = cen[0] - h[0], dz = cen[2] - h[2], dc = Math.hypot(dx, dz) || 1, gap = dc - R, toMe = Math.atan2(dz, dx);
    let want = q.heading, speed = 0;
    const wander = (rate: number) => { q.heading += (this.rnd() - 0.5) * rate * dt * 2; want = q.heading; };
    const toward = (p: number[]) => Math.atan2(p[2] - h[2], p[0] - h[0]);
    const dist = (p: number[]) => Math.hypot(p[0] - h[0], p[2] - h[2]);
    const load = this.list.filter((o) => o.latch && o.latch.host === q.id).length;
    if (q.kind === 'prey') {
      q.stamina = Math.min(K.preyBurst, q.stamina + dt * 0.4);
      // (the nearest hunter: the creature, or a predator on the hunt)
      let fear = gap < K.preyFear && this.canEat(q.r[0]) ? toMe : NaN, fd = gap;
      for (const o of this.list) if (o.kind === 'predator' && !o.dead && o.r[0] > q.r[0] && (o.state === 'stalk' || o.state === 'lunge')) { const d = dist(o.seg[0]) - o.r[0]; if (d < K.preyFear && d < fd) { fd = d; fear = toward(o.seg[0]); } }
      if (!isNaN(fear) && q.stamina > 0) q.state = 'flee';
      else if (q.state === 'flee' && (isNaN(fear) || q.stamina <= 0)) q.state = 'graze';
      if (q.state === 'flee') { want = fear + Math.PI + Math.sin(q.phase * 3) * 0.5; speed = K.preyFlee * (0.4 + 0.6 * Math.min(1, q.stamina)); q.stamina -= dt * 1.4; }
      else {
        // grazing: the nearest food or scrap it can see, else wandering
        const f = this.food?.near(h[0], h[2], K.preySee, 0.4 * z * FOOD_R, 1.4 * z * FOOD_R)[0];
        let goal: number[] | null = f ? [f.x, 0, f.z] : null, scrap: Piece | null = null;
        if (!goal) for (const p of this.matter) if (p.scrap && !p.stuck && p.gone === 0 && Math.abs(p.x - h[0]) < K.preySee && Math.abs(p.z - h[2]) < K.preySee) { const d = dist([p.x, 0, p.z]); if (d < K.preySee && (!goal || d < dist(goal))) { goal = [p.x, 0, p.z]; scrap = p; } }
        if (goal) {
          want = toward(goal); speed = K.preyGraze * 1.3;
          if (dist(goal) < q.r[0] + 0.008 * z) {
            if (f) this.food!.take(f.id); else if (scrap) scrap.gone = 1;
            q.fed++; q.state = 'graze';
            if (q.fed >= K.preyDivide && this.list.filter((o) => o.kind === 'prey' && o.z === z && !o.dead).length < K.preyMax) { q.fed = 0; this.make('prey', cen, [h[0] + 0.015 * z, h[2] + 0.015 * z], z); }
          }
        } else { wander(2); speed = K.preyGraze * (0.6 + 0.4 * Math.sin(q.phase * 0.7 + q.id)); }
      }
      speed *= Math.max(0.3, 1 - 0.15 * load);
      // (burst by its phages)
      if (load >= K.lyse) { q.t = q.state === 'lysing' ? q.t : 0; q.state = 'lysing'; }
      if (q.state === 'lysing' && q.t > K.lyseT) { this.lyse(q, on, nearMe); return; }
    } else if (q.kind === 'predator') {
      // its quarry: the nearest prey, else the creature
      let prey: Critter | null = null, pd = K.predSee;
      for (const o of this.list) if (o.kind === 'prey' && !o.dead && !o.eaten && o.r[0] < q.r[0] && o.r[0] > q.r[0] * 0.15) { const d = dist(o.seg[0]); if (d < pd) { pd = d; prey = o; } }
      const notice = this.bodyR > q.r[0] * 0.4, quarry = prey && (pd < gap * 1.3 || !notice) ? prey.seg[0] : gap < K.predSee && notice ? cen : null, qd = quarry === cen ? gap : pd;
      // (a creature big enough to eat it: it keeps away)
      if (this.canEat(q.r[0]) && gap < K.predSee * 0.4 && q.state !== 'stunned') { q.state = 'flee'; q.t = 0; }
      if (q.state === 'stunned') { speed = 0; if (q.t > K.stunT) { q.state = 'flee'; q.t = 0; } }
      else if (q.state === 'flee') { want = toMe + Math.PI; speed = K.predStalk * 1.4; if (q.t > (q.stuns > 1 ? 99 : 4)) { q.state = 'roam'; q.t = 0; } }
      else if (q.state === 'lunge') { if (quarry) want = toward(quarry); speed = K.predLunge; if (q.t > K.predLungeT) { q.state = 'rest'; q.t = 0; } }
      else if (q.state === 'rest' || q.state === 'sated') { wander(1); speed = K.predStalk * 0.4; if (q.t > (q.state === 'sated' ? K.predSated : K.predRest)) { q.state = 'roam'; q.t = 0; } }
      else if (quarry) {
        q.state = 'stalk'; want = toward(quarry) + Math.sin(q.phase * 0.8) * 0.4; speed = K.predStalk;
        if (qd < K.predStrike + q.r[0]) { q.state = 'lunge'; q.t = 0; }
      } else { q.state = 'roam'; wander(2); speed = K.predStalk * 0.5; }
      speed *= Math.max(0.3, 1 - 0.1 * load);
      // (it catches a ciliate)
      if (prey && (q.state === 'lunge' || q.state === 'stalk') && pd < q.r[0] + prey.r[0]) {
        prey.dead = true; q.state = 'sated'; q.t = 0;
        this.scraps(prey.seg[0], 1, prey.z);
        on({ kind: 'hunted', what: 'predator', near: nearMe });
      }
      if (load >= 5) { q.dead = true; this.scraps(h, 3, z); return; }
    } else if (q.kind === 'rival') {
      // an amoeba like the creature, smaller: crawls (in pulses) to the nearest food or scrap it senses, takes it, grows,
      // and divides when big enough. It wants the same food the creature does
      const f = this.food?.near(h[0], h[2], K.rivalSee, 0.4 * z * FOOD_R, 1.4 * z * FOOD_R)[0];
      let goal: number[] | null = f ? [f.x, 0, f.z] : null, scrap: Piece | null = null;
      if (!goal) for (const p of this.matter) if (p.scrap && !p.stuck && p.gone === 0 && Math.abs(p.x - h[0]) < 0.3 * z && Math.abs(p.z - h[2]) < 0.3 * z) { const d = dist([p.x, 0, p.z]); if (!goal || d < dist(goal)) { goal = [p.x, 0, p.z]; scrap = p; } }
      const pulse = 0.35 + 0.65 * Math.max(0, Math.sin(q.phase * 1.6));
      if (this.canEat(q.r[0]) && gap < K.rivalSee * 0.3) { want = toMe + Math.PI; speed = K.rivalCrawl * 1.2 * pulse; q.state = 'flee'; }
      else if (goal) { want = toward(goal); speed = K.rivalCrawl * pulse; q.state = 'forage'; }
      else { wander(0.8); speed = K.rivalCrawl * 0.5 * pulse; q.state = 'roam'; }
      if (goal && dist(goal) < q.size * 0.9) {
        if (f) { this.food!.take(f.id); on({ kind: 'rivalAte', what: 'rival', near: nearMe }); } else if (scrap) scrap.gone = 1;
        q.size += f ? K.rivalGrow : K.rivalGrow * 0.25; q.r[0] = q.size * 0.9;
        if (q.size >= K.rivalDivide && this.list.filter((o) => o.kind === 'rival' && o.z === z && !o.dead).length < K.rivalMax) {
          q.size = K.rivalBirth * 1.1; q.r[0] = q.size * 0.9;
          this.make('rival', cen, [h[0] + q.size, h[2] + q.size * 0.5], z);
        }
      }
      speed *= Math.max(0.3, 1 - 0.08 * load);
      if (load >= 6) { q.dead = true; this.scraps(h, 4); return; }
    } else {
      if (q.state === 'tumble') { if (q.t > 2.5) { q.state = 'roam'; q.t = 0; } }
      else {
        // its host: the creature or a critter, whichever is nearest
        let best: number[] | null = gap < K.phageSee && this.bodyR > 6 * K.phageR ? cen : null, bd = best ? gap : 9, host: Critter | null = null;
        for (const o of this.list) if (o.kind !== 'phage' && !o.dead && !o.eaten && o.state !== 'lysing' && o.r[0] > 2 * q.r[0] && o.r[0] < 12 * q.r[0]) { const d = dist(o.seg[0]) - o.r[0]; if (d < bd && d < 0.4 * z) { bd = d; best = o.seg[0]; host = o; } }
        if (host && bd < 0.003 * z) { q.latch = { pt: -1, host: host.id, off: [h[0] - host.seg[0][0], h[1] - host.seg[0][1], h[2] - host.seg[0][2]], at: this.time }; return; }
        // a flock (boids): apart from its nearest, along with them, toward their middle, and toward a host
        let sx = 0, sz = 0, ax = 0, az = 0, cx = 0, cz = 0, nn = 0;
        for (const o of this.list) {
          if (o === q || o.kind !== 'phage' || o.latch || o.state === 'tumble') continue;
          const ox = o.seg[0][0] - h[0], oz = o.seg[0][2] - h[2], d = Math.hypot(ox, oz);
          if (d > K.flock || d < 1e-6) continue;
          nn++; cx += ox; cz += oz; ax += o.vel[0]; az += o.vel[2];
          const w = (K.flock - d) / (K.flock * d); sx -= ox * w; sz -= oz * w;
        }
        let gx = 0, gz = 0;
        if (best) { const l = dist(best) || 1; gx = (best[0] - h[0]) / l; gz = (best[2] - h[2]) / l; }
        else { q.heading += (this.rnd() - 0.5) * 3 * dt; gx = Math.cos(q.heading) * 0.4; gz = Math.sin(q.heading) * 0.4; }
        let vx = gx * K.seek + sx * K.sep * 0.02, vz = gz * K.seek + sz * K.sep * 0.02;
        if (nn) { const al = Math.hypot(ax, az) || 1; vx += (ax / al) * K.align + (cx / nn / K.flock) * K.cohere; vz += (az / al) * K.align + (cz / nn / K.flock) * K.cohere; }
        const vl = Math.hypot(vx, vz) || 1, sp = K.phageDrift * (best ? 1 : 0.5) * (0.85 + 0.3 * Math.sin(q.phase * 5 + q.id));
        const k = 1 - Math.exp(-dt * 4);
        q.vel[0] += ((vx / vl) * sp - q.vel[0]) * k; q.vel[2] += ((vz / vl) * sp - q.vel[2]) * k;
        q.heading = Math.atan2(q.vel[2], q.vel[0]); want = q.heading; speed = -1;
      }
    }
    // turn toward what it wants, swim (side to side), meet the floor and the grains
    let d = want - q.heading; d = Math.atan2(Math.sin(d), Math.cos(d));
    q.heading += Math.max(-6 * dt, Math.min(6 * dt, d));
    if (q.kind === 'phage' && q.state === 'tumble') { q.vel[1] -= 0.4 * z * dt; for (const k of [0, 2]) q.vel[k] *= Math.exp(-2 * dt); }
    else if (q.state === 'stunned') { for (const k of [0, 2]) q.vel[k] *= Math.exp(-4 * dt); }
    else if (speed >= 0) {
      const sway = q.kind === 'phage' || q.kind === 'rival' ? 0 : Math.sin(q.phase * (q.kind === 'prey' ? 9 : 4)) * 0.35;
      const a = q.heading + sway, k = 1 - Math.exp(-dt * 6);
      q.vel[0] += (Math.cos(a) * speed - q.vel[0]) * k; q.vel[2] += (Math.sin(a) * speed - q.vel[2]) * k; q.vel[1] = 0;
    }
    for (let k = 0; k < 3; k++) h[k] += q.vel[k] * dt;
    const floor = floorHeight(this.world.waves, h[0], h[2]);
    if (q.kind === 'phage') {
      const hover = q.state === 'tumble' ? q.r[0] : q.r[0] + (0.01 + 0.03 * (0.5 + 0.5 * Math.sin(q.phase * 0.9 + q.id))) * z;
      if (q.state === 'tumble') { if (h[1] < floor + hover) { h[1] = floor + hover; q.vel[1] = 0; } } else h[1] += (floor + hover - h[1]) * (1 - Math.exp(-dt * 2));
    } else h[1] = floor + q.r[0] * 0.95;
    if (this.outOfGrains(h, q.r[0])) q.heading += (this.rnd() - 0.5) * 0.5;
    for (let s = 1; s < q.seg.length; s++) {
      const a = q.seg[s - 1], b = q.seg[s], l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1;
      for (let k = 0; k < 3; k++) b[k] = a[k] + ((b[k] - a[k]) / l) * q.spacing;
      b[1] = floorHeight(this.world.waves, b[0], b[2]) + q.r[s] * 0.95;
    }
    if (gap < 0.05 * z + 0.01 * S) this.meet(q, dt, x, cen, on);
  }

  /** a ciliate burst by its phages: scraps of it, and more phages */
  private lyse(q: Critter, on: (e: CritterEvent) => void, near: boolean) {
    q.dead = true;
    const h = q.seg[0];
    this.scraps(h, 2, q.z);
    const free = this.list.filter((o) => o.kind === 'phage' && o.z === q.z).length;
    for (let k = 0; k < 2 && free + k < CRITTERS.phageMax; k++) this.make('phage', h, [h[0] + (this.rnd() - 0.5) * 0.03 * q.z, h[2] + (this.rnd() - 0.5) * 0.03 * q.z], q.z);
    on({ kind: 'lysed', what: 'phage', near });
  }

  /** a critter against the skin */
  private meet(q: Critter, dt: number, x: ArrayLike<number>, cen: number[], on: (e: CritterEvent) => void) {
    const K = this.of(q.z), z = q.z, sp = this.c.mesh.surfPts, weight = q.kind === 'predator' ? 1 : q.kind === 'rival' ? 0.8 : q.kind === 'prey' ? 0.4 : 0.05;
    let touched = false, hardest = 0, at = -1;
    for (let s = 0; s < q.seg.length; s++) {
      const g = q.seg[s], r = q.r[s] + 0.002 * z;
      for (const i of sp) {
        const dx = g[0] - x[3 * i], dy = g[1] - x[3 * i + 1], dz = g[2] - x[3 * i + 2], d = Math.hypot(dx, dy, dz);
        if (d >= r || d < 1e-9) continue;
        let nx = dx / d, ny = dy / d, nz = dz / d;
        const ox = g[0] - cen[0], oz = g[2] - cen[2];
        if (nx * ox + nz * oz < 0) { const l = Math.hypot(ox, oz) || 1; nx = ox / l; ny = 0; nz = oz / l; }
        const m = r - d;
        g[0] += nx * m * (1 - weight * 0.5); g[2] += nz * m * (1 - weight * 0.5);
        const f = Math.min(3, (K.push * m * weight) / this.size);
        this.force[3 * i] -= nx * f; this.force[3 * i + 1] -= ny * f * 0.3; this.force[3 * i + 2] -= nz * f;
        // (how hard the skin met it: the skin's own speed into it; the critter's own speed doesn't count, so a
        // lunge into a still creature can't stun the predator)
        const into = this.vel[3 * i] * nx + this.vel[3 * i + 2] * nz;
        if (into > hardest) hardest = into;
        touched = true; at = i;
      }
    }
    if (!touched) { q.touch = Math.max(0, q.touch - dt * 3); return; }
    q.touch += dt;
    if (q.kind !== 'phage' && this.canEat(q.r[0]) && (hardest > 0.08 * this.size || q.touch > (q.kind === 'prey' ? 0.5 : 1))) {
      q.eaten = { pt: at, at: this.time }; q.state = 'eaten'; this.caught++; this.fed(this.worth(q.r[0], q.kind === 'prey' ? K.preyWorth : K.preyWorth * 1.6, 0.0075 * (q.kind === 'prey' ? 1 : 1.6)));
      for (const o of this.list) if (o.latch && o.latch.host === q.id) { o.latch = null; o.state = 'tumble'; o.t = 0; }
      on({ kind: 'ate', what: q.kind, near: true });
    } else if (q.kind === 'predator') {
      if (q.state !== 'stunned' && hardest > K.stunSpeed * Math.max(this.size, z)) {
        q.state = 'stunned'; q.t = 0; q.stuns++;
        q.vel = [this.vel[3 * at] * 1.2, 0, this.vel[3 * at + 2] * 1.2];
        on({ kind: 'stunned', what: 'predator', near: true });
      } else if (q.state === 'lunge' && this.bodyR > q.r[0] * 0.4) {
        this.spend(K.bite); this.bites++;
        const h = q.seg[0], l = Math.hypot(cen[0] - h[0], cen[2] - h[2]) || 1;
        for (const i of sp) {
          const d = Math.hypot(x[3 * i] - h[0], x[3 * i + 1] - h[1], x[3 * i + 2] - h[2]);
          if (d < 0.03 * z) { const w = ((1 - d / (0.03 * z)) * K.biteForce) / 8 * Math.min(8, this.size ** -3); this.force[3 * i] += ((cen[0] - h[0]) / l) * w; this.force[3 * i + 2] += ((cen[2] - h[2]) / l) * w; }
        }
        // (a bite feeds it too: as often as not, it has had enough)
        q.state = this.rnd() < 0.5 ? 'sated' : 'rest'; q.t = 0;
        on({ kind: 'bitten', what: 'predator', near: true });
      }
    } else if (q.kind === 'phage' && q.state !== 'tumble' && this.latched < K.maxLatched && this.bodyR > 6 * K.phageR) {
      q.latch = { pt: at, host: 0, off: [q.seg[0][0] - x[3 * at], q.seg[0][1] - x[3 * at + 1], q.seg[0][2] - x[3 * at + 2]], at: this.time };
      on({ kind: 'latched', what: 'phage', near: true });
    }
  }

  // ─── arrivals ─────────────────────────────────────────────────────────────────────────────────────────────
  private spawn(cen: number[], dt: number) {
    const K = CRITTERS, chance = (rate: number) => this.rnd() < 1 - Math.exp(-rate * dt);
    // (every one alive counts, near or not: those far off are forgotten soon enough)
    const count = (k: Kind, z: number) => { let m = 0; for (const q of this.list) if (q.kind === k && q.z === z && !q.eaten && !(q.latch && q.latch.host === 0)) m++; return m; };
    // (arrivals in proportion to the shortfall: an empty field fills in a few seconds, a full one barely changes)
    // (each size class that lives about a creature of its size keeps its own numbers: the one nearest its size in
    // full, the others fewer)
    const classes = classesFor(this.size);
    let own = classes[0]; for (const z of classes) if (Math.abs(Math.log(z / this.size)) < Math.abs(Math.log(own / this.size))) own = z;
    for (const z of classes) {
      const Kz = this.of(z), share = z === own ? 1 : 0.45;
      const np = count('prey', z), wantPrey = Math.round(K.prey * share);
      if (np < wantPrey && chance(K.preyRate * (wantPrey - np))) this.make('prey', cen, undefined, z);
      const nr = count('rival', z), wantR = Math.round(K.rivals * share);
      if (nr < wantR && chance(K.rivalRate * (wantR - nr))) this.make('rival', cen, undefined, z);
      if (this.time > K.predatorAfter && count('predator', z) < K.predators && chance(K.predatorRate * share)) this.make('predator', cen, undefined, z);
      if (count('phage', z) + this.latchedOf(z) < K.phages / 3 && chance(K.swarmRate * share)) {
        const a = this.rnd() * 6.283, d = Kz.spawnNear + (Kz.spawnFar - Kz.spawnNear) * this.rnd(), at = [cen[0] + Math.cos(a) * d, cen[2] + Math.sin(a) * d];
        for (let k = 0; k < Math.round(K.phages * share); k++) this.make('phage', cen, [at[0] + (this.rnd() - 0.5) * 0.12 * z, at[1] + (this.rnd() - 0.5) * 0.12 * z], z);
      }
    }
  }
  make(kind: Kind, cen: number[], at?: number[], z = 1) {
    const K = this.of(z);
    let px = 0, pz = 0;
    for (let tries = 0; tries < 8; tries++) {
      if (at) { px = at[0]; pz = at[1]; } else {
        // (just past the edge of what the creature's view holds, so life turns up in sight: a body's size and its
        // own both count, the big kept further off)
        const S = this.size, near = Math.max(0.2 * S, 0.3 * z), far = near + Math.max(0.25 * S, 0.3 * z);
        const a = this.rnd() * 6.283, d = near + (far - near) * this.rnd(); px = cen[0] + Math.cos(a) * d; pz = cen[2] + Math.sin(a) * d; }
      const p = [px, floorHeight(this.world.waves, px, pz) + 0.01 * z, pz];
      if (!this.outOfGrains(p, 0.012 * z) || at) break;
    }
    const size = kind === 'rival' ? K.rivalBirth * (0.9 + 0.2 * this.rnd()) : 0;
    const r = kind === 'prey' ? K.preyR.map((v) => v * (0.85 + 0.3 * this.rnd())) : kind === 'predator' ? K.predR.slice() : kind === 'rival' ? [size * 0.9] : [K.phageR * (0.8 + 0.4 * this.rnd())];
    const spacing = (kind === 'prey' ? 0.0065 : kind === 'predator' ? 0.012 : 0) * z;
    const heading = this.rnd() * 6.283, y = floorHeight(this.world.waves, px, pz) + r[0];
    const seg = r.map((_, s) => [px - Math.cos(heading) * spacing * s, y, pz - Math.sin(heading) * spacing * s]);
    this.list.push({ z, id: this.nextId++, kind, seg, r, spacing, heading, vel: [0, 0, 0], state: kind === 'prey' ? 'graze' : 'roam', t: 0, stamina: K.preyBurst, phase: this.rnd() * 10, touch: 0, stuns: 0, fed: 0, latch: null, eaten: null, alpha: 1, dead: false,
      soft: kind === 'phage' ? null : new Soft(seeded(this.nextId * 977 + this.seed), kind === 'rival' ? 6 : 4, kind === 'predator' ? 0.25 : 0.12), size });
  }

  /**
   * a critter's soft body: its target shape where its logic has put it (stretched along its heading, undulating,
   * lunging, putting out lobes), followed by the springs, pressed by the creature's skin when close
   */
  private body(q: Critter, dt: number, cen: number[]) {
    const b = q.soft;
    if (!b) return;
    const n = b.n, u = b.unit, T = b.target, h = q.heading, fx = Math.cos(h), fz = Math.sin(h), t = q.phase, z = q.z;
    const shrink = q.eaten ? 0.55 + 0.45 * q.alpha : 1;
    // the middle of it, and its length, breadth, height (m)
    let C: number[], L: number, W: number, H: number;
    const last = q.seg[q.seg.length - 1];
    if (q.kind === 'rival') { C = q.seg[0]; L = W = q.size; H = q.size * 0.55; }
    else {
      C = [(q.seg[0][0] + last[0]) / 2, (q.seg[0][1] + last[1]) / 2, (q.seg[0][2] + last[2]) / 2];
      L = q.spacing * (q.seg.length - 1) / 2 + (q.r[0] + q.r[q.r.length - 1]) / 2;
      W = q.r[0] * 0.95; H = q.r[0] * 0.8;
      if (q.state === 'lunge') { L *= 1.2; W *= 0.9; }
    }
    L *= shrink; W *= shrink; H *= shrink;
    const floorY = floorHeight(this.world.waves, C[0], C[2]);
    const cy = q.eaten ? C[1] : floorY + H * 0.95;
    for (let i = 0; i < n; i++) {
      let a = u[3 * i], y = u[3 * i + 1], s = u[3 * i + 2];
      let la: number, ls: number, ly: number;
      if (q.kind === 'rival') {
        // lobes: four broad bulges round its rim, swelling and shrinking in turn, the one ahead strongest when it moves
        const ang = Math.atan2(s, a), moving = q.state === 'forage' ? 1 : 0.4;
        let lob = 0;
        for (let k = 0; k < 4; k++) {
          const dir = k * 1.571 + Math.sin(t * 0.21 + k) * 0.8, amp = 0.28 * Math.max(0, Math.sin(t * (0.9 + 0.17 * k) + k * 1.9));
          lob += amp * Math.exp(-(1 - Math.cos(ang - dir)) / 0.18);
        }
        lob += 0.3 * moving * (0.5 + 0.5 * Math.sin(t * 1.6)) * Math.exp(-(1 - Math.cos(ang)) / 0.25);
        const r = 1 + lob * Math.sqrt(Math.max(0, 1 - y * y));
        la = a * L * r; ls = s * W * r; ly = y * H * (1 + lob * 0.3);
      } else {
        // a body along its heading: the tail thinner, swaying side to side as it swims
        const taper = q.kind === 'predator' ? 1 - 0.45 * Math.max(0, -a) : 1 - 0.3 * Math.max(0, -a);
        const sway = (q.kind === 'prey' ? 0.0013 : 0.0025) * z * Math.sin(a * 2.6 - t * (q.kind === 'prey' ? 9 : 4)) * (0.4 + 0.6 * Math.max(0, -a));
        la = a * L; ls = s * W * taper + sway; ly = y * H * taper;
      }
      // (turned to its heading: along → forward, side → across)
      T[3 * i] = C[0] + la * fx - ls * fz;
      T[3 * i + 1] = cy + ly;
      T[3 * i + 2] = C[2] + la * fz + ls * fx;
    }
    const near = Math.hypot(C[0] - cen[0], C[2] - cen[2]) < this.c.mesh.R * this.size + L + 0.03 * z;
    b.step(dt, this.world, near && !q.eaten ? this.press : null, 0.006 * Math.max(z, this.size), q.kind === 'rival' ? 0.7 : 1, 0.0004 * z);
  }

  // ─── loose matter ─────────────────────────────────────────────────────────────────────────────────────────
  /** the chunks about the creature given their matter, the first time it comes near (after that it stays as moved) */
  private lay(cen: number[]) {
    if (this.matter.length > 12000) { const keep = this.matter.filter((p) => p.stuck || Math.hypot(p.x - cen[0], p.z - cen[2]) < 3 * this.size); this.matter.length = 0; this.matter.push(...keep); }
    // (at every scale, as the food and the wild things are: the pieces of the scale nearest its size, of the one
    // finer (grit it can pick up) and of the one coarser (stones to roll against), each over a few of its chunks)
    const kc = Math.round(-Math.log(this.size) / Math.log(3));
    for (let k = Math.max(0, kc - 1); k <= Math.min(FINE1, kc + 1); k++) this.world.aroundAll(cen[0], cen[2], 3 ** -k, k, k, (ch) => {
      const L = 3 ** -k, key = `${k}:${ch.i},${ch.j}`;
      if (this.seeded.has(key)) return;
      this.seeded.add(key);
      const r = seeded(this.seed * 31337 + ch.i * 7919 + ch.j * 104729 + k * 15485863), N = Math.round(CRITTERS.matter * (0.4 + ch.density));
      for (let q = 0; q < N; q++) {
        const x = (ch.i + r()) * CHUNK * L, z = (ch.j + r()) * CHUNK * L, scrap = r() < 0.25, big = !scrap && r() < 0.1;
        const rad = (scrap ? 0.003 + 0.003 * r() : big ? 0.007 + 0.004 * r() : 0.0022 + 0.0035 * r()) * L;
        const p = [x, floorHeight(this.world.waves, x, z) + rad, z];
        if (this.outOfGrains(p, rad)) continue;
        this.matter.push({ x, y: p[1], z, r: rad, scrap, v: [0, 0, 0], awake: false, stuck: null, gone: 0 });
      }
    });
  }
  private loose(dt: number, x: ArrayLike<number>, cen: number[]) {
    const K = CRITTERS, S = this.size, R = this.c.mesh.R * S, sp = this.c.mesh.surfPts, G = 4.41, fw = S ** -3;
    let carried = 0, load = 0;
    for (let k = this.matter.length - 1; k >= 0; k--) {
      const p = this.matter[k];
      if (p.gone > 0) { if (p.stuck) { p.gone += dt; if (p.gone > 3) { this.matter.splice(k, 1); this.fed(K.scrapWorth); } } else this.matter.splice(k, 1); continue; }
      if (p.stuck) {
        carried++;
        const i = p.stuck.pt, svx = this.vel[3 * i], svy = this.vel[3 * i + 1], svz = this.vel[3 * i + 2], s = Math.hypot(svx, svy, svz);
        p.x = x[3 * i] + p.stuck.off[0]; p.y = x[3 * i + 1] + p.stuck.off[1]; p.z = x[3 * i + 2] + p.stuck.off[2];
        // its weight on the skin, and the floor under it: a lump it rolls over
        const m = K.pieceMass * (p.r / 0.004) ** 3;
        this.force[3 * i + 1] -= m * G * K.pieceWet * this.carriedScale * fw;
        load += m * G * K.pieceWet;
        const pen = floorHeight(this.world.waves, p.x, p.z) + 0.125 * p.r - (p.y - p.r);
        let scraped = false;
        if (pen > 0) {
          // (a lump it rolls over: the floor pushes the skin up a little, and the piece rolls with it rather than drags)
          const N = Math.min(K.pieceFloorMax * S ** 3, K.pieceFloorK * S * S * pen);  // (forces as its size cubed)
          this.force[3 * i + 1] += N * fw;
          const hs = Math.hypot(svx, svz);
          if (hs > 1e-4) { const f = Math.min(K.pieceRoll * N, hs * 0.5 * S * S); this.force[3 * i] -= (svx / hs) * f * fw; this.force[3 * i + 2] -= (svz / hs) * f * fw; }
          scraped = hs > 0.06 * S;
        }
        // flung off by a fast roll, scraped off by the floor; scraps drawn in and digested
        const fling = (p.scrap ? K.flingScrap : K.flingGrit) * S;
        const rate = (s > fling ? 3 * (s / fling) : 0) + (scraped ? K.scrape * (p.scrap ? 0.3 : 1) : 0);
        if (rate > 0 && this.rnd() < 1 - Math.exp(-rate * dt)) { p.stuck = null; p.awake = true; p.v = [svx * 1.1, Math.max(svy, 0) + 0.02 * S, svz * 1.1]; this.shed++; continue; }
        if (p.scrap && this.time - p.stuck.at > K.digest) p.gone = dt;
        continue;
      }
      const dx = p.x - cen[0], dz = p.z - cen[2], dc = Math.hypot(dx, dz);
      const close = dc < R + 0.03 * S;
      if (!p.awake && !close) continue;
      if (p.awake) {
        p.v[1] -= 1.5 * S * dt;
        for (const a of [0, 1, 2]) p.v[a] *= Math.exp(-3 * dt);
        p.x += p.v[0] * dt; p.y += p.v[1] * dt; p.z += p.v[2] * dt;
        const fl = floorHeight(this.world.waves, p.x, p.z) + p.r;
        if (p.y < fl) { p.y = fl; p.v[1] = 0; p.v[0] *= Math.exp(-10 * dt); p.v[2] *= Math.exp(-10 * dt); }
        const q = [p.x, p.y, p.z]; if (this.outOfGrains(q, p.r)) { p.x = q[0]; p.z = q[2]; p.v[0] *= 0.3; p.v[2] *= 0.3; }
        if (p.y <= fl + 1e-4 && Math.hypot(p.v[0], p.v[1], p.v[2]) < 0.004 * S) p.awake = false;
      }
      if (!close) continue;
      // the skin: sticks if the skin is moving over it, else pushes it along
      for (const i of sp) {
        const ex = p.x - x[3 * i], ey = p.y - x[3 * i + 1], ez = p.z - x[3 * i + 2], d = Math.hypot(ex, ey, ez), r = p.r + 0.0015 * S;
        if (d >= r || d < 1e-9) continue;
        const s = Math.hypot(this.vel[3 * i], this.vel[3 * i + 1], this.vel[3 * i + 2]);
        const stick = (p.scrap ? K.stickScrap : K.stickGrit) * Math.min(1, s / (0.1 * S));
        if (carried < K.carried && p.r < 0.35 * this.bodyR && s > 0.03 * this.size && this.rnd() < 1 - Math.exp(-stick * dt)) {
          const l = d || 1;
          p.stuck = { pt: i, off: [(ex / l) * p.r * 0.5, (ey / l) * p.r * 0.5, (ez / l) * p.r * 0.5], at: this.time }; this.picked++; carried++;
          break;
        }
        // (a piece much bigger than it isn't pushed about: it is something to roll against, like a grain; see obstacles)
        if (p.r >= Critters.HEAVY * this.bodyR) break;
        const nx = ex / d, ny = ey / d, nz = ez / d, m = r - d;
        p.x += nx * m; p.y = Math.max(p.y, p.y + ny * m); p.z += nz * m;
        const into = this.vel[3 * i] * nx + this.vel[3 * i + 2] * nz;
        if (into > 0) { p.v[0] += nx * into * 1.2; p.v[2] += nz * into * 1.2; p.awake = true; }
        break;
      }
    }
    // (all it carries weighs at most a share of its own weight: next moment's weights scaled to that)
    if (this.bodyW === 0) for (let i = 0; i < this.c.mesh.n; i++) this.bodyW += this.c.mass[i] * G;
    const cap = K.carriedMax * this.bodyW * this.size ** 3;
    this.carriedScale = load > cap ? cap / load : 1;
  }
  private bodyW = 0;
  /** scraps of a body left on the floor */
  private scraps(at: number[], k: number, zc = 1) {
    for (let j = 0; j < k; j++) {
      const x = at[0] + (this.rnd() - 0.5) * 0.02 * zc, z = at[2] + (this.rnd() - 0.5) * 0.02 * zc, r = (0.003 + 0.002 * this.rnd()) * zc;
      this.matter.push({ x, y: floorHeight(this.world.waves, x, z) + r, z, r, scrap: true, v: [0, 0, 0], awake: false, stuck: null, gone: 0 });
    }
  }

  /** the spheres for the renderer: critters, then matter within sight */
  private pack(cen: number[]) {
    let m = 0;
    const MAX = Critters.MAX;
    let sc = 0;
    const SN = this.softN;
    for (const q of this.list) {
      const glow = q.state === 'lunge' ? 1 : q.state === 'stunned' ? -1 : q.latch ? 0.6 : q.state === 'flee' ? 0.4 : q.state === 'lysing' ? 0.8 : 0;
      if (q.soft) {
        if (sc >= Critters.SOFTS) continue;
        const b = q.soft, o = sc * SN, a = q.alpha * (q.eaten ? 0.7 : 1);
        // (texture coordinates: its unit shape at its own size, so its detail is the right scale and stays put)
        const sz = q.kind === 'rival' ? q.size : q.r[0];
        for (let i = 0; i < SN; i++) {
          for (let k = 0; k < 3; k++) { this.softPos[3 * (o + i) + k] = b.x[3 * i + k]; this.softRest[3 * (o + i) + k] = b.unit[3 * i + k] * sz; }
          this.softLook[4 * (o + i)] = KIND_ID[q.kind]; this.softLook[4 * (o + i) + 1] = q.phase + q.id; this.softLook[4 * (o + i) + 2] = glow; this.softLook[4 * (o + i) + 3] = a;
        }
        sc++;
        continue;
      }
      for (let s = 0; s < q.seg.length && m < MAX; s++, m++) {
        const shrink = q.eaten ? 0.55 + 0.45 * q.alpha : 1;
        this.inst.set([q.seg[s][0], q.seg[s][1], q.seg[s][2], q.r[s] * shrink * (q.kind === 'phage' ? 1.8 : 1)], 4 * m);
        this.look.set([KIND_ID[q.kind], q.phase + s * 0.7 + q.id, glow, q.alpha * (q.eaten ? 0.7 : 1)], 4 * m);
      }
    }
    // (where phages hold on to the creature: a stain on its skin, growing with how long it has held)
    for (const q of this.list) if (q.kind === 'phage' && q.latch && q.latch.host === 0 && q.latch.pt >= 0 && m < MAX) {
      const held = Math.min(1, (this.time - q.latch.at) / 6), P = this.prev;
      const i = q.latch.pt, at = P ? [P[3 * i], P[3 * i + 1], P[3 * i + 2]] : q.seg[0];
      this.inst.set([at[0], at[1], at[2], (0.006 + 0.008 * held) * this.size], 4 * m);
      this.look.set([6, q.id * 1.7, 0, Math.min(1, 0.4 + held) * q.alpha], 4 * m); m++;
    }
    this.matterStart = m;
    for (let k = 0; k < this.matter.length && m < MAX; k++) {
      const p = this.matter[k];
      if (!p.stuck && Math.abs(p.x - cen[0]) > 1.6) continue;
      if (!p.stuck && Math.hypot(p.x - cen[0], p.z - cen[2]) > 1.6) continue;
      const a = p.gone > 0 ? Math.max(0, 1 - p.gone / 3) : 1;
      this.inst.set([p.x, p.y, p.z, p.r * (p.gone > 0 ? 0.6 + 0.4 * a : 1)], 4 * m);
      this.look.set([p.scrap ? 4 : 3, k * 1.37, p.stuck ? 0.5 : 0, a], 4 * m);
      m++;
    }
    this.count = m; this.softCount = sc;
  }

  /** pieces of loose matter too big for it to push (HEAVY of its radius or more), lying within `reach` of (x, z):
   *  x, y, z, radius each, for the solvers to meet as grains */
  static readonly HEAVY = 0.35;
  obstacles(x: number, z: number, reach: number): number[] {
    const out: number[] = [], min = Critters.HEAVY * this.bodyR;
    for (const p of this.matter) if (!p.stuck && p.gone === 0 && p.r >= min && Math.abs(p.x - x) < reach && Math.abs(p.z - z) < reach) out.push(p.x, p.y, p.z, p.r);
    return out;
  }
  /** the forces as springs (stiffness a point, and stiffness times a target just past where it is) */
  springs(x: ArrayLike<number>, k: Float64Array, kt: Float64Array) {
    const n = this.c.mesh.n, K = 200;
    for (let i = 0; i < n; i++) {
      const fx = this.force[3 * i], fy = this.force[3 * i + 1], fz = this.force[3 * i + 2];
      if (fx === 0 && fy === 0 && fz === 0) continue;
      k[i] += K; kt[3 * i] += K * x[3 * i] + fx; kt[3 * i + 1] += K * x[3 * i + 1] + fy; kt[3 * i + 2] += K * x[3 * i + 2] + fz;
    }
  }
}
