# Training the single-sensor estimator with real hand motion; the One sensor view switches to it

17 December 2026 · @c15r/lab · Claude (Claude Code session), at the owner's direction. Real hand motion (KIN-MUS UJI), simulated sensor. Raw results: [2026-12-17-real-motion-training.json](/simcap/a/2026-12-17-real-motion-training.json). Weights: [2026-12-17-seqbench-gru-real.json](/simcap/a/2026-12-17-seqbench-gru-real.json), SHA-256 `f2fc4533…`.

## Why
The [real-motion note](/simcap/a/2026-12-17-kinmus-real-motion.md) found that the live estimator, trained on scripted motion only, loses much of its skill on real everyday motion:
- flexion error .133 median, R² about .3;
- the index finger untracked;
- confidence not transferring.

Its first next step was to train with real motion. The [status summary](/simcap/a/2026-12-17-status.md) made real-motion error on unseen people the primary criterion, with intervals.

## Set-up
**Data.** The KIN-MUS daily-activity motion is split by person:
- **training:** subjects 1–14, 58 one-minute sessions, each replayed on 20 different simulated rigs (1 160 sessions);
- **validation:** subjects 15–16 (90 sessions);
- **test:** subjects 17–22, 26 sessions on 3 fresh rigs each (78), unworn and on the strap.

Generator: `SPLIT=kmtrain|kmval|kinmus` with `SIMCAP_POSES` (session i plays motion i mod R on its own rig).

**Models.** The same network, objective (still, weight 3), 20 epochs and seed as the live model:

| Model | trained on |
|---|---|
| live (until now) | benchmark v1, 1 200 scripted sessions |
| real only | KIN-MUS subjects 1–14 only, 1 160 sessions |
| mixed | both, 2 360 sessions |

**Scoring.** Test subjects 17–22 and the scripted benchmark v1 test set. Paired comparisons are on the same sessions; intervals are 95 % bootstrap, grouped by motion (flexion) or rig (rendered tips).

## Results
Flexion error, median / p90; R² per finger (thumb … little); rendered-fingertip p90 as the One sensor view draws it.

| Model | real motion, unworn | R² | tip p90 | real motion, strap | tip p90 | scripted v1 | tip p90 |
|---|---|---|---|---|---|---|---|
| live (until now) | .133 / .347 | .30 .08 .28 .25 .64 | 46.8 mm | .152 / .396 | 52.5 mm | .100 / .308 | 41.3 mm |
| real only | .081 / .222 | .66 .59 .75 .77 .80 | 30.1 mm | .096 / .266 | — | .182 / .509 | — |
| **mixed** | **.077 / .210** | **.69 .63 .77 .79 .82** | **29.1 mm** | **.095 / .265** | **34.8 mm** | **.088 / .285** | **38.2 mm** |
| constant (train mean) | .187 / .437 | | | | | .274 / .465 | |

**Paired, mixed against live:**

| Comparison | flexion, per-session median | rendered-tip p90 |
|---|---|---|
| real motion, unworn | −.059 [−.073, −.048] | −17.1 mm [−19.6, −14.7] |
| real motion, strap | −.059 [−.071, −.049] | −16.4 mm [−18.8, −14.1] |
| scripted v1 | — | −3.1 mm [−3.6, −2.6] |

Mixed against real only: rendered-tip p90 −1.2 mm [−1.8, −0.6] on real motion.

- **Training with real motion removes most of the synthetic-to-real gap.** On unseen people, error falls by 40 %, and every finger is now tracked: the index's R² rises from .08 to .63. The strap still costs, but less than before (+.018 median, against +.019 for live on a larger base).
- **Real motion alone does not generalise back to scripted motion** (.182 on v1). The mixed model loses nothing on scripted motion: it is better there too (.088 against .100). That may be partly because it saw twice as much data; a scripted-only model with 2 360 sessions was not trained.
- **The model reads the magnetometer and does not only recall typical activity poses.** With each test session's magnetometer channels swapped for another session's, the real-only model's error rises to .257, worse than a constant (.187).
- **Null paths pass.** Identical inputs from different hands give flexion within .0012 (the live model's gap was .0014); 98 % of errors are within 2σ.
- **Confidence.**
  - On real motion the mixed model shows a finger as confident (σ < .1) for 58 % of finger-frames, against 3 % for the live model; 70 % of those are within 0.1 flexion.
  - 2σ coverage is a little low: .885 on real motion, .857 strap, .926 scripted (live .919, .888, .942). The new model is slightly overconfident.
- **Held-fingertip drift** on real motion falls from 24.0 to 17.8 mm p90.

## Deployment
- **The One sensor view now runs the mixed model** (`client/simcap/single-worker.mjs` MODEL_ASSET).
  - Its JavaScript inference matches PyTorch to 4.3e-6 (`devtools/simcap-seqmodel.test.mjs`, all three assets).
  - The demo still plays scripted sessions, where the new model is also better.
- **The confidence fade keeps its rule:** full strength to the model's median σ on benchmark v1, a quarter by its 98.6 % point. For the new model that is σ .136 and .258 (was .165 and .275).
- **The about text now says** the model was trained on scripted and real motion, with a link here.

## Limitations
- **Real motion, simulated sensor.** Rigs, hand attitude, IMU, wear and the field model are as before; no real sensor data are involved.
- **People are held out, activities are not.** Train and test share the 26 KIN-MUS activities; an activity-held-out split is the obvious next check.
- **Same KIN-MUS limits as before:** glove without DIP, an approximate thumb, seated grasping tasks, and column order inferred.
- **The scripted-test gain is not controlled for data volume,** and each model has one seed.
- **Not re-run:** the movement-decision probe and the layout and wear studies, which used the earlier models.

## Next
1. An activity-held-out split (train on some KIN-MUS activities, test on others) to separate motion-style learning from activity memorisation.
2. A scripted-only control with matched data volume, and two more seeds of the mixed model.
3. Mixed training with strap wear, since the strap now costs more than any layout choice.
4. Owner: bench slip measurement; product goal.
