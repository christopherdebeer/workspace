"""python3 devtools/simcap-honest.test.py      the honest world of the motion sensor, and the pilot on it, about half a minute"""
import importlib.util, math, os, pathlib, sys, tempfile
import numpy as np, torch
HERE = pathlib.Path(__file__).resolve().parent; sys.dont_write_bytecode = True; sys.path.insert(0, str(HERE)); torch.set_num_threads(int(os.environ.get('OMP_NUM_THREADS', 2)))
def load(f): sp = importlib.util.spec_from_file_location(f.replace('-', '_'), HERE / f'{f}.py'); m = importlib.util.module_from_spec(sp); sp.loader.exec_module(m); return m
H, I, J = load('simcap-honest'), load('simcap-imu'), load('simcap-judge'); L, M, B = H.L, J.M, H.B15; bad = []; G = lambda s: torch.Generator().manual_seed(s)
def ok(name, good, note=''): print('ok  ' if good else 'BAD ', name, note, flush=True); bad.append(name) if not good else None

a, b = L.wearings(400, G(1)), L.wearings(400, G(1), ranges=L.HONEST); ok('the same wearers in both worlds, but for the motion sensor', all(torch.equal(a[k], b[k]) for k in a if k != 'nudge') and set(b) - set(a) == {'push', 'tremble', 'tremble_f', 'tremble_phase'})
none = float((b['nudge'] == 0).float().mean()); per = torch.tensor(L.seat_map()[2]); own = (b['push'] * per).sum(1) / per.pow(2).sum(0); ok('one wearer in five has no finger pushes, the others 0 to 2 times, and each joint its own', .15 < none < .25 and float(b['nudge'].max()) > 1.9 and abs(float(own.mean()) - 1) < .1 and float(own.std()) > .5, f'{none:.2f}, {float(own.mean()):.2f} +- {float(own.std()):.2f}')

still = torch.tensor(L.OPEN).expand(24, 750, 19); t = np.arange(750) / 25.; got = []
for r in (3, 10, 30):
    w = L.wearings(24, G(2), ranges={**L.HONEST, 'rough': (r, r)}); w = {**w, **{k: w[k] * 0 for k in ('gait_amp', 'turn_amp', 'nudge', 'wrist_amp', 'imu', 'stalls')}}; X = L.render(still, w, G(3))[0]; got.append(float(np.median([np.median(I.rough(t, x[:, 3:6].numpy())) for x in X])))
ok('a wrist is as rough as asked: 3, 10, 30', all(abs(g / r - 1) < .15 for g, r in zip(got, (3, 10, 30))), [round(g, 1) for g in got]); f = lambda w: L.render(still, {**w, 'wander': w['wander'] * 0, 'noise': w['noise'] * 0, 'shake': w['shake'] * 0}, G(3))[0]; d = (f(w) - f({**w, 'tremble': w['tremble'] * 0})).abs(); ok('gravity and the field feel it too', float(d[..., 6:9].median()) > .05 and float(d[..., :3].median()) > .1, [round(float(d[..., c].median()), 2) for c in (slice(3), slice(6, 9))])

P = torch.cat([k(4, 750, G(4)) for k in L.KINDS.values()]); w = L.wearings(12, G(5), ranges=L.HONEST); w = {**w, **{k: w[k] * 0 for k in ('wander', 'noise', 'stalls')}}; P = L.reach(P, w); X, Y, v = L.render(P, w, G(6)); s = M.shares(P, w, G(6)); raw = s['share'][..., 2].double().sum(2) + s['rest']
on = v & (X[..., 9] == 0); e = (L.mv(s['fix'][:, None], raw.to(X)) - X[..., :3]).abs()[on]; ok("the magnet search's sums agree in the honest world as well, wherever the sensor is on its scale", float(e.quantile(.99)) < .2, round(float(e.quantile(.99)), 3))

