// The GAMBIT puck (Espruino Puck.js v2.1): one description for the simulator and the scene.
// Published: case 36 mm × 12.5 mm, bare board 29 mm. Coin cell: CR2032, 20 × 3.2 mm. Part positions are measured on the
// maker's photo of the v2 board, scaled by the board and checked on parts of known size (±0.5 mm). The v2.1 has another
// magnetometer (MMC5603NJ, .8 mm); that it sits where the v2's does is ASSUMED. Heights inside the case are ESTIMATED.
// Metres. Frame: x and y as the board is photographed, radio aerial to +x; z from the base (on the strap) to the top.
const mm = (x, y) => [x / 1000, y / 1000];
export const PUCK_V21 = {
  radius: .018, height: .0125,
  cell: {radius: .010, z0: .0015, z1: .0047},
  board: {radius: .0145, z0: .0054, z1: .0062},
  chip: {at: mm(4.6, -11.3), z: .0067}, imu: {at: mm(1.4, -7.9), z: .0067}, radio: {at: mm(5.4, -.2), z: .0078},
};
/** the board's parts, for drawing: [x, y, width, depth (mm), height (mm), kind] */
export const PARTS = [
  [5.4, -.2, 16.6, 10.4, .8, 'module'], [4.1, 0, 11.6, 8.2, 2, 'shield'], [12.5, .1, 1.3, 8.8, 1.3, 'aerial'],
  [4.6, -11.3, 2, 2, 1, 'chip'], [1.4, -7.9, 3, 2.5, .9, 'chip'], [-5.5, -4.2, 2, 3.2, .8, 'chip'], [2.5, 9.6, 1.3, 1.5, .8, 'chip'],
  [1.8, 11.4, 2, 1, .7, 'led'], [5.1, 11.2, 2, 1, .7, 'led'], [-5.1, 1.6, 2.1, .9, .7, 'led'], [-5.1, .3, 2.1, .9, .7, 'led'], [-5.1, -1, 2.1, .9, .7, 'led'],
  [-9.5, .4, 1.4, 2.7, 1.2, 'cap'], [-11.2, .5, .8, 2.3, .8, 'cap'], [5.5, 8.8, 1, 2.6, .8, 'cap'], [-.6, 6.3, 2.2, .8, .7, 'cap'],
  [-2.8, 6.6, 1.5, .5, .5, 'cap'], [-4.7, 6.6, 1.5, .5, .5, 'cap'], [-3.6, 5, .6, 1.6, .5, 'cap'], [-6.9, 2.3, .5, 1.5, .5, 'cap'], [-6.9, .4, .5, 1.5, .5, 'cap'], [-7, -1.5, .5, 1.5, .5, 'cap'],
  [-5, -7.1, .6, 1.6, .5, 'cap'], [-3.8, -6.8, .6, 1.5, .5, 'cap'], [-2.2, -6.9, .7, 1.5, .5, 'cap'], [-1.2, -9.6, .5, 1.4, .5, 'cap'], [-.2, -10.6, .5, 1.4, .5, 'cap'], [1.6, -10.1, 1.5, .8, .5, 'cap'], [1.1, -12.3, .6, 1.4, .5, 'cap'], [2.2, -12.3, .6, 1.4, .5, 'cap'],
];
/** plated holes and test pads, mm */
export const PADS = [[-1.7, 11.6], [-4.4, 11], [-6.4, 9.3], [-8.2, 7.5], [-10.1, 5.8], [-10.6, -5], [-8.9, -6.9], [-7.2, -8.8], [-5.4, -10.7], [-2.7, -11.3], [8.8, 9.4], [8.7, 6.8], [8, -7], [8, -8.8]];
/** what the steel cell does to a uniform field: reading = STEEL · field, in the frame above. Measured in 12 recordings
 *  (2026-12-23 puck-internals note); the scale assumes Earth's field is 50 µT, and the turn from the recordings' axes (x to the aerial, y away
 *  from the infrared LEDs, z into the board) to these follows SIMCAP's own axis alignment. */
export const STEEL = [[0.791, -0.195, -0.274], [-0.195, 0.976, 0.391], [-0.274, 0.391, 1.436]];
export const mulMV = (M, v) => M.map((q) => q[0] * v[0] + q[1] * v[1] + q[2] * v[2]);
export function inv3([[a, b, c], [d, e, f], [g, h, i]]) {
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, t = a * A + b * B + c * C;
  return [[A, c * h - b * i, b * f - c * e], [B, a * i - c * g, c * d - a * f], [C, b * g - a * h, a * e - b * d]].map((r) => r.map((v) => v / t));
}
