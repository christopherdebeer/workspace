"""Stage 3b–4: build the persistent set from the training keyframes and test it on the held-out frames.

  python3 set.py A        # survey A alone (its own solve), tested on A's held-out frames
  python3 set.py B
  python3 set.py AB       # both surveys in the joint solve, tested on both clips' held-out frames

Surface: every training keyframe's non-person pixels at half resolution, lifted to oriented discs (surfels) with the
calibrated depth (depth.py). Pixels on a depth discontinuity are dropped instead of stretched. Conflict test: a
surfel that sits clearly in front of what another keyframe saw along the same ray (free space) is removed when
more views contradict it than support it. A surfel no other view confirms is kept but marked provisional. Nothing
is invented: a pixel no surfel reaches stays empty.

Held-out frames (84–107, 180–203) contribute nothing to the set. Their cameras are registered afterwards, only to
know where to render, by PnP of their SIFT features against the frozen landmarks of the two nearest training
keyframes (pose only; no map change, no tuning). Their person masks are used only to exclude people from scoring.

Methods, all rendered at 1018×508 into the registered target camera:
  planar   nearest keyframe warped by the homography of a fronto-parallel plane at its median landmark depth
  nearest  nearest keyframe lifted with its own calibrated depth (the single-frame baseline)
  layered  the two keyframes either side of the gap, lifted and z-buffered; time-nearest colour at the front
  fused    the whole set after the conflict test
Scores (non-person pixels inside a 3% border): single-frame holes = pixels `nearest` leaves empty; recovered =
share of them `fused` fills; luminance error = mean |ΔY| on pixels both methods cover. Gate: ≥25% of holes
recovered on the median target and ≤5% relative increase in common-region error.
Writes WORK/set/<solve>/{surfels.npz, eval.json, targets/*.jpg}.
"""
import sys, json, numpy as np, cv2, pycolmap
from scipy.spatial import cKDTree
from common import WORK, HELD_OUT, frame_path, mask_path, keyframes, write_json, versions

import argparse
ap = argparse.ArgumentParser(); ap.add_argument('solve', nargs='?', default='A')
ap.add_argument('--dev', action='store_true', help='score on the development gaps instead of the held-out frames (for choosing parameters)')
ap.add_argument('--band', type=float, default=9.0, help='fused/layered: a surfel this much nearer than the preferred view occludes it; otherwise the time-nearest view wins')
ap.add_argument('--grow', type=float, default=1.5, help='disc size relative to the source pixel footprint')
ap.add_argument('--tag', default='')
ap.add_argument('--carve', default='own', choices=['own', 'drop', 'keep'], help='contradicted surfels: render only for their own view when it is the time-nearest (own), never (drop), or always (keep)')
ap.add_argument('--compose', default='prefer', choices=['prefer', 'front'], help='fused: prefer the time-nearest view (confirmed occluders override) or plain front-most')
args = ap.parse_args()
SOLVE = args.solve
from common import DEV
TARGET_SPANS = DEV if args.dev else HELD_OUT
CLIPS_IN = list(SOLVE)
W, H = 1018, 508           # half of 2036×1016
EDGE = 0.06                # relative inverse-depth jump that counts as a discontinuity
FREE = 0.05                # in front of another view's surface by more than this → free-space violation
AGREE = 0.03               # within this of another view's surface → support
BORDER = 0.03
STEP = 2                   # every second held-out frame
OUT = WORK / 'set' / (SOLVE + ('-dev' if args.dev else '') + args.tag); (OUT / 'targets').mkdir(parents=True, exist_ok=True)

rec = pycolmap.Reconstruction(str(WORK / 'sfm' / SOLVE / 'model' / '0'))
byname = {im.name: im for im in rec.images.values()}
first = 'A' if 'A' in SOLVE else 'B'
unit = float(np.linalg.norm(byname[f'{first}/0240.jpg'].projection_center() - byname[f'{first}/0000.jpg'].projection_center()))
calib = json.load(open(WORK / 'depth' / f'calib-{SOLVE}.json'))['frames']

