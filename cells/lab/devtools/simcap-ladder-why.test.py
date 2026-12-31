"""python3 devtools/simcap-ladder-why.test.py"""
import importlib.util, os
s = importlib.util.spec_from_file_location('why', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'simcap-ladder-why.py')); W = importlib.util.module_from_spec(s); s.loader.exec_module(W)
run = lambda *seen: dict(sessions=[dict(session=k, foreseen=v) for k, v in enumerate(seen, 10)])
g, better, same, worse = W.gaps(run(-100, -100, -100, -100, -100, -100), run(-500, -500, -60, -95, -140, -500), {10: 0, 11: 0, 12: 50, 13: 20, 14: 0, 15: 60})          # daily activities and good sessions are left out
assert (better, same, worse) == ([12], [13], [14]) and g == {12: 40, 13: 5, 14: -40}, (g, better, same, worse)
print('all fine')
