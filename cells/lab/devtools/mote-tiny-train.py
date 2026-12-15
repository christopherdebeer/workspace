"""
Mote: tinyNeDO v2 fine-tuned for the liquid body (client/mote/flow.ts), on the CPU.

tinyNeDO (github.com/wrong-nebula/tinynedo, Apache-2.0; based on NeDO, github.com/zhojyu/nedo) is trained
self-supervised: each training step runs the network one iteration on a batch of scenes and lowers the step's own
incremental potential where that iteration lands. Its tetrahedra were trained at Poisson's ratio 0.30-0.44; the liquid
body is near incompressible (0.49), has a skin pulling it in and its liquid's pressure pushing out, rest shapes the flow
has drawn out into arms and slumps, and fingers and the ground's glue holding it: none of which it has seen.

This adds the liquid body as a pool of scenes beside tinyNeDO's own (kept, so the jelly and the cloth aren't lost), with
the incremental potential exactly as client/mote's solver gives it to the network:
  - inertia (the full velocity) and the water's drag, m drag/dt |x - x0|^2 / 2; gravity lightened (in water) or not
  - stable Neo-Hookean with lambda' = lambda + mu (alpha = 1 + mu/lambda'), as nedo.ts and gpu.ts
  - the floor: nedo's cubic contact (contactK/(3 contactR) pen^3) and smoothed friction (eps 0.005 dt)
  - the skin: springs (skinK) to where it coasts to, y = x + v dt, plus the tension's and the pressure's pull taken
    there (-d/dy [gamma A - p V], p = 2/3 gamma A/V + bulk (V0/V - 1)), as Flow.skin and gpu.ts's skin kernel
  - fingers: a bell of springs about a skin point, drawn off in any direction (out, along, into it); the ooze's glue
The upstream trainer is imported, not copied: its network, energies, export and benchmark are used as they are.

    python3 -I cells/lab/devtools/mote-tiny-train.py MESHES.json START.f32.bin OUT_DIR
      (MESHES.json: node devtools/mote-tiny-meshes.mjs; START: tinyNeDO's published v2 weights, as static/mote/)
    env: TINYNEDO_TRAIN (the upstream train/ folder), STEPS (6000), LR_MAX (3e-4), LR_MIN (1e-5), BLOB (share of
         steps on the liquid body, 0.5), CHECK=1 (only check the weights load back losslessly, and benchmark them)
"""
import json
import math
import os
import random
import sys
import time
from pathlib import Path

UP = Path(os.environ.get("TINYNEDO_TRAIN", "/home/user/wrong-nebula/tinynedo/train"))
sys.path.insert(0, str(UP))
import numpy as np  # noqa: E402
import torch  # noqa: E402
import train_tiny_nedo_v2 as v2  # noqa: E402

DEV = v2.DEVICE
STEPS = int(os.environ.get("STEPS", "6000"))
LR_MAX = float(os.environ.get("LR_MAX", "3e-4"))
LR_MIN = float(os.environ.get("LR_MIN", "1e-5"))
BLOB = float(os.environ.get("BLOB", "0.5"))

# client/mote's constants (nedo.ts PHYS, flow.ts FLOW)
G_WATER = 9.81 * 0.45
DRAG = 0.6
CONTACT_R, CONTACT_K = 0.002, 1000.0
FRICTION, FRICTION_EPS = 0.6, 0.005
GAMMA, SKIN_K, BULK = 35.0, 150.0, 20000.0
LOG_MAX = -5.0  # (gpu.ts clamps tinyNeDO's step size at min(TINY.maxLog, PHYS.maxLogScale))


