"""A quick software render of the canonical head (head.bin), for checking it before the player: clay (lit, no
texture), photographic (the card where it saw, clay where it didn't, unobserved flagged magenta), at chosen yaws and
pitches of the camera round the head. Painter's order per triangle; good enough to judge a volume.
  python3 preview.py <out.jpg> [mode=clay|photo|conf] [yaws...]
"""
import sys, os, json, numpy as np, cv2
D = os.path.join(os.path.dirname(__file__), '../../static/dialogue/')
meta = json.load(open(D + 'actor/william/head.json')); raw = {f: open(D + f'actor/william/head-{f}.bin', 'rb').read() for f in 'vi'}
def get(k):
    l = meta['layout'][k]; a = np.frombuffer(raw[l['file']], dtype=l['dtype'], count=int(np.prod(l['shape'])), offset=l['offset']).reshape(l['shape'])
    return a * l['scale'] if 'scale' in l else a
V, N, UV, C, Rg = get('position'), get('normal'), get('uv'), get('conf'), get('region')
I = np.concatenate([get(f'index.{p}') for p in meta['parts']])
card = cv2.imread(D + meta['identity'])
out, mode = sys.argv[1], (sys.argv[2] if len(sys.argv) > 2 else 'clay')
views = [tuple(map(float, v.split(','))) for v in sys.argv[3:]] or [(-60, 0), (-30, 0), (0, 0), (30, 0), (60, 0), (90, 0), (180, 0), (0, 19.4)]
def render(yaw, pitch, S=360):
    a, p = np.radians(yaw), np.radians(pitch)
    Ry = np.array([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]]); Rx = np.array([[1, 0, 0], [0, np.cos(p), -np.sin(p)], [0, np.sin(p), np.cos(p)]])
    R = Rx @ Ry                                     # (the head turned so the camera, on +z, sees it from yaw, pitch)
    P = (V - [0, -0.02, -0.06]) @ R.T; Nr = N @ R.T
    f = S * 2.2; d = 1.0 - P[:, 2]; u = P[:, 0] * f / d + S / 2; v = -P[:, 1] * f / d + S * 0.5
    img = np.full((S, S, 3), 40, np.uint8)
    tri = I[np.argsort(-d[I].mean(1))]
    L = np.array([0.4, 0.6, 0.7]); L /= np.linalg.norm(L)
    for t in tri:
        n = Nr[t].mean(0)
        if n[2] <= 0: continue
        pts = np.stack([u[t], v[t]], 1).astype(np.int32)
        sh = 0.35 + 0.65 * max(0, n @ L)
        if mode == 'clay': col = np.array([175, 170, 165]) * sh * ([1, 0.92, 0.85] if Rg[t[0]] == 3 else 1)
        else:
            c = C[t].mean()
            if c > 0.05:
                uv = UV[t].mean(0); x, y = int(uv[0] * card.shape[1]), int(uv[1] * card.shape[0])
                col = card[np.clip(y, 0, card.shape[0] - 1), np.clip(x, 0, card.shape[1] - 1)].astype(float)
                col = col * c + np.array([175, 170, 165]) * sh * (1 - c)
            else: col = (np.array([175, 170, 165]) * sh) if mode == 'photo' else np.array([200, 60, 200]) * sh
            if mode == 'conf': col = np.array([60, 200 * c + 40, 60]) * sh if c > 0.05 else np.array([200, 60, 200]) * sh
        cv2.fillConvexPoly(img, pts, tuple(int(x) for x in col))
    cv2.putText(img, f'{mode} yaw {yaw:.0f} pitch {pitch:.0f}', (6, 16), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (255, 255, 255), 1)
    return img
tiles = [render(*v) for v in views]
cv2.imwrite(out, np.hstack(tiles))
