/**
 * @c15r/docket surface — mobile-first. Three panes:
 *   Calculator — runs shared/econ in the browser (no sign-in, no network).
 *   Lab        — the programme (hypotheses, experiments, products) via the
 *                kernel session calling @c15r/docket.* tools.
 *   Desk       — supplier and platform-account mail, triaged (lib/desk).
 */
import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { ensureAuth, read, act, moduleAlive } from 'https://parc.land/@c15r/kernel/app.js';
import { unitEconomics, ECON_DEFAULTS, type EconInput, type EconResult } from '../shared/econ';

moduleAlive();
const CELL = '@c15r/docket';
const { useState, useMemo, useEffect, useCallback } = React;

/* ── primitives ─────────────────────────────────────────────────────── */
const C = {
  // Docket: unbleached paper + kraft rules, slate-navy ink, safety orange for status only.
  bg: '#F4F1EA', card: '#FBFAF6', ink: '#1C2632', mute: '#5E6570', line: '#D9CDBB', kraft: '#C8B298',
  good: '#2F6B4F', warn: '#E85D34', bad: '#B3261E', accent: '#1C2632',
};
const MONO = "'JetBrains Mono', 'IBM Plex Mono', ui-monospace, monospace";
const card: React.CSSProperties = { background: C.card, border: `1px solid ${C.line}`, borderRadius: 4, padding: 14, marginBottom: 12 };

function Card({ title, children, right }: { title?: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <section style={card}>
      {title && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8 }}>
          <h2 style={{ margin: 0, fontSize: 15 }}>{title}</h2>
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

function Field({ label, value, onChange, step = 0.01, suffix }: {
  label: string; value: number; onChange: (v: number) => void; step?: number; suffix?: string;
}) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: C.mute }}>
      <span>{label}{suffix ? ` (${suffix})` : ''}</span>
      <input
        type="number" inputMode="decimal" step={step} value={Number.isFinite(value) ? value : ''}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        style={{ fontSize: 16, padding: '8px 10px', border: `1px solid ${C.line}`, borderRadius: 8, color: C.ink, background: '#fffdf8', width: '100%', boxSizing: 'border-box' }}
      />
    </label>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'good' | 'warn' | 'bad' }) {
  const color = tone === 'good' ? C.good : tone === 'warn' ? C.warn : tone === 'bad' ? C.bad : C.ink;
  return (
    <div style={{ flex: '1 1 45%', minWidth: 120 }}>
      <div style={{ fontSize: 11, color: C.mute, textTransform: 'uppercase', letterSpacing: '.04em' }}>{label}</div>
      <div style={{ fontSize: 20, fontWeight: 600, color, fontFamily: MONO }}>{value}</div>
    </div>
  );
}

const Pill = ({ text, tone }: { text: string; tone?: string }) => (
  <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 999, background: tone ?? '#efeadf', color: C.ink, whiteSpace: 'nowrap' }}>{text}</span>
);

const money = (v: number | null | undefined) => (typeof v === 'number' && Number.isFinite(v) ? v.toFixed(2) : '—');
const pct = (v: number | null | undefined, dp = 1) => (typeof v === 'number' && Number.isFinite(v) ? `${(v * 100).toFixed(dp)}%` : '—');

/* ── calculator ─────────────────────────────────────────────────────── */
const PCT_FIELDS = new Set(['dutyRate', 'vatRate', 'paymentPct', 'refundRate', 'chargebackRate', 'cvr']);
const INITIAL: Required<Pick<EconInput, 'price' | 'productCost' | 'cpc' | 'cvr'>> & EconInput = {
  price: 35, productCost: 8, shippingCost: 4, dutyRate: 0.1, ...ECON_DEFAULTS, cpc: 1.2, cvr: 0.015,
};

