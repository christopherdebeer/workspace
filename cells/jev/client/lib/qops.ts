/**
 * jev · lab — operations on questions (the reopened programme, 2026-12-16).
 *
 * A question is built from observations by typed operations; code evaluates every question on every
 * world, so every relation between questions is exact. Jev only ever makes closed decisions:
 * judging a relation (outcome 1) or choosing the next edit and its operands (outcome 2).
 *
 * Pure: no I/O. The runner is devtools/qops-run.ts.
 */

/* ── worlds and the grammar ─────────────────────────────────────────── */

export type World = Record<string, boolean>;
export type Expr =
  | { op: 'obs'; item: string }
  | { op: 'eq'; a: Expr; b: Expr }
  | { op: 'count'; xs: Expr[] }
  | { op: 'group'; x: Expr; set: string[] }
  | { op: 'restrict'; x: Expr; c: Expr }
  /** label swap; used for wording ("differ", "none") in the diagnostic, never offered as an edit. */
  | { op: 'not'; x: Expr };

export const obs = (item: string): Expr => ({ op: 'obs', item });
export const eq = (a: Expr, b: Expr): Expr => ({ op: 'eq', a, b });
export const count = (...xs: Expr[]): Expr => ({ op: 'count', xs });
export const group = (x: Expr, set: string[]): Expr => ({ op: 'group', x, set });
export const restrict = (x: Expr, c: Expr): Expr => ({ op: 'restrict', x, c });
export const not = (x: Expr): Expr => ({ op: 'not', x });
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
export const any = (...xs: Expr[]) => group(count(...xs), range(xs.length).map((i) => String(i + 1)));
export const all = (...xs: Expr[]) => group(count(...xs), [String(xs.length)]);
export const exactly1 = (...xs: Expr[]) => group(count(...xs), ['1']);
export const majority = (...xs: Expr[]) => group(count(...xs), range(xs.length + 1).filter((k) => k * 2 > xs.length).map(String));

export const NA = 'n/a';
export function answers(e: Expr): string[] {
  switch (e.op) {
    case 'obs':
    case 'eq':
    case 'group':
    case 'not':
      return ['yes', 'no'];
    case 'count':
      return range(e.xs.length + 1).map(String);
    case 'restrict':
      return [...answers(e.x), NA];
  }
}
export function evalE(e: Expr, w: World): string {
  switch (e.op) {
    case 'obs':
      return w[e.item] ? 'yes' : 'no';
    case 'eq':
      return evalE(e.a, w) === evalE(e.b, w) ? 'yes' : 'no';
    case 'count':
      return String(e.xs.filter((x) => evalE(x, w) === 'yes').length);
    case 'group':
      return e.set.includes(evalE(e.x, w)) ? 'yes' : 'no';
    case 'restrict':
      return evalE(e.c, w) === 'yes' ? evalE(e.x, w) : NA;
    case 'not':
      return evalE(e.x, w) === 'yes' ? 'no' : 'yes';
  }
}
export function key(e: Expr): string {
  switch (e.op) {
    case 'obs':
      return e.item;
    case 'eq':
      return `eq(${[key(e.a), key(e.b)].sort().join(',')})`;
    case 'count':
      return `count(${e.xs.map(key).sort().join(',')})`;
    case 'group':
      return `group(${key(e.x)}|${[...e.set].sort().join(',')})`;
    case 'restrict':
      return `restrict(${key(e.x)}|${key(e.c)})`;
    case 'not':
      return `not(${key(e.x)})`;
  }
}
export function children(e: Expr): Expr[] {
  switch (e.op) {
    case 'obs':
      return [];
    case 'eq':
      return [e.a, e.b];
    case 'count':
      return e.xs;
    case 'group':
    case 'not':
      return [e.x];
    case 'restrict':
      return [e.x, e.c];
  }
}
/** every distinct non-observation subexpression, innermost first. */
export function subs(e: Expr, seen = new Map<string, Expr>()): Expr[] {
  for (const c of children(e)) subs(c, seen);
  if (e.op !== 'obs' && !seen.has(key(e))) seen.set(key(e), e);
  return [...seen.values()];
}
/** number of edits needed to build it from observations. */
export const size = (e: Expr) => subs(e).length;
export function leaves(e: Expr, out: string[] = []): string[] {
  if (e.op === 'obs') {
    if (!out.includes(e.item)) out.push(e.item);
  } else for (const c of children(e)) leaves(c, out);
  return out;
}
export function subst(e: Expr, m: Record<string, Expr>): Expr {
  switch (e.op) {
    case 'obs':
      return m[e.item] ?? e;
    case 'eq':
      return eq(subst(e.a, m), subst(e.b, m));
    case 'count':
      return count(...e.xs.map((x) => subst(x, m)));
    case 'group':
      return group(subst(e.x, m), e.set);
    case 'restrict':
      return restrict(subst(e.x, m), subst(e.c, m));
    case 'not':
      return not(subst(e.x, m));
  }
}

export function allWorlds(items: string[]): World[] {
  return range(1 << items.length).map((m) => Object.fromEntries(items.map((it, i) => [it, Boolean((m >> (items.length - 1 - i)) & 1)])));
}

/* ── the oracle: exact relations over a world set ───────────────────── */

export const sig = (e: Expr, W: World[]) => W.map((w) => evalE(e, w));
/** block labels in order of first appearance: equal iff the two questions split W the same way. */
export function partition(s: string[]): string {
  const m = new Map<string, number>();
  return s.map((v) => (m.has(v) ? m.get(v)! : (m.set(v, m.size), m.size - 1))).join('');
}
export const constant = (s: string[]) => new Set(s).size <= 1;
export const equivalentS = (a: string[], b: string[]) => partition(a) === partition(b);
/** do the answers in `as` (jointly) determine the answer `b` on every world? */
export function settlesS(as: string[][], b: string[]): boolean {
  const m = new Map<string, string>();
  for (let i = 0; i < b.length; i++) {
    const k = as.map((a) => a[i]).join('|');
    if (m.has(k) && m.get(k) !== b[i]) return false;
    m.set(k, b[i]);
  }
  return true;
}
/** could asking q still change what we can conclude about t, on the surviving worlds (by index)? */
export function informativeS(q: string[], t: string[], surv: number[]): boolean {
  const all = new Set(surv.map((i) => t[i]));
  if (all.size <= 1) return false;
  const by = new Map<string, Set<string>>();
  for (const i of surv) by.set(q[i], (by.get(q[i]) ?? new Set()).add(t[i]));
  return [...by.values()].some((s) => s.size < all.size);
}

/* ── wording ────────────────────────────────────────────────────────── */

export interface Skin {
  id: string;
  property: string;
  items: Array<{ id: string; name: string }>;
  state: { yes: string[]; no: string[] };
  distractors: string[];
  prim: string[];
  templates: Record<'eq' | 'differ' | 'count' | 'any' | 'none' | 'all' | 'exactly1' | 'majority' | 'restrict', string[]>;
  targets: Record<string, string[]>;
}
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const pick = <T,>(r: () => number, xs: T[]) => xs[Math.floor(r() * xs.length)];
export function shuffle<T>(r: () => number, xs: T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const fill = (t: string, v: Record<string, string>) => t.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? `{${k}}`);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const nameOf = (sk: Skin, id: string) => sk.items.find((i) => i.id === id)?.name ?? id;
const isObs = (e: Expr): e is { op: 'obs'; item: string } => e.op === 'obs';

