/**
 * (Body registration, the shot-7 reference: main.ts, `bodyRef`.)
 *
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
  /**
   * The seated body, where it is marked (image pixels): the collar's base, each shoulder, the book's spine. A plate
   * with these is registered by its body, not its eyes: scaled and placed to put them where the shot-7 reference
   * puts them on him, so the man keeps his seat whatever his head does.
   */
  body?: { collar: [number, number]; shoulderR: [number, number]; shoulderL: [number, number]; spineTop: [number, number]; spineBottom: [number, number] };
  /** direct: seen by the camera itself; glass: seen in the window, from the camera mirrored across it */
  use: 'direct' | 'glass';
  /** where the plate's camera stood, in degrees round from his face to his right (0: straight on): the card stands
   * in for him only where the shot's camera is within 40° of it */
  azimuth: number;
  /** the performance beat it shows: reading (head down to the book), or turned (eyes lifted to the Stranger, the
   * head turned toward him); chosen by the blocking's head turn at the time */
  beat: 'reading' | 'turned' | 'any';
  /** seated (the default: in his seat), standing (on his feet: walking the aisle, leaving), or rising (between the
   * two: getting up, lowering himself in) */
  posture?: 'seated' | 'standing' | 'rising';
  /** the cameras it was made for: among the plates near enough, one made for the shot's camera is preferred */
  cams?: string[];
  /** the lenses it holds up on (where it is cropped short: at a wider lens its edge comes into frame) */
  lenses?: number[];
  /** a standing plate's ankles (their midpoint, image pixels): it's scaled by the height from the eyes to here, not by
   * the eyes' spacing, which on a turned face is a few pixels and a small error in it a large one in scale */
  feet?: [number, number];
  /** its relief (rd-<card>.png, devtools/relief/bake.py): the shape added to the placed card, where there is one */
  relief?: string;
  /** the shots it may stand in, where it holds only for some (a pose of that moment) */
  shots?: number[];
  /**
   * Made through the shot's own camera, so placed as made, not by eyes, body or feet (a man 5 m off has eyes a few
   * pixels apart): `head` his head's centre in the card's pixels, `offset` from where the blocking puts his head to
   * where the frame drew it (metres, world), `dist` how far that was from the lens, `f` the frame's focal length in
   * its pixels. Scaled by how big 10 cm at his head is now against then.
   */
  madeAt?: { head: [number, number]; offset: [number, number, number]; dist: number; f: number };
  /**
   * The face's controls (face.ts): references of the same card edited in place, each with its control map
   * (devtools/relief/controls.py): blink, heard, heardbrows, lens (eyes); mm, ah, oo, ee, sorry, ex, smile, closed
   * (mouth); turned (the upper body).
   */
  controls?: Record<string, { image: string; map: string }>;
  /** which control makes each mouth shape while he speaks */
  visemes?: { mm?: string; ah?: string; oo?: string; ee?: string };
  /** the control held when he isn't speaking (a card whose own mouth is open, held closed) */
  rest?: string;
  /** the card's own mouth is open: speaking lets go of `rest` on each syllable */
  openMouth?: boolean;
  /** seen from behind: the centre of the back of his head at ear height (image pixels), in place of the eyes */
  headBack?: [number, number];
  /** chosen only where a cut asks for it (a clip's `cards`), never by angle alone */
  forced?: boolean;
  note: string;
}

