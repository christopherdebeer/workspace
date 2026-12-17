/* ---------------------------------------------------------------------------
 * qtree — a "model" that is nothing but a loop over an evolving tree of
 * typed Jev questions. Research experiment 05; not a substrate change.
 *
 *   INFER   route a query from the root: at each internal node ONE Jev choice
 *           over its children (+ "none"), beam-searched over the top branches;
 *           at a leaf, the leaf's own typed question picks the output. Every
 *           level of the beam is one decide_many — width, not depth.
 *   LEAVES  typed: `pick` (a closed candidate set whose items are answers,
 *           labels or actions), `solve` (the open-answer engine of experiment
 *           01, the expensive universal fallback), `abstain`.
 *   LEARN   prequential: answer first, score, then learn from the label.
 *           Code grows the tree on its own (the "System One" half):
 *             memo   a target the tree could not reach joins the candidate
 *                    set of the leaf the model would look in next time;
 *             kind   a new output type gets its own branch under the root;
 *             split  a leaf grown past `maxCand` candidates is split by the
 *                    genome question with the most information gain about
 *                    its targets — measured by Jev over the leaf's memory.
 *           What code cannot do — name a missing category, write a router
 *           option, supply a whole vocabulary — is left as RESIDUE for a
 *           teacher (a Claude session over MCP, or the owner), who answers
 *           with typed edit ops. The hybrid is the experiment.
 *
 * Pure: no DOM, no fetch. Jev is reached through `Deps`, the same seam as
 * lib/answer.ts, so the page and a node runner share this file.
 * ------------------------------------------------------------------------- */
import type { Answers, Questions, ChoiceQ } from './types';

/* ── types ─────────────────────────────────────────────────────────────── */

export type OutType = 'answer' | 'label' | 'action';
export const OUT_TYPES: OutType[] = ['answer', 'label', 'action'];

export interface PickLeaf {
  kind: 'pick';
  out: OutType;
  /** candidate → optional description shown to Jev. */
  candidates: Record<string, string | null>;
  instructions?: string;
}
export interface SolveLeaf {
  kind: 'solve';
}
export interface AbstainLeaf {
  kind: 'abstain';
}
export type Leaf = PickLeaf | SolveLeaf | AbstainLeaf;

export type Origin = 'seed' | 'code:kind' | 'code:split' | 'teacher' | 'owner';

export interface Seen {
  q: string;
  /** accepted targets (first is canonical). */
  y: string[];
  out: OutType;
}

export interface QNode {
  id: string;
  /** the option name this node has in its parent's router (unique among siblings). */
  key: string;
  /** the option description in its parent's router. */
  describe: string;
  parent: string | null;
  /** internal nodes: the router question's instructions (a choice over children). */
  router?: string;
  /** the genome question the router came from, if any. */
  genome?: string;
  children: string[];
  leaf?: Leaf;
  /** output type of the subtree (absent at the root). */
  out?: OutType;
  /** the examples that ended here: the memory splits are measured on. */
  seen: Seen[];
  /** errs: wrong outcomes ending here since the last split attempt (persistent errors re-open a leaf). */
  stats: { n: number; ok: number; escapes: number; errs?: number };
  origin: Origin;
  at: string;
}

/** A seed router question code may split a leaf with. The genome grows too. */
export interface GenomeQ {
  id: string;
  instructions: string;
  options: Record<string, string>;
  /** limit to subtrees of these output types (default: all). */
  outs?: OutType[];
  origin: Origin;
}

export type ResidueKind = 'escape' | 'misroute' | 'wrong-kind' | 'wrong-pick' | 'new' | 'split-failed';
export interface Residue {
  id: string;
  kind: ResidueKind;
  q: string;
  y: string[];
  out: OutType;
  /** where the model ended (node id) and with what. */
  at: string;
  said?: string;
  p?: number;
  /** where the target actually lives, for misroutes. */
  home?: string;
  step: number;
  note?: string;
}

export interface CurvePoint {
  step: number;
  /** prequential accuracy over the window. */
  acc: number;
  accBy: Partial<Record<OutType, number>>;
  tokens: number;
  calls: number;
  escapes: number;
  nodes: number;
  leaves: number;
  candidates: number;
  at: string;
}

export interface EvalRun {
  step: number;
  n: number;
  acc: number;
  accBy: Partial<Record<OutType | 'oos', { n: number; acc: number }>>;
  tokensPerQ: number;
  escapes: number;
  nodes: number;
  at: string;
  /** per-item outcomes, compact: [ok, said-type, p, group] — for paired comparisons and risk–coverage. */
  items?: Array<[0 | 1, OutType | 'abstain', number, string]>;
}

/** One teacher/owner round, kept exactly: the ops as sent, their results, and the step/rev they applied to. */
export interface Round {
  at: string;
  by: Origin;
  step: number;
  rev: number;
  ops: Op[];
  results: OpResult[];
}

export interface Edit {
  at: string;
  by: Origin;
  what: string;
}

export interface Params {
  /** beam width per level. */
  beam: number;
  /** a branch must hold at least this much router mass to be explored. */
  floor: number;
  /** final confidence (path × pick) below this is an escape. */
  gate: number;
  /** split a pick leaf once it holds more candidates than this. */
  maxCand: number;
  /** memory kept per node. */
  seenCap: number;
  /** verify the top answers with a strict noul (answers only). */
  verify: number;
}
/** gate 0.15, not 0.3: on the first run held-out labels went 46% → 59% with out-of-scope still 120/120 abstaining correctly (2026-12-15). */
export const DEFAULT_PARAMS: Params = { beam: 3, floor: 0.12, gate: 0.15, maxCand: 48, seenCap: 120, verify: 3 };

export interface Tree {
  name: string;
  /** model-shape version (bumped by any structural edit). */
  rev: number;
  seq: number;
  step: number;
  root: string;
  nodes: Record<string, QNode>;
  genome: GenomeQ[];
  params: Params;
  residue: Residue[];
  curve: CurvePoint[];
  evals: EvalRun[];
  edits: Edit[];
  /** teacher/owner rounds, exactly as applied (replayable from the tree at that step). */
  rounds?: Round[];
  /** pending splits (node ids) — run at batch boundaries. */
  pendingSplits: string[];
  /** teacher ops already applied (inbox ids). */
  taught: string[];
  /** position in the bundled training stream (the page's prequential cursor). */
  cursor?: number;
  created: string;
}

