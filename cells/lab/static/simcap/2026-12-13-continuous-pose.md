# Continuous hand pose from the readings · 13 December 2026
Author: Claude (Claude Code session), at the owner's request while Astra is away. The goal: solve for arbitrary finger positions, not just binary chords, so the simulation can later generate training data. Evidence type: executed synthetic. No real captures were used. This work does not modify physics.mjs (sha256 81335564…, as in the [continuous observability review](/simcap/a/2026-12-13-continuous-observability-review.md)); the new code builds on it.

Relation to that review, written in parallel:
- **Same conclusion on observability.** Its independent 6×5 Jacobian check matches the result below: one sensor (A, or A−B) has rank at most three; two sensors need a known background or a prior.
- **This note answers its points 2 and 5.** It provides exact continuous truth exports split by session, and benchmarks constrained nonlinear least squares and a temporal estimator before any ML.
- **Its points 3, 4 and 6 stay open here as well.** One of them: the wear UI's rig generator differs from the exported burst's.

Source:
- `client/simcap/pose.mjs`: continuous hand.
- `client/simcap/estimate.mjs`: observability, solver and calibration.
- `client/simcap/trajectory.mjs`: sessions, motion and calibration routine.
- `client/simcap/continuous-ui.mjs`: page panel.
- `devtools/simcap-{pose.test,observability,solve,track,calibrate,continuous-data}.mjs`: tests, studies and generator.

Raw results: [observability](/simcap/a/2026-12-13-continuous-observability.json) · [single-reading solve](/simcap/a/2026-12-13-continuous-solve.json) · [tracking](/simcap/a/2026-12-13-continuous-tracking.json) · [calibration](/simcap/a/2026-12-13-continuous-calibration.json).

## The hand
- **19 joint angles:**
  - Thumb: CMC flexion, opposition and IP.
  - Index, middle, ring and little: MCP, PIP, DIP and abduction.
