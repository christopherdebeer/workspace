"""devtools/simcap-built-run.py on Modal: data on many cheap CPU containers, one GPU per model.

modal run devtools/simcap-modal.py --job devtools/simcap-jobs/current.json --out OUT_DIR

Credentials: `modal token set` on a Mac, or MODAL_TOKEN_ID / MODAL_TOKEN_SECRET (the simcap-train workflow). Never in the
repo. Every function has a time limit and no retries, so a stuck run stops by itself.
A job with "live" makes its hands as it trains (simcap-live-train.py): no data is made or moved, one GPU per model. "live": "pace" only times it, on two kinds of GPU.
With "slide" in the job, the best magnets are looked for with each finished model (simcap-judge.py); "live": "slide" does only that, with models already there.
"""
import importlib.util, json, os, pathlib, shutil, time
import modal

LAB = pathlib.Path(__file__).resolve().parent.parent if modal.is_local() else pathlib.Path('/lab')
base = (modal.Image.debian_slim(python_version='3.12').apt_install('curl', 'ca-certificates')
        .run_commands('curl -fsSL https://deb.nodesource.com/setup_22.x | bash -', 'apt-get install -y nodejs').pip_install('numpy'))
def code(image):
    return (image.add_local_dir(LAB / 'client/simcap', '/lab/client/simcap').add_local_dir(LAB / 'devtools/data', '/lab/devtools/data')
            .add_local_file(LAB / 'devtools/simcap-seqbench-gen.mjs', '/lab/devtools/simcap-seqbench-gen.mjs')
            .add_local_file(LAB / 'devtools/simcap-setup-vector.mjs', '/lab/devtools/simcap-setup-vector.mjs')
            .add_local_file(LAB / 'devtools/simcap-seqbench-train.py', '/lab/devtools/simcap-seqbench-train.py')
            .add_local_file(LAB / 'devtools/simcap-built-run.py', '/lab/devtools/simcap-built-run.py'))
app = modal.App('simcap-train'); vol = modal.Volume.from_name('simcap-data', create_if_missing=True)
GPU = os.environ.get('SIMCAP_GPU', 'L4')

def runner():
    spec = importlib.util.spec_from_file_location('run', LAB / 'devtools/simcap-built-run.py'); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); return m

@app.function(image=code(base), volumes={'/data': vol}, cpu=1.0, memory=1024, timeout=900, max_containers=40)
def generate(shard, key):
    vol.reload(); s = runner().generate(tuple(shard), f'/data/{key}'); vol.commit(); return s

PIECES, SLOWEST = 160, 240      # how many pieces the data is handed over in; the seconds it may take before a run stops itself
where = lambda: f"{os.environ.get('MODAL_CLOUD_PROVIDER', '?')} {os.environ.get('MODAL_REGION', '?')}".removeprefix('CLOUD_PROVIDER_').lower()

@app.function(image=code(base), volumes={'/data': vol}, cpu=1.0, memory=1024, timeout=SLOWEST, max_containers=80)
def piece(key, k, send=True):
    """every PIECES-th file of the data, from the k-th: the files themselves, or (send=False) only how many, their bytes, the seconds they took to read, and where"""
    vol.reload(); t = time.time(); got = runner().piece(f'/data/{key}', k, PIECES)
    return got if send else (len(got), sum(map(len, got.values())), time.time() - t, where())

def bring(key, to, files, size):
    """the data, onto this machine's own disk, read by many cheap machines side by side"""
    t = time.time(); seen = n = 0; os.makedirs(to, exist_ok=True)
    for got in piece.starmap([(key, k) for k in range(PIECES)], order_outputs=False):
        for name, b in got.items(): pathlib.Path(to, name).write_bytes(b); seen += len(b); n += 1
        if time.time() - t > SLOWEST: raise RuntimeError(f'only {seen / 1e9:.1f} of {size / 1e9:.1f} GB after {SLOWEST} s: stopped')
    assert (n, seen) == (files, size), f'{n} files, {seen} bytes; not {files}, {size}'
    print(f'{seen / 1e9:.1f} GB brought to {where()} in {time.time() - t:.0f} s', flush=True)

