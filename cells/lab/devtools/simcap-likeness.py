"""Do our movements look like a person's? (29 December 2026; question 2 of the training plan has the rules.) A processor is enough.

  python3 devtools/simcap-likeness.py halves OUT_DIR DAILY.f32 DAILY.json NEW.f32 NEW.json      every second person of each set: set-{daily,new}.f32 to set the dials on, judge-{daily,new}.f32 to judge
  python3 devtools/simcap-likeness.py fit OUT.json DIR [SEED=1] [ROUNDS=120] [START.json]        the dials of simcap_life.py that make our clips spread as the first half's do
  python3 devtools/simcap-likeness.py tell OUT.json DIR WHO [DIALS.json]                        a small network learns people from ours on the first half's people, and is asked about others. WHO: inside
                                                                                               (two parts of the first half, each asked about after learning on the other) or judge (the other half)
                                                                                               DIALS: a file, `today` (simcap_live.movements) or `people` (the first half against the other, always about people it has not met)
  python3 devtools/simcap-likeness.py verdict OUT.json A1 A2 L1 L2                               the plan's rule on the pilot: simcap-honest.py half-minutes of today's movements (A) and the new (L), two models
  python3 devtools/simcap-likeness.py picture OUT.png DIR [SEED=5]                              twenty-second stretches of each, drawn at random (needs matplotlib)
  python3 devtools/simcap-likeness.py mix OUT.json T1 T2 -- H1 H2 [-- M1 M2]                      question 3's rule: a third of such movements (T) against larger shares, half-minutes as above

A clip is 8 seconds of nine numbers: knuckle and middle joint of four fingers, and the thumb's root, as bend. fit compares some hundred simple measures of a clip (where it is, how much it moves in .1 to
3 s, how long it is still, what moves with what) by their energy distance: 0 when both spread alike. The network sees the clip itself, with a grain of .01 on both so that no glove's fingerprint counts.
GRAIN=.05: more of it, over readings smoothed to a fifth of a second, to see whether what gives ours away is as fine as a glove's own steps (a flat stretch in the recordings is often just that).
"""
import importlib.util, json, math, os, sys
import numpy as np, torch, torch.nn as nn
from torch.multiprocessing import Pool
HERE = os.path.dirname(os.path.abspath(__file__)); sys.dont_write_bytecode = True; sys.path.insert(0, HERE); import simcap_live as L, simcap_life as F
GRAIN = float(os.environ.get('GRAIN', .01)); C = 200; paths = lambda f: torch.from_numpy(np.fromfile(f, '<f4').reshape(-1, 1500, 19).copy()); G = lambda k: torch.Generator().manual_seed(k)

def halves(out, daily, dj, new, nj):
    os.makedirs(out, exist_ok=True); who = {}
    for name, f, j in (('daily', daily, dj), ('new', new, nj)):
        P = paths(f); d = json.load(open(j)); p = np.array(d['people'] if 'people' in d else [s['subject'] for s in d['sessions']])[:len(P)]; ids = sorted(set(p.tolist()))
        for part, k in (('set', 0), ('judge', 1)): mine = ids[k::2]; keep = np.isin(p, mine); P[torch.from_numpy(keep)].numpy().tofile(f'{out}/{part}-{name}.f32'); who[f'{part}-{name}'] = p[keep].tolist()
    json.dump(who, open(f'{out}/who.json', 'w')); print({k: sorted(set(v)) for k, v in who.items()})

def clips(P, by=100):
    """[N,C,9]"""
    x = torch.cat([(P[..., 3::4] - 4) / 66, (P[..., 4::4] - 5) / 76, (P[..., :1] - 12) / 45], -1); return x.unfold(1, C, by).flatten(0, 1).transpose(1, 2)

