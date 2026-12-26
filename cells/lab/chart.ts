import { esc } from './look';

/**
 * Charts written in markdown: a fenced block marked `chart` holds JSON, and is drawn here as HTML and SVG with no
 * library. The raw markdown keeps the numbers, and each chart has them as a table too.
 *
 *   {"type":"bars","title":"…","unit":"…","rows":[["name",0.104,0.134],…],"series":["bet 1","bet 2"],"mark":[0.1136,"pass mark"]}
 *   {"type":"lines","title":"…","x":"pass","y":"error","series":[{"name":"…","points":[[1,0.2],…],"dash":true,"slot":1},…],"mark":[…],"min":0}
 *
 * `slot` (1 to 4) fixes a colour, so one thing keeps its colour from chart to chart; `note` is a line under it. `min`
 * and `max` set the axis; bars always start at zero. In lines, `dots` marks every point, `names` writes words or numbers of
 * your own under the x axis (one for 0, one for 1, …), and a series' `aside` holds points drawn hollow, off its line.
 */
export interface Chart {
  type: 'bars' | 'lines'; title: string; note?: string; unit?: string;
  rows?: Array<[string, ...Array<number | null>]>; series?: Array<string | { name: string; points?: Array<[number, number]>; dash?: boolean; slot?: number; aside?: Array<[number, number]> }>;
  dots?: boolean; names?: string[]; x?: string; y?: string; min?: number; max?: number; mark?: [number, string];
}

/** round steps across a range, at most `most` of them */
function ticks(lo: number, hi: number, most = 5): number[] {
  const raw = (hi - lo) / most, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => s >= raw * 0.999)!;
  const out: number[] = [];
  for (let k = Math.ceil(lo / step - 1e-9); k * step <= hi + step * 1e-6; k++) out.push(Number((k * step).toPrecision(12)));
  return out;
}
const plain = (v: number) => String(Number(v.toPrecision(4)));

export function chart(json: string): string {
  let c: Chart;
  try { c = JSON.parse(json) as Chart; } catch (e) { return `<p class="chart-bad">chart: ${esc((e as Error).message)}</p>`; }
  const series = (c.series ?? ['']).map((s, i) => ({ slot: i + 1, ...(typeof s === 'string' ? { name: s } : s) }));
  const legend = series.length > 1 ? `<div class="key">${series.map((s) => `<span><i class="s${s.slot}${'dash' in s && s.dash ? ' dash' : ''}"></i>${esc(s.name)}</span>`).join('')}</div>` : '';
  const body = c.type === 'bars' ? bars(c, series) : lines(c, series as Line[]);
  return `<figure class="chart"><figcaption><b>${esc(c.title)}</b>${c.unit ? ` <span class="muted">${esc(c.unit)}</span>` : ''}</figcaption>${legend}${body}${c.note ? `<p class="muted note">${esc(c.note)}</p>` : ''}</figure>`;
}

// (a bar's value is written at its end, so bars need no table)
function bars(c: Chart, series: Array<{ name: string; slot: number }>): string {
  const rows = c.rows ?? [], vals = rows.flatMap((r) => r.slice(1).filter((v): v is number => typeof v === 'number'));
  const top = (c.max ?? Math.max(...vals, c.mark?.[0] ?? 0)) || 1, at = (v: number) => `${((v / top) * 100).toFixed(2)}%`;
  // (every value to the same number of places)
  const dp = Math.min(4, Math.max(...vals.map((v) => (String(v).split('.')[1] ?? '').length))), fix = (v: number) => v.toFixed(dp);
  const line = c.mark ? `<u class="mark" style="left:${at(c.mark[0])}"></u>` : '';
  return `<div class="bars">${rows.map(([name, ...v]) => `<div class="row"><span class="name">${esc(name)}</span><div class="track">${line}${v.map((x, i) => (x === null ? '' : `<div class="bar1" title="${esc(`${name}${series[i]?.name ? `, ${series[i].name}` : ''}: ${fix(x)}`)}"><i class="s${series[i]?.slot ?? 1}" style="width:${at(x)}"></i><em>${fix(x)}</em></div>`)).join('')}</div></div>`).join('')}</div>${c.mark ? `<p class="muted note"><u class="mark"></u> ${esc(c.mark[1])}: ${plain(c.mark[0])}</p>` : ''}`;
}

