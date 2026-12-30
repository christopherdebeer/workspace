# SIMCAP Rev 1 hardware · two magnetometers on one board

The board lets us compare one sensor with two on the same hand movement. Rev 1 is a routed, electrically checked KiCad prototype. No board has been manufactured, powered or worn. The current one-sensor experiment and its scores remain unchanged.

30 December 2026 · @c15r/lab · Design review and synthetic evidence

[R2B wearable board](/simcap/a/2026-12-30-hardware-rev2b.md) · [KiCad](/simcap/a/SIMCAP-R2B-KiCad.zip) · [Schematic](/simcap/a/SIMCAP-R2B-schematic.pdf). The 24.5 mm sensor pair and five simulated mounting positions are documented with the fabrication checks. Bench validation is pending.

## Design files

- [Assembly review and first power-up guide](/simcap/a/SIMCAP-R1-Review.pdf) includes the placement drawing, pin 1 markers and part references.
- [Schematic](/simcap/a/SIMCAP-R1-Schematic.pdf) shows the circuit and test points.
- [Complete KiCad project](/simcap/a/SIMCAP-R1-KiCad.zip) contains the editable sources, local libraries, layer plots, checks, verification script and manufacturing files. Open `source/SIMCAP-R1.kicad_pro` in KiCad 10.
- [Field-range study and reproduction code](/simcap/a/2026-12-30-SIMCAP-dual-magnetometer.md) documents the placement trade-off.

![Component side of the bare board. Sensor A is U3 on the left and B is U4 on the right.](/simcap/a/SIMCAP-R1-Board-top.png)

## Assembly files

Use these three files together for the assembly preview. The project archive contains additional review material.

| File | Contents |
|---|---|
| [Gerbers and drills](/simcap/a/SIMCAP-R1-Gerbers.zip) | Four copper layers, masks, legends, top paste, outline and both drill files |
| [Bill of materials](/simcap/a/SIMCAP-R1-BOM.csv) | 21 part numbers with LCSC codes for 40 fitted components |
| [Component placement](/simcap/a/SIMCAP-R1-CPL.csv) | Top side, millimetres from lower left, KiCad counter-clockwise rotations |

## Why these positions?

The [feasibility test](/simcap/a/2026-12-29-ladder-v1.md) scored all five independent bends within 0.2 on 46.5% of still poses with one sensor and 99% with two under ideal conditions. With 30 µT unexplained error those scores fell to 22% and 38.5%. The [placement comparison](/simcap/a/2026-12-25-one-or-two-sensors-v1.md) also favoured separation. Neither study predicts accuracy on a wearer.

Rev 1 places A at (14, 13) mm and B at (38, 8) mm in the placement file. The centres are 24.515 mm apart. Moving B another 5 mm towards the wrist is still worth testing. In 20,000 simulated poses with varied ring fits, the move reduced the number exceeding a hypothetical ±10 mT range from 261 to 6. In a separate fixed-fit check, it reduced the median little-finger signal by 44%. Rev 1 keeps the stronger signal. The actual sensor range, noise, mounting height and hand alignment remain to be measured.

## Hardware and firmware

The 54 × 58 × 1.6 mm board uses an ESP32-S3-WROOM-1-N16R8 with native USB-C data, an AP2112K regulator and a single-cell battery path. The antenna projects 6.1 mm beyond the board. Both magnetometers face the same way.

| Function | Connection |
|---|---|
| I²C | GPIO8 SDA, GPIO9 SCL. Start at 100 kHz |
| BMI270 | 0x68, INT1 on GPIO4 |
| MLX90393SLW-ABA-011-RE A and B | 0x0C and 0x0D. Separate ready signals on GPIO5 and GPIO6 |
| Shared trigger | GPIO7. Configure both sensors for external triggering before pulsing |
| Battery voltage | GPIO1, ADC1 channel 0, 100 kΩ divider pair and 100 nF filter |
| Power | USB feeds the load through D1 and the charger separately. Q1 supplies the load from the cell when USB is absent |

## Checked and still open

KiCad 10.0.8 reported zero ERC and DRC violations, open connections or schematic mismatches after reopening the archive. The export check matched 40 placements and 204 numbered pad positions against the top copper. Run `python3 verify.py` inside the extracted folder to check the supplied exports.

**Before ordering**, check part availability, supplier rotation conventions, USB impedance, antenna overhang, connector fit and the ESP32 thermal holes with the assembler. No vendor review or order has been submitted.

**Before connecting a cell**, verify J2 pin 1 is positive with a meter. The [MCP73831](https://www.microchip.com/content/dam/mchp/documents/APID/ProductDocuments/DataSheets/MCP73831-Family-Data-Sheet-DS20001984H.pdf) is set for 100 mA nominal with a 10 kΩ resistor. A protected 4.20 V single-cell pack must be qualified for the actual current, load and temperature. There is no reverse-cell protection or cell temperature input. Test off-body. The battery, harness, firmware and enclosure are outside this release.

## First comparison

Record both calibrated vectors and their ready timestamps. Replay the same held-out movements using A alone and A+B with matched estimators. Report all-five accuracy, little-finger error, clipping, missed readings and time to settle after remounting. Repeat on battery, USB and during charging with the radio off and on. Keep measured results separate from the virtual baseline.

Project ZIP SHA-256 is `228a53a2daf73b2b3761469702924a141aee9354d392c594cea4c11937ebe38f`.
