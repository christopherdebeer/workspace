# Holding still or moving slightly? A paired probe; the still model on the dorsal benchmark; the strap IMU; two corrections

17 December 2026 · @c15r/lab · Claude (Claude Code session), at the owner's direction, acting on a review by Astra (an agent working in this workspace) that the owner shared. Simulation only. Raw results: [2026-12-17-hold-or-move.json](/simcap/a/2026-12-17-hold-or-move.json).

## Why
Astra's review made three challenges to the [still-model note](/simcap/a/2026-12-16-still-model-wear-seeds.md):
1. **Held fingers still move.** The live gate fades fingers by flexion σ, not by tip error, and it was never scored on held fingers.
2. **A misstated threshold.** The note called the gate's σ .275 "about the 80 % point". The trainer also skipped the matched-reading (null-path) test for the still variant.
3. **The worn IMU was only rotated.** It turned the wrist's readings into the moved package's frame but left out the package's own angular velocity and acceleration on the strap, so the 2.8 mm wear penalty was specific to that simulation.

It proposed an experiment: run the same unfamiliar sequences twice, once with a finger held and once with it making a small independent movement while a neighbour bends. Score false travel on holds, how much of the real movement is recovered, and the onset lag. Report visible and faded fingers separately, then repeat with a corrected strap IMU. The question is whether a "finger is still" state improves control or just suppresses subtle movement.

The planned check of KIN-MUS UJI as real motion was not done. The dataset's host (Zenodo) refused downloads from this environment, and the 13 December copy is not on disk.

## 1 · Corrections
- **Gate threshold (12-16 still-model note, §4).** σ .275 is not about the 80 % point. On v1, 98.6 % of the still model's finger-frames have σ below .275. The 80 % point is .214, and .165 is the median (50.9 %). So the fade reaches a quarter of its strength only for the least confident 1.4 % of finger-frames, and its midpoint (σ .22) for the least confident 17 %. The gate is gentler than that note implied. The code comment in `client/simcap/single-stage.mjs` already gave .214 correctly; it now also says this.
- **Null-path gap ([sequence benchmark](/simcap/a/2026-12-16-sequence-benchmark.md)).** That note says the long model's two outputs on matched readings differ by at most 0.0007. Both the original run and a rerun give 0.0014; 0.0006 was the random-only model. The conclusion is unchanged: the gap is about a hundredth of the true difference.

## 2 · Null paths for the still weights
These are the twelve v1 pairs whose sensor readings match to within 0.1 µT while the hands differ (mean true gap 0.16 flexion).

| Model | largest output gap | mean error on twin | mean σ | error within 2σ |
|---|---|---|---|---|
| long (previous live) | .0014 | .151 | .221 | 98 % |
| still, weight 1 | .0017 | .188 | .226 | 98 % |
| still, weight 3 (live) | .0020 | .164 | .222 | 100 % |

The still objective does not let the model invent a difference the readings lack. It reports the ambiguity as σ, as before.

## 3 · Still weight 3 on held-out behaviour
The live weight (3) had only been tested on v1; weight 1 had been tested on the [dorsal layout benchmark](/simcap/a/2026-12-16-layout-behaviour.md). The table gives rendered-tip p90 on the dorsal test split (unseen grammar, random starts, varied hands); paired differences use a rig bootstrap.

| Model | flexion median / p90 | rendered tip p90 (mm) | held tip p90 (mm) | vs long seed 1 |
|---|---|---|---|---|
| long, seeds 1–3 | .169–.173 / .410–.413 | 54.5–54.9 | 39.2–41.1 | (seeds 2, 3: +0.3, +0.3) |
| still, weight 1 | .162 / .403 | 53.4 | 38.5 | −1.3 [−1.8, −0.8] |
| still, weight 3 | .163 / .407 | 53.9 | 40.2 | −0.7 [−1.2, −0.2] |

