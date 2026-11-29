/**
 * Actor plates: photographed (generated) people as cutouts, the simplest actor there is, to see whether a man holds
 * together in the film before anything more is built (a fitted face proxy, splats). Each is drawn as a card at his
 * head's depth through the shot's camera, registered by its two eyes onto where the scene puts his eyes; a
 * window plate is drawn in the glass, flipped as a reflection is and mapped onto his eyes mirrored in the window
 * plane, inside the panes, as faint as the rest of the reflection. `?cards` (and the Projected pass) uses them.
 */
export interface ActorPlate {
  id: string;
  who: 'william' | 'stranger';
  /** among the experiment's assets: an RGBA cutout */
  image: string;
  width: number; height: number;
  /** his right and left eye in the image's pixels (marked by hand) */
  eyes: { right: [number, number]; left: [number, number] };
  /** direct: seen by the camera itself; glass: seen in the window, from the camera mirrored across it */
  use: 'direct' | 'glass';
  /** where the plate's camera stood, in degrees round from his face to his right (0: straight on): the card stands
   * in for him only where the shot's camera is within 40° of it */
  azimuth: number;
  note: string;
}

export const ACTORS: ActorPlate[] = [
  {
    id: 'william-direct', who: 'william', image: 'a-william-direct.webp', width: 1122, height: 1402,
    eyes: { right: [527, 307], left: [645, 302] }, use: 'direct', azimuth: -11,
    note: 'Astra, from R01: the C2 view, seated, reading. Shot 7 has C2 11° to his left and level, his head forward.',
  },
  {
    id: 'william-window', who: 'william', image: 'a-william-window.webp', width: 1122, height: 1402,
    eyes: { right: [545, 325], left: [655, 317] }, use: 'glass', azimuth: 40,
    note: 'Astra, from R01: from the window side, for C5’s view of him in the glass. Shot 13 has the mirrored C5 52° to the right of his face (28° of his body), level; his head there is turned 24° toward the Stranger, where this plate has him reading.',
  },
];
