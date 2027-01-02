# SIMCAP research programme
Created: 2026-12-12. Last updated: 2027-01-01.
Status: ACTIVE / virtual research. Owner direction: investigate simulation first; original SIMCAP development stalled due to calibration, iteration friction and WebBLE. No physical firmware changes authorized by this programme.

[Thumb opposition and first web](/simcap/a/2027-01-01-thumb-web.md) · [Surface tests](/simcap/a/2027-01-01-thumb-web.json). Thumb pad roll and web compression now follow the simulated bones. [Inspect in profile](/simcap?view=single&pose=horns&compare=truth&bare=1&profile=thumb).

[Hand surface in profile](/simcap/a/2027-01-01-skin-seams.md) · [Mesh checks](/simcap/a/2027-01-01-skin-seams.json). Closed seams along the palm and curled fingers. [Inspect the little-finger side](/simcap?view=single&pose=two-together&compare=truth&bare=1&profile=little).

[Palm motion](/simcap/a/2026-12-31-palm-motion.md) · [Surface and motion checks](/simcap/a/2026-12-31-palm-motion.json). The thumb web, palm mounds and finger pads now move with the grip. [Inspect a bare cupped hand](/simcap?view=single&pose=cup&compare=truth&bare=1).

**31 December 2026 · Display geometry.** [Artec hand surface fit](/simcap/a/2026-12-31-artec-fit.md) · [44-pose checks](/simcap/a/2026-12-31-artec-fit.json). The joined hand now uses measured palm relief, finger profiles and thumb depth. The sensing model is unchanged.

**31 December 2026 · Hardware comparison.** [Rev 3A dual-magnetometer puck](/simcap/a/2026-12-31-hardware-rev3a.md) is an unbuilt coin-cell alternative to R2B. The [paired range study](/simcap/a/2026-12-31-hardware-rev3a.json) supports testing both mount positions. Compare A alone with A+B on identical held-out movements before choosing a mount. The single-sensor goal and existing tracking scores stand.

## North star
Establish what hand state is observable with minimal active sensing and passive markers, design sensing geometry and estimation jointly, and reduce time from hypothesis to reproducible evidence. Preserve uncertainty and failure cases. Build a scientific instrument, not a demo that only works under its own assumptions.

## Research tracks
| ID | Status | Question / deliverable | Acceptance / evidence gate |
|---|---|---|---|
| R00 | DONE (synthetic only) | v0.1 forward field and inverse baseline | Units/norm/ideal self-tests; 768 trials per strategy, nuisance sweep; archived result and exact source |
| R01 | IN PROGRESS (18 Dec: sensor comparable; geometry UNKNOWN, see real-recordings note) | Ground the simulator in existing real GAMBIT captures; verify sensor model, units, ranges, marker sizes/locations and orientation convention | Inventory real sessions and metadata; explicit measured vs assumed parameters; hold out sessions before fitting; report real-vs-sim residuals without tuning on holdout |
| R02 | IN PROGRESS (continuous hand, per-ring mounts, finite disc) | Continuous anatomically plausible hand, individual ring geometry, finite magnet model, configurable sensor positions and three-axis orientation | Unit and symmetry tests; compare dipole vs finite model over working distances; document geometry provenance and invalid poses |
| R03 | IN PROGRESS (held-pose bundle calibration, synthetic) | Calibration and nuisance model: hard/soft iron, independent offsets, gradients, saturation, drift, IMU timing and bias | Ablations with independently seeded cases; separate error sources; quantify what calibration erases/retains; compare 6-axis vs 9-axis with magnetic disturbances |
| R04 | IN PROGRESS (Jacobian rank and CRLB per layout) | Observability and topology optimization | Evaluate single, jointly observed dual, differential, array geometries; robust pairwise separability and Jacobian rank/conditioning; cost/noise/saturation penalties; evaluate candidates against locked held-out nuisance seeds and real sessions |
| R05 | IN PROGRESS (LM tracker and learned continuous-pose estimators) | Competing inference strategies (relative, probabilistic, physics inverse, temporal, ML) | Compare exact pose/per-finger, error/abstention and confidence calibration; report held-out session/orientation/participant separately; no synthetic-to-real claim without real data |
| R06 | IN PROGRESS (deterministic sessions, continuous truth export) | Virtual instrument and reproducible scenario runner | Save/replay raw observations and ground truth separately, seed, timestamps, model revision, truth/inferred views and benchmark output; browser/headless parity; mobile without WebBLE |
| R07 | DEFERRED | Physical prototype and deployable native/WASM inference | Only after virtual and real-capture evidence justifies hardware changes; measure latency, memory, power, iteration loop and calibration burden; no specialized browser for normal operation |

R01 and R02 may proceed in parallel; R03 depends on R01/R02 for credible parameters. R04 can begin with synthetic screening but promotion requires robust validation. R05 should not substitute complexity for poor observability. R06 supports all tracks. R07 is deliberately deferred; do not conflate browser WASM with embedded WASM.

## Evaluation protocol
- Maintain immutable raw capture, truth labels and provenance; treat calibration and preprocessing as versioned candidate transformations, not changes to original observations.
- Fit normalization, geometry and models only on training partition; grouped splits by recording, person and relevant orientation/environment; avoid overlap leakage. Freeze validation/test seeds and data before optimizing, then check held-out real sessions.
- Include ordinary movement/negative examples when testing intent. Exact pose, per-finger metrics, confusion, residuals (µT), abstention, uncertainty, time-to-evidence, calibration burden. For continuous pose add angular/position errors, ambiguity, stability and latency. Report denominator and conditions.
- Optimize hardware for robust inferability rather than only ideal template separation. Keep track of added hardware cost, energy, size and observability. Compare joint measurements before discarding dimensions through differential subtraction.
- Distinguish OBSERVED_REAL, REPORTED_HISTORICAL, SYNTHETIC_EXECUTED, PROPOSED, UNKNOWN. No promotion by attractive visualization or speculative metrics.

## Lab notes contract (applies to every subsequent chat/agent)
Before work, read research-index.md, this programme, and relevant dated notes from cell source (static/simcap/). Update this programme and the index after every material investigation or implementation, including negative results and blocked tracks. Write append-only dated raw Markdown files YYYY-MM-DD-<slug>.md; if same day/slug use a revision suffix, never overwrite prior experimental evidence. If a correction is needed add a dated correction linking the superseded claim. For reproducible runs archive raw result JSON (including seeds, configs, counts, arrays and units), source hash/commit or tree, exact commands, baseline/candidate differences, measurement method, limitations, next hypothesis and decision. Link note and raw results from index. Where possible include browser/headless check evidence. Record deployment status separately from execution or verification. Distinguish source-tree state from live deployment. Do not delete historical notes. This index/programme can evolve; dated evidence files remain intact.

## Review follow-up · 12 December 2026
The [v0.1 review](/simcap/a/2026-12-12-observatory-review.md) proposes testing whether six magnetic reference poses can predict untrained chords within real repeatability, followed by a frozen-calibration cross-session replay. R01 remains open. Record coverage, residuals and calibration time. The desktop page was exercised; the archive publication failed the deployment size limit.

