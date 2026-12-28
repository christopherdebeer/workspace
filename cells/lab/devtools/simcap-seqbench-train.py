"""SIMCAP sequence benchmark v1: train causal sequence models on raw device streams against ground truth, and score
them with the physics filter and a constant prior on the same held-out rigs.

python3 -I devtools/simcap-seqbench-train.py DATA_DIR OUT.json [variants=long,short,imuonly,randomonly] [epochs=12]

Data: devtools/simcap-seqbench-gen.mjs (train/val/test/null splits, disjoint rigs). Inputs per 25 Hz step: magnetometer
(µT), gyro (°/s), accelerometer (m/s²), rail flag. Nothing about the rig, the Earth field or the attitude is given.
Targets: five finger flexions (Gaussian mean and variance, so the model states its uncertainty), 19 joint angles and
five fingertip positions (squared error). Variants:
  long        GRU over the whole session from its start (causal, all history)
  short       the same network with 1 s of history (state reset; scored with a sliding 1 s window)
  imuonly     long, with the magnetometer and rail inputs zeroed (what the IMU alone carries)
  randomonly  long, trained on the random-motion family only (does a learned motion prior transfer?)
  still       long, plus a loss on the change of flexion, joints and tips over 0.2 s and 1 s (SIMCAP_STILL_WEIGHT, 1)
Scores (test rigs; valid frames after the first second): flexion error median/p90 pooled and per finger, R² per finger
against the family's own variance, middle/ring/little spread error, 2σ coverage, fingertip error (mm), and the null
paths (identical inputs, different hands).
"""
import sys, os, json, glob, time
import numpy as np, torch, torch.nn as nn

