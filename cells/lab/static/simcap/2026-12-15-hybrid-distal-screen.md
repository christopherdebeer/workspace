# Which hybrid ring should move distally?

15 December 2026 · Executed virtual follow-up to the [continuous tracking study](/simcap/a/2026-12-15-seat-tracking.md).

Moving the ring-finger annulus to its distal phalanx made an isolated 15° ring end-joint movement detectable in **86.8%** of held-out cases. The little-only distal control detected **4.0%**. The relocated rig alarmed on **4.4%** of stationary fingers under the same package disturbance. The achieved ring tip moved a median **4.72 mm**. Carry ring + little into the next continuous achieved-tip comparison, with little-only as the control. The ranking applies to a single moving digit with the other commanded joints held.

| Additional distal annulus | Detection on its digit, little-only control | Detection after relocation | Quiet false alarms after relocation | Median clean field change after relocation | Paired detection gain, 95% rig interval |
|---|---:|---:|---:|---:|---:|
| Index | 9.7% | 79.3% | 3.4% | 9.38 µT | 69.6 pp [66.3, 72.9] |
| Middle | 4.0% | 76.0% | 3.6% | 7.56 µT | 72.0 pp [68.4, 75.4] |
| Ring | 4.0% | 86.8% | 4.4% | 9.42 µT | 82.8 pp [80.3, 85.3] |

**Method.** The single-site hybrid uses a radial thumb disc, four equal-volume axial annuli, ++--- signs and the little-distal placement from the tracking study. Three candidate cases shift one additional annulus to the distal segment midpoint plus 2 mm, with remount variability and a conservative axial stop. Positions follow native thumb-v2 and finger geometry with varied hand scale and digit lengths. All other segments and polarities are paired. There is no hardware capture.

Each of 128 calibration rigs and 128 disjoint test rigs supplied eight backgrounds. Test cases move one joint by +15° or −15° from an interior starting pose. Each follow-up measurement also applies a 0.5 mm palm-package shift and 1° angular perturbation in random directions, even in the stationary control. The wrist is held, ambient is fixed within the pair, and each visit averages eight noisy quantised samples. The detector thresholds the magnitude of the observed field difference against the 95th percentile of that layout's quiet calibration data. It receives no finger identity or pose labels. All layouts share noise draws, hand and movement. Paired intervals resample whole test rigs 5,000 times with NumPy seed 825; they are conditional on the calibration thresholds.

The clean median field changes for index, middle and ring DIP motion were zero with little-only placement. Some index motions can still affect the complete hand field in the contact-adjusted plant. The lower bound on a measurable field change depends on the rig, hand posture and nuisance amplitude. This screen tests whether a change can be detected; it does not establish which finger moved from an unknown starting posture, accuracy in millimetres, simultaneous independent recovery, physical annulus fit or reliable wear correction. Earlier radial-disc work found that adding a distal ring could improve that digit while worsening the whole-hand mean. Keep the existing matched-history challenges when testing the new hybrid layout.

Run `node devtools/simcap-hybrid-distal-detection.mjs > result.json` at the lab source root. Calibration seeds 320001–320128 and outer seeds 321001–321128. The [result record](/simcap/a/2026-12-15-hybrid-distal-detection.json) contains the thresholds, per-digit summaries and all per-rig detection rates. Runner SHA-256 `b7cebf74cd3e437698c3d50fee9da75595d8266acbb2af494ab754a27675ed92`; result SHA-256 `44992c372a393b37b86f7ace46b527723381878a87c58bc8b8f4c65f9b13f038`.