function Calculator() {
  const [inp, setInp] = useState<EconInput>(() => {
    try {
      return { ...INITIAL, ...JSON.parse(localStorage.getItem('docket.calc') ?? '{}') };
    } catch {
      return INITIAL;
    }
  });
  useEffect(() => localStorage.setItem('docket.calc', JSON.stringify(inp)), [inp]);
  const set = (k: keyof EconInput) => (v: number) => setInp((s) => ({ ...s, [k]: PCT_FIELDS.has(k) ? v / 100 : v }));
  const val = (k: keyof EconInput) => {
    const v = inp[k] as number | undefined;
    return typeof v === 'number' ? (PCT_FIELDS.has(k) ? Math.round(v * 10000) / 100 : v) : NaN;
  };
  const r: EconResult | null = useMemo(() => {
    try {
      return unitEconomics(inp);
    } catch {
      return null;
    }
  }, [inp]);
  const a = r?.acquisition;
  const verdictTone = r?.verdict === 'viable' ? 'good' : r?.verdict === 'marginal' ? 'warn' : 'bad';

  return (
    <>
      <Card title="The inequality" right={r && <Pill text={r.verdict} tone={verdictTone === 'good' ? '#d7efe2' : verdictTone === 'warn' ? '#f6e7c8' : '#f5d6d3'} />}>
        <p style={{ margin: '0 0 10px', fontSize: 13, color: C.mute }}>Cost per order (CPC ÷ CVR) must stay below the contribution per order.</p>
        {r ? (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <Stat label="Contribution / order" value={money(r.contribution)} tone={r.contribution > 0 ? undefined : 'bad'} />
            <Stat label="Cost per order" value={money(a?.cpa)} tone={a ? (a.cpa < r.contribution ? 'good' : 'bad') : undefined} />
            <Stat label="Profit / order" value={money(a?.profitPerOrder)} tone={verdictTone} />
            <Stat label="Break-even ROAS" value={Number.isFinite(r.breakEvenROAS) ? `${r.breakEvenROAS}×` : '∞'} />
            <Stat label="Max CPC at this CVR" value={money(a?.maxCPC)} />
            <Stat label="Min CVR at this CPC" value={pct(a?.minCVR, 2)} />
          </div>
        ) : <p>Enter a price and product cost.</p>}
        {r?.notes.map((n) => <p key={n} style={{ fontSize: 12, color: C.warn, margin: '8px 0 0' }}>{n}</p>)}
      </Card>

      <Card title="Product">
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <Field label="Price" value={val('price')} onChange={set('price')} step={1} />
          <Field label="Product cost" value={val('productCost')} onChange={set('productCost')} step={0.5} />
          <Field label="Shipping" value={val('shippingCost')} onChange={set('shippingCost')} step={0.5} />
          <Field label="Duty" suffix="% of cost" value={val('dutyRate')} onChange={set('dutyRate')} step={1} />
          <Field label="Other / order" value={val('otherPerOrder')} onChange={set('otherPerOrder')} step={0.25} />
          <Field label="VAT in price" suffix="%" value={val('vatRate')} onChange={set('vatRate')} step={1} />
        </div>
      </Card>

      <Card title="Traffic">
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <Field label="CPC" value={val('cpc')} onChange={set('cpc')} step={0.05} />
          <Field label="CVR click→order" suffix="%" value={val('cvr')} onChange={set('cvr')} step={0.1} />
        </div>
        <p style={{ fontSize: 11, color: C.mute, margin: '8px 0 0' }}>2025–26 benchmarks (vendor figures, rough): Meta e-commerce CPC about 0.9–1.4, CTR 1–1.7%, click→purchase about 1.5%. TikTok CPC about 1.0.</p>
      </Card>

      <Card title="Leakage">
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <Field label="Payment" suffix="%" value={val('paymentPct')} onChange={set('paymentPct')} step={0.1} />
          <Field label="Payment fixed" value={val('paymentFixed')} onChange={set('paymentFixed')} step={0.05} />
          <Field label="Refunds" suffix="%" value={val('refundRate')} onChange={set('refundRate')} step={1} />
          <Field label="Chargebacks" suffix="%" value={val('chargebackRate')} onChange={set('chargebackRate')} step={0.1} />
        </div>
        {r && (
          <p style={{ fontSize: 12, color: C.mute, margin: '10px 0 0' }}>
            Per order: net revenue {money(r.netRevenue)} − landed cost {money(r.landedCost)} − fees {money(r.paymentFees)} (refund loss {money(r.refundLoss)}, chargebacks {money(r.chargebackLoss)} already taken out of revenue).
          </p>
        )}
      </Card>
      <button onClick={() => setInp(INITIAL)} style={{ ...btn, background: 'transparent', color: C.mute }}>Reset</button>
    </>
  );
}

