# Mote

A soft creature on the floor of a drop of water, seen as a darkfield microscope sees: the floor dark, edges and clear
things glowing. There are three ways to be with it, and they overlap:

- **Manipulate.** Roll it, stretch it, squash it, catch it, spin it, throw it. A finger on it takes hold of the skin
  under it; a swipe rolls it under your fingertip, a flick throws it, a still finger catches it (the hand, below).
- **Inhabit.** It feeds, carries what sticks to it, escapes what hunts it. Rolled through loose grit and scraps, it
  picks them up, and what it carries changes how it rolls.
- **Observe.** Leave it alone and it goes about its own business, crawling toward food, among ciliates that graze,
  predators that hunt them, and phages that burst them, whether or not it is there.

Drag anywhere off it to look round it; pinch, or scroll, to come closer.

The floor has no edge. It is made a metre-square chunk at a time as the creature comes near, each chunk from its own
sub-seed, so it goes on as far as you take it and is the same wherever you come back to. A coarse density field
decides how crowded each chunk is: open clearings of silt, scattered grains, thickets of boulders. Here and there two
big grains stand with a gap about half the creature's breadth (a gate), with food beyond it: it has to be squeezed
through, or rolled, or stretched thin and drawn. More food lies about in the open. The counter is how many pieces it
has eaten.

The solvers only meet the grains near the creature: up to 128 within 60 cm, gathered again whenever it has moved 12 cm
(on the GPU they're rewritten into the solver's buffer, relative to its origin, with their count in a uniform). So a
step costs the same wherever it is. The renderer draws the chunks in view: near grains finely, far ones coarsely, and
the floor as a grid round where you look, its height worked out in the vertex shader from the same four waves the
solvers use.

Everything comes from the seed (`?seed=7` is the default): the floor's undulation, the density field, the grains, the
gates, the food, and the creature itself: a nearly round body bristling with 26–35 short, narrow feet all round it,
so that pulled over the floor it walks on them, or rolls; filled with tetrahedra, as soft as jelly a little set
(5 kPa). Inside it are a nucleus, round vesicles and long mitochondria, each an irregular blob fixed point by point
in its tetrahedra (as the skin is), so they squash, stretch and shear with it rather than riding along as balls.

The food is soft too, by itself: each piece an irregular jelly lying on the floor, every point on a spring to its
place and pulled by its neighbours, dented where the creature presses on it and wobbling back. Reached, it is
swallowed: drawn inside in half a second, fixed in the creature's tetrahedra as an organ is, carried as it squashes,
and after a few seconds dissolving away. (It isn't a third body in the solve: our port has no body-on-body
contact, so the food's jelly is its own small spring model, pushed by the creature's surface points.)

## The solver: NeDO

