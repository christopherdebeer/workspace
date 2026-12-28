/**
 * Meadow: a wild meadow seen from straight above, at about the height of your eyes looking down at your feet, the
 * flowers swaying in a breeze. Brush through it with a finger: the plants part, and spring back when you have passed
 * (brush.ts). Two fingers wander over it (it goes on as far as you go) and pinch to come closer or stand back; brushing
 * away from the middle of the screen drifts gently that way too.
 *
 * The meadow is grown in tiles of 25 cm as they come into view (meadow.ts, each tile seeded by where it is, the
 * drifts running on across them), a couple a frame, ahead of the edge of the screen.
 *
 * Bees, hoverflies and butterflies work the flowers, and seeds drift over on the wind (life.ts).
 *
 * Query: seed (the meadow), wind (0 … 3, how hard it blows, default 1), cam (the camera's height, metres, default 1.6;
 * below 0.74 the lens narrows instead, a macro lens),
 * x, y (where it looks, metres), still (time held, for pictures), t (seconds, the moment held or started from),
 * stroke (x0,y0,x1,y1: a finger brushed from one point to the other, metres, just before; for pictures), preview (the
 * lab index's quiet card, with no insects unless one is followed), life (0: no insects or seeds), weather (clear, fair (the default), cloudy, overcast, or how
 * much of the sky is covered, 0 … 1), gust (seconds: a gust was sent that long before; for pictures), dof (the lens's
 * aperture, mm: how shallow the depth of field, default 2.5; 0: none), insects (flat: none of them solid close to), follow (bee, bumblebee, hoverfly, white, blue,
 * copper, seed or butterfly (any of the three): follow the nearest of that kind, or one brought if there is none; a tap on
 * one follows it too; none: nothing. Unless x, y, flower or stroke says where to look, it starts following a butterfly), flower (cosmos, scarlet, golden,
 * forget-me-not, floret, purple, chamomile: start over the best of that kind near by), fungi (waxcaps, ring: start over
 * the nearest; 0: none in the turf; turf-fungi.ts), stats (the frames a second and the resolution, shown).
 * time (dawn, day, golden, dusk, or the hour, 4 … 22: held there; unless asked, it starts from day and goes by), day (how many minutes
 * from dawn to dark, 10 unless asked; with time, it goes by from then; 0: it doesn't: light.ts), exposure (eye: it opens up until the leaves are
 * seen; flowers: the flowers set right and the leaves let go dark; or so many stops brighter, or darker below 0; unless
 * asked, the hour's own), tilt (degrees from straight down, 0 (the default) … 80: to look across the flowers rather than down
 * on them; camera.ts), sound (0, the default … 1: how loud;
 * it waits for a touch, as a page must: sound.ts), tune (opens with the panel of sliders for those four: it is under the page's name, tune.ts),
 * level (mouse, bee, bumblebee, hoverfly, white, blue, copper or butterfly: down among the plants, going with one: level.ts;
 * side, tilt (degrees) and away (its half-lengths) set where the eye stands, wait (seconds, held still) how long the mouse has been about). For
 * studies: mouse (stands one still at mx, my, facing `face` degrees), coat (strands (the default), shells, sdf, none), bare (metres of ground cleared
 * round it), and a camera of one's own: reach (metres from what it looks at), z (its height), yaw and fov (degrees).
 *
 * Clouds drift over, their shadows running across the meadow, and the eye adjusts to the light; gust fronts sweep
 * through now and then, and a double tap (or g) sends one (weather.ts).
 */
import { ecology, growMeadow, HEAD, SPECIES_NAMES } from './meadow';
import { createRenderer, type TileView } from './render';
import { boxSeen, cameraOf, dot3, farOf, groundBox, maxCameraHeight, onPlane, onScreen, type View } from './camera';
import { DARK, DAWN, exposureOf, hourOf, later, lightAt, TIMES } from './light';
import { createTune } from './tune';
import { createField, FIELD_N } from './brush';
import { createLife, LIFE_NAMES, lifeSize, perchLift, SEED, windAt } from './life';
import { createSound } from './sound';
import { holdOf, SLACK, tapReach } from './follow';
import { headHeight, modelOf } from './insect-study/species';
import { createGeology, createRocks, rockDepth, topAt, under, type Rock } from './rocks';
import { createTrack, createTrackSurface, terrainViews, trackBoulder, type TrackQuery } from './track';
import { createWorldTrails } from './trails';
import { createDeadwood } from './deadwood';
import { createTurfFungi, type Cap } from './turf-fungi';
import { WOOD_FS } from './deadwood-material';
import { FUNGI_FS } from './fungi-material';
import { createPace } from './pace';
import { put, rig, STILL } from './mouse/rig';
import { createRunner, MOUSE_SIZE } from './mouse/run';
import { NOSE, SKULL } from './mouse/shape';
import { createLevel, type Subject } from './level';
import { createLevelBar } from './level-bar';
import { COATS, type CoatKind } from './mouse/draw';
import { cloudsAt, frontWarp, hash11, smooth, sunlitAt, WEATHER, swayAt } from './weather';

const params = new URLSearchParams(location.search);
const num = (k: string, d: number) => { const v = Number(params.get(k)); return params.has(k) && Number.isFinite(v) ? v : d; };
const seed = num('seed', 1) || 1;
const terrain = params.get('feature') === 'terrain', isDeadwood = params.get('feature') === 'deadwood';
const rockQ = params.get('rock'), trafficQ = params.get('traffic'), viewQ = params.get('view');
const rockChoice = rockQ === 'granite' || rockQ === 'slate' ? rockQ : 'local';
const traffic = trafficQ === 'faint' || trafficQ === 'heavy' ? trafficQ : 'worn';
const viewChoice = viewQ === 'side' || viewQ === 'detail' || (isDeadwood && viewQ === 'fungi') ? viewQ : 'overhead';
const eco = ecology(seed);
const geology = createGeology(seed, terrain && rockChoice !== 'local' ? rockChoice : undefined);
const rocks = createRocks(seed, isDeadwood ? null : geology);
const boulder = terrain ? trackBoulder(rocks) : null;
const studyTrack = boulder ? createTrack(boulder, traffic) : null;
const worldTrails: TrackQuery | undefined = isDeadwood ? undefined : studyTrack
  ? (...bounds) => studyTrack.overlaps(...bounds) ? studyTrack.sample : undefined
  : createWorldTrails(seed, rocks, eco);
const deadwood = isDeadwood ? createDeadwood(rocks) : null;
/** what comes up in the turf (turf-fungi.ts): everywhere but in the studies of one place */
const turf = deadwood || boulder || params.get('fungi') === '0' ? null : createTurfFungi(seed, eco, rocks, worldTrails);
const site = viewChoice === 'fungi' ? deadwood?.views.fungi : (boulder ? terrainViews(boulder) : deadwood?.views)?.[viewChoice];
const wind = Math.max(0, Math.min(3, num('wind', 1)));
const still = params.has('still');
const preview = params.has('preview');
const wideStudy = params.get('wide') === '1';
const t0 = num('t', 0);
const lively = num('life', 1) !== 0;
const aperture = Math.max(0, Math.min(20, num('dof', 2.5))) / 1000;
const sky = params.get('weather') ?? (terrain ? 'clear' : 'fair');
/** opening on a butterfly, followed: unless the page is sent somewhere, or asked to follow something (or nothing) */
const opens = !site && !still && !preview && lively && !['x', 'y', 'flower', 'fungi', 'follow', 'stroke'].some((k) => params.has(k));
const cover = sky in WEATHER ? WEATHER[sky] : Math.max(0, Math.min(1, num('weather', WEATHER.fair)));

let hour = hourOf(params.get('time')), light = lightAt(hour), [keyFor, stops] = exposureOf(params.get('exposure'));
const TILT_MAX = 80 * Math.PI / 180;
/** down among the plants (camera.ts): how far off it stands from what it looks at (m), which way it looks, how wide */
const reachQ = params.has('reach') ? Math.max(.01, Math.min(2, num('reach', .25))) : undefined, yawQ = num('yaw', 0) * Math.PI / 180, fovQ = Math.max(10, Math.min(100, num('fov', 62))) * Math.PI / 180;
/** the day goes by of itself, unless the page is asked for one time of it, or is a picture or a study; how long it takes (minutes) */
const dayLong = Math.max(0, Math.min(1440, params.get('day') ? num('day', 10) : 10));
let passing = dayLong > 0 && !still && !preview && !site && !terrain && !isDeadwood && (params.has('day') || !params.has('time'));
let tilt = Math.max(0, Math.min(reachQ ? 100 * Math.PI / 180 : TILT_MAX, num('tilt', site?.tilt ?? 0) * Math.PI / 180));

