# DRAFT plan: one sensor, small bets

23 December 2026 · @c15r/lab · Claude (Claude Code session), at the owner's direction. Status: bet 1 passed 23 December ([.1036](/simcap/a/2026-12-23-variety-v1.md)); bet 2 missed ([.1419](/simcap/a/2026-12-23-setups-v1.md)); bet 3 got part of it back ([.1320](/simcap/a/2026-12-23-nostalls-v1.md)); bet 4 passed ([.1166](/simcap/a/2026-12-23-nostalls-long-v1.md)); bet 5 started 23 December. Third version: the owner prefers one sensor, and treats the GAMBIT recordings as informative, not as ground truth. How to run: `devtools/simcap-training.md`.

**Paused by the owner on 27 December** for [a review on one score](/simcap/a/2026-12-27-review-v1.md). No run starts until the way on is chosen. The goal is one sensor and the full hand. [The proposed next steps](/simcap/a/2026-12-27-training-mix-v1.md).

## Two fixed tests, a map, and hands made on the fly (27 December, free, written before it ran)
Approved by the owner, who also asked why the training hands are a fixed set at all, and not made as they are needed from rules and a seed; and said that real motion should look like something our rules could make, without narrowing the rules.
- **Test *People*:** recorded motion of people no model has trained on: the six of KIN-MUS, and new people from Ninapro doing 40 set movements and grasps. Prediction for bet 15+: 32 % on the first (known), **28 %** on the new ones, where one fixed guess gets 15 %.
- **Test *Every hand*:** all 243 patterns (each finger straight, part-way or curled) equally often, from any to any. Scored as the mean over patterns. Prediction: **25 %** for bet 15+, 20 % for bet 14, 9 % for bet 11.
- **The map:** for each pattern, how often the best look-up is right on a still reading, the wearing known, hands spread evenly over the patterns. Prediction: **18 %** on average; 25 patterns at 50 % or more; 120 under 10 %. Bet 15+ beats the look-up on most patterns, as it also sees the movement.
- **Reading the map:** a pattern the look-up gets right far more often than the model (15 points) is worth more training. One that both get wrong needs something other than training.
- **Is real motion something our rules could make?** For each recorded 2-second clip, the distance to the nearest of our clips, against the distance to the nearest clip of *other people*. Covered means no further than 95 % of people are from each other. Prediction: today's rules cover **35 %** of recorded clips.
- **Made on the fly:** training uses about 600 one-minute sessions a second; the present generator makes under 3 a second on one core. Prediction: written for the graphics card, the same simulator costs less than a tenth of the training time, and gives the same readings to within .1 µT.

### A free pilot of hands made on the fly (28 December, written before it ran)
On this container's processor, no cost. Both bet 15+ models go on for 600 small steps (24 half-minutes each, step size 3e-4 falling to nothing, the same loss), on hands made as they go from the overlapping rules of `simcap_live.py`; none is seen twice, and no recorded motion is used. A pilot: 14 400 half-minutes, where a full run of 20 passes has about 2 million.
- **Prediction:** *People* (Ninapro) from 16 % to **24 %**, still under the fixed guess (28 %); *People* (KIN-MUS) from 32 % to 35 %; *Every hand* from 18 % to 16 %; our old mixed test from 44 % to 35 %.
- **Pass:** both sets of people rise by 3 points or more in both models, and *Every hand* loses no more than 3. Then the mix run should be made this way. **If people do not rise:** the mix is not what holds the model back on real movement, and the plan's third step changes.

**Result (28 December): passed on people, failed on every hand.** New people 16 to 33 %, daily activities 32 to 48 %, every hand 19 to 12 %, the old mixed test 44 to 23 %. All of it came in the first 100 steps ([note](/simcap/a/2026-12-28-live-hands-v1.md)).

