# Bet 11: twice the training, the largest step yet

24 December 2026 · @c15r/lab · Claude (Claude Code session). SYNTHETIC_EXECUTED. Bet 10 with 20 passes over the same 51 200 hands instead of 10 ([plan](/simcap/a/2026-12-23-general-model-plan.md)). Two models. [Numbers](/simcap/a/2026-12-24-twice-the-training-v1.json).

## Result: both marks pass clearly
| Rings as worn | Bet 10 | Bet 11 | Mark |
|---|---|---|---|
| C: named poses | .179 | **.147** | .168 |
| D: ordinary, any speed | .113 | **.098** | .106 |

- **Both beat their predictions** (.160 to .177, and .100 to .110).
- **Named poses:** .030 per session below bet 10 (95 % interval .021 to .040). The two models score .149 and .144.
- **Ordinary movement:** .014 per session below bet 10 (.012 to .016).

```chart
{"type":"bars","title":"Named poses, hardest first","unit":"median flexion error","series":["bet 10 models","bet 11 models"],"rows":[["ell",0.33,0.24],["three thumb",0.33,0.23],["two together",0.33,0.23],["point",0.28,0.23],["two",0.31,0.23],["horns",0.31,0.22],["thumb up",0.29,0.22],["claw",0.14,0.18],["beckon",0.23,0.17],["four",0.26,0.16],["three",0.24,0.15],["fist",0.18,0.15],["loose fist",0.17,0.15],["pinch",0.11,0.12],["ok",0.13,0.12],["cup",0.08,0.09],["relaxed",0.1,0.08],["spread",0.07,0.07],["flat",0.07,0.05]]}
```

- **The hardest poses improved most.** "Four" went from .26 to .16, "three thumb" from .33 to .23. "Claw" got worse (.13 to .18).
- **"Four" is now better than the still-hand look-up managed** (.30 to .39), so movement over time tells the model things one reading cannot.

## Learning curves
```chart
{"type":"lines","title":"Error on new hands and training hands","x":"pass through the 51 200 hands","y":"median flexion error, mean of two seeds","series":[{"name":"bet 11, new","points":[[1,0.243],[2,0.2326],[3,0.2232],[4,0.2083],[5,0.1968],[6,0.1852],[7,0.1793],[8,0.1721],[9,0.1612],[10,0.1555],[11,0.1535],[12,0.1477],[13,0.1397],[14,0.1352],[15,0.1331],[16,0.1298],[17,0.1286],[18,0.1268],[19,0.1265],[20,0.1262]],"slot":1},{"name":"bet 11, training","points":[[1,0.2445],[2,0.2344],[3,0.2218],[4,0.2087],[5,0.1924],[6,0.1825],[7,0.1769],[8,0.1714],[9,0.158],[10,0.1517],[11,0.1482],[12,0.143],[13,0.135],[14,0.1313],[15,0.128],[16,0.1256],[17,0.1234],[18,0.1212],[19,0.1205],[20,0.12]],"slot":2},{"name":"bet 10, new","points":[[1,0.2341],[2,0.2293],[3,0.2118],[4,0.1928],[5,0.1815],[6,0.1709],[7,0.1656],[8,0.158],[9,0.1511],[10,0.1493]],"slot":3},{"name":"bet 10, training","points":[[1,0.2346],[2,0.2278],[3,0.2104],[4,0.191],[5,0.1789],[6,0.1671],[7,0.1591],[8,0.1522],[9,0.1474],[10,0.1458]],"slot":4}]}
```

```chart
{"type":"lines","title":"Loss on new hands","x":"pass through the 51 200 hands","y":"loss, mean of two seeds","series":[{"name":"bet 11","points":[[1,35.4],[2,32.47],[3,30.76],[4,28.67],[5,27.09],[6,25.39],[7,23.6],[8,22.3],[9,20.84],[10,19.9],[11,18.85],[12,18.3],[13,17.56],[14,17.34],[15,16.71],[16,16.48],[17,16.26],[18,16.16],[19,16.04],[20,16.04]],"slot":1},{"name":"bet 10","points":[[1,34.0],[2,31.4],[3,28.57],[4,26.32],[5,24.58],[6,22.93],[7,21.44],[8,20.33],[9,19.63],[10,19.45]],"slot":2}]}
```

```chart
{"type":"lines","title":"Training loss","x":"pass through the 51 200 hands","y":"loss on training hands, mean of two seeds","series":[{"name":"bet 11","points":[[1,38.05],[2,33.93],[3,32.13],[4,30.34],[5,28.56],[6,26.75],[7,25.03],[8,23.36],[9,21.81],[10,20.53],[11,19.42],[12,18.36],[13,17.45],[14,16.6],[15,15.74],[16,15.09],[17,14.46],[18,14.13],[19,13.84],[20,13.68]],"slot":1},{"name":"bet 10","points":[[1,37.58],[2,32.92],[3,30.49],[4,28.16],[5,26.22],[6,24.15],[7,22.21],[8,20.68],[9,19.54],[10,19.05]],"slot":2}]}
```

- **The gap is .006** (.120 on training hands, .126 on new ones), so it is still not memorising much.
- **Slightly overconfident:** the truth is inside its stated range 94 % of the time on the broad test.
- **Not done yet, perhaps.** The loss on new hands was flat over the last two passes, but the learning rate is near zero by then, so that says little.

## The hard readings
The worst 10 % of readings hold 57 % of the squared error and 2.0 % of the loss's weight. More training did not change that. Bet 12 tests the loss that does.

## Cost
About $1.36. Loading took about 2 minutes, not 23. (Credited to a new loader at first; bet 14 took 23 again with it, so it was probably that these files had been read before.) All runs so far: about $11.10 of $20.

## Limits
Simulated, without stalls. Two seeds. The second model, the better one on validation, is in the scene.

Decision: the scene's model is now bet 11, by the rule written before the run. Next: bet 12 in the plan.

Repeat: `devtools/simcap-jobs/worn-broad-384-51200-long-v1.json`, then as in the [bet 7 note](/simcap/a/2026-12-23-worn-broad-long-v1.md).
