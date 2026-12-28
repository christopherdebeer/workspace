# E-paper · round and slow

A simulation of the Waveshare ESP32-S3-ePaper-1.69-ER2, a round 400 × 400 screen in six inks, running
the [Muse Gadget SDK](https://github.com/meta/muse-gadget-sdk). It is for working out what the board
says, and finding what is wrong with it, before a cable or a flash. The port of the SDK to this board
has compiled but **has not been run on a real one**.

## What is real

Compiled unchanged from C to WebAssembly:

- the SDK's status screen (`esp32/main/epaper_status.c`): what every card says, when it is redrawn,
  how colour becomes six inks, and when the pairing prompt will take a press;
- the port's panel driver (`esp32/main/epd_169er2.c`): powering the panel through the AXP2101, reading
  its settings back, splitting each frame between its two controllers, and putting it to sleep.

The driver sets pins, one bit at a time. The simulated panel listens to those pins: two controllers,
each with its own chip select and memory. It shows a frame only if it is powered, switched on, given back
its own settings, and has a whole frame in both. A wrong order or split would show here as it would on the glass.

## What is not

- **The order of things** (set up, pair, connect) is played by the page. Wi-Fi, Bluetooth, voice and Muse
  are not simulated.
- **The panel's answers** (temperature, factory settings) are made up. Its 18 seconds are the datasheet's
  figure at 25 °C. The flicker of a refresh is only like the real one, and the ink colours are by eye.
- **The character** is a stand-in. The SDK's own is not under its open licence, so it is not here.
- **The case** is a drawing. The board's real shape and where its buttons sit are not modelled.

## Using it

KEY sets it up, then confirms the pairing once the prompt is on the glass, and not before. **8× faster**
hurries the wait. Drag the board to tilt it. **Picture** puts the postcard or a photo of yours through the
firmware's dithering; a photo never leaves the page. **Screens** shows any card, what the round glass hides,
and what happens with the panel unplugged. **Log** has the firmware's own lines.

## What it has found

- The words "Ready to pair over Bluetooth" are too wide for the circle at that height: the ends of the first and
  last letters are cut off. "VM failed its security check" loses a few pixels too.
- The firmware tells Muse the screen is not round, so a picture may be composed with something in the corners.
- After KEY is held to talk, nothing on the board shows it is listening, and the reply is only in the app.

## Making it again

```
MUSE_SDK=<checkout, port applied> node cells/lab/devtools/epaper-core.mjs   # client/epaper/core.gen.ts
node cells/lab/devtools/epaper.test.mjs                                     # driver, split, prompt, faults
node cells/lab/devtools/epaper-shot.mjs                                     # the page, on a phone
```

The port's patches are in the `@c15r/muse` cell, under `muse-gadget-169er2/`.

## Credits

The SDK's code is © Meta Platforms, Inc. and affiliates, under the [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0).
This is not made or endorsed by Meta. The font:

```
Copyright (c) 2012 Adafruit Industries.  All rights reserved.
Copyright (c) Meta Platforms, Inc. and affiliates.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

- Redistributions of source code must retain the above copyright notice,
  this list of conditions and the following disclaimer.
- Redistributions in binary form must reproduce the above copyright notice,
  this list of conditions and the following disclaimer in the documentation
  and/or other materials provided with the distribution.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE
ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE
LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR
CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF
SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS
INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN
CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE)
ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE
POSSIBILITY OF SUCH DAMAGE.
```
