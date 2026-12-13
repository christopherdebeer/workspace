# Continuous fingertip recovery and ring placement · 13 December 2026

One palm magnetometer, one wrist IMU, and five finger magnets. All motions, sensor samples and wear in this study are generated offline. The first placement change to pass the paired inverse test moved the little-finger magnet from the middle to the distal phalanx, 2 mm toward the fingertip from the distal segment midpoint before remount offsets. Across 36 fresh matched rigs, mean little-tip error fell by 2.18 mm (95% paired rig bootstrap 1.62–2.73). Mean error across five tips fell by 0.84 mm (0.51–1.19). Distal placement is a candidate for the next virtual experiment. Whole-hand accuracy is still about 25 mm on these trajectories.

## What the targets mean

The session exporter now records five fingertip XYZ positions in the palm frame, in millimetres, using the bones that generated the magnetic sample. It records the thumb's achieved swing, abduction, pronation, MCP and IP plus four angles for each other digit. The 21 angles describe the generated geometry. The thumb angles share three commanded degrees of freedom and the contact response. The original 19 commanded angles and three normalized coordinates remain available. No model input contains these labels. A forward-kinematic check reconstructed the exported thumb tip on 2,000 independent-hand frames, including 1,268 contact frames. Maximum discrepancy was under 0.000001 mm. This checks internal consistency. Hand lengths and the contact response remain authored.

## What a palm sensor can recover

96 training rigs, 18 validation rigs and 30 held-out rigs, with disjoint seeds. Dorsal mounts, mixed polarities, fixed hand dimensions, tight/natural/independent coupling. Each session starts open and runs for 16 seconds at 25 Hz. Calibration precedes wear. Testing covers fresh mounts and mounts at virtual 30 and 120 minutes. Each rig contributes 355 scored frames after 1.8 s warmup, 10,650 test frames total. No scored window hit a rail or the 6 mm clearance threshold. About 68% of test frames had simulated thumb contact.

| Inputs | Mean tip error, mm | 90th percentile, mm | Mean angle error, degrees |
|---|---:|---:|---:|
| Elapsed time from open only | 29.93 | 52.17 | 11.19 |
| IMU history | 30.29 | 53.54 | 11.40 |
| Current magnetic reading | 26.47 | 49.26 | 9.93 |
| Current magnetic reading + IMU | 25.96 | 49.20 | 9.77 |
| Magnetic + IMU history | 26.14 | 49.29 | 9.77 |
| History + raw calibration references | 27.11 | 50.88 | 10.02 |
| History + estimated Earth-corrected references | 27.03 | 49.92 | 9.92 |
| History + oracle Earth-corrected references | 27.04 | 49.93 | 9.92 |

Metric is Euclidean error per tip, pooled across fingers and frames. The current fused model gained 3.97 mm over the time-only prior (95% paired bootstrap 3.14–4.79). Mean errors from thumb through little were 16.99, 27.58, 31.10, 33.48 and 20.67 mm. Worst rig averaged 30.31 mm. Normalized thumb/index/grasp MAEs were .184/.195/.172. Per-finger 90th-percentile radii from validation were 29/49/56/60/39 mm, covering 89.6%–92.1% of held-out tips by finger. These wide radii quantify marginal errors across rigs and poses.

All variants have elapsed time, capped at 4 s. Histories use lags of 0, 1, 3, 7 and 15 samples. Each model has direct linear inputs and 384 fixed nonlinear tanh features, standardized from training alone; ridge strength is selected on validation mean tip distance. Outputs are direct regressions, so individual predictions can violate joint or bone-length constraints. The current magnetic-only model had the lowest validation error. Model comparisons here apply to this baseline family. Earlier synergy-coordinate models have different targets and scores.

The five reference poses are each held across four simulated wrist orientations, eight samples averaged at each. Within-hold field differences fit unknown heading, heading drift and axis gain. The fitter receives measured fields, validity flags, group/time and simulated IMU attitude estimates. The oracle comparison alone receives exact heading and gain. Estimated and oracle reference vectors differed by 0.087 µT RMS on test rigs. The calibration generator gives perfect tilt, linear yaw drift, fixed Earth field and constant pose within a hold. Raw, estimated and oracle variants all score worse here than current sensors alone. Shifting the magnetic history half a session while keeping IMU and references in place raises the estimated-reference model's error from 27.03 to 36.48 mm. This is a destructive control on timing. Historic context archives use a different calibration protocol.

