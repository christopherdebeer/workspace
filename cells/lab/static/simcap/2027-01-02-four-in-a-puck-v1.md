# Four sensors in one puck: do they hold enough to read a hand?

2 January 2027 · @c15r/lab · Claude (Claude Code session), asked for by the owner. SYNTHETIC_EXECUTED, free, no training. The question, rule and prediction below were written and saved before any of it was built.

## Why
[Step 7 of the ladder](/simcap/a/2026-12-29-ladder-v1.md) ended with two sensors reading 33 % of whole hands right on recorded people. Other hands explained the readings better than the true one, so a better search would not help. What is sensed has to change. The goal is one device that reads the whole hand, and the original puck keeps its look and size. So: **would four small magnetic sensors inside the original puck tell hands apart, thumb included?**

## What is compared
The original puck's board is a circle 28.7 mm across. Our boards have their two chips near opposite edges of it, 24.5 mm apart. Two more fit on the same circle, a quarter turn round.

| | Where the sensors are |
|---|---|
| One | the puck's own chip |
| Two | as on our boards, 24.5 mm apart |
| **Four in the puck** | those two, and two more a quarter turn round: each 17.3 mm from its neighbours |
| Four, twice as far apart | the same square at twice the size, which no original puck could hold. It shows whether the puck's size is what limits four |

## How it is worked out
One still reading at a time, with no search through movement and no network.

1. Take a hand, with every joint free that can move a ring: the thumb's three, and for each finger its knuckle, its second joint and its sideways movement. That is 15 numbers. Work out what the sensors read.
2. Draw 4,000 plausible hands and let the reading in little by little. Hands that fit worse give way to ones that fit better, and all keep moving about among those that fit as well. What is left is every hand that could have given the reading, each as often as it should be.
3. Say the hand that most of them agree with, as the ladder does. It is right when all five fingers are within .2 of the truth at once. That is the main score, as everywhere.

If very different hands can be made to give one reading, the sensors do not hold enough, however clever the model. *Plausible* comes from our own made-up movement, never from recordings.

**Three sizes of error.** Each sensor's reading is off by chance, and the calculation knows by how much as a rule:
- **perfect:** .5 µT, the noise of the chip;
- **small:** 2 µT and 1 % of the field;
- **a real hand:** 5 µT and 2 % of the field, which is what step 6 had to allow for on a hand made a little differently.

The room's field is known to within 2 µT, the same for all sensors. Fields past a chip's range are missing. How the device is worn is told, as in step 7.

*Changed before any recorded hand was used:* step 2 first took 200 hands and pulled each one the shortest way to the reading. With two sensors that gave the ladder's answers, but with one it was right 28 % of the time while saying 42. Hands crowd together where a small change does a lot. The way above agrees with plainly counting a million hands, where that can be done. The rule and the predictions are as they were.

**First a check of the method itself:** with each finger's joints tied together and any bend as likely as any other, it must give what the ladder found by another way: 46 % for one sensor and 99 for two. Then practice on the 24 practice wearers and made-up movement, to find mistakes. **Then once on recorded hands:** the same 24 sessions and the same 240 moments that step 7 was marked on.

## The rule
For four in the puck, on the recorded hands:
- **75 % or more with a real hand's errors: worth designing.**
- **50 % or less even when perfect: not worth it.** Magnets read from inside a puck do not hold enough, and the thumb needs another kind of sensing.
- **Between: partly.** Then we say what would decide it. Following the movement helps: in the ladder's first world it took one sensor from 46 to 77.

*Predicted for four in the puck:* 70 when perfect, 45 with a real hand's errors, so partly. Two sensors: 30 and 20. One: 12. Four twice as far apart: 85 and 65. The thumb stays the worst finger everywhere.

## The checks and the practice
2 January 2027, written before the recorded hands were run.

**The method holds.** In the ladder's first world it gets 99 % with two sensors and 39 [31, 46] with one, where the ladder had 99 and 46. There and in practice it is right about as often as it says it is, which is the test of counting each hand as often as it should be.

**Practice,** 240 moments of made-up movement from 24 wearers, % with every finger right, and in brackets what it said itself:

| | perfect | small errors | a real hand's |
|---|---|---|---|
| One | 64 (59) | 62 (59) | 63 (60) |
| Two | 75 (73) | 73 (75) | 72 (73) |
| **Four in the puck** | 89 (83) | 78 (79) | 75 (77) |
| Four, twice as far apart | 87 (82) | 85 (83) | 78 (80) |

These are flattering: what is plausible was learned from the same kind of movement. The four fingers are right 94 to 100 % of the time throughout, so nearly everything lost is the thumb. The predictions stay as they were.

## What it leaves out
A finger that pushes the thumb aside: the thumb stops as if the others were half bent. The battery's steel, which sits under the board. How the device is worn being learned rather than told. A ring that slips and a puck that moves. So a pass here says a board is worth designing, not that it would work.