/* ── bootstrap: the whole starting "model" ─────────────────────────────── */

/** The out-type branches code may create under the root, described once. */
export const KIND_DESCRIBE: Record<OutType, string> = {
  answer: 'a factual question to answer with a short fact — a name, place, number, date, word or thing',
  label: 'a request, command or remark to an assistant, to be recognised as one of the assistant’s known intents',
  action: 'an instruction to carry out a concrete operation',
};

/**
 * The seed genome: generic, observable questions about a query (stems lesson:
 * observable beats predictive; every choice keeps an escape option). Code may
 * only split with these; the teacher may add more.
 */
export const SEED_GENOME: GenomeQ[] = [
  {
    id: 'ans_type',
    instructions: 'What kind of thing is the answer to this question?',
    outs: ['answer'],
    origin: 'seed',
    options: {
      person: 'a person or character (a name)',
      place: 'a place: country, city, region, building, landmark, body of water',
      number: 'a number, amount, measurement or quantity',
      date: 'a date, year, century or period',
      organism: 'an animal, plant or other living thing',
      substance: 'a substance, material, chemical element, food or drink',
      work: 'a creative work: book, film, play, song, painting, show, game',
      group: 'an organisation, team, company, band, party or institution',
      event: 'an event, war, battle, contest or happening',
      term: 'a word, name, term, title or phrase',
      thing: 'some other object or thing',
    },
  },
  {
    id: 'domain',
    instructions: 'Which area of knowledge is this question mainly about?',
    outs: ['answer'],
    origin: 'seed',
    options: {
      geography: 'geography, countries, cities, places',
      history: 'history, politics, royalty, war',
      science: 'science, nature, medicine, technology, space',
      arts: 'literature, art, classical music, theatre',
      screen: 'film, television, pop music, celebrities',
      sport: 'sport and games',
      food: 'food and drink',
      words: 'language, words, names and meanings',
      belief: 'religion, myth, legend',
      other: 'something else',
    },
  },
  {
    id: 'era',
    instructions: 'When is the subject of this question set?',
    outs: ['answer'],
    origin: 'seed',
    options: {
      ancient: 'before 500 AD',
      medieval: '500–1500',
      early: '1500–1800',
      c19: 'the 1800s',
      c20a: '1900–1949',
      c20b: '1950–1999',
      recent: 'since 2000',
      timeless: 'no particular time',
    },
  },
  {
    id: 'region',
    instructions: 'Which part of the world is this question mainly about?',
    outs: ['answer'],
    origin: 'seed',
    options: {
      britain: 'Britain or Ireland',
      europe: 'the rest of Europe',
      namerica: 'North America',
      latam: 'Latin America or the Caribbean',
      africa: 'Africa',
      mideast: 'the Middle East',
      asia: 'Asia',
      oceania: 'Australia, New Zealand, the Pacific',
      none: 'nowhere in particular, or the whole world',
    },
  },
  {
    id: 'life_area',
    instructions: 'Which area of the user’s life or of the assistant does this request concern?',
    outs: ['label', 'action'],
    origin: 'seed',
    options: {
      money: 'banking, accounts, cards, payments, bills, credit',
      travel: 'travel, flights, hotels, bookings, transport, directions',
      car: 'a car or vehicle: fuel, repairs, tyres, insurance',
      home: 'home, devices, smart home, shopping lists, orders',
      food: 'food, cooking, recipes, restaurants, nutrition',
      work: 'work, calendar, meetings, reminders, to-dos, contacts',
      utility: 'time, date, weather, maths, units, translation, timers, alarms',
      assistant: 'the assistant itself: its settings, voice, name, small talk, jokes, feelings',
      other: 'something else',
    },
  },
  {
    id: 'speech',
    instructions: 'What is the user doing with this message?',
    outs: ['label', 'action'],
    origin: 'seed',
    options: {
      ask: 'asking for information',
      command: 'asking the assistant to do something',
      report: 'reporting a problem or a change',
      chat: 'chatting, greeting, thanking or reacting',
    },
  },
  {
    id: 'object',
    instructions: 'What does the request act on or ask about?',
    outs: ['label', 'action'],
    origin: 'seed',
    options: {
      account: 'an account, balance, card, payment or transaction',
      booking: 'a booking, reservation, ticket or trip',
      item: 'a physical item, device, appliance or vehicle',
      info: 'a fact, definition, measurement or piece of information',
      schedule: 'a time, date, event, reminder or alarm',
      person: 'a person, contact or the assistant',
      other: 'something else',
    },
  },
];

const now = () => new Date().toISOString();

export function seedTree(name = 'main', params: Partial<Params> = {}): Tree {
  const root: QNode = {
    id: 'n0',
    key: 'root',
    describe: 'any query',
    parent: null,
    children: [],
    leaf: { kind: 'solve' },
    seen: [],
    stats: { n: 0, ok: 0, escapes: 0 },
    origin: 'seed',
    at: now(),
  };
  return {
    name,
    rev: 0,
    seq: 1,
    step: 0,
    root: root.id,
    nodes: { [root.id]: root },
    genome: SEED_GENOME.map((g) => ({ ...g, options: { ...g.options } })),
    params: { ...DEFAULT_PARAMS, ...params },
    residue: [],
    curve: [],
    evals: [],
    edits: [{ at: now(), by: 'seed', what: `seed: root solve leaf + ${SEED_GENOME.length} genome questions` }],
    pendingSplits: [],
    taught: [],
    created: now(),
  };
}

/* ── small helpers ─────────────────────────────────────────────────────── */

