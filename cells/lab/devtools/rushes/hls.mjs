// Rushes: convert every take the cutting room plays into HLS (fMP4 segments) and store it beside the page, so the
// player can stream a whole cut as one playlist instead of opening each generator original (6–10 Mbit/s, 11–39 MB,
// moov at the end, keyframes ~10 s apart: slow to start and slow to seek).
//
//   node cells/lab/devtools/rushes/hls.mjs                 convert any take in rushes.html not yet in the manifest
//   node cells/lab/devtools/rushes/hls.mjs --export f.json also the media of a Rushes export (user-added takes)
//   node cells/lab/devtools/rushes/hls.mjs --url <mp4>     one more source by URL (or a local path)
//   node cells/lab/devtools/rushes/hls.mjs --force         re-encode everything
//   node cells/lab/devtools/rushes/hls.mjs --check         exit 1 if a take in rushes.html has no stream (no work)
//   node cells/lab/devtools/rushes/hls.mjs --store         also put each original in the cell's data store
//                                                          (rushes/raw/<key>.mp4), recorded in stored.jsonl
//
// Output, served as static assets of the cell (each file well under the push limit of ~720 KB):
//   static/rushes/hls-<key>.m3u8         VOD playlist: EXT-X-MAP hls-<key>-init.mp4, 1 s segments hls-<key>-s000.m4s …
//   static/rushes/hls-<key>-poster.jpg   first frame, 480 wide (shown while the stream loads)
//   static/rushes/hls.json               { v, made, items: { <source url>: { key, d, segs:[…], w, h, bytes, sha256 } } }
// (flat, because the cell publishes an experiment's assets as the files directly in static/<id>/)
// Every take gets an audio track (silence where the original has none) and a keyframe every second, so a cut can
// join any take to any other at a segment boundary and seek anywhere quickly. Then deploy with cell-sync as usual.
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, statSync, rmSync, createWriteStream } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';

const HERE = dirname(fileURLToPath(import.meta.url));
const LAB = resolve(HERE, '../..');
const PAGE = join(LAB, 'static/rushes.html');
const OUT = join(LAB, 'static/rushes');
const MANIFEST = join(OUT, 'hls.json');
const names = (key) => readdirSync(OUT).filter((f) => f.startsWith(`hls-${key}-`) || f === `hls-${key}.m3u8`);
const CACHE = process.env.RUSHES_CACHE ?? join(tmpdir(), 'rushes-src');
const MAX_FILE = 680_000; // bytes; cell-sync refuses one file much over ~720 KB
// the one rendition: up to 1280 wide, CRF capped at 2.2 Mbit/s (a 1 s segment ~ 150–280 KB), 24 fps, AAC 128k
const LADDER = [{ crf: 23, max: '2200k' }, { crf: 26, max: '1600k' }, { crf: 29, max: '1100k' }];

const args = process.argv.slice(2);
const flag = (k) => args.includes(k);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };

/** the takes the page knows: every `url: "…"` in rushes.html's seed (plus an export's media, plus --url) */
function sources() {
  const html = readFileSync(PAGE, 'utf8');
  const urls = [...html.matchAll(/\burl"?:\s*"([^"]+\.mp4[^"]*)"/g)].map((m) => m[1]);
  const exp = opt('--export');
  if (exp) for (const m of JSON.parse(readFileSync(exp, 'utf8')).states?.at(-1)?.media ?? JSON.parse(readFileSync(exp, 'utf8')).media ?? [])
    if (m?.url) urls.push(m.url);
  if (opt('--url')) urls.push(opt('--url'));
  return [...new Set(urls)];
}

/** a short stable name for a source: the generator's job uuid head when the URL has one, else a hash of the URL */
function keyOf(url) {
  const m = url.match(/([0-9a-f]{8})-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.mp4/);
  return m ? m[1] : createHash('sha1').update(url).digest('hex').slice(0, 10);
}

async function fetchSource(url, key) {
  if (!/^https?:/.test(url)) return resolve(url);
  mkdirSync(CACHE, { recursive: true });
  const file = join(CACHE, key + '.mp4');
  if (existsSync(file) && statSync(file).size > 0) return file;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  await pipeline(Readable.fromWeb(res.body), createWriteStream(file + '.part'));
  execFileSync('mv', [file + '.part', file]);
  return file;
}

function probe(file) {
  const j = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file]).toString());
  const v = j.streams.find((s) => s.codec_type === 'video');
  const a = j.streams.find((s) => s.codec_type === 'audio' && Number(s.channels) > 0);
  return { w: v.width, h: v.height, audio: !!a, d: Number(j.format.duration) };
}

