"""The pictures of the look-alike readings note (static/simcap/2026-12-29-collisions-v1.md), from the saved results of simcap-collisions.py and simcap-tell.py. Needs matplotlib.

  python3 devtools/simcap-collision-figures.py gestures SPREAD.npz OUT.png             ten gestures, each worn 300 ways: how far one gesture's reading moves
  python3 devtools/simcap-collision-figures.py fingers EVERY-*.npz -- RULES-*.npz -- OUT.png    each finger's bend against the bend of the hands that read the same
  python3 devtools/simcap-collision-figures.py twins FIT.pt OUT.png [SECONDS=30]        two hands, two wearings, one trace
  python3 devtools/simcap-collision-figures.py numbers OUT.json DIR                   every number in the note, from DIR's every-*.npz, rules-*.npz, spread.npz, f-*.pt, tell-*.json, middle-*.json (simcap-fixed-wearing.py),
                                                                                      mag-NAME-SEED.json (tell, with MAGNETS)
"""
import sys, numpy as np
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
from matplotlib.colors import LinearSegmentedColormap
INK, MUTE, GRID, PAPER, BLUE, ORANGE = '#1f1f1d', '#6b6a65', '#e4e3de', '#fcfcfb', '#2a78d6', '#eb6834'; FINGERS = ('Thumb', 'Index', 'Middle', 'Ring', 'Little'); RAIL = 32767 * 100 / 1024
plt.rcParams.update({'font.family': 'DejaVu Sans', 'font.size': 11, 'axes.edgecolor': GRID, 'xtick.color': MUTE, 'ytick.color': MUTE, 'text.color': INK, 'axes.labelcolor': MUTE, 'axes.facecolor': PAPER, 'figure.facecolor': PAPER})
squash = lambda v: np.arcsinh(np.asarray(v, float) / 30); TICKS = (-3000, -300, -30, 0, 30, 300, 3000)
def bare(a): [s.set_visible(False) for s in a.spines.values()]; a.tick_params(length=0)
def save(f, out): f.savefig(out, dpi=170, bbox_inches='tight', facecolor=PAPER, pad_inches=.15); print(out)

def gestures(path, out):
    d = np.load(path); names = [str(n) for n in d['names']]; r = d['reading']; show = [('flat', 'Flat'), ('spread', 'Spread'), ('three', 'Three fingers up'), ('two', 'Two fingers up'), ('ok', 'OK'), ('pinch', 'Pinch'), ('ell', 'Thumb and index'), ('point', 'Point'), ('fist', 'Fist'), ('thumb-up', 'Thumb up')]
    f, ax = plt.subplots(5, 2, figsize=(7.2, 15), sharex=True, sharey=True, gridspec_kw=dict(hspace=.2, wspace=.08)); everything = r[:, [names.index(k) for k, _ in show]].reshape(-1, 3)
    for a, (k, title) in zip(ax.flat, show):
        q = r[:, names.index(k)]; bare(a)
        for t in TICKS: a.axhline(squash(t), color=GRID, lw=.8, zorder=0); a.axvline(squash(t), color=GRID, lw=.8, zorder=0)
        a.scatter(squash(everything[:, 0]), squash(everything[:, 1]), s=5, color='#d3d2cc', lw=0, zorder=1); a.scatter(squash(q[:, 0]), squash(q[:, 1]), s=13, color=BLUE, alpha=.75, lw=0, zorder=2)
        a.set_title(title, loc='left', fontsize=11.5, fontweight='bold', pad=5); a.set_xticks([squash(t) for t in TICKS], [f'{t:,}'.replace('-', '−') if abs(t) != 30 else '' for t in TICKS], fontsize=8.5); a.set_yticks([squash(t) for t in TICKS], [f'{t:,}'.replace('-', '−') if abs(t) != 30 else '' for t in TICKS], fontsize=8.5)
    f.text(.5, .085, "Magnets' field along the sensor's first direction, µT (each step out is ten times stronger)", ha='center', color=MUTE, fontsize=10); f.text(.005, .5, 'second direction, µT', va='center', rotation=90, color=MUTE, fontsize=10)
    f.text(.09, .925, 'One gesture, worn 300 ways', fontsize=15, fontweight='bold'); f.text(.09, .908, 'Blue: every reading that gesture gives. Grey: the other nine. Each is held perfectly still.', color=MUTE, fontsize=10); save(f, out)

