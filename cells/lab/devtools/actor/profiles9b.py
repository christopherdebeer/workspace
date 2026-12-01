"""Round 9B.1: William's two true profiles (research.md, 7k), Astra's protocol. The ear's attachment (the tragus, the
lobe's root) is kept for evaluation, never used to place the camera: using the tragus to pin the camera and then scoring
the tragus would make agreement partly inevitable.

For each profile, the camera's yaw is swept across the plausible range. At each yaw the rest of the camera (pitch, roll:
the bow shows as roll in a profile, scale, shift) is solved from the face alone: the nose tip, subnasale, the lips, the
chin's bottom and the near eye's outer corner, all on the face's midline or the near eye, marked by hand. That gives the
face's fit and, through the same camera, where the head puts the ear's root, against where the photograph has it.
Acceptable cameras are those whose face fit is within 2 px of the best. If both profiles ask for the same fore–aft
move of the ear's root across their acceptable cameras, that one move is tried on the held-out cards; otherwise the
head is left alone.
  python3 profiles9b.py <r9b dir: profile-faceright.png, profile-faceleft.png> <out dir>
"""
import sys, os, json, numpy as np, cv2
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import recon as R
from scipy.optimize import least_squares
RD, OUT = sys.argv[1:3]; os.makedirs(OUT, exist_ok=True)
here = os.path.dirname(os.path.abspath(__file__))
FACE = {'nose': 1, 'subnasale': 2, 'upperlip': 0, 'lowerlip': 17, 'menton': 152}
PROF = {
    # (face-right: the camera at his right, head-frame azimuth −90°; face-left: at his left, +90°)
    'right': {'file': 'profile-faceright.png', 'az0': -90, 'eye': 33,
              'face': {'nose': (998, 824), 'subnasale': (904, 852), 'upperlip': (908, 924), 'lowerlip': (892, 964), 'menton': (852, 1088), 'eye': (816, 708)},
              'ear': {'tragus': (522, 712), 'lobeattach': (526, 826)}},
    'left': {'file': 'profile-faceleft.png', 'az0': 90, 'eye': 263,
             'face': {'nose': (148, 824), 'subnasale': (212, 852), 'upperlip': (224, 928), 'lowerlip': (244, 956), 'menton': (292, 1088), 'eye': (316, 712)},
             'ear': {'tragus': (618, 695), 'lobeattach': (610, 787)}},
}
def cam_at(az, pitch, roll):
    d = np.array([np.sin(az) * np.cos(pitch), np.sin(pitch), np.cos(az) * np.cos(pitch)]); return R.look(d, np.array([0, 1.0, 0]), roll)
def face_pts(side, L): return np.array([L[FACE[k]] for k in FACE] + [L[PROF[side]['eye']]])
def solve_at(side, az, P, L):
    pr = PROF[side]; obs = np.array([pr['face'][k] for k in FACE] + [pr['face']['eye']], float); X = face_pts(side, L)
    def res(x): return (R.proj(cam_at(az, x[0], x[1]), np.exp(x[2]), x[3:5], X) - obs).ravel()
    best = None
    for r0 in (-0.4, 0.0, 0.4):
        s_ = least_squares(res, [0.0, r0, np.log(3500.0), obs[:, 0].mean(), obs[:, 1].mean()])
        if best is None or s_.cost < best.cost: best = s_
    x = best.x; Rm = cam_at(az, x[0], x[1]); s = np.exp(x[2]); t = x[3:5]
    return Rm, s, t, float(np.median(np.linalg.norm(res(x).reshape(-1, 2), axis=1))), x
