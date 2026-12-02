# A Dialogue: plan for the generated takes (2026-12-02)

Two lines of work, researched but not started. Probes and evidence are noted; nothing below is built yet.

1. **Performance from takes.** The 26 generated takes become performance references: their motion is measured,
   lifted onto the rig and the heads, and the film's own renderer then plays it from any camera.
2. **A takes ledger.** Every take's inputs, outputs, measures and verdict are recorded in the repo, so any take can be
   understood, reproduced and refined.

## 1. Performance from takes: rotoscope to rig

### Why it's within reach

- **The rig already speaks the trackers' language.** `figure()` (world.ts) returns joints in OpenPose COCO-18 order.
  The blocking is a handful of keyed numbers per man: x, z, yaw, sit, walk, aside, head, bow, and what the hands hold
  (rig.ts `RigPose`). The heads are keyed too: turn, nod, eyes, brows (takes.ts `Key`), attention (`AttentionKey`),
  and smile, lookup and the other face controls (`TRACKS`).
- **We know the camera.** Every take started from a frame rendered through the shot's own camera and lens. The only
  unknown is the creep the model added (1-17 px measured), which is small and solvable against the static set
  (dialogue-solve.mjs already fits a camera to our lines and landmarks).
- **We know the world.** Floor, seats and each man's height are fixed, which settles the scale and depth that make
  monocular capture ambiguous elsewhere.
- **We know who is where.** `state(t)` says which man should be in which seat at any moment, so detections can be
  assigned an identity without guessing.

### Probe (MediaPipe 1.2, on four takes)

| Take | What was tracked | Result |
|---|---|---|
| 63 (shot 6, walk and sit) | body, 2 people | Both men in 76 of 145 frames, one in 53, none in 16. The walk is clean (full skeleton, stride). Once both are seated, limbs swap between them; legs behind seat backs are guessed; small and far away, he isn't found. |
| 53 (shot 5, the rise) | body | One man in 96 of 97 frames. Upper body and hands good (the notebook going into the pocket). Legs out of frame; the last frames (head cut off) degrade. |
| 81 (shot 8, dialogue) | face | All 97 frames. Head yaw turns about 10° during the line; the smile rises at the end (0.1 to 0.57). Jaw opening barely registers at this size. |
| 191 (shot 19, dialogue) | face | All 97 frames. William holds about 45° yaw toward the Stranger. The partial figure at the edge isn't found. |

So: faces are reliable now; bodies are reliable for clear single figures and need identity and occlusion handling
for the seated two-shots; mouths should keep coming from the audio, as they do.

### Pipeline

1. **Camera per frame.** Start from the shot's camera; solve the residual creep per frame against the static set's
   lines and landmarks (dialogue-solve.mjs). This also gives the stabilisation cut G still lacks.
2. **2D tracks.** Per frame: MediaPipe pose (33 points) and face (478 points, blendshapes, head matrix), with
   confidence. Assign each detection to a man from `state(t)` and the segmentation masks; smooth in time (One-Euro);
   drop low-confidence points rather than guess.
