"""The feasibility ladder, worked out instead of trained (29 December 2026; asked for by Astra's review). How often could anyone know the whole hand from the readings, if everything else were known?

  python3 devtools/simcap-ladder.py still OUT.json [TESTS=300] [NOISE=.3]        one still reading; one to five free fingers; one, two and three sensors
  python3 devtools/simcap-ladder.py moving OUT.json [SESSIONS=24] [NOISE=.5] [SECONDS=30] [KEPT=1500] [START=open|any] (env RUNGS=3,4,5 SEED=3)      the same, while the fingers move, each in its own time
  python3 devtools/simcap-ladder.py natural OUT.json [NOISE=.3] [LIBRARY=300000] [PEOPLE.f32]      one still reading of whole hands, all nineteen joints: hands of every kind, and hands as people move them (simcap_life.py; and recorded ones, if given, as questions only)
  python3 devtools/simcap-ladder.py learn OUT.json [STEPS=3000] [NOISE=.3]      a small network on each rung's still readings (RUNGS=4,5 SENSORS=1,2): does training reach what the readings allow?

The easiest world there is: one wearing, known exactly; no earth, metal, wrist, rings slipping or puck moving; each finger bends one way, from straight to curled, every bend equally likely and none tied to
another; the fingers that are not free are known. NOISE is in uT, .3 being a quarter second's average. No network: many hands are simulated, the few hundred nearest to a reading are moved until they read
exactly as it does, and the answer given is the one with most of them within .2 on every finger. So this is what the readings allow, not what a model manages.
moving: KEPT possible hands are followed at once, each saying of every finger whether it rests or moves, and corrected by every reading (a Kalman filter for each, thinned out and refilled by how well they foresee
the next reading). It is told how fingers move here: they rest and move in turn, independently. It is one way of using movement, so a better one could do better; it cannot promise the most there is.
"""
import json, os, sys
import numpy as np, torch
HERE = os.path.dirname(os.path.abspath(__file__)); sys.dont_write_bytecode = True; sys.path.insert(0, HERE); import simcap_live as L, simcap_signal as S
SITES = {1: 'the puck', 2: 'and a chip on the little-finger side', 3: 'and a chip near the wrist'}; LEVELS = 401; ORDER = ((1,), (1, 2), (1, 2, 4), (1, 2, 3, 4), (0, 1, 2, 3, 4))    # which fingers are free: index, middle, little, ring, thumb

def hand(b):
    """joint degrees [N,19] of bends [N,5]: thumb root and tip together, each finger's three joints together"""
    P = torch.zeros(len(b), 19); P[:, 0], P[:, 1], P[:, 2] = 12 + 45 * b[:, 0], 17, 5 + 58 * b[:, 0]
    for k in range(4): o = 3 + 4 * k; P[:, o], P[:, o + 1], P[:, o + 2] = 4 + 66 * b[:, k + 1], 5 + 76 * b[:, k + 1], .64 * (5 + 76 * b[:, k + 1])
    return P

def tables():
    """what each finger adds to each sensor as it bends: [3 sensors,5 fingers,LEVELS,3] and the rest hand's reading [3,3]; and how far from adding up the simulator is, uT"""
    g = torch.Generator().manual_seed(1); w = L.wearings(1, g, ranges={k: 0 for k in ('turn', 'tilt', 'slide', 'creep', 'fingers', 'wide', 'thick', 'digit', 'bone', 'fan', 'place_mm', 'place_turn', 'place_tilt')} | dict(palm=(1, 1), radius=(9, 0))); w = L.finish(w) if 'len' not in w else w
    at = [w['centre'][0], torch.tensor([.020, .040, float(w['centre'][0, 2])]), torch.tensor([0., .017, float(w['centre'][0, 2])])]
    def read(b): R = L.rings(hand(b)[None], w, w['slide'][:, None].expand(1, len(b), 5))[2]; return torch.stack([L.field(R, a.expand(1, len(b), 3))[0] for a in at])
    x = torch.linspace(0, 1, LEVELS); rest = torch.full((1, 5), .5); mid = read(rest)[:, 0]; tab = []
    for f in range(5): b = rest.expand(LEVELS, 5).clone(); b[:, f] = x; tab.append(read(b) - mid[:, None])
    tab = torch.stack(tab, 1); b = torch.rand(2000, 5, generator=g); off = (read(b) - added(tab, mid, b, 3)).abs(); return tab, mid, [round(float(off.median()), 2), round(float(off.quantile(.99)), 1)]

