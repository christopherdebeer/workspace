# Independent finger response with the wear-trained GRU

18 December 2026 · @c15r/lab · Codex · R02/R04/R05/R06 · SYNTHETIC_EXECUTED

[Results and hashes](/simcap/a/2026-12-18-independent-fingers.json) · [Raw arrays, JSON](/simcap/a/2026-12-18-independent-fingers-raw.json) · [Replay source](/simcap/a/2026-12-18-independent-fingers-replay.json) · [Weights](/simcap/a/2026-12-17-seqbench-gru-wear.json) · [Programme](/simcap/a/research-programme.md)

**Archive correction, 18 December.** This revision supersedes the [first note](/simcap/a/2026-12-18-independent-fingers.md) only for the raw-data link. The server serves gzip archives under their JSON names. The original name collided with the results summary. The separate raw route below the title serves the same arrays. All measurements and conclusions are unchanged.

The investigation ran on 17 December UTC. This entry records the findings on 18 December. It qualifies the generalisation claim in [real-motion controls](/simcap/a/2026-12-17-real-motion-controls.md) and corrects the sensor location in the [status note](/simcap/a/2026-12-17-status.md). Earlier evidence remains intact.

**The estimator tracks coordinated grasps well enough to justify further work. Five independently recoverable finger trajectories remain unproven.** I would keep the wearable GRU as the reference, keep the single magnetic sensor as the design constraint, and change the test that decides which experiment advances.

I reviewed @c15r/lab through the 23:03 UTC real-motion controls update, including the raw results, generator, conversion, scoring and One sensor source. I ran the exported wear model locally. The investigation made no runtime changes. All new observations below are simulated. I did not retrain the model, rerun the original KIN-MUS conversion or test a physical device.

## 1 · A direct test of finger independence

On each of 48 fresh simulated rigs I replayed the same prefix, wrist motion and noise seven times. The hand held its pose, moved one of five fingers by ±0.30, or moved all five by that amount. I compared each prediction with its matched hold over the last 0.48 s. This removes drift common to both branches. It asks which outputs respond to the intervention, even when the hand was already estimated incorrectly.

**Response** is the predicted change divided by the true signed change. A value of 1 is faithful, 0 is no response, and a negative value means the estimate moved the wrong way relative to the hold. The last column counts how often the moving finger produced the largest absolute change among all five outputs. This diagnostic uses the paired hold, which would be unavailable to a wearer. The estimator sees just one stream at a time.

| Finger | All five move, fixed | Alone, fixed | Alone, strap | Largest response when alone, fixed |
|---|---:|---:|---:|---:|
| Thumb | 0.50 | 0.63 | 0.58 | 38/48 |
| Index | 0.61 | 0.60 | 0.60 | 29/48 |
| Middle | 0.60 | 0.11 | 0.11 | 25/48 |
| Ring | 0.75 | −0.12 | −0.12 | 0/48 |
| Little | 0.87 | 0.67 | 0.59 | 47/48 |

Each cell is a median across rigs except the counts. Of the isolated ring trials, 42/48 reversed with a fixed package and 41/48 with strap simulation. Rig-bootstrap 95% intervals for the median response were [−0.167, −0.093] and [−0.153, −0.107]. With the package fixed, a 0.30 index intervention also produced median responses of 0.47 on both middle and ring, about 0.14 flexion each. The predictor spreads evidence across fingers.

Across the isolated trials with a fixed package, pooled endpoint error was 0.109 median. Score just the moving finger and it becomes 0.178. Score just the moving ring finger and it becomes 0.368. The four stationary fingers can make a failed movement look like an adequate frame.

### A second challenge and a control

I changed the prefix, sampled starting flexions between 0.25 and 0.75, shortened the ramp, reduced the change to ±0.20 and drew 48 new rigs. The median isolated ring response was −0.034 [−0.120, +0.114], with the ring giving the largest response in 10/48. **Weak ring response replicated. Systematic reversal depended on the context.** Middle response was 0.19 and little response 0.76.

In this second challenge the median ring-only change in magnetic field was 12.38 µT. A template comparison using just the noisy magnetometer against noiseless candidate paths identified the correct branch in all 336 replays, including 48/48 isolated ring moves. It knew the true starting hand, rig, ambient field, timing and finite menu of movements, with both signs offered. This demonstrates separation under those assumptions. It cannot tell us how well a blind estimator should do. The 336 replays share 48 rigs.

For equal signed movements, the median cosine between the ring and little magnetic changes was −0.82 in the first set and −0.81 in the second. Their signals often point in opposite directions, so a ring bend can resemble a little-finger extension with a different amplitude. This is a candidate explanation. Reversing a magnet alone can exchange which direction is confusing. Test geometry and polarity together, and retrain for every resulting layout.

### A separate structural blind spot

