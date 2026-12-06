/**
 * Generated photographs of the set, as observations of it: each was generated over a plate, so it is known which
 * camera it was taken through. Projected back through that camera onto the carriage (`?project=<id>`), each
 * gives the surfaces that camera saw their appearance; seen from anywhere else, where the photograph and the
 * geometry disagree, where it runs out, and what light and reflection it baked in, all show.
 */
import type { V3 } from './m';

export interface Observation {
  id: string;
  /** the photograph, among the experiment's assets */
  image: string;
  /** the plate it was generated over */
  plate: string;
  /** that plate's camera: where, looking at, the lens; and the picture's aspect (16:9 open gate) */
  eye: V3; target: V3; mm: number; aspect: number;
  /** the geometry it was generated over (1: all boxes): projected onto that one, the page is opened with ?geo= */
  geo: 1 | 2;
  /** its colour in the Sources pass (the same whichever photographs are loaded beside it) */
  colour: V3;
  /** taken of the station: the film time it was taken at. It rides with the platform (its camera moved by however far
   * the platform has moved since), and paints only the outside */
  rides?: number;
  /** how it was made */
  note: string;
}

export const OBSERVATIONS: Observation[] = [
  {
    id: 'bay-end-a', image: 'g-bay-end-a.jpg', plate: 's-bay-end-169',
    eye: [0.55, 1.85, -0.15], target: [-1.2, 0.75, 0.85], mm: 24, aspect: 16 / 9, geo: 1, colour: [1, 0.42, 0.12],
    note: 'Second round, test A: a general-purpose image generator given the plate’s beauty pass (with depth and lines attached, told to prioritise beauty) and R03 for materials and light. Table IoU 0.88, table corners 8 px mean, Sol’s six hand-marked landmarks 7.4 px mean.',
  },
  {
    id: 'bay-end-e', image: 'g-bay-end-e.jpg', plate: 's-bay-end-169-g2',
    eye: [0.55, 1.85, -0.15], target: [-1.2, 0.75, 0.85], mm: 24, aspect: 16 / 9, geo: 2, colour: [1, 0.42, 0.12],
    note: 'Second round, test E: the second geometry’s beauty pass edited directly into a photograph, R03 for materials and light. Line lift 0.41 against its plate (the best yet), table IoU 0.89, table corners 10 px mean.',
  },
  {
    id: 'c2-astra', image: 'g-c2-astra.jpg', plate: 's-c2-169-g2',
    eye: [-0.05, 1.25, 0.78], target: [-1.4, 1.25, 0.78], mm: 35, aspect: 16 / 9, geo: 2, colour: [0, 0.78, 1],
    note: 'Astra, over the second geometry’s C2 plate (the empty master two-shot): the first photograph made over the real forms. Line lift 0.35 against its plate (0.22 against the box plate of the same view).',
  },
  {
    id: 'c1-astra', image: 'g-c1-astra.jpg', plate: 's-c1-169-g2',
    eye: [3.6, 1.8, 0], target: [-2.6, 0.95, 0.2], mm: 35, aspect: 16 / 9, geo: 2, colour: [1, 0, 0.78],
    note: 'Astra, over the second geometry’s C1 plate (the aisle wide), E as the material reference. As generated it sat about 2% wide and 24 px left, 8 px up of its plate (line lift 0.29); registered by that one similarity transform (scale 0.98, shift −24, −8 px at 1600 wide) its lift is 0.45, the best yet. This is the registered image.',
  },
  // (round 3: Astra's frames, made over the plates for 25 and 22, with their people cut out (devtools/relief:
  // matte.py, MODNet; mask.py, joined with the plates' figures): photographs of the set from C4 and C8 themselves)
  {
    id: 'c4-r3', image: 'o-r3-25.webp', plate: 'p-25-a-169-g2',
    eye: [-0.05, 1.24, 0.52], target: [-1.46, 1.24, 0.5], mm: 50, aspect: 16 / 9, geo: 2, colour: [0.7, 1, 0],
    note: 'Astra, round 3: the smile goes (25), over its plate. The Stranger cut out (37% of the frame). The set behind him from C4 at 50 mm: the eight C4 shots had only C2’s view of it, from 26 cm to the side. Lines against its plate: as made (registering made them worse).',
  },
  {
    id: 'c8-r3-a', image: 'o-r3-22-a.webp', plate: 'p-22-b-169-g2',
    eye: [1.6, 1.6, -0.3], target: [-1.3, 1.45, 0.75], mm: 50, aspect: 16 / 9, geo: 2, colour: [1, 0.85, 0.2],
    note: 'Astra, round 3: “Good evening” (22), William passing the Stranger; both cut out (30%). Registered to its plate by one similarity (scale 1.004, shift −8, −1 px).',
  },
  {
    id: 'c8-r3-b', image: 'o-r3-22-b.webp', plate: 'p-22-b-169-g2',
    eye: [1.6, 1.6, -0.3], target: [-1.3, 1.45, 0.75], mm: 50, aspect: 16 / 9, geo: 2, colour: [0.55, 0.45, 1],
    note: 'Astra, round 3: the second frame of 22, William up the aisle, a passenger head down behind; all three cut out (23%). Registered (scale 0.996, shift −5, +11 px). With the first, each fills where the other’s people were.',
  },
  // (round 4: Astra's empty set from the two cameras no photograph had seen from: the far end (5) and the platform (26))
  {
    id: 'c7-astra', image: 'g-c7-astra.jpg', plate: 'p-05-empty-169-g2',
    eye: [-2.0, 1.24, -0.5], target: [-3.26, 1.24, -0.5], mm: 35, aspect: 16 / 9, geo: 2, colour: [0.2, 0.9, 0.6],
    note: 'Astra, round 4: the empty carriage from C7, toward the far end (5), over its empty plate. Lines against the plate as made (registering made them worse).',
  },
  {
    id: 'c6-astra', image: 'g-c6-astra.jpg', plate: 'p-26-empty-169-g2',
    eye: [3.4, 1.25, 1.25], target: [0.58, 1.42, 2.28], mm: 50, aspect: 16 / 9, geo: 2, colour: [0.95, 0.6, 0.85],
    note: 'Astra, round 4: the empty platform from C6 (see c6-platform), as taken, for what of the carriage it shows: the window and its frame.',
  },
  {
    id: 'c6-platform', image: 'g-c6-astra.jpg', plate: 'p-26-empty-169-g2',
    eye: [3.4, 1.25, 1.25], target: [0.58, 1.42, 2.28], mm: 50, aspect: 16 / 9, geo: 2, colour: [0.85, 0.45, 1], rides: 142.5,
    note: 'Astra, round 4: the empty platform at night from C6, over its empty plate: the station never photographed before. As made. It rides with the platform: the station moves past the train in 21 and away from it in 26, and the photograph goes with it, painting only the outside.',
  },
  // (round 6: the carriage looking forward, empty: what every other photograph, all looking back, never saw; cut C's
  // walk up the aisle)
  {
    id: 'fwd-astra', image: 'g-fwd-astra.jpg', plate: 'p-22-fwd-169-g2',
    eye: [-0.4, 1.5, 0.15], target: [5.0, 1.32, 0.55], mm: 24, aspect: 16 / 9, geo: 2, colour: [1, 1, 0.4],
    note: 'Astra, round 6: the empty carriage from the aisle forward of William’s bay, looking to the front: the backs of the forward seats, the end partition, the vestibule door, the platform-side windows. As made (its lines on the plate).',
  },
];
