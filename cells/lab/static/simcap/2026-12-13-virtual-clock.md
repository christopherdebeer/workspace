# Virtual clock and multirate sampling · 13 December 2026

The simulation programme is virtual-first. Archived recordings may inform or compare field scales. They are not targets for tuning these scenarios and physical collection is not a dependency. This experiment used no recorded input.

Each of eight seeds defines a rig, a permutation of all 32 chords, finger-specific onset delays and travel durations, and phase for continuous three-axis wrist motion. Smoothstep flexion is prescribed kinematics. Each chord occupies one virtual second. A deterministic noise stream keyed by seed and tick allows seeking directly in time. Calibration uses six virtual anchors at the initial reference attitude and remains frozen. Truth and readings travel in separate fields. Only readings and the template bank enter classification.

The master trace uses 120 ticks per second. Paired 10, 30, 60 and 120 Hz observers take subsets of the same observations. This comparison assumes instantaneous conversions with equal per-sample noise, no analogue bandwidth, integration window, packet loss or latency. Moving samples are separated from settled samples. Confirmation requires two consecutive matching predictions and is evaluated at the first settled sample satisfying that test; the streak can begin during movement. Delay percentiles exclude unconfirmed holds. A frame is settled at the end of the last commanded finger trajectory. There are 256 holds. Data are synthetic and mounts and schedules are authored.

| Hz | Readout | Correct / settled | Confirmed holds | Median delay ms | P95 delay ms |
|---:|---|---:|---:|---:|---:|
| 10 | A | 1011/1395 | 208/256 | 66.7 | 366.7 |
| 10 | diff | 1395/1395 | 256/256 | 58.3 | 116.7 |
| 10 | AB | 1133/1395 | 223/256 | 66.7 | 341.7 |
| 30 | A | 3234/4452 | 221/256 | 16.7 | 450.0 |
| 30 | diff | 4452/4452 | 256/256 | 8.3 | 25.0 |
| 30 | AB | 3598/4452 | 226/256 | 8.3 | 258.3 |
| 60 | A | 6540/9011 | 223/256 | 8.3 | 425.0 |
| 60 | diff | 9011/9011 | 256/256 | 8.3 | 8.3 |
| 60 | AB | 7282/9011 | 227/256 | 8.3 | 225.0 |
| 120 | A | 13225/18176 | 225/256 | 0.0 | 441.7 |
| 120 | diff | 18176/18176 | 256/256 | 0.0 | 0.0 |
| 120 | AB | 14702/18176 | 229/256 | 0.0 | 275.0 |

The higher frequencies mainly changed confirmation time and opportunities to observe a correct reading. The differential sensor benefits from perfect rejection of the simulated common background. A zero delay means that the correct prediction was already stable when the fingers reached their endpoints. It is not a zero-latency device. Eight generated trajectories total 256 virtual seconds; one headless execution took 17.2 seconds in this environment, including the four-rate, three-readout comparisons. Out-of-order access to tick 777 reproduced both truth and sensor readings exactly. Next virtual experiments should vary exposure duration, spatial background gradients, within-hold placement variation, and chord duration separately.

Run `node devtools/simcap-timeline.mjs` at the lab source root; optional integer seed arguments select individual scenarios. [Per-seed counts and aggregate delay statistics](/simcap/a/2026-12-13-virtual-clock.json).