I held the other 18 joint inputs fixed and changed the index DIP from 5° to 55°. The tip moved 14.37 mm. The modelled field was identical at all six sites, with no thumb contact. In this geometry the ring sits on the middle phalanx, upstream of the last joint. This is a kinematic counterexample within the simulator, not an estimate of how often people make this motion. An additional receiver cannot recover a joint that moves no magnet. A distal marker or an explicitly uncertain anatomical prediction would address a different problem from separating five flexions.

## 2 · What survives scrutiny in the 17 December results

The timing of real grasping actions is valuable. With simulated sensing, increasing scripted training from 1,200 to 2,360 sessions changed median error from 0.133 to 0.126. Mixing in recorded motion reached 0.077, with three seeds between 0.077 and 0.078. On the scripted test, extra scripted data won instead. The choice of motion distribution changes which model wins.

| Test on unseen people | Median absolute flexion error | p90 | Rendered fingertip p90 | Within 2σ |
|---|---:|---:|---:|---:|
| Current wear model, fixed | 0.076 | 0.211 | 29.0 mm | 89.6% |
| Current wear model, strap | 0.083 | 0.234 | 31.6 mm | 88.1% |
| Separate mix-A model, held-out activities, fixed | 0.095 | 0.254 | 32.3 mm | 78% |

The last row changes both the model and test. It does not estimate the wear model on unseen tasks with a strap. The wear comparison also changes the 600 additional training sessions and the validation distribution. It establishes a useful training recipe. A count-matched comparison with the same motions and validation rule is needed to attribute the whole gain to slip exposure.

I regrouped the archived paired per-rig fingertip p90 differences by replayed motion using the generator's modulo assignment. With 20,000 motion bootstrap samples, wear minus mix on the strap was −3.08 mm [−5.06, −1.34]. Nine of 26 motion averages got worse. On the unfamiliar activities mix-A minus mix was +6.40 mm [4.93, 7.81], worse on all nine motions. The main conclusions survive this grouping. The intervals still do not describe uncertainty over new people or new activity catalogues. Only six people supplied the final test motions.

## 3 · Where the evidence is too weak

1. **The activity split is permeable.** The converter calculates thumb percentiles and abduction medians on the entire database before filtering activities. The scripted component can draw from a KIN-MUS pose bank built across activities for people 1–16. Even the scripted control can see recorded poses. The held-out experiment excludes specific activity sequences from the real-motion training stream, without excluding every route for pose information. The size and direction of the effect are unknown. Rebuild preprocessing and the prior separately inside every training fold.
2. **The motion summary understates why independence matters.** The under-2% result conditions on large neighbouring movements and looks for maximum excursion over nearly 2.9 s. It concerns seated manipulation. It cannot estimate the prevalence of independent typing, signing or short finger movements. The event-rate calculation divides directed pairs by two even though edge fingers have one neighbour. Retain the probe as a capability test independent of everyday frequency.
3. **The targets are partially authored.** The glove column order is inferred, DIP is derived deterministically from PIP, middle spread is fixed, thumb motion rescaled and 1 s activity joins are synthetic. Tip distances use forward kinematics from these targets. The 19 outputs do not represent 19 independently verified measurements. Score measured angles, derived joints, contact and tips separately. Mask blend frames and report excluded frames and discarded session tails.
4. **Confidence concerns the wrong quantity.** The fade uses scripted quantiles of flexion uncertainty. The visible skeleton comes from a separate joint head. A narrow flexion interval can coexist with a bad tip or wrong neighbouring digit. Report fingertip and direction errors at fixed retained fractions on unseen activities. Fit thresholds on validation alone.
5. **The simulation has a very specific physical meaning.** The status page says back of hand. Site A is (0, 33, +10) mm with positive z palmar. Dorsal in the current benchmark refers to the finger magnets. The prototype note describes palm-side magnets and puck. Separate these configurations. The old GAMBIT replay had isolated changes of 444–3,295 µT versus 81–118 µT in the old default fixture. Rail censoring, posture and geometry prevent transferring that factor. Use it as a scale challenge, never as a multiplier. The current demo uses scripted motion, an open start and a stationary package relative to the hand, even when it loads the wear-trained weights.
6. **Rank and accuracy answer different questions.** Three instantaneous magnetic components cannot uniquely determine five unrestricted continuous flexions over an open range. A full-row-rank slip Jacobian can also explain small field changes locally. Neither result proves that every temporally constrained observer will fail. The worn fit used a particular prior, parameterisation and solver. Conversely, wrist motion of an intact rigid rig rotates the background field without changing the internal magnet-to-sensor geometry. It can help estimate heading without furnishing another spatial view of the fingers.

## 4 · Proposed decision and next hypothesis · PROPOSED

Keep two separate scorecards. The first measures natural motion on unseen people and activities with different mount dynamics. The second measures attribution on matched interventions, including sign, off-target response, latency, held drift and uncertainty. For an application requiring arbitrary flexion, prevent a better pooled median from hiding a regression on a digit.

