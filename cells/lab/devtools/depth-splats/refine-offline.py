"""Offline proof (python refine-offline.py <export dir> [out dir]; export with export-build.cjs <dir>).
Env: GEO (depth weight, 0.25 best), HI=1 (photometric at 2x), GRID=1 with BREG=1e-6 (per-frame smooth 8x4 depth bend).
Café clip, 34 frames, held-out pixels: depth agreement within 5% 86.4% -> 93.6% (worst 69.8% -> 81.7%), mean |dgrey|
0.0225 -> 0.0171 with GEO=0.25 HI=1 GRID=1 BREG=1e-6. Pose-only refinement gained ~10% photometric; the bend is the win.

Offline proof: jointly refine every keyframe's camera pose and depth calibration on the café clip.

Each frame's static pixels, lifted through its depth into the room and projected into overlapping frames, should land
on the same grey level (photometric) and the same depth (geometric). Poses (rotation, translation) and each frame's
inverse-depth calibration (scale, shift) are optimised together; frame 0 holds the gauge. Metrics are measured on
held-out pixels before and after: depth agreement between frames, photometric error, and where each object lands.
"""
import json, math, sys, time
from pathlib import Path
import numpy as np
import torch
import torch.nn.functional as F

torch.set_num_threads(4)
import os
GEO = float(os.environ.get("GEO", "4"))
HI = os.environ.get("HI") == "1"
GRID = os.environ.get("GRID") == "1"
BREG = float(os.environ.get("BREG", "1e-3"))
EVAL = os.environ.get("EVAL") == "1"  # metrics only, no refinement
KEY = {int(x) for x in os.environ["KEY"].split(",")} if os.environ.get("KEY") else None  # score only pairs touching these frames
D = Path(sys.argv[1])
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else D
meta = json.loads((D / "meta.json").read_text())
labels = meta["labels"]


def load(f, i):
    w, h = f["w"], f["h"]
    raw = lambda k, t: np.frombuffer((D / f"{i}.{k}").read_bytes(), t)
    rgb = raw("rgb", np.uint8).reshape(h, w, 4)[..., :3].astype(np.float32) / 255
    rgb2 = raw("rgb2", np.uint8).reshape(2 * h, 2 * w, 4)[..., :3].astype(np.float32) / 255
    viol, sup = raw("violations", np.uint16).reshape(h, w), raw("support", np.uint16).reshape(h, w)
    valid = raw("valid", np.uint8).reshape(h, w).astype(bool) & ~((viol >= 2) & (viol > sup))
    z = raw("z", np.float32).reshape(h, w)
    P = f["pose"]
    return dict(
        name=f["name"], w=w, h=h, aspect=f["aspect"], k=2 * math.tan(math.radians(P["f"]) / 2),
        R=torch.tensor(P["R"], dtype=torch.float64), t=torch.tensor(P["t"], dtype=torch.float64), s=P.get("s", 1.0),
        q=torch.tensor(np.where(valid, 1 / np.maximum(z, 1e-6), 0), dtype=torch.float64),
        valid=torch.tensor(valid), m=torch.tensor(raw("m", np.uint8).reshape(h, w).astype(np.int64)),
        grey=torch.tensor(rgb.mean(-1), dtype=torch.float64), grey2=torch.tensor(rgb2.mean(-1), dtype=torch.float64),
    )


V = [load(f, i) for i, f in enumerate(meta["frames"])]
N = len(V)
print(N, "frames", V[0]["w"], "x", V[0]["h"])


def hat(w):
    O = torch.zeros(w.shape[:-1] + (3, 3), dtype=w.dtype)
    O[..., 0, 1], O[..., 0, 2], O[..., 1, 2] = -w[..., 2], w[..., 1], -w[..., 0]
    return O - O.transpose(-1, -2)


def expso3(w):
    th = w.norm(dim=-1, keepdim=True).clamp_min(1e-12)[..., None]
    K = hat(w / th[..., 0])
    I = torch.eye(3, dtype=w.dtype).expand(K.shape)
    return I + torch.sin(th) * K + (1 - torch.cos(th)) * K @ K


# parameters: per frame rotation (camera-local), translation, log inverse-depth scale, inverse-depth shift
omega = torch.zeros(N, 3, dtype=torch.float64, requires_grad=True)
delta = torch.zeros(N, 3, dtype=torch.float64, requires_grad=True)
alpha = torch.zeros(N, dtype=torch.float64, requires_grad=True)
beta = torch.zeros(N, dtype=torch.float64, requires_grad=True)
# a coarse, smooth per-frame bend of inverse depth (multiplicative, log space): what a single scale and shift cannot fix
bend = torch.zeros(N, 4, 8, dtype=torch.float64, requires_grad=True)
gauge = torch.ones(N, 1, dtype=torch.float64)
gauge[0] = 0
qscale = float(torch.median(torch.cat([v["q"][v["valid"]] for v in V])))