const btn: React.CSSProperties = { fontSize: 14, padding: '10px 14px', borderRadius: 10, border: `1px solid ${C.line}`, background: C.accent, color: '#fff', cursor: 'pointer' };

/* ── lab ────────────────────────────────────────────────────────────── */
interface Overview {
  hypotheses: Array<{ id: string; title: string; status: string; verdictNote?: string }>;
  products: { count: number; byStatus: Record<string, number> };
  experiments: Array<{ id: string; title: string; level: string; status: string; hypothesis?: string; decision?: string; spend?: number; budgetCap?: number }>;
}
interface ProductRow { id: string; name: string; status: string; price: number; contribution: number; margin: number; maxCPCAtAssumedCvr: number }

const STATUS_TONE: Record<string, string> = {
  supported: '#d7efe2', refuted: '#f5d6d3', testing: '#dfe7f5', inconclusive: '#f6e7c8',
  scale: '#d7efe2', kill: '#f5d6d3', continue: '#dfe7f5', 'stop-budget': '#f6e7c8',
  running: '#dfe7f5', done: '#d7efe2', killed: '#f5d6d3',
};

function Lab() {
  const [state, setState] = useState<'idle' | 'auth' | 'loading' | 'ready' | 'error'>('idle');
  const [err, setErr] = useState('');
  const [ov, setOv] = useState<Overview | null>(null);
  const [products, setProducts] = useState<ProductRow[]>([]);

  const load = useCallback(async () => {
    setState('loading');
    try {
      const [o, p] = await Promise.all([
        read<Overview>(`${CELL}.overview`, {}),
        read<{ products: ProductRow[] }>(`${CELL}.list_products`, {}),
      ]);
      setOv(o);
      setProducts(p.products ?? []);
      setState('ready');
    } catch (e) {
      setErr((e as Error).message);
      setState('error');
    }
  }, []);

  const signIn = async () => {
    setState('auth');
    try {
      await ensureAuth();
      await load();
    } catch (e) {
      setErr((e as Error).message);
      setState('error');
    }
  };

  const seed = async () => {
    await act(`${CELL}.seed`, {});
    setTimeout(load, 1500);
  };

  if (state === 'idle' || state === 'auth') {
    return (
      <Card title="Lab">
        <p style={{ fontSize: 13, color: C.mute }}>Hypotheses, experiments and products live in your workspace. Sign in to see them.</p>
        <button style={btn} onClick={signIn} disabled={state === 'auth'}>{state === 'auth' ? 'Signing in…' : 'Sign in'}</button>
      </Card>
    );
  }
  if (state === 'loading' && !ov) return <p style={{ color: C.mute }}>Loading…</p>;
  if (state === 'error') return <Card title="Couldn't load"><p style={{ fontSize: 13 }}>{err}</p><button style={btn} onClick={load}>Retry</button></Card>;
  if (!ov) return null;

  return (
    <>
      <Card title={`Hypotheses (${ov.hypotheses.length})`} right={<button style={{ ...btn, padding: '4px 10px', fontSize: 12 }} onClick={load}>Refresh</button>}>
        {ov.hypotheses.length === 0 && (
          <>
            <p style={{ fontSize: 13, color: C.mute }}>No hypotheses yet.</p>
            <button style={btn} onClick={seed}>Seed opening programme</button>
          </>
        )}
        {ov.hypotheses.map((h) => (
          <div key={h.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '8px 0', borderTop: `1px solid ${C.line}` }}>
            <div>
              <div style={{ fontSize: 14 }}>{h.title}</div>
              <div style={{ fontSize: 11, color: C.mute }}>{h.id}{h.verdictNote ? ` · ${h.verdictNote}` : ''}</div>
            </div>
            <Pill text={h.status} tone={STATUS_TONE[h.status]} />
          </div>
        ))}
      </Card>

      <Card title={`Experiments (${ov.experiments.length})`}>
        {ov.experiments.length === 0 && <p style={{ fontSize: 13, color: C.mute }}>None yet. Ask Claude to plan one: <code>@c15r/docket.create_experiment</code>.</p>}
        {ov.experiments.map((e) => (
          <div key={e.id} style={{ padding: '8px 0', borderTop: `1px solid ${C.line}` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <div style={{ fontSize: 14 }}>{e.title}</div>
              <div style={{ display: 'flex', gap: 4 }}>
                <Pill text={e.level} />
                <Pill text={e.decision ?? e.status} tone={STATUS_TONE[e.decision ?? e.status]} />
              </div>
            </div>
            <div style={{ fontSize: 11, color: C.mute }}>
              {e.hypothesis ?? 'no hypothesis'} · spend {money(e.spend ?? 0)}{e.budgetCap ? ` / ${e.budgetCap}` : ''}
            </div>
          </div>
        ))}
      </Card>

      <Card title={`Products (${products.length})`} right={<span style={{ fontSize: 11, color: C.mute }}>max CPC at 1.5% CVR</span>}>
        {products.length === 0 && <p style={{ fontSize: 13, color: C.mute }}>No candidates yet.</p>}
        {products.map((p) => (
          <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderTop: `1px solid ${C.line}` }}>
            <div>
              <div style={{ fontSize: 14 }}>{p.name}</div>
              <div style={{ fontSize: 11, color: C.mute }}>price {money(p.price)} · contribution {money(p.contribution)} ({pct(p.margin, 0)}) · {p.status}</div>
            </div>
            <div style={{ fontWeight: 600, color: p.maxCPCAtAssumedCvr >= 1 ? C.good : p.maxCPCAtAssumedCvr >= 0.5 ? C.warn : C.bad }}>{money(p.maxCPCAtAssumedCvr)}</div>
          </div>
        ))}
      </Card>
    </>
  );
}


