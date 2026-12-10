# Depth Splats · the Goldberg set

A persistent set built offline from many frames of two Kling surveys of the café (A: towards the counter, B: towards the seating; same start image, 241 frames at 24 fps, 2036×1016), retained as a reference for the browser-built Goldberg preset. Everything here was produced by the scripts in `devtools/depth-splats/`; the commands to rebuild it are at the end.

## Opening-camera layer study

All 25 Goldberg A training frames registered in the browser. The five-angle comparison freezes that solve, the opening moment and the orbit pivot. The top row keeps Reg present and the bottom row hides him. The other four characters remain visible in both rows. The checkerboard marks unfilled pixels. [Open the ten renders](opening-orbits.jpg) or [read the pixel counts](opening-study.json).

Each inferred channel belongs to frame zero. On shared static surfaces, the browser compares axial and radial distance and fits each depth map independently. It holds out one quarter of the image blocks from fitting. The selected empty-depth model used axial distance and an inverse-depth slope of 0.9668 with a shift of 0.0369. There were 463 fitting landmarks and 173 check landmarks. Median absolute relative depth error on those check landmarks was **13.4%**, with a **36.8%** 90th percentile. These landmarks sample surfaces visible in the opening photograph. Depth behind the cast has no independent ground truth in this test.

Reg covers 53,980 of the 523,264 rendered pixels at 0°. With him present, the opening photograph covers the entire view. With him absent, 31,117 pixels inside his silhouette come from corroborated video observations, 22,750 from the predicted café and 113 remain unknown. The orbit results below give percentages of the **whole image** with Reg hidden.

| Orbit | Opening photo | Later video | Predicted | Unknown | Unknown with opening layers alone |
|---|---:|---:|---:|---:|---:|
| −6° | 71.0% | 11.4% | 7.3% | 10.3% | 14.7% |
| −3° | 77.3% | 9.4% | 7.4% | 5.9% | 8.5% |
| 0° | 89.7% | 5.9% | 4.3% | 0.02% | 0.03% |
| +3° | 76.3% | 13.2% | 8.2% | 2.3% | 6.7% |
| +6° | 67.7% | 18.3% | 10.2% | 3.8% | 11.9% |

The windows and the broad floor pattern remain recognizable through the sweep. Behind Reg, the rear chair edges and floor tiles have a patch of mismatched texture. At −6° the front-left table breaks up and the right counter ends in an uncovered wedge. At +6° the counter rim and fluorescent light fragment, and a thin residual outline is visible near the former silhouette. Coverage measures which layer won a pixel. It cannot establish that the chair or wall behind Reg has the correct shape.

The renderer projects the clean photograph on its own calibrated mesh. A later sample needs static segmentation, consistent camera-space depth, and similar observed colour from at least two other displaced cameras in the same clip. Four corroborating colours are required when its depth disagrees with the plate by more than 15%. A reveal inside an original actor silhouette must also fall behind that actor in the opening camera. The generated channels never cast an evidence vote. Disabling or deleting a frame withdraws its votes and can reveal the prediction again.

**Reproduction.** Run `devtools/depth-splats/browser-layer-study.mjs` against the local cell with `BASE`, `GOLDBERG_VIDEO`, `GOLDBERG_WORK` and `STUDY_OUT`. The study uses the original MP4 and cached per-frame model outputs from the browser benchmark, solves the cameras anew, and writes the comparison, UI screenshot and exact pixel counts. `OPENCV_JS` can supply the pinned OpenCV build locally.

**Equivalent observations.** A survey entry in `set.json` can list observation manifests in `layers`. Each manifest identifies a video SHA-256, timestamp in seconds, source dimensions, categorical actor IDs, a clean RGB plate and separate visible and empty distance grids. The sample schema is in [goldberg-opening.json](goldberg-opening.json). Distances use little-endian unsigned 16-bit millimetres with zero for invalid pixels. Files cover the full source frame and actor IDs use nearest-neighbour sampling. Include the video byte length in the catalogue to recognize a local MP4 by hash. `prepare-opening-layers.py` reproduces the compact Goldberg channels from the supplied handoff ZIP.

## Splits (frozen before any fitting)

Held-out frames 84–107 and 180–203, with 12-frame guards either side, are never used for tracking, depth calibration, fusion, texture or tuning. Development gaps 36–47 and 140–151 were used to choose parameters. Training keyframes: 4 a second outside those, plus the last frame before each gap (25 per survey). Held-out cameras are registered afterwards by PnP against the frozen landmarks (pose only), and their person masks are used only to keep people out of the scores.

## Cameras

