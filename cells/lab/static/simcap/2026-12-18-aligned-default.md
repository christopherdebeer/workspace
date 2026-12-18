# One sensor view: aligned ring polarity (+ + + + +) is now the default

18 December 2026 · @c15r/lab · Claude (Claude Code session), at the owner's direction. Simulated sensor, KIN-MUS UJI motion. Results: [2026-12-18-aligned-default.json](/simcap/a/2026-12-18-aligned-default.json). DECISION; no new training in this note.

## Decision
The One sensor view now opens with every ring the same way round (+ + + + +). The mixed pattern (+ + − + −) stays one switch away under "Ring polarity". Each polarity runs its own learned model.

## Why
The owner asked why the polarity the research favours was neither in the view nor its default. The condition agreed before switching was that the aligned model must beat the live model on the strap mount, paired, not only unworn. The [Mac training note](/simcap/a/2026-12-18-mac-training.md) (deployment section) now meets it, for both seeds.

Paired against the previous live model (`2026-12-17-seqbench-gru-wear`), 26 real motions, 95 % intervals:

| Model | Real motion, unworn | Real motion, strap |
|---|---|---|
| previous live, + + − + − | .0760 | .0834 |
| new current model, + + − + − | .0746, −.0017 [−.004, +.0005] | .0812, −.0027 [−.006, +.0005] |
| **aligned, seed 1 (deployed)** | .0711, **−.0052** [−.009, −.002] | .0767, **−.0072** [−.013, −.002] |
| aligned, seed 2 | .0686, −.0078 [−.012, −.004] | .0750, −.0094 [−.014, −.005] |

- Aligned beats the previous live model on the strap with both seeds; neither interval reaches zero.
- On the view's own sessions (seeds 101–108 × natural, independent and measured hands, dorsal rings, scripted motion, run in Node through the deployed assets), per-finger error median / p90: aligned .0911 / .2692, current .1114 / .3118.
- The new current-polarity model's gain is inside the noise on real motion. Most of the difference between the two options is polarity, not training.
- On attribution, the earlier notes agree: with + + − + − an isolated ring-finger movement is credited in reverse (response −.21 even with the exact rig); with + + + + + it is credited the right way (+.31) ([rig-knowledge](/simcap/a/2026-12-18-rig-knowledge.md), [polarity](/simcap/a/2026-12-18-polarity-and-second-sensor.md)).

## What changed in the view
- Default polarity `aligned`; the option list now leads with it.
- The "What this is" text says aligned is the default and links here.
- Models, σ calibration and the per-polarity fade thresholds (aligned σ .201 / .468) are those of the Mac training note; this note changes nothing in them.

## Limits
- Simulated throughout. The strap is the unvalidated simulated slip.
- The isolated-finger attribution probe has not yet been run on the deployed aligned model itself; the +.31 above is from the polarity and rig-knowledge studies' models. A replicate on the same recipe is training (cloud CPU) and will be reported in a later entry.
- The null-path check does not apply to aligned rings (their readings differ from the mixed pattern's by design).
- Real rings would have to be built, or the middle and little rings flipped, to match the default.

## Addendum (later the same day)
The cloud-CPU replicate mentioned under Limits was stopped at epoch 13 of 20, at the owner's direction, before it was scored; it will not be reported. The isolated-finger attribution probe on the deployed aligned model remains open.
