/**
 * Image bytes, pure: identify by magic number (never by the declared type),
 * read dimensions, and strip metadata. Supplier photos and phone sample shots
 * carry EXIF (GPS, device serials, timestamps), XMP (editing history, author)
 * and text chunks; none of it should be republished. Pixels are untouched:
 * this removes metadata containers only, so no image library is needed.
 *
 *   JPEG  keep SOI, DQT/DHT/SOF/SOS/…, APP0 (JFIF), APP2 ICC, APP14 Adobe;
 *         drop APP1 (EXIF/XMP), APP13 (IPTC/Photoshop), other APPn, COM.
 *   PNG   keep critical chunks + colour/transparency ancillaries (iCCP, sRGB,
 *         gAMA, cHRM, sBIT, tRNS, bKGD, pHYs); drop eXIf, tEXt, zTXt, iTXt, tIME.
 *   WebP  drop EXIF and XMP chunks and clear their VP8X flags.
 *
 * Other formats (GIF, HEIC, SVG, …) are refused: SVG can carry script, HEIC is
 * not shown by every browser, GIF is not product photography.
 */

export type ImageFormat = 'jpeg' | 'png' | 'webp';
export const MIME: Record<ImageFormat, string> = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
export const EXT: Record<ImageFormat, string> = { jpeg: 'jpg', png: 'png', webp: 'webp' };

/** Stored image ceiling (bytes, after stripping); a cell response carries at most ~6 MB base64. */
export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
/** Too small to be a usable product photo for an ad or page. */
export const MIN_EDGE_PX = 300;
export const MAX_EDGE_PX = 12000;

export interface Cleaned {
  format: ImageFormat;
  mime: string;
  width: number;
  height: number;
  bytes: Buffer;
  /** Metadata containers removed, e.g. ['EXIF', 'XMP']. */
  stripped: string[];
}

export function sniff(b: Buffer): ImageFormat | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (b.length >= 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}

/* ── JPEG ─────────────────────────────────────────────────────────── */
const SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

function jpeg(b: Buffer): Omit<Cleaned, 'format' | 'mime'> {
  const out: Buffer[] = [b.subarray(0, 2)];
  const stripped = new Set<string>();
  let width = 0;
  let height = 0;
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) throw new Error('corrupt JPEG (marker expected)');
    let marker = b[i + 1];
    // Fill bytes between markers.
    while (marker === 0xff && i + 2 < b.length) { i++; marker = b[i + 1]; }
    if (marker === 0xd9) { out.push(b.subarray(i, i + 2)); break; }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { out.push(b.subarray(i, i + 2)); i += 2; continue; }
    if (i + 4 > b.length) throw new Error('corrupt JPEG (truncated segment)');
    const len = b.readUInt16BE(i + 2);
    if (len < 2 || i + 2 + len > b.length) throw new Error('corrupt JPEG (bad segment length)');
    const seg = b.subarray(i, i + 2 + len);
    if (SOF.has(marker) && len >= 7) { height = b.readUInt16BE(i + 5); width = b.readUInt16BE(i + 7); }
    if (marker === 0xda) {
      // Start of scan: the rest is entropy-coded data up to EOI; keep it whole.
      out.push(b.subarray(i));
      break;
    }
    const id = b.toString('latin1', i + 4, Math.min(i + 4 + 14, i + 2 + len));
    let keep = true;
    if (marker === 0xe1) { keep = false; stripped.add(id.startsWith('Exif') ? 'EXIF' : id.startsWith('http://ns.adobe.com') ? 'XMP' : 'APP1'); }
    else if (marker === 0xed) { keep = false; stripped.add('IPTC'); }
    else if (marker === 0xfe) { keep = false; stripped.add('comment'); }
    else if (marker >= 0xe0 && marker <= 0xef) {
      keep = (marker === 0xe0 && id.startsWith('JFIF')) || (marker === 0xe2 && id.startsWith('ICC_PROFILE')) || (marker === 0xee && id.startsWith('Adobe'));
      if (!keep) stripped.add(`APP${marker - 0xe0}`);
    }
    if (keep) out.push(seg);
    i += 2 + len;
  }
  if (!width || !height) throw new Error('JPEG has no frame header');
  return { width, height, bytes: Buffer.concat(out), stripped: [...stripped] };
}

/* ── PNG ──────────────────────────────────────────────────────────── */
const PNG_KEEP = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'iCCP', 'sRGB', 'gAMA', 'cHRM', 'sBIT', 'tRNS', 'bKGD', 'pHYs']);

