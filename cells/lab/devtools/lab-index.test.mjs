// The lab's front page (node cells/lab/devtools/lab-index.test.mjs): the registry it's made from, and the page itself in
// a phone's shape and a desk's, served by the cell's own handler. The experiments' frames are stand-ins here (a canvas
// with something drawn on it), so it's the page that's tested, in half a minute.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { serveLab } from './lab-serve.mjs';

const cell = new URL('..', import.meta.url).pathname, reg = join(tmpdir(), `lab-reg-${process.pid}.mjs`);
await build({ entryPoints: [join(cell, 'experiments.ts')], outfile: reg, format: 'esm', logLevel: 'error' });
const { EXPERIMENTS, SHOWCASE, KINDS, groups } = await import(pathToFileURL(reg).href);
// the registry: each is somewhere, and only one place; has a line that fits a tile, words to be found by, and a picture
const posters = JSON.parse(readFileSync(join(cell, 'static/posters/posters.json'), 'utf8'));
assert.equal(new Set(EXPERIMENTS.map((e) => e.id)).size, EXPERIMENTS.length, 'no id twice');
for (const e of EXPERIMENTS) {
  assert.ok(!!e.page !== !!e.at, `${e.id}: a page here, or an address of its own`);
  if (e.page) assert.ok(existsSync(join(cell, e.page)), `${e.id}: its page`); else assert.match(e.at, /^https:\/\/[^/?#]+$/, `${e.id}: a bare address`);
  assert.ok(e.line.length > 15 && e.line.length <= 62, `${e.id}: a line that fits (${e.line.length})`);
  assert.ok(e.tags.length > 1, `${e.id}: tags`);
  const f = join(cell, `static/posters/${e.id}.jpg`); assert.ok(posters[e.id] && existsSync(f), `${e.id}: a poster (node cells/lab/posters.mjs ${e.id})`);
  assert.equal(posters[e.id].hash, createHash('sha256').update(readFileSync(f)).digest('hex').slice(0, 16), `${e.id}: its poster is the one listed`);
}
for (const id of SHOWCASE) assert.ok(EXPERIMENTS.some((e) => e.id === id), `${id}, on the stage, is one of them`);
assert.equal(groups().reduce((n, g) => n + g.experiments.length, 0), EXPERIMENTS.length, 'every one in a kind');

const lab = await serveLab({ client: false });
const get = (p) => fetch(lab.url + p, { redirect: 'manual' });
const cells = EXPERIMENTS.filter((e) => e.at);
for (const e of cells) { const r = await get(`/${e.id}?a=1&b=2`); assert.equal(r.status, 302); assert.equal(r.headers.get('location'), `${e.at}/?a=1&b=2`, `${e.id} goes to its cell, query and all`); }
// what a link to each is shown with where it is posted: read as the page is sent, with no script run
const cards = JSON.parse(readFileSync(join(cell, 'static/cards/cards.json'), 'utf8')), HOME = 'https://c15r-lab.on.parc.land';
const un = (s) => s.replace(/&(lt|gt|quot|amp);/g, (_, k) => ({ lt: '<', gt: '>', quot: '"', amp: '&' })[k]);
const tagsOf = async (path) => {
  const r = await get(path); assert.equal(r.status, 200, `${path}: a page there, not a redirect`); assert.match(r.headers.get('content-type'), /^text\/html/);
  const head = (await r.text()).split('</head>')[0], t = {};
  for (const m of head.matchAll(/<meta (?:name|property)="((?:og:|twitter:)[\w:]+|description)" content="([^"]*)">/g)) { assert.ok(!(m[1] in t), `${path}: ${m[1]} once`); t[m[1]] = un(m[2]); }
  return t;
};
for (const [path, id, title, line] of [['/', 'lab', 'Lab'], ...EXPERIMENTS.filter((e) => e.page).map((e) => [`/${e.id}`, e.id, e.title, e.line])]) {
  const t = await tagsOf(path); assert.equal(t['og:title'], title); if (line) assert.equal(t['og:description'], line); assert.ok(t.description.length > 20, `${id}: a description`);
  assert.equal(t['og:url'], HOME + path); assert.equal(t['twitter:card'], 'summary_large_image', `${id}: a card (node cells/lab/posters.mjs --cards ${id})`);
  assert.ok(t['twitter:title'].startsWith(`${title.split(' · ')[0]} · `) && t['twitter:title'].endsWith(t['og:description']), `${id}: on X, its line is with its name`); assert.ok(t['twitter:title'].length <= 72, `${id}: and all of it shown (${t['twitter:title'].length})`); assert.equal(t['twitter:image'], t['og:image']); assert.ok(t['twitter:image:alt'].length <= 420);
  const f = readFileSync(join(cell, `static/cards/${id}.jpg`)); assert.ok(f.length < 300e3, `${id}: light enough for any of them to fetch (${f.length})`);
  let i = 2; while (![0xc0, 0xc2].includes(f[i + 1])) i += 2 + f.readUInt16BE(i + 2); assert.deepEqual([f.readUInt16BE(i + 7), f.readUInt16BE(i + 5)], [1200, 630], `${id}: the size it says`);
  assert.equal(cards[id], createHash('sha256').update(f).digest('hex').slice(0, 16), `${id}: its card is the one listed`);
  assert.ok(t['og:image'].startsWith(`${HOME}/~/c/${id}/`)); const r = await get(t['og:image'].slice(HOME.length)); assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'image/jpeg');
}
assert.equal((await tagsOf('/meadow?seed=7&t=6'))['og:url'], `${HOME}/meadow?seed=7&t=6`, 'one particular meadow is shared as that one');
assert.ok(!(await (await get('/meadow?a="><script>alert(1)</script>')).text()).includes('<script>alert'), 'and nothing in the query gets out into the page');
{ const r = await get(`/~/p/meadow/${posters.meadow.hash}.jpg`); assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'image/jpeg'); assert.ok((await r.arrayBuffer()).byteLength > 5000); }
assert.equal((await get(`/~/p/meadow/${'0'.repeat(16)}.jpg`)).status, 404, 'no poster by another hash'); assert.equal((await get('/nothing')).status, 404);

