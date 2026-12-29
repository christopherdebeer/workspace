/** Oak, drawn once in the browser: long grain with the odd darker streak. */
let oak: string | undefined;
export function oakGrain(): string {
  if (oak !== undefined) return oak;
  try {
    const canvas = document.createElement('canvas'); canvas.width = 900; canvas.height = 48;
    const pen = canvas.getContext('2d')!;
    let seed = 11; const chance = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 150; i++) {
      const y = chance() * 48; const bend = chance() * 5 - 2.5; const from = chance() * 900 - 200; const long = 180 + chance() * 700;
      pen.strokeStyle = chance() < 0.62 ? `rgba(82,46,18,${0.05 + chance() * 0.17})` : `rgba(255,226,178,${0.05 + chance() * 0.16})`;
      pen.lineWidth = 0.4 + chance() * 1.3;
      // Drawn twice, a tile apart, so that the plank shows no join.
      for (const shift of [0, 900, -900]) { pen.beginPath(); pen.moveTo(from + shift, y); pen.bezierCurveTo(from + shift + long * 0.3, y + bend, from + shift + long * 0.7, y - bend, from + shift + long, y + bend / 2); pen.stroke(); }
    }
    oak = `url(${canvas.toDataURL('image/png')})`;
  } catch { oak = 'none'; }
  return oak;
}
