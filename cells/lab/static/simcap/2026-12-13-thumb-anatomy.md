# The thumb, corrected · 13 December 2026
Author: Claude (Claude Code session), at the owner's request. Evidence type: executed synthetic. Follows [rings and models](/simcap/a/2026-12-13-rings-and-models.md). physics.mjs is not modified.

The owner noticed from Sol's [anatomical render](/simcap/a/2026-12-13-anatomical-render.md) that the thumb looked wrong. The fault was in the kinematics, not the drawing, so it affected every magnetic result as well as the picture.

Source:
- `client/simcap/pose.mjs`: `ANATOMY`, `THUMB`, the v2 thumb and its contact.
- `client/simcap/hand-render.mjs`: draws a four-point thumb and puts the ring on the segment `handPose` names.

Raw results: [v2 runs](/simcap/a/2026-12-13-thumb-anatomy.json).

![Old and corrected thumb at four poses](/simcap/a/2026-12-13-thumb-anatomy.jpg)

## What was wrong
The plant's thumb (physics.mjs, copied into pose.mjs) had three faults:
1. **No metacarpal.** Two segments started on the knuckle line, in the plane of the palm, so the thumb behaved like a sixth finger set at 55°.
2. **It flexed like a finger.** Its joints bent palmward about the finger flexion axis, so closing it pushed the tip straight into the palm, not across it.
3. **Opposition was a sideways swing.** `thumb.opp` turned the thumb in the palm plane. Real opposition lifts the thumb out of the palm and turns its pad to face the fingers.

## The v2 thumb
- **Metacarpal.** 44 mm from a CMC joint at the radial base of the palm. At rest it points 40° radial of the fingers.
- **`thumb.cmc`:** swings the metacarpal across the palm and flexes the MCP with it.
- **`thumb.opp`:** palmar abduction (the metacarpal leaves the palm plane) and pronation (the pad turns toward the fingers).
- **`thumb.ip`:** flexes the IP joint. The phalanges flex about the turned axis, so a closing thumb curls across the palm toward the ring and little fingers.
- **Ring:** on the proximal phalanx, the segment a ring is actually worn on.
- **Contact.** Where the commanded pose would pass through the other fingers or the palm, the thumb is pushed out along a short path: back toward the radial side, slightly lifted and with flexion relaxed. It moves in four fixed steps, each proportional to the remaining overlap, so it always varies continuously with the pose. A thumb commanded deep into a full fist can be left up to about 4 mm inside the fingers.
- **Why so simple.** Two smarter rules were tried and dropped. "Least lift that clears" and "stop at the first touch on the way in" both snap. When the sampled pose commands the thumb through the index and the index then moves away, the thumb jumped up to 35 mm in one 20 ms frame. Real thumbs can snap like that, but it wrecks a filter and is rare in real use. A new test (`simcap-pose.test.mjs`) fails if the thumb ring moves more than 6 mm in one frame of a moving session. The largest step now is 4.4 mm.

Joint names and the synergy mapping are unchanged. `anatomy:'legacy'` on the rig gives the old thumb, and `devtools/simcap-pose.test.mjs` still checks that it equals physics.mjs exactly.

Proportions are from textbook anatomy, not measured on the wearer. The fist is the plant's loose synergy fist, so the thumb rests against the radial side of the index rather than wrapping its middle phalanges.

**Cost.** `handPose` takes about 100 µs instead of 20 µs, because of the contact steps. That is fine for the live filter, but the studies run several times slower.

## What it does to the field
Median size of the field change at the palm sensor per unit of each coordinate, over uniform poses:

| Anatomy | Rings | Thumb | Index | Grasp |
|---|---|---:|---:|---:|
| legacy | dorsal | 108 µT | 67 µT | 206 µT |
| v2 | dorsal | 80 µT | 76 µT | 201 µT |
| legacy | palmar | 168 µT | 159 µT | 513 µT |
| v2 | palmar | 143 µT | 175 µT | 485 µT |

**The thumb is somewhat harder to see** (15–26% less signal per unit).
- Its ring sits on a different segment, at a different distance and angle from the sensor.
- In 60% of uniform poses the thumb is resting on the fingers. There, commanding more thumb flexion moves it less: 58 µT per unit in contact against 92 µT free (dorsal).

