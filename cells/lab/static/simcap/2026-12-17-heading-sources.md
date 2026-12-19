# Two heading sources: a reference magnetometer and a gyro anchor; and NeDO-style optimisers

17 December 2026 · @c15r/lab · Claude (Claude Code session), at the owner's direction; it also considers a comment from Gemini that the owner shared. Simulation only, dorsal layout, unworn. Raw results: [2026-12-17-heading-sources.json](/simcap/a/2026-12-17-heading-sources.json).

## Why
The [movement-decision note](/simcap/a/2026-12-17-movement-decision.md) found that a small finger movement during a neighbour's bend can be detected from the raw stream once the Earth field's direction at the palm sensor is known. Given that field exactly, a short-window detector reaches AUC .885 and catches 61 % of small moves at 4 % false alarms on fresh rigs. Without it, detectors stay near chance. The note proposed two ways to obtain that field in practice. This note simulates both and feeds each to the detector and to a 3 s pose model.

## The two sources (`devtools/simcap-layoutbench-gen.mjs`)
Neither changes the palm sensor's data, which are byte-identical to before.
- **Reference magnetometer** (`SIMCAP_REFMAG=20,40,60`): a second magnetometer on the package, 20, 40 or 60 mm proximal of the palm sensor, toward the wrist, rigid with it and in the same orientation.
  - It reads the Earth field plus the rings' field at its own site.
  - It has its own residual offset (σ 1 µT, as after a rotation calibration), gain error (σ 1 %), 0.5 µT noise and the same quantisation.
  - The palm sensor sits 33 mm from the hand origin and the knuckles at about 60 mm, so all three sites are on the back of the hand.
- **Gyro plus heading anchor** (`SIMCAP_GYRO_ANCHOR=2,5`): the IMU attitude filter already in the code (`imu.mjs attitudeFilter`, gyro integration with accelerometer tilt correction).
  - It starts from a heading set by a short routine with σ 2° or 5° error; heading then drifts with the gyro's residual bias.
  - The simulator's bias is 0.3°/s after at-rest capture, plus a random walk.

What each source looks like across the 150 test sessions:

| Source | what it gets wrong |
|---|---|
| reference, 20 mm | the rings' field there varies by 15 µT median (33 µT p90) with the hand pose; the palm sensor's varies by 30 µT |
| reference, 40 mm | 8 µT median (17 µT p90) |
| reference, 60 mm | 4.5 µT median (9 µT p90) |
| gyro, 2° anchor | heading error 2.3° median at 10 s, 4.7° at 30 s, 8.5° at 59 s (p90 5°, 10°, 19°); Earth-vector direction error 1.7°, 2.9°, 4.0° |
| gyro, 5° anchor | heading error 3.5°, 5.8°, 8.8° median (p90 11°, 13°, 22°) |

The Earth-vector error is smaller than the heading error because a heading error does not move the field's vertical part.

## Movement detection
Short-window TCN as in the movement-decision note (2.5 s receptive field, 10 000 steps, trained on `probetrain` with the source as an extra 3-channel input). The threshold is set at 5 % false alarms on validation rigs; the test is the 1 088 hold-or-move episodes on fresh rigs.

| Extra input | AUC | moves detected | false alarms | detected 0–20 / 20–40 / 40–60 s | index / middle / ring / little |
|---|---|---|---|---|---|
| none (TCN, same budget) | .57 | 10 % | 5.6 % | — | 11 / 1 / 14 / 13 % |
| exact Earth field (ceiling) | .885 | 61 % | 4.0 % | 65 / 60 / 56 % | 65 / 31 / 65 / 83 % |
| reference, 60 mm | .838 | 46 % | 3.8 % | 46 / 48 / 42 % | 44 / 13 / 52 / 73 % |
| reference, 40 mm | .825 | 46 % | 4.5 % | 47 / 47 / 42 % | 45 / 15 / 51 / 73 % |
| reference, 20 mm | .762 | 37 % | 6.3 % | 39 / 38 / 33 % | 30 / 9 / 43 / 67 % |
| gyro, 2° anchor | .759 | 37 % | 4.8 % | 35 / 39 / 38 % | 40 / 8 / 38 / 61 % |
| gyro, 5° anchor | .735 | 32 % | 5.2 % | 31 / 33 / 34 % | 36 / 4 / 33 / 54 % |
| exact-Earth model, not retrained, fed the gyro 2° estimate | .772 | 32 % | 3.8 % | 32 / 35 / 29 % | 19 / 4 / 39 / 67 % |

- **A reference magnetometer 40–60 mm back recovers most of the ceiling:** AUC .83–.84 against .885, holding steady through the session. At 20 mm the rings' field there confuses the detector (.76, with false alarms rising to 6 %).
- **The gyro anchor recovers less (.76 with a 2° anchor, .74 with 5°), and degrades through the session**, from AUC .77 in the first 20 s to .72 after 40 s, as heading drifts. Even early it trails a constant 2° error (.87 in the movement-decision note), probably because the filter's tilt correction jitters with the hand's own acceleration. Retraining on the drifting input does not raise AUC (.759 against .772 without retraining), though at the threshold it catches 37 % of moves against 32 %. The anchor's own accuracy (2° or 5°) matters less than the drift.

## Pose (3 s window, held-out behaviour)
`devtools/simcap-history.py win3+earth` with `SIMCAP_EARTH` set to each source. Same data, budget and frames as the [history study](/simcap/a/2026-12-17-history-length.md).

