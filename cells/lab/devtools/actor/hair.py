"""His hair's volume (research.md, 7g), from Astra's turnaround study (sheet.py). The shell stood off the scalp only at
the crown (fit.py: 2 mm plus a crown term), so at the sides and the back it lay on the skull and his head read small and
wet; above each ear its edge was a hard wedge with the whole ear below it. The sheet, made without the head, shows the
hair standing off at the back and sides and a loose mass coming down over the ear's top.

The shell's vertices are pushed out, along the direction from the head's centre, by a field of three thicknesses:
- **crown** (above 6 cm over the eyes, full by 12);
- **back** (behind 10 cm, full by 16);
- **sides** above the ears (beyond 6 cm out, full by 8; gone above 10 cm).
Faded to nothing at the front hairline, so the hairline the card shows stays where it is. Chosen where the card's
own outline is best (sides 2 cm, back 3 cm, crown as it was), not where the generated views would take it.

The thicknesses are fitted to the panels' outlines above the jaw (each panel's head silhouette against the head's,
through the cameras sheet.py solved from features): the three face panels, the rear one at half weight (Astra: the rear
is the sheet's invention), and the frontal panel, which is the card, so the card's own outline can't get worse.

**Over the ear:** the shell's lower edge above each ear comes down 12 mm, standing out beyond the ear's top, as the
sheet's 3/4 view shows (a judgement from the sheet: an outline can't measure it, the ear being inside the silhouette).
  python3 hair.py <panel dir>        (then register.py, coverage.py)
"""
import sys, os, json, itertools, numpy as np, cv2
here = os.path.dirname(__file__); SD = sys.argv[1]
exec(open(os.path.join(here, 'sheet.py')).read().split("# (from behind, a bowed head")[0].replace("SD = sys.argv[1]", "SD = sys.argv[1]"))
put_meta = meta
S = json.load(open(os.path.join(here, 'sheet.json')))
I_all = {p: g(f'index.{p}').astype(int) for p in meta['parts']}
skin_tri = I_all['skin'][(P[I_all['skin']][:, :, 1] > -0.10).all(1)]          # (the head above the neck)
H = np.nonzero(REG == 3)[0]
cen = P[REG <= 2].mean(0); rad = P[H] - cen; rad /= np.linalg.norm(rad, axis=1, keepdims=True)
sm = lambda x, a, b: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))
x, y, z = P[H, 0], P[H, 1], P[H, 2]
W_crown = sm(y, 0.06, 0.12); W_back = sm(-z, 0.10, 0.16); W_side = sm(np.abs(x), 0.06, 0.08) * (1 - sm(y, 0.06, 0.10))
front = 1 - sm(z, -0.05, -0.01)                                   # (the front hairline stays)
# (the shell's edge above each ear: its boundary vertices there)
hair_tri = I_all['hair']
e = np.sort(np.concatenate([hair_tri[:, [0, 1]], hair_tri[:, [1, 2]], hair_tri[:, [2, 0]]]), 1)
u, cnt = np.unique(e, axis=0, return_counts=True); bverts = np.unique(u[cnt == 1])
over_ear = np.isin(H, bverts) & (np.abs(x) > 0.06) & (z < -0.04) & (z > -0.12) & (y < 0.04)
def shell(t_crown, t_back, t_side, drop=0.0):
    off = (t_crown * W_crown + t_back * W_back + t_side * W_side) * front
    Q = P.copy(); Q[H] = P[H] + rad * off[:, None]
    if drop:
        # (a smooth field, not just the edge: full on the shell's edge above the ear, gone 2.5 cm up it, so the hair
        # comes down over the ear without folding the shell's triangles)
        w = np.clip(1 - cKDTree(P[H[over_ear]]).query(P[H])[0] / 0.025, 0, 1); w = w * w * (3 - 2 * w)
        Q[H, 1] -= drop * w; Q[H] += rad * (0.008 * w)[:, None]
    return Q
masks = {}
def panel_mask(name):
    img = cv2.imread(os.path.join(SD, name + '.png')); bg = np.median(np.concatenate([img[:8].reshape(-1, 3), img[:, :8].reshape(-1, 3)]), 0)
    m = (np.abs(img.astype(int) - bg).sum(2) > 40).astype(np.uint8); return cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)) > 0