g = G(8); w = L.wearings(24, g, ranges=L.LATE); w = {**w, 'nudge': torch.ones(24), 'fade': w['fade'] * 0 + .5}; Q = still.clone(); Q[:, 250:, 15:17] = 60.; f, q = L.pushed(Q, w).norm(dim=-1), L.pushed(Q, {k: x for k, x in w.items() if k != 'lag'}).norm(dim=-1); f = f / q[:, -1:]; at = lambda t: float(f[:, 250 + int(t * 25)].median())
ok('a late push comes slowly and then half fades', float(f[:, 249].abs().max()) < .01 and at(.04) < .35 and .55 < at(1) < 1 and .45 < float(f[:, -1].median()) < .7, [round(at(t), 2) for t in (.04, .4, 1, 19)])
w = L.wearings(12, G(9), ranges=H.NONE); ok('no pushes: the puck stays where it was put', float(L.pushed(P, w).abs().max()) == 0)
g = torch.Generator().manual_seed(7); two = (None, L.HONEST); (now, honest), Y, v, who = H.batch(12, g, two); again = H.batch(12, torch.Generator().manual_seed(7), two); again = (*again[0], *again[1:]); ok('a seed gives the same hands again', all(torch.equal(i, j) for i, j in zip((now, honest, Y, v, who), again)))
q = H.silent(now, who); ok('silent: six numbers are nothing, for those without a motion sensor only', float(q[who][..., 3:9].abs().max()) == 0 and torch.equal(q[~who], now[~who]) and torch.equal(q[..., :3], now[..., :3]) and torch.equal(q[..., 9], now[..., 9]) and 0 < int(who.sum()) < 12)
import simcap_life as F
g = torch.Generator().manual_seed(7); own = torch.Generator().manual_seed(1); x = H.batch(12, g, two, lambda m, T: F.lifelike(m, T, own)); same = [bool(torch.equal(x[0][0][i], now[i]) and torch.equal(x[1][i], Y[i])) for i in range(12)]; ok("other movements change the first kind only", same == [i % 3 != 0 for i in range(12)], same)
with tempfile.TemporaryDirectory() as t:
    net = B.Net(16); torch.save(dict(state=net.state_dict(), stats=[[20.] * 19, [20.] * 19, [10.] * 15, [30.] * 15]), t + '/m.pt'); H.pilot(t + '/x', t + '/m.pt', 1, 'ABCDE', 2, 3e-4, 12); H.pilot(t + '/y', t + '/m.pt', 1, 'C', 2, 3e-4, 12); s = {a: torch.load(f'{t}/x/{a}-seed1-step002.pt', weights_only=False) for a in 'ABCDE'}; c = torch.load(t + '/y/C-seed1-step002.pt', weights_only=False)
    ok('an arm is the same whether or not others run beside it, and the arms differ', all(torch.equal(c['state'][k], s['C']['state'][k]) for k in c['state']) and len({round(float(s[a]['state']['head.0.weight'].sum()), 7) for a in s}) == 5)
    p = np.stack([L.movements(1, 1500, G(i))[0].numpy() for i in range(3)]).astype('<f4'); p.tofile(t + '/p.f32'); H.tests(t + '/tests', t + '/p.f32', t + '/p.f32', 6, 3); a = H.look(H.model(t + '/m.pt'), t + '/tests'); torch.save(dict(state=J.widen(net.state_dict())), t + '/wide.pt'); b = H.look(H.model(t + '/wide.pt'), t + '/tests')
    q = H.by_half_minute(H.model(t + '/m.pt'), t + '/tests'); tot = lambda r: 100 * sum(x for x, _ in r) / sum(n for _, n in r); ok('half-minute by half-minute comes to the same score', all(abs(tot(q['heard'][k]) - a['honest'][k][0]) < .01 for k in q['heard']))
    u = np.stack([np.stack([np.arange(40) % 5 * 20, np.full(40, 100)], 1)] * 2); v = u.copy(); v[:, :, 0] += 5; d = H.doubt({'x': v, 'y': v}, {'x': u, 'y': u}, 200); ok('how sure: a steady lead is sure, the score itself is not', d[1] == [2.5, 2.5, 2.5] and d[0][1] < d[0][0] < d[0][2], d)
    ok('a judge that has learned nothing yet answers as the model it came from, in every world', a == b and set(a) == {'now', 'honest', 'silent', 'odd', 'none', 'late'} and set(a['now']) == {'daily', 'new', 'every', 'gestures', 'average'})
# the plan's rules, on made-up scores: (honest, now, late, odd) above A's
def fake(b, c, d, e=(0, 0, 0, 0)): return {k: [{w: dict(average=20 + v) for w, v in zip(('honest', 'now', 'late', 'odd', 'silent'), (*x, 0))} for x in ([q, q] if not isinstance(q[0], tuple) else q)] for k, q in dict(A=(0, 0, 0, 0), B=b, C=c, D=d, E=e).items()}
no = (0, 0, 0, 0); go = lambda *q: H.verdict(fake(*q))['goes_on']
ok('the rules: 2 points in both models, at most 2 lost before, better on mechanics never practised; D only if a full point better', [go((1.9, 0, 1, 1), no, no), go((3, -2.1, 1, 1), no, no), go((3, 0, 1, -2), no, no), go(((3, 0, 1, 1), (1, 0, 1, 1)), no, no), go((3, -1, 1, 1), (4, -2, 1, 1), (4.9, 0, 1, 1)), go((3, -1, 1, 1), (4, -2, 1, 1), (5, 0, 1, 1)), go(no, no, (2, 0, 1, 1))] == [None, None, None, None, 'C', 'D', 'D'])
ok('the rules: what pushes are worth', [H.verdict(fake(no, (c, 0, 0, 0), no))['pushes']['says'] for c in (3, 2, .5)] == ['worth measuring first', 'worth a little', 'only a nuisance'])
print('all fine' if not bad else f'{len(bad)} bad: {bad}'); sys.exit(bool(bad))
