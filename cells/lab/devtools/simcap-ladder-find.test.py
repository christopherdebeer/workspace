"""Checks on simcap-ladder-find.py and its compiled part: python3 devtools/simcap-ladder-find.test.py  (under a minute)"""
import importlib.util, json, os, subprocess, sys, tempfile
import numpy as np, torch
torch.set_num_threads(1); sys.dont_write_bytecode = True; HERE = os.path.dirname(os.path.abspath(__file__)); bad = []
s = importlib.util.spec_from_file_location('find', f'{HERE}/simcap-ladder-find.py'); F = importlib.util.module_from_spec(s); s.loader.exec_module(F)
def ok(name, good, *seen): print('ok  ' if good else 'BAD ', name, *seen, flush=True); bad.extend([] if good else [name])
g = torch.Generator().manual_seed(3); n = 60; u = ((2 * torch.rand(n, F.P, generator=g) - 1) * 3 ** .5).double(); b = torch.rand(n, 5, generator=g).double(); q = lambda v, at: float(np.quantile(np.abs(v), at))

# the magnet model in C++ is the simulator's, for the second sensor too unless a ring almost touches it (there the disc is not a point with corrections)
t, m = F.felt(F.worn(u, 1., torch.float64), 2); p = b * (F.KN - 1); i = p.floor().long().clamp(max=F.KN - 2); f = (p - i)[..., None]; r = torch.arange(n); A = (sum(t[r, k, i[:, k]] * (1 - f[:, k]) + t[r, k, i[:, k] + 1] * f[:, k] for k in range(5)) + m).numpy(); R = [F.reading(b[k], u[k], 2, soft=0.) for k in range(n)]; B = np.stack([v[0] for v in R])
ok('reads as the simulator does, uT', q(A[:, :3] - B[:, :3], 1) < .02 and q(A[:, 3:] - B[:, 3:], .9) < .05, round(q(A[:, :3] - B[:, :3], 1), 4), round(q(A[:, 3:] - B[:, 3:], .9), 4))
Q = [F.reading(b[k], u[k], 1) for k in range(n)]; d = 1e-4; off = []
for k in range(20): J = np.array([(F.reading(b[k], u[k] + d * e, 1)[0] - F.reading(b[k], u[k] - d * e, 1)[0]) / (2 * d) for e in torch.eye(F.P).double()]).T; off.append(np.abs(J - Q[k][2]).max() / np.abs(J).max())
ok('its slopes are right, the thumb sliding smoothly over what it rests on', np.quantile(off, .9) < 2e-3, 'most', f'{np.quantile(off, .9):.0e}', 'worst', f'{max(off):.0e}')
far = np.concatenate([np.abs(Q[k][0] - B[k, :3]) / np.maximum(Q[k][3], .05) for k in range(n)]); ok('where the simulator stops the thumb is within what it allows for, in spreads', np.quantile(far, .97) < 2.5, np.quantile(far, [.5, .9, .97]).round(1))
def numbers(n, seed):
    """the 55 numbers of simcap-ladder-net.py's first n set-ups: the same draws in the same order as simcap_live.py's wearings"""
    g = torch.Generator().manual_seed(seed); r3 = 3 ** .5; r = lambda *s: torch.rand(n, *s, generator=g); u = lambda *s: (2 * r(*s) - 1) * r3; hand = [u(), u(), u(), u()]; digit, bone, fan = u(5, 1)[..., 0], u(5, 3), u(5); ring = [u(5) for _ in range(4)]; u(5); spin, far, way = u(), r().sqrt() * 2, 2 * np.pi * r(); place = [u(), u()]
    return torch.stack(hand + [*digit.T, *bone.flatten(1).T, *fan.T] + [v for k in ring for v in k.T] + [spin, far * way.cos(), far * way.sin()] + place + [(r() - .5) * 12 ** .5], 1)
T0, M0 = F.N.setups(8, 5, 1., 1); T1, M1 = F.felt(F.worn(numbers(8, 5)), 1); gap = torch.maximum((T0 - T1).abs().amax((1, 2, 3)), (M0 - M1).abs().amax(1)); ok('it can describe every set-up of the ladder\'s, uT', float(gap.max()) < .05, gap.numpy().round(2))

# the session is the other scripts': same movement for the same seed, and it starts open
h, z, _ = F.session(t[0].float(), m[0].float(), 2, 900, T=100); ok('the same session as the other scripts\'', torch.equal(h, F.D.moves(1, 100, (0, 1, 2, 3, 4), torch.Generator().manual_seed(900))[0]) and float(h[0].abs().max()) == 0 and z.shape == (100, 6))

# following: told the set-up; not told, two sensors; and it uses only readings that have come
def off_(x, w, h, e): return np.abs((w[..., None] * x).sum(1) - h[e - 1::e].numpy()).max(1)
x, c, w, s, e = F.follow(z, 2, 1., 20, (t[0], m[0]), every=25); a = off_(x, w, h, 25); ok('told the set-up, it follows', a.max() < .2, a.round(2))
x, c, w, s, e = F.follow(z[:75], 2, 1., 30, None, every=25); a = off_(x, w, h[:75], 25); ok('not told, it follows too', a.max() < .25, a.round(2)); ok('weights add up, and it says how unsure it is', np.allclose(w.sum(1), 1) and (np.linalg.eigvalsh((c[0, 0] + c[0, 0].T) / 2) > -1e-9).all())
y = z[:75].clone(); y[50:] += 100; x2, _, w2, *_ = F.follow(y, 2, 1., 30, None, every=25); ok('later readings change nothing before them', np.array_equal(x[:2], x2[:2]) and np.array_equal(w[:2], w2[:2]))

# the script itself
with tempfile.TemporaryDirectory() as d:
    torch.save((t[:1].float(), m[:1].float()), d + '/s.pt'); code = open(f'{HERE}/simcap-ladder-find.py').read(); subprocess.run([sys.executable, f'{HERE}/simcap-ladder-find.py', d + '/o.json', d + '/s.pt', '2', '1', '0', '1', '10', '500', 'told'], check=True, capture_output=True); o = json.load(open(d + '/o.json')); ok('writes what it found', o['told'] and o['sensors'] == 2 and len(o['sessions'][0]['right']) == 20)
print('all fine' if not bad else f'{len(bad)} bad: {bad}'); sys.exit(bool(bad))