def ear_pred(side, P, Rm, s, t): return {k: R.proj(Rm, s, t, R.ear_anchor(P, side, k)[None])[0] for k in ('tragus', 'lobeattach')}
def sweep(P, L):
    out = {}
    for side, pr in PROF.items():
        rows = []
        for daz in range(-30, 31, 2):
            az = np.radians(pr['az0'] + daz); Rm, s, t, fres, x = solve_at(side, az, P, L); q = ear_pred(side, P, Rm, s, t)
            diff = np.array([np.array(pr['ear'][k]) - q[k] for k in q]).mean(0)
            # (the ear root's move in the head frame that would close it: up (y) and forward (z), through this camera)
            J = np.stack([s * Rm[:, 1], s * Rm[:, 2]], 1); dyz = np.linalg.lstsq(J, diff, rcond=None)[0] * 1000
            err = float(np.mean([np.linalg.norm(np.array(pr['ear'][k]) - q[k]) for k in q]))
            rows.append(dict(azimuth=pr['az0'] + daz, face_px=round(fres, 2), ear_px=round(err, 1), scale_px_per_m=round(float(s), 0),
                             roll_deg=round(float(np.degrees(x[1])), 1), pitch_deg=round(float(np.degrees(x[0])), 1), move_up_mm=round(float(dyz[0]), 1), move_forward_mm=round(float(dyz[1]), 1)))
        fmin = min(r['face_px'] for r in rows)
        for r in rows: r['acceptable'] = r['face_px'] <= fmin + 2.0
        out[side] = rows
    return out
A = sweep(R.P0, R.LM0)
summary = {}
for side, rows in A.items():
    acc = [r for r in rows if r['acceptable']]; best = min(rows, key=lambda r: r['face_px'])
    summary[side] = {'best_face_azimuth': best['azimuth'], 'best_face_px': best['face_px'], 'ear_px_at_best_face': best['ear_px'],
                     'acceptable_azimuths': [acc[0]['azimuth'], acc[-1]['azimuth']], 'ear_px_range': [min(r['ear_px'] for r in acc), max(r['ear_px'] for r in acc)],
                     'move_forward_mm_range': [min(r['move_forward_mm'] for r in acc), max(r['move_forward_mm'] for r in acc)],
                     'move_up_mm_range': [min(r['move_up_mm'] for r in acc), max(r['move_up_mm'] for r in acc)]}
    print(side, summary[side], flush=True)
# ── the decision: do both profiles ask for the same fore–aft move across their acceptable cameras?
fr, fl = summary['right']['move_forward_mm_range'], summary['left']['move_forward_mm_range']
overlap = [max(fr[0], fl[0]), min(fr[1], fl[1])]
same_sign = (fr[0] > 0 and fl[0] > 0) or (fr[1] < 0 and fl[1] < 0)
decision = {'forward_ranges_mm': {'right': fr, 'left': fl}, 'overlap_mm': overlap if overlap[0] <= overlap[1] else None, 'both_ask_same_direction': bool(same_sign)}
# (the single move to try: the middle of the overlap if there is one; else nothing)
held = None
if decision['overlap_mm'] and same_sign:
    dz = float(np.mean(overlap)) / 1000; dyr = np.mean([np.mean(summary[s]['move_up_mm_range']) for s in summary]) / 1000
    decision['move_tried_mm'] = {'forward': round(dz * 1000, 1), 'up': round(float(dyr) * 1000, 1)}
    Pm = R.P0.copy()
    for side in ('right', 'left'): Pm[:, 1] += dyr * R.ear_w[side]; Pm[:, 2] += dz * R.ear_w[side]
    MH = {'turn-c3': {'right.tragus': (504, 326), 'right.lobeattach': (515, 355)}, 'window': {'right.tragus': (418, 314), 'right.lobeattach': (424, 358)}, 'turn-window': {'right.tragus': (425, 356), 'right.lobeattach': (441, 389)}}
    def rot(axis, a):
        axis = np.asarray(axis, float); axis /= np.linalg.norm(axis); K = np.array([[0, -axis[2], axis[1]], [axis[2], 0, -axis[0]], [-axis[1], axis[0], 0]]); return np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K
    held = {}
    for n, m in MH.items():
        o = R.load(n, R.DD + f'a-william-{n}.webp', marks=m); row = {}
        for tag, P in (('A', R.P0), ('A + move', Pm)):
            Rm, s, t = R.solve_free(o, P, R.LM0); use = o['use']; vals = []
            # (the card's own yaw ambiguity, as in 7j: the camera turned within the face's acceptable fit)
            for a in range(-10, 31, 5):
                Rc = Rm @ rot([0, 1, 0], np.radians(a)); t2 = (o['L2'][use] - s * R.LM0[use] @ Rc.T).mean(0)
                fpx = float(np.median(np.linalg.norm(R.proj(Rc, s, t2, R.LM0[use]) - o['L2'][use], axis=1)))
                e = float(np.mean([np.linalg.norm(np.array(m[k]) - R.proj(Rc, s, t2, R.ear_anchor(P, 'right', k.split('.')[1])[None])[0]) for k in m]))
                vals.append((a, round(fpx, 1), round(e, 1)))
            f0 = min(v[1] for v in vals); acc = [v for v in vals if v[1] <= f0 + 2.0]
            row[tag] = {'at_face_best': [v for v in vals if v[1] == f0][0][2], 'best_within_acceptable': min(v[2] for v in acc)}
        held[n] = row; print('held', n, row, flush=True)
