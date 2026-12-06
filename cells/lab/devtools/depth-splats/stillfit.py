"""Test the registered stills against the joint (AB) set, and measure what the people-free ones add.

  python3 stillfit.py      # after stills.py; writes WORK/stills/fit.json and WORK/stills/fit-*.jpg

For each placed still: Depth Anything V2 depth calibrated (one scale, one offset) against its own PnP inlier landmarks;
the set rendered into the still's registered camera; on pixels both cover, the share whose depth agrees within 5%,
where the still puts a surface clearly nearer (something the set doesn't have) or clearly farther (the set has
something the still doesn't), and the mean luminance difference. Then the plate test: the stills are empty of people,
so their surfels can fill what the people hid in every survey frame. Coverage of A/0000's person pixels by the set
alone and by the set plus the stills, rendered from A/0000's own camera.
"""
import json, numpy as np, cv2, onnxruntime as ort, pycolmap
from common import WORK, frame_path, mask_path, write_json
from depth import sample, fit, MODEL, W as DW, H as DH

reg = json.load(open(WORK / 'stills' / 'register.json'))
rec = pycolmap.Reconstruction(str(WORK / 'sfm' / 'AB' / 'model' / '0'))
by = {im.name: im for im in rec.images.values()}
unit = float(np.linalg.norm(by['A/0240.jpg'].projection_center() - by['A/0000.jpg'].projection_center()))
S = np.load(WORK / 'set' / 'AB' / 'surfels.npz')
keep = ~S['carved']; SX, SC = S['X'][keep], S['rgb'][keep]
print('set surfels', len(SX), flush=True)
sess = ort.InferenceSession(str(MODEL))
def lum(img): return img[..., 0] * 0.299 + img[..., 1] * 0.587 + img[..., 2] * 0.114

def render(X, C, R, t, K, w, h):
    Xc = X @ R.T + t; z = Xc[:, 2]; ok = z > 1e-3 * unit
    u = (K[0, 0] * Xc[ok, 0] / z[ok] + K[0, 2]).astype(int); v = (K[1, 1] * Xc[ok, 1] / z[ok] + K[1, 2]).astype(int); z = z[ok]; c = C[ok]
    g = (u >= 0) & (u < w) & (v >= 0) & (v < h); idx = v[g] * w + u[g]; z = z[g]; c = c[g]
    o = np.lexsort((z, idx)); idx, z, c = idx[o], z[o], c[o]; f = np.r_[True, idx[1:] != idx[:-1]]
    img = np.zeros((w * h, 3), np.uint8); dep = np.full(w * h, np.inf, np.float32)
    img[idx[f]] = c[f]; dep[idx[f]] = z[f]
    img, dep = img.reshape(h, w, 3), dep.reshape(h, w)
    # close single-pixel gaps between splats: take the nearest of the 3×3 neighbourhood where a pixel is empty
    for _ in range(2):
        e = ~np.isfinite(dep); dn = cv2.erode(np.where(np.isfinite(dep), dep, 1e9).astype(np.float32), np.ones((3, 3)))
        fill = e & (dn < 1e9)
        if not fill.any(): break
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                sh = np.roll(np.roll(dep, dy, 0), dx, 1); m = fill & (sh == dn)
                img[m] = np.roll(np.roll(img, dy, 0), dx, 1)[m]; dep[m] = sh[m]
    return img, dep

def lift(rgb, z, R, t, K, mask):
    h, w = z.shape; vv, uu = np.mgrid[0:h, 0:w]; zz = z[mask]
    Xc = np.stack([(uu[mask] + 0.5 - K[0, 2]) / K[0, 0] * zz, (vv[mask] + 0.5 - K[1, 2]) / K[1, 1] * zz, zz], 1)
    return ((Xc - t) @ R).astype(np.float32), rgb[mask]

