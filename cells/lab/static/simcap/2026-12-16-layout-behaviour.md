# Rendered-tip accuracy, held fingers and confidence; three layouts under held-out behaviour

16 December 2026 · @c15r/lab · Claude (Claude Code session), acting on an owner-supplied review of the [sequence benchmark](/simcap/a/2026-12-16-sequence-benchmark.md) and the [live learned estimator](/simcap/a/2026-12-16-learned-estimator-live.md). Executed in simulation. Raw results: [2026-12-16-layout-behaviour.json](/simcap/a/2026-12-16-layout-behaviour.json).

## The review's points
The review kept the learned model as the one-sensor reference and raised three gaps:
1. **Rendered tips.** The published 20.8 / 42.3 mm fingertip scores come from the network's direct tip output. The ghost hand in the view is drawn from its predicted joints, which nobody scored.
2. **Behaviour hold-out.** Benchmark v1 holds out rigs, not behaviour. Training and test share the 12 shapes and their transitions, one hand geometry, back-of-finger rings, and a 1 s open-hand start.
3. **Confidence.** When the model shows a finger confidently, how often is that finger actually close enough?

It proposed a paired comparison of three layouts under held-out behaviour, judged on per-finger rendered-tip p90, false movement of a held fingertip, and error when only confident predictions are kept. Benchmark v1 stays frozen and unedited.

## New metrics
Implemented in `devtools/simcap-seqbench-score.mjs`. The trainer now writes test predictions (`*.pred.f32`), and `SIMCAP_LOAD` scores a stored checkpoint without retraining.
- **Rendered-tip error.** Fingertips of the skeleton the view draws from the predicted joints, with the session's nominal hand.
- **Held-fingertip false movement.** A held run is at least 0.6 s where one finger's true tip stays within 3 mm while another finger's tip moves at least 15 mm. The score is the largest drift of the rendered tip during the run.
- **Selective accuracy.** Error when only the most confident 25 / 50 / 80 % of finger-frames are kept, ranked by the model's own σ.
- **Confident share.** Of the finger-frames shown with σ < 0.1: what share of all frames they are, and how many are within 0.1 flexion and within 15 mm.

## Part 1: the live model on benchmark v1
These are the weights the One sensor view runs (SHA-256 `69c51bff…`). Re-scoring reproduced the published flexion error (.119 / .343) and direct-tip error (20.8 / 42.3 mm).

| | median | p90 | mean |
|---|---|---|---|
| Direct tip output (mm) | 16.6 | 42.3 | 20.8 |
| **Rendered tips, what the view draws (mm)** | 16.1 | **45.2** | 21.1 |
| **Held fingertip, false movement (mm)** (7 181 runs) | 15.3 | **42.1** | 19.9 |

- **Rendered tips per finger, p90 (mm):** thumb 31.2 · index 50.5 · middle 55.9 · ring 51.5 · little 31.4.
- **Rendered tips by motion family, p90 (mm):** random 42.1 · **sparse 52.0** · structured 39.0. The review's sparse-motion 48.2 mm figure was for the direct output.
- **Held fingers.** A finger that is truly still while its neighbours move has its drawn tip wander a median of 15 mm, and 42 mm at p90. The middle finger is worst (56 mm p90) and the thumb is best (27 mm). This is the largest visible flaw of the live ghost hand: it moves fingers that are not moving.
- **Confidence.**
  - Only 12.5 % of finger-frames are shown with σ < 0.1. Of those, 87.3 % are within 0.1 flexion and 89.6 % within 15 mm.
  - Keeping the most confident half cuts flexion p90 from .343 to .237 and rendered-tip p90 from 45.2 to 32.3 mm. Keeping the top quarter gives .172 and 22.7 mm.
  - So σ ranks errors usefully. It does not single out frames that are reliably accurate.

## Part 2: three layouts under held-out behaviour
**Generator.** `devtools/simcap-layoutbench-gen.mjs` renders the same session through three magnet layouts: identical hands, motion, wrist motion, rig draws and noise draws. Only the magnets differ, so every comparison is paired session by session.

