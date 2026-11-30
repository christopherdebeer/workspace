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
            # (a fit counts only if it says something: lighter must be nearer, and the rig's depth over his pixels must
            # vary, by 4 cm or more, or a flat target's small error passes for a shape: the Stranger in C2 had fitted
            # "to 1.5 cm" with his knees going backwards)
            # (and the shape it implies must be a body's: metres of depth per unit of the map, slope × distance², from
            # 0.3 to 1.5; the kept fits of the seated men give 0.5–0.6, a fit at 6 m or one gone flat much less)
            spread = float(np.std(Zrig[anchor])); zm = float(np.median(Zrig[anchor])); mpu = float(p[0]) * zm * zm
            ok = p[0] > 0 and spread > 0.04 and 0.3 < mpu < 1.5
            print('fit', c['id'], f'{os.path.basename(d)}/{name}', 'slope', round(float(p[0]), 3), 'rig spread', round(spread, 3), 'm/unit', round(mpu, 2), 'err', round(err, 3), 'kept' if ok else 'rejected', file=sys.stderr)
            if not ok: continue
            if c['id'] not in best or err < best[c['id']][1]: best[c['id']] = (p, err, f'{os.path.basename(d)}/{name}', dm, rgba, (iR, iL))

# (cards with no fit worth keeping, and those with no map from Sol or Astra: Depth Anything V2 run here (dav2.py),
# scaled by metres per unit of its disparity as calibrated on the cards whose rig fits were kept, relative to the eyes)
# Its disparity is trusted, and used for calibration, only on cards where it ranks the pixels as Sol and Astra's map
# does (rank correlation 0.8 or more: the seated cards, 0.96–0.97). On the full-length and C4 cards made on 16:9
# canvases it reads the bottom of the frame as near (0.2–0.4), and those keep their own maps.
# (william-heard is edited from william-direct and its own map matches that one within a centimetre or so: it shares
# william-direct's relief, in actors.ts, so the cut to it inside shot 8 doesn't change his shape.)
DAV = os.environ.get('DAV')
MORE = {'william-window': ([545, 325], [655, 317]), 'william-turn-window': ([560, 285], [623, 251]), 'stranger-window-a': ([388, 251], [492, 230]), 'william-platform': ([518, 162], [522, 162]), 'stranger-rising': ([435, 276], [565, 266]), 'william-to-lens': ([481, 142], [538, 139]), 'william-c1': ([62, 66], [80, 66]), 'stranger-c1': ([72, 72], [90, 72])}
dav = {}
def ranks(x): r = np.empty(len(x)); r[np.argsort(x)] = np.arange(len(x)); return r
def agrees(cid, d0):
    path = next((os.path.join(d, f'd-{cid}.png') for d in d0 if os.path.exists(os.path.join(d, f'd-{cid}.png'))), None)
    if not path: return None
    v = np.load(os.path.join(DAV, f'v-{cid}.npy')); m = cv2.imread(DL + CARDS[cid][0], cv2.IMREAD_UNCHANGED)[..., 3] > 128
    i = np.flatnonzero(m.ravel())[::9]; r = np.corrcoef(ranks(v.ravel()[i]), ranks(L(path).ravel()[i]))[0, 1]
    print('dav2 agrees with', cid, round(float(r), 2), file=sys.stderr); return r >= 0.8
if DAV:
    alphas, used = [], []
    for cid, (p, err, where, dm, rgba, (iR, iL)) in best.items():
        if not agrees(cid, sys.argv[1:]): continue
        used.append(cid)
        v = np.load(os.path.join(DAV, f'v-{cid}.npy')); z = 1 / np.clip(np.polyval(p, cv2.medianBlur((dm * 255).astype(np.uint8), 5).astype(np.float32) / 255), 1e-3, None)
        m = rgba[..., 3] > 128; ve = np.mean([v[int(y), int(x)] for x, y in (iR, iL)]); ze = np.mean([z[int(y), int(x)] for x, y in (iR, iL)])
        x_, y_ = (ve - v)[m][::7], (z - ze)[m][::7]; alphas.append(float(np.dot(x_, y_) / np.dot(x_, x_)))
    alpha = float(np.mean(alphas)) if alphas else 0.075
    print('dav2 alpha (m per unit), from', used, [round(a, 4) for a in alphas], '->', round(alpha, 4), file=sys.stderr)
    for cid, eyes in [(k, v[2]) for k, v in CARDS.items()] + list(MORE.items()):
        if cid in best or (cid in CARDS and not agrees(cid, sys.argv[1:])): continue
        img = CARDS[cid][0] if cid in CARDS else f'a-{cid}.webp'
        dav[cid] = (alpha, eyes, np.load(os.path.join(DAV, f'v-{cid}.npy')), cv2.imread(DL + img, cv2.IMREAD_UNCHANGED))
    for cid, (alpha, eyes, v, rgba) in dav.items():
        ve = np.mean([v[int(y), int(x)] for x, y in eyes])
        best[cid] = ('dav2', alpha * (ve - v), f'Depth Anything V2 here, {alpha:.3f} m per unit', None, rgba, eyes)

# (a card with no fit worth keeping and no agreeing second opinion: the shape by an anatomical scale, linear in its own
# map's lightness, set so the lowest quarter of the cutout sits behind the eyes: chest and shoulders 10 cm, a standing
# man's shins 3 cm)
d0 = sys.argv[1:]
for cid, (img, who, eyes) in CARDS.items():
    if cid in best: continue
    if cid in dav: continue
    path = next((os.path.join(d, f'd-{cid}.png') for d in d0 if os.path.exists(os.path.join(d, f'd-{cid}.png'))), None)
    if path: best[cid] = (None, None, 'anatomical', L(path), cv2.imread(DL + img, cv2.IMREAD_UNCHANGED), eyes)

report = {}
for cid, (p, err, where, dm, rgba, (iR, iL)) in best.items():
    if isinstance(p, str):   # (dav2: err holds dz already)
        dz = np.clip(err, -0.39, 0.39); err = float('nan'); h, w = dz.shape
    else:
      h, w = dm.shape
      Ls = cv2.medianBlur((dm * 255).astype(np.uint8), 5).astype(np.float32) / 255
      if p is None:
          le = np.mean([Ls[int(y), int(x)] for x, y in (iR, iL)]); cut = rgba[..., 3] > 128
          low = cut.copy(); low[:int(h * 0.75)] = False
          # (10 cm for a head and shoulders; a man standing full length, facing the lens, is nearly flat: 3 cm)
          s = (0.03 if cid == 'stranger-standing' else 0.10) / max(0.05, le - np.median(Ls[low])); z = 1.0 - s * (Ls - le); err = float('nan')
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
