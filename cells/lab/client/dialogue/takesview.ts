/**
 * The sheet's Takes tab: every generated take of the shot the film is on, from the takes ledger
 * (static/dialogue/takes.json, devtools/takes/ledger.mjs). For each: its verdict and lineage (what its retake changed),
 * the request as sent (settings, prompt, ordered inputs and where each came from), the job, the measures, the take
 * itself (the whole of it, or only the stretch cut G plays), and a draft retake: the request as it would be sent, edited
 * here, copied out; nothing is generated from the sheet.
 */
interface Input { role: string; mediaId: string; name: string | null; source: Record<string, unknown> & { kind: string }; stored: { key: string; sha256: string } | null }
interface Rec {
  id: string; index: number | null; shot: number; shots?: number[]; track?: string; lines?: string[]; what?: string; status: string | null; parent: number | null; change: string | null;
  request: { exactness: string; revisions: number; note: string | null; settings: Record<string, unknown>; prompt: string; inputs: Input[] };
  generation: { jobId: string | null; resultUrl: string | null } | null;
  outputs: { raw: { key: string; sha256: string } | null; playback: { file: string; what: string } | null } | null;
  measures: { secs: number; fps: number; frames: number; first: { edgesKept: number } | null; last: { edgesKept: number } | null; camera: { driftPx: number }; flicker: { worst: number }; turn: { from: number; to: number; degrees: number; faceFound: string } | null;
    tracks?: { frames: number; body: Record<string, number>; face: Record<string, number>; named: string; flags: string[]; file: string } | null } | null;
  speech: number | number[] | null;
  review: { verdict: string | null; cutSelection: string | null; motionReference: string };
  performance?: { take: string; what: string; by: string; into: string }[];
  edit: { fps: number; available: number[]; used: number[]; availableFrames: number[]; usedFrames: number[]; unused: string | null; anchors: { line: string; filmX: number; takeT: number; takeFrame: number }[] } | null;
  options: { name: string; url: string; entryFrame: number; why: string; cost: string | null; leadSecs: number; takesFrom: { shot: number; secs: number; keeps: number }; underLines: string[]; usedFrames: number[] }[];
}
let ledger: Promise<{ records: Rec[] }> | null = null;
const load = (): Promise<{ records: Rec[] }> => (ledger ??= fetch((document.documentElement.dataset.assets ?? '') + 'takes.json').then((r) => r.json()));

