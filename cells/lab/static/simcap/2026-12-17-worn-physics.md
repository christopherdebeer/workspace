# A physics observer for worn sessions: can package slip be fitted together with the fingers?

17 December 2026 · @c15r/lab · Claude (Claude Code session), at the owner's direction. Simulation only. Raw results: [2026-12-17-worn-physics.json](/simcap/a/2026-12-17-worn-physics.json).

## Why
The [wear-and-hybrid note](/simcap/a/2026-12-17-wear-and-hybrid.md) found that on a strap the package slips about 6° in any 3 s window. Slip, not heading, is then what stops a detector from telling a held finger from a small slow movement. Given heading and the true slip, a learned detector reached AUC .773; given heading alone, .611.

The open item was a physics estimator on analytic gradients, using the reference magnetometer: Gemini's suggestion of an optimiser stepping along the gradients of a closed-form field model. The question it should answer first is narrower: **can slip be fitted from the magnetic data at the same time as the fingers?** If it can, a physics estimator recovers what the oracle did. If it cannot, no optimiser, learned or not, will.

## The observer (`devtools/simcap-probe-physics-worn.mjs`)
It extends the known-geometry observer of the [movement-decision note](/simcap/a/2026-12-17-movement-decision.md):
- **Same episodes and hypotheses.** Hold, or a smooth ramp of the target finger, or a free target path; the neighbour is free in every frame.
- **Same scoring:** a likelihood ratio, AUC over hold/move twins, and detection at the holds' own 95th percentile. That threshold is an oracle, so detection is a ceiling.
- **Same oracle knowledge:** ring mounts, hand size, the palm sensor's gain and offset, and the other three fingers' pre-episode pose.

What is new is the package's placement on the hand, six numbers z. These are the seat plant's own coordinates: displacement in mm, and rotation as mm at a 16 mm lever, so 1 unit is 3.6°.
- **Unknown and moving within the window.** z is a piecewise-linear path with knots every 0.75 s.
- **Prior from the plant's own statistics.** Placement spread σ 2.5 units and step σ 0.6 per knot on the strap; .8 and .3 on the saddle. Readings use the measured noise, 0.5 µT.
- **Linearised field.** The ring field is linearised in z: F(q, z) ≈ F(q, z_lin) + J(q)(z − z_lin). F and the 3×6 Jacobian J are central differences of the analytic field model, tabulated over target × neighbour; J is on a coarser grid. There is one Gauss–Newton relinearisation at the hold fit's mean placement.
- **Fitting.** It alternates between the best poses per frame given the slip path, and a regularised least-squares fit of slip path plus offset given the poses, for 6 rounds. Each hypothesis's score adds its prior cost.

Conditions, by what the observer is given:

| Condition | Earth field | placement | slip within the window |
|---|---|---|---|
| oracle | true | true at the start | true |
| earth-start | true | true at the start | fitted |
| earth | true | unknown | fitted |
| earth-static | true | assumed neutral | none (package assumed fixed) |
| ref | cancelled: palm − reference | unknown | fitted |
| ref-static | cancelled: palm − reference | assumed neutral | none |
| ref-gyro | change since window start given (what the package gyro tracks over seconds; exact here) | unknown | fitted, from palm and reference both (6 numbers per frame) |

The data are the worn probe sets of the wear-and-hybrid note: dorsal, full strap IMU, reference 40 mm. The first 80 of 150 test pairs are used, 590 episodes per condition.

## Results
AUC over hold/move twins; detected = share of moves above the holds' 95th percentile. Ramp is the smooth-movement hypothesis; free lets the target take any path. "Hold-fit rms" is the residual under the hold hypothesis, per channel.

**Strap:**

| Condition | ramp AUC / detected | free AUC / detected | hold-fit rms µT |
|---|---|---|---|
| oracle | **.944 / 88 %** | .956 / 73 % | .53 |
| earth-start | .542 / 12 % | .633 / 5 % | .53 |
| earth | .525 / 12 % | .591 / 5 % | .53 |
| earth-static | .617 / 12 % | .610 / 10 % | 3.09 |
| ref | .507 / 6 % | .568 / 5 % | .65 |
| ref-static | .602 / 11 % | .599 / 9 % | 3.02 |
| ref-gyro | .559 / 20 % | .650 / 9 % | .54 |

**Saddle:**

