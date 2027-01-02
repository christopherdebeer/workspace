# Does it measure the hand, or guess it?

28 December 2026 · @c15r/lab · Claude (Claude Code session). SYNTHETIC_EXECUTED sensor; the recorded motion is real. Free, bet 16's two models, no training. [Numbers](/simcap/a/2026-12-28-dependence-v1.json). Astra's second review asked these questions; predictions were [written first](/simcap/a/2026-12-23-general-model-plan.md).

- **It measures.** Give it another session's magnetometer and it reports that other hand. Its score on its own hand falls from 25 to 6 %.
- **The flat hand and fist works because it shows how the device is worn.** The same opening from another wearing makes things worse. Holding still for 7 seconds does nothing.
- **Ten seconds of ordinary movement teach it nothing.** So today only the special opening tells it about the wearing.
- **It knows how the puck is turned and roughly how big the hand is. It hardly knows how each ring sits.**

Everywhere the score is all five fingers within .2 at once.

## What it takes from each sensor
Same sessions, with one sensor's stream replaced.

```chart
{"type":"bars","title":"One sensor's stream replaced","unit":"% of readings with all five fingers right","series":["21 new people","people, daily activities","every hand"],"rows":[["as it is",25.3,48.4,33.9],["magnetometer from another session",6.1,10.5,1.0],["  … against that session's own hand",24.2,44.4,13.8],["magnetometer held still",8.1,11.6,1.0],["motion sensor from another session",24.5,43.1,13.2],["motion sensor held still",22.4,41.2,12.0],["motion sensor shuffled",21.1,33.1,6.9]],"note":"Mean of two models. Predicted for new people: 12 with another session's magnetometer, 23 against that hand, 22 without the motion sensor."}
```

- **Its fingers follow the magnetometer.** With another session's, they no longer move with their own hand at all (middle correlation 0, from .86) and move with the other one (.81).
- **What it expects does matter,** but by itself it is worth 6 to 12 %, less than one fixed guess.
- **The motion sensor matters far more on unusual hands:** 34 to 12 % without it on every hand, only 25 to 22 on the new people.

## What the opening gives
The same recorded movement after different first 8 seconds, scored over seconds 11 to 60. Every session keeps its own wearing.

```chart
{"type":"bars","title":"What comes first","unit":"% of readings with all five fingers right, 21 new people","series":["found","predicted"],"rows":[["nothing",25.3,23],["ordinary movement",25.1,25],["the hand held still",24.8,25],["flat, fist, flat",30.0,30],["each finger in turn",27.4,32],["flat, fist, flat, from another wearing",19.4,24],["each finger in turn, from another wearing",16.7,null]],"note":"Mean of two models, 126 one-minute sessions."}
```

- **Its own opening beats another wearing's by 10.6 points** (95 % interval 7 to 14), for all 21 people. The rule written first asked for 3.
- **Not for every kind of movement** (added 29 December): in daily activities the same opening costs 3 points ([pilot](/simcap/a/2026-12-29-wearing-pilot-v1.md)).
- **It lasts.** The gain is 5 points in the last ten seconds of the minute, much as in the middle.
- **It can also hurt.** An opening that no longer fits costs 6 points against ordinary movement. If a ring slips or turns afterwards, the opening should be done again.
- **That harm is not just the join.** Swapping in another wearing's opening also puts a jump in the readings. Holding still from another wearing has the same kind of jump and costs 1 point; ordinary movement from another wearing costs 2.
- **It cannot be learning a person's range here.** The four fingers' flat and fist are the same for everyone in this test, by construction.
- **Curling each finger in turn is worse than a fist,** by 2.6 points (1 to 4). Predicted to be better.

## Does it know how it is worn?
A straight line from the model's memory to the true wearing, tried on wearings it was not fitted on. 1800 wearings, after 30 seconds.

```chart
{"type":"bars","title":"What its memory holds about the wearing","unit":"% of the variation explained after 30 s","series":["movement from our rules","recorded people"],"rows":[["how the puck is turned",77,61],["hand size",55,32],["where the puck sits",29,10],["how far along the finger each ring is",12,3],["how each ring is turned",10,3],["how each ring is tilted",2,0]],"note":"For the rings, the mean of five. Thumb and index are the best known; middle, ring and little are near zero."}
```

This shows what the model holds, not what could be known. One sensor may not be able to tell some of these apart.

## A correction
[This morning's note](/simcap/a/2026-12-28-live-hands-v1.md) called 11 % "the best possible answer" from one still reading. That was too strong. It is what a look-up of 80 000 hands with 60 near neighbours gets. It is an estimate of how alike hands look, not a limit, and bet 15+ already scored above it.

## The thumb
Astra suggests a programme of its own for it. Before that, the test needs fixing: on the new people the thumb's true bend rests on our assumed scale, and there the model does no better than a guess (57 %). Where the thumb is known better, it reads it: 77 % in daily activities (guess 56) and 82 on every hand (guess 42). The little finger is the weakest one everywhere else, at 70 %.

## What this means
1. **Knowing the wearing is worth something, and the model does not pick it up by itself.** That agrees with Astra's main proposal.
2. **Two ways to teach it, both free to try small:** sessions that open with a flat hand and a fist, or ordinary sessions where it must also name the wearing, which the simulator knows. The second needs nothing from the person wearing it.
3. **A new architecture can wait** until one of these shows that knowing the wearing better gives better fingers.

Repeat: `devtools/simcap-dependence.py` (`sensors`, `openings`, `memory`; the note used 1800 wearings).
