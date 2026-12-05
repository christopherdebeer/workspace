"""Stage 2 checkpoint: put both surveys in one frame, check it, export the cameras, draw the audit.

  python3 camera.py

Needs sfm.py A, B and AB. Convention: the joint solve's frame, moved so the first camera (A/0000) is the origin with
its axes, and scaled so the A survey's first-to-last baseline (A/0000 → A/0240) is 1 unit. No metres: nothing in
the shot has been measured. Cameras are exported as OpenCV world-to-camera [R|t] (x right, y down, z forward).

Agreement test: each independent solve is mapped onto the joint one by a robust similarity fitted on shared static
tracks (the same feature in the same image triangulated in both). The independent pair A↔B is also aligned
directly through the start frame both surveys share. Residuals are reported in baseline units.
Writes WORK/camera/{cameras.json, audit.json, *.png} and copies the compact results to static/depth-splats/.
"""
import json, shutil, numpy as np, pycolmap, cv2
import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
from common import WORK, PUBLISH, frame_path, keyframes, write_json, versions

OUT = WORK / 'camera'; OUT.mkdir(parents=True, exist_ok=True)
def load(n): return pycolmap.Reconstruction(str(WORK / 'sfm' / n / 'model' / '0'))
rec = {n: load(n) for n in ('A', 'B', 'AB')}

def obs_map(r):
    """(image name, feature index) → 3D point id"""
    m = {}
    for im in r.images.values():
        for j, p in enumerate(im.points2D):
            if p.has_point3D(): m[(im.name, j)] = p.point3D_id
    return m

def umeyama(X, Y):
    """s, R, t minimising |s R X + t − Y|"""
    mx, my = X.mean(0), Y.mean(0); Xc, Yc = X - mx, Y - my
    U, S, Vt = np.linalg.svd(Yc.T @ Xc / len(X))
    D = np.eye(3); D[2, 2] = np.sign(np.linalg.det(U @ Vt))
    R = U @ D @ Vt; s = np.trace(np.diag(S) @ D) / Xc.var(0).sum()
    return s, R, my - s * R @ mx

def robust_sim(X, Y, thresh, iters=2000, seed=0):
    rng = np.random.default_rng(seed); best = None
    for _ in range(iters):
        i = rng.choice(len(X), 3, replace=False)
        try: s, R, t = umeyama(X[i], Y[i])
        except np.linalg.LinAlgError: continue
        inl = np.linalg.norm(s * (R @ X.T).T + t - Y, axis=1) < thresh
        if best is None or inl.sum() > best.sum(): best = inl
    s, R, t = umeyama(X[best], Y[best])
    res = np.linalg.norm(s * (R @ X.T).T + t - Y, axis=1)
    return s, R, t, res, best

def shared(ra, rb, rename=lambda n: n):
    ma, mb = obs_map(ra), obs_map(rb)
    pairs = {}
    for (n, j), pa in ma.items():
        pb = mb.get((rename(n), j))
        if pb is not None: pairs[pa] = pb
    X = np.array([ra.points3D[a].xyz for a in pairs]); Y = np.array([rb.points3D[b].xyz for b in pairs.values()])
    return X, Y

# --- the normalised frame, from the joint solve
J = rec['AB']
byname = {im.name: im for im in J.images.values()}
T0 = byname['A/0000.jpg'].cam_from_world()
R0 = T0.rotation.matrix(); t0 = T0.translation
unit = np.linalg.norm(byname['A/0240.jpg'].projection_center() - byname['A/0000.jpg'].projection_center())
def to_norm(X): return (R0 @ X.T).T / unit + t0 / unit   # world → frame of camera A/0000, baseline units
med_depth_joint = float(np.median([np.linalg.norm(to_norm(p.xyz[None])[0]) for p in J.points3D.values()]))

