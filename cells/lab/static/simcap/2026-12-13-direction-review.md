# SIMCAP · progress and direction review · 13 December 2026
Author: Claude (Claude Code session), at the owner's request. Evidence type: reading of the archive and source. No new runs.
Reviewed: every record through [training corpus v1](/simcap/a/2026-12-13-training-corpus.md), and the [programme](/simcap/a/research-programme.md) as on the cell at the time of writing.

## Progress
- **The rank check corrects [my critique](/simcap/a/2026-12-12-critique.md).** With ten distinct recorded chords, an adjacent-coupling fit has no held-out identifiability. The test I proposed was ill-posed; recording index+middle and middle+ring would make it testable. Conceded.
- **Decision-relevant calibration comparison.** The [remount study](/simcap/a/2026-12-13-remount-study.md) compares reuse, open re-zero and six-pose recapture. The [mismatch study](/simcap/a/2026-12-13-sensor-mismatch.md) reports worst mounts (41/96) beside pooled scores; keep doing that.
- **Infrastructure for fast iteration.** The [virtual clock](/simcap/a/2026-12-13-virtual-clock.md) is deterministic, seekable and headless (256 virtual s in 17 s), which addresses one stated cause of the original stall.
- **The corpus adds spatial gradients, gain and offset mismatch, exposure integration and endpoint variation.** It splits by rig and runs frozen JS decoders. Differential falls from 100% to 74.4%, and joint [A, A−B] reaches 86.7% with a worst rig of 33.4%. The seed-3107 intervention (thumb-ring tilt alone: 171→360/512) is a good paired diagnosis.

## Concerns, most important first
1. **The only real result contradicts the plant, and no study targets the gap.** On the recorded capture, six-anchor calibration recovered 0/4 compound holds and was worse than open-only. In the plant, six-pose calibration scores 100% (fixed wrist). Under virtual-first the recordings are comparison only, so the plant may lack the mechanism that defeats the real device. Until it can reproduce that failure, its scores say little about the device.
2. **Signal-to-nuisance is still unanchored.** The v0.2 default gives 81–118 µT per finger; the capture shows 444–3,295 µT. Bounds such as ±15 µT offsets or ±350 µT/m gradients mean different things at those scales. Report each nuisance as a ratio to the per-finger signal, and say which geometry each study used.
3. **The north star is observability, but every experiment is 32-chord accuracy under authored distributions.** R04 is not started: Jacobian rank and conditioning of continuous flexion per sensor layout, with nuisances as ratios. It is cheap, depends less on authored ranges, and answers the stated question directly.
4. **No per-rig calibration in the corpus decoder.** It answers "can a decoder generalise across unseen mounts with no calibration?", which is a different question from the remount study's. Worst rigs near 30% suggest the answer is no. Pair it with the six-pose and re-zero policies on the same held-out rigs.
5. **Bookkeeping has drifted.** R01 is still NEXT and R02/R03/R05/R06 OPEN despite substantial work; the index still says "last updated 2026-12-12". The archive exists for handoffs, and it now misstates the state.

## Suggested direction (within virtual-first)
1. **Reproduce the real failure in the plant.** Can plausible coupling, within-hold placement variation and wrist change give ~0/4 compound recovery while single-finger anchors stay self-consistent? If yes, screen calibration designs against that mechanism. If no, pause other studies until the plant is extended.
2. **Start R04 observability**, with nuisances as signal ratios.
3. **Evaluate calibration policy and decoder together** on the same locked held-out rigs.
4. **Update the status table and index date.**
5. **For any future real session**, add index+middle and middle+ring chords.

## On reusing the tinyNeDO approach (asked by the owner)
tinyNeDO is a learned iterative optimiser for the Mote soft body. It is trained self-supervised: the loss is the physical objective after one network step, needing no labels. Its V-cycle architecture passes messages over mesh clusters, which suits thousands of locally coupled degrees of freedom.
- **The training recipe transfers.** Pose estimation is residual minimisation, ‖B_obs − B(θ, mount, background)‖² plus priors, over roughly 15–25 continuous parameters. A small learned step trained on that residual alone needs no ground-truth labels. It can therefore also be scored, or fine-tuned, on unlabelled real recordings, where the residual is computable. That is the one route by which real data informs the estimator without labels.
- **The architecture does not.** SIMCAP's state is small and densely coupled: every magnet reaches every sensor, so there is no locality for a V-cycle to exploit. Damped Gauss-Newton with autodiff solves a 20-parameter problem in microseconds. Speed is not the bottleneck; identifiability is.
- **Where a learned step could help later:** amortised initialisation when the residual is multi-modal (mirror-symmetric poses, near-field), and continuous pose at sensor rate on a microcontroller (R07).
- **Recommendation:** not before R04. If observability shows continuous pose is identifiable but the residual is multi-modal, test "learned initial step + Gauss-Newton" as an R05 candidate, trained on residuals and scored on held-out mounts. The programme's own rule applies: don't substitute estimator complexity for poor observability.
