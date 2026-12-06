// A Dialogue's generation run, written down before any of it is spent: one request per shot for an image-to-video
// model (start frame, end frame where the shot has one worth holding, identity references), from the keyframes
// dialogue-keys.mjs rendered and the sheet's own columns (what we see, what's said). Each keyframe is graded from its
// Coverage pass: `ready` (the photographs and the cards hold the frame), `thin` (usable, the uncovered set will be
// invented) or `still` (a still has to be made first: the frame is mostly blockout). Writes <keys>/trial.json and
// <keys>/trial.md (the table), and keys.jpg, a contact sheet of every shot's start frame with its grade.
// (node cells/lab/devtools/dialogue-trial.mjs [keys dir])
import { build } from 'esbuild';
import { join } from 'node:path';
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const keys = process.argv[2] ?? new URL('./out/keys/', import.meta.url).pathname;
const dir = new URL('../client/dialogue/', import.meta.url).pathname;
globalThis.__dialogueRev = true;
const bundle = await build({ stdin: { contents: `export * from './shots'; export * from './revisions'; export * from './stills';`, resolveDir: dir, loader: 'ts' }, bundle: true, write: false, format: 'esm', platform: 'node' });
const M = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));
const { SHOTS } = M;
const K = JSON.parse(readFileSync(join(keys, 'keys.json'), 'utf8'));

// (the coverage of each keyframe, counted in Python: white seen, grey never photographed, blue left out)
const cov = JSON.parse(execFileSync('python3', ['-I', '-c', `
import json,sys
from PIL import Image
out={}
for f in sys.argv[1:]:
  im=Image.open(f).convert('RGB').resize((320,180)); s=g=b=0
  for r,gg,bb in im.getdata():
    if bb>150 and r<80 and gg<80: b+=1
    elif r>170: s+=1
    else: g+=1
  n=s+g+b; out[f.split('/')[-1]]={'seen':s/n,'unseen':g/n,'out':b/n}
print(json.dumps(out))`, ...K.shots.flatMap((s) => Object.values(s.keys).map((k) => join(keys, k.coverage)))], { encoding: 'utf8' }));