json.dump({'sweep': A, 'summary': summary, 'decision': decision, 'held': held}, open(os.path.join(here, 'profiles9b.json'), 'w'), indent=1)
# ── the plots: per profile, the face's fit and the ear's error against the azimuth; the acceptable band shaded
W, H = 900, 380; img = np.full((H * 2, W, 3), 250, np.uint8)
for j, (side, rows) in enumerate(A.items()):
    y0 = j * H; az = [r['azimuth'] for r in rows]; a0, a1 = min(az), max(az)
    X = lambda a: int(60 + (a - a0) / (a1 - a0) * (W - 90))
    acc = [r['azimuth'] for r in rows if r['acceptable']]
    cv2.rectangle(img, (X(acc[0]), y0 + 30), (X(acc[-1]), y0 + H - 40), (225, 240, 225), -1)
    for key, col, k in (('face_px', (200, 90, 40), 6.0), ('ear_px', (40, 40, 210), 1.0)):
        pts = [(X(r['azimuth']), int(y0 + H - 40 - min(r[key] * k, H - 80))) for r in rows]
        cv2.polylines(img, [np.array(pts, np.int32)], False, col, 2)
    cv2.putText(img, f"{side} profile: face fit (blue, x6) and ear-root error (red), px, against camera azimuth; green: acceptable", (10, y0 + 18), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (20, 20, 20), 1, cv2.LINE_AA)
    for a in range(a0, a1 + 1, 10): cv2.putText(img, str(a), (X(a) - 10, y0 + H - 22), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (60, 60, 60), 1, cv2.LINE_AA)
    for v in (0, 20, 40, 60): cv2.putText(img, str(v), (20, int(y0 + H - 40 - v)), cv2.FONT_HERSHEY_SIMPLEX, 0.35, (40, 40, 210), 1, cv2.LINE_AA)
cv2.imwrite(os.path.join(OUT, 'profiles9b.jpg'), img)
# ── overlays: each profile, the head's ear root and face points at the best face camera
tiles = []
for side, pr in PROF.items():
    im = cv2.imread(os.path.join(RD, pr['file'])); best = min(A[side], key=lambda r: r['face_px'])
    Rm, s, t, fres, x = solve_at(side, np.radians(best['azimuth']), R.P0, R.LM0)
    img2, uv = R.render({'im': im}, R.P0, Rm, s, t)
    cs, _ = cv2.findContours((img2 > 0).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE); cv2.drawContours(im, cs, -1, (200, 60, 255), 2)
    cs, _ = cv2.findContours((img2 == 1).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE); cv2.drawContours(im, cs, -1, (60, 60, 255), 2)
    ear = R.proj(Rm, s, t, R.P0[R.EAR[side]])
    for q in ear[::3]: cv2.circle(im, tuple(q.astype(int)), 1, (255, 255, 0), -1)
    for k, v in pr['face'].items(): cv2.circle(im, v, 7, (0, 255, 255), 2)
    for k, v in ear_pred(side, R.P0, Rm, s, t).items(): cv2.drawMarker(im, tuple(v.astype(int)), (255, 0, 255), cv2.MARKER_CROSS, 22, 3)
    for k, v in pr['ear'].items(): cv2.circle(im, v, 9, (0, 220, 0), 3)
    tiles.append(cv2.resize(im, (560, 700)))
cv2.imwrite(os.path.join(OUT, 'profiles9b-overlay.jpg'), np.hstack(tiles))
print(json.dumps(decision))
