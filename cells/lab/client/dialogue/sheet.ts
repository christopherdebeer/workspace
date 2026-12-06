/**
 * The production sheet, verbatim: every column of the Shot list, and the Generation, Bible and
 * References tabs, as they stood when this was made (sheet revision 15), plus the 2009 script.
 * The film plays from this: shots.ts reads its shots, lengths, cameras and dialogue from here.
 */
export interface ShotRow {
  n: number; setup: string; pass: number | null; from: string; see: string; says: string;
  camera: string; notes: string; secs: number; done: boolean;
}
export interface GenRow { step: string; pass: number; item: string; buildsOn: string; notes: string; done: boolean }
export interface BibleRow { element: string; type: string; description: string; continuity: string; avoid: string }
export interface RefRow { film: string; use: string; year: string; shares: string; where: string }

export const SHOT_LIST: ShotRow[] = [
  { n: 1, setup: "Reflection", pass: 5, from: "13", see: "Black window glass. Passing lights sweep across it; the carriage reflected faintly.", says: "Train rumble, steady rhythm.", camera: "CU, static · C5", notes: "Establishes motion: white light sweeps across the glass, plus sound.", secs: 5, done: false },
  { n: 2, setup: "Wide", pass: 2, from: "R01, R02, R03", see: "Near-empty carriage. William reading. Across the aisle, a few seats back, the Stranger watches him.", says: "Rumble continues.", camera: "Wide, static · C1", notes: "We see him watching before he speaks, so \"I've been watching you\" lands as a threat. Any other passengers never look at either of them.", secs: 6, done: false },
  { n: 3, setup: "Insert", pass: 3, from: "R04, 4", see: "William's book. His thumb rests on the first page. It doesn't move.", says: "", camera: "ECU, static", notes: "Page 1 or a chapter heading, so \"I've just started\" is literally true.", secs: 3, done: false },
  { n: 4, setup: "William single", pass: 2, from: "R01, 2", see: "William staring through the page, eyes not moving.", says: "", camera: "CU, static · C3", notes: "Distracted, not reading.", secs: 3, done: false },
  { n: 5, setup: "Stranger single", pass: 5, from: "2, 24", see: "The Stranger closes a small leather notebook, pockets it, stands.", says: "", camera: "MCU, static · C7", notes: "Plant the notebook here so the ending pays off.", secs: 4, done: false },
  { n: 6, setup: "Wide", pass: 4, from: "2, 15", see: "The Stranger sits next to William, brushing him. William looks up, shifts, goes back to his book.", says: "STRANGER: Oh... excuse me.\nWILLIAM: Hmm? It's fine.", camera: "Wide, static · C1", notes: "Keep the brush small and accidental.", secs: 6, done: false },
  { n: 7, setup: "Two-shot", pass: 5, from: "15", see: "Side by side, facing forward, black window behind.", says: "STRANGER: So what you reading, eh?\nWILLIAM: Sorry?\nSTRANGER: I said, what are you reading? ... Looks interesting.\nWILLIAM: Ah, it's nothing... I've just started.\n(beat)", camera: "Two-shot, static · C2", notes: "Main coverage. 14 seconds: split into two clips at a line break.", secs: 14, done: false },
  { n: 8, setup: "Stranger single", pass: 2, from: "R02, 15", see: "The Stranger, still facing forward.", says: "STRANGER: So... I've been watching you.", camera: "MCU, static · C4", notes: "Flat, friendly delivery. The opening wide already did the menace.", secs: 3, done: false },
  { n: 9, setup: "William single", pass: 5, from: "4", see: "William turns to him.", says: "WILLIAM: Excuse me!?", camera: "CU, static · C3", notes: "", secs: 2, done: false },
  { n: 10, setup: "Stranger single", pass: 5, from: "8", see: "The Stranger, easy, unbothered.", says: "STRANGER: Oh, well, I've been sitting across from you for a while now... I couldn't help but notice you haven't been getting very far with that book of yours.", camera: "MCU, static · C4", notes: "", secs: 8, done: false },
  { n: 11, setup: "William single", pass: 5, from: "4", see: "William, defensive.", says: "WILLIAM: Um, well, I've been a bit distracted.", camera: "CU, static · C3", notes: "", secs: 3, done: false },
  { n: 12, setup: "Stranger single", pass: 5, from: "8", see: "A small smile.", says: "STRANGER: I can imagine.", camera: "MCU, static · C4", notes: "He knows exactly what's distracting him.", secs: 2, done: false },
  { n: 13, setup: "Reflection", pass: 3, from: "15", see: "Both men reflected in the black window, lights sweeping across their faces.", says: "WILLIAM: Sorry!? ... Do I know you?\nSTRANGER: I doubt that you would.\nWILLIAM: Um... OK?", camera: "Two-shot in the window glass, static · C5", notes: "The uncanny beat. Generate from shot 15's frame so faces match, and check both reflections are there: a missing one reads as \"dead all along\".", secs: 7, done: false },
  { n: 14, setup: "Insert", pass: 5, from: "3", see: "William's finger goes back to the top of the first page, and he starts again.", says: "(beat)", camera: "ECU, static", notes: "Back to the start. He'll never get past page one.", secs: 3, done: false },
  { n: 15, setup: "Two-shot", pass: 2, from: "R01, R02, R03", see: "Side by side again.", says: "STRANGER: So... what's on your mind, eh?\nWILLIAM: ... Sorry!?\nSTRANGER: I said, what's got you so distracted?\nWILLIAM: Urgh... Work, I guess. Everything really... But that's life, I suppose.", camera: "Two-shot, static · C2", notes: "12 seconds: split into two clips at a line break.", secs: 12, done: false },
  { n: 16, setup: "Stranger single", pass: 5, from: "8", see: "The Stranger laughs softly.", says: "STRANGER: Haha, yeah... Life, it'll kill ya.\n...\nIt's better when it's all over.", camera: "MCU, static · C4", notes: "", secs: 7, done: false },
  { n: 17, setup: "William single", pass: 5, from: "4", see: "William, unconvinced.", says: "WILLIAM: I doubt it.", camera: "CU, static · C3", notes: "", secs: 2, done: false },
  { n: 18, setup: "Stranger single", pass: 4, from: "8", see: "The Stranger, gently certain.", says: "STRANGER: Sure it is... Nothing to worry about... All the choices you've made, they're all done and dusted. In the end, the ledger either balances or it doesn't.", camera: "MCU to CU, slow push-in · C4", notes: "The only camera move inside the carriage. Save it for the ledger line.", secs: 10, done: false },
  { n: 19, setup: "William single", pass: 5, from: "4", see: "William, half amused.", says: "WILLIAM: I suppose. You some kind of philosopher?", camera: "CU, static · C3", notes: "", secs: 3, done: false },
  { n: 20, setup: "Stranger single", pass: 4, from: "8", see: "The Stranger smiles. Hold after the line.", says: "STRANGER: Haha, no... More like an accountant.\n(beat)", camera: "CU, static · C4", notes: "Laugh first, chill second. Don't cut away too soon.", secs: 5, done: false },
  { n: 21, setup: "Wide", pass: 5, from: "2", see: "Platform lights start sliding past the window; the sweeps slow.", says: "TRAIN ANNOUNCEMENT: Next stop, Edinburgh Waverley.", camera: "Wide, static · C1", notes: "Sound does the work: the rumble drops in pitch as the train slows.", secs: 5, done: false },
  { n: 22, setup: "William single", pass: 4, from: "15, 2", see: "William puts his book in his rucksack, stands and gets past the Stranger, who turns his knees aside.", says: "WILLIAM: Um... This is where my trip ends. Good evening.", camera: "Medium, static · C2", notes: "Say it plainly. Don't lean on the double meaning.", secs: 6, done: false },
  { n: 23, setup: "Stranger single", pass: 5, from: "8", see: "The Stranger watches him go without turning his head.", says: "Doors open, platform noise.", camera: "CU, static · C4", notes: "He stays on the train. If he follows William off, it reads as \"collected later\".", secs: 3, done: false },
  { n: 24, setup: "Insert", pass: 3, from: "R04, 8", see: "The notebook opens. He writes a time and a place: \"Waverley 22:47\".", says: "Pen on paper.", camera: "ECU, static", notes: "Let us read it. A time and a place fits all three endings: when he died, when he's due, or when he slipped away. A name reads as a kill, a tick as a closed account. Cut in after the pen lifts and add the words in post: models garble hands and handwriting.", secs: 4, done: false },
  { n: 25, setup: "Stranger single", pass: 4, from: "8", see: "He shakes his head and sighs.", says: "", camera: "CU, static · C4", notes: "Generate three variants, each prompted with a different private reason: \"he got away\", \"I'll see him soon\", \"he never even knew\". Choose in the edit.", secs: 3, done: false },
  { n: 26, setup: "Platform", pass: 3, from: "R01, 13", see: "William stands still on the platform as the train leaves. He doesn't look back.", says: "Rumble builds again.", camera: "Medium, through the window as the train pulls away · C6", notes: "Don't follow him into the street (reads as escaped) or let him vanish (reads as dead). Camera on the departing train, pulling away from him.", secs: 6, done: false },
  { n: 27, setup: "Post", pass: null, from: "Post only", see: "Black.", says: "Train rhythm continues under the title.", camera: "", notes: "", secs: 4, done: false },
];

