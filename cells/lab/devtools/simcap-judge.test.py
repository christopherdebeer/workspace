"""Checks for simcap-judge.py (under a minute): python3 -W ignore devtools/simcap-judge.test.py"""
import importlib.util, math, json, os, pathlib, sys, tempfile
import torch
HERE = pathlib.Path(__file__).resolve().parent; sys.dont_write_bytecode = True; sys.path.insert(0, str(HERE)); torch.set_num_threads(int(os.environ.get('OMP_NUM_THREADS', 2)))
def load(f): sp = importlib.util.spec_from_file_location(f.replace('-', '_'), HERE / f'{f}.py'); m = importlib.util.module_from_spec(sp); sp.loader.exec_module(m); return m
J, R = load('simcap-judge'), load('simcap-live-train'); L, M, B = J.L, J.M, J.B15; bad = []; G = lambda s: torch.Generator().manual_seed(s)
def ok(name, good, note=''): print('ok  ' if good else 'BAD ', name, note, flush=True); bad.append(name) if not good else None

g = G(3); n = 6; P = torch.cat([k(2, 750, g) for k in L.KINDS.values()]); w = L.wearings(n, g); w = {**w, **{k: w[k] * 0 for k in ('wander', 'noise', 'stalls')}}; P = L.reach(P, w); X, Y, v = L.render(P, w, G(1)); d = M.shares(P, w, G(1)); p = tuple(d[q] for q in ('share', 'rest', 'imu', 'fix')); real = torch.randn
torch.randn = lambda *a, **k: real(*a, **k) * 0                                             # no noise here, to compare reading by reading
try: x = J.sees(p, M.SETS['as built'], G(2))
finally: torch.randn = real
far = (x[..., :10] - X / B.SCALE).abs()[v].amax(0); ok('as built, the first ten numbers are what bet 16 sees, wherever a reading is scored', x.shape == (n, 750, 28) and float(far[:3].max()) < .002 and float(far[3:].max()) < 1e-5 and torch.equal(d['targets'], Y), f'worst {100 * float(far[:3].max()):.2f} uT')
net = B.Net(24); old = dict(state=net.state_dict(), stats=[[20.] * 19, [20.] * 19, [10.] * 15, [30.] * 15]); big = B.Net(24, 28); big.load_state_dict(J.widen(old['state'])); y = J.sees(p, M.any_set(n, g), g); ok('a widened model answers as the one it came from', torch.allclose(big(y)[0], net(y[..., :10])[0], atol=1e-5))
q = J.sees(p, M.SETS['as built'], G(2), torch.arange(n) < 3, .04); ok('without the motion sensor its six numbers are nothing, and only they', float(q[:3, :, 3:9].abs().max()) == 0 and float(q[3:, :, 3:9].abs().max()) > 0 and float(q[:3, :, :3].abs().max()) > 0)
a, b = J.hands(12, G(5), list(L.KINDS), 'cpu'), J.hands(12, G(5), list(L.KINDS), 'cpu'); ok('a seed gives the same hands again', all(torch.equal(i, j) for i, j in zip(a[0], b[0])) and torch.equal(a[1], b[1]))
s = J.supply(6, 12, list(L.KINDS), G(6), 'cpu', 'any', 2); b = [next(s) for _ in range(5)]; ok('each half-minute is used twice, with other magnets, then new ones come', torch.equal(b[0][1], b[2][1]) and not torch.equal(b[0][0][..., 13:], b[2][0][..., 13:]) and not torch.equal(b[0][1], b[4][1]) and not torch.equal(b[0][1], b[1][1]))

torch.set_default_device('meta')                                                              # anything made without naming its device now breaks as soon as it meets the rest
try: x, y, v = next(J.supply(6, 6, list(L.KINDS), G(1), 'cpu', 'any'))
finally: torch.set_default_device('cpu')
torch.set_default_device(None); ok('every tensor names its device', bool(x.isfinite().all()))

