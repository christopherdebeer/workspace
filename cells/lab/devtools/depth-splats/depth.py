"""Stage 3a: per-keyframe monocular depth, calibrated against the landmarks.

  python3 depth.py            # inference for every training keyframe of both surveys, then calibration per solve

Depth Anything V2 (base, ONNX) at 1036×518 gives a relative inverse depth d per pixel. It is not a measurement: for
each keyframe we fit 1/z = a·d + b to the solved landmarks seen in that frame (z = camera-space depth in baseline
units), robustly (RANSAC in inverse depth, then least squares on the inliers). People are excluded from the fit.
The audit reports, per frame, the landmark count, inlier share and the median and p90 relative depth error of the
calibrated map at the landmarks, i.e. how far the picture's own depth can be trusted after one scale and one offset.
Writes WORK/depth/<clip>/<frame>.npy (float16 d) and WORK/depth/calib-<solve>.json.
"""
import json, sys, numpy as np, cv2, onnxruntime as ort, pycolmap
from common import WORK, frame_path, mask_path, keyframes, write_json

W, H = 1036, 518
MODEL = WORK / 'models' / 'dav2-base.onnx'
D = WORK / 'depth'

def infer_all():
    sess = None
    for c in 'AB':
        (D / c).mkdir(parents=True, exist_ok=True)
        for f in keyframes():
            out = D / c / f'{f:04d}.npy'
            if out.exists(): continue
            if sess is None:
                so = ort.SessionOptions(); so.intra_op_num_threads = 0
                sess = ort.InferenceSession(str(MODEL), so)
            img = cv2.cvtColor(cv2.imread(str(frame_path(c, f))), cv2.COLOR_BGR2RGB)
            x = cv2.resize(img, (W, H), interpolation=cv2.INTER_AREA).astype(np.float32) / 255.0
            x = (x - [0.485, 0.456, 0.406]) / [0.229, 0.224, 0.225]
            d = sess.run(None, {'pixel_values': x.transpose(2, 0, 1)[None].astype(np.float32)})[0][0]
            np.save(out, d.astype(np.float16)); print(c, f, f'{d.min():.2f}..{d.max():.2f}', flush=True)

def sample(d, xy, w, h):
    """bilinear sample of d (H×W) at full-resolution pixel coordinates xy"""
    u = (xy[:, 0] + 0.5) * d.shape[1] / w - 0.5; v = (xy[:, 1] + 0.5) * d.shape[0] / h - 0.5
    return cv2.remap(d.astype(np.float32), u.astype(np.float32)[None], v.astype(np.float32)[None], cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)[0]

def fit(dv, inv, iters=500, seed=0):
    rng = np.random.default_rng(seed); best = None; tol = 0.03 * np.median(inv)
    for _ in range(iters):
        i = rng.choice(len(dv), 2, replace=False)
        if abs(dv[i[0]] - dv[i[1]]) < 1e-6: continue
        a = (inv[i[0]] - inv[i[1]]) / (dv[i[0]] - dv[i[1]]); b = inv[i[0]] - a * dv[i[0]]
        if a <= 0: continue
        inl = np.abs(a * dv + b - inv) < tol
        if best is None or inl.sum() > best.sum(): best = inl
    A = np.stack([dv[best], np.ones(best.sum())], 1)
    a, b = np.linalg.lstsq(A, inv[best], rcond=None)[0]
    return float(a), float(b), best

def calibrate(solve):
    rec = pycolmap.Reconstruction(str(WORK / 'sfm' / solve / 'model' / '0'))
    names = {im.name: im for im in rec.images.values()}
    a0 = names.get('A/0000.jpg') or names.get('B/0000.jpg'); a1 = names.get('A/0240.jpg') or names.get('B/0240.jpg')
    unit = float(np.linalg.norm(a1.projection_center() - a0.projection_center()))
    frames = {}
    for n, im in sorted(names.items()):
        c, f = n.split('/'); f = int(f[:4]); cam = rec.cameras[im.camera_id]
        xy, z = [], []
        for p in im.points2D:
            if not p.has_point3D(): continue
            xc = im.cam_from_world() * rec.points3D[p.point3D_id].xyz
            if xc[2] > 0: xy.append(p.xy); z.append(xc[2] / unit)
        xy, z = np.array(xy), np.array(z)
        m = cv2.imread(str(mask_path(c, f)), cv2.IMREAD_GRAYSCALE)
        keep = m[np.clip(xy[:, 1].astype(int), 0, m.shape[0] - 1), np.clip(xy[:, 0].astype(int), 0, m.shape[1] - 1)] > 0
        xy, z = xy[keep], z[keep]
        d = np.load(D / c / f'{f:04d}.npy')
        dv = sample(d, xy, cam.width, cam.height)
        a, b, inl = fit(dv, 1 / z)
        zp = 1 / np.maximum(a * dv + b, 1e-6); rel = np.abs(zp - z) / z
        frames[n] = {'clip': c, 'frame': f, 'a': a, 'b': b, 'landmarks': int(len(z)), 'inlier_share': float(inl.mean()),
                     'rel_err_median': float(np.median(rel)), 'rel_err_p90': float(np.percentile(rel, 90)),
                     'rel_err_median_inliers': float(np.median(rel[inl])), 'z_range': [float(np.percentile(z, 2)), float(np.percentile(z, 98))]}
    allrel = [v['rel_err_median'] for v in frames.values()]
    out = {'solve': solve, 'unit': 'that solve\'s first-to-last baseline', 'model': 'Depth Anything V2 base (ONNX), 1036×518, relative inverse depth',
           'fit': '1/z = a·d + b per keyframe, RANSAC (tol 3% of median inverse depth) then least squares; people excluded',
           'median_of_frame_medians': float(np.median(allrel)), 'worst_frame': max(frames, key=lambda k: frames[k]['rel_err_median']), 'frames': frames}
    write_json(D / f'calib-{solve}.json', out)
    print(solve, f"median rel err {out['median_of_frame_medians']:.3f}, worst {out['worst_frame']} {frames[out['worst_frame']]['rel_err_median']:.3f}, inlier share median {np.median([v['inlier_share'] for v in frames.values()]):.2f}")

if __name__ == '__main__':
    infer_all()
    for s in (sys.argv[1:] or ['A', 'B', 'AB']): calibrate(s)
