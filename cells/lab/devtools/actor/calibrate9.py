"""Before 9B (research.md, 7j; Astra's four investigations), on the shared parts (recon.py):

1. **The camera solver's round trip.** The head rendered at exactly known cameras (calib.mjs): near-orthographic and
   85 mm, elevations 0°, 10°, 20°, framing varied. The whole pipeline is run on the renders: MediaPipe's landmarks, marks
   at the same features 9A was marked at (the visible helix top, the lobe, the nose tip and chin in the profiles; and,
   apart, the ear's attachment: the tragus and the lobe's root), the same orbit solve. Does it recover the poses? Then the
   coupling: the head rendered with its face 15% shallower, or its ears 15 mm further back, solved with the head as it
   is. Does a geometric error come out as a camera error, and which way?
2. **The hair, on the head as it is.** 9A's hair envelope transplanted onto A (fitted with C's cameras), and refitted
   with A's own cameras; both judged on the held-out cards, the segmentation now isolated to the subject.
3. **The ear, decomposed.** Its root (height, depth), the pinna's size, flare (about the vertical through its root) and
   tilt, apart from the face's depth and the camera. Each feature's sensitivity to each (px per unit, and how alike a
   camera error and an ear change look), then the ear fitted on 9A's profiles with the cameras fixed and with their yaw
   free within ±5°, judged on the held-out cards by the attachment marks.
  python3 calibrate9.py <calib dir: A/ Dface/ Dear/ configs.json> <r9a dir>
"""
import sys, os, json, numpy as np, cv2
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import recon as R
from scipy.optimize import least_squares, minimize
CD, RD = sys.argv[1:3]
here = os.path.dirname(os.path.abspath(__file__))
out = {}
# ── 1. the round trip
cfg = json.load(open(os.path.join(CD, 'configs.json')))
MARKS9A = {0: ['right.top', 'right.bottom', 'left.top', 'left.bottom'], 45: ['left.top', 'left.bottom'], 90: ['left.top', 'left.bottom', 'nose', 'chin'], 135: ['left.top', 'left.bottom'],
           180: [], 225: ['right.top', 'right.bottom'], 270: ['right.top', 'right.bottom', 'nose', 'chin'], 315: ['right.top', 'right.bottom']}
ATTACH = {90: ['left.tragus', 'left.lobeattach', 'nose', 'chin'], 270: ['right.tragus', 'right.lobeattach', 'nose', 'chin'], 45: ['left.tragus', 'left.lobeattach'], 315: ['right.tragus', 'right.lobeattach'],
          135: ['left.lobeattach'], 225: ['right.lobeattach'], 0: [], 180: []}
def lab_cam(c):
    y_, p_ = np.radians(c['yaw']), np.radians(c['pitch']); eye = np.array([np.sin(y_) * np.cos(p_), np.sin(p_), np.cos(y_) * np.cos(p_)]) * c['dist']; tgt = np.array([0, -0.02, 0])
    z = eye - tgt; z /= np.linalg.norm(z); x = np.cross([0, 1, 0], z); x /= np.linalg.norm(x); yv = np.cross(z, x); f = (c['N'] / 2) * c['mm'] / 18
    def pj(X):
        cc = (X - eye) @ np.stack([x, yv, z]).T; return np.stack([c['N'] / 2 + f * cc[:, 0] / -cc[:, 2], c['N'] / 2 - f * cc[:, 1] / -cc[:, 2]], 1), -cc[:, 2]
    return pj
def visible(P, pj, N):
    uv, dist = pj(P); zb = np.full((N, N), 1e9, np.float32); dtri = dist[R.TRIS].mean(1)
    for i in np.argsort(-dtri): cv2.fillConvexPoly(zb, uv[R.TRIS[i]].astype(np.int32), float(dtri[i]))
    ui = np.clip(uv[:, 0].astype(int), 0, N - 1); vi = np.clip(uv[:, 1].astype(int), 0, N - 1)
    return dist <= zb[vi, ui] + 0.004, uv
def true_marks(c, P, L, keys):
    pj = lab_cam(c); vis, uv = visible(P, pj, c['N']); m = {}
    for k in keys:
        if k in ('nose', 'chin'): m[k] = pj(L[[1 if k == 'nose' else 152]])[0][0]; continue
        side, which = k.split('.')
        if which in ('tragus', 'lobeattach'): m[k] = pj(R.ear_anchor(P, side, which)[None])[0][0]; continue
        idx = R.EAR[side][vis[R.EAR[side]]]                 # (as a hand marks it: the extreme of what's visible)
        if len(idx) < 5: continue
        q = uv[idx]; m[k] = q[np.argmin(q[:, 1])] if which == 'top' else q[np.argmax(q[:, 1])]
    return {k: tuple(v) for k, v in m.items()}
