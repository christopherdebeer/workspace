import numpy as np, cv2, json
DL = '/home/user/workspace/cells/lab/static/dialogue/'
S = json.load(open('scene.json'))
CARDS = {
  'william-direct': ('a-william-direct.webp', 'william', ([527, 307], [645, 302])),
  'stranger-c2': ('a-stranger-c2.webp', 'stranger', ([398, 232], [504, 212])),
  'stranger-c4': ('a-stranger-c4.webp', 'stranger', ([681, 355], [857, 365])),
  'william-turn-c3': ('a-william-turn-c3.webp', 'william', ([626, 269], [710, 244])),
  'stranger-standing': ('a-stranger-standing.webp', 'stranger', ([790, 83], [830, 78])),
  'william-leaving': ('a-william-leaving.webp', 'william', ([881, 100], [903, 99])),
}
CLS = {'william': [[40, 90, 220], [120, 180, 255], [0, 230, 255], [255, 220, 0], [0, 140, 140]], 'stranger': [[150, 5, 61], [255, 120, 160], [255, 0, 200]]}
W, H = 1600, 900
def L(path): return cv2.cvtColor(cv2.imread(path), cv2.COLOR_BGR2LAB)[..., 0].astype(np.float32) / 255
def mat(a): return np.array(a, float).reshape(4, 4).T
def decode(path, dr): g = cv2.imread(path, cv2.IMREAD_GRAYSCALE).astype(np.float32) / 255; n, f = dr; return 1 / (g * (1 / n - 1 / f) + 1 / f)
def cls_mask(ids, who):
    m = np.zeros(ids.shape[:2], bool)
    for rgb in CLS[who]: m |= np.abs(ids - np.array(rgb)).sum(2) < 12
    return m
def unproject(cam, uu, vv, d):
    K = cam['intrinsics']; Vi = np.linalg.inv(mat(cam['view']))
    P = np.stack([(uu - K['cx']) / K['fx'] * d, -(vv - K['cy']) / K['fy'] * d, -d, np.ones_like(d)], 0); return (Vi @ P)[:3]
def project(cam, Pw):
    K = cam['intrinsics']; Pc = mat(cam['view']) @ np.vstack([Pw, np.ones(Pw.shape[1])]); d = -Pc[2]
    return K['cx'] + K['fx'] * Pc[0] / d, K['cy'] - K['fy'] * Pc[1] / d, d
def fit(D, Z, m):
    x, y = D[m], 1 / Z[m]; keep = np.ones_like(x, bool)
    for _ in range(3):
        p = np.polyfit(x[keep], y[keep], 1); r = np.abs(np.polyval(p, x) - y); keep = r < np.percentile(r, 80)
    return 1 / np.clip(np.polyval(p, D), 1e-3, None), float(np.median(np.abs(1 / np.polyval(p, x[keep]) - Z[m][keep])))
def label(t, s): cv2.rectangle(t, (0, 0), (300, 24), (0, 0, 0), -1); cv2.putText(t, s, (6, 17), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 255, 255), 1, cv2.LINE_AA); return t
report = {}
for name, sc in S.items():
    cam = sc['plate']['camera']
    Zrig = decode(f'{name}-depth.png', sc['plate']['depthRange']); ids = cv2.imread(f'{name}-ids.png')[..., ::-1].astype(int)
    layers = []
    for c in sc['cards']:
        img, who, (iR, iL) = CARDS[c['id']]
        rgba = cv2.imread(DL + img, cv2.IMREAD_UNCHANGED); dm = L(f'd-{c["id"]}.png')
        k = c['k']; sR, sL = c['eyes']
        T = np.mean([np.array(sR) - k * np.array(iR), np.array(sL) - k * np.array(iL)], 0)
        A = np.array([[k, 0, T[0]], [0, k, T[1]]], np.float32)
        col = cv2.warpAffine(rgba, A, (W, H), borderValue=(0, 0, 0, 0)); D = cv2.warpAffine(dm, A, (W, H))
        alpha = col[..., 3].astype(np.float32) / 255
        anchor = (alpha > 0.6) & cls_mask(ids, who)
        if anchor.sum() < 500: continue
        z, err = fit(D, Zrig, anchor)
        a = alpha > 0.6
        report[f'{name}/{c["id"]}'] = dict(anchor_px=int(anchor.sum()), median_err_m=round(err, 3), depth_m=[round(float(np.percentile(z[a], p)), 2) for p in (2, 50, 98)])
        layers.append((col[..., :3], alpha, z))
    vv, uu = np.mgrid[0:H, 0:W].astype(np.float32)
    tiles = [label(cv2.resize(cv2.imread(f'{name}-ref.png')[116:785], (800, 334)), f'{name}: player now')]
    for vname, var in sc['variants'].items():
        out = cv2.imread(f'{name}-{vname}-bg.png'); zbuf = decode(f'{name}-{vname}-bgdepth.png', var['depthRange'])
        for colr, alpha, z in layers:
            m = alpha > 0.5; Pw = unproject(cam, uu[m], vv[m], z[m]); u2, v2, d2 = project(var['camera'], Pw)
            cc = colr[m]; order = np.argsort(-d2)
            for du in (0, 1):
                for dv in (0, 1):
                    iu = np.round(u2).astype(int) + du; iv = np.round(v2).astype(int) + dv
                    ok = (iu >= 0) & (iu < W) & (iv >= 0) & (iv < H) & (d2 > 0.05); o = order[ok[order]]
                    o = o[d2[o] < zbuf[iv[o], iu[o]] + 0.02]; out[iv[o], iu[o]] = cc[o]
        tiles.append(label(cv2.resize(out[116:785], (800, 334), interpolation=cv2.INTER_AREA), f'{name}: relief, {vname}'))
    if sc.get('endCards'):
        tiles.append(label(cv2.resize(cv2.imread(f'{name}-end-ref.png')[116:785], (800, 334)), f'{name}: player (flat card), end'))
    while len(tiles) % 3: tiles.append(np.zeros_like(tiles[0]))
    rows = [np.hstack(tiles[i:i + 3]) for i in range(0, len(tiles), 3)]
    cv2.imwrite(f'scene-{name}.jpg', np.vstack(rows), [cv2.IMWRITE_JPEG_QUALITY, 78])
print(json.dumps(report, indent=1))
