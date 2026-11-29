# A Dialogue, blocked out

A previs of *A Dialogue*, a two-hander written in 2009: on a night train into Edinburgh, a
stranger sits down beside William and starts a conversation that William would rather not have.
Here it is in plain boxes, so the plan can be checked before any picture is generated: the
carriage, both men, the blocking, the 27 shots cut from the planned camera positions at their
lenses and lengths (2:19), and the dialogue as closed captions.

It is built from the script, the production sheet (the shot list with its Pass and From columns
and camera numbers, the generation plan, the Bible and the references) and the carriage plan, an
overhead drawing with seven numbered camera positions. All of it travels with the film.
It doesn't try to look like the film. The point is geometry: what each camera can actually see,
where each man is, when the platform arrives, what the glass reflects.

## What's in it

- **The carriage** (`world.ts`): four-seat bays either side of the aisle, a vestibule with doors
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
  shot's lens on a full-frame sensor cropped to 2.39:1. Shot 18 pushes in.
- **Reflections**: the window panes are drawn into a stencil, and the carriage, mirrored in each
  wall, is added faintly through them, the two men more strongly than the seats. That's how night
  glass looks, and it's what shots 1, 13 and 26 depend on: both men's reflections have to be there.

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

## Views

- **Shot**: the picture at 2.39:1, with the plan beside it (or under it, on a phone), the active
  camera in orange.
- **Plan**: the carriage from above, as the plan drawing has it, with every camera's view as a
  wedge.
- **Orbit**: drag to turn and pinch or scroll to zoom round the whole carriage, with every camera's
  frustum.

Keys: space plays and pauses, ← and → step a shot, `c` captions, `v` the next view, `p` the plan
inset, `s` the sheet.

## The address

`?t=` seconds or `?shot=` a shot number to start at · `?view=shot|plan|orbit` · `?cc=0` no
captions · `?plan=0` no plan inset · `?sheet=shot|list|gen|bible|refs|script` the sheet open at a
tab · `?paused` · `?preview` the lab's card. `window.__dialogue` (`t`, `shot`, `seek`, `play`,
`pause`, `view`, `sheet`) is for a harness.

## Files

`sheet.ts` the production sheet and the script, verbatim · `shots.ts` the shots read from it and
the captions laid out from them · `panel.ts` the sheet beside the film · `world.ts` the carriage,
figures, blocking, train and cameras · `gl.ts` instanced boxes, lines and the reflection stencil ·
`m.ts` matrices · `main.ts` the player, the views and the timeline.
