"""What a finished model scores when part of the wearing is always the same: in the middle of its range, where a model that is told nothing does best (29 December 2026). No training.

  python3 devtools/simcap-fixed-wearing.py OUT.json PATHS.f32[,MORE.f32]|every MODEL.pt [MODEL.pt ...]      PATHS: [n,1500,19] joint degrees; every: 120 half-minutes of every hand

Score: % of readings, after 11 seconds, with all five fingers within .2 at once. The same movements and the same other draws in every row.
"""
import importlib.util, json, os, sys
import numpy as np, torch
HERE = os.path.dirname(os.path.abspath(__file__)); s = importlib.util.spec_from_file_location('tell', HERE + '/simcap-tell.py'); M = importlib.util.module_from_spec(s); s.loader.exec_module(M); L = M.L
TURN, TILT, SLIDE, SIZE = dict(turn=0), dict(tilt=0), dict(slide=0, creep=0), dict(radius=(9, 0)); RINGS = {**TURN, **TILT, **SLIDE, **SIZE}; PUCK = dict(place_mm=0, place_turn=0, place_tilt=0); HAND = dict(palm=(1., 1.), fingers=0, wide=0, thick=0, digit=0, bone=0, fan=0)
ROWS = {'as usual': {}, 'ring turn': TURN, 'ring tilt': TILT, 'ring slide': SLIDE, 'ring size': SIZE, 'all of the rings': RINGS, 'rings within 5 degrees and 2 mm': dict(turn=5, tilt=5, slide=2, creep=.5), 'the puck': PUCK, 'the hand': HAND, 'rings and puck': {**RINGS, **PUCK}, 'everything': {**RINGS, **PUCK, **HAND}}
if __name__ == '__main__':
    out, paths, nets = sys.argv[1], sys.argv[2], [M.model(f) for f in sys.argv[3:]]; torch.set_num_threads(int(os.environ.get('OMP_NUM_THREADS', 2)))
    P = L.evenly(120, 1500, torch.Generator().manual_seed(77001)) if paths == 'every' else torch.cat([torch.from_numpy(np.fromfile(f, '<f4').reshape(-1, 1500, 19).copy()) for f in paths.split(',')]); r = {}
    for name, ranges in ROWS.items():
        ok, use = [[] for _ in nets], []
        for a in range(0, len(P), 20):
            p = P[a:a + 20]; g = torch.Generator().manual_seed(88000 + a); w = L.wearings(len(p), g, ranges=ranges); X, Y, v = L.render(L.reach(p, w), w, g); v[:, :275] = False; use.append(v)
            with torch.no_grad():
                for q, (net, scale, _) in zip(ok, nets): q.append((net(X / scale)[0] - Y[..., :5]).abs().amax(-1) < .2)
        v = torch.cat(use); r[name] = [round(100 * float(torch.cat(q)[v].float().mean()), 1) for q in ok]; print(name, r[name], flush=True); json.dump(r, open(out, 'w'))
