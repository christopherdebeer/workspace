"""Photographic coverage of the canonical head (Astra's question): not just how much of the whole head the card saw,
but how much of what the film's cameras will actually see.
- total: of the head's surface (skin, ears, neck, hair; not the eyeballs), the share the card saw (area-weighted, conf);
- per view: of what one camera sees of him (front-facing, unoccluded: a depth test in that view), the share the card saw;
- performance: the same over the head turns and nods a take asks for, before one camera;
- film-weighted: the per-view coverage weighted by how long the film shows him from that side, in each beat.
Views are in his head frame: the camera's angle round his face (+ to his right, as the cards' azimuths are) and above
his face line. The film's views come from the cards' own angles and the beats they're used for (actors.ts, shots).
  python3 coverage.py
"""
import os, json, numpy as np, cv2
D = os.path.join(os.path.dirname(__file__), '../../static/dialogue/actor/william/')
m = json.load(open(D + 'head.json')); raw = {f: open(D + f'head-{f}.bin', 'rb').read() for f in {l['file'] for l in m['layout'].values()}}
def g(k):
    l = m['layout'][k]; a = np.frombuffer(raw[l['file']], dtype=l['dtype'], count=int(np.prod(l['shape'])), offset=l['offset']).reshape(l['shape'])
    return a * l['scale'] if 'scale' in l else a
P, C, R = g('position'), g('conf'), g('region')
I = np.concatenate([g(f'index.{p}') for p in m['parts'] if p != 'eyes']).astype(int)
# (the neck below the collar is the body card's (his jumper and jacket), not the head's to show: left out)
chin_y = m['landmarks']['chin'][1]
I = I[~((R[I] == 1).any(1) & (P[I][:, :, 1].mean(1) < chin_y - 0.06))]
tri = P[I]; area = np.linalg.norm(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), axis=1) / 2
# (what's seen: the card's confidence, or, with round 7, the observations' weights too)
Wsum = sum((g(k).sum(1) for k in ('weights', 'weights2', 'weights3') if k in m['layout']), np.zeros(len(P)))
seenv = np.maximum(C, Wsum)
tconf = (seenv[I].mean(1) > 0.05).astype(float)
nrm = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]); nrm /= np.linalg.norm(nrm, axis=1, keepdims=True) + 1e-12
cen_all = P[np.unique(I)].mean(0); out_ = ((tri.mean(1) - cen_all) * nrm).sum(1) < 0; nrm[out_] *= -1
ref_pitch = m['camera']['pitchDeg']
def visible(az, el, S=700):
    a, e = np.radians(-az), np.radians(el)
    v = np.array([np.sin(a) * np.cos(e), np.sin(e), np.cos(a) * np.cos(e)])
    up = np.array([0, 1, 0]); x = np.cross(up, v); x /= np.linalg.norm(x); y = np.cross(v, x)
    u = (P @ x) * S * 2.2 + S / 2; w = -(P @ y) * S * 2.2 + S / 2; d = P @ v
    face = (nrm @ v) > 0.05
    ids = np.full((S, S), -1, np.int32); zb = np.full((S, S), -1e9)
    order = np.argsort(d[I].mean(1))
    for k in order:
        if not face[k]: continue
        t = I[k]; cv2.fillConvexPoly(ids, np.stack([u[t], w[t]], 1).astype(np.int32), int(k))
    seen = np.unique(ids[ids >= 0])
    vis = np.zeros(len(I), bool); vis[seen] = True
    return vis
def cov(vis): return float((area * tconf * vis).sum() / max(1e-9, (area * vis).sum()))
rep = {'total': round(float((area * tconf).sum() / area.sum()), 3)}
# (the film: each view with the seconds he's seen so; reading = the card's own bow, turned = his head turned 25° toward
# the Stranger, level)
FILM = [('C2 two-shot, reading', -11, ref_pitch, 7), ('C2 two-shot, turned', -11 + 25, 0, 21.5),
        ('C3 single, reading', 23, ref_pitch, 3), ('C3 single, turned', 23 + 25, 0, 11.5),
        ('C5 in the glass, reading', 52, ref_pitch, 5), ('C5 in the glass, turned', 52 - 24, 0, 7),
        ('C1 wide', 10, ref_pitch + 12, 18.5), ('C8 leaving', 65, 0, 6)]
views = {}
for name, az, el, secs in FILM: views[name] = (round(cov(visible(az, el)), 3), secs)
rep['views'] = {k: {'coverage': v[0], 'seconds': v[1]} for k, v in views.items()}
rep['film_weighted'] = round(sum(c * s for c, s in views.values()) / sum(s for _, s in views.values()), 3)
# (a take's range before the two-shot's camera: his head turned −30…+30, nodded −20…+20)
perf = {}
for hy in (-30, -15, 0, 15, 30):
    for hp in (-20, 0, 20):
        perf[f'{hy:+d},{hp:+d}'] = round(cov(visible(-11 - hy, ref_pitch - hp)), 3)
rep['performance_C2'] = perf
rep['performance_C2_min'] = min(perf.values())
# (each side at 60°, and below, and behind, for the requests)
rep['sides'] = {'his right 60': round(cov(visible(60, 0)), 3), 'his left 60': round(cov(visible(-60, 0)), 3), 'below 30': round(cov(visible(10, -30)), 3), 'behind': round(cov(visible(180, 5)), 3)}
# (and the views that would complete him: what each candidate observation adds to the film-weighted coverage)
json.dump(rep, open(os.path.join(os.path.dirname(__file__), 'coverage.json'), 'w'), indent=1)
print(json.dumps(rep, indent=1))
