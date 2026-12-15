/**
 * Mote: the dials. Every number in the tables that shape how the body and the hand feel (and how the world behaves
 * round it), as sliders on a page of their own (settings › tuning). A change applies at once, to the classical
 * solver; it is kept on this device and applied again next time, until it is reset. "Copy changes" puts what differs
 * from the defaults on the clipboard, to send back.
 *
 * The networks (NeDO, tinyNeDO) read only the hand, the crawl and the critters from these: the body's matter and the
 * physics are built into their weights.
 */
import { HAND } from './hand';
import { CRAWL, ROLL, PROBE } from './crawl';
import { PHYS } from './nedo';
import { FLOOR } from './solver';
import { MATTER } from './creature';
import { CRITTERS } from './critters';

type Table = Record<string, unknown>;
interface Group { id: string; title: string; note: string; table: Table; keys: string[]; live?: boolean }

/** what each dial is, in a few words (where the name doesn't say) */
const SAY: Record<string, string> = {
  'HAND.reach': 'how far round the touch the finger holds (m)', 'HAND.k': 'stiffness of the hold on the patch (N/m)', 'HAND.local': 'how far the patch may stretch from the body (m)',
  'HAND.broad': 'stiffness of the pull spread over the body (N/m)', 'HAND.width': 'how wide that pull is spread (body radii)', 'HAND.excess': 'the most the body is pulled after the finger (m)',
  'HAND.lead': 'damping lead: how much the finger matches the body’s speed (s)', 'HAND.slip': 'patch rolled away this far: take hold again (m)', 'HAND.drop': 'patch dropped this far: take hold again (body radii)',
  'HAND.far': 'finger this far from any skin: it slips off (m)', 'HAND.flick': 'slowest release that throws (m/s)', 'HAND.follow': 'the throw’s push lasts (s)', 'HAND.maxSpeed': 'fastest throw (m/s)', 'HAND.throw': 'how hard the throw pushes', 'HAND.still': 'finger still after this long (ms)',
  'MATTER.E': 'stiffness of the body (Pa)', 'MATTER.nu': 'how much it keeps its volume (Poisson’s ratio, < 0.5)', 'MATTER.rho': 'density (kg/m³)',
  'PHYS.gravity': 'gravity, lightened in water (m/s²)', 'PHYS.drag': 'the water’s drag (1/s)', 'PHYS.friction': 'friction on the floor (networks)', 'FLOOR.k': 'the floor’s stiffness', 'FLOOR.mu': 'friction on the floor (classical)', 'FLOOR.slip': 'friction’s give (m/s)',
  'ROLL.speed': 'the speed it rolls itself at (m/s)', 'ROLL.gain': 'lean for being too slow', 'ROLL.ki': 'how fast the lean finds the tipping point', 'ROLL.lean0': 'lean it starts with', 'ROLL.brake': 'most it leans back to brake',
  'ROLL.reach': 'most it leans forward (log strain)', 'ROLL.at': 'angle of the lean, up from the way it goes (rad)', 'ROLL.glueAhead': 'feet glued this far ahead of its middle (radii)', 'ROLL.letGoBehind': 'feet let go this far behind it (radii)',
  'ROLL.flat': 'how much it spreads itself while moving', 'ROLL.lost': 'nothing held ahead this long: turn (s)',
  'CRAWL.glueK': 'glue stiffness a point (N/m)', 'CRAWL.glueF': 'glue strength a point before it slips (N)', 'CRAWL.turn': 'how fast it turns to a new way (rad/s)', 'CRAWL.touch': 'touching within (m)',
  'PROBE.extend': 'how far a probe reaches (log strain)', 'PROBE.narrow': 'how narrow (body radii)', 'PROBE.lift': 'how lifted', 'PROBE.test': 'the tug that tests a grip', 'PROBE.rest': 'rests between probes (s)', 'PROBE.reach': 'a reach takes (s)', 'PROBE.hold': 'holds a grip for (s)',
};

export const GROUPS: Group[] = [
  { id: 'HAND', title: 'the hand', note: 'how the finger holds, rolls and throws it', table: HAND, keys: Object.keys(HAND) },
  { id: 'MATTER', title: 'the body', note: 'its matter (classical solver; takes effect at once)', table: MATTER as unknown as Table, keys: ['E', 'nu', 'rho'] },
  { id: 'PHYS', title: 'the water', note: 'gravity and drag', table: PHYS, keys: ['gravity', 'drag', 'friction'] },
  { id: 'FLOOR', title: 'the floor', note: 'its stiffness and friction (classical)', table: FLOOR, keys: ['k', 'mu', 'slip'] },
  { id: 'ROLL', title: 'rolling itself along', note: 'its own way of moving', table: ROLL, keys: Object.keys(ROLL).filter((k) => k !== 'radial') },
  { id: 'CRAWL', title: 'grip', note: 'the glue its feet stick with', table: CRAWL, keys: ['glueK', 'glueF', 'turn', 'touch'] },
  { id: 'PROBE', title: 'probing at rest', note: 'feeling about when it is still', table: PROBE, keys: Object.keys(PROBE) },
  { id: 'CRITTERS', title: 'the wild things, metabolism, growth', note: 'the ecology (some numbers apply as things are next made)', table: CRITTERS, keys: Object.keys(CRITTERS).filter((k) => !['gMin', 'gMax'].includes(k)) },
];

