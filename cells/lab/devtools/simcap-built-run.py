"""Generate built-device data (SIMCAP_RIG=built) and train one- and two-sensor models on it. Same code everywhere:
a Mac (SIMCAP_DEVICE=mps), any machine with a GPU (cuda), CPU, or Modal through devtools/simcap-modal.py.

python3 devtools/simcap-built-run.py JOB.json OUT_DIR [workers]

Job: {"name", "polarities": ["aligned","random"], "sensors": [1,2], "sessions": {"train","val","test"}, "seconds": 60,
      "epochs", "batch", "lr", "still_weight", "seeds": [1,2,3], "puck": "real" (optional: SIMCAP_PUCK),
      "setup": "all" (optional: SIMCAP_SETUP), "without": "stalls" (optional: SIMCAP_WITHOUT), "seat": "pose" (optional: SIMCAP_SEAT), "poses": "wide" or "linked" (optional: SIMCAP_POSES),
      "fit": "worn" (optional: SIMCAP_FIT), "pace": "wide" (optional: SIMCAP_PACE), "place": "thumbward" (optional: SIMCAP_PLACE), "hand": "own" (or "any"; optional: SIMCAP_HAND), "hidden": 384 (optional: GRU width, 192), "beta": .5 (optional: SIMCAP_BETA), "tell": "setup" (optional: SIMCAP_TELL),
      "mix", "whole", "warm", "pick" (optional: SIMCAP_MIX, _WHOLE, _WARM, _PICK in simcap-seqbench-train.py),
      "first": {"train": 51200} (optional: number of the first session, for hands no earlier run has seen),
      "from": "<job>/aligned-1s-seed{seed}/still.pt" (optional: go on from a kept model, not from nothing),
      "branches": [{"name", "why", and any of still_weight, mix, whole, beta, epochs, lr, warm, from}] (optional: several from one start, on data loaded once)}.
Checkpoints: <models>/<job>/<arm>[/<branch>]/pass-NN.pt after every pass, full-NN.pt every fifth, last.pt to go on from. Every arm of a polarity trains and is tested on the same
sessions; <arm>.sessions.json has each test session's median error, for paired comparisons.
"""
import glob, hashlib, json, os, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor
HERE = os.path.dirname(os.path.abspath(__file__)); GEN = f'{HERE}/simcap-seqbench-gen.mjs'; SHARD = 20

def data_key(job, pol):
    """changes whenever the generator, the simulator or the data settings change, so stale data is never reused"""
    h = hashlib.sha256(json.dumps([pol, job['sessions'], job['seconds']] + ([job['puck']] if job.get('puck') else []) + (['setup', job['setup']] if job.get('setup') else []) + (['without', job['without']] if job.get('without') else []) + (['seat', job['seat']] if job.get('seat') else []) + (['poses', job['poses']] if job.get('poses') else []) + (['fit', job['fit']] if job.get('fit') else []) + (['pace', job['pace']] if job.get('pace') else []) + (['place', job['place']] if job.get('place') else []) + (['hand', job['hand']] if job.get('hand') else []) + (['first', job['first']] if job.get('first') else []), sort_keys=True).encode()); d = f'{HERE}/../client/simcap'
    for f in [GEN, f'{HERE}/data/hand-prior-kinmus.json'] + ([f'{d}/seat-maps.mjs'] if job.get('seat') else []) + [f'{d}/{n}' for n in ('pose.mjs', 'physics.mjs', 'single.mjs', 'imu.mjs', 'trajectory.mjs', 'estimate.mjs', 'model.js', 'puck.mjs', 'built.mjs')]: h.update(open(f, 'rb').read())
    return f'{pol}-{h.hexdigest()[:12]}'

def shards(job, pol):
    return [(pol, split, b + a, min(SHARD, n - a), job['seconds'], job.get('puck', ''), job.get('setup', ''), job.get('without', ''), job.get('seat', ''), job.get('poses', ''), job.get('fit', ''), job.get('pace', ''), job.get('place', ''), job.get('hand', '')) for split, n in job['sessions'].items() for b in [job.get('first', {}).get(split, 0)] for a in range(0, n, SHARD)]

def generate(shard, out):
    pol, split, first, count, sec, puck, setup, without, seat, poses, fit, pace, place, hand = shard
    if os.path.exists(f'{out}/{split}-{first:04d}.json'): return 0.       # the .json is written last: a finished shard
    t = time.time(); subprocess.run(['node', '--no-warnings', GEN, split, str(first), str(count), out, str(sec)], check=True, stdout=subprocess.DEVNULL,
                                    env={**os.environ, 'SIMCAP_RIG': 'built', 'SIMCAP_POLARITY': pol, 'SIMCAP_PUCK': puck, 'SIMCAP_SETUP': setup, 'SIMCAP_WITHOUT': without, 'SIMCAP_SEAT': seat, 'SIMCAP_POSES': poses, 'SIMCAP_FIT': fit, 'SIMCAP_PACE': pace, 'SIMCAP_PLACE': place, 'SIMCAP_HAND': hand}); return time.time() - t

def piece(data, k, n):
    """every n-th file of a data folder, from the k-th, by name"""
    return {os.path.basename(f): open(f, 'rb').read() for f in sorted(glob.glob(f'{data}/*'))[k::n]}

def arms(job):
    return [(p, n, s) for p in job['polarities'] for s in job['seeds'] for n in job['sensors']]

