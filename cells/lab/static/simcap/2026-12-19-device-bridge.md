# The Device view: the prototype over Web Bluetooth, the camera as approximate finger truth, paired recording

19 December 2026 · @c15r/lab · Claude (Claude Code session), at the owner's direction. Follows the [real set-up note](/simcap/a/2026-12-19-real-setup.md), which PROPOSED this bridge. Code: `client/simcap/gambit-ble.mjs`, `client/simcap/handcam.mjs`, `client/simcap/device-stage.mjs`; test `devtools/simcap-bridge.test.mjs`. IMPLEMENTED; checked in headless Chromium and unit tests only. **Not yet run against the real puck or on the owner's iPhone.**

## Correction to the 18 and 19 December notes
The [real-recordings note](/simcap/a/2026-12-18-real-recordings.md) says the comparison with real captures "was never run". That is wrong. The [12 December physical-bench note](/simcap/a/2026-12-12-physical-bench.md) analysed the 31 December 2025 recording and found:
- additive templates fail;
- the rails;
- the axis convention;
- the same magnitude gap: dorsal default 82–118 µT against observed 444–3 295 µT;
- in a 250-setting geometry grid, the best fit was **palmar** with the sensor 14 mm out.

The Replay view plays that recording. So the size of the real fields and a palmar fit were known on 12 December; the 18–19 December notes reproduced them independently.
- **New on 18 December:** the sensor-level comparison (noise, gyro bias, timing, gyro rail) and the comparison across all 41 sessions.
- **New on 19 December:** the owner's photos and account, which confirm palmar magnets and a protruding puck.

The R01 status line stands (sensor comparable; geometry UNKNOWN).

## What the view does
Open `/simcap?view=device`. Three buttons in the sheet's peek:
- **Connect:** asks the browser for a Bluetooth device whose name starts SIMCAP, GAMBIT or Puck, over the Nordic UART service the firmware uses. It sends `getData()` and repeats it every 20 s, because the firmware's stream times out after 30 s. It decodes the 28-byte packets as the simcap collector does:
  - field µT = (raw my, −raw mx, raw mz) × 100/1024;
  - accel raw/8192 g;
  - gyro raw × 0.00875 °/s.

  It shows a 10-second field trace, rate and gap fraction, rail hits and battery. Packets with an implausible accelerometer magnitude or clock jump are skipped and counted.
- **Camera:** front or back camera into MediaPipe's hand landmarker (tasks-vision 1.5.0, pinned; about 22 MB fetched once). Each frame's 21 world landmarks become the simulator's joints:
  - each finger's MCP, PIP and DIP bend, measured straight from the points;
  - abduction 0;
  - the thumb's two bends mapped onto its one coordinate.

  The stage's hand follows, with palmar rings drawn.
- **Record:** device samples and camera frames together, each stamped with the page clock and the device's own. **Save file** uses the share sheet where it takes files, else a download; **Copy JSON** also works.

**Zero (open hand):** hold the hand flat and press it. Each joint is then read relative to that pose, and the thumb rescaled. Without it, an open hand reads about q 0.15–0.2: on the owner's open-hand photo, 4–46° per joint. With it, below 0.02 on the same image.

## Recording format (`simcap-bridge`, version 1)
`{format, version, started, durationMs, device, units, rings, notes, zero, samples, frames}`
- `samples[]`: `{hostT, t, raw[9], temp}`. raw is the firmware's ax ay az gx gy gz mx my mz in counts.
- `frames[]`: `{hostT, q[5], joints[19], rawJoints[19], world[21][3], image[21][2], handedness, score}`.
- `rings` defaults to "palmar (assumed…)". Edit `notes` to record ring order and polarity marks.

## Checks
- **Unit tests:**
  - decoding a real collector packet (raw [−242, −207, 8366, 51, −441, 0, 477, 431, 744] → [42.09, −46.58, 72.66] µT);
  - the rail flag;
  - a stream split across notifications with a text frame and a corrupt packet in it;
  - landmark → joint angles on a synthetic hand within 0.5°, with clamping;
  - the open-hand zero.
- **Headless Chromium,** the owner's photos as a fake camera (local only, not published):
  - the hand was detected;
  - recording produced camera frames;
  - the zero brought an open hand to q ≤ 0.012;
  - no page errors;
  - about 2 fps on this container's CPU.
- **Curled-finger photo:** q reads ring .46 and little .56 but index and middle only about .2; curled fingers hidden behind the hand are the landmarker's weak case.
- **Bluetooth** cannot be exercised headless.

