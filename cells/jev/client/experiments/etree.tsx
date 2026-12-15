// jev · lab experiment 12 — establishing questions (client/lib/etree.ts).
import * as React from 'react';
import { decideMany, signIn, onTrace, JevError, USD_PER_TOKEN } from '../lib/jev';
import { generate, run, score, summarise, CONDITIONS, VARIANTS, UNRES, CONFL, type Case, type Condition, type DomainName, type Verdict, type Deps } from '../lib/etree';
import { Panel, ErrorLine } from '../ui';

const { useMemo, useState } = React;

const deps: Deps = { decideMany: (items, label) => decideMany(items, label) };
const DOMAIN_NAMES: DomainName[] = ['rail', 'meeting', 'delivery'];
const LABEL: Record<Condition, string> = {
  direct: 'direct',
  guided: 'guided',
  independent: 'independent',
  shared: 'shared',
  'shared+check': 'shared + check',
};
const HINT: Record<Condition, string> = {
  direct: 'one choice over the values in evidence + unresolved + conflicting',
  guided: 'the same one call, with the decomposition written into its instructions',
  independent: 'per record: about the one asked? which modality? which value? — each alone; code composes',
  shared: 'establish which one is meant and what is sought, then ask every record under that interpretation',
  'shared+check': 'shared, then "which one is record rN about?" for each record the answer rests on, by contrast with the rest',
};

type Results = Partial<Record<Condition, Verdict[]>>;

export default function ETree() {
  const [domain, setDomain] = useState<DomainName>('delivery');
  const [indirect, setIndirect] = useState(true);
  const [base, setBase] = useState(0);
  const [seed, setSeed] = useState(20261215);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [res, setRes] = useState<{ cases: Case[]; out: Results; tokens: number } | null>(null);
  const [sample, setSample] = useState<{ n: number; rows: Array<{ cond: Condition; s: ReturnType<typeof summarise>; tokens: number }> } | null>(null);

  const all = useMemo(() => generate(seed, 30, [domain], { indirect }), [seed, domain, indirect]);
  const cases = all.filter((c) => c.base === `${domain}-${base}`);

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
      const { out, tokens } = await go(cases, CONDITIONS);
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
      const target = all.filter((c) => Number(c.base.split('-')[1]) < nBases);
      const { out, per } = await go(target, CONDITIONS);
      setSample({ n: target.length, rows: CONDITIONS.map((cond) => ({ cond, s: summarise(score(target, out[cond]!)), tokens: Math.round((per[cond] ?? 0) / target.length) })) });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const shown = (s: string) => (s === UNRES || s === CONFL ? <em>{s}</em> : s);

  return (
    <>
      <Panel
        title="Establishing questions"
        sub="An evidence question, answered five ways. Each base case comes in variants that change, remove, contradict or add a distractor to the evidence — a good answer moves exactly when the evidence does, and says “unresolved” when the support is gone."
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
          <label className="small">
            <input type="checkbox" checked={indirect} disabled={busy} onChange={(e) => setIndirect(e.target.checked)} /> indirect reference
          </label>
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
                  {CONDITIONS.map((c) => (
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
                    {CONDITIONS.map((cond) => {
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
                {VARIANTS.filter((v) => indirect || v !== 'relink').map((v) => (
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
                  {VARIANTS.filter((v) => indirect || v !== 'relink').map((v) => (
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
