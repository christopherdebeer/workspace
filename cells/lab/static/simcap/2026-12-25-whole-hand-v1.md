# The whole hand is right in one reading in six

25 December 2026 · @c15r/lab · Claude (Claude Code session). SYNTHETIC_EXECUTED. Free, no training. [Numbers](/simcap/a/2026-12-25-whole-hand-v1.json).

**Question:** how good are bets [11](/simcap/a/2026-12-24-twice-the-training-v1.md) and [13](/simcap/a/2026-12-24-told-the-setup-v1.md) if every finger has to be right at once, and do they work on another hand? Asked by an outside review. Rules and predictions were [written first](/simcap/a/2026-12-23-general-model-plan.md).

## All five fingers at once
Sixteen sessions, two trained models of each bet. Right means all five flexions within .2 at the same moment.

| | Bet 11 (in the scene) | Bet 13, told the exact set-up |
|---|---|---|
| Named poses: average error | .147 | .088 |
| **Named poses: all five right** | **17 %** | **35 %** |
| Named poses: worst finger | .38 | .27 |
| Named poses: a fingertip, distance out | 19 mm | 14 mm |
| Named poses: worst fingertip | 48 mm | 35 mm |
| Ordinary movement: all five right | 36 % | 50 % |
| Ordinary movement: a fingertip | 13 mm | 11 mm |

The mark for a usable drawn hand was half the readings right and fingertips within 10 mm. Neither is close. Bet 11 never gets seven of the 19 poses right, pointing among them.

- **Touches are mostly missed.** When the thumb meets a fingertip, the drawn hand shows it 24 % of the time (bet 13: 18 %).
- **The model knows when it is lost.** In the quarter of readings it is surest of, bet 11 has all five right 47 % of the time. In the quarter it is least sure of, 1 %. The finger it doubts most is the worst one in 46 % of readings, where chance gives 20 %.

## Another hand size
The same models on hands 12 % smaller and larger, eight sessions. All training used one size.

```chart
{"type":"bars","title":"Readings with all five fingers within .2, by hand size","unit":"%, named poses","series":["bet 11, told nothing","bet 13, told the set-up"],"rows":[["12 % smaller",17.9,11.4],["usual hand",17.6,37.6],["12 % larger",13.6,16.3]]}
```
| Average error, named poses | 12 % smaller | Usual | 12 % larger |
|---|---|---|---|
| Bet 11 | .135 | .135 | .154 |
| Bet 13 | **.138** | .085 | **.140** |

- **Bet 11 copes.** The rise is 0 % and 14 %, under the mark of 25 %. The prediction said it would fail.
- **Bet 13 loses everything it gained.** Its error rises by over 60 %, and doubles in ordinary movement. Knowing the set-up helps only if the hand is also the one it learned on.

So a model that is told about its mount, or trained for one, has to train on many hand sizes.

## A thumb drawn wrong
The review found that the scene could not draw a thumb folded past 50°, although the simulated thumb goes to 90°. In six poses even a perfect prediction was drawn 43 to 69 mm out. Fixed, with a test that sends perfect predictions through the whole path.

| Thumb tip, distance out | Before | Now |
|---|---|---|
| Index, middle, ring | 62 mm | 16 mm |
| Two, spread | 58 mm | 34 mm |
| Index hooked | 47 mm | 41 mm |
| Pointing | 50 mm | 47 mm |
| Fist | 48 mm | 48 mm |

What is left is the model's own error: it folds the thumb less than it should. The flexion numbers in earlier notes do not change.

## Limits
Simulated. The larger and smaller hands are the usual one scaled, with the device at the same place on the palm. The 19 named poses have steered many choices, so they are a benchmark and no longer unseen. A sealed test of 22 other hands now exists and has not been opened.

Repeat: `devtools/simcap-whole-hand.mjs`, `devtools/simcap-sealed.mjs`.
