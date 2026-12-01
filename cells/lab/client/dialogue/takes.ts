/**
 * Takes: a performance directed after the fact, on one card, by its face's two controls (eyes and brows: the morph to
 * its "he heard" card, devtools/relief/morph.py) and its head on the neck (the relief's turn and nod). The first test
 * is Sol's: one line, one camera, three takes. "So... I've been watching you" (shot 8) in cut B's two-shot (C2): the
 * voice, the framing and the book fixed; only William's response directed.
 *  1. He looks at him: the eyes go, the brows draw in, the head turns to the Stranger and the chin lifts.
 *  2. Only his eyes move (the "he heard" card, as the cut has it now, but reached in a saccade, not cut to).
 *  3. He thinks better of it: the eyes go, the chin starts to follow, then he catches himself and looks back down.
 * Keys are points of the shot (u, 0–1): eyes and brows 0–1, turn (toward the Stranger, +) and nod (down, +) in
 * degrees, and the chest: the trunk's twist on the hips, the shoulders turned toward the Stranger (+), the head
 * going with them.
 *
 * And Sol's second test, a body: "Good evening" (22, C8), William squeezing out past the Stranger with his bag.
 *  22a. He spares him early: the shoulders turn to the Stranger as he starts to pass, he says it to his face, then
 *       turns back to the aisle.
 *  22b. He keeps them square until the last moment: the turn comes only where he must squeeze, brief, eyes down. Each channel eases from one key that names it to the next.
 */
export interface Key { u: number; eyes?: number; brows?: number; turn?: number; nod?: number; chest?: number }
/** the canonical actor's attention (take 4): what he looks at from a point of the shot (his eyes go there in a saccade,
 * about 0.15 s), and how much of the turn his head takes (eased, late) */
export interface AttentionKey { u: number; look?: 'book' | 'stranger' | 'door'; head?: number }
export interface Take { id: string; title: string; shot: number; who: 'william' | 'stranger'; card: string; keys: Key[];
  /** played by the canonical head (actor.ts), not the card's face: its attention */
  actor?: AttentionKey[] }

export const TAKES: Take[] = [
  {
    id: '1', title: 'Take 1 · he looks at him', shot: 8, who: 'william', card: 'william-direct',
    keys: [{ u: 0, eyes: 0, brows: 0, turn: 0, nod: 0 }, { u: 0.5, eyes: 0, brows: 0, turn: 0, nod: 0 }, { u: 0.56, eyes: 1 }, { u: 0.66, brows: 0.8 }, { u: 0.82, turn: 12, nod: -6 }],
  },
  {
    id: '2', title: 'Take 2 · only his eyes', shot: 8, who: 'william', card: 'william-direct',
    keys: [{ u: 0, eyes: 0, brows: 0 }, { u: 0.52, eyes: 0, brows: 0 }, { u: 0.57, eyes: 1 }, { u: 0.68, brows: 0.6 }],
  },
  {
    id: '3', title: 'Take 3 · he thinks better of it', shot: 8, who: 'william', card: 'william-direct',
    keys: [
      { u: 0, eyes: 0, brows: 0, turn: 0, nod: 0 }, { u: 0.46, eyes: 0, brows: 0 }, { u: 0.51, eyes: 1 }, { u: 0.56, turn: 0, nod: 0 },
      { u: 0.62, brows: 0.7 }, { u: 0.71, turn: 5, nod: -3, eyes: 1 }, { u: 0.76, eyes: 0 }, { u: 0.78, turn: 5, nod: -3, brows: 0.7 },
      { u: 0.95, turn: 0, nod: 0, brows: 0.15 },
    ],
  },
  {
    // (take 4, Astra's real test: no new pictures, the canonical head in the shot. He looks up from the book, meets the
    // Stranger's eyes, glances at the door, back to him, down to the book: his eyes first, his head following late and
    // only partly, his eyes kept on what he looks at as it moves)
    id: '4', title: 'Take 4 · the actor: up, him, the door, back', shot: 8, who: 'william', card: 'william-direct', keys: [],
    actor: [{ u: 0, look: 'book', head: 0 }, { u: 0.36, look: 'stranger', head: 0 }, { u: 0.62, head: 0.45 }, { u: 0.7, look: 'door' }, { u: 0.8, look: 'stranger' },
      { u: 0.86, head: 0.45 }, { u: 0.92, look: 'book' }, { u: 1, head: 0.1 }],
  },
  {
    // (take 4b, Astra's note: in three seconds, four beats is a lot. A slight interruption of his reading: his eyes lift
    // late to the Stranger, his head barely follows, and he goes back to the book)
    id: '4b', title: 'Take 4b · the actor: a glance, and back', shot: 8, who: 'william', card: 'william-direct', keys: [],
    actor: [{ u: 0, look: 'book', head: 0 }, { u: 0.5, look: 'stranger', head: 0 }, { u: 0.64, head: 0 }, { u: 0.86, head: 0.15 }, { u: 0.88, look: 'book' }, { u: 1, head: 0.05 }],
  },
  {
    id: '22a', title: 'Take 22a · he spares him early', shot: 22, who: 'william', card: 'william-leaving',
    keys: [{ u: 0, chest: 0, turn: 0, nod: 0 }, { u: 0.3, chest: 0, turn: 0 }, { u: 0.38, chest: 20 }, { u: 0.36, turn: 0 }, { u: 0.43, turn: 6 },
      { u: 0.56, turn: 6, chest: 20 }, { u: 0.64, turn: 0 }, { u: 0.7, chest: 0 }],
  },
  {
    id: '22b', title: 'Take 22b · square to the last', shot: 22, who: 'william', card: 'william-leaving',
    keys: [{ u: 0, chest: 0, turn: 0, nod: 0 }, { u: 0.4, nod: 0 }, { u: 0.45, nod: 5 }, { u: 0.5, chest: 0 }, { u: 0.55, chest: 20 },
      { u: 0.58, chest: 20 }, { u: 0.64, chest: 0, nod: 5 }, { u: 0.72, nod: 0 }],
  },
];