@app.function(image=code(base.pip_install('torch')), volumes={'/data': vol}, gpu=GPU, cpu=2.0, memory=45056, timeout=7200, max_containers=4)
def train(job, pol, sensors, seed, key, files, size):          # memory: .68 MB a session, measured, so 35 GB for 51 200 (2026-12-26)
    os.environ['SIMCAP_LOAD_LIMIT'] = '180'        # seconds, from this machine's own disk
    vol.reload(); r = runner(); o = f'/tmp/out/{pol}-{sensors}-{seed}'; bring(key, f'/tmp/data/{key}', files, size)
    try: row = r.train(job, pol, sensors, seed, f'/tmp/data/{key}', o, 'cuda', '/data/models')      # checkpoints go to the volume as they are made
    finally: vol.commit(); shutil.rmtree(f'/tmp/data/{key}', ignore_errors=True)
    return row, {p.name: p.read_bytes() for p in pathlib.Path(o).iterdir() if p.suffix in ('.json', '.pt')}

LIVE = [LAB / 'devtools' / f for f in ('simcap_live.py', 'simcap_life.py', 'simcap-live-pilot.py', 'simcap-live-train.py', 'simcap-tests.py', 'simcap-judge.py', 'simcap-magnets.py', 'simcap_signal.py')]
def live_code(image):
    image = image.add_local_file(LAB / 'client/simcap/seat-maps.mjs', '/lab/client/simcap/seat-maps.mjs')
    for f in LIVE: image = image.add_local_file(f, f'/lab/devtools/{f.name}')
    return image
small = dict(image=live_code(base.pip_install('torch')), volumes={'/data': vol}, cpu=1.0, memory=8192)
def trainer():
    spec = importlib.util.spec_from_file_location('live', LAB / 'devtools/simcap-live-train.py'); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); return m

def paced(job):
    """how long a step takes here, and that the models to start from are there. Costs a few cents"""
    import torch
    out = trainer().pace('cuda', batch=job['batch'])
    for s in job['seeds']: c = torch.load('/data/models/' + job['from'].replace('{seed}', str(s)), map_location='cpu', weights_only=False); out[f'start {s}'] = dict(has=sorted(c), log=c['log'][-1])
    print(out, flush=True); return out
@app.function(**small, gpu='L4', timeout=360, max_containers=1)
def pace_l4(job): return paced(job)
@app.function(**small, gpu='A10', timeout=300, max_containers=1)
def pace_a10(job): return paced(job)

LONGEST = 4800      # seconds a model may take, all in ($1.47 on an A10, December 2026); its own check stops it in the first minutes if it would need more than the job's "limit"
@app.function(**small, gpu='A10', timeout=LONGEST, max_containers=2)      # timed: a third dearer an hour than an L4, and nearly half as fast again
def train_live(job, seed):
    vol.reload(); o = f'/tmp/out/{seed}'
    try: row = trainer().train(job, seed, o, '/data/models', 'cuda')
    finally: vol.commit()
    return row, {p.name: p.read_bytes() for p in pathlib.Path(o).iterdir()}

@app.function(**small, gpu='A10', timeout=900, max_containers=1)
def slide_live(job, seed):
    vol.reload(); return trainer().judge().search(job, seed, '/data/models', 'cuda')

def slid(j, d):
    """after the training: the best magnets by each model. A failure here loses nothing, the models are on the volume"""
    for s in j['seeds']: r = slide_live.remote(j, s); (d / f'slide-seed{s}.json').write_text(json.dumps(r)); print('slid', s, r['seconds'], 's', r['check'], flush=True)

