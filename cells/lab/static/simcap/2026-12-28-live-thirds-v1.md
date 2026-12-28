# Bet 16: the full run on hands made as we train

28 December 2026 · @c15r/lab · Claude (Claude Code session). SYNTHETIC_EXECUTED sensor; the recorded motion is real. Two models, about $2.40 on Modal. [Numbers](/simcap/a/2026-12-28-live-thirds-v1.json). Rules and predictions were [written first](/simcap/a/2026-12-23-general-model-plan.md).

- **It failed by its own rules, narrowly.** People in new movements reached 29 % where 30.5 was needed, and one of the two models missed on gestures by half a point.
- **It did add skill.** On every hand equally often it is right 33 % of the time, against 19 before and 26 predicted. It was still rising when the learning rate ran out.
- **That skill does not reach real people.** Their scores jumped in the first pass and then stayed flat for nineteen more. More of the same training will not move them.
- **Half of what is missing on people is a steady error for each finger,** the same all minute. Showing the model a flat hand and a fist first takes some of it away, with no training.
@@FRESH1@@

## The run
One change from bet 15+: the hands. A third overlapping rules, a third every hand, a third deliberate hands, all made on the graphics card and none seen twice. It went on from bet 15+'s last pass for 20 passes of 533 steps, about 2 million half-minutes for each model. The model is the last pass; nothing was picked by a score.

```chart
{"type":"lines","title":"Loss, pass by pass","x":"pass","y":"loss (lower is better)","min":5,"max":14,"dots":true,"series":[{"name":"training, on hands never seen before","slot":1,"points":@@train_loss@@},{"name":"validation, on 120 fixed minutes","slot":2,"points":@@val_loss@@}],"note":"Mean of two models. Pass 0 is bet 15+. Training is higher because it is averaged over the pass, while the model was still changing."}
```

Both still fall at the end, and validation never turns up. With hands that are never repeated there is nothing to learn by heart.

## The fixed tests, pass by pass
```chart
{"type":"lines","title":"Skill rises, people do not","x":"pass","y":"% of readings with all five fingers right","min":0,"max":70,"dots":true,"series":[{"name":"people, daily activities","slot":1,"points":@@fixed_daily@@},{"name":"people, new movements","slot":2,"points":@@fixed_new@@},{"name":"every hand","slot":3,"points":@@fixed_every@@},{"name":"gestures","slot":4,"points":@@fixed_gestures@@}],"note":"Mean of two models. Scored after the run, so no pass was chosen by them. Every hand is on a third of its sessions here."}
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

@@FRESH2@@

## Why people stay flat
Free checks on the eleven new people already opened, made after the result.

```chart
{"type":"bars","title":"Which fingers are right, new movements","unit":"% of readings within .2","series":["bet 15+","bet 16","one fixed guess"],"rows":[["thumb",57,56.5,57.9],["index",77,85,@@g1@@],["middle",65.5,80.5,@@g2@@],["ring",60,75.5,@@g3@@],["little",43,59.5,@@g4@@],["four fingers, no thumb",24.7,48.3,41.2],["all five",15.8,29.4,28.7]],"note":"Mean of two models. One fixed guess for each row."}
```

- **The thumb is no better than a guess,** before and after. Part of that may be the test: this glove data has no true zero for the thumb, so we assumed its scale. Without the thumb, bet 16 is right 48 % of the time, against 25 for bet 15+ and 41 for a fixed guess.
- **The model follows movement well but sits off level.** Within a minute its fingers rise and fall with the real ones (middle correlation .76 to .90; thumb .50). Take out one steady error for each finger and session, and all five are right 55 % of the time instead of 29. That is a limit we cannot reach, not a score.
- **On every hand the same step brings only a point.** Those sessions keep passing through straight and curled, which shows the model how the rings sit. People keep their fingers part-way for two thirds of the time and show it much less.
- **So we showed it.** The same sessions, each opening with that person's own flat hand, fist and flat hand (7 seconds). Nothing was trained.

```chart
{"type":"bars","title":"Opening with a flat hand and a fist","unit":"% of readings right, seconds 10 to 60","series":["as recorded","after a flat hand and a fist"],"rows":[["bet 15+, all five",16.2,18.3],["bet 16, all five",29.7,34.1],["bet 16, four fingers",48.6,53.0]],"note":"Mean of two models, the eleven new people already opened. Predicted for bet 16: 34 and 56."}
```

- **Correcting its answers with a straight line** through the known flat hand and fist made them worse (26 %, predicted 38). The errors in between do not lie on that line.
- **Ruled out:** how a finger shares its bend between the knuckle and the middle joint. Our rules cover the range people use, and the misses do not follow it.

## What this means
@@MEANS@@

## Limits
The sensor, rings and puck are simulated throughout. The three mixes were chosen after seeing these tests, which is why ten more people were opened. The opening flat hand and fist were placed in the recorded paths by us; the bends are that person's own glove at those two poses, on the same assumed scale as the rest of the test. One of the two models was stopped by Modal after pass 10 and went on from its saved state.

Repeat: job `devtools/simcap-jobs/live-thirds-v1.json`, trainer `devtools/simcap-live-train.py`, tests `devtools/simcap-tests.py`. Every pass of both models is kept on the volume.
