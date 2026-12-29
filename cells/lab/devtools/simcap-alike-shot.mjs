// The One sensor scene's look-alikes as one picture: the held hand, and the first three hands that give the same reading.
//   node devtools/simcap-alike-shot.mjs OUT.png [POSE=three]
import {createRequire} from 'node:module';
import {serveLab} from './lab-serve.mjs';
const {chromium} = createRequire('/')('playwright'), [out, pose = 'three'] = process.argv.slice(2);
const lab = await serveLab(), b = await chromium.launch({args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist']}), p = await b.newPage({viewport: {width: 390, height: 800}, deviceScaleFactor: 3});
await p.route(/fonts\.g/, (r) => r.abort()); await p.goto(`${lab.url}/simcap?view=single&pose=${pose}&alike=on&compare=truth`);
await p.waitForFunction(() => /look-alike 1/.test(document.querySelector('.status')?.textContent ?? ''), null, {timeout: 60000});
await p.addStyleTag({content: '#topbar,#scenebar,#legend,#sheet,#xr{visibility:hidden!important}'});
// (the hand's part of the picture: the forearm takes the rest)
let q; const shots = [], take = async (words) => shots.push([words, (await p.screenshot({clip: {x: 88, y: 118, width: 234, height: 351}})).toString('base64')]);
const mode = (m) => p.evaluate((v) => new Promise((r) => { document.querySelector(`[data-compare="${v}"]`).click(); setTimeout(r, 300); }), m);
await mode('truth'); await take('The hand held'); await mode('estimate');
for (const n of [1, 2, 3]) { await p.waitForFunction((k) => window.__simcap.alike === k, n, {timeout: 30000, polling: 50}); await p.waitForTimeout(350); await take(await p.evaluate(() => document.querySelector('.status').textContent.split(' · ').at(-1))); }
await p.unrouteAll(); await b.newContext({deviceScaleFactor: 2}).then(async (c) => { q = await c.newPage(); }); await q.setViewportSize({width: 720, height: 1202});
await q.setContent(`<body style="margin:0;zoom:1;background:#0b0f11;color:#e8eeea;font:15px 'DejaVu Sans',sans-serif;display:grid;grid-template-columns:1fr 1fr;gap:2px">${shots.map(([t, s], i) => `<figure style="margin:0;position:relative;height:600px;overflow:hidden"><img src="data:image/png;base64,${s}" style="width:360px;display:block;margin-top:0"><figcaption style="position:absolute;left:14px;bottom:14px"><b>${i ? `Look-alike ${i}` : t}</b><br><span style="color:#a9b6b0">${i ? `same reading, ${t}` : 'three fingers up'}</span></figcaption></figure>`).join('')}</body>`);
await q.waitForTimeout(300); await q.screenshot({path: out}); await b.close(); lab.close(); console.log(out);