DATA, OUT = sys.argv[1], sys.argv[2]
VARIANTS = (sys.argv[3] if len(sys.argv) > 3 else 'long,short,imuonly,randomonly').split(',')
EPOCHS = int(sys.argv[4]) if len(sys.argv) > 4 else 12
SEED = int(os.environ.get('SIMCAP_TRAIN_SEED', '1'))
STILL_WEIGHT = float(os.environ.get('SIMCAP_STILL_WEIGHT', '1'))   # variant 'still': weight of the temporal-change loss
# SIMCAP_BETA (2026-12-24, default 0: the plain Gaussian loss): beta-NLL, Seitzer et al., ICLR 2022. Each reading's loss is weighted by its
# predicted variance to this power (no gradient through the weight), so readings the model calls uncertain are not ignored. Weights are
# scaled to average 1 in a batch, to keep the balance with the other losses. Training only: val_loss stays the plain loss.
BETA = float(os.environ.get('SIMCAP_BETA', '0'))
# Checkpoints and branches (2026-12-26; every default leaves an earlier command unchanged):
# SIMCAP_KEEP=DIR    after every pass: DIR/pass-NN.pt, the weights with that pass's scores, and DIR/last.pt, everything needed to go on exactly
#                    (weights, optimiser, learning-rate schedule, random state, log). A second start with the same settings goes on from last.pt.
#                    Every SIMCAP_KEEP_FULL (5) passes the full state is kept too, as DIR/full-NN.pt, to branch from while the steps are still large.
# SIMCAP_FROM=X.pt   start from those weights (and their target scales) with a new schedule: a branch. Any stored model works. If the file is a
#                    full state its optimiser's averages come along; else the optimiser starts empty, which SIMCAP_WARM's slow start allows for.
# SIMCAP_WARM=.3     share of the run spent raising the learning rate to its peak
# SIMCAP_MIX=wide=.75,random=.1,sparse=.1,structured=.05   share of sessions drawn from each family (default: as they come)
# SIMCAP_WHOLE=0     weight of a whole-hand term: a soft count of readings with any finger more than .2 out
# SIMCAP_PICK=median|all5   the validation score that decides which pass is kept as the model
# SIMCAP_BRANCHES=F.json    [{"name", "still_weight", "mix", "whole", "beta", "epochs", "lr", "warm", "from"}, …]: one after another on data loaded once, each from the
#                    same random state. Branch b writes OUT@b.json and its files, and keeps its checkpoints in SIMCAP_KEEP/b
torch.manual_seed(SEED); np.random.seed(SEED); torch.set_num_threads(int(os.environ.get('THREADS', '4')))
# SIMCAP_DEVICE=cpu|mps|cuda (2026-12-18): where the network runs; data stay in CPU memory and batches are copied over.
# Default cpu, so every earlier command reproduces unchanged. SIMCAP_BATCH overrides the long-crop batch (24) and
# SIMCAP_LR the peak one-cycle learning rate (2e-3). On a GPU the training split is held on the device.
LR = float(os.environ.get('SIMCAP_LR', '2e-3'))
KEEP, KEEP_FULL, FROM, WARM, PICK = os.environ.get('SIMCAP_KEEP', ''), int(os.environ.get('SIMCAP_KEEP_FULL', '5')), os.environ.get('SIMCAP_FROM', ''), float(os.environ.get('SIMCAP_WARM', '.3')), os.environ.get('SIMCAP_PICK', 'median')
MIX, WHOLE = os.environ.get('SIMCAP_MIX', ''), float(os.environ.get('SIMCAP_WHOLE', '0')); assert PICK in ('median', 'all5')
def settings(): return dict(epochs=EPOCHS, seed=SEED, lr=LR, warm=WARM, batch=os.environ.get('SIMCAP_BATCH', '24'), still_weight=STILL_WEIGHT, beta=BETA, mix=MIX, whole=WHOLE, start='/'.join(FROM.split('/')[-3:]), pick=PICK)
def put(obj, path): os.makedirs(os.path.dirname(path), exist_ok=True); torch.save(obj, path + '.tmp'); os.replace(path + '.tmp', path)   # never half a file
DEV = torch.device(os.environ.get('SIMCAP_DEVICE', 'cpu'))
# SIMCAP_EXTRA=ref20[,ref40] (2026-12-18): extra magnetometers on the package (layoutbench-gen SIMCAP_REFMAG), read
# from <shard>.ref<D>.f32 [S,T,3] µT and appended to the 10 inputs (scaled like the palm sensor). For controls only:
# the final hardware is one sensor.
EXTRA = [e for e in os.environ.get('SIMCAP_EXTRA', '').split(',') if e]
# SIMCAP_EXTRA=rig (2026-12-18): the session's rig descriptor (devtools/simcap-rig-descriptor.mjs, <shard>.rig.f32 [S,32],
# already scaled) repeated on every frame: the rig-knowledge ladder's "exact rig" condition. Combines with refs.
WIDTH = {'rig': 32}; NIN, NOUT, HZ = 10 + sum(WIDTH.get(e, 3) for e in EXTRA), 39, 25
# Rig-aware training (2026-12-18, Mac study), both opt-in:
# SIMCAP_RIG_AUX=w   an auxiliary head predicts the 32-number rig descriptor on every frame (MSE, weight w), from the
#                    streams alone: "explicit rig reconstruction". Test estimates → OUT-<variant>.rigpred.f32 [S,T,32].
# SIMCAP_RIG_DROP=pe,pn  with SIMCAP_EXTRA=rig: per training crop the rig input is exact (pe), exact + N(0,
#                    SIMCAP_RIG_NOISE=.5) (pn) or withheld (zeros), with a known/unknown flag appended to the inputs.
# SIMCAP_RIG_TEST=exact|blind|<file [S,T,32] f32>  rig input at test (default exact); validation uses SIMCAP_RIG_VAL
#                    (default blind when SIMCAP_RIG_DROP is set, else exact). A file feeds e.g. a causal estimate.
RIG_AUX = float(os.environ.get('SIMCAP_RIG_AUX', '0'))
RIG_DROP = [float(v) for v in os.environ['SIMCAP_RIG_DROP'].split(',')] if os.environ.get('SIMCAP_RIG_DROP') else None
RIG_NOISE = float(os.environ.get('SIMCAP_RIG_NOISE', '.5'))
# SIMCAP_TELL=setup (2026-12-24): built-device sessions only. Every frame is also given the session's exact set-up, 57 numbers from
#                    devtools/simcap-setup-vector.mjs. Held once per session and spread over its frames a batch at a time.
TELL = os.environ.get('SIMCAP_TELL', '') == 'setup'; NTELL = 57 if TELL else 0; NIN += NTELL
def setup_vectors(meta, seeds):
    import subprocess
    o = {k: meta.get(k, d) for k, d in (('polarity', 'aligned'), ('puck', ''), ('setup', []), ('without', []), ('seat', ''), ('fit', ''), ('place', ''), ('hand', None))}
    r = subprocess.run(['node', '--no-warnings', os.path.join(os.environ.get('SIMCAP_DEVTOOLS') or os.path.dirname(os.path.abspath(sys.argv[0])), 'simcap-setup-vector.mjs')], input=json.dumps(dict(options=o, seeds=seeds)).encode(), stdout=subprocess.PIPE, check=True)
    return np.frombuffer(r.stdout, '<f4').reshape(len(seeds), NTELL).copy()
def told(Z, C):
    """normalised inputs [S,T,10], with the set-up [S,57] on every frame if the model is told it"""
    return Z if C is None else np.concatenate([Z, np.repeat(C[:, None], Z.shape[1], 1)], -1)
