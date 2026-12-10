"""Photometric error at depth edges of the keyframes: same pixel set for every export (edges of either depth)."""
import sys, os, torch, numpy as np
from pathlib import Path
R = (Path(__file__).parent / "refine-offline.py").read_text().split("before = metrics")[0]
def load(d):
    sys.argv = ["refine-offline.py", d, "."]; ns = {}; exec(compile(R, "r", "exec"), ns); return ns
dirs = sys.argv[1:]
nss = [load(d) for d in dirs]
KEY = [0, 3, 10, 15, 22, 33]
def edges(q):
    e = torch.zeros_like(q, dtype=torch.bool)
    for dy, dx in [(0, 2), (2, 0), (0, -2), (-2, 0)]:
        e |= (torch.roll(q, (dy, dx), (0, 1)) / q.clamp_min(1e-9) - 1).abs() > 0.06
    return e
res = {d: {"edge": [], "interior": []} for d in dirs}
with torch.no_grad():
    for i in KEY:
        band = edges(nss[0]["V"][i]["q"])
        for ns in nss[1:]: band |= edges(ns["V"][i]["q"])
        for d, ns in zip(dirs, nss):
            V, NB = ns["V"], nss[0]["NB"]
            ys, xs = ns["pixels"](V[i], 2, 1)
            p = ns["lift"](i, ys, xs)
            gi = ns["sample"](V[i]["grey2"], (xs.double() + .5) / V[i]["w"], (ys.double() + .5) / V[i]["h"])
            for j in NB[i]:
                u, w, z, inside = ns["project"](j, p)
                ok = inside & ns["sample_nearest"](V[j]["valid"].double(), u, w).bool()
                dg = (ns["sample"](V[j]["grey2"], u, w) - gi).abs()
                # count every source pixel: one that leaves the frame or lands on an invalid pixel scores the worst (0.25)
                dg = torch.where(ok, dg, torch.full_like(dg, 0.25))
                b = band[ys, xs]
                res[d]["edge"].append(dg[b]); res[d]["interior"].append(dg[~b])
for d in dirs:
    e, n = torch.cat(res[d]["edge"]), torch.cat(res[d]["interior"])
    print(f"{d:22s} edge px {len(e):6d} |Δgrey| mean {float(e.mean()):.4f} median {float(e.median()):.4f} | interior mean {float(n.mean()):.4f} median {float(n.median()):.4f}")
