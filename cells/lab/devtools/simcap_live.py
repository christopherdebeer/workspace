"""SIMCAP hands made on the fly (27 December 2026): the built device's simulator, written for whole batches in torch, so training can draw new sessions as it goes instead of
reading a stored set. A copy of client/simcap/{pose,built,imu,physics}.mjs for the current rig (real puck at its strap place, rings as worn, own proportions, fingers nudge
the puck). The JavaScript stays the reference: devtools/simcap-live-check.py feeds both the same wearings and movements and compares the readings.

  wearings(n, g)        n random wearings: hand, rings, puck, surroundings, walking. The ranges are RANGES: the knobs.
  reach(P, w)           poses [B,T,19] with each finger stopped where its magnet first meets the puck
  render(P, w, g, start) inputs [B,T,10] (uT, deg/s, m/s2, rail), targets [B,T,39], valid [B,T]
Lengths in metres, angles in degrees, field in uT; B wearings, T readings at 25 Hz. g: a torch.Generator, so a seed gives the same hands again.
"""
import functools, json, math, os, re
import torch
HZ, RAD = 25, math.pi / 180
# every range a wearing is drawn from: +- unless it says otherwise. client/simcap/built.mjs says where each comes from
RANGES = dict(turn=15, tilt=15, slide=8, radius=(9, 2), creep=2, palm=(.87, 1.13), fingers=.05, wide=.08, thick=.12, digit=.06, bone=.04, fan=4, place=(-4, 45), chip=155.8, place_mm=4, place_turn=20,
              place_tilt=5, lift=.002, offset=60, gain=.02, fix=.05, latitude=70, metal=25, wander=10, walks=.6, nudge=(.5, 1.5), stalls=.04)
# what we do not know about the motion sensor, as wide as it is unknown (29 December 2026, the training plan's question 1): wearings(n, g, ranges=HONEST). Finger pushes from none (one wearer in five)
# to twice the tissue model, each joint 0 to 2 times its own share and half as much again some other way; and a wrist rough by 3 to 30 deg/s, as our seven real recordings are (simcap-imu.py `rough`)
HONEST = dict(nudge=(0, 2), unfelt=.2, joint=2, aside=.5, rough=(3, 30)); LATE = dict(HONEST, lag=(.1, .6), fade=.5); TREMBLE = .5, 8, 16; ROUGH = .655         # Hz from and to, waves an axis; what the waves' size is multiplied by to be rough by 1 deg/s
ROOTS = [[-.024, .058, 0], [-.006, .064, 0], [.012, .061, 0], [.028, .052, 0]]; LEN = [[.040, .024, .017], [.044, .028, .019], [.041, .025, .018], [.032, .020, .015]]; FAN = [-8., -2., 6., 14.]
CMC, TLEN = (-.020, .010, .006), (.044, .033, .024); CHIP, CHIP_Z, HEIGHT, PUCK_R, MAG = (.0046, -.0113), .0067, .0125, .018, .003
STEEL = [[0.791, -0.195, -0.274], [-0.195, 0.976, 0.391], [-0.274, 0.391, 1.436]]; MOMENT = 1.4 * math.pi * .003 ** 2 * .003 / (4e-7 * math.pi); COUNT = 100 / 1024
MAGNETS = None                                                 # other magnets than as built: [5,3], thumb to little finger, in whole 6 x 3 mm discs pointing across, along and out of the finger
OPEN = (14.25, 1.75, 7.9) + (7.3, 8.8, 7.35, 0.) * 4

@functools.lru_cache(None)
def seat_map():
    src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../client/simcap/seat-maps.mjs')).read(); m = json.loads(re.search(r'SEAT_MAPS = (\{.*\});', src, re.S).group(1)); return m['joints'], m['open'], m['outside']['perDegree']

def cross(a, b): return torch.stack([a[..., 1] * b[..., 2] - a[..., 2] * b[..., 1], a[..., 2] * b[..., 0] - a[..., 0] * b[..., 2], a[..., 0] * b[..., 1] - a[..., 1] * b[..., 0]], -1)
def dot(a, b): return (a * b).sum(-1, keepdim=True)
def unit(v): return v / v.norm(dim=-1, keepdim=True)
def mv(M, v): return (M @ v[..., None])[..., 0]
def vec(*x): return torch.stack(torch.broadcast_tensors(*x), -1)
def ease(t): return t * t * t * (10 - 15 * t + 6 * t * t)

def rotation(yaw, pitch, roll):
    """hand from world, imu.mjs's convention; degrees"""
    a, b, g = yaw * RAD, pitch * RAD, roll * RAD; ca, sa, cb, sb, cg, sg = a.cos(), a.sin(), b.cos(), b.sin(), g.cos(), g.sin()
    return torch.stack([vec(ca * cb, sa * cb, -sb), vec(-sa * cg + ca * sb * sg, ca * cg + sa * sb * sg, cb * sg), vec(sa * sg + ca * sb * cg, -ca * sg + sa * sb * cg, cb * cg)], -2)

def nodes(dtype, device):
    """the disc magnet as 120 points (physics.mjs quadrature(5, 12, 2)): radius .003, height .003"""
    z2 = [(-1 / math.sqrt(3), 1.), (1 / math.sqrt(3), 1.)]; out = []
    for i in range(5):
        for a in range(12):
            for z, _ in z2: out.append((.003 * math.sqrt((i + .5) / 5) * math.cos((a + .5) * math.pi / 6), .003 * math.sqrt((i + .5) / 5) * math.sin((a + .5) * math.pi / 6), .0015 * z))
    return torch.tensor(out, dtype=dtype, device=device)

