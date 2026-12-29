"""What does the motion sensor give a trained model: the wrist's turns, or the fingers pushing the puck? (29 December 2026, after Astra's review.) No training.

  python3 devtools/simcap-imu.py OUT.json MODEL.pt [HALF_MINUTES=96]

In the simulator a bending finger nudges the puck through the palm, and the motion sensor feels that. The same movements and wearings are read again with parts of it taken away:
  motion sensor   whole; without what the fingers do to it; held still (no turning, one constant pull of gravity)
  surroundings    as they are; without Earth, metal and their drift, so that there is nothing the wrist's turns could help to subtract
The magnetometer is the same in all three. Score: % of readings, after 11 seconds, with all five fingers within .2; every hand, and our three kinds of training movement.
  a rougher wrist the turning sensor also gets small quick turns, so that it strays from a smooth path by ROUGH deg/s at the median: 7 is the calmest of our six real recordings with a
                  moving hand (`rough` below; they go up to 60), the simulated wrist sitting still has 2 and walking 21
Taking a part away is not the same as never having had it: the model may read stillness as 'no finger moved'. So this says what the model leans on, not what the part is worth.
"""
import importlib.util, json, os, sys
import numpy as np, torch
HERE = os.path.dirname(os.path.abspath(__file__)); s = importlib.util.spec_from_file_location('tell', HERE + '/simcap-tell.py'); M = importlib.util.module_from_spec(s); s.loader.exec_module(M); L = M.L
ROUGH = (7, 25)
def rough(t, g, h=.12):
    """how far each turning rate is from the straight line between the ones about h seconds before and after, deg/s: t [T] seconds, g [T,3] deg/s"""
    a, b = np.searchsorted(t, t - h), np.searchsorted(t, t + h); i = np.flatnonzero((a > 0) & (b < len(t) - 1)); p, q = t[i] - t[a[i]], t[b[i]] - t[i]; k = (p > .06) & (p < .18) & (q > .06) & (q < .18); i, p, q = i[k], p[k, None], q[k, None]; return np.linalg.norm(g[i] - (g[a[i]] * q + g[b[i]] * p) / (p + q), axis=1)

def cases(P, w, seed):
    r = lambda w: L.render(P, w, torch.Generator().manual_seed(seed)); quiet = {**w, 'earth': w['earth'] * 0, 'metal': w['metal'] * 0, 'wander': w['wander'] * 0}; out = {}; apart = r({**w, 'nudge': w['nudge'] * 0})[0][..., 3:9]
    for where, v in (('as it is', w), ('nothing around', quiet)):
        X, Y, ok = r(v); still = torch.cat([X[..., 3:6] * 0, X[..., 6:9].mean(1, keepdim=True).expand(-1, X.shape[1], 3)], -1)
        for name, imu in (('whole', X[..., 3:9]), ('without the fingers', apart), ('held still', still)): out[f'{where}, {name}'] = torch.cat([X[..., :3], imu, X[..., 9:]], -1)
    X, Y, ok = r(w); shake = L.drift(*X.shape[:2], 3, .15, torch.Generator().manual_seed(seed + 1), X); one = np.median(np.concatenate([rough(np.arange(X.shape[1]) / L.HZ, x.numpy()) for x in shake]))
    for q in ROUGH: out[f'as it is, a wrist rough by {q}'] = torch.cat([X[..., :3], X[..., 3:6] + shake * q / one, X[..., 6:]], -1)
    return out, Y[..., :5], ok, apart
if __name__ == '__main__':
    out, path, n = sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 96; torch.set_num_threads(int(os.environ.get('OMP_NUM_THREADS', 1))); net, scale, _ = M.model(path); g = torch.Generator().manual_seed(52000); res = {}
    for kind, move in (('every hand', lambda k: L.evenly(k, 750, g)), ('training movements', lambda k: torch.cat([m(k // 3, 750, g) for m in L.KINDS.values()]))):
        hit, seen, felt = {}, 0, []
        for a in range(0, n, 24):
            w = L.wearings(24, g); P = L.reach(move(24), w); X, Y, ok, apart = cases(P, w, a); ok[:, :275] = False; seen += int(ok.sum()); felt.append((X['as it is, whole'][..., 3:6] - apart[..., :3]).norm(dim=-1)[ok])
            for k, x in X.items(): hit[k] = hit.get(k, 0) + int((((net(x / scale)[0] - Y).abs().amax(-1) < .2) & ok).sum())
        f = torch.cat(felt); res[kind] = dict(right={k: round(100 * v / seen, 1) for k, v in hit.items()}, fingers_turn_the_puck=dict(zip(('half the time over', 'a tenth of the time over'), [round(float(f.quantile(q)), 1) for q in (.5, .9)]))); print(kind, res[kind], flush=True)
    json.dump(res, open(out, 'w'), indent=1)
