# Meadow

A patch of wild meadow seen from straight above, as if standing in it and looking down at your feet, swaying in a breeze.

![From above](meadow/v-phone.jpg)

## What grows

- **Flowers:**
  - **cosmos:** the tallest, up to about 65 cm, with eight wedge petals toothed at the tip, in magenta, pink, blush, white and crimson, and fine needle leaves;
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
- **Drifts:** each kind grows thickest in its own drifts (seeded noise), so the blues gather in one place and the whites in another, as they do.

![Closer](meadow/v-close.jpg)

## The light

- A high sun from the upper left, with real shadows (a shadow map): a cosmos shades the clover under it, and a petal shades the one under it.
- The deeper into the meadow, the less light reaches: the gaps between the plants go dark, so the flowers stand out against them.
- Petals:
  - each petal is tilted a little its own way and catches the light differently;
  - petals are cupped toward their tips and curl at the edges;
  - fine streaks run along them, and their bases sit deeper in colour, in the disc's shade.
- Discs are domed and packed with florets in spirals.
- A filmic tone curve.

## The wind

- **One wind field over the meadow:** a steady push, with gusts that travel downwind across it and a little cross-wind. Its direction wanders slowly.
- **A plant bends as one:** whatever is at a given height moves with the wind at the plant's own root, scaled by the square of its height. So a flower stays on its stem, a leaflet on its sprig, and the clover hardly moves while the cosmos lean furthest. Each plant also rocks about the push at its own rate.
- **Touch it** and the flowers lean away from your finger, as hard as you move it.

![Still air](meadow/v-calm.jpg)
![A strong breeze](meadow/v-gusty.jpg)

## How it's drawn

- **WebGL 2**, three instanced draws over the ground, first from the sun into the shadow map and then into the frame:
  - **blades:** a curve with a width, for grass, needles, stems and leaflets;
  - **leaves:** a bent card with its outline and veins drawn in the fragment shader;
  - **flowers:** a cupped disc drawn petal by petal in the fragment shader, with overlapping petals in an order, the higher shading the lower.
- **Smooth edges:** alpha-to-coverage on an antialiased frame. A needle thinner than a pixel is drawn a pixel wide and as faint as it is thin.
- **Patch size:** the patch grows with the screen and the flowers stay their size. A phone's patch is about 1.2 m by 0.55 m: some 12,000 blades, 8,000 leaves and 1,300 flowers.
- **Frame rate:** if frames come slower than about 38 a second, fewer pixels are drawn.

![On a bigger screen](meadow/v-wide.jpg)

## Query

| | |
|---|---|
| `seed` | the meadow (default 1) |
| `wind` | how hard it blows, 0 … 3 (default 1) |
| `cam` | the camera's height in metres, 0.6 … 3 (default 1.6) |
| `t` | seconds: the moment to start from, or to hold |
| `still` | time held (for pictures) |
| `preview` | the lab index's quiet card |

![Another meadow](meadow/v-seed7.jpg)

Code: `client/meadow/` (`meadow.ts` grows it, `shaders.ts` and `render.ts` draw it). Test: `node cells/lab/devtools/meadow.test.mjs`. Pictures: `node cells/lab/views.mjs meadow`.