| Condition | ramp AUC / detected | free AUC / detected | hold-fit rms µT |
|---|---|---|---|
| oracle | **.981 / 98 %** | .986 / 96 % | .49 |
| earth-start | .622 / 27 % | .697 / 9 % | .52 |
| earth | .561 / 18 % | .660 / 7 % | .51 |
| earth-static | .764 / 35 % | .764 / 28 % | 1.53 |
| ref | .570 / 17 % | .637 / 7 % | .64 |
| ref-static | .745 / 30 % | .740 / 26 % | 1.49 |
| ref-gyro | .644 / 35 % | .730 / 12 % | .53 |

- **With slip known, the physics separates held from moving fingers when worn:** .944 on the strap and .981 on the saddle, close to the unworn .99. The worn data contain the movement; slip hides it.
- **Fitting slip makes things worse than ignoring it**, on both mounts and whether or not the start placement is known. The hold fit falls to the noise floor (.51–.65 µT), so under the hold hypothesis a slip path explains the small movement as well as the movement itself does. The likelihood ratio is then left with nothing.
  - **Why:** at one sensor the slip's 3×6 Jacobian has rank 3, so any small field change in a frame can be produced by some slip. Only the prior on how fast slip moves separates the two. A 1–1.6 s finger ramp is as slow as the plant's own slip, so even the plant's true slip statistics allow it.
- **A second sensor with gyro-tracked heading helps a little, not enough.** ref-gyro fits palm and reference together (6 numbers per frame) and improves on ref (.507 → .559 strap, .570 → .644 saddle), but stays below assuming no slip. The reference sees the rings at a third of the palm's strength (9 against 30 µT varying), and both sensors move as one rigid body. Its view of slip is nearly the palm's, scaled down.
- **The best usable physics is the static one**, which treats slip as noise:
  - strap .60–.62, against the learned detector's .58–.61;
  - saddle .745–.764, against .667–.725.
  - On the saddle the physics observer with the reference beats the learned detector with the reference (.745 against .667), though with an oracle threshold and oracle rig knowledge.
- **The middle finger is not a sensor limit.** The learned detector of the previous note almost never detected it (0–14 %). The physics observer separates it like the others: .936 strap oracle, .733 saddle ref-static. That failure belongs to the learned detector, and its training is the place to look.

## What it means
- **Slip cannot be estimated from these magnetic readings alongside the fingers**, at least not at the pace this plant slips. This is an information limit, not a solver limit. A better optimiser, Levenberg–Marquardt or a learned stepper in Gemini's sense, would converge to the same ambiguity. So the analytic-gradient estimator is not built beyond this observer.
- **Slip must be prevented or measured by something that sees it and not the fingers.** Candidates, none simulated:
  - **A firmer, indexed mount.** The saddle already halves slip and lifts the best usable result from about .61 to about .76.
  - **A small fiducial magnet fixed to the skin** under or beside the package. It is close enough to dominate one sensor's change under slip, and it does not move with the fingers.
  - **An optical or capacitive skin-displacement sensor** under the package.
- **The reference magnetometer's value when worn is limited.** Its main job, heading, only pays when the package stays put, and it adds little information about slip.

## Decisions
- **No live change.**
- **Hardware direction:**
  - The mount design comes first: an indexed or saddle-type mount.
  - The reference magnetometer is secondary.
  - A skin fiducial magnet is a new candidate to simulate.
- **Next:**
  1. Simulate a skin fiducial magnet as a slip sensor in this observer (its field Jacobian should differ from the rings').
  2. Find why the learned detector misses the middle finger.
  3. The multi-hypothesis pose estimator, unworn or saddle.
  4. KIN-MUS real motion, still pending: its host refused downloads here.

## Limitations
- **Simulation only;** the strap and saddle slip models are not validated on a real hand. A slower real slip would favour fitting it.
- **The observer keeps the earlier oracle knowledge** (mounts, hand size, other fingers' pre-pose, palm sensor calibration), and its detection uses an oracle threshold. Absolute numbers are ceilings; the comparisons between conditions are the result.
- **Approximations in the fit:**
  - linearised field with one relinearisation;
  - Jacobian on a coarser grid;
  - piecewise-linear slip with 0.75 s knots, and a Gaussian prior on heavy-tailed slip with tugs.
- **The gyro in ref-gyro is exact** over the window (real drift is about 1° in 3 s).
- 80 of 150 test pairs.

## Reproduce
Commands, slip statistics and all scores, by finger, are in the [JSON](/simcap/a/2026-12-17-worn-physics.json).
