// jev · lab experiment 12 — establishing questions (client/lib/etree.ts).
import * as React from 'react';
import { decideMany, signIn, onTrace, JevError, USD_PER_TOKEN } from '../lib/jev';
import { generate, generate3, run, score, summarise, CONDITIONS, CONDITIONS3, VARIANTS, GROWN_CHECKS, GENOME, UNRES, CONFL, type Case, type Condition, type DomainName, type Verdict, type Deps } from '../lib/etree';
import { Panel, ErrorLine } from '../ui';

const { useMemo, useState } = React;

const deps: Deps = { decideMany: (items, label) => decideMany(items, label) };
const DOMAIN_NAMES: DomainName[] = ['rail', 'meeting', 'delivery'];
const LABEL: Record<Condition, string> = {
  direct: 'direct',
  guided: 'guided',
  'guided+': 'guided+',
  independent: 'independent',
  shared: 'shared',
  'shared+check': 'shared + check',
  grown: 'grown',
  'grown+set': 'grown + ref set',
};
const HINT: Record<Condition, string> = {
  direct: 'one choice over the values in evidence + unresolved + conflicting',
  guided: 'the same one call, with the decomposition written into its instructions',
  'guided+': 'guided, plus links, ambiguity and hedges written into the instructions',
  independent: 'per record: about the one asked? which modality? which value? — each alone; code composes',
  shared: 'establish which one is meant and what is sought, then ask every record under that interpretation',
  'shared+check': 'shared, then "which one is record rN about?" for each record the answer rests on, by contrast with the rest',
  'grown+set': 'the reference set (the teacher\u2019s question: which ones do the records tie the question to?), every member carried as a reading, then the entity check',
  grown: `shared, with the checks code chose from failures on rail + meetings: ${GROWN_CHECKS.map((g) => GENOME[g].describe).join(' · ')}`,
};
type Evidence = 'r2' | 'r2-indirect' | 'r3-L0' | 'r3-L1' | 'r3-L2';
const EVIDENCE: Record<Evidence, string> = {
  'r2': 'round 2 · names the thing',
  'r2-indirect': 'round 2 · names a person',
  'r3-L0': 'round 3 · names the thing',
  'r3-L1': 'round 3 · one link',
  'r3-L2': 'round 3 · two links',
};

type Results = Partial<Record<Condition, Verdict[]>>;

