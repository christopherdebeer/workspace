"""Where do frames disagree? Classify held-out static pixels whose depth disagrees (>5%) with an overlapping frame."""
import sys, re, torch, numpy as np
from pathlib import Path
sys.argv = ["refine-offline.py", sys.argv[1], "."]
src = (Path(__file__).parent / "refine-offline.py").read_text().split("before = metrics")[0]
ns = {}
exec(compile(src, "refine-offline.py", "exec"), ns)
V, N, NB, labels = ns["V"], ns["N"], ns["NB"], ns["labels"]
pixels, lift, project, sample, sample_nearest, invdepth = (ns[k] for k in ["pixels", "lift", "project", "sample", "sample_nearest", "invdepth"])
STRUCT = re.compile(r"^(wall|floor|ceiling)", re.I)
GLASS = re.compile(r"^(windowpane|window|glass|mirror|door)", re.I)
cats = {}
def add(k, bad):
    a = cats.setdefault(k, [0, 0]); a[0] += int(bad.sum()); a[1] += int(bad.numel())
with torch.no_grad():
    for i in range(N):
        if ns["KEY"] and i not in ns["KEY"]: continue  # KEY=0,3,...: only these frames as sources
        v = V[i]
        q = v["q"]
        # depth edge: >6% inverse-depth jump to a neighbour within 2 px
        e = torch.zeros_like(q, dtype=torch.bool)
        for dy, dx in [(0, 2), (2, 0), (0, -2), (-2, 0)]:
            s = torch.roll(q, (dy, dx), (0, 1))
            e |= (s / q.clamp_min(1e-9) - 1).abs() > 0.06
        ys, xs = pixels(v, 4, 2)
        p = lift(i, ys, xs)
        for j in NB[i]:
            u, w, z, inside = project(j, p)
            ok = inside & sample_nearest(V[j]["valid"].double(), u, w).bool()
            if ok.sum() < 20: continue
            qj = sample(V[j]["q"], u[ok], w[ok])
            bad = ((1 / z[ok] - qj).abs() / qj) > 0.05
            nearer = (1 / z[ok]) < qj  # this frame's point lies behind j's surface (j sees something in front)
            yy, xx = ys[ok], xs[ok]
            names = [labels[int(l)]["name"] for l in v["m"][yy, xx]]
            edge = e[yy, xx]
            kind = np.array(["glass" if GLASS.match(n) else "structure" if STRUCT.match(n) else "object" if labels[int(l)]["object"] else "other" for n, l in zip(names, v["m"][yy, xx])])
            for k in ["structure", "object", "glass", "other"]:
                sel = torch.tensor(kind == k)
                add(k + " edge", bad[sel & edge]); add(k + " interior", bad[sel & ~edge])
            add("ALL", bad); add("ALL: hidden in j (point behind its surface)", bad & nearer); add("ALL: contradicts j (point in front of its surface)", bad & ~nearer)
for k, (b, n) in sorted(cats.items()):
    print(f"{k:48s} {n:8d} px  disagree {b / max(n, 1):.3f}  share of all disagreements {b / max(cats['ALL'][0], 1):.3f}")
