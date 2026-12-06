"""Round 9B.1's other finding (research.md, 7k): the face's own profile. At the true profiles, both of 9B's photographs
put the nose's tip 5–9 mm further forward than the head has it, the upper lip a little back and the lower lip a little
forward, consistently on both sides; the frontal card can't see nasal projection at all. A candidate: the nose's
projection and the lips' and chin's depth (local, smooth), fitted to the two profiles' face points alone, the cameras
near the true profiles (azimuth within ±8°). Judged where it can be checked independently: the held-out cards' face
landmarks (seen 26–40° round, where nasal depth shows), the reading card's own landmarks (the anchor must not get
worse), and 9A's two near-profiles (their nose and chin, with their cameras from 7i).
  python3 nose9b.py
"""
import sys, os, json, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import recon as R
from scipy.optimize import least_squares
here = os.path.dirname(os.path.abspath(__file__))
sys.argv = ['x', '/tmp/x', '/tmp/x']; exec(open(os.path.join(here, 'profiles9b.py')).read().split("def sweep(P, L):")[0])
NOSE_TIP = R.LM0[1]; UL = R.LM0[0]; LL = R.LM0[17]; CH = R.LM0[152]
def bump(X, c, r): return np.clip(1 - np.linalg.norm(X - c, axis=1) / r, 0, 1) ** 2
def face_def(X, p):
    Q = X.copy(); Q[:, 2] += p[0] * bump(X, NOSE_TIP, 0.03) + p[1] * bump(X, UL, 0.015) + p[2] * bump(X, LL, 0.015) + p[3] * bump(X, CH, 0.025); return Q
NAMES = ['nose_mm', 'upper_lip_mm', 'lower_lip_mm', 'chin_mm']
def fit():
    def res(z):
        p = z[:4] / 1000; L = face_def(R.LM0, p); r = []
        for j, (side, pr) in enumerate(PROF.items()):
            obs = np.array([pr['face'][k] for k in FACE] + [pr['face']['eye']], float); X = face_pts(side, L)
            az = np.radians(pr['az0'] + z[4 + j]); Rm = cam_at(az, z[6 + 3 * j], z[7 + 3 * j]); s = np.exp(z[8 + 3 * j]) 
            t = (obs - s * X @ Rm.T).mean(0); r += list((s * X @ Rm.T + t - obs).ravel())
            r += [z[4 + j] / 8.0 * 5]                                     # (near the true profile, ±8°)
        return np.array(r + list(z[:4] * 0.3))
    z0 = np.r_[np.zeros(4), 0, 0, 0, 0, np.log(4100), 0, 0, np.log(4100)]
    return least_squares(res, z0).x
z = fit(); p = z[:4] / 1000
out = {'parameters_mm': dict(zip(NAMES, np.round(z[:4], 1).tolist())), 'profile_azimuth_offsets_deg': np.round(z[4:6], 1).tolist()}
P_N = face_def(R.P0, p); L_N = face_def(R.LM0, p)
def profile_face_px(L):
    o = {}
    for side, pr in PROF.items():
        best = min(solve_at(side, np.radians(pr['az0'] + d), R.P0, L)[3] for d in range(-8, 9, 2)); o[side] = round(best, 1)
    return o
def held_face(P, L):
    o = {}
    for n in ('turn-c3', 'window', 'turn-window'):
        ob = R.load(n, R.DD + f'a-william-{n}.webp'); Rm, s, t = R.solve_free(ob, P, L); R.feat_res(ob, Rm, s, t, P, L, use_marks=False)
        o[n] = round(float(np.median(np.linalg.norm(R.proj(Rm, s, t, L[ob['use']]) - ob['L2'][ob['use']], axis=1))), 2)
    ob = R.load('card', R.DD + 'a-william-direct.webp'); Rm, s, t = R.solve_free(ob, P, L); R.feat_res(ob, Rm, s, t, P, L, use_marks=False)
    o['reading card (the anchor)'] = round(float(np.median(np.linalg.norm(R.proj(Rm, s, t, L[ob['use']]) - ob['L2'][ob['use']], axis=1))), 2)
    return o
out['profiles_face_px (within ±8° of true)'] = {'A': profile_face_px(R.LM0), 'N': profile_face_px(L_N)}
out['held_face_landmarks_px'] = {'A': held_face(R.P0, R.LM0), 'N': held_face(P_N, L_N)}
# (9A's near-profiles: their nose and chin through 7i's cameras for A)
C = json.load(open(os.path.join(here, 'turnaround-cams.json'))); M9 = {'az090': {'nose': (104, 235), 'chin': (158, 318)}, 'az270': {'nose': (339, 237), 'chin': (291, 309)}}
def r9a(L):
    o = {}
    for n, m in M9.items():
        c = C[n]; Rm = np.array(c['R']); q = {k: R.proj(Rm, c['s'], np.array(c['t']), L[[1 if k == 'nose' else 152]])[0] for k in m}
        o[n] = {k: round(float(np.linalg.norm(q[k] - np.array(v))), 1) for k, v in m.items()}
    return o
out['9A_near_profiles_px'] = {'A': r9a(R.LM0), 'N': r9a(L_N)}
json.dump(out, open(os.path.join(here, 'nose9b.json'), 'w'), indent=1); print(json.dumps(out, indent=1))
