"""Small networks that differ only in what they see (free, CPU; 2026-12-26; data from simcap-apart-data.mjs, rules in the plan).
python3 devtools/simcap-apart-train.py OUT.json DATA_DIR LOOSE SEES SEED     SEES: now, move, now2, move2 (move: the last 1.4 s too; 2: the second sensor too)
Prints and stores, per test set, whether all five fingers are within .2 on each hand; a hand counts as wrong if a sensor in use cannot read it."""
import glob, json, sys, time
import numpy as np, torch, torch.nn as nn
out, root, loose, sees, seed = sys.argv[1:6]; torch.set_num_threads(1); torch.manual_seed(int(seed)); t0 = time.time()
two = sees.endswith('2'); steps = 8 if sees.startswith('move') else 1; cols = [6 * s + c for s in range(steps) for c in range(6 if two else 3)]
def read(t):
    A = np.concatenate([np.fromfile(f, '<f4').reshape(-1, 57) for f in sorted(glob.glob(f'{root}/{loose}-{t}-*.f32'))]); X = A[:, cols]
    X = np.arcsinh(X / 30); X[:, (6 if two else 3):] -= np.tile(X[:, :(6 if two else 3)], steps - 1) if steps > 1 else 0      # earlier readings as differences from the last
    return torch.tensor(X), torch.tensor(A[:, 48:53]), A[:, 53:55].min(1) > 0 if two else A[:, 53] > 0, A[:, 55].astype(int), A[:, 56].astype(int)
X, Y, ok, _, _ = read('train'); X, Y = X[ok], Y[ok]; m, s = X.mean(0), X.std(0) + 1e-3; X = (X - m) / s
H = 384; net = nn.Sequential(nn.Linear(X.shape[1], H), nn.GELU(), nn.Linear(H, H), nn.GELU(), nn.Linear(H, H), nn.GELU(), nn.Linear(H, 10)); B, E = 1024, 24
opt = torch.optim.AdamW(net.parameters(), 2e-3); n = len(X) // B; sch = torch.optim.lr_scheduler.OneCycleLR(opt, 3e-3, total_steps=E * n); g = torch.Generator().manual_seed(int(seed))
for e in range(E):
    p = torch.randperm(len(X), generator=g); tot = 0
    for i in range(n):
        b = p[i * B:(i + 1) * B]; o = net(X[b]); lv = o[:, 5:].clamp(-9, 3); l = (.5 * (lv + (o[:, :5] - Y[b]) ** 2 * torch.exp(-lv))).mean(); opt.zero_grad(); l.backward(); nn.utils.clip_grad_norm_(net.parameters(), 1); opt.step(); sch.step(); tot += float(l.detach())
res = dict(loose=loose, sees=sees, seed=int(seed), loss=tot / n, seconds=round(time.time() - t0))
with torch.no_grad():
    for t in ('hard', 'named', 'other'):
        x, y, k, w, h = read(t); d = np.abs((net((x - m) / s)[:, :5] - y).numpy()); r = (d.max(1) < .2) & k; res[t] = dict(all5=round(float(r.mean()), 4), worst=round(float(np.median(d.max(1))), 4), any=round(float(np.median(d)), 4), right=np.packbits(r).tolist(), n=len(r), wearing=w.tolist(), hand=h.tolist())
json.dump(res, open(out, 'w')); print(loose, sees, seed, f"loss {res['loss']:.3f}", *(f"{t} {res[t]['all5']}" for t in ('hard', 'named', 'other')), res['seconds'], 's', flush=True)
