"""Paired whole-hand inverse experiment for the preselected little-finger ring mount."""
import json
import sys
from pathlib import Path
import numpy as np

src, dst = map(Path, sys.argv[1:])
blocks = []
for split in ("train", "validation", "test"):
    rigs = [json.loads(p.read_text()) for p in sorted(src.glob(split+"-*.json"))]
    blocks.append((np.vstack([r["rows"] for r in rigs]), [len(r["rows"]) for r in rigs]))
results, errors = {}, []
for layout, mag in [("middle", slice(7,10)), ("distal_plus_2mm", slice(10,13))]:
    xs = [np.column_stack((z[:,:7],z[:,mag])) for z,_ in blocks]
    ys = [z[:,13:] for z,_ in blocks]
    mu, sd = xs[0].mean(0), np.maximum(xs[0].std(0),1e-6)
    rng = np.random.default_rng(114)
    w = rng.normal(size=(10,384))/np.sqrt(10)
    bias = rng.normal(0,.5,384)
    def features(x):
        z = np.clip((x-mu)/sd,-8,8)
        return np.column_stack((np.ones(len(z)),z,np.tanh(z@w+bias)))
    x, v, t = map(features,xs)
    g, b = x.T@x,x.T@ys[0]
    def distances(pred,true):
        return np.linalg.norm((pred[:,:15]-true[:,:15]).reshape(-1,5,3),axis=2)
    fits = []
    for penalty in (.1,3,30,300):
        beta = np.linalg.solve(g+penalty*np.eye(len(g)),b)
        fits.append((distances(v@beta,ys[1]).mean(),penalty,beta))
    loss, penalty, beta = min(fits,key=lambda v:v[0])
    pred=t@beta
    d=distances(pred,ys[2])
    dip=abs(pred[:,34]-ys[2][:,34])  # tip15 + thumb5 + 3*4 + little DIP index 2
    per_rig=[a.mean(0) for a in np.split(np.column_stack([d.mean(1),d[:,4],dip]),np.cumsum(blocks[2][1])[:-1])]
    errors.append(np.array(per_rig))
    results[layout]=dict(mean_mm=d.mean(),little_mean_mm=d[:,4].mean(),little_p90_mm=np.quantile(d[:,4],.9),
                         little_dip_mae_deg=dip.mean(),validation_mm=loss,ridge=penalty)
delta=errors[0]-errors[1]
idx=np.random.default_rng(5002).integers(0,len(delta),(10000,len(delta)))
out=dict(layouts=results,rigs=[len(counts) for _,counts in blocks],rows=[len(z) for z,_ in blocks],
         test_seeds=[r["seed"] for r in rigs], metrics=["all_tips_mm","little_tip_mm","little_DIP_deg"],
         gain_middle_minus_distal=delta.mean(0).tolist(), ci95=np.quantile(delta[idx].mean(1),[.025,.975],axis=0).tolist())
dst.write_text(json.dumps(out,indent=1)+"\n")
