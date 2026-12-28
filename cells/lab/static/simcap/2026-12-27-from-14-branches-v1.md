# Going on from bet 14: two changes to the loss, and 62 % on the named poses

27 December 2026 · @c15r/lab · Claude (Claude Code session). SYNTHETIC_EXECUTED. Bet 15, step 1. About $1.25. [Numbers](/simcap/a/2026-12-27-from-14-branches-v1.json).

**Question (from the owner):** can training go on from [bet 14](/simcap/a/2026-12-26-fixed-place-model-v1.md) instead of from nothing, and which mix and weighting helps?

**Yes, and the weighting is what helps.** With less weight on steadiness and a term for the whole hand, four more passes took all five fingers right from 52 to 62 % on the named poses, and from 19 to 23 % on the 22 hard hands. Four more passes with nothing changed gained almost nothing.

```chart
{"type": "bars", "title": "All five fingers right", "unit": "%, two models each", "series": ["named poses", "ordinary movement", "22 hard hands"], "rows": [["nothing changed", 51.8, 51.8, 19.8], ["less steady", 57.0, 53.3, 20.9], ["whole hand", 58.2, 53.3, 20.8], ["both of those", 62.0, 54.5, 22.9], ["more deliberate hands", 53.8, 51.6, 19.8], ["bet 14, as it was", 52.4, 51.3, 18.5]]}
```

## The rule, written before the run
The winner has the largest mean gain over “nothing changed” on three tests, clearly ahead on two and clearly behind on none. **Both changes together win, ahead on all three.** Points over “nothing changed”, with 95 % intervals:

| Points | Named | Ordinary | Deliberate |
|---|---|---|---|
| Less steady | +5.2 (2.5 to 7.9) | +1.5 (0.5 to 2.5) | +1.5 (0.9 to 2.2) |
| Whole hand | +6.4 (4.5 to 8.5) | +1.5 (0.7 to 2.3) | +2.4 (1.8 to 3.0) |
| **Both of those** | +10.2 (7.0 to 13.4) | +2.7 (1.4 to 4.0) | +5.2 (4.3 to 6.0) |
| More deliberate hands | +2.1 (−0.1 to 4.3) | −0.2 (−1.8 to 1.4) | −0.4 (−0.9 to 0.0) |

- **Held fingers stay as still as before.** With a tenth of the steady weight an estimate moves .005 a second on new sessions, as bet 14's does, and .008 on the named poses.
- **Against bet 14 itself** the winner gains 9.6 points on the named poses, 3.2 on ordinary movement, 4.3 on the hard hands and 5.7 on deliberate ones, each with an interval above zero.
- **More deliberate hands did not help,** not even on deliberate hands. It lost on common poses and random movement.

| Bet 14, then the winner | Named | Ordinary | Hard hands |
|---|---|---|---|
| All five right | 52 → **62 %** | 51 → **54 %** | 19 → **23 %** |
| Worst finger | 0.195 → 0.166 | 0.197 → 0.191 | 0.301 → 0.300 |
| Average finger | 0.078 → 0.068 | 0.082 → 0.080 | 0.116 → 0.113 |

Fingertips on new sessions: 19.2 → 18.9 mm on average. Its stated uncertainty covers 93.1 % of the truth where 95 % would be right; bet 14's covers 93.8 %.

## Is it only the .2 line?
The new term counts misses at .2, where this page also scores. So the same models at other limits:

```chart
{"type": "lines", "title": "How close is close enough?", "x": "every finger within", "y": "% of readings", "min": 0, "max": 100, "dots": true, "series": [{"name": "named poses, the winner", "slot": 1, "points": [[0.1, 18.0], [0.15, 42.5], [0.2, 62.0], [0.25, 73.0], [0.3, 80.0], [0.4, 90.6]]}, {"name": "named poses, bet 14", "slot": 2, "points": [[0.1, 11.7], [0.15, 29.4], [0.2, 52.4], [0.25, 67.3], [0.3, 78.1], [0.4, 90.6]]}, {"name": "hard hands, the winner", "slot": 3, "points": [[0.1, 2.4], [0.15, 8.4], [0.2, 22.9], [0.25, 37.7], [0.3, 49.6], [0.4, 68.7]]}, {"name": "hard hands, bet 14", "slot": 4, "points": [[0.1, 1.8], [0.15, 6.6], [0.2, 18.5], [0.25, 34.0], [0.3, 49.0], [0.4, 70.0]]}]}
```