def measures(x):
    """[N,C,9] -> [N,M]"""
    b, d = (x[..., :4] + x[..., 4:8]) / 2, (x[..., :4] - x[..., 4:8]) / 2; w = b.mean(-1, keepdim=True); s = torch.cat([w, b[..., :1] - b[..., 1:2], b[..., 2:3] - b[..., 1:2], b[..., 3:] - b[..., 2:3], d, x[..., 8:]], -1)      # 9 signals: the hand, three steps, four shares, the thumb
    lag = lambda k: s[:, k:] - s[:, :-k]; log = lambda v: (v + .003).log(); v = lag(2).abs(); o = [s.mean(1), s.std(1), s.quantile(.1, 1), s.quantile(.9, 1), *(log(lag(k).abs().mean(1)) for k in (2, 10, 25, 75, 125)), log(v.quantile(.95, 1)), (v < .008).float().mean(1)]
    q = lag(10); q = q - q.mean(1, keepdim=True); c = torch.einsum('nti,ntj->nij', q, q); e = c.diagonal(dim1=1, dim2=2).add(1e-4).sqrt(); c = c / (e[:, :, None] * e[:, None]); o.append(c[:, [0] * 8 + [4, 5, 6, 1, 2], [1, 2, 3, 4, 5, 6, 7, 8, 5, 6, 7, 2, 3]]); return torch.cat(o, 1)

def distance(a, b, wa=None):
    """energy distance of two sets of measures; wa: weights of a"""
    wa = torch.full((len(a),), 1 / len(a)) if wa is None else wa; wb = torch.full((len(b),), 1 / len(b)); return float(2 * wa @ torch.cdist(a, b) @ wb - wa @ torch.cdist(a, a) @ wa - wb @ torch.cdist(b, b) @ wb)

# the dials as one row of free numbers: sizes, times and shares by their logarithm (positive), the rest as they are
PLAIN = {'tilt', 'lag', 'close', 'rest', 'sharebend', 'stretch'}; FIXED = {'laid'}
def row(D): return np.array([(x if k in PLAIN else math.log(max(x, 1e-3))) for k, v in D.items() if k not in FIXED for x in (v if isinstance(v, (tuple, list)) else (v,))])
def dials(u, D=F.DIALS):
    o, i = {}, 0
    for k, v in D.items():
        if k in FIXED: o[k] = v; continue
        m = len(v) if isinstance(v, (tuple, list)) else 1; q = [float(x) if k in PLAIN else math.exp(x) for x in u[i:i + m]]; i += m
        if k in ('home', 'stay', 'tie', 'back', 'alone', 'again'): q = [min(x, 1.) for x in q]
        o[k] = (tuple(sorted(q)) if m == 2 else tuple(q)) if m > 1 else q[0]
    return o

def ours(D, n, seed): return (L.movements(n, 1550, G(seed)) if D == 'today' else F.lifelike(n, 1550, G(seed), D))[:, 50:]
def people(where, part): return [paths(f'{where}/{part}-{k}.f32') for k in ('daily', 'new')]

_ = {}
def start(where):
    torch.set_num_threads(1); m = [measures(clips(p)) for p in people(where, 'set')]; a = torch.cat(m); mu, sd = a.mean(0), a.std(0) + 1e-3; _.update(mu=mu, sd=sd, a=((a - mu) / sd).clamp(-5, 5), w=torch.cat([torch.full((len(q),), .5 / len(q)) for q in m]))
def far(job):
    D, seed, n = job; m = ((measures(clips(ours(D, n, seed), 200)) - _['mu']) / _['sd']).clamp(-5, 5); return distance(_['a'], m, _['w'])