def load_v2_bin(model: v2.TinyNeDOv2, path: Path):
    """the exported weights back into the network (the inverse of v2.export_webgpu_weights_v2: the two layer norms it
    folds into the next layer are made identities; the layout as tinyNeDO's own v3 trainer reads it)"""
    buf = torch.from_numpy(np.fromfile(path, dtype=np.float32).copy())
    assert buf.numel() == 11272, f"expected 11272 floats, got {buf.numel()}"
    W, H = 32, 64
    enc, blk, dh, sh = model.input_encoder, model.blocks[0], model.direction_head, model.scale_head
    with torch.no_grad():
        enc[0].weight.copy_(buf[0:384].view(12, W)[:9, :].T); enc[0].bias.copy_(buf[384:416])
        enc[2].weight.copy_(buf[416:1440].view(W, W).T); enc[2].bias.copy_(buf[1440:1472])
        blk.norm1.weight.copy_(buf[1472:1504]); blk.norm1.bias.copy_(buf[1504:1536])
        blk.projection.weight.copy_(buf[1536:2560].view(W, W).T); blk.projection.bias.copy_(buf[2560:2592])
        blk.norm2.weight.fill_(1.0); blk.norm2.bias.zero_()
        blk.mlp[0].weight.copy_(buf[2592:4640].view(W, H).T); blk.mlp[0].bias.copy_(buf[4640:4704])
        blk.mlp[2].weight.copy_(buf[4704:6752].view(H, W).T); blk.mlp[2].bias.copy_(buf[6752:6784])
        model.output_norm.weight.fill_(1.0); model.output_norm.bias.zero_()
        dh[0].weight.copy_(buf[6784:7808].view(W, W).T); dh[0].bias.copy_(buf[7808:7840])
        dh[2].weight.copy_(buf[7840:7968].view(W, 4)[:, :3].T); dh[2].bias.copy_(buf[7968:7971])
        sh[0].weight.copy_(buf[7972:8996].view(W, W).T); sh[0].bias.copy_(buf[8996:9028])
        sh[2].weight.copy_(buf[9028:9156].view(W, 4)[:, :3].T); sh[2].bias.copy_(buf[9156:9159])
        blk.c_proj1.weight.copy_(buf[9160:10184].view(W, W).T); blk.c_proj1.bias.copy_(buf[10184:10216])
        blk.c_proj2.weight.copy_(buf[10216:11240].view(W, W).T); blk.c_proj2.bias.copy_(buf[11240:11272])


def surface_area_volume(x, surf):
    a, b, c = x[:, surf[:, 0]], x[:, surf[:, 1]], x[:, surf[:, 2]]
    A = 0.5 * torch.linalg.cross(b - a, c - a, dim=-1).norm(dim=-1).sum(dim=1)
    V = (a * torch.linalg.cross(b, c, dim=-1)).sum(dim=-1).sum(dim=1) / 6.0
    return A, V


