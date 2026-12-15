// Combine the three measured reports. Fit reliability only on the training-block predictions.
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
const work = process.env.GOLDBERG_WORK || resolve(tmpdir(), 'goldberg');
const [trajectory, confidence, calibration] = await Promise.all(
  ['trajectory', 'confidence', 'calibration'].map(async (name) =>
    JSON.parse(await readFile(resolve(work, `browser-${name}.json`))),
  ),
);
if ([confidence, calibration].some((r) => r.sourceSHA256 !== trajectory.sourceSHA256))
  throw Error('Reports use different input videos');
// Pool adjacent bins when their empirical success rates violate monotonicity.
const blocks = [];
for (const [index, b] of calibration.bins.entries()) {
  blocks.push({ indices: [index], hits: b.within10 * b.pixels, count: b.pixels });
  while (blocks.length > 1) {
    const a = blocks.at(-2),
      b = blocks.at(-1);
    if (a.hits / a.count <= b.hits / b.count) break;
    a.indices.push(...b.indices);
    a.hits += b.hits;
    a.count += b.count;
    blocks.pop();
  }
}
const rates = Array(4);
for (const b of blocks) for (const i of b.indices) rates[i] = b.hits / b.count;
const n = confidence.bins.reduce((n, b) => n + b.pixels, 0),
  heldOutBinError = confidence.bins.reduce(
    (e, b, i) => e + (b.pixels * Math.abs(b.within10 - rates[i])) / n,
    0,
  );
const output = {
  survey: 'Goldberg A',
  inputSha256: trajectory.sourceSHA256,
  opencv: '4.12.0',
  device: 'Chromium WebAssembly',
  poseGates: { maxCentreRmsBaseline: 0.05, maxMedianRotationDegrees: 2, minRegisteredFraction: 0.9 },
  trajectory,
  confidence,
  calibration,
  reliability: {
    reference: 'Goldberg A at 1018 × 508',
    event: 'absolute luminance error ≤10 on a 0–255 scale',
    binUpperBounds: [0.25, 0.5, 0.75, 1],
    rates,
    heldOutBinError,
  },
};
await writeFile(
  process.argv[2] || resolve(work, 'browser-benchmark.json'),
  JSON.stringify(output, null, 2) + '\n',
);
console.log(output.reliability);
