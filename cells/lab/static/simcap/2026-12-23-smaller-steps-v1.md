# Bet 9: smaller steps fix the larger network, and now it memorises

23 December 2026 · @c15r/lab · Claude (Claude Code session). SYNTHETIC_EXECUTED. Bet 8 with the learning rate peaking at .002 instead of .006 ([plan](/simcap/a/2026-12-23-general-model-plan.md)). Two models. [Numbers](/simcap/a/2026-12-23-smaller-steps-v1.json).

## Result: the best yet on both tests, just short of both marks
| Rings as worn | Bet 7 | Bet 8 | Bet 9 | Mark |
|---|---|---|---|---|
| C: named poses | .210 | .234 | **.194** | .190 |
| D: ordinary, any speed | .137 | .159 | **.132** | .130 |

Both are inside the predictions (.190 to .210, and .125 to .138).

```chart
{"type":"lines","title":"Training loss","x":"pass through the training data (133 steps each)","y":"loss on training hands, mean of two seeds","series":[{"name":"bet 9, peak .002","points":[[1,41.88],[2,37.78],[3,36.19],[4,34.8],[5,33.98],[6,32.94],[7,32.52],[8,31.84],[9,31.17],[10,30.55],[11,29.81],[12,28.98],[13,28.46],[14,27.74],[15,27.13],[16,26.61],[17,25.78],[18,25.39],[19,24.81],[20,24.24],[21,23.59],[22,22.69],[23,22.2],[24,21.66],[25,21.02],[26,20.21],[27,19.73],[28,19.1],[29,18.58],[30,17.96],[31,17.63],[32,17.17],[33,16.66],[34,16.47],[35,16.17],[36,15.89],[37,15.81],[38,15.7],[39,15.59],[40,15.42]],"slot":1},{"name":"bet 8, peak .006","points":[[1,39.53],[2,36.09],[3,34.42],[4,33.46],[5,32.73],[6,31.74],[7,31.33],[8,30.7],[9,30.38],[10,30.19],[11,30.32],[12,30.65],[13,31.06],[14,31.49],[15,31.92],[16,32.22],[17,31.89],[18,32.11],[19,32.09],[20,32.09],[21,31.88],[22,31.67],[23,31.68],[24,31.87],[25,31.77],[26,31.34],[27,31.24],[28,31.06],[29,30.85],[30,30.38],[31,30.49],[32,30.23],[33,29.73],[34,29.69],[35,29.54],[36,29.18],[37,29.16],[38,29.07],[39,28.87],[40,28.62]],"slot":2}]}
```

- **The training loss fell on every pass.** Bet 8 differed only in the peak, so the peak was what broke it.
- **Ordinary movement:** .003 per session below bet 7 (95 % interval .001 to .005). A small gain, but a real one.
- **Named poses:** .015 per session below bet 7 (−.001 to .032). Probably real; 16 sessions cannot settle it. The two models score .203 and .186.

```chart
{"type":"bars","title":"Named poses, hardest first","unit":"median flexion error","series":["bet 7 models","bet 9 models"],"rows":[["ell",0.41,0.4],["two together",0.46,0.39],["three thumb",0.43,0.37],["four",0.36,0.36],["horns",0.32,0.34],["two",0.38,0.33],["point",0.29,0.3],["thumb up",0.3,0.28],["three",0.3,0.27],["fist",0.21,0.25],["beckon",0.26,0.23],["claw",0.14,0.15],["loose fist",0.15,0.15],["ok",0.16,0.14],["relaxed",0.11,0.11],["pinch",0.13,0.11],["spread",0.11,0.09],["cup",0.09,0.09],["flat",0.09,0.08]]}
```

