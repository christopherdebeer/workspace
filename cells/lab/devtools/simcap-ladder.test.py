"""Checks on simcap-ladder.py: python3 devtools/simcap-ladder.test.py  (about half a minute)"""
import importlib.util, os, sys
import torch
torch.set_num_threads(1); sys.dont_write_bytecode = True; HERE = os.path.dirname(os.path.abspath(__file__)); s = importlib.util.spec_from_file_location('ladder', HERE + '/simcap-ladder.py'); D = importlib.util.module_from_spec(s); s.loader.exec_module(D); bad = []; L = D.L
def ok(name, good, *seen): print('ok  ' if good else 'BAD ', name, *seen); bad.extend([] if good else [name])
g = torch.Generator().manual_seed(1)

b = torch.rand(50, 5, generator=g); ok('a hand of these bends has these bends', float((L.bends(D.hand(b)) - b).abs().max()) < .01, round(float((L.bends(D.hand(b)) - b).abs().max()), 4))
tab, mid, off = D.tables(); r, J = D.added(tab, mid, b * .9 + .05, 2, True); e = 1e-3; J2 = torch.stack([(D.added(tab, mid, b * .9 + .05 + e * torch.eye(5)[k], 2) - D.added(tab, mid, b * .9 + .05 - e * torch.eye(5)[k], 2)).permute(1, 0, 2).flatten(1) / (2 * e) for k in range(5)], 2); ok('its slopes are the slopes', float(((J - J2).abs() / (J.abs() + 20)).median()) < .02)
ok('the fingers add up, but for hands where the thumb gives way', off[0] < 10, off)
V = torch.randn(20, 3, 3, generator=g).double(); V = V @ V.transpose(1, 2) + torch.eye(3).double(); i, d = D.solve3(V); ok('three by three', float((i - torch.linalg.inv(V)).abs().max()) < 1e-8 and float((d - torch.logdet(V)).abs().max()) < 1e-8)
m = D.moves(4, 500, (1, 2), g); ok('movement: the free ones only, from an open hand, in the bends there are', bool((m[..., [0, 3, 4]] == .5).all()) and bool((m[:, 0, 1:3] == 0).all()) and 0 <= float(m.min()) and float(m.max()) <= 1 and float(m[..., 1:3].std()) > .2)
q = torch.tensor([[.1, .1, .1, .1, .1]] * 7 + [[.9, .9, .9, .9, .9]] * 3); sure, hit = D.best(q, torch.full((5,), .15)); ok('the answer is where most of them are', round(sure, 2) == .7 and bool(hit.all()))
x = D.still(25, .3, 60000, 200)['rungs']; w = {v['free']: [v[f'sensors_{k}']['whole_hand'] for k in (1, 2)] for v in x}; ok('one and two fingers are certain with one sensor, five are not, and are with two', w[1][0] == 100 and w[2][0] >= 96 and w[5][0] < 75 and w[5][1] >= 90, w)
ok('and it knows how sure it is', abs(x[4]['sensors_1']['it_expects'] - w[5][0]) < 25)
os.environ['RUNGS'] = '1'; t = D.moving(3, .5, 14, 60, 'open', (1,))['rungs'][0]['sensors_1']; ok('one finger can be followed', t['whole_hand'] >= 90, t['by_second'])
print('all fine' if not bad else f'{len(bad)} bad: {bad}'); sys.exit(bool(bad))
