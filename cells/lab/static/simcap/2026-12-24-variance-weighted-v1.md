# Bet 12: weighting the hard readings changes almost nothing

24 December 2026 · @c15r/lab · Claude (Claude Code session). SYNTHETIC_EXECUTED. Bet 11 with the [beta-NLL](https://arxiv.org/abs/2203.09168) loss (β .5) and nothing else changed ([plan](/simcap/a/2026-12-23-general-model-plan.md)). Two models. [Numbers](/simcap/a/2026-12-24-variance-weighted-v1.json).

## Result: no useful gain, and the prediction was wrong
| Rings as worn | Bet 11 | Bet 12 | Success |
|---|---|---|---|
| C: named poses | .147 | .143 | .135 |
| D: ordinary, any speed | .098 | .099 | .101 |

- **Named poses:** .002 per session below bet 11 (95 % interval −.007 to .011), so no difference can be shown. A gain of .005 to .020 was predicted.
- **Ordinary movement:** .001 per session worse (−.000 to .003).

```chart
{"type":"bars","title":"Named poses, hardest first","unit":"median flexion error","series":["bet 11 models","bet 12 models"],"rows":[["ell",0.24,0.24],["three thumb",0.23,0.21],["two together",0.23,0.21],["point",0.23,0.18],["two",0.23,0.2],["horns",0.22,0.23],["thumb up",0.22,0.21],["claw",0.18,0.15],["beckon",0.17,0.18],["four",0.16,0.15],["three",0.15,0.15],["fist",0.15,0.15],["loose fist",0.15,0.11],["pinch",0.12,0.14],["ok",0.12,0.13],["cup",0.09,0.11],["relaxed",0.08,0.09],["spread",0.07,0.08],["flat",0.05,0.06]]}
```

```chart
{"type":"lines","title":"Error on new hands and training hands","x":"pass through the 51 200 hands","y":"median flexion error, mean of two seeds","series":[{"name":"bet 12, new","points":[[1,0.2432],[2,0.2302],[3,0.2198],[4,0.2064],[5,0.1885],[6,0.1826],[7,0.1801],[8,0.1721],[9,0.1598],[10,0.1588],[11,0.1535],[12,0.1467],[13,0.1431],[14,0.1399],[15,0.136],[16,0.1355],[17,0.1321],[18,0.13],[19,0.1303],[20,0.1298]],"slot":1},{"name":"bet 12, training","points":[[1,0.2447],[2,0.2323],[3,0.2183],[4,0.2067],[5,0.1864],[6,0.1806],[7,0.1783],[8,0.1683],[9,0.1572],[10,0.155],[11,0.1515],[12,0.1417],[13,0.1371],[14,0.1345],[15,0.1304],[16,0.1278],[17,0.1251],[18,0.1237],[19,0.1234],[20,0.123]],"slot":2},{"name":"bet 11, new","points":[[1,0.243],[2,0.2326],[3,0.2232],[4,0.2083],[5,0.1968],[6,0.1852],[7,0.1793],[8,0.1721],[9,0.1612],[10,0.1555],[11,0.1535],[12,0.1477],[13,0.1397],[14,0.1352],[15,0.1331],[16,0.1298],[17,0.1286],[18,0.1268],[19,0.1265],[20,0.1262]],"slot":3},{"name":"bet 11, training","points":[[1,0.2445],[2,0.2344],[3,0.2218],[4,0.2087],[5,0.1924],[6,0.1825],[7,0.1769],[8,0.1714],[9,0.158],[10,0.1517],[11,0.1482],[12,0.143],[13,0.135],[14,0.1313],[15,0.128],[16,0.1256],[17,0.1234],[18,0.1212],[19,0.1205],[20,0.12]],"slot":4}]}
```

```chart
{"type":"lines","title":"Loss on new hands, by the plain loss","x":"pass through the 51 200 hands","y":"loss, mean of two seeds","series":[{"name":"bet 12","points":[[1,35.42],[2,32.5],[3,30.74],[4,28.77],[5,27.07],[6,25.2],[7,24.1],[8,22.44],[9,20.99],[10,19.85],[11,19.31],[12,18.41],[13,17.83],[14,17.52],[15,16.85],[16,16.56],[17,16.26],[18,16.21],[19,16.12],[20,16.17]],"slot":1},{"name":"bet 11","points":[[1,35.4],[2,32.47],[3,30.76],[4,28.67],[5,27.09],[6,25.39],[7,23.6],[8,22.3],[9,20.84],[10,19.9],[11,18.85],[12,18.3],[13,17.56],[14,17.34],[15,16.71],[16,16.48],[17,16.26],[18,16.16],[19,16.04],[20,16.04]],"slot":2}]}
```

## What it means
- **The model was not neglecting hard readings.** Given more weight on them, it did no better: they hold 57 % of the squared error with either loss. Its uncertainty about them is mostly justified.
- **So the pull towards the middle is mostly honest hedging,** not a fault of the loss. What could settle those readings is more information or more training.
- Other values of β were not tried.

## Limits
Simulated, without stalls. Two seeds, 16 sessions of named poses: a gain under about .01 would not show.

Cost about $1.36. All runs so far: about $12.50 of $20.

Decision: keep bet 11 and the plain loss, by the rule written before the run. Next: bet 13 in the plan.

Repeat: `devtools/simcap-jobs/worn-broad-384-51200-beta-v1.json`, then as in the [bet 7 note](/simcap/a/2026-12-23-worn-broad-long-v1.md).
