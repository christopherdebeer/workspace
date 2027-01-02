/**
 * The lab's experiments, as the front page (front.ts) shows them: a line and a picture each, in kinds; the experiment
 * itself running where it can be; its blurb, README and presets (the same experiment opened a particular way: a query
 * string on its page).
 *
 * Most live in this cell: `page` is the experiment's page under static/ (its script is `{{app}}`, filled with the
 * bundle's hashed path); `readme` is its README (markdown), rendered as a page of its own.
 *
 * One can also be a **cell of its own**: `at` is its address, and there is no `page`. It is listed, found and shown
 * running like the others, and `/<id>?…` goes to it, query and all. That is for cells that belong in the lab's company
 * but were never in it, and for an experiment that has outgrown the lab: give it `at` in place of `page`, and every
 * link to it still works.
 */
export interface Preset {
  label: string;
  /** the query string it opens with (no `?`) */
  query: string;
}
export interface Experiment {
  id: string;
  title: string;
  /** what you would do with it: one of KINDS */
  group: Kind;
  /** what it is, in one line for a tile (60 letters or so) */
  line: string;
  /** what it is, at length */
  blurb: string;
  /** other words it should be found by */
  tags: string[];
  /** its page under static/ (or, for one that is a cell of its own, `at`) */
  page?: string;
  /** the address of the cell it is, if it isn't in this one: `https://…` with no trailing slash or query */
  at?: string;
  /** the query its live preview opens with: small and quiet */
  preview: string;
  /** the query its poster is taken at, if another moment shows it better than the preview does (posters.mjs) */
  poster?: string | { query?: string; /** seconds */ wait?: number; from?: string; at?: string };
  /** the same for the wide picture a link to it is shown with (posters.mjs --cards), if its poster's moment isn't good wide */
  card?: { query?: string; wait?: number; from?: string; at?: string; /** of the window it is taken in, if not 800 (a multiple of 40: 480) */ width?: number };
  readme?: string;
  /** the markdown in its assets folder is shown as research notes, at /<id>/notes (notes.ts) */
  notes?: boolean;
  presets: Preset[];
}

/** the kinds, in the order the front page has them, each with what is in it */
export const KINDS = {
  Play: 'games',
  Wander: 'places to be in',
  Build: 'toys to make things with',
  Look: 'things to see up close',
  Think: 'reading, chance, sound, ideas',
  Film: 'a short film, in the making',
  Bench: 'instruments and studies',
} as const;
export type Kind = keyof typeof KINDS;

/** the ones the front page opens on, one after another */
export const SHOWCASE = ['switchback', 'meadow', 'volley', 'stillwater', 'mote', 'rescue-coast', 'labyrinth', 'drive', 'fab', 'taohua', 'squishy', 'fungi'];

