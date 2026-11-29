# A Dialogue: the three-day run

A plan for spending a three-day Higgsfield trial (unlimited generations on its top models through the MCP, at
720p) on the film, written before the trial starts, so that the whole three days go on generating and judging,
not on preparing.

## What the trial covers, and what it doesn't

- **Unlimited, at 720p:** Seedance 2.5 (4–30 s; start and end frames, up to 30 reference images, reference
  video and audio; video edit and extension; 480p drafts) and Seedance 2.0 (4–15 s). Image models: Nano Banana
  Pro and 2, GPT Image, Seedream 5 Pro. Speech: Eleven v3 and others. Seed Audio. Up to 8 videos at once.
- **Not unlimited:** Genjutsu (motion transfer), Kling, Sync lipsync. These cost credits, and 50 remain after
  the trial.
- **Not at all:** anything above 720p. The film is extracted from the 16:9 frame at 2.39:1 (1280×536 from a
  720p frame), which is enough for judging and for a cut, not for a master.
- The trial starts at checkout. It renews to Ultra at $79 for the first month unless auto-renewal is
  cancelled before the three days are up.

## Where every shot stands (before any generation)

`devtools/dialogue-keys.mjs` renders every shot's first and last frame through its camera: open gate, the
Projected pass, the actor cards in place. `devtools/dialogue-trial.mjs` grades each one from its Coverage pass and
writes a request per shot. Of 26 shots:

- **7 ready:** the photographs hold the set and the cards hold the people. These are William's C3 close-ups
  (4, 9, 11, 17, 19) and the two-shots (7, 15).
- **13 thin:** usable as start frames, but the model will invent what isn't covered, and in places a man is
  still blockout.
  - The C4 singles (8, 10, 12, 16, 18, 20, 23, 25). The 35 mm ones are dirty singles from the same seat as C2,
    with William's shoulder in frame. Next to the two-shots they will read as near-repeats unless the
    performance carries them.
  - The wides (2, 6, 21). The Stranger walking up the aisle in 6 has no card.
  - 5 (the Stranger stands).
  - 22 (William leaves, C8).
- **6 need a still first:**
  - 1 and 13, the glass: the window cards are faint over blockout reflections.
  - 3, 14 and 24, the inserts: the book twice, the notebook once. No plate holds them.
  - 26, the platform: William is still a blue box on a box platform.

One take of the whole film is 154 s of generation. Every shot is generated for at least 4 s, the model's
minimum, and cut to its length.

## Before the trial (free)

1. **Nine pictures from Sol and Astra**, in order: the six stills unblock shots, the three cards improve
   the thin ones. Each is made over its open-gate plates, fetched from `/dialogue/a/<file>`:
   `p-<shot>-<key>-169-g2-beauty.jpg`, `-depth.png` and `-lines.png`. Each is 1600×900, through the same
   camera, with no marks, and with the existing cards (`a-william-direct.webp`, `a-stranger-c2.webp`) as the
   faces.

   | # | for | plates | the picture |
   |---|---|---|---|
   | 1 | shot 3 | p-03-a | **The book, ECU, 85 mm.** William's paperback open low in both hands, his thumb on the first line of the first page; his navy jacket and knees soft behind. Still. |
   | 2 | shot 14 | p-14-a | **The book again.** Same frame, his forefinger back at the top of the first page. The head is turned a little to frame right, out of shot. |
   | 3 | shot 24 | p-24-a | **The notebook, ECU, 85 mm.** The Stranger's small dark leather notebook open on his knee, his pen mid-word: "Waverley 22:47". His grey overcoat behind. |
   | 4 | shot 1 | p-01-a | **The glass, CU, 85 mm.** The black window at night, a streak of passing light; in it, faint, the carriage and William reading (his face close, turned slightly frame left). The Stranger is further back in the reflection, at his own seat. |
   | 5 | shot 13 | p-13-a | **Both men in the glass, 50 mm.** Side by side in the reflection, William nearer (three-quarter, turned frame left), the Stranger beside him; a band of light across both faces. Reflected, so mirrored and dim. |
   | 6 | shot 26 | p-26-a, p-26-b | **The platform, 50 mm.** Through the carriage window as the train moves off: William alone on a lit Waverley platform, three-quarter from behind, bag on his shoulder. He doesn't look back. Both keys: a, nearer; b, further and in profile. |
   | 7 | shots 5, 6 | p-05-b, p-06-b | **Card: the Stranger standing.** Full length, facing the lens, overcoat buttoned, notebook pocketed, a cutout on transparent ground. One card serves him rising (5) and walking up the aisle (6). Mark the eyes as before. |
   | 8 | shots 22, 23 | p-22-b | **Card: William standing to leave.** Three-quarter, turned frame right, sack on his shoulder, book put away; a cutout, eyes marked. |
   | 9 | shots 8–25 (C4) | p-20-a | **Card: the Stranger close.** A head-and-shoulders cutout from C4 at 50 mm, head turned about 12° to frame left toward William, watching. He is in eight shots, and his card is now enlarged from a two-shot. |

   Whatever isn't ready when the trial starts gets made in it, on Nano Banana Pro (unlimited there).
