"""Is recorded motion something our rules could make? (27 December 2026)

  python3 devtools/simcap-cover.py PEOPLE.f32 RULES_DIRS(comma) OUT.json NAME=TEST_DIR …

A clip is 2 seconds of the five bends, five times a second. For each clip of a test person: how far (root mean square, in bend) is the nearest clip that the rules made, and
the nearest clip of other people (PEOPLE.f32, recorded paths)? A clip is covered if the rules come as near as 95 % of people's own clips come to other people's, from
libraries of the same size. RULES_DIRS: stored sessions of simcap-seqbench-gen.mjs. The overlapping rules are drawn here from simcap_live.py.
"""
import glob, json, os, sys
import numpy as np, torch
sys.dont_write_bytecode = True; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import simcap_live as L
def clips(f, step=2):
    """[S,T',5] bends at 5 Hz -> [N,55]"""
    return f[:, 5:].clamp(-.1, 1.2).unfold(1, 11, step).permute(0, 1, 3, 2).flatten(2)
def stored(d): m = sorted(glob.glob(d + '/*-[0-9]*.json')); return torch.from_numpy(np.concatenate([np.fromfile(q[:-5] + '.Y.f32', '<f4').reshape(-1, 1500, 39)[:, ::5, :5] for q in m]).copy())
def played(P, seed):
    """the bends a hand can reach with the puck on"""
    g = torch.Generator().manual_seed(seed); return torch.cat([L.bends(L.reach(p, L.wearings(len(p), g))) for p in P[:, ::5].split(100)])
def near(a, lib, skip=None):
    """distance of each clip to its nearest in lib; skip: [len(a), len(lib)] pairs that do not count"""
    out = []
    for i in range(0, len(a), 500):
        d = (a[i:i + 500] ** 2).sum(1)[:, None] + (lib ** 2).sum(1)[None] - 2 * a[i:i + 500] @ lib.T
        if skip is not None: d[skip[0][i:i + 500, None] == skip[1][None]] = 1e9
        out.append(d.amin(1))
    return (torch.cat(out).clamp(min=0) / a.shape[1]).sqrt()
if __name__ == '__main__':
    people, dirs, out, *tests = sys.argv[1:]; g = torch.Generator().manual_seed(3); pick = lambda x, n: x[torch.randperm(len(x), generator=g)[:n]]
    P = torch.from_numpy(np.fromfile(people, '<f4').reshape(-1, 1500, 19).copy()); who = torch.tensor([s['subject'] for s in json.load(open(os.path.dirname(people) + '/kinmus.json'))['sessions'] if s['subject'] <= 16][:len(P)]); lib = clips(played(P, 1)); w = who[:, None].expand(lib.shape[:2]).flatten(); lib = lib.flatten(0, 1); N = len(lib)
    i = torch.randperm(N, generator=g)[:3000]; limit = float(near(lib[i], lib, (w[i], w)).quantile(.95)); old = torch.cat([clips(stored(d)).flatten(0, 1) for d in dirs.split(',')]); new = clips(played(L.movements(1400, 1500, g), 2)).flatten(0, 1)
    libs = {'other people': lib, "today's rules": pick(old, N), 'overlapping rules': pick(new, N), f"today's rules, {len(old) // 1000} 000 clips": old, f'overlapping rules, {len(new) // 1000} 000 clips': new}; res = dict(limit=round(limit, 3), library=N, covered={})
    for t in tests:
        name, d = t.split('='); a = pick(clips(stored(d)).flatten(0, 1), 3000); res['covered'][name] = {k: dict(covered=round(100 * float((near(a, v) <= limit).float().mean()), 1), median=round(float(near(a, v).median()), 3)) for k, v in libs.items()}
    res['our clips that people come near'] = {k: round(100 * float((near(pick(v, 3000), lib) <= limit).float().mean()), 1) for k, v in list(libs.items())[1:3]}; json.dump(res, open(out, 'w'), indent=1); print(json.dumps(res, indent=1))