export const GENERATION = {
  motto: "Establish the ordinary with extraordinary precision; don't design the supernatural.",
  rows: [
    { step: "R01", pass: 1, item: "William: casting and wardrobe", buildsOn: "Bible: William, William's clothes", notes: "Front, three-quarter, profile, seated and full-length, with the rucksack. Ordinary, not conspicuously troubled.", done: false },
    { step: "R02", pass: 1, item: "The Stranger: casting and wardrobe", buildsOn: "Bible: The Stranger, The Stranger's clothes", notes: "The same coverage. Warm, intelligent and familiar, with nothing inherently sinister. Take extra care over this casting.", done: false },
    { step: "R03", pass: 1, item: "Empty carriage", buildsOn: "Bible: The carriage, Seating, Windows, Doors, Lighting", notes: "An unoccupied master that fixes the bays, upholstery, windows, lighting, aisle width, proportions and door position.", done: false },
    { step: "R04", pass: 1, item: "Objects", buildsOn: "Bible: William's book, The notebook, William's clothes (rucksack)", notes: "Paperback, notebook, fountain pen and rucksack: size, materials, wear and page layouts.", done: false },
    { step: "R05", pass: 1, item: "Voices", buildsOn: "Bible: both voices, Announcement", notes: "Generate every line in both voices, plus the announcement. This sets the timing of every clip.", done: false },
    { step: "Plan", pass: 1, item: "Overhead carriage plan", buildsOn: "R03", notes: "Drafted: [carriage plan](https://claude.ai/artifact/KEay1dab2xSyTTi2mD92Xc). Seats, doors, light direction and cameras C1 to C7. Check it against R03 once the carriage is approved.", done: false },
    { step: "Shot 2", pass: 2, item: "Opening wide", buildsOn: "R01, R02, R03, Plan", notes: "The spatial master: the whole layout, both men, the other passengers and their scale. This becomes the canonical carriage.", done: false },
    { step: "Shot 15", pass: 2, item: "Two-shot composition studies", buildsOn: "R01, R02, R03, Plan", notes: "Probably the key frame of the film. Try frontal from the facing seats, angled from across the aisle, seen through the seats, and with the window dominating the frame. Lock one.", done: false },
    { step: "Shot 4", pass: 2, item: "William close-up", buildsOn: "R01, Shot 2", notes: "William in the real lighting: his posture, where the book sits and his emotional baseline.", done: false },
    { step: "Shot 8", pass: 2, item: "Stranger medium close-up", buildsOn: "R02, Shot 15", notes: "His main angle. An unsettling line from an entirely benign presence.", done: false },
    { step: "Shot 3", pass: 3, item: "Paperback insert", buildsOn: "R04, Shot 4", notes: "The book, the page, his hands and how the book sits against his body.", done: false },
    { step: "Shot 13", pass: 3, item: "Window reflection", buildsOn: "Shot 15", notes: "The glass, overlapping reflections and passing white light. Both men's reflections must be equally there.", done: false },
    { step: "Shot 24", pass: 3, item: "Ledger insert", buildsOn: "R04, Shot 8", notes: "The notebook's inside and the composition. Leave the entry for post.", done: false },
    { step: "Shot 26", pass: 3, item: "Waverley platform", buildsOn: "R01, Shot 13", notes: "Through the train window as it pulls away. Try William at several sizes in the frame and pick the one viewers can't agree on. Also try the Stranger's faint reflection in the glass.", done: false },
    { step: "Shot 6", pass: 4, item: "Accidental contact", buildsOn: "Shots 2, 15", notes: "Keep the brush small and accidental.", done: false },
    { step: "Shot 18", pass: 4, item: "The ledger line: push-in start and end frames", buildsOn: "Shot 8", notes: "Generate the first and last frames of the push-in, so the video model moves between them.", done: false },
    { step: "Shot 20", pass: 4, item: "The accountant", buildsOn: "Shot 8", notes: "The same framing with genuine amusement, professional courtesy and almost imperceptible melancholy. He mustn't turn into a different character at the reveal.", done: false },
    { step: "Shot 22", pass: 4, item: "William's departure", buildsOn: "Shots 15, 2", notes: "He puts the book in his rucksack and gets past the Stranger, who turns his knees aside, then leaves the C2 frame on the aisle side, heading for the doors.", done: false },
    { step: "Shot 25", pass: 4, item: "Three versions of the sigh", buildsOn: "Shot 8", notes: "One source image and framing. Only the micro-expression changes: \"he got away\", \"I'll see him soon\", \"he never even knew\".", done: false },
    { step: "Rest", pass: 5, item: "Remaining stills", buildsOn: "The From column on the Shot list", notes: "Edit an approved image rather than generating fresh. Often only the expression or posture changes.", done: false },
    { step: "Test", pass: 5, item: "Storyboard test", buildsOn: "All stills, R05", notes: "Cut the stills to the voice track and show a few people. Ask only \"What happened to William?\" Aim for a rough three-way split before spending anything on video.", done: false },
    { step: "Video", pass: 6, item: "Video clips", buildsOn: "Approved stills", notes: "Image to video, shot by shot, following the Bible's camera movement, clip length and lip sync rules.", done: false },
  ] as GenRow[],
};

