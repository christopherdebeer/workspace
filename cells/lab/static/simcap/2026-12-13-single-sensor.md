# One sensor + IMU: a synergy hand as continuous values · 13 December 2026
Author: Claude (Claude Code session), at the owner's direction: one palm sensor is the practical device, so solve what one sensor can, model the IMU properly, and build the training data around that. Evidence type: executed synthetic. No real captures were used. physics.mjs is not modified.

Source:
- `client/simcap/imu.mjs`: gyro, accelerometer and attitude filter.
- `client/simcap/single.mjs`: synergy hand, sessions, filter and calibration.
- `client/simcap/single-ui.mjs`: page panel.
- `devtools/simcap-single.mjs`: study.
- `devtools/simcap-single-data.mjs`: generator.
- `devtools/simcap-one-sensor.mjs`: observability check.

Raw results: [study JSON](/simcap/a/2026-12-13-single-sensor.json).

Builds on:
- the [continuous-pose note](/simcap/a/2026-12-13-continuous-pose.md): its six-sensor results are an upper bound, not a design;
- the [continuous observability review](/simcap/a/2026-12-13-continuous-observability-review.md);
- Muse's R04 sweep, which reaches the same conclusion on single-sensor rank.

## Why three coordinates
- **One magnetometer gives three numbers per sample,** so it cannot fix five independent fingers (rank 3 of 5 at every pose).
- **It can fix three.** Tie middle, ring and little into one grasp coordinate, beside thumb and index. Their noise-only bound with a known rig and background is 0.5–0.9° median (palmar or dorsal rings). Tying all four fingers together is better still, but loses the index.
- **The three coordinates:**
  - thumb (0 open … 1 closed);
  - index;
  - grasp (middle, ring and little).

  A full pose projects onto them as follows: thumb from CMC flexion, each finger from the mean of its normalised MCP and PIP flexion, grasp from the mean of the three fingers.

## The IMU (`imu.mjs`)
**The gyro.**
- Body rate comes from the session's wrist motion.
- An at-rest residual bias (σ 0.3°/s per axis) wanders as a random walk (0.004°/s/√s), plus white noise (0.07°/s per sample).

**The accelerometer.**
- It reports gravity seen in the hand frame, plus low-passed linear acceleration of the hand (σ 0.4 m/s², 0.3 s), plus noise (0.03 m/s²).

**The attitude filter.**
- A complementary filter integrates the gyro and pulls estimated gravity toward the accelerometer's.
- It recovers attitude exactly with ideal sensors.
- With the noise above, tilt stays within about 2° and heading drifts about 10° per minute.

**The magnetometer cannot correct heading.** The finger magnets dominate it, so heading comes from the gyro alone and is never given to the estimator. The session starts with the filter's heading off by a random amount (±180°).

All figures are typical consumer-MEMS values, authored, not measured.

## The hand leaves the synergy
Real fingers do not move in lockstep. Each session draws its targets in the three coordinates, then departs from them by its coupling:

| Coupling | Middle/ring/little spread about grasp | MCP–PIP disagreement | Abduction |
|---|---|---|---|
| exact | 0 | 0 | 0 |
| tight | σ 0.05 | σ 3° | σ 2° |
| natural | σ 0.15 | σ 8° | σ 5° |
| independent | fingers drawn independently | σ 10° | σ 8° |

**Small departures cost a lot of field.** Measured on the palmar rig, with a median signal of about 150 µT at the sensor:
- a 3° MCP–PIP disagreement changes the reading by a median of 7 µT (p90 23 µT);
- a 0.05 spread among the three grasp fingers changes it by 13 µT (p90 44 µT).

Both are far above the 0.5 µT sensor noise. For one sensor, model error, not noise, sets the floor.

## Estimator
`trackSingle` is an iterated extended Kalman filter over [thumb, index, grasp, heading error]:
- **Start.** The heading is found from the opening second of open hand: the reading minus the open hand's predicted magnet field leaves Earth's field, whose direction gives the heading.
- **Motion model.** The coordinates follow a random walk (0.05 per sample) and the heading a slow one (0.03° per sample).
- **Measurement noise** is 0.5 µT of sensor noise plus 10 µT of allowance for hands that leave the subspace.
- **Recovery.** The map from coordinates to readings is not one-to-one everywhere. When the innovation stays far outside the filter's expectation for 5 samples, the filter restarts from the best node of a 13³ grid. About 0.7 ms per sample in Node.

**A learned reference.** Nearest neighbours (k = 10) on 20,000 static readings with the same coupling, Earth removed exactly. This estimates what a learned static model could reach:
- **rig known:** one rig, trained and tested;
- **rig unknown:** trained on 30 rigs, tested on 10 others.

## Calibration
`calibrateSingle` uses 12 poses in the three coordinates, each held through 4 wrist attitudes, with 8 readings averaged. A bundle adjustment solves for:
- 20 mount deltas;
- the sensor's offset and gain;
- a heading offset and its drift;
- each held pose's coordinates.

**What it recovers.** It finds the IMU heading to 0.1–1.6°. It cannot pin down the ring mounts: three readings per pose leave them underdetermined, and errors of 10–30° remain.

## Results
`node devtools/simcap-single.mjs 4 20`: 4 sessions × 20 s at 50 Hz per condition, MEMS IMU, heading unknown at start. Each cell gives the coordinate error, median / p90, pooled over thumb, index and grasp, in flexion units (1 = the full range; 0.1 ≈ 7° of MCP plus 8° of PIP).

