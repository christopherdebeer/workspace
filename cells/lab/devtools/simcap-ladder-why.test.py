"""python3 devtools/simcap-ladder-why.test.py"""
import importlib.util, os
s = importlib.util.spec_from_file_location('why', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'simcap-ladder-why.py')); W = importlib.util.module_from_spec(s); s.loader.exec_module(W)
run = lambda *seen: dict(sessions=[dict(session=k, foreseen=v) for k, v in enumerate(seen, 10)])
g, better, same, worse = W.gaps(run(-100, -100, -100, -100, -100, -100), run(-500, -500, -60, -95, -140, -500), {10: 0, 11: 0, 12: 50, 13: 20, 14: 0, 15: 60})          # daily activities and good sessions are left out
assert (better, same, worse) == ([12], [13], [14]) and g == {12: 40, 13: 5, 14: -40}, (g, better, same, worse)
import numpy as np
z = np.zeros((4, 2, 3)); z[1, 0, 2] = -1700; z[2:, 1, 0] = 2500; assert W.past(z, (1600, 2457)) == [25., 50.] and W.past(z, (3000, 4915)) == [0., 0.]
ramp = np.zeros((11, 2, 3)); ramp[:, 1, 0] = 4 * np.arange(11); assert W.apart([ramp, ramp], 25, 10) == [[0., 0.], [1., 1.]], W.apart([ramp, ramp], 25, 10)          # 4 uT a reading, 25 readings a second: 1 uT in 10 ms
print('all fine')
