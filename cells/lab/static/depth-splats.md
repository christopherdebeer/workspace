# Depth Splats

A video, unfolded into 3D in the browser, one frame at a time, then looked at from somewhere the camera never was.

## Studio

[Open Studio](https://c15r-lab.on.parc.land/depth-splats?studio). Build a scene from stills, video frames and returned view sheets. Images, geometry and labels stay in this browser. Depth Anything V2 and optional SegFormer B0 scene segmentation download on first use. You can also supply maps yourself. Save a project backup before changing devices or clearing site data.

1. Add photographs individually or split a regular grid with optional margins and gutters. Choose Generated for invented material. The first view anchors the set. From Live or Bake, pause on a frame, open Studio and choose Current frame.
2. Segment the source. Auto segment recognises scene classes. Use named masks to distinguish individuals within a class. Paint, erase, grow a connected depth region, or import a white-on-black mask. Visibility and solo apply across views.
3. Place another angle. Select it, choose an already placed reference, then tap three corresponding static landmarks in alternating images. Spread them across the image and in depth. This fits a relative 3D similarity from estimated depths. Inspect the result, especially away from the landmarks. Same camera is for genuinely coincident views. Project labels copies through matching geometry with an 8% depth tolerance.
4. Add an empty plate from the same framing to reveal what was hidden. The fit uses unchanged regions to align inverse depth and carries local corrections across removed objects. Hide a labelled person to inspect the result. Refit after correcting masks or depth. Optional OpenGL normals refine local slopes within surface boundaries. These techniques take inspiration from [PlayBanana3](https://github.com/xikhar/playbanana3).
5. Drag to orbit, pinch or scroll to dolly. Queue individual cameras with + View or add a five-angle sweep. Save PNG sheet exports the queue, or the current camera when the queue is empty. The display, visible labels and enabled sources are evaluated at export. Keep the grid, tile order and framing fixed during refinement.
6. Reimport the PNG directly. If editing removed metadata, choose the matching Return layout in the original project. Both routes retain camera poses, source IDs, depth and segment guides. Check masks after edits. Returned tiles start excluded from other views. Enable useful ones deliberately. Prefer selected can show a refinement over the original while retaining its provenance.

Studio draws textured meshes with cuts at depth and label boundaries. The nearest observed camera by position and direction gets first choice. Other observed views fill gaps, then generated material. Evidence colours indicate that choice. The selected image is always available for inspection. Transparent pixels are unknown. The source count counts enabled, placed observations, without testing statistical independence. A stripped sheet imported as unrelated photographs loses lineage.

Working photographs are capped at 2048 pixels on the long edge, geometry and masks at 320. Sheets are limited to 16 megapixels. The PNG includes camera and label information, so remove metadata before sharing if those details are private. Project backups include the working pictures. Browser storage holds one active project. This is an interactive approximation with manual registration, separate from the measured offline Set benchmark.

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

- **Coverage** marks in orange where the splats leave less than half the picture within the source frame's area,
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
`.motion.json`. That pair is the input for the next step: accumulating the frames of a take into one set, with rotation
from the gyroscope and position worked out from the video. That's splat SLAM, done on a recording rather than live.

## Sources

Any take from **Rushes** (the experiment's own HLS streams, same origin), a video file of your own (it stays on your
device), or the camera (live, or recorded with Record). Until something is chosen, a frame made earlier is shown.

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

## Set mode

The Set button (or `?set=A`, `B` or `AB`, with `&frame=94` and `&view=fused|target|error|wipe`) opens a separate
viewer, the first step of the experiment in Next below. It shows a persistent set built offline (the scripts in
`devtools/depth-splats/`) from two Kling surveys of the Goldberg café that start from the same image. Cameras are
recovered by structure from motion, each keyframe's depth is calibrated against the solved landmarks, every frame's
non-person pixels become discs, and discs that other frames see straight through are flagged so they show only for
their own frame. Frames 84–107 and 180–203 were held out from everything and are rendered from their own registered
cameras to test the set: at those frames the readout gives the scores. Camera time and performance time are separate
sliders (locked together by default), and dragging orbits an inspection camera. Unknown stays a checkerboard. One-view
tints discs that no other frame confirms. `&disc=` scales the discs.

The full account (camera audit, depth calibration, held-out numbers against baselines, the comparison strip, and the
commands to rebuild it) is in [the set report](depth-splats/set.md). In short: the fused set fills about 90% of what
the nearest frame leaves empty, the filled pixels are roughly right but not exact, and the two surveys agree on where
the cameras were but not on the room behind the first view.
