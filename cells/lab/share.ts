import { esc } from './look';

/** where the lab is: what is read off the page by someone else's server has to have whole addresses */
export const HOME = 'https://c15r-lab.on.parc.land';

/** the pictures a link is shown with (posters.mjs --cards), each with its hash */
export type Cards = Record<string, string>;

/** the address a page says it is at. (One that answers there itself, not with a redirect: Facebook asks for it again,
 * and gives up on one that leads back to where it was.) */
export const urlTag = (path: string, query = '') => `<meta property="og:url" content="${esc(`${HOME}${path}${query ? `?${query}` : ''}`)}">`;

/**
 * What a link to a page looks like where it is posted: its name, a line, and a picture 1200 × 630.
 *
 * X is told apart from the rest. On its large card the picture is nearly all there is: the title is laid over its foot,
 * cut to a line, and the description isn't shown. So there the title has the line in it too, after the name, and what
 * the picture is of keeps clear of its bottom left corner and its edges (X trims it towards 2:1).
 */
export function shareTags(o: { path: string; title: string; line: string; about?: string; alt?: string; card?: string }): string {
  const meta = (k: 'name' | 'property', name: string, content: string) => `<meta ${k}="${name}" content="${esc(content)}">`;
  const alt = o.alt ?? `${o.title}: ${o.line}`;
  // (some 72 letters are shown: a title with a second part to it makes way for the line)
  const whole = `${o.title} · ${o.line}`, short = whole.length > 72 ? `${o.title.split(' · ')[0]} · ${o.line}` : whole;
  return [
    meta('name', 'description', o.about ?? o.line),
    meta('property', 'og:type', 'website'),
    meta('property', 'og:site_name', 'Lab'),
    meta('property', 'og:title', o.title),
    meta('property', 'og:description', o.line),
    urlTag(o.path),
    ...(o.card ? [
      meta('property', 'og:image', HOME + o.card),
      meta('property', 'og:image:type', 'image/jpeg'),
      meta('property', 'og:image:width', '1200'),
      meta('property', 'og:image:height', '630'),
      meta('property', 'og:image:alt', alt),
    ] : []),
    meta('name', 'twitter:card', o.card ? 'summary_large_image' : 'summary'),
    meta('name', 'twitter:title', short),
    meta('name', 'twitter:description', o.line),
    ...(o.card ? [meta('name', 'twitter:image', HOME + o.card), meta('name', 'twitter:image:alt', alt)] : []),
  ].join('\n');
}
