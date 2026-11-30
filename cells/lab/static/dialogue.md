# A Dialogue, blocked out

A previs of *A Dialogue*, a two-hander written in 2009: on a night train into Edinburgh, a
stranger sits down beside William and starts a conversation that William would rather not have.
Here it is in plain boxes, so the plan can be checked before any picture is generated: the
carriage, both men, the blocking, the 27 shots cut from the planned camera positions at their
lenses and lengths (2:24; 2:19 as the sheet has it), and the dialogue as closed captions.

It is built from the script, the production sheet (the shot list with its Pass and From columns
and camera numbers, the generation plan, the Bible and the references) and the carriage plan, an
overhead drawing with seven numbered camera positions. All of it travels with the film.
It doesn't try to look like the film. The point is geometry: what each camera can actually see,
where each man is, when the platform arrives, what the glass reflects.

![The Stranger sits down (shot 6, C1)](dialogue/v-sits.jpg)
![The two-shot (shot 7, C2, 35mm)](dialogue/v-two-shot.jpg)

## What the blockout found

Built to the plan, several shots don't come out as the sheet describes them. The sheet stays
verbatim (`sheet.ts`). The changes the blockout proposes sit over it in `revisions.ts`, each with
the measurement behind it, and the film plays them. **Revised**, at the top, plays the sheet as
written instead (`?rev=0`), and the sheet's **Revisions** tab lists them all.

- **The lens rule doesn't fit the bay.** C2, C3, C4 and C7 are on the facing seats, 1.3–1.4 m
  from the faces. On a full-frame sensor cropped to 2.39:1, the Bible's 85mm close-up frames
  0.25 m there (an extreme close-up) and its 50mm medium close-up frames 0.42 m (a close-up).
  Revised: one lens wider in the bay (35mm for two-shots and medium close-ups, 50mm for close-ups).

![A close-up as written (shot 9, C3, 85mm)](dialogue/v-cu-written.jpg)
![Revised (50mm)](dialogue/v-cu-revised.jpg)

- **Shot 7's window isn't behind them.** From C2 the window is at William's shoulder. Only the
  wording changes, so that it doesn't send a generation the wrong way.
- **Shot 22 loses William from C2.** He is out of frame as soon as he stands. Revised: a new
  position, C8, over the aisle seat a bay forward: both men in a medium shot, and William comes up
  the aisle to pass camera left.

![William leaving, as written (shot 22, C2)](dialogue/v-exit-written.jpg)
![Revised (C8)](dialogue/v-exit-revised.jpg)

- **Shot 26 wipes past William rather than leaving him.** Looking straight out, he slides out of
  the frame 2.5 s into the 6 s shot, and C6 sat inside the Stranger's head, which made the ending
  his point of view. Revised: C6 in the empty front bay, its lens against the glass, turned 70°
  back, with William five metres back along the platform. He stays on the same line of sight and
  gets smaller, from a medium shot to a full figure.

![The platform, as written (shot 26, C6)](dialogue/v-platform-written.jpg)
![Revised (C6 in the front bay)](dialogue/v-platform-revised.jpg)

- **The arrival was an emergency stop**: 65 km/h to nothing within shot 21 is 3.6 m/s². Revised:
  the cut into 21 skips time, and the train brakes at 1 m/s² from 29 km/h, stopping 3 s into
  shot 22 while William gets up.
- **Two shots are too short for their lines.** Shot 10 had 28 words in 8 s; shot 18, the ledger
  line, 27 words and three pauses in 10 s. Revised: 11 s and 12 s (2:24 in all).

`node cells/lab/devtools/dialogue.test.mjs` checks all of this without a page. For every shot it
places the subject in the camera across the shot and names the framing from the frame's height
at the subject (extreme close-up under 0.3 m, close-up under 0.48, medium close-up under 0.75,
medium under 1.3). It also checks the subject stays in frame and isn't hidden by the carriage,
that the train brakes as a train can, and that no line needs more than three words a second.
It prints both versions side by side; only the revised film has to pass.

## What's in it

- **The carriage** (`world.ts`): four-seat bays either side of the aisle, a table in each, a vestibule with doors
  at the front, racks, light strips, windows. Metres; +x is the direction of travel, +z William's
  window and the platform side.