const ease = (t: number) => { const u = Math.min(1, Math.max(0, t)); return u * u * (3 - 2 * u); };
/** a take's controls at a point of its shot */
export function takeAt(take: Take, u: number) {
  const out = { eyes: 0, brows: 0, turn: 0, nod: 0, chest: 0 };
  for (const ch of ['eyes', 'brows', 'turn', 'nod', 'chest'] as const) {
    const ks = take.keys.filter((k) => k[ch] !== undefined);
    if (!ks.length) continue;
    // (the first key after u, and the one before it; exactly on a key, that key's value)
    const i = ks.findIndex((k) => k.u > u);
    if (i === 0) out[ch] = ks[0][ch]!;
    else if (i < 0) out[ch] = ks[ks.length - 1][ch]!;
    else { const a = ks[i - 1], b = ks[i]; out[ch] = a[ch]! + (b[ch]! - a[ch]!) * ease((u - a.u) / (b.u - a.u)); }
  }
  return out;
}

/** a shot's standing direction for a face: control weights by point of the shot, eased (face.ts) */
export interface Track { shot: number; who: 'william' | 'stranger'; keys: ({ u: number } & Record<string, number>)[] }
export const TRACKS: Track[] = [
  // (the public face: his pleasant smile through his entry's aftermath in 23, and in 25 it goes, as the draft ends)
  { shot: 23, who: 'stranger', keys: [{ u: 0, smile: 0.8 }] },
  // (the announcement: William looks up at "Next stop, Edinburgh Waverley": Astra's edit of her both-seated frame,
  // round 6, on his C1 card. Her second edit, the book closing, happens behind the seat back in front of him there)
  { shot: 21, who: 'william', keys: [{ u: 0, lookup: 0 }, { u: 0.28, lookup: 0 }, { u: 0.42, lookup: 1 }] },
  { shot: 25, who: 'stranger', keys: [{ u: 0, smile: 0.8 }, { u: 0.25, smile: 0.8 }, { u: 0.65, smile: 0 }] },
];
export function trackAt(shot: number, who: string, u: number): Record<string, number> {
  const tr = TRACKS.find((x) => x.shot === shot && x.who === who); if (!tr) return {};
  const out: Record<string, number> = {};
  for (const ch of new Set(tr.keys.flatMap((k) => Object.keys(k).filter((c) => c !== 'u')))) {
    const ks = tr.keys.filter((k) => k[ch] !== undefined);
    const i = ks.findIndex((k) => k.u > u);
    if (i === 0) out[ch] = ks[0][ch];
    else if (i < 0) out[ch] = ks[ks.length - 1][ch];
    else { const a = ks[i - 1], b = ks[i]; out[ch] = a[ch] + (b[ch] - a[ch]) * ease((u - a.u) / (b.u - a.u)); }
  }
  return out;
}

/** the attention at a point of the shot: what he looks at now and before, how far through the saccade between them,
 * and the head's share of the turn */
export function attentionAt(keys: AttentionKey[], u: number, secs: number) {
  const looks = keys.filter((k) => k.look), heads = keys.filter((k) => k.head !== undefined);
  let i = looks.findIndex((k) => k.u > u); i = i < 0 ? looks.length - 1 : i - 1;
  const now = looks[Math.max(0, i)], before = looks[Math.max(0, i - 1)];
  const sacc = Math.min(1, (u - now.u) * secs / 0.15);
  const j = heads.findIndex((k) => k.u > u);
  const head = j === 0 ? heads[0].head! : j < 0 ? heads[heads.length - 1].head! : heads[j - 1].head! + (heads[j].head! - heads[j - 1].head!) * ease((u - heads[j - 1].u) / (heads[j].u - heads[j - 1].u));
  return { look: now.look!, before: i > 0 ? before.look! : now.look!, sacc: ease(sacc), head };
}
