# Bet 4: training twice as long is worth .015

23 December 2026 · @c15r/lab · Claude (Claude Code session). SYNTHETIC_EXECUTED. Bet 3's run with 40 passes instead of 20 and nothing else changed ([plan](/simcap/a/2026-12-23-general-model-plan.md)). Two models. [Numbers](/simcap/a/2026-12-23-nostalls-long-v1.json).

## Result: passed, and better than predicted
**.1166** on everything mixed without stalls (seeds .1174, .1157). Bet 3 scored .1320. The prediction was .120 to .127. In the plan's table this is ".122 or less: under-trained".

```chart
{"type":"bars","title":"Error on each test, no stalls","unit":"median flexion error","series":["bet 1 models","bet 3 models","bet 4 models"],"rows":[["plain puck",0.103,0.125,0.11],["real puck, one set-up",0.124,0.131,0.115],["everything mixed",0.139,0.132,0.117]]}
```

| Median flexion error | bet 1 models | bet 3 models | bet 4 models |
|---|---|---|---|
| plain puck | 0.103 | 0.125 | 0.110 |
| real puck, one set-up | 0.124 | 0.131 | 0.115 |
| everything mixed | 0.139 | 0.132 | 0.117 |

- **The general model now beats the specialist on the real puck** (0.115 against 0.124 for bet 1's models). Bet 1's still win on the plain puck they were trained on.
- Every finger improves.

```chart
{"type":"bars","title":"Everything mixed, by finger","unit":"median flexion error","series":["bet 3 models","bet 4 models"],"rows":[["thumb",0.18,0.158],["index",0.144,0.123],["middle",0.127,0.113],["ring",0.102,0.091],["little",0.115,0.102]]}
```

## Learning curves: the tail got longer, then new hands stopped gaining
```chart
{"type":"lines","title":"Bet 4: hands it trains on, and new hands","x":"pass through the training data (66 steps each)","y":"median flexion error, mean of two seeds","min":0.08,"max":0.24,"series":[{"name":"new hands","points":[[1,0.2173],[2,0.2094],[3,0.191],[4,0.1853],[5,0.1845],[6,0.1923],[7,0.1815],[8,0.1689],[9,0.1808],[10,0.1651],[11,0.1757],[12,0.1675],[13,0.1657],[14,0.1578],[15,0.1553],[16,0.1616],[17,0.1554],[18,0.1467],[19,0.1425],[20,0.1485],[21,0.1391],[22,0.1383],[23,0.1379],[24,0.1367],[25,0.1351],[26,0.1335],[27,0.1314],[28,0.1304],[29,0.1278],[30,0.1255],[31,0.1243],[32,0.124],[33,0.1235],[34,0.123],[35,0.123],[36,0.1212],[37,0.1215],[38,0.1215],[39,0.1211],[40,0.1209]],"slot":1},{"name":"training hands","points":[[1,0.2048],[2,0.1961],[3,0.1829],[4,0.1767],[5,0.1777],[6,0.1844],[7,0.1756],[8,0.1631],[9,0.1737],[10,0.1604],[11,0.1701],[12,0.1583],[13,0.1571],[14,0.1483],[15,0.1495],[16,0.1553],[17,0.1473],[18,0.1385],[19,0.1331],[20,0.1401],[21,0.1298],[22,0.1282],[23,0.1266],[24,0.125],[25,0.1237],[26,0.1225],[27,0.1179],[28,0.1171],[29,0.113],[30,0.1111],[31,0.1101],[32,0.1104],[33,0.1091],[34,0.1074],[35,0.1066],[36,0.1047],[37,0.1046],[38,0.1046],[39,0.1046],[40,0.1043]],"slot":2},{"name":"bet 3, new hands","points":[[1,0.2237],[2,0.1875],[3,0.18],[4,0.1929],[5,0.1766],[6,0.1839],[7,0.1767],[8,0.1728],[9,0.1617],[10,0.1615],[11,0.1593],[12,0.1592],[13,0.151],[14,0.1513],[15,0.1416],[16,0.1396],[17,0.1384],[18,0.1375],[19,0.1354],[20,0.1352]],"slot":3,"dash":true}]}
```

```chart
{"type":"lines","title":"Bet 4: loss","x":"pass through the training data","y":"loss, mean of two seeds","series":[{"name":"new hands","points":[[1,31.896],[2,29.6306],[3,27.8251],[4,27.3048],[5,26.6016],[6,25.8835],[7,25.5526],[8,24.9678],[9,24.5911],[10,23.9737],[11,24.1176],[12,23.1474],[13,22.55],[14,22.0378],[15,21.7645],[16,21.7734],[17,20.6942],[18,19.8901],[19,19.5991],[20,19.1604],[21,18.759],[22,18.388],[23,18.097],[24,17.5404],[25,17.348],[26,16.9895],[27,17.2382],[28,16.5421],[29,16.5286],[30,16.4794],[31,16.4817],[32,16.3011],[33,16.2416],[34,16.0853],[35,16.0586],[36,16.1604],[37,16.1212],[38,16.111],[39,16.0803],[40,16.1024]],"slot":1},{"name":"training hands","points":[[1,35.9603],[2,30.5431],[3,28.4459],[4,27.319],[5,26.8027],[6,26.1003],[7,25.577],[8,25.1454],[9,24.7719],[10,24.3663],[11,23.975],[12,23.3948],[13,22.8226],[14,22.4282],[15,21.6356],[16,21.718],[17,21.2219],[18,19.971],[19,19.5432],[20,18.8669],[21,18.2734],[22,17.7814],[23,17.5038],[24,16.9421],[25,16.5887],[26,15.9529],[27,15.7425],[28,15.2255],[29,14.8514],[30,14.5222],[31,14.1756],[32,13.7668],[33,13.3945],[34,13.1374],[35,12.9096],[36,12.7214],[37,12.6314],[38,12.5559],[39,12.3111],[40,12.3682]],"slot":2}]}
```

- **The last ten passes helped the training hands, hardly the new ones.** From pass 31 to 40 the training loss fell from 14.2 to 12.4 and the loss on new hands from 16.5 to 16.1.
- **The gap between training and new hands grew** from .011 in bet 3 to .017. So the same hands for longer again should gain little.
- **The first ten or so passes are slow.** The learning rate is climbing to its peak there. Whether a lower peak would do better has not been tested.
- The flat end also comes from the schedule, which takes the learning rate to nearly zero.

## Limits
- Simulated, without stalls, and with the puck fixed rigidly to the hand. [The puck-movement note](/simcap/a/2026-12-23-puck-nudge.md) looks at that last one.
- Two seeds.

Decision: PROPOSED. Keep 40 passes. Next candidates: fresh hands, and a check of the learning rate. Neither is started; each waits for the owner.
