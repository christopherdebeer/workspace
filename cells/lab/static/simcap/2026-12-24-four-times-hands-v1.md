# Bet 10: four times the hands passes both marks

24 December 2026 · @c15r/lab · Claude (Claude Code session). SYNTHETIC_EXECUTED. Bet 9 with 51 200 training hands instead of 12 800, for the same number of training steps ([plan](/simcap/a/2026-12-23-general-model-plan.md)). Two models. [Numbers](/simcap/a/2026-12-24-four-times-hands-v1.json).

## Result
| Rings as worn | Bet 9 | Bet 10 | Mark |
|---|---|---|---|
| C: named poses | .194 | **.179** | .180 |
| D: ordinary, any speed | .132 | **.113** | .127 |

- **Ordinary movement** beats the prediction (.122 to .131): .017 per session below bet 9 (95 % interval .015 to .020).
- **Named poses** pass by a hair: .016 per session below bet 9 (.004 to .029). The two models score .185 and .173, so one of them alone would miss.

```chart
{"type":"bars","title":"Named poses, hardest first","unit":"median flexion error","series":["bet 9 models","bet 10 models"],"rows":[["three thumb",0.37,0.33],["two together",0.39,0.33],["ell",0.4,0.33],["horns",0.34,0.31],["two",0.33,0.31],["thumb up",0.28,0.29],["point",0.3,0.28],["four",0.36,0.26],["three",0.27,0.24],["beckon",0.23,0.23],["fist",0.25,0.18],["loose fist",0.15,0.17],["claw",0.15,0.14],["ok",0.14,0.13],["pinch",0.11,0.11],["relaxed",0.11,0.1],["cup",0.09,0.08],["spread",0.09,0.07],["flat",0.08,0.07]]}
```

## Memorising is gone
```chart
{"type":"lines","title":"Error on new hands and training hands","x":"training steps, hundreds","y":"median flexion error, mean of two seeds","series":[{"name":"bet 10, new","points":[[5,0.2341],[11,0.2293],[16,0.2118],[21,0.1928],[27,0.1815],[32,0.1709],[37,0.1656],[43,0.158],[48,0.1511],[53,0.1493]],"slot":1},{"name":"bet 10, training","points":[[5,0.2346],[11,0.2278],[16,0.2104],[21,0.191],[27,0.1789],[32,0.1671],[37,0.1591],[43,0.1522],[48,0.1474],[53,0.1458]],"slot":2},{"name":"bet 9, new","points":[[1,0.2715],[3,0.2636],[4,0.2465],[5,0.2389],[7,0.2288],[8,0.2256],[9,0.2265],[11,0.2157],[12,0.2126],[13,0.2141],[15,0.2056],[16,0.2017],[17,0.2064],[19,0.2015],[20,0.1971],[21,0.2009],[23,0.1901],[24,0.1903],[25,0.1865],[27,0.187],[28,0.1845],[29,0.1839],[31,0.1812],[32,0.1782],[33,0.1773],[35,0.1784],[36,0.1755],[37,0.1734],[39,0.1739],[40,0.1739],[41,0.1724],[43,0.1725],[44,0.1716],[45,0.1718],[47,0.1714],[48,0.1709],[49,0.1706],[51,0.1703],[52,0.1705],[53,0.1704]],"slot":3},{"name":"bet 9, training","points":[[1,0.2753],[3,0.2689],[4,0.2542],[5,0.2508],[7,0.239],[8,0.2349],[9,0.2331],[11,0.2228],[12,0.2179],[13,0.2197],[15,0.2091],[16,0.2046],[17,0.2069],[19,0.2016],[20,0.1936],[21,0.1947],[23,0.1864],[24,0.1845],[25,0.1787],[27,0.1785],[28,0.1754],[29,0.1713],[31,0.1681],[32,0.1622],[33,0.16],[35,0.1593],[36,0.1541],[37,0.1525],[39,0.1482],[40,0.1468],[41,0.1432],[43,0.1419],[44,0.1399],[45,0.1393],[47,0.1377],[48,0.1368],[49,0.1363],[51,0.1359],[52,0.1358],[53,0.1357]],"slot":4}]}
```