- **The two men and two passengers**, eight boxes each, posed between sitting and standing, with a
  stride. William (navy) sits facing forward in the third bay's window seat. The Stranger
  (charcoal, as the wardrobe has him) starts one bay back across the aisle, closes his notebook
  (oxblood, the film's one warm colour), stands in shot 5, walks up the aisle and sits beside
  William in shot 6. In shot 22 William packs his book into his rucksack and gets past the
  Stranger, who turns his knees aside, then heads for the doors. From shot 24 he is on the
  platform.
- **The train**: steady at about 65 km/h, lights passing outside from the front of the train to the
  back, slowing into Waverley over shot 21, stopped through 25 (the platform-side doors open in
  23), pulling away in 26.
- **The cameras** (`CAMS`): C1 to C7 where the plan puts them, plus the two inserts, each at its
  shot's lens on a full-frame sensor cropped to 2.39:1. Shot 18 pushes in. Revised, C6 moves and
  C8 is added (above).
- **Reflections**: the window panes are drawn into a stencil, and the carriage, mirrored in each
  wall, is added through them at its own brightness, strongly against the night and faintly once
  the lit platform is outside. That's what shots 1, 13 and 26 depend on: both men's reflections
  have to be there, and they are without being boosted.
- **The beats** (`BEATS` in `world.ts`): the blocking is timed to named beats (the Stranger stands,
  sits, they talk, the arrival, William leaves, the doors…), each pointing at the shot list row that
  plays it. If the sheet reorders its shots, that table is the one place to change.

![Both of them in the glass (shot 13, C5)](dialogue/v-glass.jpg)
![The ledger line, pushed in (shot 18, C4)](dialogue/v-ledger.jpg)

## Plates: the film as conditioning

The blockout is the geometry the film's pictures are generated over. Every shot is rendered as
**plates**: one moment through one camera, in six passes of the same pixels. A plate also has a
manifest entry saying exactly what it shows, so whoever generates the pictures (Sol, Astra) can
read it without the source.

![Shot 7, the blockout as drawn](dialogue/p-07-a-beauty.jpg)
![Depth](dialogue/p-07-a-depth.png)
![Normals](dialogue/p-07-a-normal.png)

![Line art](dialogue/p-07-a-lines.png)
![Object IDs](dialogue/p-07-a-ids.png)
![Pose](dialogue/p-07-a-pose.png)

- **beauty**: the blockout as drawn. For layout, not for look.
- **depth**: inverse depth along the camera's axis, near white. Each plate's `depthRange` is set
  from a little short of the nearest person in it, so the people and the bay use the grey range.
- **normal**: camera-space normals (red right, green up, blue toward the camera).
- **lines**: every box's edges, black on white, hidden lines removed.
- **ids**: one flat colour per class (wall, window, seat, table, rack, light, door, William and his
  head, the Stranger and his head, the book, the notebook, the rucksack, the platform…). The
  legend is in the manifest.
- **pose**: OpenPose COCO-18 skeletons for everyone in view. Joints the carriage hides are left
  out, so a man behind a seat back is a head and shoulders.

In the two shots in the window glass (1 and 13), every pass shows what the glass shows: inside the
panes, the carriage as reflected, at its apparent depth and with its own classes. Both men are
there, as skeletons too, with their sides swapped as a mirror swaps them.

![Shot 13: depth of what the glass shows](dialogue/p-13-a-depth.png)
![Shot 13: what is where in the glass](dialogue/p-13-a-ids.png)

**The set** is plated as well: every camera of the plan through the empty carriage, plus three
survey cameras round the bay the two men sit in. It has facing seats and a table between them,
from the wall to the aisle seat's edge, with their knees under it. The tables changed the blocking
in two places: the Stranger lowers himself into his seat sideways from the aisle, and William
edges out along the gap between his seat and the table.

![The bay from the aisle a bay forward](dialogue/s-bay-end-beauty.jpg)
![The same, object IDs](dialogue/s-bay-end-ids.png)

**Reading them.** The manifest is `plates.json`, at a stable address:
`https://c15r-lab.on.parc.land/dialogue/a/plates.json`. Every file it names is beside it, at
`/dialogue/a/<file>`, for example `/dialogue/a/p-13-a-depth.png`. Shot plates are
`p-<shot>-<key>-<pass>`; set plates are `s-<camera>-<pass>`. Images are 1280 × 536: PNG, and JPG
for beauty. Each plate entry has:

- **camera**: eye, target, lens, field of view, `view` and `projection` matrices
  (column-major), and intrinsics in the plate's pixels;
- **sheet**: the shot as played (setup, camera, what we see, the lines, the notes, the revisions
  that touch it);
- **windows**: whether the glass is a surface (night) or seen through (the lit platform);
- **subjects**: everyone in view, with their framing, head position, and 18 keypoints in pixels
  and in the world, each marked seen or hidden.

`conventions` in the manifest spells out every encoding. In the page, **Pass** (or `g`, or
`?pass=depth|normal|lines|ids|pose`) shows the passes live through the shot's camera.
`?plate` gives the picture alone at one pixel per pixel, `?empty` the set alone, and
`?cam=C3` or `?eye=x,y,z&target=x,y,z&mm=24` a camera of your own.
`node cells/lab/devtools/dialogue-plates.mjs` makes the plates from `client/dialogue/plates.mjs`,
which lists which moments of which shots, and the survey cameras.

**Open gate, faces, landmarks.** The first generations kept the look but not the geometry. They came
back at 16:9, and with the two men facing away from a camera that faces them: a head that is a cube
doesn't say which way it faces. So there is a second set of plates, kept beside the first:

- **16:9** (`-169`, 1600 × 900): the film's lens, camera and centre, with the same horizontal field
  of view. Only the vertical view is extended, so the 2.39:1 frame is a band inside it
  (`film.extraction`). `guide-169.png` marks that band on a transparent ground, to check a result
  against. It isn't for the generator, and the plates themselves carry no marks.
- **Faces**: every head has a nose block on its front, with its own classes in the object-ID pass
  (`william-face`, `stranger-face`). Each person in the manifest also has a `facing` field, the angle
  from the camera and the words for it in the picture's terms ("facing the camera, the head turned a
  little to frame right"), ready to quote in a prompt.
- **Landmarks**: the corners of the bay the men sit in (the table top, the window, the seat-back tops
  and the division between each pair), projected into every plate they fall in.

Its manifest is `/dialogue/a/plates-169.json`. The first set (`plates.json`, 2.39:1, no faces) stays
as it was, as the control.

**Scoring what comes back.** `node cells/lab/devtools/dialogue-score.mjs <plate> <image>…` brings
each image to the plate's size; if the aspect differs, it tries both centre-cropping and stretching.
It reports:

- **lines**: the share of the plate's line art that lands near an edge in the image, against
  chance (the same lines shifted a quarter of the way across and down) and the lift between them.
  A plate's own render scores a lift of 0.54–0.64 against itself, and an unrelated one about 0.06.
  The first six generations scored 0.03–0.14, and −0.09 for the shot in the glass.
- **landmarks** (`--landmarks=marks.json`): where an image puts each named landmark, marked by hand
  or by a detector, against where the plate has it.
- **silhouettes** (`--mask=table:mask.png`): a segmenter's mask of an object, against that class in
  the plate's object IDs, as IoU.

**Projection: the photographs as observations of the set.** Given only aspect-matched plates (the
second round), the generator kept their geometry. Test A's table lands at IoU 0.88, with its corners
8 px out on average. That makes the photographs usable as observations of the set: each was taken
through a known camera, so it can be projected back onto the carriage through that camera
(`projections.ts`, `?project=bay-end-a`). Each surface that camera saw, unobstructed and facing it,
takes the photograph's colour; what it didn't see is striped. The windows keep their own rendered
reflections, now of the projected carriage. Then the camera moves (`?move=right,up,back` in metres,
`?around=degrees`), and `?coverage` shows what the photograph covers.

![A generated photograph, projected back](dialogue/v-proj-source.jpg)
![40 cm to the right](dialogue/v-proj-right.jpg)

![Swung 35° round the table](dialogue/v-proj-around.jpg)
![What it covers, from there](dialogue/v-proj-coverage.jpg)

In the page, **Pass** (or `g`, or `?pass=projected`) puts every photograph made over the current
geometry onto the carriage at once, up to four, seen through whatever camera is in use: a shot's
camera as the film plays, or orbit. Each surface takes the photograph that saw it most squarely
and from nearest; the people stay blockout over them. **Coverage**, the next pass, shows what the
photographs reach.

**Sources**, the pass after Projected, colours each surface by the photograph it takes (a key
names them; grey where none saw it). It tells a fault inside one photograph from a handover between
two, which look the same in the coverage view. Coverage and Sources count the carriage only: the
people, the glass and what's outside are drawn flat blue, to be left out. `?obs=a,b` projects just
those photographs; `?pick=view` chooses, for a surface several saw, the photograph taken from
nearest the camera now (so each reproduces exactly from its own camera) instead of the squarest
and nearest; `?own=panel` gives each upholstered part of a seat one photograph, the one that sees
most of it, so its weave doesn't change halfway across.
`node cells/lab/devtools/dialogue-sources.mjs <shot> <u> <set> <set+one>` renders the Sources pass
with and without a photograph and counts what it adds and what it takes over.

Astra's C1 photograph, the aisle wide, came out about 2% wide and 24 px left and 8 px up of its
plate (line lift 0.29). Registered by that single similarity transform its lift is 0.45, the best
yet; the registered image is the one projected (`c1-astra`). In shot 6, the wide from C1, it takes
the carriage in frame from 14% covered (E and C2) to 99.5%: 86% is new, and it takes over 0.9% from
the others, or 11% with `?pick=view`. In shot 7 it changes almost nothing (0.2% new).

`node cells/lab/devtools/dialogue-project.mjs` renders the moves and measures coverage, the share
of visible carriage the photograph covers. Seen from its own camera, the projection matches the
photograph (mean difference 8/255, mostly the windows and JPEG):

| move | covered |
|---|---|
| none (its own camera) | 99% |
| 15 cm right | 89% |
| 50 cm forward | 87% |
| 15° round the table | 78% |
| 40 cm right | 73% |
| 35° round | 60% |
| 40 cm down | 49% |
| from C2 | 49% |
| 60° round | 29% |

What it shows: small moves (up to 15 cm or 15°) hold up. Beyond them, the photograph and the boxes
disagree where the boxes are too crude. The photographed table's edge sits a few pixels off the
box's, so slivers of table land on the cushion behind it, and the seat backs' rounded tops smear
down square sides. The holes are the places this
camera never saw: the seat fronts, under the table, the backs of seats. The light baked into the
photograph stays put, which is right for a carriage lit by fixed strips. A specular highlight
would not stay right; image A has little, but tests B and D have more.

**The second geometry.** The projection showed where boxes were too crude, and the generator copied
their crudeness whenever it obeyed them. So the furniture is now real forms (`meshes.ts`, the
default; `?geo=1` gives the boxes):

- **Seats**: a tapered moulded base; a crowned cushion with rolled edges; a plastic shell with an
  upholstered pad inside it (the panel line between them), reclined 5°, with a lumbar curve.
- **Table**: rounded corners, a bullnose edge, on a wall plate and gusset.
- **Windows**: a moulded surround round a rounded opening, the recess back to the glass, and the seal.
- **Walls and racks**: the cove where wall meets ceiling, panel seams and skirting, and the racks'
  front rail with a bracket at each post.

They change silhouettes, occlusion and the way light falls; the materials stay plain on purpose, so
the generated photographs have to supply weave, grain and wear. Every pass draws them: line art draws
each mesh's creases and, from the camera, its silhouettes, and the object IDs give the surrounds a
class of their own (`window-surround`). The people are still boxes.

Its plates are the open-gate set again, tagged `-g2` (`/dialogue/a/plates-169-g2.json`). The box
plates (`plates-169.json`) and the first plates (`plates.json`) are unchanged, as controls. Image A
was generated over boxes, and projected onto the second geometry it is no better (the same coverage
at every move) and wrong in new ways, the photograph's square seats against the contoured ones. An
observation belongs to the geometry it was generated over.

The first photograph made over the second geometry is Astra's, of the empty C2 plate
(`?project=c2-astra`). It has the best line lift of any generation so far: 0.35, against 0.22 for
the box plate of the same view. Projected back, it covers 99% from its own camera. Through the
cameras that share C2's seat it covers 95% at C3, 82% at C4 and 96% at C5. At C3 and C4 the
missing parts are strips at the edges: a window's lower corner, and the sides of the aisle seats.
C5 is a different case: what it lacks is mostly in the glass. It looks at the window, and the
carriage the window reflects is a side C2 never saw. So one generated background could serve most
of the shots from the facing seats (4, 8–12, 15–20, 23 and 25). The reflections need observations of
their own, taken from the camera mirrored in the glass.

Test E is the second geometry's beauty pass edited directly into a photograph
(`?project=bay-end-e`). The second round's four tests, measured the same way (the table segmented
by GrabCut within a tight band around the plate's own):

| test | geometry | line lift | table IoU | table corners, mean |
|---|---|---|---|---|
| A, beauty reference | boxes | 0.28 | 0.88 | 7.9 px |
| B, beauty, depth, lines | boxes | 0.36 | 0.86 | 8.0 px |
| D, direct edit | boxes | 0.38 | 0.89 | 11.2 px |
| E, direct edit | real forms | 0.41 | 0.89 | 10.3 px |

The table no longer separates them; the lines do, and E is the best. Projected back, its coverage
is the same as A's at every move, as it must be, since coverage depends only on the geometry and
the camera. But the projection holds together. At 40 cm no slivers of table land on the cushions,
and at 35° the seats keep their shells and pads, where A's smear.

**Across views.** E and Astra's C2 photograph are two generations over the same geometry, and both
see the front of William's pair of seats. E projected into C2's camera covers 40% of that picture.
There, 48% of its edges fall within 6 px of an edge in Astra's photograph, against 9% by chance:
the two agree on where things are. They don't agree on what they look like. E's moquette is a light
flecked pattern and Astra's a plain dark weave, and E is brighter (L 59 against 54; the lightness
correlates at 0.64). Geometry is consistent across generations; appearance isn't, which is the case
for generating materials once and rendering them, Sol's second workflow.

