/**
 * Waitlist landing pages for L1 smoke tests — the buyer lens.
 *
 *   GET  /w/<product>?v=A|B&c=US|GB      the page (public, no sign-in, no JS)
 *   POST /_public/w/<product>/join       the form (anonymous; see dispatch)
 *   GET  /w/<product>/forget?s=&t=       confirm erasure
 *   POST /_public/w/<product>/forget     erase
 *   GET  /w/<product>/i/<image>.<ext>    a publishable image (approved, rights permitted|ours)
 *
 * Honest by construction: the page says the product is not available, takes
 * no payment, and asks for one thing (an email, for one message). Only
 * products with a published `landing` block have a page. Copy follows the
 * buyer-lens rules: plain, no exclamation marks, no urgency tricks.
 */
import { get, keys } from './store';
import { addSignup, forgetSignup, validEmail, VARIANTS, RETENTION_DAYS } from './signups';
import { listImages, getImage, readBytes, publishable, imagePath, type ProductImage } from './images';
import { EXT } from '../shared/imagebytes';

export interface Landing {
  published: boolean;
  headline: string;
  sub?: string;
  points?: string[];
  /** Expected price in USD, and the GBP figure shown to UK visitors. */
  priceUsd?: number;
  priceGbp?: number;
}

/** The storefront name buyers see; matches the Meta Page the ads run under. */
export const STORE_NAME = 'Doc de Plume';
/**
 * Links are RELATIVE to the page that renders them, so one page works on every
 * address a cell is reached by: its own host (c15r-docket.on.parc.land/w/…),
 * the apex path (parc.land/@c15r/docket/w/…) and a storefront host
 * (shop.example.com/w/…, ADR-0096 A1), where only /w/* and /_public/* exist.
 */
