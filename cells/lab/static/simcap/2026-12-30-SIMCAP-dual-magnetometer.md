# SIMCAP | How much magnetic range would a second sensor need?

30 December 2026 · Synthetic experiment · 20,000 paired poses per condition · No training or hardware measurements

**Keep both positions in the next simulation.** At the original position the second chip has a stronger view of the little finger. Moving it 5 mm towards the wrist greatly reduces the largest fields. Which position gives better five-finger estimates after calibration remains open.

## What a second chip buys

The [29 December feasibility test](https://c15r-lab.on.parc.land/simcap/a/2026-12-29-ladder-v1.md) scored all five independently drawn bends within 0.2 at once. One static reading gave 46.5% with one sensor and 99% with two at 0.3 µT noise. With 30 µT of unexplained error these fell to 22% and 38.5%. The test knew the geometry and used fields without electronic range limits. The [25 December placement study](https://c15r-lab.on.parc.land/simcap/a/2026-12-25-one-or-two-sensors-v1.md) used a different estimator and task. Its best close pair scored 17% on random hands and its separated pair scored 22.5%. Comparing positions within a study is more informative than comparing scores across the two.

## What I measured

I used the lab's JavaScript hand and finite-cylinder field functions directly. I replayed identical poses and fits across both layouts. Each entry below counts poses with at least one of the six field components outside the stated range. A component outside a specification may clip or respond unreliably. The remaining axes can still be useful.

| Range at each chip | Fixed rings, original B | Fixed rings, shifted B | Varied rings, original B | Varied rings, shifted B |
|---|---:|---:|---:|---:|
| BMM150 typical, hand-aligned | 10,209 | 8,389 | 8,466 | 6,382 |
| BMM150 minimum, hand-aligned | 11,157 | 9,464 | 9,647 | 7,583 |
| BMM150 typical, high-range axis along the fingers | 4,176 | 754 | 4,230 | 2,339 |
| ±3.2 mT per axis | 2,498 | 12 | 1,720 | 685 |
| ±5 mT per axis | 0 | 0 | 905 | 223 |
| ±10 mT per axis | 0 | 0 | 261 | 6 |
| ±16 mT per axis | 0 | 0 | 76 | 0 |

The [Bosch datasheet](https://www.bosch-sensortec.com/media/boschsensortec/downloads/datasheets/bst-bmm150-ds001.pdf) gives typical X/Y and Z ranges of ±1.3 and ±2.5 mT at 25 °C. Minimum values are ±1.2 and ±2.0 mT. The rotated case exchanges the Y and Z limits on both chips. It requires changing the mounting plane. Rotating a flat package in the plane cannot do that. The symmetric ranges are hypothetical limits.

**The stronger site has a cost.** With the original geometry, fixed rings and typical hand-aligned BMM150 ranges, 4,643 poses (23.2%) exceeded at least two axis limits. At ±10 mT, all 261 over-range cases with varied fits came from B. Shifting B towards the wrist left six. The median change in B's raw three-axis field when the little finger alone moved by 0.2 fell from 895 to 498 µT (44% lower) with fixed rings. This is a sensitivity check. It does not tell us if other fingers could produce the same change.

## Assumptions and limits

- Sensor centres in the lab hand frame, in mm, were A (−4, 45, 26.2), B (20, 40, 26.2) and alternative B (20, 35, 26.2). A stays fixed. The two separations are 24.5 and 26 mm. The height uses the midpoint of the simulated lift. This approximates the clean test's locations. A is at the simulated puck centre, distinct from the chip offset in the existing device.
- Each pose has five independent uniform bends on [0, 1], mapped to the 19 joints using the ladder's rules. The model uses five 6 × 3 mm discs with assumed remanence 1.4 T. Fixed rings sit at 180° with 9 mm radius. Varied fits independently change each ring's rotation and tilt by up to 15°, slide by up to 8 mm and radius by up to 2 mm. Fits are redrawn per pose. The sensitivity check adds 0.2 to little-finger bend unless it would exceed 1, in which case it subtracts 0.2.
- One hand size. No puck collision stop, wrist motion, metal, current, Earth field, quantisation, noise, saturation model or timing errors. Real mounts could exclude the closest poses or add new offsets. Counts describe the chosen distribution. They are neither human accuracy estimates nor guaranteed device limits.
- This exploratory test used the same draws to examine the shifted site. Confirm the result on fresh sessions before selecting a location.

## Next decision

Compare A alone, a close pair, A+B and A+shifted B with the same held-out movements and wearings. Retain both calibrated vectors, timestamps and per-axis overflow flags. Model actual conversion timing, noise, range and fitted calibration. Score all five bends within 0.2, little-finger errors and failures by fit. Report the first few seconds separately from settled tracking. A wider range helps only if the weak signals remain distinguishable. The [MLX90393 datasheet](https://media.melexis.com/-/media/files/documents/datasheets/mlx90393-datasheet-melexis.pdf) describes adjustable gain and external triggering worth testing. Confirm noise at the target sample rate. [Bosch discontinued the BMM150](https://www.mouser.com/PCN/Bosch_BST___BMM150_PD000_00.pdf).

## Reproduce

Run the following from the lab source root with Node.js (tested with v24.24.0). The script only reads the existing SIMCAP modules and prints results. Rows marked 1 use original B and rows marked 2 use shifted B. The denominator is 20,000 per row. The two final lines give the median field changes for original and shifted B respectively.

```bash
node --input-type=module <<'NODE'
import {rng} from './client/simcap/model.js'
import {fieldAt} from './client/simcap/pose.mjs'
import {rigDefaults} from './client/simcap/physics.mjs'

const N = 20000
const poses = rng(91230), fits = rng(721)
const u = a => (2 * fits() - 1) * a
const sites = [[-.004, .045, .0262], [.020, .040, .0262], [.020, .035, .0262]]
const delta = [[],[]]
function joint(x) { return [4+66*x, 5+76*x, .64*(5+76*x), 0] }
const ranges = {
  typical: [1300, 1300, 2500],
  minimum: [1200, 1200, 2000],
  rotated: [1300, 2500, 1300],
  mT3_2: [3200, 3200, 3200],
  mT5: [5000, 5000, 5000],
  mT10: [10000, 10000, 10000],
  mT16: [16000, 16000, 16000]
}
const results = {}
for (const fit of ['fixed','varied']) {
  for (const site of [1,2]) for (const name in ranges) {
    results[fit+' '+site+' '+name] = {A:0, B:0, either:0, twoAxesOrMore:0}
  }
}
for (let i = 0; i < N; i++) {
  const [t,...b] = Array.from({length:5}, () => poses())
  const pose = [12+45*t, 17, 5+58*t,
    ...b.flatMap(joint)]
  for (const fit of ['fixed','varied']) {
    const jitter = a => fit === 'fixed' ? 0 : u(a)
    const mounts = Array.from({length:5}, () => ({
      clock:180+jitter(15), tilt:jitter(15), slide:jitter(8),
      radius:9+jitter(2), sign:-1
    }))
    const {magnets} = fieldAt(pose,sites,{...rigDefaults,mounts},[0,0,0])
    if (magnets.flat().some(x => !Number.isFinite(x))) throw Error('invalid field')
    if (fit === 'fixed') {
      const x = b[3]
      const moved = [...pose.slice(0,-4), ...joint(x > .8 ? x-.2 : x+.2)]
      const after = fieldAt(moved,sites,{...rigDefaults,mounts},[0,0,0]).magnets
      for (const j of [1,2]) {
        delta[j-1].push(Math.hypot(...after[j].map((v,k) => v-magnets[j][k])))
      }
    }
    for (const site of [1,2]) for (const [name,lim] of Object.entries(ranges)) {
      const [a,b] = [magnets[0],magnets[site]].map(v => v.filter((x,k) => Math.abs(x)>lim[k]).length)
      const row = results[fit+' '+site+' '+name]
      if (a) row.A++
      if (b) row.B++
      if (a+b) row.either++
      if (a+b >= 2) row.twoAxesOrMore++
    }
  }
}
console.table(results)
for (const a of delta) {
  a.sort((x,y) => x-y)
  console.log('Median little-finger change (uT)', (a[N/2 - 1]+a[N/2])/2)
}
NODE
```
