# SIMCAP hand surface in profile
2027-01-01 · Renderer and camera only

Three phone views exposed gaps that were easy to miss from the palm. Open the bare simulated hand at [Four, thumb across](/simcap?view=single&pose=four&compare=truth&bare=1&profile=thumb), [Two together, thumb out](/simcap?view=single&pose=two-together&compare=truth&bare=1&profile=little) or [Index and little](/simcap?view=single&pose=horns&compare=truth&bare=1&profile=thumb). The profile parameter just sets the starting angle and zoom.

## Changes

The scan relief now fades to a common edge around the palm. Thumb and finger roots use the deformed boundary of the palm, and the finger shafts reuse the compressed sections at the joins. Local smoothing eases the transition across the thumb web and knuckles. The skin closes at the tips and forearm, with consistent triangle winding. The simulation, pose definitions, sensing and hardware are unchanged.

## Checks

Run `node devtools/simcap-seams.test.mjs` to count exact Float32 triangle edges in the skin, excluding nails and hardware. The [raw checks](/simcap/a/2027-01-01-skin-seams.json) include a comparison with the preceding renderer (SHA-256 428fc1aa8629c981c36ab377a9c0780dc074dd9e705e6d9d44b5964b7ef78d4e) for the three reported gestures at high detail. Counts include subpixel differences and cap boundaries. They do not measure the number of visible holes.

Across 19 named poses at three detail levels, every edge has two incident triangles traversed in opposite directions. All 57 cases have Euler characteristic 2. This check cannot exclude self-intersection, implausible folds or stiff thumb motion. The separate `simcap-artec-fit.test.mjs` and `simcap-palm-motion.test.mjs` checks cover pose integrity, magnetic field invariance and moving between poses. These remain virtual checks.

Surface measurements adapted from [Hand by Artec Group Inc.](https://www.artec3d.com/3d-models/hand) under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). See the [fit notes](/simcap/a/2026-12-31-artec-fit.md).