# --- independent ↔ joint agreement on shared static tracks
agree = {}
for c in 'AB':
    X, Y = shared(rec[c], J)
    thr = 0.01 * unit * med_depth_joint      # 1% of the median scene depth
    s, R, t, res, inl = robust_sim(X, Y, thr)
    # camera centres of the independent solve, mapped, against the joint ones
    cres = []
    for im in rec[c].images.values():
        Cj = byname[im.name].projection_center()
        cres.append(np.linalg.norm(s * R @ im.projection_center() + t - Cj) / unit)
    rot = []
    for im in rec[c].images.values():
        Ri = im.cam_from_world().rotation.matrix() @ R.T; Rj = byname[im.name].cam_from_world().rotation.matrix()
        rot.append(np.degrees(np.arccos(np.clip((np.trace(Ri.T @ Rj) - 1) / 2, -1, 1))))
    # second view: align on the camera paths alone, then ask how the two solves' surfaces differ with distance
    ims = list(rec[c].images.values())
    Ci = np.array([im.projection_center() for im in ims]); Cj = np.array([byname[im.name].projection_center() for im in ims])
    s2, R2, t2 = umeyama(Ci, Cj)
    Xm = s2 * (R2 @ X.T).T + t2; dj = np.linalg.norm(to_norm(Y), axis=1); dm = np.linalg.norm(to_norm(Xm), axis=1)
    bands = []
    for lo, hi in [(0, 1), (1, 1.5), (1.5, 2), (2, 2.5), (2.5, 3.5)]:
        m = (dj >= lo) & (dj < hi)
        if m.sum(): bands.append({'depth_units': [lo, hi], 'points': int(m.sum()), 'independent_over_joint_depth': float(np.median(dm[m] / dj[m])),
                                  'residual_units': float(np.median(np.linalg.norm(Xm[m] - Y[m], axis=1)) / unit)})
    agree[f'{c}_independent_to_joint'] = {
        'camera_path_fit': {'centre_residual_max_units': float(np.max(np.linalg.norm(s2 * (R2 @ Ci.T).T + t2 - Cj, axis=1)) / unit), 'surface_by_depth': bands},
        'shared_points': int(len(X)), 'inliers': int(inl.sum()), 'inlier_share': float(inl.mean()),
        'point_residual_median': float(np.median(res[inl]) / unit), 'point_residual_p90': float(np.percentile(res[inl], 90) / unit),
        'camera_centre_residual_median': float(np.median(cres)), 'camera_centre_residual_max': float(np.max(cres)),
        'camera_rotation_residual_deg_median': float(np.median(rot)), 'camera_rotation_residual_deg_max': float(np.max(rot))}

# A ↔ B directly, independent solves, through the shared start image (same pixels, so the same features)
X, Y = shared(rec['A'], rec['B'], lambda n: n.replace('A/0000', 'B/0000') if n == 'A/0000.jpg' else '-')
if len(X) >= 3:
    sB = np.median(np.linalg.norm(Y - Y.mean(0), axis=1))
    s, R, t, res, inl = robust_sim(X, Y, 0.01 * sB * 4)
    agree['A_to_B_via_start_frame'] = {'shared_points': int(len(X)), 'inliers': int(inl.sum()), 'inlier_share': float(inl.mean()),
                                       'point_residual_median_over_spread': float(np.median(res[inl]) / sB)}
# the same start image appears twice in the joint solve: it must land in the same place
dA, dB = byname['A/0000.jpg'], byname['B/0000.jpg']
start_gap = float(np.linalg.norm(dA.projection_center() - dB.projection_center()) / unit)
Ra, Rb = dA.cam_from_world().rotation.matrix(), dB.cam_from_world().rotation.matrix()
start_rot = float(np.degrees(np.arccos(np.clip((np.trace(Ra.T @ Rb) - 1) / 2, -1, 1))))

# --- export cameras
cams = {}
for im in sorted(J.images.values(), key=lambda im: im.name):
    T = im.cam_from_world(); R = T.rotation.matrix(); t = T.translation
    # x_cam = R x_world + t; with x_world = R0ᵀ(u·n − t0)… compose with the normalisation
    Rn = R @ R0.T; tn = (t - Rn @ t0) / unit
    cam = J.cameras[im.camera_id]
    clip, fr = im.name.split('/'); fr = int(fr[:4])
    cams.setdefault(clip, []).append({'frame': fr, 'time': fr / 24, 'focal_px': float(cam.params[0]), 'w': cam.width, 'h': cam.height,
                                      'world_to_camera': np.vstack([np.hstack([Rn, tn[:, None]]), [0, 0, 0, 1]]).round(7).tolist()})
pts = np.array([to_norm(p.xyz[None])[0] for p in J.points3D.values()])
col = np.array([p.color for p in J.points3D.values()])
err = np.array([p.error for p in J.points3D.values()])
write_json(OUT / 'cameras.json', {'version': 1, 'convention': 'OpenCV world-to-camera; origin and axes = camera A frame 0; 1 unit = A frame 0 to A frame 240 baseline; not metric',
                                  'principal_point': 'image centre', 'distortion': 'none', 'clips': cams})
