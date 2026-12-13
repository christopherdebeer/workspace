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
- **Contact.** Where the commanded pose would pass through the other fingers or the palm, the thumb rests against them instead. It moves along a short path, back toward the radial side, slightly lifted and with flexion relaxed, by the least amount that clears. A secant step makes this smooth, so filters can differentiate through it.

Joint names and the synergy mapping are unchanged. `anatomy:'legacy'` on the rig gives the old thumb, and `devtools/simcap-pose.test.mjs` still checks that it equals physics.mjs exactly.

Proportions are from textbook anatomy, not measured on the wearer. The fist is the plant's loose synergy fist, so the thumb rests against the radial side of the index rather than wrapping its middle phalanges.

**Cost.** `handPose` takes about 190 µs instead of 20 µs, because of the contact search. That is fine for the live filter, but the studies run several times slower.

## What it does to the field
Median size of the field change at the palm sensor per unit of each coordinate, over uniform poses:

| Anatomy | Rings | Thumb | Index | Grasp |
|---|---|---:|---:|---:|
| legacy | dorsal | 106 µT | 66 µT | 208 µT |
| v2 | dorsal | 71 µT | 75 µT | 208 µT |
| legacy | palmar | 171 µT | 154 µT | 500 µT |
| v2 | palmar | 90 µT | 174 µT | 456 µT |

**The thumb is now 33–47% harder to see.**
- Its ring sits further from the sensor.
- In 57% of uniform poses the thumb is resting on the fingers. There, commanding more thumb flexion barely moves it: 46 µT per unit in contact against 94 µT free (dorsal).

That is physical, not a modelling artefact. A blocked thumb does not move, and no sensor can report flexion that does not happen. It does mean the thumb coordinate is partly undefined in contact. Scoring should eventually use the achieved thumb pose rather than the commanded one.

SINGLE_TABLE

RINGS_TABLE

MODELS_TABLE

## Next
- **Score the achieved thumb.** Report error on the pose the thumb actually reaches, so a blocked thumb is not counted as an estimator failure.
- **Measure a real thumb.** The proportions and contact gaps are authored. One camera-tracked session would show how far they are off.
- **The puck.** The photographed palm puck (34 mm × 10 mm) sits where a thumb crossing the palm passes. The model does not treat it as an obstacle. On a real wearer it would block or deflect the thumb, which matters for the thumb coordinate and for comfort.
- **Bench render.** The discrete bench still draws physics.mjs's hand, so its thumb keeps the old shape there.
