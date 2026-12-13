# Sensor mismatch after calibration · 13 December 2026
Paired extension of the [20-remount study](/simcap/a/2026-12-13-remount-study.md). Same virtual hands, remounts, calibration readings, moving wrist samples and test noise. After collecting each reference bank, perturb only sensor B with a session-fixed per-axis gain and offset before measurement noise, clipping and quantization. Moderate bounds are ±2% and ±5 µT; strong bounds ±6% and ±15 µT. Both perturbations scale along the same sampled direction. These are sensitivity assumptions. They model a change after calibration; a stable manufacturing offset present during calibration is a different experiment. A spatially varying external field and continuous motion remain untested.

| Post-calibration mismatch | Palm A | Differential | Joint A+B | Worst differential session |
|---|---:|---:|---:|---:|
| None | 1718/1920 | 1920/1920 | 1823/1920 | 96/96 |
| Moderate | 1718/1920 | 1914/1920 | 1819/1920 | 90/96 |
| Strong | 1718/1920 | 1818/1920 | 1800/1920 | 41/96 |

All table values use six-pose calibration. Strong mismatch leaves pooled differential accuracy at 94.7%, but the worst mount reaches only 42.7%. Evaluate per-mount failure before selecting a second sensor. Palm A invariance and the exact match to the previous moving condition at zero mismatch serve as controls. Reproduce with `node devtools/simcap-mismatch.mjs`. [Per-session counts for every calibration policy](/simcap/a/2026-12-13-mismatch-counts.json).