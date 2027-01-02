# Drive Field Lab v0.3 — hybrid forest-clearing study

Cell: `@c15r/drive-field-lab`. Independent of production Drive. The default site is a synthetic forest clearing, explicitly labelled; real-world sites remain selectable.

## Native 240p, detailed scene

Raw WebGL2 throughout. No Three.js. Screen-space render targets remain 240 pixels high (width tracks aspect, clamped 120–640). Device pixel ratio does not increase their resolution. A separate 2048² light-space depth map is a shadow representation, not a high-resolution screen image being downsampled.

1. Generate deterministic tree topology and ground instances once on the CPU, upload vertex/instance buffers. Chunked typed-array writers bound temporary generation overhead.
2. Rasterise the actual leaf/branch geometry into a shared shadow map. Leaf cutouts match the colour pass.
3. Ray-render terrain, distant procedural vegetation, water and atmosphere into HDR radiance plus distance. Inside the detailed stand, suppress the old procedural crown objects.
4. Copy world radiance to a native-size composite. Rasterise tapered branches, roots, individual curved leaf surfaces, grass and small flowers, testing against both ray distance and a hardware mesh depth buffer.
5. Accumulate up to eight jittered samples of a frozen time slice in two native-size HDR targets. Camera/settings changes invalidate history immediately. Begin a new animation time slice after each eight-sample group. This is stationary progressive sampling, not motion-reprojected TAA; continuous camera movement remains single-sample, and animation advances in sample groups.
6. Tone map once and upscale nearest-neighbour. Natural colour is the default; palette/dither is optional. Geometry comparison checkbox restores the earlier procedural forest rendering.

RGBA16F when EXT_color_buffer_float is available; RGBA8 fallback otherwise. HDR radiance is clipped in that fallback. All CPU loading/topology work is acknowledged: this is GPU rendering, not a claim of zero CPU scene preparation.

## Geometry and materials

The calibration stand generates 106 trees, roughly 997,000 leaf/ground instances and 2.39 million triangles. Recursive forked boughs, tapering boles, roots, species-conditioned conifer and broadleaf structure; dense grass and sparse flowers in the clearing, patchier vegetation under canopy. Detailed stand radius is 105m around the loaded origin and does not follow the camera. Distant analytic vegetation is an approximation and does not preserve detailed tree identities at the boundary.

Wood uses Poly Haven **Bark Brown 01**, by Rob Tuytel, CC0: https://polyhaven.com/a/bark_brown_01 — 1k diffuse and OpenGL normal maps, mipmapped on the GPU, diffuse decoded from sRGB into linear light. Fixed same-origin proxy routes fetch the public maps. Procedural bark is the explicit fallback if unavailable. No credentials are sent upstream. Leaves use procedural lamina/needle cutouts and vein detail, not scanned botanical assets. Materials include roughness-dependent specular response, two-sided lighting and leaf transmission. Indirect light remains an approximation; this is not a path tracer or a claim of achieved photorealism.

## World data

- Mapterhorn Terrarium DEM via Drive `/~/dem/v1`, z14 3×3 mosaic, 1536² R32F, fallback parents through z10.
- ESA WorldCover via Drive `/~/cover/v1`, z12, categorical 1024² atlas.
- OSM `/~/osm/v5`, nine near z16 tiles, CPU-rasterised road/water/footprint masks.
- RESOLVE 2017 `/~/eco/v1`, z5, copied pure production decoder/point lookup.
- Experimental time/weather controls, not live weather.

Source successes and failures are visible. Missing DEM patches are approximated and reported. This does not port Drive’s authored edits, climate/guild rules, terrain repair, road solver, hydraulic levels, crossings, physics, collision, audio, campaign or continuous streaming. Water follows the terrain; building-mask extrusion is approximate. The entire loaded survey and the detailed stand are bounded.

## Controls

WASD/arrows and touch pad move; drag looks; Shift faster; Q/E fly elevation. Eye-level, chase and free survey. Change time, weather, ray budgets, diagnostic views, geometry comparison and palette/dither. Save native 240p PNG. `window.__fieldLab.probe()` includes geometry counts, build cost, sample count, material readiness, resolution, optional GPU timer and GL errors.

## Validation

All TypeScript parsed. Fullscreen and instanced shaders compile/link under Mesa OpenGL with GLSL ES 3.00 support. The offscreen hybrid harness executes the shadow map, terrain, detailed geometry, eight jittered accumulation passes and final tone mapping, using the exact exported shader strings and generated buffers. Output visually inspected; GL error 0. Earlier live probes returned DEM/WorldCover/RESOLVE successfully and a near OSM tile with 10 ways.

The available cloud browser lacks WebGL2; Safari, phone performance, input and GPU memory limits have not been certified. This is deliberately a heavy visual experiment. The raw data adapters, native input lifecycle and live browser render have not been exercised end-to-end by the offscreen harness.
