// Coordinates on the common blue's original wing drawing (wings.ts, BLUE).
// The small basal spots, cell-end mark, and curved postdiscal rows have distinct positions on each wing.
const fore = [
  [816, 490, 7, 11],
  [808, 460, 8, 10],
  [797, 428, 8, 10],
  [776, 397, 8, 9],
  [753, 372, 9, 8],
  [726, 354, 8, 7],
  [697, 341, 7, 6],
  [711, 434, 5, 14],
  [627, 451, 5, 7],
  [583, 474, 4, 6],
];
const hind = [
  [679, 318, 6, 8],
  [661, 273, 7, 9],
  [641, 231, 8, 9],
  [607, 200, 8, 9],
  [574, 184, 9, 8],
  [534, 193, 8, 8],
  [499, 214, 7, 8],
  [479, 248, 6, 7],
  [574, 299, 6, 9],
  [534, 369, 5, 7],
  [574, 351, 5, 6],
  [510, 327, 5, 7],
];
const spots = (row: number[][]) =>
  row.map(([x, y, rx, ry]) => `d=min(d,length((sheet-vec2(${x}.,${y}.))/vec2(${rx}.,${ry}.)));`).join('\n');
export const blueOcelli = `
float blueOcellus(vec2 p,int wing) {
  vec2 axis=vec2(109.,398.)/.93;
  vec2 sheet=vec2(492.,578.)+axis*(p.x-.51)+vec2(axis.y,-axis.x)*p.y;
  float d=12.;
  if(wing==0){${spots(fore)}}else{${spots(hind)}}
  return d;
}`;