def fit(out, where, seed=1, rounds=120, begin=None, each=16, n=150):
    """a plain evolution strategy with a full covariance (CMA-ES as published by Hansen): every round `each` sets of dials, all on the same seed"""
    x = row(json.load(open(begin))['dials'] if begin else F.DIALS); N = len(x); g = np.random.default_rng(seed); s = .15; mu = each // 2; w = np.log(mu + .5) - np.log(np.arange(1, mu + 1)); w /= w.sum(); me = 1 / (w ** 2).sum()
    cs, ds = (me + 2) / (N + me + 5), 1 + (me + 2) / (N + me + 5); cc = (4 + me / N) / (N + 4 + 2 * me / N); c1 = 2 / ((N + 1.3) ** 2 + me); cm = min(1 - c1, 2 * (me - 2 + 1 / me) / ((N + 2) ** 2 + me)); ps, pc, V = np.zeros(N), np.zeros(N), np.eye(N); chi = math.sqrt(N) * (1 - 1 / (4 * N) + 1 / (21 * N * N)); log = []
    with Pool(int(os.environ.get('JOBS', 4)), start, (where,)) as pool:
        for k in range(rounds):
            e, B = np.linalg.eigh(V); e = np.sqrt(e.clip(1e-12)); z = g.standard_normal((each, N)); y = z * e @ B.T; f = np.array(pool.map(far, [(dials(x + s * q), 10 ** 6 * seed + k, n) for q in y])); best = np.argsort(f)[:mu]; step = w @ y[best]; x = x + s * step
            ps = (1 - cs) * ps + math.sqrt(cs * (2 - cs) * me) * (B @ ((step @ B) / e)); hs = np.linalg.norm(ps) / math.sqrt(1 - (1 - cs) ** (2 * k + 2)) < (1.4 + 2 / (N + 1)) * chi; pc = (1 - cc) * pc + hs * math.sqrt(cc * (2 - cc) * me) * step
            V = (1 - c1 - cm) * V + c1 * np.outer(pc, pc) + cm * (y[best].T * w) @ y[best]; s *= math.exp(cs / ds * (np.linalg.norm(ps) / chi - 1)); log.append(round(float(np.sort(f)[:mu].mean()), 4))
            if (k + 1) % 10 == 0: print(k + 1, log[-1], 'step', round(s, 3), flush=True); json.dump(dict(dials=dials(x), log=log), open(out, 'w'))
        end = [float(np.mean(pool.map(far, [(D, 77 + i, 300) for i in range(4)]))) for D in ('today', F.DIALS, dials(x))]
    json.dump(dict(dials=dials(x), log=log, distance=dict(zip(('today', 'before', 'set'), end))), open(out, 'w')); print('today, before, set:', [round(v, 3) for v in end], json.dumps(dials(x)))

class Eye(nn.Module):
    def __init__(s): super().__init__(); s.c = nn.Sequential(nn.Conv1d(9, 32, 7, 2, 3), nn.GELU(), nn.Conv1d(32, 64, 5, 2, 2), nn.GELU(), nn.Conv1d(64, 64, 5, 2, 2), nn.GELU()); s.o = nn.Sequential(nn.Dropout(.2), nn.Linear(128, 32), nn.GELU(), nn.Linear(32, 1))
    def forward(s, x): h = s.c(x.transpose(1, 2)); return s.o(torch.cat([h.mean(-1), h.amax(-1)], 1))[:, 0]