**Layouts.**
- **dorsal:** five proximal dorsal discs.
- **hybridL:** a radial thumb disc and four axial annuli, with the little annulus on the distal segment.
- **hybridRL:** as hybridL, with the ring annulus distal as well.

**Field plant.** `devtools/simcap-seat-plant.mjs`, with finite annuli. No annulus clashed with a neighbour in any session.

**How this differs from v1.**
- **Behaviour.** Test structured sessions use a grammar with four shapes never seen in training (rock, pinky up, ring bend, middle bend), four training shapes removed, and different transitions. Test sessions start in a random pose, not the open hand. Training and test draw from disjoint halves of the hand-pose prior.
- **Hand.** Hand size varies .88–1.12 and finger length .94–1.06, per session.
- **Splits.** 900 / 90 / 150 sessions of 60 s, on new seeds (300000 / 310000 / 320000).

**Training.** The same model and budget for every layout: the `long` variant, 20 epochs, training seed 1.

### Results
Test split, 150 sessions per layout, the same sessions for all three.

| | dorsal | hybridL | hybridRL |
|---|---|---|---|
| Flexion error, median / p90 | .172 / .410 | .171 / .421 | **.162** / .420 |
| Rendered tip, mean / p90 (mm) | 27.8 / **54.5** | 28.2 / 56.0 | 27.3 / 54.8 |
| Rendered tip, true hand size, mean / p90 (mm) | 26.7 / 54.3 | 27.0 / 55.5 | 26.1 / 54.5 |
| **Held fingertip false movement, p90 (mm)** | 39.2 | 34.4 | **34.3** |
| Most confident 50 % kept: flexion p90 / tip p90 (mm) | **.340 / 46.9** | .373 / 50.1 | .357 / 49.3 |
| Most confident 25 % kept: tip p90 (mm) | **38.3** | 43.5 | 48.8 |
| Share with σ < 0.1 · of those within 0.1 / within 15 mm | 3.1 % · 84 % / 89 % | 6.8 % · 94 % / 94 % | 8.5 % · 87 % / 86 % |

**Rendered-tip p90 per finger (mm).**

| | thumb | index | middle | ring | little |
|---|---|---|---|---|---|
| dorsal | **36.0** | **57.3** | **67.6** | 59.9 | **38.4** |
| hybridL | 37.9 | 64.2 | 69.7 | 56.3 | 41.9 |
| hybridRL | 38.9 | 63.5 | 69.0 | **50.5** | 44.5 |

**Paired difference in per-session rendered-tip p90, mm.** Each entry is b − a, with a 95 % interval from resampling sessions. Negative favours b.

| | pooled | thumb | index | middle | ring | little |
|---|---|---|---|---|---|---|
| hybridL − dorsal | +1.4 [0.5, 2.3] | +1.8 | +5.6 | +3.5 | **−4.2** [−5.9, −2.3] | +3.1 |
| hybridRL − dorsal | +0.5 [−0.3, 1.4] | +2.3 | +5.5 | +3.8 | **−10.0** [−11.8, −8.2] | +6.2 |
| hybridRL − hybridL | −0.8 [−1.2, −0.5] | +0.4 | −0.1 | +0.3 | **−5.9** [−6.8, −5.0] | +3.2 |

**Held fingertip false movement p90, per finger (mm).**

| | thumb | index | middle | ring | little |
|---|---|---|---|---|---|
| dorsal | 30.6 | 37.6 | 50.4 | 42.6 | 33.9 |
| hybridL | 30.1 | 40.3 | 39.4 | 35.6 | 26.8 |
| hybridRL | 28.6 | 39.6 | 39.8 | 35.0 | 30.3 |

### What it shows
1. **No layout wins overall.** Pooled rendered-tip p90 is within about 1.5 mm across the three layouts. hybridL is slightly worse than dorsal (+1.4 mm, interval excludes zero). hybridRL against dorsal is indistinguishable (+0.5 mm, interval spans zero).
2. **A distal annulus moves accuracy to its own finger, at the others' cost.**
   - Making the ring annulus distal cuts ring p90 by 10 mm against dorsal, and its flexion R² rises from .28 to .60.
   - Thumb, index, middle and little each get 2–6 mm worse. Thumb R² falls from .22 to .01 and index from .29 to .12.
   - On the hybrid, the little finger is no better with a distal annulus than the dorsal little disc on the proximal segment.
   - The axial annuli produce about 1.8× the field range of the dorsal discs (±440 against ±250 µT), which plausibly swamps the radial thumb and index signals. This mechanism is a hypothesis; it was not tested.
