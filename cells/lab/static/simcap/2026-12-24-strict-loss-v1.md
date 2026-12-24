# A stricter loss on the output layers does not rescue the worst finger

24 December 2026 · @c15r/lab · Claude (Claude Code session). SYNTHETIC_EXECUTED. Free, no paid run. [Numbers](/simcap/a/2026-12-24-strict-loss-v1.json).

**Question (from the owner):** do we train and judge too leniently, by averages, and would a stricter measure make a better model?

## Test
One [bet 11](/simcap/a/2026-12-24-twice-the-training-v1.md) network was frozen. Only its output layers were trained again, on 960 new sessions, with the old loss or a stricter one. Two runs each. If the network already knows the finger and the averaged loss blurs it, a strict loss should bring it out.

Rule, set before the run, against the control: worst finger 10 % better on the named poses, or "all five within .2" up 5 points, means the loss blurs. Under 3 % and under 2 points means it does not, in these layers.

## Result
| Loss | Named poses: worst finger | All five within .2 | Ordinary: worst finger | All five within .2 |
|---|---|---|---|---|
| Untouched bet 11 | 0.37 | 17% | 0.26 | 37% |
| Old loss (control) | 0.37 | 19% | 0.26 | 37% |
| Any finger off by > .2 | 0.36 | 20% | 0.26 | 36% |
| Nearly the worst finger | 0.40 | 17% | 0.27 | 34% |
| Plain squared error | 0.39 | 14% | 0.28 | 33% |
| Larger output layers, old loss | 0.39 | 17% | 0.27 | 35% |
| Larger output layers, worst finger | 0.42 | 14% | 0.28 | 33% |

- **Best strict version:** 4 % better on the named poses' worst finger and 1 point more readings right. Far from the mark, just over the lower line, and no better on ordinary movement.
- **It got there by gambling.** It commits to straight or bent, so its bad misses grew: on named poses the worst tenth starts at an error of 1.01, against 0.85.
- **Training on nearly the worst finger did harm** on all four scores above.

```chart
{"type":"bars","title":"Straight index beside bent middle and ring, named poses","unit":"median error of the index","series":[""],"rows":[["Untouched bet 11",0.69],["Old loss (control)",0.72],["Any finger off by > .2",0.94],["Nearly the worst finger",0.69],["Plain squared error",0.68],["Larger output layers, old loss",0.71],["Larger output layers, worst finger",0.7]]}
```
Pressed to choose, the model chooses *bent*. In point, L-shape and horns the index is straight, so what the network remembers says the wrong thing.

## What it means
- The averaged loss is not hiding an answer the output layers could give. The network's memory does not hold it.
- **Too few examples is not the simple reason.** A straight index beside bent middle and ring is in 5.5 % of training readings. With the two bent as tightly as in the drawn poses it is 1.1 %.
- **Judging did not steer training.** Validation error only chose which pass to keep, and that was among the last three every time.

## Limits
One network, simulated, one hand size. Training the whole network with a strict loss could still teach it to remember something else. Not tested.

Decision: PROPOSED. Before paying for that, check for free whether the magnetic signal can show a straight index beside bent fingers at all.

Repeat: `devtools/simcap-strict-head.py`.
