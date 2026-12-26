# SIMCAP: where it stands

Magnets on the fingers, one magnetometer in the palm: can a model read the hand? Everything below is simulated unless it says recorded. Error is in finger flexion, 0 open to 1 closed; always guessing the average hand scores .27.

```chart
{"type":"lines","title":"All five fingers right at once","x":"bet","y":"% of readings with every finger within .2","min":0,"max":60,"dots":true,"names":["1st","1","2","3","4","5","6","7","8","9","10","11","12","13","14"],"series":[{"name":"named poses","slot":1,"points":[[0,13.0],[1,12.7],[2,8.7],[3,9.0],[4,10.0],[5,11.6],[6,12.3],[7,13.6],[8,10.4],[9,12.1],[10,18.1],[11,19.6],[12,20.7],[14,52.1]],"aside":[[13,36.5]]},{"name":"ordinary movement","slot":2,"points":[[0,15.2],[1,19.3],[2,18.5],[3,20.0],[4,25.2],[5,28.2],[6,24.3],[7,23.1],[8,15.6],[9,22.3],[10,32.1],[11,40.1],[12,38.1],[14,51.3]],"aside":[[13,52.2]]},{"name":"22 hard hands","slot":3,"points":[[0,0.1],[1,0.1],[2,0.1],[3,0.0],[4,0.1],[5,0.1],[6,0.9],[7,0.3],[8,0.4],[9,1.0],[10,0.9],[11,4.6],[12,3.7],[14,18.7]],"aside":[[13,5.7]]}]}
```

Every model on the same sessions, with today's device. Hollow: told the exact set-up, a measurement. [All four measures, bet by bet](/simcap/a/model-history.md).

- **With the puck always in one place, the whole hand is right in half the readings.** All five fingers within .2 at once: 52 % on the named poses and 51 % in ordinary movement, where the model before it got 20 % and 40 % ([bet 14](/simcap/a/2026-12-26-fixed-place-model-v1.md)). It holds on hands of other sizes and proportions. That model is in the scene.
- **On harder hands it is right in one reading in five.** 22 hands kept sealed until the end, with neighbouring fingers bent differently: 19 %, against 4.5 % before. Different hands give nearly the same reading, and of movement, tighter rings and a second sensor only the last [helps enough to count](/simcap/a/2026-12-26-hard-hands-v1.md), by 5 points in small networks.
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
