# SIMCAP — research archive
Created: 2026-12-12. Last updated: 2026-12-15.
This is the canonical raw Markdown entry point for research agents and future chat sessions. Cell @c15r/lab (lab-8928acf3), directory static/simcap/. Read this index and research-programme.md before modifying the experiment. Links use stable raw asset routes. Every dated note remains available; the index and active programme are maintained.

| Date (UTC) | Record | Evidence type |
|---|---|---|
| 2026-12-12 | [Research history, Muse/Tactile/Mochi context, owner direction](/simcap/a/2026-12-12-research-history.md) | Retrospective, reported historical, source inspection |
| 2026-12-12 | [Magnetic Observatory v0.1: method, results, limitations](/simcap/a/2026-12-12-observatory-v0.1.md) | Executed synthetic |
| 2026-12-12 | [Full v0.1 raw result JSON](/simcap/a/2026-12-12-observatory-v0.1-results.json) | Configs, counts, confusion matrices |
| 2026-12-12 | [Active research programme and note protocol](/simcap/a/research-programme.md) | Living plan |
| 2026-12-12 | [Observatory review, per-finger results and six-pose calibration hypothesis](/simcap/a/2026-12-12-observatory-review.md) · [calculations](/simcap/a/2026-12-12-observatory-review.json) | Deployed desktop UI observed; synthetic checks executed |
| 2026-12-12 | [Physical bench v0.2, GAMBIT replay and geometry search](/simcap/a/2026-12-12-physical-bench.md) | Recorded within-session holdout, executed synthetic checks |
| 2026-12-12 | [Rail and matched-wrist sensitivity checks](/simcap/a/2026-12-12-replay-controls.md) | Recorded; zero fully matched compound frames |
| 2026-12-12 | [Critique of v0.1 and v0.2: signal scale, nuisance design, anchor coupling](/simcap/a/2026-12-12-critique.md) | Source inspection, executed synthetic (v0.1) |
| 2026-12-13 | [20-remount calibration comparison](/simcap/a/2026-12-13-remount-study.md) | Executed synthetic and real design-rank check |
| 2026-12-13 | [Post-calibration sensor mismatch](/simcap/a/2026-12-13-sensor-mismatch.md) | Paired synthetic stress test |
| 2026-12-13 | [Virtual clock and multirate sampling](/simcap/a/2026-12-13-virtual-clock.md) | Executed synthetic |
| 2026-12-13 | [Synthetic training corpus, decoder and exposure refinement](/simcap/a/2026-12-13-training-corpus.md) | Executed simulation and held-out synthetic rigs |
| 2026-12-13 | [Progress and direction review; tinyNeDO applicability](/simcap/a/2026-12-13-direction-review.md) | Archive and source review, no new runs |
| 2026-12-13 | [Independent magnet layout and wear search](/simcap/a/2026-12-13-wear-layout.md) | Executed synthetic screen and moving-wrist transfer |
| 2026-12-13 | [Continuous observability review](/simcap/a/2026-12-13-continuous-observability-review.md) | Source review and independent numerical diagnostic |
| 2026-12-13 | [Continuous hand pose: observability, solver, tracking, calibration, training-data generator](/simcap/a/2026-12-13-continuous-pose.md) · [observability](/simcap/a/2026-12-13-continuous-observability.json) · [solve](/simcap/a/2026-12-13-continuous-solve.json) · [tracking](/simcap/a/2026-12-13-continuous-tracking.json) · [calibration](/simcap/a/2026-12-13-continuous-calibration.json) | Executed synthetic |
| 2026-12-13 | [One sensor + IMU: synergy hand, IMU model, filter, training-data generator](/simcap/a/2026-12-13-single-sensor.md) · [study](/simcap/a/2026-12-13-single-sensor.json) | Executed synthetic |
| 2026-12-13 | [Ring magnet designs and trained single-sensor models](/simcap/a/2026-12-13-rings-and-models.md) · [rings](/simcap/a/2026-12-13-ring-magnets.json) · [models](/simcap/a/2026-12-13-single-models.json) | Executed synthetic, held-out sessions |
| 2026-12-13 | [The thumb, corrected: anatomy v2 and reruns](/simcap/a/2026-12-13-thumb-anatomy.md) · [results](/simcap/a/2026-12-13-thumb-anatomy.json) | Executed synthetic; supersedes legacy-thumb numbers |
| 2026-12-13 | [Real hands: anatomy literature and a glove dataset](/simcap/a/2026-12-13-hand-data.md) · [data](/simcap/a/2026-12-13-hand-data.json) | Literature constants; executed synthetic with real joint angles (KIN-MUS UJI) |
| 2026-12-13 | [BSL handshapes from one hand](/simcap/a/2026-12-13-bsl-handshapes.md) · [results](/simcap/a/2026-12-13-bsl-handshapes.json) | Executed synthetic; authored handshapes (BSL SignBank inventory) |
| 2026-12-13 | [Training on real poses](/simcap/a/2026-12-13-real-prior.md) · [results](/simcap/a/2026-12-13-real-prior.json) | Executed synthetic with real joint angles; held-out people |
| 2026-12-13 | [BSL numbers as signs: what the IMU adds](/simcap/a/2026-12-13-bsl-signs.md) · [results](/simcap/a/2026-12-13-bsl-signs.json) | Executed synthetic; authored sign forms |
| 2026-12-13 | [Real, synthetic or mixed training](/simcap/a/2026-12-13-mixed-corpus.md) · [results](/simcap/a/2026-12-13-mixed-corpus.json) | Executed synthetic with real joint angles; held-out people + stress hands |
| 2026-12-13 | [The context model, re-run without privileged calibration](/simcap/a/2026-12-13-context-rerun.md) · [results](/simcap/a/2026-12-13-context-rerun.json) | Executed synthetic, three seeds; corrects context claims in real-poses, mixed-corpus, rings-and-models |

