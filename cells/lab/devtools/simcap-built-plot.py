"""Plots for one simcap-built-run.py / simcap-modal.py job.

python3 devtools/simcap-built-plot.py OUT_DIR/JOB_NAME [plot dir]      (needs matplotlib)

curves.png    training loss, and validation error (with training error where it was logged), per pass, every seed
results.png   test error per arm and seed, paired differences with 95 % intervals, and error by finger
settling.png  test error by time since the session started (jobs whose sessions.json has by_time)
"""
import json, os, subprocess, sys, tempfile
import numpy as np, matplotlib
matplotlib.use('Agg'); import matplotlib.pyplot as plt; from matplotlib.ticker import MaxNLocator
D = sys.argv[1]; O = sys.argv[2] if len(sys.argv) > 2 else D; os.makedirs(O, exist_ok=True)
INK, INK2, GRID = '#191919', '#666666', '#e6e6e6'; COL = {1: '#257de0', 2: '#f47230'}; NAME = {1: 'one sensor', 2: 'two sensors'}
plt.rcParams.update({'font.size': 11, 'text.color': INK, 'axes.labelcolor': INK2, 'xtick.color': INK2, 'ytick.color': INK2, 'axes.edgecolor': GRID, 'axes.spines.top': False, 'axes.spines.right': False,
                     'axes.grid': True, 'grid.color': GRID, 'grid.linewidth': .8, 'axes.axisbelow': True, 'axes.titlelocation': 'left', 'axes.titlesize': 12, 'legend.frameon': False})
S = json.load(open(f'{D}/summary.json')); rows = S['arms']; pols = sorted({r['polarity'] for r in rows}); ns = sorted({r['sensors'] for r in rows}); f = lambda r: f"{D}/{r['polarity']}-{r['sensors']}s-seed{r['seed']}"
log = {(r['polarity'], r['sensors'], r['seed']): json.load(open(f(r) + '.json'))['trainingLogs']['still'] for r in rows}
save = lambda fig, n: (fig.savefig(f'{O}/{n}', dpi=170, facecolor='white', bbox_inches='tight'), plt.close(fig))

fig, ax = plt.subplots(2, len(pols), figsize=(5.2 * len(pols), 7.4), sharex=True, sharey='row', squeeze=False)
for c, p in enumerate(pols):
    for n in ns:
        L = [v for k, v in log.items() if k[:2] == (p, n)]
        for r, key in ((0, 'train_loss'), (1, 'val_median')):
            Y = np.array([[e[key] for e in l] for l in L]); x = np.arange(1, Y.shape[1] + 1)
            for y in Y: ax[r, c].plot(x, y, color=COL[n], lw=.8, alpha=.35)
            ax[r, c].plot(x, Y.mean(0), color=COL[n], lw=2, label=NAME[n] + (' (validation)' if r and 'train_median' in L[0][0] else ''))
            if r:
                for l, y in zip(L, Y): b = int(y.argmin()); ax[r, c].plot(b + 1, y[b], 'o', ms=7, color=COL[n], mec='white', mew=1.5)
        if 'train_median' in L[0][0]: ax[1, c].plot(x, np.mean([[e['train_median'] for e in l] for l in L], 0), color=COL[n], lw=1.6, ls=(0, (4, 2)), label=NAME[n] + ' (training)')
    ax[0, c].set_title(f'{p.capitalize()} polarity'); ax[1, c].set_xlabel('pass through the training data'); ax[1, c].xaxis.set_major_locator(MaxNLocator(integer=True))
for r in (0, 1):
    v = np.concatenate([[e[k] for e in l][min(1, len(l) - 1):] for l in log.values() for k in (('train_loss',), ('val_median', 'train_median'))[r] if k in l[0]]); pad = .06 * (v.max() - v.min() + 1e-6); ax[r, 0].set_ylim(v.min() - pad, v.max() + pad)
