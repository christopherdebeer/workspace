# SIMCAP Observatory v0.1 review · 12 December 2026

Reviewed the deployed [observatory](https://c15r-lab.on.parc.land/simcap), its source and its [v0.1 record](/simcap/a/2026-12-12-observatory-v0.1.md). Model revision sha256:7a5dcd0c061f3cd185f52652e27ddc7ebc357bad28bbd95db67fe5f081a545fb. [Review calculations](/simcap/a/2026-12-12-observatory-review.json).

## Executed synthetic checks

The default seed reproduced 48, 236 and 124 exact poses out of 768 for fixed reference, attitude correction and A−B respectively. The sweep samples 24 orientations of the same schematic hand. Per-finger accuracy from the corresponding confusion matrices reveals a different design trade-off.

| Method | Thumb | Index | Middle | Ring | Little |
|---|---:|---:|---:|---:|---:|
| fixed | 53.0% | 57.3% | 51.6% | 55.5% | 58.7% |
| attitude | 73.7% | 69.0% | 63.7% | 63.3% | 86.6% |
| differential | 99.1% | 72.1% | 56.5% | 53.0% | 67.3% |

A−B preserves an unusually strong thumb distinction while the ring approaches the balanced 50% bit baseline. Attitude correction reaches 86.6% on the little finger. Both methods' closest clean pairs exchange middle and ring with the other fingers unchanged. Their distances are 0.744 µT for sensor A and 0.319 µT for A−B. Differential subtraction discards the shared component of the hand signal along with the background. A fair hardware comparison should keep both three-axis readings, use the same attitude information, and evaluate on matched observations.

In the reference configuration all 32 corrected template vectors can be reconstructed from six: the open-hand baseline plus the sum of the appropriate single-finger changes. Largest reconstruction error across 32 clean templates was 1.465e-14 µT. This is a consequence of independent finger kinematics and linear superposition in the unclipped simulator. The middle and ring changes point in almost the same direction. The experiment does not establish this degree of independence or these magnitudes on hardware.

## Calibration and evaluation

The attitude estimate is computed from true synthetic yaw and pitch with a prescribed perturbation. Thus its score is conditional on that external estimate. The moment slider changes the true device and the template bank together. The shift slider moves every magnet by the same signed distance along its own axis. In the sweep, offset and shift are redrawn between chords. There is no persistent calibration or re-donning history to recover. Repeat sweep replays seed 17; it supplies reproducibility, not additional observations.

Proposed R01 test: verify GAMBIT sensor units, frame and ring conventions first. At comparable orientations, use an open reference plus five independent finger changes if present, or estimate the same six coefficients from a full-rank subset of available labels. Hold out chords before fitting and report missing coverage explicitly. Compare held-out vector residuals in µT with repeated-pose scatter, nearest competing chord and a direct empirical template on classes with sufficient independent repeats. In a second stage freeze the calibration and replay another session or mount. Compare reuse, open-hand re-zero and a short recalibration, recording time, exact-chord accuracy and abstention. One session can test additivity internally; it cannot establish transfer to a new mount. If this geometry makes middle/ring intrinsically ambiguous, screen marker orientations, sensor position and a reduced chord vocabulary using worst-pair performance.

## Observed interface and provenance

Changed from open to index-only and selected Pose correction in the deployed UI with other settings at default. Ground truth EFEEE, predicted EEEEE, runner-up EFEEE, displayed margin 0.0 µT (rounded). The hand canvas cropped the thumb tip and some dipole indicators in the inspected desktop view. The “Second candidate” line uses the runner-up label with the winner's distance (main.js draw; model.js infer). The clipping indicator combines sensors A and B even for an A-only method. Show per-candidate residuals, per-finger errors and the identities/counts behind a selected confusion cell. Distinguish replaying a seed from sampling a new one.

The deployed app had a method link only. At review, the archive additions were present in cell source; the previous archive deployment failed the 262,144,000-byte unzipped size limit. This review records findings in source. Real recordings and mobile layout were not tested in this review.

## Reproduction

With the archived model saved as model.mjs, put the code below in review.mjs beside it and run `node review.mjs`. Finger order is thumb, index, middle, ring, little. Each finger denominator is 768.

```js
import {benchmark,defaults,NAMES,templates,norm,sub,add,selfTest} from './model.mjs';
function review() {
const rows=benchmark(defaults);
const byFinger=rows.map(row=>({mode:row.mode,correct:NAMES.map((_,i)=>row.confusion.reduce((s,cols,k)=>s+cols.reduce((a,n,p)=>a+(((k^p)&(1<<i))===0?n:0),0),0))}));
const t=templates('attitude',defaults);
const basis=Array.from({length:5},(_,i)=>sub(t[1<<i],t[0]));
const residuals=t.map((v,k)=>norm(sub(v,basis.reduce((p,d,i)=>(k&(1<<i))?add(p,d):p,t[0]))));
return {selfTest:selfTest(),seed:defaults.seed,totals:rows.map(r=>({mode:r.mode,correct:r.correct,total:r.total,fingers:r.fingers,closest:r.closest})),byFinger,basis_uT:basis,basis_norm_uT:basis.map(norm),maxAdditiveError_uT:Math.max(...residuals)};
}
console.log(JSON.stringify(review(), null, 2));
```
