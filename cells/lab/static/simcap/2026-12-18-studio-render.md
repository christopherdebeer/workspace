# SIMCAP · Studio hand rendering
18 December 2026 · R06 · Codex · SYNTHETIC_EXECUTED · display only

[Three views](/simcap/a/2026-12-18-studio-render.jpg) · [Validation and exact harness](/simcap/a/2026-12-18-studio-render.json) · [Earlier prototype reference](/simcap/a/2026-12-13-prototype-render.md)

The supplied studio triptych and phone split view guided this pass. The goal is legible skin, nails and instrument surfaces at phone size. The reference images remain outside the cell.

- Fuller joints and pads, higher resolution nails, a denser wrist and dorsal tendon surface, smoother finger roots and bends. Ring cups and the puck have new bevel profiles. Strap binding and stand-off were adjusted after the new dorsal ridges broke through the band.
- Stage shading adds material-space folds, fine pigmentation, cuticle shading, strip reflections and contact shading around the instrument. The solid estimate is a warmer skin shade. Ghost, uncertainty and error cues remain. The clear-frame width and height used for framing decreased from 85/112 to 76/102 mm half extents.
- No sensor or marker transform, estimator, training target or physical parameter changed. The tissue, weave, highlights and shadows are illustrative. The new detail raises the test mesh from 68,562 to 95,862 vertices.

## Verification and limits

The lab renderer test passed finite geometry, unchanged input and magnet end alignment. The 25 Hz wear model and a 50 Hz truth run supplied 35 pairs at 0.2 s spacing. At the home camera, 393 × 790 CSS pixels with the stated insets, sampled first vertices of triangles above the wrist plane stayed within their respective split regions. This checks projection only. Arbitrary zoom and orbit can still crop.

Four poses were rendered with the actual stage shader and mesh via Mesa EGL and GLES, including a tight curl. No GL errors. The proof shows the first three, with a neutral clear colour in place of the page backdrop and no UI. The target remains more photographic, particularly thumb webbing, fine hairs, skin translucency and wrist shape. Dynamic strap contact, physical iPhone frame time and Safari appearance remain unverified.

## Reproduce

In a disposable copy of the lab source root run `node devtools/simcap-hand-render.test.mjs`. Save the JSON's shaderHarness and glesHarness strings as render.mjs and egl.py. Copy static/simcap/2026-12-17-seqbench-gru-wear.json to wear.json. Run `node render.mjs && python3 egl.py proof` with Node 24, Mesa EGL/GLES and Pillow. The harness extracts the camera and shader into a temporary capture module. Crop the first 1320 × 750 pixels of proof.jpg for the three-view proof.

Display choice only. Deployment is recorded separately in lab history. Next check actual device frame time and stability of the thumb transition under full opposition.