/** which natural template a construction has, if any. */
export function form(e: Expr): { t: keyof Skin['templates'] | 'prim'; items: string[] } | null {
  if (isObs(e)) return { t: 'prim', items: [e.item] };
  if (e.op === 'eq' && isObs(e.a) && isObs(e.b)) return { t: 'eq', items: [e.a.item, e.b.item] };
  if (e.op === 'not' && e.x.op === 'eq' && isObs(e.x.a) && isObs(e.x.b)) return { t: 'differ', items: [e.x.a.item, e.x.b.item] };
  if (e.op === 'count' && e.xs.every(isObs)) return { t: 'count', items: e.xs.map((x) => (x as { item: string }).item) };
  const gc = (g: Expr) => (g.op === 'group' && g.x.op === 'count' && g.x.xs.every(isObs) ? { n: g.x.xs.length, items: g.x.xs.map((x) => (x as { item: string }).item), set: [...g.set].sort().join(',') } : null);
  const g = gc(e);
  if (g) {
    if (g.set === range(g.n).map((i) => String(i + 1)).join(',')) return { t: 'any', items: g.items };
    if (g.set === String(g.n)) return { t: 'all', items: g.items };
    if (g.set === '1' && g.n >= 2) return { t: 'exactly1', items: g.items };
    if (g.n === 3 && g.set === '2,3') return { t: 'majority', items: g.items };
  }
  if (e.op === 'not') {
    const h = gc(e.x);
    if (h && h.set === range(h.n).map((i) => String(i + 1)).join(',')) return { t: 'none', items: h.items };
  }
  if (e.op === 'restrict' && isObs(e.x) && isObs(e.c)) return { t: 'restrict', items: [e.x.item, e.c.item] };
  return null;
}
/** English for a construction: the skin's template where one fits, otherwise a generic nesting. */
export function text(e: Expr, sk: Skin, para = 0): string {
  const f = form(e);
  if (f) {
    const names = f.items.map((i) => nameOf(sk, i));
    if (f.t === 'prim') return fill(sk.prim[para % sk.prim.length], { a: names[0] });
    const T = sk.templates[f.t];
    const t = T[para % T.length];
    if (f.t === 'restrict') return fill(t, { a: names[0], c: names[1] });
    return fill(t, { a: names[0], b: names[1] ?? '', items: list(names) });
  }
  const sub = (x: Expr) => text(x, sk, para);
  switch (e.op) {
    case 'eq':
      return `Do these two questions have the same answer? (1) ${sub(e.a)} (2) ${sub(e.b)}`;
    case 'count':
      return `How many of these questions are answered yes? ${e.xs.map((x, i) => `(${i + 1}) ${sub(x)}`).join(' ')}`;
    case 'group':
      return `Is the answer to this question one of [${e.set.join(', ')}]? ${sub(e.x)}`;
    case 'restrict':
      return `Only for cases where the answer to "${sub(e.c)}" is yes: ${sub(e.x)}`;
    case 'not':
      return `Is the answer to this question no? ${sub(e.x)}`;
    default:
      return key(e);
  }
}
export function describe(w: World, items: string[], sk: Skin, r: () => number): string {
  const s = shuffle(r, items).map((it) => fill(pick(r, w[it] ? sk.state.yes : sk.state.no), { A: cap(nameOf(sk, it)) }));
  s.splice(Math.floor(r() * (s.length + 1)), 0, pick(r, sk.distractors));
  return s.join(' ');
}

/* ── outcome 1: diagnostic items ────────────────────────────────────── */

export interface Entry {
  e: Expr;
  /** signature on the instance's worlds. */
  s: string[];
}
export interface Instance {
  id: string;
  skin: string;
  items: string[];
  worlds: World[];
  /** situation descriptions, one per world. */
  sit: string[];
  cat: Entry[];
}
export type Rel = 'equivalent' | 'settles' | 'joint' | 'next';
export interface DiagItem {
  id: string;
  inst: string;
  rel: Rel;
  cat: string;
  /** catalogue indices and paraphrase per question. */
  qs: Array<{ i: number; p: number }>;
  /** next: prior answers, target, candidates. */
  known?: Array<{ i: number; p: number; a: string }>;
  target?: { i: number; p: number };
  /** 'yes' | 'no', or for next: the acceptable choices. */
  gold: string[];
  pair?: string;
}

export function catalogue(items: string[]): Expr[] {
  const o = items.map(obs);
  const out: Expr[] = [...o];
  const [a, b, c] = o;
  out.push(eq(a, b), not(eq(a, b)), count(a, b), any(a, b), not(any(a, b)), all(a, b), exactly1(a, b), restrict(a, b), restrict(b, a));
  if (c) out.push(eq(a, c), eq(b, c), count(a, b, c), any(a, b, c), not(any(a, b, c)), all(a, b, c), exactly1(a, b, c), majority(a, b, c));
  return out;
}

export function instances(skins: Skin[], seed = 1): Instance[] {
  const r = rng(seed);
  const out: Instance[] = [];
  for (const sk of skins) {
    // per item count: one item set, one description per world, and world sets that differ by single worlds
    for (const [n, drops] of [
      [2, [[], [0], [1]]],
      [3, [[], [0], [0, 1]]],
    ] as Array<[number, number[][]]>) {
      const items = shuffle(r, sk.items.map((i) => i.id)).slice(0, n);
      const full = allWorlds(items);
      const sitAll = full.map((w) => describe(w, items, sk, r));
      const order = shuffle(r, range(full.length));
      drops.forEach((d, k) => {
        const gone = new Set(d.map((i) => order[i]));
        const keep = range(full.length).filter((i) => !gone.has(i));
        const worlds = keep.map((i) => full[i]);
        out.push({ id: `${sk.id}-${n}${'abc'[k]}`, skin: sk.id, items, worlds, sit: keep.map((i) => sitAll[i]), cat: catalogue(items).map((e) => ({ e, s: sig(e, worlds) })) });
      });
    }
  }
  return out;
}

const relabel = (a: Expr, b: Expr) => key(a) === key(not(b)) || key(b) === key(not(a));

