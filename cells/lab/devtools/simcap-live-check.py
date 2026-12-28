"""Does the batch simulator (simcap_live.py) give the reference's readings? Same wearings, same movements, no random errors (27 December 2026).

  node --no-warnings devtools/simcap-live-check.mjs MOTION.f32 PREFIX 24 4 && python3 devtools/simcap-live-check.py PREFIX
"""
import json, os, sys, time
import numpy as np, torch
sys.dont_write_bytecode = True; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import simcap_live as L

def compare(prefix, dtype=torch.float32):
    j = json.load(open(prefix + '.json')); W, T = j['wearings'], j['T']; r = lambda k, n: torch.from_numpy(np.fromfile(f'{prefix}.{k}', '<f4').reshape(len(W), T, n).copy()).to(dtype)
    w = {k: torch.tensor([q[k] for q in W], dtype=dtype) for k in W[0]}; w['imu'] = torch.zeros(4, dtype=dtype); w = L.finish(w); P0, P = r('P0', 19), r('P', 19); t0 = time.time(); Q = L.reach(P0, w); t1 = time.time(); X, Y, V = L.render(P, w); t2 = time.time()
    A, B, v = r('X', 10), r('Y', 39), r('valid', 1)[..., 0] > 0; d = lambda a, b: (a - b).abs()
    return dict(sessions=len(W), readings=len(W) * T, stopped_by_puck=float((d(P, P0).amax(-1) > 1e-3).float().mean()), scored_alike=float((V == v).float().mean()), bend_error_max=float(d(L.bends(Q), L.bends(P)).max()), bend_differs=float((d(L.bends(Q), L.bends(P)).amax(-1) > .02).float().mean()),
                field_uT_max=float(d(X, A)[..., :3][v].max()), field_uT_99=float(d(X, A)[..., :3][v].flatten().quantile(.99)), gyro_max=float(d(X, A)[..., 3:6].max()), accel_max=float(d(X, A)[..., 6:9].max()), rail_alike=float((X[..., 9] == A[..., 9]).float().mean()), tips_mm_max=float(d(Y, B)[..., 24:].max()), seconds=[round(t1 - t0, 2), round(t2 - t1, 2)])
if __name__ == '__main__': print(json.dumps(compare(sys.argv[1]), indent=1))
