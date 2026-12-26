"""Score saved models on tests that each change one thing about the set-up. Free: runs on a CPU.

python3 devtools/simcap-setup-eval.py DATA_DIR OUT.json LABEL=model.pt[,model.pt] [LABEL=...]     (needs numpy, torch, node)

Tests, 240 sessions each, the same hands and intended motion: plain (built-v1's own test), puck (the real puck), puck plus one of earth, metal,
place, flip, motion, and all of them; the real puck without one of its properties (no-*),
and everything mixed without some of them (all-no-*); all-no-stalls with the fingers nudging the puck, or the same nudges at unrelated times (seat-*). wide: seat-pose with every other hand a
deliberate one, scored apart by kind of motion. worn: seat-pose with rings worn as the owner remembers and fingers at any speed;
broad: that, with every other hand deliberate.
TESTS=a,b in the environment runs only those. Data is made on first use. Median flexion error over the frames the trainer scores; per
session it is averaged over a label's models, and intervals are bootstraps over sessions.
"""
import glob, importlib.util, json, os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); spec = importlib.util.spec_from_file_location('run', f'{HERE}/simcap-built-run.py'); R = importlib.util.module_from_spec(spec); spec.loader.exec_module(R)
TESTS = {'plain': {}, 'puck': {'puck': 'real'}, **{k: {'puck': 'real', 'setup': k} for k in ('earth', 'metal', 'place', 'flip', 'motion', 'all')},
         **{f'no-{k}': {'puck': 'real', 'without': k} for k in ('steel', 'limit', 'stalls', 'offset', 'calibration')},
         **{f'all-no-{k}': {'puck': 'real', 'setup': 'all', 'without': k.replace('-', ',')} for k in ('stalls', 'stalls-offset', 'stalls-steel', 'stalls-limit')},
         **{f'seat-{k}': {'puck': 'real', 'setup': 'all', 'without': 'stalls', 'seat': k} for k in ('pose', 'unrelated')},
         'wide': {'puck': 'real', 'setup': 'all', 'without': 'stalls', 'seat': 'pose', 'poses': 'wide'}}
WORN = {**TESTS['seat-pose'], 'fit': 'worn', 'pace': 'wide'}; TESTS.update({'worn': WORN, 'broad': {**WORN, 'poses': 'linked'}})
# the puck always at one place (2026-12-26), on the usual hand and on hands of any size
FIXED = {**TESTS['broad'], 'setup': 'earth,metal,motion', 'place': 'strap'}; TESTS.update({'fixed': FIXED, 'fixed-any': {**FIXED, 'hand': 'any'}, 'fixed-own': {**FIXED, 'hand': 'own'}})
if os.environ.get('TESTS'): TESTS = {k: TESTS[k] for k in os.environ['TESTS'].split(',')}

def data(root, name, workers=4):
    job = {'sessions': {'test': 240}, 'seconds': 60, **TESTS[name]}; d = f"{root}/{R.data_key(job, 'aligned')}"
    with ThreadPoolExecutor(workers) as ex: list(ex.map(lambda s: R.generate(s, d), R.shards(job, 'aligned')))
    m = sorted(glob.glob(f'{d}/test-*.json')); r = lambda e, t, n: np.concatenate([np.fromfile(q[:-5] + e, t).reshape(-1, 1500, n) for q in m])
    V = r('.valid.u8', 'u1', 1)[..., 0] > 0; V[:, :25] = False
    return r('.X.f32', '<f4', 10), r('.Y.f32', '<f4', 39)[..., :5], V, sum([json.load(open(q))['sessions'] for q in m], [])

def vectors(name, ses):
    """the exact set-up of each session, for models that are told it"""
    t = TESTS[name]; o = {'polarity': 'aligned', **{k: t.get(k, '') for k in ('puck', 'seat', 'fit', 'place')}, 'hand': t.get('hand') or None, 'setup': ['earth', 'metal', 'place', 'flip', 'motion'] if t.get('setup') == 'all' else [q for q in t.get('setup', '').split(',') if q], 'without': [q for q in t.get('without', '').split(',') if q]}
    r = subprocess.run(['node', '--no-warnings', f'{HERE}/simcap-setup-vector.mjs'], input=json.dumps(dict(options=o, seeds=[s['seed'] for s in ses])).encode(), stdout=subprocess.PIPE, check=True); return np.frombuffer(r.stdout, '<f4').reshape(len(ses), -1)

