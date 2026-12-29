# What the motion sensor gives: mostly fingers pushing the puck

29 December 2026 · @c15r/lab · Claude (Claude Code session). SYNTHETIC_EXECUTED models; the recordings are real. Free, bet 16's two models, no training. [Numbers](/simcap/a/2026-12-29-motion-sensor-v1.json). Astra's review of 29 December asked the question.

- **On hands of every kind, the model leans on it hard:** 27 % of readings have all five fingers right with it, 10 % with it held still.
- **Nearly all of that is the fingers pushing the puck.** Take only the pushes away and it is already down to 12 %.
- **We have never measured those pushes.** They come from a tissue model with assumed anatomy.
- **Real wrists are rougher than ours,** which hides pushes. With the roughness of our calmest recording of a moving hand, 27 % becomes 17.
- **It does not tell look-alikes apart.** A wrong movement can explain both sensors for half a minute, even with the wrist's turning known perfectly.
- **People we never met depend on it much less:** 25 % with it, 22 without ([earlier check](/simcap/a/2026-12-28-dependence-v1.md)).

The score is all five fingers within .2 at once.

## Taking parts of it away
The same movements and wearings, read again. The magnetometer is the same every time.

```chart
{"type":"bars","title":"What the model loses","unit":"% of readings with all five fingers right","series":["every hand","our training movements"],"rows":[["as it is",26.9,32.1],["wrist rough by 7 °/s",16.9,24.8],["wrist rough by 25 °/s",12.2,20.2],["without the finger pushes",12.3,20.9],["motion sensor held still",9.8,16.8]],"note":"Mean of two models, 96 half-minutes of each kind, after the first 11 seconds."}
```

- **The calmest real wrist is rough by 7 °/s,** the middle one by 20 (next chart).
- **It hardly helps to subtract the Earth's field.** With no Earth and no metal around at all, every score moves by 1.3 points or less, and the loss is as large.
- **Walking hides some of it:** on every hand 24 % when walking against 32 when sitting. Without the pushes both are 12 to 13.
- **This is what the model leans on, not what the part is worth.** It may read stillness as “no finger moved”. A model that learned without pushes, or with rougher wrists, would lose less.

## How rough is a real wrist?
How far each turning rate strays from a straight line between its neighbours an eighth of a second away.

```chart
{"type":"bars","title":"Roughness of turning","unit":"°/s, median","rows":[["ours, wrist sitting",2.2],["ours, wrist walking",20.6],["ours, the finger pushes alone",1.0],["real, calmest of seven",7.0],["real, middle of seven",19.6],["real, roughest of seven",60.1]],"note":"Seven of 16 recordings have a moving hand (over 10 °/s at the median). The other nine are close to still."}
```

- **Our sitting wrist is too smooth.** It is a sum of slow waves, so anything quick is probably a finger. A real hand gives no such clue.
- **The real figures are upper limits.** Uneven timing between readings adds to them, and the recordings hold finger pushes too.

## Does it tell look-alikes apart? No
[The look-alike note](/simcap/a/2026-12-29-collisions-v1.md) found that a wrong movement can explain half a minute of readings. Its search saw the magnetometer only. Here it must explain the motion sensor as well, on the same 8 recordings. It is told exactly how each finger pushes the puck, but for one overall strength.

A wrong movement explains all 8 recordings, every time:

| The wrist's own turning is known | Field left over | Hand right |
|---|---|---|
| motion sensor not used (before) | 1.0 µT | 13 % |
| within 3.7 °/s an axis | 1.0 µT | 12 % |
| perfectly | 1.1 µT | 14 % |

- **It fits the turning too:** to .05 °/s in the last case, less than the sensor's own noise. The middle case is as rough as the calmest real wrist.
- **So the finding stands with both sensors.** I had predicted that a wrong movement would still explain all 8, but with a better hand: 20 and 35 % right. It is no better at all.
- **Why:** the push is a mixture of ten joints. Other fingers can push the puck the same way and leave the same reading.
- **The model still gains from the pushes,** because it knows which movements are likely. That is worth something only if real pushes are like ours.

## What changes
1. **The [magnet search](/simcap/a/2026-12-23-general-model-plan.md) must work without it.** Half of all its practice runs with the motion sensor silent, and the new magnets must win both ways.
2. **Before the next full run, proposed:** rougher wrists while sitting, and finger pushes that vary far more from person to person, down to none. A model should use the pushes only as far as a real hand would give them.
3. **On the real puck, one minute settles it:** forearm and back of the hand on a table, thumb across the palm and little finger curled, ten times each. Any turning is then the push.

## Limits
- The rougher wrist is added to the gyro only. The magnetometer and accelerometer do not feel it.
- One puck and one person in the recordings, with older firmware.
- The two models learned with our smooth wrist.

Repeat: `devtools/simcap-imu.py`, and `PUSH=3.7 devtools/simcap-tell.py fit`; checks in `simcap-collisions.test.py`.
