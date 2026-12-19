# Owner decisions, corrections from the independent-finger review, and the estimator's dependence on motion context

18 December 2026 · @c15r/lab · Claude (Claude Code session), at the owner's direction. Simulated sensor; KIN-MUS UJI motion. Raw results: [2026-12-18-review-corrections.json](/simcap/a/2026-12-18-review-corrections.json). This note responds to the [independent-finger study](/simcap/a/2026-12-18-independent-fingers-r2.md). It corrects earlier notes, which remain unchanged as records.

## Owner decisions (18 December)
- **Final hardware is one sensor package.** Experiments may use more sensors as controls.
- **The goal is five-finger pose accuracy.**

These replace the open "product goal" item in the [status note](/simcap/a/2026-12-17-status.md).

What the goal implies, given what is known:
- A single 3-axis magnetometer gives three numbers at each instant, for five fingers. At any moment some combinations of finger movement leave its reading unchanged.
- So five-finger accuracy from one sensor has to come from somewhere else: from what the estimator expects about motion (its prior), and from time. The field's sensitivity changes as the hand moves, so an error that is invisible in one pose can show up later in another.
- The question is therefore not "can it separate five fingers instantly?" (it cannot). It is "how close can a prior plus history get, on the motions that matter?"

## Corrections accepted
Each item below was checked against the code before being accepted.

| # | Claim in the review | Verdict | What changes |
|---|---|---|---|
| 1 | The palm sensor is on the palm side, not on the back of the hand | **Correct.** The sensor sits 10 mm palmar of the bones (+z palmar); the rings are on the back of the fingers. The stage draws the package at that palmar site. | The [status note](/simcap/a/2026-12-17-status.md) is wrong to say "on the back of the hand". The sensor is palm-side and the rings are dorsal. |
| 2 | The KIN-MUS mapping uses whole-database statistics | **Correct.** The thumb percentiles and abduction medians included the test subjects (17–22) and held-out activities. | Refitting on subjects 1–14 moves the test subjects' thumb joints by 1.6–2.2° on average (p90 up to 3.2°), about 4–8 % of their range. Finger joints are unchanged (abduction p99 ≤ 0.3°). This is a small systematic offset in the thumb targets, not leaked motion. The converter now takes `SIMCAP_KM_REF_SUBJECTS=1-14`; new studies use it. The published numbers keep the old mapping. |
| 3 | The scripted training can see KIN-MUS poses | **Correct.** One in four random-family scripted sessions draws static targets from the 13 December KIN-MUS pose bank (subjects 1–16, all activities). | The activity hold-out excluded held-out activity sequences, but not every static pose from them. Size of the effect: unknown, probably small. A clean rerun is needed before the hold-out figure is quoted as exact. |
| 4 | The event rate divides pairs by two | **Correct.** Index and little have one neighbour each, so events were undercounted. Fixed in the converter. | Real motion: 628 → **814** events/h (unseen subjects: 519 → 676). Scripted v1: 2 258 → **2 996** events/h. The ratio (about 0.27) and the shares of held, small and large moves are unchanged. |
| 5 | The strap gain is confounded | **Correct.** The wear model also had 600 more training sessions (scripted, strap) and a strap validation set. | The −.013 strap gain is a training-recipe result. It is not yet attributable to slip exposure. |
| 6 | The .095 unseen-activity figure is not the live model's | **Correct.** It belongs to the activity-held-out model, unworn. | The live model on unseen activities with the strap is untested. |
| 7 | The demo shows neither real motion nor the strap | **Correct.** The One sensor view plays scripted sessions with the package fixed. | Recorded as a gap. A real-motion and strap mode is proposed below. |
| 8 | The fade uses flexion σ, but the drawn skeleton uses the joint head | **Correct.** | The fade says nothing about the skeleton itself. Thresholds should be fitted on validation data, against tip error, on unseen activities. |
| 9 | The last finger joint moves no magnet | **Correct** by construction: the rings sit upstream of the DIP. | Last-joint angles are predicted from coupling alone. Score them separately from the measured joints. |

## The estimator's attribution depends on recent motion
The review found that when the ring finger alone moved, the live model moved its ring estimate the wrong way (−0.12). A second test, which changed five factors at once, gave −0.03.
- **First suspicion: too little history.** The test sessions were 5 s long, and the model was trained on 60 s sessions.
- **Method.** I re-ran the review's archived test, which reproduced exactly, on the same 48 rigs and seeds. The only change was 10 or 30 s of earlier motion before the hold.
- **Two kinds of earlier motion:**
  - whole-hand gestures (the scripted "structured" family);
  - one or two fingers at a time (the "sparse" family).
- **Measure.** Response is the predicted change divided by the true change, against the matched hold, as in the review. Brackets are 95 % rig-bootstrap intervals of the median.

| Earlier motion | Thumb | Index | Middle | Ring | Little | All five together (mean gain) | Moving finger responds most: middle, ring |
|---|---|---|---|---|---|---|---|
| none (the review's test) | .63 | .60 | .11 [.09, .13] | **−.12** [−.17, −.09] | .67 | .73 | 52 %, 0 % |
| 10 s whole-hand gestures | .43 | .51 | .09 | −.05 [−.12, −.02] | .61 | .79 | 56 %, 2 % |
| 30 s whole-hand gestures | .54 | .36 | .05 | −.05 [−.09, −.03] | .55 | .70 | 42 %, 6 % |
| 30 s single-finger moves | .66 | .57 | .20 [.16, .25] | **+.28** [.23, .35] | .52 | **.23** | 71 %, 75 % |

- **More history alone does not help.** It is not the explanation.
- **The kind of history flips the attribution.**
  - After whole-hand gestures, an isolated ring move is read as part of a grasp, and its sign is wrong.
  - After single-finger moves, the same field change is read as one finger: the ring is the largest responder in 75 % of rigs. Then the all-five movement is badly under-read (.23 against .73).
- **Interpretation.** The model has learned from the recent past which kind of motion to expect. It uses that to choose between explanations that the three field numbers do not separate. The review's leading hypothesis was that the ring and little signatures oppose each other (cosine −0.82). That may contribute, but it does not explain why the same move flips with context.
- **What this means for the goal.** The single-sensor estimator is already making a prior trade-off: individual fingers against coordinated grasps. Five-finger accuracy depends on getting that trade-off right for real motion, and on time revealing what an instant cannot.

**Limits:**
- 48 rigs per condition; one intervention size (±0.30); one model.
- The earlier motion is scripted, not real.
- Isolated ring movement is anatomically unusual: KIN-MUS ring and little velocities correlate .91. Near-isolated moves with realistic co-movement have not been tested.

## Next (in progress unless marked)
1. **Two-sensor control (experiment only).** The same training data rendered with a second magnetometer 20 mm and 40 mm toward the wrist on the package. Models are trained with and without it, then scored on real motion and on the matched-movement test. It measures how much of the attribution failure is the information limit of one sensor.
2. **Ideal-observer reference.** For the matched-movement test, what a Bayesian observer with the true rig would report under (a) independent fingers and (b) the KIN-MUS coupling. This gives the ceiling a single sensor allows, instead of scoring against 1.0.
3. **Two standing scorecards:**
   - natural motion on unseen people and activities;
   - matched movements: sign, off-target response, held drift and uncertainty, including near-isolated moves with realistic co-movement.
4. **PROPOSED.** Single-sensor levers:
   - finger-magnet layout and polarity, retrained per layout;
   - history designs that let later poses reveal earlier ambiguity;
   - a real-motion and strap mode in the One sensor view.