out, add = {}, []
for name, r in reg.items():
    if not r['placed']: continue
    o = r['original']; img = cv2.cvtColor(cv2.imread(str(WORK / 'stills' / 'in' / f'{name}.png')), cv2.COLOR_BGR2RGB)
    Hf, Wf = img.shape[:2]; w, h = Wf // 2, Hf // 2
    x = (cv2.resize(img, (DW, DH), interpolation=cv2.INTER_AREA).astype(np.float32) / 255 - [0.485, 0.456, 0.406]) / [0.229, 0.224, 0.225]
    d = sess.run(None, {'pixel_values': x.transpose(2, 0, 1)[None].astype(np.float32)})[0][0]
    R, t, K = np.array(o['R']), np.array(o['t']), np.array(o['K'])
    xy, X = np.array(o['inlier_xy']), np.array(o['inlier_X'])
    zl = (X @ R.T + t)[:, 2] / unit
    a, b, inl = fit(sample(d, xy, Wf, Hf), 1 / zl)
    Kh = K.copy(); Kh[:2] /= 2
    dh = cv2.resize(d, (w, h), interpolation=cv2.INTER_LINEAR)
    zs = unit / np.maximum(a * dh + b, 1e-4)
    rgb = cv2.resize(img, (w, h), interpolation=cv2.INTER_AREA)
    ri, rd = render(SX, SC, R, t, Kh, w, h)
    cov = np.isfinite(rd); rel = (zs - rd) / rd
    out[name] = {'landmarks': o['landmarks'], 'reproj_median_px': o['median_px'], 'focal_over_width': K[0, 0] / Wf,
                 'depth_fit': {'a': a, 'b': b, 'inlier_share': float(inl.mean())},
                 'set_coverage': float(cov.mean()), 'agree_5pct': float((np.abs(rel[cov]) < 0.05).mean()),
                 'still_nearer': float((rel[cov] < -0.05).mean()), 'still_farther': float((rel[cov] > 0.05).mean()),
                 'lum_err': float(np.abs(lum(ri.astype(float)) - lum(rgb.astype(float)))[cov].mean())}
    print(name, {k: (round(v, 3) if isinstance(v, float) else v) for k, v in out[name].items() if k != 'depth_fit'}, flush=True)
    err = (np.clip(np.abs(lum(ri.astype(float)) - lum(rgb.astype(float))) * 3, 0, 255) * cov).astype(np.uint8)
    rc = np.where(cov[..., None], ri, (((np.indices((h, w)).sum(0) // 8) % 2) * 40 + 60)[..., None].astype(np.uint8))
    strip = np.concatenate([rgb, rc, cv2.cvtColor(err, cv2.COLOR_GRAY2RGB)], 1)
    cv2.imwrite(str(WORK / 'stills' / f'fit-{name}.jpg'), cv2.cvtColor(strip, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 85])
    # agreeing and set-free pixels may be added; pixels where the still contradicts the set are not
    m = np.ones((h, w), bool); m[cov] = np.abs(rel[cov]) < 0.05
    q = 1 / zs; jump = np.zeros_like(q)
    for dy, dx in ((0, 1), (1, 0), (1, 1), (1, -1)):
        sh = np.roll(np.roll(q, dy, 0), dx, 1); jump = np.maximum(jump, np.abs(q - sh) / np.minimum(q, sh))
    m &= ~(cv2.dilate(jump, np.ones((3, 3))) > 0.06)
    add.append(lift(rgb, zs, R, t, Kh, m)); out[name]['added_surfels'] = int(m.sum())

# plate test at A/0000
im = by['A/0000.jpg']; T = im.cam_from_world(); R0, t0 = T.rotation.matrix(), T.translation
f = float(rec.cameras[im.camera_id].params[0]); w, h = 1018, 508; K0 = np.array([[f / 2, 0, w / 2], [0, f / 2, h / 2], [0, 0, 1.]])
person = cv2.resize(cv2.imread(str(mask_path('A', 0)), cv2.IMREAD_GRAYSCALE), (w, h), interpolation=cv2.INTER_NEAREST) == 0
src = cv2.cvtColor(cv2.resize(cv2.imread(str(frame_path('A', 0))), (w, h), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2RGB)
i1, d1 = render(SX, SC, R0, t0, K0, w, h)
AX = np.concatenate([SX] + [a[0] for a in add]); AC = np.concatenate([SC] + [a[1] for a in add])
i2, d2 = render(AX, AC, R0, t0, K0, w, h)
# the set's own rendering at A/0000 is the frame itself outside the people; behind them it's whatever other frames saw
c1, c2 = np.isfinite(d1) & person, np.isfinite(d2) & person
out['plate_A0000'] = {'person_pixels': int(person.sum()), 'covered_by_set': float(c1.sum() / person.sum()), 'covered_with_stills': float(c2.sum() / person.sum())}
print(out['plate_A0000'], flush=True)
def shade(i, d): return np.where((person & ~np.isfinite(d))[..., None], np.array([255, 120, 0], np.uint8), np.where(person[..., None], i, src))
strip = np.concatenate([src, shade(i1, d1), shade(i2, d2)], 1)
cv2.imwrite(str(WORK / 'stills' / 'plate-A0000.jpg'), cv2.cvtColor(strip, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 85])
write_json(WORK / 'stills' / 'fit.json', out)