function h(tag: string, cls = '', text = ''): HTMLElement { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
function dl(rows: [string, string | null | undefined][]) {
  const d = h('dl');
  for (const [k, v] of rows) { if (v === undefined) continue; d.append(h('dt', '', k), h('dd', '', v === null || v === '' ? '—' : v)); }
  return d;
}
const ORDER: Record<string, number> = { winner: 0, provisional: 1, select: 2, alternate: 3, test: 4, superseded: 5, rejected: 6, refused: 7, skipped: 8, alt: 9, pending: 10 };
const LABEL: Record<string, string> = { alt: 'the alternate run (3 December: black and white, long takes, the redesigned cast)', pending: 'still generating', select: 'selected for another assembly', alternate: 'an alternate', refused: 'refused by moderation', winner: 'in the film', provisional: 'in the film, provisionally', superseded: 'superseded', rejected: 'rejected', skipped: 'never generated (skipped)', test: 'a test' };
function where(i: Input): string {
  const s = i.source;
  if (s.kind === 'render') return `render of shot ${s.shot} at ${s.u} of it, ${s.cards ? 'with the cards' : 'blocked out (cards off)'}, commit ${s.commit}`;
  if (s.kind === 'card') return `card ${s.file}`;
  if (s.kind === 'audio-guide') return `audio guide: ${(s.lines as string[]).join(' + ')}, padded to ${s.pad} s`;
  return 'unknown';
}
/** sentences in b that aren't in a: what a retake's prompt added */
function added(a: string, b: string) {
  const sa = new Set(a.split(/(?<=[.!?])\s+/));
  return b.split(/(?<=[.!?])\s+/).filter((x) => !sa.has(x));
}

function card(r: Rec, all: Rec[]): HTMLElement {
  const c = h('div', 'card take');
  const parent = r.parent !== null ? all.find((x) => x.index === r.parent) : undefined;
  c.append(h('h4', '', `${r.id} · ${LABEL[r.status ?? ''] ?? r.status ?? '—'}${parent ? ` · retake of ${parent.id}` : ''}`));
  if (r.what) c.append(h('p', 'lead', `${r.what}${r.shots && r.shots.length > 1 ? ` (covers shots ${r.shots.join(', ')})` : ''}`));
  if (r.lines?.length) c.append(h('p', 'script', r.lines.join('\n')));
  if (r.change) c.append(h('p', 'lead', `What changed: ${r.change}`));
  if (r.review.verdict) c.append(h('p', '', r.review.verdict));
  const pb = r.outputs?.playback;
  if (pb) {
    const v = h('video') as HTMLVideoElement;
    Object.assign(v, { muted: true, playsInline: true, controls: true, preload: 'metadata' });
    v.src = (document.documentElement.dataset.assets ?? '') + pb.file;
    const bar = h('div', 'takebar');
    const whole = h('button', '', 'Play the whole take');
    whole.onclick = () => { v.ontimeupdate = null; v.currentTime = 0; v.play().catch(() => {}); };
    bar.append(whole);
    // (a stretch in the take's own frames: from the centre of its first frame to the end of its last)
    const stretch = (label: string, [f0, f1]: number[], fps: number) => {
      const b = h('button', '', label);
      b.onclick = () => { v.currentTime = (f0 + 0.5) / fps; v.ontimeupdate = () => { if (v.currentTime >= (f1 + 1) / fps) { v.pause(); v.ontimeupdate = null; } }; v.play().catch(() => {}); };
      bar.append(b);
    };
    if (r.edit) stretch(`Play cut G's stretch (frames ${r.edit.usedFrames[0]}-${r.edit.usedFrames[1]})`, r.edit.usedFrames, r.edit.fps);
    for (const o of r.options ?? []) stretch(`Play the early start (frames ${o.usedFrames[0]}-${o.usedFrames[1]})`, o.usedFrames, r.edit?.fps ?? 24);
    c.append(v, bar);
  }
  const s = r.request.settings;
  c.append(dl([
    ['Request', `${r.request.exactness}${r.request.revisions > 1 ? ` (written ${r.request.revisions} times; the last is shown)` : ''}`],
    ['Settings', `${s.model}, ${s.mode ?? ''} ${s.resolution ?? ''}, ${s.duration} s, audio ${s.generate_audio ? 'on' : 'off'}`],
    ['Job', r.generation?.jobId ?? null],
    ['Measures', r.measures ? `${r.measures.frames} frames at ${r.measures.fps} fps; drift ${r.measures.camera.driftPx} px; edges kept ${r.measures.first?.edgesKept ?? '—'} at the start, ${r.measures.last?.edgesKept ?? '— (no end frame)'} at the end; flicker ${r.measures.flicker.worst}` : undefined],
    ['Pose tracked', r.measures?.tracks ? (() => { const k = r.measures!.tracks!; return `of ${k.frames} frames: William's body in ${k.body.william}, face in ${k.face.william}; the Stranger's body in ${k.body.stranger}, face in ${k.face.stranger} (named by ${k.named})${k.flags.length ? `; ${k.flags.join('; ')}` : ''}. ${k.file}`; })() : undefined],
    ['Biggest head turn', r.measures?.turn ? `frames ${r.measures.turn.from}-${r.measures.turn.to}, ${r.measures.turn.degrees}° (face found in ${r.measures.turn.faceFound})${r.edit && r.measures.turn.to < r.edit.usedFrames[0] ? '; before cut G enters, so not shown' : ''}` : undefined],
    ['Speech', r.speech === null ? undefined : `generated onset${Array.isArray(r.speech) ? 's' : ''} ${Array.isArray(r.speech) ? r.speech.join(', ') : r.speech} s`],
    ['Edit', r.edit ? `cut G plays frames ${r.edit.usedFrames[0]}-${r.edit.usedFrames[1]} of 0-${r.edit.availableFrames[1]} (${r.edit.used[0]}-${r.edit.used[1]} s)${r.edit.anchors.length ? `; lips anchored at frame${r.edit.anchors.length > 1 ? 's' : ''} ${r.edit.anchors.map((a) => a.takeFrame).join(', ')}` : ''}${r.edit.unused ? `; ${r.edit.unused}` : ''}` : undefined],
    ...(r.options ?? []).map((o) => [`Option: ${o.name}`, `enter at frame ${o.entryFrame}, ${o.leadSecs} s sooner, taken from the end of shot ${o.takesFrom.shot} (which keeps ${o.takesFrom.keeps} s)${o.underLines.length ? `; the picture changes under "${o.underLines.join('", "')}"` : ''}. ${o.why}${o.cost ? ` The cost: ${o.cost}` : ''}`] as [string, string]),
    ['Motion reference', r.review.motionReference],
    ...(r.performance ?? []).map((p) => [`Derived: ${p.take}`, `${p.what} (${p.by} → ${p.into})`] as [string, string]),
  ]));
  for (const o of r.options ?? []) {
    const a = h('a', 'try', `Watch the film with shot ${r.shot} ${o.name.replace("starts", "starting")}`) as HTMLAnchorElement;
    a.href = `${location.pathname}${o.url}&sheet=takes`;
    c.append(a);
  }
  const det = h('details'); det.append(h('summary', '', 'The prompt and inputs as sent'));
  det.append(h('p', 'script', r.request.prompt));
  if (parent) {
    const add = added(parent.request.prompt, r.request.prompt);
    const was = new Set(parent.request.inputs.map((i) => i.mediaId)), now = new Set(r.request.inputs.map((i) => i.mediaId));
    const inAdd = r.request.inputs.filter((i) => !was.has(i.mediaId)).map((i) => i.name), inDrop = parent.request.inputs.filter((i) => !now.has(i.mediaId)).map((i) => i.name);
    det.append(h('h4', '', `Against ${parent.id}`), dl([
      ['Inputs added', inAdd.join(', ') || 'none'], ['Inputs dropped', inDrop.join(', ') || 'none'],
      ['Prompt sentences dropped', added(r.request.prompt, parent.request.prompt).join('\n') || 'none'],
      ['Prompt sentences added (a reworded sentence shows as dropped, then added)', add.length ? add.join('\n') : 'none'],
    ]));
  }
  det.append(dl(r.request.inputs.map((i, k) => [`${k + 1}. ${i.role.replace('_', ' ')}`, `${i.name ?? i.mediaId}: ${where(i)}${i.stored ? `\nstored ${i.stored.key}` : ''}`] as [string, string])));
  c.append(det);
  const fork = h('details'); fork.append(h('summary', '', 'Draft a retake (nothing is generated from here)'));
  const ta = h('textarea', 'draft') as HTMLTextAreaElement;
  const req = { model: s.model, ...s, prompt: r.request.prompt, medias: r.request.inputs.map((i) => ({ role: i.role, value: i.mediaId })) };
  ta.value = JSON.stringify(req, null, 1);
  const copy = h('button', '', 'Copy the request');
  copy.onclick = () => navigator.clipboard?.writeText(ta.value);
  fork.append(h('p', 'lead', `A draft from ${r.id}: edit it, then copy it to the generation queue. It isn't a take until someone generates it.`), ta, copy);
  c.append(fork);
  return c;
}

export function takesView(shot: number): HTMLElement {
  const v = h('div');
  v.append(h('h3', '', `Shot ${shot}: generated takes`), h('p', 'lead', 'Loading the takes ledger…'));
  load().then((L) => {
    const rs = L.records.filter((r) => r.shot === shot || r.shots?.includes(shot)).sort((a, b) => (ORDER[a.status ?? ''] ?? 9) - (ORDER[b.status ?? ''] ?? 9) || (a.index ?? 999) - (b.index ?? 999));
    v.replaceChildren(h('h3', '', `Shot ${shot}: generated takes`));
    if (!rs.length) { v.append(h('p', 'lead', 'No generated takes of this shot yet.')); return; }
    v.append(h('p', 'lead', `${rs.length} take${rs.length > 1 ? 's' : ''}, from the takes ledger (static/dialogue/takes.json). The one in the film first.`));
    for (const r of rs) v.append(card(r, L.records));
  }).catch((e) => { console.error('takes view', e); v.replaceChildren(h('p', 'lead', `The takes ledger could not be shown: ${e instanceof Error ? e.message : String(e)}`)); });
  return v;
}
