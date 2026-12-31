# SIMCAP hardware

Sources for the palm-worn device. Nothing here has been printed, built or measured.

| Folder | What | Open with |
|---|---|---|
| `SIMCAP-R3C/` | Newest board: Rev 3B plus a power switch, backwards-cell protection and two edge buttons | KiCad 10. Start with its README |
| `SIMCAP-R3B/` | Rev 3A's circuit in the shape of a Puck.js v2.1a | KiCad 10 |
| `housing-rev3/` | REV3 housing for a Puck.js v2.1a or either board, tops, finger clips and magnet covers | Working copy: the [3D build](https://claude.ai/artifact/Ni1MURTWTYCVfgBRC7crq5) (private to its owner). `*.part.txt`, `main.asm.txt` and the tabs are its saved files |

`housing-rev3/print-parts.zip` has one STL for each printed part, in millimetres, lying as it prints. `housing-rev3/scene/` makes the housings the lab's scene shows: unzip `parts.zip` there, then
`python3 cells/lab/devtools/simcap-housing.py cells/lab/static/simcap/SIMCAP-housing-rev3-screw.glb.bin hardware/simcap/housing-rev3/scene/rev3-screw.json`.

**Coin cell.** The board's catch is weak: by estimate, a light push with a fingernail opens it, and both tops come off by hand. A child could get the cell out, and a swallowed cell can kill. Print it to try the fit without a cell. A tab held by a small non-magnetic screw is proposed and not yet designed.

**Magnets.** The finger magnets are very dangerous if swallowed. Their covers rely partly on glue that nobody has tested.

Have someone qualified check the design before it is used.

The boards adapt the Puck.js v2 circuit and the housing follows its case: Gordon Williams, Pur3 Ltd, CC BY-SA 3.0. The same licence applies here. KiCad library parts: see the notices in each board's folder.