def predict(path, X, C=None):
    import torch, torch.nn as nn
    class Net(nn.Module):
        def __init__(s, h, nin):
            super().__init__(); s.inp = nn.Sequential(nn.Linear(nin, 128), nn.GELU(), nn.Linear(128, 128), nn.GELU()); s.gru = nn.GRU(128, h, num_layers=2, batch_first=True); s.head = nn.Sequential(nn.Linear(h, 192), nn.GELU(), nn.Linear(192, 44))
        def forward(s, x): return s.head(s.gru(s.inp(x))[0])
    st = torch.load(path, weights_only=True, map_location='cpu')['state']; nin = st['inp.0.weight'].shape[1]; n = Net(st['head.0.weight'].shape[1], nin); n.load_state_dict(st); n.eval()
    Z = np.concatenate([X[..., :6] / 100, X[..., 6:9] / 9.81, X[..., 9:]], -1, dtype=np.float32)
    if nin > 10: Z = np.concatenate([Z, np.repeat(C[:, None], Z.shape[1], 1)], -1)       # a model told the exact set-up
    with torch.no_grad(): o = n(torch.tensor(Z)).numpy()
    return o[..., :5], np.exp(.5 * np.clip(o[..., 5:10], -9, 3))

if __name__ == '__main__':
    root, out = sys.argv[1:3]; models = {a.split('=')[0]: a.split('=')[1].split(',') for a in sys.argv[3:]}; rng = np.random.default_rng(0); res = {}
    for t in TESTS:
        X, Y, V, ses = data(root, t); C = vectors(t, ses); ix = rng.integers(0, len(Y), (4000, len(Y))); per = {}; res[t] = dict(guess=round(float(np.median(np.abs(Y - np.median(Y[V], 0))[V])), 4), railed=round(float(X[..., 9][V].mean()), 3), models={})
        for l, ps in models.items():
            P = [predict(p, X, C) for p in ps]; E = [np.abs(m - Y) for m, _ in P]; per[l] = np.array([[np.median(e[i][V[i]]) if V[i].any() else np.nan for i in range(len(Y))] for e in E]).mean(0)
            r = dict(median=round(float(np.mean([np.median(e[V]) for e in E])), 4), per_seed=[round(float(np.median(e[V])), 4) for e in E], p90=round(float(np.mean([np.percentile(e[V], 90) for e in E])), 4),
                     fingers=np.mean([np.median(e[V], 0) for e in E], 0).round(4).tolist(), coverage2sd=round(float(np.mean([(e[V] < 2 * sd[V]).mean() for e, (_, sd) in zip(E, P)])), 3))
            for name, on in (('flipped', lambda q: q['flip']), ('walking', lambda q: bool(q['gait']))):
                g = np.array([on(q['setup']) if 'setup' in q else False for q in ses])
                if g.any(): r[name] = [round(float(np.nanmean(per[l][g])), 4), round(float(np.nanmean(per[l][~g])), 4)]     # [on, off], mean over sessions
            res[t]['models'][l] = r
        if t in ('wide', 'broad'): res[t]['by_family'] = {f: {l: round(float(np.nanmean(per[l][[q['family'] == f for q in ses]])), 4) for l in per} for f in sorted({q['family'] for q in ses})}
        a = list(per)
        for l in a[1:]: d = per[l] - per[a[0]]; res[t][f'{l} minus {a[0]}'] = [round(float(np.nanmean(d)), 4), *np.nanpercentile(np.nanmean(d[ix], 1), [2.5, 97.5]).round(4).tolist()]
        print(t, json.dumps(res[t]), flush=True)
    json.dump(res, open(out, 'w'), indent=1)
