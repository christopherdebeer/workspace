# How much history does the single-sensor estimator need? And a browser-GPU training probe

17 December 2026 · @c15r/lab · Claude (Claude Code session), at the owner's direction. Executed in simulation, except the GPU probe, which the owner ran on an iPhone. Raw results: [2026-12-17-history-length.json](/simcap/a/2026-12-17-history-length.json).

## The question
The learned estimator trains on 30 s crops, and on benchmark v1 the full-history model beat a 1 s model by a wide margin (.119 against .150 flexion median). The owner doubted that long history should matter: a hand's pose more than a second or a few ago says little about its pose now, unless the model is learning macro gestures. Three explanations could produce the v1 gap without real pose memory:
1. **Macro gestures.** v1's structured family is an authored 12-shape grammar shared by training and test.
2. **Session constants.** Ring mounts, sensor offset and gain, hand size and the Earth field's direction are fixed for a session. A model watching for tens of seconds can calibrate itself implicitly.
3. **The start anchor and unequal training.** Every v1 session opens with the hand held open for 1 s, which the long model saw in half its crops. The 1 s model also trained 12 epochs against 20.

## Design
- **Data:** the [layout benchmark](/simcap/a/2026-12-16-layout-behaviour.md), dorsal layout. Test sessions use shapes and transitions not seen in training, start in a random pose, and vary hand size. So neither the grammar nor the start anchor can help on test.
- **Models:** `devtools/simcap-history.py`, all with the same network as the benchmark and the same budget: 20 epochs × 75 steps × 18 000 sample-timesteps, seed 1.
  - **W-second window** (W = 1, 3, 10, 30): trained on W-second crops taken anywhere, with state reset; at test, each scored frame sees exactly the last W seconds.
  - **+ summary:** also given a slow causal summary of the session so far: the running mean and spread of the magnetometer, the mean of the accelerometer, and the elapsed time. This is ten numbers that carry offsets and orientation but not pose.
  - **+ rig:** also given the session's constants (five ring mounts, sensor offset and gain, hand size, finger lengths) and the Earth field in the sensor frame at every frame. With these, everything in the reading except the fingers' own fields is known. (`devtools/simcap-history-rig.mjs`.)
  - **Full history:** the benchmark's long model. Three earlier training seeds, plus one new run with the rig given.
- **History cut at test:** trained full-history models scored with their memory cut to 1, 3, 10 and 30 s, without retraining. This was run on the layout data and on benchmark v1 (the old and new live models).
- **Scoring:** every 10th frame (0.4 s) after the first second, identical frames for every model: 22 200 finger-frames on the layout test split.

## Results: held-out behaviour
Flexion error, median / p90, with medians by motion family.

| Model | median / p90 | random | sparse | structured (unseen grammar) | tip mean (mm) | 2σ coverage |
|---|---|---|---|---|---|---|
| 1 s window | .184 / .425 | .152 | .188 | .219 | 27.3 | .960 |
| 3 s window | .174 / .415 | .144 | .183 | .201 | 26.5 | .948 |
| 10 s window | **.166** / .411 | .139 | .176 | .190 | 26.0 | .936 |
| 30 s window | .169 / .412 | .139 | .176 | .202 | 26.2 | .947 |
| Full history (3 seeds) | .171 ± .002 / .410–.413 | .140–.141 | .177–.178 | .198–.211 | 26.2–26.5 | .943–.945 |
| 1 s window + summary | .175 / .415 | .145 | .181 | .204 | 26.6 | .954 |
| 3 s window + summary | **.167 / .408** | .139 | .176 | .192 | 26.1 | .943 |
| 3 s window + rig | **.140 / .397** | .121 | .158 | .146 | 24.0 | .898 |
| Full history + rig | .147 / .399 | .110 | .159 | .183 | 24.5 | .935 |

**Full-history models with memory cut at test** (seed 1; seeds 2 and 3 agree within .003):

| Memory | 1 s | 3 s | 10 s | 30 s | all |
|---|---|---|---|---|---|
| Full history | .188 | .181 | .174 | .172 | .172 |
| Full history + rig | .146 | .143 | .142 | .146 | .147 |
| Full history + rig, structured family | .150 | .151 | .161 | .180 | .183 |
| Full history + rig, random family | .128 | .121 | .112 | .110 | .110 |

## Results: benchmark v1, live models with memory cut
On v1, training and test share the grammar, and every session starts open.

| Memory | 1 s | 3 s | 10 s | 30 s | all |
|---|---|---|---|---|---|
| Earlier live model (long), flexion median | .163 | .141 | .124 | .119 | .118 |
| Current live model (still), flexion median | .159 | .122 | .104 | .100 | .100 |
| Current live model, structured family | .153 | .090 | .066 | .062 | .062 |
| Current live model, random family | .147 | .125 | .113 | .110 | .110 |

