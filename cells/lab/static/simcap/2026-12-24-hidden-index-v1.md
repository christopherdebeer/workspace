# Can the sensor see a straight index beside bent fingers? In some fits, not in others

24 December 2026 · @c15r/lab · Claude (Claude Code session). SYNTHETIC_EXECUTED. Free, no training. [Numbers](/simcap/a/2026-12-24-hidden-index-v1.json).

*Corrected 25 December, after an outside review. The disguise test cut folded thumbs short at 50°, so three of its rows were too low (they said 31, 50, 31 and 44 %). And the first version said only that a second sensor does not help the index; for the whole hand it nearly doubles the correct readings.*

**Question:** in point, L-shape and horns the model draws the straight index bent, and [a stricter loss](/simcap/a/2026-12-24-strict-loss-v1.md) did not help. Is the information in the magnetic reading at all?

Best case for the sensor: the exact set-up is known and the hand is still.

## Look-up
The estimate is the median of the 15 most similar readings among 24 000 random hands. Rule, set before the run: index error under .25, the signal is there. Over .5, it is not.

| Nine sessions | Index error in the three poses | All five fingers within .2, all 19 poses |
|---|---|---|
| Look-up, set-up known | **.48** (95 % interval .18 to .60) | 23 % |
| Trained and told the set-up ([bet 13](/simcap/a/2026-12-24-told-the-setup-v1.md)) | .52 | 35 % |
| Trained, set-up unknown ([bet 11](/simcap/a/2026-12-24-twice-the-training-v1.md)) | .73 | 17 % |

Between the marks, close to "not there". Four times fewer library hands gave .45, so a finer library is unlikely to rescue it. A second sensor 14 mm away gave .58, so no better for the index.

**For the whole hand it is much better.** All five fingers within .2, all 19 poses, 24 000 library hands:

| | One sensor | Two, 14 mm apart |
|---|---|---|
| Named poses | 23 % (40 of 171) | **43 %** (73 of 171), better in all nine sessions |
| Random deliberate hands | 11 % | **22 %** |

```chart
{"type":"bars","title":"Look-up error of the straight index, by session","unit":"median over point, L-shape and horns","series":[""],"rows":[["session 1",0.96],["session 3",0.74],["session 7",0.74],["session 9",0.56],["session 5",0.55],["session 8",0.55],["session 6",0.39],["session 2",0.05],["session 4",0.05]]}
```
**It depends on the fit.** The sessions differ only in how the rings and puck happen to sit. In two of the nine the index is read almost perfectly.

## Disguise
The straight index is bent to .7, and the other fingers move as little as possible to bring the reading back (within 5 µT). 16 sessions.

| Pose, finger bent | Change in the reading if nothing else moves | Sessions where moves under .2 hide it |
|---|---|---|
| Point, index | 245 µT | 50 % |
| L-shape, index | 243 µT | 50 % |
| Horns, index | 243 µT | 44 % |
| Horns, little | 178 µT | 50 % |

- **Not drowned out.** 178 µT is hundreds of times the sensor's noise, although the bent middle and ring put 1 200 to 1 800 µT on it.
- **Disguised.** In about half of the sessions, small moves of the other fingers give the same reading with the index bent.

## What it means
- **Told the set-up, the trained model already does about as well as this look-up.** A strict loss has little left to find there.
- Without the set-up it is .73 against .48. That gap is the cost of not knowing the fit.
- **Some fits separate these hands and others do not.** Choosing the fit is a lever nobody has pulled yet.

## Limits
A still hand and one reading. Movement can add information: in "four", bet 11 beats an earlier look-up. Nine sessions, one hand size. The look-up's rings and fit are the plain ones, not "as worn", and its puck is nudged but the disguise test's is not.

Decision: PROPOSED. No paid run for a strict loss. Next, free: find which part of the fit makes pointing readable.

Repeat: the tools named in the numbers file.
