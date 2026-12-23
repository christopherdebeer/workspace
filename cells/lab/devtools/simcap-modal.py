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
            .add_local_file(LAB / 'devtools/simcap-seqbench-train.py', '/lab/devtools/simcap-seqbench-train.py')
            .add_local_file(LAB / 'devtools/simcap-built-run.py', '/lab/devtools/simcap-built-run.py'))
app = modal.App('simcap-train'); vol = modal.Volume.from_name('simcap-data', create_if_missing=True)
GPU = os.environ.get('SIMCAP_GPU', 'L4')

def runner():
    spec = importlib.util.spec_from_file_location('run', LAB / 'devtools/simcap-built-run.py'); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); return m

@app.function(image=code(base), volumes={'/data': vol}, cpu=1.0, memory=1024, timeout=900, max_containers=40)
def generate(shard, key):
    vol.reload(); s = runner().generate(tuple(shard), f'/data/{key}'); vol.commit(); return s

@app.function(image=code(base.pip_install('torch')), volumes={'/data': vol}, gpu=GPU, cpu=2.0, memory=16384, timeout=5400, max_containers=4)
def train(job, pol, sensors, key):
    vol.reload(); r = runner(); row = r.train(job, pol, sensors, f'/data/{key}', '/tmp/out', 'cuda')
    return row, {p.name: p.read_bytes() for p in pathlib.Path('/tmp/out').iterdir() if p.suffix in ('.json', '.pt')}

@app.local_entrypoint()
def main(job: str, out: str = 'simcap-out'):
    r = runner(); j = json.load(open(job)); keys = {p: r.data_key(j, p) for p in j['polarities']}; d = pathlib.Path(out) / j['name']; d.mkdir(parents=True, exist_ok=True)
    took = list(generate.starmap([(s, keys[p]) for p in j['polarities'] for s in r.shards(j, p)])); print(f'data: {len(took)} shards, {sum(took):.0f} CPU s', flush=True)
    rows = []
    for row, files in train.starmap([(j, p, n, keys[p]) for p in j['polarities'] for n in j['sensors']]):
        rows.append(row); print(row, flush=True)
        for n, b in files.items(): (d / n).write_bytes(b)
        (d / 'summary.json').write_text(json.dumps(dict(job=j, gpu=GPU, arms=rows), indent=1))