3. **The hybrids hold still fingers better.** Held-fingertip false movement p90 falls from 39.2 mm (dorsal) to 34.3–34.4 mm for both hybrids. The largest gains are on the middle (50 → 40 mm), ring (43 → 35 mm) and little (34 → 27 mm). This is the only metric where the hybrids clearly beat dorsal. It is not bootstrapped.
4. **Dorsal has the more useful confidence.**
   - The hybrids give more finger-frames σ < 0.1: 6.8–8.5 % against 3.1 %.
   - But ranking by σ works worse for them. With the most confident quarter kept, tip p90 is 38 mm for dorsal against 43–49 mm for the hybrids.
   - For hybridRL, the most confident quarter has a higher flexion p90 (.375) than the most confident half (.357). Its σ partly misranks errors.
5. **Held-out behaviour is the larger finding.**
   - On v1, task-like (structured) motion was the easiest family: flexion median .084. Here, with unseen shapes and transitions, it is the hardest: .174–.205, against .13–.14 for random motion.
   - The v1 long-history advantage on structured motion (.144 → .085) was largely the model learning the grammar. This confirms the review's suspicion and the v1 caveat.
   - Absolute numbers are not directly comparable with v1, because the field plant, hand-size variation, start pose and training set size (900 against 1 200) all changed together. The family-level reversal is still large and points one way.

### Limitations
- **One training seed per layout.** The session-resampling intervals cover test-set variation, not training variation. The pooled differences of about 1 mm are within what a second training seed could plausibly move. The ring result (−10 mm) and the held-finger result are larger and more likely to hold, but are untested across seeds.
- **No wear loads.** The package sits at its neutral placement. The review asked for matched wear loads; the seat-plant loading was not wired into the sequence generator for this run.
- **Authored test behaviour.** The held-out grammar was written by hand, not taken from real motion.
- **One model size and budget.** The same architecture and budget for all layouts, as the review asked; no layout was tuned.
- **Simulation only.** No hardware or real recordings.

## Decisions
- **The learned model stays the one-sensor reference,** as the review recommended. The view's ghost is now scored as drawn: rendered tips p90 45.2 mm on v1, and at least 54 mm under held-out behaviour.
- **The live view should not show confidently moving still fingers.** Held-finger drift (42 mm p90 on v1) is the measured cause of a still finger moving on screen. It is the next estimator target.
- **No layout change from this run.** Dorsal keeps the better thumb, index, middle and little tips and the better confidence ranking. hybridRL buys the ring finger and still-finger stability at their cost. The choice depends on which fingers the interaction needs, so it is not a single winner.

## Next
1. A second and third training seed per layout, to put training variance on the pooled and per-finger differences.
2. Wire seat-plant wear loads into the layout generator and repeat the comparison.
3. Estimator changes aimed at held fingers: a "still" output head, or a training loss on rendered-tip velocity when the truth is stationary. Score them on the held metric.
4. A per-finger confidence gate in the view, so low-confidence fingers are drawn faint rather than moving. Calibrate the threshold on the selective curve above.
5. Real motion sequences for the held-out behaviour split, replacing the authored grammar.

## Reproduce
```
node devtools/simcap-layoutbench-gen.mjs train 300000 900 OUT     # likewise val 310000 90, test 320000 150 (shards in practice)
THREADS=1 python3 devtools/simcap-seqbench-train.py OUT/dorsal RES/dorsal.json long 20    # per layout
node devtools/simcap-seqbench-score.mjs score.json dorsal=OUT/dorsal:RES/dorsal-long.pred.f32 hybridL=… hybridRL=…
SIMCAP_LOAD=long.pt python3 devtools/simcap-seqbench-train.py V1DATA res.json long         # re-score the live model on v1
```
