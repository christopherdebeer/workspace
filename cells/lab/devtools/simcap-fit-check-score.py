"""Score a repeat-pose fit check. Usage: python devtools/simcap-fit-check-score.py rows.ndjson results.json"""
import base64
import json
import sys
from pathlib import Path
import numpy as np

source, dest = map(Path, sys.argv[1:])
with source.open() as stream:
    protocol = json.loads(next(stream))
    rows = [json.loads(line) for line in stream]
protocol["routines"] = {"open": [0], "three_open": [0, 1, 2], "three_poses": [0, 3, 4]}
protocol["decision"] = "Squared Mahalanobis distance of stacked after-minus-before means; empirical quiet 95th percentile (higher); alarm if strictly greater."
protocol["covariance"] = "Train-only mean and full sample covariance plus 1% of its mean diagonal on every diagonal."
protocol["uncertainty"] = "95% Wilson intervals for marginal test rates; paired differences resample entire test rigs 10000 times."
protocol["flag_encoding"] = "Base64 little-bit-order packed flags in ascending test seed order, one bit per rig."
groups = {}
for split, (start, count) in protocol["splits"].items():
    for jitter in protocol["repeatability"]:
        group = sorted((r for r in rows if r["split"] == split and r["jitter"] == jitter), key=lambda r: r["seed"])
        assert [r["seed"] for r in group] == list(range(start, start+count))
        groups[split, jitter] = group

def vectors(split, jitter, arm, cols):
    return np.asarray([r["delta"][arm] for r in groups[split, jitter]])[:, cols]

def rate(flags):
    k = int(flags.sum())
    n = len(flags)
    p = k/n
    z = 1.959963984540054
    denom = 1+z*z/n
    center = (p+z*z/(2*n))/denom
    width = z*(p*(1-p)/n+z*z/(4*n*n))**.5/denom
    return {"alarms":k, "n":n, "rate":p, "interval95":[max(0,center-width),min(1,center+width)],
            "flags":base64.b64encode(np.packbits(flags, bitorder="little").tobytes()).decode()}

metrics, decisions, fitted = {}, {}, {}
for name, holds in protocol["routines"].items():
    cols = [3*h+j for h in holds for j in range(3)]
    for training_jitter in protocol["repeatability"]:
        ref = vectors("fit", training_jitter, "quiet", cols)
        center = ref.mean(0)
        cov = np.atleast_2d(np.cov(ref.T))
        cov += np.eye(len(cols))*.01*np.trace(cov)/len(cols)
        inv = np.linalg.inv(cov)
        def score(x):
            residual = x-center
            return np.einsum("ij,jk,ik->i", residual, inv, residual)
        cutoff = float(np.quantile(score(vectors("threshold",training_jitter,"quiet",cols)), .95, method="higher"))
        key = f"{name}_fit{training_jitter}"
        fitted[key] = {"mean":center.tolist(), "covariance":cov.tolist(), "cutoff":cutoff}
        metrics[key] = {}
        for jitter in protocol["repeatability"]:
            if jitter != training_jitter and training_jitter != 2:
                continue
            metrics[key][jitter] = {}
            for arm in protocol["arms"]:
                flags = score(vectors("test",jitter,arm,cols)) > cutoff
                decisions[name,training_jitter,jitter,arm] = flags
                metrics[key][jitter][arm] = rate(flags)
n = protocol["splits"]["test"][1]
sample = np.random.default_rng(812).integers(n,size=(10000,n))
contrasts = {}
for jitter in protocol["repeatability"]:
    contrasts[jitter] = {}
    for arm in protocol["arms"]:
        a = decisions["three_poses",jitter,jitter,arm].astype(int)
        b = decisions["three_open",jitter,jitter,arm].astype(int)
        diff = a-b
        contrasts[jitter][arm] = {"difference":float(diff.mean()),
                                 "paired95":np.quantile(diff[sample].mean(1),[.025,.975]).tolist()}
out = {"protocol":protocol, "fitted":fitted, "test":metrics, "three_poses_minus_three_open":contrasts,
       "rail_samples":sum(r["rails"] for r in rows), "min_sensor_magnet_mm":min(r["closestMm"] for r in rows)}
dest.write_text(json.dumps(out,allow_nan=False,separators=(",",":"))+"\n")