export const BIBLE = {
  lead: "Paste each element's description into every prompt it appears in. Work through the Generation tab in order: the references (R01 to R05) come before any shot.",
  rows: [
    { element: "Look", type: "Look", description: "Cinematic film still, 2.39:1 widescreen, shot on 35mm film, fine grain, shallow depth of field, night. Cool fluorescent light inside a train carriage against pitch-black windows. Muted palette of grey-teal, off-white and deep navy.", continuity: "Open every image and video prompt with this, word for word.", avoid: "Glow, haze, lens flares, bloom, logos, any text that isn't specified." },
    { element: "Palette", type: "Look", description: "Seats in faded grey-teal moquette, off-white ceiling panels, cool white fluorescent light with a faint green cast, black glass, natural skin tones. The only saturated colour is the oxblood leather of the Stranger's notebook.", continuity: "The notebook stays the one warm accent. Passing lights outside are white.", avoid: "Warm or golden interior light, teal-and-orange grading, other red or orange objects." },
    { element: "William", type: "Character", description: "William: a man of about 40, slim, average height. Short dark-brown hair, slightly untidy, thinning at the temples. Clean-shaven with a day's stubble. Pale skin, tired eyes with faint shadows underneath. An ordinary face, easy to miss.", continuity: "Make a reference sheet first (front, three-quarter, profile, neutral light) and generate every shot from it.", avoid: "Injuries, unusual pallor, wet hair, glow, translucency, a missing reflection or shadow." },
    { element: "The Stranger", type: "Character", description: "The Stranger: a man who looks about 60. Neat silver-grey hair, combed back. Clean-shaven, a lined, kind face with laughter lines, pale grey eyes. Upright and still, hands at rest. He looks like a well-liked family accountant.", continuity: "Make a reference sheet first and generate every shot from it. Warm and mildly amused unless the shot says otherwise.", avoid: "Gaunt or skeletal features, dark eye makeup, menacing expressions, grey skin." },
    { element: "William's clothes", type: "Wardrobe", description: "Navy waterproof commuter jacket, unzipped, over a grey crew-neck jumper and a pale blue collared shirt. Dark trousers, black lace-up shoes. A dark grey rucksack.", continuity: "Jacket on throughout. Rucksack on the floor between his feet until he picks it up in shot 22.", avoid: "Damp, torn or stained clothes, a hospital wristband, lanyards or badges with text, a visible watch face." },
    { element: "The Stranger's clothes", type: "Wardrobe", description: "Charcoal wool overcoat, well cut but slightly old-fashioned, over a cream shirt and a dark green knitted tie. Polished brown brogues.", continuity: "Coat on throughout. The notebook lives in the coat's inside left pocket.", avoid: "Black suit, hood, hat, cane, gloves, anything that pins him to one decade." },
    { element: "William's book", type: "Prop", description: "A worn paperback with a plain faded-mustard cover and no readable title. Open at the first page of chapter one: a large chapter number and a few soft, unreadable lines of text.", continuity: "Open at the first page in every shot. In shot 22 he closes it and puts it in his rucksack.", avoid: "A real or readable title, author or text. Leaving it on the seat, which reads as \"dead all along\"." },
    { element: "The notebook", type: "Prop", description: "A pocket notebook about the size of a passport, in worn oxblood leather, opening like a book. Ruled ledger pages with two thin red columns on the right. Earlier entries in neat fountain-pen handwriting, out of focus. A slim black fountain pen.", continuity: "Closed in shot 5, open in shot 24. Add the words \"Waverley 22:47\" in post.", avoid: "Readable names on any page, garbled AI lettering." },
    { element: "The carriage", type: "Set", description: "A modern, unbranded commuter train carriage, slightly worn. Four-seat bays either side of the aisle, each two pairs of high-backed seats facing each other, with grab handles on the seat backs. Grey plastic window surrounds, off-white ceiling panels with long fluorescent strips, and a vestibule with sliding doors at the far end. Nearly empty.", continuity: "Generate one master wide of the carriage first and build every interior shot from it.", avoid: "Operator logos, adverts, screens or route maps with text, a crowded carriage." },
    { element: "Seating and screen direction", type: "Set", description: "William sits in a forward-facing window seat, with the window on his right. The Stranger starts across the aisle, one bay back, facing forward, so he can watch William without being noticed. Then he takes the aisle seat beside William, even though the seats opposite William are empty.", continuity: "In the frontal two-shot, filmed from the empty facing seats, William is frame left and the Stranger frame right. To leave in shot 22, William has to get past him: the Stranger turns his knees aside.", avoid: "Swapping sides between shots. Side-on two-shots from the aisle, where the Stranger would hide William." },
    { element: "Other passengers", type: "Set", description: "Two or three other passengers far down the carriage, backs to camera or heads bowed, in dull coats.", continuity: "They never look at, react to or interact with William or the Stranger.", avoid: "Anyone glancing at or through William." },
    { element: "Windows", type: "Set", description: "Pure black glass with faint reflections of the lit carriage. Now and then a streak of white light passes outside.", continuity: "Outside lights always move from the front of the train to the back: left to right in shots facing William's window, away from camera in the frontal two-shot. From shot 21, cold station light washes through, slower and broader.", avoid: "Landscape, city lights, rain." },
    { element: "Waverley platform", type: "Set", description: "A Victorian station at night under a high glass-and-iron roof. A long, nearly empty stone platform in cold white light, with a bench and an iron pillar.", continuity: "Shot 26 only, seen through the train window as it pulls away. The platform is on William's side.", avoid: "Crowds, staff, readable signs, anyone waiting for William." },
    { element: "Lighting", type: "Lighting", description: "Overhead cool white fluorescent light, soft and even with a faint green cast. Faces lit from above with soft shadows under the brows. Brief flares of white light across faces from the window side as lights pass.", continuity: "Identical in every interior shot.", avoid: "Rim light, coloured light, any light that singles William out." },
    { element: "Lenses and framing", type: "Camera", description: "Eye-level camera. Wides on a 35mm lens, mediums on 50mm, close-ups on 85mm. Shallow depth of field.", continuity: "Match the lens to each shot's size in the Shot list.", avoid: "Low or high angles, Dutch tilts, fisheye." },
    { element: "Camera movement", type: "Camera", description: "Static camera, no camera movement.", continuity: "In every video prompt except shot 18 (\"very slow dolly in\") and shot 26 (the camera pulls away with the departing train).", avoid: "Handheld shake, drifting, orbiting, zooms." },
    { element: "William's voice", type: "Sound", description: "Quiet, a bit clipped and tired, with an Edinburgh accent.", continuity: "Same voice for every line.", avoid: "" },
    { element: "The Stranger's voice", type: "Sound", description: "Soft, unhurried and warm: an older Scottish voice with a smile in it.", continuity: "Same voice for every line.", avoid: "A deep, booming or echoing \"Death\" voice, reverb." },
    { element: "Train sound", type: "Sound", description: "Steady clatter of wheels over rail joints, a low electric hum, the odd rattle. Slows and drops in pitch from shot 21. Doors open with a hiss and a beep in shot 23.", continuity: "Continuous under every interior shot, carrying on into the black at the end.", avoid: "Dropouts or silence, which would make the carriage feel unreal." },
    { element: "Announcement", type: "Sound", description: "A calm, flat recorded female announcer, slightly tinny through a ceiling speaker: \"Next stop, Edinburgh Waverley.\"", continuity: "Shot 21.", avoid: "Wording like \"This train terminates here\", which hints at an ending." },
    { element: "Dialogue and lip sync", type: "Method", description: "Lip sync is the riskiest part. Favour framings where the speaker's mouth is small, in profile, turned away or off-screen, and let reactions carry lines.", continuity: "Generate the voices first, then lip-sync only the shots that need it.", avoid: "Close-ups on long lines, unless lip sync holds up." },
    { element: "Clip length", type: "Method", description: "Most video models make short clips, so split any shot longer than about 10 seconds.", continuity: "Shots 7 and 15: split into two clips at a line break.", avoid: "" },
    { element: "Hands and text", type: "Method", description: "Image and video models struggle with hands and handwriting.", continuity: "Shots 3, 14 and 24: keep hand movement simple. In 24, cut in after the pen lifts and add the words in post.", avoid: "Close-ups of fingers mid-action, AI lettering." },
    { element: "Reflections", type: "Method", description: "Reflections drift and go missing between frames.", continuity: "Shot 13: generate from shot 15's frame so faces match, and check both reflections are there.", avoid: "A missing or mismatched reflection: it reads as \"dead all along\"." },
    { element: "Doors", type: "Set", description: "A vestibule at the far end of the carriage, ahead of William, with sliding doors on both sides.", continuity: "In shot 22 William leaves the C2 frame on the aisle side, heading for the doors. They open on the platform side, which is William's side.", avoid: "Doors beside his seat. William walking away down the aisle towards the lit vestibule: it reads as walking into the light." },
    { element: "Carriage plan", type: "Method", description: "[Carriage plan](https://claude.ai/artifact/KEay1dab2xSyTTi2mD92Xc): an overhead plan of the seats, doors, light direction and camera positions.", continuity: "Give camera positions by their number on the plan (C1 to C7), not in words.", avoid: "" },
  ] as BibleRow[],
};

