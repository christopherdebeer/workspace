"""Why does one sensor miss new movements? (31 December 2026; how it is read was written first, in static/simcap/2026-12-29-ladder-v1.md.) RECORDED as for simcap-ladder-moving.py, which makes the runs.

  python3 devtools/simcap-ladder-why.py gaps ONE.json HELD.json          in which poor sessions the true movement foresees the readings better than what the search found, as well, or worse
  python3 devtools/simcap-ladder-why.py other PEOPLE SESSION ...         two sensors told the wearer's own fit, then another wearer's: if the score did not fall, the truth would be leaking in
  python3 devtools/simcap-ladder-why.py again PEOPLE SESSION SEED free|held      one session with other random draws: how far does "foreseen" move by luck?
  SECOND=22.34,-10.04 python3 devtools/simcap-ladder-why.py board PEOPLE      a two-sensor board's chips: % of recorded readings past each limit, and how far the field moves between two readings taken a little apart
"""
import importlib.util, json, os, sys, numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
def load(name): s = importlib.util.spec_from_file_location(name, f'{HERE}/simcap-ladder-{name}.py'); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m

def gaps(one, held, scores, first=12, poor=50, line=10):
    """{session: held less free} for the sessions of new movement scoring `poor` or less, and the sessions the truth foresees better, as well and worse"""
    at = lambda run: {s['session']: s['foreseen'] for s in run['sessions']}; a, b = at(one), at(held); g = {k: b[k] - a[k] for k, v in scores.items() if k >= first and v <= poor}
    return g, [k for k in g if g[k] > line], [k for k in g if abs(g[k]) <= line], [k for k in g if g[k] < -line]

def follow(M, people, k, sensors, kept, seed, held=False, fit=None):
    """one session told a fit, its own unless another wearer's is named: (% right, how well the readings were foreseen)"""
    import torch
    _, b, z, gyro, tables = next(M.sessions('people', people, k, k + 1, sensors)); tables = tables if fit is None else next(M.sessions('people', people, fit, fit + 1, sensors))[4]
    X, seen = M.glide(z, *tables, gyro, seed, kept, 5, M.linked(), b.double() if held else None, still=.08); g = torch.Generator().manual_seed(seed); r = M.marks([M.answer(v, None, np.ones(len(v)), g) for v in X], b, k, 'people', 0., seen, 5)
    return 10. * sum(map(int, r['right'][54::5])), seen

def past(z, limits):
    """z [T,sensors,3]: % of readings where any axis of a sensor is past its limit, sensor by sensor"""
    return [round(100 * float((np.abs(z[:, j]).max(-1) > v).mean()), 1) for j, v in enumerate(limits)]
def apart(sessions, hz, ms):
    """how far each sensor's field moves in `ms` thousandths of a second, uT: the middle reading and the busiest tenth. sessions: a list of [T,sensors,3]"""
    v = np.concatenate([np.linalg.norm(np.diff(z, axis=0), axis=-1) for z in sessions]) * hz * ms / 1000; return [[round(float(q), 1) for q in np.quantile(v[:, j], [.5, .9])] for j in range(v.shape[1])]

if __name__ == '__main__':
    what, a = sys.argv[1], sys.argv[2:]
    if what == 'gaps':
        one, held = [json.load(open(f)) for f in a]; assert held['held'] and not one.get('held') and one['kept'] == held['kept']; v = load('score').scored(one); g, *kinds = gaps(one, held, dict(zip(v['sessions'], v['each'])))
        print({k: round(x) for k, x in g.items()}); [print(f'{n}: {k}') for n, k in zip(('the truth foresees better', 'as well', 'worse'), kinds)]
    else:
        import torch; torch.set_num_threads(1); M = load('moving'); people = int(a[0])
        if what == 'other':
            for k in map(int, a[1:]): print(k, 'own fit', follow(M, people, k, 2, 60000, 7 * k + 3), "another wearer's", follow(M, people, k, 2, 60000, 7 * k + 3, fit=(k + 5) % 24), flush=True)
        elif what == 'board':
            Z = [z.view(-1, 2, 3).numpy() for _, _, z, _, _ in M.sessions('people', people, 0, 24, 2)]; still = [z.view(-1, 2, 3).numpy() for _, _, z, _, _ in M.sessions('people', people, 0, 24, 2, noise=0.)]
            for name, at in (('daily', slice(0, 12)), ('new', slice(12, 24))):
                for how, v in M.LIMITS.items(): print(f'{name}: % of readings past the {how} limits', past(np.concatenate(Z[at]), v), 'sessions with any', [sum(past(z, v)[j] > 0 for z in Z[at]) for j in (0, 1)])
                for ms in (1, 10): print(f'{name}: the field moves in {ms} ms, uT, middle and busiest tenth', apart(still[at], M.HZ, ms))
        else: k, seed = int(a[1]), int(a[2]); print(k, seed, a[3], *follow(M, people, k, 1, 400000, seed * 1000003 + k, a[3] == 'held'))
