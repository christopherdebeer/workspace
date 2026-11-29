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
];