export const REFERENCES: RefRow[] = [
  { film: "Strangers on a Train (Hitchcock)", use: "Steer clear", year: "1951", shares: "A stranger sits by a man on a train, they touch by accident, and a conversation with a dark proposal follows.", where: "The opening: their shoes bump as they sit down opposite each other. Your brush on sitting down is the same beat. Either own it as a nod (shoes in frame) or change how the Stranger gets in." },
  { film: "The Seventh Seal (Bergman)", use: "Lean in", year: "1957", shares: "Death as a calm, dryly witty talker. A man confides in Death without knowing who he is.", where: "The confession scene, where Block opens up to a hooded figure who turns out to be Death. That's your \"Do I know you?\" dynamic." },
  { film: "Nothing in the Dark (The Twilight Zone)", use: "Lean in", year: "1962", shares: "A gentle, likeable Death. A two-hander where one of them doesn't know who they're talking to.", where: "Robert Redford's Death. Use it as the casting brief for the Stranger: warm, ordinary, easy to trust." },
  { film: "A Matter of Life and Death (Powell & Pressburger)", use: "Balance check", year: "1946", shares: "The paperwork of the afterlife. The guide sent to collect a man misses him, and he lives on borrowed time.", where: "Conductor 71's first visit. This is the \"he got away\" ending winning outright. Use it to spot shots that tip that way." },
  { film: "The Hitch-Hiker (The Twilight Zone)", use: "Balance check", year: "1960", shares: "A traveller keeps meeting the same stranger on her journey, and the ending reveals she was already dead.", where: "The final reveal. This is the \"dead all along\" ending winning outright. Watch for anything that confirms it, like a passenger looking straight through William." },
  { film: "Collateral (Michael Mann)", use: "Lean in", year: "2004", shares: "Night, two men in one vehicle, a killer musing about life, and a man dying on a train with nobody noticing.", where: "Vincent's story about a man who died on the subway, and how the final train scene pays it off. A good model for night lighting and windows." },
  { film: "Wings of Desire (Wenders)", use: "Lean in", year: "1987", shares: "Unseen beings riding among ordinary commuters, listening in on their inner lives.", where: "The train scenes, where angels sit among passengers and follow their thoughts. A good model for the mood: tender rather than menacing." },
  { film: "Death Note", use: "Steer clear", year: "2006 (film)", shares: "A notebook in which writing someone's name kills them.", where: "Anyone who knows it will read the Stranger writing a name as a kill. The note is a time and a place instead (shot 24)." },
  { film: "Final Destination", use: "Balance check", year: "2000", shares: "Death's list: people who cheat their death are hunted down in order.", where: "This is the \"collected later\" ending winning outright. Avoid anything that hints the Stranger will follow William, like him getting off too." },
  { film: "The Commute / På tåget (Martin Vilcans)", use: "Watch first", year: "Short", shares: "An 8-minute short: a man and a stranger on a commuter train talk about life and death.", where: "The closest existing short to your premise. Watch it so yours goes somewhere different." },
  { film: "Quidam", use: "Watch first", year: "Short", shares: "A French short: a man misses a train, a mysterious stranger warns him he's about to die, and he skips the next one.", where: "Plays the \"he got away\" ending straight. A check on what yours mustn't settle into." },
  { film: "The Double (Richard Ayoade)", use: "Lean in", year: "2013", shares: "Train-carriage scenes with a real but slightly heightened, uneasy look.", where: "Its train interiors are a good look reference for the carriage." },
];