def added(tab, mid, b, sensors, slope=False):
    """the readings of hands b [N,5], [sensors,N,3]; with slope, how they change with each bend [N,3*sensors,5]"""
    p = b.clamp(0, 1) * (LEVELS - 1); i = p.floor().long().clamp(max=LEVELS - 2); f = (p - i)[..., None]; lo = torch.stack([tab[:sensors, k, i[:, k]] for k in range(5)], 2); hi = torch.stack([tab[:sensors, k, i[:, k] + 1] for k in range(5)], 2)
    r = (lo + (hi - lo) * f[None]).sum(2) + mid[:sensors, None]; return (r, ((hi - lo) * (LEVELS - 1)).permute(1, 0, 3, 2).flatten(1, 2)) if slope else r

def best(b, truth, w=None):
    """the hand with most of the possible ones b [M,5] within .2 on every finger: how sure it is, and which fingers it has right"""
    c = b[torch.linspace(0, len(b) - 1, min(len(b), 300)).long()]; near = ((c[:, None] - b[None]).abs() < .2).all(-1).float(); near = near.mean(1) if w is None else (near * w).sum(1) / w.sum(); k = int(near.argmax()); return float(near[k]), ((c[k] - truth).abs() < .2)

def still(tests=300, noise=.3, library=400000, keep=400):
    tab, mid, off = tables(); g = torch.Generator().manual_seed(2); out = dict(adds_up_to_uT=off, noise=noise, rungs=[])
    for free in ORDER:
        on = torch.zeros(5); on[list(free)] = 1; draw = lambda n: torch.where(on > 0, torch.rand(n, 5, generator=g), torch.full((n, 5), .5)); lib, test = draw(library), draw(tests); row = dict(free=len(free))
        for m in (1, 2, 3):
            R = added(tab, mid, lib, m).permute(1, 0, 2).flatten(1); scale = R.std(0); z = added(tab, mid, test, m).permute(1, 0, 2).flatten(1); z = z + noise * torch.randn(z.shape, generator=g); right, sure, each = 0, 0, torch.zeros(5)
            for j in range(tests):
                b = lib[((R - z[j]) / scale).pow(2).sum(1).topk(keep, largest=False).indices].clone(); aim = z[j] + noise * torch.randn(keep, 3 * m, generator=g)      # each hand to its own noisy version of the reading, so that they spread as far as the noise allows
                for _ in range(12):
                    r, J = added(tab, mid, b, m, True); J = J * on; A = J.transpose(1, 2) @ J; A = A + 1e-3 * noise ** 2 * torch.eye(5) + 1e-7 * A.diagonal(dim1=1, dim2=2).amax(1)[:, None, None] * torch.eye(5); d = torch.linalg.solve(A.double(), (J.transpose(1, 2) @ (aim - r.permute(1, 0, 2).flatten(1))[..., None]).double())[..., 0].float(); b = (b + d.clamp(-.1, .1) * on).clamp(0, 1)
                miss = (added(tab, mid, b, m).permute(1, 0, 2).flatten(1) - z[j]).abs().amax(1); ok = miss < 5 * noise; b = b[ok] if ok.any() else b[miss.argmin()][None]; s, hit = best(b, test[j]); right += bool(hit.all()); sure += s; each += hit
            row[f'sensors_{m}'] = dict(whole_hand=round(100 * right / tests, 1), it_expects=round(100 * sure / tests, 1), each=[round(100 * float(e) / tests) for e in each])
        print(row, flush=True); out['rungs'].append(row)
    return out

