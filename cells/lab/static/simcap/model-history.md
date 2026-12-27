# How the models have improved, bet by bet

27 December 2026 · @c15r/lab · Claude (Claude Code session). SYNTHETIC_EXECUTED. Asked for by the owner. A living page: each new bet adds a point. [Numbers](/simcap/a/model-history.json).

**For one score on one wider test, see [the review](/simcap/a/2026-12-27-review-v1.md).** There the current model gets 44 %, against 66 % on the named poses here.

**The whole hand hardly improved for nine bets, then went from 12 % to 66 % in six.** The average error hid this. From bet 1 to bet 9 it fell by almost a third on the named poses, while the share of readings with all five fingers right stayed between 9 and 14 %.

Every model here read the same sessions: today's device with the puck at its fixed place, two trained models a bet, 16 sessions a test. Right means within .2 of the true bend, where 0 is open and 1 closed.

```chart
{"type":"lines","title":"All five fingers right at once","x":"bet","y":"% of readings with every finger within .2","min":0,"max":70,"dots":true,"names":["1st","1","2","3","4","5","6","7","8","9","10","11","12","13","14","15","15+"],"series":[{"name":"named poses","slot":1,"points":[[0,13.0],[1,12.7],[2,8.7],[3,9.0],[4,10.0],[5,11.6],[6,12.3],[7,13.6],[8,10.4],[9,12.1],[10,18.1],[11,19.6],[12,20.7],[14,52.1],[15,61.8],[16,66.1]],"aside":[[13,36.5]]},{"name":"ordinary movement","slot":2,"points":[[0,15.2],[1,19.3],[2,18.5],[3,20.0],[4,25.2],[5,28.2],[6,24.3],[7,23.1],[8,15.6],[9,22.3],[10,32.1],[11,40.1],[12,38.1],[14,51.3],[15,54.5],[16,56.9]],"aside":[[13,52.2]]},{"name":"22 hard hands","slot":3,"points":[[0,0.1],[1,0.1],[2,0.1],[3,0.0],[4,0.1],[5,0.1],[6,0.9],[7,0.3],[8,0.4],[9,1.0],[10,0.9],[11,4.6],[12,3.7],[14,18.7],[15,23.0],[16,27.8]],"aside":[[13,5.7]]}]}
```

```chart
{"type":"lines","title":"The worst finger's error","x":"bet","y":"median error of whichever finger is worst (lower is better)","min":0,"max":0.8,"dots":true,"names":["1st","1","2","3","4","5","6","7","8","9","10","11","12","13","14","15","15+"],"series":[{"name":"named poses","slot":1,"points":[[0,0.558],[1,0.551],[2,0.541],[3,0.541],[4,0.552],[5,0.517],[6,0.48],[7,0.465],[8,0.484],[9,0.495],[10,0.405],[11,0.36],[12,0.362],[14,0.195],[15,0.166],[16,0.16]],"aside":[[13,0.253]]},{"name":"ordinary movement","slot":2,"points":[[0,0.34],[1,0.301],[2,0.306],[3,0.296],[4,0.272],[5,0.262],[6,0.277],[7,0.284],[8,0.33],[9,0.291],[10,0.25],[11,0.225],[12,0.229],[14,0.197],[15,0.191],[16,0.185]],"aside":[[13,0.195]]},{"name":"22 hard hands","slot":3,"points":[[0,0.679],[1,0.677],[2,0.674],[3,0.668],[4,0.689],[5,0.668],[6,0.642],[7,0.65],[8,0.643],[9,0.677],[10,0.602],[11,0.565],[12,0.547],[14,0.301],[15,0.3],[16,0.277]],"aside":[[13,0.539]]}]}
```

```chart
{"type":"lines","title":"Single fingers right","x":"bet","y":"% of single fingers within .2","min":0,"max":100,"dots":true,"names":["1st","1","2","3","4","5","6","7","8","9","10","11","12","13","14","15","15+"],"series":[{"name":"named poses","slot":1,"points":[[0,38.3],[1,39.6],[2,36.5],[3,38.5],[4,37.2],[5,40.4],[6,49.0],[7,50.1],[8,44.1],[9,51.6],[10,58.6],[11,65.2],[12,66.7],[14,85.6],[15,88.9],[16,90.0]],"aside":[[13,78.2]]},{"name":"ordinary movement","slot":2,"points":[[0,61.5],[1,66.2],[2,64.8],[3,66.2],[4,71.0],[5,73.4],[6,69.5],[7,69.7],[8,61.9],[9,68.9],[10,75.5],[11,80.2],[12,80.0],[14,85.9],[15,87.0],[16,87.9]],"aside":[[13,86.6]]},{"name":"22 hard hands","slot":3,"points":[[0,29.2],[1,28.5],[2,27.0],[3,26.1],[4,26.6],[5,30.0],[6,37.6],[7,36.7],[8,33.5],[9,39.8],[10,42.6],[11,52.5],[12,52.0],[14,71.5],[15,74.3],[16,76.8]],"aside":[[13,52.8]]}]}
```

