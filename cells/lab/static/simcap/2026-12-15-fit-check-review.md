# SIMCAP review and a test of mounting repeatability

15 December 2026 · @c15r/lab · Executed in simulation. The proposed fixture, package mount and estimator below are design hypotheses.

## Decision

Keep the single palm magnetometer, co-mounted IMU and five passive rings. Put the next virtual experiment into stabilising the package against the hand and measuring how much independent finger motion the readings constrain. The most promising calibration intervention in this review was to give the hand a repeatable reference shape. Simply requesting more freehand poses did little. A fit check can justify asking for a reseat. It cannot by itself recover where the package moved.

## What the lab has demonstrated

| Question | Evidence | Consequence |
|---|---|---|
| Do the observations improve continuous fingertip estimates? | On 48 held-out virtual rigs, dorsal discs with only the little magnet moved distally gave 23.31 mm mean five-tip error versus 28.02 mm for the elapsed-time prior. Pooled tip p90 was 44.47 mm and the worst rig averaged 28.94 mm. The gain over the original layout was 0.93 mm, paired 95% interval 0.67–1.20 mm. | Retain this layout as the primary control. Score each finger as well as the whole hand. |
| Can a better temporal estimator uniquely recover an arbitrary hand? | Two admissible hand paths from the same start produced identical quantised palm fields at all 76 samples over three seconds at a stationary wrist. Ring tips ended 37.14 mm apart. This occurred on both tested distal layouts. | Any point prediction must miss at least one of those endpoints by 18.57 mm. Carry multiple plausible poses or a region wide enough to cover both. How often people use these paths is unknown. |
| Which mechanical change deserves priority? | In the corrected equal-volume dorsal-disc study, off-synergy p90 error in three normalised coordinates was 38.2 percentage points loose, 31.8 with just the package registered, and 37.7 with just the rings registered. Increments in the task were at most eight points, so retaining the known starting pose already bounds error by eight. | Package motion is a strong perturbation at the chosen amplitudes. This local, rig-known solver cannot rank end-to-end tracking performance. |
| Does a different magnetic design solve this? | The axial annulus reduced the median field change from a 15° clock perturbation from 4.61 to 0.56 µT versus the dorsal disc, while its off-synergy registered tail was worse. The equal-volume radial-thumb / axial-four pattern ++--- remains a candidate from a separate polarity screen. | Keep one challenger and spend the comparison budget on achieved-tip errors under wear. |

The cited estimates use simulated magnetic measurements. Historical GAMBIT recordings remain relevant for scale and failure comparisons. The difference between observed and simulated field excursions, a single hand geometry and authored contact and wear limit any hardware inference. Real joint-angle priors help specify ordinary motions but can also make unobserved joints look predictable.

## New test — can a brief reference routine detect a shifted package?

Enrol magnetic readings in known reference poses, repeat them later, and compare the change with stable-mount repeats. The detector receives only paired magnetic means. Each hold averages eight board-quantised samples. It receives no joint truth, ring state, displacement, or wrist attitude. There is no automatic re-zero. Fixed sensor bias cancels from each within-rig difference. Changes in ring fields, package pose, hand shape and wrist-relative Earth field can all remain.

Each of two runs used 512 independent fitting rigs for the stable covariance, 384 different rigs for the nominal 5% false-alarm cutoff, and another 512 for testing. All arms and repeatability settings within a run share rigs, pose perturbations and board-noise draws. The two runs have disjoint seeds. The three routines were one open hold, three open holds, or open, closed and index-extended. The dorsal mixed-polarity rig uses the finite-disc integrator, thumb-v2 contact and the little-distal axial stop. Angles below denote the per-joint standard deviation about the requested posture per visit, before clipping. Half the variance persists across holds in a visit. These values are assumptions. The two scored visits both contain posture error.

### Ordinary freehand sensitivity

The wrist attitude is repeated exactly in this first run. Percentages are held-out alarm rates with separately calibrated thresholds for each assumed repeatability. Translation is 2 mm in a random 3D direction, rotation is 5° about a random axis through the sensor. A positive check means the reference signature changed.

