# Fixed tests, a map, and hands made as we train

28 December 2026 · @c15r/lab · Claude (Claude Code session). SYNTHETIC_EXECUTED sensor; the recorded motion is real. Free, on this container's processor. [Numbers](/simcap/a/2026-12-28-live-hands-v1.json). Rules and predictions were [written first](/simcap/a/2026-12-23-general-model-plan.md).

- **On new people doing new things, our models score below a fixed guess.** 16 % against 28 %. Bets 11 to 15 did not change that.
- **One still reading cannot tell most hands apart.** If every hand is equally likely, a look-up is right 11 % of the time. (Corrected the same day: this said “the best possible answer”. It is [an estimate, not a limit](/simcap/a/2026-12-28-dependence-v1.md).) So what the model expects hands to do matters a great deal.
- **Making hands from overlapping rules beats today's mix, and beats copying recordings.** On new people a perfect look-up gets 33 % from the rules, 23 % from recordings and 21 % from today's mix.
- **It can be done as we train.** The simulator now makes whole batches at once and gives the same readings as before.
- **Three small pilots trained this way all beat bet 15+ on real people,** by 12 to 17 points. The best balance so far mixes a third overlapping rules, a third every hand and a third deliberate hands. It still loses 10 points on clear gestures.

## The fixed tests
One score for all: all five fingers within .2 at once.

