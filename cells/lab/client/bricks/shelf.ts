/**
 * The builds that are kept, in this browser: a list of what there is (`bricks:v2`), and each build, and a little picture of
 * it, under its own name. There was only ever one before (`bricks:v1`): it's taken in as the first, once, and left where it
 * is, untouched.
 */
import type { Brick, Spec } from './build';

/** a build, and the bag it's made from, as they were left */
export interface Saved { bricks: Brick[]; seed: number; drawn: number; offer: Spec; queue: Spec[]; turned: boolean; paint?: number | null }
export interface Kept { id: string; name: string; /** when it was last changed */ at: number; count: number }
interface List { builds: Kept[]; /** how many there have ever been, for the next one's name */ made: number }
const LIST = 'bricks:v2', OLD = 'bricks:v1', build = (id: string) => `${LIST}:build:${id}`, face = (id: string) => `${LIST}:face:${id}`;

export class Shelf {
  constructor(private store: Storage | null, private now = () => Date.now()) {}
  private get<T>(key: string): T | null { try { return JSON.parse(this.store?.getItem(key) ?? 'null') as T | null; } catch { return null; } }
  /** (read afresh each time: another page may have changed it) */
  private all(): List {
    const had = this.get<List>(LIST); if (had?.builds) return had; const list: List = { builds: [], made: 0 }, old = this.get<Saved & { hand?: Spec }>(OLD);
    if (old?.seed && old.bricks?.length) { const { hand, ...s } = old; this.put(list, null, { ...s, offer: s.offer ?? hand }); }
    return list;
  }
  private put(list: List, id: string | null, s: Saved): string | null {
    let k = list.builds.find((b) => b.id === id); if (!k) { list.made++; k = { id: id ?? this.fresh(list), name: `Build ${list.made}`, at: 0, count: 0 }; list.builds.push(k); } k.at = this.now(); k.count = s.bricks.length;
    try { this.store!.setItem(build(k.id), JSON.stringify(s)); this.store!.setItem(LIST, JSON.stringify(list)); return k.id; } catch { return null; }
  }
  private fresh(list: List) { let n = this.now(); while (list.builds.some((b) => b.id === n.toString(36))) n++; return n.toString(36); }
  /** what there is, the one you were last at first */
  list(): Kept[] { return [...this.all().builds].sort((a, b) => b.at - a.at); }
  read(id: string): Saved | null { return this.all().builds.some((b) => b.id === id) ? this.get<Saved>(build(id)) : null; }
  /** keep it: as the one it was, or (null) a new one. Which that is; or null, if this browser won't */
  write(id: string | null, s: Saved): string | null { return this.put(this.all(), id, s); }
  rename(id: string, name: string) { const l = this.all(), k = l.builds.find((b) => b.id === id); if (!k || !name.trim()) return; k.name = name.trim().slice(0, 40); try { this.store!.setItem(LIST, JSON.stringify(l)); } catch { /* */ } }
  drop(id: string) { const l = this.all(); l.builds = l.builds.filter((b) => b.id !== id); try { this.store!.setItem(LIST, JSON.stringify(l)); this.store!.removeItem(build(id)); this.store!.removeItem(face(id)); } catch { /* */ } }
  /** its little picture, as an address */
  face(id: string): string | null { try { return this.store?.getItem(face(id)) ?? null; } catch { return null; } }
  keepFace(id: string, url: string) { try { this.store!.setItem(face(id), url); } catch { /* (no room: it does without) */ } }
}
