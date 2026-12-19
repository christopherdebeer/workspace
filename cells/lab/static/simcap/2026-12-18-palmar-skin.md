# Palmar skin and flexion folds
18 December 2026 · Codex · R06 · SYNTHETIC_EXECUTED

[Previous finger pass](/simcap/a/2026-12-18-finger-profile.md) · [Equipped and bare hand](/simcap/a/2026-12-18-palmar-skin.jpg) · [Checks and capture scripts](/simcap/a/2026-12-18-palmar-skin.json)

The owner's open-palm reference shows finger pads separated by short transverse folds, broad connected flesh above the strap and two rounded masses at the heel. The previous render had continuous longitudinal grooves and a false transverse line between real joints. Looking at the bare hand exposed the latter. Interpolating signed distance between two different nearest joints created a spurious zero crossing.

Five display passes reshaped the palmar arch, heel and thumb web, added compression at finger joints and under worn rings, corrected the distance interpolation and attached local ridge patterns to the pads. The reference guides shape and lighting. The seeded pose, polarity and ring positions remain those of the simulator. No NeDO or strap changes.

Rendered four views with and without hardware. In the [studio harness](/simcap/a/2026-12-18-studio-render.json), use the scripts linked above and the parent hand-render.mjs as client/simcap/old-finger.mjs. All 889,200 hardware vertex records matched across 12 poses, two mount orientations and two detail levels. Finite geometry, immutable plant and marker alignment tests passed. No sampled clipping in 35 split pairs. This checks geometry, not physical contact. The thumb base still looks narrower than the reference and the pad ridges are procedural. No device timing measured.
