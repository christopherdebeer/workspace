# What the training hands hold, and a more systematic plan

27 December 2026 · @c15r/lab · Claude (Claude Code session). SYNTHETIC_EXECUTED sensor; the recorded motion is real. Free, no training. Asked for by the owner, whose goal is **one sensor** and **the full hand**. [Numbers](/simcap/a/2026-12-27-training-mix-v1.json).

- **The mix decides the score more than anything else we vary.** The same model gets 28 % if every hand pattern counts the same, 44 % on our mix and 32 % on recorded motion.
- **There is no recorded motion in today's training.** It was there on 17 December and helped a lot. It was left out when the simulator was rebuilt on 23 December, and no note decided that.
- **Ring fit and hand proportions are covered well enough,** within the ranges we assumed.
- **Proposed order:** fix the tests, then the mix, then the weights, then the order in time. One change a run.

## What is in the training now
51 200 sessions of one minute. Each has its own hand, ring fit, puck slop and surroundings.

| Share of sessions | Movement | Made how |
|---|---|---|
| 50 % | deliberate hands: each finger straight, curled or between, partly following its neighbour | by rule |
| 17 % | random hands, from closely linked fingers to independent ones | by rule; a quarter of these (4 % of all) aim for still poses taken from real people |
| 17 % | one or two fingers at a time | by rule |
| 17 % | 12 fixed hand shapes in a fixed grammar | by rule |

All movement between hands is made up. The 19 named poses are never trained on. Every pass draws from the same mix at random, so there is no syllabus.

## How the mix shows in the score
```chart
{"type":"bars","title":"Common in training, right in the test","unit":"% of readings with all five fingers right","series":["bet 15+"],"rows":[["the 53 rarest patterns",17.3],["124 rare ones",25.1],["50 commoner ones",40.7],["the 16 commonest",69.1]],"note":"A pattern is each finger straight, part-way or curled: 243 in all. Rarest: under .15 % of the training readings each. Commonest: over 1 % each."}
```

- **Rare hands are read badly.** Among equally hard hands, one that is twice as common in training scores 11 points higher (10 to 12). That is a link, not proof of cause.
- **It makes sense for one sensor.** Several hands can give nearly the same reading, and the model then answers with the commoner one. So the mix is a choice about what it should guess.

## Our hands are not like people's
The recordings are from [KIN-MUS UJI](https://zenodo.org/records/3469380): 22 people, 26 daily activities, a glove, 93 minutes.

```chart
{"type":"bars","title":"How many fingers are part-way bent","unit":"% of readings","series":["our training hands","recorded daily hands"],"rows":[["none",24.9,10.6],["one",25.4,12.5],["two",20.5,11.8],["three",15.1,16.0],["four",9.1,21.1],["all five",5.0,27.9]],"note":"Part-way is between a quarter and three quarters bent."}
```

- **Neighbouring fingers move together.** In 90 % of recorded readings neighbours are within .3 of each other, against 31 % in our training.
- **A few patterns fill the day.** 28 of the 243 make up 90 % of the recordings. They get 30 % of our training.
- **Real joints are freer inside a finger.** The knuckle and the middle joint of one finger differ over a wider range than in our hands. The middle 80 % of readings span 56 to 64° in the recordings and 42 to 44° in ours.

```chart
{"type":"bars","title":"One model, two tests","unit":"% of readings with all five fingers right","series":["bet 15+","the best single fixed guess"],"rows":[["our mixed test",44.3,3.6],["recorded motion, unseen people",32.0,20.5]],"note":"The fixed guess always answers with the same hand, the one that is right most often."}
```

Six people no model trained on, 26 minutes of motion, each on three simulated wearings. 95 % range over people: 27 to 37 %. **The model beats a fixed guess by only about 11 points there.** Bet 14 gets 27 % and bet 11 gets 21 %, so our runs did help real motion too, but less than our own test.

On 17 December, adding recorded motion to the training cut the error on unseen people from .133 to .077 ([note](/simcap/a/2026-12-17-real-motion-training.md)). That was an earlier simulator, so the size may differ.

## What we vary, and whether it matters
Scores of 240 sessions, comparing the third with most of each thing against the third with least, for the same kind of movement.

| | Range in training | Where the range is from | Effect on the score, points (95 %) |
|---|---|---|---|
| **Movement and hand shapes** | the table above | our rules | **explains 83 % of the differences between sessions** |
| Ring turn on the finger | ±15° | the owner's memory | +2 (−2 to 5) |
| Ring shift along the finger | ±8 mm | the owner's memory | 0 (−3 to 3) |
| Ring creep | up to 2 mm a minute | assumed | −4 (−8 to −1) |
| Puck off its place | ±2 mm, 10° turn, 5° tilt | assumed since bet 14 | −3 (−7 to 0) |
| Hand size, away from the usual | ±13 % | assumed | −3 (−7 to 0) |
| Palm breadth and depth | ±8 %, ±12 % | assumed | −1 (−4 to 3), +3 (−1 to 6) |
| Walking | 60 % of sessions | assumed | −5 (−8 to −3) |
| Metal nearby | up to 25 µT | assumed | 0 (−3 to 4) |

So wear needs no more weight. Whether the ranges are the true ones needs the real rings.

## The plan
**1. Two fixed tests, one score (free).** The score stays all five fingers right.
- *People:* recorded motion of people never trained on. The six above have judged older choices, so new people should be added. [Ninapro](https://zenodo.org/records/3480074) has 77 people doing 40 set movements and grasps with the same kind of glove.
- *Every hand:* all 243 patterns equally often, reached from any other.

**2. A map of what one sensor can tell (free).** For each pattern, how often the best possible look-up is right. That separates hands that are rare in training from hands that look the same to the sensor. Only the first kind is worth more training.

**3. The mix (one run).** Today's mix against half recorded motion and half every hand evenly. Same steps, same loss. The 12 fixed shapes go: 91 % on them says little, as they are learned by heart.

**4. The weights (one run).** More of the patterns that are still wrong but can be told apart, by the map. Never more of those that cannot.

**5. The syllabus (one run, last).** The same hands shuffled, against starting with a perfect fit and widening it. [One study](https://arxiv.org/abs/2012.03107) found that order brings little in normal training, but can help when training is short, as ours is. [Widening the ranges as a model improves](https://arxiv.org/abs/1910.07113) helped a robot hand move from simulation to reality.

Each run is drawn pass by pass with loss, error and both tests, and gets its prediction and pass mark first. Runs 3 to 5 cost money and need a new limit: about $.45 of the $20 is left.

## Limits
The sensor, rings and puck are simulated in every test. The recordings are daily activities, mostly grasping, with few gestures. The glove has no tip joints, and its thumb is only roughly matched to our hand, which costs some of the 32 %. The effects in the table are from sessions as they came, one thing at a time.

Repeat: `devtools/simcap-mix.py`; recorded motion with `SIMCAP_MOTION` in `devtools/simcap-seqbench-gen.mjs`.
