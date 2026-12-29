"""python3 devtools/simcap-modal.test.py      the Modal job from end to end with Modal itself played by this machine (nothing is sent, nothing is paid), about a minute
1. every file handed to the GPU's machine is the file on the volume, byte for byte, and the model is the one trained from the volume directly   2. a slow rehearsal stops before any GPU is started
3. a piece that goes missing stops the run rather than training on less   4. a job that makes its hands as it trains runs, times itself, and brings back every pass
5. a magnet judge is trained, the magnets are looked for with it, and that can be done again by itself
6. a job Modal loses goes on from its last pass and ends as the same model; one of our own errors is not tried again"""
import json, pathlib, re, sys, tempfile, types
H = pathlib.Path(__file__).resolve().parent; T = pathlib.Path(tempfile.mkdtemp()); calls = []; brought = {}
class Any:                                   # an image or a volume: whatever is asked of it, itself
    def __getattr__(self, _): return lambda *a, **k: self
def function(**kw):
    def wrap(f):
        def starmap(args, order_outputs=True, return_exceptions=False):
            for a in list(args):
                calls.append(f.__name__)
                try: yield f(*a)
                except Exception as e:
                    if not return_exceptions: raise
                    yield e
        def remote(*a): calls.append(f.__name__); return f(*a)
        return types.SimpleNamespace(starmap=starmap, remote=remote, limits=kw)          # as Modal's own: not a plain function, and it has no __name__
    return wrap
fake = types.ModuleType('modal'); fake.is_local = lambda: True; fake.Image = fake.Volume = Any(); fake.App = lambda n: types.SimpleNamespace(function=function, local_entrypoint=lambda: lambda f: f); sys.modules['modal'] = fake
src = re.sub(r"'(?=/(data|tmp)/)", f"'{T}", (H / 'simcap-modal.py').read_text()).replace("'cuda'", "'cpu'").replace("trainer().pace('cpu', batch=job['batch'])", "trainer().pace('cpu', (6,), 6, 16)").replace('PIECES, SLOWEST = 160,', 'PIECES, SLOWEST = 7,')
M = types.ModuleType('job'); M.__file__ = str(H / 'simcap-modal.py'); exec(compile(src, 'simcap-modal.py', 'exec'), M.__dict__)
job = dict(name='tiny', polarities=['aligned'], sensors=[1], sessions=dict(train=24, val=4, test=4), seconds=32, epochs=2, batch=8, lr=1e-3, still_weight=.3, seeds=[1], puck='real', poses='linked', fit='worn', place='strap', hand='own', hidden=16)
(T / 'job.json').write_text(json.dumps(job)); R = M.runner(); key = R.data_key(job, 'aligned'); rm = M.shutil.rmtree
def keep(d, **k): brought.update({f.name: f.read_bytes() for f in pathlib.Path(d).iterdir()}); rm(d, **k)
M.shutil = types.SimpleNamespace(rmtree=keep); M.main(str(T / 'job.json'), str(T / 'out'))
kept = {f.name: f.read_bytes() for f in (T / 'data' / key).iterdir()}; assert kept == brought and len(kept) > 7, 'files differ'
import torch
R.train(job, 'aligned', 1, 1, str(T / 'data' / key), str(T / 'direct'), 'cpu', str(T / 'models2')); a, b = [torch.load(p, map_location='cpu', weights_only=False)['state'] for p in (T / 'out/tiny/aligned-1s-seed1-still.pt', T / 'direct/aligned-1s-seed1-still.pt')]
assert all(torch.equal(a[k], b[k]) for k in a); print('ok 1: the same files, the same model')
clock = M.time; calls.clear(); n = [0.]
def tick(): n[0] += 100; return n[0]
M.time = types.SimpleNamespace(time=tick, sleep=clock.sleep)
try: M.main(str(T / 'job.json'), str(T / 'out2')); raise AssertionError('it went on')
except SystemExit as e: assert 'before any GPU' in str(e)
assert 'train' not in calls; M.time = clock; print('ok 2: a slow rehearsal starts no GPU')
try: M.bring(key, str(T / 'short'), len(kept) + 1, 1); raise SystemExit('it went on with less')
except AssertionError as e: print('ok 3: a missing file stops it:', e)

