"""Register reference stills against the joint (AB) Goldberg solve, and flag the ones that contradict it.

  python3 stills.py            # reads WORK/stills/in/*.png, writes WORK/stills/register.json

For each still (and its mirror image, to catch flipped generations): SIFT matches against the landmarks seen by every
training keyframe of both surveys, then PnP with RANSAC over a scan of focal lengths (the stills' lenses are unknown).
A still is placed when ≥40 distinct landmarks agree within 4 px; the mirror is flagged when it registers clearly better than the
original. Pose only: the set is not changed here.
"""
import json, numpy as np, cv2, pycolmap
from scipy.spatial import cKDTree
from common import WORK, frame_path, keyframes, write_json

rec = pycolmap.Reconstruction(str(WORK / 'sfm' / 'AB' / 'model' / '0'))
byname = {im.name: im for im in rec.images.values()}
sift = cv2.SIFT_create(nfeatures=12000)
KF = []
for c in 'AB':
    for f in keyframes():
        im = byname.get(f'{c}/{f:04d}.jpg')
        if im is None: continue
        g = cv2.imread(str(frame_path(c, f)), cv2.IMREAD_GRAYSCALE)
        kp, de = sift.detectAndCompute(g, None); pts = np.array([k.pt for k in kp])
        xy, P, I = [], [], []
        for p in im.points2D:
            if p.has_point3D(): xy.append(p.xy); P.append(rec.points3D[p.point3D_id].xyz); I.append(p.point3D_id)
        d, j = cKDTree(np.array(xy)).query(pts, distance_upper_bound=2.0); h = np.isfinite(d)
        KF.append((im.name, de[h], np.array(P)[j[h]], np.array(I)[j[h]]))
print('keyframes', len(KF), 'landmark descriptors', sum(len(k[1]) for k in KF), flush=True)
bf = cv2.BFMatcher(cv2.NORM_L2)
f0 = float(rec.cameras[byname['A/0000.jpg'].camera_id].params[0]) / 2036   # survey focal / width

def solve(g):
    kp, de = sift.detectAndCompute(g, None)
    P2, P3, VS, ID = [], [], [], []
    for name, dk, Xk, Ik in KF:           # per keyframe: a landmark seen by many keyframes must not fail the ratio test against itself
        for a, b in bf.knnMatch(de, dk, k=2):
            if a.distance < 0.8 * b.distance: P2.append(kp[a.queryIdx].pt); P3.append(Xk[a.trainIdx]); VS.append(name); ID.append(Ik[a.trainIdx])
    m = P2
    if len(m) < 12: return None
    P2, P3, VS, ID = np.array(P2), np.array(P3), np.array(VS), np.array(ID)
    best = None
    for s in np.geomspace(0.5, 2.0, 13):
        f = f0 * s * g.shape[1]; K = np.array([[f, 0, g.shape[1] / 2], [0, f, g.shape[0] / 2], [0, 0, 1.]])
        ok, rv, tv, inl = cv2.solvePnPRansac(P3, P2, K, None, reprojectionError=4.0, iterationsCount=3000, confidence=0.999, flags=cv2.SOLVEPNP_EPNP)
        if ok and inl is not None:
            nu = len(np.unique(ID[inl[:, 0]]))            # distinct landmarks, not repeated sightings of the same ones
            if best is None or nu > best[0]: best = (nu, s, rv, tv, inl[:, 0], K)
    if best is None: return {'matches': len(m), 'inliers': 0}
    n, s, rv, tv, inl, K = best
    rv, tv = cv2.solvePnPRefineLM(P3[inl], P2[inl], K, None, rv, tv)
    e = np.linalg.norm(cv2.projectPoints(P3[inl], rv, tv, K, None)[0][:, 0] - P2[inl], axis=1)
    R = cv2.Rodrigues(rv)[0]; C = -R.T @ tv[:, 0]
    u, cnt = np.unique(VS[inl], return_counts=True)
    return {'matches': len(m), 'inliers': int(len(inl)), 'landmarks': int(n), 'focal_scale': float(s), 'median_px': float(np.median(e)),
            'R': R.tolist(), 't': tv[:, 0].tolist(), 'center': C.tolist(), 'K': K.tolist(),
            'inlier_xy': P2[inl].tolist(), 'inlier_X': P3[inl].tolist(), 'by_view': dict(sorted(zip(u.tolist(), cnt.tolist()), key=lambda x: -x[1])[:5])}

def register_all():
  out = {}
  for p in sorted((WORK / 'stills' / 'in').glob('*.png')):
      g = cv2.imread(str(p), cv2.IMREAD_GRAYSCALE)
      a, b = solve(g), solve(cv2.flip(g, 1))
      ia, ib = (a or {}).get('landmarks', 0), (b or {}).get('landmarks', 0)
      out[p.stem] = {'size': [g.shape[1], g.shape[0]], 'original': a, 'mirrored': b,
                     'placed': ia >= 40 and a['median_px'] < 4, 'mirror_suspect': ib >= 40 and ib > 1.5 * max(ia, 1)}
      print(p.stem, 'orig landmarks', ia, (a or {}).get('median_px'), (a or {}).get('focal_scale'), (a or {}).get('by_view'), '| mirror', ib, flush=True)
  write_json(WORK / 'stills' / 'register.json', out)


def joint():
    """Solve the training keyframes of both surveys together with every still (one camera per still), so stills that
    share nothing with the surveys can still chain through stills that do. Writes WORK/stills/sfm/."""
    from sfm import solve
    out = WORK / 'stills' / 'sfm'
    images = {f'{c}/{f:04d}.jpg': frame_path(c, f) for c in 'AB' for f in keyframes()}
    mdir = WORK / 'stills' / 'masks'
    for p in sorted((WORK / 'stills' / 'in').glob('*.png')):
        images[f'{p.stem}/{p.name}'] = p
        (mdir / p.stem).mkdir(parents=True, exist_ok=True)       # stills have no people: an all-valid mask
        g = cv2.imread(str(p), cv2.IMREAD_GRAYSCALE); cv2.imwrite(str(mdir / p.stem / (p.name + '.png')), np.full_like(g, 255))
    for c in 'AB':
        (mdir / c).mkdir(parents=True, exist_ok=True)
        for f in keyframes():
            d = mdir / c / f'{f:04d}.jpg.png'
            if not d.exists(): d.symlink_to(WORK / 'masks' / c / f'{f:04d}.jpg.png')
    recs = solve(out, images, mdir)
    for i, r in (recs or {}).items():
        names = sorted(im.name for im in r.images.values())
        print('model', i, len(names), 'images; stills:', [n.split('/')[0] for n in names if n.startswith('S')], flush=True)
    return recs

if __name__ == '__main__':
    joint() if 'joint' in __import__('sys').argv else register_all()