def Kmat(f): return np.array([[f / 2, 0, W / 2], [0, f / 2, H / 2], [0, 0, 1.0]])
def half(img, interp=cv2.INTER_AREA): return cv2.resize(img, (W, H), interpolation=interp)
def lum(img): return img[..., 0] * 0.299 + img[..., 1] * 0.587 + img[..., 2] * 0.114

class View:
    def __init__(self, clip, frame):
        self.clip, self.frame, self.name = clip, frame, f'{clip}/{frame:04d}.jpg'
        im = byname[self.name]; T = im.cam_from_world()
        self.R, self.t = T.rotation.matrix(), T.translation
        self.f = float(rec.cameras[im.camera_id].params[0]); self.K = Kmat(self.f)
        self.rgb = cv2.cvtColor(half(cv2.imread(str(frame_path(clip, frame)))), cv2.COLOR_BGR2RGB)
        self.person = half(cv2.imread(str(mask_path(clip, frame)), cv2.IMREAD_GRAYSCALE), cv2.INTER_NEAREST) == 0
        c = calib[self.name]; d = half(np.load(WORK / 'depth' / clip / f'{frame:04d}.npy').astype(np.float32), cv2.INTER_LINEAR)
        q = np.maximum(c['a'] * d + c['b'], 1e-4)                   # inverse depth, 1/baseline
        self.z = unit / q                                            # camera depth, world units
        jump = np.zeros_like(q)
        for dy, dx in ((0, 1), (1, 0), (1, 1), (1, -1)):
            sh = np.roll(np.roll(q, dy, 0), dx, 1); jump = np.maximum(jump, np.abs(q - sh) / np.minimum(q, sh))
        jump = cv2.dilate(jump, np.ones((3, 3)))
        self.edge = jump > EDGE

    def lift(self, keep=None):
        """world points, colours, and source footprint for the kept pixels"""
        vv, uu = np.mgrid[0:H, 0:W]
        m = ~self.person & ~self.edge if keep is None else keep
        z = self.z[m]; x = (uu[m] + 0.5 - W / 2) / (self.f / 2) * z; y = (vv[m] + 0.5 - H / 2) / (self.f / 2) * z
        Xc = np.stack([x, y, z], 1)
        Xw = (Xc - self.t) @ self.R            # Rᵀ(Xc − t)
        return Xw.astype(np.float32), self.rgb[m], (z / (self.f / 2)).astype(np.float32)   # footprint: world size of a pixel

def project(Xw, R, t, K):
    Xc = Xw @ R.T + t; z = Xc[:, 2]
    with np.errstate(divide='ignore', invalid='ignore'):
        u = K[0, 0] * Xc[:, 0] / z + K[0, 2]; v = K[1, 1] * Xc[:, 1] / z + K[1, 2]
    return u, v, z

