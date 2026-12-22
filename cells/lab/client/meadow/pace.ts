/**
 * How many pixels to draw (the canvas's pixels for each of the page's), kept to what the machine can do smoothly.
 *
 * It looks at the middle frame time of every 40 frames. Slower than about 40 a second: a fifth fewer pixels a side.
 * Quick: more again, soon, as when coming closer and there is less in view. A size it could not keep up with is not
 * tried again for a while, unless the view has changed (its zoom, by a quarter). And if fewer pixels made no
 * difference, pixels are not what is slow (a phone saving power gives 30 frames a second whatever is drawn): they are
 * given back, and that pace is taken as it is.
 */
export interface Pace { scale: number; /** a frame took dt seconds, at `now` (s), at this zoom: the scale to draw at */ frame(dt: number, now: number, zoom: number): number }
const SLOW = 1 / 39, QUICK = 1 / 52, LOOK = 40;
export function createPace(top: number, floor = Math.min(top, 1)): Pace {
  const times: number[] = [];
  let dropped: { from: number; ms: number } | null = null;                       // the last change was fewer pixels
  let failed: { scale: number; at: number; zoom: number } | null = null;         // what was too many
  let taken: { ms: number; at: number; zoom: number } | null = null;             // a pace pixels don't help
  const moved = (a: number, b: number) => Math.abs(Math.log(a / b)) > .22;
  const p: Pace = {
    scale: top,
    frame(dt, now, zoom) {
      times.push(dt);
      if (times.length < LOOK) return p.scale;
      const ms = times.sort((a, b) => a - b)[LOOK >> 1]; times.length = 0;
      if (failed && (now - failed.at > 30 || moved(failed.zoom, zoom))) failed = null;
      if (taken && (now - taken.at > 60 || moved(taken.zoom, zoom))) taken = null;
      const was = dropped; dropped = null;
      if (was && ms > SLOW && ms > was.ms * .93) { p.scale = was.from; taken = { ms, at: now, zoom }; }
      else if (ms > SLOW && !(taken && ms < taken.ms * 1.2) && p.scale > floor) {
        failed = { scale: p.scale, at: now, zoom }; dropped = { from: p.scale, ms };
        p.scale = Math.max(floor, p.scale * .8);
      } else if (ms < QUICK && p.scale < top) {
        const next = Math.min(top, p.scale * 1.25);
        if (!failed || next < failed.scale * .97) p.scale = next;
      }
      return p.scale;
    },
  };
  return p;
}