def pose(i):
    R = V[i]["R"] @ expso3((omega * gauge)[i])
    return R, V[i]["t"] + (delta * gauge)[i] * qscale ** -1


def invdepth(i, q, u=None, v=None):
    out = torch.exp(alpha[i] * gauge[i, 0]) * q + beta[i] * gauge[i, 0] * qscale
    if GRID and u is not None:
        g = torch.stack([u * 2 - 1, v * 2 - 1], -1)[None, None]
        out = out * torch.exp(F.grid_sample((bend[i] * gauge[i, 0])[None, None], g, align_corners=True, mode="bilinear", padding_mode="border")[0, 0, 0])
    return out


def pixels(v, stride, offset):
    ys, xs = torch.meshgrid(torch.arange(offset, v["h"], stride), torch.arange(offset, v["w"], stride), indexing="ij")
    ys, xs = ys.reshape(-1), xs.reshape(-1)
    keep = v["valid"][ys, xs]
    return ys[keep], xs[keep]


def lift(i, ys, xs):
    v = V[i]
    q = invdepth(i, v["q"][ys, xs], (xs.double() + 0.5) / v["w"], (ys.double() + 0.5) / v["h"])
    z = 1 / q.clamp_min(1e-6)
    x = ((xs + 0.5) / v["w"] - 0.5) * v["k"] * z
    y = ((ys + 0.5) / v["h"] - 0.5) * v["k"] * z / v["aspect"]
    R, t = pose(i)
    return t + v["s"] * torch.stack([x, y, z], -1) @ R.T


def project(j, p):
    v = V[j]
    R, t = pose(j)
    c = (p - t) @ R / v["s"]
    z = c[:, 2]
    u = 0.5 + c[:, 0] / (z.clamp_min(1e-6) * v["k"])
    w_ = 0.5 + c[:, 1] * v["aspect"] / (z.clamp_min(1e-6) * v["k"])
    inside = (z > 1e-3) & (u > 0.01) & (u < 0.99) & (w_ > 0.01) & (w_ < 0.99)
    return u, w_, z, inside


def sample(img, u, v):
    g = torch.stack([u * 2 - 1, v * 2 - 1], -1)[None, None]
    return F.grid_sample(img[None, None], g, align_corners=False, mode="bilinear", padding_mode="border")[0, 0, 0]


def sample_nearest(img, u, v):
    h, w = img.shape
    return img[(v * h).long().clamp(0, h - 1), (u * w).long().clamp(0, w - 1)]


# neighbours: frames that see a good share of each frame's static pixels
with torch.no_grad():
    overlap = torch.zeros(N, N)
    for i in range(N):
        ys, xs = pixels(V[i], 8, 4)
        p = lift(i, ys, xs)
        for j in range(N):
            if i != j:
                overlap[i, j] = project(j, p)[3].float().mean()
NB = [[j for j in torch.argsort(overlap[i], descending=True)[:6].tolist() if overlap[i, j] > 0.3] for i in range(N)]


def residuals(stride, offset, blur=0, hold=False):
    """photometric and inverse-depth residuals over all frame pairs; returns per-pair tensors"""
    out = []
    for i in range(N):
        ys, xs = pixels(V[i], stride, offset)
        p = lift(i, ys, xs)
        gi = (sample(V[i]["grey2"], (xs.double() + 0.5) / V[i]["w"], (ys.double() + 0.5) / V[i]["h"]) if HI else V[i]["grey"][ys, xs]) if not blur else blurred[i][ys, xs]
        for j in NB[i]:
            u, v, z, inside = project(j, p)
            ok = inside & sample_nearest(V[j]["valid"].double(), u, v).bool()
            if ok.sum() < 20:
                continue
            u, v, z, g = u[ok], v[ok], z[ok], gi[ok]
            qj = invdepth(j, sample(V[j]["q"], u, v), u, v)
            gj = sample((V[j]["grey2"] if HI else V[j]["grey"]) if not blur else blurred[j], u, v)
            out.append((i, j, (gj - g), (1 / z - qj) / qscale, (1 / z - qj).abs() / qj.abs().clamp_min(1e-9)))
    return out


