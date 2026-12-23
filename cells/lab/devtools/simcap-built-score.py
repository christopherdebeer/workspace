"""Paired comparison of the arms of one simcap-built-run.py / simcap-modal.py job.

python3 devtools/simcap-built-score.py OUT_DIR/JOB_NAME [report.json]

Within a polarity every arm is tested on the same sessions; across polarities the hands, motion and puck are also the
same and only the ring signs differ. So arms are compared session by session. Error is the median absolute flexion error
(0 open, 1 closed). Per session it is averaged over seeds; the interval is a bootstrap over sessions, and the per-seed
differences show how much is training luck.
"""
import glob, json, sys
import numpy as np
D = sys.argv[1]; F = ['thumb', 'index', 'middle', 'ring', 'little']; rows = json.load(open(f'{D}/summary.json'))['arms']; arms = {}
for r in rows:
    s = json.load(open(f"{D}/{r['polarity']}-{r['sensors']}s-seed{r['seed']}.sessions.json")); assert all(s), 'a session has no scored frame'
    arms.setdefault((r['polarity'], r['sensors']), {})[r['seed']] = (np.array([[x['all'], *x['fingers']] for x in s]), r)
rng = np.random.default_rng(0); out = dict(arms=[], comparisons=[])
for (p, n), v in sorted(arms.items()):
    m = [x[1] for x in v.values()]; a = np.array([q['median'] for q in m])
    out['arms'].append(dict(polarity=p, sensors=n, seeds=sorted(v), median=round(a.mean(), 4), per_seed=a.tolist(), p90=round(np.mean([q['p90'] for q in m]), 4), prior=m[0]['prior'],
                            fingers=dict(zip(F, np.mean([q['perFinger'] for q in m], 0).round(4).tolist())), coverage2sd=round(np.mean([q['coverage2sd'] for q in m]), 3), train_seconds=[q['seconds'] for q in m]))
def compare(name, A, B):
    seeds = sorted(set(arms[A]) & set(arms[B])); d = np.array([arms[A][s][0] - arms[B][s][0] for s in seeds]); m = d.mean(0)
    ix = rng.integers(0, len(m), (4000, len(m))); ci = np.percentile(m[ix].mean(1), [2.5, 97.5], axis=0)
    out['comparisons'].append(dict(name=name, sessions=len(m), difference=round(float(m[:, 0].mean()), 4), ci95=ci[:, 0].round(4).tolist(), per_seed=d[..., 0].mean(1).round(4).tolist(), sessions_better=round(float((m[:, 0] < 0).mean()), 3),
                                   fingers={f: dict(difference=round(float(m[:, i + 1].mean()), 4), ci95=ci[:, i + 1].round(4).tolist()) for i, f in enumerate(F)}))
pol = sorted({k[0] for k in arms})
for p in pol:
    if (p, 1) in arms and (p, 2) in arms: compare(f'{p}: two sensors minus one', (p, 2), (p, 1))
if len(pol) == 2:
    for n in (1, 2):
        if all((p, n) in arms for p in pol): compare(f'{n} sensor(s): {pol[1]} minus {pol[0]}', (pol[1], n), (pol[0], n))
for a in out['arms']: print(f"{a['polarity']:8s} {a['sensors']} sensor(s)  median {a['median']:.4f}  seeds {a['per_seed']}  p90 {a['p90']:.3f}  guess {a['prior']:.3f}  2σ {a['coverage2sd']}  {a['fingers']}")
for c in out['comparisons']: print(f"{c['name']:36s} {c['difference']:+.4f} {c['ci95']}  seeds {c['per_seed']}  better in {100 * c['sessions_better']:.0f}% of {c['sessions']}  " + ' '.join(f"{f} {v['difference']:+.3f}" for f, v in c['fingers'].items()))
if len(sys.argv) > 2: json.dump(out, open(sys.argv[2], 'w'), indent=1)