const browser = await chromium.launch({ executablePath: existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined });
const errors = [];
const open = async (path, viewport, extra = {}) => {
  const ctx = await browser.newContext({ viewport, ...extra }), page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  const ids = new Set(EXPERIMENTS.map((e) => e.id));
  await page.route('**/*', (rt) => {
    const u = new URL(rt.request().url()), id = u.pathname.slice(1);
    if (ids.has(id) && rt.request().isNavigationRequest()) return rt.fulfill({ contentType: 'text/html', body: `<body style="margin:0"><canvas width=300 height=375></canvas><script>const x=document.querySelector('canvas').getContext('2d');(function d(){x.fillStyle='#fff';x.fillRect(0,0,150,375);x.fillStyle='#000';x.fillRect(150,0,150,375);requestAnimationFrame(d)})()</script>` });
    return u.origin === lab.url ? rt.continue() : rt.abort();
  });
  await page.goto(lab.url + path); return page;
};
const st = (p) => p.evaluate(() => ({ ...window.__lab.state(), url: location.search, wide: document.documentElement.scrollWidth - innerWidth, screens: document.documentElement.scrollHeight / innerHeight, frames: document.querySelectorAll('iframe').length, history: history.length }));
const shown = (p) => p.evaluate(() => [...document.querySelectorAll('.tile')].filter((t) => t.offsetParent).map((t) => t.dataset.id));
const PHONE = [{ width: 390, height: 844 }, { hasTouch: true, isMobile: true }];