export default function ETree() {
  const [domain, setDomain] = useState<DomainName>('delivery');
  const [evidence, setEvidence] = useState<Evidence>('r3-L2');
  const [base, setBase] = useState(0);
  const [seed, setSeed] = useState(777001);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [res, setRes] = useState<{ cases: Case[]; out: Results; tokens: number } | null>(null);
  const [sample, setSample] = useState<{ n: number; rows: Array<{ cond: Condition; s: ReturnType<typeof summarise>; tokens: number }> } | null>(null);

  const r3 = evidence.startsWith('r3');
  const all = useMemo(
    () => (r3 ? generate3(seed, 30, [domain], [Number(evidence.slice(-1)) as 0 | 1 | 2]) : generate(seed, 30, [domain], { indirect: evidence === 'r2-indirect' })),
    [seed, domain, evidence, r3],
  );
  const baseIds = useMemo(() => [...new Set(all.map((c) => c.base))], [all]);
  const cases = all.filter((c) => c.base === baseIds[base]);
  const conds: Condition[] = r3 ? [...CONDITIONS3, 'grown', 'grown+set'] : CONDITIONS;

  async function go(target: Case[], conds: Condition[]) {
    if (!(await signIn())) throw new JevError('sign in to run experiments', 401);
    const out: Results = {};
    const per: Partial<Record<Condition, number>> = {};
    // The trace list is replaced on every update; count tokens of calls made since this run began.
    const since = Date.now();
    let tokens = 0;
    const off = onTrace((ts) => (tokens = ts.filter((t) => t.at >= since).reduce((s, t) => s + (t.tokens ?? 0), 0)));
    try {
      for (const c of conds) {
        const t0 = tokens;
        out[c] = await run(c, target, deps);
        per[c] = tokens - t0;
      }
    } finally {
      off();
    }
    return { out, tokens, per };
  }

  async function runOne() {
    setBusy(true);
    setError(null);
    setRes(null);
    try {
      const { out, tokens } = await go(cases, conds);
      setRes({ cases, out, tokens });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function runSample(nBases: number) {
    setBusy(true);
    setError(null);
    setSample(null);
    try {
      const pickBases = new Set(baseIds.slice(0, nBases));
      const target = all.filter((c) => pickBases.has(c.base));
      const { out, per } = await go(target, conds);
      setSample({ n: target.length, rows: conds.map((cond) => ({ cond, s: summarise(score(target, out[cond]!)), tokens: Math.round((per[cond] ?? 0) / target.length) })) });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const pct = (x: number | undefined) => (x === undefined ? '—' : `${Math.round(x * 100)}%`);
  const shown = (s: string) => (s === UNRES || s === CONFL ? <em>{s}</em> : s);

  return (
    <>
      <Panel
        title="Establishing questions"
        sub="An evidence question, answered several ways. Each base case comes in variants that change, remove, contradict, hedge or add a distractor to the evidence, or (with links) move or double the link — a good answer moves exactly when the evidence does, and says “unresolved” when the support is gone or two readings disagree."
      >
        <div className="row">
          <select value={domain} disabled={busy} onChange={(e) => setDomain(e.target.value as DomainName)} style={{ width: 'auto' }}>
            {DOMAIN_NAMES.map((d) => (
              <option key={d} value={d}>
                {d}
                {d === 'delivery' ? ' (held out)' : ''}
              </option>
            ))}
          </select>
          <select value={evidence} disabled={busy} onChange={(e) => setEvidence(e.target.value as Evidence)} style={{ width: 'auto' }}>
            {(Object.keys(EVIDENCE) as Evidence[]).map((k) => (
              <option key={k} value={k}>
                {EVIDENCE[k]}
              </option>
            ))}
          </select>
          <label className="small">
            case <input type="number" min={0} max={29} value={base} disabled={busy} onChange={(e) => setBase(Math.max(0, Math.min(29, Number(e.target.value))))} style={{ width: '4em' }} />
          </label>
          <label className="small">
            seed <input type="number" value={seed} disabled={busy} onChange={(e) => setSeed(Number(e.target.value))} style={{ width: '9em' }} />
          </label>
        </div>
        <p>
          <strong>{cases[0]?.question}</strong>
        </p>
        <table className="rounds small">
          <tbody>
            {cases
              .find((c) => c.variant === 'base')
              ?.records.map((r) => (
                <tr key={r.id}>
                  <td className="mono muted">{r.id}</td>
                  <td>{r.text}</td>
                </tr>
              ))}
          </tbody>
        </table>
        <p className="sub small">
          Variants: {cases.map((c) => `${c.variant} → ${c.gold}`).join(' · ')}
        </p>
        <div className="row">
          <button className="primary" disabled={busy} onClick={() => void runOne()}>
            {busy ? 'asking…' : `run all conditions on this case (${cases.length} variants)`}
          </button>
          <button className="ghost" disabled={busy} onClick={() => void runSample(5)}>
            run 5 cases ({cases.length * 5} variants)
          </button>
        </div>
        <ErrorLine error={error} />
      </Panel>

      {res ? (
        <Panel title="Verdicts" sub={`${res.tokens.toLocaleString()} tokens ≈ $${(res.tokens * USD_PER_TOKEN).toFixed(4)}`}>
          <div style={{ overflowX: 'auto' }}>
            <table className="rounds small">
              <thead>
                <tr>
                  <th>variant</th>
                  <th>gold</th>
                  {conds.map((c) => (
                    <th key={c} title={HINT[c]}>
                      {LABEL[c]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {res.cases.map((c, i) => (
                  <tr key={c.id}>
                    <td>{c.variant}</td>
                    <td>{shown(c.gold)}</td>
                    {conds.map((cond) => {
                      const v = res.out[cond]?.[i];
                      const ok = v?.said === c.gold;
                      return (
                        <td key={cond} title={[...(v?.established ?? []), v?.used?.length ? `used ${v.used.join(', ')}` : ''].filter(Boolean).join('\n')}>
                          {ok ? '✓' : '✗'} {v ? shown(v.said) : '—'} <span className="muted">{v ? Math.round(v.p * 100) : ''}</span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="sub small">Hover a verdict for what that condition established and which records it rested on.</p>
        </Panel>
      ) : null}

      {sample ? (
        <Panel title={`Sample · ${sample.n} variants`}>
          <table className="rounds small">
            <thead>
              <tr>
                <th>condition</th>
                <th>acc</th>
                {VARIANTS.filter((v) => all.some((c) => c.variant === v)).map((v) => (
                  <th key={v}>{v}</th>
                ))}
                <th title="cases where every variant is right">consistent</th>
                <th title="asserted a value when the support was removed">overclaim</th>
                <th>tokens/case</th>
              </tr>
            </thead>
            <tbody>
              {sample.rows.map(({ cond, s, tokens }) => (
                <tr key={cond}>
                  <td title={HINT[cond]}>{LABEL[cond]}</td>
                  <td>{pct(s.acc)}</td>
                  {VARIANTS.filter((v) => all.some((c) => c.variant === v)).map((v) => (
                    <td key={v}>{pct(s.byVariant[v])}</td>
                  ))}
                  <td>{pct(s.consistent)}</td>
                  <td>{pct(s.overclaim)}</td>
                  <td>{tokens}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      ) : null}
    </>
  );
}
