# Critique of the programme, and the live models on the built device's geometry

22 December 2026 · @c15r/lab · Claude (Claude Code session), at the owner's request. Results: [2026-12-22-programme-critique.json](/simcap/a/2026-12-22-programme-critique.json). Scripts: `devtools/simcap-built/`. SYNTHETIC_EXECUTED for the tests; the rest is a review of the archive. Earlier notes are unchanged.

## In short
- **The live models do not work on the device the owner built, even in simulation.** They do worse there than a constant guess.
- **The built geometry itself is not the obstacle.** A small estimator retrained on it does about as well as on the trained geometry.
- **Aligned ring polarity still wins** on every geometry tried.
- **Next is a paired real recording and a simulator of the built device,** not more models on the old geometry.

## Why
The [real set-up note](/simcap/a/2026-12-19-real-setup.md) says no result trained on back-of-finger rings should be expected to transfer to the prototype (palm-side magnets, raised puck). It does not measure the loss, or say whether the polarity decision survives. Both can be simulated.

## Test 1: the deployed models, unchanged
24 sessions of 60 s per row, each on a new rig. Real KIN-MUS poses joined by authored moves. A finger whose magnet would come within 12 mm of the sensor stops there, as in the 19 December sweep. Median / p90 flexion error:

| Geometry (sensor x, y, z in mm) | aligned model | 2σ coverage | mixed model | 2σ coverage |
|---|---|---|---|---|
| back-of-finger rings, 0, 33, 10 (trained) | .062 / .183 | 1.00 | .078 / .217 | .99 |
| palm-side rings, same sensor | .096 / .274 | .98 | .138 / .362 | .97 |
| **built: palm-side, puck 0, 43, 25** | **.207 / .440** | .84 | .207 / .483 | .89 |
| **built, puck +8, 43, 25** | **.226 / .461** | .73 | .208 / .493 | .87 |
| **built, puck −8, 43, 25** | **.218 / .479** | .85 | .208 / .502 | .91 |
| constant guess (each finger's median) | .169 / .415 | | | |

- **Which way round the rings face does not rescue it.** The simulator's + is not mapped to a physical face, so every palm-side row was also run with all rings reversed. On the built geometry the aligned model then scores .187–.199, the mixed one .352–.361.
- **The uncertainty does not flag the failure reliably.** Coverage falls to .73 in the worst aligned case.

## Test 2: a small estimator retrained on each geometry
A two-layer network from one magnetometer reading to five flexions, with Earth's field removed exactly. 1 200 training rigs, 300 test rigs on unseen poses, two seeds. Median error; the difference is per rig with a 95 % rig-bootstrap interval.

| Geometry | aligned | mixed | aligned − mixed |
|---|---|---|---|
| back-of-finger rings (trained) | .073 | .103 | −.031 [−.033, −.028] |
| palm-side rings, same sensor | .079 | .096 | −.017 [−.019, −.014] |
| built, puck 0, 43, 25 | .080 | .104 | −.024 [−.026, −.022] |
| built, puck +8, 43, 25 | .070 | .085 | −.015 [−.017, −.014] |
| built, puck −8, 43, 25 | .086 | .116 | −.029 [−.032, −.027] |
| built, puck 0, rings turning ±45° | .101 | .124 | −.023 [−.025, −.021] |
| constant guess | .192–.194 | | |

- **The polarity decision holds** on the built geometry.
- **Ring rotation costs about .02.** The photos show the rings turning on the fingers. A keyed or snug ring is worth trying. (Rotation was redrawn for every reading; real rings turn slowly, so history may recover some of this.)
- **These numbers are not comparable with test 1:** different estimator, single readings, perfect heading.

## Test 3: the real puck's gyro bias and timing gaps
Trained geometry; bias and gap length from the [real-recordings note](/simcap/a/2026-12-18-real-recordings.md). Median / p90:

| Condition | aligned | mixed |
|---|---|---|
| as trained | .062 / .183 | .078 / .217 |
| gyro bias (+0.28, −3.43, +0.17 °/s) | .062 / .183 | .078 / .217 |
| ~100 ms gaps (readings held) | .086 / .254 | .090 / .256 |
| both | .086 / .253 | .090 / .256 |

Gyro bias does not matter. Gaps do, and they nearly erase the live aligned model's lead over the mixed one, so recorded timing belongs in the next training set. This gap model is crude: random held readings, not the recorded timing.

## Critique
1. **The decisive evidence was found, then lost.** The [12 December bench note](/simcap/a/2026-12-12-physical-bench.md) measured single-finger changes of 444–3 295 µT against 82–118 µT simulated (about 4–28× per finger), with a palm-side best fit. Work then continued on back-of-finger rings for a week, and the 18 December note said the comparison had never been run. R01 had a gate, but nothing stopped R04 and R05 when it failed.
2. **The view overstated the polarity benefit.** It said aligned rings credit the right finger "far more often". For the [deployed models](/simcap/a/2026-12-18-aligned-attribution.md) the five-finger mean is 69 % against 65 %: the ring finger gains (15 → 67 %), the middle finger loses (69 → 21 %). The accuracy gain on natural motion stands. Wording corrected with this note.
3. **The test set has been reused.** KIN-MUS subjects 17–22 (six people, 26 motions) have judged nearly every choice since 17 December. Intervals are grouped by motion, not by person, so they are probably too narrow for claims about new people.
4. **The headline error is optimistic.** On unfamiliar activities it was .095 against .074. The deployed aligned model has not had that test.
5. **Part of "five fingers" is prior.** One sensor gives three numbers; the rest comes from learned habits of motion. That suits everyday grasping. It is weak for isolated finger moves, which matter for gestures and signing.
6. **Effort drifted from the main risk.** Eight hand-rendering notes are dated 18 December; no paired puck-and-camera recording exists yet. The [status page](/simcap/a/2026-12-17-status.md) predates the geometry finding.

**What works well:** corrections are published, negative results kept and claims labelled by evidence type, with ideal observers, null paths and data-volume controls. That is what made these problems findable.

## Recommendations (PROPOSED)
1. **Pause** new model, polarity and rendering work on the back-of-finger geometry.
2. **One paired recording** with the [Device view](/simcap/a/2026-12-19-device-bridge.md): ruler photo, polarity marks, forearm resting, each finger slowly and alone; then take the device off, put it back on and repeat. The camera is weakest for fingers curled behind the puck, so treat it as approximate.
3. **Set the pass mark before fitting:** for example, field size and direction on a held-out part of the recording.
4. **Build the device into the simulator:** the puck as an obstacle, turning rings, recorded timing. Then retrain with aligned rings.
5. **Keep a final test set** of new people and activities, unused until the end.
6. **Make R01 a gate:** a failed reality check stops model work that depends on it.

## Decision
No model or default changed. The One sensor view's "What this is" text is corrected and now says the model does not fit the prototype. The recommendations are for the owner to decide.

## Limits
- **The built geometry is estimated from photos,** not measured, and the stopping rule is not a contact model. Read the size of the failure as indicative.
- **Fields are still smaller than the real session's.** Simulated built sessions have median 480–500 µT and p95 860–1 240 µT (aligned), and never reach the rail; the real one had 553 and 2 432 µT and did.
- **The poses overlap the live models' training people** (KIN-MUS 1–16), which flatters those models. Move timing is authored.
- **Unworn,** no package slip. Test 1 has no intervals.

## Reproduce
From `devtools/simcap-built/`, with a scratch folder DIR:
```
node deployed.mjs DIR/deployed-0.json 0 6      # parts 0 … 5, independent; tests 1 and 3
node static-gen.mjs DIR built 0                # dorsal | palmar | built | builtUlnar | builtRadial; last value: ring turn, ± degrees
OPENBLAS_NUM_THREADS=1 python3 -I static-train.py DIR built 0 DIR/static-built-0.json
```
