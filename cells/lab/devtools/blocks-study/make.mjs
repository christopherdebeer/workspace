// A study, not part of the live page: the cliff demo's plain blocks made into a village of real parts under gathered light
// (node cells/lab/devtools/blocks-study/make.mjs [out.html]). kit.js, the parts; village.js, what each block is made into,
// by Blocks' own reading of buildings; live.js, the light and the hand; shell.html, the page round them.
import { build } from 'esbuild';
import { writeFileSync, readFileSync } from 'node:fs';
const here = new URL('.', import.meta.url).pathname, blocks = here + '../../client/blocks/', out = process.argv[2] ?? here + '../out/blocks-study.html';
const alias = Object.fromEntries(['world', 'rules', 'demos'].map((n) => [`@blocks/${n}`, `${blocks}${n}.ts`]));
const o = await build({ entryPoints: [here + 'live.js'], bundle: true, write: false, format: 'iife', alias });
const code = o.outputFiles[0].text.replace(/<\/script/g, '<\\/script');
// (the first words are drawn before the work begins; and if it can't be drawn, it says why)
const wrap = `requestAnimationFrame(()=>setTimeout(()=>{try{${code}}catch(e){const w=document.getElementById('wait');w.hidden=false;w.textContent='It could not be drawn here: '+String(e.message||e).slice(0,300);}},30));`;
writeFileSync(out, readFileSync(here + 'shell.html', 'utf8').replace('/*CODE*/', () => wrap));
console.log(out);
