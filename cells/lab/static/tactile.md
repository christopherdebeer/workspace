# Tactile · pebble in the hand

A hardware simulation of the [Tactile](https://github.com/christopherdebeer/tactile) pebble, an
M5Stack AtomS3R held in one hand, made for working out how it should be used without a bench, a
cable or the device. The 3D device on the screen runs the firmware's own reader: the C that ships
on the pebble (`firmware/main/afterword.c`), compiled unchanged to WebAssembly, behind the
board's own IMU mapping (`firmware/main/board.h`). Everything it decides (speed, stop, the centre,
which way is up) is the firmware deciding it. The simulation supplies only what the device would
feel: a hand, and the IMU in it.

## Holding it

- **hand**: drag sideways to turn the device like a dial. Let go and the hand relaxes back to the
  centre (or, in Settings, stays where you left it). Arrow keys do the same.
- **phone**: the phone becomes the pebble. Its accelerometer and gyroscope are fed in as the
  device's screen axes (x right, y up the screen, z out of it) and mounted in the virtual BMI270
  as the real chip sits. Hold it upright, screen facing you, and read.
- **replay**: a capture from the real device (`tools/capture.py`) plays through the same core,
  raw sensor-frame readings unchanged.

The reader, firmware 0.7: hold still for half a second and that pose becomes the dial's centre.
Turn clockwise to read forward, anticlockwise to read backward; the angle sets the speed directly
(3× at 35°), and holding an angle holds the speed. Back inside 6° stops on the current word; it
starts again beyond 8°. The word and its labels counter-rotate so the text stays upright however
the pebble is held. Lay it flat (or shake it) and it pauses; lift and settle to capture a new
centre, on the same word.

## The mount

The BMI270 sits a quarter turn from the LCD: upright, gravity reads on the sensor's −X axis.
v0.7.0 assumed +Y was up, so on the device the text stood 90° counter-clockwise. Firmware 0.7.1
rotates readings into the screen frame (`board.h`, one quarter turn; USB `reader mount <0-3>`
overrides it per device). The virtual pebble is built the same way, so this simulation and a
device capture both hand the core sensor-frame readings. Settings → Firmware IMU mount (or
`?mount=0`) sets what the firmware believes: 0 is v0.7.0, and the text tilts here as it did there.

## What it shows

- **The device**: 24 × 24 × 12.9 mm, its 128 × 128 screen drawn as `display.cpp` draws it (the
  same colours, rows, text sizes and 6 × 8 character cells, the red recognition letter and its
  ticks, the whole reader canvas rotated by the firmware's text angle), the firmware's backlight
  dimming after 30 s without a change.
- **Gauges**: the dial against the firmware's stop (±6°), go (±8°) and full scale (±35°), with
  your intent (dashed) beside what the device measured; the text's absolute counter-rotation; the
  signed rate (−3× to +3×).
- **Flags**: centred, reading, the mount (amber when the firmware's belief differs from the
  board), the word.
- **Events**: centre captures (with the text angle at capture), losses, stops and reversals.
- **Measure**: words shown, stops and reversals, rate range, time paused, centre captures and
  losses, and the operator's stops on target.
- **Trace**: record a session in the firmware's telemetry schema (`protocol/telemetry.md`, raw
  readings in the sensor frame, `"provenance":"lab-sim"`) and download it as JSONL for
  `tools/replay.py`; or load a device capture, replay it through this core, and see how often the
  recorded rate and text angle agree with the simulated ones (a mean angle offset near ±90° is a
  wrong mount).

## Realism

The hand is a critically damped spring toward your intent. To it you can add physiological
tremor (8–12 Hz), a walking gait (1.8 Hz: vertical bob, fore-aft surge and wrist sway, which
the accelerometer reads as tilt), BMI270-like sensor noise and a gyro bias. The IMU is sampled
at 100 Hz and, as on the device from 0.7.1, the reader ticks on every sample at its own time.

A **haptic preview** pulses the phone on centre capture, stop, reversal and loss: a sketch of
P4's LRA, for asking which moments deserve a touch before there is a motor to give one (Android
only: iOS has no vibration API).

## What it is not

- The glyphs are the browser's monospace, not the GLCD bitmap font; layout is exact, shapes
  are close.
- A phone is not a 24 mm cube. Its mass, size and grip change how a wrist turns. Phone mode
  is for the feel of the control law, not the ergonomics of the pebble.
- The firmware's tuning is `#define`d, so it is fixed per build here as on the device. To try
  other thresholds, change them in the firmware and rebuild the core (below); every experiment is
  then a firmware build that can be flashed as it is.

## Findings so far

From the headless checks (`devtools/tactile.test.mjs`), with a scripted operator that reads the
screen, turns about 20° to read (≈0.7×), returns to centre on a chosen word and creeps back about
14° (≈0.2×) if it overshoots:

- The operator stops on each of four words in turn in 2.5–6.3 s, with no overshoots at 440 ms a
  word: at 0.7× the hand gets back inside the stop band before the next word.
- A held, still hand with normal tremor and noise passes no words and keeps its centre for two
  minutes. A steady walk passed none either: gait sway stays inside the ±6° stop band.
- With the firmware's mount at 0 (v0.7.0), the text stands at −90° when held upright, and the
  dial still reads forward clockwise: the mount turns about the dial's own axis.

## Updating the device

The core is generated from a tactile checkout:

    TACTILE=../tactile node cells/lab/devtools/tactile-core.mjs

That compiles `afterword.c` with a small freestanding libc (`devtools/tactile/libc`), runs the
firmware's own regression (`tests/afterword.c`) against the same WebAssembly, drives a native
gcc build and the WebAssembly through one scripted session and requires them to agree on every
tick (the rate to its last printed digit: the shim's `atan2f` is within an ulp of libm, not
bit-exact), then writes `client/tactile/core.gen.ts` with the firmware version, commit, the
reader's constants and the board's mount. Then `node cells/lab/devtools/tactile.test.mjs` (the
mount, axes, operator and realism checks) and `node cells/lab/devtools/tactile-shot.mjs`
(screenshots at phone size).
