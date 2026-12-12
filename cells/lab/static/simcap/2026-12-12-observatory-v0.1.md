# SIMCAP Observatory v0.1 — 2026-12-12
Status: executed synthetic experiment; not calibrated to real hardware.
Date: 2026-12-12 (UTC). Author: ChatGPT, in consultation with owner c15r.
Lab: @c15r/lab / simcap. Deployed 2026-12-12T22:43:09.594Z, version 1797115338423.
Source tree: tree:a4bb832c8e53ca83486e80aa45aa6c782e69f80535307e2ff87f2baa4d4ae835
Model: client/simcap/model.js, sha256:7a5dcd0c061f3cd185f52652e27ddc7ebc357bad28bbd95db67fe5f081a545fb
Archive: [full benchmark data including all confusion matrices](/simcap/a/2026-12-12-observatory-v0.1-results.json).
See also [source history](/simcap/a/2026-12-12-research-history.md) and [programme](/simcap/a/research-programme.md).

## Question
How distinguishable are five binary finger states with one palm magnetometer, and how sensitive is a simple inverse estimator to orientation, background and geometry errors? Does differential sensing improve this particular configuration?

## Method and assumptions
Schematic three-link fingers, five dipole markers attached at the end of the middle segment; all 32 extended/flexed configurations. Sensor A at [0,0,0], B at [0.028,0,0] m in hand frame. Point dipole equation B = 0.1 (3 u (m·u) - m)/r³ in µT for metres and A m². Default m=0.08 A m², assumed, not measured. Earth field [20,-8,-44] µT; yaw and pitch rotate it into hand frame. Gaussian noise, common offset [d,-0.7d,0.4d], second-sensor relative bias [1,-1,2] µT (known by differential estimator), second-sensor mismatch [g,0,-g], fixed-axis attitude error, axial marker displacement and per-axis symmetric clipping. No full sensor affine matrix, finite magnet geometry, anatomical validity, temporal dynamics, arbitrary field gradients, independent ring shifts or real sensor scales yet. The same nominal moment/range are used for templates and observations; nuisance terms are zeroed for templates. Inference is Euclidean nearest template, no training or learned calibration. Three modes: raw fixed reference, single sensor subtracting estimated Earth vector, difference A-B with known relative offset removed. Do not interpret template margin as a calibrated probability.

The sweep uses seed 17 (random generator initialized with seed+998), 24 seeded yaw/pitch pairs, 32 states each, with offsets and shifts independently drawn within specified bounds for each state. Identical observation for all three methods in a trial. Orientation uniform in yaw [-180,180] and pitch [-75,75], not uniform SO(3); roll absent. Default noise σ=0.5 µT, common offset up to 5 µT (scalar parameter), attitude error up to 5°, mismatch up to 2 µT, marker shift zero, clipping ±1300 µT. Config yaw/pitch control live view; sweep samples independent orientations. 768 trials per method per scenario; exact=all five bits correct, per finger=correct bits/3840. Min separation is the closest pair of clean templates, not a robust margin under perturbation. No clipping under the default sweep. Ideal fixed-reference single orientation self-test passes 32/32 for each mode; varying orientation is a different test.

## Results
| Scenario | Fixed reference | Attitude corrected | Differential |
|---|---:|---:|---:|
| ideal orientations | 49/768 (6.38%) | 768/768 (100.00%) | 768/768 (100.00%) |
| noise only | 50/768 (6.51%) | 618/768 (80.47%) | 209/768 (27.21%) |
| default | 48/768 (6.25%) | 236/768 (30.73%) | 124/768 (16.15%) |
| ring shift 3 mm | 51/768 (6.64%) | 190/768 (24.74%) | 99/768 (12.89%) |
| attitude error 20 deg | 48/768 (6.25%) | 136/768 (17.71%) | 124/768 (16.15%) |
| no gradient | 48/768 (6.25%) | 236/768 (30.73%) | 209/768 (27.21%) |

Default per-finger counts and separations:
| Method | Correct bits | Per finger | Min separation µT | Closest mask IDs |
|---|---:|---:|---:|---|
| fixed | 2120/3840 | 55.21% | 0.743931 | 4, 8 |
| attitude | 2736/3840 | 71.25% | 0.743931 | 4, 8 |
| differential | 2673/3840 | 69.61% | 0.318588 | 21, 25 |

Mask bit order: thumb, index, middle, ring, little (LSB first). All results and configurations in linked JSON. Each confusion matrix is 32 true rows × 32 predicted columns. Self-test verifies axial dipole units (16 µT at 0.1 m for 0.08 A m²), rotation norm, ideal pose template parity.

## Interpretation
An ideal orientation-aware single sensor and differential pair both distinguish all states in this chosen schematic geometry. Raw reference fails across orientations. Small perturbations collapse exact-state accuracy. This specific differential arrangement reduces common field but has smaller clean separation, amplifies independent sensor noise, and is sensitive to relative mismatch. It is not evidence that a second sensor is inherently unhelpful; compare joint two-sensor observations, optimized baseline, nuisance-aware estimators, and multiple geometries. The current simulator does not independently establish that these magnitudes or recognition rates describe the real device. Historical calibration brittleness remains unresolved.

## Reproduction
Run the archived model revision's selfTest() and benchmark(config); use the precise config objects in the JSON archive, not slider positions from memory. The live UI runs these same functions. Source paths in cell: client/simcap/model.js, client/simcap/main.js, static/simcap.html, static/simcap.md. Numerical self-test and six seeded scenarios were executed in the tool environment; original deployed page was not visually inspected. This is a deterministic initial reference, not a held-out real experiment. Do not silently overwrite; subsequent model revisions create new dated records and results.
