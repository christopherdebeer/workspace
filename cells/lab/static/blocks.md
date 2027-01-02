# Blocks

Stone blocks on a lattice, set with a finger. You set plain blocks and nothing else. What they
become is read from how they're put together. Most of it is settled a cell at a time: every cell,
stone or empty, is read from the cells round it, and two programs fill it with small cubes, twelve
a side, from its read and its neighbours' reads. A few things are settled for a whole mass: a
house and its roof, rock, a dome, a harbour.

What comes of that is a small diorama. Ring a patch of ground with walls and it becomes a court:
- the court is paved;
- water stands in a tiled basin where the walls are far;
- beds of shrubs and roses grow against the walls, and a cypress in each corner;
- windows look onto it;
- a covered bay open to the court becomes a porch, with a door at its back framed in tile.

A mass two or three across and at least two high is a house, whatever its plan: one colour, tiled
roofs, and a front door where you'd look for one. A flat roof at least four across over a room bears a dome. Walls carry a
cornice, and roofs a parapet. Stacks taper into fluted columns, arches are cut under what has
nothing beneath it, and ivy climbs here and there.

Set one block and the shapes round it change. So do the shapes across any court it closes or
opens. You see the change run out from your finger, ring by ring.

## Hands

| | Touch | Mouse and keys |
|---|---|---|
| see where a block would go | touch, and rest as long as you like: it shows there, faint | hover |
| set it | lift your finger (or put a second one down, if you change your mind) | click |
| lay a run | drag: a floor across the top you touched, a wall up the side | drag |
| take blocks | `take` (it goes red), then touch or drag; `take` again to stop | right-click, or X |
| step back | `undo`: a run is one step | ⌘Z / Ctrl-Z |
| turn and tilt | drag anywhere off the slab | right-drag, or drag off the slab |
| move and zoom | two fingers: drag, pinch, twist | shift-drag or middle-drag; the wheel |
| see the whole build | `see all` | `see all` |
| start again | `begin again` (undo brings it back) | |

You build on the slab, or on a block. The slab grows as the build does. The view stays where you
put it while you build. With two fingers, or the wheel, the ground under them stays under them.

Each block clicks as you set it. The click is higher the higher the block is, brighter for a
slender stone and deeper in a mass. The phone buzzes too.

The build is kept on this device with its last 200 steps, so `undo` still works after a reload.
Each demo is kept apart, as you left it: opening one or changing it never touches your own build.
In a demo, `begin again` puts it back as it came, and `my build` goes back to yours.

## What a cell reads

A cell reads the cells two each way round it: 124 cells. An empty cell also looks along its own
level, up to six cells each way. Nothing about a cell is stored: it's read again whenever what's
round it changes.

A stone cell reads:
- **joins**: which of its faces meet stone;
- **openness** of each face: open, sheltered (stone two cells out), or closed;
- **load**: the stone resting on it, straight up, counted to two;
- **support**: whether it stands on stone or on the ground. If it doesn't, which blocks round it
  at its level do.

An empty cell reads:
- **joins**: which of its faces meet stone. Stone over it means it's covered;
- **court**: of the four ways along its level, how many meet stone within six cells;
- on the ground:
  - **water**: in a court (three ways or more), with no stone within two cells, at its level or
    the one above;
  - **a bed**: open to the sky, against stone, in a court (two ways or more);
  - **a tree's foot**: a bed in a corner of walls, in a court of three ways or more. The cells
    over it, while they stay clear, read that a tree goes on up through them.

Both read their surroundings turned to a canonical orientation: the least of the eight turns and
mirrors about the vertical, compared cell by cell. That gives a **code**, which seeds whatever is
chosen by chance (where ivy grows, the lilies, the blooms). So cells with the same surroundings,
however turned, get the same ivy. A house's colour is the exception: it goes by where the house is.

## What's read for a whole mass

A **top** is all the blocks at one height that touch along their sides, with nothing on them, at
least two across. Each top is read once, whole (`tops.ts`), and each cell takes its piece of it:

- **a house's roof**: a top over the ground, mostly carried by stone under it, with no part of it, nor
  of the stone it's part of, four across both ways. So 2 × 9 is a house's, and so is an L or a
  cloister two thick. Something thin on it, like a turret or a storey half laid, leaves it a roof.
- **a dome**: one on a roof at least four across over a room, where the roof is widest, leaving the
  edge a way round. It needs clear space over it, so a block set on the roof there takes its place.
  The top of solid rock has none.

A **building** is all the house stone that touches or stands on one another (`town.ts`). That's what
is under those roofs, up to seven blocks down or to broader stone it stands on, and what's built
on or against it: a turret, or the ledge left where the top storey is set back. A thin wall that
only runs up to it is not. Each building has:

