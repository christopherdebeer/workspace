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

## Limits
The look-up knows the hand's heading and tilt and how the puck sits. A trained model does not, and Earth's field weighs more against a weaker signal, so nails could lose some of this lead. The numbers here differ slightly from the bet 6 look-up, which had no skin stop and a larger library.

Earlier related work: [distal rings](/simcap/a/2026-12-13-ring-slip-review.md), December 13 and 15, moved one or two rings to the end segment, never magnets on the nails.

Decision: PROPOSED. Worth a training bet after the current questions are settled. Not started; it waits for the owner.

Repeat: `WORN=nails FIT=10,2` and `WORN=rings FIT=15,8` with `devtools/simcap-tell-apart.mjs OUT FIRST END 4000`, seeds 900 to 907.
