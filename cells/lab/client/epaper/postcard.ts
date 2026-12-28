/** A picture made for six inks and a round glass: a lit house by the water at dusk, its subject in the middle. */
export function postcard(size: number): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d', { willReadFrequently: true })!, k = size / 400; g.scale(k, k);
  const sky = g.createLinearGradient(0, 0, 0, 240);
  sky.addColorStop(0, '#1d4f96'); sky.addColorStop(.45, '#7fa3c4'); sky.addColorStop(.72, '#f6d98a'); sky.addColorStop(1, '#ee8a4c');
  g.fillStyle = sky; g.fillRect(0, 0, 400, 240);
  g.fillStyle = '#fff3b8'; g.beginPath(); g.arc(270, 150, 30, 0, 7); g.fill();
  const hill = (y: number, a: number, f: number, p: number, col: string) => { g.fillStyle = col; g.beginPath(); g.moveTo(0, 250); for (let x = 0; x <= 400; x += 4) g.lineTo(x, y - a * Math.sin(x / f + p) - a * .4 * Math.sin(x / f * 2.3 + p)); g.lineTo(400, 250); g.fill(); };
  hill(186, 26, 62, 1.1, '#5d86a8'); hill(214, 18, 46, 3.4, '#3c7a58'); hill(236, 8, 70, .4, '#245a3c');
  const water = g.createLinearGradient(0, 240, 0, 400); water.addColorStop(0, '#e9a566'); water.addColorStop(.25, '#5f8fb4'); water.addColorStop(1, '#143a6e');
  g.fillStyle = water; g.fillRect(0, 240, 400, 160);
  g.fillStyle = '#fff3b8'; for (let i = 0; i < 9; i++) g.fillRect(270 - 24 + i * 2, 248 + i * 11, 48 - i * 4, 3);
  g.fillStyle = '#f4efe2'; g.fillRect(140, 178, 84, 62);
  g.fillStyle = '#b8322a'; g.beginPath(); g.moveTo(128, 182); g.lineTo(182, 138); g.lineTo(236, 182); g.fill(); g.fillRect(204, 140, 12, 26);
  g.fillStyle = '#ffd83a'; g.fillRect(152, 194, 18, 18); g.fillRect(194, 194, 18, 18);
  g.fillStyle = '#23262b'; g.fillRect(176, 206, 13, 34);
  g.fillStyle = '#3a2f28'; g.fillRect(112, 240, 130, 5);
  g.globalAlpha = .55; g.fillStyle = '#ffd83a'; g.fillRect(154, 252, 14, 26); g.fillRect(196, 252, 14, 26); g.fillStyle = '#b8322a'; g.fillRect(150, 290, 64, 6); g.globalAlpha = 1;
  return c;
}
