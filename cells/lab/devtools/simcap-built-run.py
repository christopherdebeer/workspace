"""Generate built-device data (SIMCAP_RIG=built) and train one- and two-sensor models on it. Same code everywhere:
a Mac (SIMCAP_DEVICE=mps), any machine with a GPU (cuda), CPU, or Modal through devtools/simcap-modal.py.

python3 devtools/simcap-built-run.py JOB.json OUT_DIR [workers]

Job: {"name", "polarities": ["aligned","random"], "sensors": [1,2], "sessions": {"train","val","test"}, "seconds": 60,
      "epochs", "batch", "lr", "still_weight", "seed"}. Both sensor counts train on the same sessions.
"""
import hashlib, json, os, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor
HERE = os.path.dirname(os.path.abspath(__file__)); GEN = f'{HERE}/simcap-seqbench-gen.mjs'; SHARD = 20

def data_key(job, pol):
    """changes whenever the generator, the simulator or the data settings change, so stale data is never reused"""
    h = hashlib.sha256(json.dumps([pol, job['sessions'], job['seconds']], sort_keys=True).encode()); d = f'{HERE}/../client/simcap'
    for f in [GEN, f'{HERE}/data/hand-prior-kinmus.json'] + [f'{d}/{n}' for n in ('pose.mjs', 'physics.mjs', 'single.mjs', 'imu.mjs', 'trajectory.mjs', 'estimate.mjs', 'model.js')]: h.update(open(f, 'rb').read())
    return f'{pol}-{h.hexdigest()[:12]}'

def shards(job, pol):
    return [(pol, split, a, min(SHARD, n - a), job['seconds']) for split, n in job['sessions'].items() for a in range(0, n, SHARD)]

def generate(shard, out):
    pol, split, first, count, sec = shard
    if os.path.exists(f'{out}/{split}-{first:04d}.json'): return 0.       # the .json is written last: a finished shard
    t = time.time(); subprocess.run(['node', '--no-warnings', GEN, split, str(first), str(count), out, str(sec)], check=True, stdout=subprocess.DEVNULL,
                                    env={**os.environ, 'SIMCAP_RIG': 'built', 'SIMCAP_POLARITY': pol}); return time.time() - t

def train(job, pol, sensors, data, out, device):
    os.makedirs(out, exist_ok=True); res = f'{out}/{pol}-{sensors}s.json'; assert sensors in (1, 2)
    env = {**os.environ, 'SIMCAP_DEVICE': device, 'SIMCAP_BATCH': str(job['batch']), 'SIMCAP_LR': str(job['lr']), 'SIMCAP_STILL_WEIGHT': str(job['still_weight']),
           'SIMCAP_TRAIN_SEED': str(job['seed']), 'SIMCAP_EXTRA': 'ref14' if sensors == 2 else ''}
    t = time.time(); subprocess.run([sys.executable, f'{HERE}/simcap-seqbench-train.py', data, res, 'still', str(job['epochs'])], check=True, env=env)
    j = json.load(open(res)); log = j['trainingLogs']['still']; a = j['results']['still']['all']
    return dict(polarity=pol, sensors=sensors, device=device, seconds=round(time.time() - t), epoch_seconds=sorted(e['seconds'] for e in log)[len(log) // 2], epochs=len(log),
                median=a['median'], p90=a['p90'], perFinger=a['perFingerMedian'], coverage2sd=a['coverage2sd'], prior=j['results']['prior']['all']['median'])

if __name__ == '__main__':
    job = json.load(open(sys.argv[1])); out = sys.argv[2]; w = int(sys.argv[3]) if len(sys.argv) > 3 else os.cpu_count(); dev = os.environ.get('SIMCAP_DEVICE', 'cpu'); rows = []
    for pol in job['polarities']:
        d = f'{out}/data/{data_key(job, pol)}'; t = time.time()
        with ThreadPoolExecutor(w) as ex: list(ex.map(lambda s: generate(s, d), shards(job, pol)))
        print(pol, 'data', round(time.time() - t), 's', flush=True)
        for n in job['sensors']: rows.append(train(job, pol, n, d, f"{out}/{job['name']}", dev)); print(rows[-1], flush=True)
    json.dump(dict(job=job, arms=rows), open(f"{out}/{job['name']}/summary.json", 'w'), indent=1)
