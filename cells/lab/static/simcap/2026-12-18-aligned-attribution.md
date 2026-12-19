# One sensor: the deployed models on the isolated-finger probe. Aligned rings credit the ring finger correctly; the middle finger is unresolved under either polarity

18 December 2026 · @c15r/lab · Claude (Claude Code session), at the owner's direction. Simulated sensor. Results: [2026-12-18-aligned-attribution.json](/simcap/a/2026-12-18-aligned-attribution.json). SYNTHETIC_EXECUTED.

## Why
The [aligned-default note](/simcap/a/2026-12-18-aligned-default.md) left one check open: the isolated-finger probe had not been run on the models now deployed in the One sensor view. The earlier evidence that aligned rings fix attribution came from the polarity and rig-knowledge studies' own models.

## Set-up
- **Probe:** the [rig-knowledge note's](/simcap/a/2026-12-18-rig-knowledge.md) shards, unchanged: 48 rigs × 7 sessions, 5 s at 25 Hz. In each, one finger (or all five) moves from a shared base and holds; the response is the estimate's change over the last half-second divided by the true move (1 = faithful).
  - "No history": the session starts with the move, so the model has no warm-up.
  - "After routine": the same moves after the 12-pose routine.
  - Each polarity is probed with its own shards (same rigs, poses and moves; only the magnets differ).
- **Models:** the deployed assets, run in JavaScript (`client/simcap/seqmodel.mjs`).
  - `2026-12-18-seqbench-gru-wear-mac.json` (+ + − + −);
  - `2026-12-18-seqbench-gru-aligned.json` (+ + + + +).
- **Harness check:** the same JavaScript run of the previous live model reproduces its PyTorch predictions on this probe to 2e-6 in flexion, and the same response table to the last digit.

## Results
Response to an isolated move, no history (95 % rig-bootstrap interval), and how often the moved finger gave the largest response:

| Model | thumb | index | middle | ring | little | all five |
|---|---|---|---|---|---|---|
| deployed + + − + − | .73 | .67 | .19 | **−.10** [−.14, −.00] | .78 | .62 |
| deployed + + + + + | .74 | .44 | .14 | **+.27** [+.21, +.37] | .56 | .69 |
| identified, + + − + − | 73 % | 69 % | 69 % | **15 %** | 98 % | |
| identified, + + + + + | 96 % | 75 % | 21 % | **67 %** | 85 % | |

After the routine the pattern is the same: ring −.25 [−.33, −.18] with + + − + −, +.27 [+.23, +.32] with + + + + +.

Cross-talk (mean absolute response of the fingers that did not move, isolated rows): + + − + − .138 (largest .44: a little-finger move read as the ring finger closing); + + + + + .093 (largest .32).

- **The ring finger, the reason for the switch:** the deployed mixed-polarity model still reverses an isolated ring move, and the aligned model still credits it the right way. This is the same result as the earlier studies' models (−.21 and +.31 with the exact rig).
- **Cross-talk is lower with aligned rings,** by about a third. With mixed rings, a thumb move pulls the index and middle the other way (−.23, −.27), and a little move drags the middle and ring with it (+.39, +.44).
- **The cost: smaller single-finger responses for the index (.44 vs .67) and little (.56 vs .78).** The aligned index gap was already open in the rig-knowledge note (ideal observer .63).
- **The middle finger is not resolved by either polarity** (.19 and .14). With aligned rings a middle move spreads almost evenly over thumb, index, middle and ring (.13 / .10 / .14 / .16), so it is identified only 21 % of the time. With mixed rings it is identified 69 % of the time because the other fingers barely move (−.03 to +.09), not because its own response is large.

## Decision
Aligned stays the default: it removes the one reversal and lowers cross-talk, and it is more accurate on real motion. The middle finger is now the weakest finger under one sensor, under both polarities, and is added to the open questions beside the aligned index gap.

## Limits
- Simulated sensor; isolated moves from a common base are a probe, not natural motion.
- One seed per deployed model; the intervals are over rigs only.
- No history beyond the 5 s probe session (and the routine variant).
