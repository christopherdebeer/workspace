# Bet 8: the larger network was trained with steps too big, so size is still open

23 December 2026 · @c15r/lab · Claude (Claude Code session). SYNTHETIC_EXECUTED. Bet 7 again with 384 memory units instead of 192 ([plan](/simcap/a/2026-12-23-general-model-plan.md)). Two models. [Numbers](/simcap/a/2026-12-23-wide-network-v1.json).

## Result: worse on both tests
| Rings as worn | Bet 7 | Bet 8 | Mark |
|---|---|---|---|
| C: named poses | .210 | **.234** | .190 |
| D: ordinary, any speed | .137 | **.159** | .130 |

The predictions were .190 to .205 for C and .128 to .137 for D. Both were wrong.

## Why: training went backwards
```chart
{"type":"lines","title":"Training loss","x":"pass through the training data (133 steps each)","y":"loss on training hands, mean of two seeds","series":[{"name":"bet 8, 384 units","points":[[1,39.53],[2,36.09],[3,34.42],[4,33.46],[5,32.73],[6,31.74],[7,31.33],[8,30.7],[9,30.38],[10,30.19],[11,30.32],[12,30.65],[13,31.06],[14,31.49],[15,31.92],[16,32.22],[17,31.89],[18,32.11],[19,32.09],[20,32.09],[21,31.88],[22,31.67],[23,31.68],[24,31.87],[25,31.77],[26,31.34],[27,31.24],[28,31.06],[29,30.85],[30,30.38],[31,30.49],[32,30.23],[33,29.73],[34,29.69],[35,29.54],[36,29.18],[37,29.16],[38,29.07],[39,28.87],[40,28.62]],"slot":1},{"name":"bet 7, 192 units","points":[[1,40.09],[2,36.27],[3,34.64],[4,33.8],[5,33.37],[6,32.66],[7,31.87],[8,31.62],[9,31.02],[10,30.52],[11,30.17],[12,30.03],[13,29.78],[14,29.4],[15,28.95],[16,29.05],[17,28.7],[18,28.39],[19,28.43],[20,28.06],[21,27.66],[22,27.42],[23,27.0],[24,26.49],[25,26.2],[26,26.02],[27,25.39],[28,24.91],[29,24.55],[30,24.26],[31,23.78],[32,23.28],[33,23.08],[34,22.78],[35,22.47],[36,22.15],[37,21.95],[38,21.88],[39,21.91],[40,21.82]],"slot":2}]}
```

- **The loss rose from pass 10 to pass 16 in both models,** and was back to its pass-10 level only around pass 32.
- **That is when the learning rate peaks.** It climbs to .006 at pass 12, then falls to nearly zero by pass 40. A larger network often needs smaller steps. This is the likely cause, not a proven one.
- **The larger network was ahead before that.** After eight passes its error on new hands was .209, against .223 for bet 7.

```chart
{"type":"lines","title":"Error on new hands","x":"pass through the training data (133 steps each)","y":"median flexion error, mean of two seeds","series":[{"name":"bet 8, 384 units","points":[[1,0.2613],[2,0.2437],[3,0.23],[4,0.23],[5,0.2361],[6,0.2144],[7,0.223],[8,0.2089],[9,0.2117],[10,0.2207],[11,0.2092],[12,0.2135],[13,0.2207],[14,0.2244],[15,0.2191],[16,0.2288],[17,0.2243],[18,0.2207],[19,0.2192],[20,0.2217],[21,0.2166],[22,0.2177],[23,0.2199],[24,0.2207],[25,0.2157],[26,0.2172],[27,0.2183],[28,0.2137],[29,0.2148],[30,0.2118],[31,0.2102],[32,0.2075],[33,0.2072],[34,0.2103],[35,0.2061],[36,0.2064],[37,0.2048],[38,0.2042],[39,0.2047],[40,0.2046]],"slot":1},{"name":"bet 7, 192 units","points":[[1,0.2636],[2,0.2418],[3,0.2355],[4,0.2313],[5,0.2314],[6,0.231],[7,0.2199],[8,0.2225],[9,0.2177],[10,0.2121],[11,0.2143],[12,0.206],[13,0.2027],[14,0.206],[15,0.204],[16,0.2027],[17,0.2049],[18,0.2034],[19,0.2046],[20,0.2021],[21,0.1997],[22,0.2],[23,0.1921],[24,0.192],[25,0.1913],[26,0.1907],[27,0.1901],[28,0.1835],[29,0.1863],[30,0.1811],[31,0.1784],[32,0.1809],[33,0.1795],[34,0.1805],[35,0.1787],[36,0.178],[37,0.1776],[38,0.1779],[39,0.1779],[40,0.1779]],"slot":2}]}
```

- **Not memorising:** training and new hands ended level, both .205.
- **Bet 7 may have a mild case of the same thing.** Its error on new hands stood still from pass 13 to 19, around the same peak. The peak of .006 was never checked for these data; bet 4's note listed that as a candidate.

## What this does and does not say
- It does not say that size is unimportant. The plan's table has no row for a run that failed to train, and its last row ("not size") must not be read into this.
- It does say the learning rate needs checking before anything else is concluded from training curves.

## Limits
Simulated, without stalls. Two seeds, one learning rate.

Decision: PROPOSED. Run it again with a peak of .002. Not started; it waits for the owner. The scene keeps bet 5's model.

Repeat: `devtools/simcap-jobs/worn-broad-384-v1.json`, then as in the [bet 7 note](/simcap/a/2026-12-23-worn-broad-long-v1.md).
