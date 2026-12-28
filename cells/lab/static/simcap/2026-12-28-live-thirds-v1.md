# Bet 16: the full run on hands made as we train

28 December 2026 · @c15r/lab · Claude (Claude Code session). SYNTHETIC_EXECUTED sensor; the recorded motion is real. Two models, about $2.40 on Modal. [Numbers](/simcap/a/2026-12-28-live-thirds-v1.json). Rules and predictions were [written first](/simcap/a/2026-12-23-general-model-plan.md).

- **It failed by its own rules, narrowly.** People in new movements reached 29 % where 30.5 was needed, and one of the two models missed on gestures by half a point.
- **It did add skill.** On every hand equally often it is right 33 % of the time, against 19 before and 26 predicted. It was still rising in the last quarter of the run.
- **That skill does not reach real people.** Their scores jumped in the first pass and then stayed almost flat for nineteen more. More of the same training is unlikely to move them.
- **Over a third of what is missing on people is a steady error for each finger,** the same all minute. Showing the model a flat hand and a fist first takes some of it away, with no training.
- **On ten people nobody had scored on it gets 21 %, against 12 % for bet 15+ and 15 % for a fixed guess.** The gain is real. It is well short of the 30 % predicted.
- **The flat hand and fist helped the ten as well:** 20 to 26 %.

## The run
One change from bet 15+: the hands. A third overlapping rules, a third every hand, a third deliberate hands, all made on the graphics card and none seen twice. It went on from bet 15+'s last pass for 20 passes of 533 steps, about 2 million half-minutes for each model. The model is the last pass; nothing was picked by a score.

```chart
{"type":"lines","title":"Loss, pass by pass","x":"pass","y":"loss (lower is better)","min":5,"max":14,"dots":true,"series":[{"name":"training, on hands never seen before","slot":1,"points":[[1,9.36],[2,8.28],[3,8.01],[4,7.81],[5,7.67],[6,7.53],[7,7.42],[8,7.29],[9,7.17],[10,7.04],[11,6.91],[12,6.8],[13,6.69],[14,6.6],[15,6.49],[16,6.4],[17,6.34],[18,6.29],[19,6.23],[20,6.23]]},{"name":"validation, on 120 fixed minutes","slot":2,"points":[[0,13.47],[1,8.04],[2,7.65],[3,7.42],[4,7.33],[5,7.11],[6,7.0],[7,7.01],[8,6.76],[9,6.68],[10,6.55],[11,6.45],[12,6.38],[13,6.22],[14,6.13],[15,6.01],[16,5.9],[17,5.9],[18,5.84],[19,5.82],[20,5.82]]}],"note":"Mean of two models. Pass 0 is bet 15+. Training is higher because it is averaged over the pass, while the model was still changing."}
```

Both still fall at the end, and validation never turns up. With hands that are never repeated there is nothing to learn by heart.

## The fixed tests, pass by pass
```chart
{"type":"lines","title":"Skill rises, people do not","x":"pass","y":"% of readings with all five fingers right","min":0,"max":70,"dots":true,"series":[{"name":"people, daily activities","slot":1,"points":[[0,32.0],[1,47.8],[2,49.1],[3,47.2],[4,48.0],[5,48.6],[6,48.4],[7,48.5],[8,47.9],[9,48.9],[10,48.4],[11,47.2],[12,46.5],[13,48.6],[14,48.2],[15,47.8],[16,48.1],[17,48.5],[18,48.2],[19,48.7],[20,48.4]]},{"name":"people, new movements","slot":2,"points":[[0,15.8],[1,26.8],[2,26.5],[3,28.0],[4,28.4],[5,29.3],[6,27.5],[7,26.5],[8,29.2],[9,28.4],[10,26.7],[11,30.5],[12,29.4],[13,29.7],[14,29.2],[15,29.0],[16,30.0],[17,29.0],[18,29.5],[19,29.4],[20,29.4]]},{"name":"every hand","slot":3,"points":[[0,19.6],[1,24.2],[2,25.0],[3,25.5],[4,25.1],[5,26.2],[6,27.4],[7,27.5],[8,27.9],[9,28.8],[10,29.3],[11,30.2],[12,30.8],[13,31.6],[14,32.0],[15,32.7],[16,33.1],[17,33.6],[18,33.8],[19,33.9],[20,33.9]]},{"name":"gestures","slot":4,"points":[[0,66.1],[1,52.5],[2,53.0],[3,54.0],[4,48.1],[5,55.0],[6,55.2],[7,47.9],[8,54.4],[9,54.0],[10,51.4],[11,58.9],[12,58.0],[13,57.0],[14,57.6],[15,60.4],[16,56.8],[17,61.2],[18,61.8],[19,61.2],[20,61.4]]}],"note":"Mean of two models. Scored after the run, so no pass was chosen by them. Every hand is on a third of its sessions here."}
```

- **People:** the whole gain came in the first pass, as in the small pilots.
- **Every hand:** 24 to 34 %, a steady climb. This is what the pilots could not show.
- **Gestures:** fell at once, then won back most of the loss in the second half.