type Line = { name: string; slot: number; points: Array<[number, number]>; dash?: boolean; aside?: Array<[number, number]> };
function lines(c: Chart, series: Line[]): string {
  const W = 400, H = 240, L = 40, R = 10, T = 10, B = 34;
  const all = (s: Line) => [...s.points, ...(s.aside ?? [])], xs = series.flatMap((s) => all(s).map((p) => p[0])), ys = [...series.flatMap((s) => all(s).map((p) => p[1])), ...(c.mark ? [c.mark[0]] : [])];
  const x0 = Math.min(...xs), x1 = Math.max(...xs), pad = (Math.max(...ys) - Math.min(...ys)) * 0.06 || 1;
  const y0 = c.min ?? Math.min(...ys) - pad, y1 = c.max ?? Math.max(...ys) + pad;
  const X = (v: number) => L + ((v - x0) / (x1 - x0 || 1)) * (W - L - R), Y = (v: number) => H - B - ((v - y0) / (y1 - y0)) * (H - T - B), n = (v: number) => v.toFixed(1);
  const grid = ticks(y0, y1).map((v) => `<line class="grid" x1="${L}" x2="${W - R}" y1="${n(Y(v))}" y2="${n(Y(v))}"/><text x="${L - 5}" y="${n(Y(v) + 3.5)}" text-anchor="end">${plain(v)}</text>`).join('');
  const foot = (c.names ? c.names.map((_, i) => i) : ticks(x0, x1, 6)).map((v) => `<text x="${n(X(v))}" y="${H - B + 14}" text-anchor="middle">${c.names ? esc(c.names[v]) : plain(v)}</text>`).join('');
  const mark = c.mark ? `<line class="mark" x1="${L}" x2="${W - R}" y1="${n(Y(c.mark[0]))}" y2="${n(Y(c.mark[0]))}"/><text x="${W - R}" y="${n(Y(c.mark[0]) - 4)}" text-anchor="end">${esc(c.mark[1])} ${plain(c.mark[0])}</text>` : '';
  const paths = series.map((s) => `<path class="s${s.slot}${s.dash ? ' dash' : ''}" d="M${s.points.map((p) => `${n(X(p[0]))} ${n(Y(p[1]))}`).join('L')}"/>${(c.dots ? s.points : []).map((p) => `<circle class="s${s.slot}" cx="${n(X(p[0]))}" cy="${n(Y(p[1]))}" r="3"/>`).join('')}${(s.aside ?? []).map((p) => `<circle class="s${s.slot} aside" cx="${n(X(p[0]))}" cy="${n(Y(p[1]))}" r="3.5"/>`).join('')}`).join('');
  const every = [...new Set(xs)].sort((a, b) => a - b), name = (x: number) => c.names?.[x] ?? plain(x), val = (s: Line, x: number) => all(s).find((p) => p[0] === x)?.[1];
  const data = JSON.stringify({ x: every.map((x) => [name(x), Number(n(X(x)))]), s: series.map((s) => [s.name, every.map((x) => { const v = val(s, x); return v === undefined ? null : [plain(v), Number(n(Y(v)))]; })]), l: c.x ?? '' });
  return `<div class="plot" data-c="${esc(data)}"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(c.title)}"><title>${esc(c.title)}</title>${grid}${foot}<text x="${(L + W - R) / 2}" y="${H - 4}" text-anchor="middle">${esc(c.x ?? '')}</text>${mark}${paths}<g class="hover"></g></svg><output class="tip" hidden></output></div>${c.y ? `<p class="muted note">Up: ${esc(c.y)}.</p>` : ''}
<details><summary>numbers</summary><table><thead><tr><th>${esc(c.x ?? 'x')}</th>${series.map((s) => `<th>${esc(s.name)}</th>`).join('')}</tr></thead><tbody>${every.map((x) => `<tr><td>${esc(name(x))}</td>${series.map((s) => { const v = val(s, x); return `<td>${v === undefined ? '' : plain(v)}</td>`; }).join('')}</tr>`).join('')}</tbody></table></details>`;
}

