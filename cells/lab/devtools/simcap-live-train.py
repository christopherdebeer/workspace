"""Train on hands made as we train: no stored set, only a seed, a mix and the simulator's ranges (28 December 2026; the general-model plan has the rules of each run).

  python3 devtools/simcap-live-train.py JOB.json SEED OUT_DIR MODELS_DIR [cpu|cuda]      train one model
  python3 devtools/simcap-live-train.py pace [cpu|cuda]                                  only time it: making hands, and training on them

Job: {"name", "from": "<job>/<arm>/full-16.pt" ({seed} is filled in; found under MODELS_DIR), "seeds", "passes", "steps": steps a pass, "batch", "lr", "warm": share of the run
      spent raising the rate, "kinds": simcap_live.KINDS (or lifelike, simcap_life.py) to take turns, "make": half-minutes made at once, "limit": seconds, "val": sessions of each kind}
With "magnets" (and "reuse") in the job the model is also told which magnets it reads, and half of the time does without the motion sensor: simcap-judge.py.
Network and loss are bet 15's (bend + half shape + .3 steadiness + 15 whole hand), from simcap-live-pilot.py. After 60 steps the run works out how long it would take, and stops itself
if that is over the limit. No hand is seen twice, so the training score is a score on new hands. The validation set is made once on the processor from its own seed and kept beside
the models: its curves never move because the hands did. The model is the last pass: nothing is picked by a score.
Kept in MODELS_DIR/<job>/<arm>/: pass-NN.pt after every pass, full-NN.pt (with the optimiser) every fifth, and last.pt, from which the same command goes on exactly.
OUT_DIR gets <arm>-still.pt, <arm>.json (the log) and <arm>-pass-NN.pt in half precision, to score afterwards.
"""
import importlib.util, json, os, sys, time
import torch, torch.nn as nn
HERE = os.path.dirname(os.path.abspath(__file__)); sys.dont_write_bytecode = True; sys.path.insert(0, HERE); import simcap_live as L
spec = importlib.util.spec_from_file_location('pilot', f'{HERE}/simcap-live-pilot.py'); B15 = importlib.util.module_from_spec(spec); spec.loader.exec_module(B15)

def judge(): s = importlib.util.spec_from_file_location('judge', f'{HERE}/simcap-judge.py'); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m
def put(obj, path): os.makedirs(os.path.dirname(path), exist_ok=True); torch.save(obj, path + '.tmp'); os.replace(path + '.tmp', path)      # never half a file
def cpu(state): return {k: v.detach().cpu().clone() for k, v in state.items()}

def supply(batch, make, kinds, g, dev):
    """batches without end, `make` half-minutes made at a time"""
    scale = B15.SCALE.to(dev)
    while True:
        with torch.no_grad(): x, y, v = L.hands(make, g, kinds=kinds, device=dev)
        for a in range(0, make, batch): yield x[a:a + batch] / scale, y[a:a + batch], v[a:a + batch]

def validation(path, kinds, n):
    """n whole minutes of each kind, made once, on the processor, from a seed no training uses"""
    if os.path.exists(path): return torch.load(path, map_location='cpu', weights_only=False)
    g = torch.Generator().manual_seed(77); P = torch.cat([L.kind(k)(n, 1500, g) for k in kinds]); w = L.wearings(len(P), g); X, Y, V = L.render(L.reach(P, w), w, g); V = V.float(); V[:, :25] = 0; d = dict(X=X, Y=Y, V=V, kind=[k for k in kinds for _ in range(n)]); put(d, path); return d

def check(net, val, stats, dev, at_once=40, scale=B15.SCALE):
    """the loss and its parts on the validation set, and all five fingers right by kind"""
    rows, right, all_ = [], {}, {}
    with torch.no_grad():
        for a in range(0, len(val['X']), at_once):
            x, y, v = (val[k][a:a + at_once].to(dev) for k in 'XYV'); x = x / scale.to(dev); l, part = B15.loss(net, x, y, v, stats); rows.append((len(x), dict(loss=float(l), **part)))
            ok = ((net(x)[0] - y[..., :5]).abs().amax(-1) < .2) & (v > 0)
            for i, k in enumerate(val['kind'][a:a + at_once]): right[k] = right.get(k, 0) + int(ok[i].sum()); all_[k] = all_.get(k, 0) + int((v[i] > 0).sum())
    n = sum(m for m, _ in rows); return {**{k: round(sum(m * r[k] for m, r in rows) / n, 4) for k in rows[0][1]}, 'by_kind': {k: round(right[k] / all_[k], 4) for k in right}}

