# Straight or curled: which gestures one sensor can read

27 December 2026 · @c15r/lab · Claude (Claude Code session). SYNTHETIC_EXECUTED. Free. [Numbers](/simcap/a/2026-12-27-straight-or-curled-v1.json).

**Question:** the [latest model](/simcap/a/2026-12-27-from-14-longer-v1.md) does best when each finger is straight or curled. Many gestures are just that. So how reliably does it tell which fingers are curled? Reading any bend of any finger is still the goal; this asks what one sensor is good for today.

**Not any pattern of fingers, but the common gestures, yes.** By the rule written before the run it fails: 4 of 16 patterns are reliable, and it needed 8. The misses are mostly hands people seldom make, such as only the ring finger straight. When the answer has to be one of the ten hands that the lab's named gestures use, it is right 95 % of the time.

```chart
{"type": "bars", "title": "How often the answer is right", "unit": "%", "series": ["bet 14", "bet 15, the longer run"], "rows": [["any of 16 finger patterns", 81.6, 84.1], ["the six that gestures use", 96.8, 98.2], ["ten gestures, with the thumb", 92.3, 94.8]]}
```

## The test
All 32 hands with each finger straight or curled and the thumb out or across the palm. 24 sessions, each on a hand with its own proportions, with a new version of every hand each time. Each gets 2 seconds, about .7 of them to reach it, and is scored from .9 on. A finger counts as curled when the model puts it past halfway.

| By the rule | Needed | Found |
|---|---|---|
| Patterns right in 90 % of readings, and true 90 % of the times reported | 8 of 16 | **4** |
| Readings answered, with 95 % of answers right | 70 % | **63 %** |

| Predicted and found | Predicted | Found |
|---|---|---|
| Index to little all right | 80 % | 84 % (82 to 86) |
| The same, bet 14 | 72 % | 82 % (79 to 84) |
| With the thumb | 72 % | 78 % (75 to 80) |
| Patterns that reach 90 % | 6 | 4 |
| Answered, when it may say “not sure” | 65 % | 63 % |
| Half-bent hands given a sure answer | 40 % | 28 % |

The longer run beats bet 14 by 2.5 points (0.4 to 4.7).

## Which patterns get mixed up
```chart
{"type": "bars", "title": "Pattern by pattern", "unit": "%, named by the straight fingers, thumb left out", "series": ["read right when made", "true when reported"], "rows": [["open hand", 100.0, 98.7], ["fist", 99.8, 59.0], ["index, middle, ring", 99.0, 100.0], ["index, middle, little", 97.9, 98.9], ["index, middle", 97.9, 96.9], ["index", 93.6, 80.5], ["middle, ring, little", 88.5, 93.3], ["little", 86.9, 62.0], ["index, ring, little", 85.1, 89.9], ["ring, little", 80.3, 76.9], ["index, little", 80.1, 87.1], ["middle, ring", 79.5, 84.5], ["index, ring", 70.4, 94.4], ["middle", 63.4, 78.5], ["ring", 61.7, 83.4], ["middle, little", 61.3, 93.6]]}
```

- **A straight middle or ring finger goes missing when a neighbour is curled.** Only the middle finger straight is taken for a fist 29 % of the time, only the ring finger 24 %.
- **So a fist is over-reported.** When it says fist, it is one 59 % of the time, if all 16 patterns are made equally often.
- **Finger by finger:** little 99 % right, index 97, middle 94, ring 92, thumb 89.

## The gestures people make
I looked at this after the result above. The list was not picked to suit it: 13 of the 19 [named gestures](/simcap/notes/2026-12-23-named-poses), set on 23 December, have every finger straight or curled, and they come down to ten hands. The answer is now the likeliest of the ten. I guessed 87 % for the ten and 96 % for their six finger patterns.

| Hand | Read right | True when reported |
|---|---|---|
| open hand, thumb out | 100 % | 96 % |
| three | 100 % | 100 % |
| two, thumb out | 100 % | 98 % |
| thumb up | 98 % | 80 % |
| four | 96 % | 100 % |
| L (thumb and index) | 96 % | 100 % |
| horns | 96 % | 100 % |
| two | 94 % | 98 % |
| point | 89 % | 94 % |
| fist | 78 % | 85 % |

- **Fist is the weak one,** as it is confused with a thumb up. Without the thumb, the six finger patterns are 98 % right (96 to 100).
- **Allowed to say “not sure”,** it answers on 83 % of readings and is right 99 % of the time.
- **Straight-or-curled hands off the list** get a sure answer only 3 % of the time.
- **Half-bent hands are the risk:** 22 % of them get a sure answer. A gesture should have to be held for a moment, or sit in a setting where half-bent hands are rare.

## What “not sure” buys
```chart
{"type": "lines", "title": "What “not sure” buys", "x": "% of readings answered, the surest first", "y": "% of those answers right, any of 16 patterns", "min": 75, "max": 100, "dots": true, "series": [{"name": "bet 14", "slot": 1, "points": [[10, 100.0], [20, 99.2], [30, 97.1], [40, 96.0], [50, 94.9], [60, 93.9], [70, 92.0], [80, 88.7], [90, 85.1], [100, 81.6]]}, {"name": "bet 15, the longer run", "slot": 2, "points": [[10, 100.0], [20, 99.7], [30, 98.3], [40, 98.4], [50, 97.8], [60, 96.5], [70, 94.9], [80, 91.8], [90, 88.8], [100, 84.1]]}]}
```

## What follows
- **One sensor can carry a small set of gestures** in simulation: open hand, fist, point, L, horns, two, three, four, thumb up. It should be allowed to say “not sure”, and fist against thumb up is its weakest pair.
- **Any pattern of fingers** needs more than this, most of all for the middle and ring fingers.

## Limits
Simulated, with the puck at its fixed place. Each of the ten hands was made 24 times, so single rows can be some points off. Each hand is held for about a second; quicker ones are not tested. The ten-hand list was scored after seeing the first result. How often real hands are half bent in use is not known.

Repeat: `simcap-history-data.mjs` (set `patterns`), then `simcap-patterns.py`.