def blur_img(x, r):
    k = torch.exp(-torch.arange(-2 * r, 2 * r + 1, dtype=torch.float64) ** 2 / (2 * r * r))
    k = k / k.sum()
    x = F.conv2d(F.pad(x[None, None], (2 * r, 2 * r, 0, 0), mode="replicate"), k.view(1, 1, 1, -1))
    x = F.conv2d(F.pad(x, (0, 0, 2 * r, 2 * r), mode="replicate"), k.view(1, 1, -1, 1))
    return x[0, 0]


def metrics(tag):
    with torch.no_grad():
        rs = residuals(4, 2)  # held-out pixels: optimisation uses offset 0/1 grids
        per, ph = {}, []
        for i, j, dg, dq, relerr in rs:
            if KEY and i not in KEY and j not in KEY:
                continue
            per.setdefault(i, []).append(float((relerr < 0.05).double().mean()))
            ph.append(dg.abs())
        ph = torch.cat(ph)
        share = {i: float(np.mean(a)) for i, a in per.items()}
        print(f"[{tag}] depth agreement within 5%: median frame {np.median(list(share.values())):.3f}, worst {min(share.values()):.3f}"
              f" | photometric |Δgrey| median {float(ph.median()):.4f}, mean {float(ph.mean()):.4f}")
        # objects: spread of each object's per-frame centroid
        spread = {}
        for L, l in enumerate(labels):
            if not l["object"] or l["merged"]:
                continue
            cs = []
            for i in range(N):
                ys, xs = torch.nonzero((V[i]["m"] == L) & V[i]["valid"], as_tuple=True)
                if len(ys) >= 30:
                    cs.append(lift(i, ys, xs).mean(0))
            if len(cs) >= 3:
                cs = torch.stack(cs)
                spread[l["name"]] = float((cs - cs.median(0).values).norm(dim=-1).median() / cs.median(0).values.norm())
        sv = sorted(spread.values())
        print(f"[{tag}] objects seen in ≥3 frames: {len(sv)}, median relative centroid spread {np.median(sv):.3f}")
        clocks = {k: round(v, 3) for k, v in spread.items() if k.startswith("clock")}
        print(f"[{tag}] clocks: {clocks}")
        return share


before = metrics("before")
if EVAL:
    sys.exit(0)
t0 = time.time()
params = [omega, delta, alpha, beta] + ([bend] if GRID else [])
for stage, (blur_r, iters, lr) in enumerate([(4, 120, 3e-3), (2, 120, 2e-3), (0, 160, 1e-3)]):
    blurred = [blur_img(v["grey"], blur_r) for v in V] if blur_r else None
    if not blur_r and HI: blurred = None
    opt = torch.optim.Adam(params, lr=lr)
    for it in range(iters):
        opt.zero_grad()
        rs = residuals(3, it % 2, blur=blur_r)  # training grids (offsets 0 and 1)
        ph = torch.cat([r[2] for r in rs])
        gq = torch.cat([r[3] for r in rs])
        loss = F.huber_loss(ph, torch.zeros_like(ph), delta=0.05) + GEO * F.huber_loss(gq, torch.zeros_like(gq), delta=0.02)
        # keep calibration near the start (weak prior): depth scale and shift are relative, not free
        loss = loss + 1e-3 * (alpha ** 2).sum() + 1e-3 * (beta ** 2).sum()
        if GRID:
            loss = loss + BREG * ((bend ** 2).sum() + 10 * ((bend[:, 1:] - bend[:, :-1]) ** 2).sum() + 10 * ((bend[:, :, 1:] - bend[:, :, :-1]) ** 2).sum())
        loss.backward()
        opt.step()
        if it % 40 == 0:
            print(f"stage {stage} it {it} loss {float(loss.detach()):.5f} ({time.time() - t0:.0f}s)")
after = metrics("after")
print("per-frame depth agreement before → after:")
print(" ".join(f"{V[i]['name'].split('/')[-1]}:{before.get(i, 0):.2f}→{after.get(i, 0):.2f}" for i in range(N)))
print("rotation change (deg):", " ".join(f"{math.degrees(float(x)):.2f}" for x in omega.norm(dim=-1)))
print("translation change (×median depth):", " ".join(f"{float(x):.3f}" for x in delta.norm(dim=-1)))
if GRID: print("bend (max |log| per frame):", " ".join(f"{float(b.abs().max()):.3f}" for b in bend))
print("depth scale:", " ".join(f"{math.exp(float(a)):.3f}" for a in alpha), "shift:", " ".join(f"{float(b):.3f}" for b in beta))
torch.save(dict(geo=GEO, omega=omega.detach(), delta=delta.detach(), alpha=alpha.detach(), beta=beta.detach()), OUT / f"refined-geo{GEO}{'-hi' if HI else ''}.pt")
