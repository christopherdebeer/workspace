"""SIMCAP: does the raw single-sensor stream support a per-finger "is this finger moving" decision? (2026-12-17)

Train:  python3 -I devtools/simcap-movedetect.py train DATA_DIR TEST_DIR OUT_PREFIX tcn|gru [steps=2500]
  DATA_DIR holds probetrain-* and probeval-* shards (devtools/simcap-layoutbench-gen.mjs SPLIT=probetrain/probeval,
  one layout folder); TEST_DIR the probe-* shards. Labels per finger and frame: moving if its true flexion changed by
  more than 0.005 over the last 0.4 s. Causal models, one stream at a time:
    tcn  short-window temporal convolution: 1×1 in, five residual causal convolutions (kernel 3, dilation 1–16,
         64 channels; receptive field 63 frames = 2.5 s), per-finger logits
    gru  the estimator's network (input MLP 10-128-128, GRU 2×192) with a per-finger logit head: the same labels,
         the estimator's architecture
    +rig appended to either: also given the session's 32 constants (standardised on training) and each frame's Earth
         field in the sensor frame (devtools/simcap-history-rig.mjs, run on both folders first), as the history
         study's '+rig' estimator
    +earth appended to either: the Earth field in the sensor frame at each frame only (no constants)
  Both: random 10 s crops, batch 32, binary cross-entropy on valid frames after the first second, AdamW 2e-3
  one-cycle, seed 1. Writes OUT_PREFIX.{pt,val.f32,test.f32} (per-frame probabilities [S,T,5]).
Predict: python3 -I devtools/simcap-movedetect.py predict DATA_DIR TEST_DIR MODEL.pt KIND OUT_PREFIX — a trained model on
  both splits again, e.g. with SIMCAP_EARTH=.earth-yaw5 (devtools/simcap-history-rig.mjs SIMCAP_YAW_ERR) for a wrong
  Earth vector; writes OUT_PREFIX.{val,test}.f32
Score:  python3 -I devtools/simcap-movedetect.py score DATA_DIR TEST_DIR OUT.json name=kind:VAL.f32:TEST.f32 …
  kind 'p' for detector probabilities, 'est' for an estimator's [S,T,44] predictions (flexion mean first; its
  episode score is the settled change |end − pre| of the target's estimated flexion, or 'estmax' for the largest
  deviation from pre in the window). Per probe episode, index to little finger targets only (the v2 thumb is pushed
  by a closing index finger, so its "hold" is not still): the episode score is the largest per-frame score for the
  target finger from the episode's start to 0.8 s after the move would end, identical windows for the hold and move
  twins. The threshold is set at a 5 % false-alarm rate on the validation split's holds (new rigs) and applied to
  the test split: detection rate of moves, test false-alarm rate, AUC, onset delay (first frame over threshold
  minus the true move onset), by finger, by movement size and by time into the session (0–20, 20–40, 40–60 s).
"""
import sys, os, json, glob, math
import numpy as np, torch, torch.nn as nn

HZ, NOUT, LAG, THR_LABEL = 25, 39, 10, .005
torch.manual_seed(1); np.random.seed(1); torch.set_num_threads(int(os.environ.get('THREADS', '1')))

SEAT_SCALE = np.array([20, 20, 20, 3, 3, 3], np.float32)   # .seat (mm, °) → after the shared /100: mm/5, °/33
def extra(b, x, S, T):
    """one per-frame input file; SIMCAP_EARTH may list several, comma-separated (e.g. .earthpkg,.seat)"""
    v = np.fromfile(b + x + '.f32', np.float32).reshape(S, T, -1)
    return v * SEAT_SCALE if x == '.seat' else v

def load(d, prefix):
    X, Y, V, sess, R, E = [], [], [], [], [], []
    for m in sorted(glob.glob(f'{d}/{prefix}-*.json')):
        j = json.load(open(m)); b = m[:-5]; S = len(j['sessions']); T = j['sessions'][0]['T']
        X.append(np.fromfile(b + '.X.f32', np.float32).reshape(S, T, 10)); Y.append(np.fromfile(b + '.Y.f32', np.float32).reshape(S, T, NOUT))
        V.append(np.fromfile(b + '.valid.u8', np.uint8).reshape(S, T)); sess += j['sessions']
        if RIG: R.append(np.fromfile(b + '.rig.f32', np.float32).reshape(S, -1)); E.append(np.concatenate([extra(b, x, S, T) for x in os.environ.get('SIMCAP_EARTH', '.earth').split(',')], -1))
    out = dict(X=np.concatenate(X), Y=np.concatenate(Y), V=np.concatenate(V), sess=sess)
    if RIG: out['R'], out['E'] = np.concatenate(R), np.concatenate(E)
    return out

RIG = False; RSTATS = None; EARTH_ONLY = False
def norm(d):
    X = d['X']; Z = [X[..., 0:3] / 100, X[..., 3:6] / 100, X[..., 6:9] / 9.81, X[..., 9:10]]
    if RIG and EARTH_ONLY: Z.append(d['E'] / 100)
    elif RIG: S, T = X.shape[:2]; Z += [np.broadcast_to(((d['R'] - RSTATS[0]) / RSTATS[1])[:, None, :], (S, T, d['R'].shape[1])), d['E'] / 100]
    return np.concatenate([np.asarray(z, np.float32) for z in Z], -1)