## Against the prediction and the pass mark
| All five fingers right | Bet 15+ | One fixed guess | Predicted | Pass mark | Model 1 | Model 2 | |
|---|---|---|---|---|---|---|---|
| People, daily activities | 32 % | 20 % | 49 % | 45 % | 47.5 % | 49.2 % | passed |
| People, new movements | 16 % | 29 % | 31 % | 30.5 % | 29.2 % | 29.6 % | **missed** |
| Every hand | 19 % | 2 % | 26 % | 22 % | 32.8 % | 33.0 % | passed |
| Gestures | 66 % | 16 % | 62 % | 61 % | 60.4 % | 62.4 % | **one missed** |
| Our old mixed test | 44 % | | 43 % | | 31.6 % | 32.3 % | far below the prediction |
| 22 hard hands | 28 % | | | | 25.6 % | 20.0 % | |

- **All eleven new people gained,** but one (person 69) by only a point or two.
- **The fixed guess is a little better than we said.** A finer search finds a resting hand that is right 28.7 % of the time on new movements, not 27.5. So on new movements this model is level with never moving at all, by this score.
- **The old mixed test fell from 44 to 32 %.** Those sessions follow the habits of the old training mix, which this run no longer sees.

## Ten people nobody had scored on
The three mixes were chosen after seeing the tests, so ten more people from [Ninapro](https://zenodo.org/records/3480074) were prepared the same way and opened once, after the run. How they would be scored was written down first.

```chart
{"type":"bars","title":"Ten unseen people, new movements","unit":"% of readings right","series":["bet 15+","bet 16","one fixed guess"],"rows":[["all five fingers",12.2,20.7,14.9],["four fingers, no thumb",19.0,36.1,22.9]],"note":"Mean of two models, 60 one-minute sessions. Predicted for bet 16: 30 and 48. One fixed guess for each row."}
```

- **All ten gained** on the average of the two models, by 1 to 17 points.
- **Most of the prediction failed.** It is above its own fixed guess, by 6 points. But it is not at 30 %, not within 3 points of the first eleven people, and four fingers give 36 %, not 48.
- **These ten are harder.** The fixed guess does worse on them too, 15 % against 29: their hands rest less in one shape.
- **Who they are:** the first ten in number order whose glove passes our check: 1, 2, 5, 7, 8, 10, 11, 14, 16 and 17. People 4 and 13 have a finger sensor that hardly moves.

## Why people stay flat
Free checks on the eleven new people already opened, made after the result.

```chart
{"type":"bars","title":"Which fingers are right, new movements","unit":"% of readings within .2","series":["bet 15+","bet 16","one fixed guess"],"rows":[["thumb",57,56.5,57.9],["index",77,85,59.7],["middle",65.5,80.5,66.3],["ring",60,75.5,59.1],["little",43,59.5,56.7],["four fingers, no thumb",24.7,48.3,41.2],["all five",15.8,29.4,28.7]],"note":"Mean of two models. One fixed guess for each row."}
```

- **The thumb is no better than a guess,** before and after. Part of that may be the test: this glove data has no true zero for the thumb, so we assumed its scale. Without the thumb, bet 16 is right 48 % of the time, against 25 for bet 15+ and 41 for a fixed guess.
- **The model follows movement well but sits off level.** Within a minute its fingers rise and fall with the real ones (middle correlation .76 to .90; thumb .50). Take out one steady error for each finger and session, and all five are right 55 % of the time instead of 29 (on the ten, 50 instead of 21). That uses the answers, so it is a ceiling, not a score.
- **On every hand the same step brings only a point.** Those sessions keep passing through straight and curled, which shows the model how the rings sit. People keep their fingers part-way for two thirds of the time and show it much less.
- **So we showed it.** The same sessions, each opening with that person's own flat hand, fist and flat hand (7 seconds). Nothing was trained.

```chart
{"type":"bars","title":"Opening with a flat hand and a fist","unit":"% of readings right, seconds 10 to 60","series":["as recorded","after a flat hand and a fist"],"rows":[["bet 15+, all five",16.2,18.3],["bet 16, all five",29.7,34.1],["bet 16, four fingers",48.6,53.0],["bet 16, all five, the ten unseen",20.2,25.9]],"note":"Mean of two models. The first three rows are the eleven people already opened. Predicted for bet 16: 34 and 56, and 4 points more for the ten."}
```

- **It is uneven:** 15 of the 21 people gained, four of them by 14 to 20 points, and six lost up to 5.
- **Correcting its answers with a straight line** through the known flat hand and fist made them worse (26 %, predicted 38). The errors in between do not lie on that line.
- **Ruled out:** how a finger shares its bend between the knuckle and the middle joint. Our rules cover the range people use, and the misses do not follow it.

## What this means
1. **More of this training is not the next step.** It still teaches unlikely hands, but its last nineteen passes brought people next to nothing.
2. **The next question is the start.** When the puck goes on, open the hand flat, close it, open it: 7 seconds. It helped with no training at all. Training on sessions that begin that way would teach the model to use it. A small free pilot can test that before any money is spent.
3. **People need a second line in the tests:** four fingers without the thumb, wherever the thumb's true bend is assumed. All five stays the main score.
4. **The model in the scene stays bet 15+,** since this one did not pass.

## Limits
The sensor, rings and puck are simulated throughout. The three mixes were chosen after seeing these tests, which is why ten more people were opened. The opening flat hand and fist were placed in the recorded paths by us; the bends are that person's own glove at those two poses, on the same assumed scale as the rest of the test. One of the two models was stopped by Modal after pass 10 and went on from its saved state.

Repeat: job `devtools/simcap-jobs/live-thirds-v1.json`, trainer `devtools/simcap-live-train.py`, tests `devtools/simcap-tests.py`. Every pass of both models is kept on the volume.
