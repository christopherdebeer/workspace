# Single-prompt reviser log

| file | train acc | train consistent | dev acc | dev consistent | dev over | dev under | change / why |
|---|---|---|---|---|---|---|---|
| guidedplus.txt | 84% | 35% | 86% | 42% | 15% | 10% | Starting prompt. |
| rev1.txt | 85% | 33% | 86% | 43% | 16% | 8% | Structured steps; exact-identity rule (near times differ); explicit list of what counts as actual evidence vs plans/hedges; plan-vs-actual is not a conflict; multiple candidates agreeing -> give value. Failures showed near-match confusion, plans treated as facts, and "unresolved" for agreeing ambiguous links. |
| rev2.txt | 88% | 40% | 88% | 44% | 14% | 5% | Per-candidate procedure (resolve each linked item, then combine); badge readers/photos place the event. Failures showed device/location records ignored and candidates not resolved separately. |
| rev3.txt | 86% | 44% | 87% | 44% | 16% | 7% | "Read every record"; device/observer at a place puts event there regardless of word order. Little change. |
| rev4.txt | 84% | 35% | 86% | 40% | 12% | 8% | Defined "outcome record" first, plus a re-check list. Worse; dropped. |
| rev5.txt | 85% | 38% | 86% | 40% | 13% | 9% | rev2 + four worked examples in a neutral (parcel) domain. No gain; dropped. |
| rev6.txt | 87% | 38% | 87% | 43% | 14% | 7% | rev2 + ask for written reasoning / character-by-character matching. Token use unchanged (model apparently not reasoning visibly); no gain. |
| rev7.txt | 86% | 46% | 85% | 36% | 15% | 13% | Main remaining failure was missed conflicts (model picked the more "official" source). Added: all first-hand reports weigh the same, informal witnesses = logs. Fixed many conflicts but created false conflicts from near-match records. |
| rev8.txt | 88% | 46% | 88% | 50% | 12% | 7% | rev7 + separate strict-matching step (same time to the minute/day/event; discard neighbours before comparing) + fallback plans listed as plans + differing candidates -> "unresolved" not "conflicting". Best dev consistency -> final.txt. |