def round_trip(set_name, img_dir, P_true, L_true, keys_of):
    cs = [c for c in cfg if c['set'] == set_name]; panels = []
    for c in cs:
        o = R.load(c['id'], cv2.imread(os.path.join(CD, img_dir, c['id'] + '.png')), marks=true_marks(c, P_true, L_true, keys_of[c['yaw']]))
        panels.append(o)
    AZn = np.radians([c['yaw'] for c in cs])
    x, C_ = R.solve_panels(panels, AZn, R.P0, R.LM0)
    az = [(float(np.degrees(x[3 + 6 * i])) - c['yaw'] + 180) % 360 - 180 for i, c in enumerate(cs)]
    return {'azimuth_error_deg': [round(a, 1) for a in az], 'faces_found': [o['L2'] is not None for o in panels],
            'bow_deg': round(float(np.degrees(x[0])), 1), 'elevation_deg': round(float(np.degrees(x[1])), 1), 'true_elevation_deg': cs[0]['pitch']}
c_face = np.array([-0.15, 0, 0, 0, 0, 0, 0, 0]); c_ear = np.array([0, 0, 0, 0, 0, -0.015, 0, -0.015])
TRUTH = {'A': (R.P0, R.LM0), 'Dface': (R.deform_C(R.P0, c_face, R.ear_w), R.deform_C(R.LM0, c_face)), 'Dear': (R.deform_C(R.P0, c_ear, R.ear_w), R.LM0)}
rt = {}
for s_ in ('ortho10', 'persp85', 'ortho0', 'ortho20', 'crop'):
    rt[s_] = round_trip(s_, 'A', *TRUTH['A'], MARKS9A); print('round trip', s_, rt[s_], flush=True)
rt['ortho10 (attachment marks)'] = round_trip('ortho10', 'A', *TRUTH['A'], ATTACH); print('attach', rt['ortho10 (attachment marks)'], flush=True)
for k in ('Dface', 'Dear'):
    rt[f'{k} solved with A'] = round_trip('ortho10', k, *TRUTH[k], MARKS9A); print(k, rt[f'{k} solved with A'], flush=True)
out['round_trip'] = rt
# ── 9A and the held-out cards, the segmentation isolated, attachment marks added
lmj = json.load(open(os.path.join(RD, 'lm.json')))
M9 = {
    'az000': {'right.top': (138, 182), 'right.bottom': (142, 233), 'left.top': (300, 176), 'left.bottom': (304, 222)},
    'az045': {'left.top': (300, 158), 'left.bottom': (305, 222)},
    'az090': {'left.top': (262, 157), 'left.bottom': (266, 212), 'nose': (104, 235), 'chin': (158, 318), 'left.tragus': (237, 197), 'left.lobeattach': (240, 225)},
    'az135': {'left.top': (170, 183), 'left.bottom': (168, 226)}, 'az180': {},
    'az225': {'right.top': (305, 161), 'right.bottom': (308, 217)},
    'az270': {'right.top': (192, 157), 'right.bottom': (195, 213), 'nose': (339, 237), 'chin': (291, 309), 'right.tragus': (213, 197), 'right.lobeattach': (197, 227)},
    'az315': {'right.top': (140, 166), 'right.bottom': (145, 234)},
}
MH = {'turn-c3': {'right.top': (454, 282), 'right.bottom': (504, 366), 'right.tragus': (504, 326), 'right.lobeattach': (515, 355)},
      'window': {'right.top': (377, 253), 'right.bottom': (415, 345), 'right.tragus': (418, 314), 'right.lobeattach': (424, 358)},
      'turn-window': {'right.top': (369, 299), 'right.bottom': (427, 382), 'right.tragus': (425, 356), 'right.lobeattach': (441, 389)}}