- **one colour**, of five, however many roofs it has. It goes by one of its columns, so a house seldom
  changes colour as it grows.
- **a door** on each level that has floor outside to step out on: the ground, a quay, a terrace, the
  ledge of its own top storey. It goes at the back of a porch before anywhere else. Failing that,
  it's in the middle of the longest clear wall, with a way on from it, and never onto water.
- **a second door** on that level, five cells off or more, if it has both a court and a side to the
  street: one onto each.

And two more:

- **rock**: a block with stone on it, in a square of stone four across both ways that stands on
  stone or the ground all over. A wall one block thick is never rock, nor is its corner.
- **a harbour**: on the ground, a basin walled three ways within ten cells, nine or more across
  between two facing walls. A court is never that wide.

These are rules with sharp edges: a roof three across is a house's, and one four across over a room has a
dome. Nothing in between is drawn.

## What a stone cell becomes

- **Section.** Each open side is drawn in. How far depends on how open the two sides across are,
  and on the run the block is part of:
  - alone, it's drawn in fully;
  - in a run, it's drawn in less;
  - at the end of a run, least.
  Load holds the section out, so a stack tapers toward its top.
- **Steps.** Where it meets broader stone above or below, it steps out to meet it: a capital, a
  base. On the ground, its foot steps out.
- **A slender stone**, drawn in both ways, has its corners taken off and its faces fluted.
- **Nothing under it.** Its underside is cut from the blocks round it that stand: a quarter
  ellipse, flat beyond 1.25 cells. Every block under one arch reckons the cut from the same
  supports, so the cut is one arch. The arch's edge on its faces is picked out in tile.
- **Each open face**, if it's wide enough, is treated by the empty cell in front of it:

| The empty cell in front | The face |
|---|---|
| covered, with stone beyond it | a sunk panel of tile (a niche) |
| covered, walled at its sides | the back of a porch: a pointed opening framed in tile, a door on the ground, a window above |
| covered | a pointed opening |
| a court, with stone over this block | a window, or on the ground a door, unless a bed or water is in the way |
| outside, above the ground, with stone over this block | a slit window |

  Where the empty cell's code says so, ivy grows over the face, thicker low down.

- **A house's stone** is render in its wash. Each open face facing outward gets a window four
  cubes wide with a pair of green shutters, open flat on the wall or now and then closed. Where its
  building has a door, there's a door, with a step before it and nothing planted there. Bougainvillea,
  leaf thick with magenta flowers, spills down some faces. The ledge of a set-back storey is a
  paved terrace.
- **Rock** is grey stone in beds, weathered back a cube or two in blotches, with no openings and a
  few tufts on top.

## What an empty cell becomes

- **On the ground:**
  - in a court, paving;
  - water in a basin, rimmed with tile where the next cell isn't water too, with lilies, and a jet
    where it's water all round;
  - a bed: earth in a kerb, shrubs and roses, higher against the wall;
  - a cypress at a tree's foot, two cells and a half high, through the cells over it.
- **Beside stone:**
  - at the foot of a standing run, a plinth;
  - under the top of a wall above the ground, open to the sky, a cornice on dentils.
- **Over a house's top:** its piece of one pitched roof of clay tile, as high as it is far in from
  the nearest eave. A plain long house is gabled, the gable washed. Anything else is hipped, with a
  valley in each inner corner. Against higher stone, the roof runs up to it. Now and then there's a
  chimney.
- **Hung off a house's wall, over nothing:** now and then a balcony, a slab three cubes out with a
  railing. Between two houses' facing walls, there's washing on a line in several colours.
- **In a harbour:** open water right up to the walls, a plain stone kerb, and here and there along a
  quay a rowing boat, bow to it or alongside. There's one in about three spaces, never two together.
- **Over stone:** along the open edges of a flat roof or a terrace, a low parapet with a crest of dentils.
- **In a dome:** its piece of it. A wide one has a drum with windows all round and a tiled shell in
  twelve ribs; a small one, a plaster shell in eight. Both have a finial.

## How it's made

Each cell's cubes come from its own read and the reads of the 26 cells round it. A cell's mesh is
made from its cubes and its neighbours' cubes. So a mesh depends only on the reads of the cells
two each way round it, and it's named and kept by them: the same arrangement anywhere is the same
mesh, made once.

A face of a cube shows where it meets nothing, in this cell or the next. Faces of the same stuff in
one plane, shaded alike, are merged into one quad. Each corner is darkened by the cubes round it.
Every face lies on the lattice of twelfths, the same from either cell, so the build is closed
whatever order it was built in.

