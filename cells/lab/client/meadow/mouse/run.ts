/**
 * What the mouse does: it runs a little way, stops, listens, runs on; now and then it sits up. Sent somewhere, it runs
 * there. Its feet keep step with the ground: each is set down, stays where it is while the body passes over it, and is
 * carried on to the next place. Its tail trails after it the way it came.
 */
import { seeded } from '../../kit/rng';
import { FOOT, STILL, TAIL_ROOT, type Pose } from './rig';
import type { V3 } from './shape';

const TAU = Math.PI * 2, clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v)), wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** how fast it runs, and goes about (m/s); how fast it can turn (radians/s) */
const RUN = .34, WALK = .07, TURN = 5.5;
/** half its length (m), as life.ts lifeSize gives the insects' */
export const MOUSE_SIZE = .03;
export interface World { /** may it not stand here (a rock)? */ blocked?: (x: number, y: number) => boolean }
export interface Runner {
  pose: Pose; speed: number; doing: 'run' | 'walk' | 'listen' | 'sit';
  /** sends it somewhere (null: as it likes) */
  go(at: [number, number] | null): void;
  step(dt: number): void;
}

export function createRunner(seed: number, x: number, y: number, heading: number, world: World = {}): Runner {
  const r = seeded(seed * 4391 + 11), pose: Pose = { ...STILL, x, y, heading, feet: STILL.feet.map((f) => ({ ...f })) };
  let time = r() * 50, speed = 0, stride = r(), left = 1 + r(), doing: Runner['doing'] = 'listen', goal: [number, number] | null = null, sent = false, spin = 0, flick = [2 + r() * 3, 3 + r() * 3], look: V3 = [0, 0, 0], glance: V3 = [0, 0, 0], glanced = 0, stuck = 0;
  const T = 9, seg = .0074, tail: V3[] = Array.from({ length: T }, (_, i) => [x + Math.cos(heading) * (TAIL_ROOT[0] * .01 - i * seg), y + Math.sin(heading) * (TAIL_ROOT[0] * .01 - i * seg), Math.max(.0007, TAIL_ROOT[2] * .01 - i * .0045)]);
  const bad = (px: number, py: number) => !!world.blocked?.(px, py), clear = (px: number, py: number) => { for (let k = 1; k <= 6; k++) if (bad(pose.x + (px - pose.x) * k / 6, pose.y + (py - pose.y) * k / 6)) return false; return true; };
  /** somewhere ahead, more or less, with nothing in the way */
  function wander() {
    for (let n = 0; n < 14; n++) {
      const a = pose.heading + (r() - .5) * (1.5 + n * .45), d = .14 + .5 * r(), g: [number, number] = [pose.x + Math.cos(a) * d, pose.y + Math.sin(a) * d];
      if (clear(...g)) return g;
    }
    return null;
  }
  const rest = () => { const sit = r() < .3; doing = sit ? 'sit' : 'listen'; left = sit ? 2.5 + 3 * r() : .5 + 1.9 * r(); goal = null; sent = false; };
  return {
    pose, get speed() { return speed; }, get doing() { return doing; },
    go(at) { if (!at) { sent = false; return; } goal = at; sent = true; doing = 'run'; left = 12; stuck = 0; },
    step(dt) {
      time += dt; left -= dt;
      if (doing === 'listen' || doing === 'sit') { if (left <= 0 && (goal = wander())) { doing = r() < .3 ? 'walk' : 'run'; left = 6; } }
      let want = 0, turn = 0;
      if (goal) {
        const dx = goal[0] - pose.x, dy = goal[1] - pose.y, d = Math.hypot(dx, dy), off = wrap(Math.atan2(dy, dx) + Math.sin(time * 2.3) * .16 * smooth(.05, .2, d) - pose.heading);
        turn = clamp(off * 7, -TURN, TURN); want = (doing === 'walk' ? WALK : RUN) * smooth(2.2, .3, Math.abs(off)) * (.2 + .8 * smooth(0, .07, d));
        if (d < .014 || left <= 0) rest();
      }
      speed += (want - speed) * (1 - Math.exp(-dt * (want > speed ? 9 : 14))); if (speed < 1e-3) speed = 0;
      spin += (turn - spin) * (1 - Math.exp(-dt * 14)); pose.heading = wrap(pose.heading + spin * dt);
      const nx = pose.x + Math.cos(pose.heading) * speed * dt, ny = pose.y + Math.sin(pose.heading) * speed * dt;
      // (something in the way it hadn't seen: it goes round, or thinks again)
      if (bad(nx + Math.cos(pose.heading) * .03, ny + Math.sin(pose.heading) * .03) && !bad(pose.x, pose.y)) { speed *= .6; pose.heading += dt * 4 * (stuck >= 0 ? 1 : -1); if ((stuck += dt) > .8) { stuck = 0; if (!sent) rest(); } } else { pose.x = nx; pose.y = ny; }

      // its feet: how far it goes in one stride (cm), and each foot's place in it: walking, across from each other; running, the hind pair, then the fore
      const run = smooth(.1, .24, speed), L = 2.6 + 2.5 * run, going = smooth(.004, .04, speed + Math.abs(spin) * .008), duty = .64 - .26 * run, reach = L * duty / 2;
      stride = (stride + (speed * 100 + Math.abs(spin) * .5) * dt / L) % 1;
      const at = [[0, .5, .5, 0], [0, .09, .47, .58]];
      pose.feet.forEach((f, k) => {
        const u = (stride + at[0][k] + (at[1][k] - at[0][k]) * run) % 1, down = u < duty, w = down ? u / duty : (u - duty) / (1 - duty), e = w * w * (3 - 2 * w);
        f.x = going * (down ? reach * (1 - 2 * w) : reach * (2 * e - 1)); f.z = going * (down ? 0 : Math.sin(Math.PI * w) * (.3 + .4 * run) * (k < 2 ? 1 : 1.1));
        f.heel = going * (down ? .55 * smooth(.6, 1, w) : .55 * (1 - w) + .08); f.y = -going * spin * (FOOT[k][0] > 0 ? -.03 : .03) * (k % 2 ? -1 : 1);
      });
      const ease = (a: number, b: number, k: number) => a + (b - a) * (1 - Math.exp(-dt * k)), beat = Math.sin(stride * TAU + .6);
      pose.bend = ease(pose.bend, clamp(spin * .11, -.45, .45), 10);
      pose.arch = run * .55 * beat; pose.z = going * .0007 * run * (1 + Math.cos(stride * TAU * 2));
      pose.rise = ease(pose.rise, doing === 'sit' && left > .35 ? 1 : 0, 6); pose.crouch = ease(pose.crouch, doing === 'listen' ? .35 : .55 * run, 5);
      // its head: it looks here and there while it is still, and where it is going while it runs
      if ((glanced -= dt) < 0) { glanced = .25 + r() * 1.3; glance = [(r() - .5) * 1.3, (r() - .55) * .5, (r() - .5) * .3]; }
      const to: V3 = speed > .02 ? [clamp(spin * .12, -.5, .5), .12 * run, 0] : glance; look = look.map((v, i) => ease(v, to[i], speed > .02 ? 8 : 11)) as V3; pose.look = look;
      const nose = speed < .1 ? smooth(.1, .5, Math.sin(time * .9) + .35) : .25; pose.sniff = nose * Math.sin(time * TAU * 7.5);
      pose.ears = pose.ears.map((v, i) => { if ((flick[i] -= dt) < 0) flick[i] = 1.2 + 4 * r(); return ease(v, flick[i] < .1 ? .7 : .55 * run, 22); }) as [number, number];

      // its tail: each part follows the one before, and lies on the ground
      const c = Math.cos(pose.heading), s = Math.sin(pose.heading), back = pose.bend * .5, bx = Math.cos(pose.heading + Math.PI + back), by = Math.sin(pose.heading + Math.PI + back);
      tail[0] = [pose.x + c * TAIL_ROOT[0] * .01, pose.y + s * TAIL_ROOT[0] * .01, .0098 + .0035 * pose.rise * -1];
      for (let i = 1; i < T; i++) {
        const p = tail[i], q = tail[i - 1], stiff = i === 1 ? .6 : .12 / i;
        let dx = p[0] - q[0], dy = p[1] - q[1]; const l = Math.hypot(dx, dy) || 1; dx = dx / l * (1 - stiff) + bx * stiff; dy = dy / l * (1 - stiff) + by * stiff; const m = Math.hypot(dx, dy) || 1;
        const h = Math.max(.0008, .0098 * Math.pow(.42, i) + .0028 * run * Math.sin(i * .7) * (1 + .5 * beat)), z = ease(p[2], h, 9), flat = Math.sqrt(Math.max(0, seg * seg - (z - q[2]) ** 2)) || seg * .3;
        tail[i] = [q[0] + dx / m * flat, q[1] + dy / m * flat, z];
      }
      pose.tail = tail;
    },
  };
}
