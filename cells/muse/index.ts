/**
 * `@c15r/muse` — home of the Muse gadget work: putting Meta's Muse Gadget SDK on hardware owned here.
 *
 * The working files (scope, progress, patches, build results) are blobs in this cell's data space,
 * `muse-gadget-169er2/…`, so an agent with a workspace grant can keep them with `cells.putData`
 * and no deploy. This page only says what is here and where. The simulator is an experiment in the
 * lab (`cells/lab/client/epaper/`), next to the Tactile pebble's.
 *
 * Private: never keep an SDK token, or a firmware image built with one, in here.
 */
const SIMULATOR = 'https://c15r-lab.on.parc.land/epaper';
const SDK = 'https://github.com/meta/muse-gadget-sdk';
const PREFIX = 'muse-gadget-169er2/';

const FILES: [name: string, what: string][] = [
  ['README.md', 'what the archive is, and how to apply the patch'],
  ['2026-12-23-port-scope.md', 'the port, scoped: panel, voice, power, risks'],
  ['PROGRESS.md', 'where the port has got to'],
  ['169er2-port.patch', 'the port itself, against the pinned SDK'],
  ['169er2-build-fix.patch', 'apply second: without it the port does not compile'],
  ['2026-12-23-build-results.md', 'the first real ESP-IDF build, and what was checked'],
];

const page = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Muse gadgets</title>
<style>
:root{color-scheme:light dark;--ink:light-dark(#22231f,#e5e3dc);--muted:light-dark(#686a62,#969b98);--edge:light-dark(#d3d0c5,#2c3135);--paper:light-dark(#f3f1ea,#121416)}
body{margin:0 auto;max-width:640px;padding:28px 18px 60px;background:var(--paper);color:var(--ink);font:16px/1.55 ui-sans-serif,system-ui,sans-serif}
h1{font-size:24px;line-height:1.2;margin:0 0 8px}h2{font-size:16px;margin:32px 0 4px}
a{color:inherit;text-underline-offset:3px}dl{margin:0}dt{padding-top:12px;border-top:1px solid var(--edge);margin-top:12px;font:14px/1.4 ui-monospace,monospace;overflow-wrap:anywhere}dd{margin:2px 0 0;color:var(--muted)}
code{font:13px ui-monospace,monospace;overflow-wrap:anywhere}
</style></head><body>
<h1>Muse gadgets</h1>
<p>Porting the <a href="${SDK}">Muse Gadget SDK</a> to the Waveshare ESP32-S3-ePaper-1.69-ER2, a round 400 × 400 six-colour e-paper board. Board B is the one to flash; board A keeps its factory firmware.</p>
<p><a href="${SIMULATOR}">Open the simulator in the lab</a></p>
<h2>Files</h2>
<p>In this cell's data space, under <code>${PREFIX}</code>. Read one with <code>cells.getData</code>, write with <code>cells.putData</code>.</p>
<dl>${FILES.map(([name, what]) => `<dt>${name}</dt><dd>${what}</dd>`).join('')}</dl>
</body></html>`;

export const handler = async () => ({
  statusCode: 200,
  headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
  body: page,
});
