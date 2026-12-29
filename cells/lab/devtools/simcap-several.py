"""One answer or several? (29 December 2026; the training plan has the rules.) No training, a processor is enough.

  python3 devtools/simcap-several.py OUT.json MODEL.pt DAILY.f32 NEW.f32 TEST [EACH=360] [DRAWS=64]     TEST: daily, new, every or gestures, made as simcap-honest.py makes them

One reading a half-minute, 20 to 29 seconds in, in the honest world. The model has read all of it so far and names one hand, and how unsure it is of each joint. Then, knowing the wearing exactly and
the magnets' field without noise (so this is the best case):
  as told     the model's own hand: right (all five fingers within .2)? how far is its field from the true one? and what if its mistake were made on another reading (shuffled)?
  moved       that hand moved as little as possible until its field is the true one
  several     DRAWS hands drawn from its doubts, each moved to fit; those alike in every finger (.2) count once, the likeliest first. Is the right one among the best 1, 3, 5?
  unmoved     the same without moving any to fit: what more guesses alone buy
"""
import importlib.util, json, os, sys
import torch
HERE = os.path.dirname(os.path.abspath(__file__)); sys.dont_write_bytecode = True; sys.path.insert(0, HERE); import simcap_live as L, simcap_signal as S
def load(f): s = importlib.util.spec_from_file_location(f.replace('-', '_'), f'{HERE}/{f}.py'); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m
H = load('simcap-honest'); C = load('simcap-collisions'); LIM, EASY = C.LIM, C.EASY; NEAR = .2

def reads(P, w): return S.signal(P, w)[0].clamp(-S.RAIL, S.RAIL)
def fit(P, target, w, rounds=6):
    """hands P [B,N,19], N a wearer, moved as little as possible until they read as target [B,3]; and which got there"""
    B, N, _ = P.shape; P = P.clone(); eye = torch.eye(19)
    for _ in range(rounds):
        s = reads(P, w); J = (reads((P[:, :, None] + eye).flatten(1, 2), w).view(B, N, 19, 3) - s[:, :, None]).double(); r = (target[:, None] - s).double(); A = (J * EASY[:, None]).transpose(-1, -2); G = A @ A.transpose(-1, -2)
        G = G + torch.eye(3, dtype=torch.double) * (1e-6 * G.diagonal(dim1=-1, dim2=-2).amax(-1)[..., None, None] + 1e-6); d = (A.transpose(-1, -2) @ torch.linalg.solve(G, r[..., None]))[..., 0].float()
        d = d * (2.5 / d.abs().amax(-1, keepdim=True).clamp(min=2.5)); P = (P + d * EASY).clamp(LIM[:, 0], LIM[:, 1])
    return P, ((target[:, None] - reads(P, w)).abs() < 1).all(-1) & ((L.reach(P, w) - P).abs().amax(-1) < .5)

def apart(b, order, ok, most=5):
    """bends [N,5]: the first `most` hands in that order which differ by more than NEAR in some finger from those taken before"""
    keep = []
    for i in order.tolist():
        if ok[i] and all(float((b[i] - b[j]).abs().max()) > NEAR for j in keep): keep.append(i)
        if len(keep) == most: break
    return keep