def wearings(n, g=None, device='cpu', dtype=torch.float32, ranges=None):
    """n wearings drawn from RANGES (or a dict of changed ones)"""
    q = {**RANGES, **(ranges or {})}; r = lambda *s: torch.rand(n, *s, generator=g, device=device, dtype=dtype); u = lambda a, *s: (2 * r(*s) - 1) * a; z = lambda *s: torch.randn(n, *s, generator=g, device=device, dtype=dtype); w = {}
    w['palm'] = q['palm'][0] + (q['palm'][1] - q['palm'][0]) * r(); w['fingers'] = w['palm'] * (1 + u(q['fingers'])); w['wide'], w['thick'] = 1 + u(q['wide']), 1 + u(q['thick'])
    w['digits'] = (1 + u(q['digit'], 5, 1)) * (1 + u(q['bone'], 5, 3)); w['fan'] = u(q['fan'], 5)
    w['clock'], w['tilt'], w['slide'] = 180 + u(q['turn'], 5), u(q['tilt'], 5), u(q['slide'], 5); w['radius'] = (q['radius'][0] + u(q['radius'][1], 5)) * w['fingers'][:, None]; w['creep'] = u(q['creep'], 5); w['sign'] = -torch.ones(n, 5, device=device, dtype=dtype)
    spin = (q['chip'] + u(q['place_turn'])) * RAD - math.atan2(CHIP[1], CHIP[0]); til = q['place_tilt'] * RAD * r().sqrt(); az = 2 * math.pi * r(); w['D'] = device_from_hand(spin, til, az)
    place = vec(q['place'][0] + u(q['place_mm']), q['place'][1] + u(q['place_mm'])) / 1000 * w['palm'][:, None]
    w['centre'] = torch.cat([place, (.0185 * w['palm'] * w['thick'] + CHIP_Z + q['lift'] * r())[:, None]], 1)
    w['fix'] = (torch.eye(3, device=device, dtype=dtype) + q['fix'] * z(3, 3)) @ torch.linalg.inv(torch.tensor(STEEL, device=device, dtype=dtype))
    w['offset'], w['gain'] = u(q['offset'], 3), 1 + u(q['gain'], 3); w['nudge'] = q['nudge'][0] + (q['nudge'][1] - q['nudge'][0]) * r()
    lat, d = u(q['latitude']) * RAD, u(math.pi); B = 31 * (1 + 3 * lat.sin() ** 2).sqrt() * (1 + u(.15)); dip = torch.atan(2 * lat.tan()); w['earth'] = vec(B * dip.cos() * d.cos(), B * dip.cos() * d.sin(), -B * dip.sin())
    a, m, k = u(math.pi), q['metal'] * r(), u(1); h = (1 - k * k).sqrt(); w['metal'] = vec(m * h * a.cos(), m * h * a.sin(), m * k); w['wander'] = q['wander'] * r()
    w['wrist_amp'] = torch.tensor([160., 55, 50], device=device, dtype=dtype).expand(n, 3); w['wrist_f'], w['wrist_phase'] = .04 + .2 * r(3), 2 * math.pi * r(3); w['wrist_bias'] = torch.stack([360 * r() - 180, 0 * r(), 0 * r()], 1)
    on = (r() < q['walks']).to(dtype); w['gait_f'], w['gait_phase'], w['turn_f'] = .8 + .3 * r(), u(math.pi), .05 + .1 * r(); w['gait_amp'] = torch.stack([u(10), 5 + 25 * r(), u(12)], 1) * on[:, None]; w['turn_amp'] = (10 + 50 * r()) * on; w['shake'] = torch.where(on > 0, 1 + 2 * r(), torch.full_like(on, .4))
    w['stalls'] = torch.full_like(on, q['stalls']); w['noise'] = torch.full_like(on, .5); w['imu'] = torch.tensor([.07, .3, .004, .03], device=device, dtype=dtype)
    if 'joint' in q:                                                                             # drawn last, so everything else is as it would have been
        w['nudge'] = w['nudge'] * (r() >= q['unfelt']); per = torch.tensor(seat_map()[2], device=device, dtype=dtype); size = torch.cat([per[:3].pow(2).mean(0, keepdim=True).sqrt().expand(3, -1), per[3:].pow(2).mean(0, keepdim=True).sqrt().expand(3, -1)])
        w['push'] = per * q['joint'] * r(1, per.shape[1]) + q['aside'] * size * z(*per.shape)
    if 'rough' in q:
        lo, hi, K = TREMBLE; f = lo * (hi / lo) ** r(3, K); w['tremble_f'], w['tremble_phase'] = f, 2 * math.pi * r(3, K); w['tremble'] = (q['rough'][0] * (q['rough'][1] / q['rough'][0]) ** r())[:, None, None] * ROUGH / (2 * math.pi * f) / math.sqrt(K / 2)
    if 'lag' in q: w['lag'] = q['lag'][0] + (q['lag'][1] - q['lag'][0]) * r(); w['fade'], w['fade_time'] = q['fade'] * r(), 2 + 8 * r()                       # pushes that come late, and partly fade as flesh gives way
    return finish(w)

def device_from_hand(spin, til, az):
    c, q, x, y, cs, ss, o = til.cos(), til.sin(), az.cos(), az.sin(), spin.cos(), spin.sin(), torch.zeros_like(spin)
    T = torch.stack([vec(c + x * x * (1 - c), x * y * (1 - c), y * q), vec(x * y * (1 - c), c + y * y * (1 - c), -x * q), vec(-y * q, x * q, c)], -2)
    return torch.stack([vec(cs, ss, o), vec(-ss, cs, o), vec(o, o, o + 1)], -2) @ T

def finish(w):
    """what follows from the draws: where the chip and the second sensor sit, and every bone's length and root"""
    D, l = w['D'], math.hypot(*CHIP); at = lambda x, y: x * D[:, 0] + y * D[:, 1]; w['site'] = w['centre'] + at(*CHIP); w['site2'] = w['site'] + .014 * at(-CHIP[0] / l, -CHIP[1] / l)
    t = lambda v: torch.tensor(v, device=D.device, dtype=D.dtype); size = vec(w['palm'] * w['wide'], w['palm'], w['palm']); w['roots'] = t(ROOTS)[None] * size[:, None]; w['cmc'] = t(CMC)[None] * size
    w['len'] = t(LEN)[None] * (w['fingers'][:, None, None] * w['digits'][:, 1:]); w['tlen'] = t(TLEN)[None] * torch.stack([w['palm'], w['fingers'], w['fingers']], 1) * w['digits'][:, 0]; return w

