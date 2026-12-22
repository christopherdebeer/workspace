# Correction and deployment: the learned single-sensor estimator in the One sensor view

16 December 2026 · @c15r/lab · Claude (Claude Code session), at the owner's direction.

## Correction
The [sequence benchmark note](/simcap/a/2026-12-16-sequence-benchmark.md) and its index and programme entries said a learned sequence estimator "becomes the single-sensor reference". When written, that overstated the state.
- The trained weights existed only in a temporary session directory.
- No view used the model; the One sensor view still rendered the 3-coordinate filter.

The benchmark's numbers stand; the claim about status did not. This note records the steps that make it true. The earlier entries are left unedited, as the programme's rules require.

## What changed
- **Weights:** [2026-12-16-seqbench-gru.json](/simcap/a/2026-12-16-seqbench-gru.json), the `long` variant of the benchmark.
  - Format: float32, base64-encoded.
  - Weight SHA-256: `69c51bffc5671ef10fb06985ce7bff2b94e17dc01d20dd8f1b11723fa5dbd5f0`.
  - It carries the input scaling and the output scaling. The output scaling was recomputed from the training split exactly as the trainer does.
  - It also carries a parity set: two test sessions × 150 steps of inputs, with the PyTorch outputs for them.
  - Exported by `devtools/simcap-seqbench-export.py`.
  - The other three variants were not stored (short, imuonly and randomonly). Their checkpoint hash prefixes, as files: `cdd50bd39624c198`, `575102e05024be93`, `ad50bb74cd7b6249`. They can be retrained from the committed generator and trainer.
- **Inference in plain JavaScript:** `client/simcap/seqmodel.mjs`.
  - `devtools/simcap-seqmodel.test.mjs` checks it against PyTorch on the parity set: largest difference 3.3×10⁻⁶ across flexion means, log-variances and standardised joints.
- **The One sensor view** (`single-stage.mjs`, `single-worker.mjs`):
  - **Default estimator:** now "learned model". The worker fetches the weights once and runs the model on the session's raw magnetometer, gyro and accelerometer streams.
  - **Rate:** the view's sessions run at 50 Hz, so every second sample is fed to the 25 Hz model and each output is held for two frames.
  - **Rendering:** the ghost hand is drawn from the model's predicted joints. Each finger is tinted by its flexion error.
  - **Readout:** five fingers, each with ± one standard deviation.
  - **The filter** is still offered, with the 12-pose routine, the nominal rig or the oracle rig.
  - **Error figures:** the status line and the 10-second statistics now report per-finger flexion error for every estimator, so the two compare on equal terms.
  - **Palmar rings:** the status line says the model was trained with back-of-finger rings only.

A 40 s session takes about 0.7 s of inference in Node.

**Spot checks in Node** (view sessions, seed 101, dorsal), per-finger flexion error median / p90:

| Hand | Median | p90 |
|---|---|---|
| natural | .151 | .344 |
| independent | .137 | .386 |
| exact synergy | .132 | .303 |

These sessions use the view's own motion generator, the benchmark's random family.

**Headless checks**, Chromium with SwiftShader:
- One sensor view: learned (default), nominal filter and palmar, with no page errors.
- Array, Bench, Replay and the preview: no page errors.

## Still not done
- The Bench and Replay views do not use the model.
- No real recording has been run through it: the GAMBIT check is listed as next in the benchmark note.

Deployment status is recorded separately in the research index.
