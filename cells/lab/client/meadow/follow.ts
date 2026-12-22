/** Following an insect: how tightly the screen is held to it. */
import { cameraOf, onScreen, type V3, type View } from './camera';

/** how stiffly at the least (a critically damped spring, per second) */
export const SLACK = 5.5;
/** as fast as they mostly fly (m/s) */
const PACE = .42;
const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** how far from the middle it may get (m), where half the screen's narrower side takes in so much: closer in, where it
 *  fills more of the screen, less of it */
export const roomOf = (half: number) => half * (.35 + .35 * smooth(.03, .2, half));

/** the spring's stiffness for an insect going at v, at `at`: loose about the middle of the screen; as it nears the end
 *  of its room, stiff enough that it gets no farther (at a steady speed the screen trails by twice the speed over this) */
export function holdOf(b: { v: V3 }, at: V3, view: View): number {
  const c = cameraOf(view), half = Math.min(c.hx, c.hy) * Math.max(onScreen(view, at)[2], .02), room = roomOf(half);
  const off = Math.hypot(at[0] - view.centre[0], at[1] - view.centre[1]), tight = Math.max(SLACK, 2 * Math.max(PACE, Math.hypot(b.v[0], b.v[1])) / room);
  return SLACK + (tight - SLACK) * smooth(.3, 1, off / room);
}

/** How far (px) from an insect's middle a tap still means it: a fingertip, or out to its own edge if it is drawn larger
 *  (`half`: half its length, px), but never more than a quarter of the screen's shorter side: however close it is
 *  looked at, there is always somewhere else to tap. */
export const tapReach = (half: number, side: number) => Math.max(36, Math.min(half * 1.2, side * .25));
