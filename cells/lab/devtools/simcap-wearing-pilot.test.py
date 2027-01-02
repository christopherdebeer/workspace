"""python3 devtools/simcap-wearing-pilot.test.py MODEL.pt    the three-way pilot does what it says (about half a minute)"""
import importlib.util, os, sys, tempfile
import torch
HERE = os.path.dirname(os.path.abspath(__file__)); s = importlib.util.spec_from_file_location('w', f'{HERE}/simcap-wearing-pilot.py'); W = importlib.util.module_from_spec(s); s.loader.exec_module(W); L = W.L
gen = lambda n: torch.Generator().manual_seed(n); ok = lambda name, c: (print('ok  ' if c else 'FAIL', name), c or sys.exit(1))
P = L.movements(40, 750, gen(1)); Q = W.opened(P, gen(2)); b = L.bends(Q)
ok('after 9.2 s the path is untouched', torch.equal(P[:, 230:], Q[:, 230:]))
ok('it starts flat and passes through a fist', b[:, 0, 1:].abs().max() < .35 and b[:, :150, 1:].amax(1).min() > .8)
speed = lambda A: (A[:, 1:] - A[:, :-1]).abs().max()
ok('no jumps: under 25 degrees between readings in the opening, and joined without going faster than the movement itself does', speed(Q[:, :70]) < 25 and speed(Q) <= speed(P) + 1)
a, c = L.hands(24, gen(3), tell=True), L.hands(24, gen(3), edit=lambda P: W.opened(P, gen(4)), tell=True)
ok('with the opening: the same wearings, and the same hands later on', torch.equal(W.wearing(a[3]), W.wearing(c[3])) and (a[1][:, 300:, :5] - c[1][:, 300:, :5]).abs().max() < .02)
old = L.hands(24, gen(3)); ok('hands() without the new options is as before', all(torch.equal(x, y) for x, y in zip(old, a)))
with tempfile.TemporaryDirectory() as t:
    n, log = W.train(sys.argv[1], t, 1, 3, 3e-4, val_n=2, fit_n=240, weight=0.); same = all(torch.equal(x, y) for x, y in zip(n['control'].state_dict().values(), n['naming'].state_dict().values()))
    ok('naming with no weight is the control, bit for bit', same); ok('the opening arm differs', not torch.equal(n['control'].head[0].weight, n['opening'].head[0].weight)); ok('the fitted line names better than the average', log['naming']['steps'][0]['naming'] < 1)
    ok('checkpoints and the log are kept', all(os.path.exists(f'{t}/{q}') for q in ('control/step-003/aligned-1s-seed1-still.pt', 'naming/full-seed1.pt', 'log-seed1.json')))