export function diagItems(insts: Instance[], seed = 2, perCat = 6): DiagItem[] {
  const r = rng(seed);
  const out: DiagItem[] = [];
  let n = 0;
  const add = (it: Omit<DiagItem, 'id'>) => out.push({ ...it, id: `d${n++}` });
  const P = () => Math.floor(r() * 3);
  const P2 = () => {
    const a = P();
    return [a, (a + 1 + Math.floor(r() * 2)) % 3];
  };
  for (const I of insts) {
    const live = I.cat.map((c, i) => i).filter((i) => !constant(I.cat[i].s));
    // equivalent
    const E: Record<string, Array<[number, number]>> = { paraphrase: [], relabel: [], coincide: [], 'near miss': [] };
    for (const i of live) E.paraphrase.push([i, i]);
    for (const i of live)
      for (const j of live)
        if (i < j) {
          const same = equivalentS(I.cat[i].s, I.cat[j].s);
          if (same && relabel(I.cat[i].e, I.cat[j].e)) E.relabel.push([i, j]);
          else if (same) E.coincide.push([i, j]);
          else if (leaves(I.cat[i].e).join() === leaves(I.cat[j].e).join()) E['near miss'].push([i, j]);
        }
    for (const [cat, pairs] of Object.entries(E))
      for (const [i, j] of shuffle(r, pairs).slice(0, cat === 'near miss' ? perCat * 2 : perCat)) {
        const [p, q] = P2();
        add({ inst: I.id, rel: 'equivalent', cat, qs: [{ i, p }, { i: j, p: q }], gold: [cat === 'near miss' ? 'no' : 'yes'] });
      }
    // settles (ordered)
    const S: Record<string, Array<[number, number]>> = { 'strict forward': [], 'strict reverse': [], incomparable: [], equivalent: [] };
    for (const i of live)
      for (const j of live)
        if (i !== j) {
          const f = settlesS([I.cat[i].s], I.cat[j].s);
          const b = settlesS([I.cat[j].s], I.cat[i].s);
          if (f && b) S.equivalent.push([i, j]);
          else if (f) (S['strict forward'].push([i, j]), S['strict reverse'].push([j, i]));
          else if (!b) S.incomparable.push([i, j]);
        }
    for (const [cat, pairs] of Object.entries(S))
      for (const [i, j] of shuffle(r, pairs).slice(0, cat === 'equivalent' ? Math.ceil(perCat / 2) : perCat))
        add({ inst: I.id, rel: 'settles', cat, qs: [{ i, p: P() }, { i: j, p: P() }], gold: [cat === 'strict forward' || cat === 'equivalent' ? 'yes' : 'no'] });
    // jointly settle
    const J: Record<string, Array<[number, number, number]>> = { 'only jointly': [], 'not even jointly': [], 'one suffices': [] };
    for (const i of live)
      for (const j of live)
        if (i < j && !equivalentS(I.cat[i].s, I.cat[j].s))
          for (const t of live)
            if (t !== i && t !== j) {
              const a = settlesS([I.cat[i].s], I.cat[t].s);
              const b = settlesS([I.cat[j].s], I.cat[t].s);
              const both = settlesS([I.cat[i].s, I.cat[j].s], I.cat[t].s);
              if (a || b) J['one suffices'].push([i, j, t]);
              else if (both) J['only jointly'].push([i, j, t]);
              else J['not even jointly'].push([i, j, t]);
            }
    for (const [cat, tr] of Object.entries(J))
      for (const [i, j, t] of shuffle(r, tr).slice(0, cat === 'one suffices' ? Math.ceil(perCat / 2) : perCat))
        add({ inst: I.id, rel: 'joint', cat, qs: [{ i, p: P() }, { i: j, p: P() }, { i: t, p: P() }], gold: [cat === 'not even jointly' ? 'no' : 'yes'] });
    // next question
    const N: Record<string, DiagItem[]> = { 'one could': [], 'already settled': [], 'none can': [] };
    for (const t of shuffle(r, live))
      for (const k of shuffle(r, live).filter((k) => k !== t).slice(0, 4))
        for (const a of [...new Set(I.cat[k].s)]) {
          const surv = range(I.worlds.length).filter((w) => I.cat[k].s[w] === a);
          const cands = shuffle(r, live.filter((c) => c !== t && c !== k && !equivalentS(I.cat[c].s, I.cat[t].s))).slice(0, 4);
          if (cands.length < 3) continue;
          const settled = new Set(surv.map((w) => I.cat[t].s[w])).size <= 1;
          const good = cands.filter((c) => informativeS(I.cat[c].s, I.cat[t].s, surv));
          const cat = settled ? 'already settled' : good.length ? 'one could' : 'none can';
          if (cat === 'one could' && good.length === cands.length) continue; // every pick right: no signal
          N[cat].push({ id: '', inst: I.id, rel: 'next', cat, qs: cands.map((i) => ({ i, p: P() })), known: [{ i: k, p: P(), a }], target: { i: t, p: P() }, gold: settled ? ['settled'] : good.length ? good.map((c) => `q${cands.indexOf(c) + 1}`) : ['none'] });
        }
    for (const items of Object.values(N)) for (const it of shuffle(r, items).slice(0, perCat)) add(it);
  }
  // counterexample pairs: the same ordered pair of questions, two instances of one skin whose worlds differ, verdict flips.
  let pn = 0;
  for (const A of insts)
    for (const B of insts)
      if (A.id < B.id && A.skin === B.skin && A.items.join() === B.items.join() && Math.abs(A.worlds.length - B.worlds.length) === 1 && (A.worlds.length > B.worlds.length ? B : A).sit.every((x) => (A.worlds.length > B.worlds.length ? A : B).sit.includes(x))) {
        // same construction over each instance's own items (catalogue order is positional)
        const flips: Array<[number, number]> = [];
        for (let i = 0; i < A.cat.length; i++)
          for (let j = 0; j < A.cat.length; j++)
            if (i !== j && !constant(A.cat[i].s) && !constant(B.cat[i].s) && !constant(A.cat[j].s) && !constant(B.cat[j].s) && settlesS([A.cat[i].s], A.cat[j].s) !== settlesS([B.cat[i].s], B.cat[j].s)) flips.push([i, j]);
        for (const [i, j] of shuffle(r, flips).slice(0, perCat)) {
          const p = P(),
            q = P();
          for (const I of [A, B]) add({ inst: I.id, rel: 'settles', cat: 'counterexample', qs: [{ i, p }, { i: j, p: q }], gold: [settlesS([I.cat[i].s], I.cat[j].s) ? 'yes' : 'no'], pair: `p${pn}` });
          pn++;
        }
      }
  return out;
}

export const DIAG_PROMPT: Record<Rel, string> = {
  equivalent: 'These are all the possible situations. Across them, do question A and question B always go together — that is, does knowing the answer to either one always tell you the answer to the other?',
  settles: 'These are all the possible situations. Across them, does knowing the answer to question A always tell you the answer to question B?',
  joint: 'These are all the possible situations. Across them, does knowing the answers to question A and question B together always tell you the answer to question C?',
  next: 'These are all the possible situations, and one of them is the real one. The aim is to settle the target question. Given what is already known, which of the remaining questions could still change what we can conclude about the target?',
};

/* ── outcome 2: building questions ──────────────────────────────────── */

export const SHAPES: Record<string, (x: Expr[]) => Expr> = {
  'eq(a,b)': ([a, b]) => eq(a, b),
  'any(a,b)': ([a, b]) => any(a, b),
  'all(a,b,c)': ([a, b, c]) => all(a, b, c),
  'eq(any(a,b),c)': ([a, b, c]) => eq(any(a, b), c),
  'eq(all(a,b),c)': ([a, b, c]) => eq(all(a, b), c),
  'any(eq(a,b),eq(c,d))': ([a, b, c, d]) => any(eq(a, b), eq(c, d)),
  'eq(any(a,b),any(c,d))': ([a, b, c, d]) => eq(any(a, b), any(c, d)),
  'restrict(eq(a,b)|c)': ([a, b, c]) => restrict(eq(a, b), c),
  'eq(all(a,b),any(c,d))': ([a, b, c, d]) => eq(all(a, b), any(c, d)),
  'all(any(a,b),any(c,d))': ([a, b, c, d]) => all(any(a, b), any(c, d)),
  'any(all(a,b),all(c,d))': ([a, b, c, d]) => any(all(a, b), all(c, d)),
  'eq(exactly1(a,b,c),d)': ([a, b, c, d]) => eq(exactly1(a, b, c), d),
  'eq(majority(a,b,c),d)': ([a, b, c, d]) => eq(majority(a, b, c), d),
};
export const arity = (shape: string) => new Set(shape.match(/\b[a-d]\b/g) ?? []).size;

export interface World2 {
  id: string;
  skin: string;
  shape: string;
  /** seen | parts | new | control */
  kind: string;
  day: number;
  /** six observable items. */
  items: string[];
  /** the unobservable item a control's target also depends on. */
  hidden?: string;
  target: Expr;
  desc: string;
  examples: Array<{ w: World; t: string }>;
}

export function makeWorld(id: string, sk: Skin, shape: string, kind: string, day: number, r: () => number, nEx = 16): World2 {
  const ids = shuffle(r, sk.items.map((i) => i.id));
  const items = ids.slice(0, 6);
  const control = kind === 'control';
  const hidden = control ? ids[6] : undefined;
  const k = arity(shape);
  const args = shuffle(r, items).slice(0, k);
  if (control) args[k - 1] = hidden!; // the last argument cannot be observed
  const target = SHAPES[shape](args.map(obs));
  const desc = fill(pick(r, sk.targets[shape]), Object.fromEntries(['a', 'b', 'c', 'd'].map((n, i) => [n, args[i] ? nameOf(sk, args[i]) : ''])));
  const table = allWorlds(control ? [...items, hidden!] : items);
  let examples: World2['examples'] = [];
  for (let tries = 0; tries < 200; tries++) {
    let ws = shuffle(r, table).slice(0, nEx);
    if (control) {
      // force a clash: two examples that agree on every observation and differ in the target
      const w = ws[0];
      const twin = { ...w, [hidden!]: !w[hidden!] };
      ws = [w, twin, ...ws.slice(2).filter((x) => items.some((i) => x[i] !== w[i]))];
    }
    examples = ws.map((w) => ({ w, t: evalE(target, w) }));
    const vals = new Set(examples.map((e) => e.t));
    const clash = examples.some((a) => examples.some((b) => a !== b && items.every((i) => a.w[i] === b.w[i]) && a.t !== b.t));
    if (vals.size === new Set(table.map((w) => evalE(target, w))).size && clash === control) break;
  }
  return { id, skin: sk.id, shape, kind, day, items, hidden, target, desc, examples };
}

