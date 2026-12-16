# SIMCAP · Does a steadier mount improve finger tracking?

15 December 2026 · Executed virtual study · One palm magnetometer, co-mounted IMU and five passive rings.

**Advance the hybrid magnetic layout to the next virtual comparison.** Its four axial annuli and radial thumb disc improved fingertip tail error in both held-out groups relative to five dorsal discs. The saddle reduced package movement in both groups, but its tracking benefit depended on loading. Triggering a reseat from the three-pose reference form yielded no reliable improvement for the hybrid saddle.

## Evidence under combined package load and ring slip

Each test group contains 64 fresh virtual rigs. All four hardware configurations see the same achieved motion, wrist motion and paired noise within each rig. The lighter group uses different rigs and 40% of the primary driving force. Rates from the two groups cannot establish a within-rig force response. Primary tracking scores below use the original enrolment throughout.

| Package and magnets | Primary mean tip error | Primary pooled p90 | Lighter mean tip error | Lighter pooled p90 |
|---|---:|---:|---:|---:|
| Strap, five dorsal discs | 27.33 mm | 51.72 mm | 27.54 mm | 53.14 mm |
| Saddle, five dorsal discs | 26.97 mm | 51.04 mm | 27.44 mm | 52.94 mm |
| Strap, hybrid | 25.81 mm | 50.07 mm | 25.49 mm | 48.40 mm |
| Saddle, hybrid | 25.35 mm | 49.57 mm | 25.54 mm | 48.40 mm |

For the paired comparison, each rig contributes its own 90th-percentile fingertip error. On the saddle, the hybrid improved this measure by **3.07 mm** (95% rig-bootstrap interval 0.97–5.25) under primary load and **3.51 mm** (1.43–5.53) under lighter load. For the hybrid, switching from strap to saddle improved it by **1.43 mm** (0.28–2.68) under primary load and **0.00 mm** after rounding (−0.41 to +0.40) under lighter load. These intervals resample test rigs, conditional on the trained estimators. They are a different statistic from the pooled percentiles in the table.

The clearest digit-level change was the ring finger. On the saddle its pooled p90 fell from 55.7 to 45.8 mm under primary load and from 61.6 to 52.1 mm under lighter load. The index finger was slightly worse with the hybrid in both groups. With the primary hybrid saddle, the time-only prior averaged 31.37 mm, IMU-only 32.03 mm and holding the last pre-check estimate 33.08 mm, against 25.35 mm with the magnetic history. The false movement of a truly held fingertip still reached 21.69 mm at p90. A validation-selected causal smoother gave 21.95 mm on that hold. This estimator still struggles to show a motionless hand faithfully.

## Mechanical registration and the reference form

The six-coordinate, overdamped seat model includes a strap restoring force, frictional slip and a skin displacement state. The saddle adds compliant stops at separated contact points. Flexion, wrist motion and a transient load drive the same two mounts. Under primary load, pooled p90 package translation fell from **4.30 to 1.20 mm** and the norm of its Euler-angle change from **20.38° to 7.51°**. Under lighter load these fell from **1.00 to 0.51 mm** and **4.48° to 3.01°**. Angles are Euler-component norms. The peak primary strap response was 34.47° and 9.14 mm. These are stress scenarios with assumed stiffness, friction, damping and preload. No prototype measurements establish how often either regime occurs.

At a reference visit the hand settles against compliant fingertip stops with a joint-posture preference, imperfect seating and pad offsets. A flat-rest control supplies a common plane. The form is size-matched to the virtual hand with an adjustment error. For one open hold, primary freehand / flat / formed fingertip revisit RMS was **9.65 / 9.20 / 1.99 mm**. Joint revisit RMS was **4.50° / 4.39° / 3.07°**. The 3.07° is a between-visit RMS difference. The previous 0.5° result used an imposed per-visit input standard deviation. The form can position fingertips fairly closely while permitting appreciable movement of intermediate links.

On the hybrid saddle the three-pose check triggered on **41/64** combined-wear trials and **14/64** quiet trials in the primary group. In the lighter group these counts were **21/64** and **13/64**. The detector received paired magnetic references, with a stable-control threshold set on separate calibration rigs. The fraction of package-triggered alarms depends on how far the mount actually moved. These arms span multiple amplitudes. They do not measure sensitivity at a fixed 2 mm shift. The quiet false-alarm rates alone exceed the proposed 5% gate.

A triggered reseat changed primary hybrid-saddle within-rig p90 by −0.02 mm (−0.36 to +0.33), and by −0.08 mm (−0.33 to +0.12) in the lighter group, where negative values favour reseating. An isolated ring change can trigger the check, and reseating the package leaves the ring displaced. The evaluation treats the check as a paused measurement and does not charge for the time, effort or interruption of reseating. Those costs would make the case for a routine reseat weaker.

## Arbitrary poses and uncertainty

Across eight independent rigs per layout, the stationary and moving hands produced identical board packets at every one of 76 samples over three seconds. The simulated wrist was stationary in both paths. The moving ring tip finished 37.14 mm from its stationary counterpart. Both layouts returned identical point predictions for the two histories. Their calibrated ring-tip regions covered both endpoints on all eight rigs per layout, with radii of 43–58 mm for dorsal and 52–74 mm for hybrid. That is a broad region for a fingertip. The matched cases are constructed counterexamples, not estimates of prevalence.

