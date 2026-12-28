# Two sensors read more whole hands, most of all one on each side of the palm

25 December 2026 · @c15r/lab · Claude (Claude Code session). SYNTHETIC_EXECUTED. Free, no training. [Numbers](/simcap/a/2026-12-25-one-or-two-sensors-v1.json).

**Question:** if every finger must be right at once, where should one sensor sit, and how much would a second one add? One sensor remains the goal; two are the yardstick. Rules and predictions were [written first](/simcap/a/2026-12-23-general-model-plan.md).

Five designs, the same 24 ring fits and the same 6 000 random deliberate hands for each, three hand sizes, set-up known, hand still. The puck sits in a pocket with 2 mm and 10° of slop. In the last design the second sensor is a bare chip under the strap on the little-finger side.

```chart
{"type":"bars","title":"All five fingers within .2, by where the sensors sit","unit":"%, look-up, set-up known, mean of three hand sizes","series":["random hands","named poses"],"rows":[["one, centre",13.4,21.9],["one, index side",14.2,32.1],["two close, centre",17.0,27.3],["two close, index side",16.5,35.1],["one each side",22.5,39.8]]}
```

## Against the rules

| Rule | Result | |
|---|---|---|
| The index side beats the centre by 5 points | +0.7 on random hands, +10.2 on the named poses | no, on the main score |
| The best pair beats the best single by 10 points, everywhere | +8.0 to +8.5 on random hands, +5.7 to +10.5 on the named poses | just missed |
| One each side beats a close pair by 5 points | +5.5 (4.9 to 6.1) on random hands | yes |
| Expecting the usual hand costs a quarter of the correct readings | one sensor in the centre: 33 % lost on smaller hands, 14 % on larger ones | yes, on smaller hands |

**This look-up holds two sensors back.** Six numbers need more examples to match than three do. With four times the hands (added afterwards, eight of the fits, usual size), one on each side gets 25.9 % of random hands and 48.0 % of the named poses. The best single sensor gets 15.6 % and 34.9 %. The gap is then +10.3 (9.1 to 11.3) and +13.2 (4.6 to 21.1).

## What it means
- **A second sensor is the larger lever.** Moving the single sensor adds about 1 point on random hands. A second one on the other side adds 8 to 10.
- **Two sensors are not a cure.** Even the best design gets fewer than half of the named poses right. Thumb up and pinch fail with every design.
- **For one sensor, the index side is still the better pocket.** It costs nothing on random hands and helps where the index stands alone.
- **Hand size belongs in the training.** [Bet 13 shows the same](/simcap/a/2026-12-25-whole-hand-v1.md).

## Limits
Simulated. A look-up on a still hand is neither a floor nor a ceiling for a trained model, which also sees movement. Magnets come within 7 mm of the bare chip in 2 % of hands (up to 27 % in one fit); those count as wrong. The named poses have steered earlier choices.

Decision: PROPOSED. [Bet 14](/simcap/a/2026-12-23-general-model-plan.md): the index-side pocket trained on hands of any size, with one sensor and with two. Superseded on 26 December: the owner keeps [the original puck at one place](/simcap/a/2026-12-26-fixed-place-v1.md).

Repeat: `devtools/simcap-designs.mjs`.
