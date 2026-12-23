# DRAFT plan: one model that adapts to the rig, the wearer and the place

23 December 2026 · @c15r/lab · Claude (Claude Code session), at the owner's direction. Status: DRAFT, to be revised when the `built-v1` results are in. Nothing here has run. How to run: `devtools/simcap-training.md`.

## Question
Can one model, told nothing about the set-up, work across Earth's fields, surroundings, magnet polarity, placement and everyday movement, and come close to a model trained for one set-up?

It would adapt by itself: every training session has a different hidden set-up, so the network has to work it out from the stream. Earlier models already do some of this. Not knowing the rig cost .018 in the first 10 s and about .002 after 30 s ([rig-aware note](/simcap/a/2026-12-18-rig-aware.md)).

## What varies per session

| | now (`built`) | general |
|---|---|---|
| Polarity, puck rotation, ring fit | yes | yes |
| Earth's field | one, 49 µT | 22–67 µT, any inclination |
| Surroundings | constant offset, ±60 µT | also soft iron, and slow changes as the wearer moves past metal |
| Placement | raised puck on the palm | palm, back of the hand, wrist strap with wrist bend |
| Motion | scripted, with real poses mixed in | also KIN-MUS recordings, arm swing and walking |
| Sensor faults | noise, rail | also 50–150 ms gaps, uneven timing, gyro bias |

## Stages

| Stage | Question | Models | GPU h | Cost |
|---|---|---|---|---|
| 0. `built-v1` (running) | One or two sensors; the price of unknown polarity | 12 | 1.1 | ~$1.2 |
| A. One variation at a time | What does each variation cost? Base, + Earth and surroundings, + placement, + motion and faults, all; one and two sensors; 3 seeds | 30 | 2.7 | ~$2.9 |
| B. Data and size | All variations, equal training steps: 1 600, 6 400, 25 600 sessions; and a network twice as wide on the largest; 3 seeds | 12 | 6.9 | ~$7.6 |
| C. Final and specialists | The best recipe trained twice as long (3 seeds), against a specialist for each of 4 set-ups (3 seeds) | 15 | 4.5 | ~$4.5 |

**A to C: about $15; allow $23.** Within Modal's $30 of monthly credit together with stage 0. Training time about 3.5 h at four GPUs at once. From the timing run: 0.2 s per step on an L4 (batch 192, 30 s crops), 1.45 CPU s per session, plus 30 % for the added variations; L4 $.000206/s, listed CPU and memory rates. The A–C estimates have not been measured.

Stage B holds the number of steps equal so that more data is not confused with more training, which earlier comparisons mixed.

## Tracking
Every pass of every model logs training loss, validation loss, validation error and training error. Validation covers each set-up, reported separately, so an average cannot hide one that fails. Each job produces: loss and error curves, results with intervals, error by finger, and error by time since the session started (how fast it adapts).

## Tests it must pass
1. **Specialist gap:** on each set-up, within .010 of that set-up's specialist after 30 s.
2. **Outside the training range:** Earth fields above 60 µT, a puck position between the trained ones, and people not in training. All held out of training and of model selection.
3. **It uses the magnets:** clearly better than the same model with the magnetometer blanked.
4. **It knows when it is lost:** its stated uncertainty covers 95 % ± 3 % on every set-up.
5. **Real recordings:** the labelled session as a sanity check only; it cannot rank models ([real-fit note](/simcap/a/2026-12-23-real-fit.md)).

## Decision points
- **After 0:** if two sensors are no better, drop the two-sensor arms (half of stage A). If unknown polarity costs more than .010 with two sensors, keep polarity fixed by the hardware.
- **After A:** a variation that costs more than .020 gets its own model, or an input saying which set-up it is. The wrist is the likeliest: one finger gives 10–15 µT there.
- **After B:** stop at the size where error stops falling.

## Work needed first (no GPU cost)
- Generator: the new variations, each drawn even when off so arms stay paired, with tests.
- KIN-MUS recordings: the repository holds the converter and a pose sample, not the recordings, so they must be fetched again.
- The simulated little finger gives mostly under 400 µT alone; the real one gave about 3 400. Widen the puck and ring ranges until the real readings fall inside.

## Risks
- Simulation only. A general model can still miss something no simulated set-up contains.
- A model that covers everything may be average everywhere; test 1 is there to catch that.
- Real motion is 58 minutes from 14 people. Simulated rigs do not add new motion.
