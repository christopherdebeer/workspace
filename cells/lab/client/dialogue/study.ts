/**
 * The passenger study (`?study=passenger`): what the audience should have time to discover for themselves, beside what
 * happens in the shot. A timing rehearsal in the engine, before any footage is commissioned (plan-loop.md, section 8):
 * - the opening window held about half a minute, with something outside worth following (a row of distant lit
 *   windows that stays with us while nearer masts pass quickly) and a darker stretch of track in which the carriage
 *   shows more clearly in the glass; William and the Stranger in their places from the first frame; no lighting cue
 *   that unveils either face;
 * - the ending straight from William leaving the carriage to the platform, where he is already walking, at the ordinary
 *   pace of someone who has got off a train: the train pulls away gently, so for a few seconds it and he travel at
 *   nearly the same speed and he stays beside our window by accident, then the distance opens; the camera aboard, he
 *   never looks back; then black, a little train sound before the first credit.
 * The lengths are deliberately generous; a screening without the timecode, marking where attention changes, decides
 * the camera path, the performance and the take lengths.
 */
import { SCREENINGS } from './screening';
export const STUDY: string | null = (() => {
  const g = (globalThis as { __dialogueStudy?: string | null }).__dialogueStudy;
  if (g !== undefined) return g;
  if (typeof location === 'undefined') return null;
  // (a named screening can ask for it: read here, before the screening's other settings are applied)
  const q = new URLSearchParams(location.search);
  return q.get('study') ?? SCREENINGS.find((x) => x.id === q.get('screening'))?.params.study ?? null;
})();
export const PASSENGER = STUDY === 'passenger';

/** the study's shot lengths, over the sheet's (and the revisions') */
export const STUDY_SECS: Record<number, number> = PASSENGER ? { 1: 30, 26: 30 } : {};

/** William's walk on the platform: his pace (m/s, an ordinary one), and where he is when the train starts to move,
 * along the platform from our window (m; minus is behind us), so he comes into the window from behind, keeps level
 * with it while the train is slow, and falls away as it gathers speed */
export const WALK = { pace: 1.4, behindAtDeparture: -3,
  /** the train's pull away (m/s²; the film's is 0.25): gentle, so it and he are level for a while before the gap opens */
  pull: 0.15,
  /** how far out from the train he walks (m, world z; the platform's edge is at 1.95, its back wall 7.3): along the middle,
   * away from the edge as people do, which is also what keeps him in view from our window as the train leaves */
  out: 5.2 };

/** the darker stretch of the opening: no near lights, from and to these seconds into it */
export const DARK = { from: 11, to: 23 };