- **People:** recorded hands of people no model has trained on. Six from KIN-MUS doing daily activities, and eleven new ones from [Ninapro](https://zenodo.org/records/3480074) doing 31 set movements and grasps.
- **Every hand:** all 243 patterns (each finger straight, part-way or curled) equally often, from any to any. 240 one-minute sessions.
- **Gestures:** the 19 named ones, such as fist, point and two. Not new, but added to these tests after the second pilot (below).

```chart
{"type":"bars","title":"The models on the fixed tests","unit":"% of readings with all five fingers right","series":["bet 11","bet 14","bet 15+","always one fixed guess"],"rows":[["people, daily activities",21.0,27.1,32.0,20.2],["people, new movements",15.2,13.8,15.8,27.5],["every hand",9.0,16.4,19.0,1.6]],"note":"Two trained models each. Counting each pattern the same, every hand is 8, 16 and 18."}
```

**Why new people score so low:** for a third of the time all their fingers are part-way bent, as a resting hand is. In our training that is 5 % of the time. The fixed guess is that resting hand.

**How sure:** each new person's glove was set by their own flat hand (0°) and fist (taken as 80° at the knuckle and 100° at the middle joint). With a smaller fist (70° and 81°) bet 15+ gets 22 %, still under the guess (27 %). One of twelve people was left out for a finger sensor that hardly moved. Range over people: 13 to 19 %.

## The map
For each pattern: the wearing known, the hand still, and 80 000 hands spread evenly to look the reading up in. 16 wearings.

```chart
{"type":"bars","title":"Can one sensor tell the whole hand?","unit":"% right, by how many fingers are part-way bent","series":["best look-up, one still reading","bet 15+, hand held still"],"rows":[["none",19.9,26.3],["one",13.2,17.3],["two",8.7,14.7],["three",5.9,14.5],["four",3.8,19.5],["all five",5.2,34.1]],"note":"Every pattern counts the same."}
```

- **Only 8 of 243 patterns are right half the time.** Mostly straight hands with the little or ring finger bent. 154 are right less than 1 time in 10.
- **Bet 15+ already beats the look-up,** 17 % against 11 %, though it is not told the wearing. It also has movement, memory and habits to go on.
- **Only 7 patterns are clearly under-trained** (the look-up ahead by 15 points or more). So giving hard patterns more weight, step 4 of [the plan](/simcap/a/2026-12-27-training-mix-v1.md), can bring little.

## Which hands should it expect?
A look-up's library stands for a model that has learnt one mix perfectly. So the mixes can be compared before training on any. 12 wearings, 60 000 hands each.

```chart
{"type":"bars","title":"What each mix could give","unit":"% right for a still reading, the wearing known","series":["people, daily activities","people, new movements","every hand"],"rows":[["today's mix",24.6,21.0,4.8],["overlapping rules",35.6,33.1,4.7],["recordings (16 other people)",54.3,22.8,2.4],["rules and recordings",53.1,29.3,4.1],["every hand evenly",9.9,4.2,14.4]]}
```

- **Overlapping rules beat today's mix on both sets of people** in all 12 wearings, by 11 and 12 points, and lose nothing on every hand.
- **Recordings help only with more of the same.** They are far ahead on the activities they came from, and 10 points behind the rules on new movements.
- **No mix is good at everything.** With one sensor, expecting likely hands costs unlikely ones.

## Could our rules make real motion?
A 2-second clip of a real person counts as covered if one of our clips is as near to it as people's clips are to each other.

| | People, daily activities | People, new movements | Our own clips that look like a person's |
|---|---|---|---|
| Today's rules | 85 % | 74 % | 17 % |
| Overlapping rules | 88 % | 69 % | **36 %** |
| Other people's recordings | 98 % | 70 % | |
| Today's rules, all 68 000 stored clips | 94 % | 86 % | |
| Overlapping rules, 200 000 clips | **98 %** | **89 %** | |

So real motion mostly *is* inside what our rules can make, and was already. What differs is how often. More hands also cover more, which is the case for never stopping at a fixed set.

## Hands made as we train
`devtools/simcap_live.py` draws a wearing, a movement and the readings for a whole batch from one seed.

- **Movement is layers that overlap,** each with its own timing: the whole hand together, each finger alone, how each finger shares its bend between joints, and a slow turn between together and alone. Targets are an end, anywhere, or that session's own resting hand. Every session draws its own pace and shares.
- **The knobs are one short list:** 12 for movement and 27 for the wearing. That list, a seed and a count replace the stored set.
- **Checked:** 40 wearings and 6000 readings through both simulators. The finger stops are the same. The magnetic readings differ by .03 µT or less in 99 % of values and .15 at most (a sensor step is .1).
- **Cost:** on one core of this processor, making a batch takes about 0.7 of the time training on it takes. On a graphics card it is not measured yet.
- **Validation stays fixed.** The tests above are stored once and never drawn again, and the recorded people are never trained on. Because no training hand is seen twice, the training loss is itself a score on new hands.

## The pilot: training on them
Both bet 15+ models went on for 600 small steps on this processor, on hands from the overlapping rules only. That is 14 400 half-minutes, under 1 % of a full run. No recorded motion was used.

```chart
{"type":"lines","title":"The pilot, step by step","x":"steps","y":"% of readings with all five fingers right","min":0,"max":60,"dots":true,"series":[{"name":"people, daily activities","slot":1,"points":[[0,32.0],[100,47.9],[200,47.6],[300,47.6],[400,47.2],[600,47.6]]},{"name":"people, new movements","slot":2,"points":[[0,15.8],[100,32.0],[200,32.4],[300,31.9],[400,31.9],[600,33.0]]},{"name":"every hand","slot":3,"points":[[0,19.0],[100,11.8],[200,12.1],[300,12.2],[400,12.4],[600,11.6]]},{"name":"the hands it trains on (all new)","slot":4,"points":[[0,17.8],[100,29.9],[200,30.9],[300,31.5],[400,31.4],[600,32.3]]}],"note":"Mean of two models. Every hand is on a third of its sessions from step 100 to 400. The training loss fell from 9.9 to 5.4."}
```

- **Every person gained:** 12 to 24 points for each of the eleven new ones, 10 to 23 for each of the six others. The two models agree within a point.
- **It came in the first 100 steps and then stopped.** So this is not a new skill. The model already read the sensor well enough, and changed what it expects.
- **By its own rules** it passed on people (3 points or more) and failed on every hand (a loss of 3 at most).

## Three mixes
Two more pilots of 200 steps, each with its rules [written first](/simcap/a/2026-12-23-general-model-plan.md).

```chart
{"type":"bars","title":"What each mix gives, trained","unit":"% of readings with all five fingers right","series":["bet 15+, before","overlapping rules only","half rules, half every hand","a third each, with deliberate hands"],"rows":[["people, daily activities",32.0,47.6,46.5,45.8],["people, new movements",15.8,33.0,28.6,27.5],["every hand",19.0,11.6,21.7,20.8],["gestures",66.1,28.6,34.4,55.8]],"note":"Mean of two models each. One fixed guess gets 20, 28, 2 and 16. Our old mixed test: 44, 23, 31 and 36."}
```

- **All 17 people gained in every pilot.** On average 12 to 17 points for the eleven new ones and 14 to 16 for the other six.
- **On new movements the bar is still low.** Only the rules alone are clearly above the fixed guess (28 %). A third each only equals it.
- **Half and half passed its rules,** with every hand better than before. But gestures, which the rules did not cover, fell from 66 to 34 %. Fingers dead straight or tightly curled are rare in both of its parts. That is why gestures are now a fixed test.
- **A third each failed by its rules.** Gestures lost 9 and 12 points in the two models, where 5 was allowed. The other three tests held.
- **Hard hands lose in all of them:** the 22 of the first sealed set go from 28 to 8, 10 and 16 %.

These pilots move what the model expects. Whether a full run also adds skill, and wins the gestures back, is what a paid run would show.

## Predictions against results
| | Predicted | Found |
|---|---|---|
| Bet 15+ on the new people | 28 % | **16 %** |
| One fixed guess there | 15 % | **28 %** |
| Every hand, bets 15+, 14, 11 | 25, 20, 9 % | 18, 16, 8 % |
| Map, average | 18 % | 11 % |
| Patterns at 50 % or more, and under 10 % | 25 and 120 | 8 and 154 |
| Today's rules cover | 35 % of clips | **85 and 74 %** |
| Making hands | under a tenth of training time | 0.7 of it, on a processor |
| Readings within .1 µT | yes | in over 99 % of values |
| Rules only: new people, daily, every hand | 24, 35, 16 % | 33, 48, 12 % |
| Half and half: the same three | 28, 43, 17 % | 29, 46, 22 % |
| A third each: the same three, and gestures | 26, 43, 20 and 55 % | 27, 46, 21 and 56 % |

## What this changes in the plan
1. **Tests:** done. Four of them: people daily, people new, every hand, gestures.
2. **Map:** done.
3. **Mix:** a third each, made as we train, in one full run. It replaces "half recorded, half every hand": the recordings stay a test.
4. **Weights:** dropped, unless the full run leaves patterns the map says can be told apart.
5. **Syllabus:** now a schedule for the knobs, such as ring fit from perfect to worn. Still last, and one run.

## Limits
The sensor, rings and puck are simulated throughout. The ranges of the new rules were chosen after seeing summary figures of both sets of people, though no recording was fitted or trained on. A look-up sees one still reading, so it is a guide to a mix, not a forecast of a trained model. The thumb of both gloves is only roughly matched to ours.

Repeat: `devtools/simcap-tests.py` (the tests), `simcap-map.py`, `simcap-mixes.py`, `simcap-cover.py`, `simcap-live-check.mjs` with `simcap-live-check.py`, and `simcap-live-pilot.py`.
