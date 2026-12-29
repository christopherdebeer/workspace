"""Checks of simcap_signal.py, simcap-collisions.py and simcap-tell.py: python3 -W ignore devtools/simcap-collisions.test.py (about half a minute)"""
import importlib.util, os, sys, tempfile
import numpy as np, torch
HERE = os.path.dirname(os.path.abspath(__file__)); sys.dont_write_bytecode = True; sys.path.insert(0, HERE); import simcap_live as L, simcap_signal as S; torch.set_num_threads(2)
def load(n): s = importlib.util.spec_from_file_location(n, f'{HERE}/simcap-{n}.py'); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m
C, M = load('collisions'), load('tell'); done = []
def ok(name, good, words=''): print('ok  ' if good else 'FAIL', name, words); done.append(bool(good))

g = torch.Generator().manual_seed(7); w = S.quiet(L.wearings(6, g)); P = L.reach(L.movements(6, 300, g), w); X, _, V = L.render(P, w, g); s, _ = S.signal(P, w); steel = torch.tensor(L.STEEL)
on = V & (s.abs() < S.RAIL * .98).all(-1); far = (torch.linalg.solve(w['fix'][:, None], X[..., :3, None])[..., 0] - s).abs().amax(-1)[on]; ok('the noise-free reading is the simulator\'s', far.median() < .1 and far.quantile(.99) < .2, f'median {far.median():.3f} uT off')

with tempfile.TemporaryDirectory() as d:
    twins, T, t, w = C.still(f'{d}/a.npz', 'rules', 3, 27, 25000); keep = ~torch.isnan(twins[..., 0]); i = keep.nonzero()[:, 0]; ok('look-alikes read the same', (C.reads(twins[keep], w) - t[i]).abs().max() < C.CLOSE + .02 and keep.sum() > 500, f'{int(keep.sum())} of them')
    ok('and are hands that can be made', ((twins[keep] >= C.LIM[:, 0] - 1e-3) & (twins[keep] <= C.LIM[:, 1] + 1e-3)).all() and (L.reach(twins[keep][None], w)[0] - twins[keep]).abs().max() < .51)
    ok('nearly every hand collides', ((L.bends(twins) - L.bends(T)[:, None]).abs().amax(-1) > .2).any(1).float().mean() > .85)

M.free_thumb(); P, w, g = M.sessions(3, 1, .6); X, Y, V = L.render(P, w, g); i = 1; y, off = M.seen(X, V, w, i); mins = torch.arange(750, dtype=M.F64) / L.HZ / 60; z = M.spreads(w, i)
ok('a wearing put into spreads and back is the same wearing', all((M.worn(z)[k][0] - w[k][i].double()).abs().max() < 1e-3 * max(1, float(w[k][i].abs().max())) for k in ('clock', 'tilt', 'slide', 'radius', 'palm', 'fingers')))
k = slice(None, None, 3); d = dict(seed=1, session=i, p=P[i].double()[k], z=z, y=y[k], off=off[k]); left = (M.whole(d, n=3) - y[k]).abs()[~off[k]]; ok('the true hand and wearing explain the readings', left.median() < 3, f'median {left.median():.2f} uT left over')
Q = torch.tensor(L.OPEN, dtype=M.F64) + 20 * torch.rand(40, 19, generator=g, dtype=M.F64); v, W, J = M.pushed(Q, z, True); n = M.NAMES.index('nudge'); h = torch.zeros_like(z); h[n] = 1e-3; E = torch.eye(19, dtype=M.F64) * 1e-3
num = torch.stack([(M.pushed(Q + e, z) - M.pushed(Q - e, z)) / 2e-3 for e in E], -1); ok('how the fingers turn the puck: its slopes', (num - J).abs().max() < 1e-8 and ((M.pushed(Q, z + h) - M.pushed(Q, z - h)) / 2e-3 - W[:, :, n]).abs().max() < 1e-8)
turn = S.nudged(Q[None], dict(nudge=1 + z[n:n + 1] * M.SD[n]))[0][0]; back = torch.rad2deg((torch.stack([turn[:, 2, 1] - turn[:, 1, 2], turn[:, 0, 2] - turn[:, 2, 0], turn[:, 1, 0] - turn[:, 0, 1]], -1)) / 2); ok('and it is the simulator\'s, near enough', (back - v).abs().max() < .02 * v.abs().max() + .05, f'{float((back - v).abs().max()):.3f} of {float(v.abs().max()):.1f} degrees off')
print('all fine' if all(done) else 'SOMETHING FAILED'); sys.exit(not all(done))
