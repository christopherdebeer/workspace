# Look-alike readings: what one sensor cannot tell

29 December 2026 · @c15r/lab · Claude (Claude Code session). SYNTHETIC_EXECUTED: everything here is simulated. Free, no training. [Numbers](/simcap/a/2026-12-29-collisions-v1.json). The questions, predictions and rules were [written first](/simcap/a/2026-12-23-general-model-plan.md).

- **Every hand has look-alikes:** other hands that give the sensor exactly the same reading, with at least one finger clearly different.
- **Half a minute of movement does not settle it.** In 8 of 8 recordings, a different movement on a differently worn device explains the whole trace.
- **The rings are not the main reason.** Told exactly how everything is worn, the search still finds a wrong movement that fits.
- **Today's model already gets most of what we think is there:** 34 to 44 %, where a hopeful calculation of the best possible gives 38 to 47.
- **So neither teaching the model the wearing nor fixing the rings is the next step.** Each would bring 1 to 3 points.
- **Uneven magnets looked promising, and are not.** A weaker one on the index and a stronger one on the little finger gave 5 points by the same calculation. A trained model tried it the same day and [found today's magnets about the best](/simcap/a/2026-12-29-magnet-judge-v1.md).

The score is all five fingers within .2 at once. **Collision:** two hands with the same reading and some finger more than .2 apart.

## See it
![Four different hands, one reading: three fingers up, and three look-alikes, rings worn the same way](/simcap/a/2026-12-29-collisions-scene.jpg)

These are from the [One sensor scene](/simcap?view=single&pose=three&alike=on). The rings sit the same way in all four, and the readings agree to .3 µT. Redder fingers are further from the first hand. **Press Alike** in the scene to find look-alikes for any moment.

## How far one gesture's reading moves
![Ten gestures, each worn 300 ways](/simcap/a/2026-12-29-collisions-gestures.png)

- **How the device is worn moves the reading further than changing gesture does.** So one still reading, compared with other wearers', names the right one of ten gestures 69 % of the time, and of nineteen 51 %.
- **Open hands** are weak and close together: flat and spread are mistaken for each other.
- **Closed hands** go off the sensor's scale: fist in 98 % of wearings, thumb up in 96, pointing in 45. Those three and “thumb and index” are what gets mixed up.

## Which fingers collide
Now the wearing is known exactly. 1944 hands of each kind, 16 wearings, up to 100 look-alikes a hand.

![Each finger's bend against the bend of the hands that read the same](/simcap/a/2026-12-29-collisions-fingers.png)

```chart
{"type":"bars","title":"How often a look-alike has this finger wrong","unit":"% of look-alikes with the finger more than .2 away","series":["any hand at all","hands from our training motion"],"rows":[["thumb",54.7,50.0],["index",28.5,19.4],["middle",43.8,31.2],["ring",52.5,40.7],["little",63.4,51.7]],"note":"All of these give the same reading as the true hand, and are worn the same way."}
```

- **All but 0.3 % of hands collide.** Of their look-alikes, 95 % have a finger clearly wrong, or 85 % among hands from our training motion.
- **A stricter count gives the same answer** (added after a review). One answer can be within .2 of two hands that are up to .4 apart, so only look-alikes further apart than .4 rule out every single answer. 99.9 % of any hands, and 97.9 % of hands from our training motion, have one of those too. They are 76 and 52 % of all look-alikes.
- **A curled index is the one thing a reading settles:** it is wrong in 6 to 12 % of look-alikes then. It sits closest to the sensor and drowns out the rest, so the ring and little fingers get a little worse.
- **The thumb is as open as the ring finger.** That was not expected.
- **The best single answer** from one still reading has all five right for 11 % of any hands, and 29 % of training hands.

## Does movement settle it?
A search looks for a hand and a wearing that explain a 30-second recording. It sees the readings and how our hands usually move, nothing else.

![Two different half-minutes, one trace](/simcap/a/2026-12-29-collisions-twins.png)

| What the search is told | Recordings it explains | Left over, median | Its hand is right |
|---|---|---|---|
| nothing | 8 of 8 | 1.0 µT | 13 % |
| nothing, but it starts at the true hand | 8 of 8 | 0.9 µT | 26 % |
| the first 7 s: flat hand, fist, flat hand | 8 of 8 | 1.2 µT | 13 % |
| exactly how everything is worn | 8 of 8 | 0.6 µT | 22 % |
| the whole movement | 8 of 8 | 1.8 µT | given |

- **The wrong hand is no worse an answer.** In 6 of 8 recordings it is also the more ordinary one, by our own rules for hands and wearings, than the best answer found near the truth.
- **It ends at another hand even when it starts at the true one.** There is no gap between them: the way from the true hand to its look-alikes is smooth, and the readings fit at every step.
- **With the whole movement known, the rings are found,** to about 1° and 1 mm. The information is there, but only for someone who already knows the movement.
- **The trained model beats these answers,** 43 % to 13 on the same recordings. It has learned how our hands move, and answers with the middle of what is possible. The search returns one possible story.

- **The motion sensor does not change this** (added after a review). The searches above saw the magnetometer only. Told also how the fingers push the puck, with the wrist's own turning known perfectly, a wrong movement still explains 8 of 8, and its hand is right 14 % of the time ([motion sensor](/simcap/a/2026-12-29-motion-sensor-v1.md)).

## What could be told about the rings
```chart
{"type":"bars","title":"How the rings are turned and slid: what can be told after 30 s","unit":"% of the variation explained","series":["calculated near the truth","found by the search"],"rows":[["ordinary movement",74,0],["after a flat hand, a fist and a flat hand",88,4],["all movement known",100,97]],"note":"0: no better than guessing the middle; the search's own figure for ordinary movement is below that. Trained models hold 8 to 10."}
```

**The calculation is far too hopeful here.** It passes both checks we had set for trusting it, but it only looks at hands close to the true one. The search finds quite different hands that it cannot see.

## How much is left to win
```chart
{"type":"bars","title":"Today's model and the best we think possible","unit":"% of readings with all five fingers right, training motion","series":["today's model","best possible, wearing unknown","best possible, wearing known exactly"],"rows":[["slow hands",34.1,37.8,39.9],["medium",36.7,41.9,44.3],["quick hands",43.8,46.9,50.5]],"note":"Six recordings at each speed, bet 16's first model. The best possible is the same calculation, hopeful in one way (above) and cautious in another: it knows only how much our hands move, not every habit a model can learn. An estimate, not a ceiling."}
```

```chart
{"type":"bars","title":"If the wearing never changed","unit":"% of readings with all five fingers right, today's models","series":["as usual","rings always the same","everything always the same"],"rows":[["21 new people",24.7,26.2,28.0],["daily activities",48.3,51.4,51.5],["hands of every kind",28.6,31.1,34.2]],"note":"Mean of bet 16's two models. The rings, or the rings, the puck and the hand, sit in the middle of their usual range, where a model that is told nothing does best. A model trained only for that might gain more; not tested."}
```

- **Rings that always sit the same way bring 1.6, 3.1 and 2.6 points,** 2.4 on average. By the calculation, 1.1 to 1.9.
- **Within 5° and 2 mm** already gives most of it (0.9, 1.9 and 2.1).

## A first look at a way out
Not in the plan: added after the result, to see what could make one reading hold more. The index drowns out the others, so what if the magnets are not all alike?

```chart
{"type":"bars","title":"Best possible with other magnets","unit":"% of readings with all five fingers right, wearing unknown","rows":[["all three times stronger",46.8],["all a third as strong",48.6],["as built",49.8],["little finger three times",52.4],["index a third",52.8],["index and middle a third",53.0],["index a third, little three times",54.8]],"note":"The calculation above, on 16 new recordings at medium speed. Trust the order more than the figures."}
```

- **It is the balance that helps, not the strength.** All stronger or all weaker brings nothing, and staying on the sensor's scale hardly matters.
- **The last one gained 7.7 points on one set of eight recordings and 2.4 on the other.** Knowing the whole wearing is worth 3.0 on the same sixteen.
- **Easy to build:** a third is a 6 × 1 mm disc in place of 6 × 3 mm. Three times is about 10 × 3 mm.
- **Since tested with a trained model, and wrong:** the index at a third gains nothing, and the whole pattern, within today's strengths, loses 5 points ([bet 17](/simcap/a/2026-12-29-magnet-judge-v1.md)).

## Predictions
| | Predicted | Found |
|---|---|---|
| Hands that collide | over 95 % | 99.7 to 100 % |
| Best fixed fingers | index and thumb | index only |
| A gesture named across wearers | 60 % | 69 % |
| Rings told: ordinary, after the opening, all known | 25, 30, 90 % | none, 4, 97 % |
| A twin recording exists | for ring and little | for every finger |

## What this means
1. **One sensor cannot tell how the rings sit from ordinary movement,** and hardly after a flat hand and a fist. By the rules that points to rings that always sit the same way. But the last rule overrides it: that is worth under 3 points, so the rings are not what to work on. If a ring is redesigned for other reasons, 5° and 2 mm are enough.
2. **Teaching the model the wearing is closed.** The pilot could not do it, and now we know why.
3. **More training of the same kind probably has little left to win:** 3 to 5 points on hands like those we train on, by an estimate with known faults both ways. Use it to rank ideas, not as a limit. New people are different, since there the model's idea of how hands move is wrong. That is still the larger gap.
4. **Done, no gain** ([bet 17](/simcap/a/2026-12-29-magnet-judge-v1.md)). It was proposed here as: find the best set of magnets, free, with this calculation and the look-alike search, on gestures and people's movements too. Only if it holds up there, one full training run with them.

## Limits
- Simulated throughout, and only one trained model was scored against the calculation.
- In the searches the thumb may pass through the fingers, in the recording too. Otherwise it flips from one side of a finger to the other, and no search gets past that.
- The search may be up to 1 % wrong on each reading, about how well the simulator itself is trusted. The recordings are 8, at one speed.
- “Best possible” is worked out for hands that move like our training hands.

- Every third reading was used. Quicker changes than that are not tested.

Corrected on 29 December after Astra's review: the stricter count and the motion sensor added, “little left to win” softened. The scene's search no longer stops when a hand brings a magnet too close to simulate.

Repeat: `devtools/simcap-collisions.py`, `simcap-tell.py`, `simcap-fixed-wearing.py`; pictures and numbers `simcap-collision-figures.py`, `simcap-alike-shot.mjs`; checks `simcap-collisions.test.py`, `simcap-alike.test.mjs`.
