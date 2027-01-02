"""How far may the model trust the motion sensor? (29 December 2026; question 1 of the training plan, which has the rules.) Free, on a processor.

  python3 devtools/simcap-honest.py tests OUT DAILY.f32 NEW.f32 [EACH=288]     the four choosing tests, each half-minute read in two worlds: as we have simulated it, and an honest one
                                                                              (simcap_live.HONEST: wrists as rough as real ones, finger pushes as uncertain as they are to us)
  python3 devtools/simcap-honest.py look OUT.json TESTS MODEL.pt [WORLD..]           a model on them: % of readings after 11 seconds with all five fingers within .2, in both worlds, with the motion
                                                                              sensor silent, and with pushes no model has practised on. A bet 17 judge is told today's magnets
  python3 devtools/simcap-honest.py pilot OUT_DIR MODEL.pt SEED ARMS [STEPS=300] [LR=3e-4] [DIALS.json] [SHARE=1/3]     goes on from a model, 24 half-minutes a step, for each arm in ARMS (such as AB) on the same hands:
                                                                              A as now, B motion sensor silent in half, C the honest world, D both, E rough wrists and no finger pushes. DIALS: simcap_life.py's movements in place of the overlapping rules (question 2). SHARE: 1/2 or 2/3 of practice, the rest every hand and deliberate, half each (question 3)
  python3 devtools/simcap-honest.py half-minutes OUT.json TESTS MODEL.pt       the honest world only, half-minute by half-minute, motion sensor heard and silent, to say how sure a difference is (doubt)
  python3 devtools/simcap-honest.py report OUT.json LOOKS PILOT                                the plan's rules put to look-{b16,A..E}-{1,2}.json and look-judge.json in LOOKS, with the training curves from PILOT
"""
import importlib.util, json, math, os, sys, time
from fractions import Fraction
import numpy as np, torch, torch.nn as nn
HERE = os.path.dirname(os.path.abspath(__file__)); sys.dont_write_bytecode = True; sys.path.insert(0, HERE); import simcap_live as L
def load(f): s = importlib.util.spec_from_file_location(f.replace('-', '_'), f'{HERE}/{f}.py'); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m
B15 = load('simcap-live-pilot'); T, LATE = 750, 275; NONE = {**L.HONEST, 'nudge': (0, 0)}
WORLDS = dict(now=None, honest=L.HONEST, none=NONE, late=L.LATE, odd={**L.HONEST, 'nudge': (1, 1), 'unfelt': 0, 'joint': 0, 'aside': 1.})          # none: the puck is never pushed, for either sensor. No model practises on the last two; odd: as strong as the tissue model, but in no way like it

def read(P, seed, start, worlds):
    """the same movements on the same wearers, in several worlds (ranges): inputs of each [B,T,10], as the model takes them, targets, and what can be scored in each (a push may bring a magnet too close)"""
    X, can = [], []
    for ranges in worlds:
        w = L.wearings(len(P), torch.Generator().manual_seed(seed), ranges=ranges); Q = L.reach(P, w) if not X else Q; x, Y, ok = L.render(Q, w, torch.Generator().manual_seed(seed + 1), start); X.append(x / B15.SCALE); can.append(ok)
    return X, Y, can

def silent(x, who=None):
    q = torch.cat([x[..., :3], x[..., 3:9] * 0, x[..., 9:]], -1); return q if who is None else torch.where(who[:, None, None], q, x)

def by_half_minute(net, where, at_once=24):
    """in the honest world, with the motion sensor and with it silent: right and scored readings of every half-minute {hears: {test: [[right, scored]..]}}"""
    r = {'heard': {}, 'silent': {}}; sees = net.inp[0].in_features
    for name in ('daily', 'new', 'every', 'gestures'):
        d = torch.load(f'{where}/{name}.pt', weights_only=False, mmap=True); ok = d['ok'][:, LATE:]
        for hears, f in (('heard', lambda x: x), ('silent', silent)):
            q = []
            for a in range(0, len(ok), at_once):
                with torch.no_grad(): e = ((net(told(f(d['X']['honest'][a:a + at_once].clone()), sees))[0] - d['bends'][a:a + at_once])[:, LATE:].abs() < .2).all(-1)
                w = ok[a:a + at_once]; q += torch.stack([(e & w).sum(1), w.sum(1)], 1).tolist()
            r[hears][name] = q
    return r

