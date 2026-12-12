# SIMCAP research programme
Created: 2026-12-12. Last updated: 2026-12-12.
Status: ACTIVE / virtual research. Owner direction: investigate simulation first; original SIMCAP development stalled due to calibration, iteration friction and WebBLE. No physical firmware changes authorized by this programme.

## North star
Establish what hand state is observable with minimal active sensing and passive markers, design sensing geometry and estimation jointly, and reduce time from hypothesis to reproducible evidence. Preserve uncertainty and failure cases. Build a scientific instrument, not a demo that only works under its own assumptions.

## Research tracks
| ID | Status | Question / deliverable | Acceptance / evidence gate |
|---|---|---|---|
| R00 | DONE (synthetic only) | v0.1 forward field and inverse baseline | Units/norm/ideal self-tests; 768 trials per strategy, nuisance sweep; archived result and exact source |
| R01 | NEXT | Ground the simulator in existing real GAMBIT captures; verify sensor model, units, ranges, marker sizes/locations and orientation convention | Inventory real sessions and metadata; explicit measured vs assumed parameters; hold out sessions before fitting; report real-vs-sim residuals without tuning on holdout |
| R02 | OPEN | Continuous anatomically plausible hand, individual ring geometry, finite magnet model, configurable sensor positions and three-axis orientation | Unit and symmetry tests; compare dipole vs finite model over working distances; document geometry provenance and invalid poses |
| R03 | OPEN | Calibration and nuisance model: hard/soft iron, independent offsets, gradients, saturation, drift, IMU timing and bias | Ablations with independently seeded cases; separate error sources; quantify what calibration erases/retains; compare 6-axis vs 9-axis with magnetic disturbances |
| R04 | OPEN | Observability and topology optimization | Evaluate single, jointly observed dual, differential, array geometries; robust pairwise separability and Jacobian rank/conditioning; cost/noise/saturation penalties; evaluate candidates against locked held-out nuisance seeds and real sessions |
| R05 | OPEN | Competing inference strategies (relative, probabilistic, physics inverse, temporal, ML) | Compare exact pose/per-finger, error/abstention and confidence calibration; report held-out session/orientation/participant separately; no synthetic-to-real claim without real data |
| R06 | OPEN | Virtual instrument and reproducible scenario runner | Save/replay raw observations and ground truth separately, seed, timestamps, model revision, truth/inferred views and benchmark output; browser/headless parity; mobile without WebBLE |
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