def fingers_at(P, w):
    """the four fingers: points [...,4,4,3] and, for each ring, its bone's start, direction, normal and lateral. P [B,T,19]"""
    q = P[..., 3:].unflatten(-1, (4, 4)); yaw = (torch.tensor(FAN, device=P.device, dtype=P.dtype) + q[..., 3] + w['fan'][:, None, 1:]) * RAD; a = q[..., :3].cumsum(-1) * RAD
    s, c, ca, sa = yaw.sin()[..., None], yaw.cos()[..., None], a.cos(), a.sin(); tan = vec(s * ca, c * ca, sa); step = tan * w['len'][:, None, :, :, None]
    pts = torch.cat([torch.zeros_like(step[..., :1, :]), step.cumsum(-2)], -2) + w['roots'][:, None, :, None]
    s, c, ca, sa = s[..., 0], c[..., 0], ca[..., 1], sa[..., 1]; return pts, (pts[..., 1, :], tan[..., 1, :], vec(-s * sa, -c * sa, ca), vec(c, -s, torch.zeros_like(c)), w['len'][:, None, :, 1])

def ring(start, tan, normal, lateral, length, w, i, slide):
    """a ring's magnet: centre, axis, lateral. i: which fingers"""
    e = lambda k: w[k][:, None, i]; an, inc = (e('clock') * RAD)[..., None], (e('tilt') * RAD)[..., None]; rad = normal * an.cos() + lateral * an.sin(); lat = lateral * an.cos() - normal * an.sin()
    return start + tan * (length / 2 + slide / 1000)[..., None] - rad * (e('radius') / 1000)[..., None], (rad * inc.cos() + tan * inc.sin()) * e('sign')[..., None], lat

def _ease2(v, a, b): t = ((v - a) / (b - a)).clamp(0, 1); return t * t * (3 - 2 * t)
def _gap(a, b, c, d):
    """closest distance between segments ab and cd"""
    u, v, w = b - a, d - c, a - c; A, B, C, D, E = [(x * y).sum(-1) for x, y in ((u, u), (u, v), (v, v), (u, w), (v, w))]; den = A * C - B * B
    s = torch.where(den > 1e-14, ((B * E - C * D) / den.clamp(min=1e-14)).clamp(0, 1), torch.zeros_like(den)); t = (B * s + E) / C
    s = torch.where(t < 0, (-D / A).clamp(0, 1), torch.where(t > 1, ((B - D) / A).clamp(0, 1), s)); t = t.clamp(0, 1); return (w + u * s[..., None] - v * t[..., None]).norm(dim=-1)

def thumb_at(P, w, pts, steps=20, start=None):
    """the thumb, moved along its contact path until it no longer passes through the fingers (pts) or the palm: its points [B,T,4,3] and its ring's bone.
    Only the hands still touching go round again, so the cost follows the contacts. start: how far along the path each begins (0 to 1)"""
    B, N = P.shape[:2]; who = torch.arange(B, device=P.device)[:, None].expand(B, N).reshape(-1); P = P.reshape(-1, 19); ends = pts.reshape(-1, 4, 4, 3) if steps else None
    n, ip = P[:, 0], P[:, 2]; over = (P[:, 1] - 50).clamp(min=0); opp = P[:, 1] - over; pron = (42 + .6 * opp + .5 * n) * RAD; mcp = .8 * n + 1.5 * over; swing0, lift0, cp, sp = 40 - w['fan'][who, 0] - .55 * n, 8 + .6 * opp + over, pron.cos()[:, None], pron.sin()[:, None]
    size, wide = w['palm'][who], w['wide'][who]; finger_gap, palm_gap = .017 * w['fingers'][who], (.024 * w['palm'] * w['thick'])[who]; tl, cmc = w['tlen'][who], w['cmc'][who]
    def at(k, i, all_=True):
        sw, ab, r = (swing0[i] + 30 * k) * RAD, (lift0[i] + 20 * k) * RAD, (1 - .5 * k) * RAD; ca = ab.cos(); m = torch.stack([-sw.sin() * ca, sw.cos() * ca, ab.sin()], -1); h = torch.stack([m[:, 0], m[:, 1]], -1); hn = h.norm(dim=-1, keepdim=True)
        n0 = torch.cat([-h * m[:, 2:] / hn, hn], -1); to = torch.stack([-m[:, 1], m[:, 0], torch.zeros_like(k)], -1) / hn; to = torch.where(to[:, :1] < 0, -to, to); nn = n0 * cp[i] + to * sp[i]                       # the palm side of the thumb, and towards the fingers
        f1, f2 = (mcp[i] * r)[:, None], ((mcp[i] + ip[i]) * r)[:, None]; l = tl[i]; p1 = cmc[i] + m * l[:, :1]; t1 = m * f1.cos() + nn * f1.sin(); p2 = p1 + t1 * l[:, 1:2]; t2 = m * f2.cos() + nn * f2.sin(); p3 = p2 + t2 * l[:, 2:]
        return (m, nn, p1, p2, p3, t2, nn * f2.cos() - m * f2.sin()) if all_ else (p1, p2, p3)
    k = torch.zeros_like(n) if start is None else start.reshape(-1).to(n); i = torch.arange(len(n), device=P.device)
    for _ in range(steps):
        a, b, c = at(k[i], i, False); fa, fb = ends[i][:, :, :3].flatten(1, 2)[:, None], ends[i][:, :, 1:].flatten(1, 2)[:, None]
        worst = _gap(torch.stack([a, b], 1)[:, :, None], torch.stack([b, c], 1)[:, :, None], fa, fb).amin((1, 2)) - finger_gap[i]; q = torch.stack([a, b, c, (a + b) / 2, (b + c) / 2], 1); x, y = q[..., 0] / (size * wide)[i][:, None], q[..., 1] / size[i][:, None]
        worst = torch.minimum(worst, (q[..., 2] - palm_gap[i][:, None] * _ease2(x, -.040, -.032) * (1 - _ease2(x, .034, .042)) * _ease2(y, -.008, 0) * (1 - _ease2(y, .062, .070))).amin(1)); go = -worst > .0002
        i, worst = i[go], worst[go]
        if not len(i): break
        k[i] = (k[i] - worst / (.06 * size[i])).clamp(max=1)
    out = at(k, slice(None))
    m, nn, a, b, c, tan, normal = (x.reshape(B, N, 3) for x in out); return torch.stack([w['cmc'][:, None].expand(B, N, 3), a, b, c], 2), (b, tan, normal, cross(m, nn), w['tlen'][:, None, 2].expand(B, N))