def doubt(a, b, n=2000, seed=0):
    """a, b: {test: [seeds, half-minutes, 2]}, on the same half-minutes. The four-test average of a, and of a less b, each with where 95 % of redrawn half-minutes put it"""
    g = np.random.default_rng(seed); A, B = [], []
    for k in range(n + 1):
        x = y = 0
        for t in a: i = np.arange(a[t].shape[1]) if k == 0 else g.integers(0, a[t].shape[1], a[t].shape[1]); m = lambda q: (q[:, i, 0].sum(1) / q[:, i, 1].sum(1)).mean() * 25; x += m(a[t]); y += m(b[t])
        A.append(x); B.append(x - y)
    return [[round(float(v), 2) for v in (q[0], *np.percentile(q[1:], (2.5, 97.5)))] for q in (A, B)]

def scenes(name, each, daily, new):
    """a choosing test's movements [each,T,19], when in its session each begins, its first wearers' seed, and (gestures) which readings are of a hand held still"""
    k = ('daily', 'new', 'every', 'gestures').index(name); g = torch.Generator().manual_seed(9100 + k); still = None; start = torch.zeros(each)
    if k < 2: p = torch.from_numpy(np.fromfile((daily, new)[k], '<f4').reshape(-1, 1500, 19).copy()).unflatten(1, (2, T)).flatten(0, 1); i = torch.arange(each) % len(p); P = p[i]; start = 30. * (i % 2)
    elif name == 'every': P = L.evenly(each, T, g)
    else: P, still = load('simcap-magnets').gestures(each, g)
    return P, start, 10 ** 5 * (k + 1), still

def tests(out, daily, new, each=288, at_once=24):
    os.makedirs(out, exist_ok=True)
    for name in ('daily', 'new', 'every', 'gestures'):
        P, start, seed, still = scenes(name, each, daily, new); parts = [read(P[a:a + at_once], seed + a, start[a:a + at_once], tuple(WORLDS.values())) for a in range(0, each, at_once)]; ok = torch.cat([torch.stack(q[2]).all(0) for q in parts]); ok = ok & still if still is not None else ok
        torch.save(dict(X={w: torch.cat([q[0][j] for q in parts]) for j, w in enumerate(WORLDS)}, bends=torch.cat([q[1][..., :5] for q in parts]), ok=ok), f'{out}/{name}.pt'); print(name, tuple(ok.shape), flush=True)

def model(path):
    s = torch.load(path, map_location='cpu', weights_only=False)['state']; net = B15.Net(s['gru.weight_hh_l0'].shape[1], s['inp.0.weight'].shape[1]); net.load_state_dict({k: v.float() for k, v in s.items()}); return net
def told(x, sees):
    """a judge also sees the field on a squeezed scale and which magnets there are: today's"""
    return x if sees == 10 else torch.cat([x, torch.asinh(x[..., :3] * 100 / 30) / 2, torch.tensor([0., 0, 1] * 5).expand(*x.shape[:2], 15)], -1)

