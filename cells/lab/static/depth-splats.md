# Depth Splats

Choose **Play Goldberg A** to watch the ten-second survey *Towards the counter*, or drop in your own video, image or PNG sheet. Choose **Build scene** to start tracking the video. Drag to orbit, then choose **Export sheet** to export the current view.

Select a thumbnail to inspect that frame, or use the arrow keys to move through the strip. A dashed thumbnail is a sampled photograph awaiting its camera. You can delete it during tracking. **Finish** keeps the solved frames. **Frame tools** opens the selected frame’s depth, masks and alignment. **Delete frame** removes the selection and its queued views, then selects its neighbour. **Scene tools** controls the view and project.

## Inspect the Goldberg opening

Choose **Play Goldberg A → Build scene**, select the solved **0.00 s** frame and open **Observation layers** below the image. Reg, Owner, Mrs Pike, Courier and Dot each have a visibility checkbox. The angle buttons orbit the opening camera while keeping the moment fixed. These controls work during a progressive build.

**Observed geometry** shows the source photograph and corroborated video surfaces. **Predicted empty geometry** isolates the registered clean café. **Combined geometry** fills remaining gaps with that prediction. In **Scene tools → View & confidence → Evidence**, blue marks the source photograph, green marks later video evidence and amber marks an inferred fill. The checkerboard shows where every layer runs out.

![Reg present and absent at five camera angles](depth-splats/opening-orbits.jpg)

The ten renders use a single browser solve. The [spatial study](depth-splats/set.md) reports the depth fit, how much of each view came from later video frames, and where the furniture and silhouettes break up.

## Accumulate from a video

Use **Choose files** for a local clip, or open **Scene tools → Video sources** for Goldberg A, Rushes or the camera. There are two ways to add it to the same browser project.

- **Build scene** scans local videos and recorded takes from the playhead. It scans the Goldberg A sample from the beginning. The browser seeks through the clip to select sharp, changing frames and publishes surfaces as camera poses and depth become available. Select a solved frame to inspect it or choose **Finish** to keep the current result. For live cameras and Rushes streams, Build scene follows playback, sampling up to 40 changing frames. It masks moving classes and periodically solves the camera path. Each solve replaces its own preview.
- **Scene tools → Video sources → Scan full clip** (advanced) scans a complete seekable clip or a Goldberg preset. It selects sharp keyframes across the duration. When a Bake is available, sampling seeks to matching baked times and reuses those depth maps. Other frames get fresh depth. Both paths show calibrated surfaces as they accumulate. Sideways motion, visible stationary texture and overlapping views help. A stationary camera, a pure pan or a cut may prevent a solve.

For a locked shot, select **Fixed camera** under **Video sources** before building or following the current video. Frames must agree on stationary background edges. Moving people can uncover new parts of the room even without camera motion. Depth comes from the image model, aligned on unchanged pixels. Repeated frames receive no triangulation credit.

Use **Measure accumulation** to compare the selected observation with the accumulated observations at the same camera. It excludes performances and refinements and reports how many initially empty pixels were filled.

Each build has its own coordinates. To combine surveys, select an observation in one, open **Align photographs or sets**, choose a placed reference in another, enable the whole-set option and match three widely spaced static landmarks. This copies the enabled video observations into the reference set, transforms all cameras together and recomputes support. The original set remains available. Inspect the result for drift or conflicting geometry.

## Separate the set from the performance

Orbit the room, then open **Scene tools → Scene time** and enable **Show people and moving objects**. Scrub **Moment** or press **Play moments** while the inspection camera stays put. Pause and orbit to examine a single pose. The performance consists of retained keyframes. Large camera moves can expose missing sides of bodies. Older projects need a new build to recover discarded foreground depth.

Moving pixels keep their own calibrated depth and never vote for static geometry. A depth comparison lets nearer parts of the room occlude the selected performance. Segmentation errors can leave fragments in the room or holes in a person. Person numbers are tentative tracks inferred from reprojection into recent frames. Correct labels with the brush. For a moving prop, label it and use **Move label to performance** on each relevant observation.

**Keep the whole source photograph** projects the selected moment's complete image, using the accumulated room behind it. This helps preserve faces and fine details near the original camera. Turn the performance off to judge static coverage. A filled pixel can still be wrong.

