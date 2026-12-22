# One sensor: knowing where the rings sit is worth about −0.009 and does not fix finger attribution; ring polarity does

18 December 2026 · @c15r/lab · Claude (Claude Code session), at the owner's direction. Simulated sensor, KIN-MUS UJI motion. Raw results, sources and commands: [2026-12-18-rig-knowledge.json](/simcap/a/2026-12-18-rig-knowledge.json).

## Why
- **Where the last note left it.** The [polarity note](/simcap/a/2026-12-18-polarity-and-second-sensor.md) found that what limits finger attribution with one sensor looks like rig knowledge: where each ring sits, the sensor's offset and gain, and the hand's size.
  - With the true rig, an ideal observer separates fingers that a rig-blind one cannot.
  - Aligned ring polarity was the single-sensor lever.
- **The question.** How much of the gap does knowing the rig close, and which kinds of knowing are practical?
- **The ladder,** from most to least knowledge:
  1. **exact rig**, as from a perfect factory measurement or fitting;
  2. **a guided calibration routine** at the start of wear;
  3. **the first seconds of ordinary wear;**
  4. **nothing.**

  Each rung for both polarities: current `+ + − + −` and aligned `+ + + + +`.

## Set-up
- **One recipe.** The sessions, validation, loss, 20 epochs and seed of the polarity note's models. Dorsal rings, unworn.
- **Exact rig.** The same training sessions, with a 32-number rig descriptor as an extra input on every frame. New: `devtools/simcap-rig-descriptor.mjs` and `SIMCAP_EXTRA=rig`. The descriptor holds:
  - each ring's clock, tilt, slide and radius;
  - the sensor's residual offset and gain;
  - hand size and the five finger lengths.

  It is drawn exactly as the generator draws them.
- **Calibration routine.** A new generator option, `SIMCAP_ROUTINE=18`, replaces each session's first 18 s with a guided routine; from 18 s the motion is the session's own, unchanged.
  - **The routine:** open, a fist, then each finger bent alone in turn (thumb → little), then open.
  - **Per person:** timing ±20 %, depth 0.6–0.9 flexion, and enslavement of the neighbours (a Zatsiorsky-like pattern × 0.5–1.5).
  - **Trained** on routine-prefixed versions of the same sessions.
- **First seconds of wear.** Error by time since the session started (KIN-MUS sessions are 60 s crops of continuous recordings).
- **Tests:**
  - **Natural motion.** KIN-MUS subjects 17–22, 78 sessions, paired bootstrap over 26 motions. The calibration model is scored from 19 s, against the others on the same frames (identical motion after 18 s).
  - **Matched movements.** The review's test on 48 rigs: hold against one finger ±0.30, or all five. Response is the predicted change over the true change. Run with no history, or after the routine.

## Results

### 1. Natural motion: an exact rig is worth about −0.009; a calibration routine recovers none of it

Median flexion error, KIN-MUS test (subjects 17–22, 78 sessions). Differences are paired against the blind model of the same polarity.

| Rung | default `++−+−`, all frames | from 19 s | aligned `+++++`, all frames | from 19 s |
|---|---|---|---|---|
| nothing (blind) | .0773 | .0736 | .0659 | .0634 |
| exact rig | .0695 (−.0083 [−.0118, −.0049]) | .0685 (−.0050 [−.0087, −.0015]) | .0563 (−.0092 [−.0131, −.0054]) | .0562 (−.0074 [−.0116, −.0032]) |
| 18 s calibration routine, then the same motion | — | .0791 (+.0065 [+.0031, +.0098]) | — | .0657 (+.0025 [−.0005, +.0058]) |

- **Tip p90:**
  - default: 28.1 mm blind → 27.1 mm with the exact rig;
  - aligned: 23.2 → 23.0 mm.
- **Per-finger R²:**
  - default exact rig [.74 .62 .79 .80 .88] against blind [.68 .60 .75 .77 .81];
  - aligned exact rig [.73 .68 .84 .93 .94] against [.68 .67 .84 .89 .91].
- **Polarity and rig together.** Aligned polarity plus an exact rig is the best single-sensor result so far: .056, against .077 for the current design.

- **By time since wear began (default).** The blind model is worse early: +0.031 [+0.010, +0.056] in the first 5 s and +0.016 in 10–20 s, against 30–60 s. It reaches its steady error by about 20 s.
- **The exact rig removes exactly that warm-up:**

| Seconds of wear | blind | exact rig | difference |
|---|---|---|---|
| 1–10 | .089 | .073 | −.021 [−.037, −.010] |
| 10–20 | .084 | .070 | −.019 [−.035, −.006] |
| 20–30 | .073 | .064 | −.009 [−.016, −.002] |
| 30–60 | .074 | .070 | −.003 [−.008, +.001] |

  So a blind model learns the rig from ordinary motion within about 30 s.
- **The calibration routine does not help afterwards.** From 19 s the routine-trained model is worse than the blind one: +0.0065 [+0.0031, +0.0098]. It predicts the routine itself almost perfectly (.021), but that is a memorised script. Part of the loss may be that it trained on 30 % fewer natural frames.

- **Aligned polarity, by time since wear began.** The blind aligned model settles sooner: +0.019 in the first 5 s, and within noise after 10 s.
  - The exact rig gives −0.020 [−0.028, −0.013] in the first 10 s.
  - Unlike the default polarity, it keeps a gain after 30 s: −0.009 [−0.014, −0.004].
  - With aligned rings, the field carries rig information that ordinary motion does not fully teach in a minute.