const phone = async () => {
  const p = await open('/', ...PHONE);
  let s = await st(p); assert.equal(s.wide, 0, 'nothing off the side'); assert.ok(s.screens < 12, `not an endless scroll (${s.screens.toFixed(1)} screens)`); assert.ok(SHOWCASE.includes(s.on), 'opens on one of the showcase');
  assert.equal((await shown(p)).length, EXPERIMENTS.length, 'every one a tile');
  await p.waitForSelector('#stage.live', { timeout: 9000 });
  // (big enough to touch, and a field that doesn't make an iPhone zoom)
  const small = await p.evaluate(() => [...document.querySelectorAll('.chip, .acts > *, #q')].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 44).map((b) => b.textContent)); assert.deepEqual(small, [], 'nothing to press under 44 px');
  assert.ok(await p.evaluate(() => parseFloat(getComputedStyle(document.querySelector('#q')).fontSize) >= 16));
  // down among the tiles: the stage lets go, a couple of tiles run, and the finder is still there
  const steps = s.history; await p.evaluate(() => scrollTo(0, 1500)); await p.waitForTimeout(1500);
  s = await st(p); assert.equal(s.stage, false, 'the stage at rest out of sight'); assert.equal(s.live, 2, 'two tiles running'); assert.ok(await p.evaluate(() => document.querySelector('.finder').getBoundingClientRect().top === 0), 'the finder stays');
  for (let y = 1500; y < 4500; y += 400) { await p.evaluate((v) => scrollTo(0, v), y); await p.waitForTimeout(120); assert.ok((await st(p)).frames <= 3, 'never many at once'); }
  await p.waitForTimeout(900); assert.equal((await st(p)).history, steps, 'and none of it is a step in the history');
  // a kind
  await p.tap('.chip[data-kind=Build]'); await p.waitForTimeout(200);
  assert.deepEqual((await shown(p)).sort(), EXPERIMENTS.filter((e) => e.group === 'Build').map((e) => e.id).sort(), 'a kind shows its own'); assert.equal((await st(p)).url, '?kind=Build');
  // one opened, over the page (hidden there, it once opened to nothing), its neighbours, its other ways in
  const [first, second] = await shown(p); await p.tap(`.tile[data-id=${first}]`); await p.waitForTimeout(300);
  const box = await p.evaluate(() => { const r = document.querySelector('#stage').getBoundingClientRect(), e = document.elementFromPoint(innerWidth / 2, 200); return { h: r.height, w: r.width, top: !!e && !!e.closest('#stage') }; });
  assert.deepEqual(box, { h: 844, w: 390, top: true }, 'it fills the screen, on top');
  s = await st(p); assert.ok(s.over && s.on === first && s.live === 0 && s.stage, 'it alone runs'); assert.equal(s.url, `?kind=Build&x=${first}`);
  await p.tap('.next'); assert.equal((await st(p)).on, second, 'next is the next of the kind'); await p.tap('.prev'); assert.equal((await st(p)).on, first);
  const e = EXPERIMENTS.find((x) => x.id === first), way = e.presets.findIndex((w) => w.query);
  await p.tap(`.ways button:nth-child(${way + 1})`);
  assert.ok((await p.getAttribute('.screen iframe', 'src')).endsWith(`?preview&${e.presets[way].query}`), 'a way in is shown'); assert.equal(await p.getAttribute('.go', 'href'), `/${first}?${e.presets[way].query}`, 'and is what opens');
  assert.ok(await p.evaluate(() => { const r = document.querySelector('.go').getBoundingClientRect(); return r.top > 0 && r.bottom <= innerHeight; }), 'open is on the screen');
  await p.goBack(); await p.waitForTimeout(300); s = await st(p); assert.ok(!s.over && s.url === '?kind=Build', 'back closes it, and keeps the kind'); assert.equal(s.stage, false, 'and nothing runs on out of sight');
  // swiped
  await p.tap(`.tile[data-id=${first}]`); await p.waitForTimeout(200);
  await p.evaluate(() => { const o = document.querySelector('.through'), ev = (t, x) => o.dispatchEvent(new PointerEvent(t, { bubbles: true, clientX: x, clientY: 200 })); ev('pointerdown', 300); ev('pointerup', 120); });
  assert.equal((await st(p)).on, second, 'swiped to the next'); await p.tap('.shut'); s = await st(p); assert.ok(!s.over && s.url === '?kind=Build', 'closed'); 
  return p;
};
const finding = async () => {
  const p = await open('/', ...PHONE), find = (q) => p.evaluate((v) => window.__lab.search(v), q);
  // what someone would type, and what they'd be after (first, or among those found)
  const wants = { switchback: 'switchback', motocross: 'switchback', 'jelly': 'squishy', dumpling: 'squishy', dumplng: 'squishy', fencing: 'piste', lego: 'bricks', bees: 'meadow', 'the meadow': 'meadow', labrynth: 'labyrinth', 'i ching': 'changes', driving: 'drive', numbers: 'stillwater', cloud: 'cloudfold', 'mark': 'markovs', 'pebble': 'tactile' };
  for (const [q, id] of Object.entries(wants)) { const l = await find(q); assert.ok(l.slice(0, 3).includes(id), `“${q}” finds ${id} (${l.slice(0, 5)})`); }
  for (const e of EXPERIMENTS) assert.equal((await find(e.title))[0], e.id, `its own name finds ${e.id} first`);
  assert.deepEqual(await find('zzxqv'), []);
  await p.fill('#q', 'for children'); await p.waitForTimeout(200); const kids = await shown(p); assert.ok(kids.includes('stillwater') && kids.includes('rescue') && kids.length < 15, `for children: ${kids}`);
  assert.equal(new Set(kids).size, kids.length); assert.ok(!(await st(p)).stage, 'the stage makes way');
  await p.tap('.chip[data-kind=Wander]'); await p.waitForTimeout(100); assert.deepEqual(await shown(p), ['stillwater'], 'within a kind'); assert.match(await p.textContent('.found'), /in Wander.*look in all/);
  await p.tap('.found button'); assert.equal((await shown(p)).length, kids.length, 'and all again');
  await p.tap('.found button'); await p.waitForTimeout(100); assert.equal((await shown(p)).length, EXPERIMENTS.length, 'cleared');
  assert.deepEqual(await shown(p), groups().flatMap((g) => g.experiments.map((e) => e.id)), 'every tile back in its place');
  // a tag, tapped, finds the others with it
  await p.tap('.tile[data-id=volley]'); await p.waitForTimeout(200); await p.locator('.tags button', { hasText: 'physics' }).tap(); await p.waitForTimeout(200);
  const s = await st(p); assert.ok(!s.over && s.url === '?q=physics', `a tag searches (${s.url})`); assert.ok((await shown(p)).includes('marbles'));
};
const links = async () => {
  const p = await open('/?q=wood&x=mistwood', ...PHONE); await p.waitForTimeout(300); let s = await st(p); assert.ok(s.over && s.on === 'mistwood', 'a link to one opens it'); assert.equal(await p.inputValue('#q'), 'wood');
  await p.tap('.go'); await p.waitForTimeout(400); await p.goBack(); await p.waitForTimeout(500); s = await st(p); assert.ok(s.over && s.on === 'mistwood', 'and back from it comes back to it');
  await p.tap('.shut'); await p.tap('.found button'); await p.tap('.chip[data-kind=Recent]'); await p.waitForTimeout(100); assert.deepEqual(await shown(p), ['mistwood'], 'the one opened is among the recent');
  { const k = await open('/?kind=Bench', ...PHONE); await k.waitForTimeout(200); assert.ok(await k.evaluate(() => document.querySelector('.chip[data-kind=Bench]').getBoundingClientRect().right <= innerWidth), 'a link to a kind has its tab in sight'); }
  // a script that never runs still leaves a page of links
  const q = await open('/', { width: 390, height: 844 }, { javaScriptEnabled: false }); assert.equal(await q.locator('.tile[href="/volley"]').count(), 1);
};
const desk = async () => {
  const p = await open('/', { width: 1280, height: 800 }); await p.waitForTimeout(300); await p.click('.tile[data-id=piste]'); await p.waitForTimeout(1500);
  let s = await st(p); assert.ok(!s.over && s.on === 'piste' && s.stage && s.live === 2, 'beside the tiles, not over them'); assert.equal(s.wide, 0);
  const see = () => p.evaluate(() => { const g = document.querySelector('.go').getBoundingClientRect(), v = document.querySelector('.screen').getBoundingClientRect(); return g.bottom <= innerHeight && v.top > 0 && v.height > 230; });
  assert.ok(await see(), 'the stage and its open button both in sight'); await p.evaluate(() => scrollTo(0, 1500)); await p.waitForTimeout(300); assert.ok(await see(), 'and still, further down');
  await p.fill('#q', 'sea'); await p.waitForTimeout(200); assert.ok((await st(p)).stage && await p.isVisible('.screen'), 'the stage stays while finding');
  const calm = await open('/', { width: 390, height: 844 }, { reducedMotion: 'reduce' }); await calm.waitForTimeout(1500); assert.equal((await st(calm)).frames, 0, 'nothing runs unasked where motion is unwelcome');
};
await Promise.all([phone(), finding(), links(), desk()]);
assert.deepEqual(errors, [], 'no errors on the page');
await browser.close(); lab.close();
console.log(`lab front page ok: ${EXPERIMENTS.length} experiments, ${cells.length} of them cells of their own`);
