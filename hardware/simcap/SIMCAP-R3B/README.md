# SIMCAP Rev 3B · 31 December 2026

**Rev 3A's circuit in the shape of a Puck.js v2.1a, so that either board goes in the same housing.** Routed, never built, powered or flashed. An engineering review is needed before fabrication.

Open `SIMCAP-R3B.kicad_pro` in KiCad 10. Coordinates are mm from the board centre, seen from the components, antenna to the right, Y up. The PCB editor centre is (100, 100) mm.

## What changed from Rev 3A

| | Rev 3A | Rev 3B | Why |
|---|---|---|---|
| Outline | 29.0 mm, 0.8 mm thick | 28.7 mm, 1.0 mm thick | The Puck's shape |
| Button | PTS810 on the component side, (-10.15, 1.0) | PTS636SM50JSMTR LFS on the battery side, (-11.24, 0) | The Puck's own button, named in its v2.1a circuit drawing. It keys the board in the housing |
| Cell and clip | centred at x = -1.20 | centred at x = +1.14 | The Puck's position |
| Chip B clock, data | P0.30, P0.31 | P0.01, P0.02 (D1, D2) | The module maker asks for slow signals only on P0.30 and P0.31 |
| Chip B ready | P0.02 | P0.31 (D31) | About 50 edges a second, so slow |
| Chip B supply | shared 10 uF, 5 mm away | own 10 uF (C11), 1.7 mm away | Its data sheet |

Chips A and B have not moved: (+4.70, -11.31) and (-4.70, +11.31), 24.495 mm apart. D1, D2, D31, 3V and GND are all on the original Puck's header holes, so `bench/r3b-probe.js` is meant to run on a Puck.js v2.1 with a LIS2MDL breakout, wired the same way.

## Where the Puck's shape comes from

Diameter, thickness, button and cell positions were taken from the maker's circuit drawing, its first board layout, its case files and photos. **They have not been measured on a real v2.1a.** Measure one before ordering.

## Distances to the steel cell, sideways

| | Rev 3A | Rev 3B |
|---|---:|---:|
| Chip A to the cell's edge | 2.76 mm | 1.86 mm |
| Chip B to the cell's edge | 1.84 mm | 2.73 mm |
| Chip B to the clip strip | 1.00 mm | 3.34 mm |

Chip A is now as close to the cell as on the Puck, so both should carry a similar offset. Chip B gains distance.

**The gold clip is not nickel free.** The distributor's page for BC-2003-G-TR describes nickel-plated phosphor bronze under a gold flash. The BC-2003 footprint takes either. Measure the field with the clip and cell fitted.

## Check before ordering

- The button's pads are deliberately generous (1.9 x 1.6 mm at ±3.25 mm). The maker's sheet could not be read clearly. Compare them with its drawing.
- Vias and a few back-side tracks run under the cell, as on Rev 3A, insulated only by solder mask. Ask for tented or filled vias.
- The cell now reaches about 1 mm further under the antenna end, as on the Puck. Measure Bluetooth range.
- No reverse-polarity protection. The Puck has some. Never charge a CR2032.
- Everything else in Rev 3A's review still applies: WLP and LGA assembly, DC/DC parts, boot, bus timing, sensor signs and scale, reading both chips at the same moment.
- Whether chip B should be one that reads further is still open. It would need a new footprint.

## Attribution

Adapted from SIMCAP Rev 3A, which adapts the Puck.js v2 circuit, copyright Gordon Williams, Pur3 Ltd, under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). Rev 3B uses the same terms. No endorsement is implied. Footprints include KiCad library data under CC BY-SA 4.0 with the KiCad exception. See the notices.
