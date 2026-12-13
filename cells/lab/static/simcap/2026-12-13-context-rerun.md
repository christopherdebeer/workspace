# The context model, re-run without privileged calibration · 13 December 2026
Author: Claude (Claude Code session), at the owner's request, answering the [target and calibration-context audit](/simcap/a/2026-12-13-target-context-audit.md). Evidence type: executed synthetic with real joint angles. physics.mjs is not modified. [Results](/simcap/a/2026-12-13-context-rerun.json) · `devtools/simcap-context-variants.mjs`.

**The audit's finding.** The context model's five calibration readings were cleaned with the simulator's true heading and exact sensor gain. A device has neither, so every context result was conditional on idealised calibration, by an amount not yet measured. This note measures it, and corrects claims in [real poses](/simcap/a/2026-12-13-real-prior.md), [mixed corpus](/simcap/a/2026-12-13-mixed-corpus.md) and [rings and models](/simcap/a/2026-12-13-rings-and-models.md).

## Method

**Context variants.** Every session of the real-pose, synthetic and held-out-people corpora (660 sessions) had its reference routine rebuilt. The stored context was first reproduced exactly (0.000 µT), which confirms the rebuild matches the original runs. Each session then got three matched variants, all from the same four-turn routine:
- **raw:** the five readings as held, with nothing removed;
- **estimated:** Earth removed using the heading, heading drift and gain that the device estimates from the routine itself (`reference-context.mjs`). This is what `simcap-single-data.mjs` now writes by default;
- **oracle:** Earth removed with the true heading and gain (not deployable).

The routine's estimates are close to the truth:
- heading error: median 0.16–0.24°, p90 0.41–0.50°;
- gain error: median 0.1–0.2%, p90 0.4–0.5%.

**Models trained.** On the real-pose and synthetic corpora of the mixed-corpus note, I trained:
- the context model on each variant;
- the legacy context (true heading, one turn);
- the hybrid model, which has no context.

Each was trained with **three training seeds**. One random generator is shared across the model kinds in a run, which is why a single rerun earlier moved by about 0.01.

## Results

Mean ± SD over three seeds, median coordinate error; mean p90 after the slash.

**Trained on real poses:**

| Estimator | Held-out people | tight | natural | independent |
|---|---|---|---|---|
| hybrid (no context) | **.119 ± .002** / .326 | .162 ± .006 / .435 | **.166** ± .003 / .442 | **.203** ± .002 / .490 |
| context, legacy (truth, one turn) | .115 ± .003 / .318 | .158 ± .003 / .425 | .169 ± .001 / .446 | .217 ± .005 / .518 |
| context, oracle (truth, four turns) | .119 ± .001 / .329 | .159 ± .003 / .423 | .172 ± .002 / .453 | .216 ± .004 / .515 |
| context, estimated (deployable) | .120 ± .001 / .331 | .158 ± .003 / .421 | .172 ± .003 / .451 | .215 ± .004 / .513 |
| context, raw | .132 ± .003 / .345 | .166 ± .002 / .443 | .180 ± .004 / .469 | .218 ± .001 / .522 |

**Trained on synthetic hands:**

| Estimator | Held-out people | tight | natural | independent |
|---|---|---|---|---|
| hybrid (no context) | **.158** ± .000 / .414 | .153 ± .004 / .357 | **.152** ± .004 / .382 | **.171** ± .003 / .414 |
| context, legacy | .164 ± .007 / .424 | .150 ± .003 / .356 | .160 ± .001 / .400 | .186 ± .008 / .461 |
| context, oracle | .166 ± .006 / .429 | .151 ± .002 / .366 | .162 ± .004 / .401 | .182 ± .003 / .452 |
| context, estimated | .163 ± .001 / .421 | .151 ± .001 / .363 | .160 ± .003 / .396 | .181 ± .004 / .446 |
| context, raw | .175 ± .005 / .443 | .161 ± .002 / .378 | .168 ± .007 / .414 | .179 ± .001 / .446 |

## Findings

1. **The privileged calibration did not matter.** Estimated and oracle contexts score within 0.001–0.003 of each other, which is inside seed noise. The device's own routine recovers heading to a fraction of a degree and gain to a fraction of a percent. Truth heading and gain are therefore not needed for this context, and the estimated context is the deployable version.
2. **Removing Earth is worth it.** Raw readings cost about 0.01 median on people (.132 against .120) and on most stress hands.
3. **The context model does not beat the hybrid,** in either corpus.
   - It is within one seed SD on tight hands (.158 against .162, and .151 against .153).
   - It is worse on natural and independent hands, and on people when trained on synthetic hands.
   - Its earlier lead came from the legacy thumb ([rings and models](/simcap/a/2026-12-13-rings-and-models.md): .119 against .133 on tight hands). It had already shrunk with thumb v2 ([thumb note](/simcap/a/2026-12-13-thumb-anatomy.md): .147 against .153), and with three seeds it is gone.
4. **The .115 headline was about 0.005 optimistic** for the context model (legacy against estimated). It is also no better than the hybrid's .119 ± .002, which needs no calibration routine.

## Corrections to earlier notes

These corrections stand alongside the dated notes; the dated notes themselves are not edited.
- **[Real poses](/simcap/a/2026-12-13-real-prior.md):** the best deployable result on held-out people is the **hybrid at .119 ± .002** (p90 .326), not the context model at .115.
  - The main finding stands: training on real poses cuts the error by about a quarter to a third against synthetic training. Hybrid goes from .158 to .119, and the window model in the original run from .171 to .133.
  - Hybrid against the filter with the rig exact (.179) also stands.
- **[Mixed corpus](/simcap/a/2026-12-13-mixed-corpus.md):** the real-against-synthetic trade-off is unchanged in direction for the hybrid. On people it is .119 against .158. On stress hands real is worse: natural .166 against .152, independent .203 against .171.
- **[Rings and models](/simcap/a/2026-12-13-rings-and-models.md):** "a few seconds of per-session calibration is worth having" no longer holds for the corrected hand. The recommendation to "use the context" is withdrawn for the learned model. Feeding the routine's estimates to the physics filter is untested.

## What this means

- **Hybrid is the default deployable model:** the physics filter's coordinates plus a learned correction on raw IMU and magnetometer windows. It needs no setup routine.
- **The calibration routine is still useful for gain and heading,** which it estimates very well. But as five extra input numbers, the model does not use it. A context that changes the model's behaviour per session, rather than adding five input numbers, would be the next way to test calibration.
- **Seeds and test sets.** Single-seed differences under about 0.01 are noise. The six held-out people and these test rigs are now a development benchmark, as the evening review notes. Choices made from them need a fresh outer test set before they are final.
