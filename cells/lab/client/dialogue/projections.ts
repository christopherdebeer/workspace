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
  /** how it was made */
  note: string;
}

export const OBSERVATIONS: Observation[] = [
  {
    id: 'bay-end-a', image: 'g-bay-end-a.jpg', plate: 's-bay-end-169',
    eye: [0.55, 1.85, -0.15], target: [-1.2, 0.75, 0.85], mm: 24, aspect: 16 / 9, geo: 1,
    note: 'Second round, test A: a general-purpose image generator given the plate’s beauty pass (with depth and lines attached, told to prioritise beauty) and R03 for materials and light. Table IoU 0.88, table corners 8 px mean, Sol’s six hand-marked landmarks 7.4 px mean.',
  },
];
