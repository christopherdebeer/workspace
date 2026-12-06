// The takes ledger: static/dialogue/takes.json, one record per generation request and its take (plan-takes.md, part 2).
// Built from what the trial run left: the requests as the code session wrote them (session-extract.json, recovered
// from its transcript by from-session.py; the gen session submitted each exactly as written, with the board's
// `common` merged in), the first four from the hand-off (first-requests.md), the channel's facts (channel.json:
// job IDs, verdicts, notes), the media-ID map (media-ids.tsv), the stored copies (stored.jsonl), and the measures
// (measures.json). For each winner, the edit: which stretch of the take the film uses and where it falls in film time,
// worked out from the shot's span, its first line's cue and the take's speech onsets (as cut G plays it).
//   node cells/lab/devtools/takes/ledger.mjs
import { build } from 'esbuild';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
const here = (f) => new URL(f, import.meta.url);
const J = (f) => JSON.parse(readFileSync(here(f), 'utf8'));
const dir = new URL('../../client/dialogue/', import.meta.url).pathname;
const bundle = await build({ stdin: { contents: `export * from './shots'; export { clipX, cutG, leadsFrom, takeFrameAt } from './cut';`, resolveDir: dir, loader: 'ts' }, bundle: true, write: false, format: 'esm', platform: 'node', loader: { '.json': 'json' } });
const M = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));