if RIG_DROP: assert 'rig' in EXTRA, 'SIMCAP_RIG_DROP needs SIMCAP_EXTRA=rig'; NIN += 1
FINGERS = ['thumb', 'index', 'middle', 'ring', 'little']

def load_fast(split, readers=int(os.environ.get('SIMCAP_READERS', '16'))):
    """load() for the plain 10 inputs: the shards are read side by side, straight into arrays made once. On Modal's volume one at a
    time took 23 of bet 10's 37 paid minutes (2026-12-24). Side by side is no faster on files nobody has read yet: 23 minutes again in bet 14"""
    from concurrent.futures import ThreadPoolExecutor
    metas = sorted(glob.glob(f'{DATA}/{split}-*.json'))
    with ThreadPoolExecutor(readers) as ex:
        metaj = list(ex.map(lambda m: json.load(open(m)), metas)); J = [j['sessions'] for j in metaj]; at = np.cumsum([0] + [len(j) for j in J]); n, T = int(at[-1]), J[0][0]['T']; b3 = os.path.exists(metas[0][:-5] + '.b3nominal.f32')
        parts = [('X', '.X.f32', 10, np.float32), ('Y', '.Y.f32', NOUT, np.float32), ('V', '.valid.u8', 0, np.uint8)] + ([('b3nominal', '.b3nominal.f32', 5, np.float32), ('b3exact', '.b3exact.f32', 5, np.float32)] if b3 else [])
        out = {k: np.empty((n, T, w) if w else (n, T), t) for k, _, w, t in parts}
        began, limit = time.time(), float(os.environ.get('SIMCAP_LOAD_LIMIT', '0'))       # seconds: stop before paying a GPU to wait for slow files
        def read(i):
            if limit and time.time() - began > limit: raise RuntimeError(f'data still loading after {limit:.0f} s')
            for k, e, _, t in parts: v = out[k][at[i]:at[i + 1]]; v[...] = np.fromfile(metas[i][:-5] + e, t).reshape(v.shape)
        list(ex.map(read, range(len(metas))))
    sess = [s for j in J for s in j]
    if TELL: out['C'] = setup_vectors(metaj[0], [s['seed'] for s in sess])
    return dict(out, sess=sess)

def load(split):
    if not EXTRA and not RIG_AUX: return load_fast(split)
    assert not TELL, 'SIMCAP_TELL needs the plain inputs'
    metas = sorted(glob.glob(f'{DATA}/{split}-*.json')); X, Y, V, B3n, B3e, sess, R = [], [], [], [], [], [], []
    for m in metas:
        j = json.load(open(m)); base = m[:-5]; T = j['sessions'][0]['T']; S = len(j['sessions'])
        X.append(np.concatenate([np.fromfile(base + '.X.f32', np.float32).reshape(S, T, 10)] + [np.repeat(np.fromfile(f'{base}.{e}.f32', np.float32).reshape(S, 1, WIDTH[e]), T, 1) if e in WIDTH else np.fromfile(f'{base}.{e}.f32', np.float32).reshape(S, T, 3) for e in EXTRA], -1)); Y.append(np.fromfile(base + '.Y.f32', np.float32).reshape(S, T, NOUT))
        V.append(np.fromfile(base + '.valid.u8', np.uint8).reshape(S, T)); sess += j['sessions']
        if RIG_AUX: R.append(np.fromfile(base + '.rig.f32', np.float32).reshape(S, 32))
        if os.path.exists(base + '.b3nominal.f32'):
            B3n.append(np.fromfile(base + '.b3nominal.f32', np.float32).reshape(S, T, 5)); B3e.append(np.fromfile(base + '.b3exact.f32', np.float32).reshape(S, T, 5))
    out = dict(X=np.concatenate(X), Y=np.concatenate(Y), V=np.concatenate(V), sess=sess)
    if B3n: out['b3nominal'] = np.concatenate(B3n); out['b3exact'] = np.concatenate(B3e)
    if R: out['R'] = np.concatenate(R)
    return out

EXTRA_SPANS = [(e, 10 + sum(WIDTH.get(x, 3) for x in EXTRA[:i]), WIDTH.get(e, 3)) for i, e in enumerate(EXTRA)]

def norm_in(X, imuonly=False):
    Z = np.concatenate([X[..., 0:3] / 100, X[..., 3:6] / 100, X[..., 6:9] / 9.81, X[..., 9:10], *[X[..., o:o + w] / (1 if e in WIDTH else 100) for e, o, w in EXTRA_SPANS]], -1).astype(np.float32)
    if imuonly: Z[..., 0:3] = 0; Z[..., 9] = 0
    if RIG_DROP: Z = np.concatenate([Z, np.ones_like(Z[..., :1])], -1)
    return Z

