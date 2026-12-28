# One place for the puck: the whole hand is right half the time, but not on harder hands

26 December 2026 · @c15r/lab · Claude (Claude Code session). SYNTHETIC_EXECUTED. Bet 14. [Numbers](/simcap/a/2026-12-26-fixed-place-model-v1.json).

**Question:** if the original puck always sits at [one place](/simcap/a/2026-12-26-fixed-place-v1.md), to within 4 mm and 20°, how well can one sensor read many different hands? The owner asked for both. Prediction and marks were [written first](/simcap/a/2026-12-23-general-model-plan.md).

**It passes, by far more than predicted.** All five fingers are right in 52 % of readings on the named poses, against 20 %. Then the sealed test was opened: on 22 hands no choice was ever made on, it is **19 %**.

```chart
{"type":"bars","title":"Readings with all five fingers right","unit":"%, puck at its place","series":["bet 11, trained on any place","bet 14, trained on this place"],"rows":[["named poses, usual hand",19.6,52.1],["own proportions",19.1,51.4],["12 % smaller",16.7,48.6],["12 % larger",18.9,50.9],["ordinary movement",40.1,51.3],["22 sealed hands",4.5,18.7]]}
```

Right means all five flexions within .2 at the same moment. Two trained models of each bet, 16 sessions a row.

| Usual hand | Bet 11 | Bet 14 | Mark |
|---|---|---|---|
| **Named poses: all five right** | 20 % | **52 %** (gain 29 to 37 points) | 28 % |
| **Ordinary movement: all five right** | 40 % | **51 %** (gain 9 to 14) | 43 % |
| Named poses: worst finger | .36 | .20 | |
| Named poses: a fingertip, distance out | 18 mm | 12 mm | |
| Named poses: average error | .132 | .078 | |

- **Other hands cost little:** 1 point with their own proportions, 1 on larger hands, 3 on smaller ones. The mark allowed 4.
- **When it is sure, it is right.** In the quarter of named-pose readings it is surest of, 92 % have all five right. On the sealed hands that is only 30 %.
- **Still poor:** pinch, OK, horns and claw, all under 20 %.
- **With Earth's field, metal nearby and walking all varied,** and fingers at any speed, average error goes from .129 to .087, and all five right from 23 % to 37 %.

Two checks for a mistake, as the result beat its prediction by so much. Without the field readings it is right 2 % of the time, so the fingers do not leak in through the motion data. With the puck worn anywhere it falls to 14 %, so the place is what helps.

## The sealed test
22 hands, 16 people with their own proportions, puck at its place, opened once. Prediction for bet 14: 40 to 50 %. **It got 19 %** (15 to 22), bet 11 got 4.5 %. The gain is real and fourfold, but the named poses flatter the model. By the rule written before, they can no longer be the benchmark alone.

Why these hands are harder:
- **They bend fingers differently from their neighbours:** index and ring half way, middle straight, little curled. A look-up gets 3 % of them right and 20 % of the named poses. With examples in which every finger bends by itself, it still does ten times better on the named ones (4.2 % against 0.4 %). So one reading from one sensor hardly tells these hands apart.
- **Training shows them less.** Hands close to a named pose fill .35 % of training time, close to a sealed one .07 %. That probably plays a part, but I predicted it was the main cause, and the look-up says no.

## How well must it be held?
```chart
{"type":"bars","title":"How far the puck may stray","unit":"%, named poses, all five right, 8 sessions","series":[""],"rows":[["exactly in place",53.9],["2 mm, 10°",50.3],["4 mm, 20° (as trained)",47.8],["tilted up to 15°, not 5°",47.2],["8 mm, 20°",40.0],["4 mm, 45°",39.8],["8 mm, 45°",35.8],["4 mm, 90°",28.6],["anywhere, either way up",14.2]]}
```

Bet 14, the puck looser or tighter than it was trained on. Turn costs most. Nothing breaks suddenly.

## Training
```chart
{"type":"lines","title":"Error after each pass","x":"pass through the training data","y":"median flexion error","min":0.05,"series":[{"name":"bet 11, new hands","points":[[1,0.243],[2,0.2326],[3,0.2232],[4,0.2083],[5,0.1968],[6,0.1852],[7,0.1793],[8,0.1721],[9,0.1612],[10,0.1555],[11,0.1535],[12,0.1477],[13,0.1397],[14,0.1352],[15,0.1331],[16,0.1298],[17,0.1286],[18,0.1268],[19,0.1265],[20,0.1262]],"slot":1},{"name":"bet 14, new hands","points":[[1,0.2153],[2,0.2032],[3,0.1772],[4,0.1588],[5,0.148],[6,0.1321],[7,0.1198],[8,0.1145],[9,0.1099],[10,0.1057],[11,0.1027],[12,0.0993],[13,0.0966],[14,0.0941],[15,0.0929],[16,0.09],[17,0.0887],[18,0.088],[19,0.087],[20,0.0867]],"slot":2},{"name":"bet 14, training hands","points":[[1,0.2175],[2,0.2034],[3,0.177],[4,0.1572],[5,0.1464],[6,0.1289],[7,0.1176],[8,0.1116],[9,0.1071],[10,0.1036],[11,0.1005],[12,0.0968],[13,0.0942],[14,0.0915],[15,0.09],[16,0.0874],[17,0.0856],[18,0.0842],[19,0.0829],[20,0.0827]],"slot":2,"dash":true}]}
```

Bet 11 learned any place and is tested on any place here, so the two curves show how much easier the task becomes. The gap to the training hands is .004: it does not memorise.

## Cost
**About $2.40, not the $1.55 planned.** Both models spent 23 of their 53 minutes reading the new files, about $0.90. A faster loader was credited with curing this in bet 11, but there the files had been read before. Next time a cheap machine packs the files first. All runs so far: about $16.30 of $20.

## Limits
Simulated. The puck's place is assumed, not built. Except where it says otherwise, the hand is away from metal and not walking. The sealed test is now open, so a new one is needed before the next model.

Decision: bet 14 (first model, the better on validation) replaces bet 11 in the scene, with the puck at its place. A right hand reads the same with one axis flipped, so it needs no training; it is not drawn yet.

Repeat: `devtools/simcap-jobs/fixed-place-384-51200-v1.json`, then `devtools/simcap-whole-hand.mjs` with `PLACE=strap`; the look-ups are `devtools/simcap-fixed-place.mjs` with `SET=sealed` and `LIB_POSES=even`.