def several(path, daily, new, name, each=360, draws=64, at_once=24):
    d = torch.load(path, map_location='cpu', weights_only=False); jm, js = (torch.tensor(q, dtype=torch.float32) for q in d['stats'][:2]); net = H.model(path); P, start, seed, still = H.scenes(name, each, daily, new); g = torch.Generator().manual_seed(9200); rows = []
    for a in range(0, each, at_once):
        q = P[a:a + at_once]; n = len(q); w = L.wearings(n, torch.Generator().manual_seed(seed + a), ranges=L.HONEST); (x,), Y, (ok,) = H.read(q, seed + a, start[a:a + at_once], (L.HONEST,)); ok = ok & (still[a:a + at_once] if still is not None else True)
        score = torch.rand(n, H.T, generator=g) * ok; score[:, :500] = 0; score[:, 725:] = 0; at = score.argmax(1); i = torch.arange(n); has = score[i, at] > 0; truth = L.reach(q, w)[i, at][:, None]; yes = Y[i, at, :5]
        with torch.no_grad(): m, lv, jo, _ = net(H.told(x, net.inp[0].in_features))
        said, spread = m[i, at], (lv[i, at] / 2).exp(); J = (jo[i, at] * js + jm)
        told = joined(J, said); near = lambda b: ((b - yes[:, None]).abs() < NEAR).all(-1)
        field = reads(truth, w); F = field[:, 0]; off = lambda h: (reads(h, w)[:, 0] - F).norm(dim=-1); other = (truth[:, 0] + (told - truth[:, 0]).roll(1, 0)).clamp(LIM[:, 0], LIM[:, 1])[:, None]
        z = torch.randn(n, draws, 5, generator=g); z[:, 0] = 0; want = said[:, None] + z * spread[:, None]; cloud = joined(J[:, None].expand(n, draws, 19), want) + torch.randn(n, draws, 19, generator=g) * EASY / 2 * (torch.arange(draws)[:, None] > 0); cloud = cloud.clamp(LIM[:, 0], LIM[:, 1])
        moved, got = fit(cloud, F, w); b0, b1 = L.bends(cloud), L.bends(moved); like = lambda b: (((b - said[:, None]) / spread[:, None]) ** 2).sum(-1)
        for k in range(n):
            if not has[k]: continue
            r = dict(model=bool(((said[k] - yes[k]).abs() < NEAR).all()), off=round(float(off(told[:, None])[k]), 2), shuffled=round(float(off(other)[k]), 2), got=round(float(got[k].float().mean()), 3), moved=bool(got[k, 0] and near(b1)[k, 0]))
            for key, b, good in (('several', b1, got[k]), ('unmoved', b0, torch.ones(draws, dtype=torch.bool))): h = near(b)[k]; take = apart(b[k], like(b)[k].argsort(), good); r[key] = [any(bool(h[j]) for j in take[:m_]) for m_ in (1, 3, 5)]; r[key + '_n'] = len(take)
            rows.append(r)
        print(name, a + n, flush=True)
    return rows

def joined(J, want):
    """a whole hand [...,19]: the model's joints J, each finger's then bent alike until its bend is the one wanted [...,5]"""
    P = J.clamp(LIM[:, 0], LIM[:, 1]); lo, hi = torch.zeros_like(want), torch.ones_like(want); idx = [[0, 1, 2]] + [[3 + 4 * f, 4 + 4 * f, 5 + 4 * f] for f in range(4)]; now = L.bends(P); up = want > now
    def at(s):
        Q = P.clone()
        for f, js in enumerate(idx): end = torch.where(up[..., f:f + 1], LIM[js, 1], LIM[js, 0].clamp(max=0)); Q[..., js] = P[..., js] + s[..., f:f + 1] * (end - P[..., js])
        return Q
    for _ in range(14): mid = (lo + hi) / 2; more = torch.where(up, L.bends(at(mid)) < want, L.bends(at(mid)) > want); lo, hi = torch.where(more, mid, lo), torch.where(more, hi, mid)
    return at((lo + hi) / 2)

def table(rows):
    n = len(rows); pc = lambda f: round(100 * sum(map(f, rows)) / n, 1); mid = lambda v: sorted(v)[len(v) // 2] if v else None
    return dict(n=n, model=pc(lambda r: r['model']), moved=pc(lambda r: r['moved']), several=[pc(lambda r: r['several'][k]) for k in range(3)], unmoved=[pc(lambda r: r['unmoved'][k]) for k in range(3)], fits=round(100 * sum(r['got'] for r in rows) / n, 1),
                off=dict(right=mid([r['off'] for r in rows if r['model']]), wrong=mid([r['off'] for r in rows if not r['model']]), shuffled=mid([r['shuffled'] for r in rows if not r['model']])))

if __name__ == '__main__':
    torch.set_num_threads(int(os.environ.get('OMP_NUM_THREADS', 1))); out, path, daily, new, name = sys.argv[1:6]; rows = several(path, daily, new, name, *map(int, sys.argv[6:8])); t = table(rows); json.dump(dict(table=t, rows=rows), open(out, 'w')); print(json.dumps(t))