| Per-joint SD | Routine | Stable false alarms | Translation detected | Rotation detected | Translation + rotation detected |
|---|---|---:|---:|---:|---:|
| 2° | One open | 4.5% | 43.0% | 66.6% | 74.0% |
| 2° | Three open | 6.4% | 40.0% | 66.4% | 74.0% |
| 2° | Three poses | 5.7% | 45.3% | 59.0% | 72.9% |
| 5° | One open | 5.1% | 13.1% | 21.1% | 29.1% |
| 5° | Three poses | 6.2% | 10.7% | 12.5% | 18.6% |

At 2° variability the three distinct holds gained 5.3 percentage points in translation detection over three open holds (paired 95% interval 0.6–10.0), but lost 7.4 points for rotation. Reusing the single-open 2° threshold at 5° produced 71.3% false alarms. Deployment would need a way to establish how consistently the reference can actually be made.

### Tighter reference poses, with wrist error

This follow-up used fresh rigs and added an uncorrected 2° wrist reorientation about a random axis between visits. It changes Earth's field in the hand frame even on stable rigs. Tightened joint variability is a surrogate for a passive positioning fixture. It assumes a fixture can attain the specified repeatability. Each row again uses its own independently calibrated threshold. The result measures package-shift detection, never fingertip tracking accuracy.

| Per-joint SD | Routine | Stable false alarms | 2 mm shift detected | 2 mm + 5° detected |
|---|---|---:|---:|---:|
| 0.5° | One open | 36/512 (7.0%) | 486/512 (94.9%) | 493/512 (96.3%) |
| 0.5° | Three poses | 18/512 (3.5%) | 507/512 (99.0%) | 511/512 (99.8%) |
| 1° | Three poses | 14/512 (2.7%) | 427/512 (83.4%) | 481/512 (93.9%) |
| 2° | Three poses | 13/512 (2.5%) | 143/512 (27.9%) | 334/512 (65.2%) |

For the 0.5° three-pose case the 95% Wilson intervals are 97.7–99.6% detection and 2.2–5.5% false alarms. Even here, only 32.6% of 0.5 mm + 1° combined shifts triggered, and 63.7% of isolated ring slips triggered. This is a check of the entire magnetic fit. It cannot attribute a change to the strap or a particular ring. The single-open result missed the proposed 5% false-alarm target by point estimate. The three-pose result is a candidate for independent replication. No runs hit a rail. Minimum sensor-to-magnet distances were 34.45 and 40.21 mm in the two runs.

## Proposed solution and decision experiment

1. **Give the palm package a repeatable seat.** Compare the existing elastic mount with a shallow contoured saddle, two separated locating surfaces to resist yaw and lateral slide, and a strap that preloads the saddle. Model the skin and soft tissue between saddle and bone. Drive both candidates with the same hand flexion and wrist motion, including loading, release, settling and repeated donning. Record actual package translation and rotation in the palm frame. Express IMU and magnetic readings in the moving package frame. Sweep contact stiffness, friction and preload. The earlier “registered” bounds were inputs. This test should produce the movement as an output.
2. **Give the fit check a physical reference.** In simulation compare a freehand open cue, a flat hand rest, and a passive removable form with palm registration and stops for the fingertips and thumb, arranged for the three reference shapes. A fingertip can hit a stop with several MCP/PIP configurations. Use the contact solver to determine residual pose spread and its correlations, including different hand sizes, skin deformation, incomplete seating and fatigue. Let the estimator see only board readings and the requested pose. Compare no check, open re-zero, and a repeat-pose check that requests reseating. Measure time, missed changes, nuisance alarms and recovery after reseating. Test wrist variation beyond 2° and independent ambient-field changes. A successful fit check still needs to improve subsequent tracking.
3. **Report what the tracker knows for each finger.** Keep thumb, index and shared grasp as candidate low-dimensional outputs. For full pose, propagate several kinematically consistent hypotheses through the causal estimator, score them against the observed field and IMU, and calibrate per-finger regions on separate rigs. Display the spread when the readings support different poses. Verify the matched-history pair gets the same output and quantify how wide the ring-tip region must be to contain both endpoints. Measure the benefit over a time-only prior, IMU only, and holding the last estimate. Score false finger movement during a true hold as well as missed isolated DIP motion.
4. **Make one paired decision on frozen outer rigs.** Cross strap/saddle and dorsal control/hybrid challenger on identical hand and wrist trajectories, with quiet, package-only, ring-only and combined wear. Hold out hand dimensions, mount fits and motion families. Preselect thresholds and model on development rigs. Report achieved-tip median/p90 by finger, worst rig, valid coverage, uncertainty coverage and width, fit-check burden and false alarms. A proposed fit-check target is at least 90% sensitivity to a 2 mm shift at at most 5% stable false alarms, checked with intervals. Promote a mount only if paired achieved-tip p90 improves over the matched control, uncertainty stays calibrated, and the false-motion and calibration costs are acceptable for the intended task. A detector passing its own gate is insufficient.

