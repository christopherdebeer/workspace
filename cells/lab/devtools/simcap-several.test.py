"""python3 devtools/simcap-several.test.py: the tools of the one-answer-or-several check"""
import importlib.util, os, sys
import torch
HERE = os.path.dirname(os.path.abspath(__file__)); sys.dont_write_bytecode = True; s = importlib.util.spec_from_file_location('several', HERE + '/simcap-several.py'); V = importlib.util.module_from_spec(s); s.loader.exec_module(V); L, S = V.L, V.S; bad = []
def ok(n, c, *x): print('ok  ' if c else 'BAD ', n, *x, flush=True); bad.append(n) if not c else None
G = lambda k: torch.Generator().manual_seed(k)

w = L.wearings(8, G(1), ranges=L.HONEST); P = L.even_hands(8, 12, G(2)); T = L.reach(P[:, :1], w)
want = torch.rand(8, 12, 5, generator=G(3)); J = V.joined(P, want); ok('a hand is bent to the bends asked for', float((L.bends(J) - want).abs().max()) < .002, round(float((L.bends(J) - want).abs().max()), 5))
ok('one already there is left alone', float((V.joined(P, L.bends(P)) - P).abs().max()) < .2)
F = V.reads(T, w)[:, 0]; near = (T + 4 * torch.randn(8, 12, 19, generator=G(4))).clamp(V.LIM[:, 0], V.LIM[:, 1]); M, got = V.fit(near, F, w); e = (V.reads(M, w) - F[:, None]).abs().amax(-1); inside = e < 1
ok('hands near the true one are moved until they read as it does', float(inside.float().mean()) > .9, round(float(inside.float().mean()), 2)); ok('and hardly moved', float((M - near).abs()[inside].mean()) < 5, round(float((M - near).abs()[inside].mean()), 2))
M, got = V.fit(T, F, w); ok('the true hand stays as it is', bool(got.all()) and float((M - T).abs().max()) < .01)
b = torch.tensor([[0., 0, 0, 0, 0], [.1, 0, 0, 0, 0], [.3, 0, 0, 0, 0], [0, .9, 0, 0, 0], [0, 0, .25, 0, 0]]); ok('hands alike in every finger count once, those that do not fit not at all', V.apart(b, torch.arange(5), torch.tensor([1, 1, 1, 0, 1]).bool()) == [0, 2, 4])
r = [dict(model=True, moved=True, got=1., off=1., shuffled=9., several=[1, 1, 1], unmoved=[1, 1, 1]), dict(model=False, moved=False, got=.5, off=5., shuffled=20., several=[0, 1, 1], unmoved=[0, 0, 1])]; t = V.table(r)
ok('the table', (t['model'], t['several'], t['unmoved'], t['fits'], t['off']) == (50., [50., 100., 100.], [50., 50., 100.], 75., dict(right=1., wrong=5., shuffled=20.)), t)
print('all fine' if not bad else f'{len(bad)} bad: {bad}'); sys.exit(bool(bad))
