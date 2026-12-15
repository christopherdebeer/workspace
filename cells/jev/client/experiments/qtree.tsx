/* Experiment 05 — Growing questions: a model that is only a loop over an evolving question tree. */
import * as React from 'react';
import { decide, decideMany, signIn, onTrace, JevError, USD_PER_TOKEN, CELL_TARGET } from '../lib/jev';
import { mcp } from '../lib/auth';
import { LEXICON_URL, LEXICON2_URL, parseLexicon } from '../lib/decode';
import { answer } from '../lib/answer';
import {
  seedTree,
  infer,
  learn,
  split,
  train,
  evaluate,
  applyOps,
  teacherBrief,
  size,
  pathOf,
  OUT_TYPES,
  type Tree,
  type Deps,
  type Inference,
  type Seen,
  type StepLog,
  type SplitReport,
  type Op,
  type OutType,
} from '../lib/qtree';
import { Panel, Bar, Stat, ErrorLine } from '../ui';

const { useEffect, useMemo, useRef, useState } = React;

/* ── data + plumbing ───────────────────────────────────────────────────── */

interface Stream {
  about: string;
  train: Array<{ q: string; task: 'qa' | 'intent'; y: string[]; display?: string }>;
  test: Array<{ q: string; task: 'qa' | 'intent'; y: string[]; display?: string }>;
}
const STREAM_URL = '/@c15r/jev/qtree-stream.json';
const toSeen = (x: Stream['train'][number]): Seen => ({ q: x.q, y: x.task === 'qa' && x.display ? [x.y[0], ...x.y.slice(1)] : x.y, out: x.task === 'qa' ? 'answer' : 'label' });
let streamCache: Promise<Stream> | null = null;
const loadStream = () =>
  (streamCache ??= fetch(STREAM_URL)
    .then((r) => (r.ok ? (r.json() as Promise<Stream>) : Promise.reject(new Error(`stream: HTTP ${r.status}`))))
    .catch((e) => {
      streamCache = null;
      throw e;
    }));

/** Every token Jev bills this page, counted once per call (the trace keeps only its last 200). */
let tokenTotal = 0;
let lastTrace = 0;
onTrace((ts) => {
  for (const t of ts) if (t.id > lastTrace) {
    tokenTotal += t.tokens;
    lastTrace = t.id;
  }
});
const tokens = () => tokenTotal;

let lex1: Promise<string[]> | null = null;
let lex2: Promise<string[]> | null = null;
const lexicon = () => (lex1 ??= fetch(LEXICON_URL).then((r) => r.text()).then(parseLexicon));
const lexicon2 = () =>
  (lex2 ??= Promise.all([lexicon(), fetch(LEXICON2_URL).then((r) => r.text())]).then(([one, txt]) => {
    const seen = new Set(one);
    return parseLexicon(txt).filter((w) => !seen.has(w));
  }));

function depsFor(opts: { solve: boolean; signal?: AbortSignal }): Deps {
  const d: Deps = {
    decide: async (state, questions, label) => (await decide(state, questions, label, opts.signal)).answers,
    decideMany: (items, label) => decideMany(items, label),
  };
  if (opts.solve)
    d.solve = async (q) => {
      const r = await answer(q, { decide: d.decide, decideMany: d.decideMany, lexicon, lexicon2, signal: opts.signal });
      return { text: r.answer.text, p: r.answer.verified ?? r.answer.score };
    };
  return d;
}

/* ── persistence: the tree lives in the jev cell's table ───────────────── */

interface Inbox {
  id: string;
  ops: Op[];
  note?: string;
  by: string;
  at: string;
}
async function cellCall<T>(kind: 'read' | 'act', tool: string, args: Record<string, unknown>): Promise<T> {
  const r = await mcp(kind, `${CELL_TARGET}.${tool}`, args);
  if (!r.ok) throw new Error(typeof r.value === 'string' ? r.value : JSON.stringify(r.value));
  const v = r.value as T & { error?: string };
  if (v && typeof v === 'object' && 'error' in v && v.error) throw new Error(String(v.error));
  return v;
}

