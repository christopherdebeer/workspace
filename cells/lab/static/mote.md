# Mote

A soft creature on the floor of a drop of water, seen as a darkfield microscope sees: the floor dark, edges and clear
things glowing. You move it by hand. Touch it and pull: the skin under your finger is held, as a fingertip holds jelly,
and the rest of the body comes after, or doesn't (it is soft, and the floor holds it back). Two fingers pull it two
ways. Drag anywhere else to look round it; pinch, or scroll, to come closer.

The channel winds between grains along both banks. Four times two big grains stand across it with a gap about half the
creature's breadth: a gate. It has to be squeezed through, or rolled, or stretched thin and drawn. There is food before
each gate and one at the end.

Everything comes from the seed (`?seed=7` is the default): the floor's undulation, the channel's course and width, the
grains, the gates, and the creature itself (an ellipsoid with three to five bulges, filled with tetrahedra, with a
nucleus and organelles fixed inside it and carried as it squashes).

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

The network is about 100K multiply-adds per point per iteration: for 1,100 points, fifteen iterations, five steps a
frame, some eight billion a second. That is WebGPU's work (the CPU reference does one step of 250 points in 0.7 s).
Every kernel (prediction, gradient, the network's layers one by one, the step-size controller, the move with its
truncation) is a compute shader, all of a frame's steps in one pass; the positions are read back a frame late, for
drawing and the hand. Positions on the GPU are kept about an origin near the creature (moved as it travels), since a
late iteration's move is micrometres and float32 a few metres out can't hold that.

As many steps run a frame (one to five, 1/300 s each) as keep it near sixty frames a second; the readout says how
many, and the residual at the start and end of the last step.

## The classical solver

Tap **NeDO** to change to the classical solver on the same body, where it is: vertex block descent (Chen et al.;
the same as Squishy's), ten iterations a step at 1/120 s, on the CPU. Without WebGPU it is the only one. It is a fair
comparison of feel, not of speed: one is a GPU network, the other a CPU Gauss–Seidel loop.

## Options

- `seed=23`: another channel and creature
- `q=high`: a finer body (h = 16.5 mm, ~1,130 points, ~4,800 tetrahedra)
- `solver=classic`: the classical solver from the start
- `it=30`: the network's iterations per step (also the menu at the top)

## Notes

- The hand: every surface point within 45 mm of the touch is held to the finger's point (at its offset), the whole
  patch 140 N/m, weighted to the middle. The finger moves over a level plane at the height it touched, so the creature
  is drawn along the floor, not lifted; it can't be pulled more than 32 cm from its middle.
- Gravity is a little under half of Earth's (it's in water: buoyancy takes the rest), with linear drag.
