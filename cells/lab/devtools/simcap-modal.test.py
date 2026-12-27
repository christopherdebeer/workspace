"""python3 devtools/simcap-modal.test.py      the Modal job from end to end with Modal itself played by this machine (nothing is sent, nothing is paid), about a minute
1. every file handed to the GPU's machine is the file on the volume, byte for byte, and the model is the one trained from the volume directly   2. a slow rehearsal stops before any GPU is started
3. a piece that goes missing stops the run rather than training on less"""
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
        f.starmap = starmap; f.limits = kw; return f
    return wrap
fake = types.ModuleType('modal'); fake.is_local = lambda: True; fake.Image = fake.Volume = Any(); fake.App = lambda n: types.SimpleNamespace(function=function, local_entrypoint=lambda: lambda f: f); sys.modules['modal'] = fake
src = re.sub(r"'(?=/(data|tmp)/)", f"'{T}", (H / 'simcap-modal.py').read_text()).replace("'cuda'", "'cpu'").replace('PIECES, SLOWEST = 160,', 'PIECES, SLOWEST = 7,')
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
