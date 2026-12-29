# The training plan: what the model practises on, and how we choose it

29 December 2026 · @c15r/lab · Claude (Claude Code session). Written before any of it ran. The goal is the owner's: **one sensor, the full hand,** with the training data, its mix, its weights and its order done systematically. The device is settled ([bet 17](/simcap/a/2026-12-29-magnet-judge-v1.md)), so what is left is the training.

- **One number to choose by:** the average of four tests, all five fingers within .2 at once.
- **Choose on some people, prove on others.** So far we did both on the same 21.
- **Four questions, one at a time, each answered free on this machine first.** Then one paid run with what passed.
- **First question: how far can the model trust the motion sensor?** It leans on finger pushes nobody has measured, and on a wrist smoother than any real one.

## Where we stand
| | Bet 16 | One fixed guess |
|---|---|---|
| People, daily activities | 48 % | 20 % |
| People, new movements, first eleven | 29 % | 29 % |
| People, new movements, ten more | 21 % | 15 % |
| Every hand | 33 % | 2 % |
| Gestures | 61 % | 16 % |

- **People are the gap.** Nineteen of its twenty passes brought them almost nothing ([bet 16](/simcap/a/2026-12-28-live-thirds-v1.md)).
- **On our own hands little is left:** 3 to 5 points by [a rough estimate](/simcap/a/2026-12-29-collisions-v1.md).

