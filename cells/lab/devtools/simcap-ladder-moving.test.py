"""Checks on simcap-ladder-moving.py and simcap-searches.py: python3 devtools/simcap-ladder-moving.test.py  (about a minute)"""
import importlib.util, json, os, sys, tempfile
import numpy as np, torch
torch.set_num_threads(1); sys.dont_write_bytecode = True; HERE = os.path.dirname(os.path.abspath(__file__)); bad = []
def load(n): s = importlib.util.spec_from_file_location(n.replace('-', '_'), f'{HERE}/{n}.py'); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m
M = load('simcap-ladder-moving'); G = lambda k: torch.Generator().manual_seed(k)
def ok(name, good, *seen): print('ok  ' if good else 'BAD ', name, *seen, flush=True); bad.extend([] if good else [name])

# the movements
B = {k: torch.stack([M.move(k, 0, 50 + j) for j in range(8)]) for k in ('strokes', 'together', 'constant', 'made')}; ok('all start from an open hand and stay between open and closed', all(float(b[:, 0].abs().max()) < 1e-3 and 0 <= float(b.min()) and float(b.max()) <= 1 for b in B.values()))
on = {k: (((b[:, 1:] - b[:, :-1]).abs() * 25 > .05).sum(-1)) for k, b in B.items()}; still = {k: float((v == 0).float().mean()) for k, v in on.items()}; many = {k: float((v >= 4).float().mean()) for k, v in on.items()}
ok('constant movement hardly ever has a still hand; together, four or more often move at once', still['constant'] < .02 and many['together'] > 3 * many['strokes'] and many['constant'] > .5, {k: round(v, 2) for k, v in still.items()}, {k: round(v, 2) for k, v in many.items()})
ok('the same seed is the same movement', torch.equal(M.move('constant', 0, 51), B['constant'][1]))
Fi, Q = M.step(1.3, .4, .05); P = np.zeros((2, 2))
for _ in range(3000): P = Fi[1:, 1:] @ P @ Fi[1:, 1:].T + Q[1:, 1:]
ok('a finger moves at the speed that is asked for', abs(P[0, 0] ** .5 - 1.3) < 1e-6)
c = M.linked(); ok('neighbouring fingers go together most, the thumb least', c[2, 3] > c[1, 4] > c[0, 2] and np.linalg.eigvalsh(c).min() > 0)

# the search
k, b, z, gyro, tables = next(M.sessions('constant', 41, 1, 2, 2, T=200)); ones = np.ones(2000); X, seen = M.glide(z, *tables, gyro, 1, 20000); g = G(1); said = torch.stack([M.answer(v, None, ones, g)[0] for v in X]); off = (said - b[4::5]).abs().max(1).values
ok('two sensors and the fit told: it follows five fingers that never rest', float((off < .2).float().mean()) > .9, round(float((off < .2).float().mean()), 2))
y = z.clone(); y[120:] += 5; turn = gyro.clone(); turn[120:] += 20; X2, _ = M.glide(y, *tables, turn, 1, 20000); ok('later readings change nothing before them', np.array_equal(X[:24], X2[:24]) and not np.array_equal(X[30], X2[30]))
k, b, z, gyro, tables = next(M.sessions('strokes', 41, 1, 2, 1, T=250)); X, seen = M.glide(z, *tables, gyro, 1, 60000); Y, held = M.glide(z, *tables, gyro, 1, 60000, near=b.double()); ok('one sensor: the true movement is among those it can follow, and no better foreseen than all it followed', bool((np.abs(Y - b[4::5].numpy()[:, None]) <= .2).all()) and held < seen + 30, round(seen), round(held))
r = M.one('smooth', 'strokes', 41, 0, True, 1, 3000); ok('each session is marked five times a second', len(r['right']) == 100 == len(r['sure']) and all(len(e) == 100 for e in r['each']) and all(int(a) <= int(b_) for a, b_ in zip(r['closer'], r['right'])))
a = M.answer(np.array([[.5] * 5, [.1] * 5]), np.zeros((2, 5, 5)), np.array([.8, .2]), G(2)); ok('it says the hand most agree with, and how sure that is', float((a[0] - .5).abs().max()) < .01 and .7 < a[1] < .9)

ok('where a search broke down, the answer is wrong and not sure', M.answer(np.zeros((2, 5)), None, np.array([np.nan, 1.]), G(2))[1] == 0. and float(M.answer(np.zeros((2, 5)), None, np.array([np.nan, 1.]), G(2))[0].min()) > 1)