### A second free pilot: half and half (28 December, written before it ran)
The same, for 200 steps, with one change: half of each batch is every hand evenly, from any to any (`simcap-tests.py`, other seeds than the test's), the other half the overlapping rules.
- **Prediction:** new people **28 %**, daily activities 43 %, every hand **17 %**.
- **Pass:** new people above the fixed guess (27.5 %) and every hand within 3 points of bet 15+ (16 % or more), in both models. Then this is the mix to train in full.

**Result (28 December): passed.** New people 29 %, daily activities 46 %, every hand 22 %, all above bet 15+. But a test that was not in the rules fell: the 19 named gestures, 66 to 34 % (29 % after the first pilot). Fingers dead straight or tightly curled are rare in both kinds of new hands. So *Gestures*, those 19 and never trained on, joins the fixed tests.

### A third and last free pilot: a third of each (28 December, written before it ran)
The same 200 steps, with a third of each batch from the overlapping rules, a third every hand evenly, and a third the deliberate hands of today's training (`widePose`, the `linked` kind).
- **Prediction:** new people **26 %**, daily activities 43 %, every hand 20 %, gestures **55 %**.
- **Pass:** at least 8 points ahead of bet 15+ on both sets of people, and at most 5 behind it on every hand and on gestures, in both models.

**Result (28 December): failed, narrowly.** New people 27 %, daily activities 46 %, every hand 21 %, gestures 56 %: the prediction held on all four. Both sets of people are 12 to 14 points up and every hand 2, but gestures lost 9 and 12 points in the two models where 5 was allowed. The best balance of the three ([note](/simcap/a/2026-12-28-live-hands-v1.md)).

## Bet 16: one full run on hands made as we train (28 December, written before it ran)
**Question:** the pilots moved what the model expects. Does a full run also add skill, and win the gestures back?

- **One change from bet 15+:** the hands. A third overlapping rules, a third every hand, a third deliberate hands, all made as it trains and none seen twice. Network, loss, batch, learning rate and its slow start stay.
- **Start:** bet 15+'s last pass, with its optimiser. Two models. 20 passes of 533 steps, about 2 million half-minutes each. No stored set is made or moved.
- **Cost:** the owner raised the limit to $23 for this run; about $19.50 is spent. First a timing job, a few cents. If 20 passes would not fit 90 minutes a model, fewer passes, decided from the timing alone. The run also times itself and stops if it is too slow.
- **Timing (28 December, before the run):** a step takes .16 s to train on an L4 and .12 s on an A10, but making its hands took .48 and .32 s. Two thirds of that was one part sending the card many tiny jobs. It now sends few large ones, with every reading the same. So all 20 passes stay, on an A10, which does the same work for less money. The limit became 73 minutes a model, $1.35 each, and 80 minutes all in.
- **Curves:** every pass, the loss and its four parts on new hands and on a fixed validation set of 120 minutes (40 of each kind). The four fixed tests are scored on the kept passes afterwards.
- **The model is the last pass.** Nothing is picked by a score.
- **Prediction:** people daily **49 %**, people new **31 %**, every hand **26 %**, gestures **62 %**, the old mixed test 43 %.
- **Pass, in both models:** people new 30.5 % or more (3 above the fixed guess), people daily 45 %, every hand 22 %, gestures 61 % (5 below bet 15+).
- **Ten people nobody has scored on:** the three mixes were chosen after seeing the tests, so ten more people from Ninapro are prepared the same way and opened once, for bet 15+ and this run together. Prediction: 30 %, within 3 points of the other new people, and above their own fixed guess.
- **Added after the run, before the ten were opened (28 December):** on the first new people, the thumb scored no better than a guess in every model, and its true bend there rests on our own assumed scale. So the ten are also scored on the four fingers without the thumb. Prediction: 48 %, against 25 % for bet 15+. All five fingers stays the main score.
- **Also added before opening them:** two of the first ten people in number order (4 and 13) have a finger sensor that hardly moves, so the next two (16 and 17) take their places, as the rule says. And one more score: the same sessions, each opening with that person's own flat hand, fist and flat hand (7 seconds). On the first new people that lifted this run from 30 to 34 % with no training. Prediction for the ten: 4 points more than without it, over seconds 10 to 60.
- **If it fails:** on gestures only, the shares of the mix are next. On people, the ranges of the rules. If every hand and gestures stay where the third pilot left them, more training on this mix adds no skill, and the next question is the network or the sensor.

**Result (28 December): failed, narrowly.** People new 29.2 and 29.6 % (30.5 needed), gestures 60.4 and 62.4 (61), people daily 47.5 and 49.2, every hand 32.8 and 33.0, old mixed test 32. The ten unseen people: 21 % all five, against 12 for bet 15+ and 15 for their fixed guess; four fingers 36 %. Every hand rose all through the run, so it added skill. People did not move after the first pass. A flat hand and a fist at the start lift the first eleven from 30 to 34 % and the ten from 20 to 26, untrained ([note](/simcap/a/2026-12-28-live-thirds-v1.md)). About $2.40, so about $22 of $23 is spent.

## Three free checks after Astra's second review (28 December, written before they ran)
**Why:** Astra asks whether bet 16 measures the hand or mostly expects one, and whether the flat hand and fist helps by showing the wearing or only by warming the model up. Both decide the next step, and both are free. Bet 16's two models, no training. The score is all five fingers right. All 21 new people are open now, so they are used together (126 sessions, seconds 11 to 60 for check B).

- **A. What does it take from each sensor?** Same sessions, with the magnetometer's stream taken from another session, held still, or shuffled in time, and the motion sensor's stream the same ways. Prediction for new people (25 % as it is): 12 % with another session's magnetometer, 12 held, 8 shuffled; 22 without the motion sensor. Every hand (34): 2 % with another session's magnetometer. When the magnetometer comes from another session, its answers should fit *that* hand almost as well as its own (23).
- **B. What does the opening give?** The same 50 seconds after: nothing; ordinary movement; the hand held still; flat, fist, flat; each finger curled in turn; and flat, fist, flat from *another wearing*. Prediction: 23, 25, 25, 30, 32 and 24. **The flat hand and fist stays a proposal only if** it beats the one from another wearing by 3 points or more, with the 95 % interval over people above zero. By construction the four fingers' flat and fist are the same for everyone here, so it cannot be teaching the model a person's range.
- **C. Does it already know how it is worn?** A straight-line read-out from the model's memory to the true wearing, tried on wearings it was not fitted on. Prediction: it explains under a third of the variation in how the rings sit after 30 seconds. If it explains most of it, a separate part for the wearing has little to add.

**Result (28 December), [note](/simcap/a/2026-12-28-dependence-v1.md).** A: 6 % with another session's magnetometer, and 24 % against that session's hand; 22 without the motion sensor. Every hand 1 %, and 12 without the motion sensor. B: 25, 25, 25, 30, 27 and 19; its own opening beats another wearing's by 10.6 points (7 to 14), for all 21 people, so it stays a proposal. C: about a tenth of how the rings are turned and slid, three quarters of how the puck is turned.

## Free pilot: two ways to learn the wearing (28 December, written before it ran)
Approved by the owner. **Question:** does knowing better how the device is worn give better fingers, and can the model learn it without a calibration step?

- **Three arms, side by side,** from bet 16's last pass, two models each. The same new hands in the same order, 600 small steps of 24 half-minutes on this processor. `devtools/simcap-wearing-pilot.py`.
  - **Control:** training goes on unchanged.
  - **Opening:** every half-minute begins with a flat hand, a fist and a flat hand, about 7 seconds, never quite the same twice.
  - **Naming:** the control's own sessions, but the model must also say how it is worn: how each ring is turned, tilted and slid, its size, how the puck is turned and where it sits, and the hand's size. A straight line from its memory does the naming, so the network is unchanged. Its weight is set once, before the first step, so that it pulls half as hard as the main loss.
- **Scores:** the 21 new people (all open now), seconds 11 to 60, after ordinary movement and after their own opening. The other fixed tests as before, with ordinary movement. All five fingers right throughout.
- **Prediction for the 21 people** (ordinary, then with the opening): control 25 and 30 %; opening 24 and **35**; naming **27** and 32. The memory holds a tenth of how the rings are turned and slid; after naming, a fifth.
- **Opening passes if** both its models, given the opening, beat the control's models given the same opening by 3 points or more.
- **Naming passes if** both its models, on ordinary movement, beat the control's by 3 points or more.
- **Either fails if** daily activities, every hand or gestures (ordinary movement) end more than 3 points under the control's.
- **Then:** if one passes, one full run on it is proposed. If the naming improves but the fingers do not, knowing the wearing is not what holds people back, and a separate part for it is dropped. If the naming does not improve, small steps cannot teach it. The next check is then whether one sensor can tell it at all.
- **Limit:** 600 small steps are under 1 % of bet 16. They can show a quick gain, and can miss a slow one.

**Result (29 December), [note](/simcap/a/2026-12-29-wearing-pilot-v1.md): both fail.** The 21 people, ordinary then with the opening: control 25.7 and 30.0, opening 23.6 and 32.6, naming 25.5 and 28.9. Opening beats the control by 2.6 and 2.5 points, and ends 7.1 under it on gestures in one model. Naming: 0.0 and −0.6. The memory's hold on how the rings are turned and slid went from 8 to 10 %, not to a fifth. So the third branch applies: small steps cannot teach it, and the next check is whether one sensor can tell it at all.

## Free check: can one sensor tell at all? (29 December, written before it ran)
Approved by the owner, who also asked to see how the sensor's values spread and where they collide. No training. **Collision:** two hands that give the same reading, with at least one finger more than .2 apart, the same .2 as in the score.

- **A. Still hands, the wearing known exactly.** For a hand, find the hands that give the same reading to within the sensor's noise. Three numbers cannot fix five fingers, so every hand should have some. How far apart are they, in which fingers, and for which hands? Prediction: over 95 % of hands collide; index and thumb are the best fixed, ring and little the worst.
- **B. The same hand worn differently.** Ten gestures, 300 wearings. Prediction: one gesture's readings spread wider over wearings than the distance to the next gesture, so a look-up on one still reading names the gesture 60 % of the time, against 100 % with the wearing known.
- **C. Half a minute of movement.** From the simulator's own slopes, the usual spread of wearings, and how our hands move: how closely could the readings fix each ring, and each finger? A calculation close to the best possible, not a proof. Four cases: ordinary movement; the first 7 seconds known (flat, fist, flat); all movement known; and the wearing known. Prediction for how the rings are turned and slid (the models hold 8 %): 25, 30 and 90 % of the variation.
- **D. Twin recordings.** Turn or slide a ring, then look for a slightly different movement that gives the same half-minute of readings. If there is one, no model can tell the two apart. Prediction: there is one for the ring and little fingers, not for the index.
- **When to trust C:** no trained model may know more than it says is possible (5 points of slack), and a real fit with all movement known must come out as close as it says.
- **Then, for how the rings are turned and slid:**
  - **half or more could be told** from ordinary movement: the model leaves a lot unread, and teaching it the wearing deserves a proper run;
  - **under a quarter,** even after the opening: one sensor cannot tell, and rings that always sit the same way are the route;
  - **between:** compare what learning and fixing would each bring.
  - **Whatever that says:** if knowing the rings brings the fingers less than 3 points, the rings are not what to work on.

**Result (29 December), [note](/simcap/a/2026-12-29-collisions-v1.md): the rings are not what to work on.**
- **A:** 99.7 to 100 % of hands collide. The index is the best fixed, the thumb is not.
- **B:** 69 % of ten gestures named, against 60 predicted.
- **C, the calculation:** 74 % of how the rings are turned and slid from ordinary movement, 88 after the opening, 100 with all movement known. It passes both of its checks, and is still far too hopeful.
- **D, done as a blind search** for a hand and a wearing, not by turning one ring at a time: in 8 of 8 recordings a different hand, worn differently, explains the half-minute. It tells nothing of the rings from ordinary movement and 4 % after the opening. So one sensor cannot tell.
- **What knowing them is worth:** 1.6, 3.1 and 2.6 points for today's models on three tests, 1.1 to 1.9 by the calculation. Under 3 on average, so the last rule decides.
- **Not foreseen:** told the exact wearing, the search still finds a wrong movement that fits. The reading is what limits us. Uneven magnets look like the first lever worth trying.

## Free search: which five magnets? (29 December, written before it ran)
Approved by the owner. Free, on this processor. **Question:** with one sensor, today's puck and today's rings, which five magnets let a model get all five fingers right most often?

- **What may change:** how strong each magnet is, up to today's 6 × 3 mm disc and no larger, so the rings and their cups look the same. And which way it points: out of the finger as now, along it, or across it. A disc magnetised across its width does that in the same cup.
- **What may not:** the sensor, the puck, its strap, where the rings sit, how they turn and slip.
- **How.** A reading is the sum of what each magnet adds, so each finger's share is worked out once, for thousands of half-minutes, and any set of magnets is then a quick sum.
  1. **Search:** a small practice model and the magnets learn together, from several starts, on our three kinds of training movement.
  2. **Check:** new practice models, trained from scratch with the magnets fixed, two for each set. As built is one of the sets.
  3. **Real discs:** the best set, rounded to discs one can buy.
  4. **Confirm, once:** that set against as built, in larger practice models with a memory, two of each, from scratch. Four tests the search never sees: the 21 new people, daily activities, every hand (new ones), and the 19 gestures.
- **Score:** all five fingers within .2 at once, as always. Practice models are far smaller than bet 16's, so only the difference between two sets means anything, not the figure itself.
- **Pass:** on the 21 new people, both models with the new magnets beat both as built by 3 points or more, and no other test falls. Then a full training run with them is worth proposing.
- **Fail:** anything less. Then the magnets stay as they are.
- **Predictions:** strengths alone bring 3 points on training movements, and free directions 5 in all. The index ends weakest and the little finger strongest. New people gain 3, gestures 5.
- **Also reported:** how often the best answer to one still reading is right, before and after, as in the look-alike check. It does not decide.
- **Known limits:** it is all simulated, and a small model may like magnets that a large one does not need.
- **Changed on the way (29 December, before any set was chosen).** The first practice model looked back only 5 seconds. It levelled off at 7.5 % right, and its idea of better magnets was to switch the thumb's off and give up on it. Too weak a judge, so nothing from it is used. Instead:
  - Practice models have a memory from the start of the half-minute, and see every fourth reading.
  - **Search:** one such model learns with a new random set of magnets every half-minute, and is told which. It can then judge any set, and the magnets slide to where it does best. As built gets no head start.
  - **Check** and **confirm** as written: from scratch, magnets fixed, the four sealed tests once.
- **Changed again, also before any set was chosen.** Astra's review of 29 December asked what the motion sensor really gives. A free test says: mostly how the fingers push the puck, which we simulate from assumed anatomy and never measured. Magnets that lean on it could fail on a real hand. So:
  - In half of all half-minutes the motion sensor says nothing, in the search and in every practice model. Every test is scored both ways.
  - **To pass,** the rule above holds with the motion sensor, and without it the new magnets must also beat as built on the 21 new people, in both models.

### Bet 17: a full-size judge for the magnets (29 December, written before it ran)
Approved by the owner, limit now $27 in all. The owner asked whether the small practice model is a poor stand-in for a fully trained one. It may well be: it gets 12 % right where bet 16 gets 35, and it disagrees with the look-alike calculation about uneven magnets. So the choice is made by a full-size model, and the free search becomes a cross-check. The four sealed tests stay closed until step 2.

**Step 1, about $1.20 to $1.50: one judge.** Bet 16's first model goes on for about an hour, on the same three kinds of hands, with these changes:
- Every half-minute has another random set of magnets, and the model is told which. A tenth of them are as built. Each half-minute is used twice, with different magnets.
- Three more inputs: the field on a squeezed scale, so that weak magnets can be read. All new inputs start at zero, so with magnets as built it begins as exactly bet 16.
- In half of the half-minutes the motion sensor says nothing.

Then the model is frozen and the magnets slide to where it does best, from eight starts at once: four random, one as built, and three where only the strength may change.
- **The judge is good enough if,** as built and with the motion sensor, it is no more than 4 points below bet 16 on the same 1536 new half-minutes. If not, stop.
- **The pick:** the set with the best average of the two scores, with and without the motion sensor, that gives no finger up (none more than 5 points below as built). Then rounded to discs one can buy, and checked again.
- **The rounding** (written on 29 December while the judge was training, before any of its magnets were seen):
  - Flat discs facing out of the finger, either way up: 6 mm wide and 3, 2, 1.5 or 1 mm thick, or 4 mm wide and 2 or 1 mm thick, N35 or N52.
  - Discs magnetised across their width, turned to any angle in the ring: N35, 6 mm wide and [3](https://www.digikey.co.uk/en/products/detail/radial-magnets-inc/8996/5126078) or [2.5 mm](https://www.digikey.com/en/products/detail/radial-magnets-inc/9049/6030786) thick.
  - No tilted discs: they would need a thicker ring.
  - Each finger gets one of its three nearest discs, whichever the judge does best with on 384 half-minutes. The result is then checked on others.
- **Step 2 runs only if** that rounded set beats as built by 3 points or more with the motion sensor, and by any amount without it.

**Step 2, about $2.40: the comparison.** From the judge's last pass, four models for about half an hour each: as built and the new set, two of each, on the same hands in pairs. Then the four sealed tests, once.
- **Pass:** on the 21 new people both new models beat both as built by 3 points or more, and without the motion sensor by any amount. On the other three tests the new pair's average is no more than 1 point lower. Then the magnets change.
- **Fail:** anything less. Then they stay as they are.

**Predictions:** the judge gets 31 % as built (bet 16: 35), and 20 without the motion sensor. The best set is 4 points better with it and 5 without. The index ends weakest, the little finger strongest. New people gain 3. The small practice model agrees on the weakest finger, but not on the directions.

**Known limits:** one judge, not two. Step 2 starts from a model that has already seen many magnets, so it says which set is better, not how good a model made for one set could get.

**Result (29 December): the magnets stay.** The judge was good enough, 32.4 % as built against bet 16's 34.2. Its best set gained .5 with the motion sensor and .9 without, where 3 were needed, so step 2 does not run. Seven of eight searches ended there, and the free practice model agrees. The four sealed tests were not opened. The predictions of 4 and 5 points were wrong ([note](/simcap/a/2026-12-29-magnet-judge-v1.md)).

### Added after Astra's review: does the motion sensor settle it? (29 December, written before it ran)
The [look-alike note](/simcap/a/2026-12-29-collisions-v1.md) says half a minute of movement does not settle which hand it was. Its search saw the magnetometer only. The motion sensor also feels the fingers push the puck, which is three more numbers at each moment. Free, same 8 recordings, same search.

- **Two cases,** both kind to the motion sensor (how each finger pushes the puck is known exactly, but for one overall strength): the wrist's own turning known perfectly, or to within 3.7 °/s on each axis at each reading. That is as rough as the calmest of our real recordings with a moving hand.
- **Prediction:** a wrong movement still explains all 8 in both cases. The found hand is right more often than the 13 % of before: 35 % with the wrist known perfectly, 20 % otherwise.
- **If instead** the found hand is right more than half the time, the note's claim holds for the magnetometer only, and must say so.

**Result: it does not settle it.** A wrong movement explains 8 of 8 in both cases, as predicted, but its hand is no better than before: right 14 % with the wrist known perfectly, 12 otherwise ([note](/simcap/a/2026-12-29-motion-sensor-v1.md)).

## Rules
- One question per bet, chosen because the answer changes what we do next. Prediction and pass mark first.
- Two models per bet (two seeds; seeds differ by about .003).
- One bet at a time. **Hard limit $3 in all.**

## Settled, so not bought again
- **Aligned rings** win wherever polarity was tested.
- **More passes** on the same data do not help.
- **The puck stretches the field 2.5 : 1**, and a 30 s calibration removes it in simulation ([note](/simcap/a/2026-12-23-puck-internals.md)).
- **The labelled session cannot be matched by one fixed rig** ([note](/simcap/a/2026-12-23-little-finger.md)). It guides the ranges; it no longer stops the plan.

## Bet 1: can variety replace the second sensor?
**Why first:** one sensor scores .117 and two score .100. If data closes that gap, the hardware stays simple. One sensor does better on hands it trained on (.091) than on new ones (.115), so there is room.
- **Run:** one sensor, palm, aligned rings, 6 400 sessions instead of 1 600, about the same number of training steps (1 320 against 1 280). **Nothing else changes.** An earlier version of this plan also changed the puck; then a new score could not have been put down to the data. About $0.30.
- **Control, already paid for:** `built-v1`'s one- and two-sensor models, on the same 240 test sessions.
- **Prediction:** .105 to .110 on the `built-v1` test.

| Result there | Then |
|---|---|
| .105 or less | Stay with one sensor; bet 2 |
| .105 to .112 | Variety helps but is not enough alone: price 16 times the data |
| Over .112 | Variety is not the limit; one sensor costs about .017, and the owner chooses |

**Result: .1036, passed.** Go to bet 2.

## Bet 2: can one model cover many set-ups?
Approved by the owner 23 December. Written before any bet 2 result was seen.
- **Run:** bet 1's recipe unchanged (one sensor, aligned rings, 6 400 sessions, 20 passes, two seeds), with the real puck and every set-up change below mixed in. About $0.30. Job: `devtools/simcap-jobs/setups-v1.json`.
- **Changes mixed in** (ranges are assumptions):

| Change | Range |
|---|---|
| Real puck, always | 36 mm case, chip 12 mm off centre, steel left over after a 5 % calibration error, ~100 ms stalls |
| Earth's field | anywhere between 70° south and north, about 26 to 67 µT, any heading |
| Nearby metal | up to 25 µT fixed, plus up to 10 µT wandering over seconds |
| Puck position | up to 16 mm across and 15 mm along the palm |
| Puck upside down | half the sessions, between palm and strap. The model is told which way up |
| Walking | 60 % of sessions: arm swing, turning, shaking |

- **Why "told which way up":** a hidden flip looks much like a hidden polarity, which cost .045. The device can find out for free: start with the palm up, and gravity shows it.
- **Tests:** 240 sessions with everything mixed, and the same sessions with one change at a time (`devtools/simcap-setup-eval.py`). Bet 1's models take the same tests, as the control.
- **Prediction:** .115 to .125 on the mixed test. A near miss is likelier than a pass.

| Mixed test | Then |
|---|---|
| .1136 or less (bet 1 + .010) | **Pass.** One model covers these set-ups; the next question is real recordings |
| .1136 to .125 | One model works at a price. The single-change tests name the costliest change: fix it by calibration, or price more data |
| Over .125 | Too much for one model of this size and data. Narrow the set-ups |

A miss would not prove that generality is the cause. A set-up can be harder in itself, such as an upside-down puck further from the rings. Only a specialist model for that set-up would tell the two apart.

**Result: .1419, missed.** The set-up changes cost .001 together; the puck itself is the cost, and its data stalls come from the firmware.

## Bet 3: does fixing the firmware bring the precision back?
Approved by the owner 23 December. Job: `devtools/simcap-jobs/setups-nostalls-v1.json`.
- **Run:** bet 2 exactly, without the stalls (`"without": "stalls"`), as if the puck streamed steadily. Two seeds. About $0.40.
- **Why:** the stalls are the only costly part of the puck that software can remove. The answer says whether the firmware fix is worth building the rest on.
- **Prediction:** .125 to .135 on the mixed test without stalls.

| Mixed test, no stalls | Then |
|---|---|
| .120 or less | Stalls were most of the loss. Fix the firmware; next, real recordings |
| .120 to .134 | Part of it. Fix the firmware, then the chip: a fixed way to wear the puck, or tell the model where the chip points |
| Over .134 | Stalls were not the limit. The off-centre chip or the model's size is next |

**Result: .1320, part of it.** The firmware fix stays. The chip is not next after all: centring it gains .003 in a free test.

## Bet 4: under-trained, or at its limit?
Approved by the owner 23 December, before any result was seen. Job: `devtools/simcap-jobs/setups-nostalls-long-v1.json`.

Bet 3's models miss by .124 on hands they trained on, and bet 1's models beat them on a puck they never saw. So there is something left to learn.
- **Run:** bet 3 exactly, with 40 passes instead of 20. Two seeds. About $0.65, which brings the total to about $1.85.
- **Why not a larger network first:** longer training changes one number and needs no new code in the live demo. If it fails, size is the next suspect.
- **Why this is not "more passes" again:** that failed on 1 600 sessions, where training error was far below test error. Here the two are close.
- **Prediction:** .120 to .127 on the mixed test without stalls.

| Mixed test, no stalls | Then |
|---|---|
| .122 or less | Under-trained. Train this recipe long, then real recordings |
| .122 to .129 | It helps but slows down. Try a larger network at the same cost |
| Over .129 | Longer does nothing. A larger network, or separate models for set-ups |

**Result: .1166, under-trained.** New hands stopped gaining over the last ten passes, so a longer run on the same hands should add little ([note](/simcap/a/2026-12-23-nostalls-long-v1.md)). Fresh hands, a learning-rate check, and a puck the fingers can nudge ([note](/simcap/a/2026-12-23-puck-nudge.md)) are the candidates; none is started.

## Bet 5: are more hands the next lever?
Approved by the owner 23 December, before any result was seen. Job: `devtools/simcap-jobs/setups-nudge-12800-v1.json`.
- **Run:** bet 4's recipe on 12 800 hands instead of 6 400, for the same number of training steps (20 passes, about 2 660 steps), with the [puck nudged by the fingers](/simcap/a/2026-12-23-puck-nudge.md). Two seeds. About $0.70, which brings the total to about $2.55.
- **Two changes at once, told apart by the tests:** it is scored with the puck fixed (more hands) and nudged. It cannot show whether the nudges carry information. That needs the unrelated-nudges control.
- **Prediction:** .109 to .114 on the mixed test without stalls, puck fixed. Bet 4 scored .1166.

| Mixed test, puck fixed, no stalls | Then |
|---|---|
| .112 or less | More hands help. Next: the learning rate, then real recordings |
| .112 to .117 | Little left in hands at this length. Learning rate or a larger network |
| Over .117 | The nudges or the shorter look at each hand cost more than the hands gain |

**Result: .1136, little left in hands** ([note](/simcap/a/2026-12-23-more-hands-v1.md)). Inside the prediction, middle row of the table. But on [named poses](/simcap/a/2026-12-23-named-poses.md) the same model scores .27 against .12, so a wider range of training poses is now the leading candidate, ahead of the learning rate. Not started.

**A leak fixed before the run.** Training hands were numbered into the validation hands' range past the 10 000th. The bets so far used at most 6 400, so none is affected.

## Bet 6: does a wider range of hands fix deliberate poses?
Approved by the owner 23 December, who also raised the limit for all bets from $3 to $10. Written before the run. Job: `devtools/simcap-jobs/setups-wide-12800-v1.json`.
- **Run:** bet 5's recipe with one change. Every other training hand is a deliberate one: each finger straight, fully curled or between, its joints free of each other, fingers spread or together, and the thumb away, over the palm or across curled fingers. Two seeds, about $0.70, total about $3.25.
- **The thumb was fixed first.** It could not fold across a fist, because its middle joint only bent when its base swung over. It now can. Poses in the old range are unchanged, so earlier scores still compare. A folded thumb now counts as closed.
- **Test A, the point of the bet:** the nineteen [named poses](/simcap/a/2026-12-23-named-poses.md), with the corrected thumb. They are never trained on, but the training range was widened with them in mind. Bet 5's two models score **.280** (.289, .272).
- **Test B, the cost:** the old mixed test, puck fixed. Bet 5 scored .1136.
- **Prediction:** A .17 to .21, B .115 to .121.

| Named poses (A) | Then |
|---|---|
| .20 or less, and B .120 or less | Wide hands become the standard. Next: longer training on them |
| .20 or less, but B over .120 | Worth it at a cost. A larger network or longer training next |
| .20 to .25 | Half an answer. Look at which poses are left, and whether one sensor can tell them apart |
| Over .25 | More training of this kind is not the way. The limit is the reading: a weaker thumb magnet, puck position, or a second sensor |

**Result: A .234, B .131, both short of the pass marks** ([note](/simcap/a/2026-12-23-wide-hands-v1.md)). Third row of the table. One sensor can tell these poses apart when the set-up is known (.094 with a look-up), so the model and the unknown fit are the limit, not the reading.

## Why bet 7: broad on purpose
Two points from the owner, 23 December: worn rings did not turn much, but shifted slightly along the finger; and synthetic motion could cover far more than likely hands, speeds included. A free check on bet 5's two models (16 sessions, one thing changed at a time, median error averaged over sessions):

```chart
{"type":"bars","title":"What ring fit and finger speed cost","unit":"median flexion error","series":[""],"rows":[["as trained",0.122],["rings turned 10° at most",0.111],["rings turned exactly 45°",0.142],["rings 8 mm along the finger",0.129],["rings creep 4 mm in 40 s",0.122],["fingers three times faster",0.161],["fingers three times slower",0.151]]}
```

- **Speed is the largest gap found here.** Training used a narrow range of speeds. The slower sessions also visit fewer poses, so that bar is less certain.
- **Straighter rings are easier**, and slow creep along the finger costs nothing measurable.
- **Draft change:** rings turned 15° at most, 8 mm either way along the finger with creep, finger movements from a tenth of a second to several seconds with long holds, and half the hands deliberate, as in bet 6.
- **After bet 6, also train twice as long** (40 passes). Bet 6 did badly even on its training hands. About $1.25, total about $4.50 of $10.
- **Test:** bets 5 and 6 are scored on the new fit and speeds first, so the gain from an easier fit is not credited to the training. Pass marks are written then, before the launch.

Repeat: `devtools/simcap-fit-speed-score.mjs`.

## Bet 7: rings as worn, any speed, trained twice as long
Approved by the owner 23 December. Written before the run. Job: `devtools/simcap-jobs/worn-broad-long-v1.json`.
- **Run:** bet 6's hands, with rings turned 15° at most and up to 8 mm either way along the finger, creeping up to 2 mm a minute; finger movements from .1 to 4 s and holds up to 6 s; 40 passes, not 20. Two seeds, about $1.25, total about $4.50 of $10.
- **Tip joints now follow the middle joints** in the deliberate hands. The owner asked whether bending the tip joint, which moves no magnet, was being held against the model. The score never counted it; the training loss did, for 1.7 % of the total. Tendons link the two joints, so the fix makes the hands more real and should change little.
- **Two baselines, scored first on the new fit and speeds**, so an easier fit is not credited to training:

| Test | Bet 5 | Bet 6 | Prediction | Pass mark |
|---|---|---|---|---|
| C: named poses, rings as worn | .264 | .218 | .17 to .20 | .18 |
| D: ordinary movement, rings as worn, any speed | .165 | .167 | .125 to .140 | .135 |

| Outcome | Then |
|---|---|
| Both pass | It becomes the scene's model. Next: a larger network, or the real puck if it is found |
| D passes, C does not | It becomes the scene's model. Next lever is telling the model how it is worn: a short set-up routine at the start |
| C passes, D does not | Too much weight on deliberate hands. Try a quarter, not half |
| Neither | Longer training is spent. Test a larger network on a small run before anything else |

Several things change at once, on purpose: the first three make the simulation more like the owner's device, and only the longer training is a bet. The result will not say how much each was worth.

**Result: C .210, D .137, both short of the marks, D narrowly** ([note](/simcap/a/2026-12-23-worn-broad-long-v1.md)). Last row of the table: longer training is spent, and a larger network is next.

## Bet 8: is the network too small?
Approved by the owner 23 December. Written before the run. Job: `devtools/simcap-jobs/worn-broad-384-v1.json`.
- **Run:** bet 7 again with 384 memory units instead of 192, and nothing else changed. Same hands, already stored. Two seeds, about $1.50 (a guess until it is timed), total about $6 of $10.
- **A doubt, written down first:** bet 7 had begun to memorise, and a larger network can do that faster.

| Test, rings as worn | Bet 7 | Prediction | Pass mark |
|---|---|---|---|
| C: named poses | .210 | .190 to .205 | .190 |
| D: ordinary movement, any speed | .137 | .128 to .137 | .130 |

| Outcome | Then |
|---|---|
| C passes | Size was a limit. The larger network becomes the standard |
| C misses, and training hands improve much more than new ones (gap over .025, bet 7 had .015) | It memorises. New hands on every pass, or dropout, next |
| C misses, and training hands do not improve either | Not size. Give a model the exact set-up, to see whether that is what is missing |

**Result: C .234, D .159, both worse than bet 7, because training went backwards** ([note](/simcap/a/2026-12-23-wide-network-v1.md)). None of the rows applies: the loss rose as the learning rate peaked, so size is still open. It cost about $0.50, not $1.50, because the larger network trains just as fast. Total about $5 of $10.

### An outside reading of bet 7's curves
The owner passed on advice from Gemini, which had seen only the graph: more varied sensor data, and stronger regularisation.
- **Already in every bet:** a cosine learning-rate schedule that ends near zero, AdamW with weight decay 1e-4, random 30-second crops, per-session sensor gain and offset, and test hands that share no session with the training hands.
- **Sensor noise is not what it memorised.** With fresh magnetometer noise on 48 of its own training sessions, bet 7's models score .1733 against .1735.
- **Still worth trying if bet 8's gap widens:** light dropout, or new simulated hands on every pass.
- **It can only close the smaller gap.** Training and new hands are .015 apart. On deliberate poses, a look-up that knows the set-up is about .12 better than the model.

## Bet 9: smaller steps
Approved by the owner 23 December. Written before the run. Job: `devtools/simcap-jobs/worn-broad-384-lr002-v1.json`.
- **Run:** bet 8 again with the learning rate peaking at .002 instead of .006, and nothing else changed. Two seeds, about $0.50, total about $5.50 of $10.
- **First check:** the training loss must not rise for several passes, as it did in bet 8.

| Test, rings as worn | Bet 7 | Bet 8 | Prediction | Pass mark |
|---|---|---|---|---|
| C: named poses | .210 | .234 | .190 to .210 | .190 |
| D: ordinary movement, any speed | .137 | .159 | .125 to .138 | .130 |

| Outcome | Then |
|---|---|
| The loss rises again | Step size was not the cause. Look at the training code before buying more |
| Better than bet 7 on both, marks met or not | Try the same peak on the smaller network, to tell size from step size |
| Trains smoothly, training hands much better than new ones (gap over .025) | It memorises. New hands on every pass, or dropout, next |
| Trains smoothly, C stays near .21, no such gap | Probably not size. Give a model the exact set-up |

**Result: C .194, D .132, better than bet 7 on both and just short of both marks** ([note](/simcap/a/2026-12-23-smaller-steps-v1.md)). The loss fell smoothly. The gap between training and new hands is .034, so it memorises.

## Bet 10: four times the hands
Approved by the owner 24 December. Written before the run. Job: `devtools/simcap-jobs/worn-broad-384-51200-v1.json`.
- **Run:** bet 9 with 51 200 training hands instead of 12 800, and the same number of training steps (10 passes, not 40). Each hand is seen a quarter as often. Two seeds, about $1.60, total about $7 of $10. Most of the extra is making the hands.
- **Why not new hands on every pass:** at about $0.25 per 12 800, 40 passes would cost about $10.

| Test, rings as worn | Bet 9 | Prediction | Pass mark |
|---|---|---|---|
| C: named poses | .194 | .178 to .195 | .180 |
| D: ordinary movement, any speed | .132 | .122 to .131 | .127 |
| Gap between training and new hands | .034 | .005 to .015 | |

| Outcome | Then |
|---|---|
| Both pass | It becomes the scene's model, with the scene's rings worn the same way |
| The gap closes, C stays near .19 | Memorising was not what held the poses back. Give a model the exact set-up |
| The gap closes, but training hands end much worse than bet 9's .136 and the loss is still falling | Now it needs more steps. Longer training on these hands, which are already paid for |
| The gap stays over .025 | Surprising. Check the data before buying more |

**A fault fixed before the run.** The trainer averaged its targets in 32-bit sums, which drift past some ten million frames. The averages in bets 5 to 9 were a few per cent off, which only shifts the scale of two helper targets. At 51 200 hands they would have been badly wrong (28° for a joint that averages 45°).

**Gradient sizes are now logged** (`grad_norm`: median, 90 % and largest per pass; `clipped`: share of steps clipped). Gradients have been clipped at 1.0 in every run so far, bet 8 included.

**Result: C .179, D .113. Both pass** ([note](/simcap/a/2026-12-24-four-times-hands-v1.md)). The gap closed to .003. The model is in the scene.

**The first $10 is spent.** Recounted at published prices, all runs come to about $9.80, not the $7 written above. The owner then raised the limit to $20 in all. The loss change on these hands would cost about $0.80 if the new loader works as hoped, $1.70 if not.

## What happens after bet 10 without the owner
Written 24 December, before bet 10's results. The owner is away and asked for next steps to be decided without them. Rules:
- One paid run at a time, each scored and written up before the next. Estimated total never above $9.50 of the $10. At most two more runs. (Limit since raised to $20: see bet 11.)
- A failed run is repeated once, and only if the cause is found and fixed.
- The scene's model changes only if both marks pass (C .180, D .127). No new hardware or layout bets (nails, a second sensor).

First matching row applies:

| Bet 10 shows | Then |
|---|---|
| Gap between training and new hands over .025 | Spend nothing. Check the data |
| Both marks pass | Put it in the scene, then the loss change (below), because the hardest poses will still be weak |
| Error on training hands above .160 at the end | It is short of steps: the same run with 20 passes, about $1.10 |
| Anything else | The loss change |

**The loss change** (`beta` .5, about $0.55 on stored hands). The present loss lets the model call a hard reading uncertain and then learn little from it: in bet 9 the worst 10 % of readings hold 53 % of the squared error and under 4 % of the weight. [Beta-NLL](https://arxiv.org/abs/2203.09168) evens that out. Otherwise identical to the best run so far. Prediction: named poses .005 to .020 better, ordinary movement within .003. It counts as a success if named poses improve by .012 or more and ordinary movement is not worse by more than .003.

**If money remains after that:** give a model the exact set-up, to measure how much of the error is not knowing it.

## Bet 11: twice the training on the same hands
Launched 24 December under the owner's $20 limit and standing go-ahead. Written before the run. Job: `devtools/simcap-jobs/worn-broad-384-51200-long-v1.json`.
- **Run:** bet 10 with 20 passes instead of 10. The learning rate falls more slowly to match. The hands are already stored. Two seeds, about $1.40 if the new loader is fast, $2.30 if not. Total about $11.20 to $12.10 of $20.
- **Why this before the loss change:** bet 10 was still improving on new hands at its last pass and is not memorising. Its error on training hands (.146) is under the .160 line in the rules above, so those rules pointed to the loss change. This is a change of order, made after seeing bet 10's curves.

| Test, rings as worn | Bet 10 | Prediction | Pass mark |
|---|---|---|---|
| C: named poses | .179 | .160 to .177 | .168 |
| D: ordinary movement, any speed | .113 | .100 to .110 | .106 |
| Gap between training and new hands | .003 | .008 to .020 | |

| Outcome | Then |
|---|---|
| Better than bet 10 on both tests, and the gap under .025 | It goes in the scene. The loss change next, on this recipe, about $1.40 |
| Ordinary movement better, named poses not | More training does not reach them. The loss change next, on bet 10's shorter recipe, about $0.80 |
| Gap over .025, or the loss on new hands turns up | These hands are used up. The loss change on bet 10's shorter recipe |
| The training loss climbs, or the run fails | Stop and find the cause |

After the loss change: a model given the exact set-up. The estimated total stays under $18, counted from each run's log at published prices, so that an error of 10 % cannot break the limit.

**Result: C .147, D .098. Both pass clearly** ([note](/simcap/a/2026-12-24-twice-the-training-v1.md)). The gap is .006. First row of the table: it is in the scene, and the loss change is next.

## Bet 12: a loss that does not ignore hard readings
Launched 24 December under the owner's go-ahead. Written before the run. Job: `devtools/simcap-jobs/worn-broad-384-51200-beta-v1.json`.
- **Run:** bet 11 with the variance-weighted loss (`beta` .5) and nothing else changed. Two seeds, about $1.40, total about $12.50 of $20.

| Test, rings as worn | Bet 11 | Prediction | Success |
|---|---|---|---|
| C: named poses | .147 | .127 to .144 | .135 or less |
| D: ordinary movement, any speed | .098 | .095 to .101 | .101 or less |

| Outcome | Then |
|---|---|
| Both succeed | It goes in the scene and becomes the standard. Then the exact set-up test |
| Named poses better by less than .012, ordinary movement no worse | Unproven with two seeds. Keep bet 11, then the exact set-up test |
| Either gets worse | The loss was not the problem. Keep bet 11, then the exact set-up test |

**Result: C .143, D .099. No gain that can be shown** ([note](/simcap/a/2026-12-24-variance-weighted-v1.md)). Second row: bet 11 stays, and the exact set-up test is next.

## Bet 13: how much is not knowing the set-up?
Written 24 December while bet 12 trained, before its result. Launched after it. The base is bet 11: named poses .147, ordinary movement .098. Job: `devtools/simcap-jobs/worn-broad-384-51200-told-v1.json`.
- **Run:** the better of bets 11 and 12, with every frame also given the session's exact set-up (`"tell": "setup"`): 57 numbers for ring fit and creep, where the sensor sits and how it is turned, its offsets, the local Earth field, metal on the body, and how far the fingers nudge the puck. Not given: heading and tilt from moment to moment. Same hands, two seeds, about $1.40, total about $13.90 of $20.
- **It is a measurement, not a product.** No wearer knows these numbers. The model never goes in the scene.

"Base" is the better of bets 11 and 12.

| Named poses, told the set-up | Reading | Then |
|---|---|---|
| Better than base by .040 or more | Not knowing the set-up is most of what is left | Work on learning it: longer sessions, or a short routine tested again on deliberate poses |
| By .015 to .040 | It is part of it | More hands and training remain worth as much. Compare costs |
| By less than .015 | The model already works the set-up out | Stop looking there. What is left is look-alike hands and training |

Prediction: better by .020 to .045. The earlier study (18 December) found .009, on ordinary movement only.

After bet 13 the paid runs stop until the owner is back, whatever it shows.

**Result: C .088, D .071, better by .058 and .027** ([note](/simcap/a/2026-12-24-told-the-setup-v1.md)). First row. It is about 40 % of the error on named poses, not most of it as that row says, and nearly all the weight is on how the puck is turned, not on the rings.

## Bet 14: the original puck, always in one place, on many different hands
Rewritten on 26 December, before the run. The owner keeps the original puck on its strap, cover out, and takes it that its place can be fixed. The upside-down pocket on the index side is dropped, and so are the two models with a second sensor. [Free check](/simcap/a/2026-12-26-fixed-place-v1.md). The owner approved the run and asked that it learn from many hands' measurements, not one hand with a drifting puck.

- **Device:** middle of the puck 4 mm towards the thumb from the middle of the palm, sensor on the strap's line on the thumb's side. Held to 4 mm, 20° of turn and 5° of tilt. Rings as worn.
- **Hands:** every session has its own. Size from a small woman's to a large man's, and on top of that its own palm breadth (±8 %) and depth (±12 %), digits (±6 %), bones (±4 %) and resting spread (±4°). Everything else as in bet 11: Earth, metal, walking, fingers that nudge the puck.
- **Run:** bet 11's network, training and number of sessions, one sensor, told nothing, two seeds.
- **Cost:** about $1.55, total about $15.45 of $20. The $1.40 first written here left out making 51 200 new hands, about $1.00 more. The generator is now over three times faster with identical results, and training reserves less memory.
- **To beat,** bet 11 with the puck at this place, all five fingers right:

| | Named poses | Ordinary movement |
|---|---|---|
| Usual hand | 19.6 % | 40.1 % |
| Hands with their own proportions | 19.1 % | 35.5 % |

- **Prediction:** 27 to 34 % and 42 to 48 % on the usual hand; 24 to 31 % and 38 to 44 % on other hands.
- **It works if,** on the usual hand, named poses reach 28 % and ordinary movement 43 %, and if named poses on other hands, 12 % smaller, 12 % larger or with their own proportions, lose no more than 4 points.
- **Then** the sealed test is opened once, the model goes in the scene, and a right hand is added by mirroring. The sealed test's hands now have their own proportions too, changed before it was ever opened.
- **If it fails,** not knowing the puck's place was not what held one sensor back. A second sensor or a signal of each finger's own is the next question, not more training.

**Result: 52 % and 51 % on the usual hand, 49 to 51 % on the others. It passes everything.** Bet 11 scores 20 % and 40 % in the same tests. That is well above the prediction, so two checks came first: without the field readings it falls to 2 %, and with the puck worn anywhere to 14 %.

**Written before the sealed test was opened,** 26 December: 16 sessions, hands with their own proportions, puck at the place, both models of bets 11 and 14. Prediction: bet 14 has all five right in 40 to 50 % of readings, bet 11 in 15 to 22 %. If bet 14 falls more than 10 points short of the 51 % it scores on the named poses, those have steered my choices too far to be trusted as the benchmark.

**What came out: 19 % and 4.5 %.** The prediction was wrong, and the rule applies ([note](/simcap/a/2026-12-26-fixed-place-model-v1.md)). Four times better than bet 11, but these hands are far harder: they bend neighbouring fingers differently, and one reading hardly tells them apart. From now on both sets are the benchmark, and a new sealed set is drawn before the next model. It cost about $2.40, not $1.55; total about $16.30 of $20.

## What would tell the 22 hands apart? (free, 26 December, written before it ran)
Bet 14 has all five fingers right on 19 % of the sealed hands. Small networks, all the same size, are trained on the same 160 000 deliberate hands on 4 000 wearings, none of them a named or sealed hand. Only what they see differs:

- **One reading** of a hand held still.
- **The movement into it:** the last 1.4 seconds as well.
- **Tighter rings:** a third of the present play in turn, tilt and position. And, as the limit, nothing loose at all.
- **A second sensor**, a bare chip under the same strap on the little-finger side. A yardstick only: the goal stays one sensor in the original puck.

Earth's field and the sensor's own errors are taken out, so these numbers compare with each other, not with bet 14.

**Prediction, all five right on the 22 hands:** one reading 4 %, with movement 8 %, with tighter rings 7 %, nothing loose 14 %, a second sensor 12 %, movement and tighter rings 13 %.

**Rules:** a change matters if it adds 5 points or more on the 22 hands with an interval above zero. If movement and tighter rings together do as well as a second sensor with movement, the next bet stays with one sensor and tighter rings. If not, the owner decides whether such hands are worth a second one.

**What came out: only the second sensor reaches the mark, and barely** ([note](/simcap/a/2026-12-26-hard-hands-v1.md)). One reading 2.2 %, with movement 1.9 %, with tighter rings 4.0 %, nothing loose 6.1 %, a second sensor 7.2 % (5.0 points more, 4.2 to 5.8), movement and tighter rings 3.3 %. Every prediction was too high. By the rule the owner decides about a second sensor.

**Added while it ran, with no prediction:** the best guess from one still reading, knowing the exact wearing, gets about 13 % on these hands and 44 % on the named ones. Bet 14 is above both, so it already gains from the movement. A hand that takes .3 s to arrive reads 9 points better than one that jumps.

## Bet 15: go on from bet 14, and what to change in the mix and the loss (26 December, a proposal)
The owner asked for better checkpoints, for going on from bet 14 instead of from nothing, and for a look at mix and weighting first. Measured on bet 14 for free, before proposing anything:

- **Two thirds of the training push goes to holding fingers steady.** That term was set at weight 3 on 16 December, for a much smaller model, and never looked at again. Getting the bend right has about a quarter of the push.
- **The steadiness is already there.** With the hand held, an estimate moves by .005 in a second, against a typical error of .1.
- **The misses are in deliberate hands.** All five are right in 89 % of readings of common poses, 49 % of random movement, 30 % when one finger moves at a time and 19 % of deliberate hands, which are half of the training.
- **Moving or held makes no difference** (17 and 20 % on deliberate hands), so weighting still moments would not help.
- **Its memory does not go stale.** Late in a session it does 1 point better with its whole memory than with the last 20 to 40 seconds, so longer training pieces are not needed.
- **The two models make the same mistakes** (their errors correlate at .87, and averaging them adds 1 or 2 points).

**Free trial first:** four branches from each bet 14 model, 150 small steps on 2 400 new sessions, on a CPU. Every branch sees the same batches except the last, which draws its own.

| Branch | One change | Prediction, all five right against the control |
|---|---|---|
| control | none | |
| steady | steady term from 3 to .3 | +1 |
| whole hand | a term for any finger more than .2 out, as strong as the bend term | +2, with worse stated uncertainty |
| more deliberate | deliberate hands from 1/2 to 3/4, common poses from 1/6 to 1/20 | +1 on deliberate hands, −2 on common poses |

**Rule:** so few steps can only rule a branch out, when it is worse than the control with an interval below zero. It cannot choose the winner.

**What came out** ([note](/simcap/a/2026-12-26-what-to-change-next-v1.md)): the whole-hand term is ahead of the control on every test (named +4.9 points, ordinary +2.1, hard +2.4). Less steady gains 2.5 on ordinary movement and nothing sure elsewhere. More deliberate hands gain nothing on deliberate hands. No branch is ruled out. The control lost 7 points of bet 14's on the named poses, so going on is not free.

**Step 1, about $1.30** (`simcap-jobs/from-14-branches-v1.json`, launched 27 December with the owner's go-ahead): five branches from bet 14 on its own hands, four passes each, both models: control, steady .3, whole hand, those two together, more deliberate. Peak learning rate .001, a tenth of the run to reach it.

| All five right | Named | Ordinary |
|---|---|---|
| Bet 14 now | 52 % | 51 % |
| Control, predicted | 53 % | 53 % |
| Steady .3 | 54 % | 55 % |
| Whole hand | 56 % | 54 % |
| Both | 57 % | 55 % |
| More deliberate | 54 % | 51 % |

- **The winner** has the largest mean gain over the control on named poses, ordinary movement and deliberate hands, with an interval above zero on two of them and below zero on none, and held fingers that drift less than .01 a second. If no branch does that, the control's settings go on.
- **If even the best branch is under bet 14** on both the named poses and ordinary movement, going on from a finished model does not work. Then stop and ask the owner.

**What came out of step 1** ([note](/simcap/a/2026-12-27-from-14-branches-v1.md)): both changes together win, ahead of the control on named poses (+10.2 points), ordinary movement (+2.7) and deliberate hands (+5.2). All five right: named 62 %, ordinary 54 %, hard hands 23 %. The control gained almost nothing over bet 14. The biggest misses grew a little on hard and deliberate hands.

**Step 2, about $1.30** (`simcap-jobs/from-14-longer-v1.json`, first tried 27 December with the owner's go-ahead; it stopped before any training, as the GPUs were too slow to load the files, and cost about $.75, mostly wasted GPU time and the new hands, which are kept; a second try the same day stopped after 3 minutes for the same reason, about $.15): the winner goes on for 16 passes on 51 200 hands no run has seen. The first pass mark, named 57 % and ordinary 55 %, was written before step 1. Step 1 passed the first half of it and missed the second by half a point, so step 2 is held to more:

- **Pass mark:** ahead of step 1's winner with an interval above zero on two of named poses, ordinary movement and deliberate hands, and below zero on none. In the worst tenth of readings of deliberate hands, the worst finger is no more than .75 out.
- **Prediction:** named 65 %, ordinary 57 %, deliberate 28 % (from 62, 54 and 24).
- **If it fails,** step 1's winner stays the best model, and the next question is the biggest misses, not more training.
- **Then the second sealed set is opened once,** for bet 14, step 1's winner and the new model. Prediction: 15, 19 and 21 %. It counts if the difference from bet 14 has an interval above zero.

The whole bet stays under $3.30.

**What came out of step 2** ([note](/simcap/a/2026-12-27-from-14-longer-v1.md), third try, 27 December, about $1.10; the whole bet about $3.25): the pass mark is met. Named 66 %, ordinary 57 %, deliberate 27 %, each ahead of step 1's winner, and .74 in the worst tenth. **The sealed set does not count as a gain:** 16, 13 and 16 %, and the difference from bet 14 is +0.1 points (−3.2 to 3.3). Most of the second 22 hands have two or more fingers bent part-way. The best guess from one still reading gets 1 to 2 % of them, with a second sensor 15 %. So no more of the same training.

## Free check: straight or curled? (27 December, written before it ran)
Reading any bend of any finger stays the goal. But many gestures come down to which fingers are curled, and that decides what one sensor is good for today.

**The test:** all 32 hands with each finger straight or curled and the thumb out or across the palm, 24 sessions of hands with their own proportions, a new version of each hand every time (`simcap-history-data.mjs`, set `patterns`, seeds from 7200). A finger counts as curled when the model puts it past halfway: .55, and .34 for the thumb, taken from the true bends only. The step 2 models, with bet 14 alongside.

- **One sensor supports a set of gestures** if at least 8 of the 16 patterns of index to little are read right in 90 % of their readings, and 90 % of the times each is reported it is true. And if, allowed to say “not sure”, the model answers on at least 70 % of readings with 95 % of the answers right. The limit for that is set on 16 other sessions.
- **Predictions:** all four fingers right in 80 % of readings (bet 14: 72 %), with the thumb 72 %. The weakest finger after the thumb is the ring finger. 6 patterns reach 90 %, and the worst are those where the ring finger differs from both its neighbours. With “not sure” it answers on 65 %. So I expect it to miss narrowly.
- **A risk to measure:** on half-bent hands the right answer is “not sure”. Prediction: 40 % get a sure answer all the same.
- **If it passes,** the note names the patterns that work. **If not,** it names the ones that are mixed up.

**What came out** ([note](/simcap/a/2026-12-27-straight-or-curled-v1.md)): it fails by this rule. 4 of 16 patterns, not 8, and with “not sure” it answers on 63 %, not 70 %. All four fingers are right in 84 % of readings, 78 % with the thumb, and 28 % of half-bent hands get a sure answer. A straight middle or ring finger beside a curled one is the usual mistake. Looked at afterwards: on the ten hands the named gestures use it is 95 % right, and 99 % when it may say “not sure” on a sixth of them.

## Free checks before the next paid run (25 December, written before they ran)
An outside review asked for the whole hand to be the score, for two sensors as a yardstick, and for hands of other sizes. The main score from now on is **all five fingers within .2 at the same moment**. The error of the worst finger, fingertip error in mm and the average come with it.

1. **Bets 11 and 13 again, whole hand.** Prediction: told the set-up, about twice as many readings have all five right on the named poses (35 % against 17 %), and fingertips are still over 10 mm out. For the drawn hand to be called usable, half the readings need all five right and fingertips must be within 10 mm.
2. **The same models on hands 12 % smaller and larger.** All training so far used one hand size. If the average error on the named poses rises by a quarter or more at either size, the next paid run must train on many sizes. Prediction: it does.
3. **Where to put one sensor or two**, by look-up with the set-up known, hand still, random deliberate hands, the same ring fits for every design, three hand sizes. The designs: one in the centre, one on the index side, a second 14 mm from each of those, and one on each side of the palm.
   - *The index side beats the centre* if it adds 5 points or more. Prediction: it does not, about 2.
   - *A second sensor matters* if the best pair adds 10 points or more over the best single sensor, on random hands and on the named poses, at every size. Prediction: yes.
   - *Further apart is better* if a sensor on each side adds 5 points or more over the better close pair. Prediction: yes.
   - *Size must be known* if a look-up that expects the usual hand loses a quarter or more of its correct readings on hands 12 % smaller or larger. Prediction: yes.
   - Hands the puck or a magnet hides from a sensor count as wrong.
4. **A sealed test** (`devtools/simcap-sealed.mjs`): 22 hands that nobody has scored a current model on, each session with its own hand size. It is opened once, for the model that comes out of all this. Every opening is logged.

**What came out** ([whole hand and hand size](/simcap/a/2026-12-25-whole-hand-v1.md), [one or two sensors](/simcap/a/2026-12-25-one-or-two-sensors-v1.md)): 1 as predicted. 2 half wrong: bet 11 copes with other sizes, bet 13 loses all it gained. 3: the index side adds 1 point on random hands and 10 on the named poses; the best pair adds 8, just under the mark (10 with a larger look-up); one on each side beats a close pair; size matters on smaller hands. 4: still shut.

## Not worth buying now
**The wrist with one sensor.** One finger gives 10–15 µT there, about what 10° of wrist bend gives, and a single-reading estimate leaves 85 % of the uncertainty. The answer is nearly certain, so the run would teach little. Reopen it for stronger magnets or two sensors.

## Free, needs the owner
- Turn the puck over in every direction for 30 s with the battery in, then out if it can be powered another way.
- One recording with puck and rings fixed, each pose repeated.

## What each run reports
Training loss, validation loss, and training and validation error for every pass; error by finger, by time since start, and on isolated single-finger moves; how often the stated 95 % range is right; the same model with the magnetometer blanked. Plots are made automatically.