def told(real, fake, asked, asked_fake, seed, steps=500):
    """learns real [sets of movements] from fake movements, then answers about others: % right for real and fake (the sets weigh the same), and how it ranks them (AUC)"""
    g = G(seed); torch.manual_seed(seed); net = Eye(); opt = torch.optim.AdamW(net.parameters(), 2e-3, weight_decay=1e-2); soft = lambda x: x if GRAIN <= .01 else nn.functional.avg_pool1d(x.transpose(1, 2), 5, 1, 2, count_include_pad=False).transpose(1, 2); grain = lambda x: soft(x) + GRAIN * torch.randn(x.shape, generator=g); loss = []
    def some(P, m): i, a = torch.randint(len(P), (m,), generator=g), torch.randint(1500 - C, (m,), generator=g); return clips(torch.stack([P[j, b:b + C] for j, b in zip(i.tolist(), a.tolist())]))
    for k in range(steps):
        for q in opt.param_groups: q['lr'] = 2e-3 * min(1, (k + 1) / 30) * .5 * (1 + math.cos(math.pi * k / steps))
        x = grain(torch.cat([*(some(p, 64 // len(real)) for p in real), *(some(p, 64 // len(fake)) for p in fake)])); y = (torch.arange(len(x)) < 64).float(); l = nn.functional.binary_cross_entropy_with_logits(net(x), y); opt.zero_grad(); l.backward(); opt.step(); loss.append(float(l.detach()))
    net.eval()
    with torch.no_grad(): r, f = ([torch.cat([net(grain(c)) for c in clips(p).split(512)]) for p in q] for q in (asked, asked_fake))
    m = lambda q, h: sum(float(h(v)) for v in q) / len(q); auc = sum(float((a[:, None] > b[None]).float().mean()) for a in r for b in f) / len(r) / len(f)
    return dict(right=round(50 * (m(r, lambda v: (v > 0).float().mean()) + m(f, lambda v: (v <= 0).float().mean())), 1), auc=round(100 * auc, 1), by_set=[round(100 * float((v > 0).float().mean()), 1) for v in r], ours_taken_for_people=round(100 * m(f, lambda v: (v > 0).float().mean()), 1), loss=[round(float(np.mean(loss[i:i + 50])), 3) for i in range(0, steps, 50)])

def tell(out, where, who, D=None, seeds=3):
    A, J = people(where, 'set'), people(where, 'judge'); D = json.load(open(D))['dials'] if D and D not in ('today', 'people') else D or F.DIALS; r = []; ids = json.load(open(f'{where}/who.json'))
    def part(P, half, h): return [p[torch.tensor([sorted(set(ids[f'{half}-{k}'])).index(q) % 2 == h for q in ids[f'{half}-{k}']])] for k, p in zip(('daily', 'new'), P)]           # every second person again
    for s in range(seeds):
        if D == 'people': r += [told(part(A, 'set', h), part(J, 'judge', h), part(A, 'set', 1 - h), part(J, 'judge', 1 - h), s) for h in (0, 1)]
        else: r += [told(a, [ours(D, 400, 500 + s)], b, [ours(D, 200, 900 + s)], s) for a, b in ([(A, J)] if who == 'judge' else [(part(A, 'set', h), part(A, 'set', 1 - h)) for h in (0, 1)])]
    t = {k: round(sum(q[k] for q in r) / len(r), 1) for k in ('right', 'auc', 'ours_taken_for_people')}; t['by_set'] = [round(sum(q['by_set'][i] for q in r) / len(r), 1) for i in (0, 1)]; json.dump(dict(who=who, **t, runs=r), open(out, 'w')); print(who, t, flush=True)

def picture(out, where, seed=5):
    import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
    INK, MUTE, GRID, PAPER = '#1f1f1d', '#6b6a65', '#e4e3de', '#fcfcfb'; HUES = ('#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac'); plt.rcParams.update({'font.family': 'DejaVu Sans', 'font.size': 11, 'text.color': INK, 'axes.facecolor': PAPER, 'figure.facecolor': PAPER, 'xtick.color': MUTE, 'ytick.color': MUTE})
    A = people(where, 'set'); g = G(seed); rows = (('People, daily activities (recorded)', A[0]), ('People, new movements (recorded)', A[1]), ('Our new rules', ours(F.DIALS, 200, 21)), ("Our rules until today", ours('today', 200, 21))); f, ax = plt.subplots(4, 2, figsize=(7.2, 10.5), sharex=True, sharey=True, gridspec_kw=dict(hspace=.28, wspace=.06))
    for r, (name, P) in enumerate(rows):
        for a in ax[r]:
            b = L.bends(P[int(torch.randint(len(P), (1,), generator=g))])[int(torch.randint(1000, (1,), generator=g)):][:500]; [s.set_visible(False) for s in a.spines.values()]; a.tick_params(length=0); a.set_ylim(-.35, 1.5); a.set_xlim(0, 20); a.set_yticks([0, .5, 1], ['straight', 'half', 'curled'], fontsize=9); a.set_xticks([0, 5, 10, 15], ['0', '5', '10', '15 s'], fontsize=9)
            for y in (0, .5, 1): a.axhline(y, color=GRID, lw=.8, zorder=0)
            for k in range(5): a.plot(np.arange(500) / L.HZ, b[:, k], color=HUES[k], lw=1.6, solid_capstyle='round')
        ax[r, 0].set_title(name, loc='left', fontsize=11.5, fontweight='bold', pad=5)
    f.legend([plt.Line2D([], [], color=h, lw=2.5) for h in HUES], ['thumb', 'index', 'middle', 'ring', 'little'], ncol=5, frameon=False, loc='upper left', bbox_to_anchor=(.09, .94), fontsize=10, handlelength=1.2, columnspacing=1.4); f.text(.115, .955, 'How five fingers move together', fontsize=15, fontweight='bold'); f.savefig(out, dpi=150, bbox_inches='tight', facecolor=PAPER, pad_inches=.15)

def mix(third, *others):
    """which share of movements like a person's goes on: the best average of the four tests, if it beats a third by 1 point in both models; else a third. Returns its place among them, 0 for a third"""
    pc = lambda q: 100 * sum(x for x, _ in q) / sum(n for _, n in q); T4 = ('daily', 'new', 'every', 'gestures'); sc = [[{t: pc(m['heard'][t]) for t in T4} for m in q] for q in (third, *others)]; av = [[sum(m.values()) / 4 for m in q] for q in sc]
    gain = [[x - y for x, y in zip(q, av[0])] for q in av]; ok = [k for k in range(1, len(av)) if min(gain[k]) >= 1]; return dict(goes_on=max(ok, key=lambda k: sum(av[k]), default=0), average=[[round(v, 2) for v in q] for q in av], gain=[[round(v, 2) for v in q] for q in gain], by_test=[{t: round(sum(m[t] for m in q) / 2, 1) for t in T4} for q in sc])

def verdict(a, l):
    """a, l: two models each, as simcap-honest.py half-minutes gives them. The average of the two people tests up by 2 points in both models, neither other test down by more than 2 on their mean"""
    s = importlib.util.spec_from_file_location('honest', HERE + '/simcap-honest.py'); H = importlib.util.module_from_spec(s); s.loader.exec_module(H); pc = lambda q: 100 * sum(x for x, _ in q) / sum(n for _, n in q); d = {t: [pc(y['heard'][t]) - pc(x['heard'][t]) for x, y in zip(a, l)] for t in ('daily', 'new', 'every', 'gestures')}
    people_ = [(d['daily'][i] + d['new'][i]) / 2 for i in (0, 1)]; other = {t: sum(d[t]) / 2 for t in ('every', 'gestures')}; arr = lambda q, t: np.stack([np.array(m['heard'][t]) for m in q]); sure = {t: [round(4 * v, 2) for v in H.doubt({t: arr(l, t)}, {t: arr(a, t)})[1]] for t in d}
    return dict(gain=d, people=people_, passes=min(people_) >= 2 and min(other.values()) >= -2, sure=sure, score={k: {t: round(sum(pc(m['heard'][t]) for m in q) / 2, 1) for t in d} for k, q in (('today', a), ('new', l))})

if __name__ == '__main__':
    what, a = sys.argv[1], sys.argv[2:]; torch.set_num_threads(int(os.environ.get('OMP_NUM_THREADS', 1)))
    if what == 'halves': halves(*a)
    elif what == 'fit': fit(a[0], a[1], *map(int, a[2:4]), *a[4:5])
    elif what == 'picture': picture(a[0], a[1], *map(int, a[2:3]))
    elif what == 'mix':
        q = ' '.join(a[1:]).split(' -- '); v = mix(*([json.load(open(f)) for f in k.split()] for k in q)); json.dump(v, open(a[0], 'w')); print(json.dumps(v, indent=1))
    elif what == 'verdict': v = verdict(*([json.load(open(f)) for f in q] for q in (a[1:3], a[3:5]))); json.dump(v, open(a[0], 'w')); print(json.dumps(v, indent=1))
    elif what == 'tell': tell(*a[:4])