RIG_SPAN = next(((o, w) for e, o, w in EXTRA_SPANS if e == 'rig'), None)
def rig_mode(Z, mode):
    """set the rig input of normalised inputs Z [S,T,NIN] to exact (unchanged), blind (zeros, flag 0) or a file's estimate"""
    if RIG_SPAN is None or mode == 'exact': return Z
    Z = Z.copy(); o, w = RIG_SPAN
    if mode == 'blind': Z[..., o:o + w] = 0; flag = 0
    else: Z[..., o:o + w] = np.fromfile(mode, '<f4').reshape(*Z.shape[:2], w); flag = 1
    if RIG_DROP: Z[..., -1] = flag
    return Z

class Net(nn.Module):
    def __init__(s, hidden=int(os.environ.get('SIMCAP_HIDDEN', '192'))):   # SIMCAP_HIDDEN: GRU width (capacity arm)
        super().__init__()
        s.inp = nn.Sequential(nn.Linear(NIN, 128), nn.GELU(), nn.Linear(128, 128), nn.GELU())
        s.gru = nn.GRU(128, hidden, num_layers=2, batch_first=True)
        s.head = nn.Sequential(nn.Linear(hidden, 192), nn.GELU(), nn.Linear(192, 5 + 5 + 19 + 15 + (32 if RIG_AUX else 0)))
    def forward(s, x, h=None):
        y, h = s.gru(s.inp(x), h); o = s.head(y); s.rig = o[..., 44:]
        return o[..., :5], o[..., 5:10].clamp(-9, 3), o[..., 10:29], o[..., 29:44], h