def splat(Xw, rgb, foot, prio, R, t, K, band=AGREE, conf=None):
    """z-buffered disc splat; among entries within AGREE of the front surface the lowest priority wins"""
    u, v, z = project(Xw, R, t, K)
    ok = (z > 1e-3 * unit) & (u > -2) & (u < W + 2) & (v > -2) & (v < H + 2)
    u, v, z, rgb, foot, prio = u[ok], v[ok], z[ok], rgb[ok], foot[ok], prio[ok]
    size = np.clip(np.ceil(args.grow * foot * K[0, 0] / z), 1, 5).astype(int)
    idx, zz, src = [], [], []
    for n in range(1, 6):
        s = np.nonzero(size == n)[0]
        if not len(s): continue
        o = np.arange(n) - (n - 1) // 2
        for dy in o:
            for dx in o:
                x = np.floor(u[s]).astype(int) + dx; y = np.floor(v[s]).astype(int) + dy
                g = (x >= 0) & (x < W) & (y >= 0) & (y < H)
                idx.append(y[g] * W + x[g]); zz.append(z[s][g]); src.append(s[g])
    idx, zz, src = np.concatenate(idx), np.concatenate(zz), np.concatenate(src)
    if conf is None:
        front = np.full(W * H, np.inf, np.float32); np.minimum.at(front, idx, zz)
        near = zz <= front[idx] * (1 + band)
        idx, zz, src = idx[near], zz[near], src[near]
    else:
        # prefer: the time-nearest observation of each pixel (its front surface) wins; a surfel confirmed by other
        # views replaces it only when clearly in front of it (a real occluder the preferred view could not see)
        pmin = np.full(W * H, np.inf); np.minimum.at(pmin, idx, prio[src].astype(np.float64))
        pz = np.full(W * H, np.inf, np.float32); m = prio[src] == pmin[idx]; np.minimum.at(pz, idx[m], zz[m])
        cz = np.full(W * H, np.inf, np.float32); c = conf[src]; np.minimum.at(cz, idx[c], zz[c])
        occl = cz < pz * (1 - band)
        keep = np.where(occl[idx], c & (zz <= cz[idx] * (1 + AGREE)), m & (zz <= pz[idx] * (1 + AGREE)))
        idx, zz, src = idx[keep], zz[keep], src[keep]
    o = np.lexsort((zz, prio[src], idx)); idx, zz, src = idx[o], zz[o], src[o]
    firsts = np.r_[True, idx[1:] != idx[:-1]]
    global last_src
    last_src = np.full(W * H, -1); last_src[idx[firsts]] = np.nonzero(ok)[0][src[firsts]]
    img = np.zeros((W * H, 3), np.uint8); dep = np.zeros(W * H, np.float32); val = np.zeros(W * H, bool)
    img[idx[firsts]] = rgb[src[firsts]]; dep[idx[firsts]] = zz[firsts]; val[idx[firsts]] = True
    return img.reshape(H, W, 3), dep.reshape(H, W), val.reshape(H, W)

# ---------- training views and the fused set
train = [View(c, f) for c in CLIPS_IN for f in keyframes()]
print('views', len(train), flush=True)
surf = []
for i, vi in enumerate(train):
    Xw, rgb, foot = vi.lift()
    viol = np.zeros(len(Xw), np.int16); sup = np.zeros(len(Xw), np.int16)
    for j, vj in enumerate(train):
        if i == j: continue
        u, v, z = project(Xw, vj.R, vj.t, vj.K)
        x, y = np.floor(u).astype(int), np.floor(v).astype(int)
        g = (z > 0) & (x >= 0) & (x < W) & (y >= 0) & (y < H)
        gi = np.nonzero(g)[0]; xs, ys = x[gi], y[gi]
        known = ~vj.person[ys, xs] & ~vj.edge[ys, xs]
        gi, xs, ys = gi[known], xs[known], ys[known]
        dj = vj.z[ys, xs]; r = (z[gi] - dj) / dj
        viol[gi[r < -FREE]] += 1; sup[gi[np.abs(r) < AGREE]] += 1
    keep = ~((viol >= 2) & (viol > sup))
    # contradicted surfels stay in the set, flagged: they are what this view saw, so they may render when this view
    # is the one nearest the camera's time, never on behalf of any other
    surf.append({'X': Xw, 'rgb': rgb, 'foot': foot, 'support': sup, 'view': np.full(len(Xw), i, np.int16), 'carved': ~keep,
                 'removed': int((~keep).sum()), 'total': len(Xw)})
    print(f'{vi.name}: {len(Xw)} surfels, contradicted {(~keep).sum()} ({(~keep).mean():.1%}), provisional {(sup[keep] == 0).mean():.1%}', flush=True)
S = {k: np.concatenate([s[k] for s in surf]) for k in ('X', 'rgb', 'foot', 'support', 'view', 'carved')}
np.savez(OUT / 'surfels.npz', **S, view_names=np.array([v.name for v in train]), view_frames=np.array([v.frame for v in train]),
                    view_clips=np.array([v.clip for v in train]), unit=unit)
set_stats = {'surfels': int(len(S['X'])), 'contradicted': int(S['carved'].sum()), 'lifted': int(sum(s['total'] for s in surf)),
             'provisional_share': float((S['support'][~S['carved']] == 0).mean())}

