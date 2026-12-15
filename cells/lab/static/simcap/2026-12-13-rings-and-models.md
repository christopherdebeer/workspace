# One sensor: more magnets per ring, and trained models · 13 December 2026
Author: Claude (Claude Code session), at the owner's request. Evidence type: executed synthetic. Follows [one sensor + IMU](/simcap/a/2026-12-13-single-sensor.md). physics.mjs is not modified.

Source:
- `devtools/simcap-ring-magnets.mjs`: ring designs.
- `devtools/simcap-single-train.py`: models (numpy).
- `devtools/simcap-single-baseline.mjs`: the filter on the same test sessions.

Raw results: [ring designs](/simcap/a/2026-12-13-ring-magnets.json) · [models and filter](/simcap/a/2026-12-13-single-models.json).

## More than one magnet per ring
The owner's question: what if each ring carried two magnets (palmar and dorsal), or more?

- **Extra magnets cannot add coordinates.** One sensor still reads three numbers per sample, whatever is moving near it.
- **They can change the field's shape:**
  - how well conditioned the three coordinates are;
  - how much the reading changes when a ring turns on its finger;
  - how much the hand leaving the synergy costs.

`simcap-ring-magnets.mjs` tests seven ring designs. Each magnet is the plant's 6×3 mm disc at 7 mm radius, and every magnet of a ring moves with that ring's mount error. The setup:
- one palm sensor (A);
- the three coordinates: thumb, index, grasp;
- a natural hand.

The learned reference is nearest neighbours on 15,000 static readings, rig known, or trained on 30 rigs and tested on 10 others (mount errors include ±15° of ring clock).

| Ring design | Signal (median) | 10° ring turn | Model error (natural hand) | Learned, rig known | Learned, other rigs |
|---|---:|---:|---:|---|---|
| one dorsal | 174 µT | 22 µT (13%) | 21 µT | 0.10 / 0.26 | 0.13 / 0.33 |
| one palmar | 188 µT | 55 µT (30%) | 49 µT | 0.12 / 0.35 | 0.14 / 0.35 |
| dorsal + palmar, fields aligned | 353 µT | 72 µT (21%) | 69 µT | 0.12 / 0.32 | 0.13 / 0.33 |
| dorsal + palmar, opposed | 77 µT | 44 µT (58%) | 30 µT | 0.11 / 0.33 | 0.17 / 0.40 |
| four radial, 90° apart | 108 µT | 11 µT (10%) | 24 µT | 0.08 / 0.26 | 0.16 / 0.41 |
| six axial (a ring magnetised along the finger) | 1,066 µT | 0.1 µT (0%) | 148 µT | 0.11 / 0.32 | 0.14 / 0.35 |
| two axial, dorsal + palmar | 342 µT | 9 µT (3%) | 53 µT | 0.12 / 0.33 | 0.14 / 0.34 |

Errors are median / p90 in flexion units (1 = full range).

**An axially magnetised ring ignores ring rotation.** A ring of magnets all pointing along the finger is symmetric about it: turning the ring 10° changes the reading by 0.1 µT, against 22 µT for one dorsal magnet. Rings do turn as they are worn (see the [wear study](/simcap/a/2026-12-13-wear-layout.md)), so this removes a real nuisance. It also gives 6× the signal, which is within the rail and useful against noise and magnetic disturbance.

**No design moves the natural-hand floor.**
- **With the rig known:** every design sits at about 0.1 median and 0.26–0.35 p90.
- **Across rigs:** 0.13–0.17 median.

The floor is set by how much the hand departs from the three coordinates. Small departures change the reading in ways the three coordinates cannot express, and that model error grows with the signal (148 µT for the axial ring). More magnetic material raises signal and model error together.

**Opposed pairs are worst.** A dorsal and a palmar magnet in opposition partly cancel: low signal and the most rotation-sensitive design.

**Untested.** Magnets on different segments of the same finger (proximal and middle phalanx) could in principle tell MCP from PIP. With one sensor they compete for the same three numbers, so the expectation is the same floor. The plant places one marker per finger on the middle phalanx, so testing it needs a model change.

**Recommendation.**
- Keep one magnet per ring for simplicity.
- If ring rotation proves to be a problem on a real wearer, an axially magnetised ring (or several axial magnets around the band) is the fix.
- Do not expect either to buy more than three coordinates from one sensor.

