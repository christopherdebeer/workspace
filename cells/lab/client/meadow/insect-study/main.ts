import { createStudy, type Orbit } from './render';

const params = new URLSearchParams(location.search);
const meadowTitle = document.documentElement.dataset.exp === 'meadow' ? '<a href="?">Meadow</a>' : 'Meadow';
document.title = 'Insect study · Meadow';
document.documentElement.lang = 'en';
const style = document.createElement('style');
style.textContent = `
  *{box-sizing:border-box} html,body{width:100%;height:100%;margin:0;background:#172018;color:#f7f4e7;overflow:hidden}
  body{font:14px/1.3 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;user-select:none;-webkit-user-select:none}
  main{height:100%;display:grid;grid-template-rows:auto minmax(0,1fr) auto}
  header,footer{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:15px clamp(16px,2.3vw,36px)}
  header{border-bottom:1px solid #ffffff24;min-height:61px} h1,h2,p{margin:0}
  h1,h2{font-family:Georgia,"Times New Roman",serif;font-weight:400} h1{font-size:clamp(19px,2vw,30px);letter-spacing:-.035em}
  h1 span{font:500 10px/1.4 -apple-system,sans-serif;letter-spacing:.13em;text-transform:uppercase;color:#bcc6b5;padding-right:15px;vertical-align:middle}
  h1 a{color:inherit;text-decoration:none}h1 a:hover{text-decoration:underline}
  nav{display:flex;gap:4px;align-items:center} button{font:inherit;color:inherit;background:transparent;border:0;cursor:pointer}
  nav button,footer button{min-height:34px;padding:6px 11px;border-radius:4px;font-size:12px}
  nav button[aria-pressed=true]{background:#e6eadb;color:#1b241b} button:hover{background:#ffffff15}button:focus-visible,[tabindex]:focus-visible{outline:2px solid #f4db7d;outline-offset:-3px}
  .stage{position:relative;min-height:0;isolation:isolate;display:grid;grid-template-columns:1fr 1fr}
  canvas{position:absolute;width:100%;height:100%;inset:0;pointer-events:none}
  .plate{position:relative;min-width:0;overflow:hidden;touch-action:none;cursor:grab;outline-offset:-4px}
  .plate:active{cursor:grabbing}.plate+.plate{border-left:1px solid #e2e8cf66}
  .stage.solo{grid-template-columns:1fr;grid-template-rows:1fr}
  .plate[hidden]{display:none}.stage.solo .plate{border:0}
  .caption{position:absolute;bottom:0;left:0;right:0;display:flex;align-items:end;justify-content:space-between;padding:42px clamp(16px,2.3vw,34px) 22px;
    background:linear-gradient(transparent,rgba(16,24,14,.62));pointer-events:none}
  h2{font-size:clamp(26px,3vw,47px);line-height:1.05;letter-spacing:-.04em;text-shadow:0 1px 10px #28321f55}
  .latin{font-family:Georgia,serif;font-size:clamp(12px,1.15vw,16px);font-style:italic;margin-top:3px;color:#f1f0df}
  .expand{pointer-events:auto;border:1px solid #edecdc66;border-radius:50%;width:36px;height:36px;color:white;font-size:19px;line-height:1}
  footer{min-height:47px;color:#d2d9c8;font-size:12px}footer div{display:flex;align-items:center;gap:4px}
  footer button{border:1px solid #ffffff36;padding:3px 10px;min-height:30px}
  #notice{position:absolute;inset:0;place-content:center;text-align:center;background:#1c251e;padding:16px}#notice:not([hidden]){display:grid}
  @media(max-width:650px) and (orientation:portrait){header{min-height:50px;padding:8px 11px;gap:5px}h1 span{display:block;padding:0;font-size:8px}nav{gap:1px}nav button{padding:5px 8px;font-size:11px}
    .stage{grid-template-columns:1fr;grid-template-rows:1fr 1fr}.plate+.plate{border-left:0;border-top:1px solid #e2e8cf66}.caption{padding:22px 15px 12px}h2{font-size:26px}.latin{margin-top:2px}footer{padding:7px 12px;min-height:38px;font-size:11px}}
  @media(max-height:520px) and (orientation:landscape){header,footer{padding:4px 12px;min-height:30px}.caption{padding:23px 14px 8px}h2{font-size:24px}}
`;
document.head.append(style);
document.body.innerHTML = `<main>
  <header><h1><span>${meadowTitle}</span>Insect study</h1><nav aria-label="Camera angle"><button id="low" aria-pressed="true">Flower height</button><button id="top" aria-pressed="false">Overhead</button></nav></header>
  <div class="stage"><canvas aria-hidden="true"></canvas>
  ${[
    ['Common blue', 'Polyommatus icarus'],
    ['Honeybee', 'Apis mellifera'],
  ]
    .map(
      ([name, latin], i) => `<section tabindex="0" class="plate" aria-label="${name}, orbit with the arrow keys">
    <div class="caption"><div><h2>${name}</h2><p class="latin">${latin}</p></div><button class="expand" data-index="${i}" aria-label="Enlarge ${name}" title="Enlarge ${name}">⤢</button></div>
  </section>`,
    )
    .join('')}<p id="notice" hidden role="status"></p></div>
  <footer><span>Drag to orbit · ${matchMedia('(pointer:coarse)').matches ? 'Pinch' : 'Scroll'} to zoom</span>
  <div><button id="out" aria-label="Zoom out">−</button><button id="in" aria-label="Zoom in">+</button><button id="play">Pause</button></div></footer>
</main>`;
const canvas = document.querySelector('canvas')!,
  stage = document.querySelector<HTMLElement>('.stage')!;
