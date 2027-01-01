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

They're Blocks' own, but for how a drag is read: here a finger has to rest before it lays anything.

| | Touch | Mouse and keys |
|---|---|---|
| see where a block would go | touch, and rest as long as you like | hover |
| set it | lift your finger (or put a second one down, if you change your mind) | click |
| lay a run | rest your finger a moment (the block swells, with a click), then drag: across the top you touched, or up the side | drag |
| take blocks | `take` (it goes red), then touch, or rest and drag; `take` again to stop | right-click, or X |
| step back | `undo`: a run is one step | ⌘Z / Ctrl-Z |
| turn and tilt | drag at once, from anywhere, blocks and all | right-drag, or drag off the ground |
| move and zoom | two fingers: drag, pinch, twist | shift-drag or middle-drag; the wheel |
| see the whole build | `see all` | `see all` |
| morning, noon, evening, night | the last button goes round them | the same |
| start again | `begin again` (undo brings it back) | |

A run is shown while you drag, and nothing's built till you lift your finger. Draw it back and it shortens; put a
second finger down and it's dropped. It goes straight, though a finger wobbles. Turn plainly and it turns too, with a
square corner, so you can go round a court in one drag; a slanting drag makes one corner. (At first a drag laid blocks as
it went, wherever it began, and followed the finger cell by cell. Once a build filled the screen, nearly every drag meant
to turn the view began on a block, so it left a trail of steps across the place instead.)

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

The light belongs to the place, not to where you look from. So it's worked out once, when you change the
blocks or the hour, and kept: at points a quarter of a cell apart, all through the air of the place, how much
falls there from each of six sides. That's what you see by as you turn the view. (Before, a turning view had an even sky
instead, and its shadows went pale at every drag.)

Each point, and the picture once all's still, is lit 96 times over, each time with a few things moved:

- the sun, a hair, within its own disc: shadows soften with distance;
- one direction of sky, with its own shadows: corners and eaves darken;
- one small light at some sunlit place, tinted by what's there: that's the glow off walls and ground. After
  dark it's a lamp or a lit window, in turn;
- the eye, a little, across its lens: what's far from the middle blurs;
- everything, part of a pixel: edges are smooth.

The average of those is the picture. It comes up slowly over the one you turned, which is nearly the same: what it
adds is fine shade under sills and between leaves, and soft edges to the sun's shadows. Then it stops, and a page left
alone does nothing. The same 96 go to the points in the air, so a new build is ready to turn by the time it's done.

Plaster, rubble, tile and rock have no pictures on them. Each is coloured by a sum worked out from
where it is, so a wall runs from one piece to the next without a seam.

## Making it quick

The parts are made off the page's thread, by up to three workers that share the pieces out. Each keeps the
whole build. On a change, each works out which plans could have been touched, and makes only its own pieces
whose plans differ: four or so for most blocks. The cliff village is about half a million
triangles; a courtyard house is a third of a million.

If frames come slowly while you turn it, it draws less: first fewer pixels, and only at the last without the
fine work (single tiles, balusters, half the leaves). It keeps where it came to for next time. The still picture is always whole. `?stats` shows how fast
it's going.

## What it doesn't do yet

- **Ways.** A terrace is where you put it, and nothing leads up to it: no steps, no lanes. A front door
  may open onto a ledge with no way down.
- **Life.** Nobody lives here. The water is still, and the washing hangs still.
- **Slopes.** The ground is flat, and rock is as square as the blocks it came from, under its surface.
- **The hand's click** is the same for every stone. (Blocks tunes it to how slender each one is.)
