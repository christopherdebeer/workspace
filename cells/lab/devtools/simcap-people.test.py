"""Checks on simcap-people.py: python3 devtools/simcap-people.test.py  (a few seconds, no model needed)"""
import importlib.util, json, os, sys, tempfile
import numpy as np, torch
torch.set_num_threads(1); sys.dont_write_bytecode = True; HERE = os.path.dirname(os.path.abspath(__file__)); s = importlib.util.spec_from_file_location('people', HERE + '/simcap-people.py'); P = importlib.util.module_from_spec(s); s.loader.exec_module(P); bad = []
def ok(name, good, *seen): print('ok  ' if good else 'BAD ', name, *seen); bad.extend([] if good else [name])

y = torch.tensor([[0., 0, 0, 0, 0]] * 3 + [[1., 1, 1, 1, 1]]); ok('one fixed hand: the best of those offered', P.fixed(y, torch.tensor([[1., 1, 1, 1, 1], [.1, 0, 0, 0, 0]])) == 75 and P.fixed(y, torch.tensor([[.3, 0, 0, 0, 0]])) == 0)
ok('one person who gains nothing widens it', P.drawn([[5., 5, 5, 5]])['between'] == [5, 5] and P.drawn([[5., 5, 5, -5]])['between'][0] <= 0, P.drawn([[5., 5, 5, -5]])); N, T = 12, 400; g = torch.Generator().manual_seed(1)
class Knows(torch.nn.Module):                                                                     # reads the bends straight off the first five inputs, with the thumb .3 out
    def __init__(self): super().__init__(); self.inp = torch.nn.Sequential(torch.nn.Linear(10, 4))
    def forward(self, x): return (x[..., :5] + torch.tensor([.3, 0, 0, 0, 0]), None)
with tempfile.TemporaryDirectory() as d:
    for t in P.NAMES:
        b = torch.rand(N, T, 5, generator=g); m = torch.ones(N, T, dtype=torch.bool); m[0] = False; torch.save(dict(ok=m, bends=b, X=dict(honest=torch.cat([b, torch.zeros(N, T, 5)], -1))), f'{d}/{t}.pt')
    real = P.load; H = real('simcap-honest'); H.model = lambda path: Knows(); P.load = lambda f: H if f == 'simcap-honest' else real(f); r = P.read('none', d)
    ok('thumb out: no five, all four', sum(r['daily']['five']) == 0 and r['daily']['four'] == r['daily']['scored'], r['daily']['error'])
    ok('an unscored half-minute does not count', r['daily']['scored'][0] == 0 and r['daily']['scored'][1] == T - H.LATE)
    ok('it follows every finger', min(r['new']['follows']) > .99); ok("another's readings do not help", r['new']['given_anothers'] < 5, r['new']['given_anothers'])
    json.dump({'judge-daily': [2, 4], 'judge-new': [22, 25, 71]}, open(f'{d}/who.json', 'w')); [np.zeros((1, 1500, 19), '<f4').tofile(f'{d}/set-{t}.f32') for t in ('daily', 'new')]
    out = P.table(d, d, [r, r], [r, r]); ok('by person, in the order the tests were drawn', list(out['daily']['by_person']['five']) == ['2', '4'] and list(out['new']['by_person']['five']) == ['22', '25', '71']); ok('before and after the same model: the same numbers', all(v['before'] == v['after'] for t, v in out.items() if t in P.NAMES))
m = lambda *v: {'new': dict(five=[x for x in v for _ in (0, 1)], four=[60] * 2 * len(v), scored=[100] * 2 * len(v))}; who = [1, 2, 3, 4]; q = P.prove(who, [m(20, 20, 20, 20)] * 2, [m(26, 26, 26, 14)] * 2), P.prove(who, [m(20, 20, 20, 20)] * 2, [m(30, 30, 18, 18)] * 2), P.prove(who, [m(20, 20, 20, 20)] * 2, [m(22, 22, 22, 22)] * 2); ok('the proving rule: enough points, and enough people', [v['passes'] for v in q] == [True, False, False] and q[0]['five']['better'] == 3, q[0]['five']['by_person'])
print('all fine' if not bad else f'{len(bad)} bad: {bad}'); sys.exit(bool(bad))
