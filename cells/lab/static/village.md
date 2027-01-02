# Village

[Blocks](/blocks) again, made of real parts. You set the same plain blocks, with the same hand, and
nothing else. What they make is worked out the way a builder would: a house gets roofs, windows by
the bay, shutters, balconies and a front door; a wall gets battlements, or a coping; a span is an
arch, stone by stone; a mass of blocks is a worn rock. Lanes and flights of steps find their own way
to every door. Then light is gathered on it, about a hundred pictures averaged into one. And people come out of
the doors, and go about.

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
2. **The plan** (`house.ts`, `site.ts`, `ways.ts`) is a short list of what there is: each stretch of wall with its
   openings, each roof, each arch with its span and its rise, each flight of steps. Nothing's drawn yet. So it's quick, it
   can be tested, and a piece whose plan hasn't changed isn't made again.
3. **The parts** (`kit.ts`, `stone.ts`, `steps.ts`, `earth.ts`) are drawn from the plan: a window is panes, bars, a surround, a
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
| two across or more | a quay or a terrace: a parapet over a drop, a kerb over a step, moorings by water |
| a broad roof over a room | a hall: tall windows, a balustrade, and the dome on its drum |
| the thick of a mass | rock, worn and cracked, with earth and grass on top, shrubs, and a tree where there's room |
| a place with a door, higher than the one below it | a flight of steps down, and lanes |

Whatever's chosen by chance (which shutters are closed, where a climber grows) is chosen by where it is. So
the same blocks are always the same place, however you came to build them, and adding a block
leaves the rest alone (unless it's in somebody's way: then they go round). A test makes 192 random changes and checks that against building from nothing.

### How you'd get about

Nobody builds the ways. They come of the blocks, as windows do. All the floor at one height that you can cross
without a step is *a place*: the ground, a quay, a terrace. From each place, the easiest flight of steps is looked for
down to each of those below it. It may turn, with a landing. It stands on stonework of its own, in cells that are
empty. It won't block a door, nor cross a house's windows if it can help it, and it likes rock or a wall at its back, or
an alley between two houses. Then only as many are built as it takes to join everything up, the easiest first, and
none to a ledge with no door and hardly room to stand.

Lanes run from every door to the edge of the ground, by the steps, and run together where they can. Where people
walk, the ground is laid with small stones, and a terrace has a retaining wall and a parapet. Where nobody does it's
earth and grass, and the rock is left bare to its edge.

Some doors can't be reached: a court with no gate, a ledge with nothing below it to stand steps on. Those are left as they are.
A test throws 120 places together, and walks each one from the edge of the ground. It gets to 97 doors in every hundred. To the
other three it finds no way.

### Rock

Rock isn't made side by side from its blocks. The whole mass is taken together as a solid, full within and empty
without, with a soft step between. That alone rounds its edges and fills its corners. Then it's worn: it stands in ribs with
clefts between, it spreads toward its foot, and every point of it is set in or out by the block it's cracked into.
It meets what's built: it stands out a little under a wall, goes in under a floor, lies level by a house, and
keeps out of a lane. Each piece is worked out from the blocks a cell about it, so pieces join with no seam.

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
adds is fine shade under sills and between leaves, and soft edges to the sun's shadows. Then it's done, and kept: only
what's alive is drawn from then on, over it. The same 96 go to the points in the air, so a new build is ready to turn by the time it's done.

Plaster, rubble, tile and rock have no pictures on them. Each is coloured by a sum worked out from
where it is, so a wall runs from one piece to the next without a seam.

## What's alive

Most houses with a door have somebody living in them, up to twelve in all. They come out, take the lanes and the steps, stop
for a while at an edge with a view (by the water, more often than not), and go in again, at home or at somebody
else's. They keep to the right, slow on the steps, and don't walk into whoever's in front. Two at the same rail turn to each
other. After dark few are out, and most of those carry a lantern.

They walk on the same floor the lanes are found on, so they go wherever you've made a way, and nowhere else. Build
on somebody's path and they go round. Take the floor from under them and they're gone, and come out of a door again later. A test
follows everybody, in all ten of the builds here and 40 thrown together, and checks every step against the
blocks: never off a floor, never into a wall. It sets blocks where people stand, 200 times over, too.

Besides them: ripples, boats at their moorings, washing, and smoke from some of the chimneys. It's all small, on purpose.

None of it touches the picture. A finished picture took about a hundred drawings, and would be out of date at the first
step anybody took. So whatever's alive is left out of it, and drawn by itself in a thin layer: hidden by what's
in front, lit by the same sun and the same kept light, and laid over the picture, which stays as it was. Only
that layer is drawn again, thirty times a second. (Boats and washing throw their shadows in the picture, where those stay
still. People's are worked out as they go.)

It rests. Two minutes after you last touched it, everything slows to a stop, and nothing at all is drawn till you touch it again.
Out of sight, it stops at once. If your phone is set to reduce motion, people stand where they are. `?life=0` leaves nobody
about.

## Making it quick

The parts are made off the page's thread, by up to three workers that share the pieces out. Each keeps the
whole build. On a change, each works out which plans could have been touched, and makes only its own pieces
whose plans differ: a handful for most blocks, more if a lane moves. The cliff village is under half a million
triangles; a courtyard house is a third of a million.

If frames come slowly while you turn it, it draws less: first fewer pixels, and only at the last without the
fine work (single tiles, balusters, half the leaves). It keeps where it came to for next time. The still picture is always whole. `?stats` shows how fast
it's going.

## What it doesn't do yet

- **Company.** People walk and stand, and that's all: nobody sits, carries a thing in, or rows. No cats, no gulls.
- **Shadows that move.** A boat's shadow and the washing's stay still while they don't.
- **Slopes.** The ground is flat, and a big rock still shows, from far off, that it was set in squares.
- **Streets.** Houses stand apart as you set them. None leans on its neighbour over an arch.
- **The hand's click** is the same for every stone. (Blocks tunes it to how slender each one is.)
