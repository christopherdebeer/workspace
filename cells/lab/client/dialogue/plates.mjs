/**
 * A Dialogue's plates: the film rendered as conditioning images for generating its pictures, with a manifest saying
 * exactly what each one shows (`node cells/lab/devtools/dialogue-plates.mjs`, written to `static/dialogue/`).
 *
 * Shots: every shot with a camera, at the points listed here (the middle, unless something moves in it), in each
 * pass. Set: every camera of the plan through the empty carriage, mid-journey, for the set alone.
 */
export const SIZE = { width: 1280, height: 536 };
/** the open-gate plates: 16:9, the same lens across, taller than the film; the 2.39:1 frame inside is marked in a
 * separate guide, never on the plates */
export const SIZE_WIDE = { width: 1600, height: 900 };
export const PASSES = ['beauty', 'depth', 'normal', 'lines', 'ids', 'pose'];
/** where in each shot (0–1) a plate is taken, when not just its middle */
export const KEYS = {
  5: [0.2, 0.85], // seated with the notebook; standing
  6: [0.2, 0.62, 0.95], // up the aisle; beside the seat; sat down
  18: [0.03, 0.97], // the push-in: where it starts and ends
  21: [0.2, 0.9], // the platform arriving
  22: [0.1, 0.45, 0.85], // packing up; edging out; up the aisle
  26: [0.1, 0.9], // the train pulling away from him
};
export const SET = { cams: ['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'C8'], t: 30, passes: ['beauty', 'depth', 'normal', 'lines', 'ids'] };
/** the bay William and the Stranger sit in (the third), surveyed: cameras the film doesn't use, for the set alone */
export const SURVEY = [
  { name: 'bay-aisle', what: 'standing in the aisle beside the bay, looking down across the table to the window', eye: [-0.75, 1.6, -0.35], target: [-0.75, 0.8, 1.2], mm: 24 },
  { name: 'bay-end', what: 'from the aisle a bay forward, the whole bay at an angle: both pairs of seats, the table, the window, the rack', eye: [0.55, 1.85, -0.15], target: [-1.2, 0.75, 0.85], mm: 24 },
  { name: 'bay-seat', what: 'from the facing seats, low and wide: the table and both seats William and the Stranger sit in', eye: [-0.1, 1.15, 0.8], target: [-1.4, 0.85, 0.8], mm: 24 },
];