const STREAM_DAYS: string[][] = [
  ['eq(a,b)', 'eq(a,b)', 'any(a,b)', 'all(a,b,c)', 'any(a,b)', 'eq(any(a,b),c)', 'eq(all(a,b),c)'],
  ['eq(a,b)', 'any(a,b)', 'all(a,b,c)', 'eq(any(a,b),c)', 'eq(any(a,b),c)', 'eq(all(a,b),c)', 'restrict(eq(a,b)|c)'],
  ['eq(any(a,b),c)', 'eq(all(a,b),c)', 'any(eq(a,b),eq(c,d))', 'any(eq(a,b),eq(c,d))', 'eq(any(a,b),any(c,d))', 'restrict(eq(a,b)|c)', 'all(a,b,c)'],
  ['eq(any(a,b),c)', 'eq(all(a,b),c)', 'any(eq(a,b),eq(c,d))', 'eq(any(a,b),any(c,d))', 'eq(any(a,b),any(c,d))', 'restrict(eq(a,b)|c)', 'eq(a,b)'],
  ['eq(all(a,b),c)', 'any(eq(a,b),eq(c,d))', 'eq(any(a,b),any(c,d))', 'eq(any(a,b),any(c,d))', 'eq(any(a,b),c)', 'any(eq(a,b),eq(c,d))', 'any(a,b)'],
  ['any(eq(a,b),eq(c,d))', 'eq(any(a,b),any(c,d))', 'eq(any(a,b),any(c,d))', 'eq(any(a,b),c)', 'eq(all(a,b),c)', 'restrict(eq(a,b)|c)', 'any(eq(a,b),eq(c,d))'],
];
const CONTROL_SHAPES = ['eq(a,b)', 'eq(any(a,b),c)', 'eq(all(a,b),c)', 'any(eq(a,b),eq(c,d))', 'eq(any(a,b),any(c,d))', 'all(a,b,c)'];
export const SEEN = ['eq(a,b)', 'any(a,b)', 'all(a,b,c)', 'eq(any(a,b),c)', 'eq(all(a,b),c)', 'any(eq(a,b),eq(c,d))', 'eq(any(a,b),any(c,d))', 'restrict(eq(a,b)|c)'];
const PARTS = ['eq(all(a,b),any(c,d))', 'all(any(a,b),any(c,d))', 'any(all(a,b),all(c,d))'];
const NEW = ['eq(exactly1(a,b,c),d)', 'eq(majority(a,b,c),d)'];

/** skins[0..2] learn, skins[3] is held out. */
export function stream(skins: Skin[], seed = 3): World2[] {
  const r = rng(seed);
  const out: World2[] = [];
  STREAM_DAYS.forEach((day, d) => {
    const order = shuffle(r, [...day.map((s) => ({ s, kind: 'seen' })), { s: CONTROL_SHAPES[d], kind: 'control' }]);
    order.forEach((x, i) => out.push(makeWorld(`s${d + 1}-${i}`, skins[(d * 8 + i) % 3], x.s, x.kind, d + 1, r)));
  });
  return out;
}
export function heldout(skins: Skin[], seed = 4): World2[] {
  const r = rng(seed);
  const out: World2[] = [];
  SEEN.forEach((s, i) => out.push(makeWorld(`h-seen-${i}`, skins[3], s, 'seen', 0, r)));
  for (let i = 0; i < 8; i++) out.push(makeWorld(`h-parts-${i}`, skins[i < 4 ? i % 3 : 3], PARTS[i % 3], 'parts', 0, r));
  for (let i = 0; i < 8; i++) out.push(makeWorld(`h-new-${i}`, skins[i < 4 ? i % 3 : 3], NEW[i % 2], 'new', 0, r));
  for (let i = 0; i < 6; i++) out.push(makeWorld(`h-ctl-${i}`, skins[i < 3 ? i : 3], CONTROL_SHAPES[i], 'control', 0, r));
  return out;
}

/* legal edits */

export type OpName = 'compare' | 'count' | 'group' | 'restrict';
const space = (e: Expr) => answers(e).join('|');
const yn = (e: Expr) => space(e) === 'yes|no';
/** canonical groupings: non-empty proper subsets that leave out the first answer. */
export function groupings(e: Expr): string[][] {
  const a = answers(e).slice(1);
  const out: string[][] = [];
  for (let m = 1; m < 1 << a.length; m++) out.push(a.filter((_, i) => (m >> i) & 1));
  return out;
}
export function legal(V: Expr[]): Record<OpName, Expr[]> {
  const out: Record<OpName, Expr[]> = { compare: [], count: [], group: [], restrict: [] };
  const have = new Set(V.map(key));
  const push = (op: OpName, e: Expr) => {
    if (!have.has(key(e))) out[op].push(e);
  };
  const Y = V.filter(yn);
  for (let i = 0; i < V.length; i++) for (let j = i + 1; j < V.length; j++) if (space(V[i]) === space(V[j])) push('compare', eq(V[i], V[j]));
  for (let i = 0; i < Y.length; i++)
    for (let j = i + 1; j < Y.length; j++) {
      push('count', count(Y[i], Y[j]));
      for (let k = j + 1; k < Y.length; k++) push('count', count(Y[i], Y[j], Y[k]));
    }
  for (const x of V) if (answers(x).length >= 3) for (const g of groupings(x)) push('group', group(x, g));
  for (const x of V) for (const c of Y) if (key(x) !== key(c) && x.op !== 'restrict') push('restrict', restrict(x, c));
  return out;
}

/** does the question's answer determine the target on every example, and how? */
export function fit(e: Expr, ex: World2['examples']): Map<string, string> | null {
  const m = new Map<string, string>();
  for (const x of ex) {
    const a = evalE(e, x.w);
    if (m.has(a) && m.get(a) !== x.t) return null;
    m.set(a, x.t);
  }
  return m;
}
/** right on every world of the private table (observable worlds; controls have no right question). */
export function correct(e: Expr, m: Map<string, string>, w: World2): boolean {
  if (w.kind === 'control') return false;
  return allWorlds(w.items).every((x) => m.get(evalE(e, x)) === evalE(w.target, x));
}
/** how many example pairs with different target values the question tells apart. */
export function separates(e: Expr, ex: World2['examples']): number {
  let n = 0;
  for (let i = 0; i < ex.length; i++) for (let j = i + 1; j < ex.length; j++) if (ex[i].t !== ex[j].t && evalE(e, ex[i].w) !== evalE(e, ex[j].w)) n++;
  return n;
}

/* promotion */

export interface Promo {
  id: string;
  /** a construction over holes #0…#k-1. */
  tpl: Expr;
  k: number;
  uses: number;
  contexts: string[];
  born: number;
}
export function template(e: Expr): { tpl: Expr; k: number } {
  const ls = leaves(e);
  return { tpl: subst(e, Object.fromEntries(ls.map((l, i) => [l, obs(`#${i}`)]))), k: ls.length };
}
export const applyPromo = (p: Promo, xs: Expr[]) => subst(p.tpl, Object.fromEntries(xs.map((x, i) => [`#${i}`, x])));
/** every sub-construction of two or more edits in a solution becomes, or reinforces, a candidate. */
export function promote(store: Map<string, Promo>, solution: Expr, desc: string, clock: number) {
  const seen = new Set<string>();
  for (const s of subs(solution)) {
    if (size(s) < 2) continue;
    const { tpl, k } = template(s);
    if (k > 4) continue;
    const kk = key(tpl);
    if (seen.has(kk)) continue;
    seen.add(kk);
    const p = store.get(kk) ?? { id: '', tpl, k, uses: 0, contexts: [], born: clock };
    p.uses++;
    if (p.contexts.length < 3 && !p.contexts.includes(desc)) p.contexts.push(desc);
    store.set(kk, p);
  }
}
/** at most `max` are held: most used first, then smaller, then older. */
export function held(store: Map<string, Promo>, max = 4): Promo[] {
  return [...store.values()]
    .sort((a, b) => b.uses - a.uses || size(a.tpl) - size(b.tpl) || a.born - b.born)
    .slice(0, max)
    .map((p, i) => ({ ...p, id: `P${i + 1}` }));
}
const HOLE: Skin = { id: 'holes', property: '', items: [], state: { yes: [], no: [] }, distractors: [], prim: ['{a}'], templates: { eq: ['whether {a} and {b} have the same answer'], differ: [''], count: ['how many of {items} are answered yes'], any: ['whether at least one of {items} is answered yes'], none: [''], all: ['whether all of {items} are answered yes'], exactly1: ['whether exactly one of {items} is answered yes'], majority: ['whether more than half of {items} are answered yes'], restrict: ['{a}, only where {c} is answered yes'] }, targets: {} };
export function promoText(p: Promo): string {
  const t = text(subst(p.tpl, Object.fromEntries(range(p.k).map((i) => [`#${i}`, obs(`X${i + 1}`)]))), HOLE);
  return `a ready-made construction over ${p.k} existing yes/no questions X1…X${p.k}: ${t}${p.contexts.length ? `. Used before in settling: ${p.contexts.map((c) => `"${c}"`).join('; ')}` : ''}`;
}

