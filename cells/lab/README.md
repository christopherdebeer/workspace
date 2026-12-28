# Lab

3D and GL experiments, one cell: `@c15r/lab`, at https://c15r-lab.on.parc.land.

## What the Lambda does (and doesn't)

It answers three things:

- `/` is the front page (`front.ts`): every experiment, to be found and seen running (below).
- `/<id>` is that experiment's page as it is now. A shared `/mistwood?seed=…` opens where it was
  left. For one that is a cell of its own, it redirects there, query and all. `/<id>/readme` redirects to its README, and `/<id>/a/<file>` to one of its assets as deployed now.
- `/~/…` is a miss in the public namespace (ADR-0095). The file is in this package, so the Lambda
  writes it to the namespace and returns it. That path is never asked of the Lambda again.

Everything under `/~/` is named by its content's hash:

| Path | What |
|---|---|
| `/~/a/<hash>.js` | the bundle, every experiment in it |
| `/~/e/<id>/<hash>/` | an experiment's page |
| `/~/r/<id>/<hash>/` | its README, rendered |
| `/~/p/<id>/<hash>.jpg` | its poster, for the front page |
| `/~/c/<id>/<hash>.jpg` | its card, the picture a link to it is shown with |

So it is all immutable. A deploy makes new names, old pages keep working, and nothing ever
needs invalidating. Opening an experiment asks the Lambda once, for its page (a few KB, never
cached, so it is always the experiment as it is now); everything the page then loads comes from
CloudFront and S3.

### Links, where they are posted

Each page, and the front page, says how a link to it should look (`share.ts`): its title, its line,
and its card, 1200 × 630. The tags are written into the page as it is sent, since what reads them runs
no script. X has its own title: its large card shows the picture and one line over its foot, so there
the title is the name and the line together. (Keep a card's subject off its edges and out of the
bottom left corner.) The page is served at the address it says it is at (`og:url`), query and all, and not by a
redirect: Facebook asks for that address again, and gives up on one that leads back to where it was.
A cell of its own (Drive, Stillwater) says this for itself, on its own pages.

## Layout

```
index.ts          the Lambda: the pages, the redirects, the namespace's misses
front.ts          the front page, its styles and its script; look.ts, what it shares with the README pages
experiments.ts    the registry: id, title, kind, line, tags, blurb, page (or address), preview, poster, README, presets
share.ts          what a link to a page is shown with: the tags
posters.mjs       makes the front page's pictures: `node cells/lab/posters.mjs [id…]` → static/posters/
                  and, with `--cards`, the pictures links are shown with → static/cards/
md.ts             markdown to HTML (the READMEs: images, and a paragraph of only images is a gallery)
views.mjs         makes an experiment's README pictures: `node cells/lab/views.mjs <id>` runs the views it
                  registers in client/<id>/views.mjs, writes static/<id>/v-<name>.jpg, rewrites the README's gallery
client/main.ts    the one bundle: picks the experiment its page names, imports it lazily
client/<id>/      an experiment's source
client/kit/       what experiments share: seeded randomness (rng.ts), the pencil (pencil.ts)
static/<id>.html  its page (`data-exp="<id>"`; its script `{{app}}`, filled with the hashed bundle;
                  `{{readme}}`, a link to its README)
static/<id>.md    its README (static/: the only files a deploy ships verbatim)
devtools/         the headless harness and tests (not synced to the cell)
```

## The front page

- **The finder** stays at the top: search, and seven kinds named for what you'd do there (Play, Wander, Build, Look, Think,
  Film, Bench). Search reads the title, tags, line, presets and blurb, in that order of weight, and forgives a slip in
  spelling when nothing matches as typed. **Recent** is what this device has opened (kept in its own storage).
- **The stage** is one experiment running large. It goes round `SHOWCASE` until touched. On a phone a tile opens it over
  the page, with its presets, blurb and tags, and a swipe goes to the next; on a wide screen it stays beside the tiles.
- **The tiles** are pictures; once the page is still, two at a time run, taking turns among those in view. A frame costs a
  GL context and the whole bundle, so never more than three run at once, and nothing runs unasked for someone who has
  asked their device for less motion or less data.
- Its place is in the address: `?q=`, `?kind=`, `?x=<id>`.

`node cells/lab/devtools/lab-index.test.mjs` checks the registry, the posters and the page. `node
cells/lab/devtools/lab-serve.mjs` serves the whole lab locally, by its own handler.

