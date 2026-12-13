"""Score the deterministic benchmark. Pass the generated directory and output JSON."""
import json
import sys
from pathlib import Path

import numpy as np

source, destination = map(Path, sys.argv[1:])
lags = [0, 1, 3, 7, 15]
policies = ["prior", "imu_history", "mag_now", "fused_now", "fused_history",
            "raw", "estimated", "oracle"]
digits = ["thumb", "index", "middle", "ring", "little"]


def load(split):
    sessions = []
    for path in sorted(source.glob(split + "-*.json")):
        record = json.loads(path.read_text())
        data = np.array(record.pop("fr"))
        rows = np.arange(45, len(data))
        valid = (data[:, 45] == 0) & (data[:, 46] >= .006)
        rows = rows[np.all(valid[rows[:, None] - lags], axis=1)]
        hist = data[rows[:, None] - lags, :9]
        sessions.append((record, rows, hist, np.column_stack([data[rows, 9:45], data[rows, 67:70]]), data[rows, 47]))
    return sessions


def inputs(record, rows, hist, policy, shift):
    if shift:
        hist = hist.copy()
        hist[:, :, 6:9] = np.roll(hist[:, :, 6:9], len(rows) // 2, axis=0)
    # Identical elapsed-time input to all models. No posture, coupling or wear truth.
    x = [np.minimum(rows[:, None] / 25, 4)]
    if policy == "imu_history":
        x.append(hist[:, :, :6].reshape(len(rows), -1))
    if policy == "mag_now":
        x.append(hist[:, 0, 6:])
    if policy == "fused_now":
        x.append(hist[:, 0])
    if policy in ("fused_history", "raw", "estimated", "oracle"):
        x.append(hist.reshape(len(rows), -1))
    if policy in ("raw", "estimated", "oracle"):
        x.append(np.tile(record["refs"][policy], (len(rows), 1)))
    return np.column_stack(x)


def arrays(sessions, policy, shift=False):
    return np.vstack([inputs(r, t, x, policy, shift) for r, t, x, _, _ in sessions])


def distances(pred, truth):
    return np.linalg.norm((pred-truth)[:, :15].reshape(-1, 5, 3), axis=2)


def summary(dist, angles):
    return {"mean_mm": dist.mean(), "median_mm": np.median(dist), "p90_mm": np.quantile(dist, .9),
            "finger_mean_mm": dict(zip(digits, dist.mean(axis=0))),
            "angles_mae_deg": angles.mean(), "per_angle_mae_deg": angles.mean(axis=0).tolist()}


train, val, test = map(load, ["train", "validation", "test"])
yt, yv, ye = [np.vstack([s[3] for s in split]) for split in (train, val, test)]
paired = load("paired")
out = {}
rig_errors = {}
for policy in policies:
    a, b, c = [arrays(s, policy) for s in (train, val, test)]
    mean, scale = a.mean(axis=0), np.maximum(a.std(axis=0), 1e-6)
    rng = np.random.default_rng(114)
    weights = rng.normal(size=(a.shape[1], 384)) / np.sqrt(a.shape[1])
    biases = rng.normal(0, .5, size=384)

    def features(x):
        z = np.clip((x - mean) / scale, -8, 8)
        return np.column_stack([np.ones(len(z)), z, np.tanh(z @ weights + biases)])
    a, b, c = map(features, (a, b, c))
    gram, cross = a.T @ a, a.T @ yt
    candidates = []
    for lam in (.1, 3, 30, 300):
        beta = np.linalg.solve(gram + lam * np.eye(len(gram)), cross)
        candidates.append((distances(b @ beta, yv).mean(), lam, beta))
    loss, penalty, beta = min(candidates, key=lambda row: row[0])
    pred = c @ beta
    dist = distances(pred, ye)
    angles = abs(pred[:, 15:36] - ye[:, 15:36])
    result = summary(dist, angles)
    result["coord_mae"] = dict(zip(["thumb", "index", "grasp"], abs(pred[:,36:] - ye[:,36:]).mean(0)))
    radii = np.quantile(distances(b @ beta, yv), .9, axis=0)
    result["validation_p90_radius_mm"] = dict(zip(digits, radii))
    result["test_fraction_inside_radius"] = dict(zip(digits, (dist <= radii).mean(0)))
    boundaries = np.cumsum([len(s[1]) for s in test])[:-1]
    rigs = np.array([v.mean() for v in np.split(dist, boundaries)])
    result.update(val_mean_mm=loss, ridge=penalty, worst_rig_mean_mm=rigs.max())
    result["rigs"] = [dict(seed=r["seed"], coupling=r["coupling"], minutes=r["minutes"], mean_mm=v)
                      for (r, *_), v in zip(test, rigs)]
    def subset(field, key):
        return np.concatenate([np.full(len(s[1]), s[0][field] == key) for s in test])
    result["subsets"] = {}
    for field, values in [("coupling", ("tight", "natural", "independent")), ("minutes", (0, 30, 120))]:
        for key in values:
            mask = subset(field, key)
            result["subsets"][str(key)] = summary(dist[mask], angles[mask])
    contact = np.concatenate([s[4] for s in test]) > 0
    for name, mask in (("contact", contact), ("no_contact", ~contact)):
        result["subsets"][name] = summary(dist[mask], angles[mask])
    if policy == "estimated":
        ctrl = features(arrays(test, policy, shift=True)) @ beta
        result["mag_shift_mean_mm"] = distances(ctrl, ye).mean()
    if policy in ("fused_now", "estimated"):
        # Fixed model, fresh rigs, identical movements and sensor noise draws at each age.
        paired_results = {}
        for minutes in (0, 30, 120):
            block = sorted((s for s in paired if s[0]["minutes"] == minutes), key=lambda s: s[0]["seed"])
            errors = []
            signal_deltas = []
            for session in block:
                base = next(s for s in paired if s[0]["minutes"] == 0 and s[0]["seed"] == session[0]["seed"])
                if not np.array_equal(session[1], base[1]) or not np.allclose(session[3], base[3]):
                    raise ValueError("Paired frames or achieved labels differ")
                x = features(arrays([session], policy))
                errors.append(distances(x @ beta, session[3]).mean())
                signal_deltas.append(np.linalg.norm(session[2][:, 0, 6:] - base[2][:, 0, 6:], axis=1).mean())
            if minutes == 0:
                fresh_errors = np.array(errors)
            change = np.array(errors) - fresh_errors
            idx = np.random.default_rng(583).integers(0, len(block), (10000,len(block)))
            paired_results[str(minutes)] = dict(rigs=len(block), mean_mm=np.mean(errors),
                increase_mm=change.mean(), ci95_mm=np.quantile(change[idx].mean(axis=1), [.025,.975]).tolist(),
                mean_field_displacement_uT=np.mean(signal_deltas))
        result["paired_wear"] = paired_results
    out[policy] = result
    rig_errors[policy] = rigs
    print(policy, round(result["mean_mm"], 2), flush=True)

rng = np.random.default_rng(5002)
idx = rng.integers(0, len(test), (10000, len(test)))
intervals = {}
for base in policies:
    delta = (rig_errors[base] - rig_errors["estimated"])[idx].mean(axis=1)
    intervals[base] = dict(gain_mm=float((rig_errors[base] - rig_errors["estimated"]).mean()), ci95_mm=np.quantile(delta, [.025, .975]).tolist())
cal_gap = np.array([np.array(s[0]["refs"]["estimated"]) - s[0]["refs"]["oracle"] for s in test])
meta = dict(split_rigs=[len(s) for s in (train, val, test)], split_scored_frames=list(map(len,(yt,yv,ye))),
            excluded_after_warmup=[355*len(s)-sum(len(v[1]) for v in s) for s in (train,val,test)],
            test_contact_fraction=contact.mean(), cal_est_oracle_rms_uT=np.sqrt((cal_gap**2).mean()),
            test_seeds=[s[0]["seed"] for s in test], gains_over_estimated_sign="positive favours estimated",
            paired_rig_bootstrap=intervals)
destination.write_text(json.dumps(dict(method=meta, models=out), indent=1, allow_nan=False) + "\n")
