# Bet 7: any finger speed is learnable, deliberate poses barely moved

23 December 2026 · @c15r/lab · Claude (Claude Code session). SYNTHETIC_EXECUTED. Rings as the owner remembers wearing them, fingers at any speed, half the hands deliberate, trained twice as long ([plan](/simcap/a/2026-12-23-general-model-plan.md)). Two models. [Numbers](/simcap/a/2026-12-23-worn-broad-long-v1.json).

## Result: both pass marks missed, one narrowly
| Rings as worn | Bet 5 | Bet 6 | Bet 7 | Mark |
|---|---|---|---|---|
| C: named poses | .264 | .218 | **.210** | .18 |
| D: ordinary, any speed | .165 | .167 | **.137** | .135 |

The predictions were .17 to .20 for C, which was too hopeful, and .125 to .140 for D, which held.

```chart
{"type":"bars","title":"By kind of movement, rings as worn, any speed","unit":"median flexion error, mean over sessions","series":["bet 5 models","bet 6 models","bet 7 models"],"rows":[["random",0.152,0.152,0.134],["a few fingers at a time",0.209,0.21,0.199],["everyday poses",0.155,0.157,0.101],["deliberate hands",0.356,0.276,0.24]]}
```

- **Ordinary movement is clearly better:** .026 per session below bet 5 (95 % interval .021 to .032). Everyday poses gained most.
- **Named poses are not clearly better than bet 6:** .005 per session (−.008 to .018). Twice the training did not help them.
- **It is worse on the old test:** .144 against .114 for bet 5. That test has rings turned up to 45°, which bet 7 never saw, and only moderate speeds.

```chart
{"type":"bars","title":"Named poses, hardest first","unit":"median flexion error","series":["bet 5 models","bet 6 models","bet 7 models"],"rows":[["two together",0.43,0.46,0.46],["three thumb",0.42,0.43,0.43],["ell",0.48,0.42,0.41],["two",0.42,0.39,0.38],["four",0.54,0.4,0.36],["horns",0.44,0.33,0.32],["thumb up",0.38,0.32,0.3],["three",0.49,0.35,0.3],["point",0.32,0.33,0.29],["beckon",0.31,0.25,0.26],["fist",0.29,0.21,0.21],["ok",0.21,0.16,0.16],["loose fist",0.15,0.17,0.15],["claw",0.11,0.16,0.14],["pinch",0.07,0.11,0.13],["spread",0.16,0.11,0.11],["relaxed",0.09,0.11,0.11],["cup",0.05,0.07,0.09],["flat",0.12,0.08,0.09]]}
```

## Learning curves
```chart
{"type":"lines","title":"Bet 7: hands it trains on, and new hands","x":"pass through the training data (133 steps each)","y":"median flexion error, mean of two seeds","series":[{"name":"new hands","points":[[1,0.2636],[2,0.2418],[3,0.2355],[4,0.2313],[5,0.2314],[6,0.231],[7,0.2199],[8,0.2225],[9,0.2177],[10,0.2121],[11,0.2143],[12,0.206],[13,0.2027],[14,0.206],[15,0.204],[16,0.2027],[17,0.2049],[18,0.2034],[19,0.2046],[20,0.2021],[21,0.1997],[22,0.2],[23,0.1921],[24,0.192],[25,0.1913],[26,0.1907],[27,0.1901],[28,0.1835],[29,0.1863],[30,0.1811],[31,0.1784],[32,0.1809],[33,0.1795],[34,0.1805],[35,0.1787],[36,0.178],[37,0.1776],[38,0.1779],[39,0.1779],[40,0.1779]],"slot":1},{"name":"training hands","points":[[1,0.2685],[2,0.249],[3,0.2452],[4,0.24],[5,0.2374],[6,0.2409],[7,0.2281],[8,0.2301],[9,0.2223],[10,0.2174],[11,0.2164],[12,0.2114],[13,0.2041],[14,0.2102],[15,0.2062],[16,0.2059],[17,0.2074],[18,0.2051],[19,0.206],[20,0.1999],[21,0.1963],[22,0.1972],[23,0.1908],[24,0.1896],[25,0.1876],[26,0.1859],[27,0.1857],[28,0.177],[29,0.1782],[30,0.1742],[31,0.1697],[32,0.1709],[33,0.1678],[34,0.1672],[35,0.1659],[36,0.1649],[37,0.1634],[38,0.1633],[39,0.1628],[40,0.1626]],"slot":2}]}
```

