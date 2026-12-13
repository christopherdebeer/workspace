"""Train small models on single-sensor sessions (devtools/simcap-single-data.mjs) and score them on held-out sessions.

python3 -I devtools/simcap-single-train.py DATA_DIR [out.json] [kinds=sample,window,oracle(,hybrid)]

Inputs are only what a device has: raw magnetometer, accelerometer and gyro. Targets: thumb, index and grasp
coordinates. Split by session (seed % 10: 0-1 test, 2 validation, the rest train), so test rigs, ring mounts,
sensor offsets, IMU biases and motions are all unseen. numpy only.
  per-sample:  magnetometer + gravity direction, this sample
  window:      the same at 10 lags over 0.9 s, plus this sample's gyro
  window+oracle Earth (reference, not deployable): the window with the true Earth field subtracted
  hybrid:      the window with the physics filter's Earth estimate subtracted, plus the filter's three coordinates
               (filt_* columns: derived from the inputs alone, deployable): a learned correction on the filter
  context:     hybrid plus the session's calibration context (five reference poses' readings, Earth removed): the
               model adapts to the wearer's rig from a short routine instead of solving for ring mounts
"""
import sys, os, json, glob, csv, time
import numpy as np

data_dir = sys.argv[1]; out = sys.argv[2] if len(sys.argv) > 2 else None
LAGS = list(range(0, 50, 5))
# which calibration context the context model reads (simcap-context-variants.mjs): context (as written), contextRaw,
# contextEstimated, contextOracle, contextLegacy
CONTEXT_FIELD = os.environ.get('SIMCAP_CONTEXT_FIELD', 'context')
rng = np.random.default_rng(int(os.environ.get('SIMCAP_TRAIN_SEED', '1')))  # one generator shared by every kind in a run

def load(path):
    with open(path) as f:
        r = csv.reader(f); head = next(r); rows = np.array([[float(x) for x in row] for row in r])
    col = {h: i for i, h in enumerate(head)}
    meta = json.load(open(path.replace('.csv', '.json')))
    return rows, col, meta

def earth_in_hand(yaw, pitch, roll, E):
    # physics.earthInHand, vectorised (degrees)
    a, b, g = np.radians(yaw), np.radians(pitch), np.radians(roll); x, y, z = E
    x1 = x*np.cos(a)+y*np.sin(a); y1 = -x*np.sin(a)+y*np.cos(a)
    x2 = x1*np.cos(b)-z*np.sin(b); z2 = x1*np.sin(b)+z*np.cos(b)
    return np.stack([x2, y1*np.cos(g)+z2*np.sin(g), -y1*np.sin(g)+z2*np.cos(g)], 1)

def features(rows, col, meta, kind):
    mag = rows[:, [col['mag_x_uT'], col['mag_y_uT'], col['mag_z_uT']]]
    if kind == 'oracle':
        mag = mag - earth_in_hand(rows[:, col['yaw']], rows[:, col['pitch']], rows[:, col['roll']], meta['earth_uT'])
    if kind in ('hybrid', 'context'):   # Earth as the physics filter's heading predicts it: derived from the inputs, deployable
        mag = mag - rows[:, [col['filt_earth_x_uT'], col['filt_earth_y_uT'], col['filt_earth_z_uT']]]
    acc = rows[:, [col['accel_x'], col['accel_y'], col['accel_z']]]; acc = acc/np.linalg.norm(acc, axis=1, keepdims=True)
    gyr = rows[:, [col['gyro_x_dps'], col['gyro_y_dps'], col['gyro_z_dps']]]/100
    per = np.concatenate([mag/200, acc], 1)
    if kind == 'sample': X = per
    else:
        idx = np.arange(len(rows)); parts = [per[np.maximum(idx-l, 0)] for l in LAGS]
        extra = [rows[:, [col['filt_thumb'], col['filt_index'], col['filt_grasp']]]] if kind in ('hybrid', 'context') else []
        if kind == 'context': extra.append(np.repeat(np.array(meta[CONTEXT_FIELD])[None, :]/200, len(rows), 0))
        X = np.concatenate(parts+[gyr]+extra, 1)
    y = rows[:, [col['coord_thumb'], col['coord_index'], col['coord_grasp']]]
    keep = (rows[:, col['rail']] == 0) & (rows[:, col['clearance_mm']] >= 6) & (np.arange(len(rows)) >= LAGS[-1])
    return X[keep], y[keep]