np.save(OUT / 'points.npy', np.hstack([pts, col / 255.0, err[:, None]]).astype(np.float32))

# --- audit summary
aud = {n: json.load(open(WORK / 'sfm' / n / 'audit.json')) for n in ('A', 'B', 'AB')}
def per(n): return {p['name']: p for p in aud[n]['models'][0]['per_image']}
resid = {}
for c in 'AB':
    ind, joint = per(c), per('AB')
    resid[c] = [{'image': k, 'independent_median_px': ind[k]['median_px'], 'independent_p90_px': ind[k]['p90_px'],
                 'joint_median_px': joint[k]['median_px'], 'joint_p90_px': joint[k]['p90_px'], 'points': joint[k]['points']} for k in sorted(ind)]
summary = {'unit': 'A/0000→A/0240 baseline', 'median_scene_depth_units': med_depth_joint,
           'solves': {n: {k: aud[n]['models'][0].get(k) for k in ('images', 'points', 'mean_reproj_px', 'tri_angle_deg', 'camera_path_over_scene_depth', 'turn_first_last_deg', 'focal_px', 'low_parallax_warning')} | {'models': len(aud[n]['models']), 'unregistered': aud[n]['unregistered']} for n in ('A', 'B', 'AB')},
           'agreement': agree, 'shared_start_frame': {'centre_gap_units': start_gap, 'rotation_gap_deg': start_rot},
           'residuals_per_image': resid, 'rejected_spans': {'training': 'none: every training keyframe registered in every solve',
           'excluded_by_design': 'held-out 84–107, 180–203 with 12-frame guards; dev 36–47, 140–151'},
           'control_rotation': json.load(open(WORK / 'control' / 'rotation' / 'audit.json'))['passed'] if (WORK / 'control' / 'rotation' / 'audit.json').exists() else None,
           'versions': versions()}
write_json(OUT / 'audit.json', summary)

