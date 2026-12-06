# A Dialogue: assemblies as data, alternates in the player

*Design, 3 December 2026. Not implemented. Prompted by the director: "can the player stitch cuts together more
generally, and show the alternate takes, instead of a single Cut button?" It is the player half of
[plan-loop.md](plan-loop.md), which designed the live assembly, its variants and the records behind them.*

## 1. Where we are

- **Cuts are code.** Five functions in `client/dialogue/cut.ts` (`cutB`, `cutC`, `cutG`, `cutStudy`, and cut A, which is
  the revised film itself), steered by about a dozen page flags: `end`, `exit`, `open`, `lead`, `camfor`, `pilotcam`,
  `takes=0`, `study`, the camera tries, and more. Each new variant has meant new code and a new flag. The flags don't
  combine predictably, and nothing in the page says they exist.
- **The Cut menu is a fixed list** of eleven entries; the Take button cycles the directed rig takes.
- **Alternates are invisible while watching.** The ledger knows 71 takes; the sheet's Takes tab lists them per shot.
  But trying one in the film still means a code change: a new winner in `film.json`, an entry in a cut function, or a
  flag.
- **Coverage now comes in kinds that don't line up shot for shot:**
  - the engine (projection, the rig, the blockout);
  - Sol's frames and the stills;
  - generated takes of one shot;
  - long takes that span several shots (the alternate run's x09 covers 11, 12 and 15);
  - halves of one moment (13 and 14, 263 and 265);
  - a whole other world (the alternate run: black and white, a redesigned cast, facing seats).

## 2. The idea

**An assembly is a document, not a function.** It is an ordered list of segments. Each segment is a span of the event
clock (what happens and what's heard, as clips are now) plus one choice of coverage for it. The player plays any
assembly. The existing cuts become assembly documents, exported once from their functions and edited as data from then
on.

```json
{ "id": "g-2026-12-03", "title": "Cut G, 3 December", "base": "g", "world": "colour-night",
  "segments": [
    { "src": [0, 5],       "cover": { "take": "g12" } },
    { "src": [42.5, 44.4], "cover": { "take": "g81" } },
    { "src": [44.4, 47.5], "cover": { "take": "g95", "in": 24 }, "note": "starts early: the turn plays" },
    { "src": [56.1, 60.1], "cover": { "engine": { "cam": "C3" } } }
  ] }
```

- **Coverage** is one of: `take` (an id from the ledger; optionally `in` and `out` in the take's own frames, otherwise
  placed by its lip anchors as cut G does now); `engine` (a camera, a lens or a path, the rig, cards on or off);
  `frames` (Sol's sheets, stills); or `black`.
- **Timing modifiers** stay as they are in `Clip`: `secs` (hold), `hold`, `picture` (a cutaway), `stretch`.
- **The sound stays on the event.** Swapping the picture never moves a line, which is what makes swapping safe.

## 3. The coverage index

For any span of the event, the player can list what could cover it, derived from the ledger and the engine:

- every take whose shots or lip anchors fall in the span, with its status, verdict, round or track, and the span it
  can actually fill (its available frames, mapped through its anchors);
- the engine's cameras for those shots (the sheet's, cut C's path, the study's);
- Sol's frames and stills.

A long take offers itself to every span it covers. It can replace several segments at once (a merge), or lend a
stretch to one (an `in` and `out`).

## 4. In the player

- **The timeline becomes the assembly strip.** Segments are coloured by what covers them: a take, a provisional take,
  the engine, a still, or a gap. In screening mode the strip and colours hide, as the timeline does now.
- **Tap a segment to open the alternates drawer.** It shows a thumbnail of every coverage for that span, labelled
  with the take id, status, a one-line verdict and its track ("round 2", "alternate run · black and white"), engine
  views included.
  - Tap one to **preview it in place**: the span loops, flipping A/B against the current choice.
  - **"Use this"** swaps it into the working assembly.
  - Keys: `[` and `]` cycle the alternates for the segment under the playhead; `\` flips A/B.
- **Trim by dragging a boundary** between two segments. That's what "start shot 9 early" is, without a flag. The
  drawer shows each take's handles (its unused frames before and after) so you can see how far a boundary can move.
- **The Assembly menu replaces the Cut menu.** It lists the named assemblies (A, B and its endings, C and its endings,
  G, the study, plus any saved), then Fork, Save as, Share link and Compare.
- **Compare** shows what differs from the base, as a list of segments ("9: g95 from frame 24 instead of g95"), and can
  play two assemblies' versions of one span in turn.
- **World warnings.** Each take carries its world (colour/night/our cast; black and white/dusk/the redesigned cast).
  Mixing worlds inside one assembly gets a quiet mark on the strip, not a block: a deliberate mixed screening stays
  possible.

## 5. Links, saving and the records

- **A link carries a base plus overrides**, compactly: `?asm=g&o=9:g95@24,14:g143,26:g263-0-14.5`. Any assembly you
  are looking at can be shared.
- **Saved assemblies** are parc facts (`dialogue/assembly/<id>`), versioned and readable by any session. A copy goes
  into the repo when one is screened, so a screening always names an assembly version and the assets' digest, as
  screenings do now.
- **The ledger learns where takes are tried.** Saving an assembly records, on each take it uses, `review.tried[]`:
  `{assembly, version, span}`. That's the "where the selected material was tried" record plan-loop asked for, with no
  extra bookkeeping.
- **Takes tab and drawer are the same data.** The Takes tab gains "Try in this assembly"; the drawer gains "Open in
  the sheet" for the full record.

## 6. What the alternate run needs from this

The alternate run is a whole other world, so it can't be cut into our assemblies one take at a time. With assemblies
as data:

- an **alternate assembly** is built from x01–x10, plus the engine or black where they leave gaps, without code;
- Compare plays it beside cut G, span by span;
- the decision about which world the film is in is made by watching both, and the records show what was tried where.

## 7. Phasing

1. **Assemblies as data.**
   - Define the format; export every existing cut and its variants to JSON.
   - The player plays `?asm=` and keeps the old `?cut=` working through the exports.
   - An equivalence test: each export renders the same frames as its function at sample points.
   - The flags fold in as data (`lead` becomes a boundary, `camfor` an engine camera, `takes=0` an assembly with engine
     coverage).
2. **The coverage index and the alternates drawer:** listing, preview A/B in place, "Use this", and overrides in the
   link.
3. **Save, fork, name and compare;** saved assemblies as facts; screening links from a saved assembly; `tried` written
   back to the ledger.
4. **Long takes and boundaries:**
   - merge and split segments;
   - trims in the take's own frames, with handles shown;
   - world marks.

Phase 1 changes nothing you see but makes every later step cheap. Phase 2 is where alternates become visible. The
risk is in phase 1's equivalence: cut C's continuous path, the study's follow camera and the held clips must survive
the export exactly. The test is what keeps that honest.
