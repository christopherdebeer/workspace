export function rankSources(list, p, preferred) {
  const dist = (o) => {
    const a = o.pose.R,
      b = p.R,
      cos = a.reduce((s, r, i) => s + r[2] * b[i][2], 0);
    return Math.hypot(...p.t.map((v, i) => v - o.pose.t[i])) / p.s + 2 * (1 - cos);
  };
  const best = list.filter((o) => o.kind === 'observed').sort((a, b) => dist(a) - dist(b))[0];
  return list.map((o) =>
    o === preferred
      ? [o, 0, [0.94, 0.53, 0.18], true]
      : o.kind !== 'observed'
        ? [o, 3, [0.94, 0.53, 0.18], false]
        : o === best
          ? [o, preferred ? 1 : 0, [0.25, 0.66, 1], false]
          : [o, 1, [0.22, 0.86, 0.55], false],
  );
}
export function confidenceStats(data) {
  const bins = [0, 0, 0, 0];
  let covered = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    covered++;
    bins[data[i] >> 6]++;
  }
  return { bins, covered, total: data.length / 4 };
}
