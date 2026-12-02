# A Dialogue: two research tracks (2026-11-30)

## 1. Directing the voices

**What we did, and what's wrong with it.** Every line was generated on its own: one request per line, through
`text2speech_v2` (ElevenLabs), with the line's bare text and nothing else.

- **No context.** The engine never heard the line before, so it can't answer it.
- **No direction.** Nothing in the request says who's speaking to whom, or why.
- **Default settings,** a stable, neutral read.

The draft's best writing is three polite "Sorry?"s that mean three different things: didn't hear, you've
overstepped, last chance to withdraw the question. They came out as three readings of one word. The ellipses
became long dead pauses that we trimmed by hand. The pace of the cut was set by an engine reading lines cold.

**What the platform offers** (Higgsfield's audio catalogue, read 2026-11-30; costs quoted, nothing spent):

| Model | What it adds | Quote |
|---|---|---|
| **Eleven v4** (`elevenlabs_v4`) | A whole exchange in one generation: an ordered list of turns, each with its own voice (up to 10 voices, 10,000 characters). The engine hears the conversation, so timing and inflection can answer the line before. `stability` (lower is more expressive) and `similarity_boost`; `batch_size` up to 4 variations. Inline delivery cues in square brackets ("[under his breath]") are how ElevenLabs' expressive models take direction; whether they pass through here is the first thing to test. | Shot 7's exchange, four turns, two variations: **2.3 credits** |
| **Qwen Audio TTS** (`qwen_audio_tts`) | An `instruction` per line: a sentence of direction (128 characters) for emotion, speed and style, plus a seed and up to 4 variations. Its own preset voices, or a cloned one, not ours. | One line, two variations: **0.02 credits** |
| **Seed Audio** (`seed_audio`) | Speed, pitch and loudness per line; up to three audio references to imitate. | Unlimited in the trial |
| **Voice change** (`voice_change`) | Speech to speech: a performance recorded on a phone (as video) is re-voiced as Bob or Brooks, keeping its timing and inflection. A person directs the read, and the voice is the cast's. | Per video |
| **Create voice** | A voice cloned from a recording: an Edinburgh voice, if the presets' accents are wrong. | |

**Recommendation.**

1. Re-record by scene, not by line: Eleven v4 dialogue blocks, both cast voices in one request per exchange
   (6–7, 8–12, 13, 15–20, 22), with stability lowered for range and two variations per block.
2. Write a direction script first, one short cue per turn, from the draft and the reviews. For example:
   - the first "Sorry?": not looking up;
   - the second: you've gone too far;
   - "I doubt that you would": a beat of hurt, covered;
   - "You some kind of philosopher?": enjoying him despite himself;
   - "Good evening": absurdly formal, final.
3. The player already places takes by their opening words in their own shot. A block is split into turns at its
   silences, in the known order.
4. **First test:** shot 7's four turns as one block, with cues, two variations: 2.3 credits. Compare it with the
   line-by-line takes in the player.
5. For the lines that matter most ("Sorry?" ×3, "I doubt that you would", "Good evening"), the strongest control
   is a person's read re-voiced (`voice_change`): someone performs the line on a phone, and it becomes Bob or
   Brooks.

## 2. From depth maps to relief

Two monocular depth estimates of frames from the player (a blue colour ramp, light near):

- William, Sol's cut-B frame for "You some kind of philosopher?" (`pf-w-r3c1`, C3);
- the Stranger in shot 23 (C4, his 50 mm card).

They were aligned to our frames by edge correlation, and then tested.

![Relief: as photographed, 10 cm right, 25 cm right, orbit 12°, head turned 15°, dolly in 35 cm](dialogue/research-relief.jpg)

**What the depth can't do: carry the room's scale.** Fitted to the set, where we know every distance exactly
(the depth pass), a monocular estimate puts the men's faces 0.4–0.6 m from the lens instead of 1.33 m. A
quadratic fit is worse. The estimate keeps the order of things, not a common scale between a man and the room
behind him. Using these maps for scene depth would be a mistake.

**What it can do, anchored to the rig: hold a face's shape.** Fitted on each man's own pixels against the rig
figure's depth there, the depth is within **2.6–2.8 cm** of the rig (median). The face lands 1.22–1.27 m from the
lens, about 10 cm in front of the rig's head centre, which is right for the surface of a face. The relief is
shallow: 9 cm for William and 5 cm for the Stranger, because the rig's boxy figure flattens the fit. An anatomical
anchor (nose to ear about 10 cm, face to shoulder blades about 25 cm) is the better scale.

**Re-rendered from moved cameras** (point splats; magenta is what the photograph never saw):

- **Holds:** 10 and 25 cm sideways, and a 35 cm dolly in. The faces keep their shape, with mild, convincing
  parallax. The dolly is the push in of 18. A small head turn (15°, relief doubled) reads as a turn.
- **Breaks:** an orbit of 12° and more. The silhouettes tear and the set behind each man is missing.
- **Almost all the magenta is set, not person.** In the player, the projected set is already drawn behind a man,
  so a relief card's disocclusions would show carriage, not holes. That's the advantage this film has over a
  lone photograph.

**Splats, texture, relief: a critique.**

- **Relief cards** (a grid displaced by anchored depth, textured with the card, drawn in the scene): the right
  next step. They're cheap and run in our renderer. They give occlusion per pixel against the seats instead of
  one depth at the head, real parallax for the ride, the push in and the small differences between C2, C3 and C4,
  and small head turns, skinned to the rig's head and neck. Tearing at silhouettes is handled by cutting the mesh
  where depth jumps.
- **Gaussian splats** from one view add nothing a relief card doesn't: the same unseen backs, soft edges aside.
  They pay off only from several consistent views of one moment, and ours are different performances (reading,
  turned, in the glass), which won't fuse.
- **A parametric body or head** (fitting a body model or a face model to the cards) would give real geometry and a
  real rig, with relighting and lip motion, but needs models and a GPU this lab doesn't have. It's the honest
  long-term answer, out of scope here.

**Pipeline, if we go on.**

1. Depth for every card: from Sol and Astra with their cutouts, or a small depth model run here.
2. Anchor each to the rig (head, neck and chest depth), with an anatomical scale for the relief.
3. Draw it as a displaced, skinned grid in place of the flat card.
4. Score it: the drift of the card's body marks under the ride and the push in, and its occlusion against the
   seats in the wides.

The method is in `devtools/relief/` (align, calibrate, views).

## 2b. Relief cards in the scene (six depth maps, 2026-11-30)

Depth maps for six of the requested frames, at the cards' own pixel sizes, so they map one-to-one:
- William reading (`a-william-direct`, which also stands for "he heard");
- the Stranger in C2 (`a-stranger-c2`);
- William in the glass, reading and turned;
- the brush and "Good evening", whole frames from Astra.

This time each relief was placed in the scene itself, not re-rendered on its own:
1. The card is put exactly where the player puts it.
2. It's fitted to metres against the rig figure under it.
3. It's re-projected into a moved camera.
4. It's depth-tested against the real set rendered from that camera and laid over it.

![The two-shot, "Good evening" and the brush, as reliefs in the scene: the player now, then the same camera, 15 cm right, a 30 cm dolly in, a 10° orbit](dialogue/research-relief-scene.jpg)

- **The two-shot works.** Both cards as reliefs, the Stranger fitted to 1.5 cm and William to 6.7 cm (his book and
  knees reach beyond the rig's figure), hold under every move: 15 cm sideways, a 30 cm dolly in, a 10° orbit.
  The real set sits behind them, the seats hide what they should, and what the cards never saw is carriage, not
  holes. This is the case to build: cards registered to the rig.
- **The brush works,** once the men are cut out by the frame's own depth (nearer than the set there, by the fitted
  scale) rather than the rig's mask. Astra placed them a little differently from the blockout figures, so the
  rig's mask chopped them.
- **"Good evening" fails, usefully.** In Astra's frame William is taller and nearer the lens than the blocking puts
  him. Fitted against the rig he lands at the wrong depth: the luggage rack cuts his head, and his coat breaks
  apart as the camera moves. A generated frame that departs from the blocking can't be re-projected until one of
  the two moves: re-block to the frame (move the rig's William to where Astra drew him), or generate tighter to the
  plates. Its line lift against the plate was 0.33, the weakest of round 3, which agrees.

**What this settles.**
1. **Relief cards are worth building in the renderer.** Per-pixel depth from the card's map, fitted to the rig at
   placement, drawn as a displaced grid with its own depth (occlusion against the seats for free), torn where the
   depth jumps.
2. **Depth should come with every card,** at the card's pixel size, as greyscale with near as light and no colour
   ramp.
3. **Whole generated frames need their own segmentation,** and a check of their figures against the rig before
   they're used in depth.

The method is `devtools/relief/scene.py`.

## 2c. The last four: a push, a close-up, a wide and a standing man (2026-11-30)

Depth for four more cards (William leaving, the Stranger standing, the Stranger in C4, William turned in C3), each
placed in the scene as in 2b, then moved:
- **push18:** shot 18's push in. The relief is fitted at the start of the push (3%) and carried to its end (97%),
  next to the flat card the player places there.
- **turn9:** William's turn in close-up, with the Stranger's shoulder in frame.
- **walk6:** the Stranger walking up the aisle in the wide, 5.9 m from the lens.
- **leave22:** William standing to leave, bag on his shoulder.

![Push in 18 and the leaving in 22 (top), the turn in 9 and the wide in 6 (bottom): the player now, the relief from the same camera, then 15 cm right, a 10° orbit, a 30 cm dolly in or the push's end](dialogue/research-relief-four.jpg)

Fit to the rig (median): the Stranger in C2 1.6–2.7 cm, the Stranger in C4 2.8 cm, standing 3.4 cm; William turned
4.6–4.8 cm, leaving 4.8 cm, reading 8.4 cm (the book and knees again).

- **The standing man (22) holds.** The figure is right at the base camera, 15 cm sideways, a 30 cm dolly and a 10°
  orbit, and the Stranger behind him is fine too. The only fault is a few stray points at the edge of his hair when
  the camera moves sideways. A standing card registered to the rig (eyes and feet) works as well as the seated ones.
- **The wide (6) holds, but the relief buys nothing.** At 5.9 m a face's 5–10 cm of relief is under a pixel of
  parallax, and the flat card at the right depth already gives the right occlusion against the seat backs. Beyond
  about 3 m, keep the flat card.
- **The close-up (9) holds for the dolly, and tears at the edges.** A 30 cm dolly in is convincing. At 15 cm sideways,
  the jaw's silhouette pulls out a sliver. At 10° of orbit, the cheek and collar scatter into points, and the
  Stranger's shoulder card shows its straight border. At 50 mm and this close, the tearing seen in 2 returns:
  cut the mesh where depth jumps, and feather the cards' alpha.
- **The push (18) is the finding.** Fitted at the start and carried to the end, the Stranger arrives bigger and
  higher than the flat card (his head runs out of the top of frame). The grid's faces also show as faint lines: the
  card's pixels are magnified about three times. A 2 cm error at 2.5 m becomes a visible one at under a metre.
  Depth fitted once can't carry a push to a close-up.

**What this changes in the plan for relief cards.**
1. **Place the relief as the flat card is placed, then add only its shape.** The player already scales and places
   each card by its eye marks every frame, which is why the flat card is right at the end of the push. The relief
   should inherit that placement and add only depth relative to the eyes, not an absolute depth fitted once.
2. **Use relief by distance:** relief within about 3 m (the two-shots, 22, the close-ups), flat cards beyond.
3. **Close-ups need resolution:** for the end of a push, a card made at that size, or a second card swapped in.
4. **Silhouettes:** cut the grid where depth jumps, feather the edge. Orbits stay under about 10°.

The compositing is `devtools/relief/comp.py`.

## 2d. Relief cards in the player (2026-11-30)

Built as planned in 2c: the placement is the flat card's, and only the shape is added.

- **The maps** (`devtools/relief/bake.py`): each card's depth is fitted to the rig in the test scene that fits it
  best, and stored as depth relative to the eyes. A scene only counts if it sees his face: the C4 Stranger's only
  scene (9) saw his shoulder, and that fit had put his chest 14 cm in front of his eyes. He takes an anatomical
  scale instead: chest and shoulders 10 cm behind the eyes. The fits run 1.5 cm (the Stranger in C2) to 6.7 cm
  (William reading). The depth spans 30–35 cm on William reading and turned (book and knees forward) and 5 cm on
  the Stranger standing.
- **The drawing** (`gl.ts`, `drawRelief`): the card is placed through the shot's own camera, without the ride, at
  this moment. Each grid point goes out along that camera's ray to the eyes' depth plus its own, then through the
  camera as it is now.
- **A first attempt was wrong, usefully.** It put the points on the flat card's plane through the current camera,
  then pushed them toward the lens by their depth. That added the photograph's perspective a second time: the book
  came out a fifth too big. Points have to go out along the rays of the camera the card is seen from.

![In the player, flat against relief: the two-shot orbited 10° and dollied 30 cm, the end of the push in 18, the turn in 9, the leaving in 22 and the wide in 6, each orbited](dialogue/research-relief-player.jpg)

What it does (`devtools/dialogue-relief.mjs`, against `?relief=0`):
- **From the shot's camera it's the flat card:** a mean pixel difference of 0.03–0.5 across the five tests,
  from the per-pixel occlusion.
- **The push (18) now holds.** At the end of the push the Stranger is where the flat card puts him, at the same size.
  2c's runaway came from a depth fitted once; this one is fixed to the rig's eyes every frame.
- **Moved cameras:** the orbits and dollies hold. Book and knees come forward, and a face turns a little with the
  camera. Where a head is turned well away from the lens (the Stranger in 22), the flat card visibly changes size
  as the camera moves, because its eye spacing foreshortens. The relief keeps its size, being a solid placed once
  per frame from the shot's camera.
- **The wide (6):** no difference worth the name, as 2c predicted. It costs nothing to keep.

**Still to do:** cut the grid where depth jumps sharply (not needed yet: within these small moves, the stretched
grid doesn't show); depth for the glass cards and for Astra's round 3 cards (william-heard borrows william-direct's);
and a card made at the push's final size for 18's end (the texture is magnified there).

**Held shots (follow-up).** On a static shot the relief's parallax is under a pixel, as it should be. The ride
moves the camera 2–3 mm (0.7 px for the book against William's face at 35 mm), its pans and tilts make none, and
the men sway with the carriage the camera rides in. Two ways to make the depth read, both in the player (the Depth
button):
- **The heads move on their necks:** about ±1.5° of turn and ±1° of nod, bent into the grid above the collar.
  Against still heads at the same moment, only the heads change (a mean difference of about 1 grey level over the
  frame, all of it in the faces).
- **A handheld float:** about 1 cm. It moves the whole frame (a mean difference of about 9), with the faces and
  books shifting against the carriage.

## 2e. Depth for the glass cards, a second opinion, and a correction (2026-11-30)

**Depth made here.** Depth Anything V2 (small; `onnx-community/depth-anything-v2-small`, Apache-2.0) runs on the CPU
through onnxruntime (`devtools/relief/dav2.py`), in about half a second a card. Before it was trusted, it was run on
the six cards that already had maps from Sol and Astra:
- **The seated cards agree** (William reading, William turned, the Stranger in C2): a rank correlation of 0.96–0.97
  with the maps we were given.
- **The 16:9 cards don't** (the Stranger in C4, the Stranger standing, William leaving): 0.2–0.4. On those it reads
  the bottom of the frame as near (a man's feet, a portrait's chest), the usual bias of a single-image model on a
  cutout. Those cards keep the maps we were given.

**A correction.** The Stranger's C2 relief was wrong. Every test scene had fitted it with a negative or near-zero
slope: the rig's seated Stranger hardly varies in depth, so the fit's small error (the "1.5 cm" of 2b and 2d)
measured a flat target, not his shape. His knees and hands were going backwards. The bake now keeps a fit only if:
- lighter is nearer (the slope is positive);
- the rig's depth over his pixels varies by 4 cm or more;
- the shape it implies is a body's: 0.3–1.5 m of depth per unit of the map (the good fits of the seated men give
  0.5–0.6).

Kept: William reading and turned, and William leaving. Rejected: every Stranger fit, and the fits from the wide (6).
The claims in 2b and 2d about the Stranger's fit are withdrawn. The two-shot looked right for the wrong reason: at
these distances a reversed 10 cm relief barely shows.

**Where each card's depth comes from now** (`devtools/relief/bake.json`):

| Card | Source | Relief (2nd to 98th percentile, relative to the eyes) |
|---|---|---|
| William reading (and "he heard") | Astra's map, fitted to the rig (6.7 cm) | 20 cm forward to 15 cm back |
| William turned | Astra's map, fitted to the rig (4.6 cm) | 23 cm forward to 13 cm back |
| William leaving | Sol's map, fitted to the rig (4.8 cm) | 4 cm forward to 19 cm back |
| **The Stranger in C2** | **Depth Anything V2**, 0.077 m per unit | 28 cm forward (knees) to 4 cm back |
| **William in the glass, reading** | **Depth Anything V2** | 23 cm forward (book) to 6 cm back |
| **William in the glass, turned** | **Depth Anything V2** | 24 cm forward to 5 cm back |
| The Stranger in C4 | Sol's map, anatomical scale (chest 10 cm behind the eyes) | 5 cm forward to 16 cm back |
| The Stranger standing | Sol's map, anatomical scale (shins 3 cm behind the eyes) | 0 to 8 cm back |

The model's scale, 0.077 m per unit of its disparity, is calibrated on the two kept fits it agrees with, William
reading and turned (0.072 and 0.081). "He heard" (round 3) keeps William reading's relief. Its own map matches that
one within 0.3 cm (median) and 1.7 cm round the eyes, because it's the same picture with the eyes changed, and
sharing the relief means the cut to it inside shot 8 doesn't change his shape. Astra's other round 3 images are
whole-frame stills, not cards, and are drawn flat over the projection as before.

**The glass cards are now relief too.** They're placed through the shot's own camera onto William mirrored in the
window, out along its rays, drawn through the camera as it is now. Their depth goes into the reflected room's depth
pass and their light is added only where they're frontmost, as the flat ones were. From the shot's camera the mean
pixel difference against the flat card is 0.1 (13) and 0.7 (1). From a moved camera the flat card in the glass
changes size, because at 40–52° to his face its eye spacing is foreshortened. The relief holds its size.

![The new maps (the Stranger in C2, William in the glass reading and turned: yellow near), 13 in the glass from 15 cm right, flat against relief, and the two-shot orbited with the Stranger corrected](dialogue/research-relief-more.jpg)

To redo it: fetch the model (`onnx/model.onnx` from that repository, 99 MB, not kept in git), run `dav2.py` on the
cards, then `DAV=<its out> python3 bake.py <scene folders>`.

## 3. What isn't projected (audit, 2026-11-30)

The Coverage pass, at every shot's first and last frame (`devtools/dialogue-keys.mjs`), counts the share of the
carriage that some photograph saw. People, glass and the outside are left out of the count.

**Why so little gets projected.** The renderer binds four photographs at most (`img0`–`img3`), and on the second
geometry only three are loaded:
- the bay end (E);
- Astra's C2;
- Astra's C1.

Every other shot borrows them from another angle. Round 3's frames and Sol's stills were made over our plates, with
known cameras, but none of them is projected.

| Shot | Camera | Seen | What's on screen now | What it lacks |
|---|---|---|---|---|
| 1 | C5, glass | (glass) | Sol's still (st-01) | A projected reflection exists. It needs no still once the glass has its cards |
| 2, 6, 21 | C1 | 100% | Projected from Astra's C1 (its own camera) | The two passengers are grey boxes; at C1 the men are cards made for C2's eye level (see 21) |
| 3, 14 | BOOK | (props) | Sol's stills | The book, hands and knees are rig and props, not set. Nothing to project onto: see 3 |
| 4, 9, 11, 17, 19 | C3 | 94–96% | Projected from Astra's C2, 25 cm to the side | Fine. A C3 photograph would sharpen the background |
| 5 | C7 | 70–84% | Projected, with gaps | C7 looks toward the far end, which no photograph saw. The biggest gap inside the carriage |
| 7, 15 | C2 | 100% | Projected from its own photograph | Nothing |
| 8, 10, 12, 16, 18, 20, 23, 25 | C4 | 91–95% | Projected from Astra's C2 | **r3-25 is a photograph from C4 itself at 50 mm, unused** |
| 13 | C5, glass | (glass) | Sol's still (st-13), held 7 s over three lines | The Stranger has no card in the glass: see 13 |
| 22 | C8 | 86–95% | Projected, with gaps | **r3-22-a and r3-22-b are from C8, unused** |
| 24 | NOTE | 74% | Sol's still (st-24) | The notebook and the hand are props |
| 26 | C6, platform | 34% | Sol's two stills | The platform was never photographed. Sol's stills are the only source |

**The three in cut B (platform):**

![Now: 3, 13 and 21 as cut B shows them. Unused: Astra's both-seated frame from C1, the set from C4 at 50 mm, the set from C8](dialogue/audit-projection.jpg)

- **3, the book.** Sol's still is a different train and a different shot:
  - The seats are blue vinyl with armrests, where ours are teal moquette with no armrests.
  - It looks straight down between his knees, where BOOK looks over his right shoulder.
  - It's a still held 3 s.

  Re-source it over a BOOK plate, rendered from the rig at that moment: the hands, the paperback open at
  11 × 18 cm a page, his knees and the seat cushion. Before that plate is worth generating over, the rig needs a
  better insert:
  - fingers that hold the book, not box hands;
  - the spread pages curving into the spine;
  - jacket cuffs.

  With depth (Depth Anything V2 runs here) the new frame can be drawn as a relief card, so it moves with the ride.
- **13, the glass.** A single dim still under "Sorry!? Do I know you?", "I doubt that you would" and "Um... OK?":
  nothing moves for 7 s. The player could play the reflection itself:
  - the carriage projected in the glass (it exists);
  - William's glass card, now relief, with moving heads.

  It stops for the Stranger: he has no card for the glass and shows as grey boxes, which is why the still covers
  the shot. **Needed: a Stranger card from the window side** (seated, about 50° to his face, turned to William),
  ideally two beats: "I doubt that you would" and the half-smile after it. Then drop st-13.
- **21, the announcement.** Projected from its own photograph, so the set is right. Three things are wrong:
  1. The Stranger is his C2 card, made at eye level 1.3 m away, shown from C1, high and 6 m away. He comes out too
     big, square to the lens, his coat spilling into the aisle.
  2. The two passengers at the far end are grey boxes.
  3. Nobody reacts to the announcement.

  Astra's r3-06-sit is the same camera with both men seated in those seats. Cut from it as C1 cards (its own
  depth, segmented here), it gives figures at the right angle and size for 2, 6 and 21. The passengers need a
  card each from C1, or should go.

**What to do, in order.**
1. **Bind photographs per shot, not four for the film.** Load them all and give each shot the four that see its
   camera best.
2. **Mask the people** in every photograph made with them in it, from its plate's ids and its own depth, dilated.
   Their pixels mustn't land on the seats behind them.
3. **Add r3-25 (C4), r3-22-a and r3-22-b (C8), and r3-06-lean and r3-06-sit (C1)** as photographs of the set. That
   lifts the eight C4 shots and 22 from borrowed views to their own.
4. **C1 cards from r3-06-sit** for 21 (and 2 and 6), and a decision on the passengers.
5. **From Sol and Astra:**
   - the Stranger's glass card (13);
   - a C7 photograph of the far end (5);
   - a re-sourced BOOK insert over a new plate, after the rig's hands and book are refined (3, 14).
6. **The platform (26)** stays on Sol's stills until there's platform geometry worth projecting onto.

## 3b. Projecting what we have (2026-11-30)

Steps 1–4 of the audit, done:

1. **Six photographs at a time, chosen per frame.** The shader binds six photographs (`SLOTS`; each takes two
   texture units of WebGL2's sixteen). The film may load any number. Each frame binds the six taken nearest the
   camera and pointing most nearly its way (`bindObservations`). The Sources pass's legend lists the bound ones.
2. **People cut out of the photographs** (`devtools/relief/matte.py`, `mask.py`). A photograph's alpha is 0 where it
   saw a person, and there it says nothing about the set, so another photograph fills in.
   - **The mask:** MODNet person mattes (Xenova/modnet, Apache-2.0, run here), widened a little, joined with the
     plate's blockout figures (MODNet misses a small head-down passenger; the blocking misses where Astra moved a
     man).
   - **Two first attempts failed:** a depth cut took out windows and seats, and the blocking alone left hair and a
     rucksack on the seats.
3. **Round 3 as photographs of the set** (`projections.ts`):
   - **r3-25 (C4, 50 mm):** the Stranger cut out, used as made (registering it made its lines worse).
   - **r3-22-a and r3-22-b (C8):** registered to their plate by `devtools/relief/register.py` (a similarity solved on
     the set's lines with people left out; r3-22-b's line agreement 2.27 → 2.71). Each fills where the other's people
     were.

   r3-06-lean and r3-06-sit aren't added: they're C1, which Astra's empty C1 photograph already covers exactly.
   **No photograph's view is blocked by the blockout men any more:** none of them contains one. That alone uncovers
   the set behind any card that stands off its blocking.
4. **C1 cards for the wides** (`devtools/relief/c1cards.py`, from r3-06-sit): William reading (2, 6, 21) and the
   Stranger seated beside him looking at the book (21 only).
   - **How they're cut:** each is his MODNet matte, less the seat back in front of him (from the plate's depth),
     cropped.
   - **How they're placed:** a card made through the shot's own camera is placed as made (`madeAt`): by its head,
     scaled by how big 10 cm at his head is then and now, not by eyes 3 px apart.
   - **Where:** Astra seated both men about 28 cm nearer the window and 8 cm lower than the blocking's heads. Her set
     is registered and the cards are cut at the seat backs, so they go where she drew them (a fixed offset from
     the blocking, so they still sway with it). The rig's seats are right (William at the window seat's centre,
     the Stranger at the aisle seat's): this is her drawing, not our geometry.
5. **The two passengers are out** (`WORLD.passengers`, `?passengers=1` brings them back). They were grey boxes in
   every wide. Astra's frame for 22 has one; he's cut out with the rest.

**Observations are cached.** With the men out of it, what each photograph sees changes only when the set moves (the
doors, the platform), so its depth is redrawn only then.

![21 now: the C1 cards, the passengers gone, the set behind the men seen; 2 with William's C1 card](dialogue/audit-21-after.jpg)

**Coverage now** (share of the carriage some photograph saw, first and last frame; before → after):

| Shots | Camera | Before | After |
|---|---|---|---|
| 4, 9, 11, 17, 19 | C3 | 94–96% | **100%** |
| 8, 10, 12, 16, 18, 20, 23, 25 | C4 | 91–95% | **96–98%**, the set behind the Stranger from C4 itself |
| 22 | C8 | 86–95% | **100%**, from C8 itself |
| 5 | C7 | 70–84% | 76–85% |
| 24 | NOTE | 74% | 98% (magnified moquette: the insert is the notebook, still Sol's still) |
| 26 | C6, platform | 34% | 34% |

Still open, all needing new pictures:
- **5 (C7):** a photograph of the far end.
- **13:** the Stranger's glass card.
- **3 and 14:** a re-sourced BOOK insert, after the rig's hands and book are refined.
- **26:** the platform.

## 4. Directing a take (2026-11-30)

Sol's proposal: fit one face per actor, use the generated cards as its skin, and direct a performance the
generator never made. The first test, as Sol set it: one line, one camera, three takes. "So... I've been watching
you" (8) in cut B's two-shot (C2), the voice, the framing and the book fixed, only William's response directed.

**What was built, and what wasn't.** Not a FLAME, DECA or SMPL-X fit: those need licensed model downloads and a GPU
this lab doesn't have. This is the same idea in image space, from what we already have:
- **One face:** the reading card's relief (Astra's depth map, fitted to the rig), placed every frame as before.
- **Its head on the neck:** the relief's turn and nod, the grid bending above the collar, pushed past the ambient
  drift to ±12°.
- **Two controls learned from the pair** (`devtools/relief/morph.py`): the eyes (lids and sockets) and the brows.
  - The reading card and "he heard" register, but "he heard" was regenerated, not edited: its skin detail differs
    everywhere. What actually moves is the lids (lowered over a downward look, then open with the iris to the side)
    and the brows (drawn in).
  - So neither a crossfade of the whole card nor a warp of the reading card alone will do: the iris "he heard" shows
    isn't in the reading card.
  - Each control is a morph inside its own mask: both cards warped toward each other along the optical flow between
    them (at most 16 px), and dissolved. "He heard" is first colour-matched to the reading card over the face.
  - A saccade takes about 100 ms, so a quick morph reads as the eyes moving. Held halfway, it reads as half-raised
    lids (the strip in `morph.py`'s check), not a double exposure.

The takes are keyframes (`client/dialogue/takes.ts`; `?take=1|2|3`, the Take button, key j): eyes and brows 0–1,
turn and nod in degrees, each channel eased from key to key.

![Shot 8 in cut B, William's face, from just before "watching you" to the end of the shot: the cut as it is (a cut to "he heard"), then the three takes](dialogue/research-takes.jpg)

- **Take 1, he looks at him.** The eyes go on "watching", the brows draw in, then the head turns 12° to the
  Stranger and the chin lifts 6°. It reads as him meeting the man. At 12° the near cheek starts to stretch: this is
  about the limit before the far side of his face, which no card has seen, is needed.
- **Take 2, only his eyes.** The eyes go in a saccade, the brows follow. Against "he heard", the held-out check
  Sol suggested, it lands within 1.5 grey levels in the eyes' region. That's nearly circular: at full strength the
  region *is* "he heard", warped. What the take adds is the move itself: the cut as it is now jumps to the other
  card at 0.5; here the eyes travel.
- **Take 3, he thinks better of it.**
  1. The eyes go.
  2. The chin starts to follow (5° of turn, 3° up).
  3. Then the eyes drop back first, and the head returns to the page.

  It reads as a decision, and he's still unmistakably the same man: one card's skin and one card's eyes
  throughout. The shot is 3 s, so the whole hesitation is about 1.5 s. It may want the clip held longer.

**What it can't do yet**, and what it would take:
- **Only between the two states the pair shows:** reading, and eyes to the Stranger. No eyes to the lens, no blink,
  no mouth. As Sol says, those need matched references: the same card with the lids closed, with the lips parted
  (the mouth's inside), and with the eyes to the lens. Each becomes a further control by the same morph.
- **The head:** past about 12° of turn the relief has nothing for the far side of the face. A turned card (William
  turned, C3) is the other end of a larger turn, if it's registered to the same head.
- **The body:** 22 (shoulders early or late to spare the Stranger) needs the rig's pelvis, spine and arm driving a
  coat and bag as surfaces of their own. That's the next build, and the place where a targeted extra view (the coat's
  side) earns its cost.

### 4b. A body: "Good evening" (22), two takes

The rig's trunk can now twist on the hips. The relief card is rotated about the vertical through the middle of the
hips, by none of the twist at the hips and all of it from the shoulders up, so the bag, the strap and the hand on it
go with the shoulders. The head turns on top (`gl.ts`, the relief's `trunk`; `chest` in takes.ts).

- **22a, he spares him early:** the shoulders come round 20° to the Stranger as he starts to pass, his head
  another 6° on "Good evening", then back to the aisle.
- **22b, square to the last:** facing the aisle, eyes down (a 5° nod), the shoulders turning only where he has to
  squeeze past, briefly.

![22 in C8 (stills off), from his first step to the squeeze: as it is, 22a, 22b](dialogue/research-takes22.jpg)

**The twist reads on the jacket and the bag, and fails on the face.** William's leaving card already sees him at
65°, close to profile, and its relief over the face is shallow. Turning him further toward the Stranger squashes his
face to a sliver: the card has never seen that side of him. (At first, at 25° plus 10°, it was worse; 20° plus 6° is
the least that still reads as a turn.) This is the case Sol named: a larger turn reveals the side of him, which is
where a targeted extra view earns its cost. The face brief's addendum asks for it: the leaving card turned 20° and
10° to the Stranger, edited above the hips only. With it, the turn is a morph between two registered cards, as the
eyes are, and the twist carries only the in-between.

## 3c. Round 4 in (2026-11-30)

Astra's answers to the round 4 brief:
- **The empty carriage from C7 (5) and the empty platform from C6 (26)** are set photographs now (`c7-astra`,
  `c6-astra`), used as made. Registering them made their lines worse: Astra's own overlays show them on the plate.
  Coverage: **5 from 76–85% to 100%, 26 from 34% to 100%.**
- **The book (3, 14):** `r4-03` and `r4-14`, over the rig's new book plate, replace Sol's stills:
  - real hands, the teal moquette, our grey table;
  - "Chapter One" on the first page;
  - in 14, a finger back at the top of it.
- **The Stranger in the glass (13):** `stranger-window`, seen 31° from his face on his window side, with relief
  (Depth Anything V2, the calibrated scale).
  - **The two beats were edited in place:** the cards differ only around the mouth (3,388 pixels changed, alpha
    identical), as the face brief asks. So they're one card with a mouth control between them (`morph.py --mouth`):
    lips parted ("I doubt that you would") to the closed public half-smile.
  - **The control speaks:** where no take directs it, the mouth opens and closes at a syllable's pace through his
    lines and rests closed outside them (`speaks` in actors.ts). Crude lip motion, but it moves.
  - **13 drops Sol's still** and plays live: the reflected carriage, William's glass card and the Stranger's, both
    in relief, the heads drifting.

Still open:
- **26:** the platform is projected now, but William on it has no card (he's seen from behind, walking away), so
  Sol's stills stay over it for now. Needed: William from behind, standing, bag on his shoulder, from C6.
- **5:** the Stranger rising out of his seat has no card between seated and standing (blockout for a moment at the
  end of the shot).
- **24:** the notebook insert is still Sol's still.

### 4c. The face references in: controls (2026-11-30)

Astra's answers to the face brief, all edited in place: **every reference has 0 changed pixels outside its mask and
an untouched alpha** (Astra's `verification.json`). So each is a clean control.

| Card | Controls |
|---|---|
| William reading | blink (W1), lens (W4), sorry (W2: lips parted), ex (W3: open), plus heard and heardbrows (the round 3 pair) |
| The Stranger close (C4) | blink, mm, ah, oo, ee (S1–S5), smile (S6: the public face) |
| The Stranger, two-shot (C2) | blink, mm, ah, oo, ee |
| William leaving | turned (W5: shoulders and head toward the Stranger, for 22) |
| The Stranger in the glass | closed (his two round 4 beats as one control) |

**How it works:**
- **Maps** (`devtools/relief/controls.py`): each reference gets a control map, the optical flow from the card to it
  (DIS, up to 41 px for "oo", whose lips push forward) and its region, the brief's mask where something changed,
  feathered.
- **The shader's slots** (`gl.ts`): three controls at once, each warping card and reference toward each other inside
  its region and dissolving.
- **The driver** (`client/dialogue/face.ts`) decides the weights each frame:
  - **Blinks:** each man every 3.6–4.3 s, a little irregular, 0.18 s.
  - **Lines:** a mouth shape per syllable from the line's own words: a vowel opens to "ah", "oo" or "ee", an m, b or
    p closes the lips first, punctuation rests. Spoken at about 15 characters a second from the cue's start. The
    glass card, whose own mouth is open, holds "closed" and lets go of it on each syllable. William reading speaks
    through "ex" and "sorry".
  - **Tracks** (`takes.ts`, `TRACKS`): the Stranger's public smile in 23 and, in 25, going: the draft's ending, now
    a performance across the shot, not a cut to a still.
  - **The takes:** shot 8's eyes and brows, and in 22a the turn carried by W5. The trunk's twist is now only what's
    beyond W5's 20°, so his face comes round toward the lens instead of squashing.

![The Stranger in 20 (C4), through "More like an accountant": a frame every 0.2 s](dialogue/research-lips.jpg)

![William's blink (7), the smile going (25), the Stranger's mouth in the glass (13), 22a with W5, take 2](dialogue/research-faces.jpg)

**Limits:**
- The lip motion comes from text, not the voice: it has the right shapes in roughly the right order, but its timing
  is the cue's, not the take's. Next, the voices' own envelopes could time the openings.
- The mouth shapes blend from the card's closed mouth to one shape at a time, so "ah" to "oo" passes through closed
  rather than morphing directly. At a syllable's pace it reads as speech.
- William's "lens" control isn't used yet. It's ready for a take where he looks up past the book.

## 3d. Round 5 in: the last two people (2026-11-30)

- **William on the platform (26):** `william-platform`, from behind, at −110° (118° to 103° through the shot), bag
  on his right shoulder, his head turning to frame left.
  - **Placed by the back of his head and his ankles,** Astra's two marks, the way the brief asked. The back of the
    head is ~19 cm behind the eyes: anchored on the rig's eyes it would have stood ~80 px off at 3.4 m. The anchor is
    the rig's head centre, back from the eyes by as far again (`headBack`).
  - **A fix along the way:** the platform William has a figure but no pose in the blocking (he's off the train), so
    the card chooser had skipped him. He's standing, and is now treated so.
  - **26 drops Sol's stills** and plays live: Astra's projected platform, William on it, the carriage window in front,
    the train pulling away from him. His jacket reads a little browner than the other cards' navy.
- **The Stranger getting up (5):** `stranger-rising`, the new rising posture (between seated and standing): weight
  forward, hands on his knees, eyes past the lens. He rises out of the top of the frame on his own card; the blockout
  moment at the end of 5 is gone.

Both have relief (Depth Anything V2, the calibrated scale).

![26 through the shot, William on the platform; 5 as he rises](dialogue/research-round5.jpg)

**Every person in the film is now a card.** What's still a still: 1 (William in the glass, Sol's) and 24 (the
notebook insert).

### 3e. The station moves (21 and 26)

Cut B's 21, the announcement, broke at its end as the train came into Waverley: tan slabs and dark streaks slid
across the windows. The platform photograph (C6, round 4) was projected as if fixed in the world, but the platform
moves past the train (into the station in 21, away from it in 26), so its pillars and wall landed on the wrong
boxes. 26 only looked right at the one moment the photograph was taken.

The photograph now **rides with the platform** (`rides` in projections.ts):
- **Its camera moves** along the train by however far the platform has moved since it was taken.
- **It paints only the outside** (the station's boxes, marked to the shader), and there it wins.
- **Its view is worked out with the carriage moved with it**, as the carriage stood when it was taken, so the walls
  and window posts hide what they hid then. The moved camera alone sat behind walls that hid the whole platform.
- **It goes in twice:** riding for the station, fixed (`c6-astra`) for the carriage's own window frame, which only it
  sees.

![26 as the train pulls away (the lamps slide past, William recedes) and 21's end, the station arriving in the windows](dialogue/research-platform-rides.jpg)

**Still in 21:** nobody reacts to the announcement. William's C1 card is Astra's reading frame, and at 5 m the
relief's head turn barely reads. It needs a matched edit of Astra's both-seated frame (r3-06-sit), in place: William
looking up at "Next stop, Edinburgh Waverley", then closing the book.

### 3f. William up the aisle (22)

Late in 22 (both cuts), William went back to a blockout. From u 0.7 he walks up the aisle toward C8, facing it (0°
to −19°), and his only standing card in 22 is the leaving card at 65°: nothing was within its 40°. For a moment as he
stands (0.25–0.38, 21°), the same.
- **A wider fallback:** a man on his feet with no card within 40° takes the nearest within 110°. A little off his
  angle reads as a man; a grey box in frame doesn't. At the very end he passes the lens at frame left.
- **Cut B's 22 now cuts at 0.7,** as he clears the Stranger and before he turns up the aisle, into 23, the Stranger
  alone. Astra's "Good evening" frame is re-timed to the shorter clip.
- **For cut A's full shot,** a card of William walking toward the lens, bag on his shoulder, belongs in the next
  brief, with 21's reaction to the announcement.

## 5. Cut C, and B straight to the platform (2026-11-30)

Sol's proposal: keep the platform as the last image, but lose the Stranger's ending (the entry, the smile going).
Even an unreadable entry tells us the encounter was an event in somebody's scheme, and a private reaction gives the
Stranger the last word. Leave him on "Good evening", and go with William.

**B · Exit** (`?cut=b&end=exit`): cut B through the announcement and "Good evening", then from William clearing the
Stranger (22, cut at 0.7) straight to the platform (26) and black. No 23–25. B and C now share the same dramatic
decision. The difference left to judge is what the cut does to our relationship with William: in B we find him
outside; in C we go with him as far as the train allows.

**Cut C** (`?cut=c`): one continuous camera (`cutC` in cut.ts; `path`, eased keys in source seconds, the ride's
shake on top).
- **Placement:** at the aisle end of the empty facing bench, seated eye height, 35 mm. It's where C2, C3 and C4
  stand, so most of the scene runs through angles the cards were made for.
- **The opening:** it begins on William reading. The Stranger gets up and comes down the aisle out of frame, and
  sits before we've had a good look at him, so "I've been watching you" lands on a quiet opening we've just sat
  through. It eases back to an untidy two-shot as he sits and holds there through "watching you".
- **The middle:** when William breaks to his book after "Do I know you?", it moves toward the window end (shoulder,
  page, glass). It stays on his side of the two-shot through the ledger and "accountant".
- **The exit:**
  1. On "Good evening" it slides back to the aisle end. His jacket fills the frame as he squeezes past the knees,
     and it catches his shoulder as he clears the seat.
  2. It turns with him (the Stranger falls out of frame) and travels a little way up the aisle behind him.
  3. It comes level with the front bay's window, finds him on the platform with his bag, and rests.
  4. The train makes the last move. Black at 141.8 s, while he's plainly there, the train carrying on into it.

![Cut C: William reading, the Stranger arriving, the two-shot, the window end, the squeeze, the aisle (dark: see below), the platform from the window](dialogue/research-cut-c.jpg)

**What C exposed, and what was fixed for it:**
- **Cards for a travelling camera.** Cards were chosen by the source shot's camera:
  - in 13's span the chooser looked for glass cards;
  - in 21's span it took the C1 cards, made for 5 m, in close.

  A travelling camera now sees the men directly and prefers no named camera's cards (`CardView`).
- **Angles round a man wrap:** 170° and −110° are 80° apart, not 280°. William from behind, walking away, had shown
  as a blockout.
- **Getting up or down** takes the nearest card within 110°, as standing does (the Stranger lowering himself in,
  side-on, on his frontal rising card).
- **Not fixed: the walk up the aisle is dark** for about three seconds. Every photograph of the carriage looks
  backward (C1 stands at the front looking back), so nothing has seen the backs of the forward seats, the end
  partition or the vestibule door. Round 6's first request is that photograph, empty, looking forward.

**Not yet tried:** Sol's test. Block C's first exchange, from William alone through "Excuse me!?", show it beside B's
version to someone who doesn't know the script, and ask only when they realised the Stranger had been watching.

### 5b. Round 6 in

- **The carriage looking forward** (`fwd-astra`, 24 mm, used as made: its lines sit on the plate). Cut C's walk up
  the aisle now shows: the backs of the seats, the end partition, the vestibule door. With the view covered, the
  camera follows William up the aisle as Sol wrote it (it had been aimed at the platform-side windows to dodge the
  dark), loses him through the door, then turns to the window and finds him on the platform.
- **William walking toward the lens** (`william-to-lens`, 0°, C8): the end of cut A's 22 is on his own card now,
  not the 65° fallback.
- **21, the announcement:** Astra's two edits of her both-seated frame, 0 pixels changed outside William's mask.
  - **The look-up** is a control on his C1 card, driven by 21's track: he looks up at "Next stop, Edinburgh
    Waverley" and the Stranger doesn't. The C1 cards needed relief for it (controls run on relief cards), so both
    have it now.
  - **The book closing** happens below the seat back in front of him, where the C1 card is cut, so at C1 it doesn't
    show. Held back.

![Cut C's walk up the aisle (forward view), 21's look-up (before, after), the end of cut A's 22 on the to-lens card](dialogue/research-round6.jpg)

### 5c. Cards scaled by distance, not eye spacing

In cut C the Stranger came out as a small floating figure as he lowered himself in, and too big once seated beside
William. Cards registered by their eyes were scaled by the eyes' spacing on screen. That shrinks as a man turns
side-on (lowering himself in sideways), and grows when the camera sees him more squarely than his card was made
(cut C's camera, nearer the Stranger's line than C2's). Now they're scaled by how big a metre at his eyes is on
screen, against how big it is on the card: the card's eye spacing over the rig's, foreshortened by the angle the
card was made at (`placeCard`; `?scale=eyes` for the old way). Placement is still on the eyes. Side effects, both
right:
- the Stranger in shot 7 comes down to William's size;
- in the glass (13) William is now larger than the Stranger, being nearer the camera there (1.5 m against 1.9 m).

## 6. The second review: fixes, and a variant

Its concrete findings, checked against the code (two had already gone in the player rework: the double `v`, and the
plan inset on by default):
- **Cut B · Direct to platform still played 23 and 24**, the Stranger alone and his entry. It now goes 22 (cut as
  he clears him) → 26 → black, as section 5 said it did.
- **One photograph that failed to load stopped them all.** Each now loads on its own; a failed one is left out.
- **`takeAt` held the first key's value at a key's exact time.** Rewritten as the tracks are.
- **The face's three slots could drop the mouth.** They're now filled mouth first, then eyes, then brows or body.
- **A shot 8 take** opens cut B unless the cut is B or C; before, it only did so from cut A.
- **Comparing cuts:** with Production open, choosing another cut lands on the same moment of the scene in it, where it
  has one. For a viewer it still plays from the start.

**Cut C · The camera stays** (`?cut=c&end=stay`): the review's alternative. The same unbroken take, but the camera
never leaves its seat. William squeezes out of frame, and it holds on the Stranger beside the empty place, going to
black before he reaches for his notebook. It's the purest test of sustained performance, with no moving-camera
reconstruction at the end.

### 6b. Screenings, and lips timed by the voice

**Screenings** (`client/dialogue/screening.ts`): a reproducible showing.
- **What one fixes:** everything that decides what's seen and heard, as page parameters:
  - the cut and its ending;
  - the cast (or no voices);
  - a directed take, the heads' drift (0 for stillness), the handheld float, the relief;
  - the sheet as written or revised, and captions.
- **Which assets:** it also carries the assets' digest, `static/dialogue/manifest.json`, a short hash of every file
  the player draws or plays (`devtools/dialogue-manifest.py`; rerun before deploying new pictures or voices). A
  screening whose digest no longer matches says so in Production: "the assets have changed since".
- **Using one:**
  - `?screening=<id>` plays a named one. Two are defined: cut C for review, and cut B's Stranger ending with still
    heads.
  - Production → Copy screening link makes a link of the film as it's set now.
  - A link's own parameters win over its screening's.
- **What fixes the frames:** the title holds until every picture is in, so the first frame doesn't depend on load
  order.

**Lips from the recordings** (`devtools/voice/envelopes.py` → `vo-env.json`, 42 takes, 42 KB):
- **What's stored:** each take's loudness every 10 ms, and its syllables. The onsets are the envelope's rises; the
  shapes come from the line's text in order, spread over the onsets.
- **How it plays:** while a take of this cast is under way, the mouth opens with the voice's own loudness (closed in
  its pauses and breaths) and changes shape at its syllables. An m, b or p closes the lips for the first 70 ms of
  its syllable. Change the cast and the lips change with it. A muted film still moves its lips.
- **Fallback:** the text's own timing only for a line no take of this cast covers.
- **Cost:** computed offline, so it works before anyone taps (audio can't be decoded until then) and in headless
  checks.

In 20, "More like an accountant" now has a closed mouth before the voice starts, opens on "More", closes between
words, and opens wide on "-count-". Before, it opened and closed at a steady four times a second from the cue.

### 6c. Picture, event and life: three clocks in the edit

The edit had one mapping, cut time to source time, stretched to a clip's length. Holding a clip therefore slowed
everything in it: the blocking, the blinks, the captions and the voices' cue times, while the recordings themselves
played at full speed. Now (`clipTime` in cut.ts, `src` in main.ts) there are three clocks:
- **The event:** what happens and what's heard (the lines, the captions, the voices, the blocking, the train's
  progress). A held clip (`secs` longer than its span) **pauses** it at `hold`, a point of its span, by default the
  end. The pause is moved off any spoken line it would fall in, so a voice is never left talking over a frozen
  event. `stretch` keeps the old slow motion where it's wanted.
- **The picture:** by default the event's own time, but a clip can take its picture from another moment
  (`picture`, seconds off): a cutaway or a reaction stolen from elsewhere, while the sound stays on the event. The
  lips then don't follow the voice, since that face isn't the one speaking at that moment. Because every camera
  watches one continuous event, J- and L-cuts need nothing more: across a cut between cameras the sound simply carries
  on.
- **Life:** the cut's own clock. Blinks, the heads' drift, the ride's shake and the rail joints' clatter run on it, so
  a held face still blinks and the carriage still rocks while nothing happens.

Production's shot line says "held" or "cutaway" where either applies. Comparing cuts at the same moment, and jumping
to a shot in a cut, map through the event clock.

**In cut B:**
- The holds (the glass 1, the watching wide 2, back to the page 14, the Stranger's face 25) were slow motion; they're
  now pauses.
- "More like an accountant" (20) is held a beat after the line, as Sol asked, to see it land on William.

**Not yet:** an expression that develops during a hold (a smile that grows, a look that hardens) would need tracks
on life's clock rather than the event's. The takes and tracks still pause with the event.

## 7. The persistent actor, experiment 0: do William's cards agree? (2026-12-01)

Astra's proposal: build each man as one canonical, articulated surface with the cards as photographic observations
of it, not blend independently placed cards. Its principal risk is whether generated pictures of one man are
consistent enough to register onto one face. This is the measurement, before any renderer code.

**Tool:** MediaPipe's face landmarker (Apache 2.0, offline in `devtools/actor/`) fits the same 478 points (face, lids,
lips, irises) to any face, so the same index is the same place on the face in every picture. It found faces on every
card but the two at 65° and more (leaving, leaving-turned).

**Geometry** (`consistency.py`): each card's points aligned to William reading on the face's rigid parts, the rest
measured in cm (by the pupils, 6.4 cm).

| Compared with William reading | Rigid parts (nose, forehead, eye corners, cheekbones) |
|---|---|
| His own in-place edits (blink, "Sorry?"): the landmarker's noise | 0.03–0.07 cm |
| "He heard", to-lens (similar angle) | 0.05–0.18 cm |
| His turned cards, 31–48° | 0.26–0.70 cm |
| **The Stranger**, similar angles | 0.13–0.44 cm |

The geometry can't tell William from the Stranger. Across every pair (`consistency-pairs.json`) the disagreement
follows the angle between two pictures (about 0.07 cm plus 0.009 cm a degree), not who's in them: the landmarker's
own face prior dominates. What it does show is that it registers any of these cards onto the anchor's face to a few
millimetres. **It's a correspondence engine, not an identity test.**

**Pixels** (`warp.py`): each card's face carried onto the anchor's through the shared mesh, triangle by triangle, then
compared on fine structure (skin lines, creases, nostrils; high-pass, so tone and light don't count).

![Each card's face warped onto William reading's (score: fine-structure correlation with it)](dialogue/research-actor-warp.jpg)

| Warped onto William reading | Fine-structure correlation |
|---|---|
| "Ex-" (edited in place: same pixels but the mouth) | 0.59 |
| "He heard" (regenerated from it) | 0.46 |
| To-lens (another generation, half the resolution) | 0.35 |
| **The Stranger's four cards** | 0.27–0.32 |
| His turned cards (foreshortened, resampled) | 0.10–0.22 |

**What this says:**
1. **One face's geometry, yes.** By eye the warped William cards are one man: the hairline, the nose, the brows, the
   stubble line land together. The Stranger's warped onto him plainly isn't. The cards register onto one surface to
   within millimetres.
2. **One face's skin, no.** Beyond an in-place edit, the fine detail doesn't carry between generations: a second
   generation of William matches the anchor's pores and creases no better than a different man does. Blending two
   William cards over the same region would double the fine detail, so the complexion would swim as the camera
   moves. This confirms Astra's policy and makes it a rule: one authoritative identity texture (William reading);
   other observations only where it never saw (the far cheek, the ear, under the jaw), and there only as colour and
   shading blended in, never their detail laid over its.
3. **The edit-in-place references are the only true correspondence:** the "Ex-" edit shares the anchor's skin
   exactly. Every expression should keep coming this way.
4. **No new identity views are needed yet.** The shot 8 work (head turns to about ±15°, gaze, lids, mouth) is within
   what the anchor and its relief already see. Views at 60–90° are needed only once a take turns him further at
   close range, and the 65°+ cards we have are too small and turned for the landmarker to fit. That's when to
   commission Astra's Pass A, at the angles a take actually needs.

**Next (experiment A):** William's canonical head from the anchor: the landmarker's face mesh fitted to his card and
relief, a shell for skull, ears and hair, the anchor as the one identity texture, an opt-in renderer path
(`?actor=1`) beside the cards, and camera and head sweeps with a source/confidence view. Then separate eyes and
world-space gaze, then a fourth take with no new pictures.

### 7b. Experiment 0a: the landmarker's own error (Astra's control)

Astra asked for the estimator's error on one unchanging face before reading anything into the cards' disagreements.
William's reading card was rendered as its relief surface (the face that actually moves in the player) at known
rotations, the landmarker run on each render, and the residuals reported in four categories:
- **structural:** the alignment's own expression-invariant landmarks;
- **expression:** lids, brows, mouth;
- **silhouette:** the face's outline;
- **photographic identity:** section 7's warp test.

(`devtools/actor/calibrate.py`, `calibrate.json`.)

![The same face rendered turned 0–50° (top) and pitched 0–30° (bottom), for the estimator's baseline](dialogue/research-actor-calibrate.jpg)

**The estimator's baseline** (cm, one unchanging face):

| Rotation | Structural | Expression | Silhouette |
|---|---|---|---|
| Yaw 10° | 0.11 | 0.13 | 0.21 |
| Yaw 20° | 0.24 | 0.27 | 0.35 |
| Yaw 30° | 0.31 | 0.30 | 0.52 |
| Yaw 40° (recovered as 35°) | 0.52 | 0.50 | 0.87 |
| Pitch 10° | 0.13 | 0.17 | 0.30 |
| Pitch 20° | 0.28 | 0.26 | 0.60 |
| Resolution halved (pupils 99 → 45 px) | 0.05 | 0.04 | 0.08 |

**The cards against it** (each card's angle to the reading card in brackets):

| Card | Structural, measured (baseline) | Silhouette, measured (baseline) |
|---|---|---|
| Turned C3 (31°) | 0.33 (0.34) | 0.61 (0.57) |
| Window (35°) | 0.44 (0.42) | 0.63 (0.70) |
| Turned window (48°) | 0.50 (0.52) | 1.08 (0.87) |
| To-lens (level head, ~10° pitch) | 0.13 (0.13) | 0.33 (0.30) |
| The Stranger (level head, 10–20° pitch) | 0.18–0.28 (0.13–0.28) | 0.42–0.60 (0.30–0.60) |

**What it settles:**
1. **The landmarker's 3D disagreement is its own, not the cards'.** Every William card sits on the estimator's
   baseline for its pose. So does the Stranger once the head's pitch is counted. Section 7's first reading that it
   could tell them apart was a pitch confound (William reads with his head bowed; the Stranger, and William walking,
   hold theirs level). As Astra said: semantic correspondence, not metric.
2. **So there's no geometric evidence that William's generated cards are inconsistent.** Even the turned cards
   (3–5 mm) are indistinguishable from one face seen at those angles. The one excess is the turned window card's
   outline at 48° (1.08 against 0.87): its ear and hair. That's local, and it's the region a shell needs anyway.
3. **Registration can't stop at the landmarks.** At 30–40° they carry 3–5 mm of the estimator's own error, which is
   doubled features at a close-up. Landmarks give the coarse fit; the photographic alignment refines it (Astra's
   stage 3, non-rigid correspondence: the optical flow the face controls already use).
4. **Identity is judged by eye and by the photometric test, which stand as section 7 had them:** the skin doesn't
   carry between generations, so one card is the identity texture and the others contribute only where it can't see.

Section 7's conclusion holds: no new identity views yet; experiment A next. The 478-point mesh is a scaffold, with the
relief refining it, and its refinement rests on photographs, not on the landmarker's depth.

### 7c. Experiment A: William's canonical head

Astra's direction: a complete, anatomically plausible head volume with the face fitted onto it, not a displaced
photograph; the relief only as filtered local detail; the hair as its own shell; unobserved surfaces shown as such,
never stretched texture; clay, wireframe, photographic and confidence passes; head and camera independent. Built
(`devtools/actor/head.py` → `static/dialogue/actor/william/head-v.bin` and `head-i.bin`, 26k vertices, 38k triangles, quantised to 610 KB with no visible change; drawn by
`gl.ts` `drawActor`; the lab view `?actor=lab`; sweeps `devtools/actor/evaluate.mjs`; numbers `measure.py`).

**The head**, in its own frame (origin between the pupils, +x his left, +y up, +z out of his face, metres), built from
the landmarks. The card's camera is recorded as an observation of it (19° above, 2° to the side: he reads with his
head bowed), never used to place it.
- **Cranium:** an ellipsoid sized by his face. Breadth 15.8 cm from the temples, length 19.5 cm back from the brow,
  from 11.5 cm above the eyes to just under the chin (11.7 cm below them). The jaw narrows toward the chin, and the
  back comes forward to the neck under the occiput.
- **Face:** the landmarker's surface (its prior a plausible human face; nose 2.3 cm proud of the brow, temples 7.7 cm
  behind), its facets eased. The cranium is first pulled to meet the face's outline, then the face feathered into it,
  so it sits on the head rather than being stuck on.
- **Relief:** only what survives: the card's depth less the mesh's own, its slow part removed, then a 6 mm average,
  at most ±2 mm, on the face's skin where the card saw squarely. At this mesh's 5 mm spacing anything finer was the
  monocular depth's noise.
- **Hair:** a shell over the cranium above the hairline, 1.4 cm at the crown, nothing at its edges.
- **Ears and neck:** flattened ellipsoids seated on the surface at the tragus; the neck a tilted cylinder rising
  inside the volume.
- **What the card saw** (`conf`): facing its camera, not hidden from it (depth-tested in its view), inside its cutout.
  21% of the vertices; everything else draws clay.

![Clay through a full turn and from behind; photographic; the confidence pass (green seen, magenta unobserved) and the wireframe; the independence test (the camera 30° about the neck against the head turned −30° on it); from below](dialogue/research-actor-head.jpg)

**Against Astra's acceptance criteria:**

| Criterion | Result |
|---|---|
| A complete, anatomically plausible head volume | Yes: cranium, face, jaw, neck, ears, hair shell. The ears are placeholders; the clay jawline is ragged where the face's outline meets the jaw |
| Plausible clay through ±60° | Yes, from behind and below too. The face's clay reads as a face, a little lumpy |
| Independent head and camera rotation | Yes. The camera orbiting the neck's pivot by +30° against the head turned −30° on it: silhouettes overlap 0.999, pixels differ by 3.3 grey levels (the lighting on the clay, which is the world's) |
| No significant regression at the reference view | Small. Through the card's own camera the landmarks agree with the card to 0.14 cm (outline 0.66: the clay temples) and the fine structure correlates 0.52, against 0.59 for an in-place edit of the card itself. The flat relief card is still exact there, as it's the card |
| Stable landmarks during camera movement | Better than the relief. The landmarker on the head's own renders at ±20° and ±40°: 0.18–0.23 and 0.29–0.37 cm structural, against 0.24 and 0.52 on the relief renders of 7b |
| Explicitly marked unobserved surfaces | Yes: the confidence pass, the wireframe's colours, and `u` tints them in the photographic pass |
| Hair and facial skin separate | Yes, a shell. Only its front is textured: the card never saw the back |
| No dependence on the current camera for placement | Yes: `headModel` takes the actor's state only (where his eyes are, how his head is turned) |

**What the photographic pass shows:** convincing to about ±30°. Beyond that the far side goes to clay rather than
stretching, and his own side of the face still reads as William at 60°. As Astra said, the gaps now say which
pictures are needed: the side of the head and the ear from about 60–90°, and the back of the hair. Those are what
to commission over this head's own plates, when a take needs them.

**Not yet:** the head isn't in the film. It stands alone in the lab view, with no eyes of its own, and the face
controls haven't moved onto it. Next, per the plan: separate eyes and world-space gaze, the controls carried onto the
canonical face, then the fourth take in shot 8 with no new pictures.

### 7d. Experiment A′: an anatomical prior (MakeHuman, fitted)

Astra's critique of 7c, and it was right: the clay showed a face fitted onto a generic skull, shallow orbits,
placeholder ears and a cylinder for a neck. The photographic layer was carrying the anatomy. The suggestion was to
start from an established head rather than primitives. **MakeHuman's base mesh** (hm08, makehumancommunity/makehuman,
"explicitly released as CC0 in September 2020") is a whole human built for animation: one continuous head, face,
ears and neck, with the eyeballs, teeth and tongue as their own parts, and jaw and eye joints. FLAME and the Basel
Face Model aren't permissively licensed.

**Correspondence** (`devtools/actor/template.py`): the face landmarker finds a face on a plain clay render of the
template, so all 478 landmarks get a template vertex (within 3 px). The template and every card share one anatomical
vocabulary.

**The fit** (`devtools/actor/fit.py`), using only what Astra called reliable, the landmarks' 2D positions in the
photograph:
1. **The card's camera, solved against the template's anatomy:** weak perspective, from the rigid landmarks' 2D
   positions. Not from the landmarker's 3D: that's too flat, and it under-reads how far he bows (it said the camera was
   19° above his face line; against real anatomy the bow, a pose, and a short forehead, an identity, are confusable).
2. **Jointly with the bow:** for each candidate bow, the camera, the identity and the cranium are fitted, then the
   landmarks' reprojection and the head's outline in the card are scored together. The landmarks are best 8–16°
   beyond the landmarker's estimate, and the outline agrees.
3. **Identity in the image plane only:** each landmark's 2D residual carried into the head frame along the camera's
   own axes (never its depth: depth stays anatomical), a regularised thin-plate spline, anchored over the whole head
   beyond the face. An early version without those anchors let the spline's affine part flatten the whole head to
   11.5 cm front to back.
4. **The cranium and hair against his outline** in the card (Astra's silhouette term). First fitted unconstrained,
   it grew the skull to fill his hair: a crown 14.7 cm above the pupils. Bounded by anatomy (crown at most 1.1 times
   the pupils-to-chin distance), the hair takes the rest: 2 cm at the crown.
5. **Size from William's pupils** (6.4 cm, the rig's own value), not the template's: the landmarker places a clay
   template's irises poorly.
6. **The eyeballs move rigidly with their sockets.** The teeth and tongue are kept back until a take opens the mouth:
   fitted rigidly they poked through lips the spline had moved. The template's long-hair helper (a cage over the whole
   face) is replaced by a shell over its own scalp. One subdivision (39k triangles), and a per-pixel interpolated depth
   test for what the card saw.

The result: head breadth 20.2 cm across the ears, 23.1 cm front to back with the nose, the crown 12.7 cm above the
pupils (the chin is 11.7 below them). The landmarks reproject into the card within 0.1 mm median, 0.6 mm at the 95th
percentile; the rigid ones within 4.3 mm, the cost of a real face's depth against the landmarker's flatter one.

![MakeHuman fitted to William: clay through a full turn and from behind, photographic, the wireframe; from below and above; the head turned ±30°; from above; through the card's own camera](dialogue/research-actor-head2.jpg)

**Measured, as in 7c** (`measures.json`):
- **Reference view:** landmarks within 0.12 cm of the card (outline 0.72), fine structure 0.53.
- **Independence:** camera ±30° about the neck against the head ∓30° on it: silhouettes overlap 0.999–1.0, pixels
  differ by 0.8–1.7 grey levels.
- **Landmarks under camera movement:** 0.18–0.22 cm at ±20°, 0.29–0.34 at ±40°.

**Coverage, Astra's four measures** (`coverage.py`, `coverage.json`; the neck below the collar left out, as it's
the body card's):

| Measure | Coverage |
|---|---|
| Total surface | 32% |
| Film-weighted (each view by how long the film shows him so) | **78%** |
| A take's range before the two-shot's camera (head ±30°, nod ±20°) | 67–91% |
| The two-shot, reading / turned | 90% / 81% |
| The wide (C1) | 91% |
| The C3 single, turned | 62% |
| The glass (C5) | 65–71% |
| Leaving (C8) | 57% |
| His right side at 60° / his left at 60° / from below / from behind | 57% / 59% / 75% / 11% |

The film needs his right side most: the C3 single, the glass and his leaving are all on it. The back of his head
hardly matters to this film.

**The plates for round 7** (`devtools/actor/plates.mjs`), generated over the fitted head, as Astra asked, now the
anatomy is credible: clay, depth, normals, confidence and today's photographic head, for his right side at 60°,
below (the jaw and throat), his left at 60°, and behind, in that order.

![The four plates: clay, depth, normals, confidence (green we have, magenta asked for) and the head today](dialogue/research-actor-plates.jpg)

**Against the criteria, honestly:**
- **Persistent volume, independence, camera-free placement, marked unobserved surfaces:** established.
- **Anatomical plausibility in clay:** now credible as a human head (orbits and lids, nose, lips, jaw, throat, ears,
  neck into the shoulders). Not yet William's own ears or the exact shape of his skull behind the hair.
- **Reference fidelity:** small regression, as before.
- **Hair:** a shell, textured at the front only.

**Next:** the round 7 pictures registered back onto this head; then the eyes, a globe-and-lid mechanism on the
template's own eyeballs and lids, first raising his gaze from the book without moving his head.

### 7e. Round 7 in: William completed

Astra's four observations, made over the fitted head's plates: his right side at 60°, below, his left side at 60°,
and behind. All the same man in the same moment: the head bowed, the lids lowered, the same hair, stubble and collar.
Registered onto the head and blended in where the card never saw (`devtools/actor/register.py`, `register.json`).

**Registration:**
- **Cameras:** each view starts from its plate's camera. Where the face landmarker finds his face, a perspective pose
  is solved from its 2D landmarks against the head's own; then a small 2D similarity on the outline.
- **The outlines held:** after a nudge of 5–13 mm and up to 8% in scale, each view overlaps the head's projected
  outline at 0.82–0.89. Before it, 0.73–0.86. The residual is mostly the hair, which stands off differently from the
  shell. Below (12.8 mm) and his left side (12.1 mm, 8%) drifted most.
- **A finding:** at 60° and from below, the face landmarks are useless for placing the head. The poses they gave
  pulled 34–47° from the plate with 16–18 px of error: the landmarker extrapolating the far side of a face it sees
  obliquely. Those poses were rejected (more than 15° or 10 cm off), so every view rests on its plate and its outline.
  The plates did their job: the pictures were made to them.

**Colour:** each view matched to the card where both saw, per channel, gain and offset; the view from behind matched
to the matched sides where they overlap.

**Blend,** Astra's rule: the card is the identity texture. A view contributes only where the card's confidence fails,
weighted by its own confidence (squared, so the most squarely seen view leads). The rest stays clay. The shader
blends the card and four views by those weights (`gl.ts`, `drawActor`; `o` toggles the views in the lab).

![The card alone, then with round 7, through a full turn; the sources (green the card, blue round 7, magenta neither); from below and above; close at ±60°, 135° and −120°](dialogue/research-actor-round7.jpg)

**Coverage** (`coverage.py`), with the four views in:

| Measure | The card alone | With round 7 |
|---|---|---|
| Total surface | 32% | **72%** |
| Film-weighted | 78% | **99%** |
| A take's range before the two-shot (head ±30°, nod ±20°) | 67–91% | **98% at worst** |
| C3 single turned / glass / leaving | 62% / 65–71% / 57% | **97% / 99% / 98%** |
| His right / left side at 60°, below, behind | 57 / 59 / 75 / 11% | **97 / 97 / 99 / 93%** |

**What's left:**
- **The hollow behind each ear:** no view saw it. The 60° views see it edge-on, and from behind the ear hides it.
  A view at about 130° each side would close it, if a shot ever shows it.
- **The ears smear:** the template's ear isn't his shape or quite his place, so the views paint skin and hair stripes
  onto it. The face landmarks don't reach the ears, so fitting them means fitting their outlines in the side views.
  That's the next anatomical step.
- **The hair** is still a shell with his texture on it: right from a distance, flat close up at the silhouette.
- **Skin detail differs between generations,** as experiment 0 measured. Where the card hands over to a view (the
  temples, the jaw's sides) the complexion changes. The blend is soft, but it shows at a close-up's resolution.

### 7f. His ears, his eyes, and take 4 with no new pictures

**His ears** (`devtools/actor/ears.py`, `ears.json`). The head kept MakeHuman's ears; round 7 showed William's.
- **Marks:** by hand in each picture, only what's unambiguous. In the 60° side views: the helix's top, its back-most
  point, the lobe's bottom. From behind: each ear's outermost point and its length. Not its height: that view is
  registered by the hair's outline, which pins height less well than the side views' faces do. Taken absolutely,
  its marks put the ears 2–4 cm lower than the side views did.
- **The auricle** is picked out by its mesh: MakeHuman meshes it far finer than the skull round it. Two false starts,
  recorded: the head's "ear" region is a 3.5 cm band that also holds the skull's skin, and a protrusion test against a
  smooth skull fails because the skull itself widens above the ear.
- **The fit:** each ear a translation and a uniform scale about its root, through each view's registered camera
  (now saved in `register.json`). The skin round it follows (4 mm full, gone by 2 cm).
  - **His right:** 12 mm closer to the skull, 3 mm up, scale 1.12.
  - **His left:** 7 mm closer, 14 mm up, 0.93.
  - **Residuals:** 9–40 px → 0.4–4 px.

  His ears aren't symmetrical; neither are most people's (nor, perhaps, two generations').
- **The card gives up the auricles.** It sees them edge-on, so on the moved ears its picture was hair, and its
  confidence outranked the side views'. The side views see them square, and now paint them.
- **Knock-on:** with the ears in place, the view from behind fits the head better (outline 0.87 → 0.89) and covers
  more of it (93 → 96%).

**His eyes, as a mechanism** (`eyes.py`; `gl.ts`, the actor shader). Asked for: raise his gaze from the book without
moving his head, the lids following the globes. The open eye isn't painted. The card's own face control
`a-william-direct-lens` has his eyes raised to the lens, head unmoved, through the same camera. So the raised eye is
observed.
- **The globe** (the template's eyeballs) turns about its centre. The picture on it is the lens card's, re-projected
  through the card's camera with the globe turned from the lens card's gaze to the current one. So the iris travels on
  the globe as it turns, not as a slide. The card's camera is weak perspective: an affine map, fitted to the stored
  uvs with 0.1 px error.
- **The upper lid** (skin on the globe above it, 2,600 vertices) turns with the globe about the same centre, by 0.9 of
  the gaze, fading out at the brow and the corners. Its skin goes with it.
- **Round the eye**, the lens card replaces the reading card as the gaze approaches the lens card's, sampled where each
  point now is. At the lens card's gaze, the raised lid's crease and the open eye are the photograph's.
- **Gaze** is in the head frame: reading at −25° (an assumption), the lens card at +18.6° (the card camera's
  elevation: he's looking into it). So the full raise is 44°. Yaw works the same way on the globe; the lids don't
  follow it, as real lids barely do.
- **In the lab:** `g` raises the gaze 5°, `b` lowers it. `?gaze=` and `?gyaw=` set it.

**Take 4** (Astra's real test): no new pictures, the canonical actor directed. He looks up from the book, meets the
Stranger's eyes, glances at the door, back to him, down to the book.
- **Timing:** saccades of about 0.15 s; the head follows the eyes late and slow, and only partly. As it lifts, the
  eyes give back what it took, so they stay on him.
- **Where:** `?actor=lab&take=4` plays it (`TAKE4` in `main.ts`). [The take, 7 s](dialogue/research-actor-take4.mp4)
  through a two-shot-like camera at his front right.

![The eye test (the card's view, gaze raised in steps to the lens card's, beside the lens card itself); 3/4 and profile, reading and raised; take 4's beats; the ears: the template's (red) and fitted (green) over round 7](dialogue/research-actor-eyes.jpg)

**Coverage** after the ears: total 73%, film-weighted 99%, sides 97%, below 99%, behind 96%.

**What's left:**
- **Behind each ear,** still unseen: round 8 asks for two views at 130°.
- **The hair shell's edge** above each ear stands off the head as a hard wedge; it wants to fall onto the skin there.
- **The eye between gazes:** the lens card's iris is the only open eye we have, so a gaze far from 44° up (looking to
  the side, or straight ahead) is that iris carried round the globe. Plausible, but no photograph checks it. The lower
  lid doesn't move. There's no blink yet on this head: the lid mechanism could carry one.
- **Take 4 is on the head alone,** in the lab: no body, not yet in shot 8.

### 7g. Astra's turnaround study, and take 4 in shot 8

Astra made a six-view study of William from three early photographs only: the reading card, his turned C3 card, a
frame of his performance sheet. The fitted head and rounds 7–8 played no part in it. The comparison is reversed: the
sheet is the evidence, the head is what's tested (`devtools/actor/sheet.py`, `sheet-compose.py`, `sheet-compare.json`).

**Each panel's camera from features, not outlines** (the outline is what's under test):
- **The face panels:** the rigid face landmarks facing the camera.
- **The rear panels:** by hand, each visible ear's helix top and lobe bottom, and the chin where it shows.

| Panel | Solved yaw, pitch | From | Residual |
|---|---|---|---|
| Rear, his right | −152°, −42° | ears, chin | 6.2 px |
| 3/4 right | −38°, 16° | 25 landmarks | 4.0 px |
| Front | 0°, 18° | 30 landmarks | 1.0 px |
| "60° left" | **18°**, 14° | 27 landmarks | 2.3 px |
| Rear, his left | 141°, −29° | ears, chin | 2.6 px |
| Rear | 181°, −20° | ears | 0.1 px |

- **The front panel is the card:** 0.9 px across the landmarks, the face's difference black; it sits at the card
  camera's own 18.6°. Only the hair's outline differs, slightly fuller.
- **The lower-left panel is 18° round, not 60°,** as Astra suspected.
- **From behind, a bowed head puts a level camera below its own axes** (pitch −): his head is bowed.

**A bug it found: the head's 3D landmarks were wrong.** They came from the template, matched to the nearest vertex in
2D with no depth test. The upper lip (0) was on the throat 10 cm down and 6 cm back; the nose (4) behind the face; 127
were more than 1 cm off. Any pose solved from them was pulled away, and round 7's landmark poses (34–47° off their
plates) were probably partly this. `landmarks.py` recasts MediaPipe's landmarks on the card through the card's camera
onto the front-most surface.

![Astra's study against the head: the card beside the frontal panel; then each panel, the head rendered at its solved camera, the clay over it, and both outlines (green the sheet, red the head)](dialogue/research-actor-sheet.jpg)

**What the comparison showed:**
- **Volume:** in every turned view the sheet's head outline lies well outside the head's, at the back and sides. The
  shell stood off only at the crown; elsewhere it lay on the skull.
- **Above the ear:** the sheet's hair comes down over the ear's top; ours ended in a hard cap above a fully exposed ear.
- **The neck's cut edge** stood out past the collar as ragged flaps in every turned view.

**The changes:**
- **Hair volume** (`hair.py`): the shell pushed out by region (crown, back, sides above the ears), faded to nothing at
  the front hairline. The thicknesses are fitted to the panels' outlines above the jaw, the card's own panel included,
  so its outline can't get worse.
  - **The fit's wish:** the generated views kept asking for more, to the grid's edge (back 4 cm, sides 3 cm).
  - **Taken instead:** sides 2 cm, back 3 cm, crown as it was, where the card's own outline is best (0.83 → 0.92).
    Astra flagged the sheet's crown and rear as fuller than the card.
  - **Over each ear:** the shell's lower edge comes down 12 mm, standing out over the ear's top.
  - **Outline overlap** above the jaw, before → after: 3/4 0.66 → 0.76, front-left 0.72 → 0.79.
  - **The rear panel** disagrees the more the fuller (0.75 → 0.67). It's placed by two ear points: reported, not
    followed.
- **The neck trimmed** (`trim.py`): nothing below the collar, nor the shoulders' start.

**The circularity, from the other side.** The thicker shell, painted by rounds 7–8 (made over the thin one),
parallaxed into grey smears in the slow turn: geometry changed without pictures made over it. The sheet is the
consistent source for that shape (its hair is what the volume was fitted to). So its five panels (not the frontal: it's
the card) are projected as made, through their solved cameras, onto the hair shell and the skin behind the ears. There
they lead; rounds 7–8 keep the rest of the skin, the card the face. The shader now takes 12 observations.

**Three more fixes the turn exposed** (`register.py`):
- **Colour matching collapsed.** A least-squares line between two pictures registered within a few pixels has its
  slope pulled toward 0 (regression dilution): gains of 0.03–0.2, some negative, flattening those textures to their
  average. Round 7's view from below had been at 0.16 since it came in. Now by moments (mean and spread, gain held to
  0.6–1.6); the gains are 0.8–1.4.
- **The card's confidence was stale on moved surfaces.** Where a vertex's card uv now lands outside the card's cutout,
  the card stood aside but its stored confidence still held off the views that do see it, leaving clay: the temple's
  grey patch. The card's confidence now counts only inside its cutout.
- **Hair band:** where the shell stands beyond a picture's hair outline, the picture's own edge is carried out (a
  normalised blur from inside the cutout, at half weight). The first try inpainted from the background, and white came
  in from right-60's JPEG.

**Registration by feature** (Astra's critique: one overlap score hides which feature paid). Each view's pose:
1. the face's rigid landmarks where they're found and agree (within 15° and 10 cm of the plate), with no outline nudge
   after;
2. else the ears' hand marks (a 2D similarity);
3. else, only where nothing pins it, the outline.

Each view reports face, ear and hair-outline residuals apart, with a residual image (`register.json`).

![Registration by feature: each view with its cutout (green) and the head's outline (red), the face landmarks found (yellow) and the head's (red), the ear marks (magenta) and the head's ear extremes (white)](dialogue/research-actor-register.jpg)

- **Face and ears disagree on the side views.** With the landmarks fixed, a face pose still pulls 34–40° off the
  plate. Placed by the ears, the face misses by 13–20 px, and from below by 36 px. One of them doesn't match the head,
  and the old outline score hid that.
- **From behind, the two ears can't both fit:** 10–20 px, his left high, his right lobe low.

**Round 8** (130° each side, registered by Astra to the helix and lobe) went in by its ear marks, within 0.1–1.3 px. It's
admitted only round the ears (full within 1.5 cm of the ear region, gone by 3.5).

**Coverage** now: total 70%, film-weighted 99%, behind 100%, sides 100%.

![The slow turn, the head before 7g and after: his right side from the card's view to behind the ear, the light fixed](dialogue/research-actor-turn.jpg)

[The slow turn as video, before and after side by side](dialogue/research-actor-turn.mp4).
- **Better:** the head's shape and volume. The hair is one mass round the skull and comes over the ear's top. The back
  of the head is hair, not smears.
- **Still showing:** the handover at the temple. Where the card's hair meets the sheet's there are small jagged edges:
  Astra's double hairline, in miniature. The sheet's hair is softer than the card's.

**Take 4 in shot 8.** The canonical head plays William in cut B's two-shot, "So... I've been watching you", where the
Stranger speaks; `take=4`, or Take in Production.
- **Placement:** the head was fitted from his card, so its card uv is an affine map of head space. The card's relief
  places each card point through the shot's camera. Composed and linearised at the eyes, that gives the head's matrix,
  then the shot's sway and the take's turn about the relief's neck pivot.
- **The card's head comes out:** its footprint on the card (`cardmask.py`) is cut from the relief. His body, the book
  and the collar stay the card's.
- **Attention, not angles** (`takes.ts`): what he looks at from each point of the shot (the book, the Stranger's eyes,
  the far door). His eyes go there in a 0.15 s saccade; his head takes an eased share of the turn. The eyes are aimed
  from inside the head as it now is, so they hold on the Stranger as the head comes round.

![Take 4 in shot 8 at screening size, beside the card as it was](dialogue/research-actor-shot8.jpg)

[Shot 8, the card as it was above and take 4 below, as video](dialogue/research-actor-shot8.mp4).

**Found in the shot, fixed:**
- **"The other figure" was a passenger:** the carriage has a third. Now the Stranger, by name.
- **The door was behind him:** I'd taken the far end, so the glance swung past his shoulder. Now the end he faces.
- **The sheet's panels painted his neck with their jacket collar** (it stands high in them), a teal band as the head
  turned. Now the sheet covers only the hair and the skin behind the ears, above the jaw.
- **A sliver of the card's ear was left behind** as the head turned: the fitted ear was moved in (ears.py), so the
  head's footprint no longer covered the ear the card photographed. The cut is now wider, within the card's cutout.
- **A 15-vertex island of the hair shell** floated behind his right ear: dropped (trim.py).

**How it reads:** at screening size the head sits on his card as the card did, and the take plays: eyes first, the head
late, the glance, back to him, down. Turned toward the Stranger, the temple's handover and the ear's top show at close
inspection, not at the shot's size.

**What's left:**
- **The sheet's hair is low resolution** (a 512 px panel per view): right at screening size, soft in a close slow turn.
- **The face–ear disagreement** in the generated side views is unresolved: a later round should be judged by it.
- **Take 4 has no blink**, and his mouth is the head's at rest (he doesn't speak in 8).
- **The head's light is the card's.** In the shot it matches because the card is the shot's, but a turned head keeps
  the card's light on it.

### 7h. Reconstruction, not registration (Astra's direction)

Astra's critique: we were treating an actor reconstruction problem as an image registration problem. Coverage measures
whether a surface has a source, not whether it's right. A 34–40° disagreement between face and ears means the face's
geometry, the ears' place, the cameras or the observations (likely several) are substantially wrong. And the
landmarks recast through the card agree with the card by construction; ears registered by the ears prove nothing.
The head should become the consensus of independent observations, the fitted head a strong prior, not the authority.

**Baseline:** commit `1b2b3a4` (the 7g head, take 4) is kept as the reference.

**Parts, apart.** Every image is segmented (MediaPipe's multiclass selfie segmenter: hair, face skin, body skin,
clothes), and each part of the head is rendered with its own label. Residuals are then per part:
- the hair's silhouette;
- the head's silhouette (hair and skin, above the jaw);
- the face's landmarks.

**Independent validation.** A face view's camera comes from its rigid face landmarks alone, so the hair, the skull and
the ears are predicted in it, never used to place it. The held-out views are the early cards of him turned
(`turn-c3`, `window`, `turn-window`), never fitted to. Rounds 7–8 are left out of the fit: they were generated over the
head, so they inherit what's tested.

**The joint fit** (`anatomy.py`, `anatomy.json`):
- **Fitted to:** the reading card, and the study's five other panels.
- **Cameras:** each face view's from its landmarks. The three rear panels' are fitted on the head's outline: their
  hand-marked cameras (two or three points) couldn't pin them; the panel from behind was 1.6× off.
- **Anatomy:** eight low-dimensional deformations of the fitted head (the face's depth; the skull's length, width and
  crown behind the ears; each ear's height and depth) and the hair's envelope as a 9-term spherical-harmonic thickness.
- **Priors:** weak, toward no change. Held-out views are evaluated before and after.

**Before the fit, the diagnostic already says three things:**
- **The study and the early cards disagree about his hair.** On the study's 3/4 panel the head is too small at the back.
  On the early card turned the same way (`turn-c3`, held out), it's too big at the crown and the back. The volume I
  took from the study last round (7g) overshoots what his early photographs show. Astra's point exactly: region-based
  inflation has reached its limit, and the study is a portrait, not a measurement.
- **The fringe:** his hair falls onto his forehead, but the head models the front as skin with hair painted on. So the
  hair's outline differs at the front in every face view. The hairline is a boundary between photographs, not an
  anatomical feature.
- **Held-out face landmarks** miss by 9 thousandths of the head's box (about 5 px on the cards), the card's own by 1.4:
  the face's geometry is a little off at an angle, as round 7's side views said.

**The fit's result: not adopted.** On the views it was fitted to, it improves (the head's silhouette 0.861 → 0.872, the
hair's 0.69 → 0.72). On the held-out early cards the head's silhouette gets worse (0.828 → 0.813; the hair 0.640 →
0.647, the face's landmarks unchanged), and the card's own falls (0.90 → 0.87).
- **What it did:** the skull 10% longer behind the ears, 4% wider there, the face 6% flatter. That's what the study's
  panels ask for, and what his early photographs contradict.
- **The ears didn't move:** silhouettes can't see them.

So the study, a portrait and not a measurement, can't be the authority for the skull, any more than for the hair. The
fit is the instrument for the next study: the head stays the 7g baseline until a fit improves the held-out views.

![The joint fit, before and after, per view: the segmentation (hair blue, head green) against the head (hair red, head magenta), the jaw's row in grey; fit views, then held out](dialogue/research-actor-anatomy.jpg)

**Do the sources agree?** (`agreement.py`). The blend's weights are fixed per point on the surface, so appearance
doesn't swim with the view; what can go wrong is two sources painting one patch differently. Where two or more paint a
vertex (20% of the head), their spread in CIELAB:

| Part | Median ΔE | Over 10 |
|---|---|---|
| Face | 4.6 | 12% |
| Side skin | 4.4 | 18% |
| Ears | 5.5 | 21% |
| Hair | 4.3 | 9% |
| Neck | 3.1 | 0% |

The worst pairs are round 8's right view against right-60 (12.2) and the card against left-60 (11.1). The ears are
the most disputed part, as the face–ear disagreement predicts.

**Performance** (Astra's notes):
- **Take 4b:** a slight interruption of his reading. His eyes lift late to the Stranger, his head barely follows, and
  he goes back to the book.
- **A blink:** comes with a large shift of gaze, as people do. The upper lid closes over the globe through the
  saccade's first half, its skin with it (sampled where it was before the blink, so the lid doesn't wear the iris).

[Shot 8: the card, take 4 and take 4b, as video](dialogue/research-actor-takes.mp4).

**Round 9, the independent turnaround** (`dialogue-round9.zip`):
- **Views:** eight around at the card's elevation, plus the crown, under the jaw and the nape.
- **Camera and light:** long lens, fixed distance, diffuse neutral light, the collar low.
- **Resolution:** 1024 px or more per head, separate files.
- **No geometry conditioning.**
- **Identity:** only the reading card and the C1 card, so the three early cards stay held out for validation.

### 7i. Round 9A: Astra's eight-view turnaround, as evidence

An eight-view turnaround (nominally 0°–315° round to his left), made without the head: a coherent synthetic hypothesis,
not a calibrated capture (Astra). Its geometric use is established before anything is generated from it, and it isn't
projected into the appearance (`devtools/actor/turnaround.py`, `turnaround.json`; overlays `turnaround.mjs`,
`turnaround-compose.py`).

**Cameras, constrained for identifiability.** One bowed head, a camera circling it at one height. Shared: the bow, the
elevation and the scale (a long lens: weak perspective). Per panel: the azimuth, with small penalised deviations in
pitch, roll and scale, and a free shift. Solved from rigid features only:
- the face's landmarks where MediaPipe finds the face (0°, 45°, 270°, 315°), each weighted by how squarely it faces
  the camera;
- by hand: each visible ear's helix top and lobe, and the nose tip and chin in the profiles.

Never from outlines. Solved: the head bowed 14°, the camera 9° above.

| Nominal | 0° | 45° | 90° | 135° | 180° | 225° | 270° | 315° |
|---|---|---|---|---|---|---|---|---|
| Solved azimuth | −4° | 32° | **70°** | 113° | — | 245° | **289°** | 326° |

The "profiles" are 70° and 289°: every side view falls about 15–20° short of its nominal angle, toward the front or the
back. 180° has no rigid feature at all (the ears hide in the hair): it can't be placed without its outline, and isn't.

![Round 9A's eight panels against the head as it is: each panel, the head photographic laid onto it, the clay over it, the outlines (the photograph's hair blue and head green, the head's red)](dialogue/research-actor-r9a.jpg)

**Three heads**, the same camera procedure for each:
- **A,** as it is;
- **B,** 7h's fit (not adopted);
- **C,** fitted from 9A's non-hair features only: the face 15% shallower, the nose 10 mm further forward, the chin 8 mm
  back, his right ear 11 mm up and 24 mm back, his left 14 mm back. The hair envelope is fitted apart, from 9A's hair
  outlines, with C's cameras, and judged apart.

**Held out:** the early cards, each card's camera from its face landmarks alone, so its ear (marked by hand) and its
outlines are predictions.

| | Ear (top, lobe) px | Head outline | Hair outline |
|---|---|---|---|
| **A** | 44/44 · 58/56 · 37/31 | 0.757 · 0.803 · 0.754 | 0.479 · 0.585 · 0.551 |
| **B** | 39/43 · 51/56 · 31/30 | 0.745 · 0.789 · 0.765 | 0.477 · 0.575 · 0.575 |
| **C** | 55/47 · 44/36 · 44/35 | 0.756 · 0.798 · 0.763 | 0.478 · 0.580 · 0.560 |
| **C + 9A's hair** | (as C) | **0.766 · 0.804 · 0.780** | **0.486 · 0.593 · 0.580** |

(`turn-c3` · `window` · `turn-window`; the cards are about 1550 px per metre.)

**Leave one view out** (C refitted without a face panel's ears, those ears then predicted from that panel's face):

| Panel | A | C |
|---|---|---|
| 0° | 19, 18, 31, 11 | 33, 21, 30, 13 |
| 45° | 8, 32 | 8, 32 |
| 270° | 22, 32 | 35, 33 |
| 315° | 37, 54 | 30, 49 |

![Each 9A panel and held-out card: the segmentation's parts (hair blue, head green, hand marks yellow) against head A (left) and C (right)](dialogue/research-actor-r9a-heads.jpg)

**Judgement:**
- **C's anatomy is rejected.** It fits 9A better and doesn't predict anything held out better: the cards' ears no
  better, the left-out panels' ears no better. A flexible camera and a flexible head explained the sheet; they didn't
  find a more coherent William.
- **The ears are mutually incompatible across the evidence.** Predicted from a face's camera, they miss by 10–54 px
  within 9A's own panels (the head is about 250 px tall) and by 2–4 cm on the early cards, whichever head. Rounds 7–8
  placed them, and those were made over our plates: circular. 9A and the early cards don't agree with each other
  either. Reported, not fitted: the ear's place relative to the face is the open question.
- **9A's hair envelope is the one candidate that passes.** Fitted only to 9A's hair and touching only the hair, it
  improves every held-out card's head and hair outline. The first study's hair failed this same test (7h). The
  envelope is asymmetric left to right, as his parting is. It isn't applied yet: moved hair needs pictures made over
  it, or the textures parallax (7g). It goes in with 9B's appearance.
- **The face's profile agrees with A:** at 70° the nose tip is 3–8 px off, the chin 7–8 px, the profile curve 6 px. The
  frontal and three-quarter fit of the face is not the problem.

**Per panel, for 9B:**

| Panel | Use |
|---|---|
| 0°, 45°, 315° | Reliable: the face's landmarks within 2–5 px |
| 70°, 289° | Reliable for the face's profile; the ears disputed |
| 113°, 245° | Placed by one ear alone (camera underdetermined): the hair only, with care |
| 180° | Rejected for geometry (nothing rigid to place it); appearance of the nape only |

**The highest-value missing observations, for 9B and 9C:**
1. **True profiles (90°, 270°) at 1024 px or more,** ear and face sharp in the same frame. One view that pins the ear
   to the face is worth more than any number that see one or the other.
2. **A view near 120° each side** that still shows the brow's or the cheekbone's edge beside the ear, so the rear
   cameras have a second rigid feature.
3. **The neck uncovered** (the collar still hides its base in 9A).
4. **The crown and under the jaw** (9C).

**A metric bug, recorded:** the 289° profile-curve error (116 px) is invalid. The segmentation picked up a fragment at
the panel's edge; the 70° one is sound.

**The slow turn, production and diagnostic** (the sources: green the card, blue the observations, magenta neither) for
head A, under the lab's fixed light: [the turn, both modes](dialogue/research-actor-turn-diag.mp4).

### 7j. Before 9B: the solver, the diagnostics, the hair and the ear (Astra's four investigations)

Astra's challenge: the ears may not be the principal problem. The camera solve uses a head whose anatomy is uncertain
to place the images meant to resolve it. The diagnostics showed artefacts. And the hair's gain hadn't been tested on
the head as it is. All four checked; the reusable parts are now one module (`devtools/actor/recon.py`, generic over the
actor), with the drivers `calibrate9.py`, `calib.mjs` and `turnaround.py`.

**1. The solver's round trip** (`calibrate9.json`). The head rendered at exactly known cameras; the whole pipeline run
on the renders: MediaPipe's landmarks, marks at the features 9A was marked at (as a hand marks them: the visible
extreme), the same orbit solve. Azimuth error in degrees:

| Rendered at | 0° | 45° | 90° | 135° | 180° | 225° | 270° | 315° |
|---|---|---|---|---|---|---|---|---|
| Near-orthographic, 10° up | −1.5 | **−8.6** | +4.1 | −2.9 | — | **−17.5** | +2.1 | **+4.7** |
| 85 mm | −1.4 | −8.0 | +2.0 | +3.5 | — | −9.6 | +3.9 | +3.9 |
| Elevation 0° | −0.8 | −6.2 | −4.0 | +2.1 | — | −0.6 | +1.4 | +7.6 |
| Elevation 20° | −1.4 | −9.9 | +2.8 | −2.6 | +12.6 | +4.0 | −1.1 | +3.6 |
| Framing varied | −1.5 | −8.1 | +4.1 | −8.6 | — | −13.5 | −0.9 | +5.6 |
| **Attachment marks instead** | −1.0 | −7.6 | **−0.8** | 0.0 | — | 0.0 | **+0.9** | +3.5 |

- **The face landmarks pull a 45° camera about 8° toward the front**, on our own clean renders. MediaPipe frontalises
  oblique faces. So part of 9A's anterior pull is the detector, not the anatomy.
- **A rear oblique placed by one ear is unreliable** (up to 17°).
- **The ear's attachment marks** (the tragus, the lobe's root) instead of the helix's top bring the profiles within
  1°. The helix's top, often under his hair, is a poor landmark, as Astra said.
- **Elevation is recovered within 2–3°;** focal length and framing change little.

**The coupling.** The head rendered with a known error, solved with the head as it is:
- **Ears 15 mm further back:** both profiles pull toward the front (90° → about −12°, 270° → about +10°), the same
  signature as 9A's 70° and 289°.
- **The face 15% shallower:** the opposite (toward the back).

So 9A's anterior pull is consistent with its ears sitting further back relative to the face than ours, *plus* the
detector's frontal pull. But a camera error and an ear depth are nearly the same signal. In a profile, 1° of yaw moves
the ear's marks almost exactly as 1 mm of the ear root's depth does (|cos| 0.93–0.96).

**2. Diagnostic integrity.**
- **A real bug, found by Astra's eye:** the label renderer drew its triangles nearest first. The back of the hair
  shell painted over the face, so in 7i the hair's visible boundary crossed the brows. Every hair and hairline figure
  there was of the wrong surface, and 9A's hair envelope was fitted against it. Fixed; all reported again below. The
  head's silhouette (a union) was unaffected.
- **The segmentation is isolated to the subject:** stray fragments (the green contours outside him) are dropped.
- **The ear's marks are separate:** the attachment (the tragus, the lobe's root) from the occludable extremes (the
  helix's top).

**3. The hair, on the head as it is.** 9A's hair envelope, fitted only to 9A's hair (with the renderer fixed):

| Held-out card | A: head / hair | A + 9A hair (refitted on A): head / hair |
|---|---|---|
| `turn-c3` | 0.757 / 0.544 | **0.781 / 0.583** |
| `window` | 0.824 / 0.651 | **0.845 / 0.717** |
| `turn-window` | 0.767 / 0.590 | **0.769 / 0.609** |

The hairline (the hair against the skin above the brows) improves too: 0.48 → 0.52, 0.41 → 0.53, 0.55 → 0.66 (on C,
`turnaround.json`). The gain survives without C's rejected anatomy. It's the one change that generalises. Still not
applied: moved hair needs pictures made over it.

**4. The ear, decomposed.** Its root (height, depth), the pinna's size, flare and tilt, apart from the face and the
camera:
- **Sensitivity:**
  - In the profiles, the root's depth and the camera's yaw are almost indistinguishable (|cos| 0.93–0.96).
  - On the 3/4 cards, the root's height is (0.74–0.97).
  - The pinna's size, flare and tilt move the marks a third as much as the root does, and differently.
- **Fitted on 9A's profiles:** with the cameras fixed, his right ear's root 7 mm up and 4 mm back, the pinna 1.5%
  smaller. With the profiles' yaw free within ±5°, the right profile takes −8.6° and the root moves only 3.7 mm up.
  Neither fit improves the held-out cards' ears.
- **The held-out ear test itself is weak:** on a 3/4 card the face's landmarks barely pin the camera's yaw. Turning
  `turn-c3`'s camera 15–20° further round halves its ear error (34 → 12–15 px) for 1–3 px of face fit; `turn-window`
  alike (34 → 14). That's the direction of the detector's frontal pull, though it accounts for only about 5° at these
  angles. `window` is different: a 10° turn improves both its face (6.1 → 4.7 px) and its ear, but the ear stays
  35 px out. That's the one genuine ear discrepancy that no camera explains.

**Judgement:** the ear's place is not determined by what we have. The camera's yaw absorbs it in every view that sees
it. The next images have to break that tie: a true profile pins the ear to the face only if the face's own profile
pins the camera. That's round 9B.1 (`dialogue-round9b.zip`): two true profiles, the ear's root clear, the far eye
hidden, the neck bare.

**The hair as more than a shell** (Astra: the diagnostic turn shows the hair reads as a textured solid). A design, for
after 9B:
- **A persistent scalp chart:** the scalp under the hair parametrised once (round the head, and up from the hairline),
  so every hair feature has a place on the skull that doesn't depend on any photograph.
- **One hairline,** a closed curve in that chart: across the brow (from the card), down to the sideburns and round the
  ears (from the profiles), the nape (from 9C). The semantic boundary, one in 3D; every photograph contributes
  appearance relative to it, not a hairline of its own.
- **The envelope** a thickness field over the chart (9A's spherical-harmonic fit is its smooth version).
- **Peripheral cards:** 60–120 narrow textured quads rooted on the shell near the hairline and along the silhouette's
  band (the temples, over and behind the ears, the nape), laid along a flow field in the chart (the strands'
  direction, from the photographs' local orientation), 2–5 cm long, with soft alpha. They carry the irregular
  silhouette, the hair over the ear's top and onto the skin, and the curls; the shell keeps the mass.
- **Their appearance:** strand clumps cut from the card and the observations, at the cards' own roots, so the
  photographs stay the source and the geometry carries the shape.
- **Judged by:** the held-out cards' outlines at the periphery, and the slow turn's stability.

### 7k. Round 9B.1: two true profiles, by Astra's protocol

Astra's two profiles (selected from two pairs): the far eye hidden, the nose clear of the cheek, the ear's root visible,
the neck bare. The protocol: **the ear's attachment is kept for evaluation, never used to place the camera.** For
each profile the camera's yaw is swept; at each yaw the rest of the camera is solved from the face alone (the nose tip,
subnasale, the lips, the chin's bottom, the near eye's outer corner, by hand); the ear's root is then predicted, against
where it's marked (`devtools/actor/profiles9b.py`, `profiles9b.json`).

**The ear: no move.**
- **The face barely pins the yaw, even in a true profile.** Its fit is nearly flat from 60° to 120°, while the
  ear-root error changes steadily with the yaw. Within the acceptable cameras (face fit within 2 px of the best), the
  ear root misses by 44–114 px.
- **The two profiles disagree on fore–aft:** his right asks 5–12 mm forward, his left −1 to +3 mm. No overlap, so by
  the protocol the head's ears stay.
- **Both ask for the root to go up** (9–23 mm), but in a profile the head's bow is the image's roll, and so is that.
  Tried anyway on the held-out cards: worse on `turn-c3` and `turn-window`, slightly better on `window` only.
  Rejected.
- **The held-out cards, with their own camera ambiguity allowed** (turned within their face's acceptable fit):
  `turn-c3` 14 px, `turn-window` 17 px, `window` 35 px. Only `window` keeps its discrepancy. By Astra's rule, the shared
  head is left alone.

![9B.1: the face's fit (blue) and the ear root's error (red) against the camera's azimuth, per profile; green the acceptable cameras](dialogue/research-actor-9b-sweep.jpg)

**The face: a profile the evidence doesn't support.** At the true profile, both photographs put the nose's tip 22–38 px
further forward than the head (5–9 mm at their scale), the upper lip back and the lower lip forward. Consistently on
both sides; and that's why the face fit prefers 74°, turning to lengthen a short nose.
- **Candidate N** (the nose's projection and the lips' depth, fitted to the two profiles' faces only) wanted the nose
  23 mm longer and still pressed its ±8° limit.
- **Judged independently,** everything got worse: the held-out cards' face landmarks (5.4 → 6.5, 5.8 → 6.0,
  6.4 → 6.4 px), the reading card's (1.09 → 1.28 px), 9A's near-profiles' nose tips (8 → 20, 10 → 22 px).
- **Rejected:** 9B's profiles were generated with a nose the card, the early cards and 9A don't have (`nose9b.py`,
  `nose9b.json`).

![9B.1's profiles with the head at its best face camera: the face marks (yellow), the head's ear root (magenta) and the photograph's (green), the head's outline (magenta) and hair (red)](dialogue/research-actor-9b.jpg)

**The hair: the one change every independent source agrees on.** Scaled by the face, the head runs about 2.5 cm past
9B's hair at the back and 3.5 cm at the crown. That's 7g's volume, taken from the first study (whose fullness Astra
flagged). 9A's envelope, fitted on A, shrinks the hair 9–13 mm. Fitted on 9A only, with the shell never closer than
2 mm to the scalp (`hair9.py`, `hair9.json`):

| | A | A + 9A hair |
|---|---|---|
| Held-out head outline | 0.757 · 0.824 · 0.767 | **0.810 · 0.842 · 0.791** |
| Held-out hair outline | 0.544 · 0.651 · 0.590 | **0.593 · 0.652 · 0.602** |
| Held-out hairline | 0.48 · 0.41 · 0.55 | 0.49 · 0.40 · 0.54 |
| 9B head outline | 0.779 · 0.801 | **0.803 · 0.818** |
| 9B hair outline | 0.592 · 0.586 | **0.622 · 0.600** |


- **The floor matters.** Without it, the shell went inside the skull at the front, where it stood only 2 mm off, and
  uncovered untextured scalp: a grey band across the hairline in the turn, and the hairline's apparent gain. With it,
  the hairline is unchanged and the outlines' gains are real.
- **Kept as a candidate, not the production head** (Astra): stored in `head.json` (`candidates.hair9a`, its nine terms
  and per-vertex floor), applied in the client with `?hair=9a`.

[The slow turn, A and the candidate side by side](dialogue/research-actor-hair-candidate.mp4).

![The slow turn: A (top) and A with 9A's hair (bottom)](dialogue/research-actor-hair-candidate.jpg)

**Where this leaves William:**
- **The ear's place** isn't determinable from generated views: the face doesn't pin the camera's yaw well enough, even
  in a true profile. A real constraint would need features on the face that move differently with yaw than the ear
  does, as the eye's corner and the nose's tip do in a three-quarter view, from a source whose face is trustworthy in
  depth.
- **The face's depth** is supported by the card, the early cards and 9A together; 9B's longer nose is rejected.
- **The hair's volume** is too big; the candidate fixes it by the evidence.

The next production step is that candidate with appearance made over it (Astra's 9B.3), then the scalp chart and
peripheral cards.

### 7l. Toward 9B.3: the temple, diagnosed and fixed

Astra's decision: keep A's face and ears; the floored 9A hair envelope is 9B.3's target; the ear investigation is
closed for this pass, and 9B's profiles are retired as facial-shape targets. Her eye on the comparison turn, at about
3.05 s: on both heads the dark hair above the ear ends in a blunt ledge with a fleck of flesh caught in it, and the
sideburn reads as a separate rectangular patch.

**Two new lab passes** (`gl.ts`): flat materials (skin, ear, hair, eye: no photograph) and which photograph paints each
point (the card green, each observation its own hue, nothing magenta). `devtools/actor/temple.mjs` renders the temple
at that angle (azimuth −79°) in the final texture, flat, by source and in clay.

![The temple at −79°, before and after: final, flat materials, sources (green the card), clay](dialogue/research-actor-temple.jpg)

**The diagnosis: both kinds, in different places.**
- **The ledge is geometry:** in flat colour, the shell ends above the ear in a blunt, stepped edge standing off the
  skin.
- **The flesh in it is projection:** the card, seeing the temple obliquely, painted islands of skin onto the hair
  shell.
- **The ear was a patchwork** of four or five sources, some painting hair onto it.

**The fixes:**
- **The hair baked in** (`bake.py`): 9A's floored envelope, the production head now. The shell's edge is tapered to
  1 mm off the scalp over 1.5 cm, so the hair meets the skin instead of stopping above it.
- **Semantic masks** (`register.py`): a source paints the hair shell only from its own hair pixels, and the ear only
  from its skin pixels (MediaPipe's multiclass segmenter). The rest of the skin keeps every source, so the card's sparse
  fringe stays. For the card, the rule applies only where it sees obliquely (confidence under 0.85). Where it sees
  squarely it's the anchor, whatever its pixel shows. Applying it everywhere put a dark block on the card's own view:
  his left temple recedes, the shell covers it. The card's confidence before the masks is kept (`conf0`), so a rerun
  doesn't compound them.
- **Each part's own colour** where no photograph paints it (`fill.py`, from the card): the back of the ear's rim, which
  his hair covers in every photograph, no longer flashes grey.
- **Coverage, film-weighted:** 99% → 96%. The semantic masks take away paintings that used to count.

![After: the card's own view (all card) and the temple at −79°, final and by source](dialogue/research-actor-temple-after.jpg)

**The comparison turn, reframed** (Astra): pulled back from 0.62 to 0.95 m, the eye pivot fixed, so the occiput stays
in frame through the turn. [Before and after](dialogue/research-actor-turn-wide.mp4).

![The turn, wide: head A (top) and the 9B.3 target head (bottom)](dialogue/research-actor-turn-wide.jpg)

**Take 4 in shot 8, on the new head:** [the card above, take 4 below](dialogue/research-actor-shot8-9b.mp4). The
glance reads at screening size. As his head comes round to the Stranger, the side of his head behind the temple and
the ear is soft, a smear rather than hair: the region the temple plate is for. This render is the baseline it'll be
judged against.

**9B.3's first plate** (`dialogue-round9b3.zip`): one photograph locked to this head at −79°. The sideburn's taper,
the short hair in front of the tragus and a lock over the upper rim as one continuous arrangement; the card's sparse
fringe kept; the ear sharp and the same ear. Peripheral hair cards wait for where its turn shows daylight between the
lock and the skin.

### 7m. The temple plate in, and the neck that wouldn't stay in its collar

**9B.3's temple plate** (Astra; `register.py`): aligned by her to the plate's ear rim, tragus, lobe and profile, so it
goes in on the plate's own camera with no adjustment. Its outline against the head is 0.91: it held the geometry it was
made over.
- **Admitted only round his right temple and ear,** where it leads the other observations (three times the weight).
  The card keeps its authority wherever it sees squarely.
- **The ear and the skin beside it now come from one photograph,** where they were a patchwork of five. A lock crosses
  the rim, the rim shows beneath it, and the sideburn continues down; its bottom still ends fairly squarely (Astra's
  note). The back of the ear's rim still has no source (the part's colour).
- **A lab switch,** `?skipobs=right-temple`, leaves an observation out. Not a fair before/after on its own: the others'
  weights were set with the plate in, so the comparison below is with the head as it was before the plate.

![The temple at −79°, before and with the plate: final, sources (the plate olive), flat](dialogue/research-actor-temple-plate.jpg)

[The close turn with the plate](dialogue/research-actor-temple-turn.mp4).

**The neck** (Astra: around 2.5 s in shot 8, a dark green-grey band across the front of his neck, between the turning
jaw and the stationary shirt, takes the eye before anything at the temple). It was the carriage's seat, through a gap,
for two reasons:
- **The card's cut was too wide below the jaw.** Widening it (7k) to take the card's ear sliver also cut a band of the
  card's own neck and collar that the head's mesh doesn't cover: the band showed before he turned at all. Now the head
  above the jaw is widened and the neck below it only by 2 px (`cardmask.py`).
- **The head turned rigidly down to its neck's base,** which swung away from the collar. Now the turn fades in up the
  neck: none at its base (15.5 cm below the eyes, the collar) to all of it just under the chin (12.5 cm). The neck
  twists, and the collar stays where the card has it (`gl.ts`, the actor's vertex shader, with the rest pose beside
  the turned one). A first try started the fade higher and stretched the jaw.

![Shot 8, the jaw, neck and collar through the head's turn: before (top), after (bottom)](dialogue/research-actor-shot8-neck.jpg)

[The jaw, neck and collar crop through the turn, before and after](dialogue/research-actor-shot8-neck.mp4), and
[shot 8 in full, before and after](dialogue/research-actor-shot8-9b3.mp4).

**Left:**
- a small dark speck on the throat;
- a step in the hair behind the ear at the turn's furthest point;
- the sideburn's square end.

### 7n. One decision, and a head that never snaps

Astra, frame by frame against the source: in the last second of shot 8 William's head snapped between poses three times,
one frame each (frames 49→50 at the door, 56→57 back to the Stranger, 65→66 down to the book). The cause:
`attentionAt` eased the eyes and a number for the head's share of the turn, but `actorInShot` aimed that share at the
*new* target at once. At the door cue the head already held 45% of the turn, now pointed somewhere else in one frame.
The lab's seven-second take hid it, giving the door to the eyes while the head held.

**The eyes and the head, directed apart** (`takes.ts`, `main.ts`):
- **An eye key:** what he looks at. His eyes go there in a 0.15 s saccade, solved against the target from the head as
  it is.
- **A head key:** what his head faces, how far (the share of the full turn), and over how long. It eases from the
  orientation on screen when it starts (`headAt`).
- **A pure function of the shot's time,** so seeking and playing agree. So his eyes can glance away while his head
  holds, and no head turn can jump.

**Take 4, Astra's direction:** one decision on "I've been watching you". He keeps reading until the line turns personal
("you", 1.6 s in by the line's syllables). His eyes leave the page (1.7 s); a little later his chin lifts and he turns
only far enough to acknowledge the man beside him (2.0–2.8 s, a third of the turn); the shot cuts while he's still
looking.
- **Take 4b** (a glance, and back): the head now eases back to the book over half a second.
- **Take 4x** keeps 7j's beats as the regression test, the door now a glance of the eyes while the head holds.

![Take 4, one decision: frames from 0.85 s to the cut](dialogue/research-actor-take4-decision.jpg)

[Shot 8, the old take 4 (top) and the new (bottom)](dialogue/research-actor-take4-decision.mp4) ·
[take 4x](dialogue/research-actor-take4x.mp4)

**The regression test** (`devtools/actor/continuity.test.mjs`): every actor take over shot 8's 72 frames.
- **The bound:** the head may move at most 0.05 rad (about 3°) a frame.
- **Astra's three frame pairs** on 4x, explicitly.
- **Seeking:** in any order it must give what playing gives.
- **A control:** the old mechanism, simulated, must fail, so the test can see the fault.
- **What it found:** two of 4x's turns that didn't snap but whipped (0.053–0.055 rad a frame), now given more time. The
  stand-in directions are the shot's own magnitudes: the Stranger is about 1.3 rad round.

**In the player** (`take4-poses.json`), the head's resolved pose read off each frame:

| Take | Worst head change per frame | Seek against play |
|---|---|---|
| 4 | 0.045 rad | 0 |
| 4b | 0.029 rad | 0 |
| 4x | 0.048 rad | 0 |

![Take 4x at Astra's three frame pairs: continuous](dialogue/research-actor-take4x-pairs.jpg)

The throat's mark and the hair are left alone for this pass, as Astra advised: a small blemish is tolerable while
watching someone think; a one-frame reversal isn't.

## 8. Generated takes on the Higgsfield trial (2026-12-02)

Two sessions shared the work through a channel of facts in the parc.land workspace (`dialogue/gen/*`): this one
rendered frames, wrote requests and judged every take; a claude.ai session submitted them, because Higgsfield refuses
the trial's unlimited generations from Claude Code (its server's own message names Claude chat, Cowork and ChatGPT as
the surfaces it allows). One job at a time, about five minutes each, Seedance 2.5 at 720p.

**The recipe, from four pairs.** Start and end frames rendered with the actor cards make the model morph between two
different photographs: William's book vanished (shot 6, take 61), the Stranger's coat changed colour as he stood
(shot 5, take 51). Blocked-out frames instead (the projected carriage with the grey stand-ins, no cards) plus identity
references (the cards as `image_references`) keep each man and what he holds (62, 52), and with every beat written
with a rough time ("Beat 1 (0-1.5 s): …") the model plays them in order (53: the notebook closed, pocketed, patted,
the rise; 63: the walk, the sit, a real bump that jostles William). It warms the Stranger unless told what his face
must not do (221 smiled at William; 222, "never turns his head, never looks at him, never smiles", didn't).

**Dialogue.** Given the recorded line as `audio_references` with its own audio on, Seedance doesn't use it as the
soundtrack: it says the line again in its own voice and time (81: speech 1.35-3.26 s; ours 0.6-2.6 s in the
reference). But its delivery runs nearly the length of ours (1.9 s against 2.0; 101: 8.3 s against 8.28), so an
offset is all the lips need. A silent take (82) moves its lips at the same time (1.25-3.0 s, measured from the motion
around the mouth), and both ignored the prompt's timing; the audio version wins because its speech marks the onset
exactly.

**In the film.** Cut G (`?cut=g`): the sheet's shots in order, each winner as a muted video over the projection,
kept on the film's clock; a dialogue take is offset so its measured speech onset falls on the line's cue, and the film
speaks its own recordings. Takes so far: 5 (53), 6 (63), 8 (81), 10 (101), 22 (222), 23 (231). Every take crept
1-17 px though asked to be locked off (the dialogue singles least, the squeeze past most); not yet stabilised.

**The tally (05:25).** Every one of the film's 26 shots has a generated take in cut G, from 40 requests and 38 jobs
in about five hours, all on the trial's unlimited plan through the claude.ai session, one at a time; no credits spent
(corrected from "41 jobs" when the takes ledger was backfilled). 26 takes used, 12 generated and set aside, 2 never
generated: four in the first recipe test (61, 62, 51, 52), five superseded by retakes that said what must
not happen (221 the smile, 261 the glance back, 11 the block remnants, 111 and 91 the wrong man at the edge), one
rejected (121, William left a grey block), 31 rendered as literal toy blocks, 82 the silent dialogue test, and the two
fallbacks never needed, so never generated (132, 142). What made the difference, in order of weight: blocked-out frames plus each man's
reference rather than card frames; the beats written with times; saying what the face must not do; giving the
OTHER man's reference too in a single (the edge figure is invented otherwise); and for a two-shot, aligning each
line's onset separately (its delivery runs at its own pace). Still open: the creep (1-17 px) is not stabilised; shot 3's
pages are blank; shot 1's reflected carriage is wood-panelled; shot 10's take is 9 s for an 11 s shot (it holds its
last frame); within a line, the generated delivery's pace differs from the recording.
