# Five fingers from one sensor over time: what motion priors buy

16 December 2026 · @c15r/lab · Claude (Claude Code session), at the owner's direction. Executed in simulation. No real captures were used, and physics.mjs is not modified.

The owner asked whether five fingers can be inferred from one palm magnetometer once the IMU and the history of readings are used, not only one sample. The [one-sensor note](/simcap/a/2026-12-13-single-sensor.md) says one sample cannot fix them. This tests what estimators with explicit motion priors recover.

Source:
- `client/simcap/single5.mjs`: the five-finger trackers.
- `devtools/simcap-five-track.mjs`: the study.
- `devtools/simcap-single5.test.mjs`: the unit test.

Raw results: [JSON](/simcap/a/2026-12-16-five-finger-tracking.json), with seeds, configs, every condition, the null-path rows and the noise sensitivity.

## Decision
- **Priors can recover five fingers, but only under narrow conditions.**
  - In the ideal case, five-finger error falls about 5× in median and 3.5× at p90 against the three-coordinate filter. The ideal case is: fingers move one at a time, the rig is known, there is no variation within each finger, and the wearer returns to an open hand that the tracker is told about.
- **The gain fades fast as conditions get realistic.**
  - **Within-finger variation:** with realistic MCP–PIP and abduction variation the gain halves.
  - **No anchors:** without open-hand anchors there is no gain.
  - **Coupled hands:** on natural or real (KIN-MUS) hands the five-finger trackers are worse than three coordinates. Their extra freedom turns within-finger variation into false finger moves.
- **Keep three coordinates as the single-sensor estimator for general use.**
  - Treat "one finger at a time with cued resets" as a possible interaction mode, not a general pose tracker.
- **Every five-finger tracker is overconfident.**
  - Its 2σ bands cover 33–90% of errors, against 95% expected.
  - On the null path its ring uncertainty is 3–6× smaller than the actual error.
  - Any product use needs multi-hypothesis tracking or abstention first.

## Why time cannot remove the ambiguity, and what priors do
- **What one reading fixes:** it fixes three numbers, so each reading leaves a 2-D set of five-finger poses that fit it.
- **What the IMU adds:** the finger field is fixed in the hand's frame, so wrist motion neither excites nor reveals it. The IMU removes Earth's field and heading, nothing more.
- **What time adds:** a hand moving within that set produces the same readings throughout. The [ring-slip review](/simcap/a/2026-12-13-ring-slip-review.md) built such paths. The null-path control below repeats it.
- **What priors do:** they choose a point within the set. Two worked out on paper:
  - **One finger at a time.** Each finger's effect on the reading is a direction in 3-D, so a move by one finger is identifiable when its direction differs from the others'. Across 300 random poses on the nominal dorsal rig, the smallest angle between any two fingers' directions was 26° median and 9.5° at the worst 10% of poses. Middle/ring and thumb/middle were the closest pairs. A 0.1-unit move by one finger is then about 5× the 0.5 µT noise at the median pose and about 2× at the worst 10%.
  - **Two fingers at once.** Two-finger moves cannot be identified from the reading's change alone: any four directions in 3-D can cancel.

## Trackers
All trackers run at 25 Hz and estimate the five finger flexions (0 open … 1 closed) and the IMU heading error from the magnetometer and IMU attitude.

| Name | What it assumes |
|---|---|
| prior | Constant: the mean flexion of the learned pose set (no sensor). The chance level. |
| b3 | The existing three-coordinate IEKF (`trackSingle`), with grasp copied to middle, ring and little. |
| rw5 | Five-finger EKF, isotropic random walk: continuity only, the smallest change that fits. |
| syn5 | Five-finger EKF whose motion and mean reversion follow the covariance of real finger flexion. Learned on the even-indexed half of the 4 000 KIN-MUS poses. |
| imm5 | Interacting multiple models: still, each single finger moving, synergy motion, free motion. |
| imm5a | imm5 plus a reading-only open-hand anchor: when the reading fits the open hand for 0.32 s, snap to it. |
| imm5c | imm5 plus a cued anchor: the wearer signals "open now", for example by a gesture. Simulated as a flag on the first settled open frame. |

## Conditions
**Hand behaviours.**

| Behaviour | Description |
|---|---|
| sparse1 | One finger moves to a new flexion at a time; the others hold exactly. |
| sparse2 | Two fingers at a time. |
| natural | Synergy plus spread, from `COUPLING.natural`. |
| real | Poses from the held-out odd-indexed half of KIN-MUS. |
| independent | All five at random. |

**Within-finger variation.**
- MCP–PIP disagreement σ 8° and abduction σ 5°, redrawn only for fingers that move.
- "Ideal" removes it.

**Other factors.**

| Factor | Settings |
|---|---|
| Open-hand returns | None, or about every 5 s. |
| Rig | Exact (mounts, sensor offset and gain known), or nominal (all unknown). |

**Fixed throughout.**
- Dorsal rings.
- Six fresh sessions (seeds 116001–116006) × 30 s each.
- Errors exclude the first second, rail samples and clearance under 6 mm.

## Results
Absolute finger error, pooled over all fingers and frames, as median / p90. "Spread" is the error of middle, ring and little about their own mean: the part three coordinates cannot express. Results with open-hand returns:

| Behaviour, rig | prior | b3 | syn5 | imm5 | imm5a | imm5c | spread b3 → imm5c |
|---|---|---|---|---|---|---|---|
| sparse1 ideal, exact | .354/.458 | .130/.686 | .112/.665 | .099/.699 | .024/.307 | **.023/.197** | .156 → .024 |
| sparse1, exact | .357/.454 | .124/.681 | .131/.731 | .143/.654 | .068/.334 | **.074/.361** | .158 → .051 |
| sparse1, nominal | .357/.463 | .143/.695 | .144/.712 | .206/.821 | .101/.539 | **.102/.532** | .158 → .086 |
| sparse2, exact | .335/.444 | .209/.713 | .217/.766 | .235/.732 | .140/.575 | .149/.583 | .165 → .124 |
| natural, exact | .274/.474 | **.147/.451** | .240/.662 | .251/.719 | .180/.612 | .191/.622 | .046 → .112 |
| real, exact | .219/.435 | **.120/.430** | .208/.643 | .251/.697 | .164/.554 | .163/.547 | .031 → .110 |
| independent, exact | .258/.448 | **.207**/.614 | .253/.717 | .308/.768 | .214/.701 | .209/.667 | .120 → .131 |

**Without open-hand returns, nothing clearly beats the 3-coordinate filter.**
- On sparse1 with realistic variation: b3 .207/.666, imm5 .232/.731, imm5c .239/.735.
- Ideal sparse1 is the one exception: imm5 .116/.534 against b3 .213/.683, spread .071 against .150.
- On real poses without returns, the constant prior (.161/.416) is close to b3 (.143/.455). Every five-finger tracker is worse (.24–.29 median).

**Identifying which finger moved.** This is imm5's most probable single-finger mode during true single-finger moves:

| Case | Correct |
|---|---|
| Ideal, returns, exact rig | 68% |
| Realistic variation, returns, exact rig | 58% |
| Nominal rig | 33–42% |

**Drift after a cued anchor.** Mean finger error by time since the open hand (sparse1, exact rig):

| Case | 0–2 s | 2–4 s | 4–8 s | 8 s and later |
|---|---|---|---|---|
| Ideal | .022 | .043 | .099 | — |
| Realistic variation | .051 | .103 | .175 | .25 |

Anchors have to come every few seconds to keep the gain.

**The reading-only anchor (imm5a) is often fooled.**
- It fired at a non-open pose in 37 of 64 events (sparse1, exact rig, returns), 69 of 93 in the ideal case, and every time without returns. These are poses whose reading matches the open hand's.
- Even so, it helps on balance when returns exist.
- A cue from the wearer is the reliable form.

**Null-path control** (6 rigs, exact, synergy hand, identical noise draws):
- **Branches:** branch A holds a pose; branch B moves the ring finger 0.35 while the others keep the reading fixed.
- **Readings:** they differ by at most 0.14 µT, from quantisation. The constructed path's own residual is under 6×10⁻⁷ µT.
- **Estimates:** imm5's two outputs differ by at most 0.0007, so it cannot tell the branches apart, as expected.
- **Uncertainty:** branch B's final ring errors were 0.37–0.75. The reported ring σ was only 0.075–0.138.

**Noise sensitivity.** Raising the assumed model noise from 5 to 15 µT (sparse1, 3 sessions × 20 s) did not change the picture. It made the reading-only anchor fire falsely far more often.

## Interpretation
- **The owner's challenge is right in principle.** History plus priors does recover finger detail a single reading cannot.
  - In the ideal case, the spread of middle, ring and little that three coordinates cannot express falls from 0.156 to 0.024.
  - The IMU contributes only indirectly, by removing heading and Earth's field.
- **In the current model the information is not there for general hands.** The gain comes from the prior, so it lasts only as long as the hand obeys the prior.
  - Realistic within-finger variation shifts the reading about as much as a small move by another finger. The tracker cannot tell these apart, so its estimates drift between anchors.
  - Coupled hands are better served by a model that cannot express the departures at all.
- **Product reading.** A single sensor plus a deliberate interaction grammar could give five-finger control in a narrow mode: one finger at a time, a reset gesture, short sequences. That is closer to the chord and gesture decoders than to free pose tracking.

## Limits
- One hand geometry, dorsal rings only, six sessions per condition. Differences under about 0.02 are within run-to-run noise.
- **Ring layout:** five dorsal proximal discs only. The [hybrid layout](/simcap/a/2026-12-15-seat-tracking.md) and the [distal ring annulus](/simcap/a/2026-12-15-hybrid-distal-screen.md), both studied on 15 December, change each finger's field direction. That could widen the angles between fingers that single-finger attribution depends on; it is untested here.
- **Single-finger moves are authored, not measured.** Real sparse motion carries tendon coupling (ring with middle and little), which would hurt the single-finger modes further.
- **The cue is simulated as perfect.**
- **Tracker tuning:** mode noise and the stay probability (0.9) were set by hand and not tuned; no learned sequence prior; IEKF with 2 iterations.
- The natural, real and independent runs used the earlier code form of within-finger variation. For those behaviours it gives the same distribution (see the JSON caveat).

## Next
1. **Hybrid estimator:** three coordinates by default, with a five-finger departure accepted only under a model-selection penalty. This tests whether the sparse gain can be had without hurting coupled hands.
2. **Fix the overconfidence:** a multi-hypothesis or particle version that keeps both branches of the ambiguous set and abstains. Score it on the null-path control.
3. **Real motion:** learned sequence priors from real finger-motion data, including tendon coupling, in place of authored single-finger moves.
4. **Hardware comparison:** repeat the angle analysis and the imm5 runs on the hybrid ++--- and distal-annulus layouts, and compare priors against a second observation site, which separated the matched-path pairs by 5–11 µT.

Deployment status is recorded separately in the research index.
