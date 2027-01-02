"""python3 devtools/simcap-live-train.test.py      about half a minute, on the processor
1. every hand in batches draws the same hands as simcap-tests.py   2. nothing is made on a default device, so it runs on a graphics card   3. a run stopped part way goes on to the same model
4. a run too slow for its limit stops itself   5. a half-minute that begins later is the same as that part of a whole session"""
import importlib.util, json, os, pathlib, sys, tempfile
import numpy as np, torch
sys.dont_write_bytecode = True; H = pathlib.Path(__file__).resolve().parent; sys.path.insert(0, str(H)); torch.set_num_threads(2)
def load(f): sp = importlib.util.spec_from_file_location(f.replace('-', '_'), H / f'{f}.py'); m = importlib.util.module_from_spec(sp); sp.loader.exec_module(m); return m
R, TS = load('simcap-live-train'), load('simcap-tests'); L = R.L; g = lambda s: torch.Generator().manual_seed(s)

a, b = torch.from_numpy(TS.every(60, 9))[:, 50:].float(), L.evenly(120, 1500, g(3))[:, 50:]; q = lambda P: torch.quantile(P[:, ::10].reshape(-1, 19).double(), torch.tensor([.05, .25, .5, .75, .95], dtype=torch.double), 0); far = ((q(a) - q(b)).abs() / torch.tensor([57., 90, 80] + [100, 110, 80, 30] * 4)).max(); assert far < .05, far
code = lambda P: ((lambda f: (f > .25).long() + (f > .75))(L.bends(P)) * torch.tensor([81, 27, 9, 3, 1])).sum(-1); n = torch.bincount(code(b).reshape(-1), minlength=243) / b.shape[0] / b.shape[1]; m = torch.bincount(code(a).reshape(-1), minlength=243) / a.shape[0] / a.shape[1]; assert (n > 0).all() and np.corrcoef(n, m)[0, 1] > .8, np.corrcoef(n, m)[0, 1]; speed = lambda P: (P[:, 1:] - P[:, :-1]).abs().mean(); assert abs(speed(a) / speed(b) - 1) < .1; print(f'ok 1: the same hands (furthest quantile {float(far):.3f} of the range, patterns agree r {np.corrcoef(n, m)[0, 1]:.2f}, pace {float(speed(b) / speed(a)):.2f})')

torch.set_default_device('meta')                                   # anything made without naming its device now breaks as soon as it meets the rest
try: x, y, v = L.hands(12, g(1), device='cpu')
finally: torch.set_default_device('cpu')
assert x.isfinite().all() and x.shape == (12, 750, 10) and v.mean() > .9; torch.set_default_device(None); print('ok 2: every tensor names its device')

T = pathlib.Path(tempfile.mkdtemp()); net = R.B15.Net(16); torch.save(dict(state=net.state_dict(), stats=[[20.] * 19, [20.] * 19, [10.] * 15, [30.] * 15]), T / 'start.pt'); job = dict(name='a', seeds=[1], passes=3, steps=2, batch=6, make=12, lr=1e-3, warm=.1, kinds=list(L.KINDS), limit=9999, val=1); job['from'] = 'start.pt'
r = R.train(job, 1, str(T / 'o1'), str(T), 'cpu'); d = T / 'a/aligned-1s-seed1'; one = torch.load(d / 'last.pt', weights_only=False); half = {**one}; os.remove(d / 'last.pt')
real = R.put
def stop(o, p):
    real(o, p)
    if p.endswith('last.pt') and o['pass'] == 1: raise KeyboardInterrupt
R.put = stop
try: R.train(job, 1, str(T / 'o2'), str(T), 'cpu'); raise SystemExit('it was not stopped')
except KeyboardInterrupt: R.put = real
R.train(job, 1, str(T / 'o2'), str(T), 'cpu'); two = torch.load(d / 'last.pt', weights_only=False); assert all(torch.equal(one['state'][k], two['state'][k]) for k in one['state']); assert len(two['log']) == 4 and sorted(p.name for p in (T / 'o2').iterdir()) == ['aligned-1s-seed1-pass-01.pt', 'aligned-1s-seed1-pass-02.pt', 'aligned-1s-seed1-pass-03.pt', 'aligned-1s-seed1-still.pt', 'aligned-1s-seed1.json']; assert r['val']['by_kind'].keys() == L.KINDS.keys(); print('ok 3: stopped and gone on, the same model')

try: R.train({**job, 'name': 'slow', 'steps': 61, 'limit': .1}, 1, str(T / 'o3'), str(T), 'cpu'); raise AssertionError('it went on')
except SystemExit as e: assert 'too slow' in str(e); print('ok 4:', e)

w = L.wearings(8, g(2)); w = {**w, 'noise': 0 * w['noise'], 'wander': 0 * w['wander'], 'imu': 0 * w['imu'], 'shake': 0 * w['shake'], 'stalls': 0 * w['stalls']}; P = L.reach(L.movements(8, 500, g(1)), w)
x, y, _ = L.render(P, w, g(3)); x2, y2, _ = L.render(P[:, 250:], w, g(4), torch.full((8,), 10.)); d = (x[:, 251:] - x2[:, 1:]).abs().amax((0, 1)); assert torch.equal(y[:, 250:], y2) and d[:3].max() < .25 and d[3:].max() < .1, d; print('ok 5: a half-minute from the middle is what the whole session has there')

torch.set_default_device('meta')
try: x, y, v = L.hands(12, g(1), kinds=('lifelike', 'every', 'deliberate'), device='cpu')
finally: torch.set_default_device('cpu')
torch.set_default_device(None); import simcap_life as F; a, b = (L.hands(12, g(1), kinds=k) for k in (('lifelike', 'every', 'deliberate'), ('rules', 'every', 'deliberate'))); assert torch.equal(a[0], x) and x.isfinite().all() and v.mean() > .9 and not torch.equal(a[1][0], b[1][0]); assert torch.equal(F.lifelike(4, 300, g(5)), F.KINDS['lifelike'](4, 300, g(5), 'cpu')) and set(L.KINDS) == {'rules', 'every', 'deliberate'}
r = R.train({**job, 'name': 'like', 'kinds': ['lifelike', 'every', 'deliberate']}, 1, str(T / 'o4'), str(T), 'cpu'); assert (T / 'like/aligned-1s-seed1/last.pt').exists() and set(r['val']['by_kind']) == {'lifelike', 'every', 'deliberate'}; print('ok 6: movements closer to a person\'s are a kind like the others, and every tensor of theirs names its device')
