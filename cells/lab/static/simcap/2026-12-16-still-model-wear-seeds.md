# Training seeds, wear loads and a still-finger objective; the still model goes live

16 December 2026 · @c15r/lab · Claude (Claude Code session), at the owner's direction ("proceed" on the next steps of the [layout-behaviour note](/simcap/a/2026-12-16-layout-behaviour.md)). Executed in simulation. Raw results: [2026-12-16-still-model-wear-seeds.json](/simcap/a/2026-12-16-still-model-wear-seeds.json).

This note follows up four of that note's next steps. That note is left unedited; where this one changes a statement, it says so here.

## 1. Training seeds
The three-layout comparison was repeated with training seeds 2 and 3: the same data, budget and test sessions. Each paired difference below is averaged over the three seeds per session, with a 95 % interval from resampling sessions. The per-seed means follow in brackets.

| b − a, rendered-tip p90 (mm) | pooled | thumb | index | middle | ring | little |
|---|---|---|---|---|---|---|
| hybridL − dorsal | +1.1 [0.2, 2.0] (1.4, 1.1, 0.8) | +1.3 | +4.9 | +4.0 | **−4.4** | +2.9 |
| hybridRL − dorsal | +0.2 [−0.6, 1.1] (0.5, −0.1, 0.2) | +1.7 | +4.9 | +4.3 | **−10.3** [−12.1, −8.6] | +6.2 |
| hybridRL − hybridL | −0.8 [−1.2, −0.5] | +0.3 | 0.0 | +0.3 | **−6.0** | +3.3 |

Per seed, the spread was small: rendered-tip p90 varied by under 0.4 mm within a layout, and held-fingertip p90 by under 2 mm.
- Held-fingertip p90 across the three seeds: dorsal 39.2 / 41.1 / 39.6 mm; hybridL 34.4 / 34.5 / 33.1; hybridRL 34.3 / 35.1 / 34.6.
- Rendered-tip p90 of the most confident quarter: dorsal 38.3–38.7 mm; hybridL 43.0–43.5; hybridRL 47.1–48.8.
- Every per-finger conclusion of the layout-behaviour note has the same sign in all three seeds.

That note's limitation "one training seed per layout" is resolved: its findings hold across training seeds.

## 2. Wear loads
`SIMCAP_WEAR=strap` in `devtools/simcap-layoutbench-gen.mjs` wears the package on the seat plant's elastic strap.
- **Load model:** the seat-replay study's primary panel, with grip, a slow drive, wrist rate, and tugs at random times every 4–12 s.
- **Pairing:** one package path per session, shared by every layout. The hands, motion and noise draws match the neutral benchmark, so every comparison is paired.
- **IMU:** turned with the package.
- **Size of the movement:** the largest package movement within a 60 s test session had a median of 6.5 mm and 28°, and a p90 of 9.4 mm and 40°. This is a per-session maximum, a different statistic from the seat study's pooled p90 of 4.3 mm and 20°. With several tugs per minute it is a stress scenario.

One training seed (1) per layout.

| | dorsal, neutral | dorsal, worn | hybridL, worn | hybridRL, worn |
|---|---|---|---|---|
| Flexion median / p90 | .172 / .410 | .189 / .429 | .181 / .431 | **.170** / .431 |
| Rendered tip p90 (mm) | 54.5 | 57.1 | 56.9 | **56.5** |
| Held fingertip p90 (mm) | 39.2 | 38.4 | **33.2** | 34.9 |
| Most confident 25 %: tip p90 (mm) | 38.3 | **43.0** | 45.5 | 50.0 |

**Paired, rendered-tip p90 (mm):**
- Wear costs dorsal 2.8 mm pooled [2.3, 3.4]. The little finger is hit hardest (+4.6) and the thumb least (+0.9).
- Under wear, the hybrids are slightly better than dorsal pooled, but neither interval excludes zero:
  - hybridL −0.4 [−1.3, 0.4];
  - hybridRL −0.8 [−1.6, 0.1].
- The per-finger pattern is unchanged: hybridRL is better on the ring (−10.9) and worse on the little finger (+4.7) and on thumb, index and middle (+1.4 to +2.9).

**Reading:** the wear loads shift the overall balance toward the hybrids by about 1 mm. They do not change which fingers each layout serves, nor dorsal's better confidence ranking.

## 3. A still-finger objective
The live model's largest visible flaw is that it moves fingers that are still: held-fingertip p90 of 42 mm.

**The new variant.** `still` in `devtools/simcap-seqbench-train.py` adds to the long model's loss the error of the predicted against the true *change* of flexion, joints and tips, over 0.2 s and over 1 s. A finger that does not move contributes a target change of zero. The weight is set by `SIMCAP_STILL_WEIGHT`. The architecture, data, budget and seed are unchanged.

