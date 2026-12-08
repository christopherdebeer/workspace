# Mote

A soft creature on the floor of a drop of water, seen as a darkfield microscope sees: the floor dark, edges and clear
things glowing. You move it by hand, a nudge at a time. Touch it: the skin under your finger is held, as a fingertip holds jelly,
but only for a moment (the hold fades in about a second of its time) and only so far (4 cm from where you touched,
however far your finger goes). Let go while your finger is moving and it gets one short push that way: a flick. To
take it further, touch it again. Each flick moves it a centimetre or two, its feet catching and rolling. (It used
to follow your finger anywhere on a long leash, which is towing, not moving a creature, and pulled hard enough it
tore the body apart.) Drag anywhere else to look round it; pinch, or scroll, to come closer.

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

`?look=legacy` is the plain renderer it replaced, for comparison.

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

A touch has a budget. It is at full strength for 0.35 s, then fades and slips off within about half a second, and it
can take hold again under a moving finger at most twice. You can't drag the creature about endlessly: to push again,
touch again.

The water's drag is 1.2/s (it was 2.5). A flick rolls it about once and sends it about 40 cm; a hard swipe sends it about a metre. Floor
friction is 0.6, enough for it to roll rather than slide. Its shape is irregular, so each roll is a little different,
and it rocks back toward its own resting side.

## The wild things

Other organisms share the field (critters.ts). They are simpler bodies than the creature, a few linked spheres each,
moving over the same floor and grains and meeting its skin point by point:

- **Prey:** clear ciliates about 2 cm long, with a shimmering fringe. They graze and wander, and flee in fast, short
  bursts when the creature comes near. The creature crawls far slower than they swim, so to catch one, roll into it.
  Hit hard, or held against the skin, a prey is engulfed and dissolves inside, giving vigour.
- **Predators:** dense amber hunters about 4.5 cm long, appearing after the first dozen seconds. They notice the
  creature from about 80 cm away, stalk it faster than it can crawl, and lunge, glowing red, when close. A bite costs
  vigour and shoves the skin in. Roll into one hard enough and it is stunned (dim, still), then flees.
- **Phages:** bright violet specks that come in swarms. They drift toward the skin and latch on, each draining a little
  vigour while it holds. A fast roll shakes them off.

Vigour (shown beside the food count) starts full. Food and prey fill it; time, bites and phages drain it. When it is
spent the creature is exhausted and no longer goes about on its own until it eats. `?alone` removes the wild things.

Food is now a glowing green cell packed with bright chloroplasts and slowly pulsing, so it can't be mistaken for the
warm sediment grains, and its glow carries further than the field's falloff.

## Left alone: crawling

Left undisturbed for five seconds and settled, it goes about its own business: slowly, crawling toward food it can
sense, or wandering, and away from a predator first (`?still` turns this off). Touch it and it lets go of the ground at once.

Nothing in the crawl moves its middle. The controller changes only the body's own rest shape and where it is stuck down
(crawl.ts), and the solver does the rest:

- **Active deformation.** Each tetrahedron's rest shape is multiplied by a bounded, volume-preserving strain.
- **Adhesion.** Contacts can be glued: springs of finite strength that slip when pulled too far and are let go on
  purpose.
- **Polarity.** It has a front and a back, and turns toward where it is going slowly.

The cycle: push a lobe out of the front, feel for ground under it, and glue it (if there is none, turn the lobe and
try again). Then let the rear go, draw the rear up and glue it, let the front go, and start again. It makes about
2 cm/s on the flat with every solver.

## Options

- `seed=23`: another world and creature
- `q=high`: a finer body (h = 13 mm, sharper feet, at some cost in speed)
- `solver=classic`: the classical solver from the start; `solver=nedo`: NeDO's own network
- `it=30`: the network's iterations per step (also the menu at the top; each network keeps its own, 8 for
  tinyNeDO and 15 for NeDO by default)
- `near`: start beside the nearest piece of food
- `look=legacy`: the plain renderer

## Notes

- The hand: every surface point within 45 mm of the touch is held to the finger's point (at its offset), the whole
  patch 140 N/m, weighted to the middle. The finger moves over a level plane at the height it touched, so the creature
  is drawn along the floor, not lifted; it can't be pulled more than 32 cm from its middle.
- Gravity is a little under half of Earth's (it's in water: buoyancy takes the rest), with linear drag.
