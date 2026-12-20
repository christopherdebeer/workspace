/**
 * Meadow's views: the pictures its README is written around. Made with `node cells/lab/views.mjs meadow`; each is
 * `static/meadow/v-<name>.jpg`. All with time held (`still`), so a picture is one moment of the breeze.
 */
export const ready = '__meadow';
const PHONE = { width: 390, height: 844 };
export const views = [
  { name: 'phone', group: 'The meadow', title: 'From above', caption: 'a patch of wild meadow from about head height, looking down: cosmos, golden daisies, scarlet rounds, purple stars, chamomile, forget-me-nots and white sprays over clover, grass and needle tufts', query: 'seed=1&still&t=6', size: PHONE },
  { name: 'close', group: 'The meadow', title: 'Closer', caption: 'the camera as close as it comes, over a cosmos: its ruffled, toothed petals with their veins, the florets of its disc in spirals, a scarlet round lying under it', query: 'seed=1&still&t=6&cam=0.74&x=-0.03&y=0.33', size: PHONE, settle: 4000 },
  { name: 'wide', group: 'The meadow', title: 'On a bigger screen', caption: 'the same meadow in landscape: the patch grows with the screen, the flowers stay their size', query: 'seed=1&still&t=6', size: { width: 1280, height: 800 }, settle: 5000 },
  { name: 'calm', group: 'The wind', title: 'Still air', caption: 'no wind (`wind=0`): only each plant’s own small rocking', query: 'seed=1&still&t=6&wind=0', size: PHONE },
  { name: 'gusty', group: 'The wind', title: 'A strong breeze', caption: '`wind=2.5`: the tall cosmos lean furthest, their stems showing, the ground cover hardly moves', query: 'seed=1&still&t=6&wind=2.5', size: PHONE },
  { name: 'seed7', group: 'The wind', title: 'Another meadow', caption: '`seed=7`: other drifts of each kind', query: 'seed=7&still&t=6', size: PHONE },
];
