# Is a movement decision in the raw stream? Direct detectors, a known-geometry comparison, and what the "known rig" gain was

17 December 2026 · @c15r/lab · Claude (Claude Code session), acting on a review the owner pasted in. Simulation only, dorsal layout, unworn. Raw results: [2026-12-17-movement-decision.json](/simcap/a/2026-12-17-movement-decision.json).

## Why
The review argued that the GRU has earned its place as the reference estimator, but had been promoted too early into an explanation of what one palm sensor can recover. Its points:
- **The detection AUC tested the pose model, not the sensor.** The [hold-or-move note](/simcap/a/2026-12-17-hold-or-move.md) reported an AUC of .51 by ranking the GRU's estimated flexion change. A pose regressor can discard evidence that a movement decision needs. Only the matched-reading pairs were shown to be indistinguishable; the ordinary probe pairs were never tested on the raw signal.
- **Recovery is not detection.** The little finger recovered 47 % of its movement yet had detection AUC .51: the model responds to it, but its output is a poor rule for deciding from one episode.
- **The "known rig" gain conflates two things.** The history study's +rig input supplied both the mount and hand constants and the true Earth field at every frame. Splitting them would show what a wearer calibration could buy.

It proposed challengers given the same causal streams: a short-window direct detector trained on hold/move labels, with a GRU on the same labels as control; a physics comparison of the two hypotheses under known geometry, then with uncertainty; and a multi-hypothesis pose estimator. Decide by small movements detected at a fixed false-alarm rate on holds, with the threshold set on validation rigs.

## Correction
The hold-or-move note called the failure "an observability limit" and decided to treat held-finger drift as "an observability problem". **That was wrong.** Under known geometry the raw magnetic history separates holds from small moves almost perfectly (§2). A learned detector gets much of the way there (AUC .885) once it knows the Earth field's direction at the sensor (§3). The information is in the stream. The pose models do not extract it, mainly because they do not know the hand's heading.

## Setup
- **Test:** the hold-or-move probe, unchanged: 150 pairs of 60 s sessions on new rigs, with each pair identical except one finger. The 1 088 episodes target the index to little fingers. Thumb targets are left out because the v2 hand's contact model pushes the thumb when the index closes, so a thumb "hold" is not still.
- **Training data for detectors:** the same episode design on other rigs, with the training pose prior.
  - `probetrain`: 1 200 sessions, 600 rigs, seeds from 340000.
  - `probeval`: 120 sessions, 60 rigs, seeds from 350000.
- **Labels:** per finger and frame, "moving" if its true flexion changed by more than 0.005 over the last 0.4 s. 6.6 % of finger-frames are moving.
- **Decision rule:**
  - An episode's score is the largest per-frame score for the target from the episode start to 0.8 s after the move would end, the same window in both twins.
  - The threshold is set at 5 % false alarms on the validation holds and then applied to the test rigs.
  - Reported: moves detected, the test false-alarm rate, AUC, and onset delay from the true move onset (moves last 1.0–1.6 s).
- **Scripts:** `devtools/simcap-movedetect.py` (detectors and scoring), `devtools/simcap-probe-physics.mjs` (§2). `devtools/simcap-layoutbench-gen.mjs` gains `SPLIT=probetrain|probeval`, `SIMCAP_LAYOUTS` and `SIMCAP_FIXED_RIG`; `devtools/simcap-history-rig.mjs` gains `SIMCAP_YAW_ERR`.

## 2 · Known geometry: can the magnetic histories tell?
For each observed 3-axis history, two hypotheses are fitted:
- **Hold:** the target stays at its pre-episode flexion and the neighbour may take **any** path (a free flexion every frame).
- **Move:** the same, plus a smooth ramp of the target of unknown size, onset and duration.

The score is the drop in squared residual (a generalized likelihood ratio). Fields come from the simulator's own hand and field model on a grid over the two fingers, so contacts are included. The observer knows the other three fingers' pre-episode pose and re-zeroes on the first 0.5 s. The threshold is each condition's own hold 95th percentile, so this is a ceiling, not a deployable rule.

