// Which housing and board the stage draws: the lists in the assets' simcap-models.json, or a file of one's own (a button, or
// dropped on the page). `?housing=` and `?board=` keep the choice in the address; a file of one's own stays on this page only.
import {parseModel, isBoard, compose} from './device-model.mjs';
import {openPuck} from './hand-render.mjs';
import {esc} from './shell.mjs';

const field = (k, label) => `<label class="field"><span>${label}</span><select data-device="${k}"><option value="">${k === 'housing' ? 'Puck.js case' : 'Puck.js v2.1a'}</option></select></label>`;
export const deviceFields = `<section class="device"><h3>Housing and board</h3><div class="grid2">${field('housing', 'Housing')}${field('board', 'Board')}</div>
  <div class="seg" role="group" aria-label="Your own model"><button type="button" data-act="model">Load a file…</button><button type="button" data-act="unmodel" hidden>Back to the lists</button></div><input type="file" accept=".glb,.stl" hidden>
  <p class="hint device-note" aria-live="polite"></p></section>`;
const drawn = (tray) => { const d = {data: new Float32Array(400000), offset: 0}; openPuck(d, [0, 0, 0], tray); return d.data.slice(0, d.offset); };

export function wireDevice({doc, sheetEl, stage, assets = ''}) {
  const box = sheetEl.querySelector('.device'); if (!box) return;
  const pick = {housing: box.querySelector('[data-device="housing"]'), board: box.querySelector('[data-device="board"]')}, note = box.querySelector('.device-note'), input = box.querySelector('input'), back = box.querySelector('[data-act="unmodel"]');
  const q = new URLSearchParams(location.search), chosen = {housing: q.get('housing') ?? '', board: q.get('board') ?? ''}, own = {housing: null, board: null}, loads = {};
  let lists = {housings: [], boards: []}, turn = 0;
  const entry = (k) => lists[k + 's'].find((m) => m.id === chosen[k]);
  const load = (file) => (loads[file] ??= fetch(assets + file).then(async (r) => { if (!r.ok) throw Error(`HTTP ${r.status}`); return parseModel(file, await r.arrayBuffer()); }).catch((e) => { delete loads[file]; throw Error(`${file}: ${e.message}`); }));
  async function show() {
    const id = ++turn, words = []; back.hidden = !own.housing && !own.board;
    try {
      const got = {};
      for (const k of ['housing', 'board']) {
        const m = entry(k); if (!own[k] && m) note.textContent = `loading ${m.name}…`;
        got[k] = own[k]?.model ?? (m ? await load(m.file) : null); if (own[k]) words.push(`${own[k].name}, as the ${k}.`); else if (m?.note) words.push(m.note);
      }
      if (id !== turn) return;
      stage.device(compose({...got, drawn}));
      if (got.housing && !got.housing.at.board_seat) words.push('It has no board_seat, so the board sits where the Puck’s does.');
      if (got.housing || got.board) words.push('Drawing only: the simulated sensor stays where the session has it. X-ray opens it.');
      note.textContent = words.join(' ');
      window.__simcapDevice = {...chosen, own: Object.keys(own).filter((k) => own[k]), ready: true};
    } catch (e) { if (id === turn) { note.textContent = e.message; stage.device(null); window.__simcapDevice = {error: e.message}; } }
  }
  function choose(k, v) {
    chosen[k] = v; own[k] = null; const u = new URL(location.href); if (v) u.searchParams.set(k, v); else u.searchParams.delete(k); history.replaceState(history.state, '', u); show();
  }
  async function take(file) {
    try { const model = parseModel(file.name, await file.arrayBuffer()), k = isBoard(model) ? 'board' : 'housing'; own[k] = {name: file.name, model}; await show(); }
    catch (e) { note.textContent = `${file.name}: ${e.message}`; }
  }
  for (const k of ['housing', 'board']) pick[k].onchange = () => choose(k, pick[k].value);
  box.querySelector('[data-act="model"]').onclick = () => input.click();
  input.onchange = async () => { for (const f of input.files) await take(f); input.value = ''; };
  back.onclick = () => { own.housing = own.board = null; show(); };
  doc.addEventListener('dragover', (e) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
  doc.addEventListener('drop', async (e) => { if (!e.dataTransfer?.files.length) return; e.preventDefault(); for (const f of e.dataTransfer.files) await take(f); });
  fetch(assets + 'simcap-models.json').then((r) => r.ok ? r.json() : Promise.reject(Error(`HTTP ${r.status}`))).then((l) => {
    lists = l; for (const k of ['housing', 'board']) { pick[k].insertAdjacentHTML('beforeend', l[k + 's'].map((m) => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('')); pick[k].value = entry(k) ? chosen[k] : (chosen[k] = ''); }
    if (chosen.housing || chosen.board) show();
  }).catch((e) => { note.textContent = `The lists did not load (${e.message}). A file of your own still works.`; });
}