# ---------- held-out targets: register, render, score
kf_descs = {}
sift = cv2.SIFT_create(nfeatures=8000)
def kf_features(v):
    if v.name in kf_descs: return kf_descs[v.name]
    im = byname[v.name]; cam = rec.cameras[im.camera_id]
    g = cv2.imread(str(frame_path(v.clip, v.frame)), cv2.IMREAD_GRAYSCALE)
    kp, de = sift.detectAndCompute(g, None); pts = np.array([k.pt for k in kp])
    lm_xy, lm_X = [], []
    for p in im.points2D:
        if p.has_point3D(): lm_xy.append(p.xy); lm_X.append(rec.points3D[p.point3D_id].xyz)
    tree = cKDTree(np.array(lm_xy)); dist, j = tree.query(pts, distance_upper_bound=2.0)
    has = np.isfinite(dist)
    kf_descs[v.name] = (de[has], np.array(lm_X)[j[has]]); return kf_descs[v.name]

def register(clip, frame, neighbours):
    g = cv2.imread(str(frame_path(clip, frame)), cv2.IMREAD_GRAYSCALE)
    m = cv2.imread(str(mask_path(clip, frame)), cv2.IMREAD_GRAYSCALE)
    kp, de = sift.detectAndCompute(g, m)
    P2, P3 = [], []
    bf = cv2.BFMatcher(cv2.NORM_L2)
    for v in neighbours:
        dk, Xk = kf_features(v)
        for a, b in bf.knnMatch(de, dk, k=2):
            if a.distance < 0.8 * b.distance: P2.append(kp[a.queryIdx].pt); P3.append(Xk[a.trainIdx])
    P2, P3 = np.array(P2, np.float64), np.array(P3, np.float64)
    f = neighbours[0].f; K = np.array([[f, 0, g.shape[1] / 2], [0, f, g.shape[0] / 2], [0, 0, 1.0]])
    ok, rv, tv, inl = cv2.solvePnPRansac(P3, P2, K, None, reprojectionError=3.0, iterationsCount=5000, confidence=0.9999, flags=cv2.SOLVEPNP_EPNP)
    inl = inl[:, 0]
    rv, tv = cv2.solvePnPRefineLM(P3[inl], P2[inl], K, None, rv, tv)
    pr = cv2.projectPoints(P3[inl], rv, tv, K, None)[0][:, 0]
    e = np.linalg.norm(pr - P2[inl], axis=1)
    return cv2.Rodrigues(rv)[0], tv[:, 0], {'matches': int(len(P2)), 'inliers': int(len(inl)), 'median_px': float(np.median(e)), 'p90_px': float(np.percentile(e, 90))}

def planar(v, R, t, K):
    im = byname[v.name]; zs = []
    for p in im.points2D:
        if p.has_point3D(): zs.append((im.cam_from_world() * rec.points3D[p.point3D_id].xyz)[2])
    d = float(np.median(zs)); n = np.array([0, 0, 1.0])
    Rr = R @ v.R.T; tr = t - Rr @ v.t                     # source camera → target camera
    Hm = K @ (Rr + np.outer(tr, n) / d) @ np.linalg.inv(v.K)
    src = v.rgb.copy(); src[v.person] = 0
    img = cv2.warpPerspective(src, Hm, (W, H), flags=cv2.INTER_LINEAR)
    val = cv2.warpPerspective((~v.person).astype(np.uint8), Hm, (W, H), flags=cv2.INTER_NEAREST) > 0
    return img, val

