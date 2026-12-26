# Real GAMBIT recordings against the simulator: the sensor matches; the magnets' field is 3–10× larger than any simulated rig

18 December 2026 · @c15r/lab · Claude (Claude Code session), at the owner's direction. Real data: the simcap repository's `data` branch (`GAMBIT/*.json`, recorded 19 December 2025 – 9 January 2026, one person). Results: [2026-12-18-real-recordings.json](/simcap/a/2026-12-18-real-recordings.json). Scripts: `devtools/simcap-real/`. OBSERVED_REAL compared with SYNTHETIC_EXECUTED.

## Why
On review, every result in this programme so far scores the simulator against itself. The comparison with real captures (R01) was never run, although the owner's recordings were available. This note runs it.

## What the recordings hold
- **Sessions:** 47 files; 41 parse, 32 have at least 200 samples (44 276 samples). Firmware 0.3.6 (19 December), 0.4.0–0.4.2 (29 December onward).
- **Labels:** one session has finger labels: 31 December 2025, 14:06, the collector's five-magnet wizard. It has 11 static poses, each held twice for 2–5 s: open hand (twice), fist, each finger flexed alone, thumb + index, ring + little, and middle + ring + little. No session has continuous finger truth.
- **Set-up record:** `magnet_config` is "none" in every session, including the five-magnet one. `magnet_type` is 6 × 3 mm N48, which matches the simulator's disc. Ring placement, device placement and polarity were not recorded. The repository's attachment guide specifies dorsal rings on the middle bone and + + − + −; whether this session followed it is unknown.

## 1. The sensor: largely as simulated
Medians over the 17 sessions with at least three still 2 s windows:

| Quantity | Real | Simulator |
|---|---|---|
| Magnetometer resolution | 0.0977 µT per count | same (100/1024) |
| Magnetometer rail | ±32 767 counts = 3 200 µT; reached in the five-magnet session | same |
| Magnetometer noise per axis | 0.57 / 0.41 / 0.81 µT | 0.5 µT, all axes |
| Gyro noise per axis | 0.11 / 0.09 / 0.07 °/s | 0.07 °/s |
| Accelerometer noise | 0.01 m/s² | 0.03 m/s² |
| Gyro bias | +0.28 / **−3.43** / +0.17 °/s. The middle axis ranges −2.6 to −4.4 over three weeks and three firmware versions | random, about 0.3 °/s |
| Gyro rail | ±287 °/s per axis, reached in 0.8 % of all samples | not modelled |
| Sample timing (firmware 0.4.x) | mean mostly 21–24 Hz (11.5–24.2 over all 17 sessions). Median spacing 22 ms; a quarter of intervals more than twice that; 90th percentile 114 ms | regular 50 Hz (the models step at 25 Hz) |
| Ambient field after a sphere fit | radius 53–64 µT (morning sessions), 78–84 µT (afternoon); 10–20 µT rms left after the fit; hard-iron centre moves by up to about 40 µT between groups of sessions | uniform 49 µT; residual offset up to ±8 µT per axis, gain ±2 % |

- **Noise and resolution are right.** The magnetometer's third axis is noisier than simulated, by about 1.6×.
- **The gyro bias is a device constant,** ten times the simulator's, so it can be stored and subtracted. What varies from session to session (about ±0.4 °/s on the middle axis) is close to what the simulator draws.
- **Not modelled:**
  - irregular timing with frequent ~100 ms gaps;
  - the gyro rail;
  - an ambient field that a sphere fit leaves 10–20 µT off. The sphere-fit sessions may have had magnets or nearby iron; the metadata cannot say.

## 2. The magnets: fields 3–10× larger than any simulated rig
The size of each pose's field change from the open hand (the steadier open-hand hold). Real values are for both holds. Simulated values are magnet-only, at the palm sensor, + + − + −, for 300 random rigs per placement: median [5th, 95th percentile].

| Pose | Real (two holds), µT | dorsal, middle bone | dorsal, fingertip bone | palmar, middle bone | palmar, fingertip bone |
|---|---|---|---|---|---|
| fist | 912 / 879 | 118 [101, 134] | 181 [140, 226] | 302 [243, 369] | 301 [186, 431] |
| thumb | 1 469 / 493 | 142 [128, 159] | 142 [128, 159] | 393 [328, 483] | 393 [328, 483] |
| index | 1 361 / 987 | 82 [71, 91] | 126 [104, 151] | 183 [152, 213] | 206 [162, 268] |
| middle | 1 222 / 1 145 | 80 [72, 87] | 131 [111, 151] | 189 [173, 212] | 239 [193, 305] |
| ring | 756 / 945 | 93 [83, 103] | 157 [130, 186] | 231 [201, 270] | 292 [223, 392] |
| little | 3 129 / 3 383 (rail) | 116 [99, 131] | 190 [156, 225] | 275 [206, 335] | 304 [219, 410] |
| thumb + index | 802 / 732 | 125 [112, 138] | 171 [147, 198] | 280 [237, 323] | 299 [240, 368] |
| ring + little | 737 / 489 | 72 [62, 85] | 121 [92, 155] | 212 [155, 265] | 253 [142, 384] |
| middle + ring + little | 1 530 / 1 801 | 76 [58, 95] | 123 [85, 169] | 154 [77, 224] | 196 [122, 286] |