with tempfile.TemporaryDirectory() as t:
    T = pathlib.Path(t); o = torch.optim.AdamW(net.parameters(), 1e-3); B.loss(net, X / B.SCALE, Y, torch.ones(n, 750), [torch.tensor(q) for q in old['stats']])[0].backward(); o.step(); torch.save(dict(old, opt=o.state_dict()), T / 'start-1.pt')
    job = {'name': 'judge', 'from': 'start-{seed}.pt', 'seeds': [1], 'passes': 2, 'steps': 3, 'batch': 6, 'make': 6, 'reuse': 2, 'lr': 1e-3, 'warm': .3, 'kinds': list(L.KINDS), 'limit': 9999, 'val': 1, 'magnets': 'any', 'slide': dict(steps=5, pool=12, check=12, batch=6, starts=['random-free', 'built-axis'])}
    r = R.train(job, 1, str(T / 'out'), str(T), 'cpu'); d = torch.load(T / 'judge/aligned-1s-seed1/last.pt', weights_only=False); ok('it trains, and is checked as built, without the motion sensor and with its own magnets', len(d['log']) == 3 and len(r['val']['by_kind']) == 9 and d['state']['inp.0.weight'].shape[1] == 28 and float(d['state']['inp.0.weight'][:, 10:].abs().max()) > 0)
    first = d['log'][0]['val']['by_kind']; ok('and began as the model it came from', set(first) == {k + e for k in L.KINDS for e in ('', ', silent', ', run')})
    fixed = {**job, 'name': 'fixed', 'magnets': M.SETS['index a third'].flatten().tolist(), 'from': 'judge/aligned-1s-seed1/full-02.pt', 'reuse': 1, 'passes': 1}; R.train(fixed, 2, str(T / 'out2'), str(T), 'cpu'); ok('one goes on from it with one set of magnets', (T / 'fixed/aligned-1s-seed2/last.pt').exists())
    a, b = (J.search(job, 1, str(T), 'cpu') for _ in range(2)); m = torch.tensor(a['magnets']); f = torch.tensor(a['first']); ok('the magnets slide, stay in their cups, and end in the same place twice', float((m - f).abs().amax()) > .01 and float(m.norm(dim=-1).max()) <= 1.001 and a['magnets'] == b['magnets'] and a['check'] == b['check'])
    ok('where only strength may change, no magnet leans', float(m[1][:, :2].abs().max()) == 0 and set(a['known']) == set(M.SETS) and len(a['before']['heard']) == 6)
    M.make(t + '/lib', 5, 24); z = J.score(str(T / 'judge/aligned-1s-seed1/last.pt'), 'as built', [t + '/lib']); ok('it can be scored on a stored library, both ways', list(z['right']) == ['lib', 'lib, motion sensor silent'])
    b = J.buy(str(T / 'judge/aligned-1s-seed1/last.pt'), J.begin('random-free', G(4), 'cpu').tolist(), t + '/lib', 12, 2, 1); ok('a free set becomes five discs one can buy, no worse than the nearest', len(b['discs']) == 5 and b['score']['best'] >= b['score']['nearest'] and b['tried'] > 5 and all(any(math.dist(m, v) < 1e-6 for _, _, v in J.real(m)) for m in b['magnets']))
r = J.real([0, 0, 1]), J.real([0, 0, -.33]), J.real([.6, .5, .1]); ok('nearest discs: as built, a thin one the other way up, and one magnetised across', r[0][0][0] == 0 and r[1][0][1].startswith('6x1 mm, 1.45') and r[1][0][1].endswith('in') and 'across at 40 deg' in r[2][0][1] and all(math.hypot(*v) <= 1 for q in r for _, _, v in q), [q[0][1] for q in r])
print('all fine' if not bad else f'{len(bad)} bad: {bad}'); sys.exit(bool(bad))
