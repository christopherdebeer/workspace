# What would tell the hard hands apart? Only a second sensor, and only a little

26 December 2026 · @c15r/lab · Claude (Claude Code session). SYNTHETIC_EXECUTED. A free check after [bet 14](/simcap/a/2026-12-26-fixed-place-model-v1.md). [Numbers](/simcap/a/2026-12-26-hard-hands-v1.json).

**Question:** bet 14 has all five fingers right on 19 % of readings of the 22 hard hands, where neighbouring fingers bend differently. Would the movement into a hand, tighter rings or a second sensor help? Predictions and rules were [written first](/simcap/a/2026-12-23-general-model-plan.md).

**None of them makes these hands readable.** A second sensor is the only one to reach the pass mark, by a hair, and it still leaves more than nine in ten wrong in this test. Tighter rings help less, and movement did not help at all here.

```chart
{"type":"bars","title":"What each change adds","unit":"points gained in % of readings with all five right, against one reading with rings as worn","series":["22 hard hands","19 named poses"],"rows":[["the movement into it",0,0],["rings a third as loose",1.8,1.6],["nothing loose at all",3.9,6.1],["movement and tighter rings",1.1,1.5],["a second sensor",5.0,13.7],["second sensor and tighter rings",7.3,20.9]],"mark":[5,"pass mark for the hard hands"]}
```

Movement came out at −.3 and −.6 points, no different from nothing, so it is drawn as 0.

| All five right, 22 hard hands | Predicted | Found | Gain (95 % interval) |
|---|---|---|---|
| One reading | 4 % | 2.2 % | |
| With the movement into it | 8 % | 1.9 % | −.3 (−.8 to .2) |
| Rings a third as loose | 7 % | 4.0 % | 1.8 (1.2 to 2.4) |
| Nothing loose at all | 14 % | 6.1 % | 3.9 (3.3 to 4.4) |
| **A second sensor** | 12 % | **7.2 %** | **5.0 (4.2 to 5.8)** |
| Movement and tighter rings | 13 % | 3.3 % | 1.1 (.5 to 1.8) |
| Second sensor and movement | | 6.2 % | 4.1 (3.2 to 4.9) |

These are small networks that see one hand at a time, so compare them with each other and not with bet 14. Every gain was smaller than predicted. By the rule, one sensor with movement and tighter rings does not match a second sensor, so **whether these hands are worth one is the owner's decision**.

## Bet 14 already gets more than one reading can say
For 12 wearings, 150 000 hands were simulated in that exact wearing, with the hand still and no disturbance. The best guess was then the one that most of the 60 nearest hands agreed with.

```chart
{"type":"bars","title":"Bet 14 against the best guess from one still reading","unit":"% with all five right, hands of their own proportions","series":["best guess, one still reading, wearing known","bet 14"],"rows":[["22 hard hands",12.9,18.7],["named poses",43.9,51.4]]}
```

Four times as many simulated hands move the best guess by about 2 points over the first four wearings, so it is near its limit.

So the hard hands fail mostly because different hands give nearly the same reading. No amount of training on single still readings would get past that. Bet 14 does better because it follows the movement as well.

## How the hand moves matters to bet 14
The same sessions again, with only the time taken to reach each hand changed:

```chart
{"type":"bars","title":"Bet 14 by how long the hand takes to get there","unit":"% with all five right, scored from 1.5 s after the hand starts to move","series":["22 hard hands","19 named poses"],"rows":[["0.1 s, a jump",13.0,42.1],["0.3 s",21.7,54.4],["0.7 s",18.7,51.5],["1.3 s",13.4,41.9]]}
```

- **A movement of .3 s reads 9 points better than a jump** (6 to 12). After a jump it scores 13 % and 42 %, the same as the best guess from a still reading, so what it gains beyond that comes from the way a hand arrives. The small networks did not, probably because they never knew which hand it started from.
- **Slow movements score worse here** partly because the hand has only just stopped.
- **Tighter rings give bet 14 3 points** on the hard hands (1 to 6) and 5 on the named ones (1 to 9), without any new training.
- **Wearing it longer does not help within a minute:** 16, 21, 17 and 22 % in the four quarters of a session.

## What follows
- **One sensor stays the goal.** No change tested gives it the hard hands. On the named poses it is right half the time, and so far more hands and more training have each [helped](/simcap/a/model-history.md).
- **Snug rings are worth having** when the rings are made again: a small gain, for free.
- **A second sensor would help the named poses most:** 14 points in the small networks. If the hard hands or the last half of the named poses matter more than a single puck, that is the way.

## Limits
Simulated. The 22 hands have now been looked at several times, so they are a benchmark and no longer a sealed test. The second sensor is a bare chip under the little-finger side of the strap, one place out of many. The small networks are far weaker than bet 14, so their gains show direction better than size. The best guess depends on how many hands are simulated, most of all for two sensors, so no figure is given for those.

Repeat: `devtools/simcap-apart-data.mjs`, `simcap-apart-train.py`, `simcap-ceiling.mjs`, and `simcap-history-data.mjs` with `MOVE` and `LOOSE`.
