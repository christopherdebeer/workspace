# DRAFT plan: one sensor, small bets

23 December 2026 · @c15r/lab · Claude (Claude Code session), at the owner's direction. Status: bet 1 passed 23 December ([.1036](/simcap/a/2026-12-23-variety-v1.md)); the rest is DRAFT. Third version: the owner prefers one sensor, and treats the GAMBIT recordings as informative, not as ground truth. How to run: `devtools/simcap-training.md`.

## Rules
- One question per bet, chosen because the answer changes what we do next. Prediction and pass mark first.
- Two models per bet (two seeds; seeds differ by about .003).
- One bet at a time. **Hard limit $3 in all.**

## Settled, so not bought again
- **Aligned rings** win wherever polarity was tested.
- **More passes** on the same data do not help.
- **The puck stretches the field 2.5 : 1**, and a 30 s calibration removes it in simulation ([note](/simcap/a/2026-12-23-puck-internals.md)).
- **The labelled session cannot be matched by one fixed rig** ([note](/simcap/a/2026-12-23-little-finger.md)). It guides the ranges; it no longer stops the plan.

## Bet 1: can variety replace the second sensor?
**Why first:** one sensor scores .117 and two score .100. If data closes that gap, the hardware stays simple. One sensor does better on hands it trained on (.091) than on new ones (.115), so there is room.
- **Run:** one sensor, palm, aligned rings, 6 400 sessions instead of 1 600, about the same number of training steps (1 320 against 1 280). **Nothing else changes.** An earlier version of this plan also changed the puck; then a new score could not have been put down to the data. About $0.30.
- **Control, already paid for:** `built-v1`'s one- and two-sensor models, on the same 240 test sessions.
- **Prediction:** .105 to .110 on the `built-v1` test.

| Result there | Then |
|---|---|
| .105 or less | Stay with one sensor; bet 2 |
| .105 to .112 | Variety helps but is not enough alone: price 16 times the data |
| Over .112 | Variety is not the limit; one sensor costs about .017, and the owner chooses |

**Result: .1036, passed.** Go to bet 2.

## Bet 2: can one model cover many set-ups?
Only after bet 1, on its recipe. The real puck (case, steel left over after calibration, 100 ms timing gaps), Earth's field 22–67 µT, nearby metal, puck position, inverted puck, walking and arm swing, all varied together. About $0.30. **Pass:** within .010 of bet 1. The same models are scored on tests that each change one thing, so a failure shows its cause without more training.

## Not worth buying now
**The wrist with one sensor.** One finger gives 10–15 µT there, about what 10° of wrist bend gives, and a single-reading estimate leaves 85 % of the uncertainty. The answer is nearly certain, so the run would teach little. Reopen it for stronger magnets or two sensors.

## Free, needs the owner
- Turn the puck over in every direction for 30 s with the battery in, then out if it can be powered another way.
- One recording with puck and rings fixed, each pose repeated.

## What each run reports
Training loss, validation loss, and training and validation error for every pass; error by finger, by time since start, and on isolated single-finger moves; how often the stated 95 % range is right; the same model with the magnetometer blanked. Plots are made automatically.
