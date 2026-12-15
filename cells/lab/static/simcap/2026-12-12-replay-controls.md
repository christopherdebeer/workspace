# December 12, 2026 · GAMBIT replay controls

A sensitivity check on the December 31, 2025 capture asked whether packet clipping or wrist pose accounted for the raw six-reference baseline's failure. It uses the source SHA in the [physical bench record](/simcap/a/2026-12-12-physical-bench.md) and the same hold definitions.

First, remove every sample with a raw count at either signed 16-bit endpoint from calibration and evaluation. For each compound frame, compare observed field to the predicted field and to the open-only reference. Median framewise prediction errors in acquisition order (fist, thumb-index, ring-little, middle-ring-little) are 4,705, 858, 2,869 and 3,248 µT. The corresponding open-only errors are 891, 756, 503 and 1,731 µT. All 806 compound frames have sufficient anchor support. Excluding reported rails alone does not rescue the model. These framewise medians are distinct from the distances between hold medians in the first analysis.

Second, restrict to gyro magnitude ≤15°/s and accelerometer norm 0.9–1.1 g, and match the gravity direction of each test sample to reference samples within 15°. Require at least five eligible samples from each necessary contributing reference pose, including open. Of 71 eligible compound frames, zero had complete anchor support. Tilt and motion matching yields no estimate. Yaw remains unconstrained. The data cannot distinguish pose-dependent coupling from differing wrist attitude and mount geometry under this protocol.

Reproduce with `python devtools/simcap-matched.py CAPTURE.json`. [Exact counts and configurations](/simcap/a/2026-12-12-matched-replay.json). Rails are packet endpoints; hardware censoring may occur before these endpoints.