/** a mouse, and which coat it wears (mouse/shaders.ts) */
const levelQ = params.get('level');
const mouseQ = params.has('mouse') || levelQ !== null ? COATS.find((c) => c === params.get('coat')) ?? 'strands' as CoatKind : undefined;
const canvas = document.getElementById('view') as HTMLCanvasElement;
/** near honeybees and butterflies solid (insect-study/); `insects=flat`: all of them cards, as they are from farther off */
const detailedInsects = params.get('insects') !== 'flat';
const R = createRenderer(canvas, detailedInsects, deadwood ? [{ mesh: deadwood.mesh, fs: WOOD_FS }, { mesh: deadwood.growth, fs: FUNGI_FS }] : [],
  worldTrails ? createTrackSurface(worldTrails, geology, eco) : undefined, mouseQ);
const status = (text: string) => { const el = document.getElementById('nogl'); if (el) { el.textContent = text; el.hidden = false; } };
declare global { interface Window { __meadow?: Record<string, unknown> } }

/** the tile size (metres; small, so few are drawn beyond the screen's edge), the plane two fingers hold under them
 *  (mid-height of the plants), the plane a brushing finger works at (the roots under it: most of the meadow is low),
 *  the nearest the camera comes (no head stands above 0.66 m; the near plane is 5 cm out) */
const TILE = .25, GRIP_Z = .25, BRUSH_Z = .15, MIN_H = .74, FOVY = 38 * Math.PI / 180, MACRO = 5 * Math.PI / 180;

