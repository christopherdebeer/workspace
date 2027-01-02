/**
 * The lab's one bundle: every experiment is in it, and none of them runs until its page asks.
 * A page names its experiment (`<html data-exp="mistwood">`); only that experiment's module is
 * loaded (the bundler keeps each `import()` lazy), so a page pays for nothing but itself.
 *
 * A new experiment: its folder under client/, a line here, a page in static/, an entry in
 * ../experiments.ts. An experiment may load this same bundle as a worker (`?worker=<id>` on its
 * URL); then only that worker's part runs.
 */
import { noPageZoom } from './kit/nozoom';


const experiments: Record<string, () => Promise<unknown>> = {
  mermaid: () => import('./mermaid/main.js'),
  mistwood: () => import('./mistwood/main'),
  plate: () => import('./plate/main'),
  bricks: () => import('./bricks/main'),
  blocks: () => import('./blocks/main'),
  village: () => import('./village/main'),
  technic: () => import('./technic/main'),
  marbles: () => import('./marbles/main'),
  squishy: () => import('./squishy/main'),
  'squishy-lab': () => import('./squishy-lab/main'),
  mote: () => import('./mote/main'),
  fungi: () => import('./fungi/main'),
  markovs: () => import('./markovs/main'),
  crystals: () => import('./crystals/main'),
  changes: () => import('./changes/main'),
  seals: () => import('./seals/main'),
  taohua: () => import('./taohua/main'),
  fab: () => import('./fab/main'),
  labyrinth: () => import('./labyrinth/main'),
  cloudfold: () => import('./cloudfold/main'),
  imperecept: () => import('./imperecept/main'),
  rescue: () => import('./rescue/main'),
  'rescue-coast': () => import('./rescue-coast/main'),
  bamboo: () => import('./bamboo/main'),
  rsvp: () => import('./rsvp/main'),
  switchback: () => import('./switchback/main'),
  autograph: () => import('./autograph/main'),
  tactile: () => import('./tactile/main'),
  epaper: () => import('./epaper/main'),
  simcap: () => import('./simcap/main.js'),
  splats: () => import('./splats/main'),
  drawer: () => import('./drawer/main'),
  roofjumps: () => import('./roofjumps/main'),
  volley: () => import('./volley/main'),
  things: () => import('./things/main'),
  'lit-avatar': () => import('./lit-avatar/main.js'),
  truthmine: () => import('./truthmine/main'),
  penny: () => import('./penny/main'),
  piste: () => import('./piste/main'),
  dialogue: () => import('./dialogue/main'),
  meadow: () => new URLSearchParams(location.search).get('play') === 'field'
    ? import('./meadow/game/main.mjs') : new URLSearchParams(location.search).get('study') === 'insects'
    ? import('./meadow/insect-study/main') : import('./meadow/main'),
};

// (loaded as a worker by an experiment that shapes off the page's thread: serve it)
const workers: Record<string, () => Promise<unknown>> = {
  blocks: () => import('./blocks/mesher').then((m) => m.serve()),
  village: () => import('./village/yard').then((m) => m.serve()),
  labyrinth: () => import('./labyrinth/mesher').then((m) => m.serve()),
  splats: () => import('./splats/sort').then((m) => m.serve()),
  simcap: () => import('./simcap/single-worker.mjs').then((m) => m.serve()),
  'simcap-array': () => import('./simcap/array-worker.mjs').then((m) => m.serve()),
};

if (typeof document === 'undefined') {
  const w = new URL(self.location.href).searchParams.get('worker') ?? '';
  void workers[w]?.();
} else {
  // (the page itself never zooms: each experiment zooms its own way)
  const id = document.documentElement.dataset.exp ?? '';
  if (id !== 'meadow' || new URLSearchParams(location.search).get('play') !== 'field') noPageZoom();
  const start = experiments[id];
  if (start) void start();
  else document.body.textContent = `no experiment "${id}" in this lab`;
}
