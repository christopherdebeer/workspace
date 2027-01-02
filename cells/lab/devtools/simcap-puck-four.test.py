"""python3 devtools/simcap-puck-four.test.py          about a minute, no recordings"""
import importlib.util, math, os, numpy as np, torch
HERE = os.path.dirname(os.path.abspath(__file__)); s = importlib.util.spec_from_file_location('four', f'{HERE}/simcap-puck-four.py'); Q = importlib.util.module_from_spec(s); s.loader.exec_module(Q); torch.set_num_threads(1)
bad = []
def ok(what, yes, *more): print('ok ' if yes else 'BAD', what, *more, flush=True); bad.extend([] if yes else [what])
d = math.dist; f = Q.LAYOUTS['four']
ok('four sit on the original board, a quarter turn apart', all(abs(d(p, Q.MID) - 12.25) < .05 for p in f) and all(abs(d(a, b) - 17.32) < .05 for a in f[:2] for b in f[2:]) and abs(d(f[0], f[1]) - 24.5) < .05)
ok('the wide square is twice the size, round the same middle', all(abs(d(p, Q.MID) - 24.5) < .05 for p in Q.LAYOUTS['wide']))
w = Q.F.worn(Q.W.numbers(24, 8200), 1., torch.float32); w['nail'] = False; w = {a: v[3:4] if torch.is_tensor(v) and v.dim() and len(v) == 24 else v for a, v in w.items()}
small = Q.SIZE; Q.SIZE = (41, 41, 9); Q.STEP = [(b - a) / (Q.SIZE[j % 3] - 1) for j, (a, b) in enumerate(zip(Q.LOW, Q.HIGH))]                # coarser tables, for the time it takes
tab = Q.only(Q.tables(w, Q.LAYOUTS['two'], 'half'), slice(None)); P = Q.D.hand(torch.rand(60, 5, generator=torch.Generator().manual_seed(1))); H = Q.U.HALF[0].expand(60, -1).clone(); H[:, :3] = P[:, :3]; rings = lambda P: Q.L.rings(P[None], w, w['slide'][:, None].expand(1, 60, 5))[2]
both = [torch.cat([a[:, :, :1], b[:, :, 1:]], 2) for a, b in zip(rings(H), rings(P))]; a = Q.L.mv(w['D'][:, None], Q.L.field(both, w['centre'][:, None].expand(1, 60, 3)))[0].numpy(); off = np.abs(a - Q.read(tab, P[:, Q.JOINTS].double().numpy())[:, :3]).max(1)
ok('the tables give what the magnets give, worked out straight', np.median(off) < 1.5, 'typically', round(float(np.median(off)), 2), 'uT off, of', round(float(np.abs(a).max())), '(the real tables are finer: .15)')
real = Q.only(Q.tables(w, Q.LAYOUTS['two'], 'real'), slice(None)); n = 1500; g = torch.Generator().manual_seed(6); x = torch.cat([Q.D.hand(torch.rand(n // 2, 5, generator=g))[:, Q.JOINTS], torch.tensor(Q.LOW) + torch.rand(n // 2, 15, generator=g) * (torch.tensor(Q.HIGH) - torch.tensor(Q.LOW))]); a = Q.L.mv(w['D'][:, None], Q.L.field([v for v in Q.L.rings(Q.hand(x)[None], w, w['slide'][:, None].expand(1, n, 5))[2]], w['centre'][:, None].expand(1, n, 3)))[0].numpy()
x = x.double().numpy(); b, push, slopes = Q.read(real, x, True); off = np.abs(a - b[:, :3]).max(1)
ok('a thumb the fingers stop reads as our own hand does', np.median(off) < 1.5 and .3 < (push > 0).mean() < .9, 'typically', round(float(np.median(off)), 2), 'uT off; stopped', round(float((push > 0).mean()), 2), 'of the time')
worst = []
for j in range(15): e = np.zeros(15); e[j] = .02; by = (Q.read(real, x + e) - Q.read(real, x - e)) / .04; worst.append(np.median(np.abs(by - slopes[:, j]).max(1)) / np.median(np.abs(by).max(1)))
ok('and it knows what each joint changes', max(worst) < .15, 'off by at most', round(float(max(worst)), 3), 'of it')
like = Q.plausible('made'); g = np.random.default_rng(2); u = g.standard_normal((20000, 15)) @ like[2].T; y = np.stack([np.interp(u[:, j], Q.Z, like[0][j]) for j in range(15)], 1); pile = []
for k in range(200): z = 700000 + k; pile.append(Q.U.joints('made', k, z, Q.M.move('made', k, z))[20::24])
x = torch.cat(pile)[:, Q.JOINTS].double().numpy(); tie = lambda v: np.corrcoef(v.T)[np.triu_indices(15, 1)]
ok('plausible hands are as the made-up ones are', np.abs(np.median(y, 0) - np.median(x, 0)).max() < 4 and np.abs(y.std(0) / x.std(0) - 1).max() < .15 and np.abs(tie(y) - tie(x)).max() < .2, 'joints tied together to within', round(float(np.abs(tie(y) - tie(x)).max()), 2))
z, sure, past = Q.noisy(np.array([[10., 20, 30, 6000, 1, 1]]), (1., 0.), True, 3); ok('a chip past its range says nothing, the other still does', past == .5 and np.allclose(sure[0][:3, :3], np.eye(3)) and not sure[0][3:].any() and not sure[0][:, 3:].any())
# against the plain way, with the thumb stopped by the fingers, where that can be done: a million hands, each counting as much as it fits. One sensor, 30 uT, joints together
flat = Q.plausible('tied'); t1 = Q.only(real, [0, 1, 2]); b = np.random.default_rng(4).random((1000000, 5)); lib = Q.read(t1, Q.D.hand(torch.as_tensor(b).float())[:, Q.JOINTS].double().numpy()); far = []
for j in range(4):
    true = np.random.default_rng(50 + j).random((1, 5)); z = Q.read(t1, Q.D.hand(torch.as_tensor(true).float())[:, Q.JOINTS].double().numpy())[0]; c = np.exp(-((lib - z) ** 2).sum(1) / 2 / 900); c /= c.sum(); y, miss, share = Q.could_be(t1, z, np.eye(3) / 900, flat, 7 + j, show=4000); v = Q.L.bends(Q.hand(y)).double().numpy(); near = lambda x: (np.abs(x - true) < .2); far += [np.abs(v.mean(0) - c @ b).max(), np.abs(v.std(0) - np.sqrt(c @ (b - c @ b) ** 2)).max(), abs(near(v).all(1).mean() - c @ near(b).all(1))]
ok('it agrees with counting a million hands', max(far) < .06, 'mean, spread and share near the truth off by at most', round(float(max(far)), 3)); ok('enough moves are taken', share > .2, round(share, 2)); y2 = Q.could_be(t1, z, np.eye(3) / 900, flat, 7 + j, show=4000)[0]; ok('twice the same', np.array_equal(y, y2))
print('all fine' if not bad else f'{len(bad)} BAD'); raise SystemExit(bool(bad))