**Actors as cutouts.** The simplest actor is a photographed cutout, and it is the baseline anything
more (a fitted face proxy, hair splats) has to beat. Astra made two RGBA plates of William from his
casting sheet (`actors.ts`): the direct C2 view, and a view from the window side for C5's view of him
in the glass. In the Projected pass (or with `?cards`) each stands in for his blockout and his book
as a card at his head's depth, registered by its two eyes onto where the scene puts his. The
window plate is drawn in the glass: flipped as a reflection is, mapped onto his eyes mirrored in the
window plane, inside the panes, and as faint as the rest of the reflection. A card is used only
where he is seated and the camera, or its mirror, is within 40° of the angle the plate was made
from.

The angles the plates have to match, in William's own frame, at eye level in each case:

| shot | camera | distance | from his face | from his body | his head |
|---|---|---|---|---|---|
| 7 | C2 | 1.42 m | 11° to his left | 11° to his left | forward |
| 9 | C3 | 1.39 m | 23° to his right | straight on | turned 24° toward the Stranger |
| 13 | C5 mirrored to z 1.80 | 1.58 m | 52° to his right | 28° to his right | turned 24° toward the Stranger |

So the glass needs his right cheek and ear from 52° round, in the beat where he has turned to the
Stranger, not the one where he reads.