## Every dial of the training
| Dial | Now, and where from | Verdict |
|---|---|---|
| **Movement** | a third overlapping rules, a third every hand, a third deliberate (our rules) | matters most. Only 36 % of the first third looks like a person's: **question 2** |
| **Mix** | a third each (three pilots) | trades people against rare hands: **question 3** |
| **Motion sensor: wrist** | slow waves, rough by 2 °/s sitting (assumed) | real ones 7 to 60: **question 1** |
| **Motion sensor: finger pushes** | one tissue model, .5 to 1.5 times (assumed anatomy) | never measured: **question 1** |
| Rings: turn, tilt, slip | ±15°, ±15°, ±8 mm (the owner's memory) | leave; told exactly, they are worth 1 to 3 points |
| Puck: place, turn, tilt | ±4 mm, ±20°, 5° (assumed, strap in place) | leave |
| Hand size and proportions | ±13 %, ±4 to 12 % (assumed) | leave; no effect seen |
| Earth, metal, walking | up to 25 µT, 60 % walk (assumed) | leave; taking them away changes under 1.5 points |
| Lost readings | 4 % (assumes our firmware fix) | leave until it runs on a puck |
| **Weights in the loss** | the same for every reading | dropped: only 7 of 243 patterns are under-trained ([map](/simcap/a/2026-12-28-live-hands-v1.md)) |
| **Order** | none, all ranges full from the start | **question 4,** last: other people's work finds little in it |

## The tests
| | To choose with | To prove with, once, at the end |
|---|---|---|
| People, daily activities | the 16 KIN-MUS people we never tested on | the six we always use |
| People, new movements | the twelve left in [Ninapro](https://zenodo.org/records/3480074) whose files are laid out like those of the 21: 19, 20, 22, 23, 25, 26, 70, 71, 73, 74, 76, 77 | the 21 of before, and ten more that are not even downloaded: the first ten of 29 to 67 whose glove passes |
| Every hand | new ones | the fixed set |
| Gestures | the 19, new sessions | the fixed set |

- **None of these people is ever trained on,** nor the 19 gestures.
- **Every test is read in an honest world:** wrists as rough as real ones, and finger pushes that vary far more (below). The world of before is still reported, as is the motion sensor switched off.
- **A person is left out** only if a glove sensor hardly moves, as before. That takes 19 and 26 out of the twelve, so ten choose.

## Question 1: how far to trust the motion sensor
**The honest world.** Each session draws its own:
- **Wrist:** also rough by 3 to 30 °/s, as real recordings are. The hand really turns, so the field and gravity feel it as well.
- **Finger pushes:** from none to twice the tissue model. One wearer in five has none. Every joint has its own strength, 0 to 2 times, and pushes partly another way.

**First, no training:** bet 16's two models and the bet 17 judge, which practised with the sensor silent half of the time, are read in it.
- *Predicted:* bet 16's average falls by 5 points, mostly on every hand. The judge falls by 2.

**Then a pilot.** Both bet 16 models go on for 300 small steps, 7200 half-minutes, in four ways. The hands are the same in all four.
| | Wrist and pushes | Motion sensor silent |
|---|---|---|
| A, as now | as now | never |
| B, silent | as now | half of the time |
| C, honest | honest | never |
| D, both | honest | half of the time |

- **Pass:** beats A by 2 points or more on the average of the four tests in the honest world, in both models, and loses at most 2 to A in the world of before. If more than one passes, the best goes on; B or C is preferred to D unless D is a full point better.
- **Fail:** the motion sensor stays as it is for the next full run.
- *Predicted, against A:* B +1.5, C +3, D +3. Without the sensor at all: B and D +2. In the world of before: B −1, C −2, D −2. People gain least, since they lean on the sensor least.
- **Added after Astra's review of 29 December, before any score of the pilot or the choosing tests was looked at:**
  - **Mechanics nobody has practised on,** two kinds. *Odd:* pushes as strong as the tissue model, in directions that have nothing to do with it. *Late:* honest pushes that lag by .1 to .6 s, with up to half fading within 2 to 10 s, as flesh does. **To pass, a way must also beat A on the average of these two, in both models.** Otherwise it has only learned another guess.
  - **No pushes at all, in either sensor.** The [earlier check](/simcap/a/2026-12-29-motion-sensor-v1.md) took them out of the motion sensor only, while the field still felt the puck move. Reported, not a rule.
  - **A fifth way, E:** rough wrists, and the puck never pushed. It says what the pushes are worth once they are uncertain. If C beats E by 3 points or more in the honest world, they are worth measuring on the real puck first. If by less than 1, they are only a nuisance. *Predicted:* C +2.
- **Not with the small practice model,** as first proposed: it scores the same with and without the motion sensor, so it cannot answer this.
- **Known limit:** a pilot shifts what a model relies on. It does not show how much a full run would win.

## After question 1, a free check: one answer or several?
Astra asks whether the model should keep a few possible hands instead of one. Many hands do explain the same readings. But our loss already rewards one wholly right hand over an average of several, so it may not be hedging. The check: how often is the true hand among the best three or five that fit the readings, and does bet 16's own answer fit them? 

Its rules, written before it ran (`simcap-several.py`; both bet 16 models, the four choosing tests, one reading a half-minute):
- **The best case for Astra's idea:** the check is told the wearing exactly, and the magnets' field without noise. If several hands do not help here, they will not on a real hand.
- **Several hands:** 64 are drawn from the model's own doubts, each is moved as little as possible until it fits the reading, and hands alike in every finger count once. **Worth building** if the best three hold the right hand 10 points more often than the best three of the same guesses *not* made to fit. More guesses alone always score higher, so that is what to beat. **Dropped** below 5 points.
- **One hand, corrected:** if moving the model's single answer until it fits gains 5 points or more, that step is worth a try of its own.
- **Is it hedging?** If the model averages hands that cannot all be right, its wrong answers will fit the reading no better than the same mistakes made on other readings.
- *Predicted:* the best three hold it 4 points more often than plain guesses, one hand corrected gains 3, and wrong answers fit twice as well as shuffled ones.

## Question 2: movements a person would make
- **Set the dials of the rules** (pace, how often fingers rest, rest part-way, move together, share bend between joints) so that a small network can no longer tell our clips from the choosing people's. No recording is trained on; only the dials are set.
- **Pilot:** those rules against today's, in the first third. **Pass:** 2 points on the two people tests, in both models, and at most 2 lost on the other two.
- **Made exact on 29 December, after a first look at how the two differ, before any dial was moved:**
  - **Dials are set on half of the choosing people, and judged on the other half** (every second person of each set: 8 and 5 people each). Otherwise the pilot would be marked on what set it.
  - **New rules are allowed where a dial is missing.** Three are, already: neighbouring fingers hang together like a chain, larger moves take longer, and neighbours share a bend between their two joints alike. They stay rules: a page of numbers, no stored movement, and no recording trained on.
  - **The small network** sees 8 seconds of the knuckles and middle joints of four fingers and the thumb's root. (The gloves measure no fingertip joint, and their spread and thumb are only indicative.) It learns on the first half's people and is asked about the other half's. At most three rounds of changing rules, each checked inside the first half only; the other half once, at the end.
  - *Predicted:* it tells today's movements from a person's 95 % of the time, the new ones 75 %. For half of the people against the other half, 55 %. (50 % is guessing.)
  - **Pilot as in question 1:** both bet 16 models, 300 small steps, the new movements in the first third against today's there; the other two thirds are the same hands. Honest world. **Pass:** the average of the two people tests, on the other half's people, up by 2 points in both models, and neither of the other two tests down by more than 2 on the mean of the models.
  - *Predicted:* daily activities +2, new movements +3, every hand and gestures −1 each.

## Question 3: the mix
- **Three shares of movements like a person's:** a third, half, two thirds; the rest split between every hand and deliberate hands. **Pick** the best average of the four tests, if it beats a third by 1 point in both models.
- **Made exact on 29 December, before any of it ran:**
  - **As question 2's pilot,** whose new movements are the third: both bet 16 models, 300 small steps, the same tests and people, honest world. Of 24 half-minutes a step, 8, 12 or 16 are movements like a person's. The rest are every hand and deliberate hands, half each. The larger shares only swap some of those rows; all others stay as they were.
  - **If both larger shares pass,** the better average goes on. If neither, a third stays.
  - *Predicted, against a third:* half: daily activities +.5, new movements +1, every hand −1, gestures −.5, so no change on average. Two thirds: +1, +2, −2, −1.5, again about none. So a third stays.

## Then one full run
Two models, about $2.40, asked for separately, with what passed. Prediction and pass mark first, loss and validation drawn pass by pass, then the proving tests once.
- **Bet 18, written on 29 December before it started.** The owner agreed to five passes, about $.60.
  - **One change from bet 16:** the first third of practice is [movements closer to a person's](/simcap/a/2026-12-29-lifelike-v1.md) in place of the overlapping rules. It goes on from bet 16's last pass, with its loss, step size and everything else, for 5 passes of 533 steps instead of 20. Two models. The last pass is the model.
  - **First test:** question 2's four, in the honest world, on the 13 people the dials never saw. **Pass:** the average of the two people tests up by 4 points on bet 16 in both models, and neither other test down by more than 2 on their mean. (The pilot, a fourteenth of one pass, gained 4.3.)
  - *Predicted* (bet 16, then this): daily activities 37.7, 39; new movements 19.7, 30; every hand 13.3, 14; gestures 24.1, 25.
  - **Proving test, once, whatever the first says:** ten people nobody has scored on, the first ten of Ninapro's 29 to 67 whose glove passes the rule used before. **Pass:** up by 3 points on bet 16 on the mean of the two models, and better for at least 7 of the ten. *Predicted:* 17, then 23, and 8 of ten.
  - **Longer is worth asking for** only if the people average still rises by a point or more from pass 3 to pass 5 in both models. *Predicted:* it does not.

## Question 4: the order, last
Only after that run: the same training with its ranges starting narrow and widening, against all at once. It needs full runs on both sides, so it costs as much again.

## Results
**Question 1: no way passes** ([note](/simcap/a/2026-12-29-honest-motion-sensor-v1.md)).
- Bet 16 falls from 34 to 25 % in the honest world. Predicted: a fall of 5 points.
- Honest practice gains 1.1 points there (2 needed), and loses 4.4 in the world of before (at most 2 allowed). The other two gain less.
- Finger pushes are only a nuisance as long as they are not measured.
- A model that learned to go without the motion sensor scores the same with it switched off.
- So training keeps the motion sensor as it is, and question 2 is next.

**Question 2: passes** ([note](/simcap/a/2026-12-29-lifelike-v1.md)).
- With movements closer to a person's in the first third, people never trained on go from 28.5 to 33 % on average (3.9 and 5.1 points in the two models; 2 needed). The other two tests lose nothing.
- Almost all of it is in new movements, +8.5 (predicted 3). Daily activities gain half a point (predicted 2).
- It rests on 13 people: drawing them again, the gain is between .9 and 7.4.
- A small network still tells them from a person's 91 % of the time (predicted 75; today's 95). So the aim of this question is only partly met.
- Question 3, the mix, is next.

**Question 3: a third stays** ([numbers](/simcap/a/2026-12-29-mix-v1.json)). The mix hardly matters, over the range we tried.

```chart
{"type":"bars","title":"More practice on movements like a person's","unit":"% with all five fingers right, honest world, mean of two models","series":["a third","half","two thirds"],"rows":[["people, daily activities",38.1,38.3,39.2],["people, new movements",27.9,27.4,28.5],["every hand",13.0,13.0,12.7],["gestures",24.2,24.9,25.3],["average of the four",25.8,25.9,26.4]]}
```

- **Neither larger share gains the point it needed.** Half gains .1 in both models, two thirds .7 and .6.
- **I predicted that a third would stay, but not why.** I expected people to gain and our other hands to lose as much. Hands of every kind lost only .3 (predicted 2), and gestures gained 1.1 (predicted −1.5).
- **Two thirds is probably a little better, really.** Drawing the people and hands again, it stays ahead by .4 to .9 points. That is too little to choose by, and a pilot this short may hide what a long run forgets.

```chart
{"type":"lines","title":"Validation: the average of the four tests","x":"training step","y":"% with all five fingers right","min":22,"max":28,"dots":true,"series":[{"name":"a third","points":[[0,23.7],[100,25.3],[200,25.6],[300,25.8]]},{"name":"half","points":[[0,23.7],[100,25.5],[200,26.3],[300,25.9]]},{"name":"two thirds","points":[[0,23.7],[100,25.2],[200,26.3],[300,26.4]]}]}
```

```chart
{"type":"lines","title":"Training loss","x":"training step","y":"loss, averaged over 30 steps","min":2,"max":7,"dots":true,"series":[{"name":"a third","points":[[15,5.81],[45,5.94],[75,5.67],[105,5.73],[135,5.69],[165,5.63],[195,5.56],[225,5.45],[255,5.33],[285,5.42]]},{"name":"half","points":[[15,4.95],[45,4.91],[75,4.62],[105,4.6],[135,4.57],[165,4.42],[195,4.45],[225,4.37],[255,4.21],[285,4.34]]},{"name":"two thirds","points":[[15,4.09],[45,3.73],[75,3.59],[105,3.49],[135,3.41],[165,3.29],[195,3.27],[225,3.03],[255,3.05],[285,3.13]]}],"note":"Movements like a person's are easier for the model, so the more of them, the lower the loss. Only the slope compares."}
```

**What this means for the full run: make it shorter.** In [bet 16](/simcap/a/2026-12-28-live-thirds-v1.md) people gained nearly all they ever did in the first of 20 passes, and the rest by the fifth. The other 15 only helped our own hands. So five passes should show nearly all there is for people, at about $.60 for two models instead of $2.40, and every pass is kept, so it can go on if people still gain at the end.

**Bet 18, the run: passes both tests** ([numbers](/simcap/a/2026-12-29-lifelike-run-v1.json)). About $.60, two models, 17 minutes.

*The proving test, once, on ten people nobody had scored on:*
- **19.5 to 26.3 % of readings with all five fingers right.** Up 6.2 and 7.4 points in the two models (3 needed), and better for all ten people (7 needed). Predicted: 17 to 23, and 8 of ten.
- **One hand that never moves scores 18 %.** So bet 16 was hardly better than not looking, and this is 8.5 points better. That is still about one reading in four.
- **It holds if the ten are drawn again:** 4.1 to 9.8 points.
- **Part of it is the thumb,** which the gloves measure poorly. On the four other fingers the gain is 3.6 points, and that could be chance (−2.2 to 9.3).

```chart
{"type":"bars","title":"The ten untouched people","unit":"% with all five fingers right, honest world, mean of two models","series":["bet 16","bet 18"],"rows":[["person 29",8.3,20.3],["person 30",13.1,20.2],["person 32",25.5,27.6],["person 35",17.2,18.6],["person 36",14.2,17.1],["person 37",20.0,32.4],["person 40",29.0,34.5],["person 41",26.7,42.4],["person 42",28.5,33.4],["person 43",12.5,16.3]]}
```

*The first test, on the 13 people of question 2:*

| All five right, % | Bet 16 | Bet 18 | Predicted |
|---|---|---|---|
| People, daily activities | 37.7 | 39.6 | 39 |
| People, new movements | 19.7 | 27.8 | 30 |
| Every hand | 13.3 | 12.7 | 14 |
| Gestures | 24.1 | 24.0 | 25 |
| Average | 23.7 | 26.0 | 27 |

- **It passes:** people gain 4.9 and 5.1 points (4 needed), and nothing else falls by more than .6.
- **The full run gave hardly more than the free pilot** (25.8). From pass 3 to pass 5 people gain .4 in one model and lose .3 in the other, so by the rule a longer run is not worth asking for.

```chart
{"type":"lines","title":"The four tests, pass by pass","x":"pass","y":"% with all five fingers right","min":0,"max":45,"dots":true,"series":[{"name":"people, daily activities","points":[[0,37.7],[1,37.2],[2,39.0],[3,37.7],[4,39.6],[5,39.6]]},{"name":"people, new movements","points":[[0,19.7],[1,29.2],[2,27.5],[3,29.6],[4,28.0],[5,27.8]]},{"name":"gestures","points":[[0,24.1],[1,24.9],[2,20.8],[3,24.4],[4,24.2],[5,24.0]]},{"name":"every hand","points":[[0,13.3],[1,12.1],[2,12.6],[3,11.9],[4,12.3],[5,12.7]]}]}
```

```chart
{"type":"lines","title":"Loss","x":"pass","y":"loss, mean of two models","min":4,"max":6,"dots":true,"series":[{"name":"training","points":[[1,5.66],[2,5.59],[3,5.35],[4,5.06],[5,4.85]]},{"name":"validation, new hands of the same kinds","points":[[0,5.72],[1,5.44],[2,5.07],[3,4.94],[4,4.56],[5,4.47]]}],"note":"The loss still falls at the end, and people stop gaining. What it goes on learning is our own hands."}
```

**A mistake in the new movements, found by Astra.** Fingers that should have moved together each began at their own random moment, so they were less alike than intended. Questions 2 and 3 and this run all used the flawed version. The gains stand, because they are measured on recorded people, but the match to people's movements was worse than it could have been. It is fixed and has a check. The dials have not been set again.

**One answer or several: not worth building yet** ([numbers](/simcap/a/2026-12-29-several-v1.json)).

```chart
{"type":"bars","title":"How often the right hand is among them","unit":"% of readings, average of four tests","series":["made to fit the reading","plain guesses"],"rows":[["the best one",26.5,23.6],["the best three",39.8,32.4],["the best five",46.9,39.4]],"note":"Honest world, 1440 readings, mean of two models. The model's own single answer is the best plain guess. The wearing is told exactly, so this is the best case."}
```

- **Three hands that fit lead plain guesses by 7 to 8 points.** 10 were needed to build it, and under 5 would have dropped it. Predicted: 4. It stays on the list.
- **In six readings of ten the right hand is not among the best three,** even in this best case. So it is not only a matter of choosing between hands.
- **Correcting the one answer gains 1 point** (5 needed). Making it fit the reading rarely makes it right.
- **It is mostly imprecise, not hedging.** Its wrong answers do not fit the reading. They fit 20 to 30 % better than the same mistakes on other readings; I had predicted twice as well.
