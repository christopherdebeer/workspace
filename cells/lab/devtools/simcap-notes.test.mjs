// SIMCAP's notes as pages (node cells/lab/devtools/simcap-notes.test.mjs): every note is served, its charts parse, its
// links lead somewhere, and on a phone no page is wider than the screen.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { serveLab } from './lab-serve.mjs';

const dir = new URL('../static/simcap/', import.meta.url), names = readdirSync(dir).filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3));
const lab = await serveLab({ client: false }), get = (p) => fetch(lab.url + p);
const links = new Map(), charts = new Set();
for (const n of ['', ...names.map((x) => `/${x}`)]) {
  const r = await get(`/simcap/notes${n}`), html = await r.text();
  assert.equal(r.status, 200, n); assert.match(r.headers.get('content-type'), /^text\/html/);
  assert.ok(!html.includes('class="chart-bad"'), `${n}: a chart that does not parse`);
  const src = n && readFileSync(new URL(`${n.slice(1)}.md`, dir), 'utf8');
  if (n) assert.equal((html.match(/<figure class="chart">/g) ?? []).length, (src.match(/^```chart/gm) ?? []).length, `${n}: every chart drawn`);
  if (html.includes('class="plot"') || html.includes('class="bars"')) charts.add(n);
  for (const [, h] of html.matchAll(/(?:href|src)="(\/simcap[^"#]*)/g)) if (!links.has(h)) links.set(h, n);
  assert.ok(!/href="\/simcap\/a\/[^"]+\.md"/.test(html.replace(/<header[\s\S]*?<\/header>/, '')), `${n}: a link to a raw note`);
}
const list = await (await get('/simcap/notes')).text();
for (const n of names) if (n !== 'standing') assert.ok(list.includes(`/simcap/notes/${n}"`), `${n} is listed`);
const dead = (await Promise.all([...links].map(async ([h, from]) => ((await get(h)).status === 200 ? null : `${from} → ${h}`)))).filter(Boolean);
console.log(`${names.length} notes, ${charts.size} pages with charts, ${links.size} links`); assert.deepEqual(dead, []);
assert.equal((await get('/simcap/notes/nothing')).status, 404);
assert.match(await (await get('/simcap/readme')).text(), /href="\/simcap\/notes\/research-programme"/);

const browser = await chromium.launch(existsSync('/opt/pw-browsers/chromium') ? { executablePath: '/opt/pw-browsers/chromium' } : {}), page = await browser.newPage({ viewport: { width: 375, height: 760 } }), errors = [];
page.on('pageerror', (e) => errors.push(e.message)); await page.route(/fonts\.g/, (r) => r.abort());
for (const n of ['', ...names.map((x) => `/${x}`)]) {
  await page.goto(`${lab.url}/simcap/notes${n}`, { waitUntil: 'domcontentloaded' });
  const w = await page.evaluate(() => document.documentElement.scrollWidth); assert.ok(w <= 376, `${n}: ${w} px wide on a phone`);
}
await page.goto(`${lab.url}/simcap/notes`); await page.fill('#find', 'firmware');
const left = await page.locator('.list li:visible').count(); assert.ok(left > 0 && left < 10, `the search leaves ${left}`);
await page.goto(`${lab.url}/simcap/notes/2026-12-23-variety-v1`); await page.locator('.plot').first().hover();
assert.match(await page.locator('.tip').first().textContent(), /pass through the training data \d+\n0\.\d+/);
assert.deepEqual(errors, []); await browser.close(); lab.close(); console.log('ok');
