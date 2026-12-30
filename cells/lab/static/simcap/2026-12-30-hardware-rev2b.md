# SIMCAP R2B · a wearable dual-magnetometer prototype

30 December 2026 · Design review and simulation · Awaiting bench validation

R2B keeps almost exactly the [Rev 1](/simcap/a/2026-12-30-hardware-rev1.md) sensor spacing in a board with 92% less area. The enclosure position now deserves as much attention as the circuit. **Keep the mount adjustable until a paired test measures both range and finger accuracy.** The single-sensor research goal and published scores remain unchanged.

![R2B viewed at an angle with the narrow sensor arm extending left](/simcap/a/SIMCAP-R2B-angle.png)

## Original files

- [KiCad project](/simcap/a/SIMCAP-R2B-KiCad.zip) · [Schematic PDF](/simcap/a/SIMCAP-R2B-schematic.pdf)
- [Gerbers, drills and KiCad positions CSV](/simcap/a/SIMCAP-R2B-Gerbers.zip) · [Parts list](/simcap/a/SIMCAP-R2B-parts.csv)
- [Top render](/simcap/a/SIMCAP-R2B-top.png) · [Angled render](/simcap/a/SIMCAP-R2B-angle.png)

Use all six files from this revision together. KiCad 10.0.8 reported zero ERC and DRC warnings or errors under the project rules, including a zone refill, schematic parity check and zero unconnected pads. All 11 Gerber layers and both drill files matched fresh exports after excluding date and generator metadata. The placement CSV matched byte for byte. All 33 placements reconcile with the parts list. BT1 is wired separately.

**Assembly remains open.** Confirm the assembler's rotation conventions and import fields for the native placement CSV. Check the 0.4 mm pitch charger footprint and stencil with the assembler. The parts list lacks LCSC codes for U1, RT1 and BT1. Confirm sourcing and the protected cell specification before ordering. No physical measurements accompany these files.

## What changed

| Feature | Rev 1 | R2B |
|---|---|---|
| Board envelope | 54 × 58 × 1.6 mm | 27.9 × 15.1 × 0.8 mm, L-shaped |
| PCB area | 3,127.5 mm² | 241.3 mm² |
| Controller | ESP32-S3 | Ezurio BL54L15u, 453-00223C |
| Motion and magnetic sensors | BMI270 and two MLX90393 | BMI270 and two LIS2MDL |
| Sensor displacement | 24 mm across, 5 mm towards wrist in the study | 24.5 mm along a straight board axis |
| Supply | USB-C and battery load sharing | Dock contacts, BQ25101, proposed 20 mAh cell, 2.8 V rail |

![R2B top view showing the opposing pin-one dots on U3 and U4](/simcap/a/SIMCAP-R2B-top.png)

U3 and U4 lie at −12.25 and +12.25 mm from the placement origin. KiCad rotations are +90° and −90°. To express B in A's nominal frame, negate B's X and Y and retain Z. Calibrate each sensor, check the transform in a uniform rotating field and align both to the hand before subtraction. A sign error could make a uniform field appear to be a finger movement.

The two I²C buses separate the sensors. B shares its bus with the BMI270. Timestamp both data-ready edges (P0.02 and P1.13), retain raw samples and measure skew during rapid motion. A later bus read gives only an approximate sample time.

## How much does the case position matter?

I replayed the [range study](/simcap/a/2026-12-30-SIMCAP-dual-magnetometer.md) with the straight R2B baseline. I assumed A at the original site and B directly across the hand, then translated the whole board towards the wrist. The enclosure image does not establish that alignment or height. Each row uses the same 20,000 synthetic poses per ring condition. The [ST LIS2MDL specification](https://www.st.com/en/mems-and-sensors/lis2mdl.html) gives ±50 gauss (±5 mT). A pose counts once if any of six components exceeds that limit.

| Wristward shift | Fixed rings over range | Varied rings over range | Varied poses outside model domain |
|---|---:|---:|---:|
| 0 mm | 3,188 | 2,289 | 32 |
| 2.5 mm | 2,077 | 1,540 | 4 |
| 5 mm | 138 | 977 | 0 |
| 7.5 mm | 0 | 556 | 0 |
| 10 mm | 0 | 248 | 0 |

The field model rejects sensor distances below 6 mm from a magnet centre. The last column records these separately. All fixed poses were evaluable. At 5 mm, 4.89% of varied poses exceed range. At 10 mm, 1.24% do. A weaker field can also hide subtle little-finger motion. These counts measure exposure to saturation only. They cannot establish a gain in pose accuracy.

## Before fixing the enclosure

1. Record the palm location, height and tilt of both chips with the shell closed. Support the narrow arm and check whether clamping or reseating the case changes the baseline. Verify battery clearance, lead routing, dock alignment and access to programming pads against dimensioned CAD. Only a transparent enclosure view was available for this review.
2. Check charging on the bench. U7 OUT shares VBAT with U5 IN and EN. The [TI BQ25101 data sheet](https://www.ti.com/lit/ds/symlink/bq25101.pdf) describes the effect of a parallel load. Measure actual cell current and charge termination with the radio asleep and streaming. Verify the proposed 10 mA setting against the selected cell, RT1 thermal contact and hot, cold, open and short fault behaviour. The supplied parts list leaves cell certification unresolved.
3. Compare 0, 5 and 10 mm in the simulator and an adjustable fixture. On each recording evaluate A alone, B alone and both together. Hold out complete remounts and compare per-finger error, all five within 0.2, clipping, timing skew and drift after refitting. Repeat with the case open and closed and with the radio active. Choose the location on held-out accuracy.

## Reproduce the sweep

Run from the lab source root with Node in module mode. Coordinates use metres. The model uses a single hand geometry, no ambient field and no electronic noise. The board is parallel to the simulated hand plane. The quarter turns permute and flip axes without changing this symmetric per-axis limit.

```js
import {rng} from './client/simcap/model.js'
import {fieldAt} from './client/simcap/pose.mjs'
import {rigDefaults} from './client/simcap/physics.mjs'

const N = 20000
const poses = rng(91230), fits = rng(721)
const u = a => (2 * fits() - 1) * a
const counts={};
function joint(x) { return [4+66*x, 5+76*x, .64*(5+76*x), 0] }
for (let i = 0; i < N; i++) {
  const [t,...b] = Array.from({length:5}, () => poses())
  const pose = [12+45*t, 17, 5+58*t,
    ...b.flatMap(joint)]
  for (const fit of ['fixed','varied']) {
    const jitter = a => fit === 'fixed' ? 0 : u(a)
    const mounts = Array.from({length:5}, () => ({
      clock:180+jitter(15), tilt:jitter(15), slide:jitter(8),
      radius:9+jitter(2), sign:-1
    }))
    for(const y of [45,42.5,40,37.5,35]){
      const c=counts[fit+y]??={invalid:0,out:0};
      try{
        const {magnets}=fieldAt(pose,[-4,20.5].map(x=>[x/1000,y/1000,.0262]),{...rigDefaults,mounts},[0,0,0])
        if(!magnets.flat().every(Number.isFinite)) throw Error()
        if(magnets.flat().some(v=>Math.abs(v)>5000))c.out++
      }catch(e){if(!(e instanceof RangeError))throw e;c.invalid++}
    }
  }
}
console.log(counts)
```
