# Real hand motion (KIN-MUS UJI) through the simulator: how common is the probe's case, and how the live estimator does

17 December 2026 · @c15r/lab · Claude (Claude Code session). The owner supplied the KIN-MUS UJI file after downloads from its host were refused here. Real motion, simulated sensor. Raw results: [2026-12-17-kinmus-real-motion.json](/simcap/a/2026-12-17-kinmus-real-motion.json).

## Why
A review earlier today ([worn physics](/simcap/a/2026-12-17-worn-physics.md) and the discussion after it) made two points:
- **The motion is all simulated.** The last five notes tested one task: a finger holding, or making a small slow movement, while its neighbour bends. Whether that happens in real use had not been checked.
- **The motion priors are synthetic too.** The models were trained on scripted motion families. Only real poses, not their timing, came from KIN-MUS (the 13 December real-pose prior, subjects 1–16).

The KIN-MUS UJI database records 22 people doing 26 activities of daily living: 18 glove joint angles at 100 Hz, about 1.6 hours. Its timing answers both points.

## What was done
**Conversion** (`devtools/simcap-kinmus-convert.py`):
- **Joint mapping:** that of the 13 December real-pose prior. MCP and PIP are taken as measured. DIP is derived from PIP with published slopes, since the glove has none. Abductions are taken about their medians. The thumb is rescaled from its range, which makes it approximate.
- **Columns:** the file's column order is inferred from the angles' ranges and correlations; it is documented in the script.
- **Timing:** averaged to 25 Hz. Each subject's activities are joined with 1 s blends and cut into 60 s sessions, giving 93 sessions, 26 of them from subjects 17–22, whom no model has seen.

**Rendering** (`SPLIT=kinmus`, `SIMCAP_POSES` in `devtools/simcap-layoutbench-gen.mjs`): each session plays on a fresh rig, dorsal layout, unworn and on the strap with the full IMU. Hand attitude, the IMU and the wear loads stay synthetic. Joint paths pass through exactly. Default outputs are unchanged.

**Scoring:**
- the live estimator: the still model, weight 3, trained on benchmark v1;
- the still model trained on the held-out-behaviour dorsal benchmark.

## 1. Real motion is not like the probe
For each event where a finger changes by at least 0.4 flexion within 0.9 s, I looked at what each adjacent finger does over the next 2 s. That is the probe's situation.

| Motion | events per hour | other finger travel, median | it holds (< 0.05) | small move (0.08–0.2) | moves > 0.2 |
|---|---|---|---|---|---|
| **KIN-MUS daily activities** | 628 | **0.58** | **0.1 %** | 1.7 % | 98 % |
| benchmark v1: random | 2 396 | 0.54 | 0.2 % | 3.6 % | 96 % |
| benchmark v1: sparse | 1 428 | 0.12 | 46 % | 5.5 % | 47 % |
| benchmark v1: structured | 2 965 | 0.78 | 0.7 % | 2.6 % | 96 % |
| probe (hold/move twins) | 377 | 0 | 75 % | 25 % | 0 |

- **In everyday activities, when a finger bends its neighbour almost always comes with it.** Adjacent fingers' velocities correlate .74 (index–middle), .88 and .91 (ring–little); the synthetic families range from 0 to .78.
  - The probe's case, a neighbour bending while the other holds or moves slightly, is under 2 % of such events.
  - Of the synthetic families, only "sparse" produces it often.
- **Real fingers are rarely still.** The index's median speed is 0.095 flexion/s; in the synthetic families it is 0 (exactly still half the time).
  - Peaks are lower: p99 1.5 flexion/s, against 2.4 synthetic.
  - Activities show about a third as many large neighbour events per hour as benchmark v1 (628 against 2 258).
- **Caveats.** CyberGlove sensors on neighbouring fingers cross-talk, which inflates the measured coupling somewhat. The activities are grasping and manipulation at a table, not typing or finger gestures. Both are reasons to keep the probe as a diagnostic, but not as the main criterion.

## 2. The live estimator on real motion
Flexion error, median / p90. Valid frames after the first second.

