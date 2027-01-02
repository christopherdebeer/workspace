"""Checks on simcap-ladder-net.py: python3 devtools/simcap-ladder-net.test.py  (about a minute)"""
import importlib.util, os, sys, tempfile
import torch
torch.set_num_threads(1); sys.dont_write_bytecode = True; HERE = os.path.dirname(os.path.abspath(__file__)); s = importlib.util.spec_from_file_location('net', HERE + '/simcap-ladder-net.py'); N = importlib.util.module_from_spec(s); s.loader.exec_module(N); D = N.D; bad = []
def ok(name, good, *seen): print('ok  ' if good else 'BAD ', name, *seen); bad.extend([] if good else [name])
G = lambda k: torch.Generator().manual_seed(k)

a, b = N.moves(300, 500, (1, 2, 3), G(1)), D.moves(60, 500, (1, 2, 3), G(2)); f = lambda x: [round(float(v), 3) for v in (x[:, 250:, 1:4].mean(), x[:, 250:, 1:4].std(), (x[:, 25:, 1:4] - x[:, :-25, 1:4]).abs().mean(), ((x[:, 1:, 1:4] - x[:, :-1, 1:4]).abs() > 1e-4).float().mean())]
ok('movement: the same kind as the tracker met', all(abs(p - q) < .035 for p, q in zip(f(a), f(b))), f(a), f(b)); ok('from an open hand, the others held', bool((a[:, 0, 1:4] == 0).all()) and bool((a[..., [0, 4]] == .5).all()) and float((a[:, 1:] - a[:, :-1]).abs().max()) < .35)
tab, mid, _ = D.tables(); T, M = N.one(); z = N.readings(T, M, a[:20], G(3)); r = D.added(tab, mid, a[:20].flatten(0, 1), 1)[0].view(20, 500, 3); e = (z - r).abs(); ok('the known set-up reads as the tracker\'s, but for noise', float(e.median()) < .6 and float(e.quantile(.99)) < 12, round(float(e.median()), 2), round(float(e.quantile(.99)), 1))
S0, M0 = N.setups(3, 5, 0.); kept = D.L.RANGES['lift']; D.L.RANGES['lift'] = 0; T = D.tables()[0][0][None, :, ::10]; D.L.RANGES['lift'] = kept          # the ladder's own puck sits a random millimetre high
ok('no spread: one and the same set-up, the ladder\'s own, turned as the puck sits', float((S0[0] - S0[2]).abs().max()) < .01 and float((S0[0].norm(dim=-1) - T[0].norm(dim=-1)).abs().median()) < .5, round(float((S0[0].norm(dim=-1) - T[0].norm(dim=-1)).abs().max()), 1))
S1, M1 = N.setups(64, 6); Sq, Mq = N.setups(64, 6, .25); far = lambda X: float((X - S0[:1]).abs().median()); ok('a quarter of the spread is about a quarter as far', 3 < far(S1) / far(Sq) < 5.5, round(far(S1), 1), round(far(Sq), 1))
two, _ = N.setups(16, 6, 1., 2); near, _ = N.setups(16, 6); w = D.L.wearings(50, G(1), ranges=N.ranges(1.)); p, q = N.sites(w); d = (p - q).norm(dim=1) * 1000; ok('two sensors: the first as before, the second fixed to it', torch.allclose(two[..., :3], near) and two.shape[-1] == 6 and float((d - 24.52).abs().max()) < .1)
w = N.Net(told=138); x = N.session(4, 100, (0, 1, 2, 3, 4), G(4), (S1, M1), 'told'); o = w(x[0], *x[2]); z = x[0].clone(); z[:, 60:] += 50; ok('causal, and shapes', o[0].shape == (4, 20, 5) and torch.equal(w(z, *x[2])[0][:, :12], o[0][:, :12]) and not torch.equal(w(z, *x[2])[0][:, 12:], o[0][:, 12:]))
with tempfile.TemporaryDirectory() as t:
    torch.save((S1.repeat(10, 1, 1, 1), M1.repeat(10, 1)), t + '/s.pt'); l = [N.train(t, k, 2, 1, 36, *([] if k == 'known' else [t + '/s.pt']), hidden=48, batch=32, T=250) for k in ('known', 'unknown', 'told')]; ok('all three kinds learn something', all(v[-1]['val'] < v[0]['val'] - 1 for v in l), [(v[0]['val'], v[-1]['val']) for v in l]); r = N.score(f'{t}/known-2-seed1-step00036.pt', n=20, T=500); ok('scored', 'the_trackers_own' in r and len(r['by_second']) == 20)
print('all fine' if not bad else f'{len(bad)} bad: {bad}'); sys.exit(bool(bad))
