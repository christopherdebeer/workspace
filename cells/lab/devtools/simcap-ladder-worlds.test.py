"""Checks on simcap-ladder-worlds.py and what simcap-ladder-find.cpp has for it: python3 devtools/simcap-ladder-worlds.test.py  (about a minute)"""
import importlib.util, os, sys
import numpy as np, torch
torch.set_num_threads(1); sys.dont_write_bytecode = True; HERE = os.path.dirname(os.path.abspath(__file__)); bad = []
s = importlib.util.spec_from_file_location('worlds', f'{HERE}/simcap-ladder-worlds.py'); W = importlib.util.module_from_spec(s); s.loader.exec_module(W); F, L = W.F, W.L
def ok(name, good, *seen): print('ok  ' if good else 'BAD ', name, *seen, flush=True); bad.extend([] if good else [name])
g = torch.Generator().manual_seed(3); n = 40; u = ((2 * torch.rand(n, F.P, generator=g) - 1) * 3 ** .5).double(); b = torch.rand(n, 5, generator=g).double()

# nails: the compiled part has them where the simulator's hand has its fingertips' backs
t, m = F.felt(F.worn(u, 1., torch.float64, True), 1); p = b * (F.KN - 1); i = p.floor().long().clamp(max=F.KN - 2); f = (p - i)[..., None]; r = torch.arange(n); A = (sum(t[r, k, i[:, k]] * (1 - f[:, k]) + t[r, k, i[:, k] + 1] * f[:, k] for k in range(5)) + m).numpy(); B = np.stack([F.reading(b[k], u[k], 1, soft=0., nail=True)[0] for k in range(n)])
ok('nails read as the simulator has them, uT', np.abs(A - B).max() < .02, np.abs(A - B).max().round(4)); d, off = 1e-4, []
for k in range(12): J = np.array([(F.reading(b[k], u[k] + d * e, 1, nail=True)[0] - F.reading(b[k], u[k] - d * e, 1, nail=True)[0]) / (2 * d) for e in torch.eye(F.P).double()]).T; off.append(np.abs(J - F.reading(b[k], u[k], 1, nail=True)[2]).max() / np.abs(J).max())
ok('and their slopes are right', max(off) < 2e-3, f'{max(off):.0e}')
w = F.worn(torch.zeros(1, F.P), 1., torch.float64, True); P_ = W.F.D.hand(torch.zeros(1, 5))[None].double(); at = F.magnets(P_, w)[0][0, 0, 1:]; pts = L.fingers_at(P_, w)[0][0, 0]; mid = (pts[:, 2] + pts[:, 3]) / 2; ok('8 mm behind the end bone, 4 mm past its middle', torch.allclose((at - mid).norm(dim=1), torch.tensor(80.).double().sqrt() / 1000, atol=1e-6) and bool((at[:, 2] < mid[:, 2]).all()))

# the room: what the puck feels, worked out from its gyro, is the simulator's field turned by the simulator's wrist
fld, rate = W.rooms(3, 5); D = F.worn(u[:3], 1., torch.float64)['D']; lib = F.fast(); err = []; slope = []
def felt(gyro, k, v): r, H = np.zeros(3), np.zeros((3, 6)); lib.room(F.ptr(gyro), k, F.ptr(v), F.ptr(r), F.ptr(H)); return r, H
for j in range(3):
    gyro, E = F.arr(rate[j] @ D[j].T), (fld[j] @ D[j].T).numpy(); best = None; v = np.zeros(6); v[:3] = E[0] / 35
    for _ in range(6): q = [felt(gyro, k, v) for k in range(500)]; H = np.concatenate([a[1] for a in q]); e = np.concatenate([E[k] - q[k][0] for k in range(500)]); v = v + np.linalg.lstsq(H, e, rcond=None)[0]
    err.append(np.abs(e).max()); q = felt(gyro, 499, v)[1]; J = np.array([(felt(gyro, 499, v + 1e-4 * x)[0] - felt(gyro, 499, v - 1e-4 * x)[0]) / 2e-4 for x in np.eye(6)]).T; slope.append(np.abs(J - q).max() / np.abs(J).max())
ok('Earth\'s field is followed through a turning wrist, to within the noise, uT', max(err) < .6, np.round(err, 2)); ok('and its slopes are right', max(slope) < 5e-3, f'{max(slope):.0e}')

# the sessions: the same person, movement and noise in all four cases, in new hands of the usual kinds
one = {(nail, earth): next(W.sessions(5, 1, 2, nail, earth, T=100, n=2)) for nail in (0, 1) for earth in (0, 1)}; a, c = one[0, 0], one[1, 0]; ok('same movement and same person however the magnets are worn', all(torch.equal(v[1], a[1]) and torch.equal(v[4], a[4]) for v in one.values()) and not torch.allclose(a[2], c[2]))
ok('Earth adds the same to both, and nothing is said of it but the gyro', torch.allclose(one[0, 1][2] - a[2], one[1, 1][2] - c[2]) and 20 < float((one[0, 1][2] - a[2]).norm(dim=1).mean()) < 100 and a[3] is None)
T0, M0 = F.N.setups(4, 9, 1., 1); T1, M1 = F.felt(F.worn(W.numbers(4, 9)), 1); ok('the people are the ladder\'s kind', float((T0 - T1).abs().max()) < .05 and float((M0 - M1).abs().max()) < .05)

# following with a field to find
k, h, z, gyro, u0, tables, _ = one[0, 1]; off_ = lambda x, w: np.abs((w[..., None] * x).sum(1) - h[24::25].numpy()).max(1); x, c, w, *_ = F.follow(z, 1, 1., 20, tables, gyro=gyro); ok('told the hand and not the field, it follows', off_(x, w)[1:].max() < .2, off_(x, w).round(2))
later = gyro.clone(); later[60:] += 30; y = z.clone(); y[60:] += 3; x2, _, w2, *_ = F.follow(y[:75], 1, 1., 20, tables, gyro=later[:75]); ok('later readings of either kind change nothing before them', np.array_equal(x[:2], x2[:2]) and np.array_equal(w[:2], w2[:2]))
print('all fine' if not bad else f'{len(bad)} bad: {bad}'); sys.exit(bool(bad))
