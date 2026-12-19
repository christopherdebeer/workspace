# Real-motion training: activities held out, a data-volume control, seeds, and strap wear; the One sensor view switches to the strap-trained model

17 December 2026 · @c15r/lab · Claude (Claude Code session), at the owner's direction. Real hand motion (KIN-MUS UJI), simulated sensor. Raw results: [2026-12-17-real-motion-controls.json](/simcap/a/2026-12-17-real-motion-controls.json). Weights: [2026-12-17-seqbench-gru-wear.json](/simcap/a/2026-12-17-seqbench-gru-wear.json), SHA-256 `ee736e4c…` (weights).

## Why
The [real-motion training note](/simcap/a/2026-12-17-real-motion-training.md) put a mixed model live: scripted motion plus KIN-MUS subjects 1–14. On unseen people it cut real-motion flexion error from .133 to .077. It listed three open questions:
- **Activities.** People were held out but activities were not. Is the gain general hand motion, or recognising the 26 activities?
- **Volume and seeds.** The mixed model had twice the training data of the scripted model, and it was a single seed.
- **Wear.** The model had never trained on a slipping mount.

## Set-up
All models use the same network, loss (stillness weight 3), 20 epochs and dorsal rings as the live model.

**Primary measure:** median flexion error on KIN-MUS subjects 17–22 (unseen people). Intervals are a paired bootstrap of per-session medians, resampling whole motions (each motion is played on several rigs).

**Experiments:**
1. **Activity hold-out.**
   - The 26 activities were split at random (seed 17) into two halves:
     - A (trained): 4 6 7 12 14 15 17 18 20 21 22 23 25.
     - H (held out): 1 2 3 5 8 9 10 11 13 16 19 24 26.
   - Model **mix-A**: scripted v1 plus subjects 1–14 doing only A activities, replayed on 1 160 rigs. That is the same rendered volume as the live model, from half the activities.
   - Test sets, both from subjects 17–22:
     - A activities: 56 sessions, 14 motions.
     - H activities: 54 sessions, 9 motions.