| What the observer gets wrong | AUC | moves detected | hold-fit RMS (µT) |
|---|---|---|---|
| nothing (exact) | .99 | 99 % | 0.51 (sensor noise 0.5) |
| ring mounts, clock/tilt σ 2°, slide 0.4 mm | .98 | 92 % | 0.62 |
| ring mounts, σ 4°, 0.75 mm | .95 | 76 % | 0.82 |
| ring mounts, σ 8°, 1.5 mm | .86 | 49 % | 1.32 |
| attitude, yaw σ 2° (pitch, roll 0.4°) | .99 | 96 % | 0.64 |
| attitude, yaw σ 5° | .94 | 75 % | 0.95 |
| attitude, yaw σ 10° | .85 | 48 % | 1.61 |
| mounts 8° and yaw 10° | .79 | 41 % | 2.12 |

- Little is easiest (AUC .92 even with 8° mount error); the other three are similar.
- Detection grows with movement size: at 8° mount error, 36 / 51 / 59 % for changes of 0.08–0.12, 0.12–0.16 and 0.16–0.2.
- Fitting the target's path freely, frame by frame, instead of as a ramp gives the same AUCs to within .01.

## 3 · Learned detectors on fresh rigs
Each model sees one causal stream at a time. **TCN:** a short-window temporal convolution with a 2.5 s receptive field and 64 channels. **GRU:** the estimator's network with a per-finger movement head. Both use 10 s crops, batch 32 and seed 1.

| Model | AUC | moves detected | false alarms (test) | onset delay (median) | index / middle / ring / little detected |
|---|---|---|---|---|---|
| pose GRU, long (settled change) | .52 | 5 % | 3.5 % | 0.73 s | 0 / 3 / 4 / 13 % |
| pose GRU, still weight 3 (settled) | .51 | 5 % | 3.0 % | 0.82 s | 1 / 1 / 5 / 14 % |
| pose GRU, still weight 3 (largest deviation) | .52 | 5 % | 3.4 % | 0.82 s | 0 / 1 / 4 / 13 % |
| GRU on labels, 2 500 steps | .51 | 5 % | 5.1 % | 0.42 s | 12 / 0 / 7 / 0 % |
| TCN on labels, 2 500 steps | .52 | 7 % | 5.5 % | 0.45 s | 3 / 0 / 19 / 4 % |
| TCN, 10 000 steps | .57 | 10 % | 5.6 % | 0.68 s | 11 / 1 / 14 / 13 % |
| TCN, 30 000 steps | .58 | 15 % | 7.7 % | 0.69 s | 17 / 3 / 18 / 19 % |
| TCN, one fixed rig (train and test), 2 500 steps | .54 | 8 % | 5.8 % | 0.54 s | 7 / 0 / 19 / 4 % |
| TCN + rig constants and Earth field, 2 500 steps | .50 | 4 % | 4.4 % | — | (did not learn: validation loss stayed at the base rate) |
| **TCN + Earth field in the sensor frame, 10 000 steps** | **.885** | **61 %** | **4.0 %** | **0.82 s** | **65 / 31 / 65 / 83 %** |

The same Earth-informed TCN, not retrained, given an Earth vector computed with a constant per-session attitude error:

| Yaw error σ (pitch, roll a fifth) | AUC | moves detected | false alarms |
|---|---|---|---|
| 0 | .885 | 61 % | 4.0 % |
| 2° | .866 | 53 % | 3.3 % |
| 5° | .811 | 42 % | 4.7 % |
| 10° | .734 | 28 % | 4.6 % |

