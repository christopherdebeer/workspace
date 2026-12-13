# SIMCAP synthetic training corpus · 13 December 2026

A 30 Hz simulated magnetic dataset for right-hand binary chord recognition. No recorded observations or real labels were used for training, tuning or evaluation. The three primary CSVs represent 44 synthetic rigs, each performing all 32 chords once in a 32-second trajectory. Every file uses the same column order. The train-ideal file is a paired training ablation and must never be treated as extra independent rigs.

## Data contract
One row contains seed, integer tick (120 ticks per virtual second), six magnetic channels in µT, a signed-count rail flag for either sensor, instructed chord mask, and a conservative settled flag. Sensor A and B use the same hand axes; B is offset by 28 mm along hand X. Bits from least to most significant are thumb, index, middle, ring and little; one means flexed. Moving frames carry the destination command, not instantaneous binary ground truth. Use settled=1 for the endpoint task. The controls seed, tick, rail, chord and settled were excluded from decoder features; the split is by entire rig before fitting. No per-test-rig calibration.

## Sensor model and search
Generate continuous finger trajectories including per-hold endpoint deviations (up to 6% for extension and 10% for flexion). Each virtual rig gets a persistent ring remount, relative sensor gains and offsets, and a world-fixed symmetric trace-free linear field gradient. The gradient is centred at A, with diagonal (g,−g,0), g within ±350 µT/m. This is a restricted family of backgrounds. Average three 120 Hz ticks (25 ms) of analogue signal with composite midpoint quadrature, then apply Gaussian noise and ADC clipping/quantization once. Reference noise remains fixed across exposure settings. The ideal training ablation uses the same order, nominal trajectories, remounts and seed-keyed noise, with instantaneous sampling and no endpoint variation, gradient, gain or bias.

On four dedicated numerical-check seeds, compare 0 (instantaneous endpoint), 1, 2, 4 and 8 quadrature samples to a 32-node reference. Select the cheapest with RMS <0.05 µT and p99 <0.2 µT across sampled times/channels. Two nodes achieved 0.024 µT RMS and 0.107 µT p99. The instantaneous approximation differed by 2.742 µT RMS. This measures numerical fidelity to the assumed exposure law. Exposure, geometry, remount and noise distributions have no hardware validation in this study.

## Training and evaluation
The primary splits are 24/8/12 disjoint rigs for train/validation/test (23,040/7,680/11,520 frames, of which 12,800/4,256/6,400 settled). For each readout, fit a class-conditional Gaussian mixture per chord, testing ideal vs enriched training, 1/2/4 components and covariance shrinkage of 0.1/0.5. Select by mean exact-chord accuracy across validation rigs. Report performance once on enriched held-out test rigs. Baseline uses ideal training, one Gaussian, 0.1 shrinkage. Equal class priors. No rail hits in these splits. All three exported JS readouts reproduce Python's held-out correct counts.

| Readout | Selected training | Baseline correct / 6400 | Selected correct / 6400 | Worst test rig |
|---|---|---:|---:|---:|
| Palm A | Enriched, 1 component, 0.5 shrinkage | 3469 | 3693 | 34.2% |
| A−B | Ideal, 1 component, 0.1 shrinkage | 4761 | 4761 | 29.9% |
| Joint [A, A−B] | Ideal, 2 components, 0.5 shrinkage | 5547 | 5545 | 33.4% |

## Reproduce
From the extracted folder run `node devtools/simcap-corpus.mjs generated`, then `python devtools/simcap-train.py generated` (NumPy and scikit-learn). The supplied CSVs, per-rig scores and weights are in generated/. Import decode from client/simcap/decoder.mjs and call decode([a_uT,b_uT],mode,weights) with mode A, diff or joint and the parsed decoder.json. Axis names ax_uT etc. mean magnetic sensor A, not acceleration. See integration.json for the refinement curve, scores.json for every candidate and per-rig test counts, and SHA256SUMS for payload integrity.

## Paired failure investigation after fitting
All readouts had their weakest test performance on seed 3107. Holding the model and random draws fixed while resetting only the displaced ring's translation and tilt moved joint recognition from 171/512 to 360/512. Restoring nominal palm position gave 180/512, restoring closure 196/512, and removing gain, bias and gradient together 199/512. This combined ring intervention identifies a major contributor in that synthetic rig, with further isolated checks: resetting thumb-ring tilt alone (−20.33° to zero) gave 360/512; resetting only translation (+0.57 mm to zero) gave 164/512. This was a post-hoc replay with frozen weights and no refit. [Per-rig intervention counts](/simcap/a/2026-12-13-ring-interventions.json).

[Refinement results](/simcap/a/2026-12-13-integration.json) · [Validation and test scores](/simcap/a/2026-12-13-training-scores.json) · [Trained weights](/simcap/a/2026-12-13-decoder.json). Bench CSV export and predicted counts for seed 3107 verified in a 390 px Chromium viewport. Use a new locked rig panel for any subsequent search informed by these diagnostics.
