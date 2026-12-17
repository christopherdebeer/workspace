"""SIMCAP history-length experiment (2026-12-16): how much past does the single-sensor estimator need, and why?

python3 -I devtools/simcap-history.py DATA_DIR OUT.json VARIANT [epochs=20]
  DATA_DIR  a layout-benchmark layout folder (devtools/simcap-layoutbench-gen.mjs; for '+rig',
            devtools/simcap-history-rig.mjs written beside it) or a sequence-benchmark v1 folder
  VARIANT   a base and optional additions joined by '+':
    long      the benchmark's model: GRU over the whole session (30 s training crops, half from the session start)
    win<W>    the same network trained on W-second crops taken anywhere, its state reset at each; at test it sees
              exactly the last W seconds before each scored frame (a sliding window)
    +rig      also given the session's constants (ring mounts, sensor offset and gain, hand size, finger lengths) and
              each frame's Earth field in the sensor frame: everything in the reading but the fingers' own fields
    +rigc     (2026-12-17) the session's constants only, no Earth field
    +earth    (2026-12-17) each frame's Earth field in the sensor frame only, no constants
              SIMCAP_EARTH=.ref40 / .earthgyro2 … reads another 3-vector in its place (a reference magnetometer,
              a gyro-anchored Earth estimate: devtools/simcap-layoutbench-gen.mjs SIMCAP_REFMAG / SIMCAP_GYRO_ANCHOR)
    +sum      also given a slow, causal session summary: running mean and spread of the magnetometer and mean of
              the accelerometer since the session began, and the time since then (offsets and orientation, not pose)
Every variant has the same budget: 20 epochs, each 75 steps of 18 000 sample-timesteps (batch × crop), AdamW 2e-3
one-cycle, seed 1 (SIMCAP_TRAIN_SEED). Scored on the test split at every 10th frame (0.4 s) after the first second,
the same frames for every variant: flexion error, per finger and per motion family, 2σ coverage, direct fingertip
error. A 'long' model is also scored with its history cut to 1, 3, 10 and 30 s (SIMCAP_EVAL_WINDOWS).
SIMCAP_LOAD=<checkpoint.pt> scores a stored benchmark-trainer checkpoint (devtools/simcap-seqbench-train.py) instead.
"""
import sys, os, json, glob, time, math
import numpy as np, torch, torch.nn as nn

DATA, OUT, VARIANT = sys.argv[1], sys.argv[2], sys.argv[3]
EPOCHS = int(sys.argv[4]) if len(sys.argv) > 4 else 20
SEED = int(os.environ.get('SIMCAP_TRAIN_SEED', '1')); STRIDE = int(os.environ.get('SIMCAP_STRIDE', '10'))
torch.manual_seed(SEED); np.random.seed(SEED); torch.set_num_threads(int(os.environ.get('THREADS', '1')))
NOUT, HZ, BUDGET = 39, 25, 18000
base, *flags = VARIANT.split('+'); SUM = 'sum' in flags
RIGC, EARTH = 'rig' in flags or 'rigc' in flags, 'rig' in flags or 'earth' in flags; RIG = RIGC or EARTH
WIN = None if base == 'long' else int(base[3:]) * HZ
assert base == 'long' or base.startswith('win'), VARIANT

def load(split):
    metas = sorted(glob.glob(f'{DATA}/{split}-*.json')); X, Y, V, R, E, sess = [], [], [], [], [], []
    for m in metas:
        j = json.load(open(m)); b = m[:-5]; T = j['sessions'][0]['T']; S = len(j['sessions'])
        X.append(np.fromfile(b + '.X.f32', np.float32).reshape(S, T, 10)); Y.append(np.fromfile(b + '.Y.f32', np.float32).reshape(S, T, NOUT))
        V.append(np.fromfile(b + '.valid.u8', np.uint8).reshape(S, T)); sess += j['sessions']
        if RIG: R.append(np.fromfile(b + '.rig.f32', np.float32).reshape(S, -1)); E.append(np.fromfile(b + os.environ.get('SIMCAP_EARTH', '.earth') + '.f32', np.float32).reshape(S, T, 3))
    out = dict(X=np.concatenate(X), Y=np.concatenate(Y), V=np.concatenate(V), sess=sess)
    if RIG: out['R'] = np.concatenate(R); out['E'] = np.concatenate(E)
    return out

def inputs(d, rstats=None):
    X = d['X']; Z = [X[..., 0:3] / 100, X[..., 3:6] / 100, X[..., 6:9] / 9.81, X[..., 9:10]]
    if RIG:
        rm, rs = rstats; S, T = X.shape[:2]
        if RIGC: Z.append(np.broadcast_to(((d['R'] - rm) / rs)[:, None, :], (S, T, d['R'].shape[1])))
        if EARTH: Z.append(d['E'] / 100)
    if SUM:   # causal running statistics from the session start
        n = np.arange(1, X.shape[1] + 1, dtype=np.float64)[None, :, None]; m = X[..., 0:3] / 100.
        mean = np.cumsum(m, 1) / n; var = np.maximum(np.cumsum(m * m, 1) / n - mean ** 2, 0)
        Z += [mean, np.sqrt(var), np.cumsum(X[..., 6:9] / 9.81, 1) / n, np.broadcast_to(np.log1p(n / HZ) / 4, X.shape[:2] + (1,))]
    return torch.tensor(np.concatenate([np.asarray(z, np.float32) for z in Z], -1))