net = M.trainer().B15.Net(16); start = T / 'data/models/old/aligned-1s-seed1'; start.mkdir(parents=True); torch.save(dict(state=net.state_dict(), stats=[[20.] * 19, [20.] * 19, [10.] * 15, [30.] * 15], log=[dict(epoch=15)]), start / 'full-16.pt')
job = {'name': 'livetiny', 'live': 'pace', 'seeds': [1], 'passes': 2, 'steps': 2, 'batch': 6, 'make': 12, 'lr': 1e-3, 'warm': .1, 'kinds': ['rules', 'every', 'deliberate'], 'limit': 4400, 'val': 1, 'from': 'old/aligned-1s-seed{seed}/full-16.pt'}
for how in ('pace', 'train'): (T / 'job2.json').write_text(json.dumps({**job, 'live': how, 'name': how})); calls.clear(); M.main(str(T / 'job2.json'), str(T / 'out3')); assert 'generate' not in calls
p = json.loads((T / 'out3/pace/summary.json').read_text())['pace']; assert p['L4']['finite'] and p['A10']['start 1']['log'] == dict(epoch=15), p
assert sorted(f.name for f in (T / 'out3/train').iterdir()) == ['aligned-1s-seed1-pass-01.pt', 'aligned-1s-seed1-pass-02.pt', 'aligned-1s-seed1-still.pt', 'aligned-1s-seed1.json', 'summary.json']; print('ok 4: hands made as it trains')

torch.save(dict(torch.load(start / 'full-16.pt', weights_only=False), opt=torch.optim.AdamW(net.parameters()).state_dict()), start / 'full-16.pt'); judge = {**job, 'name': 'judge', 'live': 'train', 'magnets': 'any', 'reuse': 2, 'slide': dict(steps=2, pool=6, check=6, batch=6, starts=['random-free', 'built-axis'])}
for how in ('train', 'slide'): (T / 'job3.json').write_text(json.dumps({**judge, 'live': how})); calls.clear(); M.main(str(T / 'job3.json'), str(T / f'out4-{how}')); assert calls == dict(train=['train_live', 'slide_live'], slide=['slide_live'])[how], calls
a, b = (json.loads((T / f'out4-{how}/judge/slide-seed1.json').read_text()) for how in ('train', 'slide')); assert a['magnets'] == b['magnets'] and len(a['check']) == 2 and (T / 'out4-train/judge/aligned-1s-seed1-pass-02.pt').exists(); print('ok 5: the judge, and the search with it')

class InternalFailure(Exception): pass          # what Modal raises when it has lost a job
whole, made = M.trainer, []
def lose(error):
    def f():                                     # the first machine is taken away while it writes its second pass
        m = whole(); put = m.put; made.append(1); first = len(made) == 1
        def broken(x, p):
            if first and p.endswith('pass-02.pt'): raise error
            put(x, p)
        m.put = broken; return m
    return f
M.trainer = lose(InternalFailure('Server has lost track of input')); (T / 'job4.json').write_text(json.dumps({**job, 'live': 'train', 'name': 'lost'})); calls.clear(); M.main(str(T / 'job4.json'), str(T / 'out5'))
a, b = (torch.load(T / p / 'aligned-1s-seed1-still.pt', weights_only=False)['state'] for p in ('out5/lost', 'out3/train')); assert calls == ['train_live'] * 2 and all(torch.equal(a[k], b[k]) for k in a), calls
made.clear(); M.trainer = lose(ValueError('ours')); (T / 'job4.json').write_text(json.dumps({**job, 'live': 'train', 'name': 'ours'})); calls.clear()
try: M.main(str(T / 'job4.json'), str(T / 'out6')); raise AssertionError('it went on')
except SystemExit as e: assert calls == ['train_live'], calls
print('ok 6: a job Modal loses goes on from its last pass')