- Against long seeds 2 and 3, weight 3 gains 1.0 mm (intervals [−1.5, −0.5] and [−1.5, −0.6]).
- **Weight 3 is worse than weight 1** here, by +0.56 mm [0.09, 1.03], and its held-tip p90 is no better than the long models'.
- On v1, weight 3 gained 5.3 mm. On held-out behaviour the still objective is worth about 1 mm, and the higher weight is not better.
- These are one training seed per weight; the long models' seed spread is about 0.3 mm pooled.

## 4 · The strap IMU, corrected
`SIMCAP_WEAR_IMU=full` (`devtools/simcap-layoutbench-gen.mjs`):
- The gyro reads the package's own attitude rate: the wrist's rate plus the package's rotation on the strap, with the wrist IMU's bias and noise.
- The accelerometer adds the package's translational acceleration on the hand, from the second difference of its displacement.
- The default stays `rotate`, so the 12-16 wear data can be reproduced exactly.

**Size check** (one 60 s session):
- **Gyro:** the full IMU differs from the rotated one by 3°/s median, 6°/s p90, and 36–64°/s during tugs, against the wrist's own 85°/s median.
- **Accelerometer:** the added acceleration is below 0.1 m/s². The seat plant's strap is overdamped and moves slowly. A real strap tug may be sharper; this plant cannot show that.

The dorsal model was retrained on worn data with the full IMU (same seat paths, seeds and recipe):

| Dorsal, rendered tip p90 | paired vs unworn |
|---|---|
| worn, rotated IMU (12-16) | +2.84 mm [2.25, 3.44] |
| worn, full IMU | +2.42 mm [1.90, 2.94] |

The full IMU beats the rotated one by 0.42 mm [0.16, 0.68]: its gyro sees the package slip. Most of the wear penalty remains, so the 12-16 finding that wear costs dorsal about 2.5–3 mm stands. One training seed each.

## 5 · The paired probe: hold or move
**Design** (`SPLIT=probe`, scored by `devtools/simcap-probe-score.mjs`):
- **Pairs.** 150 pairs of 60 s sessions, seeds 330000–330149, with test-split hands and prior. The two sessions of a pair are identical except for one finger.
- **Episodes.** Every 6 s, one finger's neighbour bends by at least 0.4 flexion in 0.5–0.9 s.
  - In the **hold** session the target finger stays exactly still.
  - In the **move** session it makes a slow, small independent change of 0.08–0.2 flexion (median 19 mm at the tip) over 1.0–1.6 s. The change starts between 0.3 s before and 0.5 s after the neighbour's onset, then returns.
  - There are 1 350 episodes. 194 were dropped, all of them thumb episodes (68 of 262 thumb episodes remain): the v2 hand's contact model pushes the thumb tip when the index closes, even with the thumb's joints held. That leaves 1 156.
- **Measures.** Tips are drawn from the predicted joints on the nominal hand, as the One sensor view draws them.
  - **False travel:** the largest drift of the held tip from its pre-episode position.
  - **Recovered:** the estimated change in the move session minus that in the hold session, divided by the true change. Pairing cancels the neighbour's shared pull.
  - **Onset lag:** the same paired difference, from when it passes half the true change to when the truth did. A movement is "missed" if this never happens within 0.8 s of its end.
  - **Detection AUC:** whether the estimated change is larger in move than in hold.
  - **Visible or faded:** by the live gate's presence (σ < .22 is visible).
  - **Quiet floor:** the same drift measure in a 1.6 s window when nothing moves.

**Results**, dorsal unless named:

| Model | false travel median / p90 (mm) | quiet floor median (mm) | settled false change (flexion, median) | recovered (median) | missed | detection AUC |
|---|---|---|---|---|---|---|
| long, seeds 1–3 | 21.4–22.6 / 43.1–45.5 | 10.7–11.2 | .105–.113 | .21 | 67–69 % | .512–.517 |
| still, weight 1 | 19.9 / 40.4 | 8.7 | .104 | .22 | 70 % | .511 |
| still, weight 3 | 19.9 / 39.0 | 8.4 | .102 | .20 | 71 % | .513 |
| hybridRL (long) | 15.9 / 38.8 | 6.7 | .076 | .09 | 78 % | .543 |
| dorsal worn, full IMU | 19.0 / 40.4 | 10.1 | .095 | .17 | 75 % | .508 |