## Wear and an exact ambiguity

Another 18 rigs replay the same pose, wrist, noise draws and calibration at three wear checkpoints. The change in readings averaged 11.13 µT after 30 minutes and 19.05 µT after 120. For current magnetic + IMU inputs, mean error was 23.82, 23.74 and 23.96 mm. The paired 120-minute increase was 0.14 mm (95% interval −0.41 to +0.58). These checkpoints test persistent mount displacement. Slips during motion, independent sensor-package movement, local magnetic interference and changing hand dimensions deserve separate tests.

With the rest of the hand held near open, moving the little DIP from 0° to 80° displaced its tip 19.28 mm. The noiseless palm field was identical at every 1° increment, at all three wear checkpoints. The moving joint is beyond the existing magnet. Identical wrist motion and sensor-noise draws also give identical input histories for these two motions. At least one of the two endpoint errors must be at least 9.64 mm for any single point estimate given that history.

## Choosing a placement and testing its effect

We screened the middle and distal phalanges, offsets of −2, 0 and +2 mm, and both little-magnet polarities. Each configuration saw the same 24 rigs × 24 background poses at 120 virtual minutes. Holding the other digits fixed, bending the little DIP from 30° to 50° produced a median 0 µT on the middle segment. Distal medians were 7.37, 8.05 and 8.55 µT as the offset moved toward the fingertip. Flipping polarity reversed the isolated response and preserved its magnitude. At distal +2 mm with the existing polarity the median whole-hand wear displacement was 15.12 µT. That comparison concerns field magnitudes. Their directions and time courses can differ.

We selected distal +2 mm with existing polarity for a paired end-to-end test. Each layout received its own current magnetic + IMU model. Both used the same training/validation rigs, 36 new test rigs, and identical motions, nuisance and sample masks between layouts. The test rigs were balanced across three wear ages and three coupling families.

| Held-out quantity | Existing middle segment | Distal +2 mm | Paired improvement, 95% interval |
|---|---:|---:|---:|
| Five-tip mean distance | 26.08 mm | 25.24 mm | 0.84 mm [0.51, 1.19] |
| Little-tip mean distance | 20.47 mm | 18.29 mm | 2.18 mm [1.62, 2.73] |
| Little-tip 90th percentile | 37.20 mm | 35.46 mm | — |
| Little DIP mean absolute error | 7.77° | 6.68° | 1.10° [0.79, 1.38] |

Sampling uncertainty resamples entire test rigs (10,000 draws). It excludes uncertainty in the simulator and fixed model family. Motion draws still correlate joint flexions even in the independent-finger regime. A single moved ring improves one digit. It establishes neither globally optimal polarity nor arbitrary pose recovery. Wear parameters are hypothetical and physical fit of a distal mount is unverified.

## Next virtual decision

Screen a distal ring on the ring finger, currently the least accurate fingertip, then test little + ring together against each alone. Rank layouts by held-out whole-hand and worst-finger error, including independent distal motion, matched confusable poses, variable hand dimensions and mid-trajectory slip. Retain the present single-palm layout as the control. A geometry-constrained predictor should report uncertainty along directions that still produce indistinguishable readings.

## Reproduction

Run in the lab source checkout with Node and Python/NumPy. Output directories may be temporary. Data generation runs on simulation time.

```sh
node devtools/simcap-target-check.mjs
node devtools/simcap-target-bench.mjs /tmp/simcap-achieved
OPENBLAS_NUM_THREADS=2 python devtools/simcap-target-score.py /tmp/simcap-achieved benchmark.json
node devtools/simcap-distal-screen.mjs > screen.json
node devtools/simcap-placement-replay.mjs /tmp/simcap-placement
OPENBLAS_NUM_THREADS=2 python devtools/simcap-placement-score.py /tmp/simcap-placement placement.json
```

[Target errors, calibration, coverage, wear and per-rig scores](/simcap/a/2026-12-13-achieved-target-benchmark.json) · [All 12 placements](/simcap/a/2026-12-13-distal-screen.json) · [Paired placement replay](/simcap/a/2026-12-13-placement-replay.json)