ax[0, 0].set_ylabel('training loss'); ax[1, 0].set_ylabel('median flexion error, validation'); ax[0, 0].legend(); ax[1, 0].legend()
fig.text(0, -.02, 'Bold: mean over seeds. Thin: each seed. Dots: the pass whose weights were kept (lowest validation error).', color=INK2, fontsize=9.5); fig.tight_layout(); save(fig, 'curves.png')

with tempfile.TemporaryDirectory() as t:
    subprocess.run([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'simcap-built-score.py'), D, f'{t}/r.json'], check=True, stdout=subprocess.DEVNULL); R = json.load(open(f'{t}/r.json'))
fig, ax = plt.subplots(1, 3, figsize=(16, 4.6), gridspec_kw=dict(width_ratios=[1, 1.15, 1.5]))
A = R['arms']; lab = [f"{a['polarity']}\n{NAME[a['sensors']]}" for a in A]; hi = max(max(a['per_seed']) for a in A)
for i, a in enumerate(A):
    ax[0].bar(i, a['median'], width=.55, color=COL[a['sensors']]); ax[0].plot([i] * len(a['per_seed']), a['per_seed'], 'o', ms=5, color=INK, mec='white', mew=1); ax[0].text(i, max(a['per_seed']) + .03 * hi, f"{a['median']:.3f}", ha='center')
ax[0].set_xticks(range(len(A)), lab, fontsize=9.5); ax[0].grid(axis='x', visible=False); ax[0].set_ylim(0, hi * 1.15); ax[0].set_title('Median flexion error on unseen hands\n(lower is better; dots are seeds)')
C = R['comparisons'][::-1]
for i, c in enumerate(C):
    ax[1].plot(c['ci95'], [i, i], color=INK2, lw=2); ax[1].plot(c['difference'], i, 'o', ms=9, color=INK, mec='white', mew=1.5); ax[1].text(c['difference'], i + .17, f"{c['difference']:+.3f}", ha='center')
ax[1].axvline(0, color=INK2, lw=1); ax[1].set_yticks(range(len(C)), [c['name'].replace(': ', '\n') for c in C], fontsize=9.5); ax[1].set_ylim(-.5, len(C) - .4); ax[1].grid(axis='y', visible=False)
ax[1].set_title('Paired differences, 95 % interval\n(left of zero: the first is better)')
F = list(A[0]['fingers']); w = .8 / len(A)
for i, a in enumerate(A): ax[2].bar(np.arange(5) + (i - (len(A) - 1) / 2) * w, [a['fingers'][k] for k in F], width=w * .88, color=COL[a['sensors']], alpha=1 if a['polarity'] == pols[0] else .5, label=lab[i].replace('\n', ', '))
ax[2].set_xticks(range(5), F); ax[2].grid(axis='x', visible=False); ax[2].set_title('Median error by finger\n'); ax[2].legend(fontsize=9, ncol=2, loc='upper center', bbox_to_anchor=(.5, -.09)); fig.tight_layout(); save(fig, 'results.png')

ses = {(r['polarity'], r['sensors'], r['seed']): json.load(open(f(r) + '.sessions.json')) for r in rows}
if all('by_time' in s for v in ses.values() for s in v if s):
    fig, ax = plt.subplots(1, len(pols), figsize=(5.2 * len(pols), 3.9), sharey=True, squeeze=False)
    for c, p in enumerate(pols):
        for n in ns:
            y = np.array([np.nanmean(np.array([s['by_time'] for s in v], float), 0) for k, v in ses.items() if k[:2] == (p, n)]); x = np.arange(y.shape[1]) * 5 + 2.5
            for q in y: ax[0, c].plot(x, q, color=COL[n], lw=.8, alpha=.35)
            ax[0, c].plot(x, y.mean(0), color=COL[n], lw=2, label=NAME[n])
        ax[0, c].set_title(f'{p.capitalize()} polarity'); ax[0, c].set_xlabel('seconds since the session started'); ax[0, c].set_ylim(0)
    ax[0, 0].set_ylabel('test error (session median)'); ax[0, 0].legend(); fig.tight_layout(); save(fig, 'settling.png')