## Limits
- **Camera truth is approximate.** Single-camera landmarks are least reliable where this device matters most: fingers curled towards the palm, behind the puck. Abduction is not read. Use the camera as a reference to fit against, with its error in mind, not as ground truth.
- **The iPhone path is unverified.** Web Bluetooth browser apps on iOS wrap the system web view. Whether a page there gets the camera, and how fast MediaPipe runs on its CPU path, has not been tested. The view's "This browser" chips show what the page sees.
- **Clocks.** Device and camera are aligned by the page clock at arrival. Bluetooth latency (tens of ms) and camera latency are not measured.

## Next
1. **Owner:** open the view in the iPhone Web Bluetooth app; report the chips; try Connect, Camera, Record, Save.
2. **Then:** one paired recording. Open hand and zero; each finger alone, slowly, several times; then free movement. Ring order and marks go in notes, plus a photo with a ruler.
3. **Lab:** fit puck position and height, ring positions, polarity and finger assignment to the paired recording, held-out segment scored. Add the device's gyro bias, irregular timing and rail to the simulator.

## Addendum, 19 December 2026 · owner feedback
- **All 19 joints from the landmarks.** The 21 landmarks are positions; the simulator's 19 values are joint angles. The first version used only finger bends and collapsed the thumb to one coordinate. Now everything is read in the palm's own frame (wrist → middle knuckle, across the knuckles):
  - **Finger knuckle (MCP):** the proximal phalanx's angle out of the palm plane. Before, it was measured from the wrist → knuckle line, which put a few degrees of offset on an open hand.
  - **Finger spread:** direction in the palm plane, less the simulator's resting spread. It fades out past about 60–70° of knuckle flexion.
  - **Thumb (the simulator's three coordinates):**
    - `thumb.cmc` from the metacarpal's swing across the palm, averaged with the MCP bend it drives;
    - `thumb.opp` from the metacarpal's lift out of the palm plane;
    - `thumb.ip` from the tip bend.

  **Round trip:** landmarks placed on the simulator's own hand return the pose to 0.0°. Spread past 60° of knuckle flexion is faded by design. The thumb is compared without the simulator's contact push, which moves a thumb pressed against the fingers.

  Only |palm normal| is used, so neither which hand it is nor the tracker's mirroring matters. Thumb dorsal extension and knuckle hyperextension read as 0.

  On the owner's open-hand photo the knuckles now read 0–6°. The tracker still puts up to 47° on the PIP joints, so Zero is still needed.
- **Collapsible sections in every view's sheet.** Each heading folds its section. Compare, View and What this is start folded; choices are remembered per view in the browser. Starting the camera unfolds the Camera section.
- **WebBLE hand-off,** as the GAMBIT collector does it. On an iPhone browser without Web Bluetooth, "This browser" offers *Open this page in WebBLE* (`webble://` + the page address) and the App Store link. Connect asks to reopen the page there.
- **The back camera is the default.** Only the front camera's preview is mirrored.

## Addendum, 19 December 2026 · first camera-only recording

The owner opened the Device view in WebBLE on an iPhone, ran the back camera without the puck, and recorded 27 s of one hand. **The camera works inside WebBLE**, which was the main unknown. No Zero was taken (`zero: null`).

- **Tracking.** 595 frames in 27.1 s: about 22 fps (median 44 ms between frames), on the CPU delegate. There was one 0.57 s dropout, at 9.8 s. Handedness flipped to "Right" in two short spells, both at scores near 0.6. 20 frames scored below 0.8; the median score was 0.95.
- **Noise floor.** During a still hold from 11 to 17.5 s, the frame-to-frame standard deviation was 2–4° per bend joint and 0.01–0.035 in q.
- **Saturation.** The finger fan reads about twice as wide as the simulator's resting spread. In the palm frame, the median directions were index −5°, middle +12°, ring +19° and little +41°; the simulator's are −8°, −2°, +6° and +14°. So abduction sat on its ±15° limit much of the time: little finger 90% of frames, ring 44%, middle 36%, index (at −15°) 27%. Thumb lift sat at 0 for 28% of frames.
- **The world landmarks are not metric.** Wrist to middle knuckle measured about 60 mm before the dropout and about 97 mm after it, and the wrist's depth swung by ±65 mm. Bone lengths varied several-fold. Joint angles do not depend on scale, but depth errors tilt the palm frame. Spread and thumb readings also shifted between tracking runs: the index spread read −26° before the dropout and +11° in the later hold.
- **Fix.** The mapping now also returns the unclamped angles (`measured`), and Zero works on those. Before, a resting spread past the limit was zeroed as 15°, and the joint stayed pinned. Recordings now store the unclamped angles as `rawJoints`. Recomputing the recording's frames from its world landmarks matches the stored joints within 2°, which is landmark rounding.
- **What this means for the paired recording.** Take Zero at the start of each continuous tracking run, and take it again after any dropout. Treat finger spread as the least trustworthy channel: the bends and the thumb tip are steadier.
