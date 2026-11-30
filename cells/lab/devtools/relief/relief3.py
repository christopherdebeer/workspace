# A Dialogue, research: calibrate a monocular depth map of a man to metres by fitting it, on his own pixels, against the
# rig figure's depth there (the set does not calibrate him: the estimate keeps no common scale between a man and the room).
# Writes relief-<name>.npz (metric depth, the man's mask, colour, intrinsics) and prints the fit.
import numpy as np, cv2, json
DL = '/home/user/workspace/cells/lab/static/dialogue/'
FIG = [[40,90,220],[120,180,255],[150,5,61],[255,120,160],[110,110,160],[180,180,220],[0,230,255],[255,0,200],[140,140,255],[255,220,0],[255,90,0],[0,140,140]]
def crop_band(im): h = im.shape[0]; y0 = 116 if h == 900 else (h - 669) // 2; return im[y0:y0 + 669]
def place(D, sc, dx, dy):
    De = cv2.resize(D, (int(1600 * sc), int(1600 * sc * D.shape[0] / D.shape[1])), interpolation=cv2.INTER_LINEAR)
    oy = (De.shape[0] - 669) // 2 + dy * 2; ox = (De.shape[1] - 1600) // 2 + dx * 2
    return De[oy:oy + 669, ox:ox + 1600]
def scalar(path):
    # (the map is a blue colour ramp: its lightness rises steadily from navy to white, so L* stands for the estimate)
    im = cv2.imread(path); lab = cv2.cvtColor(im, cv2.COLOR_BGR2LAB).astype(np.float32); return lab[..., 0] / 255
cases = {
  'william': dict(depth='depth-w.png', align=(1.0, 0, -2), color=DL + 'pf-w-r3c1.webp', frame='f19', who='william'),
  'stranger': dict(depth='depth-s.png', align=(1.04, 2, 0), color='f23-color.png', frame='f23', who='stranger'),
}
out = {}
for name, c in cases.items():
    info = json.load(open(c['frame'] + '.json'))['plate']; K = info['camera']['intrinsics']; near, far = info['depthRange']
    D = place(scalar(c['depth']), *c['align'])
    col = cv2.imread(c['color']); col = cv2.resize(col, (1600, int(round(1600 * col.shape[0] / col.shape[1])))); col = crop_band(col)
    g = cv2.imread(c['frame'] + '-depth.png', cv2.IMREAD_GRAYSCALE)[116:785].astype(np.float32) / 255
    Z = 1 / (g * (1 / near - 1 / far) + 1 / far)
    ids = cv2.imread(c['frame'] + '-ids.png')[116:785][..., ::-1].astype(int)
    figm = np.zeros(ids.shape[:2], bool)
    for rgb in FIG: figm |= (np.abs(ids - np.array(rgb)).sum(2) < 12)
    figm = cv2.dilate(figm.astype(np.uint8), np.ones((41, 41))) > 0
    setm = (~figm) & (ids.sum(2) > 30) & (Z < 8)
    # (the person in the estimate: much nearer than the set, by the estimate's own scale: the brightest connected
    # region, found with Otsu's threshold)
    t, _ = cv2.threshold((D * 255).astype(np.uint8), 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    person = D * 255 > t
    n, lab, stats, _ = cv2.connectedComponentsWithStats(person.astype(np.uint8))
    k = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA])) if n > 1 else 0; person = lab == k
    setm &= ~cv2.dilate(person.astype(np.uint8), np.ones((15, 15))).astype(bool)
    # fit inverse depth as a quadratic in the estimate on the set, robustly (trim the worst 20% and refit)
    # (anchored to the rig: the estimate fitted on the man's own pixels against the rig's figure there, his head and
    # body classes, undilated; the set is no use, the estimate's scale between a man and the room not being kept)
    body = np.zeros(ids.shape[:2], bool)
    for rgb in FIG[:2] + FIG[2:4] + FIG[6:8]: body |= (np.abs(ids - np.array(rgb)).sum(2) < 12)
    anchor = body & person
    setm_eval = setm.copy(); setm = anchor
    x, y = D[setm], 1 / Z[setm]
    keep = np.ones_like(x, bool)
    for _ in range(3):
        p = np.polyfit(x[keep], y[keep], 1); r = np.abs(np.polyval(p, x) - y); keep = r < np.percentile(r, 80)
    inv = np.polyval(p, D); zhat = 1 / np.clip(inv, 1e-3, None)
    zs = zhat[setm][keep]; Zs = Z[setm][keep]
    rel = zhat[person]; nose = float(np.percentile(rel, 2)); back = float(np.percentile(rel, 60))
    subj = [s for s in info['subjects'] if s['who'] == c['who']][0]
    ey = [q for q in subj['keypointsPx'][14:16] if q]; ex = np.mean([q[0] for q in ey]); eyy = np.mean([q[1] for q in ey]) - 116
    pw = person[int(eyy) - 30:int(eyy) + 30, int(ex) - 80:int(ex) + 80]; win = zhat[int(eyy) - 30:int(eyy) + 30, int(ex) - 80:int(ex) + 80]
    face = float(np.median(win[pw])) if pw.any() else float('nan')
    out[name] = dict(anchor_median_err_m=round(float(np.median(np.abs(zs - Zs))), 3), anchor_px=int(setm.sum()), relief_m=round(back - nose, 3),
                     face_depth_m=round(face, 3), rig_head_depth_m=round(subj['distanceM'], 3),
                     person_px=int(person.sum()), person_depth_m=[round(float(np.percentile(zhat[person], 5)), 3), round(float(np.percentile(zhat[person], 95)), 3)])
    np.savez(f'relief-{name}.npz', z=np.where(person, zhat, Z).astype(np.float32), zhat=zhat.astype(np.float32), person=person, col=col, K=np.array([K['fx'], K['fy'], K['cx'], K['cy'] - 116]))
    vis = col.copy(); vis[~person] = (vis[~person] * 0.35).astype(np.uint8); cv2.imwrite(f'mask-{name}.jpg', cv2.resize(vis, (800, 334)))
print(json.dumps(out, indent=1))