The body is stepped by **NeDO**, the Neural Deformable Optimizer of Jingyu Zhou, Chenyang Zhou, Junjie Cao, Miles
Macklin and Anka He Chen ([project](https://zhoujingyu.com/nedo/) ·
[paper](https://zhoujingyu.com/nedo.pdf) · [code](https://github.com/zhojyu/nedo)), using their published pretrained
checkpoint (`2026-12-05.pt`, Apache License 2.0; the licence is served beside the weights as `NEDO-LICENSE.txt`).

Each time step of an implicit (backward Euler) simulation is a minimisation: find the positions that minimise inertia +
elastic energy + gravity + contact + friction. A classical solver does that by Newton's method or by block descent.
NeDO does it with a small learned network, applied a fixed number of times: at each iteration it sees, for every point,
the energy's gradient, the last gradient and the last move (each scaled by the gradient's root mean square), mixes
each point with its neighbours along the tetrahedra's edges once, and puts out a direction per point and a change to
one step size for the whole body. The move is cut short where it would go through something (the "truncation"), and
the next iteration sees it. It is 113,574 weights (454 KB as float32): an encoder 9→96→96, one graph block (layer
norm, neighbour mean, projection; layer norm, MLP 96→384→96), and two heads.

What is ported here, from their `nedo/` Python (not their demo page's code, which isn't used):

- the network, exactly (weights read straight from the checkpoint by `devtools/mote-weights.py`, a plain-Python
  reader: no PyTorch needed), its features, its persistent log step size, its history;
- their energy's forms: inertia, gravity, the stable Neo-Hookean tetrahedron (with their Lamé shift), the contact
  potential and friction work, the "adaptive" prediction, the truncation (γ = 0.85);
- a CPU reference of all of it (`client/mote/nedo.ts`), which the GPU's kernels are tested against.

What isn't: self-contact, cloth (their discrete shells), anything of their training. And the world is mine: the
floor's waves and the grains are analytic, so the contact query is a sum over them, not a hash grid.

The checkpoint was trained on cloth and human motion, not on soft solids; it carries over well enough that each step's
residual falls one to two orders of magnitude in fifteen iterations, and the step size it learns settles by itself
(the readout shows e^−10 or so on impact, e^−13 at rest). It is not a converged solve: the body is a little softer
and livelier than its material says, which suits a creature.

### On the GPU

The network is about 100K multiply-adds per point per iteration: for 800 points, fifteen iterations, two steps a
frame, some two and a half billion a second. That is WebGPU's work (the CPU reference does one step of 250 points in 0.7 s).
Every kernel (prediction, gradient, the network's layers one by one, the step-size controller, the move with its
truncation) is a compute shader, all of a frame's steps in one pass; the positions are read back a frame late, for
drawing and the hand. Positions on the GPU are kept about an origin near the creature (moved as it travels), since a
late iteration's move is micrometres and float32 a few metres out can't hold that.

Each step is 1/120 s (NeDO's config has 1/300; at 1/120 it still cuts each step's residual 10–100× in fifteen
iterations), two a frame at sixty frames a second, so the creature's time keeps with ours, as the classical solver's
does. The next batch goes to the GPU only once the last is done, and no more steps than fit in 14 ms of its time. The
readout gives frames a second, the creature's time against ours (sim ×1.00 is real time), the GPU's time a step, and
the residual at the start and end of the last step. Friction is 1.0 (their 0.6): the feet have to grip.

## The look: volumetric darkfield

Not a microscope's optics exactly, but its way with matter and light: a black field, and only what scatters light
seen. Nothing in the look fakes a deformation; everything it adds is carried by the solver's tetrahedra.

- **The membrane** is thin and neutral, its edge fringed by a little dispersion, lit unevenly, with glints from a ring
  of light round the field. The skin is smoothed apart from the solver's mesh (a Taubin filter: rounds the feet into
  folds of one membrane without shrinking it), and textured in its rest coordinates, so its detail doesn't swim as it
  squashes and rolls.
- **The cytoplasm** is as dense as it is thick: the skin's back faces are drawn first, at half resolution, to a
  texture of how far each ray goes before it leaves the body, and light through it falls off as e^(−σd). A stretched
  foot all but vanishes; the middle is milky.
- **Granules**, 1,100 of them, are fixed at random in its tetrahedra (chosen by volume) and drawn as points: most
  tiny specks, a few larger, refracting rings.
- **Organs**: the nucleus pale, its chromatin mottled, its boundary double; inclusions olive, amber and pale green, a
  few clear; four clear vacuoles, one large. All textured in rest space.
- **The world** is drawn richer than it collides: grains of glassy mineral (fractures, inclusions, glints), warm
  sediment and milky silt, a little irregular over the same collision spheres; a floor of detritus; food as
  golden-green clumps; motes drifting in the water that spread into dim discs away from the plane in focus; long
  filaments over the floor.
- **Distance** dims and greys things as they fall out of the field's best light, measured against the distance to
  where you're looking, not from the eye: drawn back, the whole field stays lit (it used to go dark, since everything
  was then far from the eye).

## The other network: tinyNeDO