class BlobPool(v2.BatchedSimPool):
    """the liquid body: one of client/mote's smooth creature meshes, B scenes of it"""

    def __init__(self, mesh: dict, B: int, device=DEV):
        self.kind, self.use_box, self.B, self.device, self.layer_split = "blob", False, B, device, 0
        self.R = float(mesh["R"])
        self.base_rest = torch.tensor(mesh["rest"], dtype=torch.float32, device=device).view(-1, 3)
        self.base_rest -= self.base_rest.mean(dim=0, keepdim=True)
        self.tets = torch.tensor(mesh["tets"], dtype=torch.long, device=device).view(-1, 4)
        self.surf = torch.tensor(mesh["surf"], dtype=torch.long, device=device).view(-1, 3)
        self.N, self.T = len(self.base_rest), len(self.tets)
        es = set()
        for t in self.tets.tolist():
            for i in range(4):
                for j in range(i + 1, 4):
                    es.add((min(t[i], t[j]), max(t[i], t[j])))
        edges = torch.tensor(sorted(es), dtype=torch.long, device=device)
        self.graph = v2.TwoLevelGraph(edges, self.N, torch.tensor(mesh["cluster"], dtype=torch.long, device=device))
        self.on_skin = torch.zeros(self.N, device=device); self.on_skin[self.surf.reshape(-1)] = 1.0
        z = lambda *s: torch.zeros(s, device=device)  # noqa: E731
        self.dm_inv, self.area_vol, self.mu, self.bulk_lam = z(B, self.T, 3, 3), z(B, self.T), z(B, self.T), z(B, self.T)
        self.x, self.v, self.inertial, self.candidate = z(B, self.N, 3), z(B, self.N, 3), z(B, self.N, 3), z(B, self.N, 3)
        self.cached_grad, self.last_grad, self.last_update = z(B, self.N, 3), z(B, self.N, 3), z(B, self.N, 3)
        self.log_scale = torch.full((B, 1, 3), math.log(v2.CFG.initial_scale), device=device)
        self.pinned = torch.zeros((B, self.N), dtype=torch.bool, device=device)
        self.free_f = torch.ones((B, self.N, 1), device=device)
        self.pin_targets, self.pin_vel, self.mass = z(B, self.N, 3), z(B, self.N, 3), torch.ones((B, self.N), device=device)
        self.dt = torch.full((B, 1), 1.0 / 120.0, device=device)
        self.friction, self.contact_k, self.contact_r = z(B, 1), z(B, 1), z(B, 1)
        self.sphere_c, self.sphere_v, self.sphere_r = z(B, 1, 3), z(B, 1, 3), z(B, 1)
        self.box_active, self.box_c, self.box_v = z(B, 1), z(B, 1, 3), z(B, 1, 3)
        self.box_half = torch.full((B, 1, 3), 0.16, device=device)
        self.box_R = torch.eye(3, device=device).unsqueeze(0).repeat(B, 1, 1)
        # its own: gravity, drag, the skin (tension, pressure's bulk, stiffness, rest volume) and its pull this step
        # (springs to y, k_s y + f), the fingers and glue (k, k t, and the targets' velocity)
        self.g, self.drag = z(B, 1), z(B, 1)
        self.gamma, self.bulk, self.skin_k, self.V0 = z(B), z(B), z(B), z(B)
        self.skin_y, self.skin_f = z(B, self.N, 3), z(B, self.N, 3)
        self.hold_k, self.hold_t, self.hold_v = z(B, self.N), z(B, self.N, 3), z(B, self.N, 3)
        self.gravity = 0.0  # (unused: self.g)
        self.iter_idx, self.iter_budget, self.step_idx, self.horizon = [0] * B, [8] * B, [0] * B, [1] * B
        self.reset_slots(list(range(B)), max_horizon=1)

    def reset_slots(self, slots, max_horizon, forced_dt=None):
        if not slots:
            return
        dev, T = self.device, self.tets
        for b in slots:
            self.dt[b, 0] = forced_dt if forced_dt is not None else random.choice([1 / 120] * 4 + [1 / 60, 1 / 240])
            self.iter_budget[b] = random.choice([5, 8, 8, 8, 12])
            self.horizon[b] = random.choice([h for h in v2.CFG.horizons if h <= max_horizon])
            self.iter_idx[b] = self.step_idx[b] = 0
            self.last_grad[b].zero_(); self.last_update[b].zero_()
            self.log_scale[b].fill_(math.log(v2.CFG.initial_scale))
            s = random.uniform(0.8, 1.25)
            ang = random.uniform(0, 2 * math.pi)
            c, si = math.cos(ang), math.sin(ang)
            Ry = torch.tensor([[c, 0, si], [0, 1, 0], [-si, 0, c]], device=dev)
            rest = (self.base_rest * s) @ Ry.T
            r = random.uniform(0.002, 0.006)
            rest[:, 1] += -rest[:, 1].min() + random.choice([0.0, 0.0, random.uniform(0.0, 0.03)]) + 0.5 * r
            ds = torch.stack([rest[T[:, 1]] - rest[T[:, 0]], rest[T[:, 2]] - rest[T[:, 0]], rest[T[:, 3]] - rest[T[:, 0]]], dim=-1)
            vol = (torch.linalg.det(ds) / 6.0).clamp_min(1e-12)
            B_ = torch.linalg.inv(ds)
            # the flow's work: rest shapes drawn out into an arm, slumped, jittered (isochoric: B <- B M)
            R = self.R * s
            cen = rest.mean(dim=0)
            tc = rest[T].mean(dim=1) - cen
            if random.random() < 0.7:
                a = random.uniform(0, 2 * math.pi)
                d = torch.tensor([math.cos(a), random.uniform(-0.2, 0.2), math.sin(a)], device=dev); d = d / d.norm()
                along = (tc @ d) / R
                lat = (tc - along.unsqueeze(-1) * R * d).norm(dim=-1) / R
                w = ((along - random.uniform(-0.3, 0.5)) / 0.6).clamp(0, 1) * torch.exp(-(lat / random.uniform(0.3, 0.8)) ** 2)
                k = random.uniform(0.0, 1.3) * w
                dd = torch.outer(d, d)
                M = torch.exp(-k / 2).view(-1, 1, 1) * torch.eye(3, device=dev) + (torch.exp(k) - torch.exp(-k / 2)).view(-1, 1, 1) * dd
                B_ = B_ @ M
            if random.random() < 0.5:
                k = random.uniform(0.0, 0.6)
                B_ = B_ @ torch.diag(torch.tensor([math.exp(k / 2), math.exp(-k), math.exp(k / 2)], device=dev))
            if random.random() < 0.3:
                n = torch.randn(self.T, 3, 3, device=dev) * 0.04
                n = 0.5 * (n + n.transpose(1, 2))
                n = n - torch.diagonal(n, dim1=1, dim2=2).mean(-1).view(-1, 1, 1) * torch.eye(3, device=dev)
                B_ = B_ @ torch.matrix_exp(n)
            self.dm_inv[b], self.area_vol[b] = B_, vol
            m = torch.zeros(self.N, device=dev); m.scatter_add_(0, T.reshape(-1), (vol / 4).repeat_interleave(4))
            self.mass[b] = (m * 1000.0).clamp_min(1e-9)
            E = 10.0 ** random.uniform(3.2, 3.9)
            nu = random.choice([random.uniform(0.40, 0.46), random.uniform(0.46, 0.495), random.uniform(0.48, 0.495)])
            mu = E / (2 * (1 + nu))
            self.mu[b] = mu
            self.bulk_lam[b] = E * nu / ((1 + nu) * (1 - 2 * nu)) + mu  # (nedo.ts's lambda + mu)
            self.g[b, 0] = G_WATER if random.random() < 0.75 else 9.81
            self.drag[b, 0] = DRAG if random.random() < 0.85 else 0.0
            self.friction[b, 0] = random.uniform(0.3, 0.9)
            self.contact_r[b, 0] = r
            self.contact_k[b, 0] = random.uniform(500.0, 3000.0) / (3 * r)
            on = random.random() < 0.9
            self.gamma[b] = random.uniform(10.0, 60.0) if on else 0.0
            self.bulk[b] = random.uniform(5e3, 4e4) if on else 0.0
            self.skin_k[b] = random.uniform(80.0, 300.0) if on else 0.0
            self.V0[b] = vol.sum()
            # fingers: a bell of springs about a skin point, drawn off any way; and the glue under it
            self.hold_k[b].zero_(); self.hold_t[b].zero_(); self.hold_v[b].zero_()
            if random.random() < 0.55:
                sp = self.surf.reshape(-1).unique()
                tip = sp[random.randrange(len(sp))]
                dist = (rest - rest[tip]).norm(dim=-1) / (random.uniform(0.2, 0.6) * R)
                wts = torch.exp(-dist ** 2) * (dist < 2.5)
                kt = random.choice([random.uniform(100, 600), random.uniform(600, 4000)])
                k = kt * wts / wts.sum()
                dirn = torch.randn(3, device=dev); dirn = dirn / dirn.norm()
                off = dirn * random.uniform(0.0, 2.0) * R
                self.hold_k[b] = k
                self.hold_t[b] = rest + off
                self.hold_v[b] = dirn * random.choice([0.0, random.uniform(0.0, 0.4)])
            if random.random() < 0.35:
                low = rest[:, 1] < rest[:, 1].min() + 0.004
                self.hold_k[b] = torch.where(low, self.hold_k[b] + 400.0, self.hold_k[b])
                self.hold_t[b] = torch.where(low.unsqueeze(-1), rest, self.hold_t[b])
            self.x[b] = rest
            self.v[b] = torch.randn_like(rest) * random.uniform(0.0, 0.05) + torch.tensor([random.uniform(-0.3, 0.3), random.uniform(-0.3, 0.1), random.uniform(-0.3, 0.3)], device=dev)
        self.prepare_slots(slots)

    def prepare_slots(self, slots):
        if not slots:
            return
        for b in slots:
            self.iter_idx[b] = 0
        idx = torch.tensor(slots, dtype=torch.long, device=self.device)
        dt = self.dt[idx].unsqueeze(-1)
        inert = self.x[idx] + dt * self.v[idx]
        self.inertial[idx] = inert
        self.hold_t[idx] = self.hold_t[idx] + dt * self.hold_v[idx]
        # the skin's pull, taken where it coasts to and held there (flow.ts Flow.skin)
        with torch.enable_grad():
            y = inert.detach().requires_grad_(True)
            A, V = surface_area_volume(y, self.surf)
            gam, blk = self.gamma[idx], self.bulk[idx]
            p = ((2.0 / 3.0) * gam * A / V.clamp_min(1e-12) + blk * (self.V0[idx] / V.clamp_min(1e-12) - 1.0)).detach()
            (gy,) = torch.autograd.grad((gam * A - p * V).sum(), y)
        self.skin_y[idx] = inert.detach()
        self.skin_f[idx] = -gy.detach() * self.on_skin.view(1, -1, 1)
        pred = inert.clone()
        pred[:, :, 1] -= self.g[idx] * dt.squeeze(-1).square()
        full = self.candidate.clone(); full[idx] = pred
        self.candidate[idx] = self.dat_and_sdf_project(self.x, full)[idx].detach()
        self.cached_grad = self.compute_grads(self.candidate)

    def energies(self, x):
        dt = self.dt
        e_in = (0.5 * self.mass / dt.square() * ((x - self.inertial) ** 2).sum(-1)).sum(1)
        e_dr = (0.5 * self.mass * self.drag / dt * ((x - self.x) ** 2).sum(-1)).sum(1)
        e_gr = (self.g * self.mass * x[:, :, 1]).sum(1)
        e_el = v2.batched_tet_elastic(x, self.tets, self.dm_inv, self.area_vol, self.mu, self.bulk_lam)
        e_fl, load = v2.batched_contact_potential(x[:, :, 1], self.contact_r, self.contact_k)
        n = torch.tensor([0.0, 1.0, 0.0], device=x.device).view(1, 1, 3).expand_as(x)
        ef = v2.batched_friction(x - self.x, n, self.friction * load, (FRICTION_EPS * dt).clamp_min(1e-7))
        ks = (self.skin_k.view(-1, 1) * self.on_skin.view(1, -1))
        e_sk = (0.5 * ks * ((x - self.skin_y) ** 2).sum(-1) - (self.skin_f * x).sum(-1)).sum(1)
        e_h = (0.5 * self.hold_k * ((x - self.hold_t) ** 2).sum(-1)).sum(1)
        return e_in + e_dr + e_gr + e_el + (e_fl + ef).sum(1) + e_sk + e_h