/* ── small charts (one series each — small multiples, never two y-scales) ─ */

function Spark({ label, points, fmt, max }: { label: string; points: Array<{ x: number; y: number }>; fmt: (v: number) => string; max?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 260;
  const Hh = 64;
  const pad = 4;
  if (points.length < 2)
    return (
      <div className="qt-chart">
        <span className="stat-l">{label}</span>
        <p className="sub">needs two windows of training</p>
      </div>
    );
  const xs = points.map((p) => p.x);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const yMax = max ?? Math.max(...points.map((p) => p.y), 1e-9);
  const X = (x: number) => pad + ((x - x0) / Math.max(1, x1 - x0)) * (W - 2 * pad);
  const Y = (y: number) => Hh - pad - (y / yMax) * (Hh - 2 * pad);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join('');
  const h = hover === null ? points.length - 1 : hover;
  const hp = points[h];
  return (
    <div className="qt-chart">
      <span className="stat-l">
        {label} · <b className="mono">{fmt(hp.y)}</b> <span className="muted">@ step {hp.x}</span>
      </span>
      <svg
        viewBox={`0 0 ${W} ${Hh}`}
        role="img"
        aria-label={`${label}: ${points.map((p) => `${p.x}: ${fmt(p.y)}`).join(', ')}`}
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          const x = x0 + (((e.clientX - r.left) / r.width) * W - pad) / ((W - 2 * pad) / Math.max(1, x1 - x0));
          let best = 0;
          points.forEach((p, i) => {
            if (Math.abs(p.x - x) < Math.abs(points[best].x - x)) best = i;
          });
          setHover(best);
        }}
      >
        <line x1={pad} x2={W - pad} y1={Y(0)} y2={Y(0)} stroke="var(--line)" strokeWidth="1" />
        <path d={d} fill="none" stroke="var(--fill)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        <line x1={X(hp.x)} x2={X(hp.x)} y1={pad} y2={Hh - pad} stroke="var(--muted)" strokeWidth="1" strokeDasharray="2 2" />
        <circle cx={X(hp.x)} cy={Y(hp.y)} r="4" fill="var(--fill)" stroke="var(--surface)" strokeWidth="2" />
      </svg>
    </div>
  );
}

/* ── the tree, as a nested list ────────────────────────────────────────── */