ON_DEVICE = {} if os.environ.get('SIMCAP_BRANCHES') else None
def train_variant(name, tr, va, stats):
    imu = name == 'imuonly'; short = name == 'short'; still = name == 'still'
    idx = np.arange(len(tr['sess'])) if name != 'randomonly' else np.array([i for i, s in enumerate(tr['sess']) if s['family'] == 'random'])
    key = (imu, name == 'randomonly')
    if ON_DEVICE and key in ON_DEVICE: Xtr, Ytr, Vtr = ON_DEVICE[key]           # the next branch: already there
    else: Xtr = torch.from_numpy(norm_in(tr['X'][idx], imu)); Ytr = torch.from_numpy(tr['Y'][idx]); Vtr = torch.tensor(tr['V'][idx]).float()
    if DEV.type != 'cpu': Xtr, Ytr, Vtr = Xtr.to(DEV), Ytr.to(DEV), Vtr.to(DEV)
    if ON_DEVICE is not None: ON_DEVICE[key] = Xtr, Ytr, Vtr
    Rtr = torch.tensor(tr['R'][idx]).to(Xtr.device) if RIG_AUX else None
    Ctr = torch.from_numpy(tr['C'][idx]).to(Xtr.device) if TELL else None
    spread = lambda x, i: x if Ctr is None else torch.cat([x, Ctr[i][:, None].expand(-1, x.shape[1], -1)], -1)
    Xva = torch.tensor(rig_mode(told(norm_in(va['X'], imu), va.get('C')), os.environ.get('SIMCAP_RIG_VAL', 'blind' if RIG_DROP else 'exact'))); Yva = torch.tensor(va['Y']); Vva = torch.tensor(va['V']).float()
    jm, js, tm, ts = [torch.tensor(v).to(DEV) for v in stats]
    net = Net().to(DEV); opt = torch.optim.AdamW(net.parameters(), LR, weight_decay=1e-4); src = torch.load(FROM, map_location=DEV, weights_only=False) if FROM else None
    if src: net.load_state_dict(src['state']); torch.manual_seed(SEED)
    S, T = Xtr.shape[:2]; L = 25 if short else 750; B = 256 if short else int(os.environ.get('SIMCAP_BATCH', '24'))
    steps_per_epoch = max(1, (S * T) // (B * L)); sched = torch.optim.lr_scheduler.OneCycleLR(opt, LR, total_steps=EPOCHS * steps_per_epoch, pct_start=WARM)
    if src and 'opt' in src: opt.load_state_dict(dict(state=src['opt']['state'], param_groups=opt.state_dict()['param_groups']))      # its averages, this run's schedule
    fam = np.array([s['family'] for s in tr['sess']])[idx]; pickp = None
    if MIX: want = {k: float(v) for k, v in (q.split('=') for q in MIX.split(','))}; pickp = torch.tensor([want.get(f, 0) / max(1, (fam == f).sum()) for f in fam], dtype=torch.float); assert abs(float(pickp.sum()) - 1) < 1e-3, 'SIMCAP_MIX must name families that are in the data and add up to 1'
    def loss_fn(x, y, v, r=None, part=None):
        mu, lv, jo, ti, _ = net(x)
        nll = .5 * (lv + (y[..., :5] - mu) ** 2 / lv.exp())
        if BETA and net.training: w = (BETA * lv.detach()).exp(); nll = nll * w / ((w * v[..., None]).sum() / (5 * v.sum()).clamp(min=1)).clamp(min=1e-6)
        nll = nll.sum(-1)
        mse = ((jo - (y[..., 5:24] - jm) / js) ** 2).mean(-1) + ((ti - (y[..., 24:39] - tm) / ts) ** 2).mean(-1)
        if RIG_AUX: mse = mse + 2 * RIG_AUX * ((net.rig - r[:, None]) ** 2).mean(-1)
        base = ((nll + .5 * mse) * v).sum() / v.sum().clamp(min=1)
        if part is not None: n = v.sum().clamp(min=1); part['bend'] = float((nll * v).sum() / n); part['shape'] = float((.5 * mse * v).sum() / n)
        if WHOLE and net.training: w = (((mu - y[..., :5]).abs() + 1e-4) ** 8).sum(-1) ** .125; base = base + WHOLE * (torch.sigmoid((w - .2) / .07) * v).sum() / v.sum().clamp(min=1)
        if not still: return base
        # still: also match how the hand changes, over 0.2 s and 1 s: the predicted change of flexion, joints and tips
        # (standardised) against the true change, so a finger that is not moving is not drawn moving
        pj, pt = jo, ti; yj, yt = (y[..., 5:24] - jm) / js, (y[..., 24:39] - tm) / ts; yf = y[..., :5]
        tl = 0
        for d in (5, 25):
            w = v[:, d:] * v[:, :-d]
            e = (((mu[:, d:] - mu[:, :-d]) - (yf[:, d:] - yf[:, :-d])) ** 2).mean(-1) / .01 \
                + (((pj[:, d:] - pj[:, :-d]) - (yj[:, d:] - yj[:, :-d])) ** 2).mean(-1) + (((pt[:, d:] - pt[:, :-d]) - (yt[:, d:] - yt[:, :-d])) ** 2).mean(-1)
            tl = tl + (e * w).sum() / w.sum().clamp(min=1)
        if part is not None: part['steady'] = float(tl)
        return base + STILL_WEIGHT * tl
    best, best_state, log, first = 1e9, None, [], 0; vfam = [s['family'] for s in va['sess']]
    if KEEP and os.path.exists(f'{KEEP}/last.pt'):                         # stopped part way: go on exactly where it was
        c = torch.load(f'{KEEP}/last.pt', map_location='cpu', weights_only=False); assert c['settings'] == settings(), f'{KEEP} holds another run: {c["settings"]}'
        net.load_state_dict(c['state']); opt.load_state_dict(c['opt']); sched.load_state_dict(c['sched']); best, best_state, log, first = c['best'], c['best_state'], c['log'], c['epoch'] + 1
        torch.set_rng_state(c['rng']); print('going on after pass', first, 'of', EPOCHS, flush=True)
    for ep in range(first, EPOCHS):
        net.train(); t0 = time.time(); tot = 0; norms = []
        for _ in range(steps_per_epoch):
            si = (torch.randint(0, S, (B,)) if pickp is None else torch.multinomial(pickp, B, replacement=True)).to(Xtr.device)
            # long: crops of 30 s, half of them from the session start (so the open-hand start is learnt) and half
            # mid-session (so the state does not rely on it); short: 1 s crops anywhere
            if short: st = torch.randint(0, T - L + 1, (B,))
            else: st = torch.where(torch.rand(B) < .5, torch.zeros(B, dtype=torch.long), torch.randint(0, T - L + 1, (B,)))
            ar = (st[:, None] + torch.arange(L)[None]).to(Xtr.device)
            x = spread(Xtr[si[:, None], ar], si).to(DEV); y = Ytr[si[:, None], ar].to(DEV); v = Vtr[si[:, None], ar].to(DEV)
            if short: v = v * (torch.arange(L, device=DEV) >= 5).float()[None]
            if RIG_DROP:                         # per crop: exact, noisy or withheld rig input, and its flag
                o, w = RIG_SPAN; u = torch.rand(B, 1, 1, device=DEV); keep = (u < RIG_DROP[0] + RIG_DROP[1]).float()
                noisy = ((u >= RIG_DROP[0]) & (u < RIG_DROP[0] + RIG_DROP[1])).float()
                x = x.clone(); x[..., o:o + w] = (x[..., o:o + w] + noisy * RIG_NOISE * torch.randn(B, 1, w, device=DEV)) * keep; x[..., -1:] = keep.expand(B, L, 1)
            l = loss_fn(x, y, v, Rtr[si].to(DEV) if RIG_AUX else None); opt.zero_grad(); l.backward(); norms.append(nn.utils.clip_grad_norm_(net.parameters(), 1.0).detach()); opt.step(); sched.step(); tot += l.item()
        net.eval()
        with torch.no_grad():
            mu, sd = predict(net, Xva, short)
            e = (mu - Yva[..., :5].numpy()); m = (Vva.numpy() > 0); m[:, :HZ] = False
            vmed = float(np.median(np.abs(e[m])))
            # tracked, never used for selection (2026-12-23): the validation loss, and the error on a fixed sample of
            # training sessions in the same units as val_median, so overfitting shows as the two errors parting
            parts = []; pf = lambda: parts.append({}) or parts[-1]
            vloss = float(np.mean([loss_fn(Xva[i:i + 16].to(DEV), Yva[i:i + 16].to(DEV), Vva[i:i + 16].to(DEV), part=pf()).item() for i in range(0, len(Xva), 16)])) if not (short or RIG_AUX) else None
            wv = np.abs(e).max(-1); fm = {f: m & np.array([g == f for g in vfam])[:, None] for f in sorted(set(vfam))}; whole = dict(val_all5=round(float((wv[m] < .2).mean()), 4), val_worst=round(float(np.median(wv[m])), 4), val_all5_by=({f: round(float((wv[k] < .2).mean()), 4) for f, k in fm.items() if k.any()}), val_parts={k: round(float(np.mean([q[k] for q in parts])), 4) for k in (parts[0] if parts else {})})
            k = np.unique(np.linspace(0, S - 1, min(S, len(Xva))).astype(int)); kt = torch.tensor(k).to(Xtr.device)
            mt, _ = predict(net, spread(Xtr[kt], kt), short); mk = Vtr[kt].cpu().numpy() > 0; mk[:, :HZ] = False
            tmed = float(np.median(np.abs(mt - Ytr[kt][..., :5].cpu().numpy())[mk]))
        log.append(dict(epoch=ep, train_loss=round(tot / steps_per_epoch, 4), val_median=round(vmed, 4), val_loss=None if vloss is None else round(vloss, 4), train_median=round(tmed, 4), grad_norm=[round(float(q), 3) for q in torch.quantile(torch.stack(norms).float().cpu(), torch.tensor([.5, .9, 1.]))], clipped=round(float((torch.stack(norms) > 1).float().mean()), 3), lr=sched.get_last_lr()[0], **whole, seconds=round(time.time() - t0, 1)))
        print(name, log[-1], flush=True); now = vmed if PICK == 'median' else -whole['val_all5']
        if now < best: best = now; best_state = {k: v.detach().cpu().clone() for k, v in net.state_dict().items()}
        if KEEP:
            cpu = lambda: {k: v.detach().cpu().clone() for k, v in net.state_dict().items()}; st = [np.asarray(v).tolist() for v in stats]; full = dict(state=cpu(), stats=st, opt=opt.state_dict(), sched=sched.state_dict(), rng=torch.get_rng_state(), best=best, best_state=best_state, log=log, epoch=ep, settings=settings())
            put(dict(state=full['state'], stats=st, log=log[-1], epoch=ep, settings=settings()), f'{KEEP}/pass-{ep + 1:02d}.pt'); put(full, f'{KEEP}/last.pt')
            if (ep + 1) % KEEP_FULL == 0 or ep + 1 == EPOCHS: put(full, f'{KEEP}/full-{ep + 1:02d}.pt')
    net.load_state_dict(best_state)
    return net, log

def predict(net, X, short, chunk=16):
    """flexion mean and sd for whole sessions; short: each step sees only the last 25 steps"""
    mus, sds = [], []
    with torch.no_grad():
        for i in range(0, len(X), chunk):
            x = X[i:i + chunk].to(DEV)
            if not short:
                mu, lv, *_ = net(x); mus.append(mu.cpu().numpy()); sds.append((lv / 2).exp().cpu().numpy()); continue
            Sx, T, _ = x.shape; pad = torch.cat([x[:, :1].expand(Sx, 24, NIN), x], 1)
            w = pad.unfold(1, 25, 1).permute(0, 1, 3, 2).reshape(Sx * T, 25, NIN)
            mu, lv, *_ = net(w); mus.append(mu[:, -1].reshape(Sx, T, 5).cpu().numpy()); sds.append((lv[:, -1] / 2).exp().reshape(Sx, T, 5).cpu().numpy())
    return np.concatenate(mus), np.concatenate(sds)

def predict_tips(net, X):
    with torch.no_grad(): return np.concatenate([net(X[i:i + 16].to(DEV))[3].cpu().numpy() for i in range(0, len(X), 16)])

def pct(a, p): return None if len(a) == 0 else round(float(np.percentile(a, p)), 4)

def score(mu, sd, te, fams, tips=None, stats=None):
    Y, V = te['Y'], te['V'] > 0; V = V.copy(); V[:, :HZ] = False
    out = {}
    for fam in ['all'] + sorted(set(fams)):
        sel = np.array([fam == 'all' or f == fam for f in fams]); m = V & sel[:, None]
        y = Y[..., :5][m]; p = mu[m]; e = np.abs(p - y)
        r = dict(median=pct(e, 50), p90=pct(e, 90), perFingerMedian=[pct(e[:, i], 50) for i in range(5)],
                 r2=[round(float(1 - ((p[:, i] - y[:, i]) ** 2).sum() / ((y[:, i] - y[:, i].mean()) ** 2).sum()), 3) for i in range(5)])
        sy = y[:, 2:5] - y[:, 2:5].mean(1, keepdims=True); sp = p[:, 2:5] - p[:, 2:5].mean(1, keepdims=True); r['spreadMedian'] = pct(np.abs(sp - sy), 50)
        if sd is not None: r['coverage2sd'] = round(float((e <= 2 * sd[m]).mean()), 3)
        if tips is not None:
            tm, ts = stats[2], stats[3]; tp = tips[m] * ts + tm; tt = Y[..., 24:39][m]
            d = np.linalg.norm((tp - tt).reshape(-1, 5, 3), axis=-1); r['tipMeanMm'] = round(float(d.mean()), 2); r['tipP90Mm'] = pct(d.ravel(), 90)
        out[fam] = r
    return out

t0 = time.time()
tr, va, te = load('train'), load('val'), load('test'); nu = load('null') if glob.glob(f'{DATA}/null-*.json') else None
print('loaded', tr['X'].shape, va['X'].shape, te['X'].shape, f'{time.time() - t0:.1f}s', flush=True)
def moments(tr, chunk=400):
    """mean and sd of each target over the valid training frames, summed in float64 a few sessions at a time (2026-12-24: float32 sums
    down a column drift past some 10 M frames, by 3 % at 12 800 sessions, and stall altogether at 51 200)"""
    n, a, b = 0, np.zeros(NOUT), np.zeros(NOUT); at = range(0, len(tr['Y']), chunk); pick = lambda i: tr['Y'][i:i + chunk][tr['V'][i:i + chunk] > 0].astype(np.float64)
    for i in at: y = pick(i); n += len(y); a += y.sum(0)
    a /= n
    for i in at: b += ((pick(i) - a) ** 2).sum(0)
    return a.astype(np.float32), np.sqrt(b / n).astype(np.float32)
YM, YS = moments(tr)
stats = [YM[5:24], YS[5:24] + 1e-3, YM[24:39], YS[24:39] + 1e-3]
fams = [s['family'] for s in te['sess']]
results = {'prior': score(np.broadcast_to(YM[:5], te['Y'][..., :5].shape), np.broadcast_to(YS[:5], te['Y'][..., :5].shape), te, fams,
                          tips=np.zeros(te['Y'][..., 24:39].shape, np.float32), stats=stats),
           **({'b3_nominal': score(te['b3nominal'], None, te, fams), 'b3_exact_rig': score(te['b3exact'], None, te, fams)} if 'b3nominal' in te else {})}
def run():
    global stats
    if FROM: stats = [np.array(v, np.float32) for v in torch.load(FROM, map_location='cpu', weights_only=False)['stats']]          # the scales its outputs were trained in
    logs, nulls = {}, {}
    for name in VARIANTS:
        if os.environ.get('SIMCAP_LOAD'):            # score an existing checkpoint instead of training (same data, same stats)
            net = Net().to(DEV); ck = torch.load(os.environ['SIMCAP_LOAD'], map_location=DEV); net.load_state_dict(ck.get('state', ck)); net.eval(); logs[name] = [dict(loaded=os.environ['SIMCAP_LOAD'])]
        else:
            net, logs[name] = train_variant(name, tr, va, stats)
        Xte = torch.tensor(rig_mode(told(norm_in(te['X'], name == 'imuonly'), te.get('C')), os.environ.get('SIMCAP_RIG_TEST', 'exact'))); short = name == 'short'
        mu, sd = predict(net, Xte, short)
        results[name] = score(mu, sd, te, fams, tips=None if short else predict_tips(net, Xte), stats=stats)
        if nu is not None and name in ('long', 'randomonly'):
            Xn = torch.tensor(norm_in(nu['X'])); mn, sn = predict(net, Xn, False); rows = []
            for i in range(0, len(nu['sess']), 2):
                k = nu['sess'][i]['T'] - 1; ya, yb = nu['Y'][i, k, :5], nu['Y'][i + 1, k, :5]
                rows.append(dict(seed=nu['sess'][i]['seed'], maxInputDiff=round(float(np.abs(nu['X'][i, :, :3] - nu['X'][i + 1, :, :3]).max()), 3),
                                 truthGap=np.round(yb - ya, 3).tolist(), estimateGap=np.round(mn[i + 1, k] - mn[i, k], 4).tolist(),
                                 errB=np.round(mn[i + 1, k] - yb, 3).tolist(), sdB=np.round(sn[i + 1, k], 3).tolist()))
            nulls[name] = rows
        if not os.environ.get('SIMCAP_LOAD'): torch.save(dict(state={k: v.cpu() for k, v in net.state_dict().items()}, stats=[np.asarray(v).tolist() for v in stats]), OUT.replace('.json', f'-{name}.pt'))
        if not short:                                # test predictions for devtools/simcap-seqbench-score.mjs: [S,T,44] flexion mean, sd, joints (°), tips (mm)
            with torch.no_grad(): o = [[t.cpu() for t in net(Xte[i:i + 16].to(DEV))[:4]] for i in range(0, len(Xte), 16)]
            mu_ = np.concatenate([a[0].numpy() for a in o]); sd_ = np.concatenate([(a[1] / 2).exp().numpy() for a in o])
            jo_ = np.concatenate([a[2].numpy() for a in o]) * stats[1] + stats[0]; ti_ = np.concatenate([a[3].numpy() for a in o]) * stats[3] + stats[2]
            np.concatenate([mu_, sd_, jo_, ti_], -1).astype('<f4').tofile(OUT.replace('.json', f'-{name}.pred.f32'))
            if RIG_AUX:
                with torch.no_grad(): rp = [(net(Xte[i:i + 16].to(DEV)), net.rig.cpu().numpy())[1] for i in range(0, len(Xte), 16)]
                np.concatenate(rp).astype('<f4').tofile(OUT.replace('.json', f'-{name}.rigpred.f32'))
        a = results[name]['all']; print('==', name, a, flush=True)
        json.dump(dict(date='2026-12-16', data=DATA, variants=VARIANTS, epochs=EPOCHS, seed=SEED, model='input MLP 10-128-128, GRU 2×192, head 192 → flexion mean+log-variance (Gaussian NLL), 19 joints and 15 tip coordinates (MSE, standardised); AdamW 2e-3 one-cycle, grad clip 1',
                       counts=dict(train=len(tr['sess']), val=len(va['sess']), test=len(te['sess'])), results=results, nullPaths=nulls, trainingLogs=logs,
                       seconds=round(time.time() - t0), device=str(DEV), threads=torch.get_num_threads(), batch=int(os.environ.get('SIMCAP_BATCH', '24')), lr=LR, settings=settings()), open(OUT, 'w'), indent=1)

branches = json.load(open(os.environ['SIMCAP_BRANCHES'])) if os.environ.get('SIMCAP_BRANCHES') else None
if not branches: run()
else:
    base = dict(OUT=OUT, KEEP=KEEP, STILL_WEIGHT=STILL_WEIGHT, MIX=MIX, WHOLE=WHOLE, BETA=BETA, EPOCHS=EPOCHS, LR=LR, WARM=WARM, FROM=FROM); key = dict(still_weight='STILL_WEIGHT', mix='MIX', whole='WHOLE', beta='BETA', epochs='EPOCHS', lr='LR', warm='WARM'); own, res0 = stats, dict(results)
    for b in branches:
        assert not (set(b) - set(key) - {'name', 'from', 'why'}), b
        globals().update(base); globals().update({key[k]: v for k, v in b.items() if k in key}); stats = own; results.clear(); results.update(res0)
        if 'from' in b: FROM = b['from'].replace('{seed}', str(SEED))
        OUT = OUT.replace('.json', f"@{b['name']}.json"); KEEP = KEEP and f"{KEEP}/{b['name']}"; torch.manual_seed(SEED); np.random.seed(SEED); print('=== branch', b['name'], settings(), flush=True); run()
print('done', round(time.time() - t0), 's')
