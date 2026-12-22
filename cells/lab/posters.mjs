#!/usr/bin/env node
/**
 * Posters: one picture of each experiment, for the lab's front page. A tile shows its poster until the experiment itself
 * is running in it (only a few run at once), so nothing on the page is ever blank.
 *
 *   node cells/lab/posters.mjs                 every experiment
 *   node cells/lab/posters.mjs volley mote     just these
 *   node cells/lab/posters.mjs --base=http://localhost:8790     from a lab already up (devtools/lab-serve.mjs)
 *
 * Each is the experiment's own preview, or its `poster` query (experiments.ts) where another moment shows it better,
 * or one of its README's pictures (`from`, under static/; `at`, which part of it to keep), at the tile's shape (4:5), written to `static/posters/<id>.jpg`. `static/posters/posters.json` keeps each one's hash
 * (its address: `/~/p/<id>/<hash>.jpg`) and mean colour (the tile's ground until the picture has come).
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const CELL = dirname(fileURLToPath(import.meta.url)), dir = join(CELL, 'static/posters'), list = join(dir, 'posters.json');
const args = process.argv.slice(2), only = args.filter((a) => !a.startsWith('--')), given = args.find((a) => a.startsWith('--base='))?.slice(7);
const reg = join(tmpdir(), `lab-experiments-${process.pid}.mjs`);
await build({ entryPoints: [join(CELL, 'experiments.ts')], outfile: reg, format: 'esm', logLevel: 'error' });
const { EXPERIMENTS } = await import(pathToFileURL(reg).href);
const lab = given ? { url: given, close() {} } : await (await import('./devtools/lab-serve.mjs')).serveLab();
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ executablePath: existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const todo = EXPERIMENTS.filter((e) => !only.length || only.includes(e.id)), done = {};
const one = async (e) => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 450 }, deviceScaleFactor: 1.5, colorScheme: 'light' }), page = await ctx.newPage(), t = Date.now();
  try {
    const { query, wait = 9, from, at = '50% 50%' } = typeof e.poster === 'object' ? e.poster : { query: e.poster };
    if (from) {
      const b64 = readFileSync(join(CELL, 'static', from)).toString('base64');
      await page.setContent(`<body style="margin:0"><img style="width:100vw;height:100vh;object-fit:cover;object-position:${at};display:block" src="data:image/${from.endsWith('png') ? 'png' : 'jpeg'};base64,${b64}">`, { waitUntil: 'load' });
    } else {
      await page.goto(`${lab.url}/${e.id}?${query ?? e.preview}`, { waitUntil: 'load', timeout: 60000 });
      await page.waitForTimeout(wait * 1000);
    }
    const buf = await page.screenshot({ type: 'jpeg', quality: 80, timeout: 120000 });
    const rgb = await page.evaluate(async (b64) => {
      const im = new Image(); im.src = `data:image/jpeg;base64,${b64}`; await im.decode();
      const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, 1, 1);
      return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3);
    }, buf.toString('base64'));
    writeFileSync(join(dir, `${e.id}.jpg`), buf);
    done[e.id] = { hash: createHash('sha256').update(buf).digest('hex').slice(0, 16), colour: `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}` };
    console.log(e.id.padEnd(14), `${Math.round(buf.length / 1024)} KB`, `${((Date.now() - t) / 1000).toFixed(0)} s`);
  } catch (err) { process.exitCode = 1; console.log(e.id.padEnd(14), 'FAIL', err.message.split('\n')[0]); }
  await ctx.close();
};
await Promise.all([0, 1, 2].map(async () => { while (todo.length) await one(todo.shift()); }));
await browser.close(); lab.close();
// (the ones made, over what the list had; in the registry's order, and none of an experiment that's gone)
const had = existsSync(list) ? JSON.parse(readFileSync(list, 'utf8')) : {};
writeFileSync(list, `${JSON.stringify(Object.fromEntries(EXPERIMENTS.filter((e) => done[e.id] ?? had[e.id]).map((e) => [e.id, done[e.id] ?? had[e.id]])), null, 1)}\n`);
