# Bet 5: twice the hands is worth .003, as predicted

23 December 2026 · @c15r/lab · Claude (Claude Code session). SYNTHETIC_EXECUTED. Bet 4's recipe on 12 800 hands instead of 6 400, the same number of training steps, and the puck nudged by the fingers ([plan](/simcap/a/2026-12-23-general-model-plan.md)). Two models. [Numbers](/simcap/a/2026-12-23-more-hands-v1.json).

## Result: "little left in hands at this length"
**.1136** on everything mixed, puck fixed (seeds .1143, .1129). Bet 4 scored .1166; the difference is .0029 (95 % interval .0017 to .0041). The prediction was .109 to .114. In the plan's table this is the middle row: the next lever is the learning rate or a larger network.

```chart
{"type":"bars","title":"Error on each test, no stalls","unit":"median flexion error","series":["bet 3 models","bet 4 models","bet 5 models"],"rows":[["plain puck",0.125,0.11,0.107],["real puck, one set-up",0.131,0.115,0.112],["everything mixed",0.132,0.117,0.114],["everything mixed, puck nudged",0.132,0.118,0.112]]}
```

- **Better on all four tests**, by about .003 where the puck is fixed and .006 where the fingers nudge it.
- **Training with nudges probably helps on a nudged puck.** That is what the larger gain there suggests. More hands came in the same run, so this is not proof, and it does not show that the model reads anything from the nudges.

```chart
{"type":"bars","title":"Everything mixed, by finger","unit":"median flexion error","series":["bet 4 models","bet 5 models"],"rows":[["thumb",0.158,0.15],["index",0.123,0.119],["middle",0.113,0.109],["ring",0.091,0.091],["little",0.102,0.102]]}
```

## Learning curves
```chart
{"type":"lines","title":"Bet 5: hands it trains on, and new hands","x":"pass through the training data (133 steps each)","y":"median flexion error, mean of two seeds","min":0.08,"max":0.24,"series":[{"name":"new hands","points":[[1,0.2129],[2,0.1909],[3,0.1793],[4,0.1855],[5,0.1744],[6,0.1517],[7,0.1587],[8,0.1515],[9,0.1442],[10,0.1345],[11,0.1417],[12,0.1309],[13,0.1237],[14,0.1235],[15,0.1183],[16,0.1192],[17,0.117],[18,0.1145],[19,0.1137],[20,0.1138]],"slot":1},{"name":"training hands","points":[[1,0.2063],[2,0.1859],[3,0.1698],[4,0.1769],[5,0.168],[6,0.1464],[7,0.1513],[8,0.1447],[9,0.1353],[10,0.1265],[11,0.1317],[12,0.1216],[13,0.1134],[14,0.1118],[15,0.1065],[16,0.1071],[17,0.1046],[18,0.1009],[19,0.1001],[20,0.1001]],"slot":2}]}
```

```chart
{"type":"lines","title":"Bet 5: loss","x":"pass through the training data","y":"loss, mean of two seeds","series":[{"name":"new hands","points":[[1,29.0219],[2,26.2974],[3,25.4933],[4,24.5755],[5,23.5323],[6,22.4267],[7,20.8222],[8,19.8148],[9,18.2807],[10,17.7016],[11,17.0234],[12,15.8047],[13,15.414],[14,14.6471],[15,14.3465],[16,13.979],[17,13.4593],[18,13.3905],[19,13.2494],[20,13.2407]],"slot":1},{"name":"training hands","points":[[1,32.9242],[2,27.4598],[3,26.148],[4,25.264],[5,24.5463],[6,23.3991],[7,22.3184],[8,21.0491],[9,19.6582],[10,18.5101],[11,17.6778],[12,16.8148],[13,15.9683],[14,15.327],[15,14.4937],[16,13.8954],[17,13.427],[18,12.9621],[19,12.5854],[20,12.5507]],"slot":2}]}
```

- **The gap between training and new hands shrank** from .017 in bet 4 to 0.014. More hands did what they should; there was little left to win that way.
- These new hands have a nudged puck, so the curves are not on quite the same footing as bet 4's.

## What this score hides
On hand poses people make on purpose, the same model is much worse: .27 against .12. Twice the hands barely moved that ([named poses](/simcap/a/2026-12-23-named-poses.md)). That looks like a bigger lever than the learning rate.

## Limits
Simulated, without stalls. Two seeds. Two changes in one run.

Decision: PROPOSED. Bet 5's second model is now the one in the scene. Next: train on a wider range of poses. Not started; it waits for the owner.