ys, xs = np.mgrid[0:H, 0:W]
interior = (xs >= BORDER * W) & (xs < (1 - BORDER) * W) & (ys >= BORDER * H) & (ys < (1 - BORDER) * H)
results = []
for clip in CLIPS_IN:
    tv_list = [v for v in train if v.clip == clip]
    for a, b in TARGET_SPANS:
        before = max([v for v in tv_list if v.frame < a], key=lambda v: v.frame)
        after = min([v for v in tv_list if v.frame > b], key=lambda v: v.frame)
        for fr in range(a, b + 1, STEP):
            R, t, reg = register(clip, fr, [before, after])
            K = Kmat(before.f)
            tgt = cv2.cvtColor(half(cv2.imread(str(frame_path(clip, fr)))), cv2.COLOR_BGR2RGB).astype(np.float32)
            E = interior & (half(cv2.imread(str(mask_path(clip, fr)), cv2.IMREAD_GRAYSCALE), cv2.INTER_NEAREST) > 0)
            near = before if fr - before.frame <= after.frame - fr else after
            near_i = [i for i, v in enumerate(train) if v is near][0]
            out = {}
            out['planar'] = planar(near, R, t, K)
            X, c, ft = near.lift(); out['nearest'] = splat(X, c, ft, np.zeros(len(X)), R, t, K)[::2]
            parts = [before.lift(), after.lift()]
            X = np.concatenate([p[0] for p in parts]); c = np.concatenate([p[1] for p in parts]); ft = np.concatenate([p[2] for p in parts])
            pr = np.concatenate([np.full(len(p[0]), abs(v.frame - fr)) for p, v in zip(parts, (before, after))])
            out['layered'] = splat(X, c, ft, pr, R, t, K, args.band)[::2]
            vf = np.array([v.frame for v in train]); vc = np.array([v.clip for v in train])
            pr = np.abs(vf[S['view']] - fr) + 1000 * (vc[S['view']] != clip)
            use = ~S['carved'] | (S['view'] == near_i) if args.carve == 'own' else (~S['carved'] if args.carve == 'drop' else np.ones(len(S['X']), bool))
            if args.compose == 'prefer' and args.band >= 1:
                # no occluder override: the time-nearest view wins wherever it has anything, so render the views in
                # order of time distance, each filling only what is still empty (identical result, far cheaper)
                img = np.zeros((H, W, 3), np.uint8); val = np.zeros((H, W), bool); fsrc_v = np.full((H, W), -1)
                vprio = np.abs(vf - fr) + 1000 * (vc != clip)
                for vi in np.argsort(vprio, kind='stable'):
                    m = use & (S['view'] == vi)
                    if not m.any(): continue
                    im_, _, va_ = splat(S['X'][m], S['rgb'][m], S['foot'][m], np.zeros(m.sum()), R, t, K)
                    new = va_ & ~val; img[new] = im_[new]; val |= new; fsrc_v[new] = vi
                    if val[interior].all(): break
                out['fused'] = (img, val)
                fview = None
            else:
                out['fused'] = splat(S['X'][use], S['rgb'][use], S['foot'][use], pr[use], R, t, K, args.band, (S['support'] >= 2)[use] if args.compose == 'prefer' else None)[::2]
                fview = S['view'][use]
            fsrc = last_src.reshape(H, W) if fview is not None else None
            Yt = lum(tgt)
            holes = E & ~out['nearest'][1]
            row = {'clip': clip, 'frame': fr, 'nearest_keyframe': near.frame, 'registration': reg,
                   'eval_pixels': int(E.sum()), 'holes_px': int(holes.sum()), 'holes_share': float(holes.sum() / max(E.sum(), 1))}
            for k, (img, val) in out.items():
                err = np.abs(lum(img.astype(np.float32)) - Yt)
                row[k] = {'coverage': float((val & E).sum() / E.sum()), 'lum_err_own': float(err[val & E].mean()),
                          'holes_filled': float((val & holes).sum() / max(holes.sum(), 1))}
                if k != 'nearest':
                    common = val & out['nearest'][1] & E
                    en = np.abs(lum(out['nearest'][0].astype(np.float32)) - Yt)[common].mean()
                    row[k]['common_err'] = float(err[common].mean()); row[k]['common_err_nearest'] = float(en)
                    row[k]['common_err_rel_increase'] = float(err[common].mean() / en - 1)
                    fill = val & holes
                    row[k]['hole_fill_err'] = float(err[fill].mean()) if fill.any() else None
            row['pose'] = {'R': R.round(7).flatten().tolist(), 't': t.round(7).tolist(), 'f': before.f}
            cm = out['fused'][1] & out['nearest'][1] & E
            row['fused']['common_from_nearest_view'] = float((fview[fsrc[cm]] == near_i).mean()) if fview is not None else float((fsrc_v[cm] == near_i).mean())
            results.append(row)
            print(f"{clip}/{fr:04d} reg {reg['inliers']}/{reg['matches']} {reg['median_px']:.2f}px · holes {row['holes_share']:.1%} · fused fills {row['fused']['holes_filled']:.1%} (err {row['fused']['hole_fill_err'] or 0:.1f}) · common err {row['fused']['common_err']:.2f} vs {row['fused']['common_err_nearest']:.2f} ({row['fused']['common_err_rel_increase']:+.1%}) · layered fills {row['layered']['holes_filled']:.1%}", flush=True)
            # strip: target | nearest (holes magenta) | layered | fused (recovered outlined) | |ΔY| fused
            def show(img, val):
                o = img.copy(); o[~val] = (255, 0, 255); return o
            fimg, fval = out['fused']
            rec_px = fval & holes
            ov = show(fimg, fval).copy()
            cnt = cv2.findContours(rec_px.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)[0]
            cv2.drawContours(ov, cnt, -1, (0, 255, 120), 1)
            errimg = cv2.applyColorMap(np.clip(np.abs(lum(fimg.astype(np.float32)) - Yt) * 4, 0, 255).astype(np.uint8), cv2.COLORMAP_INFERNO)[..., ::-1].copy()
            errimg[~(fval & E)] = 40
            strip = np.concatenate([np.concatenate([tgt.astype(np.uint8), show(*out['nearest'])], 1),
                                    np.concatenate([show(*out['layered']), ov], 1), np.concatenate([show(*out['planar']), errimg], 1)], 0)
            cv2.imwrite(str(OUT / 'targets' / f'{clip}_{fr:04d}.jpg'), cv2.cvtColor(strip, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 85])