When you set a block:
1. The block itself is shaped already; the faint preview made it.
2. The cells round it are read again, and so are the cells across its court, whatever is over a top
   it changes, and whatever of a building has another colour or door for it (`Reads.changed` in
   `rules.ts`, `reach.ts`). A run dragged in one go is one edit.
3. Workers shape whatever is new, nearest first, and each new shape is put in as it arrives. The
   workers are this lab's own bundle, loaded again as workers.

The page's own thread spends a few milliseconds on an edit. The shapes spring, settle and sink in
the vertex shader, so a touch is felt without any work on the CPU.

The page draws only while something moves: a hand on it, blocks springing, the view on its way. Water
ripples a dozen times a second, and stops half a minute after the last touch. With nothing moving,
nothing is drawn. The shadows are drawn again only when what's built changes.

## Drawing

The build is seen from above, square on to the diagonal, with no perspective. It stands on a pale
ground, in soft light, on a slab cut square round it, with the section of earth and stone strata
showing.

Each cube's face is coloured by its stuff and where it is:
- limestone laid in courses, each cube a little different, dusty on top and damp low down;
- trim paler;
- tile in a mosaic of turquoise, cobalt and cream;
- wood, and glass lit warm from within;
- water, leaves, flowers, paving and earth;
- clay roof tile in courses;
- render in five washes (ochre, peach, rose, pale blue and straw), green shutters;
- grey rock in beds;
- washing in mixed colours.

It's lit by a warm sun with soft shadows, a pale sky that fills the shade, and light thrown back
from the ground.

## Presets

- `?demo=`: a build to start from, kept apart from your own. The builds are `courtyard`, `castle`,
  `hall`, `arcade`, `aqueduct`, `stones`, `pier`, `house`, `harbour` and `cliff`. The `cliff` demo says only where
the stone goes: two quay arms and a back quay round a basin, rock in three terraces with a crag,
and small masses on each terrace with gaps between. The village comes from the reads.
- `?preview`: the courtyard, building itself a block at a time, turning. The lab's index uses it. With `built`, it is already standing, and left so: its picture for links is taken there.
- `?debug=1`: no shadows. `?debug=2`: normals. `?debug=3`: each cube coloured plainly by its stuff.
- `?noworkers`: all the shaping on the page's own thread.

## Checks

`node cells/lab/devtools/blocks.test.mjs` checks:
- the reads, and what they make:
  - a stack tapers, and its foot steps out;
  - a run is drawn in less than a stone alone, and its end least;
  - an arch sees both its supports, and its underside is cut, edged in tile;
  - the same surroundings read alike, turned;
- the courtyard:
  - its court meets walls four ways;
  - water where the walls are far, beds against them, trees in the corners, growing on up;
  - nothing growing under cover, and no court outside;
  - windows onto the court, and a door at the back of the porch;
- every demo and a random scatter are closed and face out, face by face on the lattice of twelfths;
- the same build in two orders gives the same shapes;
- one block changes nothing further than a court's reach and the cells round it;
- undo gives back what was there, after a reload too;
- a demo changed leaves your own build alone.

`node cells/lab/devtools/blocks-reading.test.mjs` checks what a build looks like, as it's drawn:
- no rubble in a thin wall, or in the castle, the courtyard or a hall;
- a house of any plan is one colour from foot to roof, and roofed all over without a step;
- one building, one colour, with wings, a turret or a storey set back; built up a block at a time, it
  stays a house in the same colour throughout;
- every building has a door, at most two on a level, with floor before it, and never onto a bed, water
  or a pitched roof; and no wall of any demo has a door behind a bed;
- a roof over a room bears one dome, round and even; rock and a floor on the ground, none;
- each demo holds what its name says;
- after each of 240 random edits, every cell remembered is what a fresh look gives, and every shape
  that changed is one the page was told to make again;
- a reload draws all there is.

`node cells/lab/devtools/blocks-hand.test.mjs` tries the hand in a browser with real touches: a
finger resting takes nothing, the sky sets nothing, two fingers keep hold of the ground, the view
keeps still, your own build is safe, every button is at least 44 pixels each way, and nothing is
drawn while nothing moves.

`node cells/lab/devtools/blocks-shot.mjs [outdir] [view,view…]` draws each demo in
a browser.

`node cells/lab/devtools/cliff-board.mjs blocks` draws the cliff demo from a pinned eye beside the
target it's working toward (`devtools/targets/cliff-village.jpg`: a village stacked on a cliff over
a harbour, made as a tabletop piece), in `devtools/out/cliff-board.png`.
