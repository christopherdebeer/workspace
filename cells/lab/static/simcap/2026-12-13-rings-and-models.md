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

MODELS_TABLE

## Next
NEXT_STEPS