def train(job, seed, out, models, dev):
    arm = f'aligned-1s-seed{seed}'; keep = f"{models}/{job['name']}/{arm}"; t0 = time.time(); steps, passes, B = job['steps'], job['passes'], job['batch']; make = job.get('make', B); assert make % B == 0 and B % (2 * len(job['kinds'])) == 0
    src = torch.load(f"{models}/{job['from']}".replace('{seed}', str(seed)), map_location='cpu', weights_only=False); J = judge() if job.get('magnets') else None
    if J: src['state'] = J.widen(src['state']); src['opt']['state'] = J.widen_opt(src['opt']['state'])
    net = B15.Net(src['state']['gru.weight_hh_l0'].shape[1], src['state']['inp.0.weight'].shape[1]).to(dev); net.load_state_dict(src['state']); stats = [torch.tensor(q, dtype=torch.float32, device=dev) for q in src['stats']]
    opt = torch.optim.AdamW(net.parameters(), job['lr'], weight_decay=1e-4); sched = torch.optim.lr_scheduler.OneCycleLR(opt, job['lr'], total_steps=steps * passes, pct_start=job['warm'])
    if 'opt' in src: opt.load_state_dict(dict(state=src['opt']['state'], param_groups=opt.state_dict()['param_groups']))                          # its averages, this run's schedule
    g = torch.Generator(dev).manual_seed(10 ** 6 + seed); val = (J.validation if J else validation)(f"{models}/{job['name']}/val-{'-'.join(job['kinds'])}-{job['val']}.pt", job['kinds'], job['val'], *([job['magnets']] if J else [])); look = lambda: check(net, val, stats, dev, scale=torch.ones(1) if J else B15.SCALE); fresh = lambda: J.supply(B, make, job['kinds'], g, dev, job['magnets'], job.get('reuse', 1)) if J else supply(B, make, job['kinds'], g, dev); log, first = [], 0; save = lambda f: json.dump(dict(job=job, seed=seed, log=log, seconds=round(time.time() - t0)), open(f, 'w'))
    if os.path.exists(f'{keep}/last.pt'):
        c = torch.load(f'{keep}/last.pt', map_location='cpu', weights_only=False); assert c['job'] == job, f'{keep} holds another run'; net.load_state_dict(c['state']); opt.load_state_dict(c['opt']); sched.load_state_dict(c['sched']); g.set_state(c['rng']); log, first = c['log'], c['pass']; print('going on after pass', first, flush=True)
    else: log.append({'pass': 0, 'val': look()}); print(log[-1], flush=True)
    os.makedirs(out, exist_ok=True); more = None; began = time.time(); done = 0
    for p in range(first, passes):
        t = time.time(); parts, norms, lost = {}, [], 0.; more = fresh()
        for k in range(steps):
            x, y, v = next(more); l, part = B15.loss(net, x, y, v, stats, numbers=False); opt.zero_grad(); l.backward(); n = nn.utils.clip_grad_norm_(net.parameters(), 1.).detach(); opt.step(); sched.step(); norms.append(n); done += 1
            for a, b in dict(part, loss=l.detach()).items(): parts[a] = parts.get(a, 0) + b
            if done == 60:
                float(l.detach()); need = (time.time() - began) / 60 * steps * (passes - first); print(f'pace: {(time.time() - began) / 60:.3f} s a step, {need:.0f} s in all, limit {job["limit"]}', flush=True)
                if need > job['limit']: raise SystemExit(f'too slow: {need:.0f} s, over the limit of {job["limit"]}')
        q = torch.stack(norms).float().cpu(); row = {'pass': p + 1, 'train': {a: round(float(b) / steps, 4) for a, b in parts.items()}, 'val': look(), 'grad_norm': [round(float(i), 3) for i in torch.quantile(q, torch.tensor([.5, .9, 1.]))], 'clipped': round(float((q > 1).float().mean()), 3), 'lr': sched.get_last_lr()[0], 'seconds': round(time.time() - t, 1)}
        assert all(torch.isfinite(torch.tensor(b)) for b in row['train'].values()), row
        log.append(row); print(row, flush=True); st = cpu(net.state_dict()); full = dict(state=st, stats=src['stats'], opt=opt.state_dict(), sched=sched.state_dict(), rng=g.get_state(), log=log, job=job); full['pass'] = p + 1
        put(dict(state=st, stats=src['stats'], log=row), f'{keep}/pass-{p + 1:02d}.pt'); put(full, f'{keep}/last.pt')
        if (p + 1) % 5 == 0 or p + 1 == passes: put(full, f'{keep}/full-{p + 1:02d}.pt')
    for p in range(1, passes + 1): d = torch.load(f'{keep}/pass-{p:02d}.pt', map_location='cpu', weights_only=False); put(dict(state={k: v.half() for k, v in d['state'].items()}, stats=d['stats']), f'{out}/{arm}-pass-{p:02d}.pt')
    put(dict(state=cpu(net.state_dict()), stats=src['stats']), f'{out}/{arm}-still.pt'); save(f'{out}/{arm}.json'); return dict(seed=seed, device=str(dev), seconds=round(time.time() - t0), pass_seconds=sorted(r['seconds'] for r in log[1:])[len(log[1:]) // 2], val=log[-1]['val'])

def pace(dev, makes=(192, 384, 768), batch=192, hidden=384):
    """seconds a step: making hands (by part), and training on them, for some numbers made at once"""
    sync = (lambda: torch.cuda.synchronize()) if dev == 'cuda' else (lambda: None); g = torch.Generator(dev).manual_seed(5); net = B15.Net(hidden).to(dev); opt = torch.optim.AdamW(net.parameters(), 1e-5); stats = [torch.zeros(19, device=dev), torch.ones(19, device=dev) * 20, torch.zeros(15, device=dev), torch.ones(15, device=dev) * 30]; out = dict(device=torch.cuda.get_device_name() if dev == 'cuda' else 'cpu', makes={})
    def timed(f, n=3):
        f(); sync(); t = time.time()
        for _ in range(n): r = f()
        sync(); return (time.time() - t) / n, r
    with torch.no_grad():
        for m in makes:
            try: s, b = timed(lambda: L.hands(m, g, device=dev)); out['makes'][m] = round(s / m * batch, 4)
            except torch.cuda.OutOfMemoryError as e: out['makes'][m] = 'out of memory'; torch.cuda.empty_cache(); break
        n = batch; w = L.wearings(n, g, dev); sm, P = timed(lambda: torch.cat([f(n // 3, 750, g, dev) for f in L.KINDS.values()])); sr, Q = timed(lambda: L.reach(P, w)); sd, (x, y, v) = timed(lambda: L.render(Q, w, g)); out['parts'] = dict(movement=round(sm, 4), reach=round(sr, 4), render=round(sd, 4))
    x, v = x / B15.SCALE.to(dev), v.float()
    def step(): l, _ = B15.loss(net, x, y, v, stats, numbers=False); opt.zero_grad(); l.backward(); nn.utils.clip_grad_norm_(net.parameters(), 1.); opt.step(); return l
    out['train'] = round(timed(step, 10 if dev == 'cuda' else 1)[0], 4); out['memory_gb'] = round(torch.cuda.max_memory_allocated() / 1e9, 1) if dev == 'cuda' else None; out['finite'] = bool(x.isfinite().all() and y.isfinite().all()); out['all_valid'] = round(float(v.mean()), 4); return out

if __name__ == '__main__':
    if sys.argv[1] == 'pace': print(json.dumps(pace(sys.argv[2] if len(sys.argv) > 2 else 'cpu', *([(24,), 24] if len(sys.argv) < 3 or sys.argv[2] == 'cpu' else []))))
    else: print(json.dumps(train(json.load(open(sys.argv[1])), int(sys.argv[2]), sys.argv[3], sys.argv[4], sys.argv[5] if len(sys.argv) > 5 else 'cpu')))