| solve | images | points | mean reproj. | tri. angle median (p90) | path / depth | focal |
|---|---|---|---|---|---|---|
| A | 25 | 7319 | 0.47 px | 6.3° (20.5°) | 0.70 | 2410.9 px |
| B | 25 | 6944 | 0.57 px | 3.3° (7.4°) | 0.12 | 2358.1 px |
| AB | 50 | 13245 | 0.63 px | 4.3° (14.4°) | 1.24 | 2382.1, 2384.7 px |

Every training keyframe registered in every solve; no spans rejected. The start frame, present twice in the joint solve, lands 0.0013 units and 0.003° from itself. Negative control: 13 views synthesised from one frame by pure rotation raise the low-parallax warning (the solver finds no triangulable points).

**The two surveys share cameras but not surfaces.** Aligned on their camera paths, the independent solves agree with the joint one to 0.012 (A) and 0.0004 (B) baselines. But A's own surfaces sit nearer than the joint solve puts them, increasingly with distance:

| depth (units) | A independent / joint | B independent / joint |
|---|---|---|
| 0–1 | 0.91 | 1.01 |
| 1–1.5 | 0.84 | 1.01 |
| 1.5–2 | 0.80 | 1.04 |
| 2–2.5 | 0.76 | 1.04 |
| 2.5–3.5 | 0.70 | 1.08 |

