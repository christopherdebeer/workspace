/**
 * The canonical actor (research.md, 7c; devtools/actor/head.py): one persistent head per man, in his own head frame
 * (origin between the pupils, +x his left, +y up, +z out of his face, metres), independent of any camera. The card it
 * was fitted from is its identity texture (one texture: the skin doesn't carry between generations), seen only where
 * the card saw (`conf`); everything else is honest clay.
 *
 * The contract (Astra's): the performance gives the actor's state (where his head is and how it's turned); the camera
 * only looks at it. `headModel` builds the head's matrix from the state alone.
 */
import type { M4, V3 } from './m';

export interface ActorMesh {
  meta: { identity: string; parts: string[]; camera: { view: V3; yawDeg: number; pitchDeg: number; pixelsPerMetre: number }; landmarks: Record<string, V3>; measures: Record<string, unknown> };
  position: Float32Array; normal: Float32Array; uv: Float32Array; conf: Float32Array; region: Uint8Array;
  index: Record<string, Uint32Array>;
  /** the round's observations (register.py): each one's uvs, their weights (where the card's confidence fails) */
  obsUv?: Float32Array[]; weightSets?: Float32Array[]; observations?: string[];
  /** the eyes' mechanism (eyes.py): per vertex, how far it turns with the globe (the upper lid) and where the lens card replaces the reading card */
  lid?: Float32Array;
}

export async function loadActor(base: string, id: string): Promise<ActorMesh | null> {
  try {
    const meta = await (await fetch(`${base}actor/${id}/head.json`)).json();
    // (two files, vertices and indices, quantised: scaled back here)
    const bufs: Record<string, ArrayBuffer> = {};
    for (const f of new Set(Object.values(meta.layout).map((l: any) => l.file as string))) bufs[f] = await (await fetch(`${base}actor/${id}/head-${f}.bin`)).arrayBuffer();
    const view = (k: string) => {
      const l = meta.layout[k], n = l.shape.reduce((a: number, b: number) => a * b, 1), buf = bufs[l.file];
      const raw = l.dtype === 'int16' ? new Int16Array(buf, l.offset, n) : l.dtype === 'uint16' ? new Uint16Array(buf, l.offset, n) : l.dtype === 'int8' ? new Int8Array(buf, l.offset, n) : new Uint8Array(buf, l.offset, n);
      if (k.startsWith('index.')) return Uint32Array.from(raw);
      if (k === 'region') return raw as Uint8Array;
      return Float32Array.from(raw, (x) => x * (l.scale ?? 1));
    };
    const index: Record<string, Uint32Array> = {};
    for (const p of meta.parts) index[p] = view(`index.${p}`) as Uint32Array;
    const obsUv = (meta.observations ?? []).map((_: string, k: number) => view(`uv${k + 1}`) as Float32Array);
    return { meta, position: view('position') as Float32Array, normal: view('normal') as Float32Array, uv: view('uv') as Float32Array, conf: view('conf') as Float32Array, region: view('region') as Uint8Array, index,
      obsUv, weightSets: ['weights', 'weights2', 'weights3'].filter((k) => meta.layout[k]).map((k) => view(k) as Float32Array), observations: meta.observations,
      lid: meta.layout.lid ? (view('lid') as Float32Array) : undefined };
  } catch { return null; }
}

/** the head's matrix (head space to world): at `at` (where the eyes' midpoint is), turned by yaw about +y then pitched
 * (nod, + down) about the head's own x, through a pivot on the neck (12 cm below and 7 cm behind the eyes) */
export function headModel(at: V3, yaw: number, pitch: number, facing = 0): M4 {
  const piv: V3 = [0, -0.12, -0.07];
  const cy = Math.cos(yaw + facing), sy = Math.sin(yaw + facing), cp = Math.cos(pitch), sp = Math.sin(pitch);
  // R = Ry * Rx(pitch); p_world = at + R (p - piv) - R0 (0 - piv), keeping the eyes at `at` when unrotated
  const R = [cy, 0, -sy, sy * sp, cp, cy * sp, sy * cp, -sp, cy * cp]; // (columns: x, y, z axes)
  const rx = (v: V3): V3 => [R[0] * v[0] + R[3] * v[1] + R[6] * v[2], R[1] * v[0] + R[4] * v[1] + R[7] * v[2], R[2] * v[0] + R[5] * v[1] + R[8] * v[2]];
  const m = rx([-piv[0], -piv[1], -piv[2]]);
  const t: V3 = [at[0] + piv[0] + m[0], at[1] + piv[1] + m[1], at[2] + piv[2] + m[2]];
  return new Float32Array([R[0], R[1], R[2], 0, R[3], R[4], R[5], 0, R[6], R[7], R[8], 0, t[0], t[1], t[2], 1]);
}
