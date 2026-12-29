# Bet 17: today's magnets are already about the best

29 December 2026 · @c15r/lab · Claude (Claude Code session). SYNTHETIC_EXECUTED. One paid model, about $1.30. [Numbers](/simcap/a/2026-12-29-magnet-judge-v1.json). The rules and predictions were [written first](/simcap/a/2026-12-23-general-model-plan.md).

- **The best set of magnets gains half a point:** 32.9 % against 32.4 for today's five equal discs. Without the motion sensor 24.1 against 23.2. The rule asked for 3 points, so **the magnets stay and step 2 does not run.** That saves about $2.40.
- **Seven of eight searches ended at the same set,** though five began at random. It is nearly today's: a somewhat weaker thumb and index, the rest at full strength, all pointing nearly straight out of the finger.
- **The small practice model said the same,** for nothing. It is less than half as accurate, but it was a good enough guide here.
- **The look-alike calculation was wrong about uneven magnets.** It promised 5 points for a weak index and a strong little finger. By the judge, the same balance within today's strengths loses 5: about 3 for being weaker overall, the rest for the balance.
- **Thinner magnets have a price.** With the index at a third (a 6 × 1 mm disc) the total loses only half a point, but the index itself falls from 90 to 81 % right, and the others gain. With all five at a third, 3 to 4 points are lost. So all five stay as they are. (Corrected after Astra's review: this first said there was room for a thinner index magnet.)

The score is all five fingers within .2 at once.

## The question
Bet 16 only knows five equal magnets. So its first model went on for an hour with another random set every half-minute, and was told which. It can then judge any set. It was frozen, and the magnets slid to where it does best.

## Was the judge good enough? Yes
With today's magnets it scores 32.4 %, and bet 16 scores 34.2 on the same half-minutes. Up to 4 points below was allowed.

```chart
{"type":"lines","title":"Loss, pass by pass","x":"pass","y":"loss (lower is better)","min":7,"max":13,"dots":true,"series":[{"name":"training, random magnets, half without motion sensor","slot":1,"points":[[1,12.72],[2,12.03],[3,11.73],[4,11.5],[5,11.36],[6,11.25],[7,11.12],[8,11.0],[9,10.9],[10,10.8],[11,10.72],[12,10.64],[13,10.52],[14,10.46],[15,10.38],[16,10.3],[17,10.25],[18,10.22],[19,10.17],[20,10.2]]},{"name":"validation, on 120 fixed half-minutes read three ways","slot":2,"points":[[0,10.52],[1,8.99],[2,9.12],[3,9.06],[4,8.84],[5,8.91],[6,8.8],[7,8.59],[8,8.58],[9,8.43],[10,8.33],[11,8.21],[12,8.28],[13,8.12],[14,8.03],[15,7.9],[16,7.83],[17,7.77],[18,7.75],[19,7.72],[20,7.71]]}],"note":"The two are not on the same mix, so only their shapes compare."}
```

```chart
{"type":"lines","title":"Score, pass by pass","x":"pass","y":"% of readings with all five fingers right","min":0,"max":40,"dots":true,"series":[{"name":"today's magnets","slot":1,"points":[[0,31.4],[1,27.3],[2,25.7],[3,25.0],[4,25.6],[5,25.7],[6,25.4],[7,26.6],[8,26.4],[9,27.1],[10,27.2],[11,27.9],[12,27.4],[13,27.5],[14,28.2],[15,29.4],[16,29.2],[17,29.5],[18,29.6],[19,29.9],[20,29.8]]},{"name":"today's magnets, motion sensor silent","slot":2,"points":[[0,18.4],[1,20.8],[2,21.0],[3,20.7],[4,21.6],[5,21.6],[6,21.6],[7,22.2],[8,22.2],[9,22.1],[10,22.5],[11,23.0],[12,22.9],[13,22.6],[14,22.6],[15,23.4],[16,23.4],[17,23.7],[18,23.3],[19,23.6],[20,23.6]]},{"name":"random magnets, half with the motion sensor","slot":3,"points":[[0,10.3],[1,14.3],[2,14.9],[3,15.1],[4,16.8],[5,16.5],[6,15.9],[7,17.4],[8,18.1],[9,18.6],[10,18.5],[11,18.9],[12,18.8],[13,19.0],[14,19.5],[15,20.2],[16,20.6],[17,20.6],[18,20.7],[19,20.7],[20,20.7]]}],"note":"Validation. Pass 0 is bet 16 as it was."}
```

- **Both losses were still falling a little** at the end, and flattening.
- **It got better without the motion sensor:** 23.2 % against bet 16's 17.8. That sensor was silent in half of its practice. It cost 1.8 points with the sensor.

## What it chose
```chart
{"type":"bars","title":"Sets of magnets, by the judge","unit":"% of readings with all five fingers right","series":["with the motion sensor","without"],"rows":[["best set found",32.9,24.1],["today's magnets",32.4,23.2],["index a third",31.9,23.4],["index and middle a third",30.1,22.5],["all a third",29.2,19.2],["little whole, index a ninth, others a third",27.6,19.9],["the worst of the eight searches",23.0,15.6]],"note":"1536 half-minutes neither the judge nor the search had seen."}
```

```chart
{"type":"bars","title":"How strong the best magnets are","unit":"% of today's 6 × 3 mm disc","series":["the judge","the small practice model"],"rows":[["thumb",68,48],["index",79,100],["middle",100,100],["ring",100,91],["little",100,93]],"note":"The best search of each. 100 was the most allowed."}
```

- **Direction is worth next to nothing.** Searches that could only change the strength ended .2 to .5 points behind.
- **The eighth search** got stuck with several magnets the other way up, 9 points down. Which way up a magnet sits, compared with its neighbours, matters more than its strength.
- **The little finger does get better with a strong magnet among weak ones,** 73 % against 66, as the calculation said. But the index falls from 90 to 77 and the thumb and ring fall too. The calculation looked at one still reading at a time.

## Predictions
| | Predicted | Found |
|---|---|---|
| Judge, today's magnets | 31 % | 32.4 % |
| The same, no motion sensor | 20 % | 23.2 % |
| Best set, gain | 4 points | .5 |
| The same, no motion sensor | 5 points | .9 |
| Weakest magnet | index | thumb, then index |
| Strongest | little | middle, ring and little alike |
| Practice model agrees | on the weakest only | on the weakest and nearly all the rest |

## What this means
1. **The design stands:** one sensor, five equal 6 × 3 mm discs facing out. No more magnet searches.
2. **The practice model can rank ideas about the device,** free, before anything is paid for.
3. **What is left is the training itself.** Silencing the motion sensor in half of the practice looks worth keeping: it makes the model lean less on finger pushes that were [never measured](/simcap/a/2026-12-29-motion-sensor-v1.md).

## Limits
- **The judge grew out of a model that knew only today's magnets,** so it may favour them. The practice model had no such past and landed in nearly the same place, though a tenth of its practice was as built too.
- One judge, not two. The gain is so far below the rule that a second would hardly change it.
- No magnet stronger than today's was tried, and no ring or sensor was moved.
- The best set was not rounded to discs one can buy, since even the exact one fell short.
- The practice model stopped at step 16 200 of 18 000, by accident. Its score had levelled off.
- The four sealed tests were not opened.
- Modal took the machine back four times and lost the job after pass 5. It went on from there; a test shows that this gives the same model as an unbroken run.

Repeat: `devtools/simcap-jobs/judge-v1.json`, `devtools/simcap-judge.py`; practice model: `devtools/simcap-magnets.py`.