/** what a page with charts needs: their style (on look.ts's), and the reading under a pointer */
export const CHART_CSS = `
  :root { --s1: #257de0; --s2: #f47230; --s3: #00b894; --s4: #f2a600; }
  @media (prefers-color-scheme: dark) { :root { --s1: #338ced; --s2: #e76624; --s3: #00a888; --s4: #d28e05; } }
  .chart { margin: 18px 0; border: 1px solid var(--rule); padding: 10px 12px; max-width: 620px; }
  .chart figcaption { line-height: 1.4; } .chart .note { font-size: 11px; margin: 6px 0 0; } .chart-bad { color: #c0392b; }
  .key { display: flex; flex-wrap: wrap; gap: 2px 16px; margin: 6px 0; font-size: 11px; } .key i { display: inline-block; width: 14px; height: 0; border-top: 3px solid; vertical-align: middle; margin-right: 6px; } .key i.dash { border-top-style: dashed; }
  .key .s1 { border-color: var(--s1); } .key .s2 { border-color: var(--s2); } .key .s3 { border-color: var(--s3); } .key .s4 { border-color: var(--s4); }
  .bars { margin-top: 8px; } .bars .row { display: grid; grid-template-columns: minmax(84px, 34%) 1fr; gap: 0 10px; align-items: center; padding: 4px 0; font-size: 12px; line-height: 1.3; }
  .track { position: relative; margin-right: 46px; } .bar1 { display: flex; align-items: center; height: 14px; margin: 2px 0; } .bar1 i { display: block; height: 12px; min-width: 1px; flex: none; border-radius: 0 3px 3px 0; } .bar1 em { font-style: normal; font-size: 11px; margin-left: 5px; background: var(--paper); position: relative; }
  .bar1 .s1 { background: var(--s1); } .bar1 .s2 { background: var(--s2); } .bar1 .s3 { background: var(--s3); } .bar1 .s4 { background: var(--s4); }
  .track .mark { position: absolute; top: -4px; bottom: -4px; border-left: 1px dashed var(--ink); } .note .mark { display: inline-block; height: 11px; border-left: 1px dashed var(--ink); vertical-align: middle; margin-right: 5px; }
  .plot { position: relative; touch-action: pan-y; } .plot svg { width: 100%; height: auto; display: block; overflow: visible; } .plot text { font: 10.5px ui-monospace, Menlo, monospace; fill: var(--soft); }
  .plot .grid { stroke: var(--faint); } .plot line.mark { stroke: var(--ink); stroke-dasharray: 3 3; } .plot path { fill: none; stroke-width: 2; stroke-linejoin: round; } .plot path.dash { stroke-dasharray: 5 4; }
  .plot path.s1 { stroke: var(--s1); } .plot path.s2 { stroke: var(--s2); } .plot path.s3 { stroke: var(--s3); } .plot path.s4 { stroke: var(--s4); }
  .plot circle.s1 { fill: var(--s1); } .plot circle.s2 { fill: var(--s2); } .plot circle.s3 { fill: var(--s3); } .plot circle.s4 { fill: var(--s4); } .plot circle.aside { fill: var(--paper); stroke-width: 1.8; }
  .plot circle.aside.s1 { stroke: var(--s1); } .plot circle.aside.s2 { stroke: var(--s2); } .plot circle.aside.s3 { stroke: var(--s3); } .plot circle.aside.s4 { stroke: var(--s4); }
  .hover line { stroke: var(--soft); } .hover circle { fill: var(--ink); stroke: var(--paper); stroke-width: 2; }
  .tip { position: absolute; top: 0; background: var(--paper); border: 1px solid var(--rule); font-size: 11px; line-height: 1.45; padding: 4px 8px; pointer-events: none; white-space: pre; } .tip[hidden] { display: none; }
  .chart details { margin-top: 6px; font-size: 11px; } .chart summary { cursor: pointer; color: var(--soft); } .chart details table { max-height: 260px; overflow: auto; }
`;
export const CHART_JS = `for (const p of document.querySelectorAll('.plot')) {
  const c = JSON.parse(p.dataset.c), svg = p.querySelector('svg'), g = p.querySelector('.hover'), tip = p.querySelector('.tip');
  const show = (e) => {
    const b = svg.getBoundingClientRect(), u = (e.clientX - b.left) / b.width * 400;
    let i = 0; c.x.forEach((q, k) => { if (Math.abs(q[1] - u) < Math.abs(c.x[i][1] - u)) i = k; });
    const x = c.x[i][1], on = c.s.filter((s) => s[1][i]);
    g.innerHTML = '<line x1="' + x + '" x2="' + x + '" y1="10" y2="206"/>' + on.map((s) => '<circle cx="' + x + '" cy="' + s[1][i][1] + '" r="4"/>').join('');
    tip.textContent = [c.l + ' ' + c.x[i][0], ...on.map((s) => s[1][i][0] + '  ' + s[0])].join('\\n'); tip.hidden = false;
    tip.style.left = x > 200 ? 'auto' : x / 4 + 3 + '%'; tip.style.right = x > 200 ? 100 - x / 4 + 3 + '%' : 'auto';
  };
  p.addEventListener('pointermove', show); p.addEventListener('pointerdown', show);
  p.addEventListener('pointerleave', () => { g.innerHTML = ''; tip.hidden = true; });
}`;