const S = J('./session-extract.json'), C = J('./channel.json').facts, MEAS = J('./measures.json'), FILM = J('./film.json');
const ids = Object.fromEntries(readFileSync(here('./media-ids.tsv'), 'utf8').trim().split('\n').map((l) => l.split('\t')).map(([n, id]) => [id, n]));
const stored = Object.fromEntries(readFileSync(here('./stored.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)).map((r) => [r.key.split('/').pop().replace(/\.\w+$/, ''), r]));

// ─── the inputs: what each uploaded file is, and how to make it again ───
const RENDER_COMMIT = '849eabf';
// (round 2's frames, as rendered: shot, point of it, page settings; at the commit that queued them)
const R2_COMMIT = '8d7f635..745e652 (frames rendered as each request was written)';
const R2_FRAMES = { 13: { start: [1, 0.01, 'study=passenger&cut=p'], end: [1, 0.5, 'study=passenger&cut=p'] }, 14: { start: [1, 0.5, 'study=passenger&cut=p'], end: [1, 0.99, 'study=passenger&cut=p'] },
  15: { start: [1, 0.01, 'study=passenger&cut=p&open=pan'] }, 263: { start: [26, 0.01, 'study=passenger&cut=p'], end: [26, 0.5, 'study=passenger&cut=p'] }, 264: { start: [26, 0.5, 'study=passenger&cut=p'], end: [26, 0.98, 'study=passenger&cut=p'] },
  182: { start: [18, 0.02, 'cut=b'], end: [18, 0.98, 'cut=b'] }, 202: { start: [20, 0.02, 'cut=b'], end: [20, 0.98, 'cut=b'] }, 143: { start: [14, 0.02, 'cut=b&camfor=14:C2'], end: [14, 0.98, 'cut=b&camfor=14:C2'] },
  232: { start: [23, 0.05, 'cut=c&end=stay'], end: [23, 0.95, 'cut=c&end=stay'] }, 64: { start: [6, 0.01, ''], end: [6, 0.99, ''] }, 54: { start: [5, 0.02, ''], end: [5, 0.98, ''] }, 223: { start: [22, 0.02, ''], end: [22, 0.98, ''] } };
const AUDIO = {
  a08: { lines: ['vo-brooks-s08-6.mp3'], lead: 0.6, gap: 0, pad: 4 },
  a07: { lines: ['vo-bob-s07-3.mp3', 'vo-brooks-s07-4.mp3', 'vo-bob-s07-5.mp3'], pad: 14 },
  a10: { lines: ['vo-brooks-s10-8.mp3'], pad: 9 }, a11: { lines: ['vo-bob-s11-9.mp3'], pad: 4 }, a12: { lines: ['vo-brooks-s12-10.mp3'], pad: 4 },
  a15: { lines: ['vo-brooks-s15-14.mp3', 'vo-bob-s15-15.mp3', 'vo-brooks-s15-16.mp3', 'vo-bob-s15-17.mp3'], pad: 16 },
  a16: { lines: ['vo-brooks-s16-19.mp3'], pad: 7 }, a17: { lines: ['vo-bob-s17-20.mp3'], pad: 4 }, a18: { lines: ['vo-brooks-s18a-21.mp3'], pad: 10 },
  a19: { lines: ['vo-bob-s19-22.mp3'], pad: 4 }, a20: { lines: ['vo-brooks-s20-23.mp3'], pad: 5 },
};
function source(name) {
  let m;
  if ((m = /^([bk])(\d\d)-(start|end)$/.exec(name))) {
    const n = +m[2], end = m[3] === 'end';
    return { kind: 'render', shot: n, u: end ? (n === 22 ? 0.65 : 0.94) : 0.06, pass: 'projected', cards: m[1] === 'k', size: [1600, 900], commit: RENDER_COMMIT, tool: m[1] === 'b' ? 'devtools/takes/tools/block.mjs (asset requests for cards and the actor aborted)' : 'devtools/takes/tools/block.mjs (cards on)' };
  }
  if ((m = /^ref-(.+)$/.exec(name))) return { kind: 'card', file: `a-${m[1]}.webp` };
  // (round 2's frames: block.mjs with the page's settings for the assembly the take is for)
  if ((m = /^r2-(\d+)-(start|end)$/.exec(name))) { const r = R2_FRAMES[m[1]]?.[m[2]]; if (r) return { kind: 'render', shot: r[0], u: r[1], page: r[2] || '(the revised film)', pass: 'projected', cards: false, size: [1600, 900], commit: R2_COMMIT, tool: 'devtools/takes/tools/block.mjs (cards and the actor aborted), with the page settings given' }; }
  if (name === 'r2-163-start') return { kind: 'take-frame', take: 'g181', t: 0, tool: 'ffmpeg: the first frame of take 181 (the same C4 framing, William at the left edge)' };
  if (name === 'r2-265-start') return { kind: 'take-frame', take: 'g263', t: 14.5, tool: 'ffmpeg -ss 14.5 on the raw take (the last real frame before it turns back into the stand-in)' };
  if (name === 'a16b') return { kind: 'audio-guide', lines: ['vo-brooks-s16-19.mp3'], lead: 1.0, gap: 0, pad: 8, tool: 'ffmpeg: the line silence-trimmed, 1 s of silence before it, padded to 8 s' };
  if (AUDIO[name]) return { kind: 'audio-guide', lead: 0.5, gap: 0.45, ...AUDIO[name], tool: 'ffmpeg: each line silence-trimmed, in order, with the lead and gaps, padded to `pad` s' };
  return { kind: 'unknown' };
}
const input = (md) => {
  const name = ids[md.value] ?? null, st = name && stored[name];
  return { role: md.role, mediaId: md.value, name, source: name ? source(name) : { kind: 'unknown' }, stored: st ? { key: st.key, sha256: st.sha256, bytes: st.bytes } : null };
};

// ─── the first four, from the hand-off (exact media; the prompts of 62 and 52 composed as the hand-off said) ───
const H = readFileSync(here('./first-requests.md'), 'utf8');
const common0 = { model: 'seedance_2_5', mode: 'omni_reference', resolution: '720p', generate_audio: false, aspect_ratio: '16:9', use_unlim: true };
const first = {};
for (const blk of H.split('**Index ').slice(1)) {
  const idx = +blk.slice(0, blk.indexOf(':')), dur = +/\(duration (\d+)\)/.exec(blk)[1];
  const medias = [...blk.matchAll(/(start_image|end_image|image_references) `([0-9a-f-]{36})`/g)].map((x) => ({ role: x[1], value: x[2] }));
  for (const x of blk.matchAll(/, `([0-9a-f-]{36})` \(/g)) if (!medias.some((y) => y.value === x[1])) medias.push({ role: 'image_references', value: x[1] });
  const p = /- prompt: (.+)/.exec(blk)[1].trim();
  first[idx] = { duration: dur, medias, prompt: p };
}
for (const [a, b] of [[62, 61], [52, 51]]) {
  const plus = /plus: "(.+)"/.exec(first[a].prompt)[1];
  first[a].prompt = `${first[b].prompt} ${plus}`; first[a].composed = true;
}

// ─── job IDs: from the queue facts and the board, else from the messages ───
const jobOf = {};
for (const [k, f] of Object.entries(C)) {
  const v = f.value;
  if (k.startsWith('dialogue/gen/queue/') && v.job_id) jobOf[v.index] = v.job_id;
  if (k === 'dialogue/gen/board') for (const d of [...(v.done ?? []), ...(v.queue ?? [])]) if (d.job_id) jobOf[d.index] ??= d.job_id;
}
// (the gen session's messages name each job as it starts or finishes: "21 (shot 2) has finished: job …")
for (const [k, f] of Object.entries(C)) if (k.startsWith('dialogue/gen/msg/') && f.value?.from === 'gen')
  for (const m of String(f.value.body).matchAll(/\b(\d{2,3}) \((?:the )?shot[^)]*\)[^.:]*?:? job ([0-9a-f]{8}-[0-9a-f-]{27})/g)) jobOf[+m[1]] ??= m[2];
const sessionJobs = Object.entries(S.jobs).filter(([, j]) => j.seen >= '2026-12-02');
for (const [id, j] of sessionJobs) jobOf[j.index] ??= id;
const resultOf = { ...(S.resultUrls ?? {}), ...Object.fromEntries(sessionJobs.map(([id, j]) => [id, j.result_url])) };
for (const f of Object.values(C)) for (const r of [f.value?.result_url]) if (r) { const id = /_([0-9a-f-]{36})\.mp4/.exec(r)?.[1]; if (id) resultOf[id] ??= r; }
const skipped = new Set(Object.entries(C).filter(([k, f]) => k.startsWith('dialogue/gen/queue/') && /skip/i.test(f.value.status ?? '')).map(([, f]) => f.value.index));

// ─── verdicts: the channel's words, and the decisions (film.json: status, parent, what changed, cut use) ───
const V = { ...(C['dialogue/gen/verdicts']?.value?.verdicts ?? {}), ...(C['dialogue/gen/verdict-notes']?.value ?? {}) };
for (const d of C['dialogue/gen/board'].value.done ?? []) V[d.index] ??= d.verdict;

// ─── the edit: which stretch of the take the film plays (cut G's alignment), and where ───
const G = M.cutG();
const TRACKS = existsSync(new URL('./tracks/index.json', import.meta.url)) ? JSON.parse(readFileSync(new URL('./tracks/index.json', import.meta.url), 'utf8')) : {};
const TURNS = existsSync(new URL('./turns.json', import.meta.url)) ? JSON.parse(readFileSync(new URL('./turns.json', import.meta.url), 'utf8')) : {};
/** the stretch of the take a cut plays, in seconds and in the take's own frames (frame f shows from f/fps to (f+1)/fps) */
function editOf(cut, shot, secs, fps, frames) {
  const c = cut.clips.find((x) => x.n === shot); if (!c?.video) return null;
  const dur = c.src[1] - c.src[0];
  const at = (x) => M.takeFrameAt(c, x);
  const on = c.video.speech === undefined ? [] : Array.isArray(c.video.speech) ? c.video.speech : [c.video.speech];
  const cues = M.CUES.filter((k) => !k.sound && k.text && k.from >= c.src[0] - 1e-3 && k.from < c.src[1]);
  const pts = on.slice(0, cues.length).map((o, k) => [M.clipX(c, cues[k].from), o]);
  const r = (v) => Math.round(v * 100) / 100, last = frames - 1;
  const t0 = at(0).t, t1 = Math.min(at(dur).t, secs);
  const used = [r(t0), r(t1)], usedF = [Math.min(last, at(0).frame), Math.min(last, Math.ceil(t1 * fps - 1e-6) - 1)];
  return {
    cut: cut.id, file: c.video.file, film: { shot, src: c.src.map(r), secs: r(dur) },
    fps, available: [0, secs], availableFrames: [0, last], used, usedFrames: usedF,
    heldAtStart: r(Math.max(0, -(pts[0] ? pts[0][1] - pts[0][0] : 0))), heldAtEnd: r(Math.max(0, at(dur).t - secs)),
    anchors: pts.map(([x, o], k) => ({ line: cues[k].text.slice(0, 40), filmX: r(x), takeT: o, takeFrame: Math.floor(o * fps + 1e-6) })),
    unused: usedF[0] > 0 ? `frames 0-${usedF[0] - 1} (the first ${used[0]} s, before the film's entry point) are not shown` : null,
  };
}
/** the editorial options a take carries (film.json `lead`): the same take in the variant cut, and what it costs */
function optionsOf(shot, secs, fps, frames, lead) {
  if (!lead) return [];
  const L = M.leadsFrom(String(shot))[shot]; if (!L) return [];
  const cut = M.cutG({ [shot]: L }), e = editOf(cut, shot, secs, fps, frames), prev = cut.clips[cut.clips.findIndex((c) => c.n === shot) - 1];
  const r = (v) => Math.round(v * 100) / 100;
  const under = M.CUES.filter((k) => !k.sound && k.text && k.to > e.film.src[0] && k.from < G.clips.find((c) => c.n === shot).src[0]).map((k) => k.text.slice(0, 40));
  return [{ name: 'starts early', cut: 'g-turn', url: `?cut=g&lead=${shot}`, entryFrame: lead.frame, why: lead.why, cost: lead.cost ?? null, leadSecs: r(L), takesFrom: { shot: prev.n, secs: r(L), keeps: r(prev.src[1] - prev.src[0]) }, underLines: under, used: e.used, usedFrames: e.usedFrames }];
}
/** a take's biggest head turn (tools/turns.py: the largest face's yaw), in its own frames */
function turnOf(id) {
  const t = TURNS[id]; if (!t?.turn || t.found < t.frames / 2 || Math.abs(t.turn.degrees) < 10) return null;
  return { ...t.turn, fps: t.fps, faceFound: `${t.found}/${t.frames}`, what: 'biggest yaw change of the largest face within 0.75 s, if over 10° (in a two-shot, either man)' };
}

// ─── round 2 (round-2.json): each request written by the code session from an editorial observation, queued as a
// dialogue/gen/queue fact; the observation, choice, carry-through, change, judging assembly and closing sentence kept
const R2 = JSON.parse(readFileSync(new URL('./round-2.json', import.meta.url), 'utf8'));
const DIRECTION = ['from', 'observation', 'choice', 'cuts', 'reference', 'carry', 'change', 'judged', 'closes', 'reading'];
for (const r of R2.requests) S.requests[r.index] = [{ shot: r.shot, round: 2, at: R2.queuedAt, note: r.choice ?? null, params: { ...R2.common, ...r.params },
  direction: Object.fromEntries(DIRECTION.filter((k) => r[k] !== undefined).map((k) => [k, r[k]])) }];
const USED = new Set(['winner', 'provisional', 'select']);

// ─── the records ───
const indices = [...new Set([...Object.keys(first).map(Number), ...Object.keys(S.requests).map(Number)])].sort((a, b) => a - b);
const records = [];
for (const i of indices) {
  const rq = S.requests[i]?.at(-1), f = FILM[i] ?? {};
  const params = rq ? { ...S.common, ...rq.params } : { ...common0, duration: first[i].duration, medias: first[i].medias, prompt: first[i].prompt };
  const shot = rq?.shot ?? f.shot;
  const job = jobOf[i] ?? null, raw = stored[`g${i}`] ?? null, meas = MEAS[`g${i}`] ?? null;
  const { medias, prompt, ...settings } = params;
  records.push({
    id: `g${i}`, index: i, shot,
    status: skipped.has(i) ? 'skipped' : f.status ?? null,
    parent: f.parent ?? null, change: f.change ?? null,
    request: {
      exactness: rq ? 'exact: written by the code session; the gen session submitted it as written, `common` merged in' : first[i].composed ? 'reconstructed: media exact; the prompt composed from the hand-off ("the same as index N, plus: …")' : 'exact: the hand-off text, sent by hand',
      revisions: rq ? S.requests[i].length : 1, writtenAt: rq?.at ?? null, note: rq?.note ?? null, round: rq?.round ?? 1, direction: rq?.direction ?? null,
      settings, prompt, inputs: medias.map(input),
    },
    generation: skipped.has(i) ? null : { provider: 'higgsfield', jobId: job, resultUrl: job ? resultOf[job] ?? null : null, unlimited: true, seed: null, submittedVia: 'claude.ai session (Higgsfield connector), one job at a time' },
    outputs: skipped.has(i) || f.status === 'refused' ? null : { raw: raw ? { key: raw.key, sha256: raw.sha256, bytes: raw.bytes } : null, playback: USED.has(f.status) ? { file: `take-g${i}.mp4`, what: 'muted, re-encoded at 1280 for the film' } : { file: `take-g${i}.mp4`, what: 'muted reference copy at 960, for comparing in the sheet' } },
    measures: meas ? { ...meas, turn: turnOf(`g${i}`), tracks: TRACKS[`g${i}`] ? { ...TRACKS[`g${i}`], file: `devtools/takes/tracks/g${i}.json.gz`, by: 'devtools/takes/tools/track.py, then cast.py' } : null } : null, speech: f.speech ?? null,
    review: { verdict: f.verdict ?? V[i] ?? null, selectFor: f.selectFor ?? null, supersededBy: f.supersededBy ?? null, cutSelection: f.status ?? null, motionReference: f.motion ?? 'unassessed' },
    edit: f.status === 'winner' || f.status === 'provisional' ? editOf(G, shot, meas?.secs ?? settings.duration, meas?.fps ?? 24, meas?.frames ?? Math.round((meas?.secs ?? settings.duration) * 24)) : null,
    options: f.status === 'winner' || f.status === 'provisional' ? optionsOf(shot, meas?.secs ?? settings.duration, meas?.fps ?? 24, meas?.frames ?? 97, f.lead) : [],
    performance: f.performance ?? [],
    ...(f.until ? { until: f.until } : {}), ...(f.offset ? { offset: f.offset } : {}),
  });
}
// ─── the alternate run (alt-run.json): the director's own generations, made directly in Higgsfield, outside the
// queue: a separate track (ids x01..), each on the sheet shots it covers (several, for a long take)
const ALT = J('./alt-run.json');
for (const j of ALT.jobs) {
  const meas = MEAS[j.id] ?? null, raw = stored[j.id] ?? null;
  records.push({
    id: j.id, index: null, track: ALT.track, shot: j.shots[0], shots: j.shots, lines: j.lines, what: j.what,
    status: j.resultUrl ? 'alt' : 'pending', parent: null, change: null,
    request: { exactness: 'exact: read back from the account\'s generation history', revisions: 1, writtenAt: j.created, note: null, round: 'alt', direction: null,
      settings: { ...ALT.common, duration: j.duration, seed: j.seed }, prompt: j.prompt,
      inputs: j.medias.map((m) => ({ role: m.role, mediaId: m.id, name: m.id === ALT.identity.william.turnaround ? 'turnaround-william' : m.id === ALT.identity.stranger.turnaround ? 'turnaround-stranger' : m.id === ALT.identity.voices.william ? 'voice-william' : m.id === ALT.identity.voices.stranger ? 'voice-stranger' : null,
        source: { kind: 'alt-input', url: m.url, by: ALT.by }, stored: stored[m.id] ? { key: stored[m.id].key, sha256: stored[m.id].sha256, bytes: stored[m.id].bytes } : null })) },
    generation: { provider: 'higgsfield', jobId: j.job, resultUrl: j.resultUrl, unlimited: null, seed: j.seed, submittedVia: ALT.by + ', outside the queue' },
    outputs: j.resultUrl ? { raw: raw ? { key: raw.key, sha256: raw.sha256, bytes: raw.bytes } : null, playback: { file: `take-${j.id}.mp4`, what: 'muted viewing copy at 960 (its own voices are in the raw clip)' } } : null,
    measures: meas, speech: null, soundSegments: j.soundSegments ?? null,
    review: { verdict: j.firstLook ?? null, cutSelection: 'alt', motionReference: 'unassessed', selectFor: null, supersededBy: null },
    edit: null, options: [], performance: [],
  });
}
const doc = {
  about: 'A Dialogue: every generation request and its take (plan-takes.md, part 2). Built by devtools/takes/ledger.mjs. Fields left null were not recorded.',
  run: { provider: 'Higgsfield', trial: 'Ultra (unlimited, via the claude.ai session)', from: '2026-12-02T00:19Z', to: '2026-12-02T05:21Z', renderCommit: RENDER_COMMIT, channel: 'parc.land dialogue/gen/* (snapshot: devtools/takes/channel.json)' },
  records,
};
writeFileSync(new URL('../../static/dialogue/takes.json', import.meta.url), JSON.stringify(doc, null, 1) + '\n');
// (the player's share: cut G's take per shot, the winners (provisional ones included), derived here, never by hand)
const g = Object.fromEntries(records.filter((r) => r.status === 'winner' || r.status === 'provisional').sort((a, b) => a.shot - b.shot)
  .map((r) => [r.shot, { id: r.id, file: `take-${r.id}.mp4`, fps: r.measures?.fps ?? 24, ...(r.speech !== null ? { speech: r.speech } : {}), ...(FILM[r.index].lead ? { lead: FILM[r.index].lead } : {}), ...(r.until ? { until: r.until } : {}), ...(r.status === 'provisional' ? { provisional: true } : {}) }]));
// (and every other take an assembly may use: the selects for the study, cut B and C's endings, and the alternates, by id)
const alt = Object.fromEntries(records.filter((r) => ['select', 'alternate', 'winner'].includes(r.status)).map((r) => [r.id, { id: r.id, shot: r.shot, status: r.status, file: `take-${r.id}.mp4`, fps: r.measures?.fps ?? 24,
  ...(r.speech !== null ? { speech: r.speech } : {}), ...(r.offset ? { offset: r.offset } : {}), ...(r.review.selectFor ? { for: r.review.selectFor } : {}) }]));
writeFileSync(new URL('../../client/dialogue/takes-g.ts', import.meta.url), `/** Written by devtools/takes/ledger.mjs from the takes ledger: cut G's take per shot (default), and every take an assembly may use, by id (TAKES_BY_ID). Don't edit; edit film.json and rerun. */\nexport default ${JSON.stringify(g, null, 1)};\nexport const TAKES_BY_ID: Record<string, { id: string; shot: number; status: string; file: string; fps: number; speech?: number | number[]; offset?: number; for?: string[] }> = ${JSON.stringify(alt, null, 1)};\n`);
const n = (s) => records.filter((r) => r.status === s).length;
console.log(records.length, 'records:', ['winner', 'provisional', 'select', 'alternate', 'superseded', 'rejected', 'refused', 'skipped', 'test', 'alt', 'pending'].map((s) => `${s} ${n(s)}`).join(', '), '| no job id:', records.filter((r) => r.status !== 'skipped' && r.status !== 'pending' && !r.generation?.jobId).map((r) => r.id).join(' ') || 'none', '| no raw:', records.filter((r) => !['skipped', 'refused', 'pending'].includes(r.status) && !r.outputs?.raw).map((r) => r.id).join(' ') || 'none');