```chart
{"type":"lines","title":"Loss on new hands","x":"training steps, hundreds","y":"loss, mean of two seeds","series":[{"name":"bet 10","points":[[5,34.0],[11,31.4],[16,28.57],[21,26.32],[27,24.58],[32,22.93],[37,21.44],[43,20.33],[48,19.63],[53,19.45]],"slot":1},{"name":"bet 9","points":[[1,38.82],[3,37.43],[4,35.51],[5,34.33],[7,33.36],[8,32.66],[9,31.87],[11,31.31],[12,30.68],[13,30.02],[15,29.51],[16,29.08],[17,28.5],[19,28.24],[20,28.1],[21,28.08],[23,27.44],[24,27.43],[25,27.42],[27,27.43],[28,27.16],[29,27.54],[31,27.37],[32,27.63],[33,28.03],[35,27.72],[36,28.2],[37,28.41],[39,28.76],[40,28.77],[41,29.0],[43,29.13],[44,29.48],[45,29.46],[47,29.57],[48,29.87],[49,29.83],[51,29.84],[52,29.87],[53,29.86]],"slot":2}]}
```

```chart
{"type":"lines","title":"Training loss","x":"training steps, hundreds","y":"loss on training hands, mean of two seeds","series":[{"name":"bet 10","points":[[5,37.58],[11,32.92],[16,30.49],[21,28.16],[27,26.22],[32,24.15],[37,22.21],[43,20.68],[48,19.54],[53,19.05]],"slot":1},{"name":"bet 9","points":[[1,41.88],[3,37.78],[4,36.19],[5,34.8],[7,33.98],[8,32.94],[9,32.52],[11,31.84],[12,31.17],[13,30.55],[15,29.81],[16,28.98],[17,28.46],[19,27.74],[20,27.13],[21,26.61],[23,25.78],[24,25.39],[25,24.81],[27,24.24],[28,23.59],[29,22.69],[31,22.2],[32,21.66],[33,21.02],[35,20.21],[36,19.73],[37,19.1],[39,18.58],[40,17.96],[41,17.63],[43,17.17],[44,16.66],[45,16.47],[47,16.17],[48,15.89],[49,15.81],[51,15.7],[52,15.59],[53,15.42]],"slot":2}]}
```

- **The gap is .003** (.146 on training hands, .149 on new ones). Bet 9 had .034.
- **The loss on new hands falls to the end,** where bet 9's turned up halfway.
- **It is honest about its uncertainty again:** the truth is inside its stated range 95 % of the time, as it should be (bet 9: 90 %).
- **More steps might still help.** The curves flatten only as the learning rate runs out.

## Gradient sizes
Clipping acts on every step: the typical gradient is 13 to 18 times the limit of 1. So it is a constant brake, not insurance against rare spikes.

## The hard readings still count for little
The worst 10 % of readings hold 52 % of the squared error and 2.4 % of the loss's weight. The variance-weighted loss in the plan addresses this. It is built and untested.

## What it cost: my running total was wrong
- **Bet 10 cost about $2.80, not $1.60.** Reading 2 578 data files one at a time took 23 of the 37 minutes on the GPU.
- **All runs so far come to about $9.80 of the $10** at Modal's published prices, recounted from every run's log. Earlier notes and plans say less, because they left out part of the processor and memory cost.
- **So nothing more was run at that point.** The loader now reads files side by side. It gives identical results on a small set; its speed on Modal is untested.

## Limits
Simulated, without stalls. Two seeds. The second model, the better one on validation, is in the scene.

Decision: the scene's model is now bet 10, by the rule written before the run. PROPOSED: the variance-weighted loss next. Since then the owner has raised the limit to $20, and [bet 11](/simcap/a/2026-12-23-general-model-plan.md) trains this model twice as long first.

Repeat: `devtools/simcap-jobs/worn-broad-384-51200-v1.json`, then as in the [bet 7 note](/simcap/a/2026-12-23-worn-broad-long-v1.md).