## Trained models
**Data.** `simcap-single-data.mjs`: 90 sessions × 60 s at 50 Hz, dorsal rings, cycling tight, natural and independent hands.
- **Split by seed:** seed % 10 = 0 or 1 is test (18 sessions), 2 is validation, the rest train (63 sessions, about 185,000 rows).
- **Unseen at test:** rig, ring mounts, sensor offset and gain, IMU biases and motion.
- **Model:** an MLP (256-256, ReLU, Adam, MSE), numpy.
- **Inputs:** only the device's own raw readings; the attitude and heading truth are never given.

The models:
- **per-sample:** this sample's magnetometer and gravity direction (from the accelerometer);
- **window:** the same at 10 lags over 0.9 s, plus this sample's gyro;
- **window, oracle Earth:** the window with the true Earth field subtracted. A reference for how much an unknown heading costs; not deployable.

The filter is `trackSingle`, scored on the same 18 test sessions, with the rig known exactly or nominal.

Two more inputs were added for a second run on a larger set (300 sessions × 30 s, seeds 6000–6299, same split, about 305,000 training rows):
- **hybrid:** the window plus the attitude filter's own three coordinates and Earth estimate, computed with the nominal rig. Everything in it is available on the device.
- **context:** the hybrid plus a per-session calibration context: the readings at five reference poses held once at the start of the session (open, fist, thumb alone closed, index alone closed, grasp alone closed), minus Earth. This is what a wearer could give in a few seconds of setup.

| Estimator | Data | Tight hand | Natural hand | Independent fingers |
|---|---|---|---|---|
| filter, rig exact (not deployable) | 90 | 0.055 / 0.17 | 0.12 / 0.35 | 0.17 / 0.48 |
| filter, nominal rig | 90 | 0.155 / 0.47 | 0.22 / 0.54 | 0.23 / 0.54 |
| per-sample model | 90 | 0.149 / 0.34 | 0.153 / 0.37 | 0.150 / 0.35 |
| window model | 90 | 0.154 / 0.36 | 0.157 / 0.37 | 0.154 / 0.38 |
| window, oracle Earth | 90 | 0.135 / 0.34 | 0.156 / 0.38 | 0.153 / 0.37 |
| hybrid | 90 | 0.134 / 0.33 | 0.157 / 0.38 | 0.148 / 0.36 |
| filter, rig exact | 300 | 0.054 / 0.17 | 0.11 / 0.34 | 0.18 / 0.52 |
| filter, nominal rig | 300 | 0.159 / 0.45 | 0.20 / 0.48 | 0.24 / 0.56 |
| window model | 300 | 0.145 / 0.35 | 0.154 / 0.36 | 0.149 / 0.37 |
| hybrid | 300 | 0.133 / 0.34 | 0.145 / 0.35 | 0.147 / 0.36 |
| **context** | 300 | **0.119 / 0.30** | **0.139 / 0.35** | 0.153 / 0.38 |

Median / p90 in flexion units over the three coordinates, test sessions only.

**What the numbers say.**
- **Every learned model beats the filter with a nominal rig**, on every hand. None comes near the filter with the rig known exactly on a tight hand (0.055).
- **Heading is not the limit.** Giving the window model the true Earth field (oracle) barely helps, except a little on tight hands.
- **The rig is the limit.** The gap between the filter with the exact and the nominal rig is about 3× on tight hands. The models sit between the two because each test session's rig is new to them.
- **A few seconds of per-session calibration is worth having.** The context model is the best deployable estimator on tight and natural hands: 0.119 median on tight hands, against 0.133 for hybrid and 0.145 for the window. It does nothing for independent fingers, where the floor is the three-coordinate limit itself.
- **More sessions help a little** (window 0.154 → 0.145 on tight hands from 90 to 300 sessions), so the model is not yet data-starved in a way that more of the same data fixes.

These runs use the plant's original thumb kinematics. The thumb was later found to be anatomically wrong (no metacarpal, flexing like a finger); results after that correction are in later notes.

## Next
- **Correct the thumb.** The rendered hand made it plain that the thumb has no metacarpal and flexes like a finger. The ring position, the field and every number above depend on it.
- **Rerun the single-sensor study and the training set** with the corrected thumb.
- **Use the context.** Feed the five reference readings to the filter as a quick per-session calibration (mount and gain only), and compare with the context model.
- **Real data.** One recorded session with ground-truth finger angles (camera hand tracking is enough) would test whether the simulated rig variation is the right size.
