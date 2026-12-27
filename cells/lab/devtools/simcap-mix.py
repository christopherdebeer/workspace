"""What the training hands hold, and how the score depends on it (27 December 2026).

  python3 devtools/simcap-mix.py TRAIN_DIRS(comma) TEST_DIR MODEL_DIR POSES.f32 OUT.json

TRAIN_DIRS, TEST_DIR: folders from simcap-seqbench-gen.mjs. MODEL_DIR: aligned-1s-seedN-still.pt. POSES.f32: recorded joint paths from simcap-kinmus-convert.py.
A pattern is each finger straight (under .25), part-way or curled (over .75): 243 in all.
For recorded motion as a test: SIMCAP_MOTION=<paths of unseen people> with simcap-seqbench-gen.mjs, then simcap-review.py score.
"""
import importlib.util, json, os, sys
import numpy as np
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
def load(f): sp = importlib.util.spec_from_file_location(f[:-3].replace('-', '_'), f'{HERE}/{f}'); m = importlib.util.module_from_spec(sp); sp.loader.exec_module(m); return m
RV, EV = load('simcap-review.py'), load('simcap-setup-eval.py')
level = lambda y: (y > .25).astype(int) + (y > .75); pattern = lambda y: (level(y) * [81, 27, 9, 3, 1]).sum(-1); share = lambda p: np.bincount(p, minlength=243) / len(p)
partway = lambda y: [round(100 * float(((level(y) == 1).sum(-1) == n).mean()), 1) for n in range(6)]
alike = lambda y: round(100 * float((np.abs(np.diff(y[:, 1:], axis=1)).max(1) < .3).mean()), 1)      # neighbouring fingers all within .3

if __name__ == '__main__':
    train, test, model, poses, out = sys.argv[1:6]
    tr = np.concatenate([(lambda a: a[1][a[2]])(RV.arrays(d)) for d in train.split(',')]); X, Y, V, _ = RV.arrays(test)
    P = np.fromfile(poses, '<f4').reshape(-1, 19); rec = np.stack([(P[:, 0] - 12) / 45] + [((P[:, 3 + 4 * k] - 4) / 66 + (P[:, 4 + 4 * k] - 5) / 76) / 2 for k in range(4)], -1).clip(0, 1)
    ok = np.mean([np.abs(np.concatenate([EV.predict(f'{model}/aligned-1s-seed{z}-still.pt', X[i:i + 60])[0] for i in range(0, len(X), 60)]) - Y).max(2) < .2 for z in (1, 2)], 0)[V]
    y = Y[V]; st, sr, p = share(pattern(tr)), share(pattern(rec)), pattern(y); n = np.bincount(p, minlength=243); by = np.bincount(p, ok, minlength=243) / np.maximum(n, 1); q = st[p]; top = np.argsort(-sr); m = int(np.searchsorted(np.sort(sr)[::-1].cumsum(), .9) + 1)
    bands = [(0, .0015), (.0015, .004), (.004, .01), (.01, 1)]
    # does the share still matter among equally hard hands? hardness: how many fingers part-way, and the largest step between neighbours
    d, w = np.abs(np.diff(y[:, 1:], axis=1)).max(1), (level(y) == 1).sum(1); A = np.column_stack([np.ones(len(y)), *(w == k for k in range(1, 6)), *((d >= a) & (d < b) for a, b in ((.15, .3), (.3, .5), (.5, .75), (.75, 1.1))), np.log2(q)]).astype(float)
    res = dict(score=round(100 * ok.mean(), 1), every_pattern_equal=round(100 * by[n > 50].mean(), 1), patterns_tested=int((n > 50).sum()),
               by_share=[dict(share=[a, b], patterns=int(((st >= a) & (st < b)).sum()), readings=round(100 * float(((q >= a) & (q < b)).mean()), 1), score=round(100 * float(ok[(q >= a) & (q < b)].mean()), 1)) for a, b in bands],
               per_doubling=round(100 * float(np.linalg.lstsq(A, ok, rcond=None)[0][-1]), 1),
               partway=dict(training=partway(tr), test=partway(y), recorded=partway(rec)), neighbours_alike=dict(training=alike(tr), recorded=alike(rec)),
               recorded_patterns=dict(for_90_percent=m, training_share_on_them=round(100 * float(st[top[:m]].sum()), 1)))
    json.dump(res, open(out, 'w'), indent=1); print(json.dumps(res))