def labels(d):
    F = d['Y'][..., :5]; L = np.zeros_like(F); L[:, LAG:] = (np.abs(F[:, LAG:] - F[:, :-LAG]) > THR_LABEL)
    M = d['V'].astype(bool).copy(); M[:, :HZ] = False
    return L.astype(np.float32), M

class TCN(nn.Module):
    def __init__(s, nin=10, ch=64, dil=(1, 2, 4, 8, 16)):
        super().__init__(); s.dil = dil
        s.inp = nn.Conv1d(nin, ch, 1); s.convs = nn.ModuleList([nn.Conv1d(ch, ch, 3, dilation=d) for d in dil]); s.out = nn.Conv1d(ch, 5, 1)
    def forward(s, x):                       # x [B,T,C] → logits [B,T,5]
        h = s.inp(x.transpose(1, 2))
        for d, c in zip(s.dil, s.convs): h = h + nn.functional.gelu(c(nn.functional.pad(h, (2 * d, 0))))
        return s.out(h).transpose(1, 2)

class GRUDet(nn.Module):
    def __init__(s, nin=10, hidden=192):
        super().__init__()
        s.inp = nn.Sequential(nn.Linear(nin, 128), nn.GELU(), nn.Linear(128, 128), nn.GELU())
        s.gru = nn.GRU(128, hidden, num_layers=2, batch_first=True); s.out = nn.Sequential(nn.Linear(hidden, 192), nn.GELU(), nn.Linear(192, 5))
    def forward(s, x): return s.out(s.gru(s.inp(x))[0])

def predict(net, X):
    with torch.no_grad(): return np.concatenate([torch.sigmoid(net(torch.tensor(X[i:i + 8]))).numpy() for i in range(0, len(X), 8)])

def train(DATA, TEST, OUT, kind, steps):
    global RIG, RSTATS, EARTH_ONLY; RIG = kind.endswith('+rig') or kind.endswith('+earth'); EARTH_ONLY = kind.endswith('+earth'); kind = kind.split('+')[0]
    tr, va, te = load(DATA, 'probetrain'), load(DATA, 'probeval'), load(TEST, 'probe')
    if RIG: RSTATS = (tr['R'].mean(0), tr['R'].std(0) + 1e-6)
    Xtr, (Ltr, Mtr) = norm(tr), labels(tr); Xva, (Lva, Mva) = norm(va), labels(va)
    print('loaded', Xtr.shape, Xva.shape, 'moving share', round(float(Ltr[Mtr].mean()), 3), flush=True)
    nin = Xtr.shape[-1]; net = TCN(nin) if kind == 'tcn' else GRUDet(nin); opt = torch.optim.AdamW(net.parameters(), 2e-3, weight_decay=1e-4)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, 2e-3, total_steps=steps); C, B = 10 * HZ, 32; S, T = Xtr.shape[:2]; log = []
    for step in range(steps):
        si = np.random.randint(0, S, B); k0 = np.random.randint(0, T - C, B)
        x = torch.tensor(np.stack([Xtr[a, k:k + C] for a, k in zip(si, k0)])); y = torch.tensor(np.stack([Ltr[a, k:k + C] for a, k in zip(si, k0)]))
        m = torch.tensor(np.stack([Mtr[a, k:k + C] for a, k in zip(si, k0)]))[..., None].expand_as(y).float()
        if kind == 'tcn': m[:, :62] = 0        # first frames lack a full receptive field inside the crop
        else: m[:, :25] = 0
        l = (nn.functional.binary_cross_entropy_with_logits(net(x), y, reduction='none') * m).sum() / m.sum().clamp(min=1)
        opt.zero_grad(); l.backward(); nn.utils.clip_grad_norm_(net.parameters(), 1.); opt.step(); sched.step()
        if step % 250 == 249 or step == steps - 1:
            P = predict(net, Xva); e = Mva[..., None].repeat(5, -1)
            bce = float(-(Lva * np.log(P + 1e-6) + (1 - Lva) * np.log(1 - P + 1e-6))[e].mean())
            log.append(dict(step=step + 1, train=round(float(l.detach()), 4), valBce=round(bce, 4))); print(kind, log[-1], flush=True)
    torch.save(net.state_dict(), OUT + '.pt')
    predict(net, Xva).astype('<f4').tofile(OUT + '.val.f32'); predict(net, norm(te)).astype('<f4').tofile(OUT + '.test.f32')
    json.dump(dict(kind=kind, steps=steps, log=log), open(OUT + '.log.json', 'w'))

def episodes(d):
    out = []
    for s in range(0, len(d['sess']) - 1, 2):
        assert d['sess'][s]['family'] == 'probe-hold' and d['sess'][s + 1]['seed'] == d['sess'][s]['seed']
        for e in d['sess'][s]['episodes']:
            if e['target'] == 0: continue
            out.append((s, e))
    return out

