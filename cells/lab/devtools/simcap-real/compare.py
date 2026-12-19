# real vs simulated: size of each pose's field change from the open hand, and the angles between single-finger changes
import json, sys, numpy as np
real = json.load(open(sys.argv[1])); sim = json.load(open(sys.argv[2])); out = sys.argv[3]
P = ['all_flexed', 'thumb_flex', 'index_flex', 'middle_flex', 'ring_flex', 'pinky_flex', 'thumb_index', 'ring_pinky', 'middle_ring_pinky']
F = ['thumb_flex', 'index_flex', 'middle_flex', 'ring_flex', 'pinky_flex']
byp = {}
for r in real: byp.setdefault(r['pose'], []).append(np.array(r['B']))
ext = byp['all_extended'][0]                     # the steadier open-hand hold (gyro 8 °/s)
realD = {p: [b - ext for b in byp[p]] for p in P}
res = {'real': {p: [float(np.linalg.norm(d)) for d in realD[p]] for p in P}}
ang = lambda a, b: float(np.degrees(np.arccos(np.clip(np.dot(a, b) / np.linalg.norm(a) / np.linalg.norm(b), -1, 1))))
res['realAngles'] = {f'{a}|{b}': [ang(x, y) for x in realD[a] for y in realD[b]] for i, a in enumerate(F) for b in F[i+1:]}
res['realSuperposition'] = {}
for combo, parts in [('all_flexed', F), ('thumb_index', F[:2]), ('ring_pinky', F[3:]), ('middle_ring_pinky', F[2:])]:
    tot = np.mean(realD[combo], 0); sm = sum(np.mean(realD[p], 0) for p in parts)
    res['realSuperposition'][combo] = dict(measured=float(np.linalg.norm(tot)), sumOfSingles=float(np.linalg.norm(sm)), residualFraction=float(np.linalg.norm(tot - sm) / np.linalg.norm(tot)))
print('pose               real |ΔB| (two holds)      ' + '   '.join(f'{k:>22s}' for k in sim))
res['sim'] = {}
for k, rows in sim.items():
    res['sim'][k] = {}
    for p in P:
        d = np.array([np.linalg.norm(np.subtract(r[p]['B'], r['all_extended']['B'])) for r in rows[1:]])
        clear = np.array([r[p]['clear'] for r in rows[1:]]) * 1000
        res['sim'][k][p] = dict(nominal=float(np.linalg.norm(np.subtract(rows[0][p]['B'], rows[0]['all_extended']['B']))), p5=float(np.percentile(d, 5)), p50=float(np.median(d)), p95=float(np.percentile(d, 95)), max=float(d.max()), clearanceMmP50=float(np.median(clear)),
            pctReal=[float((d < x).mean() * 100) for x in res['real'][p]])
for p in P:
    print(f"{p:18s} {' / '.join(f'{x:6.0f}' for x in res['real'][p]):22s}   " + '   '.join(f"{res['sim'][k][p]['p50']:6.0f} [{res['sim'][k][p]['p5']:4.0f},{res['sim'][k][p]['p95']:5.0f}]" for k in sim))
print('\nreal superposition (|measured − sum of singles| / |measured|):', {k: round(v['residualFraction'], 2) for k, v in res['realSuperposition'].items()})
print('\nangles between single-finger changes (deg): real (4 hold pairs) vs sim p5–p95')
res['simAngles'] = {}
for i, a in enumerate(F):
    for b in F[i+1:]:
        line = f"{a[:-5]:>6s}-{b[:-5]:<6s} real {' '.join(f'{x:4.0f}' for x in res['realAngles'][f'{a}|{b}'])}  "
        for k, rows in sim.items():
            A = np.array([ang(np.subtract(r[a]['B'], r['all_extended']['B']), np.subtract(r[b]['B'], r['all_extended']['B'])) for r in rows[1:]])
            res['simAngles'].setdefault(k, {})[f'{a}|{b}'] = [float(np.percentile(A, 5)), float(np.median(A)), float(np.percentile(A, 95))]
            line += f" {k[:10]} {np.percentile(A,5):3.0f}–{np.percentile(A,95):3.0f}"
        print(line)
json.dump(res, open(out, 'w'), indent=1)