def head_mask(Q, p):
    uv, _ = lab_project(p['yaw'], p['pitch'], Q); uv = sim(uv, p['scale'], p['roll'], p['shift'])
    m = np.zeros((512, 512), np.uint8)
    for t in np.vstack([skin_tri, hair_tri]): cv2.fillConvexPoly(m, uv[t].astype(np.int32), 1)
    # (compared above the jaw: the row of the head's points 9 cm below the eyes)
    jaw = uv[np.abs(Q[:, 1] + 0.09) < 0.004][:, 1]; cut = int(np.median(jaw)) if len(jaw) else 512
    return m > 0, cut
WEIGHT = {'p2-threequarter-right': 1, 'p3-front': 1, 'p4-front-left': 1, 'p6-rear': 0.5}
PM = {n: panel_mask(n) for n in WEIGHT}
def score(Q):
    tot, per = 0, {}
    for n, w in WEIGHT.items():
        hm, cut = head_mask(Q, S['panels'][n]); a, b = hm[:cut], PM[n][:cut]
        iou = (a & b).sum() / max(1, (a | b).sum()); per[n] = round(float(iou), 3); tot += w * iou
    return tot / sum(WEIGHT.values()), per
base = score(P)
best = None
for tc, tb, ts in itertools.product((0, 0.01), (0.02, 0.03, 0.04, 0.05), (0.01, 0.015, 0.02, 0.025, 0.03)):
    sc, per = score(shell(tc, tb, ts))
    if best is None or sc > best[0]: best = (sc, per, (tc, tb, ts))
    print(tc, tb, ts, round(sc, 4), flush=True)
grid_best = {'score': round(float(best[0]), 4), 'thickness_cm': [v * 100 for v in best[2]], 'panels': best[1]}
# (the choice: the sheet's views keep asking for more, at the grid's edge, but Astra flags their crown and rear as fuller
# than the card. The card's own outline (the frontal panel) peaks at sides 2 cm with back 3 cm; that's taken, and the
# generated views' wish for more is reported, not followed. The rear panel, placed by two ear points, disagrees the
# more the fuller: reported too)
tc, tb, ts = 0.0, 0.03, 0.02
Q = shell(tc, tb, ts, drop=0.012)
after, per_after = score(Q)
report = {'before': {'score': round(float(base[0]), 4), 'panels': base[1]}, 'thickness_cm': {'crown': tc * 100, 'back': tb * 100, 'sides': ts * 100},
          'after': {'score': round(float(after), 4), 'panels': per_after}, 'over_ear_vertices': int(over_ear.sum()), 'over_ear_drop_mm': 12, 'grid_best': grid_best}
# ── write: positions (int16, 0.1 mm) and normals for the shell
def put(k, arr):
    l = meta['layout'][k]; q = np.round(arr / l['scale']).astype(l['dtype']) if 'scale' in l else arr.astype(l['dtype'])
    b = bytearray(raw[l['file']]); b[l['offset']:l['offset'] + l['bytes']] = q.tobytes(); raw[l['file']] = bytes(b)
fn = np.cross(Q[hair_tri[:, 1]] - Q[hair_tri[:, 0]], Q[hair_tri[:, 2]] - Q[hair_tri[:, 0]]); Nh = np.zeros_like(Q)
for k in range(3): np.add.at(Nh, hair_tri[:, k], fn)
Nh /= np.linalg.norm(Nh, axis=1, keepdims=True) + 1e-12
Nall = Nn.copy(); Nall[H] = Nh[H]
# (the shell's normals point outward: flip any that face the head's centre)
flip = ((Q[H] - cen) * Nall[H]).sum(1) < 0; Nall[H[flip]] *= -1
put('position', Q); put('normal', np.clip(Nall, -1, 1))
# (the card's uv for the moved shell, through its affine camera)
A = np.array(meta['cardAffine']); UVn = g('uv').astype(np.float64).copy(); UVn[H] = np.c_[Q[H], np.ones(len(H))] @ A.T
l = meta['layout']['uv']; b = bytearray(raw[l['file']]); b[l['offset']:l['offset'] + l['bytes']] = np.round(np.clip(UVn, 0, 1) / l['scale']).astype(l['dtype']).tobytes(); raw[l['file']] = bytes(b)
for f in 'vi': open(D + f'head-{f}.bin', 'wb').write(raw[f])
meta['hair'] = report; json.dump(meta, open(D + 'head.json', 'w'), indent=1)
json.dump(report, open(os.path.join(here, 'hair.json'), 'w'), indent=1)
print(json.dumps(report))
