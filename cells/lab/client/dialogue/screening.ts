/**
 * Screenings: a reproducible showing of the film. Everything that decides what's seen and heard, as one set of page
 * parameters, plus the assets' digest (static/dialogue/manifest.json, devtools/dialogue-manifest.py):
 * - the cut and its ending (`cut`, `end`);
 * - the cast (`william`, `stranger`; `voice=0` for none);
 * - the performance: a directed take (`take`), the heads' drift (`heads`, 0 for stillness), the handheld float
 *   (`ride=handheld`), the relief (`relief`);
 * - the sheet as written or revised (`rev`), and captions (`cc`).
 * `?screening=<id>` plays a named one from the list below; Production's "Copy screening link" makes a link of the
 * film as it's set now. A link's own parameters win over the screening's, so a screening can be varied in one.
 */
export interface Screening { id: string; title: string; params: Record<string, string>; assets: string }

/** the assets' digest the pilot's screenings were made against (devtools/dialogue-manifest.py) */
const PILOT_ASSETS = '0be78a0ade';
/** the passenger study's */
const STUDY_ASSETS = '0be78a0ade';

export const SCREENINGS: Screening[] = [
  {
    id: 'review-2026-12-01', title: 'Cut C, continuous take, for review (1 December 2026)',
    params: { cut: 'c', william: 'bob', stranger: 'brooks', heads: '1', cc: '1' }, assets: 'f84b3855d8',
  },
  {
    id: 'stranger-ending-2026-12-01', title: 'Cut B, Stranger ending (Sol’s choice), still heads',
    params: { cut: 'b', end: 'stranger', william: 'bob', stranger: 'brooks', heads: '0', cc: '1' }, assets: 'f84b3855d8',
  },
  // (the passenger study (study.ts, plan-loop.md section 8): the whole assembly (cut G) with the window held half a
  // minute and the walk on the platform, in the engine; no timeline, no clock, no captions; Mark where your attention
  // changes. The two exits from the window, to be watched on different days)
  ...(['wide', 'thumb'] as const).map((exit) => ({
    id: `passenger-${exit}`, title: `The passenger study, out of the window to ${exit === 'wide' ? 'the wide' : 'the thumb'}`,
    params: { study: 'passenger', cut: 'p', exit, marks: '1', william: 'bob', stranger: 'brooks', heads: '1', cc: '0' }, assets: STUDY_ASSETS,
  })),
  // (the variant: the window starts on the scenery and the train's movement, and turns slowly back to the glass)
  ...(['wide', 'thumb'] as const).map((exit) => ({
    id: `passenger-pan-${exit}`, title: `The passenger study, the window turning to the glass, out to ${exit === 'wide' ? 'the wide' : 'the thumb'}`,
    params: { study: 'passenger', cut: 'p', open: 'pan', exit, marks: '1', william: 'bob', stranger: 'brooks', heads: '1', cc: '0' }, assets: STUDY_ASSETS,
  })),
  // (the shot 19 pilot, blind (plan-takes.md part 1): three versions of William through "You some kind of
  // philosopher?" and "More like an accountant", lettered at random; which is which is in devtools/takes/pilot-key.md,
  // to be opened after the screening. From C3 (his close-up, as cut B holds it), then the C2 two-shot, then each from
  // C3 with the smile half a second later. The rig shows (stills=0): Sol's frames would cover it. Watch at phone size;
  // the question: can you see when William starts to like him?)
  ...(['a', 'b', 'c'] as const).flatMap((l) => {
    const take = { a: '19p', b: '19h', c: '19f' }[l], base = { cut: 'b', end: 'stranger', william: 'bob', stranger: 'brooks', heads: '1', cc: '1', stills: '0', blind: '1', take };
    return [
      { id: `pilot-${l}-c3`, title: `Pilot 19, version ${l.toUpperCase()}, from C3`, params: base, assets: PILOT_ASSETS },
      { id: `pilot-${l}-c2`, title: `Pilot 19, version ${l.toUpperCase()}, from the C2 two-shot`, params: { ...base, pilotcam: 'C2' }, assets: PILOT_ASSETS },
      { id: `pilot-${l}-late`, title: `Pilot 19, version ${l.toUpperCase()}, from C3, the smile half a second later`, params: { ...base, delay: '0.5' }, assets: PILOT_ASSETS },
    ];
  }),
];

/** the parameters a screening sets, merged under the page's own */
export function applyScreening(q: URLSearchParams) {
  const s = SCREENINGS.find((x) => x.id === q.get('screening'));
  if (!s) return null;
  for (const [k, v] of Object.entries(s.params)) if (!q.has(k)) q.set(k, v);
  if (!q.has('assets')) q.set('assets', s.assets);
  return s;
}

/** the keys a screening link carries */
export const SCREENING_KEYS = ['cut', 'end', 'william', 'stranger', 'voice', 'take', 'heads', 'ride', 'relief', 'rev', 'cc', 'stills', 'blind', 'pilotcam', 'delay', 'study', 'exit', 'open', 'marks', 'assets'];