Both sheet formats record the selected moment. Queued views retain their individual moments. A returned four-tile sheet keeps its link to the exported moment when that moment is present in the project. Select its frame to inspect the returned photograph. Save a project backup to retain the full sequence. Processing and storage stay in the browser. Model files, OpenCV and selected remote media download as needed.

## Camera tracking and confidence

Open **Scene tools → Video sources → Capture & recording** to record a take. Live and Bake preview the depth splats. Choose **Scan full clip** in **Video sources** to track the camera, fit each keyframe’s inverse depth to triangulated landmarks, and build its textured mesh. The Goldberg A, B and joint presets use the same pipeline with a frozen list of training keyframes. A sideways camera move gives the tracker parallax. A pan from one position can leave it without a usable starting pair.

The tracker uses masked ORB matches, subpixel patch tracks and landmark reprojection to estimate a shared focal length, camera poses and scene geometry. A timestamped orientation or rotation-rate log can constrain a recorded take’s rotation when the landmarks agree. SegFormer masks people and several vehicle classes before tracking and surface accumulation. Segmentation can miss a moving object. All distances are relative to the set.

Drag to orbit and scroll or pinch to move closer. Open **Scene tools → View & confidence** to inspect coverage. Coverage counts pixels reached by a surface. Four confidence bins report shares of covered pixels. Support from other cameras, depth agreement, source resolution, viewing direction and free-space contradictions affect each pixel. Gaps have zero alpha. The Goldberg reference control compares a registered camera with its original photograph. Its error display measures the current browser render, including people in the photograph. The benchmark applies a static mask.

### Edit a view in a generic PNG editor

1. Frame the scene and choose **Export sheet**. To change the tile width, open **Scene tools → Sheet options**. The top row holds the image and white-near greyscale depth. The bottom row holds OpenGL camera normals and shared segment colours. Visible low-confidence pixels stay opaque so the editor can change them.
2. Keep the grid and framing. Paint the image, fill transparent areas, edit greyscale depth, or reuse a segment colour from the sheet. A valid normal points toward the camera, with red increasing right and green increasing up.
3. Use **Bring back sheet** in the original project. If the editor stripped the metadata, the app compares the image with saved exports. When several fit, select the export you edited. The saved layout retains exact 16-bit camera-depth codes, the confidence map, the label table, and source IDs. Unchanged greyscale retains full depth precision. Invalid edits fall back to the saved guides. Painted gaps can take depth from the edited tile or from depth estimation on import.
4. The return becomes a refined view at the exported camera. In its original project it fills low-confidence regions and holes first. Select the refinement to inspect its photograph. **Apply maps to source frame** in Frame tools explicitly copies its depth and labels to an observed frame at the same camera. Save a project backup to move sheets and their history to another browser.

### Stills and multi-view sheets

Use **Add files** for additional photographs. Auto segment, brush, depth wand, mask import and label projection share a label table across views. Under **Align photographs**, select a reference and alternate three well-separated static landmarks between images. Same camera copies a coincident view. An empty plate can fill a masked foreground after fitting against unchanged background. The project stores each image and sheet separately in IndexedDB.

The multi-view sheet retains the earlier queue workflow. Open **Scene tools → Sheet options** and use **Queue this view** or add a five-angle sweep. Returned multi-view tiles start excluded and can be enabled individually. Working geometry uses up to 320 samples on the long edge. Source photographs use up to 2048 pixels. Four-tile exports allow up to 16 megapixels total.

## What happens to each frame

1. **Depth.** The frame goes through **Depth Anything V2 (small)**, a monocular depth model, in the browser with
   transformers.js: on WebGPU where there is one, WebAssembly otherwise. The model is downloaded once (about 27 MB
   quantised for WebAssembly, 50 MB at half precision for WebGPU) and cached by the browser. It gives *relative*
   inverse depth: what is nearer, not how far. **Depth range** says how much deeper the far wall is than the
   nearest thing. Each map is normalised by its own 1st–99th percentile, smoothed over time so the depth doesn't pump.
2. **Splats.** A grid is laid over the frame (**density** cells across). Each cell becomes one Gaussian disc: placed
   along its pixel's ray at its depth, sized to cover the cell at that depth (**splat size** scales it), and turned to
   face the camera that shot the frame. Each disc is **painted with the photograph across its footprint**, not filled
   with one colour, so from the source camera the picture keeps the source's resolution whatever the grid.
3. **One moment.** Depth and colour come from the same captured picture of the video. The model takes a while, and
   the video moves on in the meantime.
