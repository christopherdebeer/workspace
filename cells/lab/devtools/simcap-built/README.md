# SIMCAP on the built device's geometry (2026-12-22 programme-critique note)

- `rigs.mjs`: the geometries (palm-side rings, raised puck; estimated from photos) and the finger-stops-at-the-puck rule.
- `deployed.mjs OUT.json <part> <parts>`: the One sensor view's models, unchanged, on each geometry, and with the real
  puck's gyro bias and timing gaps. 24 rows; run six parts side by side (a few minutes on 4 cores).
- `static-gen.mjs DIR <geometry> [turn]`, then `static-train.py DIR <geometry> <turn> OUT.json`: a small estimator
  retrained per geometry, aligned against mixed ring polarity. numpy only; set `OPENBLAS_NUM_THREADS=1`.