Two generations from one image each invent their own room behind the first view, so a joint solve is a compromise (A's residuals rise in it). The preset offers A only, B only and A + B as separate sets, and the A + B set should be read as a demonstration of that disagreement rather than a better set.

![cameras](set-topdown.png)

![replay](set-replay.jpg)

![residuals](set-residuals.png)

## Depth

Depth Anything V2 (base, ONNX, 1036×518) per keyframe, calibrated to the landmarks with one scale and one offset in inverse depth per frame (RANSAC, people excluded). Median relative depth error at the landmarks: A 2.5%, B 3.0%, A + B 3.1%; worst frame A/0228.jpg at 7.0%. About half the landmarks fall within 3% after one affine fit: the picture's depth is right in shape, not in detail.

## Surface

Every training keyframe's non-person pixels at half resolution become discs at the calibrated depth; pixels on a depth discontinuity are dropped, not stretched. A disc that sits more than 5% in front of what at least two other views saw along the same ray, with more views contradicting than supporting it, is flagged *contradicted*: it renders only on behalf of its own view, when that view is the one nearest the camera's time. A disc no other view confirms is *provisional* (tinted by One-view in the viewer). Nothing is invented; a pixel no disc reaches stays empty (the checkerboard).

| set | discs | contradicted | provisional |
|---|---|---|---|
| A | 8,447,890 | 14% | 3.2% |
| B | 8,315,511 | 17% | 1.3% |
| AB | 16,709,909 | 20% | 1.9% |

Rendering prefers the observation nearest in time: where the time-nearest view saw anything, it wins; other views only fill what it left empty. On the development gaps, letting multi-view-confirmed discs that are 10% nearer override it raised the shared-region error by 19%, and plain front-most compositing by 22–75%; most such "occluders" are the generation disagreeing with itself.

## Held-out evaluation

Every second held-out frame (24 per survey), rendered at 1018×508 into its registered camera. Holes: non-person pixels inside a 3% border that the nearest training frame lifted with its own depth leaves empty. Errors are mean |ΔY| (0–255).

| set | median holes | planar: coverage, Δerr | nearest: coverage, err | layered: fills, Δerr, fill err | fused: fills, Δerr, fill err | gate |
|---|---|---|---|---|---|---|
| A | 19% | 83%, +66.8% | 81%, 8.1 | 66%, +0.0%, 11.9 | 90%, +0.0%, 15.2 | passed |
| B | 8% | 97%, +35.2% | 92%, 7.0 | 67%, +0.0%, 12.6 | 91%, +0.0%, 14.8 | passed |
| AB | 12% | 93%, +43.3% | 88%, 7.1 | 67%, +0.0%, 12.4 | 96%, +0.0%, 16.0 | passed |

The gate (≥25% of single-frame holes recovered on the median target, ≤5% relative increase in shared-region error) is met, but read it honestly: with time-nearest rendering the shared region *is* the nearest frame, so its half of the gate holds by construction. The informative numbers are the fill rate and the error of the filled pixels (fill err: per target, the mean over the pixels that method fills, so fused is scored on more and harder pixels than layered), which is higher than the frame's own error elsewhere: recovered surfaces are in roughly the right place but softer and often lit differently, because they come from frames up to seconds away in a generated video.

Worst targets by recovery: A/0202 and B/0100 (see the strip).

![held-out strip](set-strip.jpg)

## The reveal

In survey A the camera moves along the counter, past the men standing at it. In a held-out frame (A/0096 is the largest) the nearest training frame cannot show the counter top, shelves and crockery behind them, since they stood in front; the fused set fills that area from frames where the camera had moved on. It is a reveal of the *set the generation drew*, not of a measured room: details recovered from distant frames can differ from what the target frame shows (the error column in the strip).

## Browser comparison

The Goldberg preset solves the same training frames in the browser. Its reference frame selector uses a single similarity alignment fitted to the registered training camera centres to place held-out COLMAP cameras in the browser set. The offline surfel scores above belong to the archived offline renderer. The browser benchmark below uses the current mesh compositor.

## Rebuild

```
cd cells/lab/devtools/depth-splats      # GOLDBERG_WORK defaults to /tmp/goldberg
pip install pycolmap opencv-python onnxruntime scipy matplotlib
python3 frames.py        # download, verify SHA-256, extract all frames
python3 masks.py         # person masks (SegFormer-B4 ADE20K)
python3 sfm.py A && python3 sfm.py B && python3 sfm.py AB
python3 control.py       # pure-rotation negative control
python3 camera.py        # alignment, export, audit plots
python3 depth.py         # Depth Anything V2 + per-frame calibration
python3 set.py A --dev   # parameters were chosen here (dev gaps only)
python3 set.py A && python3 set.py B && python3 set.py AB   # held-out, once
python3 export.py        # thinned sets, cameras, frames → static/depth-splats/
python3 report.py        # strip + this report
```

Seeds are fixed (COLMAP 0, RANSAC 0); versions are recorded in each audit JSON.

## Browser benchmark on survey A

The tracker received 25 training images, tiled SegFormer and SAM2 masks, and a starting horizontal field of view of 50°. Its final estimate was 47.18°. One similarity transform aligned the resulting camera centres to the independent COLMAP solve. All 25 cameras registered. Centre RMS error was 0.00529 of the survey baseline and median rotation error was 1.15°. The provisional thresholds are 90% registration, 0.05 baseline RMS and 2° median rotation. COLMAP supplies a reference reconstruction in relative units.

The frozen browser set contained 25 surfaces. At 1018×508 on 24 held-out cameras it covered 98.87% of 8,347,796 eligible pixels. Evaluation excludes masked dynamic classes and a 3% frame border. The luminance tolerance below is 10 on a 0–255 scale.

| Browser confidence score | Covered pixels | Mean absolute luminance error | Within tolerance |
|---|---:|---:|---:|
| 0–0.25 | 547,255 | 21.48 | 45.4% |
| 0.25–0.50 | 2,656,355 | 20.72 | 50.2% |
| 0.50–0.75 | 4,057,391 | 18.37 | 53.0% |
| 0.75–1.00 | 992,751 | 27.05 | 43.0% |

The highest-scoring bin had the largest aggregate error and the lowest share of pixels within tolerance. The lowest bin had higher mean error than the highest bin in only 10 of 24 held-out frames. A separate training-only calibration took every third training camera starting at index 1 (eight cameras) and rebuilt the votes and appearance for each target without any source within 18 frames. Its camera geometry stayed frozen. Pooling adjacent training bins yielded success rates of 39.3%, 43.8%, 46.6% and 46.6%. The pixel-weighted mean absolute gap on held-out frames was 6.02 percentage points. These measurements describe the frame mesh renderer at this resolution. Fused objects use a separate observer-count score. The [per-frame results](browser-benchmark.json) contain the camera residuals, counts and errors.

To repeat the browser measurements, serve the cell's `static` directory and run the following from the cell root with Playwright Chromium installed. `GOLDBERG_VIDEO` points to the original A.mp4 identified by the manifest SHA-256. `GOLDBERG_WORK` selects a directory for model outputs, masks and reports. `OPENCV_JS` optionally supplies the official pinned browser build from disk.

```sh
python3 -m http.server 8327 --bind 127.0.0.1 --directory static
# In a second terminal, set GOLDBERG_VIDEO and GOLDBERG_WORK before running these commands.
node devtools/depth-splats/browser-bench.mjs
node devtools/depth-splats/browser-confidence.mjs
node devtools/depth-splats/browser-confidence.mjs --calibrate
node devtools/depth-splats/browser-report.mjs
node devtools/depth-splats/browser-sheet-test.mjs
node devtools/depth-splats/browser-progressive-test.mjs
```

For the five-second café clip, set `CAFE_VIDEO` to the original MP4 and run `node devtools/depth-splats/browser-cafe-test.mjs` against the same server. The test checks the clip’s SHA-256 and verifies that playback supplies decoded pictures. It then seeks to frames 6, 12, 18, 24 and 30 at 24 fps. In this batch the old tracker skipped both viable starting pairs. The test requires all five cameras and depth maps, cross-view support, median landmark reprojection error below 1.5 pixels, and rejection of a repeated still.
