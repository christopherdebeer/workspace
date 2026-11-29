/**
 * A Dialogue's views: the pictures its README is written around (`node cells/lab/views.mjs dialogue`), each
 * `static/dialogue/v-<name>.jpg`. Every one is the film paused at a point in a shot (`__dialogue.at(n, u)`); the
 * pairs are the same moment with the sheet as written (`rev=0`) and as the blockout revises it.
 */
export const ready = '__dialogue';
const WIDE = { width: 1000, height: 520 }, PHONE = { width: 390, height: 844 }, PROJ = { width: 1000, height: 563 };
const at = (n, u) => async (v) => { await v.eval(([n, u]) => window.__dialogue.at(n, u), [n, u]); await v.wait(300); };

export const views = [
  { name: 'sits', group: 'The film', title: 'The Stranger sits down (shot 6, C1)', caption: 'the wide from the front of the carriage: William in the window seat of the third bay, the Stranger coming up the aisle from one bay back', query: 'paused&pass=beauty', size: WIDE, settle: 800, run: at(6, 0.72) },
  { name: 'two-shot', group: 'The film', title: 'The two-shot (shot 7, C2, 35mm)', caption: 'from the seat facing them: side by side, the black window at William’s shoulder, not behind them', query: 'paused&cc=0&pass=beauty', size: WIDE, settle: 800, run: at(7, 0.5) },
  { name: 'glass', group: 'The film', title: 'Both of them in the glass (shot 13, C5)', caption: 'the carriage reflected through the window panes at its own brightness: both men are there, which the shot depends on', query: 'paused&cc=0&pass=beauty', size: WIDE, settle: 800, run: at(13, 0.4) },
  { name: 'ledger', group: 'The film', title: 'The ledger line, pushed in (shot 18, C4)', caption: 'the only camera move in the carriage, from a medium close-up on 35mm to a close-up', query: 'paused&cc=0&pass=beauty', size: WIDE, settle: 800, run: at(18, 0.97) },

  { name: 'cu-written', group: 'What the blockout found', title: 'A close-up as written (shot 9, C3, 85mm)', caption: '1.4 m from William, 85mm frames 0.25 m: his face edge to edge, an extreme close-up', query: 'paused&cc=0&rev=0&pass=beauty', size: WIDE, settle: 800, run: at(9, 0.5) },
  { name: 'cu-revised', group: 'What the blockout found', title: 'Revised (50mm)', caption: 'the same position on 50mm frames 0.42 m: the close-up the sheet asks for', query: 'paused&cc=0&pass=beauty', size: WIDE, settle: 800, run: at(9, 0.5) },
  { name: 'exit-written', group: 'What the blockout found', title: 'William leaving, as written (shot 22, C2)', caption: 'halfway through, he is a metre from the lens at the edge of the frame', query: 'paused&cc=0&rev=0&pass=beauty', size: WIDE, settle: 800, run: at(22, 0.45) },
  { name: 'exit-revised', group: 'What the blockout found', title: 'Revised (C8)', caption: 'from over the aisle seat a bay forward: both men in a medium shot, William coming up the aisle to pass camera left', query: 'paused&cc=0&pass=beauty', size: WIDE, settle: 800, run: at(22, 0.45) },
  { name: 'platform-written', group: 'What the blockout found', title: 'The platform, as written (shot 26, C6)', caption: 'looking straight out from the Stranger’s seat: William has already slid out of the side of the frame', query: 'paused&cc=0&rev=0&pass=beauty', size: WIDE, settle: 800, run: at(26, 0.8) },
  { name: 'platform-revised', group: 'What the blockout found', title: 'Revised (C6 in the front bay)', caption: 'from ahead of him, nearly along the train: he stays on the same line of sight and gets smaller as it pulls away', query: 'paused&cc=0&pass=beauty', size: WIDE, settle: 800, run: at(26, 0.8) },

  { name: 'proj-source', group: 'Projection', title: 'A generated photograph, projected back (from its own camera)', caption: 'test A, put back onto the boxes through the camera it was generated from: it lands where it came from', query: 'plate&paused&empty&t=30&project=bay-end-a&geo=1', size: PROJ, settle: 1500 },
  { name: 'proj-right', group: 'Projection', title: '40 cm to the right', caption: 'where the photographed table edge sits a little off the box’s, slivers of table land on the cushion behind it; beside them, cushion the table hid from the photograph (striped)', query: 'plate&paused&empty&t=30&project=bay-end-a&geo=1&move=0.4,0,0', size: PROJ, settle: 1500 },
  { name: 'proj-around', group: 'Projection', title: 'Swung 35° round the table', caption: 'the seat fronts and under the table were never in the photograph; the near seat back’s rounded top smears down its square side', query: 'plate&paused&empty&t=30&project=bay-end-a&geo=1&around=35', size: PROJ, settle: 1500 },
  { name: 'proj-coverage', group: 'Projection', title: 'What it covers, from there', caption: 'white: surfaces the photograph saw; grey: surfaces it didn’t (60% covered at 35°)', query: 'plate&paused&empty&t=30&project=bay-end-a&geo=1&around=35&coverage', size: PROJ, settle: 1500 },

  { name: 'plan', group: 'Plan, orbit and sheet', title: 'The plan', caption: 'the carriage from above, every camera’s view as a wedge, the active one orange; William blue, the Stranger red', query: 'paused&view=plan&pass=beauty', size: WIDE, settle: 800, run: at(6, 0.6) },
  { name: 'orbit', group: 'Plan, orbit and sheet', title: 'Orbit', caption: 'round the carriage with every camera’s frustum: C2–C5 all on the seat facing the men, effectively one position', query: 'paused&view=orbit&pass=beauty', size: WIDE, settle: 800, run: at(22, 0.3) },
  { name: 'sheet', group: 'Plan, orbit and sheet', title: 'This shot’s row, on a phone', caption: 'every column of shot 22, its generation step, and what the blockout revises in it', query: 'paused&sheet=shot&pass=beauty', size: PHONE, settle: 800, run: at(22, 0.3) },
  { name: 'revisions', group: 'Plan, orbit and sheet', title: 'The revisions', caption: 'what the blockout changes in the sheet and what it measured; Revised, at the top, plays the sheet as written', query: 'paused&sheet=rev&pass=beauty', size: PHONE, settle: 800, run: at(7, 0.3) },
];