- **The routine does not help with aligned rings either:** +0.0025 [−0.0005, +0.0058] after it.

### 2. Attribution: knowing the rig does not undo the ring reversal

Response to an isolated move (1 = faithful; 95 % rig-bootstrap interval for the ring), and how often the moved finger was the largest response:

| Model, history | thumb | index | middle | ring | little | all five | ring identified |
|---|---|---|---|---|---|---|---|
| **default**, blind, none | .67 | .54 | .11 | −.19 [−.22, −.15] | .69 | .63 | 2 % |
| default, exact rig, none | .62 | .39 | .13 | −.21 [−.24, −.18] | .90 | .67 | 10 % |
| default, blind, after routine | .59 | .55 | .21 | −.07 [−.20, +.03] | .72 | .51 | 2 % |
| default, routine-trained, none | .45 | .25 | .09 | −.15 [−.17, −.12] | .66 | .58 | 2 % |
| default, routine-trained, after routine | .41 | .21 | .14 | −.23 [−.30, −.21] | .84 | .63 | 2 % |
| **aligned**, blind, none | .55 | .29 | .17 | +.30 [+.27, +.37] | .56 | .64 | 88 % |
| aligned, exact rig, none | .65 | .28 | .24 | +.31 [+.25, +.39] | .65 | .75 | 56 % |
| aligned, blind, after routine | .54 | .43 | .21 | +.33 [+.30, +.42] | .67 | .73 | 90 % |
| aligned, routine-trained, none | .47 | .14 | .17 | +.30 [+.24, +.36] | .58 | .79 | 85 % |
| aligned, routine-trained, after routine | .44 | .15 | .18 | +.33 [+.29, +.37] | .64 | .74 | 81 % |

- **Default polarity.**
  - Every rung reverses an isolated ring move.
  - The exact rig makes the little finger faithful (0.69 → 0.90), but not the ring.
  - This is what the ideal observer predicted: with the true rig and the real-motion coupling prior, it also reverses the ring (−0.38).
  - The ring's field change is small and, under the real-motion prior, better explained as its neighbours moving. Knowing exactly where the ring sits does not change that.

- **Aligned polarity.**
  - The ring is faithful in direction on every rung (+.30 to +.33). Polarity, not rig knowledge, decides it.
  - The exact rig improves the whole-hand response (.64 → .75) and identifies the middle finger in 96 % of rigs. It leaves the index weak (.28).
  - The ideal observer says a known rig should lift the isolated index to .63. The learned model does not find that, so this is the one place where a better estimator, not more information, is the gap.
  - The routine-trained models are weaker on the index (.14–.15), likely from fewer natural-motion frames in training.

## What it means
- **The rung that matters is polarity.**
  - Across every way of knowing the rig, the current polarity reverses an isolated ring move and the aligned one does not.
  - On natural motion, aligning the rings (−.012) is worth more than knowing the rig exactly (−.008), and the two add (−.021 together).
- **For the default polarity, rig knowledge is a warm-up, not a ceiling.**
  - A rig-blind model learns what an exact rig would tell it within about 30 s of ordinary wear. Nothing is left to gain after that (−.003, not significant).
  - A factory fitting or calibration step would only shorten that first half-minute.
- **For aligned rings, rig knowledge keeps paying** (−.009 after 30 s). A per-person fit is worth pursuing there, but not through a generic guided routine.
- **The generic routine is not the way to get rig knowledge.**
  - After it, accuracy is no better (aligned) or slightly worse (default), and attribution is unchanged.
  - Ordinary motion carries as much rig information as an 18 s routine.
  - A practical fit would have to be designed for the information it lacks: for example, a short estimate of ring placement fed to the model as the exact-rig input, measured against the exact-rig upper bound here.

## What changed
- **Generator** (`devtools/simcap-layoutbench-gen.mjs`): `SIMCAP_ROUTINE=<s>` adds a guided calibration routine; default output unchanged (checked byte for byte).
- **Trainer** (`devtools/simcap-seqbench-train.py`): `SIMCAP_EXTRA=rig` reads a static rig descriptor.
- **New:** `devtools/simcap-rig-descriptor.mjs`.
- **Nothing live changed.**

## Limits
- **One seed per model.** Simulated sensor; unworn; dorsal rings only.
- **One routine design** (18 s). A routine aimed at the ring–neighbour ambiguity might do better than this generic one.
- **Exact rig is an upper bound** that no practical fitting reaches.
- **Confounded routine comparison.** The routine models saw 30 % fewer natural-motion frames, which may explain their small loss after the routine.

## Next
1. **Aligned polarity stays the bench candidate.** It still needs:
   - a second seed;
   - strap wear (now also on the [anatomic wear](/simcap/a/2026-12-18-strap-fem.md));
   - the activity hold-out;
   - mapping the physical ring markings to model polarity;
   - field headroom.
2. **A rig-fit model for aligned rings:** estimate the descriptor from the first minute of wear, then feed it as the exact-rig input. Its target is −.009, the exact-rig bound.
3. **The aligned index gap.** The known-rig ideal observer reaches .63 where the learned model reaches .28. Try a larger model, or train with isolated index moves.