def fingers(every, rules, out):
    ramp = LinearSegmentedColormap.from_list('blue', [PAPER, '#cde0f7', '#86b6ec', '#2a78d6', '#123f78']); f, ax = plt.subplots(5, 2, figsize=(7.2, 17), sharex=True, sharey=True, gridspec_kw=dict(hspace=.16, wspace=.08)); bins = np.linspace(-.1, 1.15, 26)
    for c, (paths, title) in enumerate(((every, 'Any hand at all'), (rules, 'Hands from the training motion'))):
        d = [np.load(p) for p in paths]; b = np.concatenate([x['bends'] for x in d]); t = np.concatenate([x['twin_bends'] for x in d]); ok = ~np.isnan(t[..., 0]); w = ok / np.maximum(ok.sum(1, keepdims=True), 1)
        for i, name in enumerate(FINGERS):
            a = ax[i, c]; bare(a); h, _, _ = np.histogram2d(np.repeat(b[:, i], t.shape[1])[ok.ravel()], t[..., i].ravel()[ok.ravel()], bins=(bins, bins), weights=w.ravel()[ok.ravel()]); h = h / np.maximum(h.sum(1, keepdims=True), 1e-9)
            a.pcolormesh(bins, bins, h.T, cmap=ramp, vmin=0, vmax=.3, rasterized=True); a.set_aspect('equal'); far = (np.abs(t[..., i] - b[:, None, i]) > .2); s = (far & ok).sum(1)[ok.any(1)] / ok.sum(1)[ok.any(1)]
            for k in (-.2, .2): a.plot([-.1, 1.15], [-.1 + k, 1.15 + k], color=ORANGE, lw=1, ls=(0, (4, 3)))
            a.set_xlim(-.1, 1.15); a.set_ylim(-.1, 1.15); a.set_xticks([0, .5, 1], ['straight', 'half', 'curled'], fontsize=9); a.set_yticks([0, .5, 1], ['straight', 'half', 'curled'], fontsize=9)
            a.set_title(f'{title}\n{name}: {100 * s.mean():.0f} % more than .2 off' if i == 0 else f'{name}: {100 * s.mean():.0f} %', loc='left', fontsize=11, fontweight='bold', pad=5)
    f.text(.52, .092, 'the finger as it really is', ha='center', color=MUTE, fontsize=10); f.text(.0, .5, 'the same finger in hands that give the same reading', va='center', rotation=90, color=MUTE, fontsize=10)
    f.text(.1, .932, 'What one reading leaves open', fontsize=15, fontweight='bold'); f.text(.1, .917, 'On the slope: the reading settles the finger. Outside the dashed lines: a collision.', color=MUTE, fontsize=10); save(f, out)

