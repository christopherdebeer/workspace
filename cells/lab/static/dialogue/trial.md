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

1. **The six stills**, made by Sol or Astra as before, over each shot's plates (open gate, 16:9):

   | shot | camera | the still |
   |---|---|---|
   | 1 | C5, 85 mm | Black window glass at night, lights sweeping, the carriage faint in it; William's reflection reading (CU). |
   | 3 | BOOK, 85 mm | William's paperback, his thumb on the first page (ECU, his jacket and knee in shadow behind). |
   | 13 | C5, 50 mm | Both men in the black glass, side by side, a light across their faces (two-shot in the reflection). |
   | 14 | BOOK, 85 mm | The same book, his finger at the top of the first page again. |
   | 24 | NOTE, 85 mm | The Stranger's small leather notebook open on his knee, pen on paper: "Waverley 22:47". |
   | 26 | C6, 50 mm | William alone on the lit platform, seen through the carriage window as it starts to move. He doesn't look back. |

   With these, every shot has a start frame that's a picture. Whatever isn't ready by the trial can be made in it,
   on Nano Banana Pro, which is unlimited.
2. **Cards still missing:** the Stranger standing (end of 5), walking (6), and in the glass (13).
3. **The voices.** Cast William and the Stranger from Higgsfield's preset voices by ear: Fraser, Callum,
   Callan, Archie and Cillian are candidates by name only and need listening to. Every line in the sheet is
   then one speech job each in the trial.
4. **The requests**, one per shot, already written (`trial.json`): start frame, end frame where the shot moves
   (9's turn, 18's push-in, 5, 6, 22, 23), both identity crops, the sheet's "what we see" and its lines.
5. **A clip measure**, to build: the first and last frames of a result scored against the keyframes (the same
   scorer as the plates: lines against chance, landmarks, the cards' body marks for drift), and a phone-size
   contact sheet of every take.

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
