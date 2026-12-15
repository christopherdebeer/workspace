# SIMCAP · minimal architecture co-design · 15 December 2026

Owner direction: explore mechanical and magnetic design before adding active sensors. Fixed design constraint for this phase: one three-axis palm magnetometer, co-mounted IMU, five passive ring assemblies. Extra active sites diagnostic only. Virtual-first; no new physical captures, no device/firmware modification.

## Equal material experiment (executed)
Run `node devtools/simcap-minimal-codesign.mjs > /tmp/minimal-codesign.json`. [Corrected results](/simcap/a/2026-12-15-minimal-codesign-v2.json). Seven designs, 40 screening and 80 fresh test seeds per design; all valid. Original 6x3 mm radial disc, dorsal or palmar, two and six axially magnetised discs (diameter 6/sqrt(n) mm, height 3 mm), uniform axial annulus (mean radius around 7 mm, radial width 2 mm, height adjusted to equal volume), and hybrid thumb radial or thumb+index radial with annuli on remaining fingers. All have exactly 27*pi mm³ of magnetic material per digit and same assumed Br; no magnetic interaction, demagnetisation or manufacturability model. Ring centers and axes follow current native bone chains, little distal +2 mm. Annulus assumes uniform magnetization along ring axis. Integrated volume via midpoint radial/periodic azimuth and two axial quadrature points. Pure axial ring spin at zero tilt numerically invariant in one fixture (2.3e-14 µT residual); with tilt, clock rotates the tilt axis and is not invariant. Preliminary result file without -v2 has a discontinuous axial frame construction and is superseded; fixed using actual marker transverse frame. Full raw rounded-to-six-decimal per-rig outputs in devtools/data/minimal-codesign-2026-12-15/; source reproduces unrounded values. No real metrology.

Starting exact synergy q uniform [.18,.82], independent coordinate increments ±.08, exact baseline and local 3x3 Jacobian (ridge 25), 50 µT ambient in random fixed direction, 0.5 µT final noise and quantization, fixed sensor A. Authored off-synergy stress at final pose: independent MCP/PIP disagreement, abduction and zero-mean M/R/L variation, uniformly reduced if necessary for joint limits. Approximate commanded reduced-coordinate targets, not achieved fingertip truth. Stress amplitude isn't a measured distribution. Independent controls (loose package 2 mm/5°, registered .5 mm/1°; loose ring clock ±15°, slide ±2 mm, tilt ±5°, radius ±.5 mm; registered ±3°, ±.5 mm, ±1°, ±.15 mm); package motion and one selected ring perturbation combined or separately reduced. Initial static mount variation remains. The labels "registered" refer only to hypothetical reduced nuisance bounds, not an implemented mechanical saddle or ring contact model.

Held-out results: pooled p90 absolute normalized coordinate error in pp; clock is median field change from rotating one selected ring +15° at existing tilt.
| design | clock µT | quiet | loose exact synergy | both registered exact | loose off-synergy | both registered off-synergy |
|---|---:|---:|---:|---:|---:|---:|
| dorsal radial |4.61|6.8|32.0|16.1|38.2|31.1|
| palmar radial |13.24|10.6|43.1|25.6|56.4|49.5|
| axial pair |.66|9.6|47.8|23.7|56.1|49.2|
| axial six |.56|10.8|48.0|23.9|56.8|47.9|
| annulus |.56|10.8|48.7|24.0|56.6|48.0|
| radial thumb |.57|9.7|39.8|17.7|49.5|39.8|
| radial thumb/index |1.53|8.0|47.0|18.8|51.4|39.3|

Dorsal radial wins screen and fresh test under current mixed polarity. Axial symmetry removes clock sensitivity but not pose-model mismatch, translation or tilt. Annulus +15° perturbation median 88% lower than radial dorsal (4.61→.56 µT) but p90 worse. Dorsal radial, exact synergy: reducing package nuisance only gives 18.2 pp, ring nuisance only 29.0 pp, both 16.1 pp; off-synergy analogous 31.8,37.7,31.1 vs 38.2 loose. Strongest first lever is package registration, not ring tightening. Important: no-motion predictor has at most 8 pp coordinate error by construction; these incremental oracle-local inversions often amplify disturbances beyond the actual commanded motion. This is a sensitivity/failure diagnostic, not evidence of useful inference or an accuracy benchmark for a deployed tracker. Clipping affects tails. No confidence intervals, no time series, no IMU observations, only package-frame rotation of field including ambient. Need actual achieved pose and causal models for promotion.

## Polarity screen (executed)
Run `node devtools/simcap-minimal-polarity.mjs > /tmp/minimal-polarity.json`. [Results](/simcap/a/2026-12-15-minimal-polarity.json). All 16 relative sign combinations with thumb sign fixed + in dorsal radial and thumb-radial/other-axial hybrid, 24 screening seeds each, selected lowest both-registered off-synergy p90. Fresh test seeds 153001–153080, baseline mixed (+,+,-,+,-) and selected pattern for each family. Test raw rows archived in same devtools directory, runner reproducible screening rows. Polarity sign refers to model axis, not measured physical ring markings.
| family | signs T I M R L | both registered off-synergy p90 | loose off-synergy p90 |
|---|---|---:|---:|
| dorsal control | ++-+- |31.2|40.0|
| dorsal selected | +++++ |29.8|44.4|
| hybrid control | ++-+- |33.5|40.5|
| hybrid selected | ++--- |27.1|38.6|
Hybrid selected improves relative to hybrid control by 6.4 pp in registered case and 1.9 pp loose. All-positive dorsal is worse loose. Neither is promoted: small screen, no paired confidence intervals, no model-aware or global inverse optimization, different fresh seed sets from first study. Hybrid selected is a candidate alongside dorsal baseline. More passive material not required.

## Decision and next gates
1. Keep dorsal single-disc little-distal control, plus mixed radial-thumb/axial-four candidate ++---. No additional active sensors in production design search. Candidate annuli illustrative only, ring size and finger collision not modeled.
2. Mechanical lower-order mount plant: sensor saddle/contact pads with anisotropic stiffness, restoring torque, friction/slip limits, pose-linked forcing; compare elastic strap, triangulated anchor, saddle; ring fit profile, clock restoring torque, tilt/slide stops. Calibrate plausible parameter envelopes virtually, don't claim actual achieved movement from hypothetical bounds. Track time-resolved 6DOF package and ring states, shared IMU axes, no oracle nuisance inputs to estimators.
3. Co-design search with fixed magnetic volume, joint polarity, individual moment allocation, thumb-specific orientation, sensor location, and explicit physical fit limits. Select on nuisance-whitened sensitivity, distant-pose collisions and task-level error; not just norm or clock invariance. Preserve open/closed matched-path counterexamples and arbitrary finger ambiguity limits.
4. Use frozen fresh outer test rigs, continuous achieved-tip labels, prior-only and no-motion baselines, causal trained estimators, separate quiet/ordinary/worst stress, report tail, worst rig, abstention and calibration burden. Evaluate uncertainty coverage before promoting new hardware.
5. No second magnetometer decision until above experiment establishes the single-package capability frontier. Irreducible dimension limit remains; don't claim symmetry buys additional independent channels.

No production simulator, renderer or live deployment changed; standalone reproducible experiments and archival notes only.
