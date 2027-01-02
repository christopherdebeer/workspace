"""Every trained SIMCAP model, kept for good on Modal's volume, so any of them can be scored again or trained further.

python3 devtools/simcap-models.py catalogue        list the workflow's stored runs in devtools/simcap-models.json, with each file's SHA-256 (needs gh)
python3 devtools/simcap-models.py store            put what the catalogue names on the volume, checked against its SHA-256; what is there already is left alone
python3 devtools/simcap-models.py fetch OUT_DIR    bring back the volume paths listed under "fetch"

store and fetch run in the simcap-models workflow, which starts when simcap-models.json changes: a cloud session cannot reach Modal. Neither starts a machine on Modal, so
neither costs anything. On the volume: models/<run>/<arm>/still.pt (a branch: models/<run>/<arm>/<branch>/), the weights a run ended with, and, for runs since 26 December 2026, pass-NN.pt after every pass,
full-NN.pt (with the optimiser) every fifth and last.pt. To go on from one, name its path under models/ as "from" in a job (simcap-built-run.py)."""
import hashlib, io, json, os, pathlib, subprocess, sys, tempfile, zipfile
HERE = pathlib.Path(__file__).resolve().parent; CAT = HERE / 'simcap-models.json'; REPO = os.environ.get('GITHUB_REPOSITORY', 'christopherdebeer/workspace'); VOL = 'simcap-data'
BET = {'built-v1-r2': 'first run', 'variety-v1-r2': 'bet 1', 'setups-v1': 'bet 2', 'setups-nostalls-v1': 'bet 3', 'setups-nostalls-long-v1': 'bet 4', 'setups-nudge-12800-v1': 'bet 5', 'setups-wide-12800-v1': 'bet 6', 'worn-broad-long-v1': 'bet 7',
       'worn-broad-384-v1': 'bet 8', 'worn-broad-384-lr002-v1': 'bet 9', 'worn-broad-384-51200-v1': 'bet 10', 'worn-broad-384-51200-long-v1': 'bet 11', 'worn-broad-384-51200-beta-v1': 'bet 12', 'worn-broad-384-51200-told-v1': 'bet 13', 'fixed-place-384-51200-v1': 'bet 14', 'from-14-branches-v1': 'bet 15, step 1', 'from-14-longer-v1': 'bet 15, step 2', 'live-thirds-v1': 'bet 16', 'judge-v1': 'bet 17, the judge'}
def sh(*a): return subprocess.run(a, check=True, stdout=subprocess.PIPE).stdout
def artifact(i):
    z = zipfile.ZipFile(io.BytesIO(sh('gh', 'api', f'repos/{REPO}/actions/artifacts/{i}/zip'))); return {n: z.read(n) for n in z.namelist() if n.endswith(('-still.pt', 'summary.json'))}
def key(n): q = n[:-len('-still.pt')].split('/')[1:]; return '/'.join(q[::-1])      # RUN/ARM-still.pt is ARM; a branch, RUN/BRANCH/ARM-still.pt, is ARM/BRANCH as on the volume
def name(run, k): return f"{run}/{'/'.join(k.split('/')[::-1])}-still.pt"
def on_volume(path):
    p = subprocess.run(['modal', 'volume', 'ls', VOL, path, '--json'], capture_output=True, text=True); return [os.path.basename(str(q.get('Filename', q.get('filename', '')))) for q in json.loads(p.stdout)] if p.returncode == 0 and p.stdout.strip() else []

if sys.argv[1] == 'catalogue':
    old = json.load(open(CAT)) if CAT.exists() else {}; have = {m['artifact']: m for m in old.get('models', [])}; out = []
    for a in json.loads(sh('gh', 'api', f'repos/{REPO}/actions/artifacts?per_page=100&name=simcap-models'))['artifacts']:
        if a['id'] in have: out.append(have[a['id']]); continue
        F = artifact(a['id']); runs = sorted({n.split('/')[0] for n in F})
        for run in runs:
            s = json.loads(F.get(f'{run}/summary.json', b'{"job": {}}'))['job']; files = {key(n): dict(bytes=len(b), sha256=hashlib.sha256(b).hexdigest()) for n, b in F.items() if n.startswith(run + '/') and n.endswith('.pt') and n.count('/') < 3}
            if files: out.append(dict(run=run, bet=BET.get(run, ''), made=a['created_at'], artifact=a['id'], workflow_run=a['workflow_run']['id'], commit=a['workflow_run']['head_sha'][:8], sessions=s.get('sessions', {}).get('train'), passes=s.get('epochs', s.get('passes')), files=files))
    out.sort(key=lambda m: m['made']); CAT.write_text(json.dumps(dict(volume=VOL, root='models', fetch=old.get('fetch', []), models=out), indent=1) + '\n'); print(len(out), 'runs,', sum(len(m['files']) for m in out), 'models')
elif sys.argv[1] == 'store':
    bad = 0; there = set(on_volume('models'))
    for m in json.load(open(CAT))['models']:
        branches = any('/' in k for k in m['files']); held = {k: sorted(on_volume(f"models/{m['run']}/{k}")) for k in m['files']} if branches else {}
        for k, v in held.items(): print('on the volume', m['run'], k, *v)      # what the run itself kept: pass-NN.pt, full-NN.pt, last.pt
        if all('still.pt' in v for v in held.values()) if branches else m['run'] in there and len(on_volume(f"models/{m['run']}")) >= len(m['files']): print('kept already ', m['run']); continue
        F = artifact(m['artifact'])
        with tempfile.TemporaryDirectory() as t:
            for arm, f in m['files'].items():
                b = F[name(m['run'], arm)]
                if hashlib.sha256(b).hexdigest() != f['sha256']: bad += 1; print('SHA-256 differs', m['run'], arm); continue
                p = pathlib.Path(t, arm); p.mkdir(parents=True); (p / 'still.pt').write_bytes(b)
            sh('modal', 'volume', 'put', '--force', VOL, t, f"models/{m['run']}")
        n = sum('still.pt' in on_volume(f"models/{m['run']}/{k}") for k in m['files']) if branches else len(on_volume(f"models/{m['run']}")); bad += n < len(m['files']); print('stored' if n >= len(m['files']) else 'MISSING', m['run'], n, 'of', len(m['files']), flush=True)
    raise SystemExit(bad and f'{bad} problem(s)')
else:
    for p in json.load(open(CAT))['fetch']: d = pathlib.Path(sys.argv[2], p).parent; d.mkdir(parents=True, exist_ok=True); sh('modal', 'volume', 'get', '--force', VOL, f'models/{p}', str(d)); print('fetched', p)
