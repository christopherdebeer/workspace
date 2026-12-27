"""devtools/simcap-built-run.py on Modal: data on many cheap CPU containers, one GPU per model.

modal run devtools/simcap-modal.py --job devtools/simcap-jobs/current.json --out OUT_DIR

Credentials: `modal token set` on a Mac, or MODAL_TOKEN_ID / MODAL_TOKEN_SECRET (the simcap-train workflow). Never in the
repo. Every function has a time limit and no retries, so a stuck run stops by itself.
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

@app.local_entrypoint()
def main(job: str, out: str = 'simcap-out'):
    r = runner(); j = json.load(open(job)); keys = {p: r.data_key(j, p) for p in j['polarities']}; d = pathlib.Path(out) / j['name']; d.mkdir(parents=True, exist_ok=True)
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
