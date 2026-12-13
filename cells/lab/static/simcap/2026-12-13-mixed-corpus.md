# Real, synthetic or mixed training · 13 December 2026
Author: Claude (Claude Code session), continuing [training on real poses](/simcap/a/2026-12-13-real-prior.md) at the owner's "proceed". Evidence type: executed synthetic with real joint angles. physics.mjs is not modified. [Results](/simcap/a/2026-12-13-mixed-corpus.json).

Training on real poses cut the deployable error on new people by a third. The open question was what it costs on hands unlike the training people. To test that, the context model (the best deployable estimator) was trained three ways, each on 240 dorsal sessions of 30 s:
- **synthetic:** tight, natural and independent hands;
- **real:** targets from KIN-MUS subjects 1–16;
- **mixed:** half real and half synthetic.

All three were scored on one test set:
- 60 sessions of the **six held-out people**;
- 60 **synthetic stress** sessions: tight, natural and independent hands. These are hands that leave the three coordinates on purpose, and independent hands are not a realistic population.

Every test session has a rig, mounts and an IMU unseen in training.

| Trained on | Held-out people | tight | natural | independent |
|---|---|---|---|---|
| synthetic | .158 / .410 | **.150** / **.352** | **.160** / **.397** | **.181** / **.453** |
| real | **.118** / **.319** | .156 / .419 | .168 / .444 | .212 / .515 |
| mixed (½ + ½) | .135 / .360 | .153 / .367 | .164 / .409 | .190 / .475 |

All values are coordinate error, median / p90. The synthetic-trained model scored .170 on held-out people in the previous run and .158 here, on the same training data: retraining moves results by about ±0.01.

## Reading

- **Real poses trade robustness for accuracy on people.**
  - On people they are best by 25% (.118 against .158).
  - On the stress hands, medians rise by .006–.031 and p90s by .05–.07.
  - On independent hands, the most unlike real ones, the median goes from .181 to .212.
- **Mixed keeps most of both.** It recovers 58% of the real-pose gain on people (.135), and costs only .003–.009 in median (.012–.022 in p90) on the stress hands.
- **The p90 tells the robustness story.** A model that has seen only real hands produces larger errors on unusual ones, rather than slightly worse typical ones.

## Recommendation

- **Default to a mixed corpus** for deployable models, weighted toward real poses.
- Half and half is tested here. A real-majority mix, such as 75/25, probably sits closer to the real-only accuracy, but that is untested.
- Keep the synthetic stress sessions in every test set, so a gain on people never hides a loss of coverage.

The owner may weigh this differently: if real people are the only target, real-only is the better score. The stress hands are authored, and the independent hand in particular does not occur.

## Next

- **Mix ratio:** 75/25 and 90/10, with the same test set.
- **Real timing:** contiguous KIN-MUS segments as motion. Every corpus here still moves between targets with eased transitions.
- **Per-session rig variation:** with the pose prior in place, this is the remaining limit (rings and models).
