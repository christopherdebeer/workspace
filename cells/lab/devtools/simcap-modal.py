"""devtools/simcap-built-run.py on Modal: data on many cheap CPU containers, one GPU per model.

modal run devtools/simcap-modal.py --job devtools/simcap-jobs/current.json --out OUT_DIR

Credentials: `modal token set` on a Mac, or MODAL_TOKEN_ID / MODAL_TOKEN_SECRET (the simcap-train workflow). Never in the
repo. Every function has a time limit and no retries, so a stuck run stops by itself.
"""
import importlib.util, json, os, pathlib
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

@app.function(image=code(base), volumes={'/data': vol}, cpu=1.0, memory=1024, timeout=3600)
def read_once(key):
    """the first read of new files is slow (23 min for 51 200 sessions) whoever does it, so a cheap machine does it, not a GPU (bets 10 and 14 paid for that)"""
    from concurrent.futures import ThreadPoolExecutor
    import time; vol.reload(); t = time.time(); files = [p for p in pathlib.Path(f'/data/{key}').iterdir() if p.name.endswith(('.X.f32', '.Y.f32', '.valid.u8', '.json'))]
    def read(p):
        with open(p, 'rb', buffering=0) as f:
            while f.read(1 << 22): pass
    with ThreadPoolExecutor(16) as ex: list(ex.map(read, files))
    return round(time.time() - t)

@app.function(image=code(base.pip_install('torch')), volumes={'/data': vol}, gpu=GPU, cpu=2.0, memory=45056, timeout=7200, max_containers=4)
def train(job, pol, sensors, seed, key):          # memory: .68 MB a session, measured, so 35 GB for 51 200 (2026-12-26)
    os.environ['SIMCAP_LOAD_LIMIT'] = '600'        # seconds; read once already, the data takes 2 minutes
    vol.reload(); r = runner(); o = f'/tmp/out/{pol}-{sensors}-{seed}'
    try: row = r.train(job, pol, sensors, seed, f'/data/{key}', o, 'cuda', '/data/models')      # checkpoints go to the volume as they are made
    finally: vol.commit()
    return row, {p.name: p.read_bytes() for p in pathlib.Path(o).iterdir() if p.suffix in ('.json', '.pt')}

@app.local_entrypoint()
def main(job: str, out: str = 'simcap-out'):
    r = runner(); j = json.load(open(job)); keys = {p: r.data_key(j, p) for p in j['polarities']}; d = pathlib.Path(out) / j['name']; d.mkdir(parents=True, exist_ok=True)
    took = list(generate.starmap([(s, keys[p]) for p in j['polarities'] for s in r.shards(j, p)])); print(f'data: {len(took)} shards, {sum(took):.0f} CPU s', flush=True)
    print('read once:', list(read_once.map(keys.values())), 's', flush=True)      # always: a few cents at most, and how long files stay quick to read is not known
    rows, failed = [], 0
    for got in train.starmap([(j, p, n, s, keys[p]) for p, n, s in r.arms(j)], return_exceptions=True):
        if isinstance(got, BaseException): failed += 1; print('ARM FAILED', repr(got)[:500], flush=True); continue
        row, files = got; rows += row if isinstance(row, list) else [row]; print(row, flush=True)
        for n, b in files.items(): (d / n).write_bytes(b)
        (d / 'summary.json').write_text(json.dumps(dict(job=j, gpu=GPU, arms=rows), indent=1))
    r.summarise(j, rows, str(d), gpu=GPU)
    if failed: raise SystemExit(f'{failed} model(s) failed; the others are saved')