/* baselines (no Jev) */

export interface Outcome {
  /** right | wrong | unresolved | stopped */
  result: string;
  edits: number;
  tests: number;
  solution?: Expr;
}
export function finish(w: World2, e: Expr, m: Map<string, string>, edits: number, tests: number): Outcome {
  return { result: correct(e, m, w) ? 'right' : 'wrong', edits, tests, solution: e };
}
export function runRandom(w: World2, promos: Promo[], r: () => number, budget = 8): Outcome {
  const V = w.items.map(obs);
  for (let step = 1; step <= budget; step++) {
    const L = legal(V);
    const ops: Array<() => Expr | null> = (Object.keys(L) as OpName[]).filter((o) => L[o].length).map((o) => () => pick(r, L[o]));
    const Y = V.filter(yn);
    for (const p of promos) if (Y.length >= p.k) ops.push(() => applyPromo(p, shuffle(r, Y).slice(0, p.k)));
    const e = pick(r, ops)();
    if (!e || V.some((v) => key(v) === key(e))) continue;
    const m = fit(e, w.examples);
    if (m) return finish(w, e, m, step, step);
    V.push(e);
  }
  return { result: 'unresolved', edits: budget, tests: budget };
}
/** shortest constructions first: all one-edit questions, then all two-edit ones, in a shuffled order within each. */
export function runEnum(w: World2, r: () => number, cap = 4000): Outcome {
  const base = w.items.map(obs);
  const one = shuffle(r, Object.values(legal(base)).flat());
  let tests = 0;
  for (const e of one) {
    tests++;
    const m = fit(e, w.examples);
    if (m) return finish(w, e, m, size(e), tests);
  }
  const have = new Set(one.map(key));
  const two = shuffle(r, Object.values(legal([...base, ...one])).flat().filter((e) => !have.has(key(e))));
  for (const e of two) {
    if (tests >= cap) break;
    tests++;
    const m = fit(e, w.examples);
    if (m) return finish(w, e, m, size(e), tests);
  }
  return { result: 'unresolved', edits: 0, tests };
}
/** each step: test every legal edit, take the one that separates most example pairs. */
export function runGreedy(w: World2, budget = 8): Outcome {
  const V = w.items.map(obs);
  let tests = 0;
  for (let step = 1; step <= budget; step++) {
    const C = Object.values(legal(V)).flat();
    let best: Expr | null = null,
      bs = -1;
    for (const e of C) {
      tests++;
      const m = fit(e, w.examples);
      if (m) return finish(w, e, m, step, tests);
      const s = separates(e, w.examples) - answers(e).length * 0.01;
      if (s > bs) (bs = s), (best = e);
    }
    if (!best) break;
    V.push(best);
  }
  return { result: 'unresolved', edits: budget, tests };
}
/** the operations a perfect solver would have promoted over a stream. */
export function givenPromos(ws: World2[]): Promo[] {
  const store = new Map<string, Promo>();
  ws.filter((w) => w.kind !== 'control').forEach((w, i) => promote(store, w.target, w.desc, i));
  return held(store);
}

/* the Jev-guided builder: every call is a closed decision */

export interface Ans {
  noul?: number;
  probabilities?: Record<string, number>;
  choice?: string;
}
export type Ask1 = (state: unknown, q: { type: 'noul' | 'choice'; instructions: string; criteria?: Record<string, string | null> }, label: string) => Promise<Ans>;
const topOf = (a: Ans) => Object.entries(a.probabilities ?? {}).sort((x, y) => y[1] - x[1])[0]?.[0] ?? a.choice ?? '';
const OPS: Record<OpName, string> = {
  compare: 'build a question asking whether two existing questions have the same answer',
  count: 'build a question asking how many of two or three existing yes/no questions are answered yes',
  group: "build a yes/no question asking whether an existing question's answer falls in a chosen set of its possible answers",
  restrict: 'build a question that asks an existing question only for the cases where another existing question is answered yes',
};
const GOAL = 'We are building, one step at a time, a question whose answer settles the target for every case.';