4. **Edges.** A depth model blurs edges: between a near shoulder and a far wall it puts a ramp of in-between depths,
   which seen from the side is a curtain of strands. A cell is on an edge when the depth either side of it, up to
   three cells away, differs by more than the **edge jump**. Then:
   - **clean** (the default) gives each edge cell the depth of the nearby settled cell it looks most like (colour first,
     then distance), so a silhouette closes against its own surface;
   - **torn** drops edge cells, so the picture splits open along every contour (a look in its own right);
   - **raw** keeps the model's depth as it is.
5. **Drawing.** WebGL2, one instanced quad per splat, the splats in float textures. They're translucent, so they're
   sorted back to front (a counting sort on 16-bit depth) and blended. The sort and the drawing run only when the
   view, the geometry or the picture changes.

## What you see when you move

Start at the source camera: the video, slightly soft. Drag away from it and the frame comes apart. There is nothing
behind anything, because one picture never saw it. People become relief masks, chairs become shells, and edges tear
open. The discs, built to face the source camera, turn edge-on and thin to slivers. **Face you** turns them towards
you instead: fuller, puffier, and less true. Every frame is rebuilt from scratch, so the geometry flickers as the depth
estimate does from frame to frame.

## Live and Bake

- **Live** asks the model for depth of whatever is on screen whenever it's free. On WebGPU that's several frames a
  second; the splats trail the video, each update consistent with itself.
- **Bake** steps through the clip (up to 60 s) at **bake fps**, keeping each frame's depth compactly (16 bits a cell)
  with the time it was taken from. Playback finds the depth for the video's moment by those times and paints it with
  the video itself, so it plays smoothly, with sound if you want it.

## Looking carefully

- **Splat opacity** marks in orange where the splats leave less than half the picture within the source frame's area,
  and gives the share of that area in the status line. At the source camera it should be nothing; the further you
  move, the more of the scene one frame never saw.
- **Source camera** (or a double tap) returns exactly to the camera that shot the frame and stops the drift.
- **Drift** sways the view slowly about the pivot, ±3° by default (set it under Settings).
- A tap hides the controls; ‹ and › step a frame.

## Hold

**Hold** freezes the moment on screen and stops the video or the camera's updates. On a phone, turning the phone then
orbits the view about the pivot, one degree for one degree, like looking round a small model held in your hand. Elsewhere,
drag. On iOS the first tap asks permission for motion. `&tilt=` changes the gain, and a negative value reverses it.

## Record

With the camera as source, **Record** captures up to 60 s. Alongside the clip it logs the phone's motion on one clock:
orientation, rotation rate, acceleration with and without gravity, and the time of every video frame. When you stop,
the recording becomes the source, so **Bake** works on it like any file. **Save take** downloads the clip and its
`.motion.json`. Building the current recorded take uses its clock-aligned motion log automatically. To reopen a saved take with its sensors, select both the video and its `.motion.json` in the Capture file picker.

## Sources

Any take from **Rushes** (the experiment's own HLS streams, same origin), a video file of your own (it stays on your
device), or the camera (live, or recorded with Record). The gallery preview plays Goldberg A. The scene opens when you choose a source or resume a saved project.

## Settings

| | |
|---|---|
| Density | grid cells across the frame (more splats, smaller) |
| Splat size | each disc's size relative to its cell |
| Depth range | how many times deeper the far plane is than the near |
| Edge jump | the relative depth difference that marks a cell as on an edge |
| Field of view | the source camera's horizontal angle; it sets how far the edges splay |
| Depth detail | the width the model sees (a multiple of 14; more is slower and sharper) |
| Drift | how far the view sways, in degrees (0 for still) |
| Bake fps | frames per second stepped through when baking |

Query: `take=<rushes key>`, `src=<video url>`, `still` (no drift), `face=you`, `edges=clean|torn|raw`, `cover`,
`device=wasm`, `hold`, `tilt=<gain>`, and any setting by name (`grid=480&tear=0.06&drift=8`).

## Goldberg measurements

`?set=A&frame=94&view=wipe` opens the browser-built A set at a held-out camera. `B` and `AB` choose the other training lists. The frame selector includes registered training and held-out cameras. The reference, wipe and luminance-error displays use the original video pixels. Building the set downloads model weights and the source clip on first use.

The offline COLMAP solves, frozen splits, older surfel baselines and rebuild commands are in the [Goldberg report](depth-splats/set.md).