/* ── desk: supplier + platform mail ─────────────────────────────────── */
type DeskView = {
  open: Array<{ id: string; at: string; purpose: string; category: string; severity: string; subject: string; platform?: string; supplierId?: string; accountId?: string; proposedAction?: string }>;
  openCount: number;
  attention: Array<{ kind: string; id: string; name: string }>;
  suppliers: number; accounts: number;
};
const SEV_TONE: Record<string, 'good' | 'warn' | 'bad' | undefined> = { critical: 'bad', high: 'warn' };

function Desk() {
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [err, setErr] = useState('');
  const [d, setD] = useState<DeskView | null>(null);
  const load = useCallback(async () => {
    setState('loading');
    try {
      await ensureAuth();
      setD(await read<DeskView>(`${CELL}.desk`, {}));
      setState('ready');
    } catch (e) {
      setErr((e as Error).message);
      setState('error');
    }
  }, []);
  const mark = async (id: string, status: 'ack' | 'resolved') => {
    await act(`${CELL}.set_event_status`, { id, status });
    setD((x) => (x ? { ...x, open: x.open.filter((e) => e.id !== id), openCount: x.openCount - 1 } : x));
  };

  if (state === 'idle') {
    return (
      <Card title="Desk">
        <p style={{ fontSize: 13, color: C.mute }}>Supplier and platform-account mail, triaged. Sign in to see it.</p>
        <button style={btn} onClick={load}>Sign in</button>
      </Card>
    );
  }
  if (state === 'loading' && !d) return <p style={{ color: C.mute }}>Loading…</p>;
  if (state === 'error') return <Card title="Couldn't load"><p style={{ fontSize: 13 }}>{err}</p><button style={btn} onClick={load}>Retry</button></Card>;
  if (!d) return null;
  return (
    <>
      {d.attention.length > 0 && (
        <Card title="Needs attention">
          {d.attention.map((a) => (
            <div key={a.kind + a.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderTop: `1px solid ${C.line}` }}>
              <span style={{ fontSize: 14 }}>{a.name}</span><Pill text={a.kind} tone="warn" />
            </div>
          ))}
        </Card>
      )}
      <Card title={`Open (${d.openCount})`} right={<button style={{ ...btn, padding: '4px 10px', fontSize: 12 }} onClick={load}>Refresh</button>}>
        {d.open.length === 0 && <p style={{ fontSize: 13, color: C.mute }}>Nothing open. {d.suppliers} suppliers · {d.accounts} accounts.</p>}
        {d.open.map((e) => (
          <div key={e.id} style={{ padding: '8px 0', borderTop: `1px solid ${C.line}` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <div style={{ fontSize: 14 }}>{e.subject || '(no subject)'}</div>
              <Pill text={e.severity} tone={SEV_TONE[e.severity]} />
            </div>
            <div style={{ fontSize: 11, color: C.mute, fontFamily: MONO }}>
              {e.at.slice(0, 16).replace('T', ' ')} · {e.category} · {e.supplierId ?? e.accountId ?? e.platform ?? e.purpose}
            </div>
            {e.proposedAction && <div style={{ fontSize: 12, marginTop: 4 }}>{e.proposedAction}</div>}
            <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
              <button style={{ ...btn, padding: '4px 10px', fontSize: 12 }} onClick={() => mark(e.id, 'ack')}>Acknowledge</button>
              <button style={{ ...btn, padding: '4px 10px', fontSize: 12 }} onClick={() => mark(e.id, 'resolved')}>Resolved</button>
            </div>
          </div>
        ))}
      </Card>
    </>
  );
}

/* ── shell ──────────────────────────────────────────────────────────── */
function App() {
  type Tab = 'calc' | 'lab' | 'desk';
  const [tab, setTab] = useState<Tab>(() => (location.hash === '#lab' ? 'lab' : location.hash === '#desk' ? 'desk' : 'calc'));
  useEffect(() => {
    location.hash = tab === 'calc' ? '' : tab;
  }, [tab]);
  const tabBtn = (id: Tab, label: string) => (
    <button
      onClick={() => setTab(id)}
      style={{ flex: 1, padding: 12, fontSize: 14, border: 'none', background: 'none', cursor: 'pointer',
        borderBottom: `2px solid ${tab === id ? C.accent : 'transparent'}`, color: tab === id ? C.accent : C.mute, fontWeight: tab === id ? 600 : 400 }}
    >{label}</button>
  );
  return (
    <div style={{ minHeight: '100vh', background: C.bg, color: C.ink, font: "15px/1.45 'Helvetica Neue', Inter, system-ui, -apple-system, sans-serif" }}>
      <header style={{ position: 'sticky', top: 0, background: C.bg, borderBottom: `1px solid ${C.line}`, zIndex: 2 }}>
        <div style={{ maxWidth: 640, margin: '0 auto', padding: '12px 16px 0' }}>
          <h1 style={{ margin: 0, fontSize: 18, letterSpacing: '.06em', textTransform: 'uppercase' }}>Docket</h1>
          <div style={{ fontSize: 11, color: C.mute, fontFamily: MONO }}>COST PER ORDER &lt; CONTRIBUTION PER ORDER</div>
        </div>
        <nav style={{ display: 'flex', maxWidth: 640, margin: '0 auto' }}>{tabBtn('calc', 'Calculator')}{tabBtn('lab', 'Lab')}{tabBtn('desk', 'Desk')}</nav>
      </header>
      <main style={{ maxWidth: 640, margin: '0 auto', padding: 16 }}>{tab === 'calc' ? <Calculator /> : tab === 'lab' ? <Lab /> : <Desk />}</main>
    </div>
  );
}

createRoot(document.getElementById('app') as HTMLElement).render(<App />);
