# What is inside the puck matters: it stretches the field about 2.5 to 1

23 December 2026 · @c15r/lab · Claude (Claude Code session), prompted by the owner's question whether to model the puck's internals. Script: `devtools/simcap-real/puck_steel.py`. OBSERVED_REAL (12 recordings without finger magnets, puck turned in Earth's field) and SYNTHETIC_EXECUTED (effect on models).

## Owner, today
- One sensor is preferred.
- The GAMBIT recordings inform the work; they are not ground truth.
- The puck sits on top of the strap. An inverted version, with the strap pulling it into the palm, was tried for stability; it would flip the sensor, with its rotation still unknown.

## Finding
Turned in Earth's field, a clean magnetometer traces a sphere. This one traces an ellipsoid.
- **About 2.5 : 1** between its strongest and weakest direction, in each of the 12 sessions separately (2.48 to 2.71).
- **It predicts sessions it was not fitted on:** misfit .9–1.0 µT, against 11–12 µT for a sphere.
- **Gravity agrees, weakly:** the angle between field and gravity should be constant. Its error falls from 7.4° to 5.6°, and the implied dip moves from 37° to 57° (roughly 65–70° is expected in Britain or northern Europe; the recording site is not on record).
- **Cause (INFERRED):** the coin cell. Its can is typically nickel-plated steel, 20 mm across, millimetres from the chip. Strong gain roughly along the puck's axis and weak gain across it is what a steel disc does. The axis is about 35° off the puck's normal, as expected if the chip is not over the middle of the cell. A test with the battery out would settle it.

## Effect
Median flexion error, `built-v1` aligned models on 120 test sessions, with this distortion added:

| | one sensor | two sensors |
|---|---|---|
| no distortion | .115 | .097 |
| distortion, uncorrected | .138 | .127 |
| corrected with the measured matrix | .115 | .097 |

- **It costs one sensor .023 if ignored, more than a second sensor gains (.017).**
- **Correction is free:** turn the puck through all directions for about 30 s, magnets off, after each battery change. A correction wrong by 5 % costs nothing, by 10 % .004, by 20 % .008.
- **It does not explain the little finger.** With the distortion, and with the official case (36 × 12.5 mm, chip taken as 6 mm below the top), .25 % of rigs match all five fingers.

## What to model
| Part | Model it? |
|---|---|
| Steel cell, as one 3×3 matrix | yes: large, measured, cheap |
| Chip's place in the puck | yes: 12 mm off the axis, near the board's edge (see below) |
| Case size and height above the palm | yes; ours is 35 mm across and the chip 9 mm below the top |
| Other board parts | no evidence yet that they matter beyond the matrix |
| Puck inverted | as a separate set-up: the cell would lie between chip and fingers. Current models allow any rotation about the puck's axis but only 20° of tilt, so not this |

## Added later the same day: where the chip sits
Measured on the maker's photo of the v2 board (±.5 mm): the magnetometer is 12 mm from the middle, the accelerometer and gyro 8 mm. The prototype is a v2.1 with another magnetometer; that it sits in the same place is ASSUMED.
- **It fits the steel explanation:** the measured stretch leans within 12° of the direction to the chip.
- **It does not rescue the labelled session:** with this position .75 % of 1 200 rigs match all five fingers, still under the 1 % mark (.33 % without the steel).
- The scene now shows the opened puck in X-ray.

## Limits
- The matrix is for a uniform field. A magnet a centimetre away is not uniform, and the cell will distort it differently.
- **Unexplained:** the corrected field is 41–47 µT in eight sessions but 56–82 µT in the last four, with the same conversion factor. Location and lasting magnetisation of the cell are both possible. The labelled session belongs to the later period, so its sizes may be too large by a similar factor.
- Steel can be left magnetised by a strong magnet, which shifts the constant offset. The offsets here are 33–209 µT.
- Which way the drawn puck should face, and where the chip sits, are read from product photos.

Decision: PROPOSED. Add a turn-it-over calibration to the device flow; add the matrix and case size to the simulator; draw case, cell, board and chip in X-ray.
