"""python3 devtools/simcap-likeness.test.py: the lifelike movements, their dials, and the two ways of comparing"""
import importlib.util, json, math, os, sys, tempfile
import numpy as np, torch
HERE = os.path.dirname(os.path.abspath(__file__)); sys.dont_write_bytecode = True; s = importlib.util.spec_from_file_location('likeness', HERE + '/simcap-likeness.py'); K = importlib.util.module_from_spec(s); s.loader.exec_module(K); L, F, G = K.L, K.F, K.G; bad = []; torch.set_num_threads(1)
def ok(n, c, *x): print('ok  ' if c else 'BAD ', n, *x, flush=True); bad.append(n) if not c else None

P = F.lifelike(120, 1550, G(1)); lim = torch.tensor([(0., 57), (0, 90), (0, 80)] + [(-10., 90), (0, 110), (0, 80), (-15, 15)] * 4)
ok('every joint stays in its range', bool((P >= lim[:, 0] - 1e-3).all() and (P <= lim[:, 1] + 1e-3).all() and P.isfinite().all())); ok('a seed gives the same movements', torch.equal(P, F.lifelike(120, 1550, G(1))) and not torch.equal(P, F.lifelike(120, 1550, G(2))))
ok('the first second is an open hand', torch.equal(P[:, :25], torch.tensor(L.OPEN, dtype=torch.float32).expand(120, 25, 19)))
v = (L.bends(P)[:, 1:] - L.bends(P)[:, :-1]).abs() * 25; ok('no finger jumps', float(v.max()) < 16, round(float(v.max()), 1))
b = L.bends(F.lifelike(60, 1500, G(3), dict(step0=(0, 0, 0), step=(0, 0, 0), own=(0, 0, 0), alone=0, gain=0, lag=0, wander=0, home=.5, reach=.1, tilt=0, share0=0, share=0, shareown=0, sharebend=0)))[:, 60:, 1:]; ok('with nothing between them, four fingers move as one', float((b.amax(-1) - b.amin(-1)).max()) < .01)
one = lambda **q: L.bends(F.lifelike(200, 1500, G(4), q))[:, 60:]; still = lambda x: float(((x[:, 2:, 1:] - x[:, :-2, 1:]).abs().amax(-1) < .01).float().mean())
ok('holding more keeps the hand stiller', still(one(stay=(.9, .9), long=(3, 6), wander=0)) > still(one(stay=(.1, .1), wander=0)) + .3); c = lambda x: float(torch.corrcoef((x[:, 10:] - x[:, :-10]).flatten(0, 1).T)[2, 3]); ok('a stiffer chain ties middle and ring together', c(one(step=(.05, .02, .02), own=(.05, .01, .01), alone=0, gain=.02)) > .97 > c(one(own=(.1, .2, .1))) + .05)

u = K.row(F.DIALS); D = K.dials(u); same = lambda a, b: all(abs(x - y) < .0011 for x, y in zip(np.atleast_1d(a), np.atleast_1d(b))); ok('dials to a row and back', all(same(D[k], F.DIALS[k]) for k in F.DIALS), len(u)); E = K.dials(u + np.random.default_rng(0).standard_normal(len(u))); ok('any row is a possible hand', bool(F.lifelike(20, 500, G(5), E).isfinite().all()) and E['home'][0] <= E['home'][1] <= 1 and E['laid'] == F.DIALS['laid'])
x = K.clips(P[:, 50:]); ok('clips', x.shape == (120 * 14, 200, 9)); b = L.bends(P[:, 50:]); ok('a clip holds the bends', float(((x[0, :, :4] + x[0, :, 4:8]) / 2 - b[0, :200, 1:]).abs().max()) < 1e-4)
m = K.measures(x); mu, sd = m.mean(0), m.std(0) + 1e-3; z = lambda D, k: (K.measures(K.clips(K.ours(D, 100, k), 200)) - mu) / sd; a = K.distance(z(None or F.DIALS, 6), z(F.DIALS, 7)); d = K.distance(z(F.DIALS, 6), z('today', 7)); ok('two draws of the same rules are near, others far', a < .1 < 1 < d, round(a, 3), round(d, 2)); ok('and nothing is nearer than itself', abs(K.distance(z(F.DIALS, 6), z(F.DIALS, 6))) < 1e-3)

with tempfile.TemporaryDirectory() as t:
    mk = lambda D, n, k, f: K.ours(D, n, k).numpy().astype('<f4').tofile(f'{t}/{f}'); mk('today', 12, 1, 'a.f32'); mk('today', 12, 2, 'b.f32'); json.dump(dict(sessions=[dict(subject=i // 2) for i in range(12)]), open(t + '/a.json', 'w')); json.dump(dict(people=[i // 3 + 20 for i in range(12)]), open(t + '/b.json', 'w'))
    K.halves(t + '/h', t + '/a.f32', t + '/a.json', t + '/b.f32', t + '/b.json'); w = json.load(open(t + '/h/who.json')); ok('halves: every second person, nobody in both', w == {'set-daily': [0, 0, 2, 2, 4, 4], 'judge-daily': [1, 1, 3, 3, 5, 5], 'set-new': [20] * 3 + [22] * 3, 'judge-new': [21] * 3 + [23] * 3} and torch.equal(K.paths(t + '/h/judge-daily.f32'), K.paths(t + '/a.f32')[[2, 3, 6, 7, 10, 11]]))
    r = K.told([K.ours('today', 40, 11)], [K.ours(F.DIALS, 40, 12)], [K.ours('today', 40, 13)], [K.ours(F.DIALS, 40, 14)], 0, 80); q = K.told([K.ours('today', 40, 11)], [K.ours('today', 40, 12)], [K.ours('today', 40, 13)], [K.ours('today', 40, 14)], 0, 80); ok('the network tells two kinds of movement apart, and not one kind from itself', r['right'] > 80 and abs(q['right'] - 50) < 8, r['right'], q['right'])
print('all fine' if not bad else f'{len(bad)} bad: {bad}'); sys.exit(bool(bad))
