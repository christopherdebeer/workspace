"""Hands that are not quite what the search believes (31 December 2026; step 6 of static/simcap/2026-12-29-ladder-v1.md). The search is unchanged: only the true hand, which makes the readings, is different.

  python3 devtools/simcap-ladder-unlike.py size KIND PEOPLE FIRST LAST [SIZE]          how far each difference moves the readings, uT

What can differ, one at a time or together ('build+joints+touch'):
  build    a hand made a little differently, all session long, in ways the fit's 55 numbers cannot say: where each knuckle is, where the thumb starts and which way it points, and how far each joint bends when a finger is all the way closed
  joints   a finger's joints no longer bend together. In recorded movement, as that person's really did; in strokes and made-up movement, as in our own made-up movement (simcap_life.py)
  touch    the thumb is stopped by the fingers where they really are. The ladder's world stops it as if they were half bent
A finger's bend is what it always was: the mean of its first two joints, each as a share of its own way from open to closed.
"""
import importlib.util, json, os, sys
import numpy as np, torch
HERE = os.path.dirname(os.path.abspath(__file__)); s_ = importlib.util.spec_from_file_location('moving', f'{HERE}/simcap-ladder-moving.py'); M = importlib.util.module_from_spec(s_); s_.loader.exec_module(M); F, W, L, D = M.F, M.W, M.L, M.D
# one standard deviation of each. Joints: healthy adults' ranges differ by about 10 % at the first joint, 5 to 15 at the second and 15 at the last (Indian J Plast Surg 2024; 57:248). The places and directions are guesses: no measured figures were found
SIZES = dict(knuckle=2., thumb=3., points=5., first=.10, second=.10, last=.15, opens=3.)             # mm, mm, degrees, shares, degrees

def drawn(n, seed, size=1.):
    """n hands' differences from the hand the search knows"""
    z = lambda *s: size * torch.randn(n, *s, generator=torch.Generator().manual_seed(seed * 100 + len(q))).clamp(-2.5, 2.5); q = {}
    q['knuckle'] = z(4, 3) * SIZES['knuckle'] / 1000; q['thumb'] = z(3) * SIZES['thumb'] / 1000; q['points'] = z(3) * SIZES['points'] * L.RAD
    for k in ('first', 'second', 'last'): q[k] = 1 + z(5) * SIZES[k]          # one at a time: z draws anew for each thing that q already holds
    q['opens'] = z(5, 2) * SIZES['opens']; return q

def built(w, q):
    """the wearers w with hands made that way"""
    return {**w, 'roots': w['roots'] + q['knuckle'], 'cmc': w['cmc'] + q['thumb'], 'points': torch.linalg.matrix_exp(torch.linalg.cross(torch.eye(3).expand(len(q['points']), 3, 3), q['points'][:, None].expand(-1, 3, -1)))}

def bent(P, q):
    """joints P [n,T,19] of the hand the search knows, on hands made that way: every joint its own way from open to closed"""
    P = P.clone(); a, b = 4 + q['opens'][..., 0], 5 + q['opens'][..., 1]; P[..., 0] = 12 + (P[..., 0] - 12) * q['first'][:, None, 0]; P[..., 2] = 5 + (P[..., 2] - 5) * q['second'][:, None, 0]
    for k in range(4): o = 3 + 4 * k; P[..., o] = a[:, None, k + 1] + (P[..., o] - 4) * q['first'][:, None, k + 1]; P[..., o + 1] = b[:, None, k + 1] + (P[..., o + 1] - 5) * q['second'][:, None, k + 1]; P[..., o + 2] = P[..., o + 2] * q['last'][:, None, k + 1]
    return P

HALF = D.hand(torch.full((1, 5), .5)); OWN = [slice(0, 3)] + [slice(3 + 4 * k, 7 + 4 * k) for k in range(4)]          # which of the 19 joints are each finger's
def whole(P, w, sensors=2):
    """[n,T,3 a sensor] uT in the puck's axes: joints P [n,T,19] on wearers w, the thumb stopped by the fingers where they are"""
    n, T = P.shape[:2]; pts, b = L.fingers_at(P, w); slide = w['slide'][:, None].expand(n, T, 5); f = L.ring(*b, w, L.FINGERS, slide[..., 1:]); _, tb = L.thumb_at(P, w, pts)
    if 'points' in w: c = w['cmc'][:, None]; turn = lambda v: (w['points'][:, None] @ v[..., None])[..., 0]; tb = (c + turn(tb[0] - c), *map(turn, tb[1:4]), tb[4])
    t = L.ring(*(x[:, :, None] for x in tb), w, L.THUMB, slide[..., :1]); R = [torch.cat([x, y], 2) for x, y in zip(t, f)]; return torch.cat([L.mv(w['D'][:, None], L.field(R, c[:, None].expand(n, T, 3))) for c in F.sites(w)[:sensors]], -1)