def episode_scores(sig, d, kind):
    """per episode: (hold score, move score, finger, |delta|, onset delay or None given a threshold later)"""
    rows = []; T = sig.shape[1]; K = lambda t: max(0, min(T - 1, round(t * HZ)))
    for s, e in episodes(d):
        f, tOn, end = e['target'], min(e['nbOn'], e['moveOn']), e['moveOn'] + e['moveDur']; a, b = K(tOn), K(end + .8)
        r = dict(f=f, size=abs(e['delta']), on=e['moveOn'])
        for name, ss in (('hold', s), ('move', s + 1)):
            if kind == 'p': trace = sig[ss, :, f]
            else:
                pre = sig[ss, K(tOn - .5):a, f].mean(); trace = np.abs(sig[ss, :, f] - pre)
                if kind == 'est': r[name] = float(abs(sig[ss, K(end + .3):K(end + .8), f].mean() - pre)); r[name + 'Trace'] = trace; continue
            r[name] = float(trace[a:b].max()); r[name + 'Trace'] = trace
        r['a'], r['b'] = a, b; rows.append(r)
    return rows

def summarise(rows, thr):
    hold = np.array([r['hold'] for r in rows]); move = np.array([r['move'] for r in rows])
    auc = float((move[:, None] > hold[None, :]).mean() + .5 * (move[:, None] == hold[None, :]).mean())
    delays = []
    for r in rows:
        if r['move'] > thr:
            k = next((k for k in range(r['a'], r['b']) if r['moveTrace'][k] > thr), None)
            if k is not None: delays.append(k / HZ - r['on'])
    q = lambda a, p: round(float(np.percentile(a, p)), 3) if len(a) else None
    return dict(n=len(rows), auc=round(auc, 3), falseAlarm=round(float((hold > thr).mean()), 3), detected=round(float((move > thr).mean()), 3),
                onsetDelayS=dict(median=q(delays, 50), p90=q(delays, 90)))

def score(DATA, TEST, OUT, specs):
    va, te = load(DATA, 'probeval'), load(TEST, 'probe'); res = {}
    for spec in specs:
        name, rest = spec.split('='); kind, vp, tp = rest.split(':')
        def read(p, d):
            a = np.fromfile(p, '<f4'); S, T = len(d['sess']), d['sess'][0]['T']; C = a.size // (S * T); a = a.reshape(S, T, C)
            return a[..., :5] if kind != 'p' else a
        rv, rt = episode_scores(read(vp, va), va, kind), episode_scores(read(tp, te), te, kind)
        thr = float(np.percentile([r['hold'] for r in rv], 95))
        out = dict(kind=kind, threshold=round(thr, 4), val=summarise(rv, thr), test=summarise(rt, thr))
        out['byFinger'] = {n: summarise([r for r in rt if r['f'] == f], thr) for f, n in enumerate(['thumb', 'index', 'middle', 'ring', 'little']) if f}
        out['byTime'] = {f'{lo}-{hi}s': summarise([r for r in rt if lo <= r['on'] < hi], thr) for lo, hi in ((0, 20), (20, 40), (40, 61))}
        out['bySize'] = {f'{lo:.2f}-{hi:.2f}': summarise([r for r in rt if lo <= r['size'] < hi], thr) for lo, hi in ((.08, .12), (.12, .16), (.16, .201))}
        res[name] = out; t = out['test']
        print(f"{name:16s} AUC {t['auc']} | at val 5% FA: test FA {t['falseAlarm']} detected {t['detected']} delay {t['onsetDelayS']['median']} |",
              ' '.join(f"{k} {v['detected']}/{v['auc']}" for k, v in out['byFinger'].items()), '| size', ' '.join(f"{v['detected']}" for v in out['bySize'].values()), '| time', ' '.join(f"{v['detected']}/{v['auc']}" for v in out['byTime'].values()), flush=True)
    json.dump(dict(date='2026-12-17', results=res), open(OUT, 'w'), indent=1)

if __name__ == '__main__':
    cmd = sys.argv[1]
    if cmd == 'predict':
        DATA, TEST, PT, kind, OUTP = sys.argv[2:7]; RIG = kind.endswith('+rig') or kind.endswith('+earth'); EARTH_ONLY = kind.endswith('+earth'); base = kind.split('+')[0]
        tr = load(DATA, 'probetrain') if kind.endswith('+rig') else None
        if tr: RSTATS = (tr['R'].mean(0), tr['R'].std(0) + 1e-6)
        va, te = load(DATA, 'probeval'), load(TEST, 'probe'); Xva = norm(va); nin = Xva.shape[-1]
        net = TCN(nin) if base == 'tcn' else GRUDet(nin); net.load_state_dict(torch.load(PT)); net.eval()
        predict(net, Xva).astype('<f4').tofile(OUTP + '.val.f32'); predict(net, norm(te)).astype('<f4').tofile(OUTP + '.test.f32')
    elif cmd == 'train': train(sys.argv[2], sys.argv[3], sys.argv[4], sys.argv[5], int(sys.argv[6]) if len(sys.argv) > 6 else 2500)
    else: score(sys.argv[2], sys.argv[3], sys.argv[4], sys.argv[5:])
