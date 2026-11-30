"""Bake each card's depth map into a relief offset map for the player (static/dialogue/rd-<card>.png).

For each card, the depth map (a colour ramp, light near) is fitted, as in comp.py, against the rig figure's depth
where the player places that card in a test scene (affine in disparity, on the man's own pixels). The fit with the
lowest error is kept. What's stored is only the shape: each point's depth relative to the eyes, in metres, along
the card's line of sight. The player places the card as before (by its eyes, body or feet) and adds this on top
(research.md, 2c). Encoding: grey = 128 + 320 * dz (dz in metres, + farther), at a grid of about 112 columns,
smoothed, and filled outward from the cutout so the grid's edge doesn't fly back.

Run from the scratchpad folders that hold scene.json, the plates (<case>-depth.png, -ids.png) and d-<card>.png:
  python3 bake.py <dir> [<dir> ...]
"""
import sys, os, json, numpy as np, cv2
sys.path.insert(0, os.path.dirname(__file__))
DL = os.path.join(os.path.dirname(__file__), '../../static/dialogue/')
CARDS = {
  'william-direct': ('a-william-direct.webp', 'william', ([527, 307], [645, 302])),
  'stranger-c2': ('a-stranger-c2.webp', 'stranger', ([398, 232], [504, 212])),
  'stranger-c4': ('a-stranger-c4.webp', 'stranger', ([681, 355], [857, 365])),
  'william-turn-c3': ('a-william-turn-c3.webp', 'william', ([626, 269], [710, 244])),
  'stranger-standing': ('a-stranger-standing.webp', 'stranger', ([790, 83], [830, 78])),
  'william-leaving': ('a-william-leaving.webp', 'william', ([881, 100], [903, 99])),
}
CLS = {'william': [[40, 90, 220], [120, 180, 255], [0, 230, 255], [255, 220, 0], [0, 140, 140]], 'stranger': [[150, 5, 61], [255, 120, 160], [255, 0, 200]]}
W, H, COLS = 1600, 900, 112
def L(path): return cv2.cvtColor(cv2.imread(path), cv2.COLOR_BGR2LAB)[..., 0].astype(np.float32) / 255
def decode(path, dr): g = cv2.imread(path, cv2.IMREAD_GRAYSCALE).astype(np.float32) / 255; n, f = dr; return 1 / (g * (1 / n - 1 / f) + 1 / f)
def cls_mask(ids, who):
    m = np.zeros(ids.shape[:2], bool)
    for rgb in CLS[who]: m |= np.abs(ids - np.array(rgb)).sum(2) < 12
    return m
def fit(D, Z, m):
    x, y = D[m], 1 / Z[m]; keep = np.ones_like(x, bool)
    for _ in range(3):
        p = np.polyfit(x[keep], y[keep], 1); r = np.abs(np.polyval(p, x) - y); keep = r < np.percentile(r, 80)
    return p, float(np.median(np.abs(1 / np.polyval(p, x[keep]) - Z[m][keep])))

best = {}
for d in sys.argv[1:]:
    S = json.load(open(os.path.join(d, 'scene.json')))
    for name, sc in S.items():
        Zrig = decode(os.path.join(d, f'{name}-depth.png'), sc['plate']['depthRange'])
        ids = cv2.imread(os.path.join(d, f'{name}-ids.png'))[..., ::-1].astype(int)
        for c in sc['cards']:
            if c['id'] not in CARDS or not os.path.exists(os.path.join(d, f'd-{c["id"]}.png')): continue
            img, who, (iR, iL) = CARDS[c['id']]
            rgba = cv2.imread(DL + img, cv2.IMREAD_UNCHANGED); dm = L(os.path.join(d, f'd-{c["id"]}.png'))
            k = c['k']; sR, sL = c['eyes']
            T = np.mean([np.array(sR) - k * np.array(iR), np.array(sL) - k * np.array(iL)], 0)
            A = np.array([[k, 0, T[0]], [0, k, T[1]]], np.float32)
            alpha = cv2.warpAffine(rgba[..., 3], A, (W, H)).astype(np.float32) / 255; D = cv2.warpAffine(dm, A, (W, H))
            anchor = (alpha > 0.6) & cls_mask(ids, who)
            # (only a fit that sees his face: the eyes in the film's band, with his own pixels round them)
            ex, ey = np.mean([sR, sL], 0); r = max(20, 0.6 * np.hypot(*(np.array(sL) - sR)))
            if not (r < ex < W - r and 116 + r < ey < 785 - r) or anchor[int(ey - r):int(ey + r), int(ex - r):int(ex + r)].sum() < 0.2 * (2 * r) ** 2: continue
            if anchor.sum() < 500: continue
            p, err = fit(D, Zrig, anchor)
            if c['id'] not in best or err < best[c['id']][1]: best[c['id']] = (p, err, f'{os.path.basename(d)}/{name}', dm, rgba, (iR, iL))

# (a card no test scene sees face on: the shape by an anatomical scale instead, linear in the map's lightness, set so
# the lowest quarter of the cutout, chest and shoulders, sits 10 cm behind the eyes)
d0 = sys.argv[1:]
for cid, (img, who, eyes) in CARDS.items():
    if cid in best: continue
    path = next((os.path.join(d, f'd-{cid}.png') for d in d0 if os.path.exists(os.path.join(d, f'd-{cid}.png'))), None)
    if path: best[cid] = (None, None, 'anatomical', L(path), cv2.imread(DL + img, cv2.IMREAD_UNCHANGED), eyes)

report = {}
for cid, (p, err, where, dm, rgba, (iR, iL)) in best.items():
    h, w = dm.shape
    Ls = cv2.medianBlur((dm * 255).astype(np.uint8), 5).astype(np.float32) / 255
    if p is None:
        le = np.mean([Ls[int(y), int(x)] for x, y in (iR, iL)]); cut = rgba[..., 3] > 128
        low = cut.copy(); low[:int(h * 0.75)] = False
        s = 0.10 / max(0.05, le - np.median(Ls[low])); z = 1.0 - s * (Ls - le); err = float('nan')
    else:
        z = 1 / np.clip(np.polyval(p, Ls), 1e-3, None)
    ze = np.mean([z[int(y), int(x)] for x, y in (iR, iL)])
    dz = np.clip(z - ze, -0.39, 0.39)
    rows = round(COLS * h / w)
    a = cv2.resize(rgba[..., 3].astype(np.float32) / 255, (COLS, rows), interpolation=cv2.INTER_AREA)
    g = cv2.resize(dz, (COLS, rows), interpolation=cv2.INTER_AREA)
    inside = a > 0.5
    # (fill outward from the cutout: each outside cell takes the mean of its filled neighbours, ring by ring)
    filled = inside.copy(); g = np.where(inside, g, 0)
    for _ in range(COLS * 2):
        if filled.all(): break
        s = cv2.blur(g * filled, (3, 3)); n = cv2.blur(filled.astype(np.float32), (3, 3))
        grow = (~filled) & (n > 0); g[grow] = s[grow] / n[grow]; filled |= grow
    g = cv2.GaussianBlur(g, (3, 3), 0)
    cv2.imwrite(os.path.join(DL, f'rd-{cid}.png'), np.clip(np.round(128 + 320 * g), 0, 255).astype(np.uint8))
    report[cid] = dict(fit=where, median_err_cm=None if err != err else round(err * 100, 1), grid=[COLS, rows],
                       dz_cm=[round(float(np.percentile(dz[rgba[..., 3] > 128], q)) * 100, 1) for q in (2, 50, 98)])
print(json.dumps(report, indent=1))
