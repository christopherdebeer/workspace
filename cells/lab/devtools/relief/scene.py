# A Dialogue, research: relief cards in the scene. Each card (or whole generated frame) and its monocular depth map is
# placed where the player places it, fitted to metres against the rig figure there, re-projected into moved cameras,
# depth-tested against the real set rendered from each and laid over it. Inputs: renders and scene.json from the
# lab harness (see research.md), the depth maps; writes scene-<case>.jpg.
import numpy as np, cv2, json
DL = '/home/user/workspace/cells/lab/static/dialogue/'
S = json.load(open('scene.json'))
EYES = {'william-direct': ([527, 307], [645, 302]), 'stranger-c2': ([398, 232], [504, 212])}
CARD = {'william-direct': ('a-william-direct.webp', 'in6.png', 'william'), 'stranger-c2': ('a-stranger-c2.webp', 'in5.png', 'stranger')}
CLS = {'william': [[40, 90, 220], [120, 180, 255], [0, 230, 255], [255, 220, 0]], 'stranger': [[150, 5, 61], [255, 120, 160], [255, 0, 200]]}
W, H = 1600, 900
def L(path): return cv2.cvtColor(cv2.imread(path), cv2.COLOR_BGR2LAB)[..., 0].astype(np.float32) / 255
def mat(a): return np.array(a, float).reshape(4, 4).T          # column-major
def decode(path, dr): g = cv2.imread(path, cv2.IMREAD_GRAYSCALE).astype(np.float32) / 255; n, f = dr; return 1 / (g * (1 / n - 1 / f) + 1 / f)
def cls_mask(ids, who):
    m = np.zeros(ids.shape[:2], bool)
    for rgb in CLS[who]: m |= np.abs(ids - np.array(rgb)).sum(2) < 12
    return m
def unproject(cam, uu, vv, d):
    K = cam['intrinsics']; V = mat(cam['view']); Vi = np.linalg.inv(V)
    Xc = (uu - K['cx']) / K['fx'] * d; Yc = -(vv - K['cy']) / K['fy'] * d; P = np.stack([Xc, Yc, -d, np.ones_like(d)], 0)
    return (Vi @ P)[:3]
def project(cam, Pw):
    K = cam['intrinsics']; V = mat(cam['view']); Pc = V @ np.vstack([Pw, np.ones(Pw.shape[1])])
    d = -Pc[2]; return K['cx'] + K['fx'] * Pc[0] / d, K['cy'] - K['fy'] * Pc[1] / d, d
def fit(D, Z, m):
    x, y = D[m], 1 / Z[m]; keep = np.ones_like(x, bool)
    for _ in range(3):
        p = np.polyfit(x[keep], y[keep], 1); r = np.abs(np.polyval(p, x) - y); keep = r < np.percentile(r, 80)
    z = 1 / np.clip(np.polyval(p, D), 1e-3, None)
    return z, float(np.median(np.abs(z[m][keep] - Z[m][keep])))