def added(P, w, half, sensors=2):
    """as the ladder's world has it: what each finger adds with the other four half bent (half [n,1,19]), all five added up"""
    mid = whole(half, w, sensors); out = mid.expand(-1, P.shape[1], -1).clone()
    for own in OWN: q = half.expand(-1, P.shape[1], -1).clone(); q[..., own] = P[..., own]; out += whole(q, w, sensors) - mid
    return out

def apart(P):
    """how far joints P [T,19] are from bending together: what is left when each finger's bend is taken away"""
    P = P.clone(); P[..., 1] = P[..., 1].clamp(max=50); return P - D.hand(L.bends(P).clamp(-.2, 1.2))

def joints(kind, k, seed, b):
    """the joints [T,19] behind the bends b [T,5] of session k: the recording's own, or for made-up movement and strokes those of our own made-up movement"""
    T = len(b)
    if kind == 'people':
        name = 'daily' if k < 12 else 'new'; who = json.load(open(f"{os.environ['RECORDED']}/who.json"))['judge-' + name]; all_ = sorted(set(who)); j = k % 12; own = [i for i, v in enumerate(who) if v == all_[j % len(all_)]]; i = own[(j // len(all_)) * max(1, len(own) // 3) % len(own)]          # as in simcap-ladder-moving.py
        P = torch.from_numpy(np.fromfile(f"{os.environ['RECORDED']}/judge-{name}.f32", '<f4').reshape(-1, 1500, 19)[i, :T].copy())
    else: import simcap_life; P = list(simcap_life.KINDS.values())[0](1, T, torch.Generator().manual_seed(seed if kind == 'made' else seed + 77))[0]
    return D.hand(b) + M.opened(apart(P))

def sessions(kind, seed, first, last, unlike='', size=1., sensors=2, T=500, n=24, noise=.5, take=0):
    """as simcap-ladder-moving.py's, the same movements, room and noise; only what the hand adds to the readings is another's. unlike: which differences, joined by +"""
    what = set(filter(None, unlike.split('+'))); assert what <= {'build', 'joints', 'touch'}, what; w = F.worn(W.numbers(n, seed), 1., torch.float32); w['nail'] = False; q = drawn(n, seed + 7, size); mine = built(w, q) if 'build' in what else w; one = lambda v, k: v[k:k + 1] if torch.is_tensor(v) and v.dim() and len(v) == n else v
    for k, (_, b, z, gyro, tabs) in enumerate(M.sessions(kind, seed, first, last, sensors, T=T, n=n, noise=noise, take=take), first):
        P = (joints(kind, k, 10 * seed + k + 1000003 * take, b) if 'joints' in what else D.hand(b))[None]; here, same = [{a: one(v, k) for a, v in u.items()} for u in (mine, w)]; half = HALF[None]
        if 'build' in what: P, half = [bent(v, {a: one(u, k) for a, u in q.items()}) for v in (P, half)]
        with torch.no_grad(): off = ((whole(P, here, sensors) if 'touch' in what else added(P, here, half, sensors)) - added(D.hand(b)[None], same, HALF[None], sensors))[0].double()
        yield k, b, z + off, gyro, tabs, off

if __name__ == '__main__':
    torch.set_num_threads(1); _, kind, seed, first, last = sys.argv[1:6]; size = float(sys.argv[6]) if len(sys.argv) > 6 else 1.
    for what in ('touch', 'build', 'joints', 'build+joints+touch'):
        o = torch.stack([v[-1] for v in sessions(kind, int(seed), int(first), int(last), what, size)]).view(-1, 500, 2, 3).norm(dim=-1); mid = o.median(1).values
        print(f'{what:20s} uT, sensor A and B: middle reading', [round(float(v), 1) for v in o.flatten(0, 1).median(0).values], 'worst tenth', [round(float(v), 1) for v in o.flatten(0, 1).quantile(.9, 0)], 'session by session, A', mid[:, 0].round().int().tolist(), flush=True)
