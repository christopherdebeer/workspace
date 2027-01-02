"""Runs a list of the ladder's searches, one session a process, as many at once as there are processors (.github/workflows/simcap-search.yml runs it on GitHub's free machines; it works anywhere).

  python3 devtools/simcap-searches.py JOB.json OUT [PART OF]        its share of the sessions, one file each
  python3 devtools/simcap-searches.py join OUT                      the files of each run together: OUT/<run>.json

JOB.json: {"name", "minutes": the longest a session may take, "machines", "runs": [{"name", "script": "moving", "worlds", "warm", "apart" or "puck", "args": what goes between the file and the sessions, "sessions": [first, last], "then": what goes after them}]}
Nothing here costs money, and only these five scripts can be run. A session that takes too long is written down as late.
"""
import concurrent.futures, glob, json, os, subprocess, sys, time
HERE = os.path.dirname(os.path.abspath(__file__)); SCRIPTS = dict(moving='simcap-ladder-moving.py', worlds='simcap-ladder-worlds.py', warm='simcap-ladder-warm.py', apart='simcap-ladder-apart.py', puck='simcap-puck-four.py')

def tasks(job): return [(r, k) for r in job['runs'] for k in range(*r['sessions'])]
def run(job, r, k, out):
    at = os.path.join(out, f"{r['name']}.{k:02d}.json"); t0 = time.time()
    if os.path.exists(at): return
    try: p = subprocess.run([sys.executable, '-W', 'ignore', f"{HERE}/{SCRIPTS[r['script']]}", at + '.part', *r['args'].split(), str(k), str(k + 1), *r.get('then', '').split()], timeout=60 * job['minutes'], capture_output=True, text=True, env={**os.environ, 'OMP_NUM_THREADS': '1', **{a: v if isinstance(v, str) else json.dumps(v) for a, v in r.get('env', {}).items()}}); said = (p.stdout + p.stderr[-1500 * bool(p.returncode):]).strip()
    except subprocess.TimeoutExpired: json.dump(dict(late=True, sessions=[dict(session=k, late=True, seconds=60 * job['minutes'])]), open(at + '.part', 'w')); said = f'{k} late'
    if os.path.exists(at + '.part'): os.replace(at + '.part', at)
    print(r['name'], said, f'({time.time() - t0:.0f} s in all)', flush=True)
def join(out):
    for name in sorted({os.path.basename(f).rsplit('.', 2)[0] for f in glob.glob(f'{out}/*.[0-9][0-9].json')}):
        all_ = [json.load(open(f)) for f in sorted(glob.glob(f'{out}/{name}.[0-9][0-9].json'))]; head = next((a for a in all_ if not a.get('late')), all_[0]); json.dump({**{k: v for k, v in head.items() if k != 'sessions'}, 'sessions': [s for a in all_ for s in a['sessions']]}, open(f'{out}/{name}.json', 'w')); print(name, len(all_))

if __name__ == '__main__':
    if sys.argv[1] == 'join': join(sys.argv[2]); sys.exit()
    job = json.load(open(sys.argv[1])); out = sys.argv[2]; part, of = map(int, sys.argv[3:5]) if len(sys.argv) > 4 else (0, 1); os.makedirs(out, exist_ok=True)
    with concurrent.futures.ThreadPoolExecutor(int(os.environ.get('AT_ONCE', os.cpu_count()))) as pool: list(pool.map(lambda t: run(job, *t, out), tasks(job)[part::of]))
