# labelled static poses in the five-magnet session: per hold, the field vector, its size, saturation, and attitude
import json, sys, numpy as np
f, out = sys.argv[1], sys.argv[2]
j = json.load(open(f)); s = j['samples']
M = np.array([[x['mx_ut'], x['my_ut'], x['mz_ut']] for x in s]); A = np.array([[x['ax_g'], x['ay_g'], x['az_g']] for x in s]); W = np.array([[x['gx_dps'], x['gy_dps'], x['gz_dps']] for x in s])
raw = np.array([[x['mx'], x['my'], x['mz']] for x in s])
holds = []
for l in j['labels']:
    if 'labels' not in l or not l['labels'].get('custom'): continue
    a, b = l['start_sample'], l['end_sample']; name = [c for c in l['labels']['custom'] if c != 'ft5mag'][0]
    holds.append((name, a, b))
res = []
for name, a, b in holds:
    k = slice(a + (b - a) // 5, b + 1)   # drop the first fifth (settling)
    m = np.median(M[k], 0); g = np.median(A[k], 0); g = g / np.linalg.norm(g)
    res.append(dict(pose=name, start=a, end=b, B=m.tolist(), norm=float(np.linalg.norm(m)), spread=float(np.median(np.linalg.norm(M[k] - m, axis=1))),
                    sat=float((np.abs(raw[k]) >= 32767).any(1).mean()), gravity=g.tolist(), gyro=float(np.median(np.linalg.norm(W[k], axis=1)))))
ref = [r for r in res if r['pose'] == 'reference'][-1]['gravity']
for r in res:
    r['tiltFromReference'] = float(np.degrees(np.arccos(np.clip(np.dot(r['gravity'], ref), -1, 1))))
    print(f"{r['pose']:18s} {r['start']:5d}-{r['end']:5d} |B| {r['norm']:7.1f}  spread {r['spread']:6.1f}  sat {r['sat']:.2f}  tilt {r['tiltFromReference']:5.1f}°  gyro {r['gyro']:5.1f}  B {np.round(r['B'],0)}")
json.dump(res, open(out, 'w'), indent=1)