class MLP:
    def __init__(s, sizes):
        s.W = [rng.normal(0, np.sqrt(2/a), (a, b)) for a, b in zip(sizes[:-1], sizes[1:])]; s.b = [np.zeros(b) for b in sizes[1:]]
        s.m = [np.zeros_like(p) for p in s.W+s.b]; s.v = [np.zeros_like(p) for p in s.W+s.b]; s.t = 0
    def forward(s, X):
        hs = [X]
        for i, (W, b) in enumerate(zip(s.W, s.b)):
            z = hs[-1]@W+b; hs.append(np.maximum(z, 0) if i < len(s.W)-1 else z)
        return hs
    def step(s, X, y, lr):
        hs = s.forward(X); d = 2*(hs[-1]-y)/len(X); gW, gb = [], []
        for i in range(len(s.W)-1, -1, -1):
            gW.insert(0, hs[i].T@d); gb.insert(0, d.sum(0))
            if i: d = (d@s.W[i].T)*(hs[i] > 0)
        s.t += 1
        for k, (p, g) in enumerate(zip(s.W+s.b, gW+gb)):
            s.m[k] = .9*s.m[k]+.1*g; s.v[k] = .999*s.v[k]+.001*g*g
            p -= lr*(s.m[k]/(1-.9**s.t))/(np.sqrt(s.v[k]/(1-.999**s.t))+1e-8)
    def predict(s, X): return s.forward(X)[-1]

files = sorted(glob.glob(os.path.join(data_dir, 'session-*.csv')))
sessions = [load(f) for f in files]
split = lambda m: 'test' if m['seed'] % 10 in (0, 1) else 'val' if m['seed'] % 10 == 2 else 'train'
results = {}
KINDS = sys.argv[3].split(',') if len(sys.argv) > 3 else ['sample', 'window', 'oracle']
for kind in KINDS:
    t0 = time.time(); parts = {'train': [], 'val': [], 'test': []}
    for rows, col, meta in sessions:
        X, y = features(rows, col, meta, kind); parts[split(meta)].append((X, y, meta['coupling'], meta['seed']))
    Xtr = np.concatenate([p[0] for p in parts['train']]); ytr = np.concatenate([p[1] for p in parts['train']])
    mu, sd = Xtr.mean(0), Xtr.std(0)+1e-6; norm = lambda X: (X-mu)/sd
    Xv = norm(np.concatenate([p[0] for p in parts['val']])); yv = np.concatenate([p[1] for p in parts['val']])
    net = MLP([Xtr.shape[1], 256, 256, 3]); best, bestW, lr = 1e9, None, 1e-3; Xn = norm(Xtr)
    for epoch in range(40):
        order = rng.permutation(len(Xn))
        for i in range(0, len(order), 512): j = order[i:i+512]; net.step(Xn[j], ytr[j], lr)
        val = float(np.median(np.abs(net.predict(Xv)-yv)))
        if val < best: best, bestW = val, ([w.copy() for w in net.W], [b.copy() for b in net.b])
        if epoch in (20, 30): lr /= 3
    net.W, net.b = bestW
    by = {}
    for X, y, coupling, seed in parts['test']:
        e = np.abs(np.clip(net.predict(norm(X)), 0, 1)-y); by.setdefault(coupling, []).append(e)
    res = {c: {'median': round(float(np.median(np.concatenate(v))), 3), 'p90': round(float(np.quantile(np.concatenate(v), .9)), 3),
               'perCoordMedian': [round(float(x), 3) for x in np.median(np.concatenate(v), 0)]} for c, v in sorted(by.items())}
    results[kind] = {'inputs': Xtr.shape[1], 'trainRows': int(len(Xtr)), 'valMedian': round(best, 3), 'test': res, 'seconds': round(time.time()-t0, 1)}
    if kind == 'context':
        results[kind]['contextField'] = CONTEXT_FIELD
        results[kind]['contextMethods'] = sorted({m.get('contextMethod', 'legacy-unspecified (may use truth heading and gain)') for _, _, m in sessions})
    print(kind.ljust(7), 'inputs', Xtr.shape[1], 'train rows', len(Xtr), ' '.join(f"{c}: {r['median']}/{r['p90']}" for c, r in res.items()), f"({time.time()-t0:.0f} s)", flush=True)
if out:
    json.dump({'data': os.path.basename(os.path.normpath(data_dir)), 'split': 'seed % 10: 0-1 test, 2 validation, else train', 'lags': LAGS,
               'model': 'MLP 256-256 ReLU, Adam, MSE, 40 epochs, best validation median kept', 'results': results}, open(out, 'w'), indent=1)