## 12 December 2026 · v0.2
R01 now has a verified board-frame magnetic replay and a negative held-out compound test on one labelled session. R02 has a finite-disc field, local ring frames and explicit mount alternatives. R03/R06 now support frozen calibration, open re-zero and replay on identical synthetic observations. The geometry search still substantially underpredicts the little-finger signal. Field scale, rail censoring and independent mounting evidence remain open. [Run and source provenance](/simcap/a/2026-12-12-physical-bench.md).

Archive packaging: the full original v0.1 results and v0.2 sample trace are in `research/simcap/` under their existing filenames. Lossless gzip copies are packaged for the lab. The index hashes and serves the original JSON bytes at the same asset routes. All dated Markdown remains in `static/simcap/`. Capture-fit B reaches a calibration rail; the bench marks differential and joint methods unavailable while A remains evaluable. Desktop and 390 px mobile interaction checks passed locally.

[Matched replay controls](/simcap/a/2026-12-12-replay-controls.md): removing signed rail values did not rescue composition; the 71 low-motion frames across four compound holds had no full set of tilt-matched anchors. R01 needs independent matched holds. To publish under the shared package limit, the previously frozen Dialogue G2 plate manifest is also shipped as gzip; exact original source at `research/dialogue/plates-169-g2.json`, same public route and SHA-256 `7da93b2e7de377630429c066f9e2e1eefd7b465800500515464a0b4270d1198c`.

## Critique follow-up · 12 December 2026
The [critique](/simcap/a/2026-12-12-critique.md) proposes, as the next discriminating test on the existing capture, a least-squares anchor fit with neighbour-coupling terms (leave one compound out), to decide whether the six-pose calibration fails from tendon coupling of the single-flex anchors. It also proposes fitting the clipped little-finger anchor as censored, and widening the geometry search's closure range before interpreting it.

13 December 2026 · [20-remount comparison](/simcap/a/2026-12-13-remount-study.md). Open-hand re-zero improves reuse. Relative sensor mismatch and spatial gradients remain the next falsification test for differential sensing. Adjacent-pair interaction fit lacks held-out identifiability on the ten measured chords.

[Post-calibration sensor mismatch test](/simcap/a/2026-12-13-sensor-mismatch.md) completed. A session-fixed gain/offset shift reveals a 41/96 worst remount under the strong bounds. Spatial gradients, within-hold kinematics and real transfer remain open.

## Virtual-first direction · 13 December 2026
Owner direction: independently explore the virtual plant, sensors and estimators. Use previous real recordings only for comparison or to inform observed scales. Keep execution independent of wall time. The [virtual clock study](/simcap/a/2026-12-13-virtual-clock.md) adds seekable deterministic scenarios, headless batch evaluation and matched sampling rates. Next focus: independently sweep sensor integration, gradients and within-hold variation.

[Training corpus v1](/simcap/a/2026-12-13-training-corpus.md): exposure convergence, 44 isolated rigs, trained deployable decoders. R05 now has a frozen synthetic baseline. Worst-mount diagnostics identify thumb ring tilt on seed 3107. Next virtual search should separate ring-tilt tolerance from other nuisances on fresh held-out seeds.

[Direction review](/simcap/a/2026-12-13-direction-review.md) (Claude): proposes reproducing the real compound-chord failure in the plant before further virtual screening, starting R04 observability with nuisances as signal ratios, evaluating calibration policy and decoder together on locked held-out rigs, and updating the status table. tinyNeDO's self-supervised residual training may transfer to R05; its architecture does not.

[Independent mounts and wear](/simcap/a/2026-12-13-wear-layout.md): use designed geometry plus persistent wear state per digit. R04 now has a held-out polarity and placement screen, and R06 can export training bursts at reproducible wear checkpoints. Local layout improvement transfers partially to a moving wrist. Contact constraints, repeated activity-dependent slips, individualized tolerances and wear-diverse decoder training remain open.


## Continuous-pose direction · 13 December 2026
[Independent observability review](/simcap/a/2026-12-13-continuous-observability-review.md): R04 has an exploratory continuous 6×5 Jacobian baseline and explicit single-sensor ambiguities. The binary wear-selected layout has lower median minimum singular value than neutral. Prioritise native Jacobian, collision and nuisance-aware sensor topology experiments, exact continuous truth exports (R06), then continuous inverses (R05). R01 remains comparison-only in the virtual-first programme. No deployment changed.

[Continuous hand pose](/simcap/a/2026-12-13-continuous-pose.md) (Claude): a 19-joint continuous hand, with physics.mjs's binary hand as one curve through it.
- **R04:** a native-JS Jacobian and Cramér–Rao study per sensor layout. Continuous flexion needs two sensors, two joints per finger need four, and abduction needs six; palmar rings are 3–4× tighter than dorsal.
- **R05:** a bounded Levenberg–Marquardt solver and a temporal tracker. 14 angles track at sub-degree median error with six palm sensors facing palmar rings.
- **R03:** a 16-pose calibration solves ring mounts, sensor offsets and gains together. It is staged, held through wrist turns, ignores railed axes, and gates on its own residual.
- **R06:** `devtools/simcap-continuous-data.mjs` exports exact continuous truth, split by session.

All synthetic. Next: a high-signal geometry family, layout optimisation on the bound, and models trained against the solver baseline on held-out sessions and mounts.

[One sensor + IMU](/simcap/a/2026-12-13-single-sensor.md) (Claude, owner direction: a single palm sensor is the practical device). One magnetometer cannot recover five fingers, but it can recover three synergy coordinates: thumb, index and grasp.
- **IMU model:** gyro bias and drift, accelerometer with linear acceleration, and a complementary filter. Heading comes from the gyro alone, and the estimator recovers it itself.
- **On an exact synergy:** about 1° with the rig known.
- **On a natural hand:** model error (7–44 µT from small departures) sets the floor near 0.1 flexion units median and 0.3 p90 for every estimator. A learned nearest-neighbour reference beats the physics filter by 1.2–2× on p90.
- **Calibration:** single-sensor mount calibration is underdetermined. Training across rigs matches calibrating.

`devtools/simcap-single-data.mjs` writes sessions with raw gyro, accelerometer and magnetometer inputs and full truth. Next: train models on held-out rigs, search single-sensor placement and magnet design for the model-error floor, and choose coordinates from hand-motion data.

[Rings and models](/simcap/a/2026-12-13-rings-and-models.md) (Claude). Seven ring designs and MLPs trained on 300 generated sessions, tested on held-out rigs.
- **Rings:** extra magnets do not move the natural-hand floor. An axially magnetised ring ignores ring rotation and gives 6× the signal.
- **Models:** every learned model beats the filter with a nominal rig. Five reference poses held once at the start of a session (context) make the best deployable estimator: 0.119 median on tight hands, against 0.159 for the nominal filter and 0.054 for the filter with the rig known exactly.
- **Limit:** per-session rig variation, not heading.