That is physical, not a modelling artefact. A blocked thumb does not move, and no sensor can report flexion that does not happen. It does mean the thumb coordinate is partly undefined in contact. Scoring should eventually use the achieved thumb pose rather than the commanded one.

**The three coordinates are less separable.** The weakest direction of the three-coordinate map (the smallest singular value of its Jacobian) fell from 36 to 20 µT per unit for one dorsal magnet. The thumb and index rings now move through overlapping regions of the sensor's view, and a resting thumb moves with the index. A one-sensor estimator therefore meets more poses that read nearly alike.

## Single-sensor study, rerun
`simcap-single.mjs`, 4 sessions × 20 s per row, the same seeds and procedure as [one sensor + IMU](/simcap/a/2026-12-13-single-sensor.md). Median / p90 in flexion units over thumb, index and grasp; legacy values in brackets.

| Rings | Hand | Filter, rig exact | Filter, calibrated | Filter, nominal | Learned, rig known | Learned, rig unknown |
|---|---|---|---|---|---|---|
| dorsal | exact | 0.09 / 0.43 (0.02 / 0.08) | 0.14 / 0.50 (0.09 / 0.22) | 0.18 / 0.51 (0.17 / 0.45) | 0.03 / 0.15 (0.01 / 0.03) | 0.11 / 0.33 (0.10 / 0.27) |
| dorsal | tight | 0.11 / 0.48 (0.06 / 0.18) | 0.16 / 0.51 (0.11 / 0.27) | 0.20 / 0.55 (0.19 / 0.49) | 0.07 / 0.23 (0.05 / 0.14) | 0.12 / 0.34 (0.11 / 0.29) |
| dorsal | natural | 0.21 / 0.59 (0.12 / 0.37) | 0.19 / 0.58 (0.17 / 0.46) | 0.24 / 0.61 (0.23 / 0.55) | 0.13 / 0.34 (0.10 / 0.26) | 0.15 / 0.38 (0.13 / 0.34) |
| dorsal | independent | 0.26 / 0.63 (0.19 / 0.50) | 0.27 / 0.68 (0.20 / 0.46) | 0.32 / 0.67 (0.24 / 0.54) | 0.14 / 0.36 (0.12 / 0.29) | 0.15 / 0.41 (0.13 / 0.32) |
| palmar | exact | 0.05 / 0.35 (0.01 / 0.08) | 0.18 / 0.52 (0.13 / 0.50) | 0.17 / 0.51 (0.15 / 0.56) | 0.03 / 0.14 (0.01 / 0.05) | 0.11 / 0.34 (0.10 / 0.28) |
| palmar | tight | 0.11 / 0.39 (0.07 / 0.38) | 0.20 / 0.54 (0.15 / 0.48) | 0.20 / 0.55 (0.17 / 0.59) | 0.07 / 0.26 (0.05 / 0.17) | 0.12 / 0.33 (0.11 / 0.29) |
| palmar | natural | 0.16 / 0.52 (0.13 / 0.49) | 0.24 / 0.63 (0.22 / 0.76) | 0.23 / 0.60 (0.20 / 0.63) | 0.12 / 0.34 (0.11 / 0.30) | 0.15 / 0.38 (0.14 / 0.35) |
| palmar | independent | 0.23 / 0.57 (0.20 / 0.56) | 0.25 / 0.60 (0.26 / 0.61) | 0.28 / 0.64 (0.24 / 0.61) | 0.15 / 0.38 (0.12 / 0.33) | 0.16 / 0.39 (0.14 / 0.35) |

- **The physics filter loses the most.** With the rig exact and the hand on the synergy, its p90 rises from 0.08 to 0.35–0.43. In the diagnostic sessions the v2 geometry alone, with contact switched off, raised the index median from 0.02 to 0.07–0.11. Contact adds to that.
- **The learned reference loses much less.** With the rig known it stays near 0.03 median on an exact synergy, and moves 0.01–0.03 on natural and independent hands. The information is still in the readings. The filter is local: it follows the nearest solution, and with the corrected thumb, nearby poses that read alike are more common.
- **With the rig unknown, both are close to before** (learned 0.11–0.16 median), because rig variation already dominated.
- **The practical ordering is unchanged and stronger:** learned estimators over the local filter, and per-wearer knowledge of the rig as the largest single gain.

## Ring designs, rerun
`simcap-ring-magnets.mjs` with the v2 thumb, the same seven designs and the same procedure as [rings and models](/simcap/a/2026-12-13-rings-and-models.md). The learned reference is nearest neighbours on static readings with the rig known, or trained on other rigs. Errors are median / p90 in flexion units; legacy values are in brackets.