3. **Lift to the rig.** Per frame, fit `RigPose` (x, z, yaw, sit, walk, aside, head, bow, hand targets) by minimising
   the reprojection error of the rig's COCO-18 joints against the detections through the solved camera. Priors: bone
   lengths fixed (the rig's proportions), feet on the floor, hips on the seat when seated, smooth motion, the hands on
   their prop. Faces: head yaw and pitch from the face matrix, relative to the camera, become world turn and bow;
   blinks, smiles and brows become face-control tracks.
4. **Reduce to keys.** Fit sparse keyframes to the curves (Douglas-Peucker with a tolerance per channel) so the result
   is ordinary, editable blocking and take keys, marked with their source (`source: 'take 63'`). Hand-authored keys
   stay; each shot chooses.
5. **Retime.** The takes' timing differs from the film's (we measured speech onsets per line); anchor the keys to the
   film's cues the same way cut G anchors the video.
6. **Play from any camera.** The motion is in world space, so one take's performance drives that beat in every cut:
   the walk-and-sit from shot 6 plays in cut C's continuous camera, in the bay cameras, in the plan view. This is the
   payoff: natural motion in the film's own consistent world, with its own faces and its exact sets.
7. **Validate.** Re-render each shot with the fitted rig through the take's camera and compare: joint reprojection
   error, silhouette overlap, the existing continuity bounds (no snaps), then by eye in the film.

### Projection onto the rig (second phase, cautious)

The persistent actor already accepts observations (12 texture slots, the card affine camera). Video frames could join
them, but generated faces drift from the cards' identity (shot 8's Stranger isn't quite the card's), so taking
appearance would undo the identity work. Use takes for motion and for lighting reference; keep appearance from the
cards. Revisit for cloth (the coat's folds as he sits) where identity doesn't apply.

### Limits to plan around

- Seated two-shots: identity swaps and occluded legs. Mitigation: identity from `state(t)`, per-person crops, seat priors.
- Generated physics can be wrong (a too-quick sit, warped hands). Keep motion that passes the continuity bounds; the
  keys stay editable.
- Seedance adds character choices the script doesn't want (smiles, glances). Extract motion, not choices: the face
  tracks are opt-in per shot.
- The trackers are 2D. Depth comes from the priors; anything they can't settle stays hand-keyed.

### Pilot and success criteria

- Body: shot 6 (take 63) and shot 22 (take 222). Head and attention: shots 8, 11 and 19.
- Success: rig reprojection within 10 px at 1280 wide on frames where the tracker is confident; no frame-to-frame
  snap beyond the continuity test's bound; the walk-and-sit plays in cut C and reads as natural in review.

## 2. A takes ledger: inputs, outputs, verdicts

### Where everything is today

| Item | Where | Durable? |
|---|---|---|
| Requests (model, settings, prompt, media IDs) | parc.land facts (`dialogue/gen/board`, `dialogue/gen/queue/*`) | Yes, but outside the repo, and by Higgsfield media ID only |
| Media ID to file mapping (72 uploads) | session scratch (`ids.tsv`) | **No** |
| Blocked-out frames (50 images) and their renderer | session scratch | **No** (regenerable only if the script is saved) |
| Audio guides (10) and their recipe | session scratch | **No** |
| Raw takes with their generated audio (38 clips) | session scratch, Higgsfield CDN URLs | **No** locally; the CDN's retention is unknown |
| Measures (match, drift, flicker, speech onsets) | session scratch; summaries in verdict facts | Partly |
| Tools (measure, voice alignment, mouth timing, upload) | session scratch | **No** |
| Verdicts and learnings | parc.land facts, research.md section 8 | Yes |
| Winners | repo (`take-g*.mp4`, `TAKES_G` in cut.ts: file and speech onsets) | Yes |

The scratch space is reclaimed with the session. The mapping, frames, audio guides, raw clips and tools should be
saved before then (step 0 below).

### The ledger

`static/dialogue/takes.json`, one entry per take, committed:

- **id and lineage:** index, shot, recipe version, `retakeOf` and what changed ("added the Stranger's reference").
- **request:** model, mode, resolution, duration, aspect, generate_audio, prompt (as sent).
- **inputs:** each media with its role, Higgsfield media ID, and its source, which says how to make it again:
  a render (shot, point of the shot, pass, cards on or off, commit), a card (file), or an audio guide (the lines, lead,
  gap and padding).
- **job:** job ID, submitted and finished times, unlimited or credits, result URL.
- **outputs:** raw clip (stored, with its sha256), muted take file in the film.
- **measures:** start and end match, drift, flicker, speech onsets per line.
- **verdict:** winner, provisional, superseded, rejected; notes; superseded by.

`TAKES_G` in cut.ts is then derived from the ledger's winners instead of being written by hand.

### Requests as code

`devtools/dialogue-requests.mjs`: builds each shot's request from the sheet and the rules we learned, so the prompt
is versioned with the film:

- the sheet's columns (what we see, what's said, camera, notes) and the bible's look and its "avoid" list;
- the beats with times (from the blocking's own timing);
- the negatives where the scene needs them ("never turns his head, never smiles");
- both men's references in every single;
- inserts without blocked-out frames where they fail;
- dialogue: the audio guide built from the shot's recordings.

A retake is then a change to the sheet or a per-shot override, not hand-edited JSON. The blocked-out frame renderer
moves into devtools beside dialogue-keys.mjs.

### Storing the bulky parts

- Frames and audio guides are regenerable from the commit and their recipe: store their hashes, not the files.
- Raw clips (about 1-2 MB each): in the cell's data store (`cells.putData`) or a separate branch, referenced by hash
  from the ledger. Not in the main tree.
- Group future jobs in a Higgsfield project folder so the account's history stays navigable.

### In the film's own surfaces

- The Production panel shows, per shot, its takes: thumbnail, verdict, prompt, and the inputs; a toggle compares
  takes in place.
- The shot sheet gets a takes column (the winner and how many tried); the generation table's "Video clips" row
  becomes live.
- The parc.land channel stays the live queue between sessions; a sync script folds its queue and verdict facts into
  the ledger.

## Order of work

0. **Save what's only in scratch:** the media mapping, audio guides, raw clips (with their audio) and the tools, into
   the repo or the cell's data store. Urgent; small.
1. The ledger, backfilled for all 41 jobs from the parc.land facts and the scratch files; `TAKES_G` derived from it.
2. Requests as code; the blocked-out frame renderer in devtools.
3. Stabilisation (per-frame camera solve) for cut G. It's also step 1 of the capture pipeline.
4. The capture pilot: faces on shots 8, 11 and 19 (attention and face tracks), then bodies on shots 6 and 22.
5. Retarget the pilot's motion into cut C; review.
6. Then the rest of the shots, and the Production panel's takes view.
