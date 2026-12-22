export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

// ─── the look: raw, pixel, minimal — a monospace page, a pixel face for names, hairlines, no
// rounding, no shadow; the experiments themselves the only images
export const HEAD = (title: string) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Silkscreen&display=swap" rel="stylesheet">
<style>
  :root { --paper: #f1f0eb; --ink: #121211; --soft: #6e6d67; --rule: #121211; --faint: #d9d8d1; }
  @media (prefers-color-scheme: dark) { :root { --paper: #0f0f0e; --ink: #e9e7e0; --soft: #8d8b84; --rule: #e9e7e0; --faint: #262624; } }
  * { box-sizing: border-box; }
  html { -webkit-text-size-adjust: 100%; }
  body { margin: 0; background: var(--paper); color: var(--ink); font: 13px/1.6 ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;
    padding: max(18px, env(safe-area-inset-top)) 16px max(32px, env(safe-area-inset-bottom)); }
  a { color: inherit; text-underline-offset: 3px; }
  .px { font-family: "Silkscreen", ui-monospace, monospace; font-weight: normal; letter-spacing: .02em; }
  .bar { display: flex; justify-content: space-between; gap: 12px; align-items: baseline; border-bottom: 1px solid var(--rule); padding-bottom: 8px; }
  .bar a { text-decoration: none; }
  .bar a:hover { background: var(--ink); color: var(--paper); }
  .muted { color: var(--soft); }
</style>`;