| Ring design | Signal | 10° ring turn | Model error (natural hand) | Learned, rig known | Learned, other rigs |
|---|---:|---:|---:|---|---|
| one dorsal | 112 µT (174) | 10 µT (22) | 24 µT (21) | 0.13 / 0.36 (0.10 / 0.26) | 0.15 / 0.37 (0.13 / 0.33) |
| one palmar | 184 µT (188) | 37 µT (55) | 54 µT (49) | 0.13 / 0.36 (0.12 / 0.35) | 0.15 / 0.40 (0.14 / 0.35) |
| dorsal + palmar, aligned | 295 µT (353) | 45 µT (72) | 76 µT (69) | 0.13 / 0.36 (0.12 / 0.32) | 0.15 / 0.37 (0.13 / 0.33) |
| dorsal + palmar, opposed | 75 µT (77) | 28 µT (44) | 33 µT (30) | 0.13 / 0.35 (0.11 / 0.33) | 0.17 / 0.42 (0.17 / 0.40) |
| four radial | 50 µT (108) | 3 µT (11) | 24 µT (24) | 0.11 / 0.33 (0.08 / 0.26) | 0.19 / 0.45 (0.16 / 0.41) |
| six axial | 767 µT (1,066) | 0.01 µT (0.1) | 150 µT (148) | 0.12 / 0.34 (0.11 / 0.32) | **0.12 / 0.35** (0.14 / 0.35) |
| two axial | 265 µT (342) | 5 µT (9) | 55 µT (53) | 0.13 / 0.35 (0.12 / 0.33) | **0.12 / 0.35** (0.14 / 0.34) |

- **Every design is a little worse** with the rig known: about +0.02 median, +0.03–0.10 p90.
- **The axial rings are now the best design across rigs** (0.12 median against 0.15 for one dorsal magnet). They ignore ring rotation, and rig-to-rig variation now dominates.

## Trained models, rerun
A fresh 300-session set (`simcap-single-data.mjs`, 30 s each, seeds 6000–6299, dorsal rings, couplings cycled), the same split and MLPs as [rings and models](/simcap/a/2026-12-13-rings-and-models.md). The filter is scored on the same test sessions. Median / p90; legacy values in brackets.

| Estimator | Tight hand | Natural hand | Independent fingers |
|---|---|---|---|
| filter, rig exact (not deployable) | 0.118 / 0.45 (0.054 / 0.17) | 0.184 / 0.57 (0.114 / 0.34) | 0.261 / 0.64 (0.183 / 0.52) |
| filter, nominal rig | 0.186 / 0.55 (0.159 / 0.45) | 0.202 / 0.60 (0.196 / 0.48) | 0.267 / 0.64 (0.241 / 0.56) |
| window model | 0.166 / 0.38 (0.145 / 0.35) | 0.165 / 0.39 (0.154 / 0.36) | 0.170 / 0.42 (0.149 / 0.37) |
| hybrid | 0.153 / 0.36 (0.133 / 0.34) | 0.156 / 0.38 (0.145 / 0.35) | 0.168 / 0.41 (0.147 / 0.36) |
| **context** | **0.147 / 0.34** (0.119 / 0.30) | 0.158 / 0.39 (0.139 / 0.35) | 0.185 / 0.46 (0.153 / 0.38) |

- **Every estimator is 0.01–0.07 worse in median.** The filter with the rig known loses the most.
- **The deployable models now beat even the filter that knows the rig exactly**, on natural and independent hands, and on the p90 for tight hands.
- **The context model is still the best deployable estimator on tight hands.** Its lead over hybrid has narrowed (0.147 against 0.153).

## Next
- **Score the achieved thumb.** Report error on the pose the thumb actually reaches, so a blocked thumb is not counted as an estimator failure.
- **Measure a real thumb.** The proportions and contact gaps are authored. One camera-tracked session would show how far they are off.
- **The puck.** The photographed palm puck (34 mm × 10 mm) sits where a thumb crossing the palm passes. The model does not treat it as an obstacle. On a real wearer it would block or deflect the thumb, which matters for the thumb coordinate and for comfort.
- **Bench render.** The discrete bench still draws physics.mjs's hand, so its thumb keeps the old shape there.