/** the 2009 first draft, as written */
export const SCRIPT = `A dialogue; [first draft]
Christopher Rhyne Thomas DeBeer
INT. TRAIN - MOVING. NIGHT-TIME.
On the train, a stranger sits next to a seated passenger reading a book. As he sits he brushes against the seated man, who, disturbed, looks up.
STRANGER:
Oh.. excuse me.
WILLIAM:
Hmm? its fine.
(William shifts a little and returns to his book.)
STRANGER:
So what you reading ey?
WILLIAM:
Sorry?
STRANGER:
I said, what are you reading? ... Looks interesting.
WILLIAM:
Ah, its nothing... I've just started.
(beat)
STRANGER:
So... I've been watching you.
WILLIAM:
Excuse me!?
STRANGER:
Oh, well i've been sitting across from you for a while now...
I couldn't help but notice that you haven't been getting very far with that book of yours.
WILLIAM:
Um, well i've been a bit distracted.
STRANGER:
I can imagine.
WILLIAM:
Sorry!? ... Do i know you?
STRANGER:
I doubt that you would.
WILLIAM:
Um... Ok?
(William shakes his head, and tries to start his book again.)
(beat)
STRANGER:
So... What's on your mind ey?
WILLIAM:
... Sorry!?
STRANGER:
I said, what's got you so distracted?
WILLIAM:
Urg.... Work I guess.
Everything really... But thats life I suppose.
STRANGER:
Haha, yeah ... Life, it'll kill ya.
...
It's better when it's all over.
WILLIAM:
I doubt it.
STRANGER:
Sure it is,... Nothing to worry about.... All the choices you've made, they're all done and dusted;
In the end, the ledger either balances or it doesn't.
WILLIAM:
I suppose; You some kind of philosopher?
STRANGER:
Haha, no... More like an accountant.
(beat)
TRAIN ANNOUNCEMENT:
Next Stop Edinburgh Waverly Station.
WILLIAM:
Um... This is where my trip ends. Good evening.
Or
<Um... Good This evening. for is it me,> Or:
<Well, this is the end for me, Good evening.> Or
(William gathers his belongings and disembarks the train)
(Stranger makes a note in a small leather bound notebook, and shakes his head/sighs)
A dialogue;
first draft - Christopher de Beer - 06 June 2009`;
