# SIMCAP · package and ring robustness screen · 14 December 2026

Evidence: executed synthetic local diagnostic; no physical captures. Extends [sensor translation](/simcap/a/2026-12-13-evening-review.md) and [ring slip and matched paths](/simcap/a/2026-12-13-ring-slip-review.md). Corrected thumb v2, current finite-disc field and existing segment override. Keep little-distal as the control for independent distal recovery, not a claim that it is optimal for three-coordinate tracking.

## Method
Run `node devtools/simcap-package-robustness.mjs > /tmp/package-robustness.json`. The saved JS was re-executed against the fetched plant sources; full trial errors in `devtools/data/package-robustness-2026-12-14/` (24 files, 16 rigs each). [Compact machine-readable results](/simcap/a/2026-12-14-package-robustness.json), including source hashes and parameters.
- 32 screen rigs (140001–140032), 64 separate test rigs (141001–141064), paired across both ring sides, original and little-distal placements, and eight observation layouts. One independent local pose transition per rig, uniform start q in [.15,.85]^3, independent delta in [-.1,.1]^3. 3 coordinates (thumb, index, grasp); exact synergy, not full pose.
- Initial ring clock ±15°, tilt ±12°, slide ±2 mm, radius 7±1 mm; little distal +2 mm with slide bound. After the baseline, a randomly selected ring may slip by up to ±15° clock, ±5° tilt, ±2 mm axial, ±0.5 mm radial. Authored bounded perturbations, not population estimates. Slide/radius clamped; no validated mechanical fit.
- Package translation exactly 2 mm in random unit direction; rotation exactly 5° around random unit axis, about nominal A. All sensors on one rigid package; coordinates rotate with it, including 50 µT fixed-in-hand ambient vector of randomized direction. This does not simulate an IMU, relative wrist motion or Earth estimation. No sensor gain/offset differences. Final samples have 0.5 µT Gaussian noise and 100/1024 µT quantization; baseline noiseless but quantized. Matching noise across four disturbance arms at each site. Both sensor readings have independent noise, differential uses their actual difference.
- Oracle baseline q and rig, finite-difference Jacobian at starting pose with step .001; estimate incremental delta by ridge least squares (JᵀJ+25I)^−1 Jᵀ ΔB, clip q to [0,1]. Fixed ridge, same for all, not an optimized or nonlinear solver. Nonlinearity causes even quiet errors. The experiment probes sensitivity, not achievable performance limits or deployable absolute inference.
- Six possible single sites in mm: A=(0,33,10), radial=(-18,33,10), ulnar=(18,33,10), proximal=(0,17,10), distal=(0,49,10), raised=(0,33,18); joint AB adds (28,33,10); ABdiff discards common field. Select one-sensor site by screen combined p90 only; do not reselect on test. All evaluated trials valid under 6 mm field-distance exception and conservative 3199 µT final-value threshold. No exclusion in this run. No time series, repeated slips or settling.
 
## Results
Held-out p90 absolute coordinate error (percentage points, pooled 192 coordinate errors per group); smaller is better.

| Rings | A quiet | A package | A ring | A combined | AB combined | ABdiff combined | screen-selected single site (test combined) |
|---|---:|---:|---:|---:|---:|---:|---|
| dorsal original | 8.1 | 26.8 | 16.0 | 29.6 | 25.3 | 58.1 | A 29.6 |
| dorsal little distal | 10.0 | 27.5 | 17.6 | 27.7 | 24.3 | 51.3 | A 27.7 |
| palmar original | 10.0 | 36.4 | 28.6 | 43.4 | 28.9 | 66.6 | raised 41.8 |
| palmar little distal | 13.4 | 39.4 | 25.9 | 39.4 | 26.6 | 58.5 | proximal 32.6 |

A dual joint measurement reduces combined p90 vs A in all four groups (12–33% relative), but does not solve robustness; differential-only is consistently worse. Package-only error exceeds ring-only p90 in every A group at these chosen amplitudes; this is not an empirical ordering of real wear. Palmar stronger fields do not confer robustness here. Proximal site improves palmar little combined p90 from .394 to .326 on independent seeds, but selected on a small screen; no layout promoted. Raised palmar-original selection barely transfers. Existing dorsal A remains the one-sensor control in both dorsal groups. No uncertainty interval; descriptive paired screen, not a confirmatory trial. Comparison of 6-channel and difference-only includes different measurement noise and regularization scaling.

## Next
1. Port package perturbation into the matched continuous achieved-tip replay, including actual package IMU orientation relative to hand and correlated rotation/translation, repeated events and settling. Match all noise draws; baseline, package-only, ring-only, combined; expose positions and axes to renderer truth only. Evaluate one sensor, two joint readings and difference-only, plus a nuisance-aware estimator. Freeze calibration and test fresh rigs.
2. Separate 0/.5/1/2/4 mm and 0/2/5/10 degree amplitude sweeps, then stress package motion correlated with flexion. Report per-digit tail and worst-session errors, not merely mean; include no-motion negatives. Compare package re-zero vs no re-zero.
3. Retain original and little-distal single-sensor controls. Broader location optimization must include clearance/physical envelope, ring fit, model error, equal magnetic material and anatomy variability; don't use this local diagnostic alone to select hardware.
4. Keep second observation virtual until it earns its complexity on independent continuous replay and uncertainty coverage. Compare estimation vs matched-path counterexamples.

No live renderer, physical plant or estimator modified in this study. Historical recordings unused. Initial large write failed; results regenerated from the saved runner and stored in bounded chunks; all 24 raw partitions verified present after retry.
