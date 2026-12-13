# SIMCAP progress review · 13 December 2026

The single-palm design has a working virtual training and evaluation loop. Moving only the little-finger magnet to the distal phalanx again gave the lowest five-tip error among the four tested layouts. Moving only the ring magnet gave the best ring-tip result. Moving both lowered accuracy relative to little-only on the whole-hand objective. The matched-path experiment below identifies a limit on arbitrary pose estimation that holds even with a known rig and a complete history.

## Placement decision

Each of 48 previously unseen rigs performed the same motion with each layout. Every distal magnet used the existing polarity and a nominal offset of +2 mm toward the fingertip, with randomized mounting and wear. The predictor saw raw wrist IMU and palm magnetometer samples, time since the opening cue, and causal features derived from these. Performance is in millimetres of Euclidean distance between estimated and achieved fingertip positions in the palm frame.

| Layout | Five-tip mean | Ring-tip mean | Little-tip mean | P90 across tips | Worst rig mean |
|---|---:|---:|---:|---:|---:|
| Original | 24.24 | 30.58 | 18.71 | 46.23 | 29.49 |
| Little distal | 23.31 | 29.19 | 16.14 | 44.47 | 28.94 |
| Ring distal | 24.00 | 27.50 | 19.41 | 44.69 | 30.76 |
| Both distal | 23.84 | 28.42 | 17.47 | 45.23 | 28.30 |

Little-only gained **0.93 [0.67, 1.20] mm** in mean whole-hand accuracy and **2.56 [2.12, 3.03] mm** on the little tip. Ring-only gained **3.08 [2.24, 3.90] mm** on its own fingertip, with a whole-hand gain of 0.24 [-0.12, 0.61] mm. Intervals resample the 48 complete rigs 10,000 times. They measure sampling variation within this simulator. The earlier little-tip improvement was 2.18 mm [1.62, 2.73] on a separate 36-rig test with correlated distal motion and fixed wear checkpoints. The present test changes the corpus and estimator, so compare the placement contrast within each run.

The time-from-open population prior scored 28.02 mm against 23.31 mm for little-only. On independent end-joint trajectories, little DIP mean absolute error was 16.96° against 18.60° for the prior. Ring DIP error with the little-only layout was 18.52° against 18.12°. Good fingertip averages can coexist with little information about a particular joint.

## Slips while the hand moves

We branched each 16-second replay at a seeded time from 5 through just under 9 seconds. One branch adds an abrupt mount slip on the ring or little finger, the other continues with the same creep. Both have identical achieved poses, wrist motion, sensor-noise draws and pre-event observations. The little-only model’s predictions for the two branches differed by a mean **3.11 mm at the event**, p90 5.84 mm, across fingertips. Average post-event error against truth increased by 0.27 mm [0.11, 0.45]. One records an instantaneous tracking disturbance; the other averages signed changes in error over the remainder of the motion.

A geometric check found that an unconstrained distal mount could pass its phalanx tip on one test rig. This experiment bounds axial displacement to keep the disc centre at least one disc radius inside either segment end. Across 34,080 scored test motion frames (48 rigs × two motions × 355 frames), the ring/little stops engaged on 358/3034 frames respectively, counting a frame once if either wear branch hit the stop. This is an authored axial limit. Rotation, comfort, skin friction, neighbouring finger contact and the palm sensor fastening still need physical modelling. A 16-second event replay observes the onset and early response. Settling in the wear model takes minutes.

## Can the full history disambiguate arbitrary positions?

For each of 12 new virtual mounts, one hand held a pose while the alternative hand curled the ring finger and smoothly adjusted the index, middle and little fingers. The wrist stayed still. Starting from the same pose, the solver maintained a matching three-axis field at every 25 Hz sample for three seconds. All 12 runs completed for both the little-only and both-distal layouts. All 76 noiseless quantized readings matched in each run. The maximum clean residual across all runs was 9.9e-09 µT. Peak joint speed was 12.5°/s, and the closest magnet was approximately 58.4 mm from either observation site. This construction respects joint limits and the simulator's thumb contact response. Full inter-finger collision and tendon mechanics remain unvalidated.

The two ring fingertips finished **37.14 mm apart**. For any single position estimate from those identical input histories, one endpoint error must be at least 18.57 mm. This is a counterexample inside the current model; it does not establish how often such paths occur in human motion. A diagnostic observation 28 mm away saw endpoint field differences of 5.41–11.10 µT for these same pairs. This site did not participate in the solver or model training. Its reading distinguishes these pairs in the ideal calculation. Its full-pose benefit and tolerance to calibration error remain open.