| Extra input | flexion median / p90 | structured | tip mean / p90 (mm) |
|---|---|---|---|
| none | .174 / .415 | .201 | 26.5 / 50.5 |
| exact Earth field | .154 / .395 | .174 | 24.8 / 48.1 |
| reference, 20 mm | **.144** / .376 | .162 | 23.7 / 46.9 |
| reference, 40 mm | .146 / .383 | .165 | 24.1 / 47.7 |
| reference, 60 mm | .149 / .388 | .167 | 24.4 / 47.9 |
| gyro, 2° anchor | .157 / .395 | .178 | 24.9 / 48.0 |

- **For pose, every reference beats the exact Earth field, and the closest is best.** The reference does two jobs. It gives heading, and the rings' field at its site is a second, weaker view of the fingers. At 20 mm that view is worth more to the pose model than the confusion it causes; for detection, the confusion dominates.
- **The gyro anchor is almost as good as exact heading for pose** (.157 against .154), though not for detection. Pose regression tolerates a few degrees of slowly drifting heading; a decision about a small movement does not.
- Coverage stays at .94–.95 in every run.

## On Gemini's comment
Gemini argued that NeDO (a graph-network learned optimiser for stiff, contact-heavy cloth simulation) is overkill for the forward magnetic field. The field is closed-form: tissue is non-magnetic, so it is a superposition of magnet fields plus the rotated Earth field, cheap to evaluate and differentiate. Gemini added that one 3-axis magnetometer gives three numbers for many finger degrees of freedom, so only history plus a kinematic prior can disambiguate. Where a NeDO-style idea fits, it said, is the inverse problem: a small learned optimiser stepping joint angles along analytic gradients of a magnetic-plus-anatomical energy.
- **Forward field: agreed, and already so.** The simulator computes the rings' fields analytically: finite cylinders and annuli, which differ from a point dipole when a ring is close to the sensor (not quantified here), plus the rotated Earth field. Nothing here uses a learned or mesh solver.
- **Three numbers per frame: true per frame, but not the binding limit for movement decisions.** Earlier notes measured the per-frame ambiguity, and the matched-reading pairs show some histories really are identical. But the [movement-decision note](/simcap/a/2026-12-17-movement-decision.md) found that under known geometry the histories separate held from moving fingers (AUC .99). Gemini's premise that "accelerometer and gyroscope perfectly resolve palm orientation" is exactly what fails: they resolve tilt, not heading. Heading is the missing input, which is what this note tests.
- **A learned optimiser on analytic gradients: a reasonable candidate, not yet tried.** The known-geometry observer in the movement-decision note is a brute-force version: grid search over two fingers. A differentiable port of the field model (PyTorch or JAX) with an energy of magnetic residual, joint limits and temporal smoothness, solved by Levenberg–Marquardt or a small learned stepper, would be a physics estimator to compare with the GRU. It needs the mount and heading estimates this note is about; with 8° mount error the known-geometry observer already fell to AUC .86.

## What it means
- **Hardware:** a reference magnetometer 40–60 mm proximal of the palm sensor, on the same rigid package, is the strongest practical heading source tested. Over a detector without heading, it gets about 80 % of the exact-heading AUC gain (.57 → .83–.84, against .885) and about 70 % of the detection gain (10 % → 46 %, against 61 %), with no routine and no drift. Closer than 40 mm, the rings' own field leaks in.
- **Software only:** a gyro anchor works for a few seconds and then drifts. With this IMU model it would need re-anchoring about every 10 s to stay near 2–3°, or a better gyro.
- **Placement trade-off:** for detection the reference should sit 40–60 mm back; for pose, closer is better. 40 mm is the compromise: pose .146, detection AUC .825.

## Decisions
- **Candidate hardware change:** add a reference magnetometer 40–60 mm back on the package. It is worth testing on the bench, where the GAMBIT recordings already have a palm sensor.
- **No live change.** The GRU stays in the demo.
- **Next:**
  1. The worn case: strap slip moves the package, and with it both sensors, relative to the rings; repeat with the corrected strap IMU and mid-session slips.
  2. Hybrid layouts with a reference.
  3. A physics estimator on analytic gradients (Gemini's suggestion) using the reference.
  4. The multi-hypothesis pose estimator.

## Limitations
- Simulation only. The reference is rigid with the palm sensor and sees no other magnetic disturbance: no iron nearby, no electronics hard-iron change.
- The gyro model (0.3°/s residual bias) decides the anchor's drift; a better gyro would drift less.
- One training seed per model; unworn only; dorsal only.

## Reproduce
Commands and every score are in the [JSON](/simcap/a/2026-12-17-heading-sources.json).

## Addendum, 19 December 2026 · attitude on the stage
Owner direction: the views had drawn every hand in its own frame, so wrist attitude and heading error never showed. IMPLEMENTED (display only; no estimator changed).
- **A compass gizmo, always on** in One sensor, Array and Bench: a north-up compass with the fingers' heading (truth, and the estimate where there is one), an attitude ball with both horizons, and the heading and tilt gaps in degrees.
- **A World toggle** in the scene bar draws each hand at its own wrist attitude, the true one and the estimated one, with the camera orbiting the world (up stays up, magnetic north marked on a ring under the hand). Heading error shows as the two hands turned apart.
- **What each view's estimate is:**
  - One sensor, filter: the IMU's attitude with the filter's solved heading correction applied. Heading gaps of a few degrees.
  - One sensor, learned model: the model estimates no attitude. Its hand carries the IMU's own attitude, whose heading comes from the gyro alone and starts off by up to 180° in these simulated sessions, so the gizmo can read 90° or more. The fingers do not need it; the display says so rather than hiding it.
  - Array: the solver is given the true attitude (through the Earth field it subtracts), so there is no estimate to compare.
  - Bench: the decoder estimates no attitude; its references were captured at one.
- **Not yet:** Replay (the real capture keeps gravity per hold, no gyro track) and Device (the puck's IMU axes are not yet related to the hand; that needs a Zero that also records the puck's attitude).