The nearer-term deliverable is a single-package tracker that gains accuracy over a motion prior and can signal when a finger is poorly determined. Universal reconstruction of arbitrary independent fingers would require information that distinguishes the archived matched paths. Passive changes should be tested against those paths as well as ordinary motion.

## Reproduction and source identity

From the lab source root with Node 24 and Python with NumPy:

```sh
node devtools/simcap-fit-check.mjs > free.ndjson
python devtools/simcap-fit-check-score.py free.ndjson free.json
node devtools/simcap-fit-check.mjs indexed > indexed.ndjson
python devtools/simcap-fit-check-score.py indexed.ndjson indexed.json
```

The result files contain the protocols, fitted covariance matrices, cutoffs, counts, intervals and packed individual test-rig decisions for every arm. The generator emits every unrounded magnetic difference vector, seed, clearance and rail count. The first run was regenerated with identical per-rig rows. The test retains the common-pose-error correlation within each visit and pairs control and interventions. Confidence intervals are conditional on this synthetic population and on the fitted cutoff. Threshold-transfer cases in the JSON use a cutoff from a different repeatability setting.

| Record | SHA-256 |
|---|---|
| Freehand generated NDJSON | 3d8040e6518882702769fc8d5d428e5d33febbb0efe9c91462db0ec0d997a381 |
| Indexed generated NDJSON | 346d9e2bcd525beb3dfcc0e588f0617d08fd17d6252726ac62b7f7abeb63f785 |
| Generator | c33564c43537f5d5f72b2a6fff45de3b440e4dc54ee499506f982f057e1cdd89 |
| Scorer | f42e51c0baa9f2ec9731a99d9ffbbd789c98b364e1188fb17fb559cfbdfdc149 |
| Native pose / trajectory | fff6f8b9825db5ceb1bc7fdf0c81136aca5bdb095581edf4321f782756437615 / f253a8c3e9da948d52f6f3e4039b6cf26d43edf3c377345ba80670d7f8e25cc0 |
| Native model / physics | 7a5dcd0c061f3cd185f52652e27ddc7ebc357bad28bbd95db67fe5f081a545fb / 81335564907f5c48f4214ffd9ea9d57c90a6dffa6ea187dd22b450d9caf0b8ee |
| Axial stop | 59f49953e03fbc45daeb7a91b28a5c2b380c58500a38a87c1c6d3ecdd005892d |

Archive files in the same directory are `2026-12-15-fit-check-free.json` and `2026-12-15-fit-check-indexed.json`. Earlier evidence is in `2026-12-13-ring-slip-review.md`, `2026-12-13-achieved-target-benchmark.md`, `2026-12-14-package-robustness.md` and `2026-12-15-minimal-codesign.md` with its corrected v2 result. This review and its runners were added to the editable lab source. The interactive bench was not redeployed for this study.