```chart
{"type":"lines","title":"Bet 7: loss","x":"pass through the training data (133 steps each)","y":"loss, mean of two seeds","series":[{"name":"new hands","points":[[1,37.71],[2,35.56],[3,34.38],[4,33.68],[5,32.76],[6,32.12],[7,31.75],[8,31.04],[9,30.63],[10,30.47],[11,30.03],[12,29.75],[13,29.83],[14,29.0],[15,29.02],[16,28.99],[17,28.91],[18,28.67],[19,28.87],[20,28.35],[21,28.26],[22,28.21],[23,27.71],[24,27.52],[25,27.44],[26,27.14],[27,27.35],[28,26.97],[29,26.83],[30,26.88],[31,27.02],[32,26.72],[33,26.82],[34,26.86],[35,26.89],[36,26.82],[37,26.92],[38,26.93],[39,26.92],[40,26.93]],"slot":1},{"name":"training hands","points":[[1,40.09],[2,36.27],[3,34.64],[4,33.8],[5,33.37],[6,32.66],[7,31.87],[8,31.62],[9,31.02],[10,30.52],[11,30.17],[12,30.03],[13,29.78],[14,29.4],[15,28.95],[16,29.05],[17,28.7],[18,28.39],[19,28.43],[20,28.06],[21,27.66],[22,27.42],[23,27.0],[24,26.49],[25,26.2],[26,26.02],[27,25.39],[28,24.91],[29,24.55],[30,24.26],[31,23.78],[32,23.28],[33,23.08],[34,22.78],[35,22.47],[36,22.15],[37,21.95],[38,21.88],[39,21.91],[40,21.82]],"slot":2}]}
```

- **Longer training is spent.** The loss on new hands stops falling at about pass 28 while the training loss keeps dropping. The error on new hands is flat from about pass 31.
- **It has begun to memorise.** Training and new hands end at .163 and .178. In bet 6 they were .171 and .176.

## Does it learn how it is worn?
```chart
{"type":"lines","title":"Error as a session goes on","x":"seconds since the session began","y":"median flexion error, mean over sessions","min":0.1,"max":0.3,"series":[{"name":"deliberate hands","points":[[2.5,0.232],[7.5,0.26],[12.5,0.248],[17.5,0.247],[22.5,0.254],[27.5,0.253],[32.5,0.263],[37.5,0.254],[42.5,0.246],[47.5,0.256],[52.5,0.248],[57.5,0.255]],"slot":1},{"name":"ordinary movement","points":[[2.5,0.156],[7.5,0.189],[12.5,0.167],[17.5,0.17],[22.5,0.155],[27.5,0.147],[32.5,0.142],[37.5,0.135],[42.5,0.137],[47.5,0.145],[52.5,0.145],[57.5,0.142]],"slot":2}]}
```

- On ordinary movement the error falls over the first half minute or so. On deliberate hands it does not fall at all.
- **A set-up routine is not the obvious fix.** The [bet 6 note](/simcap/a/2026-12-23-wide-hands-v1.md) suggested that not knowing the ring fit costs a lot. But on 18 December an 18-second routine recovered nothing, and an exact description of the rig was worth .009 ([rig knowledge](/simcap/a/2026-12-18-rig-knowledge.md)). That was on natural hand motion with rings on the back of the fingers; deliberate hands were not tested.
- **So the gap is unexplained.** A look-up that knows the whole set-up scores about .09 on these poses with the older, looser rings. The model scores .21. Either it cannot represent the answer for so many hands and set-ups, or it cannot work out the set-up.

## Limits
Simulated, without stalls. Two seeds. Fit, speeds, tip joints and training length changed together, so none has its own number.

Decision: PROPOSED. Bet 5's model stays in the scene, because neither mark was met. The plan's row for this outcome says to test a larger network next. Not started; it waits for the owner.

Repeat: `devtools/simcap-setup-eval.py` (tests `worn`, `broad`), `FIT=worn devtools/simcap-gesture-score.mjs`.
