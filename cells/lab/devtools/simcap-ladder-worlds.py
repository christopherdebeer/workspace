"""Nail magnets or palm rings, and Earth's field with a moving wrist (30 December 2026; the rule is step 4 of static/simcap/2026-12-29-ladder-v1.md). No network, no training.

  python3 devtools/simcap-ladder-worlds.py OUT.json rings|nails clean|earth PEOPLE FIRST LAST [KEPT=60] [told] [unaware]

simcap-ladder-find.py's method, one sensor, on sessions whose people and set-ups are drawn here: PEOPLE is the seed. The same person moves the same way with the same noise in all four cases, and a nail magnet is off from
its place by the same share of what is possible as the ring is. earth: Earth's field and the room's steady metal, felt by a puck whose wrist turns as in simcap_live.py, rough wrists too; its gyro, with that simulator's noise
and steady error, is all the method is given of this. told: the hand and how the magnets and the puck sit, never the field. unaware: the field is there and the method does not know it, a check that it matters.
"""
import importlib.util, json, math, os, sys, time
import numpy as np, torch
HERE = os.path.dirname(os.path.abspath(__file__)); sys.dont_write_bytecode = True; s_ = importlib.util.spec_from_file_location('find', f'{HERE}/simcap-ladder-find.py'); F = importlib.util.module_from_spec(s_); s_.loader.exec_module(F); L = F.L

def numbers(n, seed):
    """n set-ups as simcap-ladder-find.py's 55 numbers: the same draws in the same order as simcap_live.py's wearings"""
    g = torch.Generator().manual_seed(seed); r3 = 3 ** .5; r = lambda *s: torch.rand(n, *s, generator=g); u = lambda *s: (2 * r(*s) - 1) * r3; hand = [u(), u(), u(), u()]; digit, bone, fan = u(5, 1)[..., 0], u(5, 3), u(5); ring = [u(5) for _ in range(4)]; u(5); spin, far, way = u(), r().sqrt() * 2, 2 * math.pi * r(); place = [u(), u()]
    return torch.stack(hand + [*digit.T, *bone.flatten(1).T, *fan.T] + [v for k in ring for v in k.T] + [spin, far * way.cos(), far * way.sin()] + place + [(r() - .5) * 12 ** .5], 1)

def rooms(n, seed, T=500):
    """n sessions' field in the hand's axes [n,T,3] uT, and what the gyro says [n,T,3] deg/s, there too"""
    g = torch.Generator().manual_seed(seed); w = L.wearings(n, g, dtype=torch.float64, ranges=dict(rough=L.HONEST['rough'])); R = L.wrist(w, (torch.arange(T, dtype=torch.float64) / L.HZ).expand(n, T)); M = R[:, 1:] @ R[:, :-1].transpose(-1, -2); M = torch.cat([M[:, :1], M], 1)
    sk = L.vec(M[..., 1, 2] - M[..., 2, 1], M[..., 2, 0] - M[..., 0, 2], M[..., 0, 1] - M[..., 1, 0]); sn = sk.norm(dim=-1, keepdim=True) / 2; th = torch.atan2(sn, (M.diagonal(dim1=-2, dim2=-1).sum(-1, keepdim=True) - 1) / 2); rate = sk * torch.where(th < 1e-6, torch.full_like(th, L.HZ / 2), th * L.HZ / (2 * sn.clamp(min=1e-9))) / L.RAD
    z = lambda *s: torch.randn(*s, generator=g, dtype=torch.float64); gn, gb, gw, _ = w['imu'].tolist(); return L.mv(R, (w['earth'] + w['metal'])[:, None].expand(n, T, 3)), rate + gb * z(n, 1, 3) + gw * math.sqrt(1 / L.HZ) * z(n, T, 3).cumsum(1) + gn * z(n, T, 3)

def sessions(people, first, last, nail, earth, T=500, n=24):
    """session by session: bends [T,5], readings [T,3], gyro [T,3] or None, the true set-up's numbers and tables"""
    u = numbers(n, people); w = F.worn(u, 1., torch.float64, nail); tab, mid = F.felt(F.worn(u, 1., torch.float32, nail), 1); field, rate = rooms(n, people + 1, T)
    for k in range(first, last):
        b, z, g = F.session(tab[k], mid[k], 1, 10 * people + k, T); D = w['D'][k]; yield k, b, z.double() + (field[k] @ D.T if earth else 0), rate[k] @ D.T if earth else None, u[k], (tab[k], mid[k]), g

if __name__ == '__main__':
    torch.set_num_threads(1); a = sys.argv[1:]; told, unaware = 'told' in a, 'unaware' in a; a = [v for v in a if v not in ('told', 'unaware')]; out, nail, earth = a[0], a[1] == 'nails', a[2] == 'earth'; people, first, last = map(int, a[3:6]); kept = int(a[6]) if len(a) > 6 else 60; res = []; ways = json.loads(os.environ.get('WAYS', '{}'))
    for k, b, z, gyro, u, tables, g in sessions(people, first, last, nail, earth):
        t0 = time.time()
        try: x, c, w, s, e = F.follow(z, 1, 1., kept, tables if told else None, 10 * people + k, gyro=None if unaware else gyro, nail=nail, **ways); r = F.answers(x, c, w, b[24::25], g)
        except AssertionError: r, e = [[False, 0.] + [False] * 5] * (len(z) // 25), np.full((1, 4), np.nan)                   # it broke down: every answer counts as wrong
        res.append(dict(session=k, right=[int(v[0]) for v in r], sure=[round(v[1], 2) for v in r], each=[[int(q) for q in v[2:]] for v in r], foreseen=None if np.isnan(e[-1, 0]) else round(float(e[-1, 0])), seconds=round(time.time() - t0))); print(k, ''.join(map(str, res[-1]['right'])), 'foreseen', res[-1]['foreseen'], res[-1]['seconds'], 's; so far', round(float(np.mean([100 * np.mean(v['right'][10:20]) for v in res])), 1), flush=True)
        json.dump(dict(worn=a[1], world=a[2], people=people, kept=kept, told=told, unaware=unaware, ways={**F.WAYS, **ways}, sessions=res), open(out, 'w'))
