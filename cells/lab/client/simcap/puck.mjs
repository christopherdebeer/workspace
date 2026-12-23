// The GAMBIT puck (Espruino Puck.js v2.1): one description for the simulator and the scene.
// Published: case 36 mm × 12.5 mm, bare board 29 mm. Coin cell: CR2032, 20 × 3.2 mm. From product photos: the cell lies on
// the base side of the board, the parts on the far side. ESTIMATED: heights inside the case, and where the magnetometer
// sits on the board (not published). Metres; z runs from the base (on the strap) to the top (towards the fingers).
export const PUCK_V21 = {
  radius: .018, height: .0125,
  cell: {radius: .010, z0: .0015, z1: .0047},
  board: {radius: .0145, z0: .0054, z1: .0062},
  chip: {z: .0065, offset: .008},            // height above the base; up to this far from the case's axis
};
/** what the steel cell does to a uniform field: reading = STEEL · field. Measured in 12 recordings (2026-12-23
 *  puck-internals note); the overall scale assumes Earth's field is 50 µT. Device axes, z along the case. */
export const STEEL = [[0.791, 0.195, 0.274], [0.195, 0.976, 0.391], [0.274, 0.391, 1.436]];
export const mulMV = (M, v) => M.map((q) => q[0] * v[0] + q[1] * v[1] + q[2] * v[2]);
export function inv3([[a, b, c], [d, e, f], [g, h, i]]) {
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, t = a * A + b * B + c * C;
  return [[A, c * h - b * i, b * f - c * e], [B, a * i - c * g, c * d - a * f], [C, b * g - a * h, a * e - b * d]].map((r) => r.map((v) => v / t));
}
