"""One score and the training curves for every run, for a review (27 December 2026).

  python3 devtools/simcap-review.py score  RUNS.json DATA OUT.json [label …]   the one score: % of readings with all five fingers within .2, on DATA (test-*.json and its arrays)
  python3 devtools/simcap-review.py curves RUNS.json OUT.png                   training and validation error of every run, one panel each

RUNS.json: [{"label": "14", "what": "puck in one place", "group": "…", "dir": "folder with aligned-1s-seedN.json and -still.pt"}, …], in order.
The validation hands and the loss differ between groups of runs, so compare curves inside a group; compare models with `score`.
"""
import glob, importlib.util, json, os, sys
import numpy as np
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__)); BLUE, ORANGE, INK, GREY, RULE = '#257de0', '#f47230', '#191919', '#666666', '#e6e6e6'

def arrays(folder, T=1500):
    m = sorted(glob.glob(f'{folder}/*-[0-9]*.json')); r = lambda e, t, n: np.concatenate([np.fromfile(f[:-5] + e, t).reshape(-1, T, n) for f in m])
    V = r('.valid.u8', 'u1', 1)[..., 0] > 0; V[:, :25] = False                    # the first second is not scored, as in training
    return r('.X.f32', '<f4', 10), r('.Y.f32', '<f4', 39)[..., :5], V, np.array([s['family'] for f in m for s in json.load(open(f))['sessions']])

def score(runs, folder, out, only):
    sp = importlib.util.spec_from_file_location('ev', f'{HERE}/simcap-setup-eval.py'); ev = importlib.util.module_from_spec(sp); sp.loader.exec_module(ev)
    X, Y, V, fam = arrays(folder); res = {}
    for q in runs:
        if only and q['label'] not in only: continue
        rows = []
        for z in (1, 2):
            E = np.abs(np.concatenate([ev.predict(f'{q["dir"]}/aligned-1s-seed{z}-still.pt', X[i:i + 60])[0] for i in range(0, len(X), 60)]) - Y); w = E.max(2) < .2
            rows.append(dict(all5=float(100 * w[V].mean()), finger=float(np.median(E[V])), by={str(f): float(100 * w[fam == f][V[fam == f]].mean()) for f in sorted(set(fam))}, sessions=[float(100 * a[v].mean()) if v.any() else None for a, v in zip(w, V)]))
        res[q['label']] = rows; print(q['label'], [round(r['all5'], 1) for r in rows], flush=True)
    json.dump(res, open(out, 'w'))

def log(folder, z):
    L = json.load(open(f'{folder}/aligned-1s-seed{z}.json'))['trainingLogs']; return L.get('still') or next(iter(L.values()))

def curve(folder, key):
    """mean of the two models, one value a pass"""
    a = [[e.get(key) for e in log(folder, z)] for z in (1, 2)]; return None if a[0][0] is None else np.mean(np.array(a, float), 0)

def style():
    import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
    plt.rcParams.update({'font.family': ['Inter', 'DejaVu Sans'], 'font.size': 9, 'axes.edgecolor': RULE, 'axes.labelcolor': GREY, 'xtick.color': GREY, 'ytick.color': GREY, 'text.color': INK, 'axes.spines.top': False, 'axes.spines.right': False,
                         'xtick.major.size': 0, 'ytick.major.size': 0, 'axes.grid': True, 'grid.color': RULE, 'grid.linewidth': .8, 'axes.axisbelow': True, 'lines.linewidth': 2, 'lines.solid_capstyle': 'round'}); return plt

def curves(runs, out, cols=3):
    plt = style(); groups = []
    for q in runs:
        if not groups or groups[-1][0] != q['group']: groups.append((q['group'], []))
        groups[-1][1].append(q)
    rows = [(g, qs[i:i + cols], i == 0) for g, qs in groups for i in range(0, len(qs), cols)]; cell, head = 1.72, .5
    H = 1.12 + sum(cell + (head if first else 0) for _, _, first in rows) + .15; f = plt.figure(figsize=(5.4, H)); y = H - 1.12
    f.text(.02, 1 - .2 / H, 'Every run: error while it trained', fontsize=14, weight='bold', va='center')
    f.text(.02, 1 - .5 / H, 'Median finger error by pass through the training hands.\nLower is better.', color=GREY, va='center', linespacing=1.4)
    for g, qs, first in rows:
        if first: f.text(.02, (y - .22) / H, g, weight='bold', fontsize=10, va='center'); y -= head
        for c, q in enumerate(qs):
            a = f.add_axes([.075 + c * .315, (y - cell + .34) / H, .272, (cell - .78) / H]); v, t = curve(q['dir'], 'val_median'), curve(q['dir'], 'train_median'); x = np.arange(1, len(v) + 1)
            if t is not None: a.plot(x, t, color=ORANGE)
            a.plot(x, v, color=BLUE); a.set_ylim(.06, .25); a.set_yticks([.1, .15, .2]); a.set_yticklabels(['.10', '.15', '.20'] if c == 0 else []); a.set_xlim(.5, len(v) + .5); a.set_xticks([1, len(v) // 2, len(v)] if len(v) > 4 else x)
            a.text(0, 1.2, q['label'], transform=a.transAxes, weight='bold', va='bottom'); a.text(0, 1.045, q['what'], transform=a.transAxes, color=GREY, fontsize=8.5, va='bottom'); low = v[-1] > .148
            a.text(.04 if low else .98, .06 if low else .95, f'ends {v[-1]:.3f}'.replace('0.', '.') + ('' if t is None else ('  ' if low else '\n') + f'gap {max(0, v[-1] - t[-1]):.3f}'.replace('0.', '.')), transform=a.transAxes, ha='left' if low else 'right', va='bottom' if low else 'top', fontsize=8, linespacing=1.5)
        y -= cell
    h = [plt.Line2D([], [], color=BLUE), plt.Line2D([], [], color=ORANGE)]; f.legend(h, ['new hands', 'hands it trains on'], loc='center left', bbox_to_anchor=(-.005, 1 - .88 / H), frameon=False, fontsize=9, ncol=2, borderpad=0)
    f.savefig(out, dpi=200, facecolor='white')

if __name__ == '__main__':
    a = sys.argv[1:]; runs = json.load(open(a[1]))
    if a[0] == 'score': score(runs, a[2], a[3], a[4:])
    elif a[0] == 'curves': curves(runs, a[2])
