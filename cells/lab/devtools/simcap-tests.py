"""The two fixed tests' hand motion (27 December 2026): paths for SIMCAP_MOTION of simcap-seqbench-gen.mjs, [R,1500,19] float32 joint degrees at 25 Hz.

  python3 -I devtools/simcap-tests.py every OUT.f32 [SESSIONS=240] [SEED=1]     every hand: all 243 patterns equally often, from any to any
  python3 -I devtools/simcap-tests.py ninapro FOLDER OUT.f32 [EACH=6]            people: Ninapro's glove recordings, EACH minutes a person

A pattern is each finger straight (bend under .25), part-way, or curled (over .75).
Ninapro calibrated kinematics (zenodo.org/records/3480074, CC BY 4.0; 77 people, 40 movements and grasps, 22-sensor CyberGlove II at 100 Hz). Its published angles disagree
between people (one joint reads -97 in one person's fist and +74 in another's), so the raw glove signal is used, in the glove's own sensor order, which the movements bear
out. Each person's own flat hand (movement 8) is 0 degrees and own fist (movement 6) FIST degrees: an assumption, the same for all. Thumb: the three sensors that stand for the
model's three joints, each rescaled from its 5 to 95 % range, as simcap-kinmus-convert.py does; indicative only. Tip joints follow the middle ones, as there.
Wrist movements (9 to 17 of the first exercise) are left out: the hand stays still in them. FOLDER holds SNN_E2.mat and SNN_E3.mat.
"""
import glob, json, sys
import numpy as np
HZ, T = 25, 1500; LIM = np.array([(0, 57), (0, 90), (0, 80)] + [(-10, 90), (0, 110), (0, 80), (-15, 15)] * 4, float); FIST = (80., 100.)
ease = lambda t: t ** 3 * (10 - 15 * t + 6 * t * t)
OPEN = np.array([14.25, 1.75, 7.9] + [7.3, 8.8, 7.35, 0] * 4)

def hand(levels, r):
    """joint degrees of a hand of this pattern (0 straight, 1 part-way, 2 curled: thumb to little), its bend drawn evenly inside the level"""
    lo, hi = np.array([(0, .25), (.25, .75), (.75, 1.1)]).T; f = r.uniform(lo[levels], hi[levels]); p = np.zeros(19); t = min(f[0], 1)
    laid = levels[0] == 2 and r.random() < .5                                                       # a curled thumb lies across the fingers half the time
    p[:3] = (r.uniform(25, 57), r.uniform(55, 90), r.uniform(10, 75)) if laid else (12 + 45 * t, 35 * t + 6 * r.normal(), 5 + 58 * t + 12 * r.normal())
    spread = r.uniform(-1, 1)
    for k in range(4):
        d = 12.5 * r.normal(); o = 3 + 4 * k; m, q = 4 + 66 * f[k + 1] + d, 5 + 76 * f[k + 1] - d * 76 / 66
        m, q = np.clip(m, -10, 90), np.clip(q, 0, 110); p[o:o + 4] = m, q, .64 * q + 4 * r.normal(), spread * (-9, -3, 5, 12)[k] * (.2 if levels[k + 1] == 2 else 1) + 3 * r.normal()
    return np.clip(p, LIM[:, 0], LIM[:, 1])

def every(n, seed):
    r = np.random.default_rng(seed); deck = []; out = np.zeros((n, T, 19)); logu = lambda a, b: a * (b / a) ** r.random()
    def card():
        if not deck: deck.extend(r.permutation(243))
        c = deck.pop(); return hand(np.array([c // 81 % 3, c // 27 % 3, c // 9 % 3, c // 3 % 3, c % 3]), r)
    for s in range(n):
        t0, a, b, d, h = 1., OPEN, card(), logu(.2, 1.5), logu(.3, 2)
        for k in range(T):
            t = k / HZ
            while t > t0 + d + h: t0 += d + h; a, b, d, h = b, card(), logu(.2, 1.5), logu(.3, 2)
            out[s, k] = a + (b - a) * ease(np.clip((t - t0) / d, 0, 1))
    return out

def person(folder, sid, each):
    import scipy.io as sio
    G, R = {}, {}
    for e in (2, 3):
        m = sio.loadmat(f'{folder}/S{sid:02d}_E{e}.mat'); n = min(len(m['glove']), len(m['restimulus'])); G[e] = m['glove'][:n].astype(float); R[e] = m['restimulus'][:n].ravel()
    fast = max(1, round(len(G[2]) / 86000))                                                         # the last ten people were recorded at 200 Hz: the first exercise lasts the same for all
    if fast > 1: G, R = {e: v[::fast] for e, v in G.items()}, {e: v[::fast] for e, v in R.items()}
    M, P = [4, 7, 11, 15], [5, 8, 12, 16]; flat, fist = (np.nanmedian(G[2][R[2] == k], 0) for k in (8, 6)); g = {}
    for q, deg in ((M, FIST[0]), (P, FIST[1])):
        for c in q: g[c] = deg / (fist[c] - flat[c])
    if min(fist[c] - flat[c] for c in M + P) < 20: return None, 'a finger sensor hardly moves'
    keep = R[2] <= 8; edge = np.cumsum(np.isin(R[2], range(9, 18)));                                 # up to the first wrist movement
    first = G[2][(edge == 0)]; K = np.concatenate([first, G[3]]); K = K[np.isfinite(K[:, M + P + [0, 2, 3]]).all(1)]
    lohi = lambda x: np.percentile(x, [5, 95]); out = np.zeros((len(K), 19))
    for j, (c, sign, a, b) in enumerate(((0, 1, 12, 57), (3, -1, 0, 35), (2, 1, 5, 63))): x = sign * K[:, c]; l, h = lohi(x); out[:, j] = a + (x - l) / max(h - l, 1e-6) * (b - a)
    for k, sl in enumerate((.52, .75, .52, .80)): o = 3 + 4 * k; out[:, o] = (K[:, M[k]] - flat[M[k]]) * g[M[k]]; out[:, o + 1] = (K[:, P[k]] - flat[P[k]]) * g[P[k]]; out[:, o + 2] = sl * out[:, o + 1]
    out = np.clip(out, LIM[:, 0], LIM[:, 1]); out = out[:len(out) // 4 * 4].reshape(-1, 4, 19).mean(1); at = np.linspace(0, len(out) - T, each).astype(int)
    return np.stack([out[a:a + T] for a in at]), f'{len(out) / HZ / 60:.0f} min'

if __name__ == '__main__':
    a = sys.argv[1:]
    if a[0] == 'every': P = every(int(a[2]) if len(a) > 2 else 240, int(a[3]) if len(a) > 3 else 1); who = None
    else:
        ids = sorted(int(f[-9:-7]) for f in glob.glob(a[1] + '/S*_E3.mat')); P, who = [], []; a = [a[0], a[2], *a[3:]]
        for i in ids:
            p, note = person(sys.argv[2], i, int(a[2]) if len(a) > 2 else 6); print(i, note)
            if p is not None: P.append(p); who += [i] * len(p)
        P = np.concatenate(P)
    P.astype('<f4').tofile(a[1]); json.dump(dict(kind=a[0], sessions=len(P), hz=HZ, seconds=60, **({'people': who} if who else {})), open(a[1][:-4] + '.json', 'w')); print(P.shape)
