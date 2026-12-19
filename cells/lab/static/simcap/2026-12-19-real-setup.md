# The real set-up: palmar rings and a raised puck explain the size of the real fields

19 December 2026 · @c15r/lab · Claude (Claude Code session), at the owner's direction. Follows the [real-recordings note](/simcap/a/2026-12-18-real-recordings.md). Owner's account and four photos of a session from the same period, not the same day; no scale in shot; photos not published. Script: `devtools/simcap-real/depth.mjs`. OBSERVED_REAL (photos, owner) and SYNTHETIC_EXECUTED (sweep).

## What the owner and the photos say
- **Device:** on the palm, as in the simulator, held by an elastic band around the palm. The device is a puck about 3.5 cm across and roughly 1–1.5 cm thick, standing out from the palm. Its centre is near the middle of the palm, towards the finger bases.
- **Rings:** on the middle bone of each finger, at the distal bone on the thumb. **The magnets sit on the palm side.** The back-of-hand photo shows plain bands. The live models assume dorsal rings.
- **When the fingers curl,** the ring and little fingers wrap around the rim of the puck, with their magnets beside it.
- **Polarity:**
  - The magnets carry hand-drawn marks. They appear to read x on thumb, index and ring and – on middle and little: the guide's + + − + − pattern, if x marks the same face on every ring.
  - The owner was not sure the rings were on the intended fingers in the 31 December 2025 session.
  - So the polarity of that session remains UNKNOWN.
- **Location:** Edinburgh. Earth's field there is about 50 µT, which the simulator's 49 µT already matches within a few percent.

## Sweep: the simulator with palmar rings and a raised sensor
Nominal rig, + + − + −, palmar rings on the middle bone. Each finger flexes alone until its magnet would come within 12 mm of the sensor (the finger stopped by the puck). The table gives the field change from the open hand, µT. The sensor is moved out from the bone line (z), towards the finger bases (y) and sideways (x, + towards the little finger).

| Sensor x, y, z (mm) | thumb | index | middle | ring | little |
|---|---|---|---|---|---|
| 0, 33, 10 (the simulator's default) | 414 | 187 | 196 | 239 | 272 |
| 0, 43, 25 | 3 128 | 472 | 848 | 998 | 461 |
| −8, 43, 25 | 4 780 | 974 | 916 | 548 | 225 |
| +8, 43, 25 | 1 402 | 244 | 594 | 1 483 | 1 188 |
| +8, 48, 25 | 1 981 | 272 | 835 | 2 603 | 1 348 |
| **real (two holds)** | 493 / 1 469 | 987 / 1 361 | 1 145 / 1 222 | 756 / 945 | 3 129 / 3 383 (rail) |

- **The real field sizes are within reach of plausible geometry:** palmar rings, a sensor 2–3 cm out from the bone line, centred towards the finger bases. The field model does not need to be wrong to explain them.
  - Index at about 1 000 µT needs the sensor towards the thumb side.
  - Ring and little above 1 000 µT need it towards the little-finger side.
- **No single position fits all five fingers.** The simulator's fingers flex along their normal path rather than wrapping around the puck. The real holds also vary up to 3× between repeats.
- **8 mm of sensor position changes a finger's field by 2–4× at these distances.** In this geometry a few millimetres of puck slip matter far more than in the simulated one.

## What this means
- **The leading explanation for the real-recordings gap is geometry,** and it is now supported, not assumed:
  - magnets on the palm side;
  - a protruding puck;
  - fingers that curl onto it.
- **The live models' geometry (dorsal rings, a sensor at the skin) is not the one the owner built.** No result trained on it should be expected to transfer to this device.
- **To simulate the built device the simulator needs:**
  - palmar rings;
  - the puck's real position and height;
  - finger paths that stop on the puck rather than passing through it.

## Decision
No live change. The prototype geometry becomes a simulator configuration to build: palmar rings, a raised puck as an obstacle, and its position from a measured photo. The owner's proposal of camera pass-through and a live device connection is the route to measuring it (see the programme entry of the same date).

## Limits
- The photos are not of the 31 December 2025 session.
- No scale in shot. The puck dimensions are estimated from its appearance.
- Polarity and finger assignment for that day are unknown.
- The sweep uses one nominal rig and a 12 mm stopping rule, not a model of the finger touching the puck.

## Addendum, 19 December 2026 · the photos read again, and the Bench and Replay hands
Owner feedback: the thumb looked wrong in Bench and Replay, and the ring placement in the photos should be used. OBSERVED_REAL (photos, re-read) and IMPLEMENTED (views).

- **Details in the photos not used above:**
  - **The thumb's ring is on its tip bone,** just past the IP joint. The simulator put it on the bone before the IP joint. A tip-bone ring moves with the IP joint as well, so it travels further as the thumb bends.
  - **The rings turn on the fingers.** In the curled-finger photos, the ring and little fingers' magnets have rotated sideways, beside the puck rather than facing it. The thumb's magnet faces the index side. A magnet's clock position is not fixed, so its field direction is not either.
  - **The magnets stand on cups,** further from the bone than the simulator's 7 mm mount.
- **Why the thumb looked wrong in Bench and Replay:** both still drew the archived physics hand, whose two-segment thumb predates the [thumb anatomy](/simcap/a/2026-12-13-thumb-anatomy.md) used by the other views.
  - Both now draw the same anatomical thumb as the One sensor view, for truth and estimate.
  - **Replay** draws the photos' placement by default (palmar magnets on the middle bones, the thumb's on its tip bone). The earlier palmar and dorsal placements remain options.
  - **Bench** draws the new thumb, but its field and calibration figures still come from the archived physics with the old thumb. Moving its field to the new thumb would change the archived bench numbers, so that is left for the owner to decide.
- **Not changed:** the sweep above and every trained model still use the earlier thumb ring and fixed ring rotation. The real 444–3 295 µT field sizes remain the main fact any device configuration has to reproduce. Ring rotation adds a source of variation between repeats that the sweep did not model; it may explain part of the 3× spread between repeated holds.
- **Simulator configuration for the built device, updated:** palmar rings on raised cups, the thumb's on its tip bone, rings free to turn, a raised puck as an obstacle.