Current focus: single palm sensor + IMU (owner direction, 13 Dec): three synergy coordinates, R05 learned models on generated sessions, R04 single-sensor placement; R02 physical fidelity; R01 historical comparison only. Deployed desktop UI and default numerical results verified. Within-session real-data checks are available. Independent remount validation remains outstanding. [Experiment](/simcap) · [Method](/simcap/readme).

- 2026-12-13 · [Anatomical display v1](/simcap/a/2026-12-13-anatomical-render.md) — display-only mesh and geometry checks.

- 2026-12-13 · [Prototype photo reference and rendering v2](/simcap/a/2026-12-13-prototype-render.md) — owner photographs; display-only interpretation and dimensional caveats.

- 2026-12-13 · [Anatomical render v3](/simcap/a/2026-12-13-anatomical-render-v3.md) — display-only geometry/fit checks.
- 2026-12-13 · [Evening research review and next gates](/simcap/a/2026-12-13-evening-review.md) · [sensor translation screen](/simcap/a/2026-12-13-sensor-translation-screen.json) — archive critique and executed virtual sensitivity screen.

13 December 2026 · [Continuous target and calibration-context audit](/simcap/a/2026-12-13-target-context-audit.md). Verify achieved labels and remove privileged heading/gain from deployable context before further model selection.

13 December 2026 · [Continuous fingertip recovery and ring placement](/simcap/a/2026-12-13-achieved-target-benchmark.md). Achieved labels, three calibration controls, paired wear and a distal placement tested on 36 new virtual rigs. Little-tip mean error improved by 2.18 mm (95% paired interval 1.62–2.73).

13 December 2026 · [Four placements, in-motion slips and matched hand paths](/simcap/a/2026-12-13-ring-slip-review.md). On 48 new rigs the little-only distal layout had the lowest five-tip mean, 23.31 mm. Three-second histories can give identical one-palm readings with ring tips 37.14 mm apart. [Placement results](/simcap/a/2026-12-13-ring-slip.json) · [Matched paths](/simcap/a/2026-12-13-matched-paths.json).

14 December 2026 · [Package and ring robustness screen](/simcap/a/2026-12-14-package-robustness.md) · [results](/simcap/a/2026-12-14-package-robustness.json). Paired oracle-local three-coordinate diagnostic across four ring configurations, six single sites and joint/difference two-site readings; package motion dominates selected stress bounds, joint observations improve tails, no layout promoted.

