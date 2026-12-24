"""Export a trained sequence-benchmark model (devtools/simcap-seqbench-train.py) for the browser.

python3 -I devtools/simcap-seqbench-export.py DATA_DIR MODEL.pt OUT.json [name]   (plain JSON: cell-sync pushes binaries only up to ~750 KB)

Writes the weights as base64 little-endian float32, the input scaling, the output scaling (joint and fingertip means and
standard deviations, recomputed from the training split exactly as the trainer does), and a parity set: the first 150
steps of two test sessions with the PyTorch outputs, which client/simcap/seqmodel.mjs must reproduce
(devtools/simcap-seqmodel.test.mjs). Prints the SHA-256 of the weights.
"""
import sys, json, gzip, base64, hashlib, importlib.util, os
import numpy as np, torch

DATA, PT, OUT = sys.argv[1:4]; NAME = sys.argv[4] if len(sys.argv) > 4 else 'long'
here = os.path.dirname(os.path.abspath(__file__))
os.environ.setdefault('SIMCAP_DEVTOOLS', here)
sys.argv = ['x', DATA, '/dev/null', NAME, '0']          # the trainer module reads argv at import; load it without training
src = open(os.path.join(here, 'simcap-seqbench-train.py')).read().split("t0 = time.time()\ntr, va, te")[0]
mod = {}; exec(compile(src, 'simcap-seqbench-train.py', 'exec'), mod)
te = mod['load']('test'); ck = torch.load(PT, map_location='cpu')
if 'stats' in ck: stats = [np.asarray(v, dtype=np.float32) for v in ck['stats']]     # saved by the trainer since 2026-12-23: no training split needed
else:
    tr = mod['load']('train'); Ytr = tr['Y'].reshape(-1, mod['NOUT'])[tr['V'].ravel() > 0]
    stats = [Ytr[:, 5:24].mean(0), Ytr[:, 5:24].std(0) + 1e-3, Ytr[:, 24:39].mean(0), Ytr[:, 24:39].std(0) + 1e-3]
state = ck.get('state', ck); H = state['head.0.weight'].shape[1]; net = mod['Net'](H); net.load_state_dict(state); net.eval()
enc = lambda a: base64.b64encode(np.ascontiguousarray(a, dtype='<f4').tobytes()).decode()
tensors = {k: dict(shape=list(v.shape), data=enc(v.numpy())) for k, v in state.items()}
raw = b''.join(np.ascontiguousarray(v.numpy(), dtype='<f4').tobytes() for v in state.values())
parity = []
with torch.no_grad():
    for si in (0, 1):
        x = te['X'][si, :150]; C = te['C'][si:si + 1] if mod['TELL'] else None; xn = torch.tensor(mod['told'](mod['norm_in'](x[None]), C)); x = mod['told'](x[None], C)[0]
        mu, lv, jo, ti, _ = net(xn)
        parity.append(dict(seed=te['sess'][si]['seed'], family=te['sess'][si]['family'], x=enc(x), mu=enc(mu[0].numpy()), logvar=enc(lv[0].numpy()), joints=enc(jo[0].numpy()), tips=enc(ti[0].numpy())))
out = dict(schema='simcap-seqbench-gru-1', name=NAME, note=os.environ.get('SIMCAP_EXPORT_NOTE', '/simcap/a/2026-12-16-sequence-benchmark.md'),
           architecture=dict(nin=mod['NIN'], input=[[mod['NIN'], 128], [128, 128]], activation='gelu-erf', gru=dict(layers=2, hidden=H), head=[[H, 192], [192, 44]],
                             outputs='flexion mean 0:5, flexion log-variance 5:10 (clamped −9…3), joints standardised 10:29, tips standardised 29:44'),
           inputScale=dict(mag=100, gyro=100, accel=9.81, order='mag xyz µT, gyro xyz °/s, accel xyz m/s², rail flag'),
           hz=25, training=dict(data=os.environ.get('SIMCAP_EXPORT_DATA', 'sequence benchmark v1, train split 1 200 sessions, dorsal rings'), seed=int(ck.get('seed', os.environ.get('SIMCAP_EXPORT_SEED', '1')))),   # SIMCAP_EXPORT_DATA: describe other training data
           outputScale=dict(jointMean=stats[0].tolist(), jointStd=stats[1].tolist(), tipMean=stats[2].tolist(), tipStd=stats[3].tolist()),
           tensorOrder=list(state.keys()), tensors=tensors, parity=parity, sha256=hashlib.sha256(raw).hexdigest())
with (gzip.open(OUT, "wt") if OUT.endswith(".gz") else open(OUT, "w")) as f: json.dump(out, f)
print(OUT, os.path.getsize(OUT), 'bytes; weights sha256', out['sha256'])