- **The gain is real.** At the stricter .15 it is 13 points on the named poses (29 to 42 %) and 4.5 on deliberate hands.
- **It fixes near misses, not big ones.** At .4 there is little or no gain. On hard and deliberate hands the biggest misses grew, probably because the term counts a miss once, however large.

| The worst finger, in the worst tenth of readings | Bet 14 | The winner |
|---|---|---|
| Named poses | 0.39 | 0.39 |
| Ordinary movement | 0.34 | 0.34 |
| 22 hard hands | 0.63 | 0.69 |
| Deliberate hands | 0.70 | 0.75 |

## Pass by pass
Every pass is now kept, so each can be scored later. The winner is past bet 14 on the named poses after one pass.

```chart
{"type": "lines", "title": "Named poses, after each pass", "x": "passes since bet 14", "y": "% of readings with all five fingers right", "min": 40, "max": 65, "dots": true, "series": [{"name": "both of those", "slot": 1, "points": [[0, 52.4], [1, 57.6], [2, 59.8], [3, 61.4], [4, 62.0]]}, {"name": "nothing changed", "slot": 2, "points": [[0, 52.4], [1, 45.4], [2, 47.7], [3, 51.2], [4, 51.8]]}]}
```

```chart
{"type": "lines", "title": "New hands, after each pass", "x": "passes since bet 14", "y": "% with all five fingers right, 120 validation sessions", "min": 33, "max": 42, "dots": true, "series": [{"name": "both of those", "slot": 1, "points": [[0, 36.7], [1, 37.3], [2, 38.3], [3, 40.1], [4, 40.9]]}, {"name": "nothing changed", "slot": 2, "points": [[0, 36.7], [1, 35.0], [2, 35.2], [3, 36.7], [4, 37.5]]}, {"name": "whole hand", "slot": 3, "points": [[0, 36.7], [1, 37.2], [2, 37.4], [3, 38.6], [4, 39.5]]}, {"name": "less steady", "slot": 4, "points": [[0, 36.7], [1, 35.4], [2, 36.6], [3, 37.9], [4, 38.3]]}]}
```

- **Going on first costs a little.** The learning rate rises again, and with nothing changed that undid some of bet 14 until the steps grew small.
- **The winner was still rising at its last pass.** More deliberate hands, not drawn, ended level with nothing changed.

## Why we did not see this before
```chart
{"type": "lines", "title": "The loss does not show it", "x": "passes since bet 14", "y": "loss (lower is better), the whole-hand term left out", "min": 3, "max": 7.5, "dots": true, "series": [{"name": "whole hand, new hands", "slot": 3, "points": [[0, 5.75], [1, 6.87], [2, 6.7], [3, 6.28], [4, 6.02]]}, {"name": "nothing changed, new hands", "slot": 2, "points": [[0, 5.75], [1, 6.75], [2, 6.42], [3, 5.98], [4, 5.78]]}, {"name": "nothing changed, its own hands", "slot": 4, "points": [[0, 3.86], [1, 4.87], [2, 4.94], [3, 4.16], [4, 3.6]]}]}
```

- **The whole-hand branch has the worse loss and gets more hands right.** The loss counts being precise about every finger, not whether all five are close. The owner had asked whether we were judging training by the wrong measure. We were.
- **With nothing changed it learns its own hands by heart.** Its loss on them fell to 3.6, below bet 14's 3.9, and stayed at 5.8 on new ones. So the longer run should use new hands.

## Predicted and found
| Predicted, found | Named | Ordinary |
|---|---|---|
| Nothing changed | 53, 52 % | 53, 52 % |
| Less steady | 54, 57 % | 55, 53 % |
| Whole hand | 56, 58 % | 54, 53 % |
| Both of those | 57, 62 % | 55, 54 % |
| More deliberate hands | 54, 54 % | 51, 52 % |

I expected less from the weighting on the named poses and slightly more on ordinary movement.

## Next
**Step 2, about $1.30, not started:** the winner goes on for 16 passes on 51 200 hands no run has seen. Then the second sealed set is opened once, for bet 14, this model and the new one. The [plan](/simcap/a/2026-12-23-general-model-plan.md) has the pass mark, which now also watches the biggest misses.

## Limits
Simulated. The winner is the best of five on tests we look at often, so expect a little less on hands never looked at; the sealed set will tell. Two models a branch, 16 sessions a test, and 240 for deliberate hands. How strong each term should be is not tuned: these are the first values tried.

Repeat: `simcap-jobs/from-14-branches-v1.json`. The checkpoints are on Modal's volume under `models/from-14-branches-v1/`.
