// SIMCAP · Device: the bridge from the simulator to the prototype. The GAMBIT prototype streams over Web Bluetooth
// (gambit-ble.mjs); the camera gives an approximate finger pose (handcam.mjs), which drives the hand on the stage; both
// streams are recorded together, stamped with this page's clock, and saved as one JSON file. Nothing is estimated
// here yet: this view collects paired real data, from which the built device's geometry (puck position, rings,
// polarity) can be fitted (2026-12-19 real-setup note). The rings are drawn palmar, as on the built device.
import {handPose, synergy, LAYOUTS} from './pose.mjs';
import {rigDefaults} from './physics.mjs';
import {createStage} from './stage.mjs';
import {createSheet} from './sheet.mjs';
import {connectGambit, NAME_PREFIXES} from './gambit-ble.mjs';
import {deviceFields, wireDevice} from './device-picker.mjs';
import {startHandCam, applyZero, iOS} from './handcam.mjs';
import {esc, markNav, bootDone, compareSection, viewSection, wireControls} from './shell.mjs';

const SPAN = 10000;                                            // ms of field shown in the peek's trace
const AXES = ['#edb779', '#82cec4', '#a4a9ee'];
const FINGERS = ['thumb', 'index', 'middle', 'ring', 'little'];
const r3 = (v) => Math.round(v * 1000) / 1000;

