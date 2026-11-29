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
  /** the performance beat it shows: reading (head down to the book), or turned (eyes lifted to the Stranger, the
   * head turned toward him); chosen by the blocking's head turn at the time */
  beat: 'reading' | 'turned' | 'any';
  note: string;
}

export const ACTORS: ActorPlate[] = [
  {
    id: 'william-direct', who: 'william', image: 'a-william-direct.webp', width: 1122, height: 1402,
    eyes: { right: [527, 307], left: [645, 302] }, use: 'direct', azimuth: -11, beat: 'reading',
    note: 'Astra, from R01: the C2 view, seated, reading. Shot 7 has C2 11° to his left and level, his head forward.',
  },
  {
    id: 'william-window', who: 'william', image: 'a-william-window.webp', width: 1122, height: 1402,
    eyes: { right: [545, 325], left: [655, 317] }, use: 'glass', azimuth: 40, beat: 'reading',
    note: 'Astra, from R01: from the window side, for C5’s view of him in the glass. Shot 13 has the mirrored C5 52° to the right of his face (28° of his body), level; his head there is turned 24° toward the Stranger, where this plate has him reading.',
  },
  {
    id: 'william-turn-c3', who: 'william', image: 'a-william-turn-c3.webp', width: 1122, height: 1402,
    eyes: { right: [626, 269], left: [710, 244] }, use: 'direct', azimuth: 23, beat: 'turned',
    note: 'Astra: the turn beat for shot 9 (C3, 23° to the right of his face): eyes lifted to the Stranger, lips parted, the paperback open. Pupils measured by Astra.',
  },
  {
    id: 'william-turn-window', who: 'william', image: 'a-william-turn-window.webp', width: 1122, height: 1402,
    eyes: { right: [560, 285], left: [623, 251] }, use: 'glass', azimuth: 52, beat: 'turned',
    note: 'Astra: the turn beat from the window side for shot 13 (C5 mirrored, 52° to the right of his face), more of his right cheek and ear; full brightness, unflipped (the renderer flips and dims it once). Pupils measured by Astra.',
  },
  {
    id: 'stranger-c2', who: 'stranger', image: 'a-stranger-c2.webp', width: 1024, height: 1536,
    eyes: { right: [398, 232], left: [504, 212] }, use: 'direct', azimuth: 8, beat: 'any',
    note: 'Astra, from R02: the Stranger for the C2 two-shot, empty hands, lips slightly parted, his attention on William at screen left; for shot 7 (“So what you reading, eh?”) and opposite the turned William in 15. Alpha 253 at most as made, brought to 255.',
  },
];
