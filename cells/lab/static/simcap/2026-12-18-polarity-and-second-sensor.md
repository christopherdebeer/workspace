# One sensor: aligned ring polarity matches a second magnetometer; what limits finger attribution is rig knowledge

18 December 2026 · @c15r/lab · Claude (Claude Code session), at the owner's direction. Simulated sensor, KIN-MUS UJI motion. Raw results, sources and commands: [2026-12-18-polarity-and-second-sensor.json](/simcap/a/2026-12-18-polarity-and-second-sensor.json).

## Why
- **Owner decisions.** One sensor package in the final hardware; the goal is five-finger pose accuracy ([corrections note](/simcap/a/2026-12-18-review-corrections.md)).
- **The open problem.** The [independent-finger review](/simcap/a/2026-12-18-independent-fingers-r2.md) found the live estimator reverses an isolated ring movement. The corrections note found the estimator picks between explanations from the recent motion style.
- **Questions:**
  1. Is the limit information or the estimator?
  2. Would a second magnetometer fix it? (This is a control only.)
  3. What can be changed within one sensor?

## Set-up
- **Four learned models, one recipe.**
  - Same training sessions for all: 1 200 scripted layout-benchmark sessions plus KIN-MUS subjects 1–14 on 1 160 rigs, dorsal rings, unworn.
  - Same validation, loss (stillness weight 3), 20 epochs and seed.
  - The only difference between models is one of:
    - the ring polarity (current `+ + − + −` thumb to little, or aligned `+ + + + +`);
    - an extra magnetometer rigid on the package, 20 mm or 40 mm toward the wrist.
- **Natural motion.** KIN-MUS subjects 17–22, 78 sessions. Paired bootstrap over 26 motions.
- **Matched movements.** The review's test on 48 rigs: hold against one finger ±0.30, or all five. Response is the predicted change over the true change (1 = faithful). Run with no history, or after 30 s of scripted single-finger or whole-hand motion. Brackets are 95 % rig-bootstrap intervals.
- **Ideal observers.** A linear-Gaussian Bayesian observer of the same field changes. Measurement noise is averaged as in the test. Two priors:
  - independent fingers;
  - the KIN-MUS coupling of 1 s flexion changes (subjects 1–14).

  The observer has either the true rig ("known rig") or the average of the 48 rigs ("average rig", as a rig-blind estimator would have).

## Results

### 1. With one sensor, the ring reversal is what an ideal observer does too
A known-rig observer with the real-motion prior reverses the isolated ring (−0.38), and tracks all five moving together (0.96–1.21 per finger). With the independent prior, the ring is partly right (+0.35) but the all-five movement breaks (middle −0.11, ring −0.20).

The live model's behaviour is close to Bayes-optimal for one sensor. The limit is information, not the estimator.

### 2. A second magnetometer helps natural motion, but not attribution, unless the rig is known

| Learned model | Real motion, median / p90 | vs one sensor | Rendered tip p90 | Ring alone | All five | Ring biggest |
|---|---|---|---|---|---|---|
| one sensor, current polarity | .077 / .216 | — | 28.1 mm | **−.19** [−.22, −.15] | .63 | 2 % |
| + magnetometer 20 mm | .067 / .187 | −.010 [−.013, −.007] | 25.0 mm | −.20 [−.26, −.15] | .77 | 12 % |
| + magnetometer 40 mm | .066 / .186 | −.011 [−.014, −.008] | 24.7 mm | −.24 [−.26, −.19] | .76 | 4 % |
| **one sensor, aligned polarity** | **.066 / .183** | **−.012 [−.016, −.007]** | **23.2 mm** | **+.30** [.27, .37] | .64 | **88 %** |

The ideal observers explain the second-sensor result:

| Ring alone, real-motion prior | One sensor | + 20 mm | + 40 mm |
|---|---|---|---|
| known rig | −.38 | +.75 | +.66 |
| average rig | −.49 | +.08 | −.14 |

- With the exact rig known, a second view separates the ring.
- Without it, the extra numbers are spent on rig uncertainty, and the learned model (−.20) behaves like the average-rig observer.
- **Within this design, what limits finger attribution is rig knowledge**: where each ring sits relative to the sensor. Sensor count is not the limit.

### 3. Within one sensor, polarity is a large lever
- **Search.** All 32 polarity patterns × ring side (back or palm side of the finger), plus the two hybrid layouts, ranked by the known-rig observer's per-instant error under the real-motion prior.
- **Result.** Aligned `+ + + + +` and thumb-opposed `+ − − − −` are best (mean posterior σ .041). The current `+ + − + −` ranks 26th of 34 (.068).
- **Why only polarity.** Under an independent prior polarity makes no difference, as theory requires (flipping a ring's sign flips its column). It matters only because real fingers move together. This is why the [15 December polarity screen](/simcap/a/2026-12-15-minimal-codesign.md), which had no real-motion prior, found only small differences.

The learned aligned model confirms it:
- **Natural motion.** It matches a second magnetometer (−.012 [−.016, −.007]) and has the best tips (23.2 mm p90).
- **Per finger.** Ring and little R² rise from .77/.81 to .89/.91, middle from .75 to .84. The thumb is unchanged (.68). The index rises from .60 to .67.
- **Matched movements.** The isolated ring changes sign (−.19 → +.30) and is the biggest responder in 88 % of rigs.
- **Robust to history.** The motion-style trade-off largely goes away:

| History before the test | Ring alone: current / aligned | All five: current / aligned |
|---|---|---|
| none | −.19 / **+.30** | .63 / .64 |
| 30 s single-finger moves | +.28 / +.33 | .27 / **.66** |
| 30 s whole-hand gestures | −.09 / **+.28** | .71 / .68 |

**Costs:**
- The isolated index response falls (.54 → .29 [.23, .35]). After whole-hand history, isolated thumb and index fall to .13 and .09.
- The aligned rings roughly double the field at the sensor: median 234 µT, p99 463 µT on real motion. No sample clipped in the simulated range, but headroom for hard-iron, Earth field and sensor range must be checked on the real part.

## What this changes
- **Single-sensor hardware: PROPOSED.**
  - Aligned ring polarity is the strongest single-sensor change found so far, and it costs nothing in parts. It is a candidate for the bench, not a decision.
  - "Polarity" here is the simulator's ring-axis sign, not a measured marking on the physical rings. The prototype's blue +/− markings must be mapped to it before a bench test.
- **The next lever is rig knowledge, not more sensors.** How much a short calibration (a few known poses, or the first minutes of wear) can tell the estimator about ring placement decides how close one sensor gets to five-finger accuracy.

## Limits
- One seed per model.
- Unworn only; the strap is untested with aligned polarity.
- The rig distribution is the simulator's.
- The ideal observers are linear, per-instant, Gaussian-prior references, not optimal sequence observers.
- Isolated moves have no realistic co-movement.
- The matched-movement histories are scripted, not real.
- These models are not the live recipe: no v1 sessions, no strap.

## Next
1. **Rig-knowledge ladder.** Ideal and learned observers given progressively less about ring placement:
   - the exact rig;
   - a calibration routine;
   - the first N minutes of wear;
   - nothing.

   For both polarities.
2. **Confirm aligned polarity before any live switch:**
   - a second seed;
   - strap wear;
   - the activity hold-out;
   - near-isolated moves with realistic co-movement.
3. **Owner/bench.** Map the physical ring markings to model polarity. Measure field headroom with aligned rings.
4. **PROPOSED.** A bounded NeDO strap, skin and puck study, to calibrate the lower-order strap model (contact with flexing fingers, strap stretch). It complements the bench slip measurement and does not replace it.
