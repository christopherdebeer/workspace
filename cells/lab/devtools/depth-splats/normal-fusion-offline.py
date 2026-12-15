"""Normal-depth fusion for returned keyframe sheets (keyframe-sheets.py makes them; Nano Banana 3 returns them).

Café clip, keyframes 0 3 10 15 22 33, pairs touching them (EVAL=1 HI=1 KEY=... refine-offline.py), baseline
depth agreement 0.920 / photometric mean 0.0245: no mode helped. poisson 0.849 / 0.0247, tile 0.157 / 0.0274,
detail (SIG=4) 0.787 / 0.0258, single-map normals 0.910 / 0.0245. Interiors held level with the sheet's
detail; depth edges got worse, photometrically too (edge-photometric-offline.py: median 0.037 -> 0.049).

python fuse.py <export dir> <sheets dir with ret{i}.png + ranges.json> <out export dir> <mode> [single dir]
Writes a copy of the export with the keyframes' depth replaced. Modes:
  tile    - the returned depth tile alone, mapped to the guide by a robust affine fit in disparity
  poisson - log depth integrated from the returned normals, anchored softly to the guide depth,
            no smoothness across depth edges of the returned depth tile (screened Poisson)
  poisson-tile - the same, anchored to the fitted returned depth tile instead of the guide
  detail  - the returned tile's fine structure plus the guide's low frequencies (Gaussian, SIG px)
  poisson-detail - the same with the poisson result in place of the tile
  single  - poisson with the single-map normals (cookbook encoding R=(1-nx)/2) from [single dir]/n{i}.png
"""
import json, math, shutil, sys
from pathlib import Path
import numpy as np, torch, torch.nn.functional as F
from PIL import Image
SRC, SH, OUT, MODE = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3]), sys.argv[4]
SINGLE = Path(sys.argv[5]) if len(sys.argv) > 5 else None
LAM, THR = float(__import__("os").environ.get("LAM", "0.02")), float(__import__("os").environ.get("THR", "0.05"))
if OUT.exists(): shutil.rmtree(OUT)
shutil.copytree(SRC, OUT)
meta = json.loads((SRC / "meta.json").read_text())
ranges = {int(k): v for k, v in json.loads((SH / "ranges.json").read_text()).items()}
GW, GH = 640, 320
def tiles(path):
    im = np.asarray(Image.open(path).convert("RGB")).astype(np.float32)
    H, W = im.shape[:2]; h, w = H // 2, W // 2
    q = lambda x, y: im[y * h:(y + 1) * h, x * w:(x + 1) * w]
    return q(0, 0), q(1, 0), q(0, 1), q(1, 1)
def resize(a, w, h):
    t = torch.tensor(a, dtype=torch.float64)
    t = t[None, None] if t.ndim == 2 else t.permute(2, 0, 1)[None]
    r = F.interpolate(t, size=(h, w), mode="area")[0]
    return (r[0] if r.shape[0] == 1 else r.permute(1, 2, 0)).numpy()
def robust_affine(x, y, it=6):
    a, b = 1.0, 0.0
    for _ in range(it):
        r = y - (a * x + b); s = 1.4826 * np.median(np.abs(r - np.median(r))) + 1e-9
        w = 1 / np.maximum(1, np.abs(r) / (2 * s))
        A = np.stack([x, np.ones_like(x)], 1) * np.sqrt(w)[:, None]
        a, b = np.linalg.lstsq(A, y * np.sqrt(w), rcond=None)[0]
    return a, b
def solve(l0, gx, gy, wx, wy, lam, iters=600):
    """min sum wx (l[:,1:]-l[:,:-1]-gx)^2 + wy (...)^2 + lam (l-l0)^2, conjugate gradients"""
    l0, gx, gy, wx, wy = (torch.tensor(a, dtype=torch.float64) for a in (l0, gx, gy, wx, wy))
    def A(l):
        out = lam * l.clone()
        dx = wx * (l[:, 1:] - l[:, :-1]); dy = wy * (l[1:] - l[:-1])
        out[:, 1:] += dx; out[:, :-1] -= dx; out[1:] += dy; out[:-1] -= dy
        return out
    b = lam * l0.clone()
    bx, by = wx * gx, wy * gy
    b[:, 1:] += bx; b[:, :-1] -= bx; b[1:] += by; b[:-1] -= by
    x = l0.clone(); r = b - A(x); p = r.clone(); rs = (r * r).sum()
    for _ in range(iters):
        Ap = A(p); al = rs / (p * Ap).sum(); x += al * p; r -= al * Ap
        rn = (r * r).sum()
        if rn.sqrt() < 1e-7 * b.norm(): break
        p = r + rn / rs * p; rs = rn
    return x.numpy()