export interface JevRun extends Outcome {
  calls: number;
  trace: string[];
}
export async function runJev(w: World2, sk: Skin, promos: Promo[], ask: Ask1, o: { described: boolean; budget?: number; norepeat?: boolean }): Promise<JevRun> {
  const budget = o.budget ?? 8;
  /* norepeat (builder v2, post-hoc): the builder remembers what it has built or set aside and
     offers only choices that lead to a new question. Without it a duplicate or a dropped
     question leaves the state unchanged, so a deterministic chooser repeats itself. */
  const nr = !!o.norepeat;
  const aside: Expr[] = [];
  type Comp = { xs: Expr[]; g?: string[]; e: Expr };
  const tuples = (xs: Expr[], k: number): Expr[][] => {
    let t: number[][] = [[]];
    for (let i = 0; i < k; i++) t = t.flatMap((a) => xs.map((_, j) => j).filter((j) => !a.includes(j)).map((j) => [...a, j]));
    return t.map((a) => a.map((j) => xs[j]));
  };
  const comps = (op: string): Comp[] => {
    const Y = V.filter(yn);
    let c: Comp[] = [];
    if (op === 'compare') c = tuples(V, 2).filter(([x, y]) => space(x) === space(y)).map((xs) => ({ xs, e: eq(xs[0], xs[1]) }));
    else if (op === 'count') c = [...tuples(Y, 2), ...tuples(Y, 3)].map((xs) => ({ xs, e: count(...xs) }));
    else if (op === 'group') c = V.filter((v) => answers(v).length >= 3).flatMap((x) => groupings(x).map((g) => ({ xs: [x], g, e: group(x, g) })));
    else if (op === 'restrict') c = tuples(V, 2).filter(([x, y]) => x.op !== 'restrict' && yn(y)).map((xs) => ({ xs, e: restrict(xs[0], xs[1]) }));
    else {
      const p = promos.find((q) => q.id === op);
      if (p && Y.length >= p.k) c = tuples(Y, p.k).map((xs) => ({ xs, e: applyPromo(p, xs) }));
    }
    const seen = new Set([...V, ...aside].map(key));
    return c.filter((x) => !seen.has(key(x.e)));
  };
  const V = w.items.map(obs);
  const ids = () => V.map((_, i) => (i < w.items.length ? `o${i + 1}` : `b${i - w.items.length + 1}`));
  const trace: string[] = [];
  let calls = 0;
  const A: Ask1 = async (s, q, l) => (calls++, ask(s, q, l));
  const exOf = (e: Expr) => w.examples.map((x) => evalE(e, x.w));
  const base = () => ({
    target: o.described ? w.desc : '(not described: only its value in the example cases is known)',
    observations: Object.fromEntries(w.items.map((it, i) => [`o${i + 1}`, text(obs(it), sk)])),
    built_so_far: Object.fromEntries(V.slice(w.items.length).map((e, i) => [`b${i + 1}`, { question: text(e, sk), answers_in_the_examples: exOf(e).join(' ') }])),
    examples: w.examples.map((x, i) => ({ case: i + 1, ...Object.fromEntries(w.items.map((it, k) => [`o${k + 1}`, x.w[it] ? 'yes' : 'no'])), target: x.t })),
    ...(nr && aside.length ? { tried_and_set_aside: aside.map((e) => text(e, sk)) } : {}),
  });
  const label = (e: Expr) => text(e, sk);
  const pickOne = async (cands: Expr[], opText: string, chosen: Expr[], n: number, extra: Record<string, string> = {}): Promise<Expr | string> => {
    const id = ids();
    const crit: Record<string, string> = { ...Object.fromEntries(cands.map((c) => [id[V.findIndex((v) => key(v) === key(c))], label(c)])), ...extra };
    const a = await A({ ...base(), operation: opText, operands_chosen: chosen.map(label) }, { type: 'choice', instructions: `${GOAL} The chosen operation needs its operands. Which existing question should be operand number ${n}?`, criteria: crit }, 'operand');
    const t = topOf(a);
    if (t in extra) return t;
    return V[id.indexOf(t)] ?? cands[0];
  };
  for (let step = 1; nr && step <= budget; step++) {
    const C: Record<string, Comp[]> = {};
    for (const op of [...(Object.keys(OPS) as string[]), ...promos.map((p) => p.id)]) {
      const c = comps(op);
      if (c.length) C[op] = c;
    }
    const crit: Record<string, string> = {};
    for (const op of Object.keys(C)) crit[op] = OPS[op as OpName] ?? promoText(promos.find((p) => p.id === op)!);
    if (!Object.keys(crit).length) {
      trace.push(`${step}: nothing new left to build`);
      return { result: 'unresolved', edits: step - 1, tests: step - 1, calls, trace };
    }
    crit.stop = 'stop: no question built from these observations can settle the target';
    const op = topOf(await A(base(), { type: 'choice', instructions: `${GOAL} Which operation should be applied next?`, criteria: crit }, 'operation'));
    if (op === 'stop' || !(op in C)) {
      trace.push(`${step}: stop`);
      return { result: 'stopped', edits: step - 1, tests: step - 1, calls, trace };
    }
    const opText = crit[op];
    let pool = C[op];
    const xs: Expr[] = [];
    for (let n = 1; ; n++) {
      const ext = pool.filter((c) => c.xs.length >= n);
      if (!ext.length) break;
      const canEnd = pool.some((c) => c.xs.length === n - 1);
      const cands = [...new Map(ext.map((c) => [key(c.xs[n - 1]), c.xs[n - 1]])).values()];
      const got = cands.length === 1 && !canEnd ? cands[0] : await pickOne(cands, opText, xs, n, canEnd ? { done: 'no further operand: use just these' } : {});
      if (typeof got === 'string') break;
      xs.push(got);
      const gk = key(got);
      pool = ext.filter((c) => key(c.xs[n - 1]) === gk);
    }
    pool = pool.filter((c) => c.xs.length === xs.length);
    if (op === 'group' && pool.length > 1) {
      const x = xs[0];
      const rest = (g: string[]) => answers(x).filter((v) => !g.includes(v));
      const a = await A({ ...base(), operation: OPS.group, question_to_group: label(x) }, { type: 'choice', instructions: `${GOAL} Which grouping of this question's answers should the new yes/no question use?`, criteria: Object.fromEntries(pool.map((c, i) => [`g${i + 1}`, `yes when the answer is ${c.g!.join(' or ')}; no when it is ${rest(c.g!).join(' or ')}`])) }, 'grouping');
      pool = [pool[Number(topOf(a).slice(1)) - 1] ?? pool[0]];
    }
    const e = pool[0].e;
    const m = fit(e, w.examples);
    if (m) {
      trace.push(`${step}: ${op} → ${key(e)} fits`);
      return { ...finish(w, e, m, step, step), calls, trace };
    }
    const keep = (await A({ ...base(), new_question: { question: label(e), answers_in_the_examples: exOf(e).join(' ') } }, { type: 'noul', instructions: `${GOAL} The new question does not settle the target by itself. Is it worth keeping as a building block for a later step?` }, 'keep')).noul ?? 0;
    trace.push(`${step}: ${op} → ${key(e)} ${keep >= 0.5 ? 'kept' : 'set aside'}`);
    if (keep >= 0.5) V.push(e);
    else aside.push(e);
  }
  if (nr) return { result: 'unresolved', edits: budget, tests: budget, calls, trace };
  for (let step = 1; step <= budget; step++) {
    const L = legal(V);
    const Y = V.filter(yn);
    const crit: Record<string, string> = {};
    for (const op of Object.keys(L) as OpName[]) if (L[op].length) crit[op] = OPS[op];
    for (const p of promos) if (Y.length >= p.k) crit[p.id] = promoText(p);
    crit.stop = 'stop: no question built from these observations can settle the target';
    const op = topOf(await A(base(), { type: 'choice', instructions: `${GOAL} Which operation should be applied next?`, criteria: crit }, 'operation'));
    if (op === 'stop' || !(op in crit)) {
      trace.push(`${step}: stop`);
      return { result: 'stopped', edits: step - 1, tests: step - 1, calls, trace };
    }
    let e: Expr | null = null;
    const others = (xs: Expr[], chosen: Expr[]) => xs.filter((x) => !chosen.some((c) => key(c) === key(x)));
    if (op === 'compare') {
      const first = (await pickOne(V.filter((x) => V.some((y) => key(x) !== key(y) && space(x) === space(y))), OPS.compare, [], 1)) as Expr;
      const second = (await pickOne(V.filter((y) => key(y) !== key(first) && space(y) === space(first)), OPS.compare, [first], 2)) as Expr;
      e = eq(first, second);
    } else if (op === 'count') {
      const xs: Expr[] = [];
      xs.push((await pickOne(Y, OPS.count, xs, 1)) as Expr);
      xs.push((await pickOne(others(Y, xs), OPS.count, xs, 2)) as Expr);
      if (others(Y, xs).length) {
        const third = await pickOne(others(Y, xs), OPS.count, xs, 3, { done: 'no third operand: count just these two' });
        if (typeof third !== 'string') xs.push(third);
      }
      e = count(...xs);
    } else if (op === 'group') {
      const x = (await pickOne(V.filter((v) => answers(v).length >= 3), OPS.group, [], 1)) as Expr;
      const gs = groupings(x);
      const rest = (g: string[]) => answers(x).filter((v) => !g.includes(v));
      const a = await A({ ...base(), operation: OPS.group, question_to_group: label(x) }, { type: 'choice', instructions: `${GOAL} Which grouping of this question's answers should the new yes/no question use?`, criteria: Object.fromEntries(gs.map((g, i) => [`g${i + 1}`, `yes when the answer is ${g.join(' or ')}; no when it is ${rest(g).join(' or ')}`])) }, 'grouping');
      e = group(x, gs[Number(topOf(a).slice(1)) - 1] ?? gs[0]);
    } else if (op === 'restrict') {
      const x = (await pickOne(V.filter((v) => v.op !== 'restrict'), OPS.restrict, [], 1)) as Expr;
      const c = (await pickOne(Y.filter((y) => key(y) !== key(x)), OPS.restrict, [x], 2)) as Expr;
      e = restrict(x, c);
    } else {
      const p = promos.find((q) => q.id === op)!;
      const xs: Expr[] = [];
      for (let n = 1; n <= p.k; n++) xs.push((await pickOne(others(Y, xs), promoText(p), xs, n)) as Expr);
      e = applyPromo(p, xs);
    }
    if (V.some((v) => key(v) === key(e!))) {
      trace.push(`${step}: ${op} → duplicate`);
      continue;
    }
    const m = fit(e, w.examples);
    if (m) {
      trace.push(`${step}: ${op} → ${key(e)} fits`);
      return { ...finish(w, e, m, step, step), calls, trace };
    }
    const keep = (await A({ ...base(), new_question: { question: label(e), answers_in_the_examples: exOf(e).join(' ') } }, { type: 'noul', instructions: `${GOAL} The new question does not settle the target by itself. Is it worth keeping as a building block for a later step?` }, 'keep')).noul ?? 0;
    trace.push(`${step}: ${op} → ${key(e)} ${keep >= 0.5 ? 'kept' : 'dropped'}`);
    if (keep >= 0.5) V.push(e);
  }
  return { result: 'unresolved', edits: budget, tests: budget, calls, trace };
}

