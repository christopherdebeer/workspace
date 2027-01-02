/** The two shapes all of it's made of. */
import { STUD_H, STUD_R } from './glsl';

/** a box, from 0 to 1 each way: places, and which way each faces */
export function boxMesh(): number[] {
  const v: number[] = [];
  for (let a = 0; a < 3; a++) for (const s of [0, 1]) { const u = (a + 1) % 3, w = (a + 2) % 3, n = [0, 0, 0]; n[a] = s ? 1 : -1; for (const [i, j] of s ? [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]] : [[0, 0], [1, 1], [1, 0], [0, 0], [0, 1], [1, 1]]) { const p = [0, 0, 0]; p[a] = s; p[u] = i; p[w] = j; v.push(...p, ...n); } }
  return v;
}
/** a stud, so many sides to it; its rim rounded, or not */
export function studMesh(S: number, b: number): number[] {
  const v: number[] = [], at = (k: number, r: number, y: number) => { const a = (k / S) * Math.PI * 2; return [0.5 + Math.cos(a) * r, y, 0.5 + Math.sin(a) * r]; }, out = (k: number) => { const a = (k / S) * Math.PI * 2; return [Math.cos(a), 0, Math.sin(a)]; }, up = [0, 1, 0];
  const band = (k: number, r0: number, y0: number, r1: number, y1: number, top: boolean) => { const q = [at(k, r0, y0), at(k + 1, r0, y0), at(k, r1, y1), at(k + 1, r1, y1)], n = [out(k), out(k + 1), top ? up : out(k), top ? up : out(k + 1)]; for (const i of [0, 3, 1, 0, 2, 3]) v.push(...q[i], ...n[i]); };
  for (let k = 0; k < S; k++) { band(k, STUD_R, 0, STUD_R, STUD_H - b, false); if (b) band(k, STUD_R, STUD_H - b, STUD_R - b, STUD_H, true); v.push(0.5, STUD_H, 0.5, ...up, ...at(k + 1, STUD_R - b, STUD_H), ...up, ...at(k, STUD_R - b, STUD_H), ...up); }
  return v;
}