def moves(n, T, free, g):
    """bends [n,T,5]: each free finger goes from any bend to any other in .25 to 1 s and rests .3 to 2.5 s, in its own time; and the first is an open hand's"""
    b = torch.full((n, T, 5), .5); t = torch.arange(T) / L.HZ
    for s in range(n):
        for f in free:
            now, at, x = 0., .3 + 2.2 * float(torch.rand(1, generator=g)), 0.; b[s, :, f] = 0.
            while at < T / L.HZ: long, to = .25 * 4 ** float(torch.rand(1, generator=g)), float(torch.rand(1, generator=g)); u = L.ease(((t - at) / long).clamp(0, 1)); on = t >= at; b[s, on, f] = (x + (to - x) * u)[on]; x = to; at += long + .3 * (2.5 / .3) ** float(torch.rand(1, generator=g))
    return b

def solve3(V):
    """inverse and log determinant of many 3 x 3 matrices, by cross products: many times faster than one at a time"""
    a, b, c = V[:, 0], V[:, 1], V[:, 2]; I = torch.stack([torch.linalg.cross(b, c), torch.linalg.cross(c, a), torch.linalg.cross(a, b)], 2); d = (a * I[:, :, 0]).sum(1); return I / d[:, None, None], d.log()

def moving(sessions=24, noise=.5, seconds=30, kept=1500, start='open', rungs=tuple(map(int, os.environ.get('RUNGS', '3,4,5').split(','))), sensors=(1,)):
    tab, mid, _ = tables(); T = int(seconds * L.HZ); dt = 1 / L.HZ; out = dict(noise=noise, seconds=seconds, kept=kept, start=start, rungs=[]); eye = torch.eye(10).double()
    for free in ORDER:
        if len(free) not in rungs: continue
        g = torch.Generator().manual_seed(int(os.environ.get('SEED', 3))); on = torch.zeros(5, dtype=torch.bool); on[list(free)] = True; truth = moves(sessions, T, free, g); row = dict(free=len(free))
        for m in sensors:
            z = added(tab, mid, truth.flatten(0, 1), m).permute(1, 0, 2).flatten(1).view(sessions, T, 3 * m); z = z + noise * torch.randn(z.shape, generator=g); right = torch.zeros(T // 25, 6); n = 0; N = sessions * kept
            x = torch.zeros(N, 10).double(); x[:, :5] = truth[:, 0].repeat_interleave(kept, 0); C = torch.zeros(N, 10, 10).double(); C[:, range(5), range(5)] = 1e-6; go = torch.zeros(N, 5, dtype=torch.bool)
            if start == 'any': x[:, :5] = torch.where(on, torch.rand(N, 5, generator=g).double(), x[:, :5]); C[:, range(5), range(5)] = on.double() * .01 + 1e-6
            lw = torch.zeros(sessions, kept).double()
            for k in range(T):
                if k:                                                                          # a resting finger sets off now and then; a moving one arrives
                    u = torch.rand(N, 5, generator=g); new = torch.where(go, u > dt / .55, u < dt / 1.1) & on; begun, ended = new & ~go, go & ~new; go = new; f = go.double(); C[:, range(5, 10), range(5, 10)] += begun * 1.; x[:, 5:] *= f
                    A = eye.repeat(N, 1, 1); A[:, range(5), range(5, 10)] = dt * f; A[:, range(5, 10), range(5, 10)] = .97 * f; x = (A @ x[..., None])[..., 0]; C = A @ C @ A.transpose(1, 2); C[:, range(5, 10), range(5, 10)] += f * .09; C[:, range(5), range(5)] += f * 1e-5
                y = z[:, k].repeat_interleave(kept, 0); x0 = x
                for _ in range(2):                                                              # corrected twice: the second time where the first ended
                    r, J = added(tab, mid, x[:, :5].float(), m, True); J = J.double(); H = torch.cat([J * on, torch.zeros_like(J)], 2); r = y - r.permute(1, 0, 2).flatten(1) - (H @ (x0 - x)[..., None])[..., 0]; V = H @ C @ H.transpose(1, 2) + (3 * noise) ** 2 * eye[:3, :3]; Vi, ld = solve3(V); G = C @ H.transpose(1, 2) @ Vi; x = x0 + (G @ r[..., None])[..., 0]; x[:, :5] = x[:, :5].clamp(-.02, 1.02)
                F = eye - G @ H; C = F @ C @ F.transpose(1, 2) + (3 * noise) ** 2 * G @ G.transpose(1, 2); e = (r * (Vi @ r[..., None])[..., 0]).sum(1); lw = lw + (-.5 * e - .5 * ld).view(sessions, kept); lw = lw - lw.logsumexp(1, keepdim=True); w = lw.exp()
                if (k + 1) % 25 == 0:
                    b = x[:, :5].view(sessions, kept, 5); C_ = C.view(sessions, kept, 10, 10)
                    for s in range(sessions):
                        i = torch.multinomial(w[s], 400, replacement=True, generator=g); q = b[s, i] + C_[s, i][:, range(5), range(5)].clamp(min=0).sqrt() * torch.randn(400, 5, generator=g); _, hit = best(q.clamp(0, 1).float(), truth[s, k]); right[k // 25] += torch.cat([hit.all()[None], hit]).float()
                thin = 1 / (w * w).sum(1) < kept / 2
                if thin.any():
                    i = torch.arange(kept).expand(sessions, kept).clone(); u = (torch.arange(kept) + torch.rand(sessions, 1, generator=g)) / kept; j = torch.searchsorted(w.cumsum(1).contiguous(), u.double().contiguous()).clamp(max=kept - 1); i[thin] = j[thin]; i = (i + torch.arange(sessions)[:, None] * kept).flatten(); x, C, go = x[i], C[i], go[i]; lw[thin] = -float(np.log(kept))
            r = 100 * right / sessions; late = r[10:].mean(0); row[f'sensors_{m}'] = dict(whole_hand=round(float(late[0]), 1), each=[round(float(v)) for v in late[1:]], by_second=[round(float(v)) for v in r[:, 0]]); print(len(free), m, row[f'sensors_{m}'], flush=True)
        out['rungs'].append(row)
    return out

def natural(noise=.3, library=300000, people=None, tests=400, keep=300):
    """the ceiling for a kind of hand: which hands of that kind read like this one? No hand is moved to fit; the nearest are corrected along a straight line fitted through them"""
    import simcap_life as F
    g = torch.Generator().manual_seed(5); tabw = L.wearings(1, g, ranges={k: 0 for k in ('turn', 'tilt', 'slide', 'creep', 'fingers', 'wide', 'thick', 'digit', 'bone', 'fan', 'place_mm', 'place_turn', 'place_tilt')} | dict(palm=(1, 1), radius=(9, 0))); w = L.finish(tabw) if 'len' not in tabw else tabw
    at = [w['centre'][0], torch.tensor([.020, .040, float(w['centre'][0, 2])]), torch.tensor([0., .017, float(w['centre'][0, 2])])]
    def read(P):
        out = []
        for a in range(0, len(P), 20000): q = P[a:a + 20000][None]; R = L.rings(q, w, w['slide'][:, None].expand(1, q.shape[1], 5))[2]; out.append(torch.cat([L.field(R, s.expand(1, q.shape[1], 3))[0] for s in at], 1))
        return torch.cat(out)
    some = lambda make, n: (lambda P: P[:, 100::25].reshape(-1, 19)[:n])(make(n // 40 + 1, 1100, g)); mixed = lambda P: P[torch.randperm(len(P), generator=g)]; out = dict(noise=noise, library=library, hands={})
    kinds = dict(every=(L.evenly, None), natural=(F.lifelike, None)); real = torch.from_numpy(np.fromfile(people, '<f4').reshape(-1, 1500, 19)[:, ::50].reshape(-1, 19).copy()) if people else None
    for name, (make, _) in kinds.items():
        lib = some(make, library); R = read(lib); b = L.bends(lib)
        for label, T in ((name, some(make, 40 * tests)), *((('recorded, expecting ' + name, real),) if real is not None and name == 'natural' else ())):
            T = mixed(T)[:tests]; Z = read(T); Z = Z + noise * torch.randn(Z.shape, generator=g); y = L.bends(T); row = {}
            for m in (1, 2, 3):
                r, scale, right, each = R[:, :3 * m], R[:, :3 * m].std(0), 0, torch.zeros(5)
                for j in range(tests):
                    d = (r - Z[j, :3 * m]) / scale; q = d.pow(2).sum(1); near = q.topk(keep, largest=False); i = near.indices; wt = (1 - near.values / near.values[-1]).clamp(min=1e-3); X = torch.cat([torch.ones(keep, 1), d[i]], 1); A = (X * wt[:, None]).T @ X + 1e-4 * torch.eye(3 * m + 1); beta = torch.linalg.solve(A, (X * wt[:, None]).T @ b[i]); c = b[i] - d[i] @ beta[1:]; _, hit = best(c, y[j], wt); right += bool(hit.all()); each += hit
                row[f'sensors_{m}'] = dict(whole_hand=round(100 * right / tests, 1), each=[round(100 * float(e) / tests) for e in each])
            out['hands'][label] = row; print(label, {k: v['whole_hand'] for k, v in row.items()}, flush=True)
    return out

def learn(steps=3000, noise=.3, width=384, batch=2048):
    """a network that sees one still reading of one rung, scored on the very hands still() is scored on"""
    tab, mid, _ = tables(); out = dict(noise=noise, steps=steps, rungs=[]); many = [int(v) for v in os.environ.get('SENSORS', '1,2').split(',')]
    for free in ORDER:
        if str(len(free)) not in os.environ.get('RUNGS', '3,4,5').split(','): continue
        on = torch.zeros(5); on[list(free)] = 1; row = dict(free=len(free))
        for m in many:
            g = torch.Generator().manual_seed(7); torch.manual_seed(7); draw = lambda n: torch.where(on > 0, torch.rand(n, 5, generator=g), torch.full((n, 5), .5))
            def see(b): z = added(tab, mid, b, m).permute(1, 0, 2).flatten(1); z = z + noise * torch.randn(z.shape, generator=g); d = z - mean; return torch.cat([d / sd] + [torch.asinh(d / s) / 3 for s in (3, 30)], 1)
            z = added(tab, mid, draw(20000), m).permute(1, 0, 2).flatten(1); mean, sd = z.mean(0), z.std(0); N = torch.nn; net = N.Sequential(N.Linear(9 * m, width), N.GELU(), N.Linear(width, width), N.GELU(), N.Linear(width, width), N.GELU(), N.Linear(width, 5)); o = torch.optim.AdamW(net.parameters(), 2e-3, weight_decay=1e-4); test = draw(4000); Z = see(test); curve = []
            for k in range(steps + 1):
                if k % (steps // 6) == 0:
                    with torch.no_grad(): curve.append([k, round(100 * float((((net(Z) - test).abs() < .2) | (on == 0)).all(1).float().mean()), 1)])
                for q in o.param_groups: q['lr'] = 2e-3 * min(1, (k + 1) / 100) * (.5 + .5 * np.cos(np.pi * k / steps)) + 1e-5
                b = draw(batch); e = (net(see(b)) - b).abs() * on; loss = e.sum(1).mean() / len(free) + torch.sigmoid((e.amax(1) - .2) / .07).mean(); o.zero_grad(); loss.backward(); torch.nn.utils.clip_grad_norm_(net.parameters(), 1.); o.step()
            row[f'sensors_{m}'] = dict(whole_hand=curve[-1][1], curve=curve); print(len(free), m, curve, flush=True)
        out['rungs'].append(row)
    return out

if __name__ == '__main__':
    what, path, a = sys.argv[1], sys.argv[2], sys.argv[3:]; torch.set_num_threads(int(os.environ.get('OMP_NUM_THREADS', 1))); r = still(*(f(v) for f, v in zip((int, float), a))) if what == 'still' else natural(*(f(v) for f, v in zip((float, int, str), a))) if what == 'natural' else learn(*(f(v) for f, v in zip((int, float), a))) if what == 'learn' else moving(*(f(v) for f, v in zip((int, float, float, int, str), a))); json.dump(r, open(path, 'w'))