2. **No more set photographs.** From every camera the photographs already cover 89–98% of the carriage.
3. **The voices (shortlisted).** Chosen by ear from Higgsfield's preset voices (`voices.json`):
   - William: Bob, Desmond.
   - The Stranger: Brooks, Knox, Grady, Cillian, Arthur.

   **Auditioned (2026-11-29):** 21 takes, 3.9 credits (about 0.19 a line, a little over the 0.15 quoted; the free
   plan runs one job at a time). They're stored with the experiment and spoken in the player at their cues; the
   casting page plays them side by side. Was planned: each candidate reads three of his part's lines (the quiet one, the sharp one, the long
   one) through the ElevenLabs engine. That's 21 lines at 0.15 credits each, about 3 credits; it doesn't need the
   trial, and it's unlimited in it. Then cast one voice per part, and every line in the sheet is one job each.
4. **The requests**, one per shot, already written (`trial.json`): start frame, end frame where the shot moves
   (9's turn, 18's push-in, 5, 6, 22, 23), both identity crops, the sheet's "what we see" and its lines.
5. **For the fill-in test (built):**
   - `devtools/dialogue-moves.mjs` renders the start and end frames of the two moves through the empty set
     (round the table, down the aisle), with their cameras and prompts, in `moves.json`. The platform move is
     shot 26 itself, between Sol's two platform stills.
   - `devtools/dialogue-solve.mjs` is the frame-to-geometry solver. It fits the empty set's line art to a
     picture's edges, by chamfer distance both ways, with Nelder–Mead restarted twice.
     - On Sol's E it recovers the known camera to within 1.5 cm, from starting points up to 22 cm and 6° off,
       in about 15 s.
     - Given a clip, it tracks every n-th frame and reports each frame's residual and its distance from the
       straight line between the move's ends.
     - If the lens is left free, it trades distance for lens (8 cm for 1 mm on Astra's C2), so fix the lens
       where it's known.
6. **The clip measure (built):** `devtools/dialogue-clip.mjs` measures each take:
   - the first and last frames against the start and end images it was given (SSIM, and the share of the
     image's edges kept);
   - camera drift and jitter (phase correlation, frame to frame), and flicker;
   - a phone-width contact sheet of eight frames, for the performance, which it doesn't measure.

   Given `--shot`, it finds the shot's images itself.

## What came back (Sol, round 1)

All nine came back. Each still was scored against its plate (`dialogue-score.mjs`: the share of the plate's line
art kept, against chance; `lift` is the difference, and near 0 means the geometry was ignored):

| still | for | lift | verdict |
|---|---|---|---|
| `st-01.webp` | 1, the glass | 0.45 | Holds the plate: the window, its surround and the rack where they are; William reading in the reflection, the Stranger far back at his seat. |
| `st-13.webp` | 13, both in the glass | 0.30 | Holds it, dim as asked. (A brighter version, 0.28, reads as a window shot, not a reflection, and is left out.) |
| `st-26a.webp` | 26, near | 0.48 | Holds it; the platform reads more as a metro than Waverley's lit glass roof. |
| `st-26b.webp` | 26, far | 0.53 | Holds it, and with `st-26a` gives shot 26 a start and an end: he gets smaller as the train pulls away. |
| `st-03.webp` | 3, the book | 0.08 | **Misread the plate.** It's shot from above his head, from his own eyes (knees at the top, hands at the bottom). The plate looks at the book from the facing seat, his torso behind it. Its navy blocks were his arms; here they became blue armrests the carriage doesn't have, and the pale lines of his legs became a stripe down the seat. |
| `st-14.webp` | 14, the book again | 0.11 | The same misreading. Its continuity with 3 is right: the same book, the same dog-ear, the chapter opening. |
| `st-24.webp` | 24, the notebook | 0.17 | The same overhead view, but it reads as his lap (the grey coat, no invented furniture). "Waverley 22:47" is right. |

**Since then (the rig):** the book is now held up to his face, so from the facing seat it shows only its cover. The
BOOK camera has moved over his shoulder to look at the page, as Sol drew it, so the overhead framing is no longer a
misreading; the scores above are against the old plates. The inserts are kept for now: an overhead view from his own eyes works as an insert. The armrests in 3 and 14 don't
belong to this carriage, though, and are worth one more pass, from the facing seat as the plate has it, or overhead
with the teal moquette seat and no armrests.

The three cards are registered (`actors.ts`):

- `stranger-standing` stands in for him on his feet. He rises out of the top of C7 in 5; in 6 he walks up the
  aisle in C1, the first time anyone moves in a picture.
- `william-leaving` takes him out of his seat and past the Stranger in 22. The shot's end frame is now taken
  mid-stride (65% of the way), because at its end he's at the lens.
- `stranger-c4` is preferred for C4, but only on 50 mm (20, 23 and 25). It's cropped at the chest: at 35 mm the
  crop's edge comes into the frame, so the C2 card stands in there. On 50 mm the edge falls below the 2.39:1
  frame, but it's still in the open-gate start frame the video model gets. Extending it to the waist would cover
  the 35 mm singles too.

**Where the film stands now (after the rig):** of 26 shots, 6 have a made still, 19 are ready and 1 is thin: 5,
where the Stranger rises out of his seat and no card holds him mid-rise. The earlier grading counted the two
passengers at the far end as people missing a card, which made the 35 mm C4 singles and the wides look thinner
than they were. It now counts only William and the Stranger.

Cards now carry a posture (seated or standing), the cameras they were made for, and the lenses they hold up on.
A standing card is chosen when he's on his feet, a seated one only when he's in his seat; between the two, while
he rises, neither is used.

## After the review (round 2)

A critique of the cut against the 2009 draft found that **the performance is the gap**. William's three
reactions, alarm at "Excuse me!?" (9), flat disagreement at "I doubt it." (17) and a flicker of pleasure despite
himself at "You some kind of philosopher?" (19), are one image: the same turned card. The Stranger's face is the
same either side of the notebook (23, 25), where the draft ends on his sigh, the first thing he does for himself.
And while he turns to sit beside William in 6, the action the whole film rests on, he's a block figure: no card
holds a man turning side-on and lowering himself.

**Round 2 asks for Sol and Astra**, each a cutout like the cards before, with the eyes marked:

1. **William, alarmed** (9, C3, 50 mm): the head snapped round, brows up, mouth open on "Excuse me!?".
2. **William, closed** (17, C3): "I doubt it.", eyes going back to the book, the mouth set.
3. **William, nearly amused** (19, C3): "You some kind of philosopher?", the corner of a smile he hasn't decided to
   give.
4. **The Stranger, unguarded** (13, in the glass): "I doubt that you would.", a beat of something at stake: hurt
   that he isn't recognised.
5. **The Stranger, alone** (23, C4, 50 mm): the face with nobody to perform for, after William has gone.
6. **The Stranger's sigh** (25, C4, 50 mm): the notebook lowered, the breath out.
7. **The Stranger sitting down** (6, C1, wide): three-quarter from the front, turning into the seat beside
   William, halfway down. This closes the block-figure gap.
8. **The ledger, written in** (24, the same overhead view): the notebook well used, a page of entries in the same
   hand, "Waverley 22:47" one line among dozens. The review's point is that a single entry on an empty page reads
   as a clue laid out for us.

Fixed in the pipeline: lines that carry on in the same speaker's voice now reach the video requests. 16's
"It's better when it's all over." had been dropped from them, while the captions kept it.

## Round 3: four key frames (from the second review)

These four answer the dramatic questions the projection handles least well: how they touch, when William starts
listening, how they part, and what the encounter costs the man who stays. In that order of value:

1. **Shot 25, C4, the smile goes** (over `p-25-a`, the 50 mm C4 Stranger card, Stranger sheet row 3 column 2).
   After the entry he holds his public face a beat longer; then the mouth relaxes and the eyes lose their social
   brightness, before he looks down. It needs one face, and it can be screened at once: 23, then 24, then 25 in
   cut B.
2. **Shot 6, C1, the brush** (a fresh plate at about 88–90% of 6, between `p-06-b` and `p-06-c`). He's halfway
   into the aisle seat; his coat or upper arm just catches William, who keeps a finger in the book and gives a
   little room. Generate the whole composition, since contact is where separately made cutouts look right apart and
   false together; separate them only if the shot must project live.
3. **Shots 7–9, C2, he heard** (over `p-07-a`, William's reading card, William sheet row 1 column 2, the two-shot
   sheet's lower left). His chin is still over the book and his eyes have moved; the Stranger has finished and
   gives him time. Delivered as William's card, registered.
4. **Shot 22, C8, "Good evening"** (over `p-22-b`, William's leaving card, the seated Stranger). William passes
   sideways in front of the older man, who makes the minimum room. For an instant the coats overlap, and William's
   body hides much of the Stranger. A whole composition, as for 6.

Then: William almost smiling at 19–20 and the Stranger enjoying his own joke at 20 (both, to screen whose face
gets the line); the Stranger half-risen in 5, if 5 survives cut B; and the working ledger in 24.

Faces come as transparent cutouts with the pupils marked and collar, shoulder and book landmarks where visible; the
1600 × 900 open-gate frame is the alignment proof. Cards will need choosing by time within a shot (eyes before
head, a smile fading, halfway into a seat), which the selector doesn't do yet; meanwhile, a frame can be tried as
a whole-shot still in a cut, as the sheets are in cut B.

## What came back (Astra, round 3)

All four came back, scored against their plates (line lift):

- **25, the smile goes:** 0.21. A close-up is mostly face, so there are few lines to keep. It holds the C4 frame,
  and the change is in the face alone, as asked. It's cut B's last image.
- **6, the brush:** two moments, the lean-in to ask (0.40) and halfway into the seat (0.43), both against `p-06-c`.
  Cut B shows them in sequence in the wide.
- **7, he heard:** a cutout edited from William's reading card, the body within noise of it, so it shares its body
  marks. It's a `forced` card: cut B's two-shot uses it from halfway through "I've been watching you".
- **22, "Good evening":** two takes, 0.33 and 0.31. The first is in cut B; the second is kept (`r3-22-b.webp`).

## The three days

**Day 1: the recipe** (calibrate on three shots before spending on 26)

- Shots: 9 (a close-up with a turn), 7 (a 14 s two-shot with dialogue), 18 (the push-in).
- For each, eight variants at once:
  - Seedance 2.5 against 2.0.
  - Start frame only, against start and end frames.
  - The line as an audio reference (speech made first), against native audio, against silent.
  - Draft at 480p, against 720p.
- Measure them all, and pick a recipe per kind of shot (close-up, two-shot, move).
- The same day, make any stills still missing, and speak every line.
- **The fill-in test** (about an hour of generation, alongside the rest): can a generated camera move be
  trusted as more views of the set?
  - Three moves through the empty set (`?empty`), each with start and end frames from known cameras, in
    the Projected pass, and a prompt for a smooth move with nothing else moving:
    - from bay-end to bay-seat, round the table;
    - from the aisle beside the bay, down the aisle (bay-aisle to C1's line);
    - the platform sliding past the window as the train pulls out. This is a sideways move along a still
      scene, the parallax a reconstruction wants. It needs still 6 first, since no photograph holds the
      platform yet.
  - For every fourth frame, solve the camera by fitting it to our geometry (its lines and landmarks, as the
    scorer does), project the frame onto the boxes and meshes, and measure how well frames agree with each
    other along the move. Use the same cross-view edge measure that gave 0.48 against 0.09 chance for E
    against Astra's C2.
  - If agreement holds across the move, the frames become observations. Frames from angles the stills never
    saw fill exactly the gaps that camera moves open up (seat fronts, under the table; shots 6, 18 and 22).
    Only then is a Gaussian splat worth a rented GPU, on credits, for what boxes can't hold: the moquette,
    the real reflections in the glass.
  - If it falls apart within a second of movement, the video's geometry isn't to be trusted, and the stills
    stay the record of the set.

**Day 2: the film**

- Every shot on its recipe, two or three takes each, eight at a time.
- Each take is measured as it lands. A first cut is made from the best take per shot: 2.39:1 extracted, cut
  to the sheet's lengths, next to the blockout.

**Day 3: the fixes, then stop**

- Retakes for the shots that failed.
- Extension where a take is short.
- Edit mode for local fixes (a hand, a glance).
- Final cut and write-up.
- Decide on renewal before the trial ends: cancel auto-renewal, or keep it, knowingly.

## Risks

- **Lip sync from an audio reference is untested.** If it fails on day 1, the fallback is native audio from
  the line in the prompt (the voice won't match from shot to shot). The other fallback is Sync, on credits.
- **Faces drift between shots.** Every request carries both identity crops. Day 1 checks whether that's enough.
- **720p is the ceiling.** The cut is a proof of the film, not its master.
