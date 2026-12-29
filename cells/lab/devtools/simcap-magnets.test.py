"""Checks for simcap-magnets.py (about half a minute): python3 -W ignore devtools/simcap-magnets.test.py"""
import importlib.util, os, sys, tempfile
import torch
HERE = os.path.dirname(os.path.abspath(__file__)); s = importlib.util.spec_from_file_location('magnets', HERE + '/simcap-magnets.py'); M = importlib.util.module_from_spec(s); s.loader.exec_module(M); L = M.L; bad = []
def ok(name, good, note=''): print('ok  ' if good else 'BAD ', name, note, flush=True); bad.append(name) if not good else None

g = torch.Generator().manual_seed(3); n = 6; P = torch.cat([k(2, M.T, g) for k in L.KINDS.values()]); w = L.wearings(n, g); w['wander'] = w['wander'] * 0; w['noise'] = w['noise'] * 0; w['stalls'] = w['stalls'] * 0; P = L.reach(P, w); start = torch.tensor([0., 0, 0, 9, 9, 9])
X, Y, v = L.render(P, w, torch.Generator().manual_seed(1), start); d = M.shares(P, w, torch.Generator().manual_seed(1), start); raw = torch.einsum('...kij,kj->...i', d['share'], M.SETS['as built']) + d['rest']
read = L.mv(d['fix'][:, None], L.COUNT * (raw / L.COUNT).round().clamp(-32768, 32767)); off = (read - X[..., :3]).abs().amax(-1)[v]; ok('the shares of five magnets as built add up to the simulator\'s reading', float(off.max()) < 1, f'worst {float(off.max()):.3f} uT, middle {float(off.median()):.3f}')
for name, m in (('and so do weaker ones', M.out(.3, .1, 1, .6, .9)), ('and magnets that point other ways', M.held(torch.randn(5, 3, generator=torch.Generator().manual_seed(8)), False))):
    L.MAGNETS = m; X2 = L.render(P, w, torch.Generator().manual_seed(1), start)[0]; L.MAGNETS = None; raw = torch.einsum('...kij,kj->...i', d['share'], m) + d['rest']; read = L.mv(d['fix'][:, None], L.COUNT * (raw / L.COUNT).round().clamp(-32768, 32767)); ok(name, float((read - X2[..., :3]).abs().amax(-1)[v].max()) < 1)
# a disc pointing along or across its finger, against the plain sum over its volume done the long way for one magnet
f64 = lambda x: x.double() if torch.is_tensor(x) else x; w1 = {q: f64(x) for q, x in M.S.pick(w, slice(0, 1)).items()}; p = P[:1, 300:301].double(); c, ax, lat = L.rings(p, w1, w1['slide'][:, None])[2]; tan = L.cross(ax, lat); turned, shift = M.S.nudged(p, w1); site = (L.mv(turned, (w1['site'] - w1['centre'])[:, None]) + w1['centre'][:, None] + shift)[0, 0]
turn = M.S.signal(p, w1)[1][0, 0]; w1['creep'] = w1['creep'] * 0; A = M.shares(p.expand(1, 2, 19), w1, g)['share'][0, 0]
for f, name in ((1, 'index'), (4, 'little')):
    o = [x[0, 0, f] for x in (lat, tan, ax)]; pts = c[0, 0, f] + L.nodes(torch.float64, 'cpu') @ torch.stack(o); r = site - pts; q = r.norm(dim=-1, keepdim=True); B = torch.stack([(.1 * L.MOMENT * (3 * r * (r @ m)[:, None] / q ** 5 - m / q ** 3)).mean(0) for m in o], -1); ok(f'the {name} finger\'s disc, pointing each way, against the plain sum', float((turn @ B - A[f]).abs().max() / A[f].abs().max()) < 1e-6)
m = M.held(torch.tensor([[3., 4, 0]] * 5), False); ok('no magnet is ever more than a whole disc', torch.allclose(m.norm(dim=-1), torch.ones(5)) and torch.equal(M.held(m * .5, False), m * .5)); ok('strength only means out of the finger', float(M.held(torch.ones(5, 3), True)[:, :2].abs().max()) == 0)
P, still = M.gestures(4, g); ok('gestures are held most of the time, and are hands', .5 < float(still.float().mean()) < .95 and float(P.abs().max()) < 130)
with tempfile.TemporaryDirectory() as t:
    M.make(t + '/a', 5, 30); M.make(t + '/b', 5, 30); M.make(t + '/c', 6, 12, 'gestures'); a, b = M.Library(t + '/a'), M.Library(t + '/b'); ok('a seed gives the same library again', all(torch.equal(a.d[0][q], b.d[0][q]) for q in M.PARTS))
    p, y, v = a.draw(8, torch.Generator().manual_seed(1)); x = M.inputs(p, M.SETS['as built'], g, True); ok('every fourth reading, ten numbers and the fifteen it is told', x.shape == (8, 188 - (p[0].shape[1] == 187), 25) and bool(x.isfinite().all()))
    q = M.any_set(4000, g); n = q.norm(dim=-1); ok('random magnets are never more than a whole disc, a tenth of the sets as built', float(n.max()) <= 1.0001 and float(n.min()) > .049 and .07 < float((q == M.SETS['as built']).all((1, 2)).float().mean()) < .13)
    late = next(iter(a.all(30)))[3]; ok('only what comes after 11 seconds is scored in a test', float(late[:, :69].sum()) == 0 and float(late[:, 69:].sum()) > 0)
    h = M.silent(p, torch.arange(8) < 4); ok('half of them without the motion sensor, everything else the same', float(h[2][:4].abs().max()) == 0 and torch.equal(h[2][4:], p[2][4:]) and torch.equal(h[0], p[0]) and float(M.silent(p)[2].abs().max()) == 0)
    M.learn(t + '/m.pt', t + '/a', t + '/b', 1, 'any', 20, B=4); q = torch.load(t + '/m.pt', weights_only=False); ok('a model keeps its curves and can go on', q['step'] == 20 and len(q['log']) == 20 and 'opt' in q and q['told'])
    M.learn(t + '/n.pt', t + '/a', t + '/b', 1, 'as built', 20, t + '/m.pt', B=4); ok('one goes on from it with one set', torch.load(t + '/n.pt', weights_only=False)['told'])
    r, again = (M.search(t + '/m.pt', t + '/a', t + '/b', 1, 'random-free', 12, B=4) for _ in range(2)); m = torch.tensor(r['magnets']); ok('the magnets slide, stay in their cups, and end in the same place twice', float((m - torch.tensor(r['first'])).abs().max()) > .02 and float(m.norm(dim=-1).max()) <= 1.001 and again == r)
print('all fine' if not bad else f'{len(bad)} bad: {bad}'); sys.exit(bool(bad))
