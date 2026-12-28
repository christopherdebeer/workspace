"""Which parts of the set-up does a told model lean on? Free, CPU (2026-12-24, bet 13 note).
python3 devtools/simcap-told-parts.py DATA_DIR OUT.json TOLD.pt[,TOLD.pt] PART[,PART]     (run parts side by side)
Each part is given wrong: another session's values (swapped), or its own with a quarter of the usual spread added (quarter). The model was
trained to trust these numbers, so a rise shows how much it leans on a part, not what an untold model loses by not knowing it."""
import importlib.util, json, os, sys
import numpy as np
os.environ['TESTS'] = 'broad'; here = os.path.dirname(os.path.abspath(__file__)); spec = importlib.util.spec_from_file_location('e', f'{here}/simcap-setup-eval.py'); E = importlib.util.module_from_spec(spec); spec.loader.exec_module(E)
PARTS = {'none': [], 'ring fit': range(0, 20), 'ring creep': range(20, 25), 'sensor place': range(25, 28), 'sensor turn': range(28, 37), 'sensor offsets': range(37, 40), 'earth': [40, 41], 'metal': range(42, 46), 'flip': [46], 'calibration': range(47, 56), 'nudge': [56]}
X, Y, V, ses = E.data(sys.argv[1], 'broad'); C = E.vectors('broad', ses); rng = np.random.default_rng(0); order = np.roll(np.arange(len(C)), 7); out = {}
for part in sys.argv[4].split(','):
    k = list(PARTS[part])
    for how in ('swapped', 'quarter') if k else ('exact',):
        D = C.copy()
        if how == 'swapped': D[:, k] = C[order][:, k]
        if how == 'quarter': D[:, k] += .25 * C[:, k].std(0) * rng.normal(size=(len(C), len(k))).astype('f4')
        out[f'{part} {how}'] = round(float(np.mean([np.median(np.abs(E.predict(p, X, D)[0] - Y)[V]) for p in sys.argv[3].split(',')])), 4); print(part, how, out[f'{part} {how}'], flush=True)
json.dump(out, open(sys.argv[2], 'w'))