class Net(nn.Module):
    def __init__(s, nin, hidden=192):
        super().__init__()
        s.inp = nn.Sequential(nn.Linear(nin, 128), nn.GELU(), nn.Linear(128, 128), nn.GELU())
        s.gru = nn.GRU(128, hidden, num_layers=2, batch_first=True)
        s.head = nn.Sequential(nn.Linear(hidden, 192), nn.GELU(), nn.Linear(192, 5 + 5 + 19 + 15))
    def forward(s, x, h=None):
        y, h = s.gru(s.inp(x), h); o = s.head(y)
        return o[..., :5], o[..., 5:10].clamp(-9, 3), o[..., 10:29], o[..., 29:44], h

def frames_of(T): return np.arange(HZ, T, STRIDE)

def predict_at(net, X, L, K):
    """flexion mean, log-variance and standardised tips at frames K, each seeing the last L steps (L None: all history)"""
    S, T, _ = X.shape; mu = np.zeros((S, len(K), 5), np.float32); lv = np.zeros_like(mu); ti = np.zeros((S, len(K), 15), np.float32)
    with torch.no_grad():
        for i in range(0, S, 8):                                   # (whole-history outputs serve every frame with ≤ L of history)
            a, b, _, t, _ = net(X[i:i + 8]); sel = K if L is None else K[K < L]
            mu[i:i + 8, :len(sel)] = a[:, sel].numpy(); lv[i:i + 8, :len(sel)] = b[:, sel].numpy(); ti[i:i + 8, :len(sel)] = t[:, sel].numpy()
        if L is not None:
            late = np.nonzero(K >= L)[0]
            pairs = [(si, j) for si in range(S) for j in late]
            for c in range(0, len(pairs), 256):
                chunk = pairs[c:c + 256]
                w = torch.stack([X[si, K[j] - L + 1:K[j] + 1] for si, j in chunk])
                a, b, _, t, _ = net(w)
                for n, (si, j) in enumerate(chunk): mu[si, j] = a[n, -1].numpy(); lv[si, j] = b[n, -1].numpy(); ti[si, j] = t[n, -1].numpy()
    return mu, lv, ti

def pct(a, p): return None if len(a) == 0 else round(float(np.percentile(a, p)), 4)

def score(mu, lv, ti, d, K, tstats):
    Y = d['Y'][:, K]; V = d['V'][:, K] > 0; fams = np.array([s['family'] for s in d['sess']]); out = {}
    tm, ts = tstats
    for fam in ['all'] + sorted(set(fams)):
        m = V & (fams[:, None] == fam if fam != 'all' else np.ones_like(V))
        y, p = Y[..., :5][m], mu[m]; e = np.abs(p - y); sd = np.exp(lv[m] / 2)
        tp = ti[m] * ts + tm; dd = np.linalg.norm((tp - Y[..., 24:39][m]).reshape(-1, 5, 3), axis=-1)
        out[fam] = dict(median=pct(e, 50), p90=pct(e, 90), perFingerMedian=[pct(e[:, i], 50) for i in range(5)],
                        r2=[round(float(1 - ((p[:, i] - y[:, i]) ** 2).sum() / ((y[:, i] - y[:, i].mean()) ** 2).sum()), 3) for i in range(5)],
                        coverage2sd=round(float((e <= 2 * sd).mean()), 3), tipMeanMm=round(float(dd.mean()), 2), tipP90Mm=pct(dd.ravel(), 90), n=int(m.sum()))
    return out

t0 = time.time()
tr, va, te = load('train'), load('val'), load('test')
Ytr = tr['Y'].reshape(-1, NOUT)[tr['V'].ravel() > 0]
stats = [Ytr[:, 5:24].mean(0), Ytr[:, 5:24].std(0) + 1e-3, Ytr[:, 24:39].mean(0), Ytr[:, 24:39].std(0) + 1e-3]
rstats = (tr['R'].mean(0), tr['R'].std(0) + 1e-6) if RIG else None
Xtr, Xva, Xte = inputs(tr, rstats), inputs(va, rstats), inputs(te, rstats); NIN = Xtr.shape[-1]
for d in (tr, va, te): d.pop('X'); d.pop('E', None)
print('loaded', VARIANT, tuple(Xtr.shape), f'{time.time() - t0:.0f}s', flush=True)
jm, js, tm, ts = [torch.tensor(v) for v in stats]
Kva, Kte = np.arange(HZ, Xva.shape[1], 50), frames_of(Xte.shape[1])    # (validation, for picking the epoch: every 2 s)
log = []

