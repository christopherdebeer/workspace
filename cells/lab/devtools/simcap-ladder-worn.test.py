"""python3 devtools/simcap-ladder-worn.test.py"""
import importlib.util, os, sys
import torch
HERE = os.path.dirname(os.path.abspath(__file__)); sys.dont_write_bytecode = True; s = importlib.util.spec_from_file_location('worn', os.path.join(HERE, 'simcap-ladder-worn.py')); W = importlib.util.module_from_spec(s); s.loader.exec_module(W); L = W.L; torch.set_num_threads(1)
def ok(name, yes, *more): print('ok  ' if yes else 'FAIL', name, *more); ok.bad += not yes
ok.bad = 0; w = W.hand_world(); g = torch.Generator().manual_seed(3); P = W.A.hand(torch.rand(500, 5, generator=g)); none = torch.zeros(500, 5, 4); at = [tuple(w['centre'][0].tolist())]
ref = L.field(L.rings(P[None], w, w['slide'][:, None].expand(1, 500, 5))[2], w['centre'][:, None].expand(1, 500, 3))[0]; got = W.read(P, none, at, W.LAYOUTS['palm'], w)
ok('palm rings read as the simulator has them, uT', float((got - ref).abs().max()) < .05 * 1 + 1e-4 * float(ref.abs().max()), round(float((got - ref).abs().max()), 4))
tip = P.clone(); tip[:, [5, 9, 13, 17]] += 15; moved = {k: float((W.read(tip, none, at, W.LAYOUTS[k], w) - W.read(P, none, at, W.LAYOUTS[k], w)).norm(dim=-1).median()) for k in ('palm', 'back', 'nail')}
still = W.A.hand(torch.full((1, 5), 0.)); t2 = still.clone(); t2[:, [5, 9, 13, 17]] += 15; z = {k: float((W.read(t2, none[:1], at, W.LAYOUTS[k], w) - W.read(still, none[:1], at, W.LAYOUTS[k], w)).norm()) for k in ('palm', 'nail')}
ok('a bent fingertip moves a nail and no ring (thumb clear)', z['palm'] < 1e-3 and z['nail'] > 5, {k: round(v, 1) for k, v in z.items()}, 'with the thumb in play', {k: round(v, 1) for k, v in moved.items()})
r = W.look_up('nail', 20000, 40, {'all known': (0, 0), 'fit not known': (1, 0)}); ok('knowing the fit helps', r['all known']['two']['right'] >= r['fit not known']['two']['right'])
print('all fine' if not ok.bad else f'{ok.bad} FAILED'); sys.exit(ok.bad > 0)