export const ACTORS: ActorPlate[] = [
  {
    id: 'william-direct', who: 'william', controls: {heard: { image: 'a-william-heard-m.webp', map: 'rd-ctl-william-direct-heard.png' }, heardbrows: { image: 'a-william-heard-m.webp', map: 'rd-ctl-william-direct-heardbrows.png' }, blink: { image: 'a-william-direct-blink.webp', map: 'rd-ctl-william-direct-blink.png' }, lens: { image: 'a-william-direct-lens.webp', map: 'rd-ctl-william-direct-lens.png' }, sorry: { image: 'a-william-direct-sorry.webp', map: 'rd-ctl-william-direct-sorry.png' }, ex: { image: 'a-william-direct-ex.webp', map: 'rd-ctl-william-direct-ex.png' }, smile: { image: 'a-william-direct-smile.webp', map: 'rd-ctl-william-direct-smile.png' } }, visemes: { ah: 'ex', oo: 'sorry', ee: 'sorry' }, relief: 'rd-william-direct.png', image: 'a-william-direct.webp', width: 1122, height: 1402,
    eyes: { right: [527, 307], left: [645, 302] }, use: 'direct', azimuth: -11, beat: 'reading',
    // (the same body as the turned C3 plate, which was edited from this one: book within 0.2 px, the rest within noise)
    body: { collar: [612, 558], shoulderR: [315, 575], shoulderL: [905, 565], spineTop: [540, 848], spineBottom: [553, 1052] },
    note: 'Astra, from R01: the C2 view, seated, reading. Shot 7 has C2 11° to his left and level, his head forward.',
  },
  {
    id: 'william-window', who: 'william', relief: 'rd-william-window.png', image: 'a-william-window.webp', width: 1122, height: 1402,
    eyes: { right: [545, 325], left: [655, 317] }, use: 'glass', azimuth: 40, beat: 'reading',
    note: 'Astra, from R01: from the window side, for C5’s view of him in the glass. Shot 13 has the mirrored C5 52° to the right of his face (28° of his body), level; his head there is turned 24° toward the Stranger, where this plate has him reading.',
  },
  {
    id: 'william-turn-c3', who: 'william', relief: 'rd-william-turn-c3.png', image: 'a-william-turn-c3.webp', width: 1122, height: 1402,
    eyes: { right: [626, 269], left: [710, 244] }, use: 'direct', azimuth: 23, beat: 'turned',
    body: { collar: [612, 558], shoulderR: [315, 575], shoulderL: [905, 565], spineTop: [540, 848], spineBottom: [553, 1052] },
    note: 'Astra: the turn beat for shot 9 (C3, 23° to the right of his face): eyes lifted to the Stranger, lips parted, the paperback open. Pupils measured by Astra.',
  },
  {
    id: 'william-turn-window', who: 'william', relief: 'rd-william-turn-window.png', image: 'a-william-turn-window.webp', width: 1122, height: 1402,
    eyes: { right: [560, 285], left: [623, 251] }, use: 'glass', azimuth: 52, beat: 'turned',
    note: 'Astra: the turn beat from the window side for shot 13 (C5 mirrored, 52° to the right of his face), more of his right cheek and ear; full brightness, unflipped (the renderer flips and dims it once). Pupils measured by Astra.',
  },
  {
    id: 'stranger-c2', who: 'stranger', controls: {blink: { image: 'a-stranger-c2-blink.webp', map: 'rd-ctl-stranger-c2-blink.png' }, mm: { image: 'a-stranger-c2-mm.webp', map: 'rd-ctl-stranger-c2-mm.png' }, ah: { image: 'a-stranger-c2-ah.webp', map: 'rd-ctl-stranger-c2-ah.png' }, oo: { image: 'a-stranger-c2-oo.webp', map: 'rd-ctl-stranger-c2-oo.png' }, ee: { image: 'a-stranger-c2-ee.webp', map: 'rd-ctl-stranger-c2-ee.png' } }, visemes: { mm: 'mm', ah: 'ah', oo: 'oo', ee: 'ee' }, relief: 'rd-stranger-c2.png', image: 'a-stranger-c2.webp', width: 1024, height: 1536,
    eyes: { right: [398, 232], left: [504, 212] }, use: 'direct', azimuth: 8, beat: 'any',
    note: 'Astra, from R02: the Stranger for the C2 two-shot, empty hands, lips slightly parted, his attention on William at screen left; for shot 7 (“So what you reading, eh?”) and opposite the turned William in 15. Alpha 253 at most as made, brought to 255.',
  },
  {
    id: 'stranger-c4', who: 'stranger', controls: {blink: { image: 'a-stranger-c4-blink.webp', map: 'rd-ctl-stranger-c4-blink.png' }, mm: { image: 'a-stranger-c4-mm.webp', map: 'rd-ctl-stranger-c4-mm.png' }, ah: { image: 'a-stranger-c4-ah.webp', map: 'rd-ctl-stranger-c4-ah.png' }, oo: { image: 'a-stranger-c4-oo.webp', map: 'rd-ctl-stranger-c4-oo.png' }, ee: { image: 'a-stranger-c4-ee.webp', map: 'rd-ctl-stranger-c4-ee.png' }, smile: { image: 'a-stranger-c4-smile.webp', map: 'rd-ctl-stranger-c4-smile.png' } }, visemes: { mm: 'mm', ah: 'ah', oo: 'oo', ee: 'ee' }, relief: 'rd-stranger-c4.png', image: 'a-stranger-c4.webp', width: 1672, height: 941,
    eyes: { right: [681, 355], left: [857, 365] }, use: 'direct', azimuth: 10, beat: 'any', cams: ['C4'], lenses: [50],
    note: 'Sol: the Stranger close, head and shoulders, for C4 on 50 mm (shots 20, 23 and 25; cropped at the chest, so at 35 mm its edge is in frame and stranger-c2 stands in), his head turned a little toward William, watching. Pupils marked by hand; the matte pulled in a pixel and its fringe recoloured (a red and yellow halo at the hair).',
  },
  {
    id: 'stranger-standing', who: 'stranger', relief: 'rd-stranger-standing.png', image: 'a-stranger-standing.webp', width: 1672, height: 941,
    eyes: { right: [790, 83], left: [830, 78] }, feet: [812, 882], use: 'direct', azimuth: 0, beat: 'any', posture: 'standing',
    note: 'Sol: the Stranger on his feet, full length, facing the lens, overcoat buttoned: rising out of his seat in 5 (C7) and walking up the aisle in 6 (C1). Pupils marked by hand (a 40 px eye span: placement is good to a few percent).',
  },
  {
    id: 'william-leaving', who: 'william', controls: {turned: { image: 'a-william-leaving-turned.webp', map: 'rd-ctl-william-leaving-turned.png' } }, relief: 'rd-william-leaving.png', image: 'a-william-leaving.webp', width: 1672, height: 941,
    eyes: { right: [881, 100], left: [903, 99] }, feet: [770, 882], use: 'direct', azimuth: 65, beat: 'any', posture: 'standing',
    note: 'Sol: William standing to leave, walking to frame right, his bag on his shoulder, the book put away: for 22 (C8) and behind in 23. Three-quarter, so the far eye is half behind the nose and its mark an estimate; the eye span is only 22 px, and the scale with it.',
  },
  {
    id: 'william-heard', who: 'william', relief: 'rd-william-direct.png', image: 'a-william-heard.webp', width: 1122, height: 1402,
    eyes: { right: [527, 307], left: [645, 302] }, use: 'direct', azimuth: -11, beat: 'any', forced: true,
    body: { collar: [612, 558], shoulderR: [315, 575], shoulderL: [905, 565], spineTop: [540, 848], spineBottom: [553, 1052] },
    note: 'Astra, round 3: "he heard", for the two-shot (C2) through "I’ve been watching you": his eyes have gone to the Stranger, his chin still over the book. Edited from william-direct (the body within noise of it), so it shares its body marks and registers exactly over it; only the eyes and brow move.',
  },
  {
    id: 'william-c1', who: 'william', relief: 'rd-william-c1.png', controls: { lookup: { image: 'a-william-c1-lookup.webp', map: 'rd-ctl-william-c1-lookup.png' } }, image: 'a-william-c1.webp', width: 148, height: 240,
    eyes: { right: [62, 66], left: [80, 66] }, use: 'direct', azimuth: 10, beat: 'any', cams: ['C1'], lenses: [35], shots: [2, 6, 21],
    madeAt: { head: [71, 60], offset: [0.019, -0.075, 0.267], dist: 5.11, f: 1555.56 },
    note: 'Astra, round 3 (r3-06-sit, devtools/relief/c1cards.py): William reading, from C1 itself, for the wides. His C2-level cards were made at eye level from 1.3 m. Cut at the seat back in front of him (the set draws that), so placed where Astra drew him: 27 cm nearer the window and 8 cm lower than the blocking’s head (see the audit).',
  },
  {
    id: 'stranger-c1', who: 'stranger', relief: 'rd-stranger-c1.png', image: 'a-stranger-c1.webp', width: 180, height: 250,
    eyes: { right: [72, 72], left: [90, 72] }, use: 'direct', azimuth: 10, beat: 'any', cams: ['C1'], lenses: [35], shots: [21],
    madeAt: { head: [80, 67], offset: [0.021, -0.08, 0.308], dist: 5.04, f: 1555.56 },
    note: 'Astra, round 3 (r3-06-sit): the Stranger seated beside William, looking down at his book, from C1: for 21. (Not 2, where he watches from across the carriage, nor 6, where he walks in.) Placed where Astra drew him: 31 cm nearer the window, 8 cm lower than the blocking.',
  },
  {
    id: 'stranger-window', who: 'stranger', image: 'a-stranger-window-a.webp', width: 1122, height: 1402,
    eyes: { right: [388, 251], left: [492, 230] }, use: 'glass', azimuth: 31, beat: 'any', relief: 'rd-stranger-window-a.png',
    controls: { closed: { image: 'a-stranger-window-b.webp', map: 'rd-ctl-stranger-window-closed.png' } }, visemes: { mm: 'closed' }, rest: 'closed', openMouth: true,
    note: 'Astra, round 4: the Stranger seated, from his window side, for 13 in the glass (31° from his face there; William’s window cards are at 52°). Two cards edited in place around the mouth only: a, “I doubt that you would”, lips parted; b, the public half-smile, closed. One card with a mouth control between them (devtools/relief/morph.py --mouth), driven by his line. Pupils Astra’s.',
  },
  {
    id: 'william-platform', who: 'william', image: 'a-william-platform.webp', width: 1024, height: 1536, relief: 'rd-william-platform.png',
    eyes: { right: [518, 162], left: [522, 162] }, headBack: [520, 162], feet: [516, 1434], use: 'direct', azimuth: -110, beat: 'any', posture: 'standing', cams: ['C6'], shots: [22, 23, 24, 25, 26],
    note: 'Astra, round 5: William on the platform from behind, bag on his right shoulder, his head turning to frame left (110° round from his face; 118° to 103° through 26). Placed by the back of his head and his ankles. His jacket reads a little browner than the navy of the other cards.',
  },
  {
    id: 'stranger-rising', who: 'stranger', image: 'a-stranger-rising.webp', width: 1024, height: 1536, relief: 'rd-stranger-rising.png',
    eyes: { right: [435, 276], left: [565, 266] }, use: 'direct', azimuth: 0, beat: 'any', posture: 'rising', cams: ['C7'], shots: [5, 6],
    note: 'Astra, round 5: the Stranger getting up in 5 (C7, straight to the lens, under a metre): weight forward, hands on his knees, his eyes on William past the lens. The rising posture, between seated and standing. Pupils Astra’s.',
  },
  {
    id: 'william-to-lens', who: 'william', image: 'a-william-to-lens.webp', width: 1024, height: 1536, relief: 'rd-william-to-lens.png',
    eyes: { right: [481, 142], left: [538, 139] }, feet: [495, 1365], use: 'direct', azimuth: 0, beat: 'any', posture: 'standing', cams: ['C8'], shots: [22, 23],
    note: 'Astra, round 6: William walking up the aisle straight toward the lens after squeezing past the Stranger (22, C8), bag on his right shoulder, his eyes on the way out. Pupils and ankles Astra’s.',
  },
];