What this shows:
- **Changing the target alone barely helps.** At the same budget, the label-trained GRU and TCN are as poor as the pose model (.51–.52). Training the TCN longer raises it to .58, where it plateaus while its false alarms drift up.
- **Rig variation is not the obstacle.** On a single fixed rig the TCN is hardly better (.54).
- **The Earth field is.** As the wrist turns, the Earth field (about 50 µT) sweeps through the sensor as fast as the wrist turns (85°/s median in these sessions), while a small finger movement changes the reading by a few µT. Told that field, the detector finds 61 % of the small moves at a 4 % false-alarm rate on rigs it never saw, approaching, though still below, the known-geometry observer with 4–5° errors (.94–.95, 75–76 %). The onset delay is 0.8 s from the start of a 1.0–1.6 s movement.
- **Supplying constants naively hurts.** With 600 training rigs, the 32 constants let the model learn the session instead of the movement.

## 4 · The history study's "known rig", split
3 s window models, dorsal, held-out behaviour (`devtools/simcap-history.py`, same budget as the [history study](/simcap/a/2026-12-17-history-length.md)):

| Extra input | flexion median / p90 | structured | 2σ coverage |
|---|---|---|---|
| none | .174 / .415 | .201 | .948 |
| running statistics | .167 / .408 | .192 | .943 |
| rig constants only | .176 / .445 | .199 | .896 |
| Earth field only | .154 / .395 | .174 | .946 |
| both (the study's "+rig") | .140 / .397 | .146 | .898 |

Most of the known-rig gain, .020 of .034, is the Earth field: knowing the hand's attitude including heading. The constants alone do nothing and hurt calibration and p90. They add .014 only once the Earth field is known. The review was right to ask: a wearer calibration that recovers mount constants would buy little on its own here. Knowing heading buys more.

## What it means
- **The estimator was the bottleneck, not the sensor**, for small moves during a neighbour's bend under the simulator's geometry. The decisive missing quantity is the Earth field's direction at the palm sensor.
- **The 30 s history was partly doing this.** A long window can infer heading from how the field swings as the wrist turns, which matches the history study's "implicit calibration" and refines it: most of what was calibrated was heading, not mounts.
- **The hardware argument has changed shape.** It is not "add a second finger-sensing site". It is "know heading". Two ways to test:
  - **Software:** gyro-integrated attitude, anchored by a short heading routine. The yaw-error table says the anchor needs to hold to about 2–5° to keep most of the gain.
  - **Hardware:** a reference magnetometer far from the rings, on the strap or wrist, measuring the Earth field directly. Strap slip and the rings' residual field at that site would set its accuracy. This can be simulated next with the seat plant.

## Decisions
- **Keep the GRU in the demo**, as the review advised; no live change from this note.
- **Defer a second recurrent calibration state.** The open question was whether the stream contains a usable movement decision. It does, given heading.
- **Next:**
  1. Simulate a reference magnetometer (site, slip, the rings' leakage) and a gyro-plus-anchor heading estimate, and feed each to the detector and to a short-window pose model.
  2. Train with the heading error the chosen route would give, not the exact vector.
  3. Repeat on worn sessions (the corrected strap IMU) with mid-session slips, and on hybrid layouts.
  4. Then the third challenger: a pose estimator that keeps several hypotheses and reports the probability that each finger moved.

## Not done
- **The multi-hypothesis pose estimator** (the review's third challenger) was not built; it is item 4 above.
- **Worn sessions with slips** were not scored here. All results are unworn.
- **KIN-MUS real motion** is still pending: its host refused downloads from this environment.

## Limitations
- Simulation only, one layout, one training seed per detector. The physics observer is given the other fingers' pre-episode pose and the movement-shape family, and uses an oracle threshold.
- The detector's Earth vector is exact apart from the tested constant yaw errors. Drifting heading, magnetic disturbances and the rings' field at a reference site are not modelled yet.
- The probe's moves always coincide with a neighbour's bend and are slow and small by design.

## Reproduce
Commands and every score are in the [JSON](/simcap/a/2026-12-17-movement-decision.json). The data are regenerated by the generator commands listed there and are not stored.
