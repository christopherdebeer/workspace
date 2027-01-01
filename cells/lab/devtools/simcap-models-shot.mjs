// The One sensor scene with a housing and a board loaded, as pictures.
//   node devtools/simcap-models-shot.mjs OUTDIR 'housing=rev3-screw&board=r3c' [closed|open] [palm|side|home] [NAME]
import {createRequire} from 'node:module';
import {serveLab} from './lab-serve.mjs';
const {chromium} = createRequire('/')('playwright'), [dir, query, state = 'closed', view = 'palm', name = 'shot'] = process.argv.slice(2);
const lab = await serveLab(), b = await chromium.launch({args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist']}), p = await b.newPage({viewport: {width: 900, height: 900}, deviceScaleFactor: 2}), errs = [];
p.on('pageerror', (e) => errs.push(e.message)); await p.route(/fonts\.g/, (r) => r.abort()); await p.goto(`${lab.url}/simcap?compare=truth&${query}`);
await p.waitForFunction(() => window.__simcapDevice && document.querySelector('.device-note').textContent !== '' && !document.body.classList.contains('booting'), null, {timeout: 90000});
await p.evaluate(([s, v]) => { const x = document.querySelector('#scenebar [data-toggle="xray"]'); if ((x.getAttribute('aria-pressed') === 'true') !== (s === 'open')) x.click(); document.querySelector('.play')?.click(); document.querySelector(`#scenebar [data-view="${v}"]`).click(); }, [state, view]);
await p.waitForTimeout(1500); console.log(JSON.stringify(await p.evaluate(() => window.__simcapDevice)), await p.evaluate(() => document.querySelector('.device-note').textContent), errs);
await p.screenshot({path: `${dir}/${name}.png`}); await b.close(); lab.close();
