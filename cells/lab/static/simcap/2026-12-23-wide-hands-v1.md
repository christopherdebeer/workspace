# Bet 6: deliberate hands in training help, but not enough

23 December 2026 · @c15r/lab · Claude (Claude Code session). SYNTHETIC_EXECUTED. Bet 5's recipe with every other training hand a deliberate one ([plan](/simcap/a/2026-12-23-general-model-plan.md)). Two models. [Numbers](/simcap/a/2026-12-23-wide-hands-v1.json).

## Result: missed the pass mark
| Test | Bet 5 | Bet 6 | Predicted | Pass mark |
|---|---|---|---|---|
| Nineteen named poses | .280 | **.234** (both models .23) | .17 to .21 | .20 |
| Usual mixed test, puck fixed | .1136 | **.1312** (.1299, .1324) | .115 to .121 | .120 |

Both predictions were too hopeful. In the plan's table this is "half an answer": look at which poses are left, and whether one sensor can tell them apart.

```chart
{"type":"bars","title":"Error by kind of movement (wide test, 240 new hands)","unit":"median flexion error, mean over sessions","series":["bet 5 models","bet 6 models"],"rows":[["random",0.114,0.123],["a few fingers at a time",0.182,0.186],["everyday poses",0.071,0.095],["deliberate hands",0.322,0.248]]}
```

- **Better on named poses** by .045 per session on average (95 % interval .022 to .070; 11 of 16 sessions).
- **Worse on ordinary movement**, on all four usual tests, by .012 to .019.
- **It knows better when it is unsure.** On the wide test the truth falls inside the stated range 95 % of the time. Bet 5's models manage 84 %.

## Can one sensor tell these poses apart? Yes, if it knows how it is worn
A look-up over 8 000 random deliberate hands, given one still reading and the exact set-up, scores **.094** on the named poses. No model is involved, and the named poses are not in the look-up.

```chart
{"type":"bars","title":"Named poses, one sensor","unit":"median flexion error","series":[""],"rows":[["bet 5 models",0.28],["bet 6 models",0.234],["look-up, ring fit unknown, 45° loose",0.16],["look-up, ring fit unknown, 15° loose",0.124],["look-up, set-up known",0.094]]}
```

- **The sensor is not the main limit.** A second one takes the known-set-up look-up from .094 to .065.
- **Not knowing how the rings sit costs a lot, and the assumed range matters.** The 15° range also lets rings sit 8 mm either way along the finger, which is closer to what the owner remembers.
- **The look-up is a best case.** It also knows the hand's heading and tilt, and how the puck sits. The models know neither and must work it out. The two bars with unknown fit use 4 000 hands, not 8 000, so they are slightly pessimistic.

```chart
{"type":"bars","title":"Named poses, hardest first","unit":"median flexion error","series":["bet 5 models","bet 6 models","look-up, set-up known"],"rows":[["ell",0.47,0.47,0.13],["two together",0.5,0.46,0.07],["three thumb",0.48,0.44,0.07],["horns",0.44,0.43,0.18],["two",0.49,0.42,0.13],["four",0.51,0.39,0.39],["three",0.48,0.35,0.06],["point",0.38,0.34,0.1],["thumb up",0.43,0.32,0.09],["beckon",0.32,0.27,0.12],["fist",0.32,0.25,0.1],["ok",0.21,0.19,0.05],["loose fist",0.14,0.16,0.2],["claw",0.12,0.15,0.16],["spread",0.14,0.13,0.01],["relaxed",0.1,0.12,0.14],["pinch",0.07,0.12,0.26],["flat",0.14,0.1,0.03],["cup",0.06,0.09,0.21]]}
```

"Four" is the hardest for the look-up (.39), and a second sensor fixes it there (.07). On soft poses such as pinch and cup the models beat the look-up, because they expect everyday hands and it does not.

## Learning curves
```chart
{"type":"lines","title":"Bet 6: hands it trains on, and new hands","x":"pass through the training data (133 steps each)","y":"median flexion error, mean of two seeds","series":[{"name":"new hands","points":[[1,0.2675],[2,0.2469],[3,0.2392],[4,0.2369],[5,0.2245],[6,0.2216],[7,0.2163],[8,0.2149],[9,0.2067],[10,0.2002],[11,0.2036],[12,0.1941],[13,0.1909],[14,0.184],[15,0.1848],[16,0.1802],[17,0.1804],[18,0.1772],[19,0.1765],[20,0.1764]],"slot":1},{"name":"training hands","points":[[1,0.2636],[2,0.2478],[3,0.2408],[4,0.2397],[5,0.2249],[6,0.2193],[7,0.2163],[8,0.2158],[9,0.2081],[10,0.1993],[11,0.2033],[12,0.1933],[13,0.1886],[14,0.1823],[15,0.1811],[16,0.1765],[17,0.1759],[18,0.1719],[19,0.1712],[20,0.1707]],"slot":2}]}
```

```chart
{"type":"lines","title":"Bet 6: loss","x":"pass through the training data (133 steps each)","y":"loss, mean of two seeds","series":[{"name":"new hands","points":[[1,54.24],[2,51.39],[3,49.84],[4,48.91],[5,47.79],[6,46.89],[7,45.36],[8,44.63],[9,43.82],[10,43.07],[11,42.26],[12,41.4],[13,40.94],[14,40.12],[15,39.77],[16,39.31],[17,39.34],[18,39.2],[19,38.97],[20,38.97]],"slot":1},{"name":"training hands","points":[[1,57.96],[2,52.33],[3,50.53],[4,49.15],[5,47.93],[6,46.56],[7,45.31],[8,44.27],[9,43.25],[10,42.41],[11,41.17],[12,40.09],[13,39.24],[14,38.03],[15,36.87],[16,35.98],[17,35.13],[18,34.39],[19,33.95],[20,33.68]],"slot":2}]}
```

- **The two error curves stay close** (.171 and .176 at the end). The model does badly even on hands it has seen, so more hands are not the lever. Longer training, a larger network or an easier set-up are.
- The loss on new hands flattens over the last five passes while the training loss still falls. That is a warning that longer training may gain less than it did in bet 4.

## Limits
Simulated, without stalls. Two seeds. The training range was widened with the named poses in mind.

Decision: PROPOSED. Bet 5's second model stays in the scene, because bet 6 is worse on ordinary movement. Next: bet 7 in the plan. Not started; it waits for the owner.

Repeat: `devtools/simcap-setup-eval.py` (tests `all-no-stalls`, `wide`), `devtools/simcap-gesture-score.mjs`, `devtools/simcap-tell-apart.mjs`.