Astra's second pair is that turn: eyes lifted to the Stranger, lips parted, the paperback open,
one plate for C3 (23° round) and one from the window side (52°). Plates now carry their beat, and
the blocking picks it: the reading plate while his head is forward (shots 7, 8), the turned plates
once he has turned (9 to 20, the glass in 13). A card is kept upright, scaled by the eyes' spacing
and placed by their midpoint: a photographed head tilts, the blockout's eyes are level, and
matching them would tilt the whole man.

The eyeline the turn has to find: the Stranger's eyes are 0.50–0.52 m from William's and 2° above
them (shots 9, 13, 15; on screen within 2° of level). Both turned plates lift his gaze more than that,
by eye 10–15°, which at that distance lands at the Stranger's hairline. Either the plates' gaze
comes down, or the Stranger sits taller (an early-sixties man of some height, which the blocking,
giving both men the same body, doesn't yet say).

The Stranger has a card too, from R02 for the C2 two-shot: empty hands, lips slightly parted, his
attention on William at screen left. It plays any beat, so it stands in for him in shot 7 (“So what
you reading, eh?”) and opposite the turned William in 15, and in C4's singles, where the camera is as
near straight on. With both men photographic, the cut from 9 (William's close-up, the Stranger out of
frame) to 15 (both faces) shows where his look lands; by eye, at the Stranger's brow.

**Keeping his seat.** Registered by its eyes, the turned card came out 35% bigger than the reading
one: the reading plate's pupils are 118 px apart and the turned plate's 88 px, along a sloping eye
line, for the same target. Turning his face enlarged his coat. But the turned C3 plate was edited
from the reading one: its jacket, hands and book match the reading plate's to 0.2 px. So plates now
carry body marks (the collar's base, both shoulders, the book's spine), and a plate that has them
is registered by its body. Shot 7 is the reference: there the reading plate, placed by its eyes,
fixes where those marks are in William's own frame. Any plate with body marks is then scaled and
placed to put its marks there, through whatever camera, and the photographed head goes where the
photograph has it. `?beat=reading|turned` forces a beat; `?reg=eyes` restores eye registration;
`node cells/lab/devtools/dialogue-beats.mjs <shot> <u>` renders both beats at one instant under
both registrations and measures the drift.

| shot | eye registration: turned ÷ reading | body moves between beats | by the body |
|---|---|---|---|
| 15 (C2) | ×1.35 | collar 127 px, spine 196–240 px | ×1.00, 0 px |
| 9 (C3) | ×1.35 | collar 167 px, spine 258–316 px | ×1.00, 0 px |

The body scale agrees with shot 7's eye scale to 2% in shot 15. In shot 9 it is 10% bigger than eye
registration gave. That is right: there his head is turned 24°, which narrowed the blockout's eyes
by about cos 24°, and eye registration shrank the man to match. With the body registered, the turned
head lands 0.5–0.6 eye spans from the scene's: about 1.7 cm aside and 4 cm up, the lift the
photograph has and the blockout's head doesn't. Head and body from the same photograph agree. A
split between them is only needed when they come from different photographs, or a beat moves the
head without a plate for it.

The limits: the people are eight boxes each, so their silhouettes, normals and lines are boxes.
The pose is worked out from those boxes, and is right in its joints' places rather than their
detail. Lines are one pixel wide. Use the plates for where things are and how big they are in
frame, not for their shapes.

## The sheet

Everything in the production sheet is here, verbatim (`sheet.ts`), and the film plays from it:
`shots.ts` reads each shot's setup, length, camera number, what we see, notes, dialogue and sound
from the Shot list rows, and takes the lens from the Bible's rule (wides on 35mm, mediums and
two-shots on 50mm, close-ups on 85mm). **Sheet** opens it beside the film:

- **This shot**: every column of its row (setup, camera, secs, pass, from, shot?, what we see,
  dialogue and sound, notes), its step in the generation plan, the Bible entries that name it, and
  what the blockout adds that the sheet doesn't have (the lens, and where the camera is, in metres).
- **Shot list**: all 27 rows, every column; tap a shot to go to it.
- **Generation**: the 22 steps in six passes, from the casting references to the video clips.
- **Bible**: all 26 entries, each with its description, continuity and what to avoid.
- **References**: the 12 films and what to take from each, or steer clear of.
- **Script**: the 2009 first draft, as written.
- **Revisions**: what the blockout changes, the sheet's words beside its own, and why.

![This shot’s row, on a phone](dialogue/v-sheet.jpg)
![The revisions](dialogue/v-revisions.jpg)

## Views

- **Shot**: the picture at 2.39:1, with the plan beside it (or under it, on a phone), the active
  camera in orange.
- **Plan**: the carriage from above, as the plan drawing has it, with every camera's view as a
  wedge.
- **Orbit**: drag to turn and pinch or scroll to zoom round the whole carriage, with every camera's
  frustum. It shows plainly that C2–C5 are all on the seat facing the men: one position, in effect.

![The plan](dialogue/v-plan.jpg)
![Orbit](dialogue/v-orbit.jpg)