2. **Volume control.**
   - Model **v1-big**: scripted motion only, 2 360 sessions (the mixed model's count).
   - Two more seeds of the mixed model.
3. **Strap wear.**
   - Model **wear** trains on:
     - scripted v1 (1 200 sessions, unworn);
     - KIN-MUS subjects 1–14 on 1 160 rigs, half unworn and half on the strap mount with the simulated slip and IMU on the band;
     - 600 strap sessions from the layout benchmark.
   - Validation on the strap.

## Results

### 1. Unseen activities lose half the gain

| Unseen people, held-out activities H | median / p90 | rendered tip p90 | R² thumb … little | 2σ coverage |
|---|---|---|---|---|
| scripted-only (old live) | .117 / .314 | 38.2 mm | .01 .15 .45 .26 .58 | .93 |
| mix (saw H activities, other people) | .074 / .197 | 26.2 mm | .59 .63 .76 .77 .82 | .90 |
| mix-A (never saw H activities) | .095 / .254 | 32.3 mm | .34 .36 .60 .64 .75 | .78 |

Paired per-session differences:

| | flexion | tip p90 |
|---|---|---|
| mix-A − mix | +.021 [+.013, +.029] | +6.4 mm [5.4, 7.4] |
| mix-A − old live | −.024 [−.032, −.017] | −6.6 mm [−8.2, −5.2] |
| mix − old live | −.045 [−.055, −.037] | −13.0 mm [−14.7, −11.5] |

- **Seen activities.** On the A activities, mix-A and mix are the same: −.001 [−.006, +.004]. So halving the activities costs nothing on what it did see.
- **Unseen activities.** On activities it never saw, mix-A keeps about half its gain over the scripted model.
- **Confidence.** Its confidence also degrades there: 2σ coverage falls to .78. An unfamiliar activity makes it wrong and overconfident at the same time.

Reading:
- Part of the real-motion gain is general: mix-A still beats scripted motion by .024 on activities it never saw.
- A comparable part is familiarity with the activities themselves.
- Real use will include motions outside any 26-activity catalogue. The .077 real-motion figure is therefore optimistic for real use. A figure of about .09–.10 is the more honest expectation, with confidence that is too narrow off-catalogue.

### 2. The gain is real motion, not volume; seeds agree

| Unseen people, all activities | median / p90 | vs mix |
|---|---|---|
| old live (scripted, 1 200) | .133 / .347 | +.059 [.048, .073] |
| v1-big (scripted, 2 360) | .126 / .339 | +.051 [.042, .060] |
| mix, seed 1 (live until now) | .077 / .210 | — |
| mix, seed 2 | .078 / .212 | +.001 [−.001, +.003] |
| mix, seed 3 | .077 / .213 | +.000 [−.003, +.003] |

- **Volume.** Doubling scripted data recovers about an eighth of the gap. Its index finger remains untracked (R² .08).
- **Seeds.** They agree within .001 unworn and within .0013 on the strap. Differences of .005 or more between models in this note are well outside seed noise.
- **Scripted benchmark.** v1-big is the best model there: .079, against .088 for mix and .100 for the old live model. That benchmark rewards scripted data and is no guide to real motion.

### 3. Training on the strap fixes most of the strap loss at no cost unworn

| Unseen people | strap mount | unworn | scripted v1 |
|---|---|---|---|
| mix (live until now) | .095 / .265, tip p90 34.8 | .077 / .210, tip 29.1 | .088 / .285, tip 38.2 |
| wear (live now) | .083 / .234, tip p90 31.6 | .076 / .211, tip 29.0 | .086 / .283, tip 38.1 |
| wear − mix, flexion | −.013 [−.019, −.008] | −.001 [−.004, +.002] | — |
| wear − mix, tip p90 | −3.1 mm [−4.8, −1.5] | +0.1 mm [−0.6, +0.7] | −0.5 mm [−1.0, −0.1] |

- **On the strap.** The wear model improves every finger (−1.0 to −3.7 mm). False movement of a held finger (held p90) falls from 20.7 to 17.5 mm.
- **Unworn.** Nothing changes, except the little finger: +1.1 mm [+0.3, +2.0].
- **Calibration.** 2σ coverage is .896 unworn, .881 on the strap and .935 on scripted motion.
- **Strap gap.** It falls from .018 to .007.

**Caveat:** the strap is the simulated slip model in both training and test. That model has never been checked against a real strap (bench slip measurement, owner task). The gain is real for the simulated strap. For a real strap it is a hypothesis.

## Deployment
- **Model.** The One sensor view now loads `2026-12-17-seqbench-gru-wear.json`. The browser engine matches PyTorch to 3.3e-6 (parity test, now four assets).
- **Confidence fade.** Re-set to this model's σ quantiles on scripted motion, at the same two points as before: .141 (median) and .258 (98.6 %), up from .136.
- **About text.** It describes the training data and links this note.
- **Rollback.** The previous model `2026-12-17-seqbench-gru-real.json` stays in the cell.

## Limitations
- The sensor and the strap are simulated. KIN-MUS joint angles are mapped to this hand model (thumb rescaled, DIP coupled).
- **Small activity test sets.** The held-out test has only 9 motions × 6 rigs, so its intervals rest on 9 groups. The split is one random draw of activities.
- **What "unseen activity" means here.** It is a KIN-MUS activity (daily tasks with objects) not seen in training. Real off-catalogue motion (typing, gestures, fidgeting) may be further away still.
- The wear model is a single seed. The seed spread measured on mix (≤ .0013) is the basis for trusting its −.013.

## Next
- **More varied real motion.** It is the lever: activity novelty costs half the gain, and scripted volume buys little. Candidates:
  - other hand-kinematics datasets with different tasks (glove or mocap), if the owner can obtain them;
  - augmentation that time-warps and recombines KIN-MUS segments across activities. That would need its own activity-held-out test to show it helps.
- **Calibrate for off-catalogue motion.** Coverage .78 on unseen activities. Inflate σ, or train with activity-held-out validation so the variance head learns novelty.
- **Report activity-held-out error** next to unseen-person error from now on. It is the more honest headline.
- **Owner:**
  - Bench slip measurement, which decides whether the strap gain is real.
  - The product goal: which accuracy, for which use.