if os.environ.get('SIMCAP_LOAD'):
    net = Net(NIN); ck = torch.load(os.environ['SIMCAP_LOAD']); net.load_state_dict(ck.get('state', ck)); log = [dict(loaded=os.environ['SIMCAP_LOAD'])]
else:
    net = Net(NIN); opt = torch.optim.AdamW(net.parameters(), 2e-3, weight_decay=1e-4)
    Ytr_t, Vtr = torch.tensor(tr['Y']), torch.tensor(tr['V']).float(); S, T = Xtr.shape[:2]
    L = 750 if WIN is None else WIN; B = BUDGET // L; steps = int(os.environ.get('SIMCAP_STEPS', '75'))
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, 2e-3, total_steps=EPOCHS * steps); best, best_state, first = 1e9, None, 0
    # (a checkpoint after every epoch: a restarted run resumes where it stopped, with the same random stream)
    CK = OUT.replace('.json', '.ckpt')
    if os.path.exists(CK):
        c = torch.load(CK, weights_only=False); net.load_state_dict(c['net']); opt.load_state_dict(c['opt']); sched.load_state_dict(c['sched'])
        best, best_state, log, first = c['best'], c['best_state'], c['log'], c['epoch'] + 1; torch.set_rng_state(c['rng']); print('resumed after epoch', c['epoch'], flush=True)
    for ep in range(first, EPOCHS):
        net.train(); te0 = time.time(); tot = 0
        for _ in range(steps):
            si = torch.randint(0, S, (B,))
            st = (torch.where(torch.rand(B) < .5, torch.zeros(B, dtype=torch.long), torch.randint(0, T - L + 1, (B,))) if WIN is None
                  else torch.randint(0, T - L + 1, (B,)))
            ar = st[:, None] + torch.arange(L)[None]; x = Xtr[si[:, None], ar]; y = Ytr_t[si[:, None], ar]; v = Vtr[si[:, None], ar]
            if WIN is not None: v = v * (torch.arange(L) >= min(5, L // 5)).float()[None]
            mu, lv, jo, ti, _ = net(x)
            nll = (.5 * (lv + (y[..., :5] - mu) ** 2 / lv.exp())).sum(-1)
            mse = ((jo - (y[..., 5:24] - jm) / js) ** 2).mean(-1) + ((ti - (y[..., 24:39] - tm) / ts) ** 2).mean(-1)
            l = ((nll + .5 * mse) * v).sum() / v.sum().clamp(min=1)
            opt.zero_grad(); l.backward(); nn.utils.clip_grad_norm_(net.parameters(), 1.0); opt.step(); sched.step(); tot += l.item()
        net.eval(); a, b, c = predict_at(net, Xva, WIN, Kva); vmed = score(a, b, c, va, Kva, (stats[2], stats[3]))['all']['median']
        log.append(dict(epoch=ep, train_loss=round(tot / steps, 4), val_median=vmed, seconds=round(time.time() - te0, 1))); print(VARIANT, log[-1], flush=True)
        if vmed < best: best = vmed; best_state = {k: v.clone() for k, v in net.state_dict().items()}
        torch.save(dict(net=net.state_dict(), opt=opt.state_dict(), sched=sched.state_dict(), best=best, best_state=best_state, log=log, epoch=ep, rng=torch.get_rng_state()), CK + '.tmp'); os.replace(CK + '.tmp', CK)
    net.load_state_dict(best_state); torch.save(dict(state=net.state_dict(), stats=[np.asarray(v).tolist() for v in stats], nin=NIN, variant=VARIANT), OUT.replace('.json', '.pt'))
net.eval()
windows = [WIN] if WIN is not None else [None if w == 'inf' else int(w) * HZ for w in os.environ.get('SIMCAP_EVAL_WINDOWS', '1,3,10,30,inf').split(',')]
results = {}
for L in windows:
    tw = time.time(); a, b, c = predict_at(net, Xte, L, Kte); key = 'all history' if L is None else f'{L // HZ} s'
    results[key] = score(a, b, c, te, Kte, (stats[2], stats[3])); r = results[key]['all']
    print('==', VARIANT, key, dict(median=r['median'], p90=r['p90'], tip=r['tipMeanMm'], fam={str(k): v['median'] for k, v in results[key].items() if k != 'all'}), f'{time.time() - tw:.0f}s', flush=True)
json.dump(dict(date='2026-12-16', data=DATA, variant=VARIANT, epochs=EPOCHS, seed=SEED, nin=NIN, budget='75 steps × 18 000 sample-timesteps per epoch',
               trainCrop=None if WIN is None else WIN // HZ, scoredFrames=f'every {STRIDE}th frame from 1 s, test split', counts=dict(train=len(tr['sess']), val=len(va['sess']), test=len(te['sess'])),
               results=results, log=log, seconds=round(time.time() - t0)), open(OUT, 'w'), indent=1)
print('done', round(time.time() - t0), 's')