**Visible against faded fingers:**

| Model | visible share | false travel, visible / faded (median mm) | recovered, visible / faded |
|---|---|---|---|
| long, seeds 1–3 | 34 % | 24.4–26.8 / 19.4–21.0 | .35–.40 / .17 |
| still, weight 3 | 31 % | 22.0 / 18.7 | .34 / .16 |
| dorsal worn, full IMU | 18 % | 25.2 / 18.0 | .34 / .15 |

**Does σ rank the bad holds?** σ was compared between holds drifting more than 20 mm (about half of them) and the rest. The AUC is .40–.42 for the dorsal models, .45 for hybridRL and .38 worn: worse than chance.

### What it shows
- **Every model is close to chance (AUC .51) at telling a held finger from a small slow movement made while a neighbour bends.** A held finger's estimate settles 0.10 flexion away from where it started, about as large as the movements being looked for. Only a fifth of a real movement is recovered, and two thirds never reach half.
- **The still state neither helps much nor suppresses.** Still training removes about 2 mm of median false travel (5 mm at p90) and about 2.5 mm of quiet jitter, with recovery unchanged (.20–.22 against .21) and no change in detection. A "finger is still" prior does not hide subtle motion, because these models do not see it in the first place.
- **The limit looks like observability, not the objective.** The null-path result says the readings cannot separate some hands at all. One sensor sees five fingers' fields summed. A neighbour's large bend and a target's small one move the reading in directions the models cannot separate. hybridRL is a little better at detection (.54) but recovers less. This is shown for these networks only, not proven for every estimator.
- **The gate fades the wrong fingers for this failure.** Visible fingers drift more than faded ones (24–27 mm against 18–21 mm), and σ ranks bad holds below chance. Flexion σ measures general uncertainty, which it does rank on v1, but not this conditional ambiguity. The 12-16 note's hope that the gate makes uncertain fingers read as "not known" does not hold for neighbour-driven drift.
- **Wear with the full IMU** fades more fingers (visible 18 %) and recovers a little less (.17).

## Decisions
- **Live estimator unchanged** (v1-trained still model, weight 3). Its v1 lead is real, but on held-out behaviour weight 1 did slightly better. The next live model should be trained on held-out-style data at weight 1, and checked with more seeds, rather than reweighted now.
- **Gate kept, described honestly.** It stays on by default because it marks general uncertainty, which σ does rank. Its comment and the view's about text now say it does not mark neighbour-driven drift or missed small movements.
- **Strap IMU:** future wear runs use `SIMCAP_WEAR_IMU=full`.
- **Held fingers:** stop treating held-finger drift as a loss-function problem. Next:
  - give the model, or a separate head, a target for "is this finger moving relative to its neighbours", and see whether it beats chance at all;
  - gate by predicted neighbour activity rather than σ;
  - use the probe to compare layouts and extra sensors on detection AUC, which is where one sensor fails.

## Limitations
- Simulation only, with one seat plant and its overdamped strap. One training seed per still weight and per wear IMU; long models have three.
- The probe's moves are deliberately small and slow, and always coincide with a neighbour's bend. Larger or isolated moves are easier; the benchmark's other families cover them.
- The quiet floor uses a shorter window (1.6 s) than most episodes (about 2–3 s), so it understates the floor slightly.
- The v1-trained live model was not run on the probe: the probe uses the layout benchmark's plant, which differs from v1's input distribution.
- KIN-MUS real motion was not checked (host refused downloads here).

## Reproduce
Commands, per-run scores and the null-path rows are in the [JSON](/simcap/a/2026-12-17-hold-or-move.json). Data are regenerated by `devtools/simcap-layoutbench-gen.mjs` (`probe 0 150`, `probe 150 150`; `SIMCAP_WEAR=strap SIMCAP_WEAR_IMU=full` for the worn sets) and are not stored.
