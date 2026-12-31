"""python3 devtools/simcap-ladder-score.test.py"""
import importlib.util, os, numpy as np
s = importlib.util.spec_from_file_location('score', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'simcap-ladder-score.py')); S = importlib.util.module_from_spec(s); s.loader.exec_module(S)
def session(k, right, sure=.5, moving=0): return dict(session=k, right=right, sure=[sure] * 100, moving=[moving] * 100, seconds=60)
def run(*sessions): return dict(sessions=list(sessions))

# only seconds 11 to 20 count, once a second, at the end of each
v = S.scored(run(session(0, '1' * 50 + '0' * 50), session(1, '0' * 50 + '1' * 50))); assert v['each'] == [0, 100] and v['score'] == 50
once = ''.join('1' if i >= 54 and i % 5 == 4 else '0' for i in range(100)); assert S.scored(run(session(0, once)))['score'] == 100 and S.scored(run(session(0, once)))['still'] == 20
# too long, or broken down, is wrong throughout
v = S.scored(run(session(0, '1' * 100), dict(session=1, late=True, seconds=5400))); assert v['score'] == 50 and v['late'] == 1
# wrong yet sure: of all answers, and of the wrong ones
v = S.scored(run(session(0, '0' * 100, .99), session(1, '0' * 100, .5), session(2, '1' * 100, .99), session(3, '1' * 100, .5))); assert v['wrong_yet_sure'] == 25 and v['of_the_wrong_sure'] == 50
# what is moving is told apart
v = S.scored(run(session(0, '1' * 100, moving=4), session(1, '0' * 100, moving=0))); assert v['moving'] == v['three'] == 100 and v['still'] == 0

# the best single hand: two thirds of these hands are near one place, and it is found
g = np.random.default_rng(0); hands = g.uniform(0, 1, (6, 10, 5)); hands[:4] = [.3, .6, .5, .8, .2] + g.uniform(-.18, .18, (4, 10, 5)); each, best = S.one_hand(hands); assert each[:4].mean() > 95 and np.abs(best - [.3, .6, .5, .8, .2]).max() < .06, (each, best)

# the rule
many = lambda x: dict(each=[x] * 24, score=x); one = np.full(24, 25.)
assert S.verdict([many(61)], [], one) == 'passes' and S.verdict([many(59)], [many(59)], one) == 'partly' and S.verdict([many(39)], [many(61)], one) == 'partly' and S.verdict([many(39)], [many(59)], one) == 'fails' and S.verdict([many(39), many(70)], [], one) == 'passes'
assert S.verdict([many(61)], [], np.full(24, 50.)) == 'partly'                 # not 15 points more than one hand
print('all fine')
