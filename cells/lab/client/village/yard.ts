/**
 * The yard: the masons at work, off the page's thread. The page tells every one of them each change as it's made, with
 * its number; each makes again what that changes of its own share, and says when it has caught up. Changes that come
 * faster than they can be made are taken together: what's out of date is never made.
 */
import { Mason, make, type Plan } from './mason';
import type { Meshed } from './kit';
import type { Walk } from './ways';

/** a change, or to begin with, everything; with that, which of how many this mason is */
export type Ask = { v: number; add: number[]; del: number[]; share?: [number, number] };
/** a piece made (null: it's gone); from the first of them, where people can go, if that's changed; and then, how far this mason has come */
export type Tell = { v: number; id: string; mesh: Meshed | null } | { v: number; walk: Walk } | { v: number; done: number };

export class Work {
  private mason = new Mason(); private me = 0; private v = -1; private stale = false; private todo = new Map<string, Plan>(); private walks = '';
  constructor(private tell: (t: Tell, move: Transferable[]) => void) {}
  ask(a: Ask) { if (a.share) { this.me = a.share[0]; this.mason = new Mason(...a.share); } this.mason.edit(a.add, a.del); this.v = a.v; this.stale = true; }
  /** one thing: plan, or make a piece; true while there's more to do */
  step(): boolean {
    if (this.stale) {
      this.stale = false; const { todo, gone } = this.mason.due();
      for (const id of gone) { this.todo.delete(id); this.tell({ v: this.v, id, mesh: null }, []); }
      for (const { id, plan } of todo) this.todo.set(id, plan);
      if (!this.me) { const walk = this.mason.walk, s = JSON.stringify(walk); if (walk && s !== this.walks) { this.walks = s; this.tell({ v: this.v, walk }, []); } }
    } else for (const [id, plan] of this.todo) { this.todo.delete(id); const mesh = make(plan); this.tell({ v: this.v, id, mesh }, mesh ? [mesh.v.buffer, mesh.i.buffer, mesh.spots.buffer, mesh.lamps.buffer] : []); break; }
    if (this.todo.size || this.stale) return true;
    this.tell({ v: this.v, done: this.me }, []);
    return false;
  }
}

/** as a worker */
export function serve() {
  const at = self as unknown as { onmessage: (e: MessageEvent<Ask>) => void; postMessage(m: Tell, move: Transferable[]): void }, work = new Work((t, move) => at.postMessage(t, move)), { port1, port2 } = new MessageChannel();
  let going = false;
  // (a turn between pieces, for what's been said meanwhile)
  port1.onmessage = () => { if (work.step()) port2.postMessage(0); else going = false; };
  at.onmessage = (e) => { work.ask(e.data); if (!going) { going = true; port2.postMessage(0); } };
}
