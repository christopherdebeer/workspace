# SIMCAP · magnetic observatory / 0.1
A virtual experiment about observability, before attempting to improve the real calibration or phone client. Inspired by the Tactile lab's separation of plant, sensor and controller. No WebBLE needed.

## Hardware

[R2B wearable board](/simcap/a/2026-12-30-hardware-rev2b.md) · [KiCad](/simcap/a/SIMCAP-R2B-KiCad.zip) · [Schematic](/simcap/a/SIMCAP-R2B-schematic.pdf). The 24.5 mm sensor pair and five simulated mounting positions are documented with the fabrication checks. Bench validation is pending.

[Rev 1 hardware](/simcap/a/2026-12-30-hardware-rev1.md) · [Schematic](/simcap/a/SIMCAP-R1-Schematic.pdf) · [KiCad project](/simcap/a/SIMCAP-R1-KiCad.zip). The dual-sensor prototype is a separate comparison. The virtual model below retains its original geometry.

## Model
Five articulated fingers with a dipole attached to each middle segment, hand-fixed sensor A and optional sensor B 28 mm away. Geometry in metres; 0.08 A m² default magnetic moment is a plausible order of magnitude for a small neodymium disc, not measured hardware. The point-dipole field is computed in µT; a 49 µT earth field rotates into the hand frame. Gaussian noise, common offset, inter-sensor mismatch, attitude error, magnet displacement and clipping are independent controllable nuisances. Dipole approximation is unreliable very close to magnets. No exact anatomy, finite magnet geometry, soft-iron matrix, IMU time series, hysteresis or sensor quantisation yet.

## Inverse experiment
32 binary flexion combinations, nearest-template classifier (Euclidean distance). Three strategies: fixed-reference raw field, attitude-corrected single sensor (assumed known earth field with explicit attitude error), differential dual sensor (assumed known baseline relative bias; unmodelled mismatch remains). Clean templates are fixed at reference orientation. Held-out sweep: 24 seeded orientations × 32 combinations; offset, attitude error, mismatch, shift varied deterministically. It is a test of this synthetic model, not a claim about actual SIMCAP accuracy. Margin is not a posterior probability. Minimum template separation exposes ambiguous configurations even in ideal conditions. Confusion matrices retain exact combination errors.

## Next
Import real GAMBIT recordings and documented sensor range/scales; validate geometry and magnet moments, fit only training sessions, evaluate on independent real sessions. Add finite-magnet geometry and full affine sensor error; compare 6-DoF estimators, reference sensor positioning, magnet orientation, continuous pose and time series. Keep ground truth isolated from inference. Eventually compile the same inference core to WASM for physical deployment. No original firmware changed.

Source: https://github.com/christopherdebeer/simcap — especially docs/research/v4-architecture-exploration.md and docs/ml/physics/optimization-report.md. This is deliberately a small falsifiable model, not a calibrated digital twin.

## Research archive (established 2026-12-12)
[Research notes, with figures](/simcap/notes) · [Raw Markdown index](/simcap/a/research-index.md) · [Active programme](/simcap/a/research-programme.md) · [Historical research](/simcap/a/2026-12-12-research-history.md) · [v0.1 dated experiment](/simcap/a/2026-12-12-observatory-v0.1.md) · [Raw results](/simcap/a/2026-12-12-observatory-v0.1-results.json).

Future sessions: read the index and programme first; add dated raw Markdown notes and immutable result artefacts, including failures and source provenance, and update the index/programme. See the note protocol in the programme. Do not overwrite dated evidence.

## Observatory v0.2 · 12 December 2026
The mount bench models a 6 × 3 mm uniformly magnetized disc on each digit. Choose the mount side, polarity, individual ring displacement and tilt, closure and neighbouring-finger coupling. Roll, pitch and yaw rotate the ambient field. The palm and second sensor produce board-scale quantized observations. Calibration uses 16 observations for each of six reference poses. Change the mount with the template bank frozen, then compare open re-zero and six-pose recapture on identical noise draws. Joint A+B retains six axes. The legacy benchmark remains available under Original observatory.

Replay all 3,807 magnetic readings from the December GAMBIT capture in acquisition order. The chart uses the recorded board-axis conversion. Labels identify instructed holds; their finger angles and magnet positions were not independently measured. The fitted candidate is exploratory and the simulator remains a geometry hypothesis. [Dated evidence](/simcap/a/2026-12-12-physical-bench.md).