In the ordinary primary hybrid-saddle combined arm, nominal 90% regions covered 85–92% of tips by digit. All-digit coverage on the worst rig was 63%. The tracker offers feasible whole-hand examples retrieved from causal sensor features; it does not maintain a biomechanical posterior through time. The experimental regions describe validation errors and can be overconfident on a new rig.

The isolated end-joint probes give a placement test. Flexing the index, middle or ring DIP by 70° moved the fingertip approximately 19.5, 21.8 or 20.6 mm. Its own magnet sits upstream of that joint. Both layouts had zero endpoint field change and zero predicted motion relative to a stationary control at the same time on these probes. The little finger's distal magnet did register motion. **Next test:** move one additional annulus at a time onto the distal segment in the hybrid, retain equal material and the little-distal control, and compare independent DIP recovery, whole-hand p90 and matched-history ambiguity on fresh rigs. Keep the saddle as a high-load control. Defer an automatic reseat and a hardware change until their downstream benefits are established.

## Method, limits and relation to the afternoon deployment

- Each session lasts ten seconds at 25 Hz. There are 84 training rigs, 24 for estimator tuning and 64 for calibration. Two disjoint sets of 64 score the primary and lighter loads using the same development partitions. Outer rigs include held-out hand-size/stiffness bands and a held-out family of asynchronous MCP/PIP pulses. The four arms are quiet, package load, ring slip, and combined. Every intervention has its own counterfactual on the same hand. In the outer evaluations one case is one rig, regardless of the number of frames.
- Both designs retain the distal little mount and the same magnetic volume per digit. The dorsal control uses five discs. The challenger uses a radial thumb disc, four axial annuli and polarity ++--- from thumb to little finger. The result applies to the entire configuration, so geometry and polarity effects cannot be assigned separately.
- Reference and ground-truth states are isolated from inference. Features are capped time since the opening cue, observed fields and their past differences, and package gyro/accelerometer histories. Ridge regression with fixed nonlinear features predicts tip coordinates. The point estimate is projected onto a realised training hand. A neighbourhood of 24 training observations supplies alternative shapes and per-finger spreads, calibrated on held-out rigs. Each geometry's estimator is trained separately. The post-check scores use every third sample beginning after a 14-frame washout. The held-last comparison freezes the last pre-check estimate.
- Simulated hand scale and finger lengths vary. Thumb contact is computed in the native geometry before scaling. The mount uses a reduced-order skin/friction model, one persistent ring slip and a simplified wrist/IMU trajectory. There is no pressure distribution or measured soft-tissue model. There were zero rail samples. The primary minimum conservative disc-centre distance was 33.44 mm. The 12-versus-24-substep maximum difference on four test rigs was 0.0054 mm in generalised displacement coordinates. Separate parity checks matched the native dorsal model and the archived hybrid finite-volume fixture.
- The cell deployment at 16:51 UTC added the shared stage, practical-calibration single-sensor and array views, virtual bench and recorded GAMBIT replay. The stage's ghost shows the estimate of its selected live solver. The benchmark here uses a separately trained causal fingertip estimator. Its regions and scores belong to this research replay. All seven shared numerical dependencies matched the bench sources when the study was resumed. We regenerated the data and obtained the same raw hashes as the interrupted run.

## Reproduce

Run from the lab source root using Node 24 and Python with NumPy and SciPy. The mild generator writes only fresh test rigs and reuses the primary development partitions. The verifier checks source fixtures, finite outputs, a fixed achieved pose during the hold, bit-identical pre-intervention samples and matched inertial channels. The companion HTML exposes one recorded matched case for each geometry.

```sh
mkdir -p out/seat-primary out/seat-mild
node devtools/simcap-seat-replay.mjs out/seat-primary
node devtools/simcap-seat-replay.mjs out/seat-mild 0 1 mild
cp out/seat-primary/31[012]*.* out/seat-mild/
node devtools/simcap-seat-probes.mjs out/seat-primary/probes.json
node devtools/simcap-seat-verify.mjs out/seat-primary
node devtools/simcap-seat-verify.mjs out/seat-mild
OPENBLAS_NUM_THREADS=1 python devtools/simcap-seat-score.py out/seat-primary out/seat-primary/probes.json out/seat-primary/score.json
OPENBLAS_NUM_THREADS=1 python devtools/simcap-seat-score.py out/seat-mild out/seat-primary/probes.json out/seat-mild/score.json
```

The two archived JSON results contain seeds, per-rig paired endpoints, policy and digit summaries, error intervals, coverage and ambiguity probes. Raw observation/truth/metadata SHA-256 in verifier order is `4506d67ed4797fa6b4ac2bbb5ac4b8347324002b89c50ff298b1627b74995a5d` for primary and `aaba1d562c759b724f9fc3ed0e9435e1219343fff8aa0634f1581e52745df926` for lighter load.

[Primary results](/simcap/a/2026-12-15-seat-primary.json) · [Lighter-load results](/simcap/a/2026-12-15-seat-mild.json) · [Matched-hand replay](/simcap/a/2026-12-15-matched-hand-replay.html) · [Earlier fit check](/simcap/a/2026-12-15-fit-check-review.md)