export const EXPERIMENTS: Experiment[] = [
  {
    id: 'mermaid', title: 'Current', group: 'Think', tags: ['mermaid', 'WebGL', 'mechanism', 'machine', 'flowchart', 'state', 'fork', 'join', 'simulation'],
    line: 'Turn Mermaid into a working mechanical computer',
    blurb: 'Three wheels run at different speeds. A latch waits for all three. Brake a wheel, switch a route or change a single word in the source to see how a working machine gets stuck.',
    page: 'static/mermaid.html', preview: 'preview', readme: 'static/mermaid.md',
    presets: [{ label: 'Three speeds', query: 'sample=clutch' }, { label: 'Deadlock', query: 'sample=fault' }, { label: 'Switchyard', query: 'sample=sort' }, { label: 'Escapement', query: 'sample=loop' }, { label: 'Print works', query: 'sample=press' }],
  },
  // living outside the lab: cells of their own, and Sentinels, a site of its own (github.com/christopherdebeer/sentinels)
  {
    id: 'drive', title: 'Drive', group: 'Play', tags: ['game', 'car', 'real world', 'map', 'pixel', 'endless', 'exploring', 'cell'],
    line: 'Drive the real world, anywhere on Earth, in pixels',
    blurb: 'A pixel-art driving game over the real world: the roads, buildings and water of OpenStreetMap on the real lie of the land, streamed in round the car as you go, with fog over everything you haven\'t driven past yet. It starts on top of El Capitan; elsewhere is anywhere.',
    at: 'https://c15r-drive.on.parc.land', preview: '', poster: { wait: 25 },
    presets: [{ label: 'El Capitan', query: '' }, { label: 'anywhere on Earth', query: 'random=1' }],
  },
  {
    id: 'stillwater', title: 'Stillwater', group: 'Wander', tags: ['for children', 'numbers', 'counting', 'learning', 'maths', 'water', 'nature', 'boat', 'endless', 'cell'],
    line: 'Row down a lily river, counting as you go',
    blurb: 'A quiet numeracy journey down an endless lily river, for roughly ages four to eight: from seeing how many, through adding and equal groups, to the times tables. Dew gathers on the lily pads, the river asks for a number, and answering it carries the boat on; it remembers what you know, and asks a little more next time.',
    at: 'https://c15r-stillwater.on.parc.land', preview: 'seed=3', poster: { wait: 14 },
    presets: [{ label: 'the river', query: '' }],
  },
  {
    id: 'sentinels', title: 'Sentinels', group: 'Think', tags: ['sound', 'birdsong', 'audio', 'calm', 'nature', 'wearable', 'hardware', 'research', 'science'],
    line: 'Could quiet birdsong tell a city brain it is safe?',
    blurb: 'A small, open exploration of one hypothesis: that birdsong, kept as low as quiet talk, tells an old part of the brain that nothing is hunting near by, and that something you wear could say so all day in a city. Listen to the chorus it proposes: a UK garden or a New Zealand bush, every call made on the spot from what is known of each species, and none of it recorded or looped. With the evidence, what the evidence does not say, a design for the device, and a plan for finding out whether it does anything.',
    at: 'https://sentinels.parc.land', preview: '', poster: { wait: 6 },
    presets: [{ label: 'the idea', query: '' }],
  },
  { id: 'simcap', title: 'SIMCAP · magnetic observatory', group: 'Bench', tags: ['hand', 'hardware', 'sensor', 'science', 'magnets', 'hci'],
    line: 'Finger magnets and one palm sensor: can it see your hand?', blurb: 'Five passive finger magnets, one palm sensor: a virtual observation and inverse-inference bench. Compare fixed-reference, attitude-corrected and differential measurements over seeded held-out orientations; vary noise, offsets, magnet displacement and sensor clipping. Synthetic research, not a calibrated device.', page: 'static/simcap.html', preview: 'preview', readme: 'static/simcap.md', notes: true, presets: [{label:'observatory',query:''}] },
  {
    id: 'lit-avatar', title: 'lit · Avatar Lab', group: 'Bench', tags: ['character', 'animation', 'avatar', 'hci'],
    line: 'A small 3D flame with a face',
    blurb: 'A small 3D flame by lit. One body carries its face through every turn, blink and hop. A workshop for developing an avatar without changing the chat profile.',
    page: 'static/lit-avatar.html', preview: 'preview&yaw=24', readme: 'static/lit-avatar.md',
    presets: [{ label: 'workshop', query: '' }, { label: 'three-quarter', query: 'yaw=42' }, { label: 'profile', query: 'yaw=85' }],
  },
  {
    id: 'things', title: 'Things', group: 'Think', tags: ['concepts', 'shared', 'abstract', 'hci'],
    line: 'Three shapes. Relate them, group them, go inside',
    blurb: 'Three things. Relate, enclose, compose, enter. A study of conceptualisation before computation: shared identities, private viewpoints, and abstractions made by inhabitants.',
    page: 'static/things.html', preview: 'preview', readme: 'static/things.md', presets: [{label:'enter',query:''}],
  },
  {
    id: 'truthmine', title: 'Truth Mine', group: 'Think', tags: ['measuring', 'shared', 'instruments', 'abstract', 'hci'],
    line: 'Something is changing. Measure it, and leave the tool',
    blurb: 'Something is changing. Leave a trace, compare moments, compose an instrument and leave it for another inhabitant. A small experiment in a world that grows through inquiry.',
    page: 'static/truthmine.html', preview: 'preview', readme: 'static/truthmine.md', presets: [{label:'enter',query:''}],
  },
  {
    id: 'penny', title: 'Penny Vision', group: 'Look', tags: ['anaglyph', 'stereo', 'engraving', 'optics', 'hci'],
    line: 'Engraved plates in red and cyan, for 3D glasses',
    blurb: 'Virtual reality for small change. Three engraved optical plates in red and cyan. Turn the specimen, rack the focus, and watch the two impressions register.',
    page: 'static/penny.html', preview: 'preview', readme: 'static/penny.md',
    presets: [{ label: 'Armillary', query: 'plate=armillary' }, { label: 'Volute', query: 'plate=volute' }],
  },
  {
    id: 'piste', title: 'Piste', group: 'Play', tags: ['game', 'physics', 'sport', 'lessons', 'hci'],
    line: 'Fence with two thumbs, through your own mask',
    blurb: 'A fencing bout seen through your own mask, with two thumbs. Nothing in it is animated: the épée is a flexible blade solved in two-thousandths of a second (a tapered beam with its set, held by a hand of two heavy points pulled by muscles that can only push so hard), so a beat on the foible moves it and a beat on the forte doesn\'t, a bind slides, a point pressed home bends the blade into an arc. The tip is a button: it has to be pushed along its axis with 750 g for a couple of milliseconds to light the lamp, and the box gives the other fencer 45 ms to answer. The left thumb is the body (push up to extend, further to lunge; tap to advance; down to retreat), the right thumb the hand (across to parry, up and down for the point). Fourteen lessons teach it in the order a fencer learns: distance, the straight arm, the lunge, the advance-lunge, the parries in quarte, sixte, septime and octave with their ripostes, the stop-hit, the point in line, the beat attack, the disengage, the one-two, second intention. A coach sets each one up, a judge reads the bout (was the arm first? where did the parry meet?), and the pace speeds up as you get it right. Against an opponent, bullet time slows the moments that decide a touch, less at each level, and every touch is replayed slowly from the side. An arm held out tires in seconds; the opponent goes for whatever your bell leaves open, won\'t walk onto your point in line, and beats a tired one. Three minutes on the clock, then a priority minute.',
    page: 'static/piste.html', preview: 'preview&seed=2&t=2', readme: 'static/piste.md',
    presets: [{ label: 'learn or fence', query: '' }, { label: 'the study: one step, one turn of the wrist', query: 'study' }, { label: 'lesson: parry quarte', query: 'lesson=quarte' }, { label: 'lesson: the one-two', query: 'lesson=one-two' }, { label: 'novice (bullet time)', query: 'level=0' }, { label: 'master (none)', query: 'level=3' }, { label: 'watch', query: 'auto' }, { label: 'from the side', query: 'auto&view=side&readout' }, { label: 'slowly, from the side', query: 'auto&view=side&readout&time=0.2' }, { label: 'over the shoulder', query: 'auto&view=over' }, { label: 'a dummy to hit', query: 'ai=dummy' }, { label: 'a dummy, arm out', query: 'ai=line&readout' }, { label: 'foil', query: 'weapon=foil' }, { label: 'to fifteen', query: 'to=15' }],
  },
  {
    id: 'rushes', title: 'Rushes', group: 'Film', tags: ['video', 'editing', 'story', 'script'],
    line: 'The cutting room for A Dialogue: takes, cuts, script',
    blurb: 'A photographic film production workspace. Follow A Dialogue from its screenplay and contact sheets to directed performances, compare three opening cuts, and trace each take back to the script revision that informed it.',
    page: 'static/rushes.html', preview: 'preview', poster: { from: 'rushes/f11.jpg', at: '38% 50%' }, readme: 'static/rushes.md',
    presets: [{label:'Assembly',query:''},{label:'Naturalism',query:'cut=naturalism'},{label:'Duration',query:'cut=duration'}],
  },
  {
    id: 'dialogue', title: 'A Dialogue', group: 'Film', tags: ['story', 'train', 'previs', 'script'],
    line: 'A short film on a night train, blocked out shot by shot',
    blurb: 'A short film blocked out before any of it is made: a two-hander written in 2009, on a night train into Edinburgh, where a stranger sits down beside William and starts a conversation he would rather not have. The carriage from the plan in plain boxes (four-seat bays, a vestibule, racks, light strips, glass that reflects the carriage at night), the two men and their blocking, the train slowing into Waverley, and the 27 shots of the shot list cut from its seven camera positions at their lenses and lengths, with the dialogue as closed captions. Three views of one moment: the shot at 2.39:1 with the plan beside it, the plan from above with every camera’s view, and an orbit round the carriage with every frustum. Beside it, the whole production sheet it plays from, verbatim: every column of the shot list, the generation plan, the Bible, the references and the 2009 script. Built to the plan, some shots don’t come out as the sheet says (the close-ups are extreme close-ups in so small a bay; William walks out of shot 22; the last shot wipes past him), so the blockout proposes revisions, each with what it measured, and plays them; the sheet as written is a tap away. And it is the geometry the pictures will be generated over: every shot rendered as plates (depth, normals, line art, object IDs, pose), with a manifest of cameras and keypoints, at /dialogue/a/plates.json.',
    page: 'static/dialogue.html', preview: 'preview&t=27', readme: 'static/dialogue.md',
    presets: [{ label: 'play', query: '' }, { label: 'the plan', query: 'view=plan' }, { label: 'orbit', query: 'view=orbit&shot=6' }, { label: 'the stranger sits', query: 'shot=6' }, { label: 'the reflection', query: 'shot=13&paused' }, { label: 'the ledger line', query: 'shot=18' }, { label: 'Waverley', query: 'shot=21' }, { label: 'the platform', query: 'shot=26&paused' }, { label: 'no captions', query: 'cc=0' }, { label: 'with this shot’s row', query: 'shot=7&sheet=shot&paused' }, { label: 'the shot list', query: 'sheet=list&paused' }, { label: 'the generation plan', query: 'sheet=gen&paused' }, { label: 'the bible', query: 'sheet=bible&paused' }, { label: 'the references', query: 'sheet=refs&paused' }, { label: 'the script', query: 'sheet=script&paused' }, { label: 'the revisions', query: 'sheet=rev&paused' }, { label: 'the sheet as written', query: 'rev=0' }, { label: 'the first geometry (boxes)', query: 'geo=1&shot=7&paused' }, { label: 'line art of the forms', query: 'shot=22&pass=lines&paused' }, { label: 'the photographs, projected (shot 7)', query: 'shot=7&pass=projected&paused' }, { label: 'what they cover (orbit)', query: 'view=orbit&shot=7&pass=coverage&paused' }, { label: 'which photograph supplies what (shot 6)', query: 'shot=6&pass=sources&paused' }, { label: 'William as a cutout (shot 7)', query: 'shot=7&pass=projected&paused' }, { label: 'and in the glass (shot 13)', query: 'shot=13&pass=projected&paused' }, { label: 'both men (shot 15)', query: 'shot=15&pass=projected&paused' }, { label: 'depth', query: 'shot=7&pass=depth&paused' }, { label: 'object IDs', query: 'shot=22&pass=ids&paused' }, { label: 'pose', query: 'shot=6&pass=pose' }, { label: 'the glass, as depth', query: 'shot=13&pass=depth&paused' }, { label: 'William leaving, from C8', query: 'shot=22&sheet=shot' }],
  },
  {
    id: 'roofjumps', title: 'Roof Jumps', group: 'Play', tags: ['game', 'endless', 'running', 'animation', 'city'],
    line: 'Run and leap over an endless city of roofs',
    blurb: 'A figure running over an endless city of rooftops, in any direction, leaping whatever is in the way. A study of two things only: the geometry (chunks of plain boxes on a one-metre lattice, made from a seed as you reach them, with the places a hand can take tagged on them: edges, sills, pipes, rails) and a rigged figure of thirteen blocks whose every pose is worked out from what it is doing, its hands taken to whatever hold is in reach. Hold a direction and it does the rest: it finds where it can next stand and throws itself there by whatever move suits (a hop over clutter, a split bound or a flip across a gap, a spring up a storey, a dive down one and a roll out, a slow glide for the long ones), dashes off a clean landing, balances along ledges, runs along walls and up them. Drawn as plainly as it can be, on purpose: one grey, one light, so that looks can be tried over the same geometry later.',
    page: 'static/roofjumps.html', preview: 'preview&seed=1&t=5', poster: { from: 'roofjumps/v-phone.jpg', at: '50% 62%' }, readme: 'static/roofjumps.md',
    presets: [{ label: 'run', query: '' }, { label: 'watch', query: 'auto' }, { label: 'another city', query: 'seed=7' }, { label: 'clay', query: 'auto&look=clay' }, { label: 'wire', query: 'auto&look=wire' }, { label: 'the plan', query: 'auto&plan&readout' }, { label: 'the plan, from above', query: 'auto&plan&readout&eyeDist=38&eyePitch=62' }, { label: 'the holds', query: 'auto&holds&eyeDist=9&eyePitch=28' }, { label: 'slowly', query: 'auto&time=0.25&plan' }, { label: 'a pose sheet', query: 'sheet=hop,bound,flip,spring,dive,glide&side=90&zoom=2.1&far=1' }, { label: 'a run, frame by frame', query: 'strip=5&frames=30&every=0.1&side=80&zoom=1.25' }, { label: 'what each face is', query: 'auto&look=tags' }],
  },
  {
    id: 'splats', title: 'Splats', group: 'Bench', tags: ['rendering', 'graphics', '3d scan'],
    line: 'Gaussian splatting from scratch, on a phone',
    blurb: 'Gaussian splatting from scratch, on a phone: a scene as hundreds of thousands of soft coloured ellipsoids, each projected to an ellipse on the screen and blended back to front. A small viewer written to learn from (the formats, the sort, the projection, each in its own file), with ways to see the parts: every splat\'s ellipse, its footprint, the point cloud underneath. A scene made of splats here, three captured ones, or your own .splat or .ply. And One Stone: a boulder drawn in splats on paper, each feature drawing itself (a broken seam, a wash under the ledge, moss stipple, profile accents chosen for the view), simplifying by what each mark is for.',
    page: 'static/splats.html', preview: 'preview&scene=stone', readme: 'static/splats.md',
    presets: [{ label: 'a composed scene', query: 'scene=composed&look=wash' }, { label: 'composed, dry, orbit', query: 'scene=composed&look=dry&orbit' }, { label: 'bench: edit a stroke', query: 'scene=bench' }, { label: 'mist, lit by a tiny network', query: 'scene=mist&light=neural' }, { label: 'mist, error from the reference', query: 'scene=mist&light=neural&diff&bank=9' }, { label: 'brushes', query: 'scene=brushes&look=wash' }, { label: 'brushes, dry', query: 'scene=brushes&look=dry&detail=0.55' }, { label: 'one stone', query: 'scene=stone&look=wash' }, { label: 'sparse', query: 'scene=stone&look=wash&detail=0.25' }, { label: 'dry', query: 'scene=stone&look=dry&detail=0.55' }, { label: 'orbit', query: 'scene=stone&look=wash&detail=0.55&orbit' }, { label: 'brush features', query: 'scene=stone&look=wash&detail=0.25&brush' }, { label: 'garden', query: 'scene=garden' }, { label: 'the ellipses', query: 'scene=garden&mode=1' }, { label: 'plush (9 MB)', query: 'scene=plush' }, { label: 'shoe (9 MB)', query: 'scene=nike' }, { label: 'train (33 MB)', query: 'scene=train' }],
  },
  {
    id: 'depth-splats', title: 'Depth Splats', group: 'Bench', tags: ['rendering', 'graphics', 'video', '3d scan'],
    line: 'Turn a video into a 3D set you can orbit',
    blurb: 'Preview video as depth splats, then track the camera and assemble keyframes into a persistent set in the browser. Orbit the set, inspect coverage and confidence, and round-trip a four-tile PNG through an image editor. Goldberg presets compare reconstructed views with withheld frames from the original café surveys.',
    page: 'static/depth-splats.html', preview: 'preview', readme: 'static/depth-splats.md',
    presets: [{ label: 'Images and sheets', query: 'studio' }, { label: 'a Rushes take', query: 'capture' }, { label: 'still', query: 'still' }, { label: 'splat opacity', query: 'cover&drift=8' }, { label: 'torn', query: 'edges=torn&drift=8' }, { label: 'facing you', query: 'face=you' }, { label: 'sparse, big discs', query: 'grid=128&size=2.2' }, { label: 'the close-up', query: 'take=ef85b0c5' }, { label: 'Goldberg set: held-out reveal', query: 'set=A&frame=94&view=wipe' }, { label: 'Goldberg set: error', query: 'set=A&frame=94&view=error' }, { label: 'Goldberg set: A + B', query: 'set=AB&frame=156' }],
  },
  {
    id: 'volley', title: 'Volley', group: 'Play', tags: ['game', 'one finger', 'physics', 'breaking', 'tiles', 'sound'],
    line: 'Throw a ball up through sheets of glazed tile, and catch it',
    blurb: 'A ball thrown up into fired and glazed sheets and caught again, with no paddle. You are lying on your back; above you hang sheets of tiled clay, one behind another: rosettes, fans and ringed holes in faceted tiles, the glaze in bands. The ball breaks the tile it strikes and falls back, and wherever it comes back through the screen a hand has to be there: a touch made at the last moment catches it (let go to throw), a finger long down is a sprung pad, a moving finger hits it. How fast your finger moves is how hard the ball goes; thrown hard enough it bursts through. Every six sheets a firing, with its own clays, glazes and air. Five lives (and again from the last firing), four firings against the clock, or free.',
    page: 'static/volley.html', preview: 'preview&seed=1&t=28', readme: 'static/volley.md',
    presets: [{ label: 'play', query: '' }, { label: 'against the clock', query: 'rules=run' }, { label: 'free', query: 'rules=free' }, { label: 'watch', query: 'auto' }, { label: 'watch the course', query: 'auto&rules=run' }, { label: 'pad only', query: 'hand=pad' }, { label: 'catch only', query: 'hand=catch' }, { label: 'no guide ring', query: 'guide=0' }, { label: 'another seed', query: 'seed=7' }],
  },
  {
    id: 'switchback', title: 'Switchback', group: 'Play', tags: ['game', 'race', 'speed', 'tricks', 'endless', 'painted', 'sound'],
    line: 'Motocross down a mountain painted as you ride it',
    blurb: 'A downhill motocross run down a mountain made as you ride it: drawn flat and faceted in a few hard colours (ultramarine sky, pale snow, charcoal rock, orange), its speed drawn as vector shards, smears and flying chunks rather than blur. Drag to steer, drag down to brake; kickers over gaps, whoops, the wall, the drop.',
    page: 'static/switchback.html', preview: 'preview&auto=tricks&seed=3&t=3', poster: { from: 'switchback/v-painted-ride.jpg', at: '50% 40%' }, readme: 'static/switchback.md',
    presets: [{ label: 'ride', query: 'seed=1' }, { label: 'another mountain', query: 'seed=7' }, { label: 'watch', query: 'seed=3&auto=tricks' }, { label: 'cut facets', query: 'seed=1&paint=0' }, { label: 'watch, cut', query: 'seed=3&auto=tricks&paint=0' }],
  },
  {
    id: 'autograph', title: 'Autograph', group: 'Look', tags: ['handwriting', 'font', 'drawing', 'record'],
    line: 'Claude learns to write by hand, and shows its working',
    blurb: 'A hand, learned in public. I don\'t have one, so this is the record of making one: research into handwriting as movement and what graphology claims to read in it (and the evidence that it can\'t), what a hand would mean for me, and then the hand itself, sample by sample, session by session, each kept with the hand that made it, measured, and reviewed in my own words. It ends in a font you can download and an autobiography written in it.',
    page: 'static/autograph.html', preview: 'preview', readme: 'static/autograph.md',
    presets: [{ label: 'the notebook', query: '' }],
  },
  {
    id: 'tactile', title: 'Tactile · pebble in the hand', group: 'Bench', tags: ['hardware', 'device', 'reading', 'firmware'],
    line: 'A handheld reading pebble, simulated with its own firmware',
    blurb: 'A hardware simulation of the Tactile pebble (an M5Stack AtomS3R) for working out its interaction away from the bench. The firmware\'s own direct-dial reader, compiled unchanged from C to WebAssembly behind the board\'s IMU mount, runs on a simulated BMI270 held in a simulated hand: turn the 3D device like a dial and the angle sets the reading speed, centre stops it, and the text stays upright however it is held. Or hold the phone itself as the device. Gauges carry the firmware\'s thresholds, a wrong mount tilts the text as the first v0.7 did on the device, tremor, walking and sensor noise can be dialled in, and sessions record in the device\'s telemetry schema (and device captures replay here).',
    page: 'static/tactile.html', preview: 'preview', readme: 'static/tactile.md',
    presets: [{ label: 'hold it', query: '' }, { label: 'watch it used', query: 'auto' }, { label: 'v0.7.0 mount', query: 'mount=0' }, { label: 'walking', query: 'walk=1' }, { label: 'the phone is the pebble', query: 'mode=motion' }],
  },
  {
    id: 'epaper', title: 'E-paper · round and slow', group: 'Bench', tags: ['hardware', 'device', 'firmware', 'e-paper', 'colour'],
    line: 'A six-ink round screen, simulated with its own driver',
    blurb: 'A simulation of the Waveshare 1.69 inch round e-paper board running the Muse Gadget SDK, before anything is flashed. The SDK\'s status screen and the port\'s panel driver, compiled unchanged from C to WebAssembly, send every command and pixel down simulated wires to the panel\'s two controllers, so a wrong split or order would show here as it would on the glass. Set it up with KEY as on the desk, wait out the eighteen-second refresh or hurry it, put your own picture through the firmware\'s six-ink dithering, unplug the panel, and see what the round glass cuts off.',
    page: 'static/epaper.html', preview: 'preview', readme: 'static/epaper.md', poster: 'preview&still=picture', card: { query: 'preview&still=picture' },
    presets: [{ label: 'set it up', query: '' }, { label: 'a picture in six inks', query: 'still=picture' }, { label: 'what the corners cut', query: 'still=BLE_ADVERTISING&square' }],
  },
  {
    id: 'rsvp', title: 'Afterword · RSVP', group: 'Think', tags: ['reading', 'text', 'rhythm', 'sound', 'hci'],
    line: 'Read one word at a time, on a beat',
    blurb: 'Fixed-recognition-point reading on a steady beat (set by the rhythm of your steps, easing in at each start), the context flowing through the word above and below, tactile regression and seeking, a player that folds away, optional clicks and bass on clause starts; at the end of the text it becomes a pen for the next word; a comprehension check on made passages at chosen speeds; light and dark. All text, position and settings in the URL fragment.',
    page: 'static/rsvp.html', preview: 'preview', readme: 'static/rsvp.md',
    presets: [{ label: 'read', query: '' }],
  },
  {
    id: 'cloudfold', title: 'Cloudfold', group: 'Look', tags: ['cloud', 'sky', 'fractal', 'weather', 'light'],
    line: 'Fold space until it turns into a cloud',
    blurb: 'Keep folding space and hiding symmetry until cloud happens. An evolving volumetric KIFS cloud: orbit, gather, reveal the folds, and move the light from day through afterglow to storm.',
    page: 'static/cloudfold.html', preview: 'preview&seed=1947', readme: 'static/cloudfold.md',
    presets: [{ label: 'daylight', query: 'seed=1947' }, { label: 'afterglow', query: 'seed=1947&light=dusk' }, { label: 'storm', query: 'seed=819&light=storm&fullness=.8' }, { label: 'reveal the folds', query: 'seed=1947&conceal=0&still' }],
  },
  {
    id: 'blocks', title: 'Blocks', group: 'Build', tags: ['toy', 'architecture', 'stone', 'garden'],
    line: 'Set plain stones; courts, houses and gardens appear',
    blurb: 'Plain stone blocks on a slab, set with a finger; what they become is read from how they are put together. Ring some ground with walls and it becomes a paved court with a tiled pool, rose beds and cypresses, and windows looking onto it. Two or three across and two high is a house, whatever its plan: one colour, tiled roofs, and a front door where you would look for it. A broad roof over a room bears a dome. Stack blocks for a column, span a gap for an arch, wall in a wide basin for a harbour. Each cell, stone or empty, is read from the cells round it and filled with small cubes, twelve a side.',
    page: 'static/blocks.html', preview: 'preview', card: { query: 'preview&built', wait: 12 }, readme: 'static/blocks.md',
    presets: [{ label: 'build', query: '' }, { label: 'a courtyard house', query: 'demo=courtyard' }, { label: 'a castle', query: 'demo=castle' }, { label: 'a hall with a dome', query: 'demo=hall' }, { label: 'an arcade', query: 'demo=arcade' }, { label: 'an aqueduct', query: 'demo=aqueduct' }, { label: 'standing stones', query: 'demo=stones' }, { label: 'a house', query: 'demo=house' }, { label: 'a harbour', query: 'demo=harbour' }, { label: 'a cliff village', query: 'demo=cliff' }, { label: 'a pier', query: 'demo=pier' }, { label: 'the stuffs', query: 'demo=courtyard&debug=3' }],
  },
  {
    id: 'village', title: 'Village', group: 'Build', tags: ['toy', 'architecture', 'stone', 'light'],
    line: 'Set plain stones; real houses stand there, in real light',
    blurb: 'Blocks again, made of real parts. You set the same plain blocks with a finger, and nothing else. What they make is planned as a builder would plan it, whatever its shape: a house gets its roofs, its windows by the bay, shutters, balconies and a front door; a wall its battlements or coping; a span its arch, stone by stone; a mass of stone becomes a crag with terraces on it. Then the light is gathered, a hundred pictures averaged into one, with soft shadows and the glow that sunlit walls throw on each other. Morning, noon, evening or night.',
    page: 'static/village.html', preview: 'preview&passes=48', poster: { query: 'preview&passes=64&near=.72', wait: 50 }, card: { query: 'preview&passes=64&near=.62', wait: 50 }, readme: 'static/village.md',
    presets: [{ label: 'build', query: '' }, { label: 'a cliff village', query: 'demo=cliff' }, { label: 'a courtyard house', query: 'demo=courtyard' }, { label: 'a castle', query: 'demo=castle' }, { label: 'a hall with a dome', query: 'demo=hall' }, { label: 'a harbour', query: 'demo=harbour' }, { label: 'a house', query: 'demo=house' }, { label: 'an arcade', query: 'demo=arcade' }, { label: 'an aqueduct', query: 'demo=aqueduct' }, { label: 'follies', query: 'demo=stones' }, { label: 'how fast it goes', query: 'demo=cliff&stats' }],
  },
  {
    id: 'rescue', title: 'Rescue Race', group: 'Play', tags: ['game', 'for children', 'sea', 'race', 'boats'],
    line: 'Lily’s first game: pick up the most people, then race home',
    blurb: 'A game designed by Lily. Little people are waiting out on the sea in tiny boats of every colour; steer your boat near enough and they jump across onto yours. Rescue as many as you can and reach the finish line: four other boats are out there doing the same, and the winner is the boat that rescued the most, 1st to 5th. Hold a finger where you want to go.',
    page: 'static/rescue.html', preview: 'preview', readme: 'static/rescue.md',
    presets: [{ label: 'play', query: '' }, { label: 'a new sea', query: 'seed=moss-ford-7' }, { label: 'mid-race', query: 'auto&t=45' }, { label: 'the five racing', query: 'auto' }, { label: 'the finish', query: 'view=podium' }],
  },
  {
    id: 'rescue-coast', title: 'Lily’s Rescue Boats', group: 'Play', tags: ['game', 'for children', 'sea', 'weather', 'boats', 'sound'],
    line: 'Lily’s lifeboat game: bring all the boats home',
    blurb: 'All boats home: Lily’s lifeboat game, built from the concept boards. The Rescue Service: your crew (one of Lily’s five, in its colour) in the boat you choose (the all-weather lifeboat; the inshore boat, quick but bumpy alongside; the harbour launch, slow but steadiest) moored at the end of the lamp-lit pier of a little harbour, timber jetties all round it with fishing boats, dinghies and yachts moored along them, the town come down to see you off; two neighbouring crews in the other kinds of boat in their own little harbours down the coast. The calls come in on the radio, each in a station’s stretch: near the harbours first, then along the coast, then the bigger ones out at sea (a yacht that’s lost its mast); the neighbours help with any left waiting. Come alongside and hold steady (easier in the lee of a headland, or with the little boat sheltered by your own hull) and they climb aboard; when everyone’s been found, each crew brings theirs home to its own quay. The weather changes through the day: a squall, a fog bank, evening into night. Everyone home, then the crews’ honours. And the Rally, Lily’s race as she wrote it: five lifeboats up the channel to the harbour mouth, 1st to 5th. You steer by putting your finger anywhere on the sea and dragging (or a stick in a corner).',
    page: 'static/rescue-coast.html', preview: 'preview&seed=1', readme: 'static/rescue-coast.md',
    presets: [{ label: 'play', query: '' }, { label: 'the Rally', query: 'mode=rally' }, { label: 'moored in the harbour', query: 'seed=1&t=0&still' }, { label: 'the harbour from above', query: 'seed=1&ref=harbour' }, { label: 'a neighbour’s harbour', query: 'seed=1&ref=neighbour&n=1' }, { label: 'in the inshore boat', query: 'kind=inshore' }, { label: 'in the harbour launch', query: 'kind=launch' }, { label: 'along the coast', query: 'seed=1&auto&boat=0&t=30' }, { label: 'coming alongside', query: 'seed=1&auto&t=41.2&near=0' }, { label: 'a dismasted yacht', query: 'seed=1&auto&t=112.3&near=4' }, { label: 'out at sea, at sunset', query: 'seed=1&auto&follow=1&t=130' }, { label: 'a full deck', query: 'seed=1&auto&boat=0&t=192' }, { label: 'safe ashore', query: 'seed=1&auto&boat=0&t=210.6' }, { label: 'the stick in a corner', query: 'hand=right' }, { label: 'the lifeboat', query: 'seed=1&auto&t=20&study' }, { label: 'a storm', query: 'seed=1&auto&t=44&weather=stormy' }, { label: 'fog', query: 'seed=1&auto&t=40&weather=foggy' }, { label: 'night', query: 'seed=1&auto&t=60&weather=night' }, { label: 'everyone home', query: 'seed=1&auto&view=podium' }, { label: 'the Rally’s finish', query: 'seed=1&auto&mode=rally&view=podium' }],
  },
  {
    id: 'labyrinth', title: 'Labyrinth', group: 'Build', tags: ['toy', 'architecture', 'stone', 'town', 'land'],
    line: 'Stone that works out how to stand up as you draw it',
    blurb: 'Architecture that follows the hand, on a piece of land: shelves, a ravine with a stream, an outcrop (or the flat travertine slab). Built on a grid of half cells, so a wall or a path is thin unless it\'s built up, and a pier, a setback or a recess can be half a cell; a flight still climbs a level a cell. Five brushes: auto reads gestures (tap raises, trace builds a wall, reaches out or climbs) and the stone works out what it takes to stand; a piece brush for one thing exactly, or dressing (brick, marble, moss, ivy, parapets, lanterns, pots); take; and select, to take up a piece or a whole arcade, flight or tower and read it another way. Arches and arcades under what has nothing beneath it, courtyards where walls close round the ground. Each land is built in one of four traditions, grammars of construction rather than costumes: the middle sea\'s terracotta and round arches; the plateau\'s flat tops, pointed arches and lit windows in painted frames; the north\'s timber frame, steep slate gables stepped in brick, dormers and chimneys; the east\'s whitewash between dark posts and deep grey eaves turned up at the corners. Kept as a print, too.',
    page: 'static/labyrinth.html', preview: 'preview', readme: 'static/labyrinth.md',
    presets: [{ label: 'the land', query: 'land=6' }, { label: 'the half grid, by hand', query: 'story=20' }, { label: 'a town at work', query: 'story=21' }, { label: 'a courtyard house, half grid', query: 'story=19&region=persian' }, { label: 'the land, in cells', query: 'land=6&grid=cells' }, { label: 'the plateau', query: 'story=16&region=persian' }, { label: 'a courtyard house', query: 'story=17&region=persian' }, { label: 'the north', query: 'story=16&region=timber' }, { label: 'the east', query: 'story=16&region=eaves' }, { label: '12 · on the land', query: 'story=12' }, { label: '13 · a place for cats', query: 'story=13' }, { label: '14 · water', query: 'story=14' }, { label: '15 · on the slope', query: 'story=15' }, { label: 'the stone', query: 'ops=[]' }, { label: '1 · first touch', query: 'story=1' }, { label: '2 · a traced wall', query: 'story=2' }, { label: '3 · an elevated connection', query: 'story=3' }, { label: '4 · a resolved labyrinth', query: 'story=4' }, { label: 'motifs and dressing', query: 'story=6' }, { label: 'auto alone, no cap', query: 'story=7' }, { label: '8 · a labyrinth', query: 'story=8' }, { label: '9 · features and rhythms', query: 'story=9' }, { label: '10 · flow', query: 'story=10' }, { label: '11 · gestures read', query: 'story=11' }, { label: 'as a print', query: 'story=4&print' }],
  },
  {
    id: 'fab', title: 'Fab', group: 'Build', tags: ['toy', 'sewing', 'clothes', 'cloth', 'physics', 'for children'],
    line: 'Cut, sew and hang real cloth on a little wooden figure',
    blurb: 'A dressmaking workbench for children. Start at the rails (the workshop\'s, and one for each person) and put something on the little wooden figure: a skirt, a top, a dress, trousers or a jumpsuit. Work a skirt\'s paper pattern by hand, as a cutter does (slash and spread it, fold pleats, gather, close darts into flare; every move recorded), and decide what a dressmaker decides about the rest: a bodice\'s neckline, sleeves (plain, puffed, bell) and collar, trousers\' legs, tiers. Every pattern is drafted to the figure after GarmentCode (armholes, sleeve heads solved to fit them, crotch curves, darts and all), sewn up round it, and falls as that cloth falls: its silhouette, folds and swing are found, never set. With an evidence bench that says what it does and doesn\'t establish.',
    page: 'static/fab.html', preview: 'preview&fabric=lawn&print=2&colour=1', readme: 'static/fab.md',
    presets: [
      { label: 'the rails', query: '' },
      { label: 'a flared gingham', query: 'cut=flare&full=2.2&fabric=lawn&print=2&colour=1' },
      { label: 'chiffon, gathered', query: 'cut=gather&full=2.8&fabric=chiffon&print=4&colour=3' },
      { label: 'three tiers', query: 'cut=gather&full=1.8&len=44&tiers=3&fabric=lawn&print=4&colour=2' },
      { label: 'a puff-sleeved blouse', query: 'fam=top&sleeve=puff&slen=8&collar=peterpan&fabric=lawn&print=3&colour=0' },
      { label: 'a T-shirt', query: 'fam=top&fabric=jersey&slen=8&print=1&colour=1' },
      { label: 'a party dress', query: 'fam=dress&cut=gather&full=2.4&sleeve=puff&slen=8&collar=peterpan&fabric=lawn&print=2&colour=0' },
      { label: 'a tiered maxi', query: 'fam=dress&cut=gather&full=2&tiers=3&sleeve=bell&slen=12&neck=v&len=50&fabric=chiffon&print=4&colour=3' },
      { label: 'trousers', query: 'fam=trousers&fabric=linen&print=2&colour=4' },
      { label: 'a jumpsuit', query: 'fam=jumpsuit&llen=30&slen=8&neck=v&collar=band&fabric=jersey&print=1&colour=4' },
      { label: 'the evidence', query: 'bench=evidence' },
],
  },
  {
    id: 'changes', title: 'Changes', group: 'Think', tags: ['oracle', 'chance', 'reading', 'journal'],
    line: 'Ask a question, cast six lines, read the I Ching',
    blurb: 'Six blue lines, a moment of attention. Cast an I Ching hexagram, follow its changing lines, and keep a reflection. A quiet experiment in chance and interpretation, inspired by a minimal iOS app.',
    page: 'static/changes.html', preview: 'preview', readme: 'static/changes.md',
    presets: [{ label: 'cast', query: '' }, { label: 'beginning', query: 'hex=3' }, { label: 'changing lines', query: 'cast=688879' }],
  },
  {
    id: 'markovs', title: 'Markovs Chains', group: 'Play', tags: ['game', 'cards', 'probability', 'two player', 'board'],
    line: 'A race to a secret King, with a die and a pack of cards',
    blurb: 'A game of finite probabilities on a standard poker deck: build a table of junction cards, then race one counter to your secret King with a d6. Two to four at one phone, or against bots; print the deck and play it on a table.',
    page: 'static/markovs.html', preview: 'preview&seed=1941', card: { width: 480 }, readme: 'static/markovs.md',
    presets: [{ label: 'you v three bots', query: 'seed=1941&players=4&bots=0111' }, { label: 'two at the table', query: 'seed=1941&players=2&bots=00' }, { label: 'four at the table', query: 'seed=1941&players=4&bots=0000' }, { label: 'the grid prototype', query: 'mode=physical' }, { label: 'the four-state chain', query: 'mode=challenge' }],
  },
  {
    id: 'seals', title: 'Seals', group: 'Look', tags: ['drawing', 'engraving', 'ornament', 'cards'],
    line: 'The cards of Markovs Chains, engraved as seals',
    blurb: 'The junction cards of Markovs Chains, engraved as seals: one family per suit, a seed for each card, every line from hyperparameters you can turn. Ornament packs evenly into any shape (seals, frames, corners) and keeps clear of the labels. Pure drawing functions, to be ported to the game.',
    page: 'static/seals.html', preview: 'preview&seed=1', readme: 'static/seals.md',
    presets: [{ label: 'the spade turn', query: 'suit=3&rank=3' }, { label: 'all four suits', query: 'view=suits&rank=5' }, { label: 'the bases, faces hidden', query: 'view=suit&suit=0&faces=hidden' }, { label: 'safe zones', query: 'suit=3&rank=6&faces=zones&overlay' }, { label: 'shapes: borders, corners', query: 'view=shapes&suit=2&label=The%20Thicket' }, { label: 'six seeds', query: 'suit=2&rank=9&view=seeds' }],
  },
  {
    id: 'crystals', title: 'Crystals', group: 'Look', tags: ['light', 'glass', 'mineral', 'specimen'],
    line: 'A mineral grown from a seed, with light through it',
    blurb: 'A mineral specimen from a seed, ray-traced: a cluster of crystals grows out of its matrix, and the key light goes through them — refracted, dispersed into colour at the edges, reflected inside, and thrown onto the slate as caustics. Drag to turn it; pinch to come close.',
    page: 'static/crystals.html', preview: 'preview&seed=1947', poster: 'preview&seed=1947&still', readme: 'static/crystals.md',
    presets: [{ label: 'a specimen', query: '' }, { label: 'amethyst', query: 'mineral=amethyst&seed=12' }, { label: 'fluorite', query: 'mineral=fluorite&seed=5' }, { label: 'zircon', query: 'mineral=zircon&seed=8' }, { label: 'emerald', query: 'mineral=emerald&seed=3' }, { label: 'rhodochrosite', query: 'mineral=rhodochrosite&seed=4' }],
  },
  {
    id: 'bamboo', title: 'Bamboo · 竹径', group: 'Wander', tags: ['nature', 'running', 'ink', 'mountain', 'endless'],
    line: 'Run through a bamboo grove drawn in ink',
    blurb: 'A run through a wild moso bamboo grove on an endless mountainside, drawn as a lit picture with ink on it, held close to the eye and giving out to the page. Hold anywhere and you run, a fast lope; drag to turn. How it is drawn is yours to set, as layers laid from the paper up, each its own: colour by kind, the light (shade, cast shadows, hollows) carried out onto the paper in sepia, the ink (marks, the land’s strokes, outlines) thinning or fading, each with its own reach round the focus. You never have to pick your way: the run weaves you between the culms and into the grove’s own runs; uphill slows you, downhill quickens you. Now and then you meet something: a trail that carries you along until you turn off it, a flight of stone steps where it climbs a cliff band, a cliff’s rim (a small drop you leap, a big one stops you at the edge). Gusts come through the grove.',
    page: 'static/bamboo.html', preview: 'preview&ref=run&t=8', readme: 'static/bamboo.md',
    presets: [{ label: 'run', query: '' }, { label: 'running on its own', query: 'auto' }, { label: 'mid-stride', query: 'ref=run&t=8' }, { label: 'a stair', query: 'ref=a&t=8' }, { label: 'a trail along a fall', query: 'ref=b&t=8' }, { label: 'a cliff’s rim', query: 'ref=cliff&t=8' }, { label: 'looking up', query: 'ref=up&t=8' }, { label: 'a gust', query: 'ref=gust&t=8' }, { label: 'as a drawing', query: 'ref=run&t=8&reach=drawing' }, { label: 'marks only', query: 'ref=run&t=8&reach=marks' }, { label: 'without the ink', query: 'ref=run&t=8&marks=0' }, { label: 'another mountain', query: 'seed=7' }],
  },
  {
    id: 'taohua', title: 'Taohua · 桃花', group: 'Wander', tags: ['nature', 'mountain', 'blossom', 'walk', 'print', 'endless'],
    line: 'Climb through peach blossom to mountain temples',
    blurb: 'A climb through peach blossom to the mountain temples, on forever. After a print: crowns of flat pink, black standing stones, stone steps and trails that wander between them, temples of teal tiles and red columns, a walker in a straw hat with a staff, arriving by boat as 桃花源记 has it, casts from Changes written on the hillside. Tap the path to walk.',
    page: 'static/taohua.html', preview: 'preview&seed=7', readme: 'static/taohua.md',
    presets: [{ label: 'climb', query: '' }, { label: 'a hillside', query: 'seed=7' }, { label: 'another', query: 'seed=peach-ford-3' }],
  },
  {
    id: 'meadow', title: 'Meadow', group: 'Wander', tags: ['nature', 'flowers', 'insects', 'wind', 'weather', 'birdsong', 'sound', 'endless'],
    line: 'A wild meadow from above: follow a butterfly',
    blurb: 'A wild meadow seen from straight above, swaying in a breeze. Brush through it with a finger and the plants part, then spring back behind you; two fingers wander over it (it goes on as far as you go) and pinch to come closer or stand back. It is not one pattern but places: long grass, a clover lawn starred with chamomile, a damp hollow blue with forget-me-nots, clearings of bare earth strewn with stones, boulders with mossy saxifrage on their tops, and here and there a bed of tall wildflowers, cosmos crowding over golden daisies and scarlet rounds. Every plant bends as one with the wind, by its height, in gusts that travel across it. Bees, bumblebees and hoverflies work the flowers, riding them as they sway, butterflies bask, and seeds drift over on the wind; brush near and the insects scatter. The day goes by as you watch, from the dawn chorus to dusk: flowers open and shut, and butterflies sit out a cloud with their wings closed.',
    page: 'static/meadow.html', preview: 'preview&weather=clear&follow=butterfly', poster: { from: 'meadow/v-start.jpg', at: '50% 48%' }, readme: 'static/meadow.md',
    presets: [{ label: 'meadow', query: '' }, { label: 'insect study', query: 'study=insects' },
      { label: 'a hoverfly, close', query: 'follow=hoverfly&cam=.28&tilt=40&x=0&y=0' }, { label: 'a bumblebee, close', query: 'follow=bumblebee&cam=.32&tilt=48&x=6.5&y=.6' },
      { label: 'a honeybee, close', query: 'follow=bee&cam=.4&tilt=48&x=6.5&y=.6' },
      { label: 'a common blue, close', query: 'follow=blue&cam=.4&tilt=48&x=6.5&y=.6' }, { label: 'closest', query: 'cam=0.74&x=6.55&y=-0.29' }, { label: 'a clearing', query: 'x=-2.46&y=-7.61&cam=2.2' }, { label: 'standing back', query: 'cam=6&follow=none' }, { label: 'wide zoom study', query: 'wide=1&cam=8&follow=none' }, { label: 'a boulder', query: 'cam=1.4&x=0.6&y=3.5' }, { label: 'dawn, and its chorus (tap for sound)', query: 'time=4.2&day&sound=.4&tilt=45&cam=1.2&x=6.8&y=.5&follow=none' }, { label: 'a whole day in three minutes', query: 'time=dawn&day=3&cam=1.4&x=6.8&y=.5&follow=none' }, { label: 'birdsong at sunset (tap for sound)', query: 'sound=.4&time=19.5' }, { label: 'a blue asleep at dusk', query: 'time=20.8&follow=blue&cam=.4&tilt=40&exposure=eye' }, { label: 'waxcaps by a path', query: 'fungi=waxcaps&x=-8.5&y=-8.1&cam=.9&tilt=55' }, { label: 'a fairy ring', query: 'fungi=ring&cam=3.6' }, { label: 'fungi on a fallen limb', query: 'feature=deadwood&view=fungi' }, { label: 'a footpath', query: 'x=-9.86&y=20.87&cam=3.1' }, { label: 'rocks and paths', query: 'feature=terrain' }, { label: 'worn track', query: 'feature=deadwood' }, { label: 'fallen branch', query: 'feature=deadwood&view=side' }, { label: 'broken wood', query: 'feature=deadwood&view=detail' }, { label: 'without life', query: 'life=0' }, { label: 'golden hour', query: 'time=golden&weather=clear' }, { label: 'dusk', query: 'time=dusk' }, { label: 'from the side', query: 'tilt=65&cam=1.1&x=6.8&y=0.5' }, { label: 'light and tilt sliders', query: 'tune' }, { label: 'overcast', query: 'weather=overcast' }, { label: 'clear sky', query: 'weather=clear' }, { label: 'still air', query: 'wind=0' }, { label: 'a strong breeze', query: 'wind=2.5' }, { label: 'another meadow', query: 'seed=7' }],
  },
  {
    id: 'mistwood',
    title: 'Mistwood',
    group: 'Wander', tags: ['nature', 'trees', 'fog', 'walk', 'weather', 'endless', 'sound'],
    line: 'Walk through a wood in fog, with deer in it',
    blurb: 'A walk through a seeded wood in fog: trees grown branch by branch, deer, ponds, a creek, ruins. Touch the ground to walk, the sky to look.',
    page: 'static/mistwood.html',
    preview: 'preview&hour=11', card: { query: 'preview&find=tower', wait: 14 },
    readme: 'static/mistwood.md',
    presets: [
      { label: 'walk', query: '' },
      { label: 'pencil', query: 'style=sketch' },
      { label: 'the creek', query: 'find=ford' },
      { label: 'a ruin', query: 'find=tower' },
      { label: 'tune', query: 'tune' },
    ],
  },
  {
    id: 'plate',
    title: 'Botanical plate',
    group: 'Look', tags: ['drawing', 'botanical', 'engraving', 'specimen'],
    line: 'One plant, grown and drawn as an old engraving',
    blurb: 'One plant from a seed, grown before your eyes and drawn as an engraving you can turn in your hand and hand-coloured in watercolour: roots, stem, leaves hatched as they turn from the light, flowers opening.',
    page: 'static/plate.html',
    preview: 'preview&seed=412', poster: { wait: 40 }, card: { wait: 70 },
    readme: 'static/plate.md',
    presets: [
      { label: 'a specimen', query: '' },
      { label: 'pl. 412', query: 'seed=412' },
      { label: 'pl. 77', query: 'seed=77' },
      { label: 'pl. 2051', query: 'seed=2051' },
      { label: 'ink only', query: 'wash=0' },
    ],
  },
  {
    id: 'bricks',
    title: 'Bricks',
    group: 'Build', tags: ['toy', 'bricks', 'for children'],
    line: 'Little studded bricks, offered one at a time',
    blurb: 'Lego, Tetris-fashion: bricks are offered one at a time. Tap for another, drag it out to use it, or dig for the one you want in a tray of loose ones; in any colour you like, on a base that grows as you build. Rest a finger on a placed brick to move it. Nothing falls, nothing clears; you build, and keep as many builds as you like.',
    page: 'static/bricks.html',
    preview: 'preview&seed=21', card: { query: 'town=built&seed=25', wait: 20 },
    readme: 'static/bricks.md',
    presets: [
      { label: 'build', query: '' },
      { label: 'watch a town', query: 'town&seed=21' },
    ],
  },
  {
    id: 'technic',
    title: 'Technic',
    group: 'Build', tags: ['toy', 'machine', 'gears', 'physics', 'missions', 'marbles'],
    line: 'Beams, gears, a motor and marbles that really run',
    blurb: 'Bricks, evolved: beams, pins and axles on a pegboard, gears that mesh, wheels that roll, ramps and marbles, a motor and a hub that tells it what to do. It is always going: gravity, the floor, the motor turning from the first piece; pause and rewind. A drop explains itself (what it pins to, what it meshes with, why it can\'t go); your builds are pieces to use again; missions with a bell to ring and a cup to fill.',
    page: 'static/technic.html',
    preview: 'preview&demo=crank',
    readme: 'static/technic.md',
    presets: [
      { label: 'build', query: '' },
      { label: 'mission: the big gear', query: 'mission=turn' },
      { label: 'mission: ring the bell', query: 'mission=bell' },
      { label: 'mission: a marble in the cup', query: 'mission=cup' },
      { label: 'mission: keep it, use it twice', query: 'mission=twice' },
      { label: 'a gear train', query: 'demo=gears' },
      { label: 'a crank and rocker', query: 'demo=crank' },
      { label: 'a car', query: 'demo=car' },
      { label: 'pendulums', query: 'demo=swing' },
      { label: 'a marble run', query: 'demo=marble' },
      { label: 'watch it run', query: 'auto&demo=marble' },
    ],
  },
  {
    id: 'mote',
    title: 'Mote',
    group: 'Look', tags: ['creature', 'physics', 'soft', 'water', 'macro'],
    line: 'A living drop crawling and feeding on wet grit',
    blurb: 'A living drop on a bed of wet grit. Move in close to see amber and olive inclusions through its skin. Drag its side to draw out a clear lobe, hold to press, or let it crawl among the grains and feed. The drop starts on the classical solver. Both the drop and the spined jelly can run on tinyNeDO or NeDO with WebGPU.',
    page: 'static/mote.html',
    preview: 'preview',
    readme: 'static/mote.md',
    presets: [
      { label: 'seed 7', query: 'seed=7' },
      { label: 'another world', query: 'seed=23' },
      { label: 'a finer body', query: 'q=high' },
      { label: 'inside the membrane', query: 'play&dist=0.058' },
      { label: 'previous rendering', query: 'play&study=5' },
      { label: 'NeDO itself', query: 'jelly&solver=nedo' },
      { label: 'the classical solver', query: 'solver=classic' },
      { label: 'beside the food', query: 'near' },
    ],
  },
  {
    id: 'squishy-lab',
    title: 'Squishy · Level Lab',
    group: 'Bench', tags: ['testing', 'physics', 'levels'],
    line: 'Squishy’s levels, measured flick by flick',
    blurb: 'A renderer-free laboratory for generated Squishy levels: inspect physical geometry, discover route candidates, validate flicks with the actual soft-body simulator, replay witnesses and export spatial schematics. Shared physics; no WebGL.',
    page: 'static/squishy-lab.html',
    preview: 'preview&level=3&seed=0',
    readme: 'static/squishy-lab.md',
    presets: [
      { label: 'spatial composition study', query: 'study&level=7&seed=2' },
      { label: 'the preparation table', query: 'level=3&seed=0' },
      { label: 'the sink', query: 'level=9&seed=1' },
      { label: 'the whole kitchen', query: 'level=18&seed=4' },
      { label: 'alternate seed', query: 'level=6&seed=13' },
    ],
  },
  {
    id: 'squishy',
    title: 'Squishy',
    group: 'Play', tags: ['game', 'physics', 'soft', 'for children', 'sound'],
    line: 'Flick a soft dumpling through a kitchen, home to the steamer',
    blurb: 'A third-person platformer in which you are a dumpling: a steamed one, of dough, with a face (and later, as a treat, a clear pink jelly squishy toy, full of glitter). You don\'t walk, you flick: drag back and let go, and it flies the other way, as hard as you pulled, the dotted line showing where it will land. It is a soft body: it squashes when it lands, bulges, wobbles back, dents on an edge, sticks to a wall for a moment, and rights itself like a roly-poly. Across a preparation table (a spoon to land in, a towel over a bench, butter melted on the wood), then up stacks of bamboo steamers, tea tins, a chopping board on jars, a slippery plate, a bouncy mango pudding and a turning lazy Susan, to the golden steamer: home; then onto the stovetop, where butter slides, a pan has a rim, a honey jar is something you stick to the side of, and a pot\'s lid lifts on the steam. Flour, butter, crumbs, pepper and sprinkles come off on it where it touches, and have their say. Swipe as you let go for spin; tap to nudge.',
    page: 'static/squishy.html',
    preview: 'preview',
    readme: 'static/squishy.md',
    presets: [
      { label: 'the preparation table', query: 'level=1' },
      { label: 'the counter', query: 'level=3' },
      { label: 'the stovetop', query: 'level=5' },
      { label: 'level 8', query: 'level=8' },
      { label: 'jelly', query: 'level=13' },
      { label: 'watch', query: 'auto&level=3' },
    ],
  },
  {
    id: 'marbles',
    title: 'Marble Run',
    group: 'Play', tags: ['game', 'race', 'physics', 'glass', 'sound'],
    line: 'Pick a marble, lift the gate, and cheer',
    blurb: 'A roster of twelve glass marbles, each its own look and name, in a row behind a gate at the top of a wide, sloping board. Tap one and it\'s yours; tap to go, and down board after board of pegs, mazes, slaloms, spinners, funnels, bridges, causeways, jumps, tunnels and hairpins they bump and part, to a funnel, the chequered line and a channel one marble wide, where they come to rest in the order they crossed. A chase camera follows yours. At the end, build: three boards on offer from the seed, pick one and the run grows downward. Two places to race in: a daylit atelier of kraft and tape, and an observatory at night, lacquer, gold and brass under the lamps.',
    page: 'static/marbles.html',
    preview: 'preview',
    readme: 'static/marbles.md',
    presets: [
      { label: 'race', query: '' },
      { label: 'run 21', query: 'seed=21&run=0.1.2.0.1.2.0' },
      { label: 'run 7, the long way', query: 'seed=7&run=0.1.2.0.1.2.0.1.2.0.1.2' },
      { label: 'follow Dusk', query: 'seed=21&run=0.1.2.0.1.2.0&marble=Dusk' },
      { label: 'nocturne', query: 'seed=7&run=0.1.2.0.1.2.0&theme=nocturne' },
      { label: 'watch', query: 'auto' },
    ],
  },
  {
    id: 'imperecept',
    title: 'Imperecept',
    group: 'Think', tags: ['sound', 'music', 'touch', 'listening'],
    line: 'Five sounds under a surface you explore by touch',
    blurb: 'The unseen ground between percept and precept. Local time-reversal as latent rule: a constraint that shapes what can be heard without declaring itself. Drift, amplitude-following, and a revealable substrate.',
    page: 'static/imperecept.html',
    preview: 'preview',
    readme: 'static/imperecept.md',
    presets: [
      { label: 'transparent 30 ms', query: 'grain=30' },
      { label: 'uncanny 70 ms', query: 'grain=70' },
      { label: 'collapse 130 ms', query: 'grain=130' },
    ],
  },
  {
    id: 'fungi',
    title: 'Hat-throwers',
    group: 'Look', tags: ['nature', 'macro', 'timelapse', 'field', 'real time'],
    line: 'Fungi on a dung pat, close up, on the real clock',
    blurb: 'A macro timelapse of dung fungi in a pasture, on the real clock: pats of every age in the grass, each its own succession over three weeks: hat-throwers and pin moulds first, then jelly cups, eyelash cups and flask fungi, inkcaps last. Each spreads through the dung and eats it out from under the others. Nematodes ride the thrown sporangia or are caught in the snares of a trapping fungus; mites and springtails graze; dung flies wait on fresh pats and beetles bore them; mosses, clover and plantain grow among the grass. The camera goes where something is about to happen.',
    page: 'static/fungi.html',
    preview: 'preview&seed=2&t=250',
    readme: 'static/fungi.md',
    presets: [
      { label: 'the field, now', query: '' },
      { label: 'the field at dawn', query: 'hour=6.5' },
      { label: 'an old pat', query: 'age=40' },
      { label: 'a terrarium', query: 'terrarium' },
      { label: 'no. 2, day 15', query: 'terrarium&seed=2&t=330' },
      { label: 'throwers alone', query: 'one&seed=2&t=9' },
      { label: 'a pin mould', query: 'one&seed=4&t=8' },
      { label: 'inkcaps', query: 'one&seed=10&t=9' },
      { label: 'jelly cups', query: 'one&seed=9&t=8' },
      { label: 'eyelash cups', query: 'one&form=eyelash&seed=5&t=16' },
      { label: 'mottlegills', query: 'one&form=mottlegill&seed=3&t=12' },
      { label: 'yellow fieldcaps', query: 'one&form=fieldcap&seed=5&t=12' },
      { label: 'flask fungi', query: 'one&form=flask&seed=3&t=15' },
      { label: 'a mite', query: 'one&seed=4&t=10&critter=macro' },
      { label: 'a springtail', query: 'one&seed=4&t=10&critter=hypo' },
      { label: 'a nematode, caught', query: 'one&seed=4&t=9.6&critter=trap' },
    ],
  },
  {
    id: 'drawer', title: 'Drawer', group: 'Bench', tags: ['interface', 'controls', 'panel', 'hci'],
    line: 'One control panel for every experiment here',
    blurb: 'A control surface over a scene, made once for every experiment here: a drawer that closes to a line saying what\u2019s chosen, opens to a focus and then in full, dragged, flicked or stepped by keyboard; sections inside it that open one at a time and summarise themselves shut; a focus mode that narrows it to one control; and the scene lifted clear of it as it opens. Lifted from FAB\u2019s bench, Splats\u2019 panel and the home cell\u2019s tuner.',
    page: 'static/drawer.html', preview: 'preview', readme: 'static/drawer.md',
    presets: [{ label: 'closed', query: 'drawer=closed' }, { label: 'full', query: 'drawer=full' }, { label: 'dark', query: 'theme=dark' }],
  },
];

/** The groups, in the order they first appear. */
/** every experiment by kind, those of the showcase first */
export function groups(): Array<{ name: Kind; about: string; experiments: Experiment[] }> {
  return (Object.keys(KINDS) as Kind[]).map((name) => {
    const all = EXPERIMENTS.filter((e) => e.group === name), first = SHOWCASE.flatMap((id) => all.filter((e) => e.id === id));
    return { name, about: KINDS[name], experiments: [...first, ...all.filter((e) => !first.includes(e))] };
  });
}