| Data | live estimator | constant (real median) | R² per finger (thumb … little) |
|---|---|---|---|
| benchmark v1 synthetic test | .100 / .308 | .274 / .465 (train mean) | .60 .61 .60 .61 .80 |
| **KIN-MUS, unworn** | **.135 / .349** | .183 / .440 | .28 **.01** .28 .31 .61 |
| KIN-MUS, unworn, unseen subjects 17–22 | .132 / .336 | .186 / .440 | — |
| KIN-MUS, strap | .153 / .395 | .183 / .440 | .19 −.17 .08 .04 .43 |
| held-out-behaviour model, KIN-MUS unworn | .139 / .355 | | |

Rendered fingertips, as the One sensor view draws them:

| Data | tip p90 | held-fingertip drift p90 | shown confident (σ < .1) | of those, within 0.1 |
|---|---|---|---|---|
| synthetic v1 | 41.3 mm | 37.2 mm | 17 % | 85 % |
| KIN-MUS unworn | 46.8 mm | 24.5 mm | 2.9 % | 58 % |
| KIN-MUS strap | 52.0 mm | 26.3 mm | 2.7 % | 46 % |

- **It generalises to real timing, but its skill shrinks.** On synthetic motion it removes 63 % of the constant's median error; on real motion, 26 %. Real hands vary less (the constant is already .18), and the estimator follows that variation less well. R² falls from about .6 to .0–.6.
- **The index finger is not tracked on real motion** (R² .01 unworn, −.17 on the strap). In the activities, the index moves with the middle finger (velocity correlation .74), and the model's index output does not follow it. The little finger is best, as on synthetic data.
- **Unseen people are no harder** (.132 against .135). Subject variation is not the problem; real timing and coupling are.
- **The strap costs more on real motion:** +5.1 mm rendered-tip p90 [4.1, 6.3], against 2.4–2.8 mm on synthetic held-out behaviour.
- **The model's confidence does not transfer.** It rarely claims confidence on real motion (2.9 % of finger-frames). When it does, only 58 % are within 0.1 (85 % synthetic). Its 2σ coverage is .91 unworn and .88 on the strap, slightly overconfident.
- **The held-out-behaviour model is no better** (.139). Training on more varied scripted behaviour did not buy real-motion skill.
- **By activity, the error ranges from .10 to .33.** The worst are activities 26, 22 and 20; the KIN-MUS numbering lists them, and the per-activity medians are in the JSON.

## What it means for direction
- **The probe should not drive design decisions.** Its case is rare in everyday activities. The hold-or-move and movement-decision findings stay true as statements about observability, but heading, slip and mounts should be judged on real-motion error, with the probe as a secondary check.
- **The main gap is now synthetic-to-real.** Real timing and coupling cost more than any single hardware choice tested today: .100 → .135 median, R² .6 → about .3. The obvious next step is to train with real motion:
  - KIN-MUS subjects 1–16, rendered as here, for training;
  - subjects 17–22 for testing.
  This uses data already in hand.
- **Wear matters more on real motion** (+5 mm), which supports the mount-first direction of the last two notes. The slip model itself is still unvalidated.
- **The confidence fade in the live view is over-trusting real motion.** The gate should be recalibrated once a model is trained on real motion.

## Decisions
- **No live change** yet; the next step is a real-motion-trained model.
- **The probe is demoted to a diagnostic.** The primary criterion becomes real-motion error on unseen subjects (KIN-MUS 17–22), unworn and worn, with confidence intervals.
- **Next:**
  1. Train the still GRU with real motion: KIN-MUS subjects 1–16 rendered on many rigs, mixed with synthetic. Test on subjects 17–22 and on synthetic test sets.
  2. Recalibrate σ and the gate on real motion.
  3. Bench check of real package slip (owner).
  4. The status summary and confidence intervals proposed in the review.

## Limitations
- **The sensor and the rest of the world are simulated:**
  - the sensor, rigs, hand attitude, IMU and wear loads;
  - KIN-MUS wrist angles are not used.
- **The glove has no DIP sensor;** DIP comes from a fixed slope. The thumb mapping is approximate. The column order was inferred, not given with the file.
- **One activity set:** seated, grasp-centred activities by 22 healthy adults. Gestures, typing and free-hand motion are not covered.
- **Blends between activities** (1 s) are synthetic, and the scoring excludes nothing around them.
- Subjects 1–16 already supplied poses, not timing, to training.

## Reproduce
Converter, generator and scoring commands, the source file's SHA-256 and all numbers are in the [JSON](/simcap/a/2026-12-17-kinmus-real-motion.json). The converted paths are not stored in the cell; they regenerate from the KIN-MUS file.