## Cells of their own

An experiment needn't live here. An entry with `at: 'https://…'` in place of `page` is a cell of its own, listed, found and
shown running like the rest and marked ↗; `/<id>?…` goes to it, query and all. Today: Drive and Stillwater, which were
never in the lab.

It is also how one **leaves** the lab: once its own cell is up, change its entry's `page` to `at`, and take its source out.
Every link to it, with its presets, still works. Its cell should take the same queries (`preview` above all: small, quiet,
no buttons) and must allow being framed (no `frame-ancestors` or `X-Frame-Options` against it). `readme` can stay.

## Published media (`publish.json`)

The package (bundles plus `static/`) must stay under 250 MiB unzipped. Folders listed in `publish.json` are not packaged:
the deploy copies them into the lab's public namespace and the CDN serves them at `/~/static/<id>/…`. An experiment
whose folder is published gets that as its `{{assets}}` root (index.ts reads `published.json`, which the deploy writes),
so its page code is unchanged. The files are still ordinary source files: edit, sync and pull them as before, at the
same paths. `except` keeps files the Lambda itself reads (dialogue's `views.json`, for its README gallery). Today:
`static/dialogue/` (81 MB). A new large folder goes in `publish.json` too, unless the Lambda reads it from disk (the
rushes queue: `rushes-control.ts` reads `static/rushes/queue.json`).

## A new experiment

1. Put its source in `client/<id>/`, and its README as `static/<id>.md`.
2. Add a line to `client/main.ts`: `<id>: () => import('./<id>/main')`.
3. Add its page as `static/<id>.html`, with `<html data-exp="<id>">` and `<script type="module" src="{{app}}">`.
4. Add its entry to `experiments.ts`: a kind, a line of up to 62 letters, tags.
5. It should take a `preview` query: small, quiet, no buttons, and moving, since the front page shows it running.
6. Make its poster: `node cells/lab/posters.mjs <id>`. If the preview's first ten seconds don't show it well, give it a
   `poster`: another query, a longer wait, or one of its README's pictures.
7. Make its card, the picture a link to it is shown with: `node cells/lab/posters.mjs --cards <id>`. If the poster's
   moment isn't good wide, give it a `card`, the same way.

The bundler keeps each `import()` lazy, so a page runs only its own experiment.

## Deploy

From the repo root: `node scripts/cell-sync.mjs push lab --deploy --message "…"`. It needs a
token: from a session that already holds the substrate (the Substate MCP), mint one directly
with `auth.mintToken` (`scope: "cells:create read:workspace write:workspace"`, a label, a
lifetime) and put it in `PARC_TOKEN` or `/tmp/parc-token.json` as `{"access_token": …}`; the
device flow is only for a session with no substrate access at all. The
experiments' devtools run against the lab's bundle (`EXPERIMENT=<id>`, Mistwood by default; `READY=__<id>`
names the global the page reports itself on, `__mistwood` by default): `node cells/lab/devtools/<tool>.mjs`.

## The experiments

- **E-paper** (`client/epaper/`): the Waveshare 1.69 inch round six-ink board running the Muse Gadget SDK, before it is flashed. The SDK's status screen and the port's panel driver, compiled unchanged (`devtools/epaper-core.mjs`), bit-bang their frames into two simulated controllers (`devtools/epaper/glue.c`), so its order and column split are tested (`devtools/epaper.test.mjs`) as well as seen. The port's working files are in the `@c15r/muse` cell.
- **A Dialogue** (`client/dialogue/`): a short film blocked out before it is made. The carriage from its plan in boxes (`world.ts`), the two men posed between sitting and standing and moved through the shot list, the train slowing into Waverley, the 27 shots cut from seven planned camera positions at their lenses (`shots.ts`, `CAMS`), the dialogue as captions, and the carriage reflected in its windows through a stencil (`gl.ts`). Shot, plan and orbit views of the same moment. The sheet stays verbatim (`sheet.ts`); what the blockout found wrong with it (lenses too long for the bay, a camera that loses William, an arrival at emergency braking, lines too fast to say) sits over it as revisions, each with what it measured (`revisions.ts`, `?rev=0` for the sheet as written), checked shot by shot by `devtools/dialogue.test.mjs`. Every shot is also rendered as conditioning plates (depth, normals, line art, object IDs, OpenPose skeletons; `devtools/dialogue-plates.mjs`, listed in `client/dialogue/plates.mjs`), with a manifest at the stable `/dialogue/a/plates.json` (any experiment's asset is at `/<id>/a/<file>`).
- **Roof Jumps** (`client/roofjumps/`): a figure running over an endless city of rooftops, leaping whatever is in the way, in any direction. Geometry and rig only, drawn in one grey on purpose so looks can be tried over it: chunks of tagged boxes on a one-metre lattice, with holds for a hand tagged on them (edges, sills, pipes, rails: `city.ts`), a runner that finds where it can next stand and goes there by the move that suits (hop, bound, flip, spring, dive, glide; dash, roll, ledge, wall run: `runner.ts`, tested on its own: `devtools/roofjumps.test.mjs`), a planner that runs a copy of the runner on ahead down a fan of headings and draws the routes into the city (`plan.ts`, `?plan`), every number on a dial in a palette (`tune.ts`, `palette.ts`), a thirteen-bone figure posed from the move, its arms taken to the holds in reach (`rig.ts`), its study tools the page's own modes (`?sheet=` a pose sheet, `?strip=` a run frame by frame; `client/roofjumps/views.mjs` makes the README's pictures from them), and the looks in one shader (`render.ts`: grid, clay, wire, tags, normals).
- **Piste** (`client/piste/`): a fencing bout in first person, through the mask, with two thumbs (left: extend, lunge, advance, retreat; right: the point). Nothing is animated. The épée is an XPBD blade in 1/2000 s substeps, held by a hand of two heavy points on force-limited muscles (`blade.ts`). Contacts cover blade on blade with friction and remembered sides, the bell, and the body; the tip is a compliant contact whose axial force is what the button feels (`contact.ts`). The box has dwell and lockout (`box.ts`). Footwork, body capsules and arm IK are in `fencer.ts`. Everything that decides speaks one `Intent` (`intent.ts`): the thumbs (`input.ts`), the opponent, who sees you a reaction time late (`ai.ts`), the coach (`coach.ts`), and the tests (`devtools/piste.test.mjs`). There are fourteen lessons, each a coach part and a judge that reads form as well as touches, with the pace adapting (`lessons.ts`). The arm tires; the opponent goes for open targets, respects and answers a point in line, and draws out stop-hits; the bout has a clock and a priority minute. Bullet time comes from visible cues, scaled by level (`time.ts`). Replays are exact re-runs of a copied bout (`replay.ts`). `view=side|over` and `readout` are for studying it.
- **Volley** (`client/volley/`): a ball thrown up into fired and glazed sheets and caught again, with no paddle: the screen is a pane and the ball is returned by a hand on it, which is a catch, a pad or a hit by what the finger is doing as the ball lands. `sheet.ts` makes each sheet a Voronoi figure whose sites are laid as motifs (rosettes, fans, ringed holes: faceted rings of tiles), the glaze in bands; `sim.ts` is the game (a falling, spinning sphere against convex prisms; fixed steps; firings of six sheets each, with checkpoints; five lives, four firings against the clock, or free; a stand-in; tested on its own); `draw.ts` draws chamfered, glazed prisms with one casting light and haze, each firing its own palette, through a lens focused on the nearest sheet; `static/volley-brief.md` describes the game with no picture in it.
- **Mistwood** (`client/mistwood/`): a walk through a seeded wood in fog. It was its own cell
  (`@c15r/mistwood`); that cell now only redirects here, keeping the query.
- **Marble Run** (`client/marbles/`): a roster of twelve glass marbles (each its own seeded look and name) released from a gate down wide obstacle boards (pegs, deflectors, splitters, chicanes, spinners, funnels, gates, bends) in a seeded run that grows as you build it, to a funnel and a single-file channel where the result sits at rest; themes (`theme.ts`: atelier by day, nocturne by lamplight) change the place and the materials under a race; rigid spheres with spin against floors, walls, pegs and turning arms (`physics.ts`, `track.ts`, tested on their own), a chase camera, a shadow map.
- **Technic** (`client/technic/`): Bricks evolved: beams, pins and axles on a pegboard, gears, wheels, ramps and marbles, a motor and a hub; a position-based solver (`sim.ts`) runs it. Builds are kept and started from (a start screen), pieces come from a drawer; a drop explains itself, pins and axles come with the drop, gears are magnetic; missions with a bell and a cup; always alive, with pause and rewind; builds are pieces (`keep`). Rules and solver tested on their own (`devtools/technic.test.mjs`).