function png(b: Buffer): Omit<Cleaned, 'format' | 'mime'> {
  const out: Buffer[] = [b.subarray(0, 8)];
  const stripped = new Set<string>();
  let width = 0;
  let height = 0;
  let i = 8;
  let ended = false;
  while (i + 12 <= b.length) {
    const len = b.readUInt32BE(i);
    const type = b.toString('latin1', i + 4, i + 8);
    const end = i + 12 + len;
    if (end > b.length) throw new Error('corrupt PNG (truncated chunk)');
    if (type === 'IHDR') { width = b.readUInt32BE(i + 8); height = b.readUInt32BE(i + 12); }
    if (type === 'acTL') throw new Error('animated PNG is not accepted');
    if (PNG_KEEP.has(type)) out.push(b.subarray(i, end));
    else stripped.add(type === 'eXIf' ? 'EXIF' : type === 'iTXt' || type === 'tEXt' || type === 'zTXt' ? 'text' : type);
    i = end;
    if (type === 'IEND') { ended = true; break; }
  }
  if (!ended) throw new Error('corrupt PNG (no IEND)');
  if (!width || !height) throw new Error('PNG has no IHDR');
  return { width, height, bytes: Buffer.concat(out), stripped: [...stripped] };
}

/* ── WebP ─────────────────────────────────────────────────────────── */
function webp(b: Buffer): Omit<Cleaned, 'format' | 'mime'> {
  const chunks: Buffer[] = [];
  const stripped = new Set<string>();
  let width = 0;
  let height = 0;
  let vp8x: Buffer | null = null;
  let i = 12;
  while (i + 8 <= b.length) {
    const type = b.toString('latin1', i, i + 4);
    const len = b.readUInt32LE(i + 4);
    const end = i + 8 + len + (len & 1);
    if (i + 8 + len > b.length) throw new Error('corrupt WebP (truncated chunk)');
    const data = b.subarray(i + 8, i + 8 + len);
    if (type === 'ANIM' || type === 'ANMF') throw new Error('animated WebP is not accepted');
    if (type === 'EXIF' || type === 'XMP ') { stripped.add(type.trim()); i = end; continue; }
    if (type === 'VP8X' && len >= 10) {
      width = 1 + data.readUIntLE(4, 3);
      height = 1 + data.readUIntLE(7, 3);
      vp8x = Buffer.from(b.subarray(i, Math.min(end, b.length)));
      chunks.push(vp8x);
    } else {
      if (type === 'VP8 ' && len >= 10 && !width) { width = data.readUInt16LE(6) & 0x3fff; height = data.readUInt16LE(8) & 0x3fff; }
      if (type === 'VP8L' && len >= 5 && !width) {
        const bits = data.readUInt32LE(1);
        width = (bits & 0x3fff) + 1;
        height = ((bits >> 14) & 0x3fff) + 1;
      }
      chunks.push(b.subarray(i, Math.min(end, b.length)));
    }
    i = end;
  }
  // VP8X flags byte: bit 3 = EXIF present, bit 2 = XMP present.
  if (vp8x) vp8x[8] &= ~(0x08 | 0x04);
  if (!width || !height) throw new Error('WebP has no image header');
  const body = Buffer.concat(chunks);
  const header = Buffer.alloc(12);
  header.write('RIFF', 0, 'latin1');
  header.writeUInt32LE(4 + body.length, 4);
  header.write('WEBP', 8, 'latin1');
  return { width, height, bytes: Buffer.concat([header, body]), stripped: [...stripped] };
}

/** Identify, measure and strip; throws with a buyer-neutral reason when the bytes are not acceptable. */
export function cleanImage(input: Buffer): Cleaned {
  const format = sniff(input);
  if (!format) throw new Error('not a JPEG, PNG or WebP image');
  const r = format === 'jpeg' ? jpeg(input) : format === 'png' ? png(input) : webp(input);
  if (r.bytes.length > MAX_IMAGE_BYTES) throw new Error(`image is ${(r.bytes.length / 1048576).toFixed(1)} MB after stripping; the limit is ${MAX_IMAGE_BYTES / 1048576} MB`);
  if (Math.min(r.width, r.height) < MIN_EDGE_PX) throw new Error(`image is ${r.width}×${r.height}; the short edge must be at least ${MIN_EDGE_PX}px`);
  if (Math.max(r.width, r.height) > MAX_EDGE_PX) throw new Error(`image is ${r.width}×${r.height}; too large`);
  return { format, mime: MIME[format], ...r };
}

/** Image URLs a listing page offers (og:image first, then <img> sources), resolved and de-duplicated. */
export function imageLinksIn(html: string, base: string, limit = 12): string[] {
  const found: string[] = [];
  const add = (raw: string | undefined) => {
    if (!raw) return;
    try {
      const u = new URL(raw.replace(/&amp;/g, '&').trim(), base);
      if (u.protocol === 'https:' && !found.includes(u.href)) found.push(u.href);
    } catch { /* not a URL */ }
  };
  for (const m of html.matchAll(/<meta[^>]+(?:property|name)=["'](?:og:image(?::secure_url)?|twitter:image)["'][^>]*>/gi)) add(m[0].match(/content=["']([^"']+)["']/i)?.[1]);
  for (const m of html.matchAll(/<img[^>]+(?:data-src|src)=["']([^"']+)["']/gi)) if (/\.(jpe?g|png|webp)(\?|$)/i.test(m[1])) add(m[1]);
  return found.slice(0, limit);
}