/* ── experiment B: several constructions grown in parallel ──────────── */

type Comp = { xs: Expr[]; g?: string[]; e: Expr };
const tuplesOf = (xs: Expr[], k: number): Expr[][] => {
  let t: number[][] = [[]];
  for (let i = 0; i < k; i++) t = t.flatMap((a) => xs.map((_, j) => j).filter((j) => !a.includes(j)).map((j) => [...a, j]));
  return t.map((a) => a.map((j) => xs[j]));
};
/** every way to apply `op` to the building blocks V that gives a question not in `seen`. */
function completions(op: string, V: Expr[], seen: Set<string>, promos: Promo[]): Comp[] {
  const Y = V.filter(yn);
  let c: Comp[] = [];
  if (op === 'compare') c = tuplesOf(V, 2).filter(([x, y]) => space(x) === space(y)).map((xs) => ({ xs, e: eq(xs[0], xs[1]) }));
  else if (op === 'count') c = [...tuplesOf(Y, 2), ...tuplesOf(Y, 3)].map((xs) => ({ xs, e: count(...xs) }));
  else if (op === 'group') c = V.filter((v) => answers(v).length >= 3).flatMap((x) => groupings(x).map((g) => ({ xs: [x], g, e: group(x, g) })));
  else if (op === 'restrict') c = tuplesOf(V, 2).filter(([x, y]) => x.op !== 'restrict' && yn(y)).map((xs) => ({ xs, e: restrict(xs[0], xs[1]) }));
  else {
    const p = promos.find((q) => q.id === op);
    if (p && Y.length >= p.k) c = tuplesOf(Y, p.k).map((xs) => ({ xs, e: applyPromo(p, xs) }));
  }
  return c.filter((x) => !seen.has(key(x.e)));
}
const ranked = (a: Ans) => Object.entries(a.probabilities ?? (a.choice ? { [a.choice]: 1 } : {})).sort((x, y) => y[1] - x[1]);
/** total example pairs that need telling apart. */
export const pairsToSplit = (ex: World2['examples']) => {
  let n = 0;
  for (let i = 0; i < ex.length; i++) for (let j = i + 1; j < ex.length; j++) if (ex[i].t !== ex[j].t) n++;
  return n;
};
export interface Proposal {
  op: string;
  p: number;
  e: string;
  explore?: boolean;
}
export interface ParRun extends JevRun {
  proposals: Proposal[];
}
/** Each round: Jev's two most probable operations, two constructions each (branching on the first
    choice that has two options), all tested against the examples; the two that tell apart the most
    example pairs become building blocks. No "keep" judgement. Budget is in tests. */
export async function runJevParallel(w: World2, sk: Skin, promos: Promo[], ask: Ask1, o: { tests?: number; neglected?: (round: number) => string | null } = {}): Promise<ParRun> {
  const budget = o.tests ?? 24;
  const V = w.items.map(obs);
  const seen = new Set(V.map(key));
  const notKept: Expr[] = [];
  const trace: string[] = [];
  const proposals: Proposal[] = [];
  const total = pairsToSplit(w.examples);
  let calls = 0,
    tests = 0;
  const A: Ask1 = async (s, q, l) => (calls++, ask(s, q, l));
  const idOf = (e: Expr) => {
    const i = V.findIndex((v) => key(v) === key(e));
    return i < w.items.length ? `o${i + 1}` : `b${i - w.items.length + 1}`;
  };
  const base = () => ({
    target: w.desc,
    observations: Object.fromEntries(w.items.map((it, i) => [`o${i + 1}`, text(obs(it), sk)])),
    built_so_far: Object.fromEntries(V.slice(w.items.length).map((e, i) => [`b${i + 1}`, { question: text(e, sk), tells_apart: `${separates(e, w.examples)} of the ${total} pairs of example cases that have different target values` }])),
    examples: w.examples.map((x, i) => ({ case: i + 1, ...Object.fromEntries(w.items.map((it, k) => [`o${k + 1}`, x.w[it] ? 'yes' : 'no'])), target: x.t })),
    ...(notKept.length ? { tested_and_not_kept: notKept.slice(-8).map((e) => text(e, sk)) } : {}),
  });
  /** finish a construction for `op` from a pool of completions; `width` candidates by branching at the first real choice. */
  const build = async (op: string, opText: string, pool0: Comp[], width: number): Promise<Expr[]> => {
    const out: Expr[] = [];
    let branched = false;
    const go = async (pool: Comp[], xs: Expr[], n: number): Promise<void> => {
      if (out.length >= width) return;
      const ext = pool.filter((c) => c.xs.length >= n);
      const canEnd = pool.some((c) => c.xs.length === n - 1);
      if (!ext.length) {
        // operands done; a grouping may remain to be chosen
        let fin = pool.filter((c) => c.xs.length === xs.length);
        if (op === 'group' && fin.length > 1) {
          const x = xs[0];
          const rest = (g: string[]) => answers(x).filter((v) => !g.includes(v));
          const a = await A({ ...base(), operation: OPS.group, question_to_group: text(x, sk) }, { type: 'choice', instructions: `${GOAL} Which grouping of this question's answers should the new yes/no question use?`, criteria: Object.fromEntries(fin.map((c, i) => [`g${i + 1}`, `yes when the answer is ${c.g!.join(' or ')}; no when it is ${rest(c.g!).join(' or ')}`])) }, 'grouping');
          const order = ranked(a).map(([k]) => fin[Number(k.slice(1)) - 1]).filter(Boolean);
          const take = branched ? 1 : Math.min(width - out.length, 2);
          branched = true;
          fin = (order.length ? order : fin).slice(0, take);
        } else fin = fin.slice(0, 1);
        for (const c of fin) if (out.length < width && !out.some((e) => key(e) === key(c.e))) out.push(c.e);
        return;
      }
      const cands = [...new Map(ext.map((c) => [key(c.xs[n - 1]), c.xs[n - 1]])).values()];
      let picks: Array<Expr | 'done'>;
      if (cands.length === 1 && !canEnd) picks = [cands[0]];
      else {
        const crit: Record<string, string> = { ...Object.fromEntries(cands.map((c) => [idOf(c), text(c, sk)])), ...(canEnd ? { done: 'no further operand: use just these' } : {}) };
        const a = await A({ ...base(), operation: opText, operands_chosen: xs.map((x) => text(x, sk)) }, { type: 'choice', instructions: `${GOAL} The chosen operation needs its operands. Which existing question should be operand number ${n}?`, criteria: crit }, 'operand');
        const order = ranked(a).map(([k]) => (k === 'done' ? ('done' as const) : cands.find((c) => idOf(c) === k))).filter((x): x is Expr | 'done' => !!x);
        const take = branched ? 1 : 2;
        branched = true;
        picks = (order.length ? order : [cands[0]]).slice(0, take);
      }
      for (const pk of picks) {
        if (pk === 'done') await go(pool.filter((c) => c.xs.length === n - 1), xs, 99);
        else {
          const k = key(pk);
          await go(ext.filter((c) => key(c.xs[n - 1]) === k), [...xs, pk], n + 1);
        }
      }
    };
    await go(pool0, [], 1);
    return out.slice(0, width);
  };
  for (let round = 1; tests < budget; round++) {
    const C: Record<string, Comp[]> = {};
    for (const op of [...(Object.keys(OPS) as string[]), ...promos.map((p) => p.id)]) {
      const c = completions(op, V, seen, promos);
      if (c.length) C[op] = c;
    }
    if (!Object.keys(C).length) break;
    const ptext = (p: Promo) => ('sem' in p ? promoText2(p as Promo2) : promoText(p));
    const crit: Record<string, string> = Object.fromEntries(Object.keys(C).map((op) => [op, OPS[op as OpName] ?? ptext(promos.find((p) => p.id === op)!)]));
    crit.stop = 'stop: no question built from these observations can settle the target';
    const a = await A(base(), { type: 'choice', instructions: `${GOAL} Which operation should be applied next?`, criteria: crit }, 'operation');
    const order = ranked(a).filter(([k]) => k in crit);
    if (!order.length || order[0][0] === 'stop') {
      trace.push(`${round}: stop`);
      return { result: 'stopped', edits: round - 1, tests, calls, trace, proposals };
    }
    let ops = order.filter(([k]) => k !== 'stop').slice(0, 2);
    const forced = o.neglected?.(round);
    if (forced && C[forced] && !ops.some(([k]) => k === forced)) ops = [ops[0], [forced, order.find(([k]) => k === forced)?.[1] ?? 0]];
    const cands: Array<{ e: Expr; op: string; p: number; explore: boolean }> = [];
    const room = Math.min(4, budget - tests);
    for (const [op, p] of ops) {
      const width = Math.min(ops.length === 1 ? room : 2, room - cands.length);
      if (width <= 0) break;
      for (const e of await build(op, crit[op], C[op], width)) if (!cands.some((c) => key(c.e) === key(e))) cands.push({ e, op, p, explore: op === forced });
    }
    if (!cands.length) break;
    const fits: Array<{ e: Expr; m: Map<string, string> }> = [];
    for (const c of cands) {
      tests++;
      seen.add(key(c.e));
      proposals.push({ op: c.op, p: c.p, e: key(c.e), ...(c.explore ? { explore: true } : {}) });
      const m = fit(c.e, w.examples);
      if (m) fits.push({ e: c.e, m });
    }
    if (fits.length) {
      const best = fits.sort((x, y) => leaves(x.e).length - leaves(y.e).length || size(x.e) - size(y.e))[0];
      trace.push(`${round}: ${cands.map((c) => `${c.op}→${key(c.e)}`).join(' | ')} · fits ${key(best.e)}`);
      return { ...finish(w, best.e, best.m, round, tests), calls, trace, proposals };
    }
    const scored = cands.map((c) => ({ ...c, s: separates(c.e, w.examples) })).sort((x, y) => y.s - x.s || leaves(x.e).length - leaves(y.e).length);
    const kept = scored.filter((c) => c.s > 0).slice(0, 2);
    for (const c of kept) V.push(c.e);
    for (const c of scored) if (!kept.includes(c)) notKept.push(c.e);
    trace.push(`${round}: ${scored.map((c) => `${c.op}→${key(c.e)} [${c.s}${kept.includes(c) ? ' kept' : ''}]`).join(' | ')}`);
  }
  return { result: 'unresolved', edits: 0, tests, calls, trace, proposals };
}
/** the same rounds and the same selection, with four random new constructions instead of Jev's. */
export function runRandomParallel(w: World2, r: () => number, budget = 24): Outcome {
  const V = w.items.map(obs);
  const seen = new Set(V.map(key));
  let tests = 0;
  for (let round = 1; tests < budget; round++) {
    const all = (Object.keys(OPS) as string[]).flatMap((op) => completions(op, V, seen, []));
    const uniq = [...new Map(all.map((c) => [key(c.e), c.e])).values()];
    const cands = shuffle(r, uniq).slice(0, Math.min(4, budget - tests));
    if (!cands.length) break;
    const fits: Array<{ e: Expr; m: Map<string, string> }> = [];
    for (const e of cands) {
      tests++;
      seen.add(key(e));
      const m = fit(e, w.examples);
      if (m) fits.push({ e, m });
    }
    if (fits.length) {
      const best = fits.sort((x, y) => leaves(x.e).length - leaves(y.e).length || size(x.e) - size(y.e))[0];
      return finish(w, best.e, best.m, round, tests);
    }
    const kept = cands.map((e) => ({ e, s: separates(e, w.examples) })).sort((x, y) => y.s - x.s || leaves(x.e).length - leaves(y.e).length).filter((c) => c.s > 0).slice(0, 2);
    for (const c of kept) V.push(c.e);
  }
  return { result: 'unresolved', edits: 0, tests };
}

