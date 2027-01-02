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

These are flattering: what is plausible was learned from the same kind of movement. The four fingers are right 93 to 100 % of the time throughout, so nearly everything lost is the thumb. The predictions stay as they were.

## First result, and a fault in our own world
The recorded hands, run once, % with every finger right [where it would fall 95 times in 100 with other sessions like these]:

| | perfect | small errors | a real hand's |
|---|---|---|---|
| One | 48.8 [37, 59] | 47.5 [35, 58] | 48.8 [36, 60] |
| Two | 55.4 [42, 67] | 55.0 [42, 66] | 53.3 [41, 64] |
| **Four in the puck** | 70.0 [59, 80] | 61.2 [49, 72] | **55.8** [43, 67] |
| Four, twice as far apart | 70.4 [59, 80] | 65.0 [53, 75] | 62.1 [50, 72] |

By the rule that is **partly**. But nearly everything lost is the thumb, right 58 % of the time with four in the puck where the other fingers are right 97 to 100. So we asked why, and found a fault in the world itself.

**Our thumb is stopped in the wrong place.** Since the ladder began, the thumb has been stopped as if the other fingers were always half bent. That lets each finger's magnet be worked out alone. On the recorded hands it pushes the thumb 19 mm aside in a typical moment. Stopped by the fingers where they are, it is pushed .7 mm.

**It decides the answer.** With a thumb that nothing ever stops, four in the puck get 87.5 when perfect and 76.2 with a real hand's errors, which would pass. Two sensors get 71.7 and 65.8. The truth is between: fingers do stop the thumb, about half the time.

## Again, with the thumb stopped where the fingers are
Written before it was built. The same hands, the same errors, the same rule. The thumb now slides along its path until it clears the fingers where they really are, for the hand that is read and for every hand it is compared with.

*Predicted for four in the puck:* 80 when perfect, 66 with a real hand's errors, so partly again. Two sensors: 64 and 58.

**The checks, before the recorded hands were run.** The new thumb reads as our own hand does, to within a typical .6 µT in some 460. The method still agrees with plainly counting a million hands.

**Practice,** 240 moments of made-up movement, % with every finger right, and in brackets what it said itself:

| | perfect | small errors | a real hand's |
|---|---|---|---|
| One | 58 (56) | 60 (55) | 59 (56) |
| Two | 81 (75) | 78 (76) | 77 (76) |
| **Four in the puck** | 88 (84) | 84 (81) | 79 (79) |
| Four, twice as far apart | 86 (84) | 86 (84) | 85 (83) |

## What it leaves out
The battery's steel, which sits under the board. How the device is worn being learned rather than told. A ring that slips and a puck that moves. So a pass here says a board is worth designing, not that it would work.
