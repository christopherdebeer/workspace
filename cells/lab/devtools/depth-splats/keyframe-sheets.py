"""Four-tile keyframe sheets in the app's layout (sheet.js): TL photo, TR white-near disparity over the frame's
2-98% depth range, BL OpenGL camera normals from that depth, BR shared segment colours."""
import json, math, sys
from pathlib import Path
import numpy as np, torch, torch.nn.functional as F
from PIL import Image
D = Path(sys.argv[1]); NRM = Path(sys.argv[2]); OUT = Path(sys.argv[3]); OUT.mkdir(exist_ok=True)
meta = json.loads((D / "meta.json").read_text())
W, H = 1024, 512
def palette(k):
    return (110, 120, 131) if k == 0 else tuple(round(147 + 93 * math.cos(k * 2.4 + i)) for i in (0, 2, 4))
ranges = {}
for i in map(int, sys.argv[4].split(",")):
    f = meta["frames"][i]; w, h = f["w"], f["h"]
    raw = lambda k, t: np.frombuffer((D / f"{i}.{k}").read_bytes(), t).reshape(h, w)
    z, valid, m = raw("z", np.float32), raw("valid", np.uint8).astype(bool), raw("m", np.uint8)
    valid = z > 0  # the guide covers every pixel (people too), as the app's rendered guide does
    lz = np.log(np.maximum(z, 1e-6)).astype(np.float32)
    # upsample log depth with validity weights (bilinear, normalised), labels nearest
    t = lambda a: torch.tensor(a, dtype=torch.float32)[None, None]
    up = lambda a, mode="bilinear": F.interpolate(t(a), size=(H, W), mode=mode, **({"align_corners": False} if mode == "bilinear" else {}))[0, 0].numpy()
    wv = up(valid.astype(np.float32)); Z = np.exp(up(lz * valid) / np.maximum(wv, 1e-6)); ok = up(valid.astype(np.float32), "nearest") > 0.5
    M = up(m.astype(np.float32), "nearest").astype(int)
    # smoothing within a surface (same label, no depth jump), as sheet.js does before deriving normals
    L = np.log(Z)
    for it in range(4):
        acc = np.zeros_like(L); wt = np.zeros_like(L)
        for dy in range(-6, 7, 2):
            for dx in range(-6, 7, 2):
                Ls = np.roll(L, (dy, dx), (0, 1)); Ms = np.roll(M, (dy, dx), (0, 1))
                g = np.exp(-(dx * dx + dy * dy) / 18) * ((Ms == M) & (np.abs(Ls - L) < 0.06))
                acc += g * Ls; wt += g
        L = acc / wt
    Z = np.exp(L)
    zs = np.sort(Z[ok]); zn, zf = zs[int(0.02 * (len(zs) - 1))], zs[int(0.98 * (len(zs) - 1))]
    ranges[i] = [float(zn), float(zf)]
    grey = np.clip(np.round(255 * (1 / Z - 1 / zf) / (1 / zn - 1 / zf)), 0, 255).astype(np.uint8)
    # normals: camera points (x right, y up, z toward viewer = -depth), cross of central differences
    k = 2 * math.tan(math.radians(f["pose"]["f"]) / 2) / W  # f is vertical? match sheet.js: (fov) / W
    ys, xs = np.mgrid[0:H, 0:W]
    P = np.stack([Z * (xs + 0.5 - W / 2) * k, -Z * (ys + 0.5 - H / 2) * k, -Z], -1)
    du = np.zeros_like(P); dv = np.zeros_like(P)
    du[:, 1:-1] = P[:, 2:] - P[:, :-2]; dv[1:-1] = P[:-2] - P[2:]
    n = np.cross(du, dv); n /= np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-9)
    n[n[..., 2] < 0] *= -1
    lzU = np.log(Z); edge = np.zeros((H, W), bool)
    edge[:, 1:-1] |= np.abs(lzU[:, 2:] - lzU[:, :-2]) > 0.06; edge[1:-1] |= np.abs(lzU[2:] - lzU[:-2]) > 0.06
    n[edge] = n[edge] * 0 + [0, 0, 1]  # unknown at jumps: facing camera (the model should redraw these)
    nrm = np.round(127.5 * (n + 1)).astype(np.uint8)
    seg = np.array([palette(v) for v in range(256)], np.uint8)[M]
    photo = np.array(Image.open(NRM / f"f{i}.png").convert("RGB").resize((W, H), Image.LANCZOS))
    for a in (grey, nrm, seg):
        a[~ok] = 0
    sheet = np.zeros((2 * H, 2 * W, 3), np.uint8)
    sheet[:H, :W] = photo; sheet[:H, W:] = grey[..., None]; sheet[H:, :W] = nrm; sheet[H:, W:] = seg
    Image.fromarray(sheet).save(OUT / f"sheet{i}.png")
    print(i, f["name"], "range", ranges[i], "valid", ok.mean().round(3), "labels", len(np.unique(M[ok])))
(OUT / "ranges.json").write_text(json.dumps(ranges))