| Rings | Hand | Filter, rig exact | Filter, calibrated | Filter, nominal | Learned ref, rig known | Learned ref, rig unknown | Earth |
|---|---|---|---|---|---|---|---|
| palmar | exact | 0.013 / 0.078 | 0.126 / 0.496 | 0.147 / 0.563 | 0.008 / 0.046 | 0.102 / 0.275 | 1.2 µT |
| palmar | tight | 0.068 / 0.378 | 0.150 / 0.484 | 0.168 / 0.593 | 0.050 / 0.170 | 0.110 / 0.289 | 1.4 µT |
| palmar | natural | 0.131 / 0.490 | 0.224 / 0.763 | 0.204 / 0.630 | 0.106 / 0.298 | 0.140 / 0.353 | 2.3 µT |
| palmar | independent | 0.205 / 0.560 | 0.255 / 0.615 | 0.239 / 0.613 | 0.122 / 0.326 | 0.137 / 0.352 | 6.2 µT |
| dorsal | exact | 0.021 / 0.080 | 0.091 / 0.222 | 0.171 / 0.446 | 0.009 / 0.029 | 0.104 / 0.273 | 1.2 µT |
| dorsal | tight | 0.060 / 0.181 | 0.110 / 0.272 | 0.188 / 0.487 | 0.046 / 0.140 | 0.109 / 0.292 | 1.4 µT |
| dorsal | natural | 0.122 / 0.368 | 0.172 / 0.458 | 0.226 / 0.548 | 0.102 / 0.262 | 0.133 / 0.343 | 1.8 µT |
| dorsal | independent | 0.193 / 0.503 | 0.195 / 0.464 | 0.237 / 0.544 | 0.115 / 0.290 | 0.133 / 0.321 | 3.3 µT |

"Earth" is how far the filter's predicted Earth field (from its heading estimate) is from the true one, median.

**On an exact synergy hand, the design works.**
- The filter with the rig known reaches about 0.01–0.02 units (about 1°) and tracks the IMU heading by itself, keeping Earth's field within about 1 µT.

**On a natural hand, every method sits near 0.1 units median with a p90 of about 0.3.**
- Dorsal rings, the comfortable choice, do as well as palmar with one sensor, and slightly better on p90. The palmar advantage seen with six sensors does not carry over.
- That is roughly 3–5 dependable levels per coordinate, or continuous values with ±0.1 typical error. This is coarse continuous control (how far the pinch, point or grasp is closed), not joint angles.
- The learned reference beats the filter by 1.2–2× on p90. The gap is what a trained model can recover by learning how real hands depart from the synergy, which a physics model with a fixed synergy cannot.

**Calibration barely helps; training across rigs is as good as calibrating.**
- With palmar rings, the calibrated filter is no better than the uncalibrated one on natural hands, because the single-sensor routine cannot pin down the mounts.
- With dorsal rings, calibration helps (natural hand p90 0.46 against 0.55 nominal).
- The learned reference trained across 30 rigs (rig unknown) is within about 0.03 units of one trained on the rig itself.
- So for one sensor, training across rigs, with at most a short open-hand reference, is the more promising route than mount calibration. Supplying reference-pose readings as extra inputs did not help the nearest-neighbour reference; a trained model may do better.

**Independent fingers are out of reach.**
- An "independent" hand gives 0.12–0.26 median whatever the estimator: the information is not in three numbers.

## Training data
`node devtools/simcap-single-data.mjs OUT_DIR [sessions=20] [seconds=60] [hz=50] [side=palmar] [coupling=mix] [first-seed=5000]`

For each session it writes:
- `session-<seed>.csv`, one row per sample:
  - **inputs:** gyro (°/s), accelerometer (m/s²) and magnetometer (µT), raw as the device would report them, the magnetometer with its session offset, gain, Earth field, noise, quantisation and rail;
  - **truth:** time, all 19 joints, the three coordinates, each finger's flexion, the true wrist attitude, a rail flag and clearance.
- `session-<seed>.json`: mounts, sensor offset and gain, coupling, IMU figures, Earth vector.
- `manifest.json`.

Speed: 3 sessions × 30 s took 0.6 s (about 430 kB of CSV per session).

Rules for use:
- **"mix"** cycles the tight, natural and independent couplings across sessions.
- **Split by session.**
- **Do not feed the attitude columns to a model:** they are truth, and a real device has only the IMU.

## Limits
**The hand.**
- One hand geometry; authored couplings and ranges.
- No tremor, contact or self-collision.

**The sensors.**
- No soft iron, magnetic disturbances or drift of the magnetometer itself.
- The IMU's linear acceleration is noise, not hand dynamics.

**The estimators.**
- The filter's synergy map is fixed. The nearest-neighbour reference is static, with Earth removed exactly, so it is a rough guide, not a bound.

**Not validated.**
- Not checked against a real capture. The plant's field scale is still below the recorded GAMBIT deltas (about 150 µT at the single sensor here, against 444–3,295 µT recorded).

## Next
1. **Train models on generated sessions:**
   - a small MLP on (mag, gravity direction) per sample;
   - a GRU over a window of raw gyro, accelerometer and magnetometer readings.

   Score on held-out seeds and rigs, per coupling, against the filter and the nearest-neighbour reference. This is the test of whether learning the hand's departures recovers the 1.2–2× gap and beyond.
2. **Single-sensor placement and magnet design.** Muse's sweep finds distal and proud placements much stronger. Rerun the three-coordinate bound and the model-error floor over sensor position, ring side and magnet size, under a real packaging envelope. A bigger signal does not shrink model error relative to signal, so measure both.
3. **Choose the coordinates from data.** Take principal components of real or literature hand-motion data in place of the authored thumb/index/grasp split, and score which three are most observable and most useful.
4. **Join the wear model and the virtual clock** to the generator, so sessions include ring slip and multirate sampling.
