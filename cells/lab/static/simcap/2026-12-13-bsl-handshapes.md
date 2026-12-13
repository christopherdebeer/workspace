# BSL handshapes from one hand · 13 December 2026
Author: Claude (Claude Code session), at the owner's request ("I also wonder if we can have a BSL (single hand?) eval"). Evidence type: executed synthetic; the handshapes are authored joint angles, not measured hands. Follows [real hands](/simcap/a/2026-12-13-hand-data.md). physics.mjs is not modified. [Results](/simcap/a/2026-12-13-bsl-handshapes.json) · `devtools/simcap-bsl.mjs`.

The question is how much of British Sign Language a single instrumented hand could recognise from handshape alone. The device is five rings and one palm magnetometer, plus the IMU. Handshape is one of the parameters of a sign, alongside location, movement, orientation and non-manual features. The IMU covers orientation and part of movement. This note tests handshape only.

## What a single hand can and cannot cover

- **Fingerspelling is out.** The BSL manual alphabet is two-handed (BSL SignBank). The vowels are made by touching the thumb and then each finger of the non-dominant hand, and C is the only one-handed letter. A dominant-hand device cannot read it. One-handed alphabets (ASL, Irish SL) are a different question.
- **Most of the lexicon is in scope.** Every sign has a dominant handshape. BSL SignBank lists 38 handshapes; I counted 2 447 dominant-hand dictionary entries on 13 December. Four of them cover 50.4% of entries, matching Sutton-Spence & Woll's "B, 5, A and G are found in 50% of all BSL signs":
  - Flat (B) 20.4%;
  - Point (G/1) 12.1%;
  - Fist (A/S) 9.2%;
  - Spread (5) 8.7%.
- **Numbers 1–9 are one-handed handshapes** in the forms on british-sign.co.uk:
  1. Point
  2. Two (V)
  3. Three (W)
  4. Four
  5. Spread
  6. Good (thumb up)
  7. Gun (L)
  8. Eight
  9. Nine

  10 is the 5 handshape with a twist, so the IMU's movement, not the handshape, separates it. SignBank records 5–8 regional variants each for 6–10. Some regional variants differ only in orientation; the 3 and 8 that use the Eight shape are one such pair.

## Method

**The 28 handshapes.** These are the SignBank handshapes whose finger states could be read with confidence (91% of entries). Each is authored as joint angles from its description. The finger states, as MCP / PIP / DIP:
- extended;
- bent at the knuckle: 80 / 5 / 5;
- curved: 35 / 45 / 25;
- clawed-curved: 35 / 65 / 40;
- clawed: 5 / 90 / 60;
- hooked: 45 / 95 / 55;
- rounded to the thumb: 45 / 60 / 35;
- closed: 85 / 100 / 60.

Fingers are either spread or together. The thumb is out, alongside, across, over the fingers, opposed (C and O) or touching a fingertip. Fist covers both A (thumb alongside) and S (thumb across).

These were left out:
- low-confidence icon readings: Soon, Cup, Write, Ten, Seven, Perth and Queer;
- Wish, because crossed fingers are not in the joint model;
- Letter-n and Letter-m, which have no dominant-hand entries.

**Productions.** Each production varies: every finger joint by σ 8°, spread by σ 4°, thumb joints by σ 6°. It then goes through the v2 hand, including thumb contact, and the magnet model. The reading gets 0.5 µT of sensor noise and 1.5 µT per axis of Earth-removal error from the IMU.

**Classifier.** k-nearest neighbours (k=5) on the three magnet numbers. Each production is one held reading.

**Four scores:**
- **Ceiling:** the rig known, 200 training productions per handshape.
- **Enrolled:** the wearer makes each handshape 5 times on their own rig, then signs. This is the mean over 10 rigs.
- **Generic:** trained on 30 rigs and tested on 10 unseen rigs, with no per-user step.
- **3 coords:** the ceiling classifier on the true thumb / index / grasp coordinates. This is what the plant's three-coordinate summary keeps.

Chance is 3.6% for 28 shapes, 8.3% for 12 and 11% for 9.

## Results

Accuracy, with the frequency-weighted value in brackets (each handshape weighted by its share of SignBank entries):

