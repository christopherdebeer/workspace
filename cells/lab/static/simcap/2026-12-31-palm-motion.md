# SIMCAP · Palm motion · 31 December 2026

[Thumb across](/simcap?view=single&pose=four&compare=truth&bare=1) · [Cupped](/simcap?view=single&pose=cup&compare=truth&bare=1) · [Pinch](/simcap?view=single&pose=pinch&compare=truth&bare=1) · [Fist](/simcap?view=single&pose=fist&compare=truth&bare=1) · [Measurements](/simcap/a/2026-12-31-palm-motion.json)

The earlier [Artec surface fit](/simcap/a/2026-12-31-artec-fit.md) corrected the open hand. In a curled pose the thumb shaft still met a narrow patch at the side of the hand, and the centre and little-finger side of the palm stayed almost static. The owner's muscle and bone illustrations guided this revision. The dimensions and motion profiles are visual estimates from a single rest shape. We have no scan of the same hand closing.

## Changes

- Widened the base of the thumb and curved its boundary around the heel. The first web fans up toward the index finger. The thumb rolls across the palm with a fuller base and a crease that travels with it. The attachment keeps a fixed correspondence when the thumb turns.
- The ring and little fingers lift and roll the outer edge inward. The four pads near the finger roots respond to individual bends. Both sides rise around a central hollow. The normals follow each pad's slope.
- Let the strap envelope include raised palm skin while preserving its free-thumb clearance rule. Rigid hardware, marker frames, sensor field, contact solver and joint centres are unchanged. Both rendered hands use the new contours. The optional bare=1 link starts the one-sensor view with hardware and X-ray off. The usual controls still work.
- The bare high-detail mesh grew from 26,458 to 27,736 triangles. The old and new triangle indices no longer correspond. Compare the surfaces at fixed points instead.

## Checks

A ray toward the palm at each of three points measured the exposed surface height in mm in hand coordinates. The rays sample the palm and low thumb root and exclude the fingers. These are graphics measurements. They do not measure real tissue thickness or prove anatomical accuracy.

| Pose | Thumb mound (−19, 11) | Little-finger mound (23, 13) | Hollow (3, 20) |
| --- | ---: | ---: | ---: |
| Previous, open and curled | 20.4 | 14.1 | 11.6 |
| Open | 27.8 | 17.2 | 10.9 |
| Thumb across, fingers held open | 37.2 | 17.2 | 11.2 |
| Partial curl | 36.2 | 23.2 | 9.7 |

Four 32-step interpolations tested opposition, partial grip, full fist and loose fist. Raw arrays give the largest step in mm among thumb skin vertices below y = 36 mm. Peak steps were unchanged in these sweeps, including 3.66 mm for a full fist. The test also checks that returning to the open pose reproduces every vertex after moving the hand.

The existing checks passed for 44 poses and 220 meshes including truth, estimates and equipped views. Recomputed magnetic fields were exactly equal and disc end centres agreed within 4 nm after rounding. The closest contact between thumb and index still has a sharp fold at some viewing angles. Strap contact remains an approximation. Neither physical fit nor device frame rate was measured.

## Reproduce

Baseline tree `6494ec0431ab83586b149d6b36c6918137a31c89b5b5a10fc192b81e49c20051`. Use its client/simcap/hand-render.mjs as client/simcap/old.mjs for the optional paired run. The previous Artec test's optional paired mode expects matching topology, so run that test without a baseline for this version.

```sh
node devtools/simcap-hand-render.test.mjs
node devtools/simcap-artec-fit.test.mjs
node devtools/simcap-palm-motion.test.mjs client/simcap/old.mjs
```

The previous [Artec attribution and extraction notes](/simcap/a/2026-12-31-artec-fit.md) still apply. The fitted surface incorporates measurements adapted from [Hand by Artec Group Inc.](https://www.artec3d.com/3d-models/hand) under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).
