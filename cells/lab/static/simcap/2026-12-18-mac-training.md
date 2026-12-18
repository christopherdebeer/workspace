# Training on a Mac: CPU and GPU timing, training budget, rig count and σ calibration

18 December 2026 · @c15r/lab · Claude (Claude Code session), at the owner's direction. Simulated sensor, KIN-MUS UJI motion. Raw results: [2026-12-18-mac-training.json](/simcap/a/2026-12-18-mac-training.json). SYNTHETIC_EXECUTED.

## Why
Until now every model was trained on one CPU core of a cloud container, and every study used the same 20-epoch budget. The owner asked:
- how a Mac (Apple M4 Pro, 48 GB, MPS GPU) compares;
- whether more training time or more data improves the estimator.

## Set-up
- **Timing.** Benchmark v1 regenerated on the Mac. Its size matches the record (425 MB). Variant `long`, timed per epoch. Then step time per batch size on the GPU.
- **Improvement.** The [polarity note's](/simcap/a/2026-12-18-polarity-and-second-sensor.md) one-sensor recipe, current polarity:
  - scripted 1 200 sessions plus KIN-MUS subjects 1–14 on 1 160 rigs;
  - still loss, weight 3; seed 1.
- **Scoring.** Unseen subjects 17–22, 78 sessions. Paired per-session differences against the reference A, with 95 % bootstrap intervals over the 26 motions.
- **Trainer changes, all opt-in:**
  - `SIMCAP_DEVICE`: run on the GPU (on a GPU the training split is held on the device);
  - `SIMCAP_BATCH`, `SIMCAP_LR`, `SIMCAP_HIDDEN`.

  The defaults are unchanged, so earlier commands reproduce. The Mac reproduces the reference: .0776 / .2106, against the recorded .077 / .216.

## Timing

| Benchmark v1, `long`, per epoch | seconds |
|---|---|
| cloud CPU, 1 thread (16 Dec log) | 113 |
| Mac CPU, 1 / 4 / 8 / 10 threads | 26.7 / 24.8 / 26.9 / 28.9 |
| Mac GPU (MPS), batch 24 | 33.1 |
| Mac GPU, batch 96 (4× fewer steps) | 9.7 |

- **One Mac core is 4.2× the cloud core.** Extra threads do not help: the GRU steps through 750 timesteps one after another.
- **Data generation:** 110 s on 14 processes, against about 6 min on 4 cloud cores.
- **The GPU is latency-bound.** A step takes about 310 ms at any batch up to 192 (745k frames/s at 384, 879k at 768). Against one CPU core, throughput is 0.8× at batch 24, 6.4× at 192 and 12× at 768.
- **On the real-motion recipe,** with six CPU jobs running at once:
  - a CPU epoch took 87–98 s;
  - a GPU epoch at batch 192 took 14 s.

## Results: more training, more rigs, the GPU

| Run | device, batch | data | epochs | wall | median / p90 | Δ vs A [95 %] | 2σ cover | after σ scale |
|---|---|---|---|---|---|---|---|---|
| A (reference) | CPU 24 | 1× rigs | 20 | 32 min | .0776 / .211 | — | .90 | .956 |
| F (seed 2) | CPU 24 | 1× | 20 | 32 min | .0770 / .214 | −.0002 [−.003, +.003] | .885 | .951 |
| **B** | CPU 24 | 1× | 40 | 72 min | **.0696 / .199** | **−.0084 [−.012, −.005]** | .72 | .955 |
| C | CPU 24 | 1× | 80 | 165 min | .0725 / .195 | −.0052 [−.009, −.002] | .64 | .959 |
| **D** | CPU 24 | 2× rigs | 20 | 57 min | **.0701 / .193** | **−.0078 [−.011, −.004]** | .77 | .956 |
| E | CPU 24 | 2× | 54 | 165 min | .0729 / .201 | −.0048 [−.009, −.001] | .58 | .964 |
| G1 | GPU 192, lr 6e-3 | 1× | 20 | 4.7 min | .0922 / .240 | +.0145 [+.011, +.018] | .96 | .966 |
| **G2** | GPU 192, lr 6e-3 | 1× | 80 | **20 min** | .0721 / .200 | −.0056 [−.009, −.002] | .74 | .962 |
| G3 | GPU 192, lr 3e-3 | 1× | 80 | 31 min | .0742 / .208 | −.0032 [−.006, −.001] | .83 | .959 |
| G4 | GPU 192, lr 6e-3 | 2× | 54 | 16 min | .0714 / .199 | −.0069 [−.010, −.004] | .68 | .968 |
| G5 | GPU 192, GRU 384 | 1× | 80 | 25 min | .0735 / .203 | −.0040 [−.007, −.001] | .69 | .970 |

- **The 20-epoch budget was slightly short.** Twice the steps (B) gains −.008; four times (C) gains less, because the model starts to overfit. The gain is about the size of the effects the recent notes compared:
  - polarity: −.012;
  - a second magnetometer: −.010.
- **Rigs help as much as steps.** D's twice the rigs per real motion at 1.5× the steps gains −.008. More rigs plus long training (E) overfits like C. With 58 minutes of real motion, the limit is motion diversity, not compute.
- **Capacity is not the limit.** The wider GRU (G5) gains nothing.
- **The GPU wins on wall time, not on sample efficiency.**
  - Batch 192 on the same frames is worse (G1, +.015).
  - With four times the frames, G2 roughly matches 1.5–2× CPU budgets in 20 min, against 57–72 min.
  - The batch-24 CPU recipe extracts more per frame.
- **Every better-fitting model is overconfident.** 2σ coverage falls from .90 to .58–.77. Checkpoint selection on median error does not see this.
  - A single per-finger σ scale, fitted on the KIN-MUS validation subjects, restores test coverage to .95–.97 for every run.
  - Validation coverage tracks test coverage, so the existing split detects the problem.

## Critique of the training practice so far
1. **Fixed budget across comparisons.** Every study since 16 Dec trained 20 epochs on one CPU core, a budget chosen for cost. Budget effects (±.008) are as large as the design effects being ranked. Arms with more inputs (second magnetometer) or more data (mixed corpora) may want different budgets, so "same recipe" is not quite "fair comparison".
2. **σ quality is not part of model selection.** The confidence gate is set from σ quantiles, so any retrained model needs the σ check, and probably post-hoc scaling, before it goes live.
3. **Seed noise is now measured** on this recipe: ±.003 per-session median. Single-seed differences under about .005 in earlier notes should not be ranked.
4. **Validation holds only two KIN-MUS subjects (9 motions).** Checkpoint selection is noisy for this reason.

## What this changes
- **Recipe, PROPOSED:** 40 epochs and 2× real-motion rigs, then σ scaling on validation. B and D's gains may combine; that is untested. Not live; the live model is the strap-trained one.
- **Workflow:** run many arms side by side, one CPU thread each, and use the GPU at batch 192 for large single runs. Compute on the Mac is no longer the bottleneck: 11 models in under 3 h.

## Limits
- One seed per arm except A/F.
- Unworn, current polarity, simulated sensor.
- Wall times include six-way CPU contention.
- No learning-rate warm-up or batch sweep beyond those listed.

## Deployment (later the same day): new learned models in the One sensor view
**Recipe.** The live strap recipe of the [controls note](/simcap/a/2026-12-17-real-motion-controls.md), per ring polarity: scripted v1 1 200, KIN-MUS subjects 1–14 on 1 160 rigs (half on the strap), 600 layout-benchmark strap sessions; validation v1 120 + KIN-MUS 15–16 on the strap. Mac GPU, batch 192, lr 6e-3, 80 epochs, two seeds. Seed 1 was chosen in advance; seed 2 is a check. A per-finger σ scale (1.8–2.6) fitted on the validation people is folded into the log-variance bias.

**Check of the harness.** The regenerated test sets reproduce the live model's recorded scores exactly: .0760 / .0834 / .0859.

| Model (paired vs live, 95 % over 26 motions) | real motion, unworn | real motion, strap | scripted v1 | 2σ coverage unworn / strap / v1 |
|---|---|---|---|---|
| live `2026-12-17-seqbench-gru-wear` | .0760 | .0834 | .0859 | .896 / .881 / .935 |
| **current polarity, seed 1 (now live)** | .0746, −.0017 [−.004, +.0005] | .0812, −.0027 [−.006, +.0005] | **.0756** | .962 / .959 / .987 |
| current, seed 2 | .0749, −.0014 [−.005, +.002] | .0800, −.0044 [−.008, −.001] | .0769 | .967 / .967 |
| **aligned polarity, seed 1 (now live for aligned)** | .0711, −.0052 [−.009, −.002] | .0767, −.0072 [−.013, −.002] | .0615 | .934 / .940 / .994 |
| aligned, seed 2 | .0686, −.0078 [−.012, −.004] | .0750, −.0094 [−.014, −.005] | .0613 | .941 / .943 |

- **Current polarity.** On real motion the gain is small: inside the interval for seed 1, significant on the strap for seed 2. Scripted motion, which the demo plays, improves by .010, and σ is now calibrated rather than overconfident.
- **Aligned polarity.** The UI's aligned option pointed at an asset that was never committed. This fills it.
- **Checks.**
  - JavaScript matches PyTorch to 6.7e-6 (current) and 4.6e-6 (aligned).
  - The current model's null-path gap is .0019 (live .0014).
  - The null construction gives identical readings only under the current polarity (aligned inputs differ by 21 µT), so it does not apply to the aligned model.
- **The fade keeps its rule:** full strength to the model's median σ on v1, a quarter by its 98.6 % point.
  - Current: σ .213 / .445. Aligned: .201 / .468. Now set per polarity.
  - The thresholds are higher than before because σ is now calibrated.
- **Assets:**
  - `2026-12-18-seqbench-gru-wear-mac.json`, SHA-256 `501b5870…`;
  - `2026-12-18-seqbench-gru-aligned.json`, SHA-256 `cc7cfbfb…`.
- **Limits.** The real-motion gain for the current polarity is within noise. σ is calibrated on two validation people. The strap is still the unvalidated simulated slip. The browser view itself was not exercised after the swap; parity was checked in Node.
