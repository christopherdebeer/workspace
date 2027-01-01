# Village

[Blocks](/blocks) again, made of real parts. You set the same plain blocks, with the same hand, and
nothing else. What they make is worked out the way a builder would: a house gets roofs, windows by
the bay, shutters, balconies and a front door; a wall gets battlements, or a coping; a span is an
arch, stone by stone. Then light is gathered on it, about a hundred pictures averaged into one.

Blocks fills each cell with small cubes, twelve a side. That gives it its look, and its limit: a cube
is a hand's breadth and a half, so nothing thinner can be there. No railing, no shutter, no slat, no
leaf. This page began as a question: what would it take to reach a photograph of a model village?
Three things cubes can't do:

- **thin things**, and loose ones: bars, tiles, washing, petals;
- **natural shapes**: rock, boughs, a boat's side;
- **light**: a soft-edged shadow, and the glow a sunlit wall throws on the one across from it.

## Hands

They're Blocks' own; the same code runs both.

| | Touch | Mouse and keys |
|---|---|---|
| see where a block would go | touch, and rest as long as you like | hover |
| set it | lift your finger (or put a second one down, if you change your mind) | click |
| lay a run | drag: a floor across the top you touched, a wall up the side | drag |
| take blocks | `take` (it goes red), then touch or drag; `take` again to stop | right-click, or X |
| step back | `undo`: a run is one step | ⌘Z / Ctrl-Z |
| turn and tilt | drag anywhere off the ground | right-drag, or drag off the ground |
| move and zoom | two fingers: drag, pinch, twist | shift-drag or middle-drag; the wheel |
| see the whole build | `see all` | `see all` |
| morning, noon, evening, night | the last button goes round them | the same |
| start again | `begin again` (undo brings it back) | |

A block you set shows at once, plain, and springs up. What it makes of the place follows a moment
later, all together. A block you take stays, marked red, until what's left has been made good.

The first time, this page opens with your own build from Blocks, if there is one. From then on each
page keeps its own, so changing one never changes the other.

## From blocks to parts

It goes in three steps, each of them plain data for the next:

1. **The reading** is Blocks' (`../blocks/rules.ts`): which blocks are one building, its colour and
   its doors; what's rock; which ground is a court, a bed, a pool, a harbour. Nothing of it is changed here.
2. **The plan** (`house.ts`, `site.ts`) is a short list of what there is: each stretch of wall with its
   openings, each roof, each arch with its span and its rise. Nothing's drawn yet. So it's quick, it
   can be tested, and a piece whose plan hasn't changed isn't made again.
3. **The parts** (`kit.ts`, `stone.ts`) are drawn from the plan: a window is panes, bars, a surround, a
   sill and two shutters on their hinges; a roof is its tiles, one by one.

A cell is three metres. A whole house is one piece; everything else is cut in cubes of four cells.

### A house, whatever its plan

Roofs are the hard part, since a build can be any shape. Each level part of a house's top is covered
by the fewest, longest rectangles that fit in it, and each rectangle gets a pitched roof of its own.
Where two cross, the higher hides the lower. So an L has a valley at its corner and a T has a
cross-gable, and no plan has to be thought of beforehand. A ledge one cell wide has a lean-to. A
roof that a door opens onto is a terrace with a balustrade. A house three storeys high may give up the
end of its top one to a terrace with a pergola.

Windows are set by the bay, about two metres and a half apart: tall ones with a balcony on the floor
above the street, small ones at its foot and where the next wall is close.

### Everything else

| What's there | What it becomes |
|---|---|
| a block by itself, or a stack | a hut, a narrow house; from four high a stone tower |
| a stack with something on it | a column, or a pier if the load is heavy |
| a row of blocks | a garden wall; two high or more, a curtain wall with a walk and battlements |
| a gap in a garden wall | a gate |
| blocks over nothing, held at both ends | an arch, as round as there's height for |
| held at one end | a bracketed end on timber struts |
| two across or more | a terrace: paved, a parapet over a drop, a kerb over a step, moorings on a quay |
| a broad roof over a room | a hall: tall windows, a balustrade, and the dome on its drum |
| the thick of a mass | rock: every bare side is broken into slanting faces with cracks between and plants on the ledges |

Whatever's chosen by chance (which shutters are closed, where a climber grows) is chosen by where it is. So
the same blocks are always the same place, however you came to build them, and adding a block
leaves the rest alone. A test makes 192 random changes and checks that against building from nothing.

## The light

While anything moves, it's one plain picture a frame: the sun, its shadows, an even sky. When all's
still, the same picture is drawn 96 times, and each time a few things are moved:

- the sun, a hair, within its own disc: shadows soften with distance;
- one direction of sky, with its own shadows: corners and eaves darken;
- one small light at some sunlit place, tinted by what's there: that's the glow off walls and ground. After
  dark it's a lamp or a lit window, in turn;
- the eye, a little, across its lens: what's far from the middle blurs;
- everything, part of a pixel: edges are smooth.

The average of those is the picture. Then it stops, and a page left alone does nothing.

Plaster, rubble, tile and rock have no pictures on them. Each is coloured by a sum worked out from
where it is, so a wall runs from one piece to the next without a seam.

## Making it quick

The parts are made off the page's thread, by up to three workers that share the pieces out. Each keeps the
whole build. On a change, each works out which plans could have been touched, and makes only its own pieces
whose plans differ: four or so for most blocks. The cliff village is about half a million
triangles; a courtyard house is a third of a million.

If frames come slowly while you turn it, it draws less: first without the fine work (single tiles,
balusters, half the leaves), then fewer pixels. The still picture is always whole. `?stats` shows how fast
it's going.

## What it doesn't do yet

- **Ways.** A terrace is where you put it, and nothing leads up to it: no steps, no lanes. A front door
  may open onto a ledge with no way down.
- **Life.** Nobody lives here. The water is still, and the washing hangs still.
- **Slopes.** The ground is flat, and rock is as square as the blocks it came from, under its surface.
- **The hand's click** is the same for every stone. (Blocks tunes it to how slender each one is.)
