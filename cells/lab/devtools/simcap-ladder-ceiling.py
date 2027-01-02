"""What the readings allow when every session has its own set-up and it is known exactly (30 December 2026): the bar for simcap-ladder-net.py's 'told'. No network.

  python3 devtools/simcap-ladder-ceiling.py still OUT.json SETUPS.pt [TESTS=200]      five free fingers, one still reading, a set-up a test
  python3 devtools/simcap-ladder-ceiling.py moving OUT.json SETUPS.pt [SESSIONS=24] [KEPT=2000]     the tracker, one sensor, a set-up a session

SETUPS.pt comes from simcap-ladder-net.py; the first ones in it are used. The working out is simcap-ladder.py's own.
"""
import importlib.util, json, os, sys
import torch
HERE = os.path.dirname(os.path.abspath(__file__)); sys.dont_write_bytecode = True; s = importlib.util.spec_from_file_location('ladder', f'{HERE}/simcap-ladder.py'); D = importlib.util.module_from_spec(s); s.loader.exec_module(D)

def table(tab, mid):
    """one set-up's [5,KNOTS,3 a sensor] and [3 a sensor], as simcap-ladder.py has them: [sensors,5,LEVELS,3] and [sensors,3]"""
    K = tab.shape[1]; x = torch.linspace(0, 1, D.LEVELS) * (K - 1); i = x.long().clamp(max=K - 2); f = (x - i)[None, :, None]; t = tab[:, i] * (1 - f) + tab[:, i + 1] * f; return t.unflatten(-1, (-1, 3)).permute(2, 0, 1, 3), mid.view(-1, 3)

def one(tab, mid, b, lib, g, noise=.5, keep=400):
    m = len(tab); raw = lambda q: D.added(tab, mid, q, m).permute(1, 0, 2).flatten(1); R = raw(lib); z = raw(b[None])[0] + noise * torch.randn(3 * m, generator=g); q = lib[((R - z) / R.std(0)).pow(2).sum(1).topk(keep, largest=False).indices].clone(); aim = z + noise * torch.randn(keep, 3 * m, generator=g)
    for _ in range(12): r, J = D.added(tab, mid, q, m, True); A = J.transpose(1, 2) @ J; A = A + 1e-3 * noise ** 2 * torch.eye(5) + 1e-7 * A.diagonal(dim1=1, dim2=2).amax(1)[:, None, None] * torch.eye(5); q = (q + torch.linalg.solve(A.double(), (J.transpose(1, 2) @ (aim - r.permute(1, 0, 2).flatten(1))[..., None]).double())[..., 0].float().clamp(-.1, .1)).clamp(0, 1)
    miss = (raw(q) - z).abs().amax(1); good = miss < 5 * noise; q = q[good] if good.any() else q[miss.argmin()][None]; return bool(D.best(q, b)[1].all())

def still(path, tests=200):
    T, M = torch.load(path); g = torch.Generator().manual_seed(2); lib, b = torch.rand(100000, 5, generator=g), torch.rand(tests, 5, generator=g); r = [one(*table(T[k], M[k]), b[k], lib, g) for k in range(tests)]; return dict(sensors=T.shape[-1] // 3, tests=tests, whole_hand=round(100 * sum(r) / tests, 1))

def moving(path, sessions=24, kept=2000):
    T, M = torch.load(path); out = []
    for k in range(sessions): D.tables = lambda k=k: (*table(T[k][..., :3], M[k][:3]), None); os.environ['SEED'] = str(500 + k); out.append(next(r for r in D.moving(1, .5, 20, kept, 'open', (5,))['rungs'] if r['free'] == 5)['sensors_1']['whole_hand'])
    return dict(sensors=1, sessions=sessions, kept=kept, whole_hand=round(sum(out) / sessions, 1), by_session=out)

if __name__ == '__main__':
    torch.set_num_threads(int(os.environ.get('OMP_NUM_THREADS', 1))); what, out, a = sys.argv[1], sys.argv[2], sys.argv[3:]; r = dict(still=still, moving=moving)[what](a[0], *map(int, a[1:])); json.dump(r, open(out, 'w')); print(what, os.path.basename(a[0]), r)
