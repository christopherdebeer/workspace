"""Checks on simcap-ladder-ceiling.py: python3 devtools/simcap-ladder-ceiling.test.py  (about half a minute)"""
import importlib.util, os, sys, tempfile
import torch
torch.set_num_threads(1); sys.dont_write_bytecode = True; HERE = os.path.dirname(os.path.abspath(__file__)); bad = []
def load(f): s = importlib.util.spec_from_file_location(f.replace('-', '_'), f'{HERE}/{f}.py'); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m
C, N = load('simcap-ladder-ceiling'), load('simcap-ladder-net')
def ok(name, good, *seen): print('ok  ' if good else 'BAD ', name, *seen); bad.extend([] if good else [name])
T, M = N.setups(3, 5, 1., 2); b = torch.rand(40, 5); t, m = C.table(T[1], M[1]); a = C.D.added(t, m, b, 2).permute(1, 0, 2).flatten(1); g = torch.Generator().manual_seed(1); z = N.readings(T[1:2], M[1:2], b[:, None], g)[:, 0]; ok('the table reads as the network\'s readings do, but for noise', float((a - z).abs().max()) < 2.5, round(float((a - z).abs().max()), 2))
with tempfile.TemporaryDirectory() as d:
    torch.save((T[:2], M[:2]), d + '/s.pt'); seen = []; was = C.D.moving
    def watch(*a): r = was(*a); seen.append([v['free'] for v in r['rungs']]); return r
    C.D.moving = watch; r = C.moving(d + '/s.pt', 2, 60); ok('followed: five fingers and nothing else, a set-up a session', seen == [[5], [5]] and len(r['by_session']) == 2, seen); ok('still', 0 <= C.still(d + '/s.pt', 2)['whole_hand'] <= 100)
print('all fine' if not bad else f'{len(bad)} bad: {bad}'); sys.exit(bool(bad))
