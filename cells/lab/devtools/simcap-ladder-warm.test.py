"""python3 devtools/simcap-ladder-warm.test.py: checks simcap-ladder-warm.py on made-up movement, in about a minute"""
import importlib.util, json, os, tempfile, numpy as np, torch
HERE = os.path.dirname(os.path.abspath(__file__)); s = importlib.util.spec_from_file_location('warm', f'{HERE}/simcap-ladder-warm.py'); W = importlib.util.module_from_spec(s); s.loader.exec_module(W); M = W.M; torch.set_num_threads(1); bad = 0
def ok(what, yes, *more):
    global bad; bad += not yes; print('ok ' if yes else 'BAD', what, *more, flush=True)

q = np.random.default_rng(0).normal(size=(6, 6)); C = q @ q.T * 1e-4; w, V = np.linalg.eigh(C); f = W.fairer(C); ok('fairer doubt: the surest ways become the least sure of themselves, and no way changes direction', np.allclose(V.T @ f @ V, np.diag(w ** .35), atol=1e-9) and (w ** .35 / w)[0] > (w ** .35 / w)[-1] > 1)

k = 1; _, b, z, gyro, told = next(M.sessions('strokes', 41, k, k + 1, T=150)); true = W.W.numbers(24, 41)[k].double().numpy(); t, d = W.tables(true); ok('the fit as 55 numbers gives the same tables as being told it', np.allclose(t[0], np.asarray(told[0]), atol=2e-3, equal_nan=True) and np.allclose(d[0], np.asarray(told[1]), atol=2e-3))
other = W.W.numbers(24, 41)[k + 1].double().numpy(); ok("another wearer's fit gives other readings", np.abs(W.reads(other, b) - W.reads(true, b)).mean() > 20)

W.magnet(); link = M.linked(); sure = np.eye(55) * 1e-6; X, e, u = W.taught(z, gyro, true, sure, 1, 4000, 5, link); Y, e2, _ = W.taught(z, gyro, other, sure, 1, 4000, 5, link); ok("taught the wearer's own fit it foresees the readings far better than taught another's", e > e2 + 1000, round(e), round(e2)); ok('and does not move from a fit it is sure of', np.abs(u - true).max() < .05)
y = z.clone(); y[100:] += 30; X2, *_ = W.taught(y, gyro, true, sure, 1, 4000, 5, link); ok('later readings change nothing before them', np.array_equal(X[:20], X2[:20]) and not np.array_equal(X[25], X2[25]))
tries = W.cold(z, gyro, 1, 1500, link, tries=2, passes=2); ok('from nothing: every try and every pass is there, and the tries differ', len(tries) == 2 and all(len(v) == 2 for v in tries) and tries[0][0][1] != tries[1][0][1])

at = tempfile.mktemp(suffix='.json'); json.dump(dict(sessions=[dict(session=k, fit=true.tolist()), dict(session=k + 1, broke=True)]), open(at, 'w')); os.environ['TAUGHT'] = at; glide = M.glide; M.glide = lambda z, t, d, g, s, n, *a, **o: glide(z, t, d, g, s, 3000, *a, **o)
r, lost = W.one_taught('strokes', 41, k), W.one_taught('strokes', 41, k + 1); M.glide = glide; os.remove(at); ok('a session is written as the scores read it', len(r['right']) == len(r['sure']) == len(r['moving']) == 100 and not r['broke']); ok('a warm-up that taught nothing counts as wrong throughout', lost['broke'] and set(lost['right']) == {'0'})
_, b, z, gyro, told = next(M.sessions('strokes', 41, k, k + 1, 2, T=150)); W.SENSORS = 2; t, d = W.tables(true); ok('two sensors: the fit as 55 numbers gives both their tables', t[0].shape[-1] == 6 and np.allclose(t[0], np.asarray(told[0]), atol=.05, equal_nan=True))
clean = z.clone(); z[60:90, 3:] = float('nan'); say = lambda z: W.F.follow(z, 2, 1., 20, told, 1, every=5, gyro=gyro); x, _, w, _, _ = say(z); at = (w[-1] / w[-1].sum()) @ x[-1]; y = clean.clone(); y[60:90, 3:] = 5000.
ok("today's search: a missing reading says nothing, and a wrong one does harm", np.abs(at - b[-1].numpy()).max() < .1 and say(z)[4][-1, 0] > say(y)[4][-1, 0] + 1000, np.abs(at - b[-1].numpy()).max().round(2))
W.SENSORS, W.LIMIT = 2, 'limit'; json.dump(dict(sessions=[dict(session=k, fit=true.tolist())]), open(at_ := tempfile.mktemp(suffix='.json'), 'w')); os.environ['TAUGHT'] = at_; M.glide = lambda z, t, d, g, s, n, *a, **o: glide(z, t, d, g, s, 3000, *a, **o); r = W.one_taught('strokes', 41, k); M.glide = glide; os.remove(at_); ok('two sensors with a limit: a taught session is marked', len(r['right']) == 100)
print('all fine' if not bad else f'{bad} BAD'); raise SystemExit(bool(bad))