It now starts on **tinyNeDO** v2 (wrong-nebula/tinyNeDO, Apache-2.0; its notice is in `mote/TINYNEDO-NOTICE.txt`,
its licence in `mote/TINYNEDO-LICENSE.txt`), a distillation of NeDO a tenth the size: 11,272 weights against
113,574, 32 channels wide against 96. It reads the same nine features a point and gives the same outputs (a direction
a point, a step size a body), so it drops into the same step: the gradient, the network, the clipped move. What it
adds is a coarse graph beside the fine one: the points are grown into clusters of about sixteen (66 of them for the
default body), and two hops over the clusters' own graph carry a message across the whole body each iteration, which
NeDO's single hop over neighbours would take many iterations to. It was trained, self-supervised, on cloth and on
Neo-Hookean tetrahedra (which our creature is); its step size is kept within e^−11.5 to e^0.5. It runs eight
iterations a step by default.

On the GPU it is six kernels an iteration, not twelve, each a thread a point (or a cluster) with its 32 channels in
registers, the encoder's weights read once a workgroup into shared memory: about a twelfth of NeDO's arithmetic, and
far fewer dispatches. Its kernels are checked against a CPU copy of the network (`devtools/mote-gpu.mjs … tiny`):
positions within a few micrometres over a settle, residuals and step size alike.

Tap the solver button to go round: **tinyNeDO**, **NeDO**, **classical**, each taking the body where it is (the
fingers keep hold). The readout gives the frames a second, the GPU's milliseconds a step and each step's residual,
for comparing them on the same device.

## The classical solver

The classical solver takes the same body, where it is: vertex block descent (Chen et al.;
the same as Squishy's), ten iterations a step at 1/120 s, on the CPU. Without WebGPU it is the only one. It is a fair
comparison of feel, not of speed: one is a GPU network, the other a CPU Gauss–Seidel loop.

## The hand: rolling

The hand gives the creature momentum without tearing it apart. A touch takes hold of the skin under it (hand.ts). That
patch stretches toward the finger, but only by up to 2.2 cm. Any pull beyond that is spread over the whole body,
weighted toward the touch, so it becomes a force and a torque on all of it:

- **Drag slowly** to work the skin.
- **Swipe across the top** to roll it. As the patch rolls away from the finger, the hand takes hold again of whatever is
  under it now, so a long swipe rolls it hand over hand.
- **Flick** to throw it. Released while moving, the finger keeps pushing for a moment, up to the finger's own speed and
  never pulling back.
- **Swipe off-centre** to spin it.
- **Hold a finger still** on it to catch it and stop it.

No clock runs on a touch: the body decides when it ends. You can work it continuously, swipe after swipe, rolling it
under your fingertip. If the finger runs off the body, the hand keeps pulling on the skin it holds until the finger is
15 cm from it, then slips off. Coming back over the body, the finger takes hold again. A finger that stops moving is
read as still at once (not at its last speed), so putting a finger down and holding it there brakes a rolling body:
from 0.42 m/s to 0.06 m/s in 0.6 s, in the headless test.

The water's drag is 0.6/s (it was 2.5). A flick rolls it about one and a half times and sends it about 60 cm; a hard swipe about 80 cm; four seconds of steady swiping rolls it two and a half times over more than a metre. (A drag of 1.2/s tamed the flick more, but slowed its own crawling to under a centimetre a second.) Floor
friction is 0.6, enough for it to roll rather than slide. Its shape is irregular, so each roll is a little different,
and it rocks back toward its own resting side.

Zoomed out, the same swipe on the screen is a longer, faster one in the world. So the finger's own limits follow the
zoom: how far it may get ahead of the skin before it slips off, the slowest release that throws, and the fastest
throw. Before that, zoomed out, the finger outran the body and slipped off, and a throw was capped.

## The wild things, and loose matter

Other organisms share the field (critters.ts). They move over the same floor and grains (each with its own terrain
from the chunks it is in, not only the grains near the creature) and meet its skin point by point. They have lives of
their own.

Each of them except the phages is a small soft body (soft.ts), simpler than the creature: no tetrahedra and no network.
It is an irregular icosphere of 162 points, each on a spring to a target shape that the critter's own logic moves and
reshapes every frame. A ciliate's target is stretched along its heading and sways; a predator's is longer and tapers;
a rival's puts out lobes. Springs between neighbouring points spread and round off any dent, the damping is measured
against the target's own motion, the floor holds the points up, and the creature's skin pushes them out of the way. So
a critter lags behind when it turns, squashes when it is pressed or rolled into, and wobbles when it stops.

- **Rivals:** other amoebae, smaller and paler, looking for the same food. They crawl in slow pulses (at most 1.4 cm/s)
  toward food they can see within 80 cm and eat it, so a piece you were heading for can be gone first. Well fed, they
  grow and split, up to five at a time. Phages prey on them too: six latched on burst one into scraps.

- **Prey:** clear ciliates about 2 cm long, with a shimmering fringe. They graze the world's food (the same pieces the
  creature eats: what they take is gone for it too) and organic scraps, and divide when they have eaten enough. They
  flee whatever hunts them, the creature or a predator, in fast, short bursts. To catch one, roll into it; hit hard,
  or held against the skin, it is engulfed and dissolves inside.