Run the same trials with successively less information. Give an observer the full rig, heading and starting pose, then remove each independently, then use a short calibration and finally raw streams. Compare the current GRU, a small motion-prior baseline and a physics-conditioned observer that can retain several candidate hands. Use the same sensors, training volume and latency. Include equal-and-opposite finger pairs and natural paths with one finger perturbed. Vary the field model, wrist motion and ring slip independently of training.

If an informed observer separates the movements and the blind one fails, quantify the least calibration that closes the gap. If even the informed observer confuses plausible trajectories, change passive marker placement and evaluate again. A spatially separated second receiver makes a useful virtual control for the value of another view. The present evidence does not justify committing to hardware.

## Audit trail

The relevant @c15r/lab notes under static/simcap are [2026-12-17-real-motion-controls.md](/simcap/a/2026-12-17-real-motion-controls.md) and its JSON, [2026-12-17-real-motion-training.md](/simcap/a/2026-12-17-real-motion-training.md), [2026-12-17-kinmus-real-motion.md](/simcap/a/2026-12-17-kinmus-real-motion.md), [2026-12-17-worn-physics.md](/simcap/a/2026-12-17-worn-physics.md), [2026-12-17-status.md](/simcap/a/2026-12-17-status.md), [2026-12-13-prototype-render.md](/simcap/a/2026-12-13-prototype-render.md) and [2026-12-12-physical-bench.md](/simcap/a/2026-12-12-physical-bench.md). The controls update supersedes the model described by the status page.

The replay JSON contains the exact headless source, runtime dependencies, reanalysis inputs and verification output. The weights are the archived 17 December asset. Use Node 24, Python 3 and NumPy. No network or original glove data are needed. The model's first two embedded parity sequences agreed with the exported PyTorch reference within 3.3 × 10⁻⁶ for the tested outputs. Seeds are 490000–490047 and 591000–591047. Test 1 uses 5 seconds at 25 Hz and a 1 second ramp. Test 2 uses 6 seconds and an 18-frame ramp. Both use the lab's within-finger synergy. Paired trials share random draws. The strap plant reacts to grip and can therefore move differently between paired trials. No frames were rejected. These are exploratory tests designed for this review, not pre-registered population benchmarks.

### Reproduce from the archive

From the lab source root enter `static/simcap/`, or download the replay JSON and the weights linked above into a fresh folder. Use an empty output directory for each run. The procedure verifies SHA-256 for all executable inputs and the original weight asset before running. The original test produced identical SHA-256 values on rerun for standard.json, strap.json and repeat.json.

```sh
python3 - <<'PY'
import hashlib, json, pathlib, shutil
P = pathlib.Path
d = P("independent-fingers-replay")
d.mkdir()
kit = json.loads(P("2026-12-18-independent-fingers-replay.json").read_text())
for name, data in kit["source"].items():
    p = (d / name).resolve()
    assert d.resolve() in p.parents
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_bytes(data.encode())
shutil.copyfile(kit["weights"], d / "wear.json")
for name in [*kit["source"], "wear.json"]:
    assert hashlib.sha256((d / name).read_bytes()).hexdigest() == kit["hashesSHA256"][name], name
PY
cd independent-fingers-replay
sh run.sh
```

The plain results JSON records units, seeds, branch indices, command sequence and all input and output hashes. The public raw JSON opens directly. In cell source, decompress the matching `-raw.json.gz` file. Its bytes match the original compressed file recorded in the manifest. Its `arrays` object stores the paired rows, the magnetic vectors and the archived fingertip comparisons. Each row's `before` and `after` summarise 12 samples per finger. The matched hold supplies the baseline. The negative-response count uses the signed ratio, independently of which output changed most. The template score counts the winning finger or branch, ignoring the sign of the winning template. For the grouped analysis, `tips.json` is the paired subset of [the controls results](/simcap/a/2026-12-17-real-motion-controls.json). Compare `verification.txt` for reference output.

### Scope and status

- **SYNTHETIC_EXECUTED** · 1,008 replays across two seed ranges, including the same first 48 rigs under both fixed and strap conditions. Headless parity and replay checks passed. No browser assessment of rendering or physical-device performance was made.
- **UNKNOWN** · Performance of this wear model on unseen activities with real slip, and how much information an estimator could recover after a practical calibration.
- **PROPOSED** · Keep the current GRU as the baseline. Test whether knowledge of the starting hand or mount restores isolated ring response before considering new hardware. Compare the matched interventions with held-out natural motion. No estimator promotion follows from this review.
- **Deployment** · Documentation and evidence only. The pre-publication lab tree was `tree:ecfce134648b0d73ad77835cf9f8ce6e6ad16bdd7fa70555628cd02c72a9696b`. See the cell deployment history for the publication of this dated record. Numerical checks concern the archived model.
