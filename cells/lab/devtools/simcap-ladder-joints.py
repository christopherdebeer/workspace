"""What one number a finger leaves out (1 January 2027; step 6 of static/simcap/2026-12-29-ladder-v1.md). Made-up movement and practice wearers only, no noise, no search.

  python3 devtools/simcap-ladder-joints.py OUT.json          about 20 seconds

  joint   how far the reading moves when one joint moves by a tenth of its way
  parts   how far a reading is from where one number a finger puts it, for each way in which a hand leaves that path
  looks   each finger alone: how often the bend that its magnet looks most like is within .2 of the one that is marked
  swing   how far a deliberate sideways movement moves the reading, by how bent the hand is
"""
import importlib.util, json, os, sys
import torch
HERE = os.path.dirname(os.path.abspath(__file__)); s = importlib.util.spec_from_file_location('unlike', f'{HERE}/simcap-ladder-unlike.py'); U = importlib.util.module_from_spec(s); s.loader.exec_module(U); D, F, W, M = U.D, U.F, U.W, U.M
N, SEED, SIDE, CURL = 24, 8200, [6, 10, 14, 18], [3, 4, 5, 7, 8, 9, 11, 12, 13, 15, 16, 17]          # which of the 19 joints: sideways; the fingers' three that curl. 0 to 2 are the thumb's, 1 its swing across the palm
far = lambda d: d.view(-1, 2, 3).norm(dim=-1); r = lambda v: [round(float(x), 1) for x in v]
def hands(b): return D.hand(b.reshape(-1, 5)).view(*b.shape[:-1], 19)

def main():
    w = F.worn(W.numbers(N, SEED), 1., torch.float32); w['nail'] = False; out = dict(people=SEED, wearers=N); half = U.HALF[None].expand(N, -1, -1)
    P = hands(torch.rand(N, 200, 5, generator=torch.Generator().manual_seed(1))); z = U.whole(P, w); out['joint'] = {}
    for name, j, way in (('knuckle', 0, 66), ('second', 1, 76), ('last', 2, 50)):
        o = []
        for k in range(4): Q = P.clone(); Q[..., 3 + 4 * k + j] += way * .1; o.append(far(U.whole(Q, w) - z).median(0).values)
        out['joint'][name] = dict(A=r(v[0] for v in o), B=r(v[1] for v in o))
    b = torch.stack([M.move('made', k, 10 * SEED + k + 1) for k in range(N)]).float(); P = torch.stack([U.joints('made', k, 10 * SEED + k, b[k]) for k in range(N)]).float()[:, ::10]; b = b[:, ::10]; straight = hands(b); z = U.added(straight, w, half)
    def only(js): Q = straight.clone(); Q[..., js] = P[..., js]; return Q
    out['parts'] = {}
    for name, js in (('fingers curl unevenly', CURL), ('fingers go sideways', SIDE), ('thumb swings across', [1]), ("thumb's other two joints", [0, 2]), ('all', list(range(19)))): o = far(U.added(only(js), w, half) - z); out['parts'][name] = dict(middle=r(o.median(0).values), worst_tenth=r(o.quantile(.9, 0)))
    grid = torch.linspace(-.1, 1.1, 121); G = hands(grid[None, :, None].expand(N, -1, 5)); mid = U.whole(half, w); out['looks'] = {}
    for name, js in (('sideways and swing only', SIDE + [1]), ('uneven curl only', CURL + [0, 2]), ('both', list(range(19)))):
        Q = only(js); ok = []; left = []
        for f, own in enumerate(U.OWN):
            q = half.expand(N, 121, -1).clone(); q[..., own] = G[..., own]; path = U.whole(q, w) - mid; q = half.expand(N, Q.shape[1], -1).clone(); q[..., own] = Q[..., own]; d = ((U.whole(q, w) - mid)[:, :, None] - path[:, None]).norm(dim=-1).min(-1); ok.append((grid[d.indices] - b[..., f]).abs() <= .2); left.append(d.values.flatten().median())
        out['looks'][name] = dict(right=[round(100 * float(v.float().mean())) for v in ok], still_off_uT=r(left))
    out['swing'] = []
    for at in (0., .25, .5, .75):
        H = hands(torch.full((N, 1, 5), at)); row = dict(bent=at)
        for name, j, x, y in (('thumb 0 to 50', 1, 0, 50), ('index 15', 6, 0, -15), ('ring 15', 14, 0, 15), ('little 15', 18, 0, 15)): a, c = H.clone(), H.clone(); a[..., j] = x; c[..., j] = y; row[name] = r(far(U.whole(c, w) - U.whole(a, w)).median(0).values)
        out['swing'].append(row)
    return out

if __name__ == '__main__':
    torch.set_num_threads(4)
    with torch.no_grad(): out = main()
    assert all(v == 0 for v in out['joint']['last']['A'] + out['joint']['last']['B']), 'the ring is on the second bone, so the last joint cannot move it'
    json.dump(out, open(sys.argv[1], 'w'), indent=1); print(json.dumps(out, indent=None))
