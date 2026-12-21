# Meadow

A wild meadow seen from straight above, as if standing in it and looking down at your feet, swaying in a breeze.

- **Drag** to wander over it: the ground under your finger stays under it, and a flick glides on. It goes on as far as you go.
- **Pinch** (or scroll, or `+` and `−`) to come closer or stand back, from 0.74 m above the ground (a hand's breadth over the tallest cosmos) to 3 m. The point between your fingers stays where it is.
- **Touch it** and the flowers lean away from your finger.
- Arrow keys walk.

![From above](meadow/v-phone.jpg)

## What grows

- **Flowers:**
  - **cosmos:** the tallest, up to about 65 cm, with eight wedge petals, ruffled and toothed at the tip, in magenta, pink, blush, white and crimson (one colour to a plant), and fine needle leaves;
  - **golden daisies:** two rings of strap petals, orange toward the base;
  - **scarlet rounds:** six round petals around a dark eye dusted with pollen;
  - **purple stars:** five pointed petals with a pale throat;
  - **chamomile:** thirteen white strap petals around a large domed yellow disc.
- **Clusters:**
  - **forget-me-nots:** domed heads of small sky-blue flowers, each with a yellow eye in a white ring;
  - **white sprays:** loose branching florets.
- **Ground cover:**
  - clover, a carpet of three-leaflet leaves, some with a pale chevron;
  - lobed leaves with toothed edges and veins;
  - grass;
  - **needle tufts:** fans of fine bright needles on a short stem, like a pine seedling or fennel, which catch the light;
  - **feathery sprigs:** an arching rib with pairs of leaflets.
- **Room:** a flower head that would grow into another at about its height leans its stem another way, or failing that stands clear above or below it, as flowers jostling for the light do.

## Places

The meadow is not one pattern repeated: walk across it and you pass through places.

- **The lie of the land** (tens of metres): how damp the ground is, and how open (thin soil, trodden). Damp ground favours the hollows, dry ground the wildflowers, open ground the clearings.
- **Communities** (a few metres): five, each a noise (warped, so its edges wander), nudged by the land. The strongest wins, with a soft edge, so one runs into the next.
  - **grassland:** a sward of long, upright grass, needle tufts and sprigs, a few flowers scattered through it;
  - **a clover lawn:** clover, chamomile and forget-me-nots;
  - **a bed of wildflowers:** cosmos crowding, golden daisies and scarlet rounds under them, purple stars: the rarest place, and the richest;
  - **a damp hollow:** forget-me-nots running together into a blue carpet, purple stars, lobed leaves and sprigs;
  - **a clearing:** bare earth in the sun, with grit, pebbles and dead stalks, and a few plants holding on.
- **Colonies** (tens of centimetres): within its community each kind grows thickest in its own drifts, so the blues gather in one place and the whites in another.
- **How many:** each kind's abundance at a point is its communities' mix there times its colony, and the number grown follows it. So a kind can be missing from a place, or crowd it.
  - Over 5 m × 5 m, about one half-metre patch in five holds all seven flowers. (Before the communities, every patch held all seven.)
  - A grassland is about a third of the meadow, a clover lawn and a wildflower bed about a fifth each, a hollow a sixth, clearings about a tenth.
- **Where you start:** unless asked (`x`, `y`), at the nearest edge of a bed of wildflowers.

![A bed of wildflowers](meadow/v-wildflowers.jpg)
![Grassland](meadow/v-grassland.jpg)
![A damp hollow](meadow/v-hollow.jpg)
![A clearing](meadow/v-clearing.jpg)


![Closer](meadow/v-close.jpg)

## The light

- A high sun from the upper left, with real shadows (a shadow map): a cosmos shades the clover under it, and a petal shades the one under it.
- The deeper into the meadow, the less light reaches: the gaps between the plants go dark, so the flowers stand out against them. Where the plants are thin (a clearing), the light reaches the ground.
- **Shadows from beyond the screen:** the plants up-sun of the screen are drawn into the shadow map too (as far as the tallest throws a shadow, about 45 cm), so the shadows at the edge are whole.
- Petals:
  - each petal is tilted a little its own way and catches the light differently;
  - petals are cupped toward their tips and curl at the edges;
  - fine streaks run along them, and their bases sit deeper in colour, in the disc's shade.
- **Petals, close up:** veins run out from the base, fanning as the petal widens and wandering a little, each in a shallow pleat, with a fine grain along them.
- **Discs** are domed and packed with florets on the sunflower's lattice: 13 spirals one way and 21 the other, laid out so that each floret has the same room. The outer florets are open five-lobed stars around a dark tube of anthers, the inner ones closed buds, greener at the heart.
- **Fine detail fades out** (to its average colour) as it shrinks to less than a pixel, so it shimmers neither close up nor standing back.
- A filmic tone curve.

## The wind

- **One wind field over the meadow:** a steady push, with gusts that travel downwind across it and a little cross-wind. Its direction wanders slowly.
- **A plant bends as one:** whatever is at a given height moves with the wind at the plant's own root, scaled by the square of its height. So a flower stays on its stem, a leaflet on its sprig, and the clover hardly moves while the cosmos lean furthest. Each plant also rocks about the push at its own rate.
- **Touch it** and the flowers lean away from your finger, harder the faster you move it. (A mouse stirs them as it passes over.)

![Still air](meadow/v-calm.jpg)
![A strong breeze](meadow/v-gusty.jpg)

## How it's drawn

- **WebGL 2**, three instanced draws for each tile, over its ground, first from the sun into the shadow map and then into the frame (so at the default height on a phone, some 200 draws a frame):
  - **blades:** a curve with a width, for grass, needles, stems and leaflets;
  - **leaves:** a bent card with its outline and veins drawn in the fragment shader;
  - **flowers:** a cupped disc drawn petal by petal in the fragment shader, with overlapping petals in an order, the higher shading the lower.
- **Smooth edges:** alpha-to-coverage on an antialiased frame. A needle thinner than a pixel is drawn a pixel wide and as faint as it is thin. Inside a flower, where a petal lies on another and where the petals meet the disc, the edge is blended across a pixel.
- **Overlapping heads:** each flower head is drawn at one depth, its centre's, so where two heads overlap (neighbours across the edge of a tile, or swaying into each other) one lies wholly on the other instead of their petals cutting through each other.
- **Tiles:** the meadow is grown in tiles of 25 cm as they come into view, a couple a frame, nearest first, then a ring further out ahead of a drag. Tiles far behind are let go.
  - Each tile is seeded by the meadow's seed and where it is, so it grows the same whenever you come back to it.
  - The drifts are one noise over the whole meadow, so they run on across the tiles without a seam.
  - Only the tiles in view are drawn, with a margin of 16 cm. Looking straight down, an upright stem rooted beyond the edge leans out of view as it rises; but grass and the arching sprigs reach sideways (up to about 25 cm), so the margin takes in most of that. A rare long sprig can still appear at the edge as its tile comes in.
- **In view:** a phone at the default height sees about 1.1 m by 0.5 m: some 16,000 blades, 11,000 leaves and 1,700 flowers drawn.
  - Standing back is capped at about 3 m² of ground in view, whatever the screen's shape.
  - From above 1.9 m, plainer meshes (fewer segments to a blade, a leaf and a flower) are drawn.
- **The sun's view:** the shadow map is fitted to the ground in view each frame, so it is as sharp standing back as close. Leaves and blades are drawn into it with the plainer meshes (their outlines are cut in the fragment shader the same); flowers with their own, or a cup would shade itself.
- **The ground** is drawn tile by tile, with how much the plants cover it at the tile's corners (the ecology, between them by their share): it sets how much light reaches the ground and the plants low down, and where the bare earth shows.
- **Frame rate:** if frames come slower than about 38 a second, fewer pixels are drawn; when they are quick again for a few seconds (as when you come closer and fewer plants are in view), more, back up to the screen's own.

![On a bigger screen](meadow/v-wide.jpg)

## Query

| | |
|---|---|
| `seed` | the meadow (default 1) |
| `wind` | how hard it blows, 0 … 3 (default 1) |
| `cam` | the camera's height in metres, 0.74 … 3 (default 1.6; less on a wide screen) |
| `x`, `y` | where it looks, in metres (default: the nearest edge of a bed of wildflowers) |
| `t` | seconds: the moment to start from, or to hold |
| `still` | time held (for pictures) |
| `preview` | the lab index's quiet card |

![Another meadow](meadow/v-seed7.jpg)

Code: `client/meadow/` (`meadow.ts` grows it, `shaders.ts` and `render.ts` draw it). Test: `node cells/lab/devtools/meadow.test.mjs`. Pictures: `node cells/lab/views.mjs meadow`.