// (the stills made for the shots no plate holds, among the experiment's assets: start and, for 26, end)
const STILLS = M.STILLS;
// (every spoken line, as the captions take them: a line with no name goes on in the last speaker's voice, a bare
// "..." or "(beat)" is a pause held in the line; earlier this kept only lines that open with a name, and dropped
// 16's "It's better when it's all over.", the turn of that scene)
const lines = (s) => {
  const out = [];
  let who = '';
  for (const raw of s.says) {
    const l = raw.trim(), m = /^([A-Z][A-Z ]*[A-Z]):\s*(.*)$/.exec(l);
    if (m) { who = m[1]; out.push(`${who}: ${m[2]}`); continue; }
    if (!who) continue;
    if (l === '...' || l === '(beat)') { out.push(`(${who === 'WILLIAM' ? 'William' : 'the Stranger'} pauses)`); continue; }
    out.push(`${who}: ${l}`);
  }
  return out;
};
const grade = (k, s) => {
  const c = cov[k.coverage], set = c.seen + c.unseen;
  // (a shot of people is held by its cards: none for its subject means blockout where the face should be)
  const subjects = k.subjects.filter((x) => (x.inFrame ?? true) && (x.who === 'william' || x.who === 'stranger'));
  const faceless = subjects.length > 0 && k.cards.length === 0;
  const held = set > 0.05 ? c.seen / set : 1;
  // (an insert has no plate to hold it; in the glass the cards are faint over blockout reflections, not a picture)
  if (s.setup === 'Insert' || s.setup === 'Reflection' || faceless || held < 0.6) return 'still';
  return held < 0.85 || subjects.length > k.cards.length ? 'thin' : 'ready';
};
const plan = K.shots.map((s) => {
  const sh = SHOTS.find((x) => x.n === s.n);
  const still = STILLS[s.n];
  const g = still ? { start: 'made', end: still[1] ? 'made' : 'still' } : { start: grade(s.keys.start, s), end: grade(s.keys.end, s) };
  // (an end frame only where it differs from the start: the turn, the push-in, the moves)
  const moves = /to|push|turn|stands|sits|walk|leav/i.test(`${sh.camera} ${sh.see} ${sh.size}`);
  const secs = Math.max(4, Math.ceil(sh.secs));
  const said = lines(sh);
  return {
    n: s.n, cam: s.cam, mm: sh.mm, setup: s.setup, size: s.size, secs: sh.secs, generate: secs,
    grade: g, cards: [...new Set([...s.keys.start.cards, ...s.keys.end.cards])],
    coverage: { start: cov[s.keys.start.coverage], end: cov[s.keys.end.coverage] },
    medias: still ? { start_image: `static/dialogue/${still[0]}`, ...(still[1] ? { end_image: `static/dialogue/${still[1]}` } : {}) }
      : { start_image: s.keys.start.file, ...(moves ? { end_image: s.keys.end.file } : {}) },
    lines: said,
    prompt: [`Locked camera on a ${sh.mm}mm lens${/push/i.test(sh.camera) ? ', slow push in' : ''}; night train carriage, real interior, nothing in the set changes.`,
      sh.see, said.length ? `Dialogue: ${said.join(' ')}` : '', s.n === 26 ? '' : 'The carriage rides gently: a faint sway and vibration in the frame, the men swaying slightly with it.', 'Restrained, realistic performance; no cuts.'].filter(Boolean).join(' '),
  };
});
writeFileSync(join(keys, 'trial.json'), `${JSON.stringify({ made: new Date().toISOString(), shots: plan }, null, 1)}\n`);
const pct = (x) => `${Math.round(x * 100)}%`;
writeFileSync(join(keys, 'trial.md'), ['| shot | cam | setup | secs (gen) | start | end | cards | set seen |', '|---|---|---|---|---|---|---|---|',
  ...plan.map((p) => `| ${p.n} | ${p.cam} ${p.mm}mm | ${p.setup} | ${p.secs} (${p.generate}) | ${p.grade.start} | ${p.medias.end_image ? p.grade.end : '·'} | ${p.cards.join(', ') || '—'} | ${pct(p.coverage.start.seen / Math.max(1e-6, p.coverage.start.seen + p.coverage.start.unseen))} |`)].join('\n') + '\n');
// (the contact sheet: each start frame small, its grade written on it)
execFileSync('python3', ['-I', '-c', `
import json,sys
from PIL import Image,ImageDraw
k,plan=sys.argv[1],json.load(open(sys.argv[2]))['shots']
W,H,C=320,180,6; R=(len(plan)+C-1)//C; sheet=Image.new('RGB',(W*C,H*R),(0,0,0)); d=ImageDraw.Draw(sheet)
col={'ready':(80,200,120),'made':(80,160,230),'thin':(240,180,40),'still':(230,70,60)}
for i,p in enumerate(plan):
  x,y=(i%C)*W,(i//C)*H; f=p['medias']['start_image']; sheet.paste(Image.open((sys.argv[3]+'/'+f) if f.startswith('static/') else (k+'/'+f)).convert('RGB').resize((W,H)),(x,y))
  d.rectangle([x,y,x+W-1,y+22],fill=(0,0,0)); d.text((x+6,y+5),f"{p['n']} {p['cam']} {p['setup']}",fill=(255,255,255))
  d.rectangle([x+W-60,y,x+W-1,y+22],fill=col[p['grade']['start']]); d.text((x+W-54,y+5),p['grade']['start'],fill=(0,0,0))
sheet.save(k+'/keys.jpg',quality=88)`, keys, join(keys, 'trial.json'), new URL('..', import.meta.url).pathname]);
const n = (g) => plan.filter((p) => p.grade.start === g).length;
console.log(`${plan.length} shots: ${n('made')} made, ${n('ready')} ready, ${n('thin')} thin, ${n('still')} need a still first → ${keys}trial.md, keys.jpg`);