def look(net, where, only=None, at_once=24):
    r = {}; sees = net.inp[0].in_features
    for name in ('daily', 'new', 'every', 'gestures'):
        d = torch.load(f'{where}/{name}.pt', weights_only=False, mmap=True); ok = d['ok'][:, LATE:]; n = int(ok.sum())
        for world, X, f in [*((w, w, None) for w in WORLDS), ('silent', 'now', silent)]:
            if only and world not in only: continue
            hit = torch.zeros(6)
            for a in range(0, len(ok), at_once):
                x = d['X'][X][a:a + at_once].clone(); x = x if f is None else f(x)
                with torch.no_grad(): e = (net(told(x, sees))[0] - d['bends'][a:a + at_once])[:, LATE:].abs() < .2
                w = ok[a:a + at_once]; hit += torch.cat([(e.all(-1) & w).sum()[None], (e & w[..., None]).sum((0, 1))])
            r.setdefault(world, {})[name] = [round(100 * float(h) / n, 2) for h in hit]
    for w in r.values(): w['average'] = round(sum(v[0] for v in w.values()) / 4, 2)
    return r

def batch(n, g, worlds, people=None, more=None, share=1 / 3):
    """n half-minutes as bet 16 practises, in each of the worlds, what counts (in the honest world, for every arm alike), and who has no motion sensor. Every arm gets the same movements, wearers and noise. people(n, T): other movements in place of the first kind, the rest unchanged. share over a third: more(n, T) in place of some of the other two kinds as well, as many of each, half of them late, the rows left as they were"""
    k = len(L.KINDS); i = torch.arange(n); late = i // k % 2 == 1; P = torch.empty(n, T, 19)
    for j, m in enumerate(L.KINDS.values()): on = i % k == j; p = m(int(on.sum()), T + 50, g); P[on] = torch.where(late[on][:, None, None], p[:, 50:], p[:, :T])
    if people: on = i % k == 0; p = people(int(on.sum()), T + 50); P[on] = torch.where(late[on][:, None, None], p[:, 50:], p[:, :T])
    if share > .34:
        rows = n // k; take = round(rows * (share * k - 1) / (k - 1)); assert take % 2 == 0 and abs((rows + (k - 1) * take) / n - share) < 1e-6, 'this share does not come out even'
        on = (i % k > 0) & (i // k >= rows - take); p = more(int(on.sum()), T + 50); P[on] = torch.where(late[on][:, None, None], p[:, 50:], p[:, :T])
    start = torch.where(late, 2 + 28 * torch.rand(n, generator=g), torch.zeros(n)); X, Y, ok = read(P, int(torch.randint(2 ** 40, (1,), generator=g)), start, (L.HONEST, *worlds)); return X[1:], Y, ok[0].float(), torch.rand(n, generator=g) < .5

PRACTISE = dict(A='now', B='now', C='honest', D='honest', E='none')
def pilot(out, path, seed, arms, steps=300, lr=3e-4, n=24, life=None, share=1 / 3):
    if life: import simcap_life as F; q, own, own2 = json.load(open(life))['dials'], torch.Generator().manual_seed(80000 + seed), torch.Generator().manual_seed(90000 + seed); people, more = (lambda m, T: F.lifelike(m, T, own, q)), (lambda m, T: F.lifelike(m, T, own2, q))
    else: people = more = None
    d = torch.load(path, map_location='cpu', weights_only=False); stats = [torch.tensor(q, dtype=torch.float32) for q in d['stats']]; g = torch.Generator().manual_seed(70000 + seed); t0 = time.time(); os.makedirs(out, exist_ok=True)
    nets = {a: model(path) for a in arms}; opts = {a: torch.optim.AdamW(net.parameters(), lr, weight_decay=1e-4) for a, net in nets.items()}; log = {a: [] for a in arms}; need = list(dict.fromkeys(PRACTISE[a] for a in arms))
    for k in range(steps):
        with torch.no_grad(): X, Y, v, who = batch(n, g, [WORLDS[w] for w in need], people, more, share)
        for a in arms:
            for q in opts[a].param_groups: q['lr'] = lr * min(1, (k + 1) / 30) * .5 * (1 + math.cos(math.pi * k / steps))
            x = X[need.index(PRACTISE[a])]; x = silent(x, who) if a in 'BD' else x; l, part = B15.loss(nets[a], x, Y, v, stats); opts[a].zero_grad(); l.backward(); nn.utils.clip_grad_norm_(nets[a].parameters(), 1.); opts[a].step(); log[a].append(dict(step=k + 1, loss=round(float(l), 4), all5=round(part['all5'], 4)))
        if (k + 1) % 20 == 0: print(k + 1, round(time.time() - t0), 's', {a: [round(sum(q[b] for q in log[a][-20:]) / 20, 3) for b in ('loss', 'all5')] for a in arms}, flush=True)
        if (k + 1) % 100 == 0 or k + 1 == steps:
            for a in arms: torch.save(dict(state=nets[a].state_dict(), stats=d['stats'], log=log[a]), f'{out}/{a}-seed{seed}-step{k + 1:03d}.pt')

def verdict(l):
    """the plan's rules, as written before any score was seen. l[arm][seed 0 or 1] is what look() gives"""
    av = lambda a, s, w: l[a][s][w]['average']; new = lambda a, s: (av(a, s, 'late') + av(a, s, 'odd')) / 2; r = {}
    for a in 'BCD':
        gain = [av(a, s, 'honest') - av('A', s, 'honest') for s in (0, 1)]; before = [av(a, s, 'now') - av('A', s, 'now') for s in (0, 1)]; unseen = [new(a, s) - new('A', s) for s in (0, 1)]
        r[a] = dict(honest=gain, now=before, unseen=unseen, silent=[av(a, s, 'silent') - av('A', s, 'silent') for s in (0, 1)], passes=min(gain) >= 2 and min(before) >= -2 and min(unseen) > 0)
    mean = lambda a: sum(r[a]['honest']) / 2; ok = [a for a in 'BCD' if r[a]['passes']]; best = max((a for a in ok if a != 'D'), key=mean, default=None)
    if 'D' in ok and (best is None or mean('D') >= mean(best) + 1): best = 'D'
    push = [av('C', s, 'honest') - av('E', s, 'honest') for s in (0, 1)]; m = sum(push) / 2
    return dict(arms=r, goes_on=best, pushes=dict(gain=push, says='worth measuring first' if m >= 3 else 'only a nuisance' if m < 1 else 'worth a little'))

def report(out, looks, pilots):
    j = lambda n: json.load(open(f'{looks}/look-{n}.json')); l = {a: [j(f'{a}-{s}') for s in (1, 2)] for a in ('b16', *'ABCDE')}; v = verdict(l); log = lambda a, s: torch.load(f'{pilots}/{a}-seed{s}-step300.pt', map_location='cpu', weights_only=False)['log']
    curve = {a: [[round(sum(q['loss'] for q in log(a, s)[i:i + 30]) / 30, 3) for i in range(0, 300, 30)] for s in (1, 2)] for a in 'ABCDE'}
    for a, w in l.items(): print(a, {c: [w[s][c]['average'] for s in (0, 1)] for c in w[0]})
    print('judge', {c: q['average'] for c, q in j('judge').items()}); print(json.dumps(v, indent=1)); json.dump(dict(scores=l, judge=j('judge'), verdict=v, loss_every_30_steps=curve), open(out, 'w'))

if __name__ == '__main__':
    what, a = sys.argv[1], sys.argv[2:]; torch.set_num_threads(int(os.environ.get('OMP_NUM_THREADS', 1)))
    if what == 'tests': tests(a[0], a[1], a[2], *map(int, a[3:]))
    elif what == 'look': r = look(model(a[2]), a[1], a[3:]); json.dump(r, open(a[0], 'w')); print(os.path.basename(a[2]), {w: {k: v if k == 'average' else v[0] for k, v in q.items()} for w, q in r.items()})
    elif what == 'report': report(*a)
    elif what == 'half-minutes': json.dump(by_half_minute(model(a[2]), a[1]), open(a[0], 'w'))
    elif what == 'pilot': pilot(a[0], a[1], int(a[2]), a[3], *(f(v) for f, v in zip((int, float), a[4:6])), life=(a[6:] or [None])[0], share=float(Fraction((a[7:] or ['1/3'])[0])))