def per_session(data, pred):
    """median flexion error of each test session and finger, over the frames the trainer scores"""
    import numpy as np                      # here, not at the top: the machine that launches a Modal run has no numpy
    metas = sorted(glob.glob(f'{data}/test-*.json')); T = json.load(open(metas[0]))['sessions'][0]['T']; r = lambda e, t, n: np.concatenate([np.fromfile(m[:-5] + e, t).reshape(-1, T, n) for m in metas])
    Y, V = r('.Y.f32', '<f4', 39)[..., :5], r('.valid.u8', 'u1', 1)[..., 0] > 0; V[:, :25] = False; P = np.fromfile(pred, '<f4').reshape(len(Y), T, 44)[..., :5]
    A = np.abs(P - Y); bins = [slice(max(25, a), a + 125) for a in range(0, T, 125)]          # by_time: 5 s bins from the session's start
    med = lambda e: round(float(np.median(e)), 4) if len(e) else None
    return [dict(all=med(A[i][V[i]]), fingers=np.round(np.median(A[i][V[i]], 0), 4).tolist(), by_time=[med(A[i][b][V[i][b]]) for b in bins]) if V[i].any() else None for i in range(len(Y))]

def train(job, pol, sensors, seed, data, out, device, models=None):
    """one model, or with job['branches'] one a branch: a row, or a list of rows. models: the folder checkpoints are kept in (<models>/<job>/<arm>/) and "from" is looked up in"""
    models = os.path.abspath(models or f'{os.path.dirname(os.path.abspath(out))}/models'); arm = f'{pol}-{sensors}s-seed{seed}'
    os.makedirs(out, exist_ok=True); res = f'{out}/{pol}-{sensors}s-seed{seed}.json'; assert sensors in (1, 2)
    env = {**os.environ, 'SIMCAP_DEVICE': device, 'SIMCAP_BATCH': str(job['batch']), 'SIMCAP_LR': str(job['lr']), 'SIMCAP_STILL_WEIGHT': str(job['still_weight']),
           'SIMCAP_TRAIN_SEED': str(seed), 'SIMCAP_EXTRA': 'ref14' if sensors == 2 else '', 'SIMCAP_HIDDEN': str(job.get('hidden', 192)), 'SIMCAP_BETA': str(job.get('beta', 0)), 'SIMCAP_TELL': job.get('tell', ''),
           'SIMCAP_KEEP': f"{models}/{job['name']}/{arm}", 'SIMCAP_MIX': job.get('mix', ''), 'SIMCAP_WHOLE': str(job.get('whole', 0)), 'SIMCAP_WARM': str(job.get('warm', .3)), 'SIMCAP_PICK': job.get('pick', 'median')}
    at = lambda f: f'{models}/{f}'.replace('{seed}', str(seed)); branches = job.get('branches')
    if job.get('from'): env['SIMCAP_FROM'] = at(job['from']); assert os.path.exists(env['SIMCAP_FROM']), env['SIMCAP_FROM']
    if branches: env['SIMCAP_BRANCHES'] = f'{out}/branches.txt'; json.dump([{**b, **({'from': at(b['from'])} if 'from' in b else {})} for b in branches], open(env['SIMCAP_BRANCHES'], 'w'))
    t = time.time(); subprocess.run([sys.executable, f'{HERE}/simcap-seqbench-train.py', data, res, 'still', str(job['epochs'])], check=True, env=env)
    if not branches: return row(res, data, pol, sensors, seed, device, t)
    return [dict(row(res.replace('.json', f"@{b['name']}.json"), data, pol, sensors, seed, device, t), branch=b['name']) for b in branches]

def row(res, data, pol, sensors, seed, device, t):
    j = json.load(open(res)); log = j['trainingLogs']['still']; a = j['results']['still']['all']
    json.dump(per_session(data, res.replace('.json', '-still.pred.f32')), open(res.replace('.json', '.sessions.json'), 'w'))
    return dict(polarity=pol, sensors=sensors, seed=seed, device=device, seconds=round(time.time() - t), epoch_seconds=sorted(e['seconds'] for e in log)[len(log) // 2], epochs=len(log),
                median=a['median'], p90=a['p90'], perFinger=a['perFingerMedian'], coverage2sd=a['coverage2sd'], prior=j['results']['prior']['all']['median'])

def summarise(job, rows, d, **more):
    """summary.json; a job with branches gets a folder for each, laid out like a job of its own, so the plots and scores work on it"""
    json.dump(dict(job=job, **more, arms=rows), open(f'{d}/summary.json', 'w'), indent=1)
    for b in sorted({r['branch'] for r in rows if 'branch' in r}):
        os.makedirs(f'{d}/{b}', exist_ok=True); json.dump(dict(job=job, branch=b, **more, arms=[r for r in rows if r.get('branch') == b]), open(f'{d}/{b}/summary.json', 'w'), indent=1)
        for f in glob.glob(f'{d}/*@{b}[.-]*'): os.replace(f, f'{d}/{b}/' + os.path.basename(f).replace(f'@{b}', ''))

if __name__ == '__main__':
    job = json.load(open(sys.argv[1])); out = sys.argv[2]; w = int(sys.argv[3]) if len(sys.argv) > 3 else os.cpu_count(); dev = os.environ.get('SIMCAP_DEVICE', 'cpu'); rows = []
    for pol in job['polarities']:
        d = f'{out}/data/{data_key(job, pol)}'; t = time.time()
        with ThreadPoolExecutor(w) as ex: list(ex.map(lambda s: generate(s, d), shards(job, pol)))
        print(pol, 'data', round(time.time() - t), 's', flush=True)
        for p, n, s in arms(job):
            if p == pol: got = train(job, pol, n, s, d, f"{out}/{job['name']}", dev, f'{out}/models'); rows += got if isinstance(got, list) else [got]; print(got, flush=True)
    summarise(job, rows, f"{out}/{job['name']}")
