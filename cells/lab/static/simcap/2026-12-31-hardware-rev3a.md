# SIMCAP Rev 3A · a Puck.js-style board with a second magnetometer

31 December 2026 · Routed design and synthetic range study · Unbuilt

Rev 3A keeps the Puck.js v2.1 primary magnetometer and adds a second sensor near the little finger. The aim is to compare A alone with A and B together on the same movements. The single-sensor research goal stays in place. [Rev 2B](/simcap/a/2026-12-30-hardware-rev2b.md) remains the rechargeable option.

![KiCad view of the Rev 3A round board, with the two sensors on opposite edges](/simcap/a/SIMCAP-R3A-angle.png)

## Design files

- [Complete KiCad project](/simcap/a/SIMCAP-R3A-KiCad.zip) · [Schematic PDF](/simcap/a/SIMCAP-R3A-schematic.pdf) · [Parts and positions](/simcap/a/SIMCAP-R3A-parts.csv)
- [Component side](/simcap/a/SIMCAP-R3A-top.png) · [Battery side](/simcap/a/SIMCAP-R3A-back.png) · [Simulation results](/simcap/a/2026-12-31-hardware-rev3a.json)

Open `SIMCAP-R3A.kicad_pro` in KiCad 10 with the folders intact. The archive includes local libraries, a simplified STEP fit model, check reports, the bench probe with mock tests, and the simulation code. Its SHA-256 digest is `d3ff8c16fb01549a010e384289ad05df2ce8443bad149f3070e2089d23c1277d`.

## What changes from the Puck

The new 29 mm layout uses a four-layer, 0.8 mm board, a Raytac MDBT42Q-512KV2 module with nRF52832, a rear CR2032 and an LSM6DS3TR-C IMU. A compatible PUCKJS build must be flashed over SWD. The switch sits off centre, so a central button needs a cap or lever that clears the radio shield. The original IR circuit, external FET and NFC coil are omitted.

| Sensor | Package centre in mm | Nominal range | Interface |
|---|---|---|---|
| A · MMC5603NJ | (+4.70, −11.31) | ±3 mT | 0x30, D19 clock, D20 data, D18 power enable |
| B · LIS2MDL | (−4.70, +11.31) | ±5 mT | 0x1E, D30 clock, D31 data, D2 data ready |

Viewed from the component side with the antenna to the right, positive Y points up. The package centres are 24.495 mm apart. A stays on the bus used for Puck.js detection. B has its own bus so its address cannot interfere with the older sensor probe. Its wider range matters when the little finger curls close to the board.

## Which position should the housing allow?

Keep both mounting positions available. Moving the board 5 mm towards the wrist reduced the number of poses beyond either sensor’s nominal range. It also reduced the median response at B to a 0.2 change in little-finger bend by 45%.

| Board centre in hand frame (mm) | Rev 3A over range | Two ±3 mT sensors over range | Median change at B |
|---|---|---|---|
| (8, 42.5) | 1,208 of 20,000 (6.04%) | 2,308 (11.54%) | 689 µT |
| (8, 37.5) | 259 of 20,000 (1.30%) | 769 (3.85%) | 382 µT |

A faces the index side. The line from A to B slopes 11.77° towards the wrist. Each pose counts once if any axis exceeds its limit. One draw at the first position fell outside the field model, and none at the second did. The response comparison uses 19,999 valid pairs before clipping. **Tracking accuracy remains unmeasured.**

The sweep uses the lab’s finite-cylinder model, one hand, independent bends, varied ring fits, 6 × 3 mm magnets and a common sensor height of 26.2 mm. It omits the battery, clip, electronics, ambient field, wrist motion, collisions and timing. To reproduce it, check the three files in `client/simcap/` against `simulation/sources.txt` in the archive. Place `simulation/range.mjs` beside them in an ES module directory and run `node range.mjs`. The pose and fit seeds are 91232 and 723. The rerun reproduced the archived JSON byte for byte.

## Before fabrication

KiCad 10.0.8 reported zero ERC errors or warnings, DRC violations, missing connections or schematic parity issues. The probe passed its host-side mock tests. The board and probe still need physical validation.

1. Try the second sensor on an existing Puck.js v2.1 first. Verify timestamps, independent calibration and the IMU bus assignment described in the archive README. Keep the existing GAMBIT stream intact.
2. Check the cell contact, switch travel, package orientation, antenna clearance and battery performance. Measure the magnetic effect of the cell and clip at fixed geometry.
3. Compare A alone and A+B at both positions on held-out movements before fixing the housing. Keep the [earlier placement study](/simcap/a/2026-12-30-SIMCAP-dual-magnetometer.md) as a separate baseline.

## Attribution

The hardware adapts the [Puck.js v2 circuit](https://github.com/espruino/EspruinoBoard/blob/master/Puck.js/pdf/puckjsv2_sch.pdf), copyright Gordon Williams, Pur3 Ltd, under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). The adaptation uses the same licence. The archive documents the layout, sensor and power changes, references and KiCad library notices.
