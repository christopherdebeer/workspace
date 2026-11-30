/**
 * Takes: a performance directed after the fact, on one card, by its face's two controls (eyes and brows: the morph to
 * its "he heard" card, devtools/relief/morph.py) and its head on the neck (the relief's turn and nod). The first test
 * is Sol's: one line, one camera, three takes. "So... I've been watching you" (shot 8) in cut B's two-shot (C2): the
 * voice, the framing and the book fixed; only William's response directed.
 *  1. He looks at him: the eyes go, the brows draw in, the head turns to the Stranger and the chin lifts.
 *  2. Only his eyes move (the "he heard" card, as the cut has it now, but reached in a saccade, not cut to).
 *  3. He thinks better of it: the eyes go, the chin starts to follow, then he catches himself and looks back down.
 * Keys are points of the shot (u, 0–1): eyes and brows 0–1, turn (toward the Stranger, +) and nod (down, +) in
 * degrees. Each channel eases from one key that names it to the next.
 */
export interface Key { u: number; eyes?: number; brows?: number; turn?: number; nod?: number }
export interface Take { id: string; title: string; shot: number; who: 'william' | 'stranger'; card: string; keys: Key[] }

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
];

const ease = (t: number) => { const u = Math.min(1, Math.max(0, t)); return u * u * (3 - 2 * u); };
/** a take's controls at a point of its shot */
export function takeAt(take: Take, u: number) {
  const out = { eyes: 0, brows: 0, turn: 0, nod: 0 };
  for (const ch of ['eyes', 'brows', 'turn', 'nod'] as const) {
    const ks = take.keys.filter((k) => k[ch] !== undefined);
    if (!ks.length) continue;
    let v = ks[0][ch]!;
    for (let i = 0; i < ks.length; i++) {
      const a = ks[i], b = ks[i + 1];
      if (u <= a.u) { v = i === 0 ? a[ch]! : v; break; }
      if (!b) { v = a[ch]!; break; }
      if (u < b.u) { v = a[ch]! + (b[ch]! - a[ch]!) * ease((u - a.u) / (b.u - a.u)); break; }
    }
    out[ch] = v;
  }
  return out;
}