/** TriviaQA-style answer normalisation: lowercase, drop punctuation and articles. */
export function norm(s: string): string {
  return s
    .toLowerCase()
    .replace(/[‘’']/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\b(a|an|the)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const matches = (said: string, y: string[]): boolean => {
  const s = norm(said);
  return !!s && y.some((t) => norm(t) === s);
};

const NONE = '(none)';
const ROUTE_NONE_DESC = 'the query fits none of the options above';

export function leaves(t: Tree): QNode[] {
  return Object.values(t.nodes).filter((n) => !n.children.length);
}
export function size(t: Tree): { nodes: number; leaves: number; candidates: number } {
  const ls = leaves(t);
  return {
    nodes: Object.keys(t.nodes).length,
    leaves: ls.length,
    candidates: ls.reduce((s, n) => s + (n.leaf?.kind === 'pick' ? Object.keys(n.leaf.candidates).length : 0), 0),
  };
}
export function pathOf(t: Tree, id: string): QNode[] {
  const out: QNode[] = [];
  for (let n: QNode | undefined = t.nodes[id]; n; n = n.parent ? t.nodes[n.parent] : undefined) out.unshift(n);
  return out;
}
const kidByKey = (t: Tree, n: QNode, key: string) => n.children.map((c) => t.nodes[c]).find((c) => c?.key === key);
const outRoot = (t: Tree, out: OutType) => t.nodes[t.root].children.map((c) => t.nodes[c]).find((c) => c?.out === out);

function newNode(t: Tree, init: Omit<QNode, 'id' | 'seen' | 'stats' | 'at'> & Partial<Pick<QNode, 'seen'>>): QNode {
  const id = `n${t.seq++}`;
  const n: QNode = { id, seen: [], stats: { n: 0, ok: 0, escapes: 0 }, at: now(), ...init };
  t.nodes[id] = n;
  if (n.parent) t.nodes[n.parent].children.push(id);
  return n;
}
function edit(t: Tree, by: Origin, what: string) {
  t.rev++;
  t.edits = [...t.edits.slice(-299), { at: now(), by, what }];
}
function remember(t: Tree, n: QNode, s: Seen) {
  n.seen = [...n.seen.filter((x) => x.q !== s.q), s].slice(-t.params.seenCap);
}
function addResidue(t: Tree, r: Omit<Residue, 'id' | 'step'>) {
  t.residue = [...t.residue.slice(-399), { ...r, id: `r${t.step}-${Math.random().toString(36).slice(2, 6)}`, step: t.step }];
}

/** Does a pick leaf contain one of the targets (normalised)? Returns the candidate key. */
function holds(n: QNode, y: string[]): string | null {
  if (n.leaf?.kind !== 'pick') return null;
  const want = new Set(y.map(norm));
  return Object.keys(n.leaf.candidates).find((c) => want.has(norm(c))) ?? null;
}
function homeOf(t: Tree, y: string[], out: OutType): QNode | null {
  return leaves(t).find((n) => n.out === out && holds(n, y)) ?? null;
}

/* ── inference ─────────────────────────────────────────────────────────── */

export interface Deps {
  decide(state: unknown, questions: Questions, label: string): Promise<Answers>;
  decideMany(items: Array<{ state: unknown; questions: Questions }>, label: string): Promise<Array<Answers | null>>;
  /** the open-answer engine (experiment 01) for `solve` leaves; omitted = solve abstains. */
  solve?(q: string): Promise<{ text: string; p: number; tokens?: number }>;
}

export interface Hop {
  node: string;
  key: string;
  /** router probability of taking this hop. */
  p: number;
}
export interface Inference {
  q: string;
  /** what the model says, typed. */
  out: OutType | 'abstain';
  said: string;
  /** path probability × leaf confidence (× verification). */
  p: number;
  /** the leaf (or router) the answer came from. */
  at: string;
  path: Hop[];
  escaped: boolean;
  /** why it escaped, when it did. */
  why?: 'router-none' | 'pick-none' | 'low' | 'solve' | 'solve-low' | 'empty';
  alternatives: Array<{ said: string; p: number; at: string }>;
  /** every pick leaf the beam reached (a failure with the gold in one of these is a pick error, not a routing error). */
  reached: string[];
  /** the winner's components: path probability, pick probability, verification (answers only). */
  parts?: { path: number; pick: number; verify?: number };
  calls: number;
  ms: number;
}

const stateOf = (q: string) => ({ query: q });

function routerQ(t: Tree, n: QNode): ChoiceQ {
  const criteria: Record<string, string | null> = {};
  for (const c of n.children) criteria[t.nodes[c].key] = t.nodes[c].describe;
  criteria[NONE] = ROUTE_NONE_DESC;
  return { type: 'choice', instructions: n.router ?? 'Which of these best describes the query?', criteria };
}

function pickQ(leaf: PickLeaf): ChoiceQ {
  const instructions =
    leaf.instructions ??
    (leaf.out === 'answer'
      ? 'Which of these is the correct answer to the question? Choose "(none)" if none of them is.'
      : leaf.out === 'label'
        ? 'Which of these intents does the message express? Choose "(none)" if none fits.'
        : 'Which of these operations does the instruction ask for? Choose "(none)" if none fits.');
  return { type: 'choice', instructions, criteria: { ...leaf.candidates, [NONE]: 'none of these' } };
}

interface Beam {
  node: string;
  p: number;
  path: Hop[];
}

/**
 * Route + pick. Each level is one decide_many over the live beam; a node's
 * "none" mass becomes a stop at that node (its fallback leaf, if any).
 */
export async function infer(t: Tree, q: string, d: Deps): Promise<Inference> {
  const t0 = Date.now();
  const P = t.params;
  let calls = 0;
  let frontier: Beam[] = [{ node: t.root, p: 1, path: [] }];
  const stops: Beam[] = [];
  let routerNone: { at: string; p: number } | null = null;

  for (let depth = 0; depth < 12 && frontier.length; depth++) {
    const internal = frontier.filter((b) => t.nodes[b.node].children.length);
    stops.push(...frontier.filter((b) => !t.nodes[b.node].children.length));
    if (!internal.length) break;
    const res = await d.decideMany(
      internal.map((b) => ({ state: stateOf(q), questions: { route: routerQ(t, t.nodes[b.node]) } })),
      `route · depth ${depth}`,
    );
    calls++;
    const next: Beam[] = [];
    internal.forEach((b, i) => {
      const n = t.nodes[b.node];
      const probs = res[i]?.route?.probabilities ?? {};
      const pNone = probs[NONE] ?? 0;
      if (pNone * b.p >= P.floor) {
        if (n.leaf) stops.push({ ...b, p: b.p * pNone });
        else if (!routerNone || pNone * b.p > routerNone.p) routerNone = { at: n.id, p: pNone * b.p };
      }
      Object.entries(probs)
        .filter(([k]) => k !== NONE)
        .sort((a, c) => c[1] - a[1])
        .slice(0, P.beam)
        .forEach(([k, p]) => {
          const kid = kidByKey(t, n, k);
          if (kid && p * b.p >= P.floor) next.push({ node: kid.id, p: b.p * p, path: [...b.path, { node: kid.id, key: k, p }] });
        });
    });
    frontier = next.sort((a, b) => b.p - a.p).slice(0, P.beam);
  }

  // Leaves: every pick leaf in the beam answered in one decide_many.
  const picks = stops.filter((s) => t.nodes[s.node].leaf?.kind === 'pick');
  const scored: Array<{ said: string; p: number; at: string; out: OutType; path: number; pick: number; verify?: number }> = [];
  if (picks.length) {
    const res = await d.decideMany(
      picks.map((s) => ({ state: stateOf(q), questions: { pick: pickQ(t.nodes[s.node].leaf as PickLeaf) } })),
      'pick',
    );
    calls++;
    picks.forEach((s, i) => {
      const leaf = t.nodes[s.node].leaf as PickLeaf;
      const probs = res[i]?.pick?.probabilities ?? {};
      for (const [k, p] of Object.entries(probs)) {
        if (k === NONE || p < 0.05) continue;
        scored.push({ said: k, p: s.p * p, at: s.node, out: leaf.out, path: s.p, pick: p });
      }
    });
  }
  scored.sort((a, b) => b.p - a.p);

  // Answers: strict verification of the top few (experiment 01's wording).
  const toVerify = scored.filter((s) => s.out === 'answer').slice(0, P.verify);
  if (toVerify.length) {
    const qs: Questions = {};
    toVerify.forEach((s, i) => {
      qs[`v${i}`] = { type: 'noul', instructions: `Is "${s.said}" EXACTLY right as the answer to the question — every word of it correct, nothing wrong or invented?` };
    });
    const a = await d.decide({ question: q }, qs, 'verify');
    calls++;
    toVerify.forEach((s, i) => {
      const v = a[`v${i}`]?.noul ?? 0;
      s.p = Math.sqrt(s.p * v); // geometric blend: a routed guess must also verify
      s.verify = v;
    });
    // An answer below the verified few never verified: it may not outrank one that did.
    const unverified = new Set(scored.filter((s) => s.out === 'answer').slice(P.verify));
    for (let i = scored.length - 1; i >= 0; i--) if (unverified.has(scored[i])) scored.splice(i, 1);
    scored.sort((a, b) => b.p - a.p);
  }

  const best = scored[0];
  const reached = picks.map((s) => s.node);
  const parts = best ? { path: best.path, pick: best.pick, ...(best.verify !== undefined ? { verify: best.verify } : {}) } : undefined;
  const base = { q, reached, parts, path: best ? pathOf(t, best.at).slice(1).map((n) => ({ node: n.id, key: n.key, p: 0 })) : [], alternatives: scored.slice(1, 5).map(({ said, p, at }) => ({ said, p, at })), calls };
  // Fill hop probabilities from the beam that produced the winner.
  const winBeam = best ? picks.find((s) => s.node === best.at) : undefined;
  if (winBeam) base.path = winBeam.path;

  if (best && best.p >= P.gate) {
    return { ...base, out: best.out, said: best.said, p: best.p, at: best.at, escaped: false, ms: Date.now() - t0 };
  }

  // Escape: no pick cleared the gate. A solve stop (the root's bootstrap leaf)
  // runs the open engine if one is wired; otherwise the model abstains.
  const solveStop = stops.find((s) => t.nodes[s.node].leaf?.kind === 'solve');
  const why: Inference['why'] = best ? 'low' : routerNone ? 'router-none' : picks.length ? 'pick-none' : 'empty';
  const at = best?.at ?? (routerNone as { at: string } | null)?.at ?? solveStop?.node ?? t.root;
  if (solveStop && d.solve) {
    const s = await d.solve(q);
    const p = s.p * solveStop.p;
    // The open engine answers through the same gate as everything else.
    if (p >= P.gate) return { ...base, out: 'answer', said: s.text, p, at: solveStop.node, escaped: true, why: 'solve', ms: Date.now() - t0, calls: base.calls + 1 };
    return { ...base, out: 'abstain', said: s.text, p, at: solveStop.node, escaped: true, why: 'solve-low', ms: Date.now() - t0, calls: base.calls + 1 };
  }
  return { ...base, out: 'abstain', said: best?.said ?? '', p: best?.p ?? 0, at, escaped: true, why, ms: Date.now() - t0 };
}

/** Is an inference right for a labelled example? Abstaining is right only for out-of-scope. */
export function isCorrect(inf: Inference, ex: Seen): boolean {
  if (inf.out === 'abstain') return ex.y.some((y) => norm(y) === 'oos');
  return matches(inf.said, ex.y);
}

/* ── learning: code's half of the growth ───────────────────────────────── */

/** Greedy top-1 route inside a subtree (used to place a target the beam missed). */
async function routeWithin(t: Tree, start: string, q: string, d: Deps): Promise<QNode> {
  let n = t.nodes[start];
  for (let depth = 0; depth < 12 && n.children.length; depth++) {
    const a = await d.decide(stateOf(q), { route: routerQ(t, n) }, 'place');
    const probs = a.route?.probabilities ?? {};
    const top = Object.entries(probs)
      .filter(([k]) => k !== NONE)
      .sort((x, y) => y[1] - x[1])[0];
    const kid = top ? kidByKey(t, n, top[0]) : undefined;
    if (!kid) break;
    n = kid;
  }
  return n;
}

export interface Learned {
  correct: boolean;
  /** what code did: '', 'memo', 'kind', … (for the step log). */
  did: string[];
}

/**
 * Learn from one labelled example after `inf` answered it. Code acts where it
 * can; everything it cannot settle becomes residue for the teacher.
 */
/** wrong outcomes at one leaf that re-open it for a split. */
const ERR_SPLIT = 6;

export async function learn(t: Tree, ex: Seen, inf: Inference, d: Deps): Promise<Learned> {
  t.step++;
  const did: string[] = [];
  const correct = isCorrect(inf, ex);
  const ended = t.nodes[inf.at] ?? t.nodes[t.root];
  ended.stats.n++;
  if (correct) ended.stats.ok++;
  if (inf.escaped) ended.stats.escapes++;

  if (correct) {
    if (ended.leaf?.kind === 'pick') remember(t, ended, ex);
    return { correct, did };
  }
  // Persistent errors re-open a leaf: crowding is not the only reason to ask a new question.
  if (ended.leaf?.kind === 'pick' && !ended.children.length) {
    ended.stats.errs = (ended.stats.errs ?? 0) + 1;
    if (ended.stats.errs >= ERR_SPLIT && ended.seen.length >= 12 && !t.pendingSplits.includes(ended.id)) {
      t.pendingSplits.push(ended.id);
      ended.stats.errs = 0;
      did.push('reopen');
    }
  }

  // Abstention targets (CLINC oos) are labels like any other: a leaf learns "oos".
  // A leaf the beam reached that holds the gold is the home: the pick failed, not the route.
  const reachedHome = (inf.reached ?? []).map((id) => t.nodes[id]).find((n) => n && n.out === ex.out && holds(n, ex.y));
  const home = reachedHome ?? homeOf(t, ex.y, ex.out);
  if (home) {
    // The tree already knows the target: routing or picking went wrong.
    remember(t, home, ex);
    const kind: ResidueKind = reachedHome ? 'wrong-pick' : inf.out !== 'abstain' && inf.out !== ex.out ? 'wrong-kind' : 'misroute';
    addResidue(t, { kind, q: ex.q, y: ex.y, out: ex.out, at: inf.at, said: inf.said, p: inf.p, home: home.id });
    did.push(kind);
    return { correct, did };
  }

  // A target the tree has never seen: memo it where the model would look next time.
  let branch = outRoot(t, ex.out);
  if (!branch) {
    const root = t.nodes[t.root];
    branch = newNode(t, {
      key: ex.out === 'answer' ? 'fact question' : ex.out === 'label' ? 'assistant request' : 'operation',
      describe: KIND_DESCRIBE[ex.out],
      parent: root.id,
      children: [],
      leaf: { kind: 'pick', out: ex.out, candidates: {} },
      out: ex.out,
      origin: 'code:kind',
    });
    root.router ??= 'What kind of query is this?';
    edit(t, 'code:kind', `kind: new ${ex.out} branch ${branch.id} under the root`);
    did.push('kind');
  }
  let target: QNode;
  if (ended.out === ex.out && ended.leaf?.kind === 'pick' && !ended.children.length) target = ended;
  else if (branch.children.length) target = await routeWithin(t, branch.id, ex.q, d);
  else target = branch;
  if (target.children.length || target.leaf?.kind !== 'pick') {
    addResidue(t, { kind: 'escape', q: ex.q, y: ex.y, out: ex.out, at: target.id, said: inf.said, p: inf.p, note: 'no pick leaf to memo into' });
    return { correct, did };
  }
  target.leaf.candidates[ex.y[0]] ??= null;
  remember(t, target, ex);
  did.push('memo');
  addResidue(t, { kind: inf.escaped ? 'escape' : 'new', q: ex.q, y: ex.y, out: ex.out, at: inf.at, said: inf.said, p: inf.p, home: target.id });
  if (Object.keys(target.leaf.candidates).length > t.params.maxCand && !t.pendingSplits.includes(target.id)) t.pendingSplits.push(target.id);
  return { correct, did };
}

/* ── split: grow depth from measured information ───────────────────────── */

export interface SplitReport {
  node: string;
  ok: boolean;
  chose?: string;
  gains: Array<{ id: string; gain: number; decisive: number; kept: number }>;
  children?: string[];
  reason?: string;
  tokens?: number;
}

const H = (counts: number[]) => {
  const tot = counts.reduce((s, c) => s + c, 0);
  if (tot <= 0) return 0;
  return -counts.reduce((s, c) => (c > 0 ? s + (c / tot) * Math.log2(c / tot) : s), 0);
};

/**
 * Soft information gain of a question's answers about the examples' targets:
 * H(Y) − Σ_o w_o·H(Y | o), with every example spread over options by Jev's
 * distribution — an indecisive question mixes the targets and earns little.
 */
export function infoGain(dists: Array<Record<string, number>>, ys: string[]): { gain: number; decisive: number; mass: Record<string, number> } {
  const byY = new Map<string, number>();
  ys.forEach((y) => byY.set(y, (byY.get(y) ?? 0) + 1));
  const hY = H([...byY.values()]);
  const mass: Record<string, number> = {};
  const joint: Record<string, Map<string, number>> = {};
  let decisive = 0;
  dists.forEach((p, i) => {
    let mx = 0;
    for (const [o, v] of Object.entries(p)) {
      mass[o] = (mass[o] ?? 0) + v;
      (joint[o] ??= new Map()).set(ys[i], (joint[o].get(ys[i]) ?? 0) + v);
      mx = Math.max(mx, v);
    }
    decisive += mx;
  });
  const N = dists.length || 1;
  const cond = Object.entries(joint).reduce((s, [o, m]) => s + (mass[o] / N) * H([...m.values()]), 0);
  return { gain: hY - cond, decisive: decisive / N, mass };
}

/**
 * Split a pick leaf: ask every applicable genome question of every remembered
 * example (one decide_many), choose the best gain, and turn the leaf into a
 * router whose children each pick among the targets routed to them. Targets
 * are copied to every child that holds ≥ 0.2 of an example's mass, so an
 * ambiguous router costs candidates, not recall.
 */
export async function split(t: Tree, id: string, d: Deps, by: Origin = 'code:split', forceGenome?: string): Promise<SplitReport> {
  t.pendingSplits = t.pendingSplits.filter((x) => x !== id);
  const n = t.nodes[id];
  if (!n || n.leaf?.kind !== 'pick' || n.children.length) return { node: id, ok: false, gains: [], reason: 'not a pick leaf' };
  const leaf = n.leaf;
  const mem = n.seen.filter((s) => holds(n, s.y));
  if (mem.length < 12) return { node: id, ok: false, gains: [], reason: `only ${mem.length} remembered examples` };
  const used = new Set(pathOf(t, id).map((x) => x.genome).filter(Boolean));
  const pool = t.genome.filter((g) => (forceGenome ? g.id === forceGenome : !used.has(g.id) && (!g.outs || g.outs.includes(leaf.out))));
  if (!pool.length) {
    addResidue(t, { kind: 'split-failed', q: '', y: [], out: leaf.out, at: id, note: 'no unused genome question applies — teacher: add one' });
    return { node: id, ok: false, gains: [], reason: 'genome exhausted' };
  }
  const questions: Questions = {};
  for (const g of pool) questions[g.id] = { type: 'choice', instructions: g.instructions, criteria: { ...g.options } };
  const res = await d.decideMany(mem.map((s) => ({ state: stateOf(s.q), questions })), `split ${id}`);
  const ys = mem.map((s) => holds(n, s.y) as string);
  const gains = pool
    .map((g) => {
      const dists = res.map((a) => a?.[g.id]?.probabilities ?? {});
      const { gain, decisive, mass } = infoGain(dists, ys);
      const floor = Math.max(2, 0.05 * mem.length);
      const kept = Object.values(mass).filter((m) => m >= floor).length;
      return { id: g.id, gain, decisive, kept, mass, dists };
    })
    .sort((a, b) => b.gain * b.decisive - a.gain * a.decisive);
  const top = gains[0];
  const report: SplitReport = { node: id, ok: false, gains: gains.map(({ id, gain, decisive, kept }) => ({ id, gain: +gain.toFixed(3), decisive: +decisive.toFixed(3), kept })) };
  if (!top || top.kept < 2 || top.gain < 0.3 || top.decisive < 0.5) {
    report.reason = `best ${top?.id ?? '—'}: gain ${top?.gain.toFixed(2)} bits, decisive ${top?.decisive.toFixed(2)}, ${top?.kept ?? 0} branches — below the bar`;
    addResidue(t, { kind: 'split-failed', q: '', y: [], out: leaf.out, at: id, note: report.reason + ' — teacher: a better router question or a vocabulary leaf' });
    return report;
  }
  const g = t.genome.find((x) => x.id === top.id)!;
  const floor = Math.max(2, 0.05 * mem.length);
  const opts = Object.entries(top.mass)
    .filter(([, m]) => m >= floor)
    .map(([o]) => o);
  // Convert the leaf into a router.
  n.router = g.instructions;
  n.genome = g.id;
  delete n.leaf;
  const kids: Record<string, QNode> = {};
  for (const o of opts) {
    kids[o] = newNode(t, { key: o, describe: g.options[o] ?? o, parent: n.id, children: [], leaf: { kind: 'pick', out: leaf.out, candidates: {}, instructions: leaf.instructions }, out: leaf.out, origin: by });
  }
  mem.forEach((s, i) => {
    const dist = top.dists[i];
    const target = ys[i];
    let bestO = opts[0];
    let bestP = -1;
    for (const o of opts) {
      const p = dist[o] ?? 0;
      if (p >= 0.2) (kids[o].leaf as PickLeaf).candidates[target] ??= leaf.candidates[target] ?? null;
      if (p > bestP) {
        bestP = p;
        bestO = o;
      }
    }
    (kids[bestO].leaf as PickLeaf).candidates[target] ??= leaf.candidates[target] ?? null;
    remember(t, kids[bestO], s);
  });
  // Candidates never seen in memory (memo'd but forgotten) go to every child: recall over size.
  const placed = new Set(ys);
  for (const c of Object.keys(leaf.candidates)) if (!placed.has(c)) for (const k of Object.values(kids)) (k.leaf as PickLeaf).candidates[c] ??= leaf.candidates[c];
  n.seen = [];
  report.ok = true;
  report.chose = g.id;
  report.children = Object.values(kids).map((k) => k.id);
  edit(t, by, `split ${id} by ${g.id} (gain ${top.gain.toFixed(2)} bits, decisive ${top.decisive.toFixed(2)}) → ${opts.join(', ')}`);
  for (const k of Object.values(kids)) if (Object.keys((k.leaf as PickLeaf).candidates).length > t.params.maxCand) t.pendingSplits.push(k.id);
  return report;
}

/* ── the teacher's half: typed edit ops ────────────────────────────────── */

export type Op =
  | { op: 'add_child'; parent: string; key: string; describe: string; leaf?: Leaf; out?: OutType; router?: string }
  | { op: 'set_describe'; node: string; describe: string }
  | { op: 'set_router'; node: string; router: string }
  | { op: 'set_instructions'; node: string; instructions: string }
  | { op: 'add_candidates'; node: string; candidates: Record<string, string | null> | string[] }
  | { op: 'remove_candidates'; node: string; candidates: string[] }
  | { op: 'set_leaf'; node: string; leaf: Leaf }
  | { op: 'add_genome'; question: Omit<GenomeQ, 'origin'> }
  | { op: 'split'; node: string; genome?: string }
  | { op: 'move'; node: string; parent: string }
  | { op: 'remove'; node: string }
  | { op: 'set_params'; params: Partial<Params> }
  | { op: 'clear_residue'; ids?: string[]; kinds?: ResidueKind[] };

export interface OpResult {
  op: Op['op'];
  ok: boolean;
  detail: string;
}

const need = (t: Tree, id: string) => {
  const n = t.nodes[id];
  if (!n) throw new Error(`no node ${id}`);
  return n;
};

/** Apply teacher/owner ops in order. `split` needs Jev; the rest are pure. */
export async function applyOps(t: Tree, ops: Op[], d: Deps, by: Origin = 'teacher'): Promise<OpResult[]> {
  const out: OpResult[] = [];
  const before = { step: t.step, rev: t.rev };
  for (const o of ops) {
    // Each op is atomic: a failed op leaves the tree exactly as it found it.
    const snap = JSON.stringify(t);
    try {
      let detail = '';
      switch (o.op) {
        case 'add_child': {
          const p = need(t, o.parent);
          if (kidByKey(t, p, o.key)) throw new Error(`${o.parent} already has a child "${o.key}"`);
          if (!p.children.length && p.leaf && p.id !== t.root) throw new Error(`${o.parent} is a leaf — split it, or set_leaf first`);
          const out_ = o.out ?? p.out ?? (o.leaf?.kind === 'pick' ? o.leaf.out : undefined);
          const k = newNode(t, { key: o.key, describe: o.describe, parent: p.id, children: [], leaf: o.leaf, out: out_, router: o.router, origin: by });
          p.router ??= 'Which of these best describes the query?';
          detail = `${k.id} "${o.key}" under ${p.id}`;
          break;
        }
        case 'set_describe':
          need(t, o.node).describe = o.describe;
          detail = o.node;
          break;
        case 'set_router':
          need(t, o.node).router = o.router;
          detail = o.node;
          break;
        case 'set_instructions': {
          const n = need(t, o.node);
          if (n.leaf?.kind !== 'pick') throw new Error(`${o.node} has no pick leaf`);
          n.leaf.instructions = o.instructions;
          detail = o.node;
          break;
        }
        case 'add_candidates': {
          const n = need(t, o.node);
          if (n.leaf?.kind !== 'pick') throw new Error(`${o.node} has no pick leaf`);
          const add = Array.isArray(o.candidates) ? Object.fromEntries(o.candidates.map((c) => [c, null])) : o.candidates;
          let k = 0;
          for (const [c, desc] of Object.entries(add)) {
            if (!(c in n.leaf.candidates)) k++;
            n.leaf.candidates[c] = desc ?? n.leaf.candidates[c] ?? null;
          }
          if (Object.keys(n.leaf.candidates).length > 254) throw new Error(`${o.node} would exceed 254 candidates — add a router level first`);
          detail = `+${k} → ${Object.keys(n.leaf.candidates).length} at ${o.node}`;
          break;
        }
        case 'remove_candidates': {
          const n = need(t, o.node);
          if (n.leaf?.kind !== 'pick') throw new Error(`${o.node} has no pick leaf`);
          for (const c of o.candidates) delete n.leaf.candidates[c];
          detail = `−${o.candidates.length} at ${o.node}`;
          break;
        }
        case 'set_leaf': {
          const n = need(t, o.node);
          if (n.children.length && n.id !== t.root) throw new Error(`${o.node} is a router`);
          n.leaf = o.leaf;
          if (o.leaf.kind === 'pick') n.out = o.leaf.out;
          detail = `${o.node} → ${o.leaf.kind}`;
          break;
        }
        case 'add_genome': {
          if (t.genome.some((g) => g.id === o.question.id)) throw new Error(`genome ${o.question.id} exists`);
          if (Object.keys(o.question.options ?? {}).length < 2) throw new Error('a genome question needs ≥ 2 options');
          t.genome.push({ ...o.question, origin: by });
          detail = o.question.id;
          break;
        }
        case 'split': {
          const r = await split(t, o.node, d, by, o.genome);
          if (!r.ok) throw new Error(r.reason ?? 'split refused');
          detail = `${o.node} by ${r.chose} → ${r.children?.join(', ')}`;
          break;
        }
        case 'move': {
          const n = need(t, o.node);
          const p = need(t, o.parent);
          if (pathOf(t, p.id).some((x) => x.id === n.id)) throw new Error('cannot move a node under itself');
          if (n.parent) t.nodes[n.parent].children = t.nodes[n.parent].children.filter((c) => c !== n.id);
          n.parent = p.id;
          p.children.push(n.id);
          detail = `${o.node} → ${o.parent}`;
          break;
        }
        case 'remove': {
          const n = need(t, o.node);
          if (n.id === t.root) throw new Error('cannot remove the root');
          const drop = (id: string) => {
            for (const c of t.nodes[id]?.children ?? []) drop(c);
            delete t.nodes[id];
          };
          if (n.parent) t.nodes[n.parent].children = t.nodes[n.parent].children.filter((c) => c !== n.id);
          drop(n.id);
          detail = o.node;
          break;
        }
        case 'set_params':
          t.params = { ...t.params, ...o.params };
          detail = JSON.stringify(o.params);
          break;
        case 'clear_residue': {
          const before = t.residue.length;
          t.residue = t.residue.filter((r) => !(o.ids?.includes(r.id) || o.kinds?.includes(r.kind) || (!o.ids && !o.kinds)));
          detail = `−${before - t.residue.length}`;
          break;
        }
        default:
          throw new Error(`unknown op ${(o as { op: string }).op}`);
      }
      if (o.op !== 'split' && o.op !== 'clear_residue') edit(t, by, `${o.op} ${detail}`);
      out.push({ op: o.op, ok: true, detail });
    } catch (err) {
      const back = JSON.parse(snap) as Tree;
      for (const k of Object.keys(t) as Array<keyof Tree>) if (!(k in back)) delete t[k];
      Object.assign(t, back);
      out.push({ op: o.op, ok: false, detail: (err as Error).message });
    }
  }
  t.rounds = [...(t.rounds ?? []), { at: now(), by, ...before, ops: JSON.parse(JSON.stringify(ops)) as Op[], results: out }].slice(-50);
  return out;
}

/* ── the loop: prequential training and held-out evaluation ────────────── */

export interface StepLog {
  step: number;
  ex: Seen;
  inf: Inference;
  correct: boolean;
  did: string[];
}

export interface TrainOptions {
  /** inferences run concurrently against the same tree, then learned in order. */
  batch: number;
  /** curve window. */
  window: number;
  onStep?(s: StepLog): void;
  onSplit?(r: SplitReport): void;
  onBatch?(t: Tree): void | Promise<void>;
  signal?: AbortSignal;
  /** tokens seen so far (the page passes its trace counter). */
  tokens?(): number;
}

/**
 * Prequential ("test, then train") over a stream: every example is answered
 * by the tree as it stands, scored, then learned from. Splits run at batch
 * boundaries. The curve records windowed accuracy, cost and size.
 */
export async function train(t: Tree, stream: Seen[], d: Deps, o: TrainOptions): Promise<StepLog[]> {
  const logs: StepLog[] = [];
  let win: StepLog[] = [];
  let tok0 = o.tokens?.() ?? 0;
  for (let i = 0; i < stream.length; i += o.batch) {
    if (o.signal?.aborted) break;
    const batch = stream.slice(i, i + o.batch);
    const infs = await Promise.all(batch.map((ex) => infer(t, ex.q, d)));
    for (let k = 0; k < batch.length; k++) {
      const l = await learn(t, batch[k], infs[k], d);
      const s: StepLog = { step: t.step, ex: batch[k], inf: infs[k], correct: l.correct, did: l.did };
      logs.push(s);
      win.push(s);
      o.onStep?.(s);
      if (win.length >= o.window) {
        const tok = o.tokens?.() ?? 0;
        t.curve = [...t.curve, curvePoint(t, win, tok - tok0)].slice(-500);
        tok0 = tok;
        win = [];
      }
    }
    while (t.pendingSplits.length) {
      if (o.signal?.aborted) break;
      const r = await split(t, t.pendingSplits[0], d);
      o.onSplit?.(r);
    }
    await o.onBatch?.(t);
  }
  if (win.length) {
    const tok = o.tokens?.() ?? 0;
    t.curve = [...t.curve, curvePoint(t, win, tok - tok0)].slice(-500);
  }
  return logs;
}

function curvePoint(t: Tree, win: StepLog[], tokens: number): CurvePoint {
  const accBy: Partial<Record<OutType, number>> = {};
  for (const out of OUT_TYPES) {
    const w = win.filter((s) => s.ex.out === out);
    if (w.length) accBy[out] = w.filter((s) => s.correct).length / w.length;
  }
  return {
    step: t.step,
    acc: win.filter((s) => s.correct).length / win.length,
    accBy,
    tokens: Math.round(tokens / win.length),
    calls: win.reduce((s, x) => s + x.inf.calls, 0) / win.length,
    escapes: win.filter((s) => s.inf.escaped).length / win.length,
    ...size(t),
    at: now(),
  };
}

/** Held-out evaluation on a frozen tree (nothing is learned). */
export async function evaluate(
  t: Tree,
  test: Seen[],
  d: Deps,
  o: { concurrency?: number; tokens?(): number; onItem?(ex: Seen, inf: Inference, ok: boolean): void; signal?: AbortSignal } = {},
): Promise<EvalRun> {
  const tok0 = o.tokens?.() ?? 0;
  const res: Array<{ ex: Seen; ok: boolean; escaped: boolean; inf: Inference }> = [];
  let next = 0;
  const worker = async () => {
    while (next < test.length && !o.signal?.aborted) {
      const ex = test[next++];
      const inf = await infer(t, ex.q, d);
      const ok = isCorrect(inf, ex);
      res.push({ ex, ok, escaped: inf.escaped, inf });
      o.onItem?.(ex, inf, ok);
    }
  };
  await Promise.all(Array.from({ length: Math.min(o.concurrency ?? 6, test.length) }, worker));
  const accBy: EvalRun['accBy'] = {};
  const groups: Record<string, typeof res> = {};
  const groupOf = (r: (typeof res)[number]) => (r.ex.y.some((y) => norm(y) === 'oos') ? 'oos' : r.ex.out);
  for (const r of res) (groups[groupOf(r)] ??= []).push(r);
  for (const [g, rs] of Object.entries(groups)) accBy[g as OutType] = { n: rs.length, acc: rs.filter((r) => r.ok).length / rs.length };
  const run: EvalRun = {
    step: t.step,
    n: res.length,
    acc: res.length ? res.filter((r) => r.ok).length / res.length : 0,
    accBy,
    tokensPerQ: res.length ? Math.round(((o.tokens?.() ?? 0) - tok0) / res.length) : 0,
    escapes: res.filter((r) => r.escaped).length,
    nodes: size(t).nodes,
    at: now(),
    items: res.map((r) => [r.ok ? 1 : 0, r.inf.out, Math.round(r.inf.p * 1000) / 1000, groupOf(r)]),
  };
  // Keep per-item outcomes on the last few runs only; older runs keep their aggregates.
  t.evals = [...t.evals.map((e, i, a) => (i < a.length - 4 ? { ...e, items: undefined } : e)), run].slice(-100);
  return run;
}

/* ── the teacher's brief ───────────────────────────────────────────────── */

/**
 * What the teacher reads: the tree's shape (no memories), residue grouped by
 * node and kind, failed splits, and the op vocabulary. Small enough to paste.
 */
export function teacherBrief(t: Tree, maxPerNode = 6) {
  const shape = (id: string, depth = 0): unknown => {
    const n = t.nodes[id];
    const leaf = n.leaf?.kind === 'pick' ? { kind: 'pick', out: n.leaf.out, candidates: Object.keys(n.leaf.candidates).length, sample: Object.keys(n.leaf.candidates).slice(0, 12) } : n.leaf;
    return {
      id: n.id,
      key: n.key,
      describe: n.describe,
      router: n.router,
      genome: n.genome,
      origin: n.origin,
      acc: n.stats.n ? +(n.stats.ok / n.stats.n).toFixed(2) : null,
      n: n.stats.n,
      leaf,
      children: depth > 8 ? `${n.children.length} children` : n.children.map((c) => shape(c, depth + 1)),
    };
  };
  const byNode: Record<string, Record<string, Array<Pick<Residue, 'q' | 'y' | 'said' | 'p' | 'home' | 'note'>>>> = {};
  for (const r of t.residue) {
    const bucket = ((byNode[r.at] ??= {})[r.kind] ??= []);
    if (bucket.length < maxPerNode) bucket.push({ q: r.q, y: r.y.slice(0, 3), said: r.said, p: r.p ? +r.p.toFixed(2) : undefined, home: r.home, note: r.note });
  }
  const counts: Record<string, number> = {};
  for (const r of t.residue) counts[r.kind] = (counts[r.kind] ?? 0) + 1;
  return {
    tree: t.name,
    step: t.step,
    rev: t.rev,
    size: size(t),
    lastCurve: t.curve.slice(-5),
    lastEval: t.evals[t.evals.length - 1] ?? null,
    genome: t.genome.map((g) => ({ id: g.id, outs: g.outs, options: Object.keys(g.options), origin: g.origin })),
    shape: shape(t.root),
    residueCounts: counts,
    residue: byNode,
    ops: [
      'add_child {parent,key,describe,leaf?,out?,router?}',
      'set_describe {node,describe}',
      'set_router {node,router}',
      'set_instructions {node,instructions}',
      'add_candidates {node,candidates: string[] | {label: description}}',
      'remove_candidates {node,candidates}',
      'set_leaf {node,leaf: {kind:"pick",out,candidates}|{kind:"solve"}|{kind:"abstain"}}',
      'add_genome {question:{id,instructions,options:{key:description},outs?}}',
      'split {node,genome?}',
      'move {node,parent}',
      'remove {node}',
      'set_params {params}',
      'clear_residue {ids?,kinds?}',
    ],
  };
}