def trained(j):
    """each seed's result, or its error. Modal takes graphics cards back whenever it likes (four times in 20 minutes on 29 December 2026) and after enough of that loses track of the job.
    The model is not lost: training goes on from the last whole pass. So a job Modal lost is sent again, but no new try starts after the job's own time limit; our own errors are never tried again"""
    t0, todo = time.time(), list(j['seeds'])
    while todo:
        lost = []
        for s, got in zip(todo, train_live.starmap([(j, s) for s in todo], return_exceptions=True)):
            if type(got).__name__ == 'InternalFailure' and time.time() - t0 < j['limit']: lost.append(s); print('Modal lost seed', s, repr(got)[:200], 'going on from its last pass', flush=True)
            else: yield got
        todo = lost

def live(j, d):
    if j['live'] == 'slide': return slid(j, d)
    if j['live'] == 'pace':
        rows = {}
        for card, f in (('L4', pace_l4), ('A10', pace_a10)):
            for got in f.starmap([(j,)], return_exceptions=True): rows[card] = repr(got)[:800] if isinstance(got, BaseException) else got; print('pace', card, rows[card], flush=True)
        (d / 'summary.json').write_text(json.dumps(dict(job=j, pace=rows), indent=1)); return
    assert j['limit'] < LONGEST - 180; rows, failed = [], 0
    for got in trained(j):
        if isinstance(got, BaseException): failed += 1; print('ARM FAILED', repr(got)[:500], flush=True); continue
        row, files = got; rows.append(row); print(row, flush=True)
        for n, b in files.items(): (d / n).write_bytes(b)
        (d / 'summary.json').write_text(json.dumps(dict(job=j, gpu='A10', arms=rows), indent=1))
    if failed: raise SystemExit(f'{failed} model(s) failed; the others are saved, and what a failed one had finished is on the volume')
    if j.get('slide'): slid(j, d)

@app.local_entrypoint()
def main(job: str, out: str = 'simcap-out'):
    r = runner(); j = json.load(open(job)); keys = {p: r.data_key(j, p) for p in j.get('polarities', [])}; d = pathlib.Path(out) / j['name']; d.mkdir(parents=True, exist_ok=True)
    if j.get('live'): return live(j, d)
    took = list(generate.starmap([(s, keys[p]) for p in j['polarities'] for s in r.shards(j, p)])); print(f'data: {len(took)} shards, {sum(took):.0f} CPU s', flush=True)
    # A GPU can be very slow to read the volume (twice, 11 MB/s: 23 min for 51 200 sessions) while a cheap machine reads the same files in a minute (simcap-training.md).
    # So cheap machines read them, a piece each, and hand them over. First without a GPU: if that is slow, stop here, for a cent or two.
    whole = {}
    for key in dict.fromkeys(keys.values()):
        t = time.time(); got = list(piece.starmap([(key, k, False) for k in range(PIECES)])); took = time.time() - t; n, size = sum(g[0] for g in got), sum(g[1] for g in got); whole[key] = (n, size)
        places = {}
        for _, b, sec, w in got: q = places.setdefault(w, [0, 0., 0.]); q[0] += 1; q[1] += b / 1e6; q[2] += sec
        print(f'rehearsal: {n} files, {size / 1e9:.1f} GB in {took:.0f} s, slowest piece {max(g[2] for g in got):.0f} s; ' + ', '.join(f'{w}: {c} pieces at {mb / max(sec, 1e-3):.0f} MB/s' for w, (c, mb, sec) in sorted(places.items())), flush=True)
        if took > SLOWEST / 2: raise SystemExit(f'reading took {took:.0f} s: stopped before any GPU was started')
    rows, failed = [], 0
    for got in train.starmap([(j, p, n, s, keys[p], *whole[keys[p]]) for p, n, s in r.arms(j)], return_exceptions=True):
        if isinstance(got, BaseException): failed += 1; print('ARM FAILED', repr(got)[:500], flush=True); continue
        row, files = got; rows += row if isinstance(row, list) else [row]; print(row, flush=True)
        for n, b in files.items(): (d / n).write_bytes(b)
        (d / 'summary.json').write_text(json.dumps(dict(job=j, gpu=GPU, arms=rows), indent=1))
    r.summarise(j, rows, str(d), gpu=GPU)
    if failed: raise SystemExit(f'{failed} model(s) failed; the others are saved')
