// Bundles the pitch-black midnight Samurai Jack WebGL2 HDR game into game-preview.html
// (zero external URLs, T3 html_render compliant fixed-height layout, synchronous opening frame).

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
function strip(code) {
  return code
    .replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];\s*$/gm, '')
    .replace(/^\s*export\s+\{[^}]*\};\s*$/gm, '')
    .replace(/^\s*export\s+(?=(const|let|var|function|class)\b)/gm, '');
}

const files = ['math.js', 'sculpt.js', 'body_kun.js', 'forest.js', 'animator.js', 'renderer.js', 'audio.js', 'game.js'];
const bundle = files.map((f) => `// === ${f} ===\n` + strip(readFileSync(join(ROOT, 'src', f), 'utf8'))).join('\n\n');

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Body-kun // Midnight Woods — Pitch-Black HDR WebGL2 Game</title>
<style>
  * { box-sizing: border-box; }
  html, body {
    margin: 0; padding: 0;
    font-family: var(--font-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif);
    color: var(--foreground, #e6eef8);
  }
  .wrap { width: 100%; display: flex; flex-direction: column; gap: 8px; }
  .viewport {
    position: relative; width: 100%; height: 500px;
    border-radius: var(--radius, 10px); overflow: hidden;
    border: 1px solid var(--border, #1e2633); background: #020305;
  }
  #gameCanvas { width: 100%; height: 100%; display: block; cursor: grab; touch-action: none; }
  #gameCanvas:active { cursor: grabbing; }
  .hud-top {
    position: absolute; top: 10px; left: 10px; right: 10px;
    display: flex; justify-content: space-between; align-items: center; pointer-events: none;
  }
  .badge {
    background: rgba(3,6,11,0.70); border: 1px solid rgba(185,208,238,0.20);
    backdrop-filter: blur(6px); padding: 4px 9px; border-radius: 7px;
    font-size: 11px; color: #e6eef8; display: flex; align-items: center; gap: 8px;
  }
  .badge strong { letter-spacing: 0.06em; }
  .hud-hint {
    position: absolute; bottom: 8px; left: 10px; font-size: 10.5px; color: #dce7f5;
    background: rgba(3,6,11,0.68); backdrop-filter: blur(6px);
    padding: 3px 8px; border-radius: 6px; pointer-events: none;
  }
  .controls {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
    gap: 6px; padding: 6px 8px; border-radius: var(--radius, 8px);
    border: 1px solid var(--border, #d6dae0); background: var(--card, #f7f8fa);
  }
  .ctrl-group { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
  button.pill {
    appearance: none; border: 1px solid var(--border, #cdd2d9); background: transparent;
    color: var(--foreground, #23272e); font-size: 11px; font-weight: 500;
    padding: 3px 8px; border-radius: 6px; cursor: pointer; line-height: 1.4;
  }
  button.pill:hover { background: var(--secondary, #e9ecf0); }
  button.pill.active {
    background: var(--primary, #121923); color: var(--primary-foreground, #ffffff);
    border-color: var(--primary, #121923);
  }
  #errBox {
    display: none; color: #b91c1c; background: #fef2f2; border: 1px solid #fecaca;
    padding: 8px 10px; border-radius: 6px; font-size: 11px; white-space: pre-wrap;
    font-family: var(--font-mono, monospace);
  }
</style>
</head>
<body>
<div class="wrap">
  <div id="errBox"></div>
  <div class="viewport">
    <canvas id="gameCanvas" width="712" height="500"></canvas>
    <div class="hud-top">
      <div class="badge"><strong>BODY-KUN // MIDNIGHT WOODS</strong><span id="hudState">IDLE</span></div>
      <div class="badge"><span id="hudFps">-- FPS</span></div>
    </div>
    <div class="hud-hint">Click + WASD move · Shift sprint · Space jump / double-jump · Drag look · B gray/black · R reset</div>
  </div>
  <div class="controls">
    <div class="ctrl-group">
      <button class="pill active" data-finish="gray">Gray</button>
      <button class="pill" data-finish="black">Black</button>
      <button class="pill" id="btnReset">Reset</button>
    </div>
    <div class="ctrl-group">
      <button class="pill active" data-qual="ultra">Ultra</button>
      <button class="pill" data-qual="high">High</button>
      <button class="pill" data-qual="perf">Perf</button>
      <button class="pill active" id="btnAudio">Audio</button>
    </div>
  </div>
</div>
<script>
${bundle}
bootGame({ noPointerLock: true });
</script>
</body>
</html>
`;

writeFileSync(join(ROOT, 'game-preview.html'), html, 'utf8');
console.log(`Built game-preview.html (${(Buffer.byteLength(html, 'utf8') / 1024).toFixed(1)} KB)`);