@torch.no_grad()
def bench_blob(model, meshes, its=(5, 8, 20), trials=3):
    """the residual left after k iterations, against the first, on the liquid body (median over scenes)"""
    model.eval()
    out = {}
    for mi, mesh in enumerate(meshes):
        rs = {k: [] for k in its}
        for tr in range(trials):
            random.seed(1000 + 17 * mi + tr); torch.manual_seed(1000 + 17 * mi + tr)
            pool = BlobPool(mesh, 4)
            pool.reset_slots(list(range(4)), max_horizon=1, forced_dt=1 / 120)
            g0 = pool.cached_grad.norm(dim=(1, 2)).clamp_min(1e-12)
            for k in range(1, max(its) + 1):
                upd, rg, nls, _ = model(pool.cached_grad, pool.last_grad, pool.last_update, pool.log_scale, pool.free_f, pool.graph)
                capped = nls.clamp(max=LOG_MAX)
                upd, nls = upd * (capped - nls).exp(), capped
                xn = pool.dat_and_sdf_project(pool.candidate, pool.candidate + upd)
                pool.last_update, pool.last_grad, pool.log_scale, pool.candidate = xn - pool.candidate, rg, nls, xn
                pool.cached_grad = pool.compute_grads(pool.candidate)
                if k in its:
                    rs[k] += (pool.cached_grad.norm(dim=(1, 2)) / g0).tolist()
        out[f"mesh{mi}(N={len(mesh['rest']) // 3})"] = {f"iter_{k}": round(float(np.median(v)), 4) for k, v in rs.items()}
    model.train()
    return out


