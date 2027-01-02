"""Where on the finger should the magnet go: a ring on the palm side, a ring on the back, or a fingernail? A free look-up, no network (30 December 2026).

  python3 devtools/simcap-ladder-worn.py OUT.json LAYOUT [LIBRARY=400000] [TESTS=300]      LAYOUT: palm | back | nail | palm_snug | back_snug (rings held as firmly as nails). About a minute a condition

One still reading, one hand size, no earth field, .3 uT of noise. TESTS hands are looked up among LIBRARY simulated ones: of the 60 whose readings are nearest, the answer is the hand most of them agree with, and it is
right if every finger is within .2 at once. Compare layouts only: a look-up this coarse scores below what the readings allow. Three conditions: everything known; the magnets sit a little off, differently in every
hand (rings 15 degrees round and tilted, 8 mm along, 2 mm out; nails 10, 10, 2 and 1); and that, with every finger joint up to 12 degrees off its usual share of the bend. One sensor sits in the puck's place; two are 24.5 mm apart
across the hand and 5 mm nearer the wrist (as Rev 2B). over_5 and over_3: % of hands with any reading past 5 or 3 mT.
"""
import importlib.util, json, os, sys
import torch
HERE = os.path.dirname(os.path.abspath(__file__)); sys.dont_write_bytecode = True; sys.path.insert(0, HERE); import simcap_live as L
_s = importlib.util.spec_from_file_location('ladder', os.path.join(HERE, 'simcap-ladder.py')); A = importlib.util.module_from_spec(_s); _s.loader.exec_module(A)
RING, SNUG, RAD = (15, 15, 8, 2), (10, 10, 2, 1), L.RAD
LAYOUTS = dict(palm=(180, 9, 1, 0, RING), back=(0, 9, 1, 0, RING), nail=(0, 8, 2, 4, SNUG), palm_snug=(180, 9, 1, 0, SNUG), back_snug=(0, 9, 1, 0, SNUG))      # degrees round the bone (180: palm side), mm out from it, which bone (1 middle, 2 end), mm along it, and how far off each may sit
CONDITIONS = {'all known': (0, 0), 'fit not known': (1, 0), 'fit not known, joints loose': (1, 12)}

def hand_world(): return L.wearings(1, torch.Generator().manual_seed(1), ranges={k: 0 for k in ('turn', 'tilt', 'slide', 'creep', 'fingers', 'wide', 'thick', 'digit', 'bone', 'fan', 'place_mm', 'place_turn', 'place_tilt')} | dict(palm=(1, 1), radius=(9, 0)))

def put(start, tan, normal, lateral, length, off, layout):
    """a magnet on its bone: centre, axis, lateral. off [...,4]: degrees round, degrees tilted, mm along, mm out"""
    clock, out, _, along, _ = layout; round_, tilt, slide, more = off.unbind(-1); a, t = ((clock + round_) * RAD)[..., None], (tilt * RAD)[..., None]; rad = normal * a.cos() + lateral * a.sin()
    return start + tan * (length / 2 + (along + slide) / 1000)[..., None] - rad * ((out + more) / 1000)[..., None], -(rad * t.cos() + tan * t.sin()), lateral * a.cos() - normal * a.sin()

def read(P, off, sites, layout, w):
    """what each sensor reads of hands P [N,19] with magnets off by off [N,5,4]: [N,3*sensors] uT. The thumb always wears its magnet on its end bone"""
    out, k, v = [], layout[2], L.vec
    for a in range(0, len(P), 20000):
        p, o = P[a:a + 20000][None], off[a:a + 20000][None]; pts, _ = L.fingers_at(p, w); x = p[..., 3:].unflatten(-1, (4, 4)); yaw = (torch.tensor(L.FAN) + x[..., 3]) * RAD; s, c = yaw.sin(), yaw.cos()
        an = x[..., :3].cumsum(-1)[..., k] * RAD; ca, sa = an.cos(), an.sin(); four = put(pts[..., k, :], v(s * ca, c * ca, sa), v(-s * sa, -c * sa, ca), v(c, -s, torch.zeros_like(c)), w['len'][:, None, :, k].expand(1, p.shape[1], 4), o[:, :, 1:], layout)
        thumb = put(*(z[:, :, None] for z in L.thumb_at(p, w, pts)[1]), o[:, :, :1], layout); ring = [torch.cat([x, y], 2) for x, y in zip(thumb, four)]
        out.append(torch.cat([L.field(ring, torch.tensor(s_).expand(1, p.shape[1], 3))[0] for s_ in sites], -1))
    return torch.cat(out)

def draw(n, g, fit, loose, layout):
    u = lambda *s: 2 * torch.rand(*s, generator=g) - 1; P = A.hand(torch.rand(n, 5, generator=g))
    if loose: P[:, 2] += loose * u(n); P[:, 3:].unflatten(-1, (4, 4))[..., :3].add_(loose * u(n, 4, 3)); P = P.clamp(min=0)
    return P, u(n, 5, 4) * torch.tensor(layout[4], dtype=torch.float) if fit else torch.zeros(n, 5, 4)

def look_up(name, library=400000, tests=300, conditions=CONDITIONS):
    layout, w, out = LAYOUTS[name], hand_world(), {}; z = float(w['centre'][0, 2]); soft = lambda v: torch.asinh(v / 30); sites = dict(one=[(-.004, .045, z)], two=[(-.004, .040, z), (.0205, .040, z)])
    for what, (fit, loose) in conditions.items():
        g = torch.Generator().manual_seed(5); (P, a), (Q, b) = draw(library, g, fit, loose, layout), draw(tests, g, fit, loose, layout); have, want = L.bends(P[None])[0], L.bends(Q[None])[0]; out[what] = {}
        for m, at in sites.items():
            Z, y = read(P, a, at, layout, w), read(Q, b, at, layout, w); y = y + .3 * torch.randn(y.shape, generator=g); E = soft(Z); spread = E.std(0); each = torch.zeros(5); right = 0
            for i in range(tests): near = ((E - soft(y[i])) / spread).pow(2).sum(1).topk(60, largest=False).indices; hit = A.best(have[near], want[i])[1]; right += bool(hit.all()); each += hit.float()
            out[what][m] = dict(right=round(100 * right / tests, 1), each=(100 * each / tests).round().int().tolist(), usual_uT=round(float(Z.norm(dim=-1).median())), over_5=round(100 * float((Z.abs() > 5000).any(1).float().mean()), 2), over_3=round(100 * float((Z.abs() > 3000).any(1).float().mean()), 2))
        print(name, what, out[what], flush=True)
    return out

if __name__ == '__main__': torch.set_num_threads(int(os.environ.get('OMP_NUM_THREADS', 1))); json.dump(look_up(sys.argv[2], *(int(float(v)) for v in sys.argv[3:5])), open(sys.argv[1], 'w'))
