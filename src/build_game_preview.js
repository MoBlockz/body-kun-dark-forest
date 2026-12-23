// Bundles the dark Roblox MugeN (無限) WebGL2 HDR sword PvP game into game-preview.html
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

const files = [
  'math.js', 'sculpt.js', 'body_kun.js', 'weapons.js',
  'forest.js', 'animator.js', 'renderer.js', 'audio.js', 'game.js',
];
const bundle = files.map((f) => `// === ${f} ===\n` + strip(readFileSync(join(ROOT, 'src', f), 'utf8'))).join('\n\n');

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<title>MugeN // Body-kun Midnight Sword PvP</title>
<style>
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  html, body {
    margin: 0; padding: 0;
    font-family: var(--font-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif);
    color: var(--foreground, #e6eef8);
  }
  .wrap { width: 100%; display: flex; flex-direction: column; gap: 8px; }
  .viewport {
    position: relative; width: 100%; height: 500px;
    border-radius: var(--radius, 10px); overflow: hidden;
    border: 1px solid var(--border, #1e2633); background: #010205;
    touch-action: none; user-select: none; -webkit-user-select: none;
  }
  #gameCanvas { width: 100%; height: 100%; display: block; cursor: grab; touch-action: none; }
  #gameCanvas:active { cursor: grabbing; }

  .hud-top {
    position: absolute; top: 8px; left: 8px; right: 8px;
    display: flex; justify-content: space-between; align-items: flex-start;
    gap: 6px; pointer-events: none; z-index: 10;
  }
  .hud-left { display: flex; flex-direction: column; gap: 4px; }
  .logo-row { display: flex; align-items: baseline; gap: 6px; }
  .mugen-logo {
    font-family: Georgia, "Times New Roman", serif;
    font-weight: 900; font-style: italic; font-size: 19px; line-height: 1;
    background: linear-gradient(180deg, #fff6c2 0%, #f5b921 48%, #9e5a08 100%);
    -webkit-background-clip: text; background-clip: text; color: transparent;
    filter: drop-shadow(0 0 7px rgba(48, 175, 255, 0.72)) drop-shadow(0 2px 3px rgba(0,0,0,0.95));
  }
  .mugen-jp { font-size: 9px; color: #b9d7ff; letter-spacing: 0.12em; opacity: 0.85; }
  .state-chip {
    font-family: ui-monospace, monospace; font-size: 9px; letter-spacing: 0.06em;
    padding: 1px 5px; border-radius: 4px;
    background: rgba(6, 10, 18, 0.80); border: 1px solid rgba(110, 195, 255, 0.34); color: #cde9ff;
  }
  .bars {
    display: flex; flex-direction: column; gap: 2.5px; width: 128px;
    background: rgba(2, 4, 8, 0.68); border: 1px solid rgba(255,255,255,0.12);
    padding: 4px 5px; border-radius: 6px; backdrop-filter: blur(5px);
  }
  .meter { height: 6px; background: rgba(255,255,255,0.10); border-radius: 3px; overflow: hidden; }
  .meter.sm { height: 3.5px; }
  .fill { height: 100%; transition: width 0.08s linear; }
  #pHpFill { background: linear-gradient(90deg, #16a34a, #4ade80); width: 100%; }
  #pGuardFill { background: linear-gradient(90deg, #d97706, #fbbf24); width: 100%; }
  #pParryFill { background: linear-gradient(90deg, #0284c7, #38bdf8); width: 100%; }

  #rivalHud {
    display: flex; flex-direction: column; align-items: center; gap: 2.5px;
    background: rgba(8, 2, 5, 0.70); border: 1px solid rgba(244, 63, 94, 0.34);
    padding: 4px 7px; border-radius: 6px; backdrop-filter: blur(5px);
    min-width: 112px;
  }
  .r-name { font-size: 8.5px; font-weight: 700; letter-spacing: 0.12em; color: #fecdd3; }
  #rivalHud .meter { width: 100%; height: 5px; }
  #rHpFill { background: linear-gradient(90deg, #9f1239, #fb7185); width: 100%; }

  .stat-row { display: flex; gap: 4px; }
  .badge {
    background: rgba(2, 4, 8, 0.74); border: 1px solid rgba(185, 208, 238, 0.22);
    backdrop-filter: blur(5px); padding: 3px 6px; border-radius: 6px;
    font-family: ui-monospace, monospace; font-size: 9.5px; color: #e2eeff;
  }
  .badge.streak { border-color: rgba(245, 185, 33, 0.45); color: #fde68a; }

  #callout {
    position: absolute; top: 20%; left: 50%; transform: translateX(-50%) scale(0.92);
    font-weight: 900; font-style: italic; font-size: 18px; letter-spacing: 0.12em;
    opacity: 0; pointer-events: none; z-index: 15; transition: opacity 0.16s, transform 0.16s;
    white-space: nowrap;
  }
  #callout.show { opacity: 1; transform: translateX(-50%) scale(1); }
  #callout.tone-gold { color: #fde047; text-shadow: 0 0 14px rgba(245,158,11,0.85), 0 2px 3px #000; }
  #callout.tone-cyan { color: #7dd3fc; text-shadow: 0 0 14px rgba(56,189,248,0.85), 0 2px 3px #000; }
  #callout.tone-red  { color: #fda4af; text-shadow: 0 0 14px rgba(244,63,94,0.85), 0 2px 3px #000; }
  #callout.tone-silver { color: #e2e8f0; }

  .hotbar-wrap {
    position: absolute; bottom: 8px; left: 50%; transform: translateX(-50%);
    display: flex; flex-direction: column; gap: 3px; z-index: 12; pointer-events: auto;
  }
  .awk-bar {
    height: 5px; width: 100%; background: rgba(255,255,255,0.12); border-radius: 3px;
    overflow: hidden; border: 1px solid rgba(245, 195, 62, 0.36);
  }
  #pAwkFill { height: 100%; width: 42%; background: linear-gradient(90deg, #0ea5e9, #fbbf24, #fef08a); }
  .hotbar { display: flex; gap: 4px; }
  .slot {
    position: relative; width: 54px; height: 34px;
    background: rgba(3, 6, 12, 0.82); border: 1px solid rgba(185, 208, 238, 0.26);
    border-radius: 6px; cursor: pointer; color: #e6eef8;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    font-size: 8px; font-weight: 700; letter-spacing: 0.05em; touch-action: none;
  }
  .slot .key { position: absolute; top: 1.5px; left: 3px; font-family: ui-monospace, monospace; font-size: 7.5px; opacity: 0.65; }
  .slot .cd {
    position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
    font-family: ui-monospace, monospace; font-size: 11px; color: #fff;
    background: rgba(0,0,0,0.68); border-radius: 5px; opacity: 0; pointer-events: none;
  }
  .slot.cooling .cd { opacity: 1; }
  .slot.awk { border-color: rgba(245, 185, 33, 0.56); color: #fde68a; }
  .slot.awk.ready { background: linear-gradient(135deg, rgba(161,98,7,0.72), rgba(14,116,144,0.72)); }

  .hud-hint {
    position: absolute; bottom: 54px; left: 50%; transform: translateX(-50%);
    font-size: 9.5px; color: #c7d6ea; white-space: nowrap;
    background: rgba(2,4,8,0.66); padding: 2px 7px; border-radius: 5px; pointer-events: none;
  }
  body.touch-active .hud-hint { display: none; }

  /* Mobile controls embedded strictly above hotbar (zero overlap!) */
  #mobileControls { display: none; position: absolute; inset: 0; pointer-events: none; z-index: 14; }
  #mobileControls.visible { display: block; }
  #joyZone {
    position: absolute; bottom: 56px; left: 8px;
    width: 108px; height: 108px; pointer-events: auto; touch-action: none;
    display: flex; align-items: center; justify-content: center;
  }
  #joyBase {
    position: relative; width: 88px; height: 88px; border-radius: 50%;
    background: radial-gradient(circle, rgba(10,16,28,0.34), rgba(2,4,8,0.68));
    border: 1.5px solid rgba(205, 224, 250, 0.30);
    display: flex; align-items: center; justify-content: center;
  }
  #joyBase.active { border-color: rgba(251, 191, 36, 0.72); }
  #joyKnob {
    width: 36px; height: 36px; border-radius: 50%;
    background: radial-gradient(circle at 35% 32%, rgba(235,244,255,0.90), rgba(78,104,142,0.74));
    border: 1px solid rgba(255,255,255,0.65); pointer-events: none;
  }
  #actionArc {
    position: absolute; bottom: 56px; right: 6px;
    width: 158px; height: 144px; pointer-events: none;
  }
  .tbtn {
    position: absolute; pointer-events: auto; touch-action: none;
    border-radius: 50%; appearance: none;
    display: flex; align-items: center; justify-content: center;
    background: rgba(3, 6, 14, 0.70); color: #e6eef8;
    font-weight: 800; font-size: 8px; letter-spacing: 0.05em;
    border: 1.5px solid rgba(205, 224, 250, 0.34);
  }
  #btnM1 { right: 2px; bottom: 4px; width: 54px; height: 54px; font-size: 9.5px; border-color: rgba(251,191,36,0.80); color: #fef08a; }
  #btnBlock { right: 62px; bottom: 4px; width: 42px; height: 42px; border-color: rgba(56,189,248,0.72); color: #bae6fd; }
  #btnDash { right: 110px; bottom: 14px; width: 38px; height: 38px; border-color: rgba(125,211,252,0.55); }
  #btnJump { right: 6px; bottom: 64px; width: 42px; height: 42px; }
  #btnChase { right: 54px; bottom: 52px; width: 38px; height: 38px; border-color: rgba(251,191,36,0.52); color: #fde68a; }
  .tchip {
    position: absolute; pointer-events: auto; touch-action: none;
    border-radius: 12px; padding: 3px 7px; font-size: 7.5px; font-weight: 800; letter-spacing: 0.06em;
    background: rgba(3, 6, 14, 0.76); border: 1px solid rgba(185,208,238,0.32); color: #d8e6f8;
  }
  .tchip.active { background: rgba(245, 195, 62, 0.90); color: #090602; }
  #btnSheathe { right: 4px; bottom: 114px; }
  #btnLock { right: 64px; bottom: 100px; }
  #btnSprint { right: 114px; bottom: 62px; }

  .controls {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
    gap: 6px; padding: 6px 8px; border-radius: var(--radius, 8px);
    border: 1px solid var(--border, #d6dae0); background: var(--card, #f7f8fa);
  }
  .ctrl-group { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
  button.pill {
    appearance: none; border: 1px solid var(--border, #cdd2d9); background: transparent;
    color: var(--foreground, #23272e); font-size: 10.5px; font-weight: 600;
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

  @media (max-width: 480px) {
    .viewport { height: 460px; }
    .mugen-logo { font-size: 16px; }
    .bars { width: 96px; padding: 3px 4px; }
    #rivalHud { min-width: 88px; padding: 3px 5px; }
    .r-name { font-size: 7.5px; }
    .badge { font-size: 8.5px; padding: 2px 5px; }
    .slot { width: 44px; height: 32px; font-size: 7px; }
  }
</style>
</head>
<body>
<div class="wrap">
  <div id="errBox"></div>
  <div class="viewport">
    <canvas id="gameCanvas" width="712" height="500"></canvas>

    <div class="hud-top">
      <div class="hud-left">
        <div class="logo-row">
          <span class="mugen-logo">MugeN</span>
          <span class="mugen-jp">無限</span>
          <span class="state-chip" id="hudState">READY</span>
        </div>
        <div class="bars">
          <div class="meter"><div class="fill" id="pHpFill"></div></div>
          <div class="meter sm"><div class="fill" id="pGuardFill"></div></div>
          <div class="meter sm"><div class="fill" id="pParryFill"></div></div>
        </div>
      </div>

      <div id="rivalHud">
        <span class="r-name">WITCH DUELIST</span>
        <div class="meter"><div class="fill" id="rHpFill"></div></div>
      </div>

      <div class="stat-row">
        <div class="badge streak" id="hudStreak">KO 0</div>
        <div class="badge" id="hudFps">-- FPS</div>
      </div>
    </div>

    <div id="callout"></div>
    <div class="hud-hint">LMB Slash · F/RMB Block &amp; Parry · E Sheathe · Q Dash · C Chase · 1-3 Skills · G 無限 · Space Jump×2</div>

    <div class="hotbar-wrap">
      <div class="awk-bar"><div id="pAwkFill"></div></div>
      <div class="hotbar">
        <div class="slot" id="sk1"><span class="key">1</span><span>IAIDO</span><span class="cd"></span></div>
        <div class="slot" id="sk2"><span class="key">2</span><span>CLEAVE</span><span class="cd"></span></div>
        <div class="slot" id="sk3"><span class="key">3</span><span>FLURRY</span><span class="cd"></span></div>
        <div class="slot awk" id="skG"><span class="key">G</span><span>無限</span></div>
      </div>
    </div>

    <div id="mobileControls">
      <div id="joyZone">
        <div id="joyBase"><div id="joyKnob"></div></div>
      </div>
      <div id="actionArc">
        <button class="tbtn" id="btnM1">SLASH</button>
        <button class="tbtn" id="btnBlock">GUARD</button>
        <button class="tbtn" id="btnDash">DASH</button>
        <button class="tbtn" id="btnJump"><span id="jumpSub">JUMP</span></button>
        <button class="tbtn" id="btnChase">CHASE</button>
        <button class="tchip" id="btnSheathe">SHEATH</button>
        <button class="tchip" id="btnLock">LOCK</button>
        <button class="tchip" id="btnSprint">RUN</button>
      </div>
    </div>
  </div>

  <div class="controls">
    <div class="ctrl-group">
      <button class="pill active" data-finish="gray">Gray</button>
      <button class="pill" data-finish="black">Black</button>
      <button class="pill active" id="btnPvp">PvP</button>
      <button class="pill" id="btnTouch">Touch</button>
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