if (!R) status('This needs WebGL 2.');
else {
  // (the device pixel ratio, lowered if the frames come slowly)
  const topScale = Math.min(window.devicePixelRatio || 1, preview ? 1.25 : 2);
  const pace = createPace(topScale);
  const statsEl = params.has('stats') ? document.body.appendChild(document.createElement('div')) : null; let rate = 1 / 60;
  if (statsEl) statsEl.style.cssText = 'position:fixed;left:0;right:0;top:calc(max(12px, env(safe-area-inset-top)) + 34px);text-align:center;font:13px ui-monospace,monospace;color:#fff;text-shadow:0 0 4px #000,0 0 2px #000;pointer-events:none';
  let scale = topScale;
  // (where to start, unless asked: the nearest edge of a bed of wildflowers, where it meets something else)
  const home = (() => {
    if (site) return site.at.slice(0, 2);
    const e = ecology(seed);
    for (let rr = 0; rr < 30; rr += .25) for (let a = 0; a < 6.28; a += .3) {
      const x = rr * Math.cos(a), y = rr * Math.sin(a), w = e.weights(x, y);
      if (w[2] > .35 && w[2] < .65) return [x, y];
    }
    return [0, 0];
  })();
  let flowerZ = site?.at[2] ?? GRIP_Z;
  // (or, asked for a flower, over the best of its kind near there: facing up, in its prime, nothing over it)
  const flowerQ = SPECIES_NAMES.indexOf(params.get('flower') ?? '');
  if (flowerQ >= 0) {
    const [hx, hy] = [num('x', home[0]), num('y', home[1])]; let best = -1e9;
    for (let n = 0; n < 400 && best < 0; n++) {
      const rr = Math.sqrt(n) * TILE * 1.2, i = Math.floor((hx + rr * Math.cos(n * 2.4)) / TILE), j = Math.floor((hy + rr * Math.sin(n * 2.4)) / TILE);
      const { heads, nHeads } = growMeadow(seed, [i * TILE, j * TILE, (i + 1) * TILE, (j + 1) * TILE], 1, [i, j]);
      for (let a = 0; a < nHeads; a++) {
        const o = a * HEAD, age = hash11(Math.fround(heads[o + 15] * 53.1 + 1.7));
        if (heads[o + 11] !== flowerQ || heads[o + 6] < .93 || age < .15 || age > .8) continue;
        let clear = 1;
        for (let b = 0; b < nHeads; b++) if (b !== a && heads[b * HEAD + 2] > heads[o + 2] && Math.hypot(heads[b * HEAD] - heads[o], heads[b * HEAD + 1] - heads[o + 1]) < heads[o + 3] + heads[b * HEAD + 3]) clear -= 2;
        if (clear > 0 && clear + heads[o + 3] > best) { best = clear + heads[o + 3]; home[0] = heads[o]; home[1] = heads[o + 1]; flowerZ = heads[o + 2]; }
      }
    }
  }
  /** the camera: where it looks, its height, and its lens (the field of view, radians: narrower only closer in than the
   *  lowest it goes) */
  // (or, asked for fungi, over the nearest troop of waxcaps, or fairy ring)
  const fungiQ = params.get('fungi'), found = turf && (fungiQ === 'waxcaps' || fungiQ === 'ring') ? turf.nearest(fungiQ, num('x', home[0]), num('y', home[1])) : null;
  if (found) { [home[0], home[1]] = [found.x, found.y]; flowerZ = .05; }
  const cam = { x: flowerQ >= 0 || found ? home[0] : num('x', home[0]), y: flowerQ >= 0 || found ? home[1] : num('y', home[1]), h: 1.6, f: FOVY };
  /** the height the camera turns about, tilted: of what it is looking at (straight down, it makes no difference) */
  let pivot = reachQ ? num('z', .03) : flowerZ;
  // (down among the plants, going with the mouse or an insect: level.ts. `above`: how it was seen from there, to go back to)
  const level = levelQ !== null ? createLevel() : null;
  let low = !!level && !preview, withMouse = low && !LIFE_NAMES.includes(levelQ!) && levelQ !== 'butterfly', above = { h: 1.6, f: FOVY, tilt, pivot };
  let view: View = { width: 1, height: 1, centre: [cam.x, cam.y], camH: cam.h, fovy: FOVY, tilt, pivot }, css = { w: 1, h: 1 };
  const clampH = () => {
    if (low) return;
    const max = maxCameraHeight({ ...view, width: css.w, height: css.h, fovy: FOVY, tilt, pivot }, wideStudy);
    cam.h = Math.max(MIN_H, Math.min(max, cam.h));
  };
  /** how close it is: the camera's height, or, closer in than the lowest it goes (a hand's breadth over the tallest
   *  flowers), the height it would be at to see as little, the lens narrowing instead, as a macro lens: down to 5°, as
   *  if a third of a metre over the ground */
  const zoomOf = () => GRIP_Z + (cam.h - GRIP_Z) * Math.tan(cam.f / 2) / Math.tan(FOVY / 2);
  const ZOOM_MIN = GRIP_Z + (MIN_H - GRIP_Z) * Math.tan(MACRO / 2) / Math.tan(FOVY / 2);
  function setZoom(z: number) {
    z = Math.max(ZOOM_MIN, z);
    if (z >= MIN_H) { cam.h = z; cam.f = FOVY; clampH(); }
    else { cam.h = MIN_H; cam.f = 2 * Math.atan(Math.tan(FOVY / 2) * (z - GRIP_Z) / (MIN_H - GRIP_Z)); }
  }
  // (a new size is taken at the start of the next frame, just before it is drawn: setting the canvas's size clears it,
  // so done between frames (as when the frames' pace changes the pixels, or the screen turns) a blank frame would show)
  let sizeDue = false, idle = false, followDone = false;
  const resize = () => { sizeDue = true; if (idle) requestAnimationFrame(frame); };
  function applySize() {
    sizeDue = false;
    const r = canvas.getBoundingClientRect(), W = Math.max(1, Math.round(r.width * scale)), H = Math.max(1, Math.round(r.height * scale));
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    css = { w: Math.max(1, r.width), h: Math.max(1, r.height) };
    view = { ...view, width: W, height: H };
    clampH();
  }
  new ResizeObserver(resize).observe(canvas); applySize();
  // Leave room for the same fork across a portrait screen. Below MIN_H the lens supplies the extra width.
  function openingZoom() {
    if (opens || params.get('follow') === 'butterfly') return .92;
    if (!site) return 1.6;
    const distance = site.width * css.h / (2 * Math.tan(FOVY / 2) * css.w);
    const fit = distance + pivot >= MIN_H ? distance + pivot : GRIP_Z + distance * (MIN_H - GRIP_Z) / (MIN_H - pivot);
    return Math.max(site.cam, fit);
  }
  setZoom(num('cam', openingZoom()));

  // ── the tiles: grown as they come into view, dropped when far behind ──
  type Rect = [number, number, number, number];
  const counts = new Map<string, { blades: number; leaves: number; heads: number; census: Record<string, number> }>();
  const keyOf = (i: number, j: number) => `${i},${j}`;
  /** how much the plants cover the ground at a tile's corners (for the light under them, and bare earth) */
  const groundCover = (x: number, y: number) => eco.cover(x, y) * (deadwood ? 1 - .86 * deadwood.wear(x, y) : 1);
  const views = new Map<string, TileView>();
  const tileView = (i: number, j: number): TileView => {
    const key = keyOf(i, j); let v = views.get(key);
    if (!v) {
      const x0 = i * TILE, y0 = j * TILE, x1 = x0 + TILE, y1 = y0 + TILE;
      views.set(key, v = { key, rect: [x0, y0, x1, y1], cover: [groundCover(x0, y0), groundCover(x1, y0), groundCover(x0, y1), groundCover(x1, y1)] });
      if (views.size > 2000) views.delete(views.keys().next().value!);
    }
    return v;
  };
  /** where the plants whose shadows fall in view stand: up-sun of it (light.ts), as far as the
   *  tallest (0.66 m) throws a shadow, up to a metre (toward evening the few longer ones are let go) */
  const casterRect = (rect: Rect): Rect => { const [x, y, z] = light.dir, k = Math.min(.71 / z, 1 / Math.hypot(x, y)); return [rect[0] + Math.min(0, x * k), rect[1], rect[2] + Math.max(0, x * k), rect[3] + y * k]; };
  /** the ground in view (at z = 0, the widest) */
  const groundRect = (f = cam.f, h = cam.h): Rect => {
    const hy = Math.tan(f / 2) * h, hx = hy * css.w / css.h;
    return [cam.x - hx, cam.y - hy, cam.x + hx, cam.y + hy];
  };
  function tilesFor(rect: Rect, margin: number) {
    const out: { key: string; i: number; j: number; d: number }[] = [];
    for (let i = Math.floor((rect[0] - margin) / TILE); i <= Math.floor((rect[2] + margin) / TILE); i++)
      for (let j = Math.floor((rect[1] - margin) / TILE); j <= Math.floor((rect[3] + margin) / TILE); j++)
        out.push({ key: keyOf(i, j), i, j, d: Math.hypot((i + .5) * TILE - cam.x, (j + .5) * TILE - cam.y) });
    return out.sort((a, b) => a.d - b.d);
  }
  // (the rocks: those near the view are drawn, and keep the plants off)
  let rocksShown = '', visibleRocks: Rock[] = [];
  // (and the caps in the turf)
  let capsShown = '', visibleCaps: Cap[] = [];
  // (where the eye focuses: on the flower in the middle of the screen, or the taller ones near it, or under a brushing finger; on a rock
  // if one is there; the ground cover where there is neither. Looked for a few times a second; the focus eases there)
  const headsOf = new Map<string, Float32Array>();
  let focus = -1, focusWant = .3, focusLooked = -1, depthWant = 1, depthLooked = -1, tilted = !!tilt;
  // (a flower is where the wind has it now, and seen along the line of sight: high up, nearer the eye's own middle)
  function focusAt(x: number, y: number, r: number, time: number, wind: number) {
    const hit = deadwood && deadwood.depth([x, y, cam.h], [0, 0, -1]);
    const stone = rocks.near(x - .01, y - .01, x + .01, y + .01).map((k) => topAt(k, x, y)).filter((z): z is number => z !== null);
    if (hit !== null) stone.push(cam.h - hit);
    { const cap = turf?.topAt(x, y); if (cap != null) stone.push(cap); }
    if (stone.length) return Math.max(...stone);
    const zs: number[] = [], w = Math.max(r, .06) + .14, d = dirAt(time); let on = -1;
    for (let i = Math.floor((x - w) / TILE); i <= Math.floor((x + w) / TILE); i++) for (let j = Math.floor((y - w) / TILE); j <= Math.floor((y + w) / TILE); j++) {
      const h = headsOf.get(keyOf(i, j)); if (!h) continue;
      for (let k = 0; k < h.length; k += HEAD) {
        const z = h[k + 2], s = swayAt(h.subarray(k + 16, k + 20), z, time, d, wind, gust), up = z / cam.h;
        const off = Math.hypot(h[k] + s[0] - x - (cam.x - x) * up, h[k + 1] + s[1] - y - (cam.y - y) * up);
        if (off < h[k + 3]) on = Math.max(on, z);
        if (off < r) zs.push(z);
      }
    }
    if (on >= 0) return on + .002;   // (a flower right there: on it, its middle a little proud of it)
    if (zs.length < 3) return .06;
    zs.sort((a, b) => a - b);
    return zs[Math.floor(zs.length * .8)];
  }
  /** tilted, how deep in the view it focuses: on the flower on the line of sight nearest what it turns about */
  function depthAt(v: View): number {
    const c = cameraOf(v), r = Math.max(.02, c.hy * c.dist * .12); let best = .35 * c.dist, got = c.dist;
    let surface = deadwood ? deadwood.depth(c.eye, c.fwd) ?? Infinity : Infinity;
    for (const stone of visibleRocks) {
      const depth = rockDepth(stone, c.eye, c.fwd);
      if (depth !== null) surface = Math.min(surface, depth);
    }
    if (surface > farOf(v)) surface = Infinity;
    if (turf) for (const cap of visibleCaps) {
      const p = turf.top(cap), q: [number, number, number] = [p[0] - c.eye[0], p[1] - c.eye[1], p[2] - c.eye[2]], d = dot3(q, c.fwd), off = Math.sqrt(Math.max(0, dot3(q, q) - d * d));
      if (d > 0 && off < Math.max(cap.r * 1.4, r) && Math.abs(d - c.dist) + off < best) { best = Math.abs(d - c.dist) + off; got = d; }
    }
    for (const h of headsOf.values()) {
      if (Math.abs(h[0] - v.centre[0]) > 1 || Math.abs(h[1] - v.centre[1]) > 1.5) continue;
      for (let k = 0; k < h.length; k += HEAD) {
        const q = [h[k] - c.eye[0], h[k + 1] - c.eye[1], h[k + 2] - c.eye[2]], d = dot3(q, c.fwd), off = Math.sqrt(Math.max(0, dot3(q, q) - d * d));
        if (surface < Infinity && off < h[k + 3] && d > 0) surface = Math.min(surface, d);
        if (off < Math.max(h[k + 3], r) && Math.abs(d - c.dist) + off < best) { best = Math.abs(d - c.dist) + off; got = d; }
      }
    }
    return Number.isFinite(surface) ? surface : got;
  }
  /** bare ground round a mouse on show (x, y, how far; `bare`, metres) */
  const stage = mouseQ && params.has('bare') ? [num('mx', num('x', home[0])), num('my', num('y', home[1])), num('bare', .1)] as const : null;
  function grow(i: number, j: number) {
    const b: [number, number, number, number] = [i * TILE, j * TILE, (i + 1) * TILE, (j + 1) * TILE], stones = rocks.near(...b);
    const m = growMeadow(seed, b, preview ? .6 : 1, [i, j], {
      avoid: stones.length || stage ? (x, y) => stones.some((k) => under(k, x, y, .004)) || (!!stage && Math.hypot(x - stage[0], y - stage[1]) < stage[2]) : undefined,
      cushions: stones.length ? rocks.cushions(...b) : undefined,
      wear: deadwood?.track.overlaps(...b) ? deadwood.wear : undefined,
      track: worldTrails?.(...b),
      ...turf?.turf(...b),
    });
    R!.addTile(keyOf(i, j), m); life.addTile(keyOf(i, j), m);
    counts.set(keyOf(i, j), { blades: m.nBlades, leaves: m.nLeaves, heads: m.nHeads, census: m.census });
    headsOf.set(keyOf(i, j), m.heads);
  }
  /** this frame's tiles: the missing nearest grown (all of them when nothing is drawn yet, or time is held). (Looking
   *  straight down, an upright stem rooted beyond the edge leans out of view as it rises; but grass and the arching
   *  sprigs reach sideways, up to about 25 cm, so the margin takes in most of that.) */
  function tilesNow() {
    // (tilted: the ground out to as far as is drawn, those of its tiles that are in view; shadows are cast over the nearer of it)
    const c = tilt ? cameraOf(view) : null, far = c ? farOf(view) : 0, rect = c ? groundBox(view, far) : groundRect(), near = c ? groundBox(view, Math.min(far, c.dist * 2 + .3)) : rect;
    const all = tilesFor(rect, .16), want = c ? all.filter((t) => boxSeen(c, [t.i * TILE, t.j * TILE, (t.i + 1) * TILE, (t.j + 1) * TILE], far, .16)) : all, missing = want.filter((t) => !R!.hasTile(t.key));
    const casters = tilesFor(casterRect(near), .16), missingC = casters.filter((t) => !R!.hasTile(t.key));
    // A wider leading edge reveals more tiles per metre of travel.
    const area = (rect[2] - rect[0]) * (rect[3] - rect[1]);
    const budget = still || missing.length === want.length ? missing.length : Math.max(2, Math.ceil(2 * Math.sqrt(area / 3)));
    missing.slice(0, budget).forEach((t) => grow(t.i, t.j));
    if (still) missingC.forEach((t) => grow(t.i, t.j));
    // then those casting shadows into view, then a ring further out, ahead of a drag, when there is time
    else if (!missing.length) { const next = missingC[0] ?? (c ? all : tilesFor(rect, .6)).find((t) => !R!.hasTile(t.key)); if (next) grow(next.i, next.j); }
    // (closer in than the lowest the camera goes, the lens narrowed: the meadow round it is grown too, as the plain lens
    // would see it from a little higher, for the insects to live in; only what is in view is drawn)
    const around = low || cam.f < FOVY ? groundRect(FOVY, 1.1) : c ? groundRect() : rect;
    if (around !== rect) {
      const more = tilesFor(around, .16).filter((t) => !R!.hasTile(t.key));
      if (still) more.forEach((t) => grow(t.i, t.j));
      else if (!missing.length && more.length) grow(more[0].i, more[0].j);
    }
    if (counts.size > (c ? 700 : 360)) {
      const keep = new Set(tilesFor(rect, 1.2).map((t) => t.key));
      for (const k of R!.tileKeys()) if (!keep.has(k)) { R!.dropTile(k); life.dropTile(k); counts.delete(k); headsOf.delete(k); }
    }
    return { rect, near, ground: c ? all.map((t) => tileView(t.i, t.j)) : undefined, around, keys: want.map((t) => t.key), shown: want.map((t) => tileView(t.i, t.j)), casters: casters.map((t) => t.key) };
  }

  // ── gestures. One finger (or a mouse's left button) brushes through the plants; two fingers wander, the ground
  // under them staying under them (gliding on when let go), and pinch to zoom about the point between them; brushing
  // near the edge of the screen wanders that way. A mouse: right button (or shift) wanders, the wheel zooms (a
  // trackpad's two-finger scroll wanders, its pinch zooms), passing over stirs the plants a little, and frightens nobody. ──
  const field = createField();
  const life = createLife(seed);
  const pointers = new Map<number, { x: number; y: number }>();
  /** what the pointers are doing: brushing, wandering (until all are lifted), or nothing */
  let mode: 'none' | 'brush' | 'wander' = 'none', brushAt: [number, number] | null = null, brushId = -1;
  let finger: [number, number, number, number] = [0, 0, 0, 0];
  /** what the insects are told while a mouse only passes over: it stirs the plants, and they take no fright at it (so one can be clicked) */
  const NOBODY: [number, number, number, number] = [0, 0, 0, 0];
  let glide = { x: 0, y: 0 }, lastMove = 0, pinchD = 0;
  /** how far a brushing finger has pressed in (0 as it touches … 1), and the camera's drift while brushing (m/s) */
  let press = 0, drift = { x: 0, y: 0 };
  /** a gust sent: when (the meadow's seconds), where its front set off along the wind (m), how strong; and the last tap
   *  (a double tap sends one) */
  let gust: [number, number, number] = [0, 0, 0], sendGust = params.has('gust') ? num('gust', 1) : -1, tap = { at: -1e9, x: 0, y: 0, up: -1e9 };
  let pointed = 0;   // (when it last looked whether the mouse is over an insect)
  let hover: { x: number; y: number; at: [number, number] | null } | null = null;
  /** following an insect or a seed (its id, -1 none): tapped, the screen goes with it; the one under the finger as it
   *  came down (by the time it lifts, the insect may have taken fright and flown); the one just let go, in case the
   *  tap that let it go becomes a double tap (a gust) */
  let pinch0 = { x: 0, y: 0, d: 0 };   // (where a two-finger touch began)
  const chase = { x: 0, y: 0 };        // (how fast the screen is going after it)
  let hold = SLACK;                    // (and how tightly it is held to it)
  let follow = -1, downOn = -1, letGo = { id: -1, at: -1e9 };
  const followQ = params.get('follow') ?? (levelQ && (LIFE_NAMES.includes(levelQ) || levelQ === 'butterfly') ? levelQ : opens && !low ? 'butterfly' : '');
  const local = (e: PointerEvent | WheelEvent) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const at = (p: { x: number; y: number }, z = GRIP_Z) => R!.unproject({ ...view, centre: [cam.x, cam.y], camH: cam.h, fovy: cam.f, tilt, pivot }, p.x, p.y, css.w, css.h, z);
  /** metres of ground per CSS pixel at the brushing plane, and a finger's reach there (about 30 px) */
  const perPx = () => 2 * Math.tan(cam.f / 2) * (cam.h - BRUSH_Z) / css.h;
  const reach = () => Math.max(.032, 34 * perPx());
  /** zoom by `k` (below 1 comes closer) keeping the point under the screen point `p` where it is */
  function zoomAbout(p: { x: number; y: number }, k: number) {
    const [wx, wy] = at(p);
    setZoom(zoomOf() * k);
    if (follow >= 0) return;   // (following: about the one followed, in the middle)
    const [nx, ny] = at(p);
    cam.x += wx - nx; cam.y += wy - ny;
  }
  /** moves the camera so the ground under screen point a comes under b */
  function panBy(a: { x: number; y: number }, b: { x: number; y: number }, now: number) {
    const [ax, ay] = at(a), [bx, by] = at(b), dx = ax - bx, dy = ay - by, dt = Math.max(8, now - lastMove) / 1000;
    cam.x += dx; cam.y += dy;
    glide = { x: glide.x * .6 + dx / dt * .4, y: glide.y * .6 + dy / dt * .4 }; lastMove = now;
  }
  const mid = () => { const ps = [...pointers.values()]; return { x: (ps[0].x + ps[1].x) / 2, y: (ps[0].y + ps[1].y) / 2, d: Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y) }; };
  const gone = () => document.getElementById('hint')?.classList.add('gone');
  const NICE = ['bee', 'bumblebee', 'hoverfly', 'cabbage white', 'common blue', 'small copper', 'seed'];
  let say = 0;
  const tell = (text: string) => {
    const el = document.getElementById('hint'); if (!el) return;
    el.textContent = text; el.classList.remove('gone'); clearTimeout(say);
    say = window.setTimeout(() => el.classList.add('gone'), 3200);
  };
  /** the insect (or seed) drawn nearest screen point p, within a fingertip, or on it if it is large (follow.ts) */
  const bugAt = (p: { x: number; y: number }) => {
    let best = -1, bestD = Infinity;
    for (const b of life.list()) {
      const w = life.where(b.id);
      const at = w ? perchPosition(w, still ? t0 : clock) : b.p;
      const [nx, ny, depth] = onScreen(view, at);
      if (depth <= .05) continue;
      const sx = (nx + 1) * css.w / 2, sy = (1 - ny) * css.h / 2;
      const d = Math.hypot(sx - p.x, sy - p.y), px = css.h / (2 * Math.tan(cam.f / 2) * depth);
      if (d < tapReach(lifeSize(b.kind) * px, Math.min(css.w, css.h)) && d < bestD) { best = b.id; bestD = d; }
    }
    return best;
  };
  /** `first`: as the page opens, when the hint on the screen says more */
  const startFollow = (id: number, first = false) => {
    const w = life.where(id); if (!w) return;
    follow = id; life.hold(id); glide = { x: 0, y: 0 };
    if (!first) tell(`following ${w.kind === SEED ? 'a seed' : /^[aeiou]/.test(NICE[w.kind]) ? 'an ' + NICE[w.kind] : 'a ' + NICE[w.kind]} · tap anywhere to let go`);
  };
  const stopFollow = (quiet = false) => {
    if (follow < 0) return;
    letGo = { id: follow, at: performance.now() }; follow = -1; life.hold(-1);
    if (!quiet) document.getElementById('hint')?.classList.add('gone');
  };
  const fine = matchMedia('(pointer: fine)').matches;
  /** the birds, the wind and the insects near by, off unless asked for (time held, there is nothing to hear) */
  const sound = still || preview ? null : createSound(Math.floor(Math.random() * 2 ** 31)), loud = params.get('sound') === '' ? .4 : Math.max(0, Math.min(1, num('sound', 0)));
  if (loud) sound?.set(loud, false);
  const hint = document.getElementById('hint');
  if (hint) hint.textContent = sound?.waiting ? `${fine ? 'click' : 'tap'} anywhere for sound` : (low ? `drag to look about · pinch to come closer · ${fine ? 'click' : 'tap'} somewhere to send the mouse there` : '') + (low ? '' : opens ? `following a butterfly: ${fine ? 'click' : 'tap'} anywhere to let it go · ` : '')
    + (low ? '' : fine ? 'drag to brush through the plants · right-drag or the edges to wander · scroll to zoom · double-click for a gust' : 'brush with a finger · two fingers to wander and zoom · double-tap for a gust')
    + (opens || low ? '' : fine ? ' · click an insect to follow it' : ' · tap an insect to follow it');
  // (down among the plants: a finger looks about, two come closer or stand back; a tap on a creature goes with it, and
  // with the mouse, one anywhere else sends it there)
  const lowMove = (e: PointerEvent) => {
    const p = local(e), was = pointers.get(e.pointerId); if (!was) return;
    if (pointers.size === 1) level!.turn((p.x - was.x) * -.0065, (p.y - was.y) * .0045);
    pointers.set(e.pointerId, p);
    if (pointers.size === 2) { const m = mid(); if (pinchD) level!.zoom(pinchD / Math.max(10, m.d)); pinchD = m.d; }
  };
  const lowTap = (p: { x: number; y: number }) => {
    const on = bugAt(p); if (on >= 0 && on !== follow) { withMouse = false; startFollow(on); level!.fresh(); focus = -1; bar?.show(whoNow()); return; }
    if (!runner) return;
    const [mx, my, d] = onScreen(view, [runner.pose.x, runner.pose.y, .015]);
    if (!withMouse) { if (d > 0 && Math.hypot((mx + 1) * css.w / 2 - p.x, (1 - my) * css.h / 2 - p.y) < 40) goDown('mouse'); return; }
    const g = onPlane({ ...view, width: css.w, height: css.h }, p.x / css.w * 2 - 1, 1 - p.y / css.h * 2, 0), l = Math.hypot(g[0] - runner.pose.x, g[1] - runner.pose.y), k = Math.min(1, 1.2 / l);
    if (l > .02) runner.go([runner.pose.x + (g[0] - runner.pose.x) * k, runner.pose.y + (g[1] - runner.pose.y) * k]);
  };
  if (!preview) {
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture?.(e.pointerId); pointers.set(e.pointerId, local(e)); glide = { x: 0, y: 0 }; gone();
      const p0 = local(e), t = performance.now();
      if (low) { if (pointers.size === 1) tap = { at: t, x: p0.x, y: p0.y, up: -1e9 }; else tap.at = -1e9; pinchD = 0; return; }
      if (pointers.size === 1 && t - tap.up < 320 && t - tap.at < 600 && Math.hypot(p0.x - tap.x, p0.y - tap.y) < 40) {
        sendGust = 0; tap.at = -1e9; downOn = -1;
        if (follow < 0 && t - letGo.at < 700 && life.where(letGo.id)) { follow = letGo.id; life.hold(follow); }   // (the tap that let go was the first of a double tap: still following)
      }
      else if (pointers.size === 1) { tap = { at: t, x: p0.x, y: p0.y, up: -1e9 }; downOn = bugAt(p0); }
      const wanders = e.pointerType === 'mouse' && (e.button !== 0 || e.shiftKey);
      if (pointers.size === 1 && mode === 'none' && !wanders) { mode = 'brush'; brushId = e.pointerId; brushAt = at(local(e), BRUSH_Z); press = 0; }
      else { mode = 'wander'; brushAt = null; downOn = -1; if (pointers.size === 2) { const m = mid(); pinchD = m.d; pinch0 = m; } else if (wanders) stopFollow(); }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (low) return lowMove(e);
      const now = performance.now(), p = local(e), was = pointers.get(e.pointerId);
      if (!was) {   // (a mouse passing over, no button: it stirs the plants a little, in the frame loop)
        if (e.pointerType === 'mouse') hover = { x: p.x, y: p.y, at: hover?.at ?? null };
        return;
      }
      if (mode === 'brush') { pointers.set(e.pointerId, p); return; }   // (the stroke is made in the frame loop)
      if (pointers.size === 1) { if (follow < 0) panBy(was, p, now); pointers.set(e.pointerId, p); }
      else if (pointers.size === 2) {
        const m0 = mid(); pointers.set(e.pointerId, p); const m1 = mid();
        zoomAbout(m1, pinchD / Math.max(10, m1.d)); pinchD = m1.d;
        // (following, a pinch only zooms; two fingers sliding together a good way, not pinching, wander off from it)
        if (follow >= 0 && Math.hypot(m1.x - pinch0.x, m1.y - pinch0.y) > 80 && Math.abs(Math.log(m1.d / Math.max(10, pinch0.d))) < .15) stopFollow();
        if (follow < 0) panBy(m0, m1, now);
      }
    });
    const up = (e: PointerEvent) => {
      if (!pointers.delete(e.pointerId)) return;
      if (low) { const p = local(e); pinchD = 0; mode = 'none'; if (!pointers.size && performance.now() - tap.at < 300 && Math.hypot(p.x - tap.x, p.y - tap.y) < 14) lowTap(p); return; }
      { const p = local(e), t = performance.now();
        if (t - tap.at < 250 && Math.hypot(p.x - tap.x, p.y - tap.y) < 20) {
          tap.up = t;
          // (a tap: on another insect, follow it; anywhere else, the one followed too, let go)
          if (!pointers.size && mode === 'brush') { const on = downOn >= 0 && life.where(downOn) ? downOn : bugAt(p); if (on >= 0 && on !== follow) startFollow(on); else stopFollow(); }
        }
        downOn = -1; }
      if (pointers.size === 1) pinchD = 0;
      if (!pointers.size) {
        // (a glide only from wandering still moving when let go)
        if (mode !== 'wander' || performance.now() - lastMove > 90) glide = { x: 0, y: 0 };
        mode = 'none'; brushAt = null;
      }
    };
    for (const ev of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(ev, up);
    canvas.addEventListener('pointerleave', () => { hover = null; });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault(); gone();
      if (low) return level!.zoom(Math.exp(e.deltaY * (e.ctrlKey ? .01 : .0015)));
      // (a trackpad's pinch comes as a wheel with ctrl; its two-finger scroll as small sideways-and-up deltas:
      // it wanders, or, following, zooms like a wheel)
      const trackpad = !e.ctrlKey && e.deltaMode === 0 && (e.deltaX !== 0 || !Number.isInteger(e.deltaY));
      if (trackpad && follow < 0) { const k = perPx() * (cam.h - GRIP_Z) / (cam.h - BRUSH_Z); cam.x += e.deltaX * k; cam.y -= e.deltaY * k; }
      else zoomAbout(local(e), Math.exp(e.deltaY * (e.ctrlKey ? .01 : .0015)));
    }, { passive: false });
    canvas.tabIndex = 0;
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement) return;
      if (low) { if (e.key === 'Escape') goUp(); else if (e.key === '+' || e.key === '=') level!.zoom(.85); else if (e.key === '-') level!.zoom(1 / .85); else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') level!.turn(e.key === 'ArrowLeft' ? -.15 : .15, 0); else if (e.key === 'g') sendGust = 0; return; }
      const s = cam.h * .15, d: Record<string, [number, number]> = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, s], ArrowDown: [0, -s] };
      if (d[e.key]) { stopFollow(); cam.x += d[e.key][0]; cam.y += d[e.key][1]; e.preventDefault(); }
      else if (e.key === '+' || e.key === '=') zoomAbout({ x: css.w / 2, y: css.h / 2 }, .85);
      else if (e.key === '-' || e.key === '_') zoomAbout({ x: css.w / 2, y: css.h / 2 }, 1 / .85);
      else if (e.key === 'g') sendGust = 0;
      else if (e.key === 'Escape') stopFollow();
    });
  }
  /** this frame's touch: the brushing finger's stroke since the last frame (and the drift, the further out it is),
   *  a mouse passing over; then the field moves on */
  function touchNow(dt: number) {
    const p = mode === 'brush' ? pointers.get(brushId) : undefined;
    finger = [0, 0, 0, 0];
    // (brushing away from the middle of the screen, the meadow drifts gently that way, the further out the faster:
    // from nothing in the middle third to about a sixth of the view's height a second at the very edge. It eases in
    // and out, so the finger keeps brushing as the meadow goes by)
    let want = { x: 0, y: 0 };
    if (p && follow < 0) {
      const nx = (p.x / css.w) * 2 - 1, ny = 1 - (p.y / css.h) * 2, r = Math.hypot(nx, ny);
      const t = Math.min(1, Math.max(0, (Math.min(r, 1) - .3) / .7)), speed = t * t * (3 - 2 * t) * .17 * cam.h * 2 * Math.tan(cam.f / 2);
      const dx = nx * css.w / css.h, dl = Math.max(Math.hypot(dx, ny), 1e-6);
      want = { x: dx / dl * speed, y: ny / dl * speed };
    }
    const ease = 1 - Math.exp(-dt * 2.5);
    drift = { x: drift.x + (want.x - drift.x) * ease, y: drift.y + (want.y - drift.y) * ease };
    if (Math.hypot(drift.x, drift.y) < 2e-3 && !p) drift = { x: 0, y: 0 };   // (eased out: stop)
    cam.x += drift.x * dt; cam.y += drift.y * dt;
    if (p) {
      const now = at(p, BRUSH_Z), from = brushAt ?? now;
      // (a finger presses in: the plants give way over a moment, quicker as it moves, rather than all at once)
      const moved = Math.hypot(now[0] - from[0], now[1] - from[1]) / Math.max(dt, 1e-3);
      press = Math.min(1, press + dt * (1.4 + moved * 10));
      const s = press * press * (3 - 2 * press);
      field.brush({ from, to: now, radius: reach(), strength: s }, dt);
      brushAt = now; finger = [now[0], now[1], reach(), s];
    }
    if (hover && mode === 'none') {
      const now = at(hover, BRUSH_Z);
      if (hover.at && Math.hypot(now[0] - hover.at[0], now[1] - hover.at[1]) > 1e-4) { field.brush({ from: hover.at, to: now, radius: reach() * .8, strength: .35 }, dt); finger = [now[0], now[1], reach() * .8, .35]; }
      hover.at = now;
      if (performance.now() - pointed > 90) { pointed = performance.now(); canvas.style.cursor = bugAt(hover) >= 0 ? 'pointer' : ''; }
    }
    if (field.step(dt) || p) R!.setField(field.texels(), FIELD_N, field.origin, field.size);
  }
  // (a stroke asked for in the query: brushed over 0.6 s, then 0.15 s to let go, before the first frame)
  const strokeQ = (params.get('stroke') ?? '').split(',').map(Number);
  let strokeDone = !(strokeQ.length === 4 && strokeQ.every(Number.isFinite));
  function replayStroke() {
    const [x0, y0, x1, y1] = strokeQ, n = 36;
    for (let k = 1; k <= n; k++) field.brush({ from: [x0 + (x1 - x0) * (k - 1) / n, y0 + (y1 - y0) * (k - 1) / n], to: [x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n], radius: reach(), strength: 1 }, 1 / 60), field.step(1 / 60);
    for (let k = 0; k < 9; k++) field.step(1 / 60);
    R!.setField(field.texels(), FIELD_N, field.origin, field.size);
    strokeDone = true;
  }

  // ── the mouse (mouse/): it runs about by itself, or where it is sent, the plants parting round it ──
  const mouseAt = [num('mx', num('x', home[0])), num('my', num('y', home[1]))];
  const runner = mouseQ && !params.has('mouse') ? createRunner(seed, mouseAt[0], mouseAt[1], num('face', 60) * Math.PI / 180, { blocked: (x, y) => rocks.near(x, y, x, y).some((k) => under(k, x, y, .03)) }) : null;
  let mouseRig = rig(runner?.pose ?? { ...STILL, x: mouseAt[0], y: mouseAt[1], heading: num('face', 0) * Math.PI / 180 });
  function mouseNow(dt: number) {
    if (!runner) return;
    const p = runner.pose, from: [number, number] = [p.x, p.y];
    runner.step(dt); field.brush({ from, to: [p.x, p.y], radius: .034, strength: .55 }, dt);
  }
  /** who it goes with, down there */
  const subjectNow = (time: number): Subject | null => {
    if (withMouse && runner) return { p: [runner.pose.x, runner.pose.y, .016 + .012 * runner.pose.rise], heading: runner.pose.heading, speed: runner.speed, size: MOUSE_SIZE };
    const b = follow >= 0 ? life.where(follow) : null;
    return b && { p: perchPosition(b, time), heading: b.heading, speed: Math.hypot(...b.v), size: b.size };
  };
  const BUGS = ['bee', 'bumblebee', 'hoverfly', 'butterfly'];
  /** down, to go with one of these (or the one already followed) */
  function goDown(name: string | null) {
    if (!level) return;
    if (!low) { above = { h: cam.h, f: cam.f, tilt, pivot }; low = true; }
    if (name === 'mouse') { stopFollow(true); withMouse = true; }
    else if (name) {
      const k = LIFE_NAMES.indexOf(name), near = life.list().filter((b) => k < 0 ? b.kind >= 3 && b.kind <= 5 : b.kind === k).sort((a, b) => Math.hypot(a.p[0] - cam.x, a.p[1] - cam.y) - Math.hypot(b.p[0] - cam.x, b.p[1] - cam.y))[0];
      const id = near?.id ?? life.welcome(cam.x, cam.y, k);
      if (life.where(id)) { withMouse = false; startFollow(id, true); } else { tell(`no ${name} about just now`); return; }
    } else if (follow < 0) withMouse = true;
    level.fresh(); focus = -1; bar?.show(whoNow());
  }
  function goUp() { if (!low) return; low = false; ({ h: cam.h, f: cam.f, tilt, pivot } = above); clampH(); focus = -1; bar?.show(null); }
  const whoNow = () => { const b = withMouse ? null : life.where(follow); return withMouse || !b ? 'mouse' : b.kind >= 3 && b.kind <= 5 ? 'butterfly' : LIFE_NAMES[b.kind]; };
  const bar = level && !still && !preview ? createLevelBar(['mouse', ...BUGS], (n) => goDown(n), goUp, () => goDown(null)) : null;
  if (level) level.set({ side: params.has('side') ? num('side', 35) * Math.PI / 180 : undefined, tilt: params.has('tilt') ? tilt : undefined, away: params.has('away') ? num('away', 7) : undefined });
  bar?.show(low ? withMouse ? 'mouse' : 'butterfly' : null);

  // ── the loop ──
  const start = performance.now();
  // (the meadow's own clock: it runs with the frames, at most a twentieth of a second a frame, so a slow frame, or
  // coming back to the page after a while away, goes on from where it was rather than jumping ahead to catch up)
  let prev = start, clock = t0, frames = 0, draws = 0, exposure = 0, sunny = 1;
  // (how much sun the eye sees: the ground in view, the middle counting most)
  const sunInView = (o: [number, number], r: number[]) => {
    let s = 0, w = 0;
    for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) {
      const u = (i + .5) / 5, v = (j + .5) / 5, k = 1.2 - Math.hypot(u - .5, v - .5);
      s += sunlitAt(r[0] + (r[2] - r[0]) * u, r[1] + (r[3] - r[1]) * v, o, cover) * k; w += k;
    }
    return s / w;
  };
  const dirAt = (t: number): [number, number] => { const a = 2.2 + .35 * Math.sin(t * .031) + .15 * Math.sin(t * .11); return [Math.cos(a), Math.sin(a)]; };
  function perchPosition(w: NonNullable<ReturnType<typeof life.where>>, time: number): [number, number, number] {
    if (!w.pl) return [...w.p];
    const strength = wind * (.85 + .15 * Math.sin(time * .2));
    const [sx, sy] = swayAt(w.pl, w.p[2], time, dirAt(time), strength, gust);
    const [bx, by] = life.bentAt(w.pl, w.p[2]);
    return [w.p[0] + (sx + bx) * w.attach, w.p[1] + (sy + by) * w.attach, w.p[2]];
  }
  let tune: ReturnType<typeof createTune> | null = null;
  const frame = (now: number) => {
    idle = false;
    if (sizeDue) applySize();
    const raw = Math.max(0, (now - prev) / 1000), dt = Math.min(1 / 20, raw); prev = now;
    if (!still && frames) clock += dt;
    const time = still ? t0 : clock;
    if (passing) { hour = later(hour, dt, dayLong); light = lightAt(hour); if (frames % 12 === 0) tune?.at('time', hour); }
    if (!still) mouseNow(dt);
    else if (runner && !frames) { for (let k = num('wait', 0) * 60; k > 0; k--) mouseNow(1 / 60); for (let k = 0; k < 30; k++) { field.brush({ from: [runner.pose.x, runner.pose.y], to: [runner.pose.x, runner.pose.y], radius: .034, strength: .55 }, 1 / 60); field.step(1 / 60); } R!.setField(field.texels(), FIELD_N, field.origin, field.size); }
    if (!strokeDone) replayStroke();
    else if (!still) touchNow(dt);
    if (runner && !finger[3]) finger = [runner.pose.x, runner.pose.y, .03, .6];
    if (!pointers.size && (glide.x || glide.y)) {
      cam.x += glide.x * dt; cam.y += glide.y * dt;
      const k = Math.exp(-dt * 3.2); glide = { x: glide.x * k, y: glide.y * k };
      if (Math.hypot(glide.x, glide.y) < .01) glide = { x: 0, y: 0 };
    }
    // (following: the screen eases after it, at whatever height it is, zoomed as you like meanwhile; asked
    // for in the query, the nearest of that kind is found once the insects are about)
    if (followQ && frames > 0 && follow < 0 && !followDone) {
      followDone = true;
      const k = LIFE_NAMES.indexOf(followQ), all = life.list().filter((b) => b.kind === k);
      // (one on a flower first; if there is none of its kind about, one is brought; time held, it is put on a flower, for
      // the picture; a butterfly, any, is always brought: right there, the page opening on it)
      all.sort((a, b) => Math.hypot(a.p[0] - cam.x, a.p[1] - cam.y) + (a.on ? 0 : 10) - Math.hypot(b.p[0] - cam.x, b.p[1] - cam.y) - (b.on ? 0 : 10));
      const id = all.length ? all[0].id : k >= 0 && k !== SEED || followQ === 'butterfly' ? life.welcome(cam.x, cam.y, k) : -1, w = life.where(id);
      if (w) {
        startFollow(id, true); if (still) life.settle(id);
        if (followQ === 'butterfly') { cam.x = w.p[0]; cam.y = w.p[1]; }
      }
    }
    const followed = follow >= 0 ? life.where(follow) : null;
    if (follow >= 0 && !followed) { stopFollow(); tell('it has gone'); if (low) goDown('mouse'); }
    if (!followed) chase.x = chase.y = 0;
    if (followed && !low) {
      // (where it will be when this frame is drawn: the insects move on after the view is set)
      const at = perchPosition(followed, time); if (!still) for (const i of [0, 1, 2]) at[i] += followed.v[i] * dt;
      if (still) {
        cam.x = at[0]; cam.y = at[1];
      }
      else {
        // (with a little weight: a spring just slack enough not to overshoot, so a butterfly's loops come through as a
        // sway; but the nearer it gets to leaving the screen, the tighter, so that in flight it is never lost, however
        // close in)
        hold = holdOf(followed, at, view); const w = hold, k = Math.exp(-w * dt);
        for (const [c, p] of [['x', at[0]], ['y', at[1]]] as const) {
          const off = cam[c] - p, v = (chase[c] + w * off) * dt;
          cam[c] = p + (off + v) * k; chase[c] = (chase[c] - w * v) * k;
        }
      }
      glide = { x: 0, y: 0 };
    }
    if (!low) { const to = followed ? followed.p[2] : flowerZ; pivot = still || !tilt ? to : pivot + (to - pivot) * (1 - Math.exp(-dt * (followed ? Math.max(3, hold) : 3))); }
    view = { ...view, centre: [cam.x, cam.y], camH: cam.h, fovy: cam.f, tilt, pivot };
    if (low && level) {
      const s = subjectNow(time); if (s) level.step(still ? 1 : dt, s);
      view = level.view(view, (x, y) => rocks.near(x, y, x, y).reduce((h, k) => Math.max(h, topAt(k, x, y) || 0), 0)); [cam.x, cam.y] = view.centre; cam.h = view.camH; cam.f = view.fovy; tilt = view.tilt; pivot = view.pivot; glide = { x: 0, y: 0 };
    }
    if (reachQ && !low) view = { ...view, camH: num('z', .03) + reachQ, pivot: num('z', .03), reach: reachQ, yaw: yawQ, fovy: fovQ };
    const { rect, near: lit, ground, around, keys, shown, casters } = tilesNow();
    { const near = rocks.near(rect[0] - .5, rect[1] - .5, rect[2] + .5, rect[3] + .5), key = near.map((k) => k.seed).join();
      if (key !== rocksShown) { visibleRocks = near; R!.setRocks(rocks.pack(near), near.length); rocksShown = key; } }
    if (turf) {   // (looked for again every half a metre or so)
      const b = [rect[0] - .6, rect[1] - .6, rect[2] + .6, rect[3] + .6].map((v) => Math.round(v * 2) / 2) as Rect, key = b.join();
      if (key !== capsShown) { visibleCaps = turf.caps(...b); R!.setCaps(visibleCaps, turf); capsShown = key; }
    }
    // (the insects and the seeds; time held, they are let live five seconds first, so they are about their business)
    const gusty = wind * (.85 + .15 * Math.sin(time * .2));
    // (a gust sent: its front sets off just upwind of the screen (its line, which wanders, held there across the
    // middle), crossing the middle about half a second later)
    if (sendGust >= 0) {
      const d = dirAt(time), r = Math.hypot(rect[2] - rect[0], rect[3] - rect[1]) / 2 + .5;
      gust = [time - sendGust, cam.x * d[0] + cam.y * d[1] - r + frontWarp(-cam.x * d[1] + cam.y * d[0], time), 1.6]; sendGust = -1;
    }
    if (lively && (!preview || followQ)) {
      const lifeAt = (t: number, h: number) => { const o = cloudsAt(t); return life.step({ hour, cover, sun: (x, y) => sunlitAt(x, y, o, cover), time: t, dt: h, rect: around, camH: low ? 1.1 : cam.h, finger: mode === 'brush' ? finger : NOBODY, wind: gusty, windDir: dirAt(t), gust, lean: field.leanAt }); };
      let got = lifeAt(time, still ? 0 : dt);
      if (still && frames === 0) for (let k = 150; k > 0; k--) got = lifeAt(time - k / 30, 1 / 30);
      if (still || frames > 3) R!.makeModels(still);   // (the near insects' solid shapes, a step a frame)
      R!.setLife(got.data, got.count, got.loads, got.nLoads, got.perches, got.followedRow);
    }
    if (mouseQ) { if (runner) mouseRig = rig(runner.pose); const p = runner?.pose ?? { x: mouseAt[0], y: mouseAt[1], heading: 0, sniff: 0 }; if (still || frames > 3) R!.setMouse(mouseRig, [p.x, p.y, .015], still, p.sniff, [p.x, p.y, runner ? p.heading : num('face', 0) * Math.PI / 180, 1]); }
    if (sound?.on) {
      const d = dirAt(time), at = ([x, y]: [number, number]) => Math.hypot(...windAt(x, y, time, d, gusty, gust));
      const hums = !lively ? [] : life.list().filter((b) => !b.on).flatMap((b) => {
        const [x, y, depth] = onScreen(view, b.p);
        return depth > .05 && Math.abs(y) < 1.3 ? [{ id: b.id, kind: b.kind, size: lifeSize(b.kind) / (Math.tan(cam.f / 2) * depth), pan: x }] : [];
      });
      sound.update({ hour, cover, wind: gusty, sides: [at(onPlane(view, -1, 0, .3)), at(onPlane(view, 1, 0, .3))], hums });
    }
    // (the focus: looked for four times a second, eased there over about a third of a second)
    if (!low && (time - focusLooked > .25 || time < focusLooked || still)) {
      const r = Math.tan(cam.f / 2) * cam.h * .35, at = mode === 'brush' && brushAt ? brushAt : [cam.x, cam.y];
      focusWant = focusAt(at[0], at[1], r, time, gusty); focusLooked = time;
      // (close up, on an insect sitting in the middle, if there is one: it stands well clear of its flower there. In the
      // middle: on the screen, at its own height, and within a flower's head of the centre)
      if (cam.f < FOVY && lively && (!preview || followQ)) {
        let best = Infinity;
        for (const b of life.list()) {
          if (!b.on || Math.hypot(b.p[0] - at[0], b.p[1] - at[1]) > .1) continue;
          const w = life.where(b.id); if (!w) continue;
          const [sx, sy] = w.pl ? swayAt(w.pl, w.p[2], time, dirAt(time), gusty, gust) : [0, 0];   // (where the wind has its flower)
          const dx = Math.abs(w.p[0] + sx - at[0]), dy = Math.abs(w.p[1] + sy - at[1]), d = Math.hypot(dx, dy), half = Math.tan(cam.f / 2) * (cam.h - w.p[2]);
          if (d < best && d < Math.max(half * .35, .012) && dy < half * .8 && dx < half * .8 * canvas.width / canvas.height) { best = d; focusWant = w.p[2] + w.depth; }
        }
      }
    }
    const subject = follow >= 0 ? life.where(follow) : null;
    if (subject) {
      let target = subject.p;
      if (detailedInsects && modelOf(subject.kind) >= 0) {
        // The head's position gives its depth at every camera angle.
        const [x, y, z] = perchPosition(subject, time);
        const lift = subject.attach * perchLift(subject.kind) + (1 - subject.attach) * .22 * subject.size;
        target = [x + .4 * subject.size * Math.cos(subject.heading), y + .4 * subject.size * Math.sin(subject.heading),
          z - lift + headHeight(subject.kind) * subject.size];
        focusWant = target[2];
      } else {
        focusWant = subject.p[2] + subject.depth;
      }
      if (tilt) focusWant = onScreen(view, target)[2];
    } else if (low && withMouse) {
      focusWant = onScreen(view, put(mouseRig.bones, [NOSE[0] - .8, 0, NOSE[2] + .3], SKULL * 16))[2];
    } else if (tilt) {
      if (time - depthLooked > .25 || time < depthLooked || still) { depthWant = depthAt(view); depthLooked = time; }
      focusWant = depthWant;
    }
    if (!!tilt !== tilted) { tilted = !!tilt; focus = -1; }
    focus = focus < 0 || still ? focusWant : focus + (focusWant - focus) * (1 - Math.exp(-dt * 3));
    // (the clouds, and the eye opening up under them over a couple of seconds, closing down again in the sun quicker)
    const cloud = cloudsAt(time);
    sunny = sunInView(cloud, rect);
    const want = (.9 + .75 * (1 - sunny) * light.adapt) * light.open * 2 ** stops * (view.reach ? 1 + 1.35 * eco.cover(cam.x, cam.y) * (1 - smooth(.02, .4, view.pivot)) : .76 + .24 * smooth(.4, 1.3, zoomOf()));   // (closer, more of what it sees is bright petals)
    exposure = still || !exposure ? want : exposure + (want - exposure) * (1 - Math.exp(-dt / (want > exposure ? 2.2 : 1.2)));
    // (the lens stopped down as it narrows, as a macro lens is, or a flower's petals and the bee on it could not both be sharp)
    try { draws = R!.draw(view, { time, wind: gusty, windDir: dirAt(time), finger, gust, cloud: [cloud[0], cloud[1], cover], light, hour, exposure, key: keyFor ?? light.key, focus: tilt ? focus : cam.h - focus, aperture: view.reach ? aperture * 1.8 * view.reach : aperture * Math.pow(Math.tan(cam.f / 2) / Math.tan(FOVY / 2), .45) }, shown, casters, lit, ground); }
    catch (e) { status(String((e as Error).message ?? e)); throw e; }
    frames++;
    if (!still && frames > 30 && raw < .5) { const next = pace.frame(raw, now / 1000, zoomOf()); if (next !== scale) { scale = next; resize(); } }
    if (statsEl) { rate += (Math.min(raw, 1) - rate) * .05; if (frames % 15 === 1) statsEl.textContent = `${Math.round(1 / rate)} frames/s · ${scale.toFixed(2)} of ${(window.devicePixelRatio || 1).toFixed(0)} px · zoom ${zoomOf().toFixed(2)}`; }
    const drawn = keys.map((k) => counts.get(k)).filter((c) => !!c);
    window.__meadow = {
      sound: sound?.on ?? null,
      ready: frames > 2, time, scale, cam: { ...cam }, zoom: +zoomOf().toFixed(3), fov: +(cam.f * 180 / Math.PI).toFixed(1), follow: follow >= 0 ? (() => { const w = life.where(follow); return w ? { kind: LIFE_NAMES[w.kind], x: +w.p[0].toFixed(3), y: +w.p[1].toFixed(3), z: +w.p[2].toFixed(3) } : null; })() : null, tiles: drawn.length, draws, mode, touched: field.energy,
      hour, models: R!.models(), tilt: +(tilt * 180 / Math.PI).toFixed(1),
      sky: { cover, sunny: +sunny.toFixed(3), exposure: +exposure.toFixed(3) },
      gust: gust[2] ? +gust[0].toFixed(2) : null,
      focus: +focus.toFixed(3), blur: +R!.blur().toFixed(1),
      parts: { blades: drawn.reduce((s, c) => s + c.blades, 0), leaves: drawn.reduce((s, c) => s + c.leaves, 0), heads: drawn.reduce((s, c) => s + c.heads, 0) },
      life: life.census(),
      census: Object.fromEntries(SPECIES_NAMES.map((n) => [n, drawn.reduce((s, c) => s + c.census[n], 0)])),
    };
    if (!still || frames < 4) requestAnimationFrame(frame);
    else idle = true;
  };
  if (boulder && !preview && !still) {
    const form = document.getElementById('terrain-controls')!;
    form.hidden = false;
    const select = (key: string, value: string) => {
      const input = form.querySelector<HTMLSelectElement>(`[name="${key}"]`)!;
      input.value = value;
      input.addEventListener('change', () => {
        const url = new URL(location.href);
        url.searchParams.set(key, input.value);
        if (key === 'view') {
          for (const k of ['x','y','cam','tilt','flower','fungi','follow']) url.searchParams.delete(k);
        } else {
          for (const [k,v] of Object.entries({ x: cam.x, y: cam.y, cam: zoomOf(), tilt: tilt*180/Math.PI }))
            url.searchParams.set(k, String(v));
        }
        location.assign(url.href);
      });
    };
    select('rock', rockChoice); select('traffic', traffic); select('view', viewChoice);
  }
  // (under the page's name: the hour, the exposure, the tilt and the sound)
  {
    const again = () => { if (idle) requestAnimationFrame(frame); };
    const degrees = (v: number) => Math.round(v * 180 / Math.PI);
    tune = createTune([
      { key: 'time', label: 'time', min: DAWN, max: DARK, step: .1, value: hour, home: TIMES.day, runs: dayLong > 0 ? { on: passing, set: (v) => { passing = v; again(); } } : undefined, marks: [['dawn', TIMES.dawn], ['day', TIMES.day], ['golden', TIMES.golden], ['dusk', TIMES.dusk]],
        say: (v) => { const m = Math.round(v * 60); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; }, set: (v) => { hour = v; light = lightAt(v); exposure = 0; again(); } },
      { key: 'exposure', label: 'exposure', min: -3, max: 2, step: .1, value: stops, home: 0,
        say: (v) => Math.abs(v) < .05 ? 'even' : `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}`, set: (v) => { stops = v; exposure = 0; again(); } },
      { key: 'tilt', label: 'tilt', min: 0, max: 80, step: 1, value: degrees(tilt), home: site?.tilt ?? 0,
        say: (v) => v ? `${v}°` : 'overhead', set: (v) => { tilt = v * Math.PI / 180; clampH(); again(); } },
      ...(sound ? [{ key: 'sound', label: 'sound', min: 0, max: 1, step: .05, value: loud, home: 0, marks: [['off', 0], ['quiet', .4], ['full', 1]] as [string, number][],
        say: (v: number) => v ? `${Math.round(v * 100)}%` : 'off', set: (v: number) => sound.set(v) }] : []),
    ], { open: params.has('tune'), below: document.getElementById('terrain-controls') });
  }
  requestAnimationFrame(frame);
  setTimeout(() => document.getElementById('hint')?.classList.add('gone'), opens ? 9000 : 6000);
}
