# SIMCAP remount study · 13 December 2026

Executed synthetic study using physical model sha256:571792b3a6b15356636ee564caf50fab2e6da784cfca6c44f8ab423ac2e18955. Twenty seeded rigs each undergo one persistent remount. Initial rig varies palm sensor position, closure and coupling. The remount shifts the palm sensor and displaces and tilts one ring (four sessions per finger). Calibration occurs at one wrist attitude. Each method receives the same three noisy readings per chord over 32 chords per session. The moving condition draws independent roll, pitch and yaw offsets up to ±35° per reading; it samples static attitudes and has no motion dynamics. Seeds, ranges and noise pairing are specified in devtools/simcap-remount.mjs. Run from the lab root with node devtools/simcap-remount.mjs. [All session settings and counts](/simcap/a/2026-12-13-remount-results.json).

| Wrist during test | Calibration | Palm A | A−B | Joint A+B |
|---|---|---:|---:|---:|
| fixed | Reuse | 56.6% | 73.6% | 63.9% |
| fixed | Open re-zero | 89.2% | 80.1% | 88.1% |
| fixed | Six poses | 100.0% | 100.0% | 100.0% |
| moving | Reuse | 50.8% | 73.6% | 56.0% |
| moving | Open re-zero | 76.2% | 80.0% | 80.7% |
| moving | Six poses | 89.5% | 100.0% | 94.9% |

1,920 readings per cell. The independent remount count is 20. No calibration bank was invalid. Re-zero captures 16 open readings; full recapture uses 96 readings across six poses. Neither procedure has a measured human completion time. Fixed versus moving changes only the wrist offsets in the test observations. In the moving condition subtraction cancels the simulated spatially uniform Earth field. The two sensors have no spatial background gradient or inter-sensor gain mismatch in this model. The perfect six-pose differential score is conditional on those assumptions. Joint nearest-template inference gives equal weight to both sensor vectors and does not estimate the common background. Mount distributions are authored sensitivity ranges, not measured population distributions.

## Identifiability of the suggested real-data coupling fit
The recorded masks are 0,1,2,4,8,16,3,24,28,31. Construct a row with intercept, five individual finger indicators, and the four products of adjacent finger indicators. Gaussian elimination gives rank 10 for the ten unique chords. Holding out any one of 3,24,28,31 leaves rank 9; restoring its row raises rank to 10 every time. Thus the missing prediction can vary while preserving every training mean. Repeating frames within those chords does not add a design direction. A regularizer would choose an extrapolation. Additional independent compound chords, particularly index–middle and middle–ring in isolation, would test that choice. Neither this rank check nor the synthetic study establishes tendon coupling in a wearer.

Next discriminating virtual test: replay identical remounts with an independently varying spatial background gradient, relative sensor scale errors, and within-hold finger placement variability. Rank performance by remount as well as pooled readings.