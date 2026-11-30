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