AZ9 = np.radians([0, 45, 90, 135, 180, 225, 270, 315])
P9 = [R.load(f'az{a:03d}', os.path.join(RD, f'az{a:03d}.png'), marks=M9[f'az{a:03d}'], L2=lmj.get(f'az{a:03d}'), detect=False) for a in (0, 45, 90, 135, 180, 225, 270, 315)]
HELD = [R.load(n, R.DD + f'a-william-{n}.webp', marks=MH[n]) for n in MH]
def held_eval(P, L, marks_only=None):
    rep = {}
    for o in HELD:
        Rm, s, t = R.solve_free(o, P, L); R.feat_res(o, Rm, s, t, P, L, use_marks=False)
        m = R.measures(o, P, L, Rm, s, t); rep[o['name']] = {k: v for k, v in m.items() if not k.startswith('_')}
        for k in ('_img', '_cut'): o.pop(k, None)
    return rep
# ── 2. the hair on A
xA, CA = R.solve_panels(P9, AZ9, R.P0, R.LM0)
tj = json.load(open(os.path.join(here, 'turnaround.json'))); hs_C = np.array(tj['hair_sh'])
def with_hair(h): P = R.P0.copy(); P[R.H] += R.radH * np.maximum(R.SHH @ h, -0.015)[:, None]; return P
def hair_loss(h):
    Ph = with_hair(h); tot = 0
    for i, o in enumerate(P9):
        if o['name'] == 'az180': continue                   # (no camera: nothing rigid places it)
        Rm, s, t = CA[i]; img, uv = R.render(o, Ph, Rm, s, t)
        jaw = uv[np.abs(Ph[:, 1] + 0.10) < 0.004][:, 1]; cut = int(np.median(jaw)); oh = o['seg'] == 1
        tot += 1 - (((img == 1) & oh)[:cut].sum() / max(1, ((img == 1) | oh)[:cut].sum()))
    return tot + 50 * float((h ** 2).sum())
