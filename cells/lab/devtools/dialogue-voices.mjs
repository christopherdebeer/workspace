// A Dialogue: does the cast's recorded voice fit the cut? Every take of the cast (voices.json; default its `cast`,
// or --william= --stranger=) placed where the player places it, at its line's first cue in its own shot, and checked:
// matched to a cue at all, overlapping the next line (by more than 0.1 s), running past the cut (by more than
// 0.5 s: a line may carry a little over the cut into the next shot, an L-cut, as cut dialogue often does).
// (node cells/lab/devtools/dialogue-voices.mjs [--william=bob] [--stranger=brooks])
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
const opt = Object.fromEntries(process.argv.slice(2).map((a) => [a.slice(2).split('=')[0], a.split('=')[1]]));
globalThis.__dialogueRev = true;
const b = await build({ stdin: { contents: `export * from './shots';`, resolveDir: new URL('../client/dialogue/', import.meta.url).pathname, loader: 'ts' }, bundle: true, write: false, format: 'esm', platform: 'node' });
const M = await import('data:text/javascript;base64,' + Buffer.from(b.outputFiles[0].text).toString('base64'));
const V = JSON.parse(readFileSync(new URL('../static/dialogue/voices.json', import.meta.url)));
const words = (s) => s.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const cast = { william: (opt.william ?? V.cast?.william ?? '').toLowerCase(), stranger: (opt.stranger ?? V.cast?.stranger ?? '').toLowerCase(), announcer: (V.cast?.announcer ?? '').toLowerCase() };
const plan = [];
for (const t of V.takes) {
  if (t.voice.toLowerCase() !== cast[t.who]) continue;
  const who = t.who === 'announcer' ? 'TRAIN ANNOUNCEMENT' : t.who.toUpperCase();
  const c = M.CUES.find((x) => x.who === who && M.SHOTS[M.shotAt(x.from + 1e-3)].n === t.n && words(x.text) && words(t.text).startsWith(words(x.text)));
  const i = M.SHOTS.findIndex((s) => s.n === t.n);
  plan.push({ n: t.n, who: t.who, at: c?.from, end: c ? c.from + t.secs : null, text: t.text, secs: t.secs, shotEnd: M.STARTS[i] + M.SHOTS[i].secs });
}
plan.sort((a, b) => (a.at ?? 1e9) - (b.at ?? 1e9));
let issues = 0;
plan.forEach((p, i) => {
  const nx = plan[i + 1], over = nx && p.end > nx.at + 0.1 ? p.end - nx.at : 0, past = p.end > p.shotEnd + 0.5 ? p.end - p.shotEnd : 0;
  const bad = p.at === undefined || over || past; if (bad) issues++;
  console.log(`${bad ? '✗' : ' '} ${String(p.n).padStart(2)} ${p.who.padEnd(9)} ${p.at === undefined ? 'unmatched' : p.at.toFixed(2).padStart(6)} +${p.secs.toFixed(2)}${over ? `  overlaps the next line by ${over.toFixed(2)} s` : ''}${past ? `  runs ${past.toFixed(2)} s past the cut` : ''}  ${p.text.slice(0, 48)}`);
});
console.log(`${plan.length} takes for ${cast.william} and ${cast.stranger}: ${issues ? `${issues} don't fit` : 'all fit'} (the film ${M.TOTAL.toFixed(1)} s)`);
process.exit(issues ? 1 : 0);