report = []
for i in sorted(ranges):
    f = meta["frames"][i]; w, h = f["w"], f["h"]
    z = np.frombuffer((SRC / f"{i}.z").read_bytes(), np.float32).reshape(h, w).astype(np.float64)
    l_guide = np.log(resize(z, GW, GH)) if False else np.log(np.maximum(F.interpolate(torch.tensor(z)[None, None], size=(GH, GW), mode="bilinear", align_corners=False)[0, 0].numpy(), 1e-6))
    zn, zf = ranges[i]
    if MODE == "single":
        dt = nt = None; l_tile = l_guide; a = b = float("nan")
    else:
        photo, dt, nt, st = tiles(SH / f"ret{i}.png")
    if dt is not None:
        g = resize(dt.mean(-1), GW, GH) / 255
        disp = g * (1 / zn - 1 / zf) + 1 / zf  # returned tile read with the guide's range
        # map returned disparity onto guide disparity (tile levels drift)
        gd = 1 / np.exp(l_guide)
        a, b = robust_affine(disp.ravel()[::7], gd.ravel()[::7])
        l_tile = -np.log(np.maximum(a * disp + b, 1e-4))
    if MODE == "single":
        n = resize(np.asarray(Image.open(SINGLE / f"n{i}.png").convert("RGB")).astype(np.float32), GW, GH) / 255
        nx, ny, nz = 1 - 2 * n[..., 0], 2 * n[..., 1] - 1, 2 * n[..., 2] - 1
    else:
        n = resize(nt, GW, GH) / 255
        nx, ny, nz = 2 * n[..., 0] - 1, 2 * n[..., 1] - 1, 2 * n[..., 2] - 1
    nl = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-9; nx, ny, nz = nx / nl, ny / nl, nz / nl
    # intrinsics as sheet.js: k = 2 tan(fov/2) / W per pixel, square pixels
    k = 2 * math.tan(math.radians(f["pose"]["f"]) / 2) / GW
    ys, xs = np.mgrid[0:GH, 0:GW]
    xn, yn_down = (xs + 0.5 - GW / 2) * k, (ys + 0.5 - GH / 2) * k
    den = np.maximum(0.24, nz - nx * xn + ny * yn_down)
    gxp, gyp = nx * k / den, -ny * k / den  # d log z per pixel step right / down
    gx, gy = 0.5 * (gxp[:, 1:] + gxp[:, :-1]), 0.5 * (gyp[1:] + gyp[:-1])
    edges_from = l_tile
    wx = (np.abs(edges_from[:, 1:] - edges_from[:, :-1]) < THR).astype(float)
    wy = (np.abs(edges_from[1:] - edges_from[:-1]) < THR).astype(float)
    SIG = float(__import__("os").environ.get("SIG", "8"))
    def low(a):  # Gaussian low-pass, sigma SIG pixels at the working grid
        r = int(3 * SIG); kk = np.exp(-np.arange(-r, r + 1) ** 2 / (2 * SIG * SIG)); kk /= kk.sum()
        t = torch.tensor(a, dtype=torch.float64)[None, None]
        t = F.conv2d(F.pad(t, (r, r, 0, 0), mode="replicate"), torch.tensor(kk).view(1, 1, 1, -1))
        t = F.conv2d(F.pad(t, (0, 0, r, r), mode="replicate"), torch.tensor(kk).view(1, 1, -1, 1))
        return t[0, 0].numpy()
    if MODE == "tile":
        l = l_tile
    elif MODE == "detail":  # the sheet's fine structure, the multi-view depth's low frequencies
        l = l_tile + low(l_guide - l_tile)
    elif MODE == "poisson-detail":
        lp = solve(l_tile, gx, gy, wx, wy, LAM)
        l = lp + low(l_guide - lp)
    else:
        l0 = l_tile if MODE == "poisson-tile" else l_guide
        l = solve(l0, gx, gy, wx, wy, LAM)
    zf_ = np.exp(resize(l, w, h)).astype(np.float32)
    (OUT / f"{i}.z").write_bytes(zf_.tobytes())
    # diagnostics: how far the result moved from the guide, and how well the normals of the result match the sheet
    dl = np.log(zf_) - np.log(z)
    report.append(f"{i}: affine a={a:.3f} b={b:.3f} | gated edges {100 * (1 - wx.mean()):.1f}% | |Δlog z| median {np.median(np.abs(dl)):.3f} p90 {np.percentile(np.abs(dl), 90):.3f}")
print(MODE, f"LAM={LAM} THR={THR}"); print("\n".join(report))
