"""Trying to break a gain on the people tests (29 December 2026; question 2 of the training plan). A processor is enough.

  python3 devtools/simcap-people.py read OUT.json TESTS MODEL.pt                       a model on the tests of simcap-honest.py, honest world, half-minute by half-minute: all five fingers, the four without the
                                                                                      thumb, how far it follows each finger inside a half-minute, and its score when given another half-minute's readings
  python3 devtools/simcap-people.py table OUT.json TESTS HALVES A1 A2 -- L1 L2         two models before and two after, from read: by person, and against always guessing one hand. HALVES: simcap-likeness.py halves
"""
import importlib.util, json, os, sys
import numpy as np, torch
HERE = os.path.dirname(os.path.abspath(__file__)); sys.dont_write_bytecode = True; sys.path.insert(0, HERE); import simcap_live as L
def load(f): s = importlib.util.spec_from_file_location(f.replace('-', '_'), f'{HERE}/{f}.py'); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m
NAMES = ('daily', 'new', 'every', 'gestures')

def read(path, where, at_once=24):
    H = load('simcap-honest'); net = H.model(path); sees = net.inp[0].in_features; out = {}
    for name in NAMES:
        d = torch.load(f'{where}/{name}.pt', weights_only=False, mmap=True); ok, y, x = d['ok'][:, H.LATE:], d['bends'][:, H.LATE:], d['X']['honest']; N = len(x); other = torch.arange(N).roll(N // 10 + 1)
        with torch.no_grad(): say = lambda i: torch.cat([net(H.told(x[i[a:a + at_once]].clone(), sees))[0][:, H.LATE:] for a in range(0, N, at_once)]); P, Q = say(torch.arange(N)), say(other)
        near = lambda p: (p - y).abs() < .2; z = lambda v: v - v.mean(1, keepdim=True); a, b = z(P), z(y); c = (a * b).sum(1) / ((a * a).sum(1) * (b * b).sum(1)).clamp(min=1e-9).sqrt(); mid = lambda v: [round(float(q), 3) for q in v]
        out[name] = dict(five=(near(P).all(-1) & ok).sum(1).tolist(), four=(near(P)[..., 1:].all(-1) & ok).sum(1).tolist(), scored=ok.sum(1).tolist(), follows=mid(c.mean(0)), error=mid(((P - y).abs() * ok[..., None]).sum((0, 1)) / ok.sum()), given_anothers=round(100 * float((near(Q).all(-1) & ok).sum() / ok.sum()), 1))
    return out

def fixed(y, among):
    """% right when always saying one hand: the best of `among` [k,5] on hands y [N,5]"""
    return max(100 * float(((y - c).abs() < .2).all(-1).float().mean()) for c in among)

def drawn(gains, times=20000):
    """gains: per test, one number a person. The mean over the tests, and where it falls 95 % of the time when the people are drawn again, each counted once however many minutes they gave"""
    r = np.random.default_rng(0); m = sum(r.choice(v, (times, len(v))).mean(1) for v in gains) / len(gains); return dict(mean=round(float(sum(np.mean(v) for v in gains) / len(gains)), 1), between=np.percentile(m, [2.5, 97.5]).round(1).tolist(), under_2=round(float((m < 2).mean()), 3))

def table(where, halves, a, l):
    who = json.load(open(f'{halves}/who.json')); pc = lambda r, k, on=None: 100 * sum(r[k][i] for i in (on or range(len(r[k])))) / max(1, sum(r['scored'][i] for i in (on or range(len(r[k]))))); both = lambda q, t, k, on=None: round(sum(pc(m[t], k, on) for m in q) / len(q), 1); out = {}
    for t in NAMES:
        r = out[t] = {k: dict(five=both(q, t, 'five'), four=both(q, t, 'four'), five_by_model=[round(pc(m[t], 'five'), 1) for m in q], four_by_model=[round(pc(m[t], 'four'), 1) for m in q], follows=np.mean([m[t]['follows'] for m in q], 0).round(2).tolist(), error=np.mean([m[t]['error'] for m in q], 0).round(3).tolist(), given_anothers=round(sum(m[t]['given_anothers'] for m in q) / len(q), 1)) for k, q in (('before', a), ('after', l))}
        if t in ('daily', 'new'):
            p = who['judge-' + t]; per = [p[(i % (2 * len(p))) // 2] for i in range(len(a[0][t]['five']))]; on = {u: [i for i, v in enumerate(per) if v == u] for u in sorted(set(per))}
            r['by_person'] = {k: {str(u): [both(q, t, k, i) for q in (a, l)] for u, i in on.items()} for k in ('five', 'four')}; r['drawing_people_again'] = {k: drawn([[y - x for x, y in v.values()]]) for k, v in r['by_person'].items()}
            d = torch.load(f'{where}/{t}.pt', weights_only=False, mmap=True); y = d['bends'][:, 275:][d['ok'][:, 275:]]; g = torch.Generator().manual_seed(0); some = lambda b, k: b[torch.randperm(len(b), generator=g)[:k]]; s = L.bends(torch.from_numpy(np.fromfile(f'{halves}/set-{t}.f32', '<f4').reshape(-1, 19).copy())); cand = some(s, 400); few = some(s, 20000); best = cand[[fixed(few, c[None]) for c in cand].index(fixed(few, cand))]
            r['one_fixed_hand'] = dict(best_for_the_other_half=round(fixed(y, best[None]), 1), best_with_hindsight=round(fixed(some(y, 40000), some(y, 400)), 1))
    out['both_people_tests'] = {k: drawn([[y - x for x, y in out[t]['by_person'][k].values()] for t in ('daily', 'new')]) for k in ('five', 'four')}; return out

if __name__ == '__main__':
    what, out, a = sys.argv[1], sys.argv[2], sys.argv[3:]; torch.set_num_threads(int(os.environ.get('OMP_NUM_THREADS', 1)))
    if what == 'read': json.dump(read(a[1], a[0]), open(out, 'w'))
    else: k = a.index('--'); r = table(a[0], a[1], *([json.load(open(f)) for f in q] for q in (a[2:k], a[k + 1:]))); json.dump(r, open(out, 'w')); print(json.dumps(r))