def main():
    meshes = json.loads(Path(sys.argv[1]).read_text())
    start, out = Path(sys.argv[2]), Path(sys.argv[3])
    out.mkdir(parents=True, exist_ok=True)
    torch.manual_seed(7); random.seed(7); np.random.seed(7)
    torch.set_num_threads(max(1, os.cpu_count() or 1))
    model = v2.TinyNeDOv2(32, 2, 1, v2.CFG.initial_scale).to(DEV)
    load_v2_bin(model, start)
    # (lossless? export it straight back and compare)
    v2.export_webgpu_weights_v2(model, out / "check")
    back = np.fromfile(out / "check" / "tiny_nedo_v2_w32.f32.bin", dtype=np.float32)
    orig = np.fromfile(start, dtype=np.float32)
    print(f"load back: max |exported - original| = {np.abs(back - orig).max():.3e}", flush=True)
    start_blob = bench_blob(model, meshes)
    print("published weights, liquid body:", json.dumps(start_blob), flush=True)
    if os.environ.get("CHECK"):
        print("published weights, tinyNeDO's own benchmark:", flush=True)
        v2.benchmark_model_v2(model)
        return

    pools = [
        v2.BatchedSimPool("cloth", 12, 24, 24, 1, use_box=False, device=DEV),
        v2.BatchedSimPool("cloth", 12, 14, 14, 2, use_box=False, device=DEV),
        v2.BatchedSimPool("tet", 12, 6, 6, 6, use_box=False, device=DEV),
        v2.BatchedSimPool("cloth", 10, 18, 18, 1, use_box=True, device=DEV),
    ] + [BlobPool(m, 8) for m in meshes]
    up_w = [0.35, 0.25, 0.20, 0.20]
    weights = [w * (1 - BLOB) for w in up_w] + [BLOB / len(meshes)] * len(meshes)
    opt = torch.optim.AdamW(model.parameters(), lr=LR_MAX, weight_decay=1e-5)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=STEPS, eta_min=LR_MIN)
    t0, skipped, losses = time.time(), 0, {}
    max_h = v2.CFG.horizons[-1]
    for step in range(1, STEPS + 1):
        pool = random.choices(pools, weights=weights, k=1)[0]
        update, raw_grad, new_ls, g_rms = model(pool.cached_grad, pool.last_grad, pool.last_update, pool.log_scale, pool.free_f, pool.graph)
        if isinstance(pool, BlobPool):
            # (as the page runs it: its step size held under e^LOG_MAX)
            capped = new_ls.clamp(max=LOG_MAX)
            update = update * (capped - new_ls).exp()
            new_ls = capped
        x_raw = pool.candidate + update
        e = pool.energies(x_raw)
        n_free = pool.free_f.sum(dim=(1, 2)).clamp_min(1.0)
        denom = (n_free * g_rms.squeeze(-1).squeeze(-1) * new_ls.exp().mean(dim=-1).squeeze(-1).detach()).clamp_min(1e-12).detach()
        ne = e / denom
        ok = torch.isfinite(ne) & (ne.abs() < 1e7)
        opt.zero_grad(set_to_none=True)
        if ok.any():
            loss = ne[ok].mean()
            loss.backward()
            gn = torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            if torch.isfinite(gn):
                opt.step()
            else:
                skipped += 1
            losses.setdefault(pool.kind, []).append(loss.item())
        else:
            skipped += 1
        sched.step()
        with torch.no_grad():
            xa = pool.dat_and_sdf_project(pool.candidate, x_raw.detach())
            pool.last_update, pool.last_grad, pool.log_scale = (xa - pool.candidate).detach(), raw_grad.detach(), new_ls.detach()
            pool.candidate = xa
            commit, reset = [], []
            for b in range(pool.B):
                pool.iter_idx[b] += 1
                if pool.iter_idx[b] >= pool.iter_budget[b]:
                    pool.step_idx[b] += 1
                    (reset if pool.step_idx[b] >= pool.horizon[b] else commit).append(b)
            if (not ok.all()) or step % 25 == 0:
                bad = (~torch.isfinite(pool.candidate).all(dim=(1, 2))) | (~ok) | (pool.candidate.abs().amax(dim=(1, 2)) > 50.0)
                for b in bad.nonzero(as_tuple=False).flatten().tolist():
                    if b not in reset:
                        reset.append(b)
                    if b in commit:
                        commit.remove(b)
            if commit:
                ci = torch.tensor(commit, dtype=torch.long, device=DEV)
                pool.v[ci] = (pool.candidate[ci] - pool.x[ci]) / pool.dt[ci].unsqueeze(-1)
                pool.x[ci] = pool.candidate[ci].clone()
                pool.prepare_slots(commit)
            if reset:
                pool.reset_slots(reset, max_horizon=max_h)
            if not commit and not reset:
                pool.cached_grad = pool.compute_grads(pool.candidate)
        if step % 250 == 0 or step == 1:
            el = time.time() - t0
            summ = " ".join(f"{k} {np.mean(v[-100:]):.3g}" for k, v in losses.items())
            print(f"step {step:6d}/{STEPS} | {step / max(el, 1e-6):5.1f} step/s | skip {skipped} | lr {sched.get_last_lr()[0]:.2e} | loss {summ} | {el / 60:.1f} min", flush=True)
        if step % 2000 == 0:
            torch.save({"step": step, "state_dict": model.state_dict()}, out / f"step{step}.pt")
            v2.export_webgpu_weights_v2(model, out)
    torch.save({"step": STEPS, "state_dict": model.state_dict()}, out / "final.pt")
    v2.export_webgpu_weights_v2(model, out)
    v2.verify_wgsl_parity_v2(model, out)
    print("fine-tuned, liquid body:", json.dumps(bench_blob(model, meshes)), flush=True)
    print("published,  liquid body:", json.dumps(start_blob), flush=True)
    print("fine-tuned, tinyNeDO's own benchmark:", flush=True)
    (out / "benchmark_v2_report.json").write_text(json.dumps(v2.benchmark_model_v2(model), indent=2))
    print(f"done in {(time.time() - t0) / 60:.1f} min: {out}", flush=True)


if __name__ == "__main__":
    main()
