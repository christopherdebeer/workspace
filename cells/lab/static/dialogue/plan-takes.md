# A Dialogue: plan for the generated takes (2026-12-02)

Two lines of work, researched but not started. Probes and evidence are noted; nothing below is built yet except step 0
(the run's records saved, below). Revised the same day with Astra's critique: the parts taken from it are marked.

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

### Pilot and success criteria (revised with Astra)

**The first test is artistic, not technical: William's smile in shot 19.** Can we recover what makes it work, play it on
our William, and hold on him through "More like an accountant"? Cut B already holds on his close-up there with Astra's
round-3 cards, so the pilot has a ready comparison: does a performance fitted from the footage beat the card frames?

Three versions of the same seconds (Astra's comparison):

| Version | What | What it tells us |
|---|---|---|
| Directed by hand | A few keys marked by eye: when he attends to the Stranger, when the smile becomes readable, its peak, what he holds. | How much a director recovers with a few keys: the baseline a fit must beat. |
| Fitted from the footage | Track the visible face and shoulder landmarks; fit head, eyes and expression over time through the shot camera, his anatomy fixed. | Whether the footage adds what the hand pass misses (the chin before the smile, one corner of the mouth first). |
| Fitted plus projected detail | A small masked patch around the mouth corner and cheek, fading as the angle leaves the source's. | Whether what's missing is in the movement or in the skin. Last, and only if the fit leaves a gap: the generated face isn't our William, and the persistent head's skin is photographic, so a patch risks reading as another man. |

**A prerequisite found in the critique: William's persistent head can't smile yet.** It turns its eyes, closes its lids
and blinks; his expressions (heard, sorry, ex) exist only on his photo cards, and none is a smile (only the Stranger's
C4 card has one). Before any dense tracking, test whether the head can play a smile at all: expression as deformation
of the mesh, or as an observation blended on it.

**Measure in the original take's frames; apply the edit afterwards** (Astra). Cut G enters take 92 at 1.96 s, when
William has already turned, so tracking the screened version would throw away the turn. The same cut loses about
1.1 s before the line in shots 8 and 12. Whether the film shows those turns is an editorial choice (start the shot
earlier, taking time from the shot before; or let the turn play under the line, lips early); the measurements must
not depend on it.

**Solve the carriage before the actor**, and give each observation only the authority it earns (Astra): the order of a
glance, a turn and a smile is reliable; a hidden elbow's depth isn't. Two takes of the same moment are two
performances, not two views of one.

**Whether the tracker resolves subtleties is untested.** The probe read the smile clearly (0.1 to 0.57 on take 81) but
not jaw opening; whether "one corner of the mouth first" stands above the tracker's noise at 1280 wide is the first
thing to check.

**Success** (Astra's test): screen the directed and fitted versions without labels at phone size, from C3 and then from
the C2 two-shot. Can we see when William starts to like him? Can the director delay that moment by half a second and
still believe it? C2 tests whether the performance travels; it can't establish true 3D motion from one view.

**Then** shot 9 (the larger turn, source-to-film timing, continuity into 10, with the directed shot 8 take as the
comparison for his attention), then the body on shot 22 (the order of bag, rise, shoulder turn, knees giving way and
clearance, judged for contact and weight at screening size), then shot 6's brush.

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

The scratch space is reclaimed with the session. **Since saved (step 0):** the mapping, the first requests, the
channel snapshot and the tools are in `devtools/takes/`; the raw clips, frames, references and audio guides are in the
lab cell's data store under `takes/`, listed with their sha256 in `devtools/takes/stored.jsonl`.

### The ledger

`static/dialogue/takes.json`, one entry per take, committed. Astra's refinements, adopted: a written request and an
executed generation are separate records (a draft retake isn't a take until someone generates it); a historical
record says whether it is the exact payload sent or reconstructed from notes, and missing fields stay visible; being
chosen for a cut is separate from being useful as a motion reference (a rejected take can hold the best hand
movement); and, after OpenTimelineIO, the media available is kept apart from the range an edit uses.

- **id and lineage:** index, shot, recipe version, `retakeOf` and what changed ("added the Stranger's reference").
- **request:** model, mode, resolution, duration, aspect, generate_audio, prompt (as sent).
- **inputs:** each media with its role, Higgsfield media ID, and its source, which says how to make it again:
  a render (shot, point of the shot, pass, cards on or off, commit), a card (file), or an audio guide (the lines, lead,
  gap and padding).
- **job:** job ID, submitted and finished times, unlimited or credits, result URL.
- **outputs:** raw clip (stored, with its sha256), muted take file in the film.
- **measures:** start and end match, drift, flicker, speech onsets per line.
- **verdict:** winner, provisional, superseded, rejected; notes; superseded by; separately, its use as a motion reference.
- **edit and performance:** which source frames each cut uses and their mapping to film time and the recorded lines,
  any hold or trim; and the versions of any tracking, corrections or rig animation derived from it, so an approved
  performance leads back through every manual edit to the observed frames.
- **acceptance test** (Astra): open shot 9; see why 91 was superseded; compare the prompts and ordered inputs; play the
  original turn, then the two seconds cut G uses; fork 92, change one direction, and see exactly what the request would
  send.

The screening manifest (`manifest.json`) must list the take files too: today its digest doesn't cover them, so it
can't say which takes a screening used.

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

## Order of work (merged)

0. **Done (2026-12-02): the run's records saved out of the session.** `devtools/takes/`: the channel snapshot
   (76 facts), the first four requests, the media-ID map, the tools, and a manifest of 118 files put in the cell's data
   store (all 38 raw clips with their audio, every frame and reference sent, the audio guides), with sha256.
1. **Done (2026-12-02): the ledger**, backfilled for all 40 requests and 38 jobs (board, queue, messages,
   first-requests.md, the session transcript), exact and reconstructed records marked; `TAKES_G` derived from it
   (`client/dialogue/takes-g.ts`); takes in the screening manifest; the sheet's Takes tab for the shot 9 walkthrough.
2. **Done (2026-12-02): cut G's timing in the takes' own frames**, and the option to start a shot early so a turn can
   play. One alignment function (`takeFrameAt`, cut.ts) for the player and the ledger; the player shows the frame the
   alignment asks for, seeked at its centre; the ledger records each take's stretch in frames and its biggest head turn
   (`devtools/takes/tools/turns.py`). Only shot 9 loses a turn to the alignment (take 92 turns over frames 30-36; cut G
   enters at 47). The option (`?cut=g&lead=9`, "Cut G · Shot 9 starts early" in the Cut menu) enters at frame 18,
   1.21 s sooner, over the end of the Stranger's line; its cost, the Stranger's smile at the end of take 81 (from
   frame 84), is recorded with it. Which one the film uses is the director's choice; the default is unchanged.
3. **Answered (2026-12-02): yes, a small closed smile; the eyes don't join in yet.** The persistent head gains a smile
   channel built like the blink: the mouth's corners drawn up, out and back over 2 cm (the head's own landmarks 61,
   291), and a smile card, his identity card edited in place round the mouth and cheeks, painted where each point now
   is through the card's affine camera. The card comes from the footage, not a new generation: take 191 frame 48 (his
   half-amused smile) registered into a-william-direct by the 478 landmarks, its near half mirrored for the far half
   (the take's face is turned 45°), colour from the card (`devtools/actor/smile.py`). The same image is a `smile`
   control on his relief card (controls.py), so the card can smile too. Front-on it reads as a closed, upturned,
   private smile; at 40° the near corner lifts. Limits: the eyes and cheeks under them don't move (a smile that
   reaches the eyes needs a lower-lid and cheek control, which neither the head nor the card has), and the lower face
   is softer than the card (the take's face is about 200 px wide). Check: `?actor=lab&smile=1` (`&cy=-40` for the
   angle). Nothing in the film uses it yet: that is the pilot (4).
4. **Built (2026-12-02), awaiting the blind screening: the shot 19 pilot.** The persistent head plays a performance
   channel by channel through 19 and 20 (`perf` in takes.ts: head turn and nod, eyes on a target, smile, blink), with
   his card's mouth shapes for the syllable (ex, sorry, from the recorded voice), on his direct card through cut B's C3.
   Three versions: by hand (`19h`, a few keys by eye); fitted from take 191 (`19f`: head, smile, blink frame by frame
   through the edit; the rig's yaw and nod calibrated by rendering it through C3 and measuring it with the same
   landmarker, `devtools/takes/fit.py`); fitted with the take's own mouth and cheeks registered into the card frame by
   frame (`19p`, `smile.py --atlas`), fading to the smile card where the footage ends. Shot 20 has no footage, so all
   three carry on from the same hand keys there. Screenings, lettered at random (key: `devtools/takes/pilot-key.md`):
   `?screening=pilot-a-c3` (b, c), `pilot-a-c2` (the two-shot), `pilot-a-late` (the smile 0.5 s later). Shot 9 waits
   for the verdict: if a fit wins, the same path fits take 92's turn.
5. The body: shot 22, then shot 6.
6. Close the loop: an approved performance drives revised blocking, another camera, or conditioning frames for a
   future generation, each traceable to the observed frames.

How successive rounds of takes become the final edit (the assembly, the choices register, the round, direction, and
when to request, accept or leave a choice open) is designed in [plan-loop.md](plan-loop.md).