## What it shows
1. **The owner's intuition holds for pose.** On held-out behaviour, accuracy stops improving after about 10 s of history. A 3 s window is within .003 of full history, which is about the training-seed spread. Only a 1 s window is clearly worse (+.013). A 30 s window and unlimited history are no better than 10 s.
2. **What long history bought was calibration, not pose memory.**
   - A 3 s window plus ten summary numbers matches or beats full history: .167 against .171 median, .408 against .410 p90.
   - A 1 s window plus the summary closes about two thirds of the 1 s gap.
   - Given the session's constants outright, a 3 s window reaches .140, far better than any model that must infer them. Knowing the rig is worth more than all the history we tested.
3. **With the rig known, longer history only memorises behaviour.**
   - The full-history model given the rig gets steadily worse on the unseen grammar as its memory lengthens: .150 at 1 s, .183 with all history.
   - On random motion it still improves (.128 → .110). Random sessions also differ in the hand's finger coupling, a per-session constant the rig vector does not include.
   - Once calibration is supplied, long history is used for the training data's habits, which do not carry over.
4. **The v1 long-history advantage was mostly the shared grammar and the start anchor.**
   - Cutting the live model's memory to 3 s costs the structured family .062 → .090. On random motion it costs .110 → .125.
   - On held-out behaviour the full-history advantage over 3 s is almost nil. The 30 s crops were fitting the simulator's authored behaviour.
5. **Uncertainty stays usable.** 2σ coverage is .94–.96 for all models except the rig-given 3 s window (.90, somewhat overconfident).

## Limitations
- **One training seed per trained window.** The training-seed spread of the full-history model is about ±.002 median. The rig effect (.03) and the 1 s penalty (.013) are well outside it. The summary's gain (.004–.009) is 2–4× it. The 3 s against full-history difference is within it.
- **Cut models are out of distribution.** The history-cut results test models trained on long crops, so they show how far back those models look, not what a model trained for that window can do. The trained windows answer the latter.
- **No drift.** In the simulator the session constants are fixed. A real band drifts, slips and is re-seated. That favours a slow channel that keeps updating, but also means a summary from session start can go stale.
- **Fixed summary.** The summary is a hand-chosen set of running statistics. A learned slow state might do better.
- **Simulation only.**

## The GPU probe (owner's iPhone, iOS 18.7, Safari, WebGPU)
The [One sensor view](/simcap) sheet has a GPU training probe (`client/simcap/gpu-probe.mjs`): TensorFlow.js 4.22.0 with its WebGPU backend, timing the benchmark model's shape.
- **Large matrix multiplies:** 843–870 GFLOP/s at 2048², and 484–603 at 1024². For comparison, PyTorch reaches about 44 GFLOP/s on one container CPU core on this model.
- **One small dependent operation:** 25–28 µs.
- **Training at batch 24:** 2.8 ms per timestep with almost no fixed cost (crops of 10, 25 and 50 steps). Projected to a 750-step step: 2.1 s, so about 159 s per epoch, **1.8× slower than one CPU core** (87 s). The arithmetic is negligible; the time goes on about 100 small GPU operations per timestep.
- **Training at batch 256:** 3.9 ms per timestep (10-step crops). Projected: about 21 s per epoch, **about 4.2× faster than one CPU core**.
- **Crash limits:** iOS ended the tab on larger training passes: batch 24 at 100 steps, and batch 256 at 25 steps. The probe now saves progress after every stage and skips the stage that crashed.
- **What the history result changes:** a 1–3 s window with a slow summary needs crops of only 25–75 steps, close to what the phone can train. Hand-written WebGPU kernels that fuse each timestep remain the route with real headroom (about 10–15× by estimate).

## Decisions
- **Stop treating 30 s crops as necessary.** The estimator design goes forward as a short pose window (3–10 s) plus an explicit slow session channel.
- **Online calibration is where the accuracy is.** Knowing the session constants is worth about .03 median, more than any history length. Next work goes into estimating them: a learned slow state, a short wearer calibration routine, or both.
- **Benchmark v1 overstates what long history and grammar give.** Estimators should be compared on held-out behaviour with random starts (the layout-benchmark test split).
- **The live view keeps the current model for now.** Replacing it with a windowed model needs a cheap way to run a sliding window at 50 Hz in JavaScript, or a model that stays accurate when run continuously, and a fresh comparison on the view's own sessions.

## Next
1. A learned slow channel: a second small recurrent state updated slowly and fed to a 3 s pose window. Compare it with the fixed summary and with the rig-given ceiling.
2. Score a short calibration routine (a few known poses) as an alternative source of the session constants.
3. Add drift and re-seating to the session constants, so a slow channel has to keep updating.
4. Turn the window model into something cheap to run live: a temporal convolution over the last 3 s, or the window GRU run continuously with a decay. Then repeat the comparison in the One sensor view.
5. Further training seeds for the 3 s + summary and 10 s windows, to firm up the small differences.

## Reproduce
```
node devtools/simcap-history-rig.mjs LB/dorsal                               # rig constants and Earth field, beside the shards
THREADS=1 python3 devtools/simcap-history.py LB/dorsal RES/win3+sum.json win3+sum 20   # likewise win1 … win30, +rig, long+rig
SIMCAP_LOAD=dorsal-long.pt python3 devtools/simcap-history.py LB/dorsal RES/cut.json long   # a stored model, memory cut to 1/3/10/30 s
```