[The thumb, corrected](/simcap/a/2026-12-13-thumb-anatomy.md) (Claude; the owner noticed it in Sol's render). The plant's thumb had no metacarpal and flexed like a finger. v2 adds the metacarpal, CMC opposition (palmar abduction plus pronation), flexion about the turned axis, the ring on the proximal phalanx, and continuous contact with the fingers and palm. `anatomy:'legacy'` keeps the physics.mjs thumb.
- **Signal:** the thumb's signal per unit falls 15–26%. In 60% of poses it rests on the fingers.
- **Separability:** the three coordinates are less separable (weakest direction 36 → 20 µT per unit).
- **Estimators:** the local physics filter loses most; learned estimators lose 0.01–0.03. Deployable models now beat the rig-known filter on natural hands.
- **Rings:** axial rings are the best design across rigs.
- **Status:** all legacy-thumb numbers are superseded for the corrected hand.

[Real hands](/simcap/a/2026-12-13-hand-data.md) (Claude; owner question on anatomy and range of motion). Literature constants and 565 000 real joint-angle samples (KIN-MUS UJI, 22 people, 26 daily activities).
- **Geometry:** the plant's phalanx proportions match Melzner 2022 within ±9%. MCP extension is too short (real −25°, plant −10°).
- **Coupling:** real M, R and L spread half as much as `natural` assumed; MCP–PIP disagreement is 1.5× larger. A fitted `measured` coupling is added. Index plus grasp is near-optimal (96.2% vs 96.8% for the best two components).
- **Prior:** training on real people beats training on the authored hand on held-out people (.079 vs .132 dorsal, rig known). The fitted coupling closes about a third of the gap; the rest is mostly the thumb prior.
- **Next:** a versioned v3 hand (ranges, measured coupling, real-pose prior), Ninapro DB9 for DIP and thumb.

[BSL handshapes](/simcap/a/2026-12-13-bsl-handshapes.md) (Claude; owner question). 28 BSL SignBank handshapes (91% of dictionary entries) authored as joint angles, classified from one held palm reading. Fingerspelling is two-handed and out of scope.
- **Accuracy:** about 50% over 28 handshapes, 72% for numbers 1–9 (ceiling); five enrolment examples per handshape come close to the ceiling.
- **Limit:** how consistently a handshape is made, not sensor noise; at a quarter of the assumed variation numbers reach 98% and the inventory 80%. Thumb-only and spread-only pairs are the confusions.
- **Next:** measured templates and variation from BSLDict clips; a sign-level eval with IMU orientation and movement.

[Training on real poses](/simcap/a/2026-12-13-real-prior.md) (Claude). Session targets from KIN-MUS poses (coupling `real`, dev tools); tested on six held-out people.
- **Models:** the context model trained on real poses scores .115/.328 on held-out people, against .170/.435 trained on synthetic hands; it beats the filter even with the rig known (.179). No gap between training people and new people.
- **Filter:** unchanged by the prior (it has none).
- **Ninapro DB9:** index DIP slope 0.49 confirms the literature; other DIP and thumb glove angles are unusable.
- **Next:** mixed real + synthetic corpus; real timing from contiguous segments; thumb calibration.

[BSL numbers as signs](/simcap/a/2026-12-13-bsl-signs.md) (Claude). Numbers 1–10 with the palm reading plus IMU orientation (gravity) and movement (gyro).
- **Accuracy:** 64% → 78% with orientation → 88% with movement (ceiling); 81–82% enrolled or generic; 93–97% for a consistent signer. Orientation fixes thumb pairs (1/7, 2/8, 3/9), movement fixes 5/10; 6/8 remains.
- **Reading:** a small sign vocabulary looks practical with one hand; body location is the missing parameter for a larger one.

[Real, synthetic or mixed training](/simcap/a/2026-12-13-mixed-corpus.md) (Claude). Context model trained three ways, tested on held-out people and synthetic stress hands.
- **Trade:** real-only is best on people (.118 vs .158) but worst on unusual hands (p90 +.05–.07); half-and-half keeps 58% of the gain at a cost of under .01 median.
- **Recommendation:** mixed corpus by default, weighted toward real poses; stress sessions in every test set.

[Context re-run](/simcap/a/2026-12-13-context-rerun.md) (Claude; answers the context audit). Raw, device-estimated and oracle calibration contexts, three seeds.
- **Privileged calibration:** no effect; the routine finds heading to ~0.2° and gain to ~0.2%, so estimated equals oracle. Raw readings cost ~0.01.
- **Context vs hybrid:** the context model no longer beats the hybrid (real poses: .120 vs .119 on held-out people; worse on stress hands). Hybrid is the default deployable model; the .115 headline was ~0.005 optimistic.
- **Status:** corrects the context claims in real-poses, mixed-corpus and rings-and-models; the real-pose gain stands (.158 → .119, hybrid).


## Evening review · 13 December 2026
[Review and next gates](/simcap/a/2026-12-13-evening-review.md): prioritise a unified replay contract, sensor-package slip and ring mechanics, nuisance-aware single-sensor geometry, real timing/mixed corpus with fresh outer test, and gesture-level tests with IMU-only/negative controls. 1–2 mm virtual sensor displacements can be comparable to a 0.1 thumb coordinate change. [Raw screen](/simcap/a/2026-12-13-sensor-translation-screen.json). Keep six-sensor studies as upper bound and physical capture deferred. Anatomy v3 display-only. R05 now includes trained context/window/hybrid models and BSL exploratory results; the status table's 'ML not started' is stale.

13 December 2026 · [Continuous target and calibration-context audit](/simcap/a/2026-12-13-target-context-audit.md). Verify achieved labels and remove privileged heading/gain from deployable context before further model selection.

13 December 2026 · [Continuous fingertip recovery and ring placement](/simcap/a/2026-12-13-achieved-target-benchmark.md). Achieved labels, three calibration controls, paired wear and a distal placement tested on 36 new virtual rigs. Little-tip mean error improved by 2.18 mm (95% paired interval 1.62–2.73).

13 December 2026 · [Four placements, in-motion slips and matched hand paths](/simcap/a/2026-12-13-ring-slip-review.md). On 48 new rigs the little-only distal layout had the lowest five-tip mean, 23.31 mm. Three-second histories can give identical one-palm readings with ring tips 37.14 mm apart. [Placement results](/simcap/a/2026-12-13-ring-slip.json) · [Matched paths](/simcap/a/2026-12-13-matched-paths.json).


14 December 2026 · [Package and ring robustness](/simcap/a/2026-12-14-package-robustness.md). New paired diagnostic: 2 mm/5° package movement and one ring slip, 64 held-out rigs per group. Joint AB reduces combined p90 vs A by 12–33%; difference-only hurts. Dorsal A remains single-site control. Next: package-aware achieved-tip temporal replay with co-mounted IMU, separate amplitude sweeps, frozen calibration and fresh rigs. No physical measurements or hardware change.


15 December 2026 · Owner direction: explore minimal single-package architecture through mechanical/magnetic co-design before adding active sensors. [Equal-volume ring and polarity experiment](/simcap/a/2026-12-15-minimal-codesign.md): retain dorsal little-distal control and radial-thumb/axial-other ++--- candidate. Package registration dominates tested nuisance bounds; ring clock invariance alone does not improve inverse errors. Next implement lower-order pose-driven package/ring contact and settling, then continuous causal achieved-tip replay with no-motion/prior controls and fresh rigs. No production change.

15 December 2026 · [Mount repeatability, fit-check results and next design](/simcap/a/2026-12-15-fit-check-review.md). R02/R03/R05 decision: compare an elastic mount with a registered saddle, model the repeatability a passive reference form actually delivers, and test whether reseating improves subsequent achieved-tip tracking. Keep the dorsal little-distal control and equal-volume hybrid challenger. Report nuisance alarms, false finger motion, tail error and per-finger uncertainty against matched histories on fresh outer rigs. Current paired studies measured shift detection only. [First run](/simcap/a/2026-12-15-fit-check-free.json) · [Independent tighter-reference run](/simcap/a/2026-12-15-fit-check-indexed.json).

15 December 2026 · [Package mechanics and achieved fingertip tracking](/simcap/a/2026-12-15-seat-tracking.md). Current R02/R04/R05 evidence supports the equal-volume radial-thumb/axial-four hybrid ++--- as the virtual challenger to carry forward, and the saddle as a high-load control. Do not promote automatic reseating. Next compare one additional distal annulus at a time within the hybrid on independent DIP trajectories, full-hand tail error, uncertainty and matched histories. The live One sensor view and these research estimates use different solvers.

15 December 2026 · [Hybrid distal-ring detection screen](/simcap/a/2026-12-15-hybrid-distal-screen.md) · [per-rig results](/simcap/a/2026-12-15-hybrid-distal-detection.json). On 128 new test rigs, moving the ring annulus distally raised detection of a 15° isolated ring DIP movement from 4.0% to 86.8%, with 4.4% quiet alarms under the tested shift. Ring + little is the next hybrid tracking candidate; full-hand accuracy remains untested for this placement.

16 December 2026 · R05 · [Five fingers from one sensor over time](/simcap/a/2026-12-16-five-finger-tracking.md). One sample leaves a 2-D set of fitting poses. The IMU only removes Earth's field and heading, and history alone cannot resolve the set. Motion priors can, but the gain depends on the prior holding: about 5× in the ideal one-finger-at-a-time case with cued open-hand resets, roughly halved with realistic within-finger variation, none without anchors, and negative on coupled (natural, KIN-MUS) hands. A reading-only open anchor fires falsely often; a wearer cue is reliable. Every five-finger tracker is overconfident. Decision: keep three coordinates as the single-sensor estimator. Treat "sparse moves + reset cue" as a candidate interaction mode. Next: a hybrid with a model-selection penalty, multi-hypothesis tracking with abstention scored on the null path, learned sequence priors from real motion, and a comparison against a second observation site.

16 December 2026 · R05/R06 · [Sequence benchmark v1](/simcap/a/2026-12-16-sequence-benchmark.md). Owner challenge: were the estimators limiting the upper bound? Yes. Every physics estimator explained readings with a simpler hand than the simulator generates, and the learned models used short hand-chosen windows. A causal GRU on raw device streams, rig unknown, halves the physics filter's p90 and explains 43–77% of each finger's variance, with calibrated uncertainty. Decision: a learned sequence estimator becomes the single-sensor reference, and this benchmark (generator, splits, metrics, null paths) is the shared yardstick for estimators and layouts. Caveat: the long-history gain is a learned motion prior, which did not transfer between motion families, so real motion data is now the priority over model size. Next: real motion sequences, a Bayes-optimal particle-filter ceiling, the GAMBIT sim-to-real check, layout search on this objective, and benchmark v2 nuisances (slip, soft iron, disturbances, hand size).

16 December 2026 · Correction · [Learned estimator live](/simcap/a/2026-12-16-learned-estimator-live.md). The sequence-benchmark entry above recorded the learned estimator as the reference before its weights were saved or any view used it. That is now done: the weights are stored with a parity set, inference runs in JavaScript (matching PyTorch to 3.3e-6), and the One sensor view defaults to it. Remaining: the Bench and Replay views still use their own decoders, and no real recording has been through the model.

16 December 2026 · R05/R06 · [Rendered tips, held fingers and three layouts under held-out behaviour](/simcap/a/2026-12-16-layout-behaviour.md). An owner-supplied review asked three things: score the ghost hand as drawn, hold out behaviour rather than only rigs, and test whether confident output is accurate. Benchmark v1 stays frozen. A new scorer adds rendered-tip, held-fingertip and selective metrics. A new paired layout generator adds held-out shapes and transitions, random start poses and hand-size variation. Findings:
- The live ghost's main flaw is still fingers that move (42 mm p90).
- Most of v1's structured-motion advantage was the model learning the grammar.
- Layouts trade fingers rather than one winning: a distal ring annulus helps the ring and still-finger stability but costs the other fingers; dorsal ranks confidence better.

Decision: keep the learned reference and the dorsal control; no layout change. Next: more training seeds per layout, wear loads, a held-finger estimator objective, a per-finger confidence gate in the view, and real motion for the held-out split.

16 December 2026 · R05/R06 · [Seeds, wear and the still model](/simcap/a/2026-12-16-still-model-wear-seeds.md). Follow-up to the layout-behaviour note.
- **Training seeds:** its layout findings hold across three training seeds. Layouts trade fingers: a distal ring annulus gains about 10 mm on the ring and costs 1–6 mm on each other finger; dorsal ranks confidence best; the hybrids hold still fingers better.
- **Wear:** under strap wear loads the hybrids gain about 1 mm overall. That is not decisive, so the layout decision is unchanged.
- **Still objective:** training on how the hand changes as well as where it is gives the best single-sensor estimator so far, which now runs in the One sensor view.
- **Confidence gate:** the view fades fingers whose σ is above the model's median. Its thresholds were recalibrated to the new model.

Still-finger drift remains the open problem, only about 12 % better. Next: an explicit stillness state, scoring the gate on held-finger runs, and real motion for the held-out split.

17 December 2026 · R05/R06 · [History length](/simcap/a/2026-12-17-history-length.md). The owner doubted that 30 s of history should help estimate current pose; the experiment agrees.
- **Pose history:** on held-out behaviour, benefit stops after about 10 s, and 3 s is close to full history.
- **What long history bought:** implicit calibration of session constants, plus, on v1 only, the shared grammar and the start anchor.
- **The better design:** a short window plus a slow session channel matches full history with ten fixed statistics. Knowing the constants outright is worth about .03 median, more than any history length.

Decision: develop a short pose window with an explicit slow calibration channel, and compare estimators on held-out behaviour rather than benchmark v1. Next: a learned slow channel, a short calibration routine, drifting session constants, and a windowed model cheap enough for the live view. Browser training on iOS: TensorFlow.js is limited by tab crashes on long crops; short windows bring it within reach, and fused WebGPU kernels remain the route with real headroom.

17 December 2026 · R05/R06 · Correction and probe · [Hold or move](/simcap/a/2026-12-17-hold-or-move.md). Astra's review challenged the still-model note.
- **Corrections:** the gate's σ .275 is the 98.6 % point, not about 80 %, so the fade is gentler than stated. The long model's null-path gap was 0.0014, not 0.0007.
- **Null paths:** the still weights pass; matched readings give matched outputs and σ covers the error.
- **Still weight 3 on held-out behaviour:** −0.7 to −1.0 mm, less than weight 1 (−1.3).
- **Strap IMU with the package's own motion:** the wear penalty falls from 2.8 to 2.4 mm; wear still costs dorsal.
- **Paired hold/move probe:** detection of a small slow movement during a neighbour's bend is at chance (AUC .51) for every model and layout tried. The still state does not suppress movement, because the movement is not seen. The σ gate fades the wrong fingers for this failure.

Decision: live model unchanged, gate kept but described as general uncertainty only, future wear runs use the full IMU, and held-finger drift is treated as an observability problem: next, a relative-movement target, a neighbour-activity gate, and detection AUC as a layout and sensor criterion. KIN-MUS real motion is still pending (its host refused downloads here).

17 December 2026 · R05/R06 · Correction · [Movement decision](/simcap/a/2026-12-17-movement-decision.md). An owner-pasted review asked whether the sensor or the GRU limits the hold-or-move result.
- **Correction:** the hold-or-move note's "observability limit" was wrong for known geometry. The raw history separates holds from small moves (AUC .99), and still does well with moderate mount or heading error (.85–.95).
- **Learned detectors:** without heading they stay near chance (.51–.58, with or without a fixed rig). Given the Earth field in the sensor frame, a short-window convolution detects 61 % of small moves at 4 % false alarms on fresh rigs.
- **History split:** of the "known rig" gain (.034), .020 is the Earth field; constants alone add nothing.

Decision: keep the GRU in the demo; defer a second recurrent calibration state; the estimator's missing input is heading. Next: simulate a reference magnetometer and a gyro-plus-anchor heading estimate, train with their errors, repeat on worn sessions and hybrid layouts, then the multi-hypothesis estimator.

17 December 2026 · R05/R06 · [Heading sources](/simcap/a/2026-12-17-heading-sources.md). Follows the movement-decision note.
- **Reference magnetometer** 40–60 mm proximal of the palm sensor: detection AUC .83–.84 (exact heading .885), no drift; closer than 40 mm the rings leak in for detection but help pose (3 s pose median .144 at 20 mm, .146 at 40 mm, against .154 with exact heading).
- **Gyro plus heading anchor:** drifts with gyro bias (8.5° median at 59 s); detection .76, falling through the session; pose nearly as good as exact (.157).

Decision: a reference magnetometer about 40 mm back on the package is the candidate hardware change; no live change. Next: the worn case (slip moves both sensors against the rings), hybrid layouts with a reference, a physics estimator on analytic gradients with the reference, then the multi-hypothesis estimator.

17 December 2026 · R05/R06 · [Worn sessions and hybrid layouts](/simcap/a/2026-12-17-wear-and-hybrid.md). Follows the heading-sources note.
- **Strap wear:** the package slips 6° median (p90 16°) within any 3 s window, driven by sway, wrist rotation and tugs rather than the episodes. The earlier "slip is correlated with the neighbour" hypothesis was wrong. Heading alone lifts detection only .52 → .61; heading plus the true slip gives .77.
- **Saddle mount:** halves slip; reference 40 mm .667, with slip known .794 (unworn reference .825).
- **Hybrid ring+little-distal:** the reference picks up more ring field and helps little (.611 unworn, .554 worn).

Decision: the reference magnetometer remains a candidate only together with a firmer mount; slip must be measured, prevented or estimated. No live change. Next: a physics estimator on analytic gradients that fits package placement jointly with finger pose, using the reference; then the multi-hypothesis estimator.

17 December 2026 · R05/R06 · [Worn physics observer](/simcap/a/2026-12-17-worn-physics.md). The analytic-gradient physics estimator, tested first on whether slip can be fitted.
- **Slip known:** .944 strap, .981 saddle; the worn data contain the movement.
- **Slip fitted:** worse than ignoring it, on both mounts, with or without the reference or a gyro-tracked heading (best .644 saddle). An information limit, not a solver limit; no optimiser, learned or classical, gets around it.
- **Middle finger:** the physics separates it; the learned detector's failure is its own.

Decision: slip must be prevented (indexed or saddle mount) or measured by something that sees slip and not the fingers; the reference magnetometer is secondary. Next: simulate a skin fiducial magnet as a slip sensor; the learned detector's middle-finger failure; the multi-hypothesis estimator.

17 December 2026 · R05/R06 · Direction · [Real hand motion (KIN-MUS)](/simcap/a/2026-12-17-kinmus-real-motion.md). Follows the review of the day's work (simulation-on-simulation, a narrow probe, no real data).
- **The probe's case is rare in real everyday motion** (< 2 % of neighbour events); real fingers move together and are rarely still.
- **Synthetic-to-real gap:** live estimator .100 → .135 median flexion error, R² .6 → about .3, index untracked; confidence over-trusting; the strap costs +5 mm on real motion.

Decision: the probe becomes a diagnostic; the primary criterion becomes real-motion error on unseen subjects (KIN-MUS 17–22), unworn and worn, with intervals. No live change. Next: train with real motion (KIN-MUS 1–16 rendered on many rigs), recalibrate the confidence gate, bench slip check (owner), status summary with intervals.

17 December 2026 · R05/R06 · Live change · [Real-motion training](/simcap/a/2026-12-17-real-motion-training.md) and [status](/simcap/a/2026-12-17-status.md).
- **Mixed scripted + real-motion training** (KIN-MUS 1–14) removes most of the synthetic-to-real gap on unseen people (.133 → .077 median flexion; tip p90 46.8 → 29.1 mm), and is better on scripted motion and on the strap.
- **Real motion alone does not transfer back to scripted motion** (.182); the mix does.

Decision: the One sensor view runs the mixed model (weights f2fc4533…, gate .136 / .258). Criterion from now on: real-motion error on unseen people with intervals; probe and synthetic sets secondary. Next: activity-held-out split, a data-volume control and seeds, mixed training with strap wear; owner: bench slip, product goal.

17 December 2026 · R05/R06 · Live change · [Real-motion controls](/simcap/a/2026-12-17-real-motion-controls.md).
- **Activity novelty costs about half the real-motion gain** (unseen activities .095 vs .074 when seen; scripted-only .117), and confidence is too narrow there (coverage .78). Expected real-use error is nearer .09–.10 than .077.
- **The gain is real motion, not data volume** (scripted ×2: .126); seeds agree within .001.
- **Strap-wear training** removes most of the simulated strap loss (.095 → .083) at no unworn cost.

Decision: the One sensor view runs the strap-trained mixed model (weights ee736e4c…, gate .141 / .258). Report activity-held-out error alongside unseen-person error. Next: more varied real motion (other datasets or cross-activity augmentation, judged on held-out activities); calibration for unfamiliar motion; owner: bench slip, product goal.

## 18 December 2026 · R02/R04/R05/R06 · Independent finger response

[Independent finger response with the wear-trained GRU](/simcap/a/2026-12-18-independent-fingers-r2.md) · [results](/simcap/a/2026-12-18-independent-fingers.json) · [raw arrays](/simcap/a/2026-12-18-independent-fingers-raw.json) · [replay source](/simcap/a/2026-12-18-independent-fingers-replay.json).

- **SYNTHETIC_EXECUTED** · Model ee736e4c… reproduced the ring movement at median gain +0.75 during a coordinated motion and −0.12 in isolation on the same 48 fixed rigs. Reversal occurred on 42/48 fixed and 41/48 strap trials. With 48 new rigs and a changed movement, isolated median gain was −0.034 [−0.120, +0.114]. Weak response replicated. The sign depended on the challenge.
- **Scope correction** · The 0.095 unfamiliar-activity result belongs to mix-A. The wear model on unfamiliar activities with strap slip remains untested. Fit the conversion statistics and pose prior inside each training fold. Site A is palmar in this benchmark. Dorsal describes the finger magnets.
- **Decision** · Retain the existing model as baseline. No change to the demo or hardware. **PROPOSED** · Report independent response and off-target motion alongside natural-motion error. Remove rig, heading and starting-pose knowledge one at a time from the successful template control to measure calibration requirements. The control had privileged information and a finite set of candidate movements.

18 December 2026 · R06 · [Studio hand rendering](/simcap/a/2026-12-18-studio-render.md) · [headless proof](/simcap/a/2026-12-18-studio-render.jpg) · [checks and reproduction](/simcap/a/2026-12-18-studio-render.json). Display only. Mesh, lighting, material and framing changes. Marker alignment tests passed. Four headless GLES views and 35 phone-size projection pairs checked. Mobile performance unknown. No change to sensing or model selection.

18 December 2026 · R06 · [Thumb web, knuckles and strap contact](/simcap/a/2026-12-18-thumb-web.md) · [proof](/simcap/a/2026-12-18-thumb-web.jpg) · [checks](/simcap/a/2026-12-18-thumb-web.json). Display correction after owner markup. Four GLES poses and 35 split pairs checked. No sensing changes. Dynamic contact remains approximate.

18 December 2026 · R06 · [Knuckles and finger length](/simcap/a/2026-12-18-knuckles.md) · [proof](/simcap/a/2026-12-18-knuckles.jpg) · [checks](/simcap/a/2026-12-18-knuckles.json). Articulated webs reduced exposed middle finger length by 13–17% in the fixed dorsal view. Display only.

## 18 December 2026 · Owner decisions; review corrections; motion context
[Corrections note](/simcap/a/2026-12-18-review-corrections.md).
- **Owner decisions.** Final hardware: one sensor package (more sensors allowed as experimental controls). Goal: five-finger pose accuracy.
- **Accepted** all nine corrections from the independent-finger review after checking code: palm-side sensor; whole-database mapping constants (small thumb offset); static KIN-MUS poses in scripted data; event rate; strap confound; scope of .095; demo gaps; fade quantity; the last joint unobserved.
- **New.** The live model's attribution depends on recent motion style. After single-finger motion, isolated ring +.28 but all-five .23; after whole-hand motion, ring −.05 and all-five .70–.79. One sensor cannot separate these; the prior decides.

Decision: five-finger accuracy from one sensor is judged on two scorecards: natural motion on unseen people and activities, and matched movements against an ideal-observer ceiling. Next: two-sensor control and ideal-observer reference (running); then single-sensor levers (magnet layout and polarity; history; real-motion and strap demo mode).

18 December 2026 · R06 · [Dorsal arch and web shadows](/simcap/a/2026-12-18-dorsal-arch.md) · [proof](/simcap/a/2026-12-18-dorsal-arch.jpg) · [checks](/simcap/a/2026-12-18-dorsal-arch.json). Five crop comparisons. Softer transitions below finger gaps. Display only.

18 December 2026 · R06 · [Finger profiles and spacing](/simcap/a/2026-12-18-finger-profile.md) · [proof](/simcap/a/2026-12-18-finger-profile.jpg) · [checks](/simcap/a/2026-12-18-finger-profile.json). Taper, joints and fingertip changes. Outer gap still wider than reference. Display only.

## 18 December 2026 · Polarity and second-sensor control
[Note](/simcap/a/2026-12-18-polarity-and-second-sensor.md).
- **One sensor's attribution limit is informational**: a known-rig Bayesian observer with the real-motion prior reverses the isolated ring as the live model does.
- **A second magnetometer (control) helps natural motion (−.010) but not attribution**, because a rig-blind estimator spends it on rig uncertainty. Rig knowledge is the binding limit.
- **Aligned ring polarity is a large single-sensor lever**: natural motion −.012 (as much as a second sensor), isolated ring −.19 → +.30, history trade-off largely gone; index isolation weaker.

Decision: PROPOSED bench candidate: aligned polarity (map physical markings first; check field headroom). No live change. Next: rig-knowledge ladder (exact rig → calibration → early wear → none) for both polarities; aligned polarity with strap, second seed and activity hold-out; bounded NeDO strap study (proposed).

18 December 2026 · R06 · [Palmar skin and flexion folds](/simcap/a/2026-12-18-palmar-skin.md) · [proof](/simcap/a/2026-12-18-palmar-skin.jpg) · [checks](/simcap/a/2026-12-18-palmar-skin.json). Hand display only. Hardware vertices unchanged in 48 comparisons.

18 December 2026 · R06 · [Thumb and little finger](/simcap/a/2026-12-18-thumb-pinky.md) · [proof](/simcap/a/2026-12-18-thumb-pinky.jpg) · [checks](/simcap/a/2026-12-18-thumb-pinky.json). Hand display only. Hardware unchanged in 48 comparisons.

18 December 2026 · R06 · [Ghost comparison](/simcap/a/2026-12-18-ghost.md) · [proof](/simcap/a/2026-12-18-ghost.jpg) · [checks](/simcap/a/2026-12-18-ghost.json). Estimated finger outlines, fill outside Truth only. Four phone-sized GLES comparisons. Display only.


## 18 December 2026 · Strap and palm tissue (bounded NeDO question)
[Note](/simcap/a/2026-12-18-strap-fem.md).
- **Pose-driven package motion is anisotropic and shared**: lift and radial–ulnar tilt, set by the metacarpal arch (fingers) against the thenar (thumb), one map for everyone (held-out R² 0.97 / 0.96). The seat plant's per-session random grip direction is the wrong shape; its non-pose loads look 2–4× too large for plausible grasp forces.
- **Nothing in the hand model touches a palm puck**; grasped objects do, moving it about as much as pose does.
- **NeDO is not needed offline**: vertex block descent solves the same model; NeDO matters only for a live strap in the stage (GPU).

Decision: `SIMCAP_WEAR=anatomic` added as an option (not used for any live model). Owner bench task: package tilt in grip and in thumb opposition with the back of the hand resting, and slip after a firm fist. Next: set the anatomic amplitudes and non-pose loads from that measurement, then train and score a wear model on it.

## 18 December 2026 · Rig-knowledge ladder
[Note](/simcap/a/2026-12-18-rig-knowledge.md).
- **Rig knowledge is not the binding limit on attribution; polarity is**: an exact rig leaves the isolated ring reversed with ++−+− (−.21) and does not change it with +++++ (+.31).
- **Current polarity: rig knowledge is a 30 s warm-up** that a blind model completes from ordinary motion. **Aligned: it keeps paying** (−.009 after 30 s).
- **A generic calibration routine is not useful** (no gain after it, attribution unchanged).

Decision: aligned polarity remains the PROPOSED bench candidate; no calibration routine in the protocol. Next: aligned with second seed, strap/anatomic wear and activity hold-out; a learned rig fit from the first minute for aligned rings (target −.009); the aligned index gap (ideal .63 vs learned .28).

## 18 December 2026 · Aligned polarity is the One sensor default
[Note](/simcap/a/2026-12-18-aligned-default.md).
- **The agreed condition is met**: aligned beats the previous live model on the strap, paired, both seeds (−.0072 [−.013, −.002], −.0094 [−.014, −.005]), and unworn.
- **Polarity, not training, is most of the gap**: the retrained mixed-polarity model gains only −.0027 on the strap (inside the noise).

Decision: aligned (+ + + + +) is the default in the One sensor view; it remains the PROPOSED bench candidate (hardware is the owner's call); the mixed pattern stays selectable. Next: attribution probe on an aligned replicate of the deployed recipe; ring-placement repeatability across wearings (owner).

## 18 December 2026 · Deployed models on the isolated-finger probe
[Note](/simcap/a/2026-12-18-aligned-attribution.md).
- **The ring-finger result holds for the deployed models**: −.10 [−.14, −.00] with + + − + −, +.27 [+.21, +.37] with + + + + +.
- **Aligned lowers cross-talk by about a third** (.138 → .093) but **gives smaller index and little responses** (.67 → .44, .78 → .56).
- **The middle finger is unresolved under either polarity** (.19 / .14; aligned spreads a middle move over thumb, index, middle and ring).

Decision: aligned stays the default. Next: the middle finger and the aligned index gap (train with isolated single-finger moves, or a larger model); ring-placement repeatability across wearings (owner).

## 18 December 2026 · R01 · Real recordings against the simulator
[Note](/simcap/a/2026-12-18-real-recordings.md).
- **The sensor model holds:** noise, resolution and rail match. The gyro bias is a fixed device constant (−3.4 °/s on one axis). Timing (about 21 Hz with frequent ~100 ms gaps), the gyro rail and the ambient residual are not modelled.
- **The geometry does not:** in the only labelled recording, field changes are 3–10× the simulator's (magnets within about 1.5–3 cm, little finger saturating). The directions fit neither + + − + − nor + + + + +.
- **The recording's set-up was never recorded,** so a wrong simulated geometry cannot yet be told apart from a wrong field model.

Decision: R01 status → IN PROGRESS (sensor comparable; geometry UNKNOWN). No earlier result is assumed to transfer to real recordings. Next: one documented recording by the owner (photo with ruler, polarity marks, still holds, single-finger sweeps); add device bias, irregular timing, gyro rail and per-axis noise to the simulator; rerun this comparison with the measured geometry.

## 19 December 2026 · R01 · The built device's geometry
[Note](/simcap/a/2026-12-19-real-setup.md).
- **Geometry explains the real field sizes:** palmar rings and a raised puck (sensor 2–3 cm out from the bone line) bring the simulator to the real 500–3 000 µT without changing the field model.
- **The built device differs from the simulated one:** palmar magnets, not dorsal; a protruding puck; fingers wrap it. At these distances, millimetres of puck position change a finger's field 2–4×.
- **Polarity and finger assignment on 31 December 2025 are unknown** (owner).
- **Addendum (photos re-read):** the thumb's ring is on its tip bone, the rings turn on the fingers (magnets sideways when curled) and the magnets stand on cups. Replay now draws this placement by default; Bench and Replay draw the anatomical thumb (Bench's field still uses the archived thumb).
- **Addendum (attitude on the stage):** a compass gizmo (true and estimated heading and tilt) in One sensor, Array and Bench, and a World toggle that draws each hand at its own attitude. The learned model estimates no attitude, so its hand carries the IMU's drifting gyro heading ([note](/simcap/a/2026-12-17-heading-sources.md)).

Decision: PROPOSED (owner direction): a camera-plus-device bridge in the lab cell. The camera's hand-pose landmarks give approximate finger truth; the prototype streams over Web Bluetooth (the simcap GAMBIT client already parses it). Uses: paired real recordings; fitting puck position, ring positions and polarity to the field, which also checks which ring is on which finger; and a live sim-against-real residual in the view. Next: owner choice of first platform (Web Bluetooth needs Chrome on desktop or Android, not iOS Safari); a simulator configuration for the built device.

## 19 December 2026 · R01 · The Device view (camera + prototype bridge)
[Note](/simcap/a/2026-12-19-device-bridge.md).
- **Built:** `/simcap?view=device` connects the puck over Web Bluetooth, turns camera hand landmarks into the simulator's joints (with an open-hand zero), and saves paired recordings (`simcap-bridge` v1).
- **Verified:** unit tests (packet decoding, landmarks → joints, zero) and headless Chromium with a fake camera. **Not verified:** the real puck, the iPhone Web Bluetooth app's camera.
- **Correction:** the 12 December physical-bench note had already measured the real fields' size (444–3 295 µT against 82–118 µT simulated) and found a palmar best fit. The 18 December note's "never run" was wrong; its new content is the sensor-level comparison across 41 sessions.

- **Addendum (owner feedback):** all 19 joints now read from the landmarks in the palm's frame, thumb's three coordinates and finger spread included (round trip on the simulated hand exact); collapsible sheet sections in every view; WebBLE hand-off on iPhone; back camera by default.
- **Addendum (first camera-only recording):** the camera works in WebBLE on iPhone (about 22 fps). The finger spread reads about twice the simulator's, so abduction often saturates. Zero now works on unclamped angles. Re-zero after any tracking dropout.

Decision: IMPLEMENTED (owner direction). Next: the owner tries the view on the iPhone; one paired recording with ring order and marks noted; then fit the device geometry to it, scored on a held-out segment.

## 22 December 2026 · R01/R04/R05 · Critique and the built geometry
[Critique of the programme, and the live models on the built device's geometry](/simcap/a/2026-12-22-programme-critique.md).
- **The live models fail on the built geometry in simulation:** .207–.226 median flexion error (aligned) against .169 for a constant guess, with 2σ coverage down to .73.
- **The geometry is workable:** a small estimator retrained there reaches .070–.086, against .073 on the trained geometry. Aligned polarity still wins; turning rings cost about .02.
- **Process:** the field-size gap was measured on 12 December and did not stop dependent work; the KIN-MUS test people have been reused for most decisions.

Decision: no model or default change; the One sensor view's text is corrected and says the model does not fit the prototype. PROPOSED (owner to decide): pause model, polarity and rendering work on the back-of-finger geometry; one paired recording with a pass mark set first; the built device in the simulator, then retraining with aligned rings; a final test set kept unused; R01 as a gate on R04 and R05.

## 23 December 2026 · R01 · Fit to the labelled session, models on real data, wrist placement
[Note](/simcap/a/2026-12-23-real-fit.md).
- **Fit:** sizes match with palmar rings and a raised puck; finger labels and polarity are not recovered (shuffled labels fit as well).
- **Models:** open against flexed only on the labelled session; the 31 unlabelled sessions have no comparable finger fields.
- **Wrist:** one finger gives 10–15 µT with the current magnets, and 10° of wrist bend gives 2–10 µT.
- **Correction:** the 1 469 µT thumb hold was misframed packets.

Decision: PROPOSED. Next: one documented recording; add wrist bend to the simulator before choosing wrist hardware.

## 23 December 2026 · The device as built: sensors and polarity
[Note](/simcap/a/2026-12-23-built-v1.md). Two sensors 14 mm apart: −.017 (aligned). Polarity hidden from the model: +.045, not recovered within a minute. Training is limited by data variety, not passes.

Decision: PROPOSED. Two sensors, polarity fixed or told. Next: the [draft plan](/simcap/a/2026-12-23-general-model-plan.md), one bet at a time.

## 23 December 2026 · R01 gate · Little finger
[Note](/simcap/a/2026-12-23-little-finger.md). The reality check set before the next GPU run failed: at most .2 % of simulated rigs match all five fingers, against a mark of 1 %.

Decision: STOPPED before bet 1, for the owner to decide.

## 23 December 2026 · R01 · Puck internals, and one sensor
[Note](/simcap/a/2026-12-23-puck-internals.md). The real puck stretches a uniform field about 2.5 : 1; a turn-it-over calibration corrects it. Owner direction: one sensor preferred; the GAMBIT recordings are informative, not ground truth.

Decision: PROPOSED. Add the calibration, the matrix and the case to the simulator and the scene. Next: bet 1 of the [draft plan](/simcap/a/2026-12-23-general-model-plan.md).

## 23 December 2026 · Bet 1 · Variety against a second sensor
[Note](/simcap/a/2026-12-23-variety-v1.md). One sensor on 6 400 sessions scores .1036 (.117 on 1 600; two sensors on 1 600: .100). Pass mark .105 met.

Decision: stay with one sensor. Bet 2 waits for the owner.

## 23 December 2026 · Bet 2 · One model for many set-ups
[Note](/simcap/a/2026-12-23-setups-v1.md). .1419 against a mark of .1136: missed. Earth's field, metal, position, upside down and walking cost .001 together once trained on; the real puck is the cost. In real recordings the firmware freezes about 100 ms at each magnetometer reading.

Decision: PROPOSED. Fix the firmware; bet 3 (no stalls) waits for the owner.

### Bet 3 and the firmware, 23 December 2026
[Bet 3](/simcap/a/2026-12-23-nostalls-v1.md): .1320 on everything mixed without stalls; predicted .125 to .135. Bet 1's models beat these on the real puck without having trained on it, so the limit is learning, not information. That corrects "nearly free" in the bet 2 note.
[Firmware review](/simcap/a/2026-12-23-firmware-review.md): all 14 recordings were made in low-power mode, labelled normal, with about 5 field readings a second. Version 0.4.3 is written and has run on a mock puck only.

Decision: PROPOSED. Bet 4, twice the passes, is drafted in the [plan](/simcap/a/2026-12-23-general-model-plan.md) and waits for the owner.

[Bet 4](/simcap/a/2026-12-23-nostalls-long-v1.md): .1166, passed; predicted .120 to .127. Under-trained was the answer. The gap between training and new hands grew to .017, so fresh hands and a learning-rate check are the candidates.

[Puck movement](/simcap/a/2026-12-23-puck-nudge.md): a tissue model says thumb, ring and little finger tilt the puck 6–9°. Large in the magnetometer, small in the gyro. Training with it is untested.

[Bet 5](/simcap/a/2026-12-23-more-hands-v1.md): .1136, inside the prediction; twice the hands is worth .003. [Named poses](/simcap/a/2026-12-23-named-poses.md): .27 against .12 on random movement. A wider range of training poses is the leading candidate.

[Bet 6](/simcap/a/2026-12-23-wide-hands-v1.md): named poses .234, mixed test .131; missed both marks. With the set-up known, one still reading gives .094, so the unknown fit and the training are the limits to work on.

[Bet 7](/simcap/a/2026-12-23-worn-broad-long-v1.md): ordinary movement at any speed .137, named poses .210; both marks missed, the first narrowly. Longer training is spent. Network size is the next question.

[Bet 8](/simcap/a/2026-12-23-wide-network-v1.md): twice the network width, worse on both tests, because training went backwards at the learning rate's peak. Size is still open; the learning rate comes first.

[Bet 9](/simcap/a/2026-12-23-smaller-steps-v1.md): the larger network with a learning-rate peak of .002. Named poses .194, ordinary movement .132, the best yet and just short of both marks. It memorises, so more hands are the next lever.

[Bet 10](/simcap/a/2026-12-24-four-times-hands-v1.md): 51 200 hands. Named poses .179, ordinary movement .113; both marks pass, and the gap to training hands is .003. Replaced in the scene by bet 11.

[Bet 11](/simcap/a/2026-12-24-twice-the-training-v1.md): 20 passes instead of 10. Named poses .147, ordinary movement .098, the best yet. In the scene. The owner raised the limit to $20. Bet 12 tests the variance-weighted loss.

[Bet 12](/simcap/a/2026-12-24-variance-weighted-v1.md): the variance-weighted loss gives no gain that can be shown, so the hedging on hard readings is mostly honest. Bet 11 stays. Bet 13 gives a model the exact set-up, as a measurement.

[Bet 13](/simcap/a/2026-12-24-told-the-setup-v1.md): told the exact set-up, the model scores .088 on named poses and .071 on ordinary movement. How the puck is turned matters most, and a strap could fix that. Bet 14 (told only the mount) is drafted and waits for the owner.

[Bet 14](/simcap/a/2026-12-26-fixed-place-model-v1.md): the original puck at one place, many different hands. All five fingers right in 52 % of named-pose readings (bet 11: 20 %) and 51 % of ordinary movement (40 %). The sealed test, opened once: 19 % (4.5 %). In the scene. The hands left are ones a single reading hardly tells apart.

[Bet 15](/simcap/a/2026-12-27-from-14-branches-v1.md), then [trained for longer](/simcap/a/2026-12-27-from-14-longer-v1.md): on from bet 14 with less weight on steadiness and a term for the whole hand. All five fingers right in 66 % of named-pose readings and 57 % of ordinary movement. No gain on the second sealed set (16 %). In the scene. It reads [common gestures](/simcap/a/2026-12-27-straight-or-curled-v1.md) well, and not every pattern of fingers.