report = {}
for name, sc in S.items():
    plate = sc['plate']; cam = plate['camera']
    Zrig = decode(f'{name}-depth.png', plate['depthRange']); ids = cv2.imread(f'{name}-ids.png')[..., ::-1].astype(int)
    layers = []  # (colour, alpha, metric depth) in the base camera's screen
    if name == 'two':
        for c in sc['cards']:
            if c['id'] not in CARD: continue
            img, dmap, who = CARD[c['id']]
            rgba = cv2.imread(DL + img, cv2.IMREAD_UNCHANGED); dm = L(dmap)
            iR, iL = EYES[c['id']]; k = c['k']; sR, sL = c['eyes']
            T = np.mean([np.array(sR) - k * np.array(iR), np.array(sL) - k * np.array(iL)], 0)
            A = np.array([[k, 0, T[0]], [0, k, T[1]]], np.float32)
            col = cv2.warpAffine(rgba, A, (W, H), flags=cv2.INTER_LINEAR, borderValue=(0, 0, 0, 0))
            D = cv2.warpAffine(dm, A, (W, H), flags=cv2.INTER_LINEAR)
            alpha = col[..., 3].astype(np.float32) / 255
            anchor = (alpha > 0.6) & cls_mask(ids, who)
            z, err = fit(D, Zrig, anchor)
            report[f'{name}/{c["id"]}'] = dict(anchor_px=int(anchor.sum()), median_err_m=round(err, 3), relief_m=[round(float(np.percentile(z[alpha > 0.6], p)), 3) for p in (2, 50, 98)])
            layers.append((col[..., :3], alpha, z))
    else:
        still = {'brush': ('r3-06-sit.webp', 'in2.png'), 'evening': ('r3-22-a.webp', 'in3.png')}[name]
        col = cv2.resize(cv2.imread(DL + still[0]), (W, H)); D = cv2.resize(L(still[1]), (W, H))
        figs = cls_mask(ids, 'william') | cls_mask(ids, 'stranger')
        t, _ = cv2.threshold((D * 255).astype(np.uint8), 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
        z, err = fit(D, Zrig, figs)
        # (the men: near the rig's figures and in front of the set behind them)
        # (the men by the frame's own depth, not the rig's mask: the generated composition places them a little
        # differently from the blockout. Foreground: nearer than the set our render has there, by the fitted scale,
        # within a broad region round the rig's figures, cleaned of specks)
        region = cv2.dilate(figs.astype(np.uint8), np.ones((161, 161))) > 0
        fg = region & (z < Zrig - 0.12)
        fg = cv2.morphologyEx(fg.astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5))) > 0
        n, lab, st, _ = cv2.connectedComponentsWithStats(fg.astype(np.uint8))
        keep = np.zeros_like(fg)
        for i in range(1, n):
            if st[i, cv2.CC_STAT_AREA] > 3000: keep |= lab == i
        alpha = keep.astype(np.float32)
        alpha = cv2.GaussianBlur(alpha, (5, 5), 0)
        report[f'{name}/whole frame'] = dict(anchor_px=int(figs.sum()), median_err_m=round(err, 3))
        layers.append((col, alpha, z))
    vv, uu = np.mgrid[0:H, 0:W].astype(np.float32)
    tiles = []
    for vname, var in sc['variants'].items():
        bg = cv2.imread(f'{name}-{vname}-bg.png'); bz = decode(f'{name}-{vname}-bgdepth.png', var['depthRange'])
        out = bg.copy(); zbuf = bz.copy()
        for colr, alpha, z in layers:
            m = alpha > 0.5
            Pw = unproject(cam, uu[m], vv[m], z[m])
            u2, v2, d2 = project(var['camera'], Pw)
            c = colr[m]; order = np.argsort(-d2)
            for du in (0, 1):
                for dv in (0, 1):
                    iu = np.round(u2).astype(int) + du; iv = np.round(v2).astype(int) + dv
                    ok = (iu >= 0) & (iu < W) & (iv >= 0) & (iv < H) & (d2 > 0.05)
                    o = order[ok[order]]
                    vis = d2[o] < zbuf[iv[o], iu[o]] + 0.02
                    o = o[vis]
                    out[iv[o], iu[o]] = c[o]
        tile = cv2.resize(out[116:785], (800, 334), interpolation=cv2.INTER_AREA)
        cv2.rectangle(tile, (0, 0), (230, 24), (0, 0, 0), -1); cv2.putText(tile, f'{name}: {vname}', (6, 17), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 255, 255), 1, cv2.LINE_AA)
        tiles.append(tile)
    ref = cv2.resize(cv2.imread(f'{name}-ref.png')[116:785], (800, 334)); cv2.rectangle(ref, (0, 0), (230, 24), (0, 0, 0), -1); cv2.putText(ref, f'{name}: player now', (6, 17), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 255, 255), 1, cv2.LINE_AA)
    rows = np.vstack([np.hstack([ref, tiles[0], tiles[1]]), np.hstack([tiles[2], tiles[3], np.zeros_like(ref)])])
    cv2.imwrite(f'scene-{name}.jpg', rows, [cv2.IMWRITE_JPEG_QUALITY, 80])
print(json.dumps(report, indent=1))
