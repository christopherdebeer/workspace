const { chromium } = require('/opt/node22/lib/node_modules/playwright');
const fs = require('fs');
const OUT = process.argv[2];
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  p.on('pageerror', e => console.log('pageerror', e.message));
  // LOCAL=1: serve the app's modules from this checkout (static/depth-splats/*.js) instead of the deployed ones
  const SRC = process.env.LOCAL && process.env.LOCAL !== '1' ? process.env.LOCAL : require('path').join(__dirname, '../../static/depth-splats');
  const local = (url) => { const f = new URL(url).pathname.split('/').pop(); return process.env.LOCAL && url.includes('depth-splats') && fs.existsSync(`${SRC}/${f}`) ? fs.readFileSync(`${SRC}/${f}`, 'utf8') : null; };
  if (process.env.LOCAL) await p.route('**/*.js*', async (r) => { const t = local(r.request().url()); if (t == null || r.request().url().includes('studio.js')) return r.fallback(); await r.fulfill({ body: t, contentType: 'text/javascript' }); });
  await p.route('**/studio.js*', async (r) => { const res = await r.fetch(); let t = local(r.request().url()) ?? await res.text(); t = t.replace('function select(o) {', 'function select(o) { window.__ds = { items: () => items, labels: () => labels };'); await r.fulfill({ response: res, body: t, headers: { ...res.headers(), 'content-type': 'text/javascript' } }); });
  await p.goto(`https://c15r-lab.on.parc.land/depth-splats?z=${Date.now()}`); await p.waitForTimeout(6000);
  await p.getByText('Play Goldberg A').first().click(); await p.waitForTimeout(8000);
  const t0 = Date.now(); await p.click('#watch');
  let last = '';
  for (let i = 0; i < 240; i++) {
    await p.waitForTimeout(10000);
    const m = await p.locator('#msg').textContent();
    if (m !== last) { console.log(((Date.now() - t0) / 1000).toFixed(0) + 's', m.slice(0, 160)); last = m; }
    if (/surfaces ·|rror|failed/i.test(m)) break;
  }
  const n = await p.evaluate(() => { const it = window.__ds.items(); window.__g = it.filter(o => o.group === it[it.length - 1].group && o.kind === 'observed'); return window.__g.length; });
  const b64 = (a) => Buffer.from(a).toString('base64');
  const meta = { labels: await p.evaluate(() => window.__ds.labels().map(l => ({ name: l.name, object: !!l.object, cls: l.cls || null, merged: !!l.merged }))), frames: [] };
  for (let f = 0; f < n; f++) {
    const d = await p.evaluate(async (f) => {
      const o = window.__g[f], enc = (a) => { let s = ''; const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
      const grab = (W, H) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.drawImage(o.im, 0, 0, W, H); return g.getImageData(0, 0, W, H).data; };
      return { name: o.name, frame: o.sourceFrame, w: o.w, h: o.h, aspect: o.aspect, pose: o.pose, fit: o.fit, imw: o.im.width, imh: o.im.height,
        z: enc(o.z), photoZ: enc(o.photoZ), valid: enc(o.valid), m: enc(o.m), support: enc(o.support), violations: enc(o.violations), rgb: enc(grab(o.w, o.h)), rgb2: enc(grab(2 * o.w, 2 * o.h)) };
    }, f);
    for (const k of ['z', 'photoZ', 'valid', 'm', 'support', 'violations', 'rgb', 'rgb2']) { fs.writeFileSync(`${OUT}/${f}.${k}`, Buffer.from(d[k], 'base64')); delete d[k]; }
    meta.frames.push(d);
  }
  fs.writeFileSync(`${OUT}/meta.json`, JSON.stringify(meta));
  console.log('exported', n);
  await b.close();
})();
