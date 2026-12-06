# A Dialogue, research: re-render a calibrated relief from moved cameras (point splats, far first), magenta where
# nothing was seen; writes relief-views.jpg.
import numpy as np, cv2
def rot_y(a): c, s = np.cos(a), np.sin(a); return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
def render(z, col, K, person, move=(0, 0, 0), orbit=0.0, head_turn=0.0, scale_relief=1.0, out=(800, 334)):
    fx, fy, cx, cy = K; H, W = z.shape
    v, u = np.mgrid[0:H, 0:W]
    zz = z.copy()
    if scale_relief != 1.0:
        # (deepen the man's relief about his median depth: the rig-anchored fit is shallow)
        m = np.median(zz[person]); zz[person] = m + (zz[person] - m) * scale_relief
    X = (u - cx) * zz / fx; Y = (v - cy) * zz / fy; P = np.stack([X, Y, zz], -1).reshape(-1, 3)
    pv = person.reshape(-1)
    # pivot: the man's head (top 30% of his pixels, median)
    ys = np.where(person)[0]; top = person & (v < np.percentile(ys, 30))
    piv = np.median(P[top.reshape(-1)], 0)
    if head_turn:
        # (his head and neck turn about a vertical through the neck: the top 35% of him, blended down to the shoulders)
        k = np.clip((np.percentile(ys, 40) - v.reshape(-1)) / (np.percentile(ys, 40) - np.percentile(ys, 25) + 1e-6), 0, 1) * pv
        R = rot_y(np.radians(head_turn)); Q = (P - piv) @ R.T + piv
        P = P * (1 - k[:, None]) + Q * k[:, None]
    if orbit:
        R = rot_y(np.radians(orbit)); P = (P - piv) @ R.T + piv
    P = P - np.array(move)
    zc = P[:, 2]; ok = zc > 0.05
    uu = (P[:, 0] * fx / zc + cx); vv = (P[:, 1] * fy / zc + cy)
    img = np.zeros((H, W, 3), np.uint8); img[:] = (180, 0, 180); zb = np.full((H, W), np.inf)
    c = col.reshape(-1, 3)
    order = np.argsort(-zc)  # far first, near overwrites
    for du in (0, 1):
        for dv in (0, 1):
            iu = np.round(uu).astype(int) + du; iv = np.round(vv).astype(int) + dv
            good = ok & (iu >= 0) & (iu < W) & (iv >= 0) & (iv < H)
            o = order[good[order]]
            img[iv[o], iu[o]] = c[o]
    return cv2.resize(img, out, interpolation=cv2.INTER_AREA)
rows = []
for name in ['william', 'stranger']:
    d = np.load(f'relief-{name}.npz'); z, col, K, person = d['z'], d['col'], d['K'], d['person']
    tiles = [render(z, col, K, person),
             render(z, col, K, person, move=(0.10, 0, 0)),
             render(z, col, K, person, move=(0.25, 0, 0)),
             render(z, col, K, person, orbit=12),
             render(z, col, K, person, head_turn=15, scale_relief=2.5),
             render(z, col, K, person, move=(0, 0, 0.35))]
    labels = ['as photographed', '10 cm right', '25 cm right', 'orbit 12 deg round him', 'head turned 15 deg (relief x2.5)', 'dolly in 35 cm']
    for t, l in zip(tiles, labels): cv2.rectangle(t, (0, 0), (330, 26), (0, 0, 0), -1); cv2.putText(t, l, (8, 18), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (255, 255, 255), 1, cv2.LINE_AA)
    rows.append(np.vstack([np.hstack(tiles[:3]), np.hstack(tiles[3:])]))
cv2.imwrite('relief-views.jpg', np.vstack(rows), [cv2.IMWRITE_JPEG_QUALITY, 80])