FINGERS, THUMB = slice(1, 5), slice(0, 1); NEED = ('palm', 'fingers', 'wide', 'thick', 'fan', 'clock', 'tilt', 'slide', 'radius', 'sign', 'roots', 'cmc', 'len', 'tlen')
def rings(P, w, slide):
    """points of all five digits and all five ring magnets (centre, axis, lateral), each [B,T,5,...]"""
    pts, b = fingers_at(P, w); f = ring(*b, w, FINGERS, slide[..., 1:]); T, tb = thumb_at(P, w, pts); t = ring(*(x[:, :, None] for x in tb), w, THUMB, slide[..., :1]); return T, pts, [torch.cat([x, y], 2) for x, y in zip(t, f)]

def reach(P, w):
    """fingers stop where their magnet first meets the puck on the way from open: built.mjs stopAtPuck, the same twelve steps and four halvings.
    The four fingers do not depend on the thumb, so the slow part, the thumb, is worked out only for hands where it could come near the puck"""
    B, T, _ = P.shape; c = w['centre'][:, None, None]; still = w['slide'][:, None]; top = c[..., 2] + HEIGHT - CHIP_Z + MAG; N = 12; q = P[..., 3:].unflatten(-1, (4, 4))
    def scaled(l): return torch.cat([P[..., :3] * l[..., :1], torch.cat([q[..., :3] * l[..., 1:, None], q[..., 3:]], -1).flatten(-2)], -1)
    # where a finger's ring is when its bend is a share l of the pose's: only the first two bones matter, and the sideways angle does not change
    e = lambda k: w[k][:, None, 1:]; yaw = (torch.tensor(FAN, device=P.device, dtype=P.dtype) + q[..., 3] + e('fan')) * RAD; sy, cy = yaw.sin(), yaw.cos(); a1, a2 = q[..., 0] * RAD, (q[..., 0] + q[..., 1]) * RAD; l0, along, out = w['len'][:, None, :, 0], w['len'][:, None, :, 1] / 2 + still[..., 1:] / 1000, e('radius') / 1000
    down, side = out * (e('clock') * RAD).cos(), out * (e('clock') * RAD).sin(); rx, ry, rz = w['roots'][:, None].unbind(-1); near2, tz = (PUCK_R + MAG) ** 2, top
    def f_hits(l):
        """l: shares of the four fingers [B,T,4]"""
        u1, u2 = a1 * l, a2 * l; s2, c2 = u2.sin(), u2.cos(); far = l0 * u1.cos() + along * c2 + down * s2; x = rx + sy * far - cy * side - c[..., 0]; y = ry + cy * far + sy * side - c[..., 1]; return (rz + l0 * u1.sin() + along * s2 - down * c2 < tz) & (x * x + y * y < near2)
    def t_hits(l, who, k):
        """thumb of wearings who, readings k (flat), fingers as bent as l says"""
        x = scaled_at(l, who, k); out = torch.zeros(len(who), dtype=torch.bool, device=P.device)
        def at(i, steps):
            v = {a: b[who[i]] for a, b in w.items() if a in NEED}; y = x[i][:, None]; b = thumb_at(y, v, fingers_at(y, v)[0] if steps else None, steps)[1]; m = ring(*(z[:, :, None] for z in b), v, THUMB, v['slide'][:, None, :1])[0][:, 0, 0]; return m, ((m[:, :2] - c[who[i], 0, 0, :2]) ** 2).sum(-1)
        i = (at(torch.arange(len(who), device=P.device), 0)[1] < (PUCK_R + MAG + .015) ** 2).nonzero()[:, 0]          # touching the fingers moves a thumb away from the puck, so one that is far without them stays far
        if len(i): m, d = at(i, 20); out[i] = (m[:, 2] < top[who[i], 0, 0]) & (d < (PUCK_R + MAG) ** 2)
        return out
    def steps_at_once(who, k, N, most=2 ** 21):
        m = N - 3; s = torch.arange(4, N + 1, device=P.device, dtype=P.dtype)[:, None].expand(m, len(who)).reshape(-1, 1) / N; a, b = who.repeat(m), k.repeat(m); return torch.cat([t_hits(s[i:i + most].expand(-1, 5), a[i:i + most], b[i:i + most]) for i in range(0, len(s), most)]).view(m, -1)
    def scaled_at(l, who, k): y = P[who, k]; g = y[:, 3:].unflatten(-1, (4, 4)); return torch.cat([y[:, :3] * l[:, :1], torch.cat([g[..., :3] * l[:, 1:, None], g[..., 3:]], -1).flatten(-2)], -1)
    l = torch.ones(B, T, 5, device=P.device, dtype=P.dtype); done = torch.zeros_like(l, dtype=torch.bool)
    for n in range(N + 1):
        h = f_hits(torch.full_like(sy, n / N)) & ~done[..., 1:]; l[..., 1:] = torch.where(h, torch.full_like(l[..., 1:], max(0, n - 1) / N), l[..., 1:]); done[..., 1:] |= h
    who, k = torch.meshgrid(torch.arange(B, device=P.device), torch.arange(T, device=P.device), indexing='ij'); who, k = who.reshape(-1), k.reshape(-1); far = P[who, k, 0] > 12; who, k = who[far], k[far]              # a thumb held away never meets it
    if len(who):                                                                                 # nine steps (not the first third of its way) in one large job, and the first that meets the puck: a graphics card minds many small jobs
        hit = torch.zeros(N + 1, len(who), dtype=torch.bool, device=P.device); hit[4:] = steps_at_once(who, k, N); first = torch.where(hit.any(0), hit.long().argmax(0), torch.zeros_like(who)); h = first > 0; l[who[h], k[h], 0] = (first[h] - 1).to(P.dtype) / N; done[who[h], k[h], 0] = True
    d = .5 / N
    while d > .004:
        up = torch.where(done, (l + d).clamp(max=1), l); h = torch.zeros_like(done); h[..., 1:] = f_hits(up[..., 1:]); who, k = done[..., 0].nonzero(as_tuple=True)
        if len(who): h[who, k, 0] = t_hits(up[who, k], who, k)
        l = torch.where(done & ~h, up, l); d /= 2
    return scaled(l)

