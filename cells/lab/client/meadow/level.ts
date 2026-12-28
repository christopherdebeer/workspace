/**
 * Down among the plants: the camera at a creature's own height, going with it. It hangs behind it and a little to one
 * side, as far off as suits its size, and comes round after it as it turns, slowly enough not to swing. You can look
 * about (a finger moves it round the creature), and come closer or stand back. camera.ts makes the view from it.
 */
import type { V3, View } from './camera';

/** who it goes with: where its middle is (m), which way it faces, how fast it goes (m/s), half its length (m) */
export interface Subject { p: V3; heading: number; speed: number; size: number }
const RAD = Math.PI / 180, wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** how far off it stands, in the creature's half-lengths: at first, and at the least and the most; how far from straight
 *  down it looks; how low it may come (m) */
export const AWAY = 7, NEAREST = 2.6, FARTHEST = 26, TILT = 76 * RAD, LOW = .007;
/** a lens that takes in about as much whichever way the screen is held */
export const lensOf = (aspect: number) => 2 * Math.atan(aspect < 1 ? Math.min(.9, .37 / aspect) : .44);

export function createLevel() {
  let at: V3 = [0, 0, 0], v: V3 = [0, 0, 0], yaw = 0, side = .6, tilt = TILT, away = AWAY, reach = .2, big = .04, idle = 9, first = true;
  return {
    /** look about by so many radians, round it and up or down */
    turn(dx: number, dy: number) { side += dx; yaw += dx; tilt = clamp(tilt + dy, 25 * RAD, 95 * RAD); idle = 0; },
    zoom(k: number) { away = clamp(away * k, NEAREST, FARTHEST); },
    /** set where it stands (for pictures) */
    set(o: { side?: number; tilt?: number; away?: number }) { side = o.side ?? side; tilt = o.tilt ?? tilt; away = o.away ?? away; },
    /** go to someone else, or the same one afresh */
    fresh() { first = true; idle = 9; },
    get away() { return away; },
    step(dt: number, s: Subject) {
      const to: V3 = [s.p[0], s.p[1], s.p[2] + s.size * .35], ahead = Math.PI / 2 - s.heading; idle += dt; big = s.size * 1.5;
      if (first) { at = to; v = [0, 0, 0]; yaw = ahead + side; reach = away * s.size; first = false; return; }
      // (a spring with a little give: its hops and its swerves come through as a sway)
      const w = 9; for (let i = 0; i < 3; i++) { const off = at[i] - to[i], q = (v[i] + w * off) * dt, k = Math.exp(-w * dt); at[i] = to[i] + (off + q) * k; v[i] = (v[i] - w * q) * k; }
      reach += (away * s.size - reach) * (1 - Math.exp(-dt * 4));
      // (it comes round behind while the creature is going somewhere, and leaves off a while when you have looked about)
      const rate = 1.9 * smooth(.02, .2, s.speed) * smooth(.4, 2, idle);
      yaw = wrap(yaw + wrap(ahead + clamp(wrap(side), -1.1, 1.1) - yaw) * (1 - Math.exp(-dt * rate)));
      if (idle > 2 && s.speed > .05) side = wrap(side) + (clamp(wrap(side), -.8, .8) - wrap(side)) * (1 - Math.exp(-dt));
    },
    /** the view from there. `top`: how high the ground stands (a rock) at (x, y): it keeps above it */
    view(v0: View, top: (x: number, y: number) => number = () => 0): View {
      const fovy = lensOf(v0.width / v0.height), sa = Math.sin(yaw), ca = Math.cos(yaw);
      // (how far up from level it stands, seen from the creature; higher where there is ground or a rock in the way)
      let up = Math.PI / 2 - tilt;
      for (let k = 0; k < 24; k++) { const c = Math.cos(up) * reach; if (at[2] + Math.sin(up) * reach >= top(at[0] - sa * c, at[1] - ca * c) + LOW) break; up += .06; }
      // (the creature stands below the middle of the screen, with what is ahead of it above: it looks up by so much)
      const down = up - Math.atan((v0.width < v0.height ? .36 : .24) * Math.tan(fovy / 2)), c = Math.cos(up) * reach, eye = [at[0] - sa * c, at[1] - ca * c, at[2] + Math.sin(up) * reach];
      const s = Math.cos(down) * reach, pivot = eye[2] - Math.sin(down) * reach;
      return { ...v0, centre: [eye[0] + sa * s, eye[1] + ca * s], pivot, reach, camH: pivot + reach, tilt: Math.PI / 2 - down, yaw, fovy, on: [at[0], at[1], at[2], big] };
    },
  };
}
export type Level = ReturnType<typeof createLevel>;