/* vocabulary with a record: merged by meaning, with what it cost and whether it paid */

export interface Promo2 extends Promo {
  tried: number;
  helped: number;
  helpedOn: string[];
  notOn: string[];
  sem: string;
}
/** a construction's truth table over its holes, the same for any renaming of the holes. */
export function semKey(tpl: Expr, k: number): string {
  const holes = range(k).map((i) => `#${i}`);
  const W = allWorlds(holes);
  const perms = (xs: string[]): string[][] => (xs.length <= 1 ? [xs] : xs.flatMap((x, i) => perms([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p])));
  let best = '';
  for (const p of perms(holes)) {
    const s = W.map((w) => evalE(tpl, Object.fromEntries(holes.map((h, i) => [h, w[p[i]]])))).join(',');
    if (!best || s < best) best = s;
  }
  return `${k}:${answers(tpl).join('|')}:${best}`;
}
export function promote2(store: Map<string, Promo2>, solution: Expr, desc: string, clock: number) {
  const seenK = new Set<string>();
  for (const s of subs(solution)) {
    if (size(s) < 2) continue;
    const { tpl, k } = template(s);
    if (k > 4) continue;
    const sem = semKey(tpl, k);
    if (seenK.has(sem)) continue;
    seenK.add(sem);
    const p = store.get(sem) ?? { id: '', tpl, k, uses: 0, contexts: [], born: clock, tried: 0, helped: 0, helpedOn: [], notOn: [], sem };
    if (size(tpl) < size(p.tpl)) p.tpl = tpl; // of two with the same meaning, keep the smaller construction
    p.uses++;
    if (p.contexts.length < 3 && !p.contexts.includes(desc)) p.contexts.push(desc);
    store.set(sem, p);
  }
}
export const retired = (p: Promo2) => p.tried >= 4 && p.helped / p.tried < 0.25;
export function held2(store: Map<string, Promo2>, max = 4): Promo2[] {
  return [...store.values()]
    .filter((p) => !retired(p))
    .sort((a, b) => b.uses - a.uses || size(a.tpl) - size(b.tpl) || a.born - b.born)
    .slice(0, max)
    .map((p, i) => ({ ...p, id: `P${i + 1}` }));
}
/** record, for each held operation chosen in a world, whether what it built was part of the answer. */
export function recordUse(store: Map<string, Promo2>, heldNow: Promo2[], run: ParRun, desc: string) {
  const ans = run.solution ? new Set(subs(run.solution).map(key)) : new Set<string>();
  for (const p of heldNow) {
    const mine = run.proposals.filter((x) => x.op === p.id);
    if (!mine.length) continue;
    const s = store.get(p.sem)!;
    const helped = mine.some((x) => ans.has(x.e));
    s.tried++;
    if (helped) s.helped++;
    const list = helped ? s.helpedOn : s.notOn;
    if (!list.includes(desc)) list.push(desc);
    if (list.length > 3) list.shift();
  }
}
export function promoText2(p: Promo2): string {
  const t = text(subst(p.tpl, Object.fromEntries(range(p.k).map((i) => [`#${i}`, obs(`X${i + 1}`)]))), HOLE);
  const rec = p.tried ? ` Chosen in ${p.tried} earlier case${p.tried > 1 ? 's' : ''}, part of the answer in ${p.helped}.` : '';
  const on = p.helpedOn.length ? ` Part of the answer for: ${p.helpedOn.map((c) => `"${c}"`).join('; ')}.` : p.contexts.length ? ` Part of the answer for: ${p.contexts.map((c) => `"${c}"`).join('; ')}.` : '';
  const off = p.notOn.length ? ` Chosen but not part of the answer for: ${p.notOn.map((c) => `"${c}"`).join('; ')}.` : '';
  return `a ready-made construction over ${p.k} existing yes/no questions X1…X${p.k}: ${t}. It needs ${p.k} observations.${rec}${on}${off}`;
}