Keys: space plays and pauses, ← and → step a shot, `c` captions, `v` the next view, `p` the plan
inset, `s` the sheet, `g` the next pass.

## The address

`?t=` seconds or `?shot=` a shot number to start at · `?view=shot|plan|orbit` · `?cc=0` no
captions · `?plan=0` no plan inset · `?sheet=shot|list|gen|bible|refs|script|rev` the sheet open
at a tab · `?rev=0` the sheet as written · `?paused` · `?preview` the lab's card.
`window.__dialogue` (`t`, `shot`, `seek`, `at(n, u)`, `play`, `pause`, `view`, `sheet`,
`revised`) is for a harness. The pictures here are made by `node cells/lab/views.mjs dialogue`
from `client/dialogue/views.mjs`.

## Watching it

The page opens as a film: **A Dialogue**, the cut, and Play.
- **Choose a cut** from the menu at the top. Each is listed with what it does:
  - Cut A · Original edit
  - Cut B · Stranger ending
  - Cut B · Platform ending
  - Cut B · Direct to platform
  - Cut C · Continuous take

  Opening the menu leaves playback alone; choosing another cut plays it from the beginning. Links with `?cut=` still
  open their cut.
- **Below the picture:** Play, the scrubber (arrow keys move it five seconds, page keys thirty), Sound (all sound off
  and back, m), captions (c) and Fullscreen (f).
  - On an iPhone, which allows fullscreen only for video, it's **Theatre**: the title away and the picture as large
    as the screen allows, with Exit theatre in the corner.
- **While it plays,** the controls fade after three seconds; a tap brings them back without pausing. The picture is
  a fixed 2.39:1 rectangle fitted to the window: controls lie over it or in its letterbox, so it never changes size
  when they come and go, and rotating the phone keeps the cut, the moment and the sound.
- **The title stays up** until the photographs and the cards have loaded, so the first frame is the film's.

**Production** (top right) holds the tools, grouped:
- **Camera:** film camera, overhead plan, free orbit (w), and the carriage plan beside the film (p; off by default,
  `?plan=1` to share it).
- **Performance:** takes (j), heads and handheld (h), the cast (v).
- **Image:** the render passes (g).
- **Script:** the production sheet (s), the sheet as written or revised, this readme.
- **Shots:** previous and next (← →).

With it open, the timeline shows the shots in their colours; closed, it's a plain scrubber, so cut C shows no cuts.

## Research

Two tracks, written up in [research.md](dialogue/research.md):

- **Directing the voices.** What the platform's speech models offer beyond lines read cold: whole exchanges in one
  generation, direction per line, a performance re-voiced.
- **Depth to relief.** Monocular depth of a card can't carry the room's scale, but anchored to the rig it holds a
  face's shape to about 3 cm, and survives sideways moves and the push in. Relief cards are the next step;
  splats and parametric bodies are critiqued.

## Cut B

A second cut, from the review of the first against the 2009 draft (`cut.ts`; `?cut=b`, `&end=platform`, or the
**Cut** button, or `k`, to step through cut A, cut B ending on the Stranger, and cut B ending on the platform). A cut
is an edit decision list over the revised film's own timeline. Each clip is a span of it, through its own shot's
camera or another, at its own speed or held longer. So the blocking, the voices, the carriage's sound and the
captions stay where they were said, whatever the order.

- **It keeps cut A's opening, held longer:** the black glass (8 s) and the nearly empty carriage with the Stranger
  watching William from across it (9 s). A held clip plays its stretch of the film slower, while the train's
  clatter keeps the train's own pace in real time.
- **Then close to the brush.** The book, William, then the wide: the Stranger walks up, leans in to ask, and
  lowers himself into the seat beside William with every other seat empty. These are Astra's round 3 frames, over
  the C1 plates. The review's "appalling in a completely ordinary way" is the empty seats and the choice in one
  picture.
- **"I've been watching you" stays in the two-shot.** Halfway through the line Astra's "he heard" card takes over
  from William's reading card: his eyes go to the Stranger, and the chin, book and hands stay. It was edited from
  the reading card and registers exactly over it. His head goes after, on the cut to 9. A clip can now name the
  cards it uses, from a point in it (`cards`): the first choice of card by time, not by angle.
