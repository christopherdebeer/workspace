# Bet 13: knowing the set-up is worth a great deal, mostly how the puck is turned

24 December 2026 · @c15r/lab · Claude (Claude Code session). SYNTHETIC_EXECUTED. Bet 11, with the model also given each session's exact set-up as 57 numbers ([plan](/simcap/a/2026-12-23-general-model-plan.md)). A measurement: no wearer knows these numbers, and this model is not used. Two models. [Numbers](/simcap/a/2026-12-24-told-the-setup-v1.json).

## Result
| Rings as worn | Bet 11 | Told the set-up |
|---|---|---|
| Named poses | .147 | **.088** |
| Ordinary, any speed | .098 | **.071** |

- **Named poses:** .058 per session better (95 % interval .046 to .071). The prediction was .020 to .045.
- **Ordinary movement:** .027 per session better (.025 to .030).
- **So about 40 % of the error on named poses is not knowing the set-up.** It is the largest single cause found so far. The 18 December study found only .009, but its test had ordinary movement, a fixed kind of mount and a smaller network.

```chart
{"type":"bars","title":"Named poses, hardest first","unit":"median flexion error","series":["bet 11 models","told the set-up"],"rows":[["ell",0.24,0.12],["three thumb",0.23,0.11],["two together",0.23,0.09],["point",0.23,0.13],["two",0.23,0.13],["horns",0.22,0.12],["thumb up",0.22,0.11],["claw",0.18,0.12],["beckon",0.17,0.11],["four",0.16,0.11],["three",0.15,0.1],["fist",0.15,0.08],["loose fist",0.15,0.07],["pinch",0.12,0.12],["ok",0.12,0.07],["cup",0.09,0.06],["relaxed",0.08,0.07],["spread",0.07,0.04],["flat",0.05,0.04]]}
```

Every pose improves or holds. None is above .13, so one sensor can read all 19 when the set-up is known.

```chart
{"type":"lines","title":"Error on new hands and training hands","x":"pass through the 51 200 hands","y":"median flexion error, mean of two seeds","series":[{"name":"told, new","points":[[1,0.2422],[2,0.2165],[3,0.1997],[4,0.1731],[5,0.1639],[6,0.1477],[7,0.1391],[8,0.1289],[9,0.1207],[10,0.1166],[11,0.1119],[12,0.1081],[13,0.1048],[14,0.1017],[15,0.1003],[16,0.0987],[17,0.0972],[18,0.0955],[19,0.0951],[20,0.0948]],"slot":1},{"name":"told, training","points":[[1,0.243],[2,0.2158],[3,0.1991],[4,0.1715],[5,0.1638],[6,0.1433],[7,0.1323],[8,0.1231],[9,0.1168],[10,0.1111],[11,0.1076],[12,0.1036],[13,0.1001],[14,0.0966],[15,0.0936],[16,0.0928],[17,0.0905],[18,0.0889],[19,0.0875],[20,0.0874]],"slot":2},{"name":"bet 11, new","points":[[1,0.243],[2,0.2326],[3,0.2232],[4,0.2083],[5,0.1968],[6,0.1852],[7,0.1793],[8,0.1721],[9,0.1612],[10,0.1555],[11,0.1535],[12,0.1477],[13,0.1397],[14,0.1352],[15,0.1331],[16,0.1298],[17,0.1286],[18,0.1268],[19,0.1265],[20,0.1262]],"slot":3},{"name":"bet 11, training","points":[[1,0.2445],[2,0.2344],[3,0.2218],[4,0.2087],[5,0.1924],[6,0.1825],[7,0.1769],[8,0.1714],[9,0.158],[10,0.1517],[11,0.1482],[12,0.143],[13,0.135],[14,0.1313],[15,0.128],[16,0.1256],[17,0.1234],[18,0.1212],[19,0.1205],[20,0.12]],"slot":4}]}
```

```chart
{"type":"lines","title":"Loss on new hands","x":"pass through the 51 200 hands","y":"loss, mean of two seeds","series":[{"name":"told","points":[[1,35.09],[2,31.06],[3,27.19],[4,24.51],[5,22.01],[6,19.82],[7,17.98],[8,16.49],[9,15.31],[10,14.38],[11,13.64],[12,13.43],[13,13.06],[14,12.78],[15,12.49],[16,12.21],[17,12.33],[18,12.28],[19,12.31],[20,12.3]],"slot":1},{"name":"bet 11","points":[[1,35.4],[2,32.47],[3,30.76],[4,28.67],[5,27.09],[6,25.39],[7,23.6],[8,22.3],[9,20.84],[10,19.9],[11,18.85],[12,18.3],[13,17.56],[14,17.34],[15,16.71],[16,16.48],[17,16.26],[18,16.16],[19,16.04],[20,16.04]],"slot":2}]}
```

## Which part matters
A free check on one of the two models. One part at a time is given wrong: another session's values. With everything right it scores 0.096 on this test (half deliberate hands).

```chart
{"type":"bars","title":"One part of the set-up given wrong","unit":"median flexion error","series":[""],"rows":[["nothing wrong",0.096],["how the puck is turned",0.252],["puck upside down or not",0.1558],["where the puck sits",0.1371],["how the rings sit",0.1109],["magnetometer offsets",0.1053],["how far fingers nudge it",0.0975],["calibration error",0.0974],["Earth's field strength",0.0969],["ring creep",0.0961],["metal on the body",0.096]]}
```

- **How the puck is turned matters most by far,** then whether it is upside down, then where it sits. In training it could be turned any way round, because nobody knows how the prototype's was.
- **How the rings sit matters much less.** Creep, metal and Earth's field strength hardly matter.
- **It need not be exact.** Adding an error of a quarter of the usual spread to the turn raises the error only from 0.096 to 0.101.
- **Read this as a ranking, not a price list.** The model was trained to trust these numbers, so a wrong one hurts it more than not being told would.

## What it means
How the puck is turned is not something a model has to guess. A strap pocket that only takes the puck one way round would fix it, along with upside down, and the software would be told once.

## Limits
Simulated, without stalls. Two seeds, one for the parts. The model was told everything at once: what the mount alone is worth has not been measured.

Cost about $1.37. All runs so far: about $13.90 of $20.

Decision: PROPOSED. Bet 14 in the plan: tell the model only how the puck is mounted, and only roughly. Not started; it waits for the owner.

Repeat: `devtools/simcap-jobs/worn-broad-384-51200-told-v1.json`, `devtools/simcap-told-parts.py`, then as in the [bet 7 note](/simcap/a/2026-12-23-worn-broad-long-v1.md). Export and score with `SIMCAP_TELL=setup`.
