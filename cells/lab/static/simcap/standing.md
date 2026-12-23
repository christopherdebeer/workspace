# SIMCAP: where it stands

Magnets on the fingers, one magnetometer in the palm: can a model read the hand? Everything below is simulated unless it says recorded. Error is in finger flexion, 0 open to 1 closed; always guessing the average hand scores .27.

```chart
{"type":"bars","title":"One palm, aligned rings","unit":"median flexion error, new hands","series":[""],"rows":[["one sensor, 1 600 sessions",0.117],["two sensors, 1 600 sessions",0.1],["bet 1: one sensor, 6 400",0.104],["bet 2: real puck, any set-up",0.142],["bet 3: the same, firmware fixed",0.132]]}
```

The first three bars and the last two use different tests: the last two add the real puck, any Earth field, nearby metal, walking and an upside-down puck.

- **One sensor is enough so far.** Four times the training hands closed most of the gap to two sensors ([bet 1](/simcap/a/2026-12-23-variety-v1.md)).
- **One model can cover many set-ups, at a price** that looks like unfinished learning, not missing information ([bet 2](/simcap/a/2026-12-23-setups-v1.md), [bet 3](/simcap/a/2026-12-23-nostalls-v1.md)).
- **Steady data from the puck is worth .010** ([bet 3](/simcap/a/2026-12-23-nostalls-v1.md)).
- **The recordings hold a fifth of the field readings they should.** The firmware is why, and a fix is written but not run on a puck ([firmware review](/simcap/a/2026-12-23-firmware-review.md)).
- **Not shown yet:** that any of this works on a real hand. That needs the puck and [one documented recording](/simcap/a/2026-12-18-real-recordings.md).

Next: [the plan](/simcap/a/2026-12-23-general-model-plan.md), one small bet at a time.
