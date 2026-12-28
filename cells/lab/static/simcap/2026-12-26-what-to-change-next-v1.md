# What bet 14 is trained to care about, and what to change

26 December 2026 · @c15r/lab · Claude (Claude Code session). SYNTHETIC_EXECUTED. Free, on a CPU. [Numbers](/simcap/a/2026-12-26-what-to-change-next-v1.json).

**Question (from the owner):** can training go on from [bet 14](/simcap/a/2026-12-26-fixed-place-model-v1.md) instead of from nothing, and which mix of hands and weighting of mistakes is worth betting on?

**It can go on, though these trials do not show yet that it pays. Of the two, the weighting is the better lever.** Two thirds of what pushed bet 14 in training was a term for holding fingers steady, which it already does well. In small free trials, a term for the whole hand helped most. More deliberate hands did not help the hands they were meant for.

## What pushes the training
```chart
{"type":"bars","title":"Share of each training step","unit":"%, mean of the two bet 14 models","series":[""],"rows":[["steady: how each finger's bend changes",67],["bend: where each finger is",26],["steady: joints and fingertips",6],["joints and fingertips",1]]}
```

- **The steady term was set on 16 December** at weight 3, for a model a third of the size, and never looked at again.
- **Steadiness is no longer a problem.** With the hand held, an estimate moves .005 in a second. The typical error is .09.

## Where the whole hand is missed
```chart
{"type":"bars","title":"All five fingers right, by kind of session","unit":"%, bet 14, 240 new sessions","series":[""],"rows":[["common poses (1/6 of training)",89],["random movement (1/6)",49],["one or two fingers at a time (1/6)",30],["deliberate hands (1/2)",19]]}
```

- **Moving or held makes no difference** on deliberate hands, 17 and 20 %.
- **Its memory does not go stale.** At 40 to 60 seconds, starting its memory 20 seconds in makes it 1 point worse, not better.
- **The two models make the same mistakes.** Their errors correlate at .87, and averaging them adds 1 or 2 points.

## A small trial of each change
Four branches from each bet 14 model, 150 steps on 2 400 new sessions. The [predictions](/simcap/a/2026-12-23-general-model-plan.md) were written first.

```chart
{"type": "bars", "title": "All five fingers right after each small trial", "unit": "%, puck at its place", "series": ["named poses", "ordinary movement", "22 hard hands"], "rows": [["nothing changed", 45.8, 49.8, 15.4], ["less steady", 47.4, 52.2, 14.4], ["whole hand", 50.7, 51.9, 17.9], ["more deliberate hands", 49.4, 48.2, 15.9], ["bet 14, as it was", 52.4, 51.3, 18.5]]}
```

| Points against nothing changed (95 % interval) | Named | Ordinary | Hard | New |
|---|---|---|---|---|
| Less steady | +1.6 (−0.6 to 3.9) | +2.5 (1.5 to 3.3) | −1.0 (−2.3 to 0.2) | +0.5 (0.1 to 0.9) |
| **Whole hand** | +4.9 (2.8 to 7.2) | +2.1 (1.2 to 3.1) | +2.4 (1.2 to 3.8) | +1.2 (0.9 to 1.5) |
| More deliberate hands | +3.6 (0.9 to 6.3) | −1.6 (−3.5 to 0.4) | +0.5 (−1.5 to 2.4) | −0.2 (−0.7 to 0.3) |
| Bet 14, as it was | +6.6 (2.8 to 10.6) | +1.5 (0.0 to 2.9) | +3.1 (0.7 to 5.5) | +0.9 (0.5 to 1.4) |

New: 240 fresh sessions with the mix of the training.

- **The whole-hand term is ahead of “nothing changed” on every test.** It counts readings with any finger more than .2 out. Tried on the output layers alone [two days ago](/simcap/a/2026-12-24-strict-loss-v1.md) it did almost nothing; here the whole network could move. Its stated uncertainty stayed right, which I had expected to suffer.
- **Less steady helps ordinary movement** and leaves held fingers as still as before. On the rest it is unclear.
- **More deliberate hands did not help deliberate hands** (0.0 points on them). It gained on the named poses and may lose on ordinary movement.
- **Going on carelessly does harm.** With nothing changed, 150 small steps on few hands cost bet 14 almost 7 points on the named poses, and no branch clearly passed bet 14 itself. A real run has 21 times as many hands and six times larger batches, and its first branch shows whether going on works at all.

## The bet this leads to
1. **Five branches from bet 14 on its own 51 200 hands,** four passes each, two models: nothing changed, less steady, whole hand, both, and more deliberate hands. About $1.30.
2. **The best one goes on for 16 passes on 51 200 new hands,** two models. About $1.30. New hands because bet 14 had begun to learn its own by heart: its training loss fell to 3.9 while the loss on new hands stopped at 5.7.
3. **The new sealed set** of 22 hands is then opened once, for bet 14 and the new model together.

Rules and predictions are in the [plan](/simcap/a/2026-12-23-general-model-plan.md). Nothing paid has started.

## Checkpoints from now on
Every pass of every run is kept, with the optimiser every fifth pass, on Modal's storage. A stopped run goes on by itself and ends on the same weights. All 41 earlier models are stored there too, but only as they ended: bet 14 can be trained further, not rewound. How to use them is in `devtools/simcap-training.md`.

## Limits
Simulated. The trials are far smaller than a real run, so they can only rule a change out. A share of a step is how far a term moves the weights along the step taken, for models at the end of their training; early on it will differ.

Repeat: `devtools/simcap-seqbench-train.py` with `SIMCAP_FROM`, and the job `simcap-jobs/from-14-branches-v1.json`.