## Review of the programme

- **Forward simulation.** The lab generates deterministic motion and finite-disc magnetic fields, per-mount wear, IMU and quantized measurements, achieved joint angles and palm-frame tip labels. The contact-adjusted thumb export passed the separate 2,000-frame reconstruction check. This supports supervised training and repeatable interventions. Single hand dimensions, authored movement timing, the fixed ambient field and incomplete contact mechanics limit transfer.
- **Calibration and learning.** The previous audit removed true simulated heading and sensor gain from default reference preprocessing. Five held references did little for fingertip prediction in that benchmark, while short causal magnetic features plus an opening reference improved validation error here. Those features were tested together. Neither result identifies the best calibration routine in wear. Historical recordings were unused in these new studies and retain their scale-comparison role.
- **Observability.** Ring placement has a reproducible effect on accuracy. The lowest mean error, the most accurate individual finger, and the smallest worst-rig error need not select the same design. A stronger hand prior can reduce typical error while leaving multiple poses consistent with one reading. Earlier three-coordinate and discrete handshape scores answer narrower questions than independent-joint tracking.
- **Proof-of-concept status.** A virtual proof exists for generating labelled continuous measurements, comparing layouts under controlled nuisance changes, and estimating some pose information above a population prior. A virtual proof of accurate arbitrary-finger recovery with a single palm sensor remains open and the exact matched histories rule out unique full-pose recovery throughout this plant.

## Next experiments in order

1. **Keep little-only as the primary one-sensor control.** Train a kinematically constrained predictor that returns a range of plausible joint angles or fingertip regions. Test its coverage and width on independent distal motions, static holds and the matched paths. Compare with a prior-only model and the achieved-tip baseline, and report results by finger and worst rig.
2. **Measure the value of one additional spatial reading in simulation.** Replay the same paths and natural motions with a second virtual palm site. Compare A alone, A+B and a difference-only feature under sensor-package slip, relative alignment error and common-field changes. Judge held-out tail error and removal of ambiguities before making a hardware decision.
3. **Vary the hand and mounting mechanics.** Hold out hand dimensions, ring fit and wrist-to-package alignment together. Replay repeated slips through the full settling period, add local field gradients, and verify timestep invariance. Use historical hardware readings only to compare field and noise scales. Re-rank layouts before another fine offset or polarity search.

## Reproducibility

Baseline lab tree ed35c6b150ad2a56929d770568886c213fb0af86ab1586ff4b11ede957961174. The two generator scripts and scoring script are included in the same revision as this note. No new physical data or trained weights are required. Generate the binary corpus offline, then score it with Python and NumPy.

```sh
node devtools/simcap-ring-slip.mjs /tmp/simcap-four-way
OPENBLAS_NUM_THREADS=2 python devtools/simcap-ring-slip-score.py /tmp/simcap-four-way ring-slip.json
node devtools/simcap-matched-paths.mjs matched-paths.json
```

96 train, 24 validation and 48 test rigs. Each performs both the original motion and independently timed 0–80° distal motion on all four long fingers. The thumb and wrist follow the paired background trajectory. Three background coupling families rotate by rig. Every trial starts with one second open. The original and slip branches share all noise draws. The stressed digit alternates between rigs. Training uses one wear branch per rig, validation and test evaluate both. No rail exclusions. The frame-matched test includes 68,160 rows per layout. Frames from the same rig share conditions and count as one unit for uncertainty.

The estimator is ridge regression on linear and 384 fixed tanh features, standardized from training only. Validation selects the penalty for each layout and one common feature policy across layouts. The selected policy adds differences from the first 20 magnetic samples and from 3 and 10 samples earlier to elapsed time, current magnetometer, gyro and accelerometer. The paired placements were specified before testing. Outputs are direct regression targets and can violate hand geometry. The independent distal trajectories are synthetic stress motions. Package position, sensor timing and field gradients are fixed in this test.

[Full placement and wear results](/simcap/a/2026-12-13-ring-slip.json) · [All matched-path attempts](/simcap/a/2026-12-13-matched-paths.json) · [Previous achieved-target benchmark](/simcap/a/2026-12-13-achieved-target-benchmark.md)
