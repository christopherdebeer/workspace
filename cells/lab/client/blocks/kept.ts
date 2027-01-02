/**
 * What's kept on the device: a build, and the steps that made it, so `undo` still works after the page is opened again
 * (and brings back a build begun again). Your own build has one place, and each demo another: opening a demo, or changing
 * it, never touches your own.
 */
import { World, key, unkey, type Edit } from './world';

/** the most steps kept, and the most cells in them altogether (the latest first; the last step always) */
const STEPS = 200, CELLS = 20000;
const OLD = 'blocks:v1';
/** `who`: whose build it is (another page that builds the same way keeps its own) */
export const placeFor = (demo: string | null, who = 'blocks') => (demo ? `${who}:v2:demo:${demo}` : `${who}:v2`);

const flat = (ks: Iterable<number>) => { const out: number[] = []; for (const k of ks) out.push(...unkey(k)); return out; };
const keys = (v: unknown) => { const a = Array.isArray(v) ? (v as number[]) : [], out: number[] = []; for (let i = 0; i + 2 < a.length; i += 3) if ([a[i], a[i + 1], a[i + 2]].every(Number.isInteger) && a[i + 1] >= 0) out.push(key(a[i], a[i + 1], a[i + 2])); return out; };

export function pack(w: World): string {
  const steps: Array<[number[], number[]]> = [];
  let n = 0;
  for (let i = w.history.length - 1; i >= 0 && steps.length < STEPS; i--) {
    const e = w.history[i];
    n += e.add.length + e.del.length;
    if (n > CELLS && steps.length) break;
    steps.unshift([flat(e.add), flat(e.del)]);
  }
  return JSON.stringify({ cells: flat(w.cells), steps });
}
export function unpack(s: string): World | null {
  try {
    const o = JSON.parse(s) as { cells: number[]; steps: Array<[number[], number[]]> };
    if (!o || !Array.isArray(o.cells)) return null;
    const w = new World();
    for (const k of keys(o.cells)) w.cells.add(k);
    for (const [a, d] of Array.isArray(o.steps) ? o.steps : []) w.history.push({ add: keys(a), del: keys(d) } satisfies Edit);
    return w;
  } catch { return null; }
}
type Store = Pick<Storage, 'getItem' | 'setItem'>;
/** what's kept at a place, if anything (your own build, kept as it was before steps were: read too) */
export function load(store: Store, demo: string | null, who = 'blocks'): World | null {
  try {
    const s = store.getItem(placeFor(demo, who));
    if (s) return unpack(s);
    const old = demo || who !== 'blocks' ? null : store.getItem(OLD);
    return old ? World.decode(old) : null;
  } catch { return null; }
}
export function keepWorld(store: Store, demo: string | null, w: World, who = 'blocks') { try { store.setItem(placeFor(demo, who), pack(w)); } catch { /* not kept */ } }