# --- plots
def C_of(c): return np.array([-np.array(e['world_to_camera'])[:3, :3].T @ np.array(e['world_to_camera'])[:3, 3] for e in cams[c]])
def F_of(c): return np.array([np.array(e['world_to_camera'])[:3, :3].T @ [0, 0, 1] for e in cams[c]])
COL = {'A': '#d9622b', 'B': '#2b7bd9'}
keep = np.linalg.norm(pts, axis=1) < np.percentile(np.linalg.norm(pts, axis=1), 97)
fig, ax = plt.subplots(1, 2, figsize=(14, 6.4), dpi=110)
for k, (i, j, lab) in enumerate([(0, 2, 'from above (x right, z forward)'), (0, 1, 'from behind A/0000 (x right, y down)')]):
    a = ax[k]; a.scatter(pts[keep, i], pts[keep, j], s=0.6, c=col[keep] / 255.0, alpha=0.8, linewidths=0)
    for c in 'AB':
        C, F = C_of(c), F_of(c)
        a.plot(C[:, i], C[:, j], '-', color=COL[c], lw=1.4, label=f'survey {c}')
        for e, cc, ff in zip(cams[c], C, F):
            R = np.array(e['world_to_camera'])[:3, :3]
            hw, hh = e['w'] / 2 / e['focal_px'], e['h'] / 2 / e['focal_px']; d = 0.12
            corners = [R.T @ np.array([sx * hw, sy * hh, 1.0]) * d + cc for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
            for q in corners: a.plot([cc[i], q[i]], [cc[j], q[j]], color=COL[c], lw=0.4)
            poly = np.array(corners + [corners[0]]); a.plot(poly[:, i], poly[:, j], color=COL[c], lw=0.4)
        a.annotate('0', C[0, [i, j]], color='k', fontsize=7); a.annotate(f'{c} 240', C[-1, [i, j]], color=COL[c], fontsize=7)
    a.set_aspect('equal'); a.set_title(lab, fontsize=10); a.legend(fontsize=8, loc='lower right')
    if j == 1: a.invert_yaxis()
fig.suptitle(f'Goldberg · joint camera solve · {len(pts)} points · unit = A survey baseline', fontsize=11)
fig.tight_layout(); fig.savefig(OUT / 'topdown.png'); plt.close(fig)

# replay: landmarks projected into keyframes, coloured by reprojection error
pick = [0, 54, 139, 240]
fig, ax = plt.subplots(2, 4, figsize=(16, 4.6), dpi=100)
for r, c in enumerate('AB'):
    for k, fr in enumerate(pick):
        im = byname[f'{c}/{fr:04d}.jpg']; cam = J.cameras[im.camera_id]
        img = cv2.cvtColor(cv2.imread(str(frame_path(c, fr))), cv2.COLOR_BGR2RGB)
        uv, ob, e = [], [], []
        for p in im.points2D:
            if not p.has_point3D(): continue
            q = cam.img_from_cam(im.cam_from_world() * J.points3D[p.point3D_id].xyz)
            uv.append(q); ob.append(p.xy); e.append(np.linalg.norm(q - p.xy))
        uv, e = np.array(uv), np.array(e)
        a = ax[r, k]; a.imshow(img); a.scatter(uv[:, 0], uv[:, 1], s=1.2, c=np.clip(e, 0, 2), cmap='turbo', vmin=0, vmax=2, linewidths=0)
        a.set_title(f'{c}/{fr:04d} · {len(e)} landmarks · median {np.median(e):.2f} px · p90 {np.percentile(e, 90):.2f}', fontsize=7.5); a.axis('off')
fig.suptitle('Projected landmarks (colour = reprojection error, 0 → 2 px, original resolution); people masked out of tracking', fontsize=9)
fig.tight_layout(); fig.savefig(OUT / 'replay.jpg', pil_kwargs={'quality': 82}); plt.close(fig)

# residual and angle distributions
fig, ax = plt.subplots(1, 3, figsize=(15, 3.6), dpi=100)
for c in 'AB':
    rr = resid[c]; x = [int(q['image'][2:6]) for q in rr]
    ax[0].plot(x, [q['joint_median_px'] for q in rr], 'o-', ms=3, color=COL[c], label=f'{c} joint median')
    ax[0].plot(x, [q['joint_p90_px'] for q in rr], 's--', ms=2.5, color=COL[c], alpha=0.6, label=f'{c} joint p90')
    ax[0].plot(x, [q['independent_median_px'] for q in rr], ':', color=COL[c], alpha=0.8, label=f'{c} independent median')
    ax[2].plot(x, [q['points'] for q in rr], 'o-', ms=3, color=COL[c], label=c)
for lo, hi in [(72, 119), (168, 215)]: ax[0].axvspan(lo, hi, color='#999', alpha=0.15); ax[2].axvspan(lo, hi, color='#999', alpha=0.15)
ax[0].set_xlabel('frame (grey: held-out + guards)'); ax[0].set_ylabel('px'); ax[0].legend(fontsize=6.5, ncol=2); ax[0].set_title('reprojection residual per keyframe', fontsize=9)
for n, ls in (('A', '-'), ('B', '-'), ('AB', '--')):
    r = pycolmap.Reconstruction(str(WORK / 'sfm' / n / 'model' / '0')) if n != 'AB' else J
    cen = {im.image_id: im.projection_center() for im in r.images.values()}; ang = []
    for p in r.points3D.values():
        ids = list({el.image_id for el in p.track.elements}); rays = np.array([(p.xyz - cen[i]) / np.linalg.norm(p.xyz - cen[i]) for i in ids])
        ang.append(np.degrees(np.arccos(np.clip((rays @ rays.T).min(), -1, 1))))
    ax[1].hist(ang, bins=np.linspace(0, 30, 61), histtype='step', lw=1.3, ls=ls, color=COL.get(n, 'k'), label=f'{n} (median {np.median(ang):.1f}°)', density=True)
ax[1].axvline(2, color='r', lw=0.8); ax[1].set_xlabel('widest triangulation angle per point (°); red = 2° low-parallax line'); ax[1].legend(fontsize=7); ax[1].set_title('triangulation angles', fontsize=9)
ax[2].set_xlabel('frame'); ax[2].set_title('landmarks (inliers) per keyframe', fontsize=9); ax[2].legend(fontsize=7)
fig.tight_layout(); fig.savefig(OUT / 'residuals.png'); plt.close(fig)

PUBLISH.mkdir(parents=True, exist_ok=True)
for f in ('cameras.json', 'audit.json'): shutil.copy(OUT / f, PUBLISH / ('set-' + f))
for f in ('topdown.png', 'replay.jpg', 'residuals.png'): shutil.copy(OUT / f, PUBLISH / ('set-' + f))
print(json.dumps({'agreement': agree, 'start_frame': summary['shared_start_frame'], 'depth_units': med_depth_joint}, indent=1))
