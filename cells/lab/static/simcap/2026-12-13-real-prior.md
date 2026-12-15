# Training on real poses · 13 December 2026
Author: Claude (Claude Code session), continuing [real hands](/simcap/a/2026-12-13-hand-data.md) at the owner's "proceed". Evidence type: executed synthetic with real joint angles. physics.mjs is not modified. [Results](/simcap/a/2026-12-13-real-prior.json).

The hand-data note found that a nearest-neighbour model trained on other people's real poses beats one trained on the authored hand. This note carries that into the full pipeline: sessions with motion, the IMU and the deployable models. It also adds the second dataset.

## Ninapro DB9: the fingertip joint

Ninapro DB9 (CC BY 4.0) records calibrated CyberGlove angles, including DIP. I fitted 8 subjects (`devtools/simcap-ninapro-fit.py`; `ninaproDB9` in the results):
- **Index DIP against PIP:** median slope 0.49 (range 0.10–0.83), R² 0.50, residual 12.5°. This agrees with the Roda-Sales free-motion slope of 0.52.
- **Middle, ring and little DIP:** unusable. They are uncorrelated with PIP or have the wrong sign (R² ≤ 0.07). That is a sensor problem in the glove, not anatomy.
- **Thumb CMC flexion:** each person's median sits somewhere between −1° and 42°. Glove thumb angles carry per-person offsets larger than their range, so neither dataset calibrates the thumb.

The real-pose prior therefore uses the Roda-Sales slopes for DIP, with 8° of residual noise.

## The real-pose prior in the simulator

- **`real` coupling** (single.mjs): session targets are drawn from 4 000 KIN-MUS poses of subjects 1–16 (`devtools/data/hand-prior-kinmus.json`, made by `devtools/simcap-kinmus-prior.py`). The usual motion model moves between them: eased transitions with random holds. The prior provides poses, not their timing.
- **v3 ranges:** the poses are clamped to the v3 ranges recommended in the hand-data note, including MCP to −25° and spread to ±20°.
- **Dev tools only:** the prior lives in devtools rather than on the page. The lab cell is at its deploy size limit, and the 220 KB file pushed a deploy over it. The page keeps the `measured` option.
- **Held-out test prior:** the test sessions use the same mapping on subjects 17–22 (`simcap-kinmus-prior.py … test`).

## Held-out people, full pipeline

I generated 300 dorsal sessions (30 s, 50 Hz) with targets from the training people. I also generated 60 test sessions with targets from the **six held-out people**, on the same seeds as the earlier 300-session v2 corpus. The test sessions therefore share its rigs, ring mounts, sensor offsets, IMU biases and motions. Only the poses differ.

Each model family was trained twice: on the existing synthetic corpus (tight, natural and independent hands), and on the real-pose corpus. Both were tested on the held-out-people sessions. The filter was run on the same sessions.

| Estimator | Trained on synthetic hands | Trained on real poses |
|---|---|---|
| window (raw IMU + magnetometer, 0.9 s) | .171 / .425 | .133 / .342 |
| hybrid (window + physics filter) | .167 / .422 | .124 / .339 |
| context (hybrid + five reference poses) | .170 / .435 | **.115 / .328** |
| filter, rig exact (not deployable) | .179 / .553 | |
| filter, nominal rig | .232 / .608 | |

All values are coordinate error, median / p90.

Per coordinate (thumb, index, grasp), the context model moves from .226 / .182 / .123 to .158 / .115 / .090.

### Reading

- **Training on real poses cuts the deployable error by a third on people the model never saw:** .170 → .115 median, .435 → .328 p90.
  - The best deployable model now beats the filter even with the rig known exactly (.179).
  - It is half the error of the filter with a nominal rig.
- **No gap from new people.** The real-pose models score the same on held-out people as on validation sessions from the training people (.118 against .115). People's hands differ less than the authored hands differ from people.
- **All three coordinates improve.** The thumb improves most, as in the hand-data note. The thumb prior is the least trustworthy part: its glove angles are rescaled, and DB9 shows they are uncalibrated.
- **The physics filter does not benefit,** because it has no pose prior. Measured coupling and real targets leave it at 0.14–0.18 median with the rig known (4-session filter study, `filterStudy_measured_real`). The gain is all in learned models, which absorb the prior from their training data.
- **Caveat on the 4-session study:** the learned reference there scores 0.03 with the rig known. That is optimistic, because its training and test poses come from the same 4 000-pose pool. The held-out-people table above is the honest figure.

## What changes

- **Default training corpus:** real-pose targets should be the default for training data, with the synthetic couplings kept as coverage and stress tests. A model trained only on real poses has never seen an unusual hand. Mixing in some uniform synthetic sessions is the safer default, and is untested.
- **What limits a deployable model now:** with the prior in place, the remaining error is per-session rig variation (see rings and models) and the thumb.

## Next

- **Mixed corpus:** real-pose plus uniform synthetic sessions, scored on both held-out people and the stress couplings, to check that the gain does not cost robustness.
- **Real timing:** use contiguous KIN-MUS segments as motion, replacing eased transitions between random targets.
- **Thumb calibration:** a dataset with calibrated thumb angles, or measurement on the wearer.