// WebBLE (iOS) opens pages given as webble://host/path; the collector's firmware advertises the same scheme over NFC
const WEBBLE_STORE = 'https://apps.apple.com/app/webble/id1193531073';
const webbleURL = () => location.href.replace(/^https?:\/\//, 'webble://');

export function startDeviceStage(doc = document) {
  const $ = (s) => doc.querySelector(s), preview = new URLSearchParams(location.search).has('preview');
  markNav(doc, 'device');
  doc.title = 'SIMCAP · Device';
  $('#gl')?.setAttribute('aria-label', 'The hand as the camera sees it, with palmar rings and the palm sensor. Drag to orbit.');
  const stage = createStage($('#gl'), $('#xr'), {preview});
  if (!stage) { $('#nogl').hidden = false; bootDone(doc); return; }
  const opt = {compare: 'truth'};
  stage.compare('truth');

  const caps = {
    'Web Bluetooth': !!navigator.bluetooth, 'Camera': !!navigator.mediaDevices?.getUserMedia,
    'WebAssembly': typeof WebAssembly === 'object', 'Secure page': !!window.isSecureContext,
  };
  const sheetEl = $('#sheet');
  sheetEl.querySelector('.peek').innerHTML = `
    <div class="peekrow">
      <div class="title"><strong>Prototype</strong><span class="status" aria-live="polite">not connected</span></div>
      <div class="seg mini" role="group" aria-label="Device"><button type="button" data-act="connect">Connect</button><button type="button" data-act="camera">Camera</button><button type="button" data-act="record" disabled>Record</button></div>
    </div>
    <canvas class="signal" aria-label="Field X, Y and Z and its size over the last ten seconds"></canvas>`;
  sheetEl.querySelector('.body').innerHTML = `
    <section><h3>This browser</h3><p class="caps">${Object.entries(caps).map(([k, v]) => `<span class="chip">${v ? '✓' : '✗'} ${esc(k)}</span>`).join(' ')}</p>
      <p class="hint">${caps['Web Bluetooth'] ? '' : iOS ? `No Web Bluetooth in this browser. <a href="${esc(webbleURL())}">Open this page in WebBLE</a> (the app the GAMBIT collector uses) · <a href="${WEBBLE_STORE}" target="_blank" rel="noopener">get WebBLE</a>. ` : 'No Web Bluetooth here: on a computer or Android use Chrome or Edge; on iPhone, a Web Bluetooth browser app such as WebBLE. '}${caps.Camera ? '' : 'This browser gives pages no camera, so the camera pose is unavailable here; the device can still be recorded. '}</p></section>
    <section><h3>Device</h3><table><tbody class="dev"></tbody></table>
      <p class="hint">Looks for names starting ${NAME_PREFIXES.map(esc).join(', ')}. Field in the recorded board convention, µT; the sensor rails at 3 200 µT.</p></section>
    <section><h3>Camera</h3><div class="cam" hidden style="position:relative;max-width:320px"><video class="vid" playsinline muted style="width:100%;border-radius:10px"></video><canvas class="dots" style="position:absolute;inset:0;width:100%;height:100%"></canvas></div>
      <div class="grid2"><label class="field"><span>Camera</span><select class="facing"><option value="environment" selected>back</option><option value="user">front</option></select></label><label class="field"><span>Tracker runs on</span><select class="delegate"><option value="CPU"${iOS ? ' selected' : ''}>CPU</option><option value="GPU"${iOS ? '' : ' selected'}>GPU</option></select></label></div>
      <table><tbody class="fing"></tbody></table>
      <div class="seg" role="group" aria-label="Open-hand zero"><button type="button" data-act="zero" disabled>Zero (open hand)</button><button type="button" data-act="unzero" disabled>Clear zero</button></div>
      <p class="hint">Hold the hand flat, fingers straight and together, facing the camera, then press Zero: each joint is then read from that pose, which removes most of the tracker's open-hand offset (otherwise an open hand reads about 0.15–0.2). The pose comes from MediaPipe's hand landmarker, measured in the palm's own frame: each finger's bend at every joint and its spread, and the thumb's swing across the palm, lift out of it and tip bend. It is approximate, worst for fingers curled out of view. Loads about 22 MB the first time.</p></section>
    <section><h3>Recording</h3><p class="rec">nothing recorded</p>
      <div class="seg" role="group" aria-label="Recording"><button type="button" data-act="save" disabled>Save file</button><button type="button" data-act="copy" disabled>Copy JSON</button></div>
      <p class="hint">Device samples and camera frames, each stamped with this page's clock (ms) and the device's own. Saved as one JSON file for the lab's geometry fit.</p></section>
    ${compareSection}
    ${deviceFields}
    ${viewSection}
    <section class="about"><h3>What this is</h3>
      <p>The bridge from the simulator to the prototype. Connect the GAMBIT puck over Bluetooth and its magnetometer, gyro and accelerometer stream live; start the camera and the hand on the stage follows yours. Record both at once to get real field readings paired with an approximate finger pose, the data the simulator has never had. A first look at the real recordings found the built device unlike the simulated one: magnets on the palm side, the puck standing out from the palm, and fields 3–10× larger (<a href="/simcap/notes/2026-12-18-real-recordings">real recordings</a>, <a href="/simcap/notes/2026-12-19-real-setup">real set-up</a>). Paired recordings let its geometry be fitted, including which ring is on which finger.</p>
      <p class="links"><a href="/simcap/notes">Research notes</a> · <a href="/simcap/readme">README</a></p></section>`;

  const status = sheetEl.querySelector('.status'), signal = sheetEl.querySelector('.signal'), devT = sheetEl.querySelector('.dev');
  const camBox = sheetEl.querySelector('.cam'), video = sheetEl.querySelector('.vid'), dots = sheetEl.querySelector('.dots');
  const fingT = sheetEl.querySelector('.fing'), recP = sheetEl.querySelector('.rec');
  const btn = (k) => sheetEl.querySelector(`[data-act="${k}"]`);
  const sheet = preview ? null : createSheet(sheetEl, {topbar: $('#topbar'), onInsets: (v) => stage.insets(v), onState: () => queueMicrotask(draw)});
  if (preview) stage.insets({top: 0, right: 0, bottom: 0, left: 0});
  if (!preview) wireDevice({doc, sheetEl, stage, assets: doc.body.dataset.assets ?? ''});
  wireControls({doc, sheetEl, stage, opt, legend: $('#legend'), sync: () => {}, onScenario: () => {}, compare: false, legends: {truth: '<i class="sw truth"></i>camera pose'}});

  const rig = {...rigDefaults, side: 'palmar'};
  let dev = null, cam = null, hand = null, zero = null, rec = null, saved = null, note = null, noteUntil = 0;
  const say = (t, ms = 4000) => { note = t; noteUntil = performance.now() + ms; status.textContent = t; };
  const samples = [], st = {n: 0, rails: 0, battery: null, name: null};
  const showHand = () => stage.set({truth: {fingers: handPose(hand?.joints ?? synergy([0, 0, 0, 0, 0]), rig), sites: LAYOUTS.A}, estimate: null});
  showHand();

  function stats() {
    const now = performance.now(), recent = samples.filter((s) => s.hostT > now - 5000), dt = [];
    for (let i = 1; i < recent.length; i++) dt.push(recent[i].t - recent[i - 1].t);
    const med = dt.length ? [...dt].sort((a, b) => a - b)[dt.length >> 1] : 0, last = samples.at(-1);
    return {hz: recent.length / 5, gaps: med ? dt.filter((d) => d > 2 * med).length / dt.length : 0, last};
  }
  function draw() {
    const c = signal, dpr = window.devicePixelRatio || 1, W = c.clientWidth, H = c.clientHeight || 64;
    if (!W) return;
    c.width = W * dpr; c.height = H * dpr; const g = c.getContext('2d'); g.scale(dpr, dpr); g.clearRect(0, 0, W, H);
    const now = performance.now(), pts = samples.filter((s) => s.hostT > now - SPAN);
    if (!pts.length) { g.fillStyle = 'rgba(217,226,220,.45)'; g.font = '11px ui-monospace,monospace'; g.fillText(dev ? 'waiting for samples…' : 'connect the prototype to see its field', 8, H / 2 + 4); return; }
    const top = Math.max(100, ...pts.map((s) => Math.hypot(...s.mag))), x = (t) => W - (now - t) / SPAN * W, y = (v) => H / 2 - v / top * (H / 2 - 4);
    g.strokeStyle = 'rgba(217,226,220,.15)'; g.beginPath(); g.moveTo(0, H / 2); g.lineTo(W, H / 2); g.stroke();
    for (let a = 0; a < 4; a++) {
      g.strokeStyle = a < 3 ? AXES[a] : 'rgba(217,226,220,.7)'; g.lineWidth = a < 3 ? 1.2 : 1; g.beginPath();
      pts.forEach((s, i) => { const v = a < 3 ? s.mag[a] : Math.hypot(...s.mag); i ? g.lineTo(x(s.hostT), y(v)) : g.moveTo(x(s.hostT), y(v)); });
      g.stroke();
    }
    g.fillStyle = 'rgba(217,226,220,.6)'; g.font = '10px ui-monospace,monospace'; g.fillText(`±${top.toFixed(0)} µT`, 4, 11);
  }
  function panel() {
    const s = stats(), l = s.last;
    devT.innerHTML = [
      ['device', st.name ?? '—'], ['samples', `${st.n}${dev?.parser.rejected ? ` (${dev.parser.rejected} bytes skipped)` : ''}`],
      ['rate', l ? `${s.hz.toFixed(1)} Hz · ${(100 * s.gaps).toFixed(0)} % gaps` : '—'],
      ['field', l ? `${l.mag.map((v) => v.toFixed(0)).join(' / ')} µT · |B| ${Math.hypot(...l.mag).toFixed(0)}` : '—'],
      ['gyro', l ? `${l.gyro.map((v) => v.toFixed(0)).join(' / ')} °/s` : '—'],
      ['rail hits', String(st.rails)], ['battery', st.battery == null ? '—' : `${st.battery} %`],
    ].map(([k, v]) => `<tr><td class="rowname">${esc(k)}</td><td>${esc(v)}</td></tr>`).join('');
    fingT.innerHTML = `<tr>${FINGERS.map((f) => `<th>${f}</th>`).join('')}</tr><tr>${FINGERS.map((_, i) => `<td>${hand ? hand.q[i].toFixed(2) : '—'}</td>`).join('')}</tr>`;
    if (rec) recP.textContent = `recording · ${((performance.now() - rec.t0) / 1000).toFixed(0)} s · ${rec.samples.length} device samples · ${rec.frames.length} camera frames`;
    status.textContent = note && performance.now() < noteUntil ? note : rec ? 'recording' : dev ? `${st.name} · ${s.hz.toFixed(0)} Hz${cam ? ' · camera' : ''}` : cam ? `camera only · ${cam.fps.toFixed(0)} fps${hand ? '' : ' · no hand'}` : 'not connected';
    btn('record').disabled = !dev && !cam; btn('zero').disabled = !hand; btn('unzero').disabled = !zero;
    window.__simcap = {view: 'device', caps, zeroed: !!zero, connected: !!dev, samples: st.n, camera: !!cam, fps: cam?.fps ?? 0, hand: hand?.q ?? null, joints: hand?.joints ?? null, recording: !!rec, saved: !!saved, frames: saved?.frames.length ?? 0};
  }
  setInterval(() => { panel(); draw(); }, 250);
  panel();

  btn('connect').onclick = async () => {
    if (dev) { dev.disconnect(); return; }
    if (!navigator.bluetooth) {          // as the GAMBIT collector does: offer to reopen this page in the WebBLE app
      if (iOS && window.confirm('Web Bluetooth on iPhone needs the WebBLE app.\nOK reopens this page in WebBLE. Cancel stays here.')) location.href = webbleURL();
      else say('no Web Bluetooth in this browser', 6000);
      return;
    }
    try {
      dev = await connectGambit({
        onStatus: (t) => say(t),
        onSample: (s) => {
          samples.push(s); if (samples.length > 2000) samples.splice(0, samples.length - 2000);
          st.n++; if (s.rail) st.rails++; if (s.battery != null) st.battery = s.battery;
          if (rec) rec.samples.push({hostT: r3(s.hostT - rec.t0), t: s.t, raw: s.raw, temp: s.temp});
        },
        onClose: () => { dev = null; btn('connect').textContent = 'Connect'; btn('connect').setAttribute('aria-pressed', 'false'); panel(); },
      });
      st.name = dev.name; await dev.start();
      btn('connect').textContent = 'Disconnect'; btn('connect').setAttribute('aria-pressed', 'true');
    } catch (e) { dev = null; say(e.name === 'NotFoundError' ? 'no device chosen' : `Bluetooth: ${e.message}`, 8000); }
    panel();
  };

  btn('camera').onclick = async () => {
    if (cam) { cam.stop(); cam = null; hand = null; camBox.hidden = true; btn('camera').setAttribute('aria-pressed', 'false'); showHand(); panel(); return; }
    const facing = sheetEl.querySelector('.facing').value;
    for (const el of [video, dots]) el.style.transform = facing === 'user' ? 'scaleX(-1)' : '';   // a mirror only for the front camera
    camBox.hidden = false; sheet?.set?.('half'); sheet?.unfold(camBox.closest('section'));
    try {
      cam = await startHandCam(video, {
        facing, delegate: sheetEl.querySelector('.delegate').value,
        onStatus: (t) => say(t, t === 'tracking' ? 1500 : 60000),
        onHand: (h) => {
          hand = h && {...h, rawJoints: h.measured || h.joints, rawQ: h.q, ...applyZero(h, zero)}; showHand(); dotsDraw(h);
          if (rec && h) rec.frames.push({hostT: r3(h.hostT - rec.t0), q: hand.q.map(r3), joints: hand.joints.map((v) => Math.round(v * 10) / 10), rawJoints: (h.measured || h.joints).map((v) => Math.round(v * 10) / 10),
            world: h.world.map((p) => [p.x, p.y, p.z].map((v) => Math.round(v * 1e4) / 1e4)), image: h.image.map((p) => [p.x, p.y].map(r3)), handedness: h.handedness, score: h.score == null ? null : r3(h.score)});
        },
      });
      btn('camera').setAttribute('aria-pressed', 'true');
    } catch (e) { cam = null; camBox.hidden = true; say(`camera: ${e.message}`, 10000); }
    panel();
  };
  function dotsDraw(h) {
    const W = dots.clientWidth, H = dots.clientHeight; if (!W) return;
    dots.width = W; dots.height = H; const g = dots.getContext('2d'); g.clearRect(0, 0, W, H);
    if (!h) return;
    g.fillStyle = '#edb779'; for (const p of h.image) { g.beginPath(); g.arc(p.x * W, p.y * H, 3, 0, 7); g.fill(); }
  }

  btn('zero').onclick = () => { if (!hand) return; zero = {joints: [...hand.rawJoints], measured: [...hand.rawJoints], q: [...hand.rawQ]}; if (rec) rec.zero = zero; say('zeroed on this pose', 2500); panel(); };
  btn('unzero').onclick = () => { zero = null; say('zero cleared', 2500); panel(); };

  btn('record').onclick = () => {
    if (!rec) {
      rec = {t0: performance.now(), started: new Date().toISOString(), samples: [], frames: [], zero}; saved = null;
      btn('record').textContent = 'Stop'; btn('record').setAttribute('aria-pressed', 'true'); btn('save').disabled = btn('copy').disabled = true;
    } else {
      const r = rec; rec = null;
      saved = {format: 'simcap-bridge', version: 1, started: r.started, durationMs: r3(performance.now() - r.t0), device: st.name,
        units: {raw: 'counts: ax ay az gx gy gz mx my mz', mag: 'µT = (raw my, −raw mx, raw mz) × 100/1024', accel: 'g = raw / 8192', gyro: '°/s = raw × 0.00875', hostT: 'ms from start, this page', t: 'device ms', world: 'm, MediaPipe world landmarks', joints: 'degrees, simulator order (pose.mjs JOINTS), after the open-hand zero', rawJoints: 'degrees, before the zero and unclamped (may exceed the simulator\'s joint limits)'},
        zero: r.zero ? {joints: r.zero.joints.map((v) => Math.round(v * 10) / 10), q: r.zero.q.map(r3)} : null,
        rings: 'palmar (assumed; record any change in notes)', notes: '', samples: r.samples, frames: r.frames};
      recP.textContent = `recorded ${(saved.durationMs / 1000).toFixed(0)} s · ${saved.samples.length} device samples · ${saved.frames.length} camera frames`;
      btn('record').textContent = 'Record'; btn('record').setAttribute('aria-pressed', 'false'); btn('save').disabled = btn('copy').disabled = false;
    }
    panel();
  };
  const fileName = () => `simcap-bridge-${saved.started.replace(/[:.]/g, '_')}.json`;
  btn('save').onclick = async () => {
    const text = JSON.stringify(saved), file = new File([text], fileName(), {type: 'application/json'});
    try { if (navigator.canShare?.({files: [file]})) { await navigator.share({files: [file], title: fileName()}); return; } } catch (e) { if (e.name === 'AbortError') return; }
    const a = doc.createElement('a'); a.href = URL.createObjectURL(file); a.download = fileName(); doc.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  };
  btn('copy').onclick = async () => {
    try { await navigator.clipboard.writeText(JSON.stringify(saved)); recP.textContent += ' · copied'; } catch (e) { recP.textContent += ` · copy failed: ${e.message}`; }
  };
  bootDone(doc);
}