def twins(path, out, seconds=30.):
    import torch, os, importlib.util; s = importlib.util.spec_from_file_location('tell', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'simcap-tell.py')); M = importlib.util.module_from_spec(s); s.loader.exec_module(M)
    d = torch.load(path, weights_only=False); m = M.whole(d); left = (d['y'] - m).abs()[~d['off']].median(); y, m = d['y'].numpy(), m.numpy(); a, b = (M.L.bends(d[k].float()).numpy() for k in ('true_p', 'p')); n = len(y); t = np.arange(n) * 30 / n; use = t < seconds
    f, ax = plt.subplots(8, 1, figsize=(7.2, 12.5), sharex=True, gridspec_kw=dict(hspace=.3, height_ratios=[1.15] * 3 + [1] * 5))
    for i in range(3):
        q = ax[i]; bare(q); [q.axhline(squash(v), color=GRID, lw=.8, zorder=0) for v in TICKS]; q.plot(t[use], squash(np.clip(y[use, i], -RAIL, RAIL)), color=BLUE, lw=4.5, alpha=.45, solid_capstyle='round'); q.plot(t[use], squash(np.clip(m[use, i], -RAIL, RAIL)), color=ORANGE, lw=1.4)
        q.set_ylim(squash(-4500), squash(4500)); q.set_yticks([squash(v) for v in (-3000, -300, 0, 300, 3000)], ['−3,000', '−300', '0', '300', '3,000'], fontsize=8.5); q.set_title(('What the sensor reads, µT: ' if i == 0 else '') + ('first', 'second', 'third')[i] + ' direction', loc='left', fontsize=10.5, fontweight='bold' if i == 0 else None, pad=4)
    for i, name in enumerate(FINGERS):
        q = ax[3 + i]; bare(q); [q.axhline(v, color=GRID, lw=.8, zorder=0) for v in (0, .5, 1)]; q.fill_between(t[use], a[use, i], b[use, i], color=ORANGE, alpha=.13, lw=0); q.plot(t[use], a[use, i], color=BLUE, lw=2); q.plot(t[use], b[use, i], color=ORANGE, lw=2); q.set_ylim(-.3, 1.3); q.set_yticks([0, 1], ['straight', 'curled'], fontsize=8.5)
        q.set_title(('What the fingers do: ' if i == 0 else '') + (name.lower() if i == 0 else name), loc='left', fontsize=10.5, fontweight='bold' if i == 0 else None, pad=4)
    ax[-1].set_xlabel('seconds', fontsize=10); f.text(.1, .957, 'Two different half-minutes, one trace', fontsize=15, fontweight='bold'); f.text(.1, .942, f'The readings differ by {left:.1f} µT at the median. The hands do not match.', color=MUTE, fontsize=10)
    ax[0].plot([], [], color=BLUE, lw=3, label='the real hand, as it is worn'); ax[0].plot([], [], color=ORANGE, lw=2, label='another hand, worn another way'); ax[0].legend(loc='lower left', bbox_to_anchor=(-.01, 1.22), ncol=2, frameon=False, fontsize=10, handlelength=1.4); save(f, out)

def still_numbers(paths):
    """how often one still reading collides, the wearing known: hands with at least 20 look-alikes. best answer: the largest group of look-alikes that agree.
    apart_4: the same, counting only look-alikes with a finger more than .4 away: one answer can be within .2 of both of two hands that are nearer than that"""
    d = [np.load(p) for p in paths]; b = np.concatenate([x['bends'] for x in d]); t = np.concatenate([x['twin_bends'] for x in d]); s = np.concatenate([x['reading'] for x in d]); ok = ~np.isnan(t[..., 0]); use = ok.sum(1) >= 20; far = np.abs(t - b[:, None]) > .2; n = np.maximum(ok.sum(1), 1)[:, None]
    hit = []
    for i in np.flatnonzero(use): q = t[i][ok[i]]; near = (np.abs(q[:, None] - q[None]) < .2).all(-1); hit.append(np.abs(q[near[near.sum(1).argmax()]].mean(0) - b[i]) < .2)
    wide = (np.abs(t - b[:, None]) > .4) & ok[..., None]; pc = lambda v: round(100 * float(v), 1); by = (far & ok[..., None]).sum(1) / n; hit = np.array(hit); kind = lambda f, lo, hi: use & (b[:, f] >= lo) & (b[:, f] < hi)
    return dict(hands=len(b), with_20=pc(use.mean()), collide=pc((far.any(-1) & ok).any(1)[use].mean()), look_alikes_off=pc(((far.any(-1) & ok).sum(1) / n[:, 0])[use].mean()), by_finger=[pc(v) for v in by[use].mean(0)], index_curled=[pc(v) for v in by[kind(1, .75, 9)].mean(0)], index_not=[pc(v) for v in by[kind(1, -9, .75)].mean(0)],
                best_answer=pc(hit.all(1).mean()), best_by_finger=[pc(v) for v in hit.mean(0)], off_scale=pc((np.abs(s) > RAIL - 1).any(1).mean()),
                apart_4=dict(collide=pc(wide.any(-1).any(1)[use].mean()), look_alikes_off=pc((wide.any(-1).sum(1) / n[:, 0])[use].mean()), by_finger=[pc(v) for v in (wide.sum(1) / n)[use].mean(0)]))