## It memorises
```chart
{"type":"lines","title":"Error on hands it trains on, and new hands","x":"pass through the training data (133 steps each)","y":"median flexion error, mean of two seeds","series":[{"name":"new hands","points":[[1,0.2715],[2,0.2636],[3,0.2465],[4,0.2389],[5,0.2288],[6,0.2256],[7,0.2265],[8,0.2157],[9,0.2126],[10,0.2141],[11,0.2056],[12,0.2017],[13,0.2064],[14,0.2015],[15,0.1971],[16,0.2009],[17,0.1901],[18,0.1903],[19,0.1865],[20,0.187],[21,0.1845],[22,0.1839],[23,0.1812],[24,0.1782],[25,0.1773],[26,0.1784],[27,0.1755],[28,0.1734],[29,0.1739],[30,0.1739],[31,0.1724],[32,0.1725],[33,0.1716],[34,0.1718],[35,0.1714],[36,0.1709],[37,0.1706],[38,0.1703],[39,0.1705],[40,0.1704]],"slot":1},{"name":"training hands","points":[[1,0.2753],[2,0.2689],[3,0.2542],[4,0.2508],[5,0.239],[6,0.2349],[7,0.2331],[8,0.2228],[9,0.2179],[10,0.2197],[11,0.2091],[12,0.2046],[13,0.2069],[14,0.2016],[15,0.1936],[16,0.1947],[17,0.1864],[18,0.1845],[19,0.1787],[20,0.1785],[21,0.1754],[22,0.1713],[23,0.1681],[24,0.1622],[25,0.16],[26,0.1593],[27,0.1541],[28,0.1525],[29,0.1482],[30,0.1468],[31,0.1432],[32,0.1419],[33,0.1399],[34,0.1393],[35,0.1377],[36,0.1368],[37,0.1363],[38,0.1359],[39,0.1358],[40,0.1357]],"slot":2}]}
```

```chart
{"type":"lines","title":"Loss on new hands","x":"pass through the training data (133 steps each)","y":"loss, mean of two seeds","series":[{"name":"bet 9","points":[[1,38.82],[2,37.43],[3,35.51],[4,34.33],[5,33.36],[6,32.66],[7,31.87],[8,31.31],[9,30.68],[10,30.02],[11,29.51],[12,29.08],[13,28.5],[14,28.24],[15,28.1],[16,28.08],[17,27.44],[18,27.43],[19,27.42],[20,27.43],[21,27.16],[22,27.54],[23,27.37],[24,27.63],[25,28.03],[26,27.72],[27,28.2],[28,28.41],[29,28.76],[30,28.77],[31,29.0],[32,29.13],[33,29.48],[34,29.46],[35,29.57],[36,29.87],[37,29.83],[38,29.84],[39,29.87],[40,29.86]],"slot":1},{"name":"bet 7","points":[[1,37.71],[2,35.56],[3,34.38],[4,33.68],[5,32.76],[6,32.12],[7,31.75],[8,31.04],[9,30.63],[10,30.47],[11,30.03],[12,29.75],[13,29.83],[14,29.0],[15,29.02],[16,28.99],[17,28.91],[18,28.67],[19,28.87],[20,28.35],[21,28.26],[22,28.21],[23,27.71],[24,27.52],[25,27.44],[26,27.14],[27,27.35],[28,26.97],[29,26.83],[30,26.88],[31,27.02],[32,26.72],[33,26.82],[34,26.86],[35,26.89],[36,26.82],[37,26.92],[38,26.93],[39,26.92],[40,26.93]],"slot":2}]}
```

- **The gap is .034** (.136 on training hands, .170 on new ones). Bet 7 had .015. The plan's line for memorising was .025.
- **The loss on new hands bottoms out at pass 21 and then climbs.** The typical error still creeps down, so the model is getting surer of itself faster than it is getting better.
- **It is overconfident:** the truth falls inside its stated range 90 % of the time on the broad test. Bet 7 managed 94 %, and 95 % is the aim.
- **More passes over the same hands are not the answer.** More hands are.

## Limits
Simulated, without stalls. Two seeds. Size and step size have not been separated: the smaller network has not been tried at .002.

Decision: PROPOSED. Two rows of the plan's table apply: try the peak on the smaller network, or give this one more hands. The second is proposed first, because it can improve the model and the first only explains it. Not started; it waits for the owner. The scene keeps bet 5's model.

Repeat: `devtools/simcap-jobs/worn-broad-384-lr002-v1.json`, then as in the [bet 7 note](/simcap/a/2026-12-23-worn-broad-long-v1.md).
