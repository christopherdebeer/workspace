# Bricks

A base, and bricks offered one at a time, as in Tetris: the next one waits in its corner. Tap it
for another, or drag it out onto the build and let go to press it on. Or open the tray and dig for
the one you want. In the build nothing falls, nothing
clears and there's no clock. You build, and you can change your mind.

## Your builds

The page opens on the builds you've kept, in a row, over a picture of one. Until you choose, that's a
demo: a lighthouse, in 1,085 bricks. Tap a build and it shows behind the menu, where you can turn it to look
round it. `open` (or a second tap) takes the menu away and there you are. Tap its name to change it.
`delete` asks twice. `new build` starts from an empty base and a new bag.

A build is kept as you go, from its first brick on, in this browser only. `builds` takes you back to the
menu, and so does going back. Loading the page again keeps your place. If you had a build from before there
was a menu, it's there as the first.

## Hands

| | Touch | Mouse and keys |
|---|---|---|
| look around | drag, from anywhere; two fingers pinch, twist and slide | drag; right-drag (or shift) slides; the wheel |
| see it all | tap twice on nothing | F; or click twice on nothing |
| another brick | tap the one in the corner | click it; N |
| use it | drag it out of its corner; let go where it should go | the same |
| find one yourself | `tray`, then pull one up and out of it | T |
| move a placed brick | rest a finger on it till it lifts, then drag | the same; or click it, then drag it |
| choose a placed brick | tap it | click it |
| turn | `turn`: the one in your hand, or the one you've chosen, or the next | R |
| turn while you hold it | tap with a second finger | R |
| change its colour | `colour`: the one you've chosen, or the next | C |
| take it away | choose it, then `remove` | Delete |
| think better of it | let go over the sky, or back over the corner | Esc |
| step back | `undo`; a brick pressed on goes back to where it came from | Z |

A drag never moves a brick unless you've rested on it first. That way, looking around can't change
the build. A brick you've just pressed on isn't chosen, so `turn` and `colour` go to the next one.

You hold a brick a little above your fingertip, so you can see it. It goes on top of what's
there, under an overhang, or beside a brick (level with it, if something holds it there). If
it can't go just there, it goes to the nearest place that you can see. Its outline
shows through anything in front of it.

## The tray

`tray` slides up a tub of loose bricks, and the build moves up out of its way. Drag a brick and it
shoves the others aside; drag from a gap and your fingertip does the shoving. Tap a brick and it
comes up from under the others, turning over, and lies on top. Pull one up over the far side and the
tray slides away, with the brick in your hand over the build. Let go where it can't go and the tray
comes back for it. Undo drops it back in too. To put the tray away yourself, tap `tray` again or draw
it down by its edge.

What's in it is fresh each time you load the page: the same sizes and colours as come out of the bag,
fifty to a hundred of them. What you've used is made up again the next time you open it. They keep their own
colours, whatever you've chosen for the next brick.

These are the only bricks here that fall. Each is a box with weight (its studs don't catch on
anything). Sixty times a second, any two that touch are pushed apart, and rub. One that has hardly moved for
a while is let lie till something knocks it. The heap settles out of sight before you open it.

## The base

The base is as big as your build needs. It starts at 16 × 16 studs. Hold a brick out past the edge and
another strip of eight comes out under it, that way only. Take the brick away, or undo, and the
strip goes again. It's always worked out from the bricks, so there's nothing to set. It can reach about 250
studs across, and 72 plates up.

## Colours

There are forty, and `mix your own` for any other. With a brick chosen, `colour` colours that brick.
Otherwise it colours the next one, and the ones after it stay that colour until you choose
`any, as they come`. A colour you've mixed is offered again for as long as it's in the build. Trying several on one
brick is one step to undo.

## The bag

The bricks come from a seeded bag. The everyday sizes come most often (2×4, 1×2, 2×2, 1×4), the
long and the tiny ones less. About one in five is a plate. They come in any of the forty colours, the
plainer ones more often. Each build
has its own bag, and it's kept with it, as is the brick on offer.

## How bricks go together

The proportions are the real ones. A stud is 8 mm apart, a brick is 9.6 mm high and a plate is
3.2 mm (a third of a brick), so plates and bricks stack into the same courses. The world is a
grid of cells, each one stud across and one plate high.

A brick goes down where it connects as the real ones do: on the base, on the studs of something
below it, or under something above it. It won't go beside one alone, or in mid-air. But if you take away
what was holding a brick, it stays where it is.

## Light and sound

The sun comes over your shoulder as you first see the build, and it stays put as you go round. Its
shadows are found by walking the grid toward it, cell by cell, and straight across wherever it's
higher than anything stands. The rest of the light comes from
the sky and off whatever's near. For each empty cell, and each of six ways a face could look,
nine widening cones are followed out through the build. So corners are darker, a red wall reddens
what's beside it, and a side in the shade keeps its colour. That's worked out only around a brick that's
changed, and not for every picture. Light is added up as light, and turned into what
a screen wants at the very end.

A picture's drawn when something changes. When nothing does, 24 more are averaged into it,
each with the sun a hair to one side, which softens the shadows and smooths the edges. Then nothing's
drawn until you touch it.

Pressing a brick on (or putting it down after a move) makes a double click (filtered noise) and a soft tone from a pentatonic
scale, chosen by colour and height. The base growing makes a low knock. Putting a brick back or
undoing makes a softer pop. Loose bricks rattle, louder for a harder knock. Underneath is a low drone. `sound` turns it off.

## Notes

- The rules (`client/bricks/build.ts`) are kept apart from the drawing and tested on their own
  (`node cells/lab/devtools/bricks.test.mjs`). The hands are tested with real touches
  (`node cells/lab/devtools/bricks-hand.test.mjs`).
- The lighthouse (`client/bricks/demo.ts`) is described as what fills each cell, and then bricks are laid to fill it, by the
  rules you build by: the big ones first, across the joints below, and overhangs laid crosswise so that each layer
  holds the other. So you could build it. The menu is tested in `node cells/lab/devtools/bricks-menu.test.mjs`.
- The heap is on its own too (`client/bricks/heap.ts`), with the tray's drawing apart from it. Both are tested in
  `node cells/lab/devtools/bricks-tray.test.mjs`: every heap comes to rest, with no brick more than a tenth
  of a stud into another.
- `?town` (and the index's `?preview`) builds a little town by itself from a seed. The walls are
  laid in courses with their joints staggered, roofs are plates, and there are a few trees.
