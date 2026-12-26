"""python3 devtools/simcap-checkpoints.test.py [an older simcap-seqbench-train.py]      small models on a CPU, about a minute
1. every default leaves the trainer as it was (given an older copy: the same weights, bit for bit)   2. a run stopped part way and started again ends on the same weights
3. a branch starts from the model it is given, whatever is in its own data   4. a job with branches, end to end, through simcap-built-run.py"""
import json, os, subprocess, sys, tempfile, time
from concurrent.futures import ThreadPoolExecutor
import torch
H = os.path.dirname(os.path.abspath(__file__)); T = tempfile.mkdtemp(); TR = f'{H}/simcap-seqbench-train.py'
GEN = dict(SIMCAP_RIG='built', SIMCAP_POLARITY='aligned', SIMCAP_PUCK='real', SIMCAP_POSES='linked', SIMCAP_FIT='worn', SIMCAP_PLACE='strap', SIMCAP_HAND='own')
for split, a, n in (('train', 0, 12), ('val', 0, 4), ('test', 0, 4)): subprocess.run(['node', '--no-warnings', f'{H}/simcap-seqbench-gen.mjs', split, str(a), str(n), f'{T}/d', '32'], check=True, env={**os.environ, **GEN}, stdout=subprocess.DEVNULL)
def go(out, tr=TR, passes=4, wait=True, **e):
    os.makedirs(os.path.dirname(f'{T}/{out}'), exist_ok=True)
    p = subprocess.Popen([sys.executable, tr, f'{T}/d', f'{T}/{out}.json', 'still', str(passes)], stdout=open(f'{T}/{out}.log', 'w'), stderr=subprocess.STDOUT, env={**os.environ, 'THREADS': '1', 'SIMCAP_HIDDEN': '24', 'SIMCAP_BATCH': '2', 'SIMCAP_STILL_WEIGHT': '3', **{k: str(v) for k, v in e.items()}})
    if wait: assert p.wait() == 0, open(f'{T}/{out}.log').read()[-2000:]
    return p
W = lambda f: torch.load(f'{T}/{f}', map_location='cpu', weights_only=False)['state']; same = lambda a, b: all(torch.equal(a[k], b[k]) for k in a)
def old():
    if len(sys.argv) < 2: return 'not compared with an older trainer'
    go('old', sys.argv[1]); assert same(W('old-still.pt'), W('plain-still.pt')); a, b = [json.load(open(f'{T}/{f}.json')) for f in ('old', 'plain')]; assert a['results'] == b['results'] and [r['train_loss'] for r in a['trainingLogs']['still']] == [r['train_loss'] for r in b['trainingLogs']['still']]; return 'the older trainer gives the same weights and scores'
def stopped():
    p = go('cut', wait=False, SIMCAP_KEEP=f'{T}/k/cut')
    while not os.path.exists(f'{T}/k/cut/pass-02.pt'): assert p.poll() is None; time.sleep(.01)
    p.kill(); p.wait(); go('cut', SIMCAP_KEEP=f'{T}/k/cut'); assert 'going on after pass' in open(f'{T}/cut.log').read(); go('whole', SIMCAP_KEEP=f'{T}/k/whole')
    a, b = [torch.load(f'{T}/k/{r}/last.pt', weights_only=False) for r in ('cut', 'whole')]; assert same(a['state'], b['state']) and same(a['state'], W('k/whole/pass-04.pt')) and [r['train_loss'] for r in a['log']] == [r['train_loss'] for r in b['log']]
    assert sorted(os.listdir(f'{T}/k/whole')) == ['full-04.pt', 'last.pt', 'pass-01.pt', 'pass-02.pt', 'pass-03.pt', 'pass-04.pt']; r = b['log'][-1]; assert set(r['val_parts']) == {'bend', 'shape', 'steady'} and 0 <= r['val_all5'] <= 1
    bad = go('cut2', wait=False, SIMCAP_KEEP=f'{T}/k/cut', SIMCAP_LR=1e-3); assert bad.wait() != 0          # another run's folder is never mixed up with this one
    json.dump([dict(name='still-there', lr=0, epochs=1), dict(name='steady', still_weight=.3, epochs=2, lr=1e-3, warm=.1), dict(name='mixed', mix='wide=.8,random=.1,sparse=.1', epochs=1, whole=2, **{'from': f'{T}/k/whole/pass-02.pt'})], open(f'{T}/b.txt', 'w'))
    go('br', SIMCAP_KEEP=f'{T}/k/br', SIMCAP_FROM=f'{T}/k/whole/pass-04.pt', SIMCAP_BRANCHES=f'{T}/b.txt'); s = W('k/whole/pass-04.pt'); assert same(W('br@still-there-still.pt'), s); assert not same(W('br@steady-still.pt'), s)
    assert torch.load(f'{T}/br@mixed-still.pt', weights_only=False)['stats'] == torch.load(f'{T}/k/whole/pass-02.pt', weights_only=False)['stats']; assert os.path.exists(f'{T}/k/br/steady/last.pt')
    go('alone', passes=2, SIMCAP_KEEP='', SIMCAP_FROM=f'{T}/k/whole/pass-04.pt', SIMCAP_STILL_WEIGHT=.3, SIMCAP_LR=1e-3, SIMCAP_WARM=.1); assert same(W('alone-still.pt'), W('br@steady-still.pt')); return 'stopped and started again: the same weights; branches start where told, and equal the same run made alone'
def job():
    j = dict(name='t', polarities=['aligned'], sensors=[1], sessions=dict(train=6, val=2, test=2), seconds=32, epochs=1, batch=2, lr=.002, still_weight=3, seeds=[1], puck='real', poses='linked', fit='worn', place='strap', hand='own', hidden=24)
    json.dump(j, open(f'{T}/j1.json', 'w')); json.dump({**j, 'name': 'u', 'from': 't/aligned-1s-seed{seed}/last.pt', 'branches': [dict(name='a'), dict(name='b', still_weight=.3)]}, open(f'{T}/j2.json', 'w'))
    for f in ('j1', 'j2'): r = subprocess.run([sys.executable, f'{H}/simcap-built-run.py', f'{T}/{f}.json', f'{T}/out', '2'], env={**os.environ, 'THREADS': '1'}, capture_output=True, text=True); assert r.returncode == 0, r.stdout[-1500:] + r.stderr[-1500:]
    s = json.load(open(f'{T}/out/u/b/summary.json')); assert s['branch'] == 'b' and len(s['arms']) == 1 and os.path.exists(f'{T}/out/u/b/aligned-1s-seed1-still.pt') and os.path.exists(f'{T}/out/u/b/aligned-1s-seed1.sessions.json') and os.path.exists(f'{T}/out/models/u/aligned-1s-seed1/b/last.pt'); return 'a job with branches runs end to end'
with ThreadPoolExecutor(3) as ex:
    a = ex.submit(go, 'plain'); b, c = ex.submit(stopped), ex.submit(job); a.result(); print(old()); print(b.result()); print(c.result())
print('ok')