const panels = Array.from(document.querySelectorAll<HTMLElement>('.plate'));
const btn = (id: string) => document.getElementById(id) as HTMLButtonElement;
const low = [
  { yaw: -0.98, elevation: 0.38, zoom: 1 },
  { yaw: -1.06, elevation: 0.44, zoom: 1 },
];
const views: Orbit[] = low.map((v) => ({ ...v }));
let single = -1,
  clock = Number(params.get('t')) || 0,
  last = 0,
  pending = 0,
  latestPanel = -1;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let playing = !params.has('still') && !reduced.matches;
let draw: ReturnType<typeof createStudy> | null = null;
const cap = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
function queue() {
  if (!pending && draw && !document.hidden) pending = requestAnimationFrame(frame);
}
function frame(now: number) {
  pending = 0;
  if (playing && last) clock += Math.min((now - last) / 1000, 0.1);
  last = now;
  const area = canvas.getBoundingClientRect(),
    dpr = Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(1700000 / Math.max(1, area.width * area.height)));
  const W = Math.max(1, Math.round(area.width * dpr)),
    H = Math.max(1, Math.round(area.height * dpr));
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }
  const rects = panels.flatMap((p, index) => {
    if (p.hidden) return [];
    const b = p.getBoundingClientRect(),
      x = Math.round(((b.left - area.left) * W) / area.width),
      x1 = Math.round(((b.right - area.left) * W) / area.width);
    const y = Math.round(((area.bottom - b.bottom) * H) / area.height),
      y1 = Math.round(((area.bottom - b.top) * H) / area.height);
    return [{ index, view: views[index], x, y, w: x1 - x, h: y1 - y }];
  });
  draw?.(rects, clock);
  canvas.dataset.ready = 'true';
  if (playing) queue();
}
function playback() {
  btn('play').textContent = playing ? 'Pause' : 'Play';
  btn('play').setAttribute('aria-label', playing ? 'Pause insect movement' : 'Play insect movement');
  last = 0;
  queue();
}
function setCamera(which: 'top' | 'low' | 'manual') {
  btn('low').setAttribute('aria-pressed', String(which === 'low'));
  btn('top').setAttribute('aria-pressed', String(which === 'top'));
  if (which !== 'manual')
    views.forEach((v, i) =>
      Object.assign(v, low[i], which === 'top' ? { elevation: 1.5, yaw: -Math.PI / 2 } : {}),
    );
  queue();
}
function zoom(v: Orbit, k: number) {
  v.zoom = cap(v.zoom * k, 0.44, 1.75);
  queue();
}
function allZoom(k: number) {
  views.forEach((v, i) => {
    if (single === -1 || single === i) zoom(v, k);
  });
}
function select(index: number) {
  single = index;
  stage.classList.toggle('solo', single >= 0);
  panels.forEach((p, i) => {
    p.hidden = single >= 0 && single !== i;
    const b = p.querySelector('button')!;
    const label = single >= 0 ? 'Show both insects' : 'Enlarge ' + p.querySelector('h2')!.textContent;
    b.textContent = single >= 0 ? '⤡' : '⤢';
    b.setAttribute('aria-label', label);
    b.title = label;
  });
  queue();
}
btn('top').onclick = () => setCamera('top');
btn('low').onclick = () => setCamera('low');
btn('in').onclick = () => allZoom(0.84);
btn('out').onclick = () => allZoom(1 / 0.84);
btn('play').onclick = () => {
  playing = !playing;
  playback();
};
reduced.addEventListener('change', (e) => {
  if (e.matches) {
    playing = false;
    playback();
  }
});
for (const [i, p] of panels.entries()) {
  const b = p.querySelector('button')!;
  b.onclick = () => select(single === i ? -1 : i);
  const fingers = new Map<number, { x: number; y: number }>();
  const pinch = () => {
    const [a, b] = [...fingers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  p.onpointerdown = (e) => {
    if ((e.target as HTMLElement).closest('button')) return;
    latestPanel = i;
    p.focus({ preventScroll: true });
    p.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  p.onpointermove = (e) => {
    const old = fingers.get(e.pointerId);
    if (!old) return;
    const span = fingers.size === 2 ? pinch() : 0;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size === 2) {
      zoom(views[i], Math.max(4, span) / Math.max(4, pinch()));
      return;
    }
    views[i].yaw -= (e.clientX - old.x) * 0.009;
    views[i].elevation = cap(views[i].elevation + (e.clientY - old.y) * 0.008, -0.18, 1.55);
    setCamera('manual');
  };
  p.onlostpointercapture =
    p.onpointercancel =
    p.onpointerup =
      (e) => {
        fingers.delete(e.pointerId);
      };
  p.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      zoom(views[i], Math.exp(cap(e.deltaY * (e.deltaMode === 1 ? 12 : 1) * 0.0014, -0.5, 0.5)));
    },
    { passive: false },
  );
  p.onkeydown = (e) => {
    const v = views[i];
    if (e.target !== p) return;
    if (e.key === 'ArrowLeft') v.yaw -= 0.13;
    else if (e.key === 'ArrowRight') v.yaw += 0.13;
    else if (e.key === 'ArrowUp') v.elevation = cap(v.elevation + 0.12, -0.18, 1.55);
    else if (e.key === 'ArrowDown') v.elevation = cap(v.elevation - 0.12, -0.18, 1.55);
    else if (e.key === '+' || e.key === '=') zoom(v, 0.85);
    else if (e.key === '-') zoom(v, 1 / 0.85);
    else return;
    e.preventDefault();
    setCamera('manual');
  };
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && single >= 0) {
    const i = single;
    select(-1);
    panels[i].focus();
  }
  if (e.code === 'Space' && (e.target === document.body || e.target === panels[latestPanel])) {
    e.preventDefault();
    playing = !playing;
    playback();
  }
});
new ResizeObserver(queue).observe(stage);
document.addEventListener('visibilitychange', () => {
  last = 0;
  if (!document.hidden) queue();
});
const notice = document.getElementById('notice')!;
function init() {
  try {
    draw = createStudy(canvas);
    notice.hidden = true;
    queue();
  } catch (e) {
    notice.hidden = false;
    notice.textContent = String(e instanceof Error ? e.message : e);
    console.error(e);
  }
}
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  cancelAnimationFrame(pending);
  pending = 0;
  draw = null;
  notice.hidden = false;
  notice.textContent = 'Restoring the insect study…';
});
canvas.addEventListener('webglcontextrestored', init);
if (params.get('view') === 'top') setCamera('top');
if (params.get('subject') === 'bee') select(1);
if (params.get('subject') === 'butterfly') select(0);
playback();
init();
