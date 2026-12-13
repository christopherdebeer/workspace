# Continuous observability review · 13 December 2026

Evidence: current editable lab source and archived synthetic studies; independent Python/NumPy/SciPy numerical reconstruction of the finite-cylinder field (physics.mjs sha256:81335564907f5c48f4214ffd9ea9d57c90a6dffa6ea187dd22b450d9caf0b8ee). No physical data used to fit or select layouts; no browser or new deployment verified.

## New diagnostic
Replicated default single-flex magnitudes [105.777,82.471,80.514,94.443,117.641] µT, agreeing with the archived default fixture. Fixed nominal geometry, known ambient (irrelevant to Jacobian), coupling=0, closure=1, A=(0,33,10) mm, B=(28,33,10) mm. Uniform axial magnetisation and same 5 radial ×12 azimuth ×2 axial quadrature as plant. Generate 256 independent five-component flexion vectors uniformly in [0.05,0.95] with numpy.random.default_rng(181213). Central-difference step 1e-4; SVD of stacked 6×5 magnetic Jacobian (µT per unit normalized flexion). Compare neutral to selected wear study design:
| Layout | min smin | p10 | median | p90 | median condition number |
|---|---:|---:|---:|---:|---:|
| Neutral | 0.4024 | 2.7188 | 6.5414 | 13.1848 | 43.1262 |
| Wear-selected | 0.3967 | 2.4222 | 5.8409 | 11.1774 | 50.0115 |

All sampled dual Jacobians full rank in the known-nuisance model. Binary wear improvement does not imply continuous improvement. These are exploratory, not locked test results and not yet repeated using the native JS implementation.

Explicit ambiguity: q=[.5,.5,.5,.5,.5]. Starting along last right singular vector of the A-only Jacobian, scaled to max component .35, solve bounded least squares for equal A field with SciPy least_squares (bounds [0,1], tolerances 1e-12). Neutral alternative [0.50617698,0.15013820,0.16918065,0.59909264,0.61842797] matches A within 1.7e-10 µT before rounding; B differs 14.4782 µT. Wear-selected alternative [0.49564895,0.29459414,0.77454394,0.67273816,0.52082397] matches A within 1.1e-11 µT before rounding; B differs 2.5120 µT. Examples are not globally optimal collision searches.

## Critique and next gates
1. Single A or A−B has at most rank three for five continuous flexions. Joint A+B gives six channels, but unknown unrestricted common field removes three effective dimensions. Known attitude/background or more spatial sensors and/or motion priors needed. An unmeasured common field with known magnitude still adds two nuisance dimensions. Compare nuisance-projected Jacobians and distant-pose collisions.
2. Corpus exports only destination chord and settled flag, not instantaneous flexion; rich analog endpoints differ from nominal stateAt truth. Factor out exact continuous truth including exposure history, ring state and actual kinematics. Build arbitrary interior static and smooth asynchronous trajectory datasets, split by entire rig/wear history. No oracle nuisance inputs to inference.
3. Wear UI uses a different rig generator than exported burst (seed+7300 vs subject); unify scenario so visualized rig, labels and observations agree. Explicit mount array overrides legacy selected-ring remount and tilt in physics; avoid silently losing nuisances.
4. Add geometry/physical constraint checks, joint-specific kinematics, sensor front-end rails, full calibration matrices, correlated biases and activity-dependent wear as separate sensitivity families. Historical capture is scale/failure comparator only.
5. Optimize continuous worst-case/low-quantile conditioning, ambiguity and angular/tip error, not binary chord accuracy. Compare one/two/three sensors and multiple baselines, calibrations and wear states; benchmark constrained nonlinear least squares and temporal estimators before ML.
6. Real single-flex magnitudes 444–3295 µT vs simulated 81–118 µT; compound failure is a useful discrepancy, not a target to overfit. Keep separate plausible geometry families and report signal-to-nuisance ratios.

No simulator code or deployment changed. Source archive note only.