# Depth Splats

A video, unfolded into 3D in the browser, one frame at a time, then looked at from somewhere the camera never was.

## What happens to each frame

1. **Depth.** The frame goes through **Depth Anything V2 (small)**, a monocular depth model, in the browser with
   transformers.js: on WebGPU where there is one, WebAssembly otherwise. The model is downloaded once (about 27 MB
   quantised for WebAssembly, 50 MB at half precision for WebGPU) and cached by the browser. It gives *relative*
   inverse depth: what is nearer, not how far. **Depth range** says how much deeper the far wall is than the
   nearest thing. Each map is normalised by its own 1st–99th percentile, smoothed over time so the depth doesn't pump.
2. **Splats.** A grid is laid over the frame (**density** cells across). Each cell becomes one Gaussian disc: placed
   along its pixel's ray at its depth, coloured by the pixel, sized to cover the cell at that depth (**splat size**
   scales it), and turned to face the camera that shot the frame. Seen from that camera they tile back into the picture.
3. **Tears.** A depth model blurs edges, so between a near shoulder and a far wall it invents a curtain of pixels at
   in-between depths. **Tear edges** drops cells whose depth jumps against a neighbour by more than the set fraction.
4. **Drawing.** WebGL2, one instanced quad per splat, the splats in a float texture. They're translucent, so they're
   sorted back to front every frame (a counting sort on 16-bit depth) and blended.

## What you see when you move

Start at the source camera: the video, slightly soft. Drag away from it and the frame comes apart. There is nothing
behind anything, because one picture never saw it. People become relief masks, chairs become shells, and edges tear
open. The discs, built to face the source camera, turn edge-on and thin to slivers. **Face you** turns them towards
you instead: fuller, puffier, and less true. Every frame is rebuilt from scratch, so the geometry flickers as the depth
estimate does from frame to frame.

## Live and Bake

- **Live** asks the model for depth of whatever is on screen whenever it's free. On WebGPU that's several frames a
  second; the splats trail the video.
- **Bake** steps through the clip (up to 60 s) at **bake fps**, a depth map a frame, then plays the result back in time
  with the video, smoothly, with sound if you want it.

## Sources

Any take from **Rushes** (the experiment's own HLS streams, same origin), a video file of your own (it stays on your
device), or the camera (live only). Until something is chosen, a frame made earlier is shown.

## Settings

| | |
|---|---|
| Density | grid cells across the frame (more splats, smaller) |
| Splat size | each disc's size relative to its cell |
| Depth range | how many times deeper the far plane is than the near |
| Tear edges | the relative depth jump that splits the surface (off at 0) |
| Field of view | the source camera's horizontal angle; it sets how far the edges splay |
| Depth detail | the width the model sees (a multiple of 14; more is slower and sharper) |
| Bake fps | frames per second stepped through when baking |

Query: `take=<rushes key>`, `src=<video url>`, `still` (no drift), `face=you`, `device=wasm`, and any setting by name
(`grid=480&tear=0.3`).
