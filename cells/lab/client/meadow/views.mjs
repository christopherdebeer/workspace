/**
 * Meadow's views: the pictures its README is written around. Made with `node cells/lab/views.mjs meadow`; each is
 * `static/meadow/v-<name>.jpg`. All with time held (`still`), so a picture is one moment of the breeze.
 */
export const ready = '__meadow';
const PHONE = { width: 390, height: 844 };
export const views = [
  { name: 'phone', group: 'The meadow', title: 'From above', caption: 'where it starts: the edge of a bed of wildflowers, from about head height, looking down: cosmos, golden daisies and scarlet rounds giving way to a clover lawn with chamomile and white sprays', query: 'seed=1&still&t=6', size: PHONE },
  { name: 'close', group: 'The meadow', title: 'Closer', caption: 'the camera as close as it comes, over cosmos in the wildflower bed: ruffled, toothed petals with their veins, the florets of a disc in spirals; focused on the scarlet rounds, the cosmos nearest the eye soft above them and the ground soft below', query: 'seed=1&still&t=6&cam=0.74&x=6.55&y=-0.29', size: PHONE, settle: 4000 },
  { name: 'wide', group: 'The meadow', title: 'On a bigger screen', caption: 'the same place in landscape: more of the meadow, the flowers their size', query: 'seed=1&still&t=6', size: { width: 1280, height: 800 }, settle: 5000 },
  { name: 'wildflowers', group: 'Places', title: 'A bed of wildflowers', caption: 'cosmos crowding, with golden daisies and scarlet rounds under them: the rarest place, and the richest', query: 'seed=1&still&t=6&cam=2.2&x=7.25&y=0', size: PHONE },
  { name: 'grassland', group: 'Places', title: 'Grassland', caption: 'a sward of long upright grass with needle tufts and sprigs, a few flowers scattered through it', query: 'seed=1&still&t=6&cam=2.2&x=0.82&y=-1.55', size: PHONE },
  { name: 'hollow', group: 'Places', title: 'A damp hollow', caption: 'forget-me-nots running together into a blue carpet, purple stars, lobed leaves', query: 'seed=1&still&t=6&cam=2.2&x=0&y=0', size: PHONE },
  { name: 'clearing', group: 'Places', title: 'A clearing', caption: 'bare earth in the sun: grit, pebbles and dead stalks, a few plants holding on, their shadows sharp on the ground', query: 'seed=1&still&t=6&cam=2.2&x=-2.46&y=-7.61', size: PHONE },
  { name: 'boulder', group: 'Rocks', title: 'A boulder', caption: 'a boulder in the clover lawn: grey stone with lichen crusts (one orange), moss on its shaded side and round its foot, two cushions of mossy saxifrage flowering on its top, the clover and the chamomile right up to it', query: 'seed=1&still&t=6&cam=1.4&x=0.6&y=3.5', size: PHONE },
  { name: 'saxifrage', group: 'Rocks', title: 'Saxifrage on the stone', caption: 'closer: a cushion of tiny rosettes on the stone with its white flowers, a bee working them, the moss beside it a pile of tiny shoots; the focus on the stone', query: 'seed=1&still&t=6&cam=0.8&x=0.7&y=3.48', size: PHONE, settle: 4000 },
  { name: 'brushed', group: 'The touch', title: 'Brushed through', caption: 'a finger has just brushed left to right through the middle (`stroke=…`): the plants pushed aside to either side of its path, a channel through the white sprays, the stems curving away', query: 'seed=1&still&t=6&wind=0&cam=1&x=1.8&y=4.66&stroke=1.7,4.66,1.9,4.66', size: PHONE },
  { name: 'unbrushed', group: 'The touch', title: 'The same, untouched', caption: 'the same moment with no finger, to compare', query: 'seed=1&still&t=6&wind=0&cam=1&x=1.8&y=4.66', size: PHONE },
  { name: 'bee', group: 'Life', title: 'A bee at work', caption: 'close over the wildflowers: a honeybee working a scarlet round (top middle); an old cosmos browning, top right', query: 'seed=1&still&t=6&cam=0.9&x=6.55&y=-0.29', size: PHONE, settle: 4000 },
  { name: 'insects', group: 'Life', title: 'Insects at their own size', caption: 'a wildflower bed in landscape, the insects at their own size: a white basking on a white cosmos (left), bees on the golden daisies', query: 'seed=1&still&t=12&wind=0.6&cam=1.1&x=6.5&y=0.6', size: { width: 1280, height: 800 }, settle: 5000 },
  { name: 'cloud', group: 'The weather', title: 'A cloud coming over', caption: 'a cloud’s shadow drifting across (the default fair weather, a moment later than the others): on the right the meadow in its shade, softer and cooler, its shadows gone; on the left still in the sun', query: 'seed=1&still&t=14', size: { width: 1280, height: 800 }, settle: 5000 },
  { name: 'overcast', group: 'The weather', title: 'Overcast', caption: '`weather=overcast`: no sun, the light even and soft from the whole sky, no shadows but the dark between the plants, the eye opened up to it', query: 'seed=1&still&t=6&weather=overcast', size: PHONE },
  { name: 'calm', group: 'The wind', title: 'Still air', caption: 'no wind (`wind=0`): only each plant’s own small rocking', query: 'seed=1&still&t=6&wind=0', size: PHONE },
  { name: 'gusty', group: 'The wind', title: 'A strong breeze', caption: '`wind=2.5`: the tall cosmos lean furthest, their stems showing, the ground cover hardly moves', query: 'seed=1&still&t=6&wind=2.5', size: PHONE },
  { name: 'seed7', group: 'The wind', title: 'Another meadow', caption: '`seed=7`: another meadow, other places', query: 'seed=7&still&t=6', size: PHONE },
];