- **"I can imagine" plays on William.**
- **His going back to the page is held five seconds**, long enough to be rude.
- **The ledger speech plays over William's face**, not on the twelve-second push in to the Stranger.
- **"More like an accountant" stays on William**, who likes the man despite himself and looks back at the page
  smiling.
- **"Good evening"** is Astra's whole composition: William squeezing past, his body hiding the man who owes him
  the apology.
- **Two endings.** Ending on the Stranger (2:27), as the draft does: alone after the entry, his public face a beat longer, then
  Astra's frame, the smile gone and the eyes not yet down. Ending on the platform (2:30): the train leaves William behind.

In the Projected pass, cut B's clips show **Sol's performance frames** (`pf-*.webp`: William, the Stranger and the
two-shot, cut from three contact sheets) in sequence over the line, each fading in over the one before. These
are whole frames, not cards. In the brush clip the Stranger is still a block figure: no card holds a man sitting
down, and that's the first of the next frames asked for.

## Cards in the room

**A card sits in the room, not on top of it.** Cards are depth-tested at the head, so a seat back in front of a
man hides him. But drawing the carriage reflected in the window glass cleared the whole depth buffer, so every card
landed on top of everything. The carriage's depth is now laid down again just before the cards. In the wides (2,
6, 21) only heads and shoulders show above the seat backs, as from a real camera at the front of a real carriage.
In 22 the seat back in the foreground hides William's legs as he passes.

**The glass shows a room, not a double exposure.** A reflection adds light, and the reflected carriage, the
reflected men and any card in the glass were each added in turn, so the seats behind a man showed through his face
(1 and 13; the blockout's glass too). Each pane now gets a fresh depth. First the depth alone of the whole
reflected room is drawn, cards in the glass included at their heads' depth; then its light is added, each pixel
only from what's frontmost. A man in the glass now hides what's behind him, as he would. (`?stills=0` shows the
projection where a made still would otherwise cover it, as in 1 and 13.)

**Standing cards are scaled by height.** They're scaled by the distance from the eyes to the ankles (`feet` in
`actors.ts`), not by the spacing of the eyes, which on a turned face is a few pixels. William leaving (22) had
come out half his size and floating over the Stranger. Now he stands in front of him at full height, as in Astra's
frame.

**Cards in relief.** Every card now has depth (`rd-*.png`, baked by `devtools/relief/bake.py`): William reading
(which "he heard" shares), William turned, William leaving, the Stranger in C2, in C4 and standing, and William in
the glass, reading and turned. Most come from Sol and Astra's maps. The Stranger in C2 and the two glass cards come
from Depth Anything V2, run here and calibrated on the cards it agrees with (research.md, 2e). Each is drawn as a grid rather than a flat quad:
1. The card is placed exactly as before, registered by its eyes, body or feet, but through the shot's own camera at
   that moment.
2. Each point is taken out along that camera's ray to the eyes' depth plus its own depth relative to the eyes.
3. It's drawn through the camera as it is now.

From the shot's camera it's the flat card, pixel for pixel. It also has its own depth: a seat back or a knee hides
per pixel, not at one depth for the whole head. When the camera moves (the ride, the push in 18, a free camera),
it has its own parallax. The push ends where the flat card does, because the placement is still made every frame
and only the shape is added. `?relief=0` draws the flat cards; `?relief=2` doubles the depth, to see it. The cards
in the glass are relief too, placed on William mirrored in the window.

**Depth in a held shot** (the Depth button, `h`). A held shot barely moves the camera relative to the men: the
ride's shake is 2–3 mm, the rest is turning on the spot. So a relief card's depth showed there only as occlusion,
its parallax under a pixel. There are two ways to show it, cycled by the button: Still, Heads (the default),
Handheld, and both.
- **Heads:** each relief card's head moves a little on its neck. It drifts slowly in turn (about ±1.5°) and nod
  (about ±1°), and the turn leans with the train's sway. The card's grid bends between the collar and the ears, so
  the book and the body stay put. At 1.3 m that moves a nose 3–4 px against the ears. `?heads=2` doubles it.
- **Handheld** (`?ride=handheld`): the camera floats as if held, on top of the train's shake: about a centimetre
  across and up, half that in and out, and a quarter of a degree of pan and tilt. The relief is made from the
  shot's still camera and drawn through the floating one, so faces and books shift against what's behind them.

## The voices

The film opens paused on the Projected pass. Press Play: browsers only start sound from a person's own tap, and
that first tap unlocks it (one Web Audio context, every take decoded up front; `?play` starts moving at once, silent
until a tap). The film speaks where it has recordings (`voice.ts`, `voices.json`). Each part is cast from its shortlist:
`?william=desmond&stranger=cillian`, or the **Voices** button (or `v`) to step through every pairing and then
off. While the film plays, a cue whose line has a take in the cast voice speaks it from the cue's start. A line
the captions break into sentences (6, 22) plays once, from its first sentence. Lines with no take stay captions
only, and `?voice=0` turns the voices off. Plates are always silent.