Benchmark v1 test split, paired against the live model on the same sessions:

| | live (long) | still, weight 1 | still, weight 3 |
|---|---|---|---|
| Flexion median / p90 | .119 / .343 | .102 / .312 | **.100 / .308** |
| R² per finger | .43–.77 | .58–.80 | .60–.80 |
| Rendered tip mean / p90 (mm) | 21.1 / 45.2 | 19.0 / 41.8 | **18.8 / 41.3** |
| Held fingertip median / p90 (mm) | 15.3 / 42.1 | 12.4 / 37.5 | **12.2 / 37.2** |
| 2σ coverage | .949 | .944 | .942 |
| Most confident 25 %: tip p90 (mm) | 22.7 | 19.3 | **19.1** |
| Structured-family flexion median | .084 | .065 | **.062** |

**Paired, still weight 3 against live, rendered-tip p90:** −5.3 mm pooled [−6.1, −4.5], and better on every finger: thumb −4.4, index −6.3, middle −5.4, ring −4.5, little −2.9. Weight 3 beat weight 1 by 0.9 mm [0.5, 1.3].

**On the dorsal layout data (held-out behaviour, weight 1):**
- Rendered-tip p90 improves by 1.3 mm [0.8, 1.8] against the seed-1 long model, beyond the seed spread.
- Held-fingertip p90 is 38.5 mm against 39.2–41.1 for the three long seeds.
- The gain is smaller when behaviour is held out.

**What it does and does not do.**
- The objective improves the estimator everywhere, and its uncertainty stays calibrated.
- It reduces held-finger drift by about 12 % on v1 (42.1 → 37.2 mm). That is real but nowhere near solving it.
- A held fingertip still moves a median of 12 mm on screen (from 15). The drift is mostly the model's general error moving over time, not a separate failure a loss term removes.

## 4. In the One sensor view
- **Live model.** The One sensor view now runs the still model, weight 3: [2026-12-16-seqbench-gru-still.json](/simcap/a/2026-12-16-seqbench-gru-still.json), weights SHA-256 `55db401e…`.
  - JavaScript inference matches PyTorch to 2.9e-6 on its parity set (`devtools/simcap-seqmodel.test.mjs` checks both models).
  - On the view's own sessions (101–104, 40 s, 50 Hz) flexion median / p90 moves from .133 / .326 to .126 / .308 (natural hand), .142 / .358 to .140 / .347 (independent), and .109 / .278 to .103 / .244 (exact synergy).
  - The previous weights stay in the cell, unchanged, as the record of the earlier notes.
- **Confidence gate.** Each estimated finger is drawn at full strength up to σ .165, fading to a quarter of its strength at σ .275. These are the still model's 50 % and about-80 % selective points on v1. A finger the model is unsure of reads as "not known" rather than as a confident move. "Uncertain fingers: draw every finger alike" turns the gate off. The gate first shipped with σ .19 / .30, calibrated to the previous model; this note's thresholds replace them.

## Limitations
- Wear uses an assumed strap stiffness, friction and load model, at a stress level; one training seed per worn layout.
- The still objective was tried at two weights on v1 and one on the layout data, one seed each. Its v1 gain (about 5 mm) is many times the observed seed spread (under 0.4 mm on the layout data), but v1 seed spread itself was not measured.
- The gate thresholds come from benchmark v1 statistics. On held-out behaviour the model's σ ranks errors less well.
- Simulation only; no hardware or real recordings.

## Decisions
- **Live estimator:** the still model, weight 3, replaces the long model in the One sensor view. It is better on every measured metric, with calibrated uncertainty.
- **Layouts:** no change. The finding that layouts trade fingers rather than one winning holds across training seeds and under wear. Under wear the hybrids gain about 1 mm overall, which is not decisive.
- **Still fingers stay the open problem.** The next attempts are a model with an explicit "finger is still" state, and scoring the gate on held-finger runs: does fading hide the drift a viewer would otherwise see?

## Reproduce
```
SIMCAP_TRAIN_SEED=2 THREADS=1 python3 devtools/simcap-seqbench-train.py LB/dorsal RES/dorsal-s2.json long 20
SIMCAP_WEAR=strap node devtools/simcap-layoutbench-gen.mjs train 0 300 WEAR      # likewise as the neutral run
SIMCAP_STILL_WEIGHT=3 THREADS=1 python3 devtools/simcap-seqbench-train.py V1 RES/v1-w3.json still 20
python3 devtools/simcap-seqbench-export.py V1 RES/v1-w3-still.pt static/simcap/2026-12-16-seqbench-gru-still.json still
node devtools/simcap-seqbench-score.mjs out.json live=V1:live.pred.f32 still3=V1:RES/v1-w3-still.pred.f32
```