function encode(file, key, info, rung) {
  for (const f of names(key)) rmSync(join(OUT, f));
  const pre = `hls-${key}-`;
  const { crf, max } = LADDER[rung];
  const input = ['-i', file];
  if (!info.audio) input.push('-f', 'lavfi', '-t', String(info.d), '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000');
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...input,
    '-map', '0:v:0', '-map', info.audio ? '0:a:0' : '1:a:0',
    '-vf', "scale='min(1280,iw)':-2:flags=lanczos,fps=24,format=yuv420p",
    '-c:v', 'libx264', '-preset', 'slow', '-profile:v', 'high', '-level', '4.0',
    '-crf', String(crf), '-maxrate', max, '-bufsize', max,
    '-g', '24', '-keyint_min', '24', '-sc_threshold', '0', '-force_key_frames', 'expr:gte(t,n_forced*1)',
    '-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-ac', '2', '-shortest',
    '-f', 'hls', '-hls_time', '1', '-hls_playlist_type', 'vod', '-hls_segment_type', 'fmp4',
    '-hls_fmp4_init_filename', pre + 'init.mp4', '-hls_segment_filename', join(OUT, pre + 's%03d.m4s'),
    '-hls_flags', 'independent_segments', join(OUT, `hls-${key}.m3u8`)], { stdio: ['ignore', 'inherit', 'inherit'] });
  if (r.status) throw new Error(`ffmpeg failed on ${file}`);
  spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', file, '-frames:v', '1', '-vf', 'scale=480:-2', '-q:v', '5', join(OUT, pre + 'poster.jpg')]);
  const files = names(key), dir = OUT;
  const biggest = Math.max(...files.map((f) => statSync(join(dir, f)).size));
  const segs = [...readFileSync(join(dir, `hls-${key}.m3u8`), 'utf8').matchAll(/#EXTINF:([\d.]+)/g)].map((m) => Number(m[1]));
  const bytes = files.reduce((n, f) => n + statSync(join(dir, f)).size, 0);
  return { biggest, segs, bytes };
}

const manifest = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, 'utf8')) : { v: 1, items: {} };
const list = sources();
const missing = list.filter((u) => !manifest.items[u] || !existsSync(join(OUT, `hls-${manifest.items[u].key}.m3u8`)));
if (flag('--check')) {
  for (const u of missing) console.log('no stream:', keyOf(u), u);
  console.log(`${list.length - missing.length}/${list.length} takes have streams`);
  process.exit(missing.length ? 1 : 0);
}
const todo = flag('--force') ? list : missing;
const stored = [];
for (const url of todo) {
  const key = keyOf(url), src = await fetchSource(url, key), info = probe(src);
  const sha256 = createHash('sha256').update(readFileSync(src)).digest('hex');
  let rung = 0, out;
  for (;;) {
    out = encode(src, key, info, rung);
    if (out.biggest <= MAX_FILE || rung === LADDER.length - 1) break;
    rung++;
  }
  if (out.biggest > MAX_FILE) throw new Error(`${key}: a file is ${out.biggest} bytes even at the lowest rung`);
  const [w, h] = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0',
    join(OUT, `hls-${key}-init.mp4`)]).toString().trim().split(',').map(Number);
  const d = +out.segs.reduce((a, b) => a + b, 0).toFixed(3);
  manifest.items[url] = { key, d, segs: out.segs, w, h, audio: info.audio, bytes: out.bytes, rung, sha256, made: new Date().toISOString() };
  console.log(`${key}  ${d.toFixed(2)} s  ${out.segs.length} segs  ${w}x${h}  ${(out.bytes / 1e6).toFixed(1)} MB  largest ${(out.biggest / 1e3) | 0} KB  rung ${rung}${info.audio ? '' : '  (silent track added)'}`);
  if (flag('--store')) stored.push(src);
  manifest.made = new Date().toISOString();
  writeFileSync(MANIFEST, JSON.stringify(manifest, null, 1) + '\n');
}
if (stored.length) {
  // the originals, kept out of the repo, in the cell's data store, as the generated takes' raw clips are
  const r = spawnSync('node', [join(LAB, 'devtools/takes/store.mjs'), 'rushes/raw/', ...stored], { encoding: 'utf8' });
  if (r.status) throw new Error(r.stderr);
  writeFileSync(join(HERE, 'stored.jsonl'), (existsSync(join(HERE, 'stored.jsonl')) ? readFileSync(join(HERE, 'stored.jsonl'), 'utf8') : '') + r.stdout);
  process.stdout.write(r.stdout);
}
console.log(todo.length ? `${todo.length} converted; manifest ${MANIFEST}` : 'every take already has a stream');