def field(ring_, site, point=False, _n={}):
    """the five magnets' field at a site [B,T,3], uT"""
    c, ax, lat = ring_; r = site[..., None, :] - c; oth = cross(ax, lat); q = torch.cat([dot(r, lat), dot(r, oth), dot(r, ax)], -1); key = (q.dtype, q.device)
    if key not in _n: _n[key] = nodes(*key)
    d = q[..., None, :] - (torch.zeros(1, 3, dtype=q.dtype, device=q.device) if point else _n[key]); i2 = 1 / (d * d).sum(-1); i3 = .1 * MOMENT / d.shape[-2] * i2 * i2.sqrt(); a = 3 * d[..., 2] * i2
    b = [(i3 * a * d[..., 0]).sum(-1), (i3 * a * d[..., 1]).sum(-1), (i3 * (a * d[..., 2] - 1)).sum(-1)]
    if MAGNETS is not None: m = MAGNETS.to(d)[:, None]; a = 3 * (d * m).sum(-1) * i2; b = [(i3 * (a * d[..., j] - m[..., j])).sum(-1) for j in range(3)]
    return (lat * b[0][..., None] + oth * b[1][..., None] + ax * b[2][..., None]).sum(-2)

def drift(B, T, n, tau, g, like):
    """noise that forgets itself over tau seconds, spread 1: [B,T,n]"""
    e = torch.randn(B, T, n, generator=g, device=like.device, dtype=like.dtype); h = math.exp(-1 / (HZ * tau)); k = min(T, int(8 * tau * HZ)); f = math.sqrt(1 - h * h) * h ** torch.arange(k - 1, -1, -1., device=like.device, dtype=like.dtype)
    e0 = torch.randn(B, k - 1, n, generator=g, device=like.device, dtype=like.dtype); x = torch.cat([e0, e], 1).transpose(1, 2).reshape(B * n, 1, -1); m = x.shape[-1]; F = torch.fft
    y = F.irfft(F.rfft(x, 2 * m) * F.rfft(f.flip(0), 2 * m), 2 * m)[..., k - 1:m]; return y.reshape(B, n, T).transpose(1, 2)

def bends(P):
    t = (P[..., 0] - 12) / 45; o = (P[..., 1] - 50).clamp(min=0) / 40; q = P[..., 3:].unflatten(-1, (4, 4)); return torch.cat([(t + o * (1 - t))[..., None], ((q[..., 0] - 4) / 66 + (q[..., 1] - 5) / 76) / 2], -1)

def wrist(w, t):
    """the hand from the world at times t [B,T]: [B,T,3,3]"""
    two = 2 * math.pi; e = lambda k: w[k][:, None]; att = e('wrist_bias') + e('wrist_amp') * (two * e('wrist_f') * t[..., None] + e('wrist_phase')).sin(); s = (two * e('gait_f') * t + e('gait_phase')).sin(); att = att + e('gait_amp') * s[..., None]
    if 'tremble' in w: att = att + (e('tremble') * (two * e('tremble_f') * t[..., None, None] + e('tremble_phase')).sin()).sum(-1)
    att = torch.cat([att[..., :1] + (e('turn_amp') * (two * e('turn_f') * t + e('gait_phase')).sin())[..., None], att[..., 1:]], -1); return rotation(*att.unbind(-1))

def pushed(P, w):
    """how far the fingers have pushed the puck: mm along x, y, z and degrees about them [B,T,6]"""
    joints, open_, per = seat_map(); k = lambda v: torch.tensor(v, device=P.device, dtype=P.dtype); q = P.clone(); q[..., 1] = q[..., 1].clamp(max=50); v = q[..., joints] - k(open_); v = (v @ k(per).T if 'push' not in w else v @ w['push'].transpose(-1, -2)) * w['nudge'][:, None, None]
    if 'lag' not in w: return v
    a, b, late, slow, out = (1 - (-1 / (HZ * w['lag'])).exp())[:, None], (1 - (-1 / (HZ * w['fade_time'])).exp())[:, None], v[:, 0], v[:, 0], []
    for t in range(v.shape[1]): late = late + a * (v[:, t] - late); slow = slow + b * (late - slow); out.append(late - w['fade'][:, None] * slow)
    return torch.stack(out, 1)

def held_back(lost):
    """for every reading, the last one before it that was not lost [B,T]"""
    return torch.where(lost, torch.zeros_like(lost, dtype=torch.long), torch.arange(lost.shape[1], device=lost.device)[None].expand_as(lost)).cummax(1).values

def stalled(X, share, g=None):
    """the stream stalls: the last sample repeats for 2 to 4 frames (a stall may begin inside another here, which built.mjs does not allow). share [B,1]: how often one begins"""
    r = torch.rand(*X.shape[:2], 2, generator=g, device=X.device, dtype=X.dtype); n = torch.where(r[..., 0] < share, 2 + (3 * r[..., 1]).floor(), torch.zeros_like(r[..., 0])); n[:, 0] = 0; lost = n > 0
    for k in (1, 2, 3): lost[:, k:] |= n[:, :-k] > k
    return X.gather(1, held_back(lost)[..., None].expand_as(X))

