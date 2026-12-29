"""Where one still reading collides: different hands, the same three numbers (29 December 2026; the general-model plan has the questions). No training, a CPU is enough.

  python3 devtools/simcap-collisions.py still OUT.npz every|rules SEED [TESTS=243] [LIBRARY=150000]    one wearing, known exactly: each test hand and the hands that read the same
  python3 devtools/simcap-collisions.py spread OUT.npz [WEARINGS=300]                                  the named gestures, each in many wearings

MAGNETS=1,.33,.33,1,1: with other magnets, thumb to little finger, times the usual strength.
still: the library hands with the nearest readings are moved, as little as possible, until their reading is the test hand's to within CLOSE on every axis. A hand that cannot get there,
leaves the joints' range or runs into the puck is dropped. An axis off the sensor's scale only says 'more than this'. Kept: truth [n,19], twins [n,K,19] (nan where dropped), their bends.
"""
import json, os, re, subprocess, sys
import numpy as np, torch
HERE = os.path.dirname(os.path.abspath(__file__)); sys.dont_write_bytecode = True; sys.path.insert(0, HERE); import simcap_live as L, simcap_signal as S
CLOSE, K = .3, 100                                           # uT, about the noise of a quarter second's average; look-alikes a hand
LIM = torch.tensor([(0., 57), (0, 90), (0, 80)] + [(-10., 90), (0, 110), (0, 80), (-15, 15)] * 4)
EASY = torch.tensor([10., 10, 10] + [10., 10, 4, 3] * 4)     # how readily each joint is moved, degrees
squash = lambda s: torch.asinh(s / 30)

if os.environ.get('MAGNETS'): L.MOMENT = L.MOMENT * torch.tensor([float(v) for v in os.environ['MAGNETS'].split(',')])[:, None]      # thumb to little finger, times the usual strength

def reads(P, w):
    """hands [N,19] in one wearing: what the sensor says, at most RAIL on an axis"""
    return S.signal(P[None], w)[0][0].clamp(-S.RAIL, S.RAIL)

def alike(P, target, w, rounds=5):
    """hands [N,19] moved as little as possible until they read as target [N,3]; and which of them got there"""
    P = P.clone(); N = len(P)
    for _ in range(rounds):
        s = reads(P, w); step = 1.; J = (reads((P[:, None] + step * torch.eye(19)).reshape(-1, 19), w).view(N, 19, 3) - s[:, None]) / step; r = (target - s).double()
        A = (J * EASY[:, None]).transpose(1, 2).double(); G = A @ A.transpose(1, 2); G = G + torch.eye(3, dtype=torch.double) * (1e-6 * G.diagonal(dim1=1, dim2=2).amax(1)[:, None, None] + 1e-6)
        d = (A.transpose(1, 2) @ torch.linalg.solve(G, r[..., None]))[..., 0].float(); d = d * (2.5 / d.abs().amax(1, keepdim=True).clamp(min=2.5)); P = (P + d * EASY).clamp(LIM[:, 0], LIM[:, 1])
    ok = ((target - reads(P, w)).abs() < CLOSE).all(1); return P, ok & ((L.reach(P[None], w)[0] - P).abs().amax(1) < .5)

def draw(kind, n, g):
    if kind == 'every': return L.even_hands(1, n, g)[0]
    m = -(-n // 500); return L.movements(m, 1500, g)[:, 60:].reshape(-1, 19)[torch.randperm(m * 1440, generator=g)[:n]]

def still(out, kind, seed, tests, library):
    g = torch.Generator().manual_seed(40000 + seed); w = L.wearings(1, g); H = torch.cat([L.reach(draw(kind, 25000, g)[None], w)[0] for _ in range(-(-library // 25000))]); z = squash(torch.cat([reads(h, w) for h in H.split(25000)]))
    T = L.reach(draw(kind, tests, g)[None], w)[0]; t = reads(T, w); twins = torch.full((tests, K, 19), float('nan'))
    for a in range(0, tests, 27):
        i = torch.cdist(squash(t[a:a + 27]), z).topk(K, largest=False).indices; P, ok = alike(H[i.flatten()], t[a:a + 27].repeat_interleave(K, 0), w); P[~ok] = float('nan'); twins[a:a + 27] = P.view(-1, K, 19)
    np.savez_compressed(out, truth=T.numpy(), twins=twins.numpy(), bends=L.bends(T).numpy(), twin_bends=L.bends(twins).numpy(), reading=t.numpy(), wearing=json.dumps({k: v[0].tolist() for k, v in w.items() if k != 'imu'})); return twins, T, t, w

def gestures():
    r = subprocess.run(['node', '--input-type=module', '-e', f"import {{GESTURES}} from '{HERE}/../client/simcap/gestures.mjs'; console.log(JSON.stringify(GESTURES))"], capture_output=True, text=True, check=True); return json.loads(r.stdout)

def spread(out, n):
    G = gestures(); g = torch.Generator().manual_seed(41000); w = L.wearings(n, g); P = L.reach(torch.tensor([p for _, _, p in G])[None].expand(n, -1, -1).float(), w); np.savez_compressed(out, reading=S.signal(P, w)[0].clamp(-S.RAIL, S.RAIL).numpy(), bends=L.bends(P).numpy(), names=[a for a, _, _ in G])

if __name__ == '__main__':
    what, out, a = sys.argv[1], sys.argv[2], sys.argv[3:]
    if what == 'still': still(out, a[0], int(a[1]), int(a[2]) if len(a) > 2 else 243, int(a[3]) if len(a) > 3 else 150000)
    else: spread(out, int(a[0]) if a else 300)