- **Ranges are authored, not measured.** physics.mjs's binary `hand` is one curve through this space: the synergy, with one number q per finger. `devtools/simcap-pose.test.mjs` checks the continuous hand against physics.mjs along that curve; the worst difference is 0. The test also checks that per-ring mounts at their nominal values reproduce the plain rig.
- **Magnets:** each ring sits on the middle phalanx (the thumb's on its first segment). It is a finite 6×3 mm disc, Br 1.4 T, from physics.mjs.
- **Two joints are unobservable.** DIP and thumb IP sit distal to the magnet, so no reading can see them. Estimates set them by rule: DIP = 0.62·PIP, and IP is derived from CMC. The training data still labels them.

Three parameterisations are solved:
- **S5:** one q per finger.
- **F10:** thumb CMC and opposition, plus MCP and PIP for each finger.
- **F14:** F10 plus abduction for each finger.

## R04 · what one reading can determine
`simcap-observability.mjs 200`:
- Central-difference Jacobian of every sensor axis with respect to the parameters.
- Rank and condition number, and the Cramér–Rao bound σ·√(Σ V²/λ) per parameter.
- 200 random poses, σ 0.5 µT, dorsal rings (physics.mjs default), finite discs.
- Sensor layouts, all 10 mm palmar of the palm plane:
  - **A:** the single centre sensor.
  - **AB:** adds a second sensor 28 mm toward the little finger.
  - **quad:** 2×2 grid.
  - **hex:** 3×2 grid.
- "bg" means a uniform background field is solved for as well.

| Set | A | AB | quad | quad bg | hex | hex bg |
|---|---|---|---|---|---|---|
| S5 | rank-deficient | full; p90 12.5° | 2.2° | 4.3° | 1.7° | 2.5° |
| F10 | rank-deficient | rank-deficient | 25.8° | rank-deficient | 10.6° | 21.0° |
| F14 | rank-deficient | rank-deficient | rank-deficient | rank-deficient | 36.9° | 205° |

Cells give the 90th-percentile worst-joint bound. Rank is counted per pose: a set is "full" only when every pose is full rank.

- **One sensor cannot recover a continuous hand.** Three numbers cannot fix five unknowns, so the single-sensor design can only ever decode a discrete set of chords.
- **The real requirement is the sensor count.** Continuous flexion per finger needs two sensors. Two joints per finger need at least four, and abduction needs six.
- **Ring position matters as much.** Rings on the palmar side, facing palm sensors, give 3–4× tighter bounds than dorsal rings (solve study below).

### One sensor, fewer coordinates
`simcap-one-sensor.mjs`: sensor A alone, background known, nominal mounts, noise only (σ 0.5 µT), 200 poses. The five finger flexions are tied into fewer coordinates. CRLB is for the worst coordinate, converted at 1 flexion unit ≈ 70°.

| Coordinates | Dorsal rings: median / p90 | Palmar rings: median / p90 |
|---|---|---|
| 5 fingers independently | rank 3 of 5 | rank 3 of 5 |
| thumb · index · middle+ring+little | 0.9° / 1.8° | 0.5° / 4.4° |
| thumb · index+middle · ring+little | 3.2° / 16.8° | 1.6° / 10.5° |
| thumb · four fingers together | 0.6° / 1.0° | 0.3° / 0.5° |

- **One sensor can recover three coordinates.** Three numbers can carry three of them, and a split along the hand's natural synergies (thumb, index, rest of the hand) is well conditioned.
- **What the bound leaves out:** mount uncertainty (calibration has to supply it, as for every layout), the background (it must come from the IMU and a known Earth vector), and model error when the hand leaves the subspace. That error is bias, as the abducting-hand row above shows.

## R05 · solving a single reading
`simcap-solve.mjs 60`:
- **Solver:** bounded Levenberg–Marquardt.
  - The Jacobian comes from point dipoles, for speed; the residual uses the exact finite cylinder.
  - Coarse-to-fine start: solve S5 first, then refine in the finer set from that start.
- **Truth** is drawn inside the solved family (DIP and IP by the same rule). An abducting hand solved without abduction is a separate row.
- **Gross:** any joint more than 15° off.

| Set | Layout | Rings | Background | Median error | p90 | Gross | Time per solve |
|---|---|---|---|---:|---:|---:|---:|
| S5 | AB | dorsal | known | 0.79° | 4.8° | 2/60 | 16 ms |
| S5 | hex | dorsal | solved | 0.18° | 1.8° | 0/60 | 42 ms |
| F10 | hex | dorsal | known | 0.64° | 5.6° | 7/60 | 320 ms |
| F10 | hex | palmar | known | 0.17° | 2.1° | 3/60 | 227 ms |
| F10 | hex | palmar | solved | 0.23° | 2.9° | 5/60 | 309 ms |
| F10 | quad | palmar | known | 0.33° | 3.5° | 4/60 | 210 ms |
| F14 | hex | palmar | known | 0.66° | 8.0° | 13/60 | 386 ms |
| F10 on an abducting hand | hex | palmar | known | 1.49° | 14.9° | 31/60 | 312 ms |

- **The solver reaches the bound.** Its medians sit at or below the Cramér–Rao median, so most of the error is the measurement's own.
- **Most remaining F14 failures are genuine ambiguity, not optimiser failure.** In these cases the wrong answer fits the readings at least as well as the truth does. They concentrate in middle-finger MCP and abduction.
- **The model must include every joint that moves.** Leaving abduction out when the hand abducts is the worst row in the table.

## R05 · tracking over time
`simcap-track.mjs 3 8`:
- Generated sessions: per-session ring mounts, sensor offsets and gains, wrist motion, and minimum-jerk joint motion between random poses.
- 50 Hz, F14, hex sensors, palmar rings.
- The tracker starts each frame from a constant-velocity prediction with a Gaussian prior of σ 4° per joint per frame. If the fit rms exceeds 3σ, it falls back to a full solve.
- Frames within 6 mm of a magnet (outside the validated field model) and railed frames are skipped.

| Condition | Mode | Median joint error | p90 | p99 | Frames with a joint >15° | Time per frame |
|---|---|---:|---:|---:|---:|---:|
| rig and sensors known | per-frame solve | 0.76° | 6.8° | 17.9° | 20.7% | 314 ms |
| rig and sensors known | tracking | 0.58° | 4.7° | 14.2° | 9.4% | 18 ms |
| sensors known, rings nominal | tracking | 11.8° | 46.1° | 77.6° | 100% | 613 ms (falls back every frame) |
| nothing known | tracking | 11.7° | 45.6° | 77.4° | 100% | 575 ms |

3 sessions × 8 s, 1,168 scored frames.

- **Tracking halves the gross frames and is about 17× faster than solving each frame independently.** That is fast enough for the page to run at 25 Hz in a browser.
- **The ring mounts must be known.** With offsets and gains known but nominal mounts, essentially every frame is wrong. The real rig's mount uncertainty (±15° clock, ±12° tilt, ±3 mm slide) is far larger than the signal the solver needs, so the mounts have to be calibrated.

## R03 · calibrating the rig from a held-pose routine
`simcap-calibrate.mjs 6 8`. The wearer is asked for 16 poses:
- open, half, fist;
- each finger alone;
- spread, thumb across;
- four mixed poses;
- hook, table.

Each pose is held roughly: every joint is off by N(0, 8°), and 8 readings are averaged, at a known wrist attitude. Bundle adjustment then solves for:
- 20 mount deltas (clock, tilt, slide and radius per ring);
- 18 sensor offsets and 18 gains;
- every held pose's 14 angles.

The priors are weak (mounts 20°/15°/4 mm/1.5 mm, offsets 30 µT, gains 4%, poses 8°).

What went wrong first, and what fixed it. The first run (fit 0.29 and 0.41 µT on sessions 101 and 102) failed on session 103: fit 3.07 µT, mounts 16° and 5 mm off, and 99% of later frames gross. There were three distinct causes:
1. **Local minimum.** Started at the true rig, session 103 fits to 0.13 µT, so the model was right and the optimiser was not. Holding the poses to ±3° first and then releasing them to ±8° (continuation) halves every session's residual: 0.29 → 0.14 µT on session 101, and 3.07 → 0.40 µT on session 103.
2. **Too few readings for the unknowns.** 16 poses × 18 readings is 288 numbers for 280 unknowns. That leaves too little margin, so the fit tunes itself to the noise: 0.14 µT is below the 0.175 µT the true rig gives, and gains stay 1–2% off. The fix is a change to the routine: hold each pose through four wrist attitudes. Earth's field (about 50 µT) then turns in the sensor frame while the magnets' field does not. This separates gain and offset from the magnets and adds readings without adding pose unknowns.
3. **Clipped readings.** Some calibration poses push an axis to the 16-bit rail (about 3,200 µT). A clipped value contradicts the field model and bends the fit (sessions 104 and 107 failed this way). Railed axes are flagged on the hardware, so they now carry zero weight.

`calibrateRobust` combines these:
- The staged solve first.
- If the fit is still above 0.35 µT (about twice the noise of an 8-reading average), restarts: from a one-turn subset, then from perturbed mounts. The lowest residual wins.
- The fit residual itself flags a bad calibration, so a failure is detectable without ground truth.

Six sessions, 8 s of free motion each, tracked with the learnt rig and compared against tracking with the exact rig:

| Session | Exact rig: median / gross frames | 1 turn: fit, median / gross | 4 turns: fit, median / gross |
|---|---|---|---|
| 101 | 0.64° / 3.7% | 0.14 µT, 1.35° / 19.3% | 0.25 µT, 1.32° / 22.8% |
| 102 | 0.56° / 14.1% | 0.14 µT, 1.43° / 30.2% | 0.19 µT, 1.08° / 14.7% |
| 103 | 0.53° / 10.7% | 0.26 µT, 1.20° / 23.5% | 0.18 µT, 1.51° / 29.5% |
| 104 | 0.48° / 2.8% | 0.13 µT, 1.31° / 21.5% | 0.18 µT, 1.29° / 10.7% |
| 105 | 0.35° / 2.2% | 0.18 µT, 1.43° / 12.4% | 0.18 µT, 0.99° / 8.9% |
| 106 | 0.81° / 12.2% | 0.20 µT, 2.17° / 19.8% | 0.17 µT, 1.50° / 12.8% |
| mean gross | 7.6% | 21.1% | 16.6% |

"Gross" counts frames with any of the 14 joints more than 15° off.

- **Every calibration converged.** The worst session needed 6 attempts.
- **Four turns help, but not reliably.** They cut gain error from 1–2% to 0.3–0.6% and reduce gross frames in four sessions of six, but are worse on 101 and 103.
- **Calibration still costs about twice the exact rig's error.** The residual error sits mainly in ring tilt (3–6° worst per session), which the routine barely constrains, and in slide on some rings (up to 3 mm).
- **Next for the routine:** poses chosen for tilt sensitivity, and online refinement of the mounts during free motion.

## Training data
`node devtools/simcap-continuous-data.mjs OUT_DIR [sessions=10] [seconds=60] [hz=50] [layout=hex] [side=palmar] [first-seed=1000]`

For each session it writes:
- `session-<seed>.csv`, one row per sample:
  - time;
  - all 19 joint angles (truth, degrees);
  - wrist yaw, pitch and roll;
  - every sensor axis as read (µT, with offset, gain, noise, quantisation and rail);
  - a rail flag;
  - the nearest magnet's clearance (mm).
- `session-<seed>.json`, the session's fixed conditions: ring mounts, sensor offsets and gains, wrist motion, rig.
- `manifest.json`, the run's settings and notes.

Size and speed: 4 sessions × 30 s at 50 Hz took 1.4 s and about 465 kB of CSV per session. About 1.7% of rows hit the rail, and none fell inside the near-field limit.

Rules for use:
- **Split by session, never by row:** neighbouring rows are 20 ms apart.
- **Mask rows with `rail` = 1 or clearance under 6 mm.**
- **Do not train on DIP or thumb IP as targets** without a magnet that sees them.

The generated data is not committed to the cell; regenerate it from the seeds.

What the data does not have:
- **Hand geometry:** no anatomy or hand-size variation; one set of authored bone lengths and joint ranges.
- **Motion:** no joint coupling beyond the synergy-plus-noise sampler, no tremor, no contact or self-collision limits.
- **Disturbances and timing:** no soft iron, no external magnetic disturbances, no sensor drift, and no IMU or sampling-time error (the [virtual clock](/simcap/a/2026-12-13-virtual-clock.md) has these and is not yet joined to this path).
- **Validation:** no real-capture validation.

## On the page
The SIMCAP page has a "Continuous hand" panel (hidden in the gallery preview). It plays a 40 s session at 25 Hz. A top view and a side view show the true hand (outline) and the solved hand (solid), alongside the per-joint table, the error statistics and the fit residual.

Controls:
- **Sensors:** hex, quad or AB.
- **Rings:** palmar or dorsal.
- **Session:** 101–104.
- **Calibration:**
  - the 16-pose routine, with one or four wrist turns;
  - the rig known exactly;
  - sensors only;
  - none.

The calibration runs in the page.

## What this establishes and what it does not
Established (synthetic):
- **Continuous solving works.** With six palm sensors facing palmar rings, the model can track 14 joint angles continuously: median error under a degree in steady tracking.
- **What it rests on:**
  - the sensor count (R04);
  - a temporal prior (R05);
  - a calibration routine that solves ring mounts and sensor gains together and rejects its own failures (R03).
- **What it changes for the existing direction:**
  - The one-sensor GAMBIT design cannot recover a continuous hand at any noise level.
  - Dorsal rings cost a factor of 3–4 in precision.

Not established:
- **Nothing here is checked against real data.** None of it touches a real capture, and the v0.2 [physical bench](/simcap/a/2026-12-12-physical-bench.md) found that the plant under-predicts real single-finger deltas and that real compounds are not additive. The absolute numbers above describe this plant, not a hand.

## Next
1. **A high-signal geometry family beside the dorsal default.** Real single-finger deltas are 444–3,295 µT; the dorsal default gives about 100 µT. Palmar rings over palm sensors give readings of that order. Keep both families and report every result per family. The real capture remains a scale and failure comparator (R01 comparison-only, as the programme now says), not a fitting target.
2. **R04 layout search.** Optimise sensor positions (and count) against the Cramér–Rao bound over random poses and held-out mount draws, with the rail as a constraint. Hex palmar is a starting point, not an optimum.
3. **R05 models.** Train on generated sessions, with the solver as baseline and teacher:
   - a direct regressor from readings to angles;
   - a learned residual on top of the LM solve (the self-supervised residual idea from the [direction review](/simcap/a/2026-12-13-direction-review.md)).

   Score on held-out seeds and mounts, report worst sessions, and keep DIP and IP out of the targets.
4. **R03 on real hardware.** Test the routine's two assumptions: wrist attitude known from the IMU, and poses held to ±8°. Measure how long the routine takes a person.
5. **Join the virtual clock and wear state.** Feed the multirate sampling and the slipping-ring wear model from [Astra's wear study](/simcap/a/2026-12-13-wear-layout.md) into the generator, so training data includes the rig drifting during a session.