15 December 2026 · [Minimal architecture co-design](/simcap/a/2026-12-15-minimal-codesign.md) · [equal-volume corrected results](/simcap/a/2026-12-15-minimal-codesign-v2.json) · [polarity search](/simcap/a/2026-12-15-minimal-polarity.json). Owner constraint: one magnetometer + co-mounted IMU, five passive rings. Axial symmetry removes clock sensitivity but not mismatch; package registration strongest lever in local screen; hybrid ++--- candidate, no promotion.

15 December 2026 · [Mount repeatability, fit-check results and next design](/simcap/a/2026-12-15-fit-check-review.md) · [freehand results](/simcap/a/2026-12-15-fit-check-free.json) · [tighter-reference results](/simcap/a/2026-12-15-fit-check-indexed.json). Executed paired synthetic detector tests on two disjoint groups of 512 held-out rigs. A 2 mm shift is hard to detect with imprecise freehand repeats. A tightly constrained virtual reference merits a contact-mechanics test.

15 December 2026 · [Package mechanics and achieved fingertip tracking](/simcap/a/2026-12-15-seat-tracking.md) · [matched-hand replay](/simcap/a/2026-12-15-matched-hand-replay.html) · [primary](/simcap/a/2026-12-15-seat-primary.json) and [lighter load](/simcap/a/2026-12-15-seat-mild.json). Two fresh 64-rig groups, with the numerical dependencies rechecked against the afternoon stage deployment. Hybrid magnets improved paired fingertip tail error in both groups. Saddle benefit depended on loading; fit-triggered reseating did not improve hybrid-saddle tracking reliably.

15 December 2026 · [Hybrid distal-ring detection screen](/simcap/a/2026-12-15-hybrid-distal-screen.md) · [per-rig results](/simcap/a/2026-12-15-hybrid-distal-detection.json). On 128 new test rigs, moving the ring annulus distally raised detection of a 15° isolated ring DIP movement from 4.0% to 86.8%, with 4.4% quiet alarms under the tested shift. Ring + little is the next hybrid tracking candidate; full-hand accuracy remains untested for this placement.

16 December 2026 · [Five fingers from one sensor over time](/simcap/a/2026-12-16-five-finger-tracking.md) · [results](/simcap/a/2026-12-16-five-finger-tracking.json). Owner challenge: can the IMU plus temporal history recover five fingers? Five-finger trackers with motion priors (continuity, learned synergy, switching single-finger modes, open-hand anchors) were run against the three-coordinate filter on fresh rigs. Ideal case (one finger at a time, known rig, cued open-hand resets): error falls about 5× in median and 3.5× at p90. With realistic within-finger variation the gain halves. Without anchors there is no gain. On natural and real hands the five-finger trackers are worse than three coordinates. All five-finger trackers are overconfident (null path: identical estimates, ring σ 3–6× under the error). Three coordinates stay the general estimator. Executed in simulation; source in the cell, deployed with the cell.

16 December 2026 · [Sequence benchmark v1: a learned model on raw device streams](/simcap/a/2026-12-16-sequence-benchmark.md) · [results](/simcap/a/2026-12-16-sequence-benchmark.json). Frozen single-sensor benchmark: 1 200 / 120 / 152 sessions of 60 s on disjoint rigs, three motion families, raw magnetometer + IMU inputs, full ground truth, null paths. A causal GRU with the rig unknown reaches .119 / .343 flexion error (median / p90) and R² .43–.77, against the 3-coordinate filter's .203 / .658 (.177 / .634 with the exact rig). Fingertip mean 20.8 mm against 33.4 mm for the constant. Its uncertainty is calibrated (2σ coverage .95). Long history helps most on task-like motion (.144 → .085); a model trained on random motion only does not transfer to it (.228). IMU alone carries nothing. Executed in simulation; source in the cell, deployed with the cell.

16 December 2026 · [Correction and deployment: learned estimator live](/simcap/a/2026-12-16-learned-estimator-live.md) · [weights](/simcap/a/2026-12-16-seqbench-gru.json). Corrects the sequence-benchmark entry's "becomes the reference": at that time the weights were unsaved and no view used the model. Now the weights are stored (SHA-256 69c51bff…), JavaScript inference matches PyTorch to 3.3e-6, and the One sensor view defaults to the learned model with per-finger uncertainty. The filter remains as an option. Deployed with the cell.