def med(k, f): return float(np.median([r[k][f] for r in results if r[k].get(f) is not None]))
def pair_fill(a, b):
    v = [(r[a]['hole_fill_err'], r[b]['hole_fill_err']) for r in results if r[a].get('hole_fill_err') is not None and r[b].get('hole_fill_err') is not None]
    return float(np.median([x for x, _ in v])), float(np.median([y for _, y in v]))
summary = {'solve': SOLVE, 'set': set_stats, 'targets': len(results),
           'hole_fill_err_median': {'fused': pair_fill('fused', 'layered')[0], 'layered': pair_fill('fused', 'layered')[1], 'planar': pair_fill('planar', 'fused')[0],
                                    'nearest_common_err': float(np.median([r['fused']['common_err_nearest'] for r in results]))},
           'median': {k: {'coverage': med(k, 'coverage'), 'holes_filled': med(k, 'holes_filled'), 'lum_err_own': med(k, 'lum_err_own'),
                          **({'common_err_rel_increase': med(k, 'common_err_rel_increase')} if k != 'nearest' else {})} for k in ('planar', 'nearest', 'layered', 'fused')},
           'median_holes_share': float(np.median([r['holes_share'] for r in results]))}
fr = sorted(results, key=lambda r: r['fused']['holes_filled'])
summary['median_target'] = f"{fr[len(fr) // 2]['clip']}/{fr[len(fr) // 2]['frame']:04d}"
summary['gate'] = {'holes_recovered_median': summary['median']['fused']['holes_filled'], 'need': 0.25,
                   'common_err_increase_median': summary['median']['fused']['common_err_rel_increase'], 'limit': 0.05}
summary['gate']['passed'] = bool(summary['gate']['holes_recovered_median'] >= 0.25 and summary['gate']['common_err_increase_median'] <= 0.05)
summary['worst'] = {'by_recovery': f"{fr[0]['clip']}/{fr[0]['frame']:04d}",
                    'by_common_err': max(results, key=lambda r: r['fused']['common_err_rel_increase'])['clip'] + '/' + f"{max(results, key=lambda r: r['fused']['common_err_rel_increase'])['frame']:04d}"}
summary['params'] = {'carve': args.carve, 'compose': args.compose, 'targets': 'dev' if args.dev else 'held-out', 'band': args.band, 'grow': args.grow, 'render': [W, H], 'edge': EDGE, 'free': FREE, 'agree': AGREE, 'border': BORDER, 'step': STEP}
summary['versions'] = versions()
write_json(OUT / 'eval.json', {'summary': summary, 'targets': results})
print(json.dumps(summary, indent=1))