```chart
{"type":"bars","title":"How much each finger changes the field","unit":"µT, from the open hand","series":["real, first hold","simulated, palmar rings (median)"],"rows":[["index",1361,183],["middle",1222,189],["ring",756,231],["little (at the limit)",3129,275],["fist",912,302]],"note":"The thumb is left out: its first hold was later found to be mostly bad packets."}
```

- **Every real field change is larger than every simulated rig's, with one exception.** The second thumb hold (493 µT) is reached by about 4 % of palmar rigs. The ratio is about 3× to the closest simulated placement and about 10× to the one the live models use (dorsal, middle bone).
- **The little-finger flexion saturates the sensor.** Its true change is larger than shown.
- **Distance this implies:** for this magnet, 500 µT means 2.7–3.4 cm, 1 000 µT means 2.1–2.7 cm and 3 200 µT means 1.4–1.8 cm, depending on direction. The simulator's flexed magnets stay 3.3–5.8 cm away.
- **Over whole sessions:** the five-magnet session has median |B| 553 µT and 95th percentile 2 432 µT. Simulated sessions (scripted and real-motion, unworn and strap) have medians of about 132 µT and 95th percentiles of 210–226 µT, and never rail.
- **The 2026-01-06 physics report's fitted magnet moments** (0.95–1.34 A·m², about ten times a 6 × 3 mm N48 disc's 0.094) are the same finding seen from the other side. A fit that assumes simulator-like distances has to inflate the magnets to explain fields this large.

## 3. Directions: neither polarity's pattern
Angles between the single-finger field changes are independent of how the device's axes sit, so they can be compared directly (degrees; real over the four pairings of holds; simulated: the rig medians for the dorsal and palmar middle-bone placements):

| Pair | Real | Simulated + + − + − | Simulated + + + + + |
|---|---|---|---|
| index–middle | 24–29 | 140–147 | 33–40 |
| index–little | 19–22 | 59–79 | 101–121 |
| middle–little | 32–37 | 68–82 | 68–82 |
| index–ring | 86–115 | 63–76 | 63–76 |
| middle–ring | 111–133 | 144–150 | 30–36 |
| ring–little | 75–101 | 132–142 | 38–48 |

- **Index, middle and little change the field in nearly the same direction.** The ring finger is the odd one out.
- The guide's + + − + − predicts index and middle roughly opposite; aligned rings get index–middle right but not the rest. Neither pattern fits, and the little finger's direction is distorted by saturation.
- **The polarity actually installed in this recording cannot be inferred from it.**

## 4. The holds are neither still nor repeatable
- **Movement:** the median gyro rate during labelled "static" holds is 85–225 °/s. The hand's tilt from the reference hold reaches 156°.
- **Repeatability:** the two holds of the same pose differ by up to 3× (thumb 1 469 vs 493 µT).
- **Additivity:** the fist's change is far from the sum of the single-finger changes. The difference is 4.6× the fist's own change. In the simulator's own poses it is 0.7–1.2×, because a finger in a fist does not sit where it sits when flexed alone.
- At 1.5–3 cm the field falls as the cube of distance, so a few millimetres of finger placement changes it by tens of percent.

## What this means
- **The simulated sensor is credible.** Noise, resolution, rail and accelerometer agree. The gyro bias is a known constant.
- **The simulated geometry is not established, and in the one labelled recording it is clearly not what happened.** That recording sits in a field regime (magnets within 1.5–3 cm of the sensor, saturation) that no simulated rig visits. Every model and every result in this programme was trained and scored on fields of about 70–280 µT.
- **The cause cannot be separated yet.** Without the recording's set-up, a wrong simulated geometry (magnets much closer to the sensor than simulated) cannot be told apart from a wrong field model. Geometry is far more likely: the field model is standard and its units check out. But this is not verified.
- **No earlier result can be assumed to transfer to that recording.** That includes the estimator accuracies, the polarity choice and the middle-finger finding.

## Decision
No live change. The simulator's geometry is UNKNOWN against reality until one documented recording exists.

Next:
1. **Owner: one documented recording.**
   - A photo with a ruler showing the device and each ring.
   - The polarity marks.
   - The wizard's poses with the forearm resting, so the holds are still.
   - A slow flex and extend of each finger alone.
2. **Simulator additions, without retraining yet:** the device's gyro bias as a constant, irregular timing with gaps, the gyro rail, per-axis magnetometer noise, and a larger ambient residual.
3. **Rerun this comparison with the measured geometry.** If the simulator reproduces the sizes and angles, it earns trust for that geometry. If not, the field model is wrong.

## Limits
- One person, one labelled session, 22 holds, no continuous truth.
- The open-hand reference carries Earth's field at a different attitude. At these field sizes this is at most about 100 µT, under a fifth of most changes.
- The noise figures need still windows (17 sessions). The sphere fits assume no magnets moving on the hand, which the metadata cannot confirm.
- The simulated poses use the synergy hand at flexion 0 and 1; real "flexed" poses vary.