# another session of the same wearer: the fit is the same, the movement, the room and the noise are not
s0, s1 = [next(M.sessions('strokes', 41, 2, 3, T=100, take=k)) for k in (0, 1)]; ok('another take is the same wearer, moving anew', torch.equal(s0[4][0], s1[4][0]) and not torch.equal(s0[1], s1[1]) and not torch.allclose(s0[3], s1[3]))
# a fit taught beforehand: almost sure of the right one, the search foresees the readings better than from nothing, if not as well as when told, when it need not allow for where the thumb rests; and it says how unsure it is of all 55 numbers together
u = M.W.numbers(24, 41)[2].double().numpy(); told, taught, cold = [M.F.follow(s0[2], 1, 1., 20, *a, every=25, gyro=s0[3])[4][-1, 0] for a in ((s0[4], 1), (None, 1, (u, np.eye(55) * 1e-6)), (None, 1))]; x, c = M.F.learned(); ok('a fit taught beforehand is used, and forgotten by the next session', cold + 20 < taught < told and x.shape == (55,) and c.shape == (55, 55) and np.linalg.eigvalsh((c + c.T) / 2).min() > -1e-6, (told, taught, cold))

# recorded people: nothing of the recording is written out
with tempfile.TemporaryDirectory() as d:
    torch.save(dict(bends=torch.rand(64, 750, 5)), f'{d}/daily.pt'); torch.save(dict(bends=torch.rand(60, 750, 5)), f'{d}/new.pt'); json.dump({'judge-daily': [k // 4 for k in range(32)], 'judge-new': [9 + k // 6 for k in range(30)]}, open(f'{d}/who.json', 'w')); os.environ['RECORDED'] = d
    r = M.one('smooth', 'people', 41, 3, True, 1, 1000); ok('of recorded people only scores are written', 'said' not in r and set(r) == {'session', 'seconds', 'foreseen', 'broke', 'moving', 'right', 'closer', 'each', 'sure', 'error'})
    ok('24 different recordings', len({tuple(M.people(k, 60)[50].tolist()) for k in range(24)}) == 24)

# the runner: every session goes to one machine and no more; a late one is written down
R = load('simcap-searches'); job = dict(minutes=.02, runs=[dict(name='x', script='moving', args='smooth strokes 41', sessions=[0, 3], then='1000 told'), dict(name='y', script='worlds', args='rings clean 41', sessions=[0, 2])]); all_ = R.tasks(job); ok('sessions are shared out once each', sorted((r['name'], k) for p in range(4) for r, k in all_[p::4]) == sorted((r['name'], k) for r, k in all_) and len(all_) == 5)
with tempfile.TemporaryDirectory() as d: R.run(job, *all_[0], d); R.join(d); s = json.load(open(f'{d}/x.json')); ok('a session that takes too long is written down as late', s['sessions'][0].get('late') is True)
k, b, z, gyro, tables = next(M.sessions('strokes', 41, 1, 2, 2, T=100)); far = z.clone(); far[40:60, 4] = 6000.; cut = M.within(far); ok('a sensor past its limit is missing whole, the other stays', bool(cut[40:60, 3:].isnan().all()) and int(cut.isnan().sum()) == 60 and torch.equal(cut[:, :3], z[:, :3]))
X, seen = M.glide(cut, *tables, gyro, 1, 5000); Y, wild = M.glide(far, *tables, gyro, 1, 5000); ok('a missing reading says nothing, a wrong one does harm', np.isfinite(X).all() and seen > wild + 1000 and float(np.abs(X[-1].mean(0) - b[99].numpy()).max()) < .2, round(seen), round(wild))
ok('each chip has its own limit', bool(M.within(torch.tensor([[2000., 0, 0, 2000., 0, 0]]), 'careful')[0, :3].isnan().all()) and not bool(M.within(torch.tensor([[2000., 0, 0, 2000., 0, 0]]), 'careful')[0, 3:].isnan().any()) and not bool(M.within(torch.tensor([[2000., 0, 0, 2000., 0, 0]])).isnan().any()))
rough = z.clone(); rough[:, 3:] += 20 * torch.randn(len(z), 3, generator=torch.Generator().manual_seed(1)); ok('a noisier second sensor is trusted less', M.glide(rough, *tables, gyro, 1, 5000, noisier=576.)[1] > M.glide(rough, *tables, gyro, 1, 5000)[1] + 1000)
print('all fine' if not bad else f'{len(bad)} bad: {bad}'); sys.exit(bool(bad))
