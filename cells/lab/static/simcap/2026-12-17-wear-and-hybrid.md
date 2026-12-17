# Worn sessions and hybrid layouts with a reference magnetometer

17 December 2026 · @c15r/lab · Claude (Claude Code session), at the owner's direction. Simulation only. Raw results: [2026-12-17-wear-and-hybrid.json](/simcap/a/2026-12-17-wear-and-hybrid.json).

## Why
The [heading-sources note](/simcap/a/2026-12-17-heading-sources.md) found that a reference magnetometer 40–60 mm back on the package lets a short-window detector find small finger movements during a neighbour's bend. Its AUC was .83–.84, against .885 with the exact Earth field and about .57 with neither. Those sessions were unworn and dorsal only. This note tests the first two items it listed next:
1. **Worn sessions.** Strap slip moves the package, and both sensors with it, relative to the rings. These runs use the corrected strap IMU, which sees the package's own motion, and the strap model's mid-session tugs.
2. **The hybrid ring+little-distal layout** (hybridRL) with a reference.

The detector, probe and scoring are those of the [movement-decision note](/simcap/a/2026-12-17-movement-decision.md):
- **Probe:** paired hold/move episodes on fresh test rigs.
- **Detector:** a convolution with a 2.5 s window, trained for 10 000 steps.
- **Scoring:** the threshold is set at 5 % false alarms on validation holds, then applied to the test set.

## What was added (`devtools/simcap-layoutbench-gen.mjs`, `devtools/simcap-movedetect.py`)
- **`SIMCAP_WEAR=saddle`:** the seat plant's saddle mount, with sidewalls, a heel stop and supports with a dead zone. It runs under the same load model as the strap: grip, a slow sway, wrist rotation and tugs.
- **`SIMCAP_SEAT_OUT=1`:** writes the package's true placement on the hand each frame, as displacement in mm and rotation in degrees. Detectors are given it as a slip oracle. It does not change the sensor data; X and Y were byte-identical with it on.
- **The detector's `SIMCAP_EARTH`** now takes a comma-separated list of per-frame inputs, so heading and slip can be given together.
- **Defaults are unchanged.**

## How much the package slips
This is the largest package movement on the hand within any 3 s window, over the 300 test sessions:

| Mount | around an episode: displacement / rotation, median (p90) | quiet windows |
|---|---|---|
| strap | 1.4 mm (4.0) / 6.2° (15.6) | 1.3 mm (4.1) / 5.7° (15.3) |
| saddle | 0.65 mm (1.6) / 3.7° (8.7) | 0.63 mm (1.6) / 3.5° (8.6) |

- **The previous note's hypothesis was wrong.** Slip is not concentrated around the neighbour's bend. In this model, slip is driven mostly by sway, wrist rotation and tugs, and only a little by grip. It is about as large in quiet windows as around episodes.
- **It is large either way.** A 6° rotation of the package against the rings lies between the 4° and 8° mount errors that cut the known-geometry observer from AUC .99 to .95 and .86. The saddle halves slip.

## Movement detection: worn, dorsal
Detection is the share of small moves caught at the validation-set 5 % false-alarm threshold. Unworn values are from the heading-sources and movement-decision notes.

| Extra input | strap AUC / detected | saddle AUC / detected | unworn AUC / detected |
|---|---|---|---|
| none | .522 / 7 % | .549 / 7 % | .57 / 10 % |
| true Earth field, package frame | .611 / 12 % | .725 / 26 % | .885 / 61 % |
| reference, 40 mm | .583 / 10 % | .667 / 22 % | .825 / 46 % |
| reference, 60 mm | .591 / 10 % | — | .838 / 46 % |
| slip only (oracle) | .545 / 7 % | — | — |
| Earth field + slip (oracle) | **.773 / 37 %** | **.833 / 45 %** | — |
| reference 40 mm + slip (oracle) | .714 / 27 % | .794 / 44 % | — |

Test false-alarm rates were 4–6.5 %.

- **Wear removes most of the heading gain.** On the strap, even the exact Earth field lifts AUC only .52 → .61; unworn, it went .57 → .885.
- **Slip is the reason.** Neither heading nor slip helps much alone (slip alone: .545). Given both, the strap detector reaches .773 and catches 37 % of moves. The detector needs to know the Earth field and also where the sensors sit relative to the rings.
- **The saddle recovers part of the gap without any oracle.** With halved slip, heading lifts AUC to .725 (reference .667). With heading and slip both given, the saddle gets close to the unworn reference result (.833 / 45 % against .825 / 46 %).
- **Even with both oracles, worn stays below unworn exact heading** (.77–.83 against .885). What remains is likely the worn IMU, whose accelerometer and gyro now carry the package's own motion, and the learning cost of six more inputs. This was not separated.
- **The middle finger is almost never detected**, worn or unworn: 0–14 %, against 40–60 % for the little finger under the best inputs. This was not examined further.

## Hybrid ring+little-distal layout
| Condition | none: AUC / detected | reference 40 mm: AUC / detected |
|---|---|---|
| unworn | .565 / 15 % (test false alarms 8 %) | .611 / 16 % |
| strap | .542 / 7 % | .554 / 6 % |

- **The reference helps the hybrid much less than dorsal** (unworn .611 against .825).
- **The rings leak more into its reference.** At 40 mm, the reference's non-Earth part varies by 14 µT median for the hybrid against 9 µT for dorsal; at 60 mm, 9 against 5 µT. This is presumably because its distal rings put magnet material where the reference sees more of it; that was not checked. Under wear the hybrid's gain disappears.
- One training seed each.

## What it means
- **The reference magnetometer is not enough when worn on the strap.** Heading only pays once the package stays put on the hand. Unworn, the reference added .26 AUC; on the strap it adds .06, about 70 % of an exact heading's small .09.
- **The mount matters as much as the sensor.** A firmer saddle mount alone, with no new sensor, halves slip and raises the reference detector from .583 to .667. Combined with a slip estimate it approaches the unworn reference result.
- **Slip has to be measured or prevented.** Candidates, none simulated yet:
  - a stiffer or indexed mount;
  - a skin-contact displacement sensor (optical-flow or capacitive) under the package;
  - estimating slip from the magnetic data with a physics model. A slow change in where the rings appear, common to all fingers, is slip. A change in one finger is movement.
  The third is a job for the physics estimator next on the list.
- **For hybridRL**, a reference needs to sit further back than 60 mm, or the design should be dorsal.

## Decisions
- **No live change.** The GRU stays in the demo.
- **Candidate hardware direction:** the reference magnetometer stays a candidate, but only together with a firmer mount; strap wear is the bigger problem. A bench check should measure real package slip on the hand.
- **Next:**
  1. A physics estimator on analytic gradients using the reference, with slip (six package-placement parameters, slowly varying and common to all rings) estimated jointly with finger pose. This takes in Gemini's learned-optimiser suggestion.
  2. The multi-hypothesis pose estimator.
  3. Why the middle finger is undetectable.
  4. KIN-MUS real motion, still pending: its host refused downloads here.

## Limitations
- **Simulation only.** The strap and saddle seat models, and their load model, are not validated against a real hand. The real slip spectrum could be very different.
- **The slip input is an oracle** (true placement). A real estimate would be noisier.
- **Scope of the comparison:**
  - The saddle used the same load model as the strap; how hard a real mount is pushed may differ.
  - One training seed per detector.
  - Thumb targets are excluded, as before.
  - Hybrid was run with REF 40 mm only.

## Reproduce
Generator and detector commands, slip and leakage statistics, and every score line are in the [JSON](/simcap/a/2026-12-17-wear-and-hybrid.json).
