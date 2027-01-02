"""Step 5 of the ladder (static/simcap/2026-12-29-ladder-v1.md), scored by the rule written before it was run.

  python3 devtools/simcap-ladder-score.py OUT.json RUN.json ...        RUN.json as simcap-ladder-moving.py writes them; RECORDED as there, for the people

Main score: all five fingers within .2, once a second, from the 11th second to the 20th. Beside it, five times a second over the same seconds: while a finger moves, while three or more do, and how often an answer is wrong yet at least 95 % sure.
"""
import importlib.util, json, os, sys, numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); ONCE, OFTEN = slice(54, None, 5), slice(50, None)          # of the 100 answers of a session, five a second

def spread(x, seed=0): x = np.asarray(x, float); d = np.random.default_rng(seed).choice(x, (20000, len(x))).mean(1); return [round(float(np.quantile(d, q)), 1) for q in (.025, .975)]
def digits(s): return np.array([int(c) for c in s], float)
def share(on, of): return round(100 * float(on[of].mean()), 1) if of.any() else None

def scored(run):
    """a run's numbers: each session's main score, their mean, and what is shown beside it. A session that took too long or broke down is wrong throughout"""
    lost = lambda s: s.get('late') or 'right' not in s; S = sorted(run['sessions'], key=lambda s: s['session']); right = np.stack([np.zeros(100) if lost(s) else digits(s['right']) for s in S]); sure = np.stack([np.zeros(100) if lost(s) else np.array(s['sure'], float) for s in S]); going = np.stack([np.zeros(100) if lost(s) else np.array(s['moving'], float) for s in S])
    each = 100 * right[:, ONCE].mean(1); r, m, q = right[:, OFTEN], going[:, OFTEN], sure[:, OFTEN]; wrong = r == 0
    return dict(sessions=[s['session'] for s in S], each=[round(float(v), 1) for v in each], score=round(float(each.mean()), 1), between=spread(each), moving=share(r, m >= 1), three=share(r, m >= 3), still=share(r, m == 0), wrong_yet_sure=round(100 * float((wrong & (q >= .95)).mean()), 1), of_the_wrong_sure=share(q >= .95, wrong), late=sum(bool(lost(s)) for s in S), minutes=round(float(np.median([s['seconds'] for s in S])) / 60, 1))

def one_hand(hands):
    """hands [sessions, answers, 5]: how often the single hand that is right most often would be right, session by session. It is chosen knowing the answers"""
    h = np.asarray(hands, float); flat = h.reshape(-1, 5); near = lambda c: (np.abs(flat[None] - c[:, None]) < .2).all(-1); best = flat[near(flat).sum(1).argmax()]
    for size in (.1, .05, .025):                                                                            # and then nudged for as long as that helps
        while True:
            c = np.clip(best + size * np.array(np.meshgrid(*[[-1, 0, 1]] * 5)).reshape(5, -1).T, 0, 1); n = near(c).sum(1); k = n.argmax()
            if n[k] <= near(best[None]).sum(): break
            best = c[k]
    return 100 * near(best[None])[0].reshape(h.shape[:2]).mean(1), best

def verdict(found, told, single):
    """the rule: found and told are lists of runs' numbers, fit not told and told; single each session's score for one hand chosen with hindsight"""
    def clear(v): gain = np.array(v['each']) - single; return v['score'] >= 60 and gain.mean() >= 15 and spread(gain)[0] > 0
    if any(clear(v) for v in found): return 'passes'
    if any(v['score'] >= 40 for v in found) or any(clear(v) for v in told): return 'partly'
    return 'fails'

if __name__ == '__main__':
    s = importlib.util.spec_from_file_location('moving', f'{HERE}/simcap-ladder-moving.py'); M = importlib.util.module_from_spec(s); s.loader.exec_module(M); out = {}
    for f in sys.argv[2:]:
        run = json.load(open(f)); v = scored(run); kind = run['moves']; single = one_hand([M.move(kind, k, 10 * run['people'] + k)[4::5].numpy()[ONCE] for k in v['sessions']])[0]; gain = np.array(v['each']) - single; key = f"{run['search']}, {kind}, fit {'told' if run['told'] else 'taught by a warm-up' if run.get('warm') else 'not told'}" + (', two sensors' if run['sensors'] == 2 else '') + ({True: ', a real range', 'limit': ', a real range', 'careful': ', a careful range', 'wide': ', a wide second chip'}.get(run.get('limit'), '')) + (', held to the truth' if run.get('held') else '') + {None: '', 'build': ', a hand made differently', 'joints': ', joints that do not bend together'}.get(run.get('unlike'), f", unlike {run.get('unlike')}")
        out[key] = {**{n: bool(run.get(n)) for n in ('warm', 'held')}, 'limit': run.get('limit') or False, 'second': run.get('second'), 'unlike': run.get('unlike'), **{k: run[k] for k in ('search', 'moves', 'people', 'told', 'sensors', 'kept', 'knobs')}, **v, 'one_hand': round(float(single.mean()), 1), 'more_than_one_hand': round(float(gain.mean()), 1), 'gain_between': spread(gain)}; print(key, {k: w for k, w in out[key].items() if k in ('score', 'between', 'moving', 'three', 'still', 'wrong_yet_sure', 'of_the_wrong_sure', 'late', 'minutes', 'one_hand', 'gain_between')}, len(v['sessions']), 'sessions')
    ppl = [v for v in out.values() if v['moves'] == 'people' and v['sensors'] == 1 and not v['warm'] and not v['held']]          # a warm-up is no part of the rule, and a search held to the truth is no result
    whole = [v for v in ppl if len(v['sessions']) == 24]
    first = [v for v in whole if not v['told']]
    if first: print('on people:', verdict(first, [v for v in whole if v['told']], one_hand([M.move('people', k, 0)[4::5].numpy()[ONCE] for k in range(24)])[0]))
    else: print('no verdict yet: it needs all 24 sessions of people with the fit not told')
    json.dump(out, open(sys.argv[1], 'w'), indent=1)
