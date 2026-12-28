# If the puck always sits the same way, the model hardly needs telling

26 December 2026 · @c15r/lab · Claude (Claude Code session). SYNTHETIC_EXECUTED. Free, no training. [Numbers](/simcap/a/2026-12-26-fixed-place-v1.json).

**Question:** the owner wants to keep the original puck on its strap and take it that its place can be fixed. What does that allow, if the rings still sit a little differently each time?

![The same puck on a left and a right hand, the sensor on the thumb's side of both](/simcap/a/2026-12-26-two-hands.jpg)

Until now every training session had the puck turned any way, either side up, up to 15 mm off centre. Here it stays cover out, within 2 mm and 10°. Each reading is looked up among 400 other wearings, so nothing is known about this one. The score is all five fingers within .2 at once.

```chart
{"type":"bars","title":"All five fingers right","unit":"%, look-up, 24 wearings","series":["named poses","random hands"],"rows":[["puck anywhere, as trained so far",8.1,3.7],["puck anywhere, everything told",23.2,11.5],["fixed, sensor to the thumb",21.9,8.1],["the same, 8 mm to the thumb",28.5,8.3],["fixed, sensor to the little finger",16.4,9.1],["fixed, sensor to the wrist",14.0,9.2]]}
```

- **Fixing the place gives 91 % of what telling everything gave on the named poses, and 56 % on random hands.** I had predicted at least half. Nothing has to be measured or entered.
- **The sensor belongs on the thumb's side.** It sits 12 mm off the puck's middle, so the way the puck is turned moves it. Random hands hardly care; the named poses do.
- **Calibrating the rings is not needed yet.** Eight simple poses, held once, add 3.5 points (0.7 to 6.4) with the puck in the middle and nothing 8 mm over. I had predicted 5 or more, so that was wrong. That comes within 3 points (6 with the puck 8 mm over) of knowing the rings exactly.

## How well must it be held?

```chart
{"type":"bars","title":"Named poses, all five fingers right","unit":"%, look-up, puck 4 mm to the thumb","series":[""],"rows":[["2 mm, 10°",25.9],["2 mm, 20°",26.8],["4 mm, 10°",25.7],["4 mm, 20°",22.8],["8 mm, 10°",20.8],["2 mm, 45°",19.3],["2 mm, 90°",15.8],["2 mm, any turn",13.8]]}
```

**Within about 4 mm and 20° is enough.** Either one alone costs nothing measurable, both together about 3 points. 8 mm costs 5, and 45° costs 7. A puck in the right spot but free to turn loses 12 of the 26.

## Either hand
A right hand is a left hand mirrored. With the sensor on the strap's own line, putting the strap on end for end brings it to the thumb's side again. The right hand's magnet readings then equal the left's with one axis flipped: checked on 760 poses, no difference beyond rounding. So **one model can serve both hands**, without more training. The software has to know which hand it is on. If the strap is not turned round, the sensor lies on the little finger's side, and a model trained for the thumb's side would misread the hand.

## Must it train on many hands?
Asked by the owner. Until now "any size" meant one hand drawn larger or smaller. Now every hand also has its own palm breadth and depth, digit and bone lengths, and resting spread. The ratio of index to ring finger varies by 5 %, twice what [3 172 radiographs](https://pmc.ncbi.nlm.nih.gov/articles/PMC2423386) show (2.4 %).

| Examples from | Tried on other people's hands | Tried on the usual hand |
|---|---|---|
| the usual hand only | 19.4 % | 24.5 % |
| that hand in many sizes | 19.1 % | 23.2 % |
| hands with their own proportions | 20.3 % | 22.3 % |

Named poses, all five fingers right, 48 wearings. **It matters less than I expected.** I had predicted that examples of one hand would lose a fifth or more on other people's hands; they lose 0.9 points (−1.2 to 3.0). Rings that sit differently each time already blur the hand they sit on. Bet 14 still trains on many hands: a trained model is sharper than a look-up, [bet 13 lost all its gain on another size](/simcap/a/2026-12-25-whole-hand-v1.md), and the cost on the usual hand is about 2 points.

## The model in the scene, at this place
Bet 11 was trained with the puck anywhere. With the puck at the fixed place (4 mm, 20°) it gets 19.6 % of named poses and 40.1 % of ordinary movement, against 17.0 % and 36.3 % anywhere. On hands with their own proportions it gets 19.1 % and 35.5 %. A model trained for the place has to beat that.

## Limits
Simulated. A look-up uses one reading of a still hand, so its level says little about a trained model; the differences are the point. The usual hand only, except where it says otherwise. The puck's own steel is not mirrored between the hands; its correction leaves a few per cent. The named poses have steered earlier choices, this one included.

Decision: PROPOSED. [Bet 14](/simcap/a/2026-12-23-general-model-plan.md): the original puck at one place, many different hands, told nothing. Approved by the owner on 26 December.

Repeat: `devtools/simcap-fixed-place.mjs` (`WHO=own` for other hands), then `PLACE=strap devtools/simcap-whole-hand.mjs`.
