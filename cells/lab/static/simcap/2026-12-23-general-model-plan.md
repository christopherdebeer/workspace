# DRAFT plan: three small bets towards a general model

23 December 2026 · @c15r/lab · Claude (Claude Code session), at the owner's direction. Status: DRAFT. The reality check has run and [failed](/simcap/a/2026-12-23-little-finger.md); no bet has run. Replaces an earlier draft of this file (51 models, about $17), which varied everything and planned to analyse afterwards. How to run: `devtools/simcap-training.md`.

## Rules
- One question per bet, chosen because the answer changes what we build or train next.
- The prediction and the pass mark are written before the run.
- Two models per bet (two seeds). Seeds differed by about .003 in [`built-v1`](/simcap/a/2026-12-23-built-v1.md), and every pass mark is well over that.
- One bet at a time. Read the result, then decide whether the next is still the right one.
- **About $0.80 for all three; hard limit $3.** From the last run: $0.09 per model, $0.02 per 1 000 simulated sessions.

## Settled, so not bought again
- **Two sensors** beat one by .017.
- **Aligned rings.** They won wherever polarity was tested, here and in the [critique](/simcap/a/2026-12-22-programme-critique.md). Making a model indifferent to polarity would spend training on patterns nobody should build. Ring direction is free to get right on the bench.
- **More passes** on the same data do not help.

## Before any bet ($0)
1. **Reality check: FAILED, 23 December.** Real little-finger readings reached about 3 400 µT; the simulator mostly gives under 400. Find which puck and ring positions reproduce it. If none do, stop: the simulator is wrong and no bet is worth running.
2. **Timing gaps** of about 100 ms in all training data, as the real puck has.
3. **Final test set** of people and activities set aside, unused until the end.

## Bet 1: does the wrist work at all?
**Why first:** it decides which device to build. The Waveshare would sit on the wrist strap; the puck sits on the palm.
- **Run:** two sensors at the strap, wrist bend included and not told to the model, same hands and motion as `built-v1`. About $0.25.
- **Prediction:** it fails, at about .20. One finger gives 10–15 µT there, and an unseen 10° of wrist bend gives 2–10 µT.
- **Compare:** palm .100; guessing .271.

| Result | Then |
|---|---|
| .15 or less | The wrist is viable: it joins bet 2 |
| .15 to .20 | Try stronger magnets in simulation before buying parts |
| Over .20 | Drop the wrist for finger tracking; build for the palm |

## Bet 2: can one model cover many set-ups?
**Why:** this is the general-model idea itself, tested in one run instead of one variation at a time.
- **Run:** aligned rings, two sensors, with everything else varied together: Earth's field 22–67 µT, nearby metal, puck position over the palm (and the wrist if bet 1 passes), walking and arm swing. About $0.25.
- **Prediction:** .105 to .115 on the `built-v1` test, against .100 for the model trained only for it.
- **Diagnosis is free:** the same two models are scored on test sets that each change one thing, so a failure points at its cause without training more.

| Result | Then |
|---|---|
| Within .010 of the specialist | General model works: go to the real recording |
| Worse, and much better on its training sessions | Short of data: bet 3 |
| Worse, and equally poor on its training sessions | Not a data problem: give the worst set-up its own model |

## Bet 3: does four times the data close the gap?
Only if bet 2 says so.
- **Run:** bet 2's recipe on 6 400 sessions instead of 1 600, with the same number of training steps, so only variety changes. About $0.30.
- **Prediction:** the error falls by about .010. In `built-v1` the best model scored .073 on training hands and .097 on new ones.
- **Then:** a fall of .008 or more, and 16 times is worth pricing. Less, and simulated variety is used up; real motion recordings are the next step.

## The bet that matters most ($0, needs the owner)
One paired puck-and-camera recording, with the rings' order and direction noted. No simulated result says how this works on a real hand. If the puck stays lost, a Waveshare with two magnetometers can make it.

## What each run reports
Training loss, validation loss, and training and validation error for every pass; error by finger, by time since start, and on isolated single-finger moves; how often the stated 95 % range is right; the same model with the magnetometer blanked. Plots are made automatically.
