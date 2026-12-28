# Deliberate hand poses are twice as hard as the test says

23 December 2026 · @c15r/lab · Claude (Claude Code session). SYNTHETIC_EXECUTED. The owner's idea: poses from an artist's reference sheet as things to select, and as targets for the drawn hand. [Numbers](/simcap/a/2026-12-23-named-poses.json).

## What was added
Nineteen named poses in the One sensor scene, under Go to pose ([open one](/simcap?pose=ok)). Each sets all 19 joint angles. One bend number per finger, as the bench has, cannot show a spread hand, a hooked finger or a pinch. They were set by eye, not measured. Crossed fingers and clasped hands are left out: the model lets fingers pass through each other and has one hand.

## The model reads some of them badly
Median error is **0.27** on these poses against **0.12** on the random movement every bet has been scored on (16 sessions). Guessing the average hand on that random movement scores .27.

```chart
{"type":"bars","title":"Error by pose","unit":"median flexion error, 16 sessions","series":["as drawn","same pose, five bend numbers"],"rows":[["Four, thumb across",0.607,0.358],["Index, middle, ring",0.512,0.344],["Two, spread",0.449,0.246],["Thumb and index",0.448,0.232],["Thumb, index, middle",0.44,0.235],["Two together, thumb out",0.437,0.269],["Index and little",0.416,0.294],["Pointing",0.379,0.203],["Thumb up",0.371,0.138],["Index hooked",0.312,0.148],["Fist",0.303,0.132],["Thumb to index",0.183,0.173],["Open, together",0.141,0.135],["Loose fist",0.14,0.078],["Reaching, fingers hooked",0.107,0.089],["Open, spread",0.105,0.108],["Relaxed",0.093,0.082],["All tips to thumb",0.081,0.131],["Cupped",0.059,0.051]]}
```

- **Good:** hands where the fingers do similar things (cupped, relaxed, pinch, spread).
- **Bad:** some fingers straight while others are fully curled, and a thumb folded across the palm. "Four" is read as a mostly closed hand.

## Why: two causes
```chart
{"type":"bars","title":"What makes them hard","unit":"median flexion error","series":[""],"rows":[["random movement",0.118],["fingers moving independently",0.153],["poses, all joints",0.267],["poses, five numbers 0–1",0.161],["poses, five numbers .1–.9",0.118]]}
```

- **Joints outside the training range.** A real fist bends further than the training hands' "closed". Without that and the free joint angles, the error falls to 0.16.
- **Combinations training rarely shows.** Even then, mixed straight and curled poses stay at .23 to .36.
- The sensor is at its limit 21 % of the time here, against 5 % in random movement, so some of this may not be trainable.
- **More hands of the same kind barely help:** bet 4's two models score .30 and .28, bet 5's .28 and .27.

## Does the puck moving matter here?
Little: 0.275 with it held still, 0.267 nudged. The scene now shows the nudges, and Puck: held still turns them off.

## Targets for the drawn hand
Compared by eye with the reference sheet, which is not republished here:
1. **The skin tears at the ring and little knuckles** in a tight fist, seen from the side. The join to the palm does not stretch far enough past about 80°.
2. **The thumb did not lie across a fist.** It stopped beside the index finger. Fixed later the same day: see below.
3. **Fingertips do not flatten** where thumb and finger press together.

The thumb also mattered for the data, because its magnet was then in the wrong place in every fist.

## Correction, later on 23 December
The thumb's middle joint could only bend when its base swung over. It can now bend by itself, and six poses use it (fist, pointing, index hooked, index and little, two, three). With the corrected poses the scene's model scores .272 and bet 5's two models together .280, so the finding stands. The charts above are from before the fix. [Bet 6](/simcap/a/2026-12-23-general-model-plan.md) trains on wider hands and is judged on the corrected poses.

## Repeat it
`node --no-warnings devtools/simcap-gesture-score.mjs OUT.json FIRST_SEED END_SEED`. Poses: `client/simcap/gestures.mjs`.

## Limits
Simulated. Poses set by one author. Each is held for 1.3 s and scored in its last second. The table is one model; the others agree on the overall numbers.

Decision: PROPOSED. Keep the nineteen poses as a second standing test and never train on them. Widen the training hands (straight and curled mixed, tighter curls, thumb across the palm) in the next bet.
