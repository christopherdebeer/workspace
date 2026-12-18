# still-window noise and gyro bias (stillness = steady gyro and accel, bias allowed), timing with wrap-around, motion rates
import json, sys, os, numpy as np
d, out = sys.argv[1], sys.argv[2]; res = {}; n = 52
for f in sorted(os.listdir(d)):
    if not f.endswith('Z.json'): continue
    try: j = json.load(open(f'{d}/{f}'))
    except Exception: continue
    s = j['samples']
    if len(s) < 200: continue
    g = lambda k: np.array([x.get(k) if x.get(k) is not None else np.nan for x in s], float)
    M = np.stack([g('mx_ut'), g('my_ut'), g('mz_ut')], 1); W = np.stack([g('gx_dps'), g('gy_dps'), g('gz_dps')], 1); A = np.stack([g('ax_g'), g('ay_g'), g('az_g')], 1) * 9.81
    ok = ~(np.all(M == 0, 1) & np.all(A == 0, 1)); M, W, A = M[ok], W[ok], A[ok]
    t = g('t')[ok]; dt = np.mod(np.diff(t), 65536); dt = dt[dt < 5000]
    still = []; k = 0
    while k + n <= len(M):
        if W[k:k+n].std(0).max() < 1.0 and A[k:k+n].std(0).max() < .05: still.append(k); k += n
        else: k += 4
    det = lambda X, i, a: np.std(X[i:i+n, a] - np.polyval(np.polyfit(np.arange(n), X[i:i+n, a], 1), np.arange(n)))
    noise = lambda X: [float(np.median([det(X, i, a) for i in still])) for a in range(3)] if still else None
    wm = np.linalg.norm(W, axis=1)
    res[f[:24]] = dict(fw=j['metadata']['firmware_version'], n=int(len(M)), dtMedianMs=float(np.median(dt)), dtP90Ms=float(np.percentile(dt, 90)), meanHz=float(1000 / dt.mean()), fracGapOver2x=float((dt > 2 * np.median(dt)).mean()),
        still=len(still), magNoise=noise(M), gyroNoise=noise(W), accelNoise=noise(A), gyroBias=[float(np.median([W[i:i+n, a].mean() for i in still])) for a in range(3)] if still else None,
        gyroP50=float(np.median(wm)), gyroP95=float(np.percentile(wm, 95)))
json.dump(res, open(out, 'w'), indent=1)
R = lambda x: None if x is None else [round(a, 2) for a in x]
for k, v in res.items(): print(k, v['fw'], v['n'], f"dt {v['dtMedianMs']:.0f}/{v['dtP90Ms']:.0f}ms {v['meanHz']:.1f}Hz gaps {v['fracGapOver2x']:.2f}", 'still', v['still'], 'mag', R(v['magNoise']), 'gyro', R(v['gyroNoise']), 'acc', R(v['accelNoise']), 'bias', R(v['gyroBias']), f"w {v['gyroP50']:.0f}/{v['gyroP95']:.0f}")