export const rel = (from: string, to: string): string => {
  const depth = Math.max(from.split('/').length - 2, 0);
  return (depth ? '../'.repeat(depth) : './') + to.replace(/^\//, '');
};

type Res = { statusCode: number; headers: Record<string, string>; body: string; isBase64Encoded?: boolean };
const html = (statusCode: number, body: string): Res => ({
  statusCode,
  headers: {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-store',
    'referrer-policy': 'no-referrer',
    'x-robots-tag': 'noindex',
    'content-security-policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'",
  },
  body,
});
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const PRODUCT_ID = /^[a-z0-9-]{1,60}$/;
const COUNTRY = /^[A-Z]{2}$/;

const CSS = `
*{box-sizing:border-box}body{margin:0;background:#F4F1EA;color:#1C2632;font:16px/1.5 "Helvetica Neue",Inter,system-ui,-apple-system,sans-serif}
main{max-width:560px;margin:0 auto;padding:28px 20px 40px}
.store{font:12px/1 ui-monospace,"JetBrains Mono",monospace;letter-spacing:.12em;text-transform:uppercase;color:#5E6570;border-bottom:1px solid #D9CDBB;padding-bottom:12px}
h1{font-size:26px;line-height:1.2;margin:22px 0 10px}p{margin:0 0 14px}.sub{color:#3a4350}
ul{padding-left:18px;margin:0 0 18px}li{margin:4px 0}
.status{background:#FBFAF6;border:1px solid #D9CDBB;border-left:3px solid #C8B298;border-radius:3px;padding:12px 14px;margin:18px 0}
.price{font:14px ui-monospace,"JetBrains Mono",monospace}
label{display:block;font-size:14px;margin:12px 0 6px}
input[type=email]{width:100%;padding:12px;border:1px solid #C8B298;border-radius:3px;font:inherit;background:#fff}
.consent{display:flex;gap:10px;align-items:flex-start;font-size:13px;color:#3a4350}.consent input{margin-top:3px}
button{margin-top:16px;width:100%;padding:13px;border:0;border-radius:3px;background:#1C2632;color:#F4F1EA;font:600 15px inherit;cursor:pointer}
.hp{position:absolute;left:-9999px}
footer{margin-top:28px;border-top:1px solid #D9CDBB;padding-top:12px;font-size:12px;color:#5E6570}
a{color:#1C2632}
.hero{margin:20px 0 0;background:#fff;border:1px solid #D9CDBB;border-radius:3px;overflow:hidden}.hero img{display:block;width:100%;height:auto}
.thumbs{display:flex;gap:8px;margin-top:8px}.thumbs img{width:72px;height:72px;object-fit:cover;border:1px solid #D9CDBB;border-radius:3px;background:#fff}`;

const page = (title: string, inner: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${CSS}</style></head>
<body><main><div class="store">${esc(STORE_NAME)}</div>${inner}
<footer>Waitlist managed by Docket. Your email is kept for at most ${RETENTION_DAYS} days, used only for the message described above, and never shared.</footer>
</main></body></html>`;

async function landingFor(id: string): Promise<{ name: string; landing: Landing } | null> {
  if (!PRODUCT_ID.test(id)) return null;
  const p = await get<{ name: string; landing?: Landing }>(keys.product(id));
  return p?.landing?.published ? { name: p.name, landing: p.landing } : null;
}

/** Images a page may show: publishable only, primary first, at most 4. */
export const pageImages = (all: ProductImage[]) => all.filter(publishable).slice(0, 4);

function gallery(from: string, name: string, imgs: ProductImage[]): string {
  if (!imgs.length) return '';
  const [hero, ...rest] = imgs;
  const tag = (i: ProductImage, w?: number) =>
    `<img src="${esc(rel(from, imagePath(i)))}" alt="${esc(i.alt ?? name)}"${w ? '' : ` width="${i.width}" height="${i.height}"`} loading="${w ? 'lazy' : 'eager'}">`;
  return `<div class="hero">${tag(hero)}</div>${rest.length ? `<div class="thumbs">${rest.map((i) => tag(i, 72)).join('')}</div>` : ''}`;
}

const priceLine = (l: Landing, country?: string) => {
  if (country === 'GB' && l.priceGbp) return `Expected price: about £${Math.round(l.priceGbp)}`;
  if (l.priceUsd) return `Expected price: about $${Math.round(l.priceUsd)}`;
  return '';
};

function formPage(from: string, id: string, l: Landing, variant: string, country: string | undefined, error?: string, imgs: ProductImage[] = []): string {
  const price = priceLine(l, country);
  return page(l.headline, `${gallery(from, l.headline, imgs)}
<h1>${esc(l.headline)}</h1>
${l.sub ? `<p class="sub">${esc(l.sub)}</p>` : ''}
${l.points?.length ? `<ul>${l.points.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
<div class="status"><strong>Not available yet.</strong> We are measuring interest before stocking it.${price ? `<div class="price">${esc(price)}</div>` : ''}</div>
<form method="post" action="${esc(rel(from, `/_public/w/${id}/join`))}">
<label for="email">Email</label>
<input id="email" name="email" type="email" required maxlength="254" autocomplete="email">
<input type="hidden" name="v" value="${esc(variant)}">${country ? `<input type="hidden" name="c" value="${esc(country)}">` : ''}
<div class="hp" aria-hidden="true"><label>Leave empty <input name="website" tabindex="-1" autocomplete="off"></label></div>
<label class="consent"><input type="checkbox" name="consent" value="yes" required> <span>Email me once when this is available, or if it will not be stocked. Nothing else.</span></label>
${error ? `<p style="color:#B3261E;font-size:14px">${esc(error)}</p>` : ''}
<button type="submit">Join the waitlist</button>
</form>`);
}

const parseForm = (body: string | undefined): Record<string, string> => {
  const out: Record<string, string> = {};
  if (!body) return out;
  for (const [k, v] of new URLSearchParams(body.slice(0, 4096))) out[k] = v.slice(0, 300);
  return out;
};

/** Route a landing request; null when the path is not a landing path. */
export async function landingRoute(method: string, path: string, query: string, body: string | undefined): Promise<Res | null> {
  const q = new URLSearchParams(query);
  let m = path.match(/^\/w\/([^/]+)\/?$/);
  if (m && (method === 'GET' || method === 'HEAD')) {
    const lp = await landingFor(m[1]);
    if (!lp) return html(404, page('Not found', '<h1>Not found</h1><p>This page does not exist.</p>'));
    const v = VARIANTS[q.get('v') ?? ''] ?? 'direct';
    const c = (q.get('c') ?? '').toUpperCase();
    return html(200, formPage(path, m[1], lp.landing, v, COUNTRY.test(c) ? c : undefined, undefined, pageImages(await listImages(m[1]))));
  }

  m = path.match(/^\/w\/([^/]+)\/i\/([a-f0-9]{20})\.(jpg|png|webp)$/);
  if (m && (method === 'GET' || method === 'HEAD')) {
    const notFound: Res = { statusCode: 404, headers: { 'content-type': 'text/plain', 'cache-control': 'no-store' }, body: 'not found' };
    if (!PRODUCT_ID.test(m[1])) return notFound;
    const img = await getImage(m[1], m[2]);
    // Rights are checked on every request: revoking approval takes an image down.
    if (!img || !publishable(img) || EXT[img.format] !== m[3]) return notFound;
    const bytes = await readBytes(img.id);
    if (!bytes) return notFound;
    return {
      statusCode: 200,
      headers: {
        'content-type': img.mime,
        // Short: the URL is content-addressed, but approval can be withdrawn.
        'cache-control': 'public, max-age=300',
        'x-content-type-options': 'nosniff',
        'content-security-policy': "default-src 'none'",
        'x-robots-tag': 'noindex',
      },
      body: method === 'HEAD' ? '' : bytes.toString('base64'),
      isBase64Encoded: method !== 'HEAD',
    };
  }

  m = path.match(/^\/_public\/w\/([^/]+)\/join$/);
  if (m && method === 'POST') {
    const lp = await landingFor(m[1]);
    if (!lp) return html(404, page('Not found', '<h1>Not found</h1>'));
    const f = parseForm(body);
    const variant = Object.values(VARIANTS).includes(f.v) ? f.v : 'direct';
    const country = COUNTRY.test(f.c ?? '') ? f.c : undefined;
    // A filled honeypot is a bot: answer as if it worked, store nothing.
    if (f.website) return html(200, page('Thank you', '<h1>You are on the list.</h1>'));
    const email = (f.email ?? '').trim();
    if (!validEmail(email)) return html(400, formPage(path, m[1], lp.landing, variant, country, 'Please enter a valid email address.', pageImages(await listImages(m[1]))));
    if (f.consent !== 'yes') return html(400, formPage(path, m[1], lp.landing, variant, country, 'Please tick the box to confirm what we may email you about.', pageImages(await listImages(m[1]))));
    const { id, token } = await addSignup(m[1], email, variant, country);
    const forget = rel(path, `/w/${encodeURIComponent(m[1])}/forget?s=${id}&t=${encodeURIComponent(token)}`);
    return html(200, page('Thank you', `<h1>You are on the list.</h1>
<p>We will send one email to ${esc(email)} when ${esc(lp.name)} is available, or to say it will not be stocked.</p>
<p style="font-size:14px">Changed your mind? <a href="${esc(forget)}">Remove my email</a>. Keep this link; it is the only way to remove it without contacting us.</p>`));
  }

  m = path.match(/^\/w\/([^/]+)\/forget$/);
  if (m && (method === 'GET' || method === 'HEAD')) {
    const s = q.get('s') ?? '';
    const t = q.get('t') ?? '';
    // A confirm step, so a link preview or prefetch can never erase.
    return html(200, page('Remove my email', `<h1>Remove your email</h1><p>This deletes your email from this waitlist. It cannot be undone.</p>
<form method="post" action="${esc(rel(path, `/_public/w/${m[1]}/forget`))}"><input type="hidden" name="s" value="${esc(s)}"><input type="hidden" name="t" value="${esc(t)}"><button type="submit">Delete my email</button></form>`));
  }

  m = path.match(/^\/_public\/w\/([^/]+)\/forget$/);
  if (m && method === 'POST') {
    const f = parseForm(body);
    const ok = PRODUCT_ID.test(m[1]) && /^[0-9a-f]{24}$/.test(f.s ?? '') && !!f.t && (await forgetSignup(m[1], f.s, f.t));
    return html(ok ? 200 : 404, page('Removed', ok ? '<h1>Removed.</h1><p>Your email has been deleted from this waitlist.</p>'
      : '<h1>Nothing to remove</h1><p>This link is not valid, or the email was already removed.</p>'));
  }
  return null;
}
