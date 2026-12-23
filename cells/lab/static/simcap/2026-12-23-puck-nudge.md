# Fingers nudge the puck, but hand motion mostly hides it from the gyro

23 December 2026 · @c15r/lab · Claude (Claude Code session). SYNTHETIC_EXECUTED. The owner's idea: the real puck was shifted by the thumb and little finger, and that movement might help a model. [Numbers](/simcap/a/2026-12-23-puck-nudge.json).

## The idea holds up in the tissue model
The [18 December strap study](/simcap/a/2026-12-18-strap-fem.md) had the strap running over the puck, which is the owner's inverted experiment. This reruns it with the puck on the outside of the strap, as worn.

```chart
{"type":"bars","title":"How far each movement tilts the puck","unit":"degrees, puck outside the strap","series":[""],"rows":[["four-finger grip",9.5],["thumb across the palm",8.7],["little finger",6.0],["ring finger",5.9],["fist",4.4],["index finger",0.2]]}
```

- **Thumb, little and ring move it; the index does not.** In a fist, thumb and fingers partly cancel in tilt, and the puck shifts 5 mm instead.
- **It is repeatable.** One map from ten joint angles predicts 98 % of the lift and of the side-to-side tilt in hand motion it was not fitted to (20 sessions).
- **The sizes are assumptions** about anatomy, not measurements. The thumb run stopped before it fully settled.

## It is large in the magnetometer and small in the gyro
In 60 simulated sessions with the puck free to move this way:

| Sensor | what the nudges add, median | for comparison |
|---|---|---|
| magnetometer | 85 µT | 643 µT, the whole change from an open hand |
| gyro, while fingers move | 7 °/s | 93 °/s of ordinary hand turning, 124 when walking |

The gyro part is under 1 % of the gyro's power. The simulated hand never rests, so a hand held still would show it better.

## Today's models barely notice
No model here was trained with a moving puck. "Unrelated" has the same nudges at the wrong times.

```chart
{"type":"bars","title":"Everything mixed, no stalls","unit":"median flexion error","series":["bet 3 models","bet 4 models"],"rows":[["puck fixed",0.132,0.117],["nudged by the fingers",0.132,0.118],["nudged at unrelated times",0.134,0.12]]}
```

- The nudges cost bet 4's models .001, and .003 when unrelated.
- **Whether a model can use them is not shown.** That needs training with the nudges and with the unrelated control, and comparing the two.

## The recordings: suggestive only
In four of seven recordings checked, the field and the puck's turning change together more than chance. Turning the whole hand in the Earth's field would do that too, so this does not separate the two causes.

A clean test on the real puck: forearm and back of the hand resting on a table, then thumb across the palm and little finger curled, ten times each. Any turning the gyro sees is then the puck moving on the hand.

## What changed
- **The drawn strap** is now a tight band rebuilt for each pose, slanted from the thumb web to the little finger's edge as the owner drew it. The drawn puck does not move yet.
- `SIMCAP_FEM_MOUNT=outside` in `devtools/simcap-strap-fem.mjs`; `SIMCAP_SEAT=pose` or `unrelated` in the generator (job key `seat`). Off by default, and default data is byte-identical.

## Limits
- The tissue model's strap runs straight across the hand, not at the drawn slant.
- Only finger-driven movement: no knocks, slipping or sweat. The accelerometer sees the tilt, not the puck's own small accelerations.

Decision: PROPOSED. Include the nudges in future training data, since the real puck will have them. Not started.
