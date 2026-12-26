# SIMCAP: where it stands

Magnets on the fingers, one magnetometer in the palm: can a model read the hand? Everything below is simulated unless it says recorded. Error is in finger flexion, 0 open to 1 closed; always guessing the average hand scores .27.

```chart
{"type":"bars","title":"One palm, aligned rings","unit":"median flexion error, new hands","series":[""],"rows":[["one sensor, 1 600 sessions",0.117],["two sensors, 1 600 sessions",0.1],["bet 1: one sensor, 6 400",0.104],["bet 2: real puck, any set-up",0.142],["bet 3: the same, firmware fixed",0.132],["bet 4: the same, trained twice as long",0.117],["bet 5: twice the hands",0.114]]}
```

The first three bars and the last four use different tests: the last four add the real puck, any Earth field, nearby metal, walking and an upside-down puck.

- **With the puck always in one place, the whole hand is right in half the readings.** All five fingers within .2 at once: 52 % on the named poses and 51 % in ordinary movement, where the model before it got 20 % and 40 % ([bet 14](/simcap/a/2026-12-26-fixed-place-model-v1.md)). It holds on hands of other sizes and proportions. That model is in the scene.
- **On harder hands it is right in one reading in five.** 22 hands kept sealed until the end, with neighbouring fingers bent differently: 19 %, against 4.5 % before. One sensor hardly tells some of them apart.
- **One sensor is the goal, and not yet enough.** On the average finger, more training closed most of the gap to two sensors ([bet 1](/simcap/a/2026-12-23-variety-v1.md)). On the whole hand a second one still adds a lot, most of all on the other side of the palm ([one or two](/simcap/a/2026-12-25-one-or-two-sensors-v1.md)).
- **A puck that always sits the same way does most of the job of telling the model its set-up.** By look-up, to within 4 mm and 20° is enough, and one model can serve both hands ([fixed place](/simcap/a/2026-12-26-fixed-place-v1.md)). How to hold it there is still to be designed.
- **It copes with other hand sizes, unless it was told its set-up.** 12 % smaller or larger changes little for bets 11 and 14. The one told exactly how the device sits (bet 13) loses all it gained.
- **One model can cover many set-ups, if it trains long enough.** Twice the training took .015 off ([bet 4](/simcap/a/2026-12-23-nostalls-long-v1.md)). Twice the hands took off only another .003 ([bet 5](/simcap/a/2026-12-23-more-hands-v1.md)).
- **Deliberate poses are the weak spot.** Pointing, counting on fingers or a thumb across the palm score .28 where random movement scores .12 ([named poses](/simcap/a/2026-12-23-named-poses.md)). Training on such hands brings that to .23, but makes ordinary movement worse ([bet 6](/simcap/a/2026-12-23-wide-hands-v1.md)).
- **One sensor could do much better on them.** With the set-up known, a look-up scores .09. The best model scores .15 ([bet 11](/simcap/a/2026-12-24-twice-the-training-v1.md)). Told exactly how the device sits, one scores .09 ([bet 13](/simcap/a/2026-12-24-told-the-setup-v1.md)), and how the puck is turned matters most.
- **Fingers at any speed are learnable.** Models trained on moderate speeds score .165 when speeds vary widely; training on them gives .137 ([bet 7](/simcap/a/2026-12-23-worn-broad-long-v1.md)), a larger network with smaller steps .132 ([bet 9](/simcap/a/2026-12-23-smaller-steps-v1.md)), four times the hands .113 ([bet 10](/simcap/a/2026-12-24-four-times-hands-v1.md)), and twice the training on those .098 ([bet 11](/simcap/a/2026-12-24-twice-the-training-v1.md)).
- **Fingers probably nudge the puck.** Today's models barely notice, and whether one can use it is open ([note](/simcap/a/2026-12-23-puck-nudge.md)).
- **Steady data from the puck is worth .010** ([bet 3](/simcap/a/2026-12-23-nostalls-v1.md)).
- **The recordings hold a fifth of the field readings they should.** The firmware is why, and a fix is written but not run on a puck ([firmware review](/simcap/a/2026-12-23-firmware-review.md)).
- **Not shown yet:** that any of this works on a real hand. That needs the puck and [one documented recording](/simcap/a/2026-12-18-real-recordings.md).

Next: [the plan](/simcap/a/2026-12-23-general-model-plan.md), one small bet at a time.