hs_A = minimize(hair_loss, np.zeros(9), method='Powell', options={'maxiter': 2, 'xtol': 1e-3, 'ftol': 1e-3}).x
hair = {'A': held_eval(R.P0, R.LM0), 'A + 9A hair (transplanted from C)': held_eval(with_hair(hs_C), R.LM0), 'A + 9A hair (refitted on A)': held_eval(with_hair(hs_A), R.LM0)}
out['hair'] = {'held': hair, 'hair_sh_refit_on_A': [round(float(v), 4) for v in hs_A]}
print('hair', json.dumps({k: {n: (v['head_iou'], v['hair_iou']) for n, v in r.items()} for k, r in hair.items()}), flush=True)
# ── 3. the ear, decomposed: root (dy, dz), pinna log-scale, flare, tilt; per side
def root_of(P, side): E = P[R.EAR[side]]; return E[np.argsort(np.abs(E[:, 0]))[:max(8, len(E) // 6)]].mean(0)
def rot(axis, a):
    axis = np.asarray(axis, float); axis /= np.linalg.norm(axis); K = np.array([[0, -axis[2], axis[1]], [axis[2], 0, -axis[0]], [-axis[1], axis[0], 0]])
    return np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K
EN = ['root_dy', 'root_dz', 'log_scale', 'flare', 'tilt']; ES = np.array([0.001, 0.001, 0.01, np.radians(1), np.radians(1)])   # (units: mm, mm, 1%, 1°, 1°)
def ear_head(e):
    P = R.P0.copy()
    for side, sg in (('right', -1), ('left', 1)):
        p = e[side] * ES; r0 = root_of(R.P0, side); idx = R.EAR[side]
        Rf = rot([0, 1, 0], sg * p[3]) @ rot([1, 0, 0], p[4])          # (flare: the ear's back out from the skull; tilt: about the side-to-side axis)
        P[idx] = r0 + ((R.P0[idx] - r0) * np.exp(p[2])) @ Rf.T
        P[:, 1] += p[0] * R.ear_w[side]; P[:, 2] += p[1] * R.ear_w[side]
    return P
zero = {'right': np.zeros(5), 'left': np.zeros(5)}
def mark_vec(o, P, cam):
    Rm, s, t = cam; v = []
    for k in ('top', 'bottom', 'tragus', 'lobeattach'):
        for side in ('right', 'left'):
            kk = f'{side}.{k}'
            if kk not in o['marks']: continue
            q = R.proj(Rm, s, t, R.ear_anchor(P, side, k)[None])[0] if k in ('tragus', 'lobeattach') else R.ear_ext(R.proj(Rm, s, t, P[R.EAR[side]]), k)
            v.append((kk, q))
    return v
def yaw_cam(cam, dyaw):
    Rm, s, t = cam; Ry = rot([0, 1, 0], dyaw); return (Rm @ Ry, s, t)
sens = {}
for i, o in enumerate(P9 + HELD):
    cam = CA[i] if i < len(P9) else R.solve_free(o, R.P0, R.LM0)
    if not any(('tragus' in k or 'lobeattach' in k) for k in o['marks']): continue
    base = dict(mark_vec(o, R.P0, cam)); side = 'left' if any(k.startswith('left') for k in o['marks']) else 'right'
    cols = {}
    for j, n in enumerate(EN):
        e = {'right': np.zeros(5), 'left': np.zeros(5)}; e[side][j] = 1; m = dict(mark_vec(o, ear_head(e), cam))
        cols[n] = np.concatenate([m[k] - base[k] for k in base])
    m = dict(mark_vec(o, R.P0, yaw_cam(cam, np.radians(1)))); cols['camera_yaw_1deg'] = np.concatenate([m[k] - base[k] for k in base])
    Pf = R.deform_C(R.P0, np.array([0.01, 0, 0, 0, 0, 0, 0, 0]), R.ear_w); m = dict(mark_vec(o, Pf, cam)); cols['face_depth_1pct'] = np.concatenate([m[k] - base[k] for k in base])
    nrm = {k: round(float(np.linalg.norm(v)), 2) for k, v in cols.items()}
    cosine = {n: round(float(abs(cols[n] @ cols['camera_yaw_1deg']) / (np.linalg.norm(cols[n]) * np.linalg.norm(cols['camera_yaw_1deg']) + 1e-9)), 2) for n in EN + ['face_depth_1pct']}
    sens[o['name']] = {'px_per_unit': nrm, 'alike_camera_yaw (|cos|)': cosine, 'yaw_1deg_equals_root_dz_mm': round(nrm['camera_yaw_1deg'] / max(nrm['root_dz'], 1e-9), 2)}
    print('sensitivity', o['name'], sens[o['name']], flush=True)
out['ear_sensitivity'] = sens
# (the fit: on 9A's two profiles (their attachment and extreme marks), cameras fixed, then their yaw free within ±5°)
fitv = [2, 6]
def ear_fit(free_yaw):
    def res(z):
        e = {'right': z[:5], 'left': z[5:10]}; P = ear_head(e); r = []
        for jj, i in enumerate(fitv):
            o = P9[i]; cam = yaw_cam(CA[i], z[10 + jj]) if free_yaw else CA[i]
            for k, q in mark_vec(o, P, cam): r += list((q - np.array(o['marks'][k])) * ([0.5, 1] if k.endswith(('top', 'bottom')) else [1, 1]))
        return np.array(r + list(z[:10] * 0.3) + ([np.degrees(v) / 5 for v in z[10:12]] if free_yaw else []))
    z0 = np.zeros(12 if free_yaw else 10); s_ = least_squares(res, z0); return s_.x
def held_ears(e):
    P = ear_head(e); rep = {}
    for o in HELD:
        cam = R.solve_free(o, P, R.LM0); rep[o['name']] = {k: round(float(np.linalg.norm(q - np.array(o['marks'][k]))), 1) for k, q in mark_vec(o, P, cam)}
    return rep
ef = ear_fit(False); efy = ear_fit(True)
out['ear_fit'] = {
    'cameras fixed': {'right': dict(zip(EN, np.round(ef[:5] * ES * [1000, 1000, 100, 57.3, 57.3], 2))), 'left': dict(zip(EN, np.round(ef[5:10] * ES * [1000, 1000, 100, 57.3, 57.3], 2)))},
    'yaw free ±5°': {'right': dict(zip(EN, np.round(efy[:5] * ES * [1000, 1000, 100, 57.3, 57.3], 2))), 'left': dict(zip(EN, np.round(efy[5:10] * ES * [1000, 1000, 100, 57.3, 57.3], 2))), 'yaw_deg': [round(float(np.degrees(v)), 1) for v in efy[10:12]]},
    'units': 'root mm, scale %, flare and tilt degrees',
    'held': {'A': held_ears(zero), 'fit, cameras fixed': held_ears({'right': ef[:5], 'left': ef[5:10]}), 'fit, yaw free': held_ears({'right': efy[:5], 'left': efy[5:10]})}}
print('ear fit', json.dumps(out['ear_fit']), flush=True)
json.dump(out, open(os.path.join(here, 'calibrate9.json'), 'w'), indent=1, default=lambda o: o.tolist() if hasattr(o, 'tolist') else str(o))
print('done')