def render(P, w, g=None, start=None):
    """start [B]: seconds since each device was put on, when P is not a session's beginning (the rings have crept and the gyro has wandered by then)"""
    B, T, _ = P.shape; t = torch.arange(T, device=P.device, dtype=P.dtype)[None] / HZ; t = t if start is None else t + start[:, None]; e = lambda k: w[k][:, None]; rand = lambda *s: torch.randn(*s, generator=g, device=P.device, dtype=P.dtype)
    R = wrist(w, t)                                                                             # and what its gyro and accelerometer say
    skew = lambda M: vec(M[..., 1, 2] - M[..., 2, 1], M[..., 2, 0] - M[..., 0, 2], M[..., 0, 1] - M[..., 1, 0]); M = R[:, 1:] @ R[:, :-1].transpose(-1, -2); M = torch.cat([M[:, :1], M], 1); sk = skew(M); sn = sk.norm(dim=-1, keepdim=True) / 2
    th = torch.atan2(sn, (M.diagonal(dim1=-2, dim2=-1).sum(-1, keepdim=True) - 1) / 2); rate = sk * torch.where(th < 1e-6, torch.full_like(th, HZ / 2), th * HZ / (2 * sn.clamp(min=1e-9))) / RAD; gn, gb, gw, an = w['imu']
    gyro = rate + gb * rand(B, 1, 3) + gw * math.sqrt(1 / HZ) * rand(B, T, 3).cumsum(1) + gn * rand(B, T, 3); gyro = gyro if start is None else gyro + gw * start.sqrt()[:, None, None] * rand(B, 1, 3); accel = R[..., 2] * 9.81 + e('shake')[..., None] * drift(B, T, 3, .3, g, P) + an * rand(B, T, 3)
    # the puck, nudged by the fingers
    v = pushed(P, w)
    shift = v[..., :3] / 1000; a, b, c = (v[..., 3:] * RAD).unbind(-1); o, i = torch.zeros_like(a), torch.ones_like(a); m3 = lambda *r: torch.stack([vec(*x) for x in r], -2)
    S = m3((c.cos(), -c.sin(), o), (c.sin(), c.cos(), o), (o, o, i)) @ m3((b.cos(), o, b.sin()), (o, i, o), (-b.sin(), o, b.cos())) @ m3((i, o, o), (o, a.cos(), -a.sin()), (o, a.sin(), a.cos()))
    own = torch.cat([torch.zeros_like(shift[:, :1]), skew(S[:, 1:].transpose(-1, -2) @ S[:, :-1]) * HZ / 2 / RAD], 1); D0 = w['D'][:, None]; D = D0 @ S.transpose(-1, -2)
    place = lambda p: mv(S, (p - w['centre'])[:, None].expand(B, T, 3)) + e('centre') + shift; sites = [place(w['site']), place(w['site2'])]; gyro = mv(D, gyro) + mv(D0, own); accel = mv(D, accel)
    # the magnets, Earth and metal, through the puck's steel cell and the sensor
    slide = e('slide') + e('creep') * (t[..., None] / 60); thumb, pts, rg = rings(P, w, slide); gap = torch.stack([(s_[..., None, :] - rg[0]).norm(dim=-1).amin(-1) for s_ in sites]).amin(0); near = gap < .007
    F = field(rg, sites[0]); F = torch.where(near[..., None], field(rg, sites[0], point=True), F); F = F + mv(R, e('earth') + e('metal') + e('wander')[..., None] * drift(B, T, 3, 5, g, P))
    F = F.gather(1, held_back(gap <= .00601)[..., None].expand(B, T, 3))                    # closer than any field model holds: the last reading stays, not scored
    raw = mv(torch.tensor(STEEL, device=P.device, dtype=P.dtype), mv(D, F)) * e('gain') + e('offset'); n = ((raw + e('noise')[..., None] * rand(B, T, 3)) / COUNT).round(); rail = ((n <= -32768) | (n >= 32767)).any(-1, keepdim=True)
    X = torch.cat([mv(w['fix'][:, None], COUNT * n.clamp(-32768, 32767)), gyro, accel, rail.to(P.dtype)], -1)
    X = stalled(X, e('stalls'), g); tips = torch.cat([thumb[..., -1:, :], pts[..., -1, :]], 2) * 1000; return X, torch.cat([bends(P), P, tips.flatten(-2)], -1), ~near

# ---- movement: overlapping rules, each with its own timing ------------------------------------------------------------------------------------------------------------
# Three layers run at once and none waits for another: the whole hand (all fingers go somewhere together), each finger on its own, and how each finger's bend is shared
# between its joints. A slow fourth one turns the hand from together to independent and back. Where a layer goes next: an end (straight or curled), anywhere, or the
# session's own resting hand. Every session draws its own share of each, its own pace and its own looseness: KNOBS holds the ranges.
KNOBS = dict(pace=(.15, 2.5), ends=1., anywhere=1., rest=1., together=(.4, .3), slope=.12, loose=.07, follow=.3, joints=(.05, .3), rest_bend=(.15, .7), laid=.3, spread=1.)

def track(n, c, T, g, pace, value, like, K=160):
    """c channels a session, each going from target to target: least-jerk moves of its own pace, holds between. value(k) draws k targets a channel: [n,c,k]"""
    r = lambda *s: torch.rand(*s, generator=g, device=like.device, dtype=like.dtype); z = torch.randn(n, c, K, generator=g, device=like.device, dtype=like.dtype); d = (pace[:, None, None] * (.5 * z).exp()).clamp(.12, 4)
    h = torch.where(r(n, c, K) < .4, .3 * 20 ** r(n, c, K), .08 * 6.25 ** r(n, c, K)); start = (d + h).cumsum(-1) - d - h; v = value(K + 1); t = (torch.arange(T, device=like.device, dtype=like.dtype) / HZ).expand(n, c, T).contiguous()
    start = start - (start[..., 3:4] * r(n, c, 1)); k = (torch.searchsorted(start.contiguous(), t, right=True) - 1).clamp(0, K - 1); q = lambda x: x.gather(-1, k); a = v[..., :-1].gather(-1, k); return a + (v[..., 1:].gather(-1, k) - a) * ease(((t - q(start)) / q(d)).clamp(0, 1))

