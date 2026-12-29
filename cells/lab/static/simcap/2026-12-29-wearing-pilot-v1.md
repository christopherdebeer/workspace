# Two ways to learn the wearing: a small pilot

29 December 2026 · @c15r/lab · Claude (Claude Code session). SYNTHETIC_EXECUTED sensor; the recorded motion is real. Free, on one processor, six small runs. [Numbers](/simcap/a/2026-12-29-wearing-pilot-v1.json). The rules and predictions were [written first](/simcap/a/2026-12-23-general-model-plan.md).

- **Neither passed.** Each had to beat plain training by 3 points in both models.
- **Naming the wearing gave the fingers nothing:** 25.5 % against 25.7. But it barely learned to name it, so this does not show that knowing the wearing is useless.
- **Training on a flat hand and a fist gave 2.5 points,** steady in both models, and only when the opening is done neatly. It also cost up to 7 points on gestures.
- **A correction:** a flat hand and a fist does not help everywhere. On daily activities it costs today's model 3 points.

The score is all five fingers within .2 at once.

## The three versions
All go on from [bet 16](/simcap/a/2026-12-28-live-thirds-v1.md), for 600 small steps, on the same new hands in the same order. Two models each.

1. **Control:** training goes on unchanged.
2. **Opening:** every half-minute begins with a flat hand, a fist and a flat hand.
3. **Naming:** the control's sessions, but the model must also say how the device is worn.

## The 21 new people
The same 50 seconds each time, after three different starts.

```chart
{"type":"bars","title":"Three starts, four models","unit":"% of readings with all five fingers right, 21 new people","series":["ordinary movement","flat, fist, flat","the same, done carelessly"],"rows":[["bet 16, untouched",25.1,30.0,29.8],["control",25.7,30.0,29.9],["opening",23.6,32.6,30.0],["naming",25.5,28.9,29.1]],"note":"Mean of two models. Predicted, ordinary then with the opening: control 25 and 30, opening 24 and 35, naming 27 and 32."}
```

- **Opening, judged after the opening:** 2.6 and 2.5 points over the control (3 needed; 95 % interval over people .5 to 4.6). 15 of the 21 people gained.
- **Done carelessly, that gain is gone** (0.1). Careless means each joint stops up to 20° short of flat and 25° short of a fist. The other models do not mind. This start was added before anything was scored, and is not part of the rules.
- **Naming, judged on ordinary movement:** 0.0 and −0.6 points.

## The other fixed tests
```chart
{"type":"bars","title":"What each version costs elsewhere","unit":"% of readings with all five fingers right, ordinary movement","series":["control","opening","naming"],"rows":[["people, daily activities",48.8,49.6,48.5],["every hand",33.0,31.2,32.5],["gestures",59.0,54.6,60.0]],"note":"Mean of two models. No test may end more than 3 points under the control. On gestures the opening version ends 1.6 and 7.1 under it."}
```

**The opening on daily activities.** Bet 16 gets 48.4 % after ordinary movement and 45.5 after a flat hand and a fist. The version trained on openings gets 50.3 and 50.8: the harm is gone, but there is no gain either. So the 4 to 6 points in [the last note](/simcap/a/2026-12-28-dependence-v1.md) hold for the 21 new people's movements, not for all movement.

## Did it learn the wearing?
A straight line from each model's memory to the true wearing, tried on wearings it was not fitted on. 1024 wearings, after 30 seconds.

```chart
{"type":"bars","title":"What the memory holds about the wearing","unit":"% of the variation explained after 30 s","series":["control","naming"],"rows":[["how the puck is turned",69.7,74.8],["hand size",48.1,51.4],["where the puck sits",24.3,27.2],["how far along the finger each ring is",9.8,12.3],["ring size",10.2,11.1],["how each ring is turned",6.6,8.7],["how each ring is tilted",0.6,1.1]],"note":"For the rings, the mean of five. Predicted for how the rings are turned and slid: from a tenth to a fifth. Found: 8 to 10."}
```

- **A little more of everything,** in both models, and far from the fifth that was predicted.
- **Nearly all of it is the thumb and index.** For how the ring and little fingers' rings are turned and slid, every model knows nothing, with or without naming. For the middle finger's it is 9 % at most.

## The curves
```chart
{"type":"lines","title":"Loss on fixed sessions with ordinary movement","x":"step","y":"loss, lower is better","min":6,"max":7.6,"dots":true,"series":[{"name":"control","slot":1,"points":[[0,6.33],[100,6.87],[200,6.92],[300,6.72],[400,6.64],[500,6.46],[600,6.47]]},{"name":"opening","slot":2,"points":[[0,6.33],[100,7.26],[200,7.39],[300,7.27],[400,7.09],[500,6.97],[600,6.97]]},{"name":"naming","slot":3,"points":[[0,6.33],[100,6.94],[200,7.01],[300,6.74],[400,6.69],[500,6.57],[600,6.59]]}],"note":"90 half-minutes no training sees. Mean of two models."}
```

```chart
{"type":"lines","title":"Loss while training","x":"step","y":"loss, lower is better","min":3.5,"max":7.5,"dots":true,"series":[{"name":"control","slot":1,"points":[[100,6.56],[200,6.76],[300,6.68],[400,6.47],[500,6.46],[600,6.36]]},{"name":"opening","slot":2,"points":[[100,4.87],[200,4.42],[300,4.32],[400,4.09],[500,4.04],[600,4.0]]},{"name":"naming","slot":3,"points":[[100,6.62],[200,6.86],[300,6.73],[400,6.55],[500,6.55],[600,6.45]]}],"note":"Mean of each hundred steps. The opening version's is lower because its easy opening counts here too."}
```

**On ordinary movement, no version ended better than it began.** Small batches undo a little of a finished model at first, and 600 steps do not quite win it back. So compare the versions with each other, not with bet 16.

## What this means
1. **No full run on either.** Both fail by the rules.
2. **A separate part of the model for the wearing is still not justified,** but not ruled out: the pilot could not teach the wearing, so it could not test what knowing it is worth.
3. **The next question comes before any training: can one sensor tell how the rings sit at all?** Each magnetometer reading gives three numbers. The five fingers alone are five unknowns, and the wearing adds 26 more. Time helps only if the movement is known or predictable. The simulator can work out how closely the readings pin down each ring and each finger, with the wearing known and unknown. If the rings cannot be told, no architecture will find them, and the better route is rings that always sit the same way.

Limits: under 1 % of a full run, so a slow gain could be missed. The naming weight was one choice, set before the first step. The small models are not in the store; the run makes them again from its seeds in about 100 minutes.

Repeat: `devtools/simcap-wearing-pilot.py` (checks in `simcap-wearing-pilot.test.py`), starts from `devtools/simcap-dependence.py openings`.