```chart
{"type":"lines","title":"The average finger's error","x":"bet","y":"median flexion error, 0 open to 1 closed (lower is better)","min":0,"max":0.4,"dots":true,"names":["1st","1","2","3","4","5","6","7","8","9","10","11","12","13","14","15","15+"],"series":[{"name":"named poses","slot":1,"points":[[0,0.28],[1,0.276],[2,0.29],[3,0.278],[4,0.285],[5,0.262],[6,0.204],[7,0.2],[8,0.23],[9,0.191],[10,0.161],[11,0.132],[12,0.134],[14,0.078],[15,0.068],[16,0.063]],"aside":[[13,0.088]]},{"name":"ordinary movement","slot":2,"points":[[0,0.154],[1,0.141],[2,0.143],[3,0.138],[4,0.121],[5,0.116],[6,0.132],[7,0.126],[8,0.152],[9,0.128],[10,0.108],[11,0.097],[12,0.098],[14,0.082],[15,0.08],[16,0.078]],"aside":[[13,0.077]]},{"name":"22 hard hands","slot":3,"points":[[0,0.323],[1,0.336],[2,0.357],[3,0.362],[4,0.357],[5,0.318],[6,0.273],[7,0.278],[8,0.304],[9,0.26],[10,0.244],[11,0.188],[12,0.189],[14,0.116],[15,0.113],[16,0.104]],"aside":[[13,0.186]]}]}
```

The hollow point is bet 13, which was told exactly how the device sat. It measures what that is worth; no wearer could use it.

## What each bet changed
| Bet | Change | Named: all five | Ordinary | Hard |
|---|---|---|---|---|
| 1st | 1 600 simulated hands | 13 % | 15 % | 0 % |
| 1 | 6 400 hands | 13 % | 19 % | 0 % |
| 2 | the real puck, in any set-up | 9 % | 19 % | 0 % |
| 3 | firmware without stalls | 9 % | 20 % | 0 % |
| 4 | twice the training | 10 % | 25 % | 0 % |
| 5 | 12 800 hands; fingers nudge the puck | 12 % | 28 % | 0 % |
| 6 | half of the hands deliberate | 12 % | 24 % | 1 % |
| 7 | rings as worn, any finger speed | 14 % | 23 % | 0 % |
| 8 | a larger network (steps too big) | 10 % | 16 % | 0 % |
| 9 | smaller steps | 12 % | 22 % | 1 % |
| 10 | **51 200 hands** | 18 % | 32 % | 1 % |
| 11 | **twice the training** | 20 % | 40 % | 5 % |
| 12 | more weight on hard readings | 21 % | 38 % | 4 % |
| 13 | told the exact set-up (a measurement) | 36 % | 52 % | 6 % |
| 14 | **the puck always in one place**, many different hands | 52 % | 51 % | 19 % |
| 15 | [on from bet 14](/simcap/a/2026-12-27-from-14-branches-v1.md): **less weight on steadiness, a term for the whole hand** | 62 % | 54 % | 23 % |
| 15+ | [16 more passes](/simcap/a/2026-12-27-from-14-longer-v1.md) on 51 200 new hands | 66 % | 57 % | 28 % |

- **Four changes did most of the work:** four times the hands (bet 10), twice the training on them (bet 11), a fixed place (bet 14) and scoring the whole hand in the loss (bet 15).
- **Bet 14's step is a better device as much as a better model.** The bets before it learned to cope with a puck worn anywhere. Worn anywhere, bet 14 gets 10 % on the named poses and bet 11 gets 17 %.
- **The worst finger is the measure to watch.** All five fingers are right exactly when the worst one is.
- **The hard hands may flatter the last steps.** On a second sealed set of 22, opened once on 27 December, bet 15+ gets 16 %, the same as bet 14, and bet 15 gets 13 % ([note](/simcap/a/2026-12-27-from-14-longer-v1.md)).
- **The hard hands** are the 22 of the [sealed test](/simcap/a/2026-12-26-fixed-place-model-v1.md), opened for bet 14. Until bet 10 they were almost never right.

## Limits
Simulated. The first models were trained before the puck's steel was in the simulator, so this test is harder on them than their own was. The named poses have steered choices since bet 6. No nearby metal and no walking. Differences under about 4 points are within the noise of 16 sessions.

Models from before 23 December are left out: they were made for rings on the back of the fingers.

Repeat: `devtools/simcap-history-data.mjs`, then `devtools/simcap-history-score.py`.