def movements(n, T, g=None, device='cpu', dtype=torch.float32, knobs=None):
    """n movements of T readings: joint degrees [n,T,19], starting with a second of open hand"""
    q = {**KNOBS, **(knobs or {})}; like = torch.zeros((), device=device, dtype=dtype); r = lambda *s: torch.rand(*s, generator=g, device=device, dtype=dtype); z = lambda *s: torch.randn(*s, generator=g, device=device, dtype=dtype); lohi = lambda k, *s: q[k][0] + (q[k][1] - q[k][0]) * r(*s)
    pace = q['pace'][0] * (q['pace'][1] / q['pace'][0]) ** r(n); share = (torch.tensor([q['ends'], q['anywhere'], q['rest']], device=device, dtype=dtype).log()[None] + 1.2 * z(n, 3)).softmax(1); rest = lohi('rest_bend', n, 1) + .06 * z(n, 5)
    def target(c, home):
        def draw(k):
            x = r(n, c, k); a, b = share[:, 0, None, None], share[:, :2].sum(1)[:, None, None]; return torch.where(x < a, (r(n, c, k) < .5).to(dtype) * 1.02 + .06 * z(n, c, k), torch.where(x < b, 1.1 * r(n, c, k), home[..., None] + .07 * z(n, c, k)))
        return draw
    def hand(k):                                                                                 # a whole-hand target: one bend, sloping across the fingers, a little loose
        b = target(1, rest.mean(1, keepdim=True))(k); at = torch.arange(5, device=device, dtype=dtype)[None, :, None] - 2.5; return b + q['slope'] * z(n, 1, k) * at + q['loose'] * z(n, 5, k) + .25 * z(n, 5, k) * (at < -2) + (rest - rest.mean(1, keepdim=True))[..., None]
    def one_clock(value):                                                                        # five channels that move at the same moments
        K = 160; v = value(K + 1).flatten(1, 1); s = track(n, 1, T, g, pace, lambda k: torch.arange(k, device=device, dtype=dtype).expand(n, 1, k).contiguous(), like, K); i = s.floor().long().clamp(0, K - 1); a = v.gather(-1, i.expand(n, 5, T)); return a + (v.gather(-1, (i + 1).expand(n, 5, T)) - a) * (s - i)
    whole = one_clock(hand); own = track(n, 5, T, g, pace * 1.5, target(5, rest), like)
    def turn(k): x = r(n, 1, k); return torch.where(x < q['together'][0], torch.ones_like(x), torch.where(x < sum(q['together']), torch.zeros_like(x), r(n, 1, k)))
    m = track(n, 1, T, g, 2 + 0 * pace, turn, like); f = m * whole + (1 - m) * own; e = q['follow'] * r(n, 1, 1); near = torch.stack([f[:, 2], (f[:, 1] + f[:, 3]) / 2, (f[:, 2] + f[:, 4]) / 2, f[:, 3]], 1); f = torch.cat([f[:, :1], f[:, 1:] + e * (near - f[:, 1:])], 1)
    sd = lohi('joints', n, 1, 1); d = track(n, 4, T, g, pace * 2, lambda k: sd * z(n, 4, k), like); tip = track(n, 4, T, g, pace * 2, lambda k: 4 * z(n, 4, k), like); side = track(n, 5, T, g, pace * 2, lambda k: torch.cat([q['spread'] * (2 * r(n, 1, k) - 1), 3 * z(n, 4, k)], 1), like)
    f4 = f[:, 1:]; mcp, pip = (4 + 66 * (f4 + d)).clamp(-10, 90), (5 + 76 * (f4 - d)).clamp(0, 110); dip = (.64 * pip + tip).clamp(0, 80); fan = torch.tensor([-9., -3, 5, 12], device=device, dtype=dtype)[None, :, None]; abd = (side[:, :1] * fan * (1 - .8 * f4.clamp(0, 1)) + side[:, 1:]).clamp(-15, 15)
    t = f[:, 0]; j = track(n, 3, T, g, pace * 2, lambda k: z(n, 3, k), like); laid = track(n, 1, T, g, 2 + 0 * pace, lambda k: (r(n, 1, k) < q['laid']).to(dtype) * (.4 + .6 * r(n, 1, k)), like)[:, 0]
    th = torch.stack([(12 + 45 * t + 6 * j[:, 0]).clamp(0, 57), (35 * t + 8 * j[:, 1] + 50 * laid * t.clamp(0, 1)).clamp(0, 90), (5 + 58 * t + 15 * j[:, 2]).clamp(0, 80)], 1)
    P = torch.cat([th, torch.stack([mcp, pip, dip, abd], 2).flatten(1, 2)], 1).transpose(1, 2); s = ease(((torch.arange(T, device=device, dtype=dtype) / HZ - 1) / .8).clamp(0, 1))[None, :, None]; o = torch.tensor(OPEN, device=device, dtype=dtype); return o + (P - o) * s