function NodeRow({ t, id, depth, sel, onSel }: { t: Tree; id: string; depth: number; sel: string | null; onSel: (id: string) => void }) {
  const n = t.nodes[id];
  const [open, setOpen] = useState(depth < 2);
  if (!n) return null;
  const leaf = n.leaf?.kind === 'pick' ? `${n.leaf.out} · ${Object.keys(n.leaf.candidates).length}` : n.leaf?.kind ?? '';
  const acc = n.stats.n ? `${Math.round((n.stats.ok / n.stats.n) * 100)}% of ${n.stats.n}` : '';
  return (
    <li>
      <div className={`qt-node${sel === id ? ' on' : ''}`}>
        {n.children.length ? (
          <button className="x" aria-label={open ? 'collapse' : 'expand'} onClick={() => setOpen(!open)}>
            {open ? '▾' : '▸'}
          </button>
        ) : (
          <span className="qt-dot">·</span>
        )}
        <button className="qt-key" onClick={() => onSel(id)}>
          <b>{n.key}</b> <span className="muted">{n.id}</span>
        </button>
        {n.genome ? <span className="tag">{n.genome}</span> : null}
        {leaf ? <span className="tag">{leaf}</span> : null}
        <span className={`tag qt-${n.origin.replace(':', '-')}`}>{n.origin}</span>
        {acc ? <span className="muted small">{acc}</span> : null}
      </div>
      {open && n.children.length ? (
        <ul className="qt-tree">
          {n.children.map((c) => (
            <NodeRow key={c} t={t} id={c} depth={depth + 1} sel={sel} onSel={onSel} />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

function NodeDetail({ t, id }: { t: Tree; id: string }) {
  const n = t.nodes[id];
  if (!n) return null;
  return (
    <div className="summary">
      <p className="mono small">{pathOf(t, id).map((x) => x.key).join(' › ')}</p>
      <p>
        <b>{n.key}</b> — {n.describe}
      </p>
      {n.router ? (
        <p className="sub">
          router: “{n.router}” {n.genome ? `(genome ${n.genome})` : ''}
        </p>
      ) : null}
      {n.leaf?.kind === 'pick' ? (
        <>
          <p className="sub">
            pick {n.leaf.out} · {Object.keys(n.leaf.candidates).length} candidates{n.leaf.instructions ? ` · “${n.leaf.instructions}”` : ''}
          </p>
          <div className="alts">
            {Object.keys(n.leaf.candidates)
              .slice(0, 80)
              .map((c) => (
                <span key={c} className="tag">
                  {c}
                </span>
              ))}
          </div>
        </>
      ) : null}
      {n.seen.length ? (
        <details>
          <summary>{n.seen.length} remembered examples</summary>
          <ul className="small">
            {n.seen.slice(-20).map((s) => (
              <li key={s.q}>
                {s.q} → <span className="mono">{s.y[0]}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

/* ── the page ──────────────────────────────────────────────────────────── */

const EXAMPLES = ['what is my checking account balance', 'Which planet is closest to the sun?', 'book a table for two at 7', 'Who wrote Hamlet?', 'tell me a joke'];

export default function QTree() {
  const [tree, setTree] = useState<Tree | null>(null);
  const [version, setVersion] = useState<string | null>(null);
  const [stream, setStream] = useState<Stream | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string>('');
  const [, bump] = useState(0);
  const [steps, setSteps] = useState<StepLog[]>([]);
  const [splits, setSplits] = useState<SplitReport[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [q, setQ] = useState(EXAMPLES[0]);
  const [inf, setInf] = useState<Inference | null>(null);
  const [fix, setFix] = useState('');
  const [fixOut, setFixOut] = useState<OutType>('answer');
  const [solve, setSolve] = useState(false);
  const [opsText, setOpsText] = useState('');
  const [opLog, setOpLog] = useState<string[]>([]);
  const abort = useRef<AbortController | null>(null);
  const treeRef = useRef<Tree | null>(null);
  const verRef = useRef<string | null>(null);
  treeRef.current = tree;
  verRef.current = version;
  const refresh = () => bump((x) => x + 1);

  async function save(why: string, applied: string[] = [], results: Record<string, unknown> = {}) {
    const t = treeRef.current;
    if (!t) return;
    const r = await cellCall<{ version: string; bytes: number }>('act', 'qtree_put', { name: t.name, tree: t, ifVersion: verRef.current ?? undefined, note: why, applied, results });
    verRef.current = r.version;
    setVersion(r.version);
    setNote(`saved · ${why} · ${(r.bytes / 1024).toFixed(0)} KB`);
  }

  async function applyInbox(t: Tree, inbox: Inbox[]) {
    const pending = inbox.filter((i) => !t.taught.includes(i.id));
    if (!pending.length) return;
    const results: Record<string, unknown> = {};
    const log: string[] = [];
    for (const item of pending) {
      const rs = await applyOps(t, item.ops, depsFor({ solve: false }), 'teacher');
      results[item.id] = rs;
      t.taught = [...t.taught, item.id].slice(-500);
      log.push(`${item.by}${item.note ? ` — ${item.note}` : ''}: ${rs.filter((r) => r.ok).length}/${rs.length} ops ok`, ...rs.filter((r) => !r.ok).map((r) => `  ✗ ${r.op}: ${r.detail}`));
    }
    setOpLog((l) => [...log, ...l].slice(0, 60));
    await save(`applied ${pending.length} teacher batch(es)`, pending.map((i) => i.id), results);
  }

  async function load() {
    setBusy('loading');
    setError(null);
    try {
      if (!(await signIn())) throw new JevError('sign in to run experiments', 401);
      const [s, got] = await Promise.all([loadStream(), cellCall<{ exists: boolean; version?: string; tree?: Tree; inbox: Inbox[] }>('read', 'qtree_get', { name: 'main', whole: true })]);
      setStream(s);
      let t: Tree;
      if (got.exists && got.tree) {
        t = got.tree;
        verRef.current = got.version ?? null;
        setVersion(got.version ?? null);
      } else {
        t = seedTree('main');
        treeRef.current = t;
        verRef.current = null;
        setTree(t);
        await save('seed');
      }
      treeRef.current = t;
      setTree(t);
      await applyInbox(t, got.inbox ?? []);
      refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }
  useEffect(() => {
    void load();
  }, []);

  async function runTrain(n: number) {
    const t = treeRef.current;
    if (!t || !stream) return;
    const ac = new AbortController();
    abort.current = ac;
    setBusy(`training ${n}`);
    setError(null);
    try {
      const from = t.cursor ?? 0;
      const slice = stream.train.slice(from, from + n).map(toSeen);
      let batches = 0;
      await train(t, slice, depsFor({ solve, signal: ac.signal }), {
        batch: 6,
        window: 30,
        signal: ac.signal,
        tokens,
        onStep: (s) => {
          t.cursor = (t.cursor ?? 0) + 1;
          setSteps((xs) => [s, ...xs].slice(0, 12));
        },
        onSplit: (r) => setSplits((xs) => [r, ...xs].slice(0, 12)),
        onBatch: async () => {
          refresh();
          if (++batches % 8 === 0) await save(`train → step ${t.step}`);
        },
      });
      await save(`train → step ${t.step}`);
    } catch (e) {
      setError((e as Error).message);
      await save(`train (stopped) → step ${t.step}`).catch(() => undefined);
    } finally {
      setBusy(null);
      abort.current = null;
      refresh();
    }
  }

  async function runEval(n: number) {
    const t = treeRef.current;
    if (!t || !stream) return;
    const ac = new AbortController();
    abort.current = ac;
    setBusy(`evaluating ${n}`);
    setError(null);
    try {
      await evaluate(t, stream.test.slice(0, n).map(toSeen), depsFor({ solve: false, signal: ac.signal }), { concurrency: 6, tokens, signal: ac.signal });
      await save(`eval @ step ${t.step}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
      abort.current = null;
      refresh();
    }
  }

  async function ask() {
    const t = treeRef.current;
    if (!t) return;
    setBusy('asking');
    setError(null);
    setInf(null);
    try {
      const r = await infer(t, q, depsFor({ solve }));
      setInf(r);
      setFix(r.out === 'abstain' ? '' : r.said);
      setFixOut(r.out === 'label' || r.out === 'action' ? r.out : 'answer');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function teach(right: boolean) {
    const t = treeRef.current;
    if (!t || !inf) return;
    setBusy('learning');
    try {
      const y = right ? [inf.said] : fix.split('|').map((s) => s.trim()).filter(Boolean);
      if (!y.length) throw new Error('type the right answer (alternatives separated by |)');
      const l = await learn(t, { q: inf.q, y, out: right && inf.out !== 'abstain' ? inf.out : fixOut }, inf, depsFor({ solve: false }));
      setSteps((xs) => [{ step: t.step, ex: { q: inf.q, y, out: fixOut }, inf, correct: l.correct, did: l.did }, ...xs].slice(0, 12));
      for (const id of [...t.pendingSplits]) {
        const r = await split(t, id, depsFor({ solve: false }));
        setSplits((xs) => [r, ...xs].slice(0, 12));
      }
      setInf(null);
      await save(`live query → step ${t.step}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
      refresh();
    }
  }

  async function applyPasted() {
    const t = treeRef.current;
    if (!t) return;
    setBusy('applying ops');
    setError(null);
    try {
      const parsed = JSON.parse(opsText) as Op[] | { ops: Op[] };
      const ops = Array.isArray(parsed) ? parsed : parsed.ops;
      const rs = await applyOps(t, ops, depsFor({ solve: false }), 'owner');
      setOpLog((l) => [...rs.map((r) => `${r.ok ? '✓' : '✗'} ${r.op}: ${r.detail}`), ...l].slice(0, 60));
      await save(`owner ops ×${ops.length}`);
      setOpsText('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
      refresh();
    }
  }

  async function reset() {
    const t = treeRef.current;
    if (!t || !confirm('Delete the grown tree and start again from the seed? (Its curve and evals go too.)')) return;
    setBusy('resetting');
    try {
      if (verRef.current) await cellCall('act', 'qtree_reset', { name: t.name, ifVersion: verRef.current });
      const fresh = seedTree(t.name);
      fresh.taught = t.taught; // the inbox history stays applied
      treeRef.current = fresh;
      verRef.current = null;
      setTree(fresh);
      setSteps([]);
      setSplits([]);
      await save('reset to seed');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const brief = useMemo(() => (tree ? JSON.stringify(teacherBrief(tree), null, 1) : ''), [tree, tree?.rev, tree?.step, tree?.residue.length]);

  if (!tree)
    return (
      <Panel title="Growing questions">
        <p className="sub">{busy ?? 'loading the tree…'}</p>
        <ErrorLine error={error} />
        {error ? <button onClick={() => void load()}>retry</button> : null}
      </Panel>
    );

  const sz = size(tree);
  const curve = tree.curve;
  const residueCounts = tree.residue.reduce<Record<string, number>>((m, r) => ((m[r.kind] = (m[r.kind] ?? 0) + 1), m), {});
  const cursor = tree.cursor ?? 0;
  const lastEval = tree.evals[tree.evals.length - 1];

  return (
    <>
      <Panel
        title="Growing questions"
        sub="The model is nothing but a tree of Jev questions. A query is routed from the root — one typed choice per level, beam-searched — to a leaf whose own question picks the output: an answer, a label or an action. It starts as one fallback leaf and grows from its mistakes: code memoises targets and splits crowded leaves by the question with the most measured information; what code can't name becomes residue for a teacher."
      >
        <div className="stats">
          <Stat label="step" value={tree.step} />
          <Stat label="nodes" value={sz.nodes} />
          <Stat label="leaves" value={sz.leaves} />
          <Stat label="candidates" value={sz.candidates} />
          <Stat label="genome" value={tree.genome.length} />
          <Stat label="residue" value={tree.residue.length} />
          {lastEval ? <Stat label="held-out" value={`${Math.round(lastEval.acc * 100)}%`} /> : null}
        </div>
        <p className="sub mono small">
          tree {tree.name} · rev {tree.rev} · {version ?? 'unsaved'} · {note}
        </p>
        {busy ? (
          <div className="row">
            <span className="sub">{busy}…</span>
            {abort.current ? (
              <button className="ghost" onClick={() => abort.current?.abort()}>
                stop
              </button>
            ) : null}
          </div>
        ) : null}
        <ErrorLine error={error} />
      </Panel>

      <Panel title="Ask" sub="Any query. Mark the answer right or wrong and the tree learns from it — a live training example.">
        <div className="cmdbar">
          <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !busy && void ask()} aria-label="query" />
          <button className="primary" disabled={!!busy || !q.trim()} onClick={() => void ask()}>
            ask
          </button>
        </div>
        <div className="chips">
          {EXAMPLES.map((x) => (
            <button key={x} className="chip" onClick={() => setQ(x)}>
              {x}
            </button>
          ))}
        </div>
        <label className="w-toggle small">
          <input type="checkbox" checked={solve} onChange={(e) => setSolve(e.target.checked)} /> on escape, run the open-answer engine (experiment 01; ~150k–1.5M tokens)
        </label>
        {inf ? (
          <div className="summary" aria-live="polite">
            <p className="answer-label">
              {inf.out}
              {inf.escaped ? ` · escaped (${inf.why})` : ''}
            </p>
            <p className="answer-text">{inf.out === 'abstain' ? '—' : inf.said || '—'}</p>
            <Bar label="confidence" p={inf.p} />
            <ol className="phases small">
              {inf.path.map((h) => (
                <li key={h.node}>
                  {h.key} <span className="muted">{Math.round(h.p * 100)}%</span>
                </li>
              ))}
            </ol>
            {inf.alternatives.length ? (
              <div className="alts">
                {inf.alternatives.map((a) => (
                  <span key={a.said + a.at} className="tag">
                    {a.said} · {Math.round(a.p * 100)}%
                  </span>
                ))}
              </div>
            ) : null}
            <p className="sub">
              {inf.calls} round trips · {(inf.ms / 1000).toFixed(1)} s
            </p>
            <div className="row">
              {inf.out !== 'abstain' ? (
                <button disabled={!!busy} onClick={() => void teach(true)}>
                  ✓ right
                </button>
              ) : null}
              <input value={fix} onChange={(e) => setFix(e.target.value)} placeholder="the right answer (a | b for aliases; oos = out of scope)" style={{ flex: '1 1 12rem' }} />
              <select value={fixOut} onChange={(e) => setFixOut(e.target.value as OutType)} style={{ width: 'auto' }}>
                {OUT_TYPES.map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </select>
              <button disabled={!!busy || !fix.trim()} onClick={() => void teach(false)}>
                ✗ teach
              </button>
            </div>
          </div>
        ) : null}
      </Panel>

      <Panel title="Train" sub={stream ? `${stream.about} Prequential: each item is answered by the tree as it stands, scored, then learned from.` : 'loading the stream…'}>
        <p className="sub mono small">
          stream {cursor} / {stream?.train.length ?? '…'} · held-out {stream?.test.length ?? '…'}
        </p>
        <div className="row">
          <button className="primary" disabled={!!busy || !stream || cursor >= (stream?.train.length ?? 0)} onClick={() => void runTrain(60)}>
            train 60
          </button>
          <button disabled={!!busy || !stream || cursor >= (stream?.train.length ?? 0)} onClick={() => void runTrain(240)}>
            train 240
          </button>
          <button disabled={!!busy || !stream} onClick={() => void runEval(120)}>
            held-out eval (120)
          </button>
        </div>
        <p className="sub">
          Training without the open-answer fallback costs ~2–5k tokens an item (≈ $0.0002). Splits measure every genome question over a leaf’s memory in one fan-out.
        </p>
        <div className="grid2">
          <Spark label="prequential accuracy" points={curve.map((c) => ({ x: c.step, y: c.acc }))} fmt={(v) => `${Math.round(v * 100)}%`} max={1} />
          <Spark label="tokens / query" points={curve.map((c) => ({ x: c.step, y: c.tokens }))} fmt={(v) => Math.round(v).toLocaleString()} />
          <Spark label="nodes" points={curve.map((c) => ({ x: c.step, y: c.nodes }))} fmt={(v) => String(Math.round(v))} />
          <Spark label="escape rate" points={curve.map((c) => ({ x: c.step, y: c.escapes }))} fmt={(v) => `${Math.round(v * 100)}%`} max={1} />
        </div>
        {curve.length ? (
          <details>
            <summary>curve as a table</summary>
            <table className="rounds">
              <thead>
                <tr>
                  <th>step</th>
                  <th>acc</th>
                  <th>answer</th>
                  <th>label</th>
                  <th>tok/q</th>
                  <th>esc</th>
                  <th>nodes</th>
                  <th>cand</th>
                </tr>
              </thead>
              <tbody>
                {curve.map((c) => (
                  <tr key={c.step + c.at}>
                    <td>{c.step}</td>
                    <td>{Math.round(c.acc * 100)}%</td>
                    <td>{c.accBy.answer === undefined ? '' : `${Math.round(c.accBy.answer * 100)}%`}</td>
                    <td>{c.accBy.label === undefined ? '' : `${Math.round(c.accBy.label * 100)}%`}</td>
                    <td>{c.tokens.toLocaleString()}</td>
                    <td>{Math.round(c.escapes * 100)}%</td>
                    <td>{c.nodes}</td>
                    <td>{c.candidates}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        ) : null}
        {tree.evals.length ? (
          <table className="rounds">
            <thead>
              <tr>
                <th>held-out @ step</th>
                <th>acc</th>
                <th>by kind</th>
                <th>tok/q</th>
                <th>≈ $/1k</th>
                <th>nodes</th>
              </tr>
            </thead>
            <tbody>
              {tree.evals.map((e) => (
                <tr key={e.at}>
                  <td>{e.step}</td>
                  <td>{Math.round(e.acc * 100)}%</td>
                  <td className="small">
                    {Object.entries(e.accBy)
                      .map(([k, v]) => `${k} ${Math.round((v?.acc ?? 0) * 100)}% (${v?.n})`)
                      .join(' · ')}
                  </td>
                  <td>{e.tokensPerQ.toLocaleString()}</td>
                  <td>${(e.tokensPerQ * USD_PER_TOKEN * 1000).toFixed(3)}</td>
                  <td>{e.nodes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
        {steps.length ? (
          <ul className="items small">
            {steps.map((s) => (
              <li key={`${s.step}-${s.ex.q}`}>
                <span>{s.correct ? '✓' : '✗'}</span>
                <span className="item-name">{s.ex.q}</span>
                <span className="mono">
                  {s.inf.out === 'abstain' ? '—' : s.inf.said} {s.correct ? '' : `≠ ${s.ex.y[0]}`}
                </span>
                {s.did.map((x) => (
                  <span key={x} className="tag">
                    {x}
                  </span>
                ))}
              </li>
            ))}
          </ul>
        ) : null}
        {splits.filter(Boolean).length ? (
          <details open>
            <summary>splits</summary>
            <ul className="small">
              {splits.filter(Boolean).map((r, i) => (
                <li key={i}>
                  {r.node}: {r.ok ? `by ${r.chose} → ${r.children?.length} children` : `refused — ${r.reason}`}{' '}
                  <span className="muted">{r.gains.slice(0, 3).map((g) => `${g.id} ${g.gain}b×${g.decisive}`).join(' · ')}</span>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </Panel>

      <Panel title="The tree" sub="Origin tags say who grew each node: seed, code (kind, split) or teacher/owner.">
        <ul className="qt-tree">
          <NodeRow t={tree} id={tree.root} depth={0} sel={sel} onSel={setSel} />
        </ul>
        {sel ? <NodeDetail t={tree} id={sel} /> : null}
      </Panel>

      <Panel title="Teacher" sub="What code can't do — name a missing category, supply a vocabulary, write a better router — is left as residue. A teacher answers with typed ops: pasted here, or queued over MCP with @c15r/jev.qtree_teach (applied on the next load).">
        <div className="chips">
          {Object.entries(residueCounts).map(([k, v]) => (
            <span key={k} className="tag">
              {k} {v}
            </span>
          ))}
        </div>
        <div className="row">
          <button onClick={() => void navigator.clipboard.writeText(brief)}>copy teacher brief</button>
          <button disabled={!!busy} onClick={() => void load()}>
            reload + apply inbox
          </button>
        </div>
        <details>
          <summary>brief ({(brief.length / 1024).toFixed(0)} KB)</summary>
          <pre className="small">{brief.slice(0, 20000)}</pre>
        </details>
        <label className="field">
          <span>ops (JSON array)</span>
          <textarea rows={5} value={opsText} onChange={(e) => setOpsText(e.target.value)} placeholder='[{"op":"add_candidates","node":"n3","candidates":["paris","rome"]}]' />
        </label>
        <div className="row">
          <button className="primary" disabled={!!busy || !opsText.trim()} onClick={() => void applyPasted()}>
            apply ops
          </button>
          <button className="ghost" disabled={!!busy} onClick={() => void reset()}>
            reset to seed
          </button>
        </div>
        {opLog.length ? (
          <ul className="small mono">
            {opLog.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        ) : null}
        <details>
          <summary>edit history ({tree.edits.length})</summary>
          <ul className="small">
            {[...tree.edits].reverse().slice(0, 80).map((e, i) => (
              <li key={i}>
                <span className="muted">{e.at.slice(5, 16)}</span> <span className="tag">{e.by}</span> {e.what}
              </li>
            ))}
          </ul>
        </details>
      </Panel>
    </>
  );
}