| Sensor | Set | Ceiling | Enrolled | Generic | 3 coords |
|---|---|---|---|---|---|
| dorsal | all 28 | 47% (54%) | 45% (50%) | 42% (47%) | 79% (90%) |
| dorsal | top 12 (79% of entries) | 58% (64%) | 58% (65%) | 54% (59%) | 85% (91%) |
| dorsal | numbers 1–9 | 72% | 68% | 65% | 100% |
| palmar | all 28 | 53% (56%) | 46% (51%) | 34% (40%) | 80% (89%) |
| palmar | top 12 | 59% (66%) | 52% (60%) | 46% (49%) | 87% (92%) |
| palmar | numbers 1–9 | 73% | 67% | 59% | 100% |

**Per handshape (dorsal, ceiling):**
- Recognised almost always: Middle, Spread, Flat, Four, Nine and Okay (83–100%).
- Nearly never: Salt, Hook, Good, Kneel, Eight and Point (8–22%).

**The confusions are the minimal pairs the inventory predicts:**
- **Thumb only:** Bad and Ambivalent, Animal and Love, Point and Gun, Fist and Good, Two and Eight.
- **Spread only:** Three and Mother, Two and Spoon.
- **Curl only:** Ball and Round.
- **PIP-only shapes:** Hook and Kneel are weak. The ring sits on the proximal phalanx and mostly senses the knuckle.

### What limits it

The sensitivity rows are in the results JSON. Dorsal, all 28, given as ceiling / enrolled / generic:

| Change | All 28 | Numbers 1–9 |
|---|---|---|
| as above | 47 / 45 / 42% | 72 / 68 / 65% |
| perfect Earth removal | 49 / 45 / 40% | 74 / 68 / 64% |
| production variation halved | 64 / 62 / 51% | 88 / 88 / 79% |
| variation quartered, perfect Earth | 79 / 80 / 58% | 99 / 98 / 81% |
| two axial magnets per ring | 46 / 43 / 42% | 61 / 57 / 67% |
| two axial, variation halved | 62 / 58 / 59% | 76 / 78 / 81% |
| six axial magnets per ring | 46 / 42 / 44% | 59 / 57 / 66% |

- **The limit is how consistently a handshape is made, not sensor noise.** The IMU's Earth-removal error does not matter here. Halving the production variation lifts the scores by 10–20 points.
  - With careful, repeatable productions (variation quartered), the number signs reach 98–99% with five enrolment examples, and the 28-shape inventory about 80%.
- **Enrolment almost reaches the ceiling.** Five examples per handshape is enough. Without it (generic), unseen rigs cost 5–20 points, and palmar suffers most.
- **Ring design changes robustness, not the ceiling.** Axial rings help the generic case slightly (consistent with the ring study) and hurt the ceiling for numbers, because the thumb pairs collapse further.
- **One reading of three numbers is the bottleneck.** The true three coordinates separate 79–80% of the inventory and all nine numbers. The magnet reading of the same hand separates far fewer, because the thumb's field is small next to the fingers', and spread barely moves the rings.

## Reading for the device

- **Numbers and a core vocabulary look feasible** with per-user enrolment and consistent productions: 88% for numbers at half variation, 98% at a quarter. The four commonest handshapes (Flat, Point, Fist, Spread) carry half the lexicon, but Point (22%) and Fist (27%) are among the weak ones.
- **A handshape classifier over the full inventory is not**, from one held reading: about 50%. Real signing is also looser than dictionary forms. In conversation, the 1 handshape appears in its citation form only 46% of the time (Fenlon et al. 2013).
- **Sign-level recognition is the right target.** A sign has location, movement and orientation. The IMU gives orientation and movement, and a vocabulary prior removes most handshape ambiguity. Thumb-only pairs are the main loss and most often need context.

**Caveats:**
- All handshapes are authored from verbal descriptions and icons.
- The production variation is a guess: σ 8° per joint.
- No public dataset gives joint angles for BSL handshapes. BSLDict (CC BY 4.0 videos) could be fitted with a hand-pose model to measure both the forms and their variation; BOBSL keypoints are restricted to academic use.

## Next

- **Measure handshape templates and variation from BSLDict clips** with a hand-pose model, replacing the authored angles and the σ 8° guess.
- **A sign-level eval:** handshape plus IMU orientation and movement over a small vocabulary (numbers 1–10, common signs), from sequences rather than single held readings.
- **Thumb signal:** the thumb is the weakest dimension both here and in the coordinate studies. A stronger magnet or a different mount on the thumb ring is the cheapest test.