def deliberate(n, T, g=None, device='cpu', dtype=torch.float32, K=160):
    """hands people make on purpose, as the generator's widePose (linked) draws them: each finger straight, curled or free, often as its neighbour; all move at the same moments"""
    r = lambda *s: torch.rand(*s, generator=g, device=device, dtype=dtype); z = lambda *s: torch.randn(*s, generator=g, device=device, dtype=dtype); between = lambda lo, hi, *s: lo + (hi - lo) * r(*s); k = K + 1; like = torch.zeros((), device=device, dtype=dtype); x = r(n, k, 4); state = torch.where(x < .36, 0, torch.where(x < .70, 1, 2)); new = r(n, k, 4) > .4
    for f in range(1, 4): state[..., f] = torch.where(new[..., f], state[..., f], state[..., f - 1])
    pick = lambda *lohi: torch.gather(torch.stack([between(a, b, n, k, 4) for a, b in lohi]), 0, state[None])[0]; mcp, pip = pick((-6, 12), (62, 90), (-5, 85)), pick((0, 12), (80, 110), (5, 100)); fan = torch.tensor([-9., -3, 5, 12], device=device, dtype=dtype)
    abd = (torch.where(state == 1, .2, 1.) * between(-1, 1, n, k, 1) * fan + 3 * z(n, k, 4)).clamp(-15, 15); x = r(n, k); way = (x >= .3).long() + (x >= .5).long() + (x >= .75).long(); kinds = [((0, 18), (0, 22), (0, 18)), ((32, 60), (25, 50), (15, 80)), ((0, 34), (55, 90), (10, 75)), ((0, 60), (0, 90), (0, 80))]
    th = torch.gather(torch.stack([torch.stack([between(a, b, n, k) for a, b in q], -1) for q in kinds]), 0, way[None, ..., None].expand(1, n, k, 3))[0]; V = torch.cat([th, torch.stack([mcp, pip, (.64 * pip + 4 * z(n, k, 4)).clamp(0, 80), abd], -1).flatten(2)], -1); V[:, 0] = torch.tensor(OPEN, device=device, dtype=dtype)
    pace = .15 * (2.5 / .15) ** r(n); s = track(n, 1, T, g, pace, lambda m: torch.arange(m, device=device, dtype=dtype).expand(n, 1, m).contiguous(), like, K)[:, 0]; i = s.floor().long().clamp(0, K - 1)[..., None].expand(n, T, 19); a = V.gather(1, i); P = a + (V.gather(1, i + 1) - a) * (s[..., None] - i)
    o = torch.tensor(OPEN, device=device, dtype=dtype); return o + (P - o) * ease(((torch.arange(T, device=device, dtype=dtype) / HZ - 1) / .8).clamp(0, 1))[None, :, None]

def even_hands(n, k, g=None, device='cpu', dtype=torch.float32):
    """hands [n,k,19] in which all 243 patterns (each finger straight, part-way or curled) come equally often"""
    r = lambda *s: torch.rand(*s, generator=g, device=device, dtype=dtype); z = lambda *s: torch.randn(*s, generator=g, device=device, dtype=dtype); between = lambda lo, hi, *s: lo + (hi - lo) * r(*s); t_ = lambda v: torch.tensor(v, device=device, dtype=dtype)
    card = torch.cat([torch.randperm(243, generator=g, device=device) for _ in range(-(-n * k // 243))])[:n * k].view(n, k); level = torch.stack([card // 3 ** i % 3 for i in (4, 3, 2, 1, 0)], -1)
    lo, hi = t_([0., .25, .75])[level], t_([.25, .75, 1.1])[level]; f = lo + (hi - lo) * r(n, k, 5); t = f[..., :1].clamp(max=1); laid = (level[..., :1] == 2) & (r(n, k, 1) < .5)
    across = torch.stack([between(25, 57, n, k), between(55, 90, n, k), between(10, 75, n, k)], -1); th = torch.where(laid, across, torch.cat([12 + 45 * t, 35 * t + 6 * z(n, k, 1), 5 + 58 * t + 12 * z(n, k, 1)], -1)); th = torch.minimum(th.clamp(min=0), t_([57., 90, 80]))
    d, f4 = 12.5 * z(n, k, 4), f[..., 1:]; mcp, pip = (4 + 66 * f4 + d).clamp(-10, 90), (5 + 76 * f4 - d * 76 / 66).clamp(0, 110); abd = (between(-1, 1, n, k, 1) * t_([-9., -3, 5, 12]) * torch.where(level[..., 1:] == 2, .2, 1.) + 3 * z(n, k, 4)).clamp(-15, 15)
    V = torch.cat([th, torch.stack([mcp, pip, (.64 * pip + 4 * z(n, k, 4)).clamp(0, 80), abd], -1).flatten(2)], -1)
    return V

def evenly(n, T, g=None, device='cpu', dtype=torch.float32):
    """every hand: from any to any, as simcap-tests.py `every` draws them"""
    r = lambda *s: torch.rand(*s, generator=g, device=device, dtype=dtype); K = int(T / HZ / .5) + 2; V = even_hands(n, K + 1, g, device, dtype); V[:, 0] = torch.tensor(OPEN, device=device, dtype=dtype); move, hold = .2 * 7.5 ** r(n, K), .3 * (2 / .3) ** r(n, K)
    begin = 1 + (move + hold).cumsum(1) - move - hold; at = (torch.arange(T, device=device, dtype=dtype) / HZ).expand(n, T).contiguous(); i = (torch.searchsorted(begin.contiguous(), at, right=True) - 1).clamp(0, K - 1); s = ease(((at - begin.gather(1, i)) / move.gather(1, i)).clamp(0, 1))[..., None]
    i = i[..., None].expand(n, T, 19); a = V.gather(1, i); return a + (V.gather(1, i + 1) - a) * s

KINDS = dict(rules=movements, every=evenly, deliberate=deliberate)
def kind(name):
    """who makes a kind of movement: one of KINDS, or simcap_life's (kept apart, because what runs over all of KINDS must stay as it was)"""
    if name in KINDS: return KINDS[name]
    import simcap_life; return simcap_life.KINDS[name]

def hands(n, g, T=750, kinds=tuple(KINDS), device='cpu', at_once=192, edit=None, tell=False):
    """n half-minutes ready to train on: inputs, targets, scored (tell: and the wearings; edit: changes the movements first). The kinds take turns; of each, half begin with the open hand a device is put on with, and half two seconds
    into a movement, with the device worn for 2 to 30 seconds"""
    k = len(kinds); i = torch.arange(n, device=device); which, late = i % k, i // k % 2 == 1; P = torch.empty(n, T, 19, device=device)
    for j, name in enumerate(kinds): m = which == j; p = kind(name)(int(m.sum()), T + 50, g, device); P[m] = torch.where(late[m][:, None, None], p[:, 50:], p[:, :T])
    w = wearings(n, g, device); start = torch.where(late, 2 + 28 * torch.rand(n, generator=g, device=device), torch.zeros(n, device=device)); P = reach(edit(P) if edit else P, w); out = []
    for a in range(0, n, at_once): out.append(render(P[a:a + at_once], {q: (v[a:a + at_once] if q != 'imu' else v) for q, v in w.items()}, g, start[a:a + at_once]))
    X, Y, V = (torch.cat(o) for o in zip(*out)); return (X, Y, V.float(), w) if tell else (X, Y, V.float())