**The cast (2026-11-29): William is Bob, the Stranger is Brooks.** The whole script is recorded in their voices:
26 lines and the station announcement, in a female preset, Isla, chosen by name and not yet heard. The player opens
with that cast. The Voices button still steps through the audition pairings, which have six lines each.

Every take is **tightened for the cut**: silences inside a line capped at 0.38 s, 60 ms of air kept at each end.
The voice engine holds long silences at every "...". The recordings as made are kept beside them (`raw` in
`voices.json`). Each take is found in **its own shot**: William says "Sorry" in 7, 13 and 15, and found by its
words alone every "Sorry" went to 7.

**The voices set the pace.** With the lines as said, shots 6, 11, 15 and 19 were too short: the two lines in 6
overlapped, and William's 3.3 s line didn't fit in 11's 3 s. They're lengthened (see Revisions), and the film runs
2:29. `devtools/dialogue-voices.mjs` places every take as the player does and fails if a line has no cue,
overlaps the next line, or runs more than half a second past its cut. Half a second carried into the next shot
is an ordinary L-cut, as in 15 into 16.

## The rig

The two men are skeletons now, not eight boxes (`rig.ts`). The proportions are real fractions of standing height,
from Drillis and Contini's segment lengths: William is 1.78 m, the Stranger 1.81, the passengers 1.75. A pelvis,
lower and upper back, neck and head; upper arms, forearms and hands; thighs, shins and feet. Each bone is a box
along it, turned in any direction: the renderer's boxes now carry a full orientation (a quaternion) where they
had only a turn about the vertical.

- **Legs and trunk** are posed by angles: seated at 80° at the hip and 86° at the knee, the hip joints 57 cm up
  on a 51 cm cushion (a measured seated eye height); a stride while walking; leaning forward through the rise as
  he stands.
- **Hands go where they hold something**, and the arms reach them by two-bone IK, the elbows dropping down and
  out:
  - William's paperback is open in his hands;
  - the Stranger's notebook is in his hands as he pockets it, open on his right knee to write, lowered to his
    lap after;
  - otherwise palms on thighs, or at his sides swinging with the stride.
- **Keypoints** (COCO-18, for the pose pass and the cards) come from the skeleton itself, not guessed from boxes.

**The book.** As blocked out it was a 17 × 24 × 3 cm slab lying flat at the height of his lap. That's a bigger
book than he'd carry, held where nobody reads. It's now an open paperback (11 × 18 cm a side, 1.2 cm thick),
held 33 cm from his eyes with its pages turned up to face them, in a shallow V.

Two things follow from this:

- **The insert cameras moved.** A book held up to his face shows only its cover from the facing seat. BOOK now
  looks over his right shoulder at the page, and NOTE looks down from just in front of the Stranger's face at
  the notebook on his knee. This is how Sol drew the inserts: the "misreading" was the right reading.
- **Shot 14 has his head down to the page.** It's his going back to the top of the page and starting again, so
  his head is no longer turned to the Stranger there.

## The ride and the cues

The camera rides with the carriage: a rig in a moving train isn't perfectly still against it. It gets a few
millimetres of sway and bounce and a few hundredths of a degree of pan and tilt, at the frequencies a carriage
rides at, scaled by the train's speed, and nods forward under braking (`?ride=0` for a camera held still). The
plates stay still, because conditioning images must not wobble. A video model is told about the ride in words.

The lines are where the blocking puts them (revised; `CUE_AT` in `revisions.ts`). As written, each shot's lines
were spread evenly from its first frame. That had the Stranger saying "Oh... excuse me" 1.5 m short of the bay,
still walking, and William's goodbye trailing after he had already gone. The Stranger also faced straight ahead
in 7 and 8 while saying "I've been watching you"; he now looks at William from his first question.
`dialogue.test.mjs` checks every line: its speaker is there, within reach of the man he's talking to, and the
Stranger faces William when he speaks to him seated.

## The three-day run

A plan for a three-day video-generation trial, written before it starts: where each of the 26 shots stands
(7 ready, 13 thin, 6 needing a still), the stills to make first, and a day-by-day plan (calibrate, the film, fixes):
[trial.md](dialogue/trial.md). `devtools/dialogue-keys.mjs` renders every shot's start and end frame;
`devtools/dialogue-trial.mjs` grades them and writes one request per shot.

## Files

`sheet.ts` the production sheet and the script, verbatim · `revisions.ts` what the blockout
changes in it, and why · `shots.ts` the shots read from it (revised) and
the captions laid out from them · `panel.ts` the sheet beside the film · `world.ts` the carriage,
figures, blocking, train and cameras · `gl.ts` instanced boxes, lines and the reflection stencil ·
`m.ts` matrices · `main.ts` the player, the views, the passes and the timeline · `plates.mjs` which plates
are made · `views.mjs` the README's pictures.