/** each dial: its group, its key, an index into an array, its default */
export interface Dial { g: Group; key: string; i: number; def: number; min: number; max: number; step: number }
const STORE = 'mote.tune';
const dials: Dial[] = [];
for (const g of GROUPS) for (const key of g.keys) {
  const v = g.table[key];
  const add = (def: number, i: number) => {
    const a = Math.abs(def), int = Number.isInteger(def) && a >= 1 && !/K$|^k$|^E$|rho/.test(key);
    const max = def === 0 ? 1 : def > 0 ? def * 4 : -def * 4, min = def < 0 ? def * 4 : 0;
    dials.push({ g, key, i, def, min, max, step: int ? 1 : (max - min) / 400 });
  };
  if (typeof v === 'number') add(v, -1);
  else if (Array.isArray(v) && v.every((x) => typeof x === 'number')) v.forEach((x, i) => add(x, i));
}
export const DIALS = dials;
const name = (d: Dial) => `${d.g.id}.${d.key}${d.i >= 0 ? `.${d.i}` : ''}`;
const get = (d: Dial) => (d.i >= 0 ? (d.g.table[d.key] as number[])[d.i] : (d.g.table[d.key] as number));
const set = (d: Dial, v: number) => { if (d.i >= 0) (d.g.table[d.key] as number[])[d.i] = v; else d.g.table[d.key] = v; };

function load(): Record<string, number> { try { return JSON.parse(localStorage.getItem(STORE) ?? '{}') || {}; } catch { return {}; } }
function save(o: Record<string, number>) { try { localStorage.setItem(STORE, JSON.stringify(o)); } catch { /* (no storage) */ } }

/** what was dialled last time, applied to the tables (call before anything is built from them) */
export function applyTune(): number {
  const o = load(); let k = 0;
  for (const d of dials) { const v = o[name(d)]; if (typeof v === 'number' && Number.isFinite(v)) { set(d, v); k++; } }
  return k;
}
/** the dials changed from their defaults */
export function changed(): Record<string, number> { const o: Record<string, number> = {}; for (const d of dials) if (get(d) !== d.def) o[name(d)] = +get(d).toPrecision(4); return o; }

/** the page of dials, in `root`; `onChange(groupId)` after each change (so what is built from a table can be built again) */
export function buildTunePanel(root: HTMLElement, onChange: (group: string) => void) {
  root.innerHTML = '';
  const head = document.createElement('div'); head.className = 'tune-head';
  const note = document.createElement('p'); note.className = 'tune-note';
  note.textContent = 'Changes apply at once and are kept on this device. The networks ignore the body, the water and the floor; the classical solver takes all of it.';
  const copy = document.createElement('button'); copy.textContent = 'copy changes';
  copy.onclick = async () => {
    const txt = JSON.stringify(changed(), null, 1);
    try { await navigator.clipboard.writeText(txt); copy.textContent = 'copied'; } catch { prompt('your changes', txt); }
    setTimeout(() => (copy.textContent = 'copy changes'), 1500);
  };
  const all = document.createElement('button'); all.textContent = 'reset all';
  all.onclick = () => { for (const d of dials) set(d, d.def); save({}); for (const g of GROUPS) onChange(g.id); buildTunePanel(root, onChange); };
  const tryIt = document.createElement('button'); tryIt.textContent = 'try it ›'; tryIt.id = 'tune-try';
  head.append(tryIt, copy, all); root.append(note, head);
  for (const g of GROUPS) {
    const sec = document.createElement('details'); sec.className = 'tune-group';
    const sum = document.createElement('summary'); sum.innerHTML = `<b>${g.title}</b> <i>${g.note}</i>`; sec.append(sum);
    const rst = document.createElement('button'); rst.className = 'tune-reset'; rst.textContent = 'reset these';
    const rows: (() => void)[] = [];
    for (const d of dials.filter((x) => x.g === g)) {
      const row = document.createElement('label'); row.className = 'tune-row';
      const t = document.createElement('span'); t.className = 'tune-name';
      t.innerHTML = `${d.key}${d.i >= 0 ? `[${d.i}]` : ''}${SAY[`${g.id}.${d.key}`] ? ` <i>${SAY[`${g.id}.${d.key}`]}</i>` : ''}`;
      const r = document.createElement('input'); r.type = 'range'; r.min = String(d.min); r.max = String(d.max); r.step = String(d.step);
      const n = document.createElement('input'); n.type = 'number'; n.step = 'any';
      const show = () => { const v = get(d); r.value = String(v); n.value = String(+v.toPrecision(4)); row.classList.toggle('moved', v !== d.def); };
      const put = (v: number) => {
        if (!Number.isFinite(v)) return;
        set(d, v); const o = load(); if (v === d.def) delete o[name(d)]; else o[name(d)] = v; save(o); show(); onChange(g.id);
      };
      r.oninput = () => put(Number(r.value)); n.onchange = () => put(Number(n.value));
      show(); rows.push(show);
      row.append(t, r, n); sec.append(row);
    }
    rst.onclick = () => { const o = load(); for (const d of dials.filter((x) => x.g === g)) { set(d, d.def); delete o[name(d)]; } save(o); rows.forEach((f) => f()); onChange(g.id); };
    sec.append(rst); root.append(sec);
  }
}