- **Predators:** dense amber hunters about 4.5 cm long. They hunt ciliates first, and the creature if nothing better
  is near: stalking, then lunging (glowing red). A catch leaves scraps and sates the predator for a while. A bite
  costs the creature vigour. Roll into one hard enough and it is stunned (dim, still), then flees. Only the
  creature's own speed counts, so a predator lunging at a still creature can't stun itself.
- **Phages:** hostile little things, spiked magenta mines with white-hot rims, turning, in swarms (`?phages` starts
  with a few about it). They move as a flock (boids): each keeps clear of the phages beside it,
  matches their heading and drifts toward the middle of the ones within 5 cm, while all of them seek the nearest host
  (the creature, a ciliate, a predator, a rival). They latch on when they reach it. Three on a ciliate burst it after a few seconds, leaving two new phages and scraps of it on the floor. On
  the creature each throbs as it drains it, leaving a dark, veined stain spreading on the skin, and gives out after
  about 20 seconds; a fast roll shakes them off sooner.

**Loose matter** lies on the floor: grit (sediment, a tenth of it large pieces up to 2 cm across) and organic scraps.
It is laid per chunk the first time the creature comes near, and stays where it is moved to, so a path rolled through
it stays disturbed. Rolled over, pieces stick to the moving skin (scraps more readily than grit) and ride round with
it, up to 60 at a time. A piece's weight (buoyed: half of it, in water) tilts the creature's balance a little, and a piece pressed against
the floor is a lump it rolls over: the floor pushes the skin up at most 0.12 N there, and the piece rolls with it
rather than drags. Together what it carries weighs at most 15% of the body. (It used to be up to about 3 N of push
and 1.8 N of drag a piece, more than the creature's own weight in water, and carried grit anchored it.) A fast roll flings pieces off and the floor scrapes them off; scraps are drawn
in and digested after about eight seconds.

**Vigour** is its metabolism, shown beside the food count as well fed, hungry, depleted or starving. Living costs a
little (0.05% a second), crawling more, and phages and bites cost too; food, prey and scraps restore it. Low, it
crawls more weakly and senses food from further off, but it can always seek it. Well fed, with no food near, it rests
between wanderings. Left unattended for 100 seconds among the wild things, in the headless test, it ended hungry
(62%), not spent.

Everything living (crawling, feeding, digestion, the critters' rates and timers) runs on the creature's own time, as
rates rather than chances per update. Held against the skin, a ciliate is engulfed after 0.50 s at 120 updates a
second and 0.53 s at 30 (one 30 Hz step apart). `?alone` removes the wild things and the matter.

Food is a glowing green cell packed with bright chloroplasts, slowly pulsing, so it can't be mistaken for the warm
sediment grains or the unglowing scraps, and its glow carries further than the field's falloff.

## Left alone: rolling itself along

Its own agency comes back as the motion it was given dies away: two seconds after the hand, once it has settled for a second or so, it goes about its own business: slowly, rolling itself toward food it can
sense, or wandering, and away from a predator first (`?still` turns this off). Touch it and it lets go of the ground at once.

**At rest it feels about.** Even when it isn't crawling, it isn't inert. Every few seconds it puts out a narrow
pseudopod, low along the floor, toward food or prey it has noticed, or in a random direction. If the tip touches a
grain, the tip grips it: those points are glued and it holds on for two to five seconds, giving a small tug as if to
test it. A piece of floor it holds only half the time, and for a shorter while. Then it lets go, draws the pseudopod
back and rests for one to three and a half seconds. The probe reaches only about a centimetre beyond the body, so a
grain has to be close to be gripped. Probing doesn't carry it anywhere: in the headless test its middle moved 3–5 cm
over 30 s. The page shows which phase it is in (probing, gripping a grain, holding the floor, drawing back, resting).

Nothing in the crawl moves its middle. The controller changes only the body's own rest shape and where it is stuck down
(crawl.ts), and the solver does the rest:

- **Active deformation.** Each tetrahedron's rest shape is multiplied by a bounded, volume-preserving strain.
- **Adhesion.** Contacts can be glued: springs of finite strength that slip when pulled too far and are let go on
  purpose.
- **Polarity.** It has a front and a back, and turns toward where it is going slowly.

It moves the way the hand moves it: by rolling. Its leading top reaches forward and over: the whole body's rest shape
is stretched along a line tilted 45° up from the way it wants to go. Feet are glued as they land ahead of its middle
and let go as they pass behind it. Held at the front and leaning out over its grip, it tips forward onto the next
ground ahead, which it grips in turn, and what came over the top reaches in its turn, because the lean stays with the
world while the body turns through it. So the leading edge, reaching ahead and down, is also its probing: whatever it
lands on, floor or grain, it grips.

Left to gravity, such a roll would run away. In the headless test, a fixed lean just past the tipping point took it to
half a metre a second within a few seconds. So it regulates the lean by its own speed: further while it is slow,
easing off as it gets going, leaning back to brake when it is too fast. It finds the tipping point by itself.
Going aslant of where it means to go, it leans the other way a little. On the flat it makes about 5 cm/s (faster
well fed, slower depleted), in a pulsing roll between 3 and 8 cm/s: 1.8 turns over 64 cm in 12 s, with 8 cm of
sideways drift.

(The earlier gait, which inched along by stretching a front lobe, gluing it and drawing the rear up, is still in
crawl.ts as `CRAWL.gait = 'inch'`. It made 1–4 cm/s depending on small changes to its settings, and it never rolled.)

The classical solver's readout shows how many tetrahedra are inside out now, the longest any stretch of inversion has
lasted and the most at once, so harmless transient deformation can be told from instability.

## Growth, and scale

It starts very small (0.03× its first size: a round cell a few millimetres across) and grows by eating, up to 2.5×.
Its size is kept between visits on this device (`?size=1.5` starts at a size, `?fresh` starts again; a new game starts
at the smallest).

- **The creature's frame** (frame.ts). The creature is always solved at the one size its feel was tuned at. What
  grows or shrinks is the world about it: a point of the world is `O + S · sim`, S its size. The solvers meet the
  floor's waves made over (each wave's number times S, its height over S, its phase from O, and a lift for O's
  height) and the grains near it over S. Everything else (critters, food, the drawing) stays in the world and meets
  the creature's points made true. A critter's push on it (a spring on a true overlap) is divided by S, and a
  weight or a shove by S³, so it is the same share of the body's weight it would be. Shrinking it physically
  instead stopped working below about 0.3×: a swipe that rolled it at 0.4× didn't tip it at 0.2× or 0.1×. In the
  frame, rolling, the hand and the gait feel the same at every size, and the networks see only the size they were
  trained at.
- **A world at every scale** (world.ts). Besides the world's own chunks (a metre across) it is made again at five
  finer scales, each a third the size of the last, down to chunks of about a centimetre: grains of each size,
  thickets in crowded places, and food crumbs of that scale. One coarser scale has big food only. The solvers meet
  the grains from every scale within 0.6 body-lengths of it and bigger than 0.8% of its size. The drawing shows the
  grains of every scale it could see, and the floor's detail blends between the two scales nearest its size.
- **What it can eat** goes by size against its body (radius 5 cm × size): food 0.15–0.85 of that is taken in;
  smaller is beneath its notice, bigger it can only push about. A piece's worth goes as the cube of its size
  against the body's (a standard meal at the standard ratio, at most 1.5 of one). Prey, predators and rivals are
  eaten once their radius is under 0.55 of its own.
- **What notices it.** Predators ignore a creature under 0.4 of their own radius (below about 0.12×) and hunt prey
  instead; phages latch on only to a creature six times their radius (above about 0.34×); prey flee it only once it
  can eat them. Big enough to eat them (about 0.55× for predators), predators and rivals keep away.
- **Its body grows** (creature.ts grownShape): the same mesh, its rest shapes changed, as the crawl's are. Small, the
  feet are drawn in toward the core, leaving a round cell with soft nubs; they grow out to the full creature by its
  first size. Drawn in further than 0.3 of their length, the flattened tetrahedra stayed inside out.
- **Its ways of moving grow too.** Smallest, it only oozes along (its rolling gait at 0.3 of its speed); it rolls
  itself fully from 0.25×, and feels about with probes from 0.2×.
- **Growing and shrinking.** Well fed (vigour above 80%), a third of what it eats goes to growing, and anything eaten
  beyond full goes there entirely. Starving (vigour under 5%), it lives on its own body and shrinks.

### The plan from here

- **Life at the small end.** At its smallest there are crumbs and grit but no living things its size: the critters
  are all centimetre-scale giants. It needs small-scale species (bacteria to graze or hunt, tiny phages).
- **Viscosity at the small end, inertia at the large.** Now set apart from size by the frame, so a deliberate choice:
  a little more drag small, perhaps currents to ride large.
- **Loose matter by size.** Loose grit doesn't block the creature (only grains do), so at its smallest it pushes
  pieces bigger than itself about.

## The title, the menu, and the dials

It opens on its title: the creature going about its business under its name, which comes up letter by letter, then
the buttons, one by one (a touch hurries it). The buttons are soft bodies drawn in the darkfield, cells of the same
glass as the creature, floating in a space of their own over the scene (menu.ts, soft.ts). Each breathes and
ripples, dents where it is touched, squashes as it is pressed and glows while held; it is chosen once it has
squashed. The words come from a canvas of text drawn into the same frame. Behind it the world goes on, but nothing
costs the creature anything while a menu is up.

- **resume** (when there is something to resume): its size, vigour and food eaten are kept on this device, every few
  seconds and on leaving.
- **new game**: starts again at its first size. With progress to lose, it asks for a second tap.
- **settings**: the solver, the networks' iterations, the readout, the hint again, and **tuning**.
- **⋯** or Escape pauses to the same buttons over the game.

**Tuning** is every number in the tables that shape the body, the hand and the world as a slider, grouped: the hand,
the body (stiffness, Poisson's ratio, density), the water (gravity, drag), the floor, rolling itself along, grip,
probing at rest, and the wild things with metabolism and growth (tune.ts). A change applies at once and is kept on
this device until reset (per group or all). **Try it ›** goes straight into play with a **dials** pill at the top to
come back. **Copy changes** puts what differs from the defaults on the clipboard as JSON. The networks ignore the
body, the water and the floor: their physics is in their weights.

`?play` skips the title.

## Options

- `seed=23`: another world and creature
- `q=high`: a finer body (h = 13 mm, sharper feet, at some cost in speed)
- `solver=classic`: the classical solver from the start; `solver=nedo`: NeDO's own network
- `it=30`: the network's iterations per step (also the menu at the top; each network keeps its own, 8 for
  tinyNeDO and 15 for NeDO by default)
- `near`: start beside the nearest piece of food

## Notes

- The hand: every surface point within 45 mm of the touch is held to the finger's point (at its offset), the whole
  patch 140 N/m, weighted to the middle. The finger moves over a level plane at the height it touched, so the creature
  is drawn along the floor, not lifted; it can't be pulled more than 32 cm from its middle.
- Gravity is a little under half of Earth's (it's in water: buoyancy takes the rest), with linear drag.
