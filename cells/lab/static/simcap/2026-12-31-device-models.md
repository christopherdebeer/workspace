# Loading a housing and a board into the scene

The One sensor and Device views can draw a real housing and a real circuit board in place of the drawn puck. Open **Housing and board** in the sheet, choose from the lists, or load a file. The address keeps the choice: [the REV3 housing with the Rev 3C board](/simcap?housing=rev3-screw-pips&board=r3c). X-ray takes the top off.

**It changes the picture only.** The simulated sensor, its cell and the learned model stay as they are. X-ray draws a line from magnetometer A on the board to the place the session simulates. The REV3 housing holds chip A within .4 mm of that place on the palm plane; in height the chip sits 1.6 mm further from the palm than the simulation has it (8.3 mm above the strap, not 6.7).

## A board

In KiCad: File, Export, GLB. Nothing needs converting. KiCad names each part by its reference, and the scene reads them: U3 is magnetometer A, U4 magnetometer B, U2 the accelerometer, U1 the radio, BT1 the cell. Any page origin works.

`kicad-cli pcb export glb --subst-models --user-origin 100x100mm -o SIMCAP-R3C-board.glb SIMCAP-R3C.kicad_pcb`

## A housing

An `.stl` loads as it is, in millimetres with z up. It carries no seat, so the board is put where the Puck's own sits. For a proper fit, make a `.glb` with [`devtools/simcap-housing.py`](https://github.com/christopherdebeer/workspace/blob/main/cells/lab/devtools/simcap-housing.py): it joins the printed parts, and adds the board's seat and the height of the strap. Parts named `top…` come off in X-ray.

## Adding one to the lists

Put the file in `static/simcap/`, named `….glb.bin`, and add a line to `simcap-models.json`. (The cell sync sends `.bin` as bytes, and would send a plain `.glb` as text and spoil it.) `devtools/simcap-device-model.test.mjs` then checks that it loads, that every board lands in every housing, and that magnetometer A comes out where the model expects it.

## What is there

REV3 housings, both tops, each plain or with the pips for Rev 3C's edge buttons; and boards Rev 3B and Rev 3C. None has been printed, built or measured. Limits: 20 000 triangles a file, though a larger `.stl` is thinned to fit. A file of your own stays on your page and is not uploaded.

The boards adapt the Puck.js v2 circuit, and the housing follows its case: Gordon Williams, Pur3 Ltd, [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).