def named_numbers(path, ten=('spread', 'flat', 'three', 'two', 'ell', 'point', 'fist', 'thumb-up', 'ok', 'pinch')):
    """naming a gesture from one still reading, by the 15 nearest readings among the other wearings"""
    d = np.load(path); names = [str(n) for n in d['names']]; r = {}
    for key, ix in (('ten', [names.index(k) for k in ten]), ('all', list(range(len(names))))):
        q = squash(d['reading'][:, ix]); n, k, _ = q.shape; x = q.reshape(-1, 3); lab, wear = np.tile(np.arange(k), n), np.repeat(np.arange(n), k); far = np.linalg.norm(x[:, None] - x[None], axis=-1); far[wear[:, None] == wear[None]] = 9e9; near = lab[np.argpartition(far, 15, 1)[:, :15]]
        said = np.stack([(near == c).sum(1) for c in range(k)], 1).argmax(1); r[key] = dict(right=round(100 * float((said == lab).mean()), 1), each={names[ix[c]]: round(100 * float((said[lab == c] == c).mean())) for c in range(k)}, off_scale={names[j]: round(100 * float((np.abs(d['reading'][:, j]) > RAIL - 1).any(-1).mean())) for j in ix})
    return r

def fit_numbers(paths):
    """the saved fits, case by case: how well each story explains the readings, and how far its hand and wearing are from the truth"""
    import torch, os, importlib.util; s = importlib.util.spec_from_file_location('tell', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'simcap-tell.py')); M = importlib.util.module_from_spec(s); s.loader.exec_module(M); full, known, make = M.T, {}, M.sessions; r = {}
    M.sessions = lambda *k: known.setdefault(k, None) or known.update({k: make(*k)}) or known[k]; ix = {k: [j for j, m in enumerate(M.NAMES) if m == k] for k in ('clock', 'slide', 'tilt', 'puck turn', 'palm')}; err = {}
    for p in sorted(paths):
        M.T, M.DT = full, 1 / M.HZ; d = torch.load(p, weights_only=False); left = (d['y'] - M.whole(d)).abs(); on = ~d['off']; late = torch.arange(len(d['p'])) * 3 / 25 >= 11; gap = (M.L.bends(d['p'].float()) - M.L.bends(d['true_p'].float())).abs()[late]
        c = r.setdefault(d['what'], dict(sessions=[])); c['sessions'].append(dict(session=d['session'], readings=d['readings'], left_uT=round(float(left[on].median()), 1), misfit=round(d['cost'][0]), cost=round(sum(d['cost'])), right=d['right'], model=d['model'], worst_finger=round(float(gap.amax(1).median()), 2), by_finger=[round(100 * float(v)) for v in (gap < .2).float().mean(0)])); err.setdefault(d['what'], []).append((d['z'] - d['true_z']).numpy())
    for k, c in r.items(): e = np.array(err[k]) ** 2; c['right'] = round(float(np.mean([q['right'] for q in c['sessions']])), 1); c['model'] = round(float(np.mean([q['model'] for q in c['sessions']])), 1); c['told'] = {n: round(100 * float(1 - e[:, j].mean())) for n, j in ix.items()}; c['told_by_finger'] = {n: [round(100 * float(1 - e[:, q].mean())) for q in ix[n]] for n in ('clock', 'slide')}
    return r

if __name__ == '__main__':
    what, a = sys.argv[1], sys.argv[2:]
    if what == 'gestures': gestures(*a)
    elif what == 'fingers': i = a.index('--'); j = a.index('--', i + 1); fingers(a[:i], a[i + 1:j], a[j + 1])
    elif what == 'numbers':
        import glob, json, os; o = a[1]; g = lambda s: sorted(glob.glob(f'{o}/{s}')); r = dict(still={k: still_numbers(g(f'{k}-?.npz')) for k in ('every', 'rules')}, gestures=named_numbers(f'{o}/spread.npz'), half_minutes=fit_numbers(g('f-*.pt')), calculation={p.rsplit('-', 1)[1][:-5]: json.load(open(p)) for p in g('tell-*.json')}, fixed_wearing={p.rsplit('-', 1)[1][:-5]: json.load(open(p)) for p in g('middle-*.json')}, magnets={os.path.basename(p)[4:-5]: json.load(open(p)) for p in g('mag-*.json')})
        json.dump(r, open(a[0], 'w'), indent=1); print(json.dumps(r)[:3000])
    else: twins(a[0], a[1], *map(float, a[2:]))
