# Magnets on the fingernails: a free check says they may beat rings

24 December 2026 · @c15r/lab · Claude (Claude Code session). SYNTHETIC_EXECUTED. Asked by the owner. [Numbers](/simcap/a/2026-12-24-nail-magnets-v1.json).

A look-up, not a trained model: one still reading, matched against 4 000 random deliberate hands. All five magnets aligned, one sensor on the palm, eight sessions. Fingers stop at the puck by their skin, the same way for both layouts.

```chart
{"type": "bars", "title": "Look-up error, one sensor", "unit": "median flexion error", "series": ["rings", "nails"], "rows": [["your poses, fit known", 0.081, 0.069], ["your poses, fit unknown", 0.097, 0.069], ["random hands, fit known", 0.131, 0.103], ["random hands, fit unknown", 0.159, 0.107]]}
```

- **Fit unknown is the fair comparison.** Rings may turn 15° and slide 8 mm; a glued nail magnet 10° and 2 mm. Nails are better by .026 per session on the named poses (95 % interval .012 to .040) and .048 on random hands (.029 to .070).
- **Fit known:** the gain on named poses is .012 and unsettled (−.004 to .031). So much of the advantage is that a nail magnet stays put.
- **Not better everywhere:** "four" stays hard (.30), and "claw" gets worse (.17 to .31).
- **The signal is weaker.** Opening to 60 % of a fist changes the field by about 420 µT against 870 µT for rings; one finger gives 90 to 120 µT against 280 to 380.
- **The tip joint becomes visible:** 20° at the index tip changes the field by 32 µT. With rings it is 0.

## Looked at again on 30 December: all five fingers at once
Astra suggested making nails a main set-up, mostly because in 20,000 simulated hands they never drove either of two chips past its range. That leaves open whether hands are easier to tell apart. This look-up asks that, with rings on the back of the finger as well. Free, no network, no Earth field, one hand size.

```chart
{"type":"bars","title":"One sensor, one still reading","unit":"% with all five fingers right","series":["fit known","fit not known"],"rows":[["palm rings",34.0,7.3],["palm rings held as firmly as nails",34.0,14.0],["rings on the back",32.3,12.3],["nails",35.7,21.0]],"note":"300 hands, about 3 points of luck either way. A coarse look-up, so compare the bars and not their height."}
```

- **Knowing the fit, where the magnet sits hardly matters** with one sensor: 32 to 36 %.
- **Not knowing it, nails lead:** 21 % against 7 for palm rings and 12 for rings on the back. Two sensors: 33, 20 and 25.
- **About half of that is the firmer hold.** Palm rings held as firmly as nails get 14 %.
- **The moving fingertip costs nails a little.** With every joint up to 12° off its usual share, nails fall to 16 %, palm rings get 8 and rings on the back 7.
- **Range is a two-sensor matter.** With palm rings 5 % of hands take one of two chips past 5 mT, as Astra found, and none with a single sensor.
- **The signal is less than half,** 350 µT against 766. Earth's field and the wrist, left out here, would weigh about twice as much. A magnet a third as thick would make it a third again.

**Later that day, following whole sessions, it was a draw:** with Earth's field and a moving wrist one sensor gets 91 % with nails and 95 with palm rings, in 24 sessions ([the ladder](/simcap/a/2026-12-29-ladder-v1.md), step 4). So the lead above goes once the hand has moved for some seconds.

One still reading understates every layout: a session's movement also shows how the magnets sit ([the ladder](/simcap/a/2026-12-29-ladder-v1.md), step 3).

Repeat: `devtools/simcap-ladder-worn.py OUT palm|palm_snug|back|nail`.

## Limits of the first check
The look-up knows the hand's heading and tilt and how the puck sits. A trained model does not, and Earth's field weighs more against a weaker signal, so nails could lose some of this lead. The numbers here differ slightly from the bet 6 look-up, which had no skin stop and a larger library.

Earlier related work: [distal rings](/simcap/a/2026-12-13-ring-slip-review.md), December 13 and 15, moved one or two rings to the end segment, never magnets on the nails.

Decision: NOT NOW (30 December; it was proposed until then). Followed over time, nails give no better readings than palm rings, so there is no case yet for a training run on them. They stay a candidate, as step 4 left out slipping rings and fingertips that bend on their own.

Repeat: `WORN=nails FIT=10,2` and `WORN=rings FIT=15,8` with `devtools/simcap-tell-apart.mjs OUT FIRST END 4000`, seeds 900 to 907.
