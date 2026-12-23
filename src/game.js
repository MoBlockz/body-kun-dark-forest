// MugeN (無限) Pitch-Black Midnight Sword PvP Controller.
// Fast-paced katana combat with sheathe/draw (Iaido), 4-hit combo sequences & 3D GPU blade trails,
// Blocking & Perfect Parrying, Blade Clashes, Flash-Step Dash, Chase lunge, Target Lock-On,
// 3 Sword Skills + Awakening, eerie Witch-Hat Rival AI, and full multi-touch mobile controls.

import { clamp, lerp, wrapAngle, v3 } from './math.js';
import { createBodyKun } from './body_kun.js';
import { attachSwordRig, getBladeWorld } from './weapons.js';
import { createDarkForest, groundHeight, trailX } from './forest.js';
import { BodyKunAnimator } from './animator.js';
import { ForestGameRenderer, QUALITY_PRESETS } from './renderer.js';
import { ForestAudio } from './audio.js';

const SLASH_META = {
  m1_1:     { dur: 0.30, hit0: 0.3, hit1: 0.62, dmg: 11, range: 2.95, kb: 2.4, heavy: false, lunge: 4.4 },
  m1_2:     { dur: 0.29, hit0: 0.25, hit1: 0.60, dmg: 12, range: 3.05, kb: 2.8, heavy: false, lunge: 4.8 },
  m1_3:     { dur: 0.38, hit0: 0.35, hit1: 0.68, dmg: 15, range: 3.25, kb: 3.8, heavy: true,  lunge: 5.8 },
  m1_4:     { dur: 0.42, hit0: 0.38, hit1: 0.66, dmg: 20, range: 3.55, kb: 8.4, heavy: true,  lunge: 7.4 },
  iaido:    { dur: 0.46, hit0: 0.33, hit1: 0.62, dmg: 24, range: 4.65, kb: 7.2, heavy: true,  lunge: 15.0 },
  crescent: { dur: 0.56, hit0: 0.22, hit1: 0.78, dmg: 26, range: 3.65, kb: 5.5, heavy: true,  lunge: 6.2, launch: 7.8 },
  flurry:   { dur: 0.74, hit0: 0.10, hit1: 0.90, dmg: 7,  range: 3.35, kb: 1.9, heavy: false, lunge: 6.5, multi: 5 },
};

const SKILL_CD = [5.0, 6.5, 8.5];
const P_TRAIL_A = [1.05, 0.68, 0.12];   // Blazing Mugen Gold
const P_TRAIL_B = [0.22, 0.88, 1.15];   // Electric Lightning Cyan
const P_AWK_A   = [1.35, 0.90, 0.20];
const P_AWK_B   = [0.40, 1.05, 1.45];
const R_TRAIL_A = [0.95, 0.14, 0.30];   // Rival Crimson
const R_TRAIL_B = [0.82, 0.90, 1.05];   // Ghost Silver

export function bootGame(opts = {}) {
  const canvas = document.getElementById('gameCanvas');
  const errEl = document.getElementById('errBox');
  const hudState = document.getElementById('hudState');
  const hudFps = document.getElementById('hudFps');
  const hudStreak = document.getElementById('hudStreak');
  const calloutEl = document.getElementById('callout');
  const pHpFill = document.getElementById('pHpFill');
  const pGuardFill = document.getElementById('pGuardFill');
  const pParryFill = document.getElementById('pParryFill');
  const pAwkFill = document.getElementById('pAwkFill');
  const rHpFill = document.getElementById('rHpFill');
  const rHud = document.getElementById('rivalHud');
  const joyZone = document.getElementById('joyZone');
  const joyBase = document.getElementById('joyBase');
  const joyKnob = document.getElementById('joyKnob');
  const mobileControls = document.getElementById('mobileControls');
  const btnJump = document.getElementById('btnJump');
  const jumpSub = document.getElementById('jumpSub');
  const btnSprint = document.getElementById('btnSprint');
  const btnM1 = document.getElementById('btnM1');
  const btnBlock = document.getElementById('btnBlock');
  const btnDash = document.getElementById('btnDash');
  const btnChase = document.getElementById('btnChase');
  const btnSheathe = document.getElementById('btnSheathe');
  const btnLock = document.getElementById('btnLock');
  const btnTouch = document.getElementById('btnTouch');
  const btnPvp = document.getElementById('btnPvp');
  const btnGear = document.getElementById('btnGear');
  const topSettings = document.getElementById('topSettings');

  let renderer, forest, fig, rivalFig, animator, rivalAnim, audio;
  try {
    forest = createDarkForest();
    fig = attachSwordRig(createBodyKun('reference'), { isRival: false, startSheathed: false });
    rivalFig = attachSwordRig(createBodyKun('reference'), { isRival: true, startSheathed: false });
    animator = new BodyKunAnimator(fig);
    rivalAnim = new BodyKunAnimator(rivalFig);
    renderer = new ForestGameRenderer(canvas, forest, fig);
    renderer.uploadFigure(rivalFig);
    audio = new ForestAudio();
  } catch (e) {
    if (errEl) { errEl.textContent = e && e.stack ? e.stack : String(e); errEl.style.display = 'block'; }
    console.error(e);
    return;
  }

  const isTouchDevice = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches)
    || 'ontouchstart' in window
    || navigator.maxTouchPoints > 0;

  const spawnZ = 4.6;
  const spawnX = trailX(spawnZ);
  const player = {
    x: spawnX, y: groundHeight(spawnX, spawnZ), z: spawnZ,
    vx: 0, vy: 0, vz: 0, facingYaw: Math.PI,
    grounded: true, coyote: 0.13, jumpBuf: 0, jumpsLeft: 2, finish: 'gray',
    hp: 100, blockMeter: 100, parryMeter: 100, awaken: 42, awakenedT: 0, awakenAnimT: 0,
    sheathed: false, drawT: 0,
    action: null, actionElapsed: 0, actionDur: 0, hitTicksDone: 0,
    comboStep: 0, comboWin: 0, m1Queued: false,
    blocking: false, parryWin: 0, parryFlash: 0, staggerT: 0,
    dashT: 0, dashCD: 0, chaseCD: 0, cds: [0, 0, 0],
    lockOn: false,
    prevBlade: null,
  };

  const rivalStartZ = spawnZ - 5.2;
  const rivalStartX = trailX(rivalStartZ) + 0.35;
  const rival = {
    x: rivalStartX, y: groundHeight(rivalStartX, rivalStartZ), z: rivalStartZ,
    vx: 0, vy: 0, vz: 0, facingYaw: 0,
    grounded: true, visible: true, hp: 100, maxHp: 100,
    sheathed: false, drawT: 0,
    action: null, actionElapsed: 0, actionDur: 0, hitTicksDone: 0,
    telegraphT: 0, telegraphDur: 0, queuedAction: null,
    blocking: false, blockTimer: 0, parryFlash: 0, staggerT: 0,
    dashT: 0, aiTimer: 1.0, strafeSign: 1, comboLeft: 0,
    prevBlade: null,
  };

  const cam = {
    yaw: 0.24, pitch: 0.04, dist: 4.25, fov: 49,
    pos: [spawnX + 0.92, player.y + 1.48, spawnZ + 3.15],
    target: [spawnX + 0.15, player.y + 1.24, spawnZ - 2.6],
  };

  let mode='menu', score=[0,0], intermission=0;
  const opening = () => mode==='menu';
  let hitStopT = 0, shakeAmt = 0, impactFlash = 0;
  let fxLightPos = [spawnX, player.y + 1.4, spawnZ - 1.2];
  let fxLightCol = [0.65, 0.50, 0.20];
  let calloutT = 0;
  let touchHudOn = opts.forceTouchHud !== undefined ? !!opts.forceTouchHud : (isTouchDevice || window.innerWidth <= 640);

  function showCallout(text, tone = 'gold', dur = 1.05) {
    if (!calloutEl) return;
    calloutEl.textContent = text;
    calloutEl.className = `show tone-${tone}`;
    calloutT = dur;
  }

  function setFinish(fin) {
    player.finish = fin;
    renderer.setFinish(fin);
    document.querySelectorAll('[data-finish]').forEach((b) => b.classList.toggle('active', b.dataset.finish === fin));
  }
  function setQuality(q) {
    if (!QUALITY_PRESETS[q]) return;
    renderer.qualityKey = q;
    resize();
    document.querySelectorAll('[data-qual]').forEach((b) => b.classList.toggle('active', b.dataset.qual === q));
  }
  function setTouchHud(on) {
    touchHudOn = !!on;
    if (mobileControls) mobileControls.classList.toggle('visible', touchHudOn);
    if (btnTouch) btnTouch.classList.toggle('active', touchHudOn);
    document.body.classList.toggle('touch-active', touchHudOn);
  }
  function menu(){
    mode='menu';
    if(document.pointerLockElement) document.exitPointerLock();
    document.body.classList.add('menu');
    overlay.classList.remove('hidden');
    topSettings.classList.remove('open');
    keys.clear();
    titleShot();
  }

  function begin(next){
    mode=next;
    document.body.classList.toggle('local',mode==='local');
    topSettings.classList.remove('open');
    keys.clear();
    score=[0,0]; intermission=0;
    fxLightCol=[0,0,0];
    overlay.classList.add('hidden');
    document.body.classList.remove('menu');
    resetPlayer();
    player.lockOn=mode==='hunt';
    btnLock.classList.toggle('active',player.lockOn);
    rival.visible=mode!=='roam';
    rHud.hidden=!rival.visible;
    rHud.querySelector('.r-name').textContent=mode==='local'?'PLAYER 2':'WITCH DUELIST';
    showCallout(mode==='roam'?'BLACKPINE GROVE':'ROUND 1','gold',1);
  }

  function point(side){
    if(intermission) return;
    score[side]++;
    intermission=score[side]===3?3.4:1.85;
    const who=side?(mode==='local'?'PLAYER 2':'WITCH'):(mode==='local'?'PLAYER 1':'YOU');
    showCallout(who+(score[side]===3?' · VICTORY':' · POINT')+'   '+score.join(' — '),side?'red':'gold',intermission);
  }

  function resetRival(dist = 5.4) {
    const rz = clamp(player.z - dist, forest.colliders.bounds.minZ + 2, forest.colliders.bounds.maxZ - 2);
    const rx = trailX(rz) + (Math.random() - 0.5) * 0.8;
    rival.x = rx; rival.z = rz; rival.y = groundHeight(rx, rz);
    rival.vx = 0; rival.vy = 0; rival.vz = 0; rival.grounded = true;
    rival.hp = rival.maxHp; rival.visible = true;
    rival.action = null; rival.telegraphT = 0; rival.blocking = false; rival.staggerT = 0;
    rival.aiTimer = 0.85; rival.comboLeft = 0; rival.prevBlade = null;
    renderer.breakTrail('rival');
    renderer.spawnRing([rx, rival.y + 0.9, rz], [0, 1, 0], 0.25, 2.2, [0.85, 0.16, 0.34], 0.42);
    renderer.spawnBurst(rx, rival.y + 0.9, rz, 18, [0.88, 0.22, 0.42], 2.6, 0.09);
  }

  function resetPlayer() {
    Object.assign(player,{comboStep:0,comboWin:0,m1Queued:false,parryWin:0,parryFlash:0,dashT:0,drawT:0,jumpBuf:0,awakenAnimT:0});
    Object.assign(rival,{blockTimer:0,dashT:0,parryWin:0,dashCD:0,guard:100,heldGuard:false,chain:0,chainT:0,queuedAction:null});
    hitStopT=0; shakeAmt=0; impactFlash=0;
    player.x = spawnX; player.z = spawnZ; player.y = groundHeight(spawnX, spawnZ);
    player.vx = 0; player.vy = 0; player.vz = 0; player.facingYaw = Math.PI;
    player.grounded = true; player.jumpsLeft = 2;
    player.hp = 100; player.blockMeter = 100; player.parryMeter = 100; player.awaken = 42; player.awakenedT = 0;
    btnSheathe.classList.remove('active');
    player.action = null; player.blocking = false; player.staggerT = 0; player.sheathed = false;
    player.cds = [0, 0, 0]; player.dashCD = 0; player.chaseCD = 0; player.prevBlade = null;
    fig.setSheathed(false, 0);
    renderer.breakTrail('player');
    resetView(); cam.yaw = 0.24;
    touchSprint = false;
    if (btnSprint) btnSprint.classList.remove('active');
    if(mode!=='roam') resetRival(5.2);
    rival.visible=mode!=='roam';
    cam.pos=[spawnX+.92,player.y+1.6,spawnZ+3.15];
    cam.target=[spawnX,player.y+1.05,spawnZ-1];
    cam.fov=49;
  }

  // ---- Combat Actions ----
  function distToRival() { return Math.hypot(rival.x - player.x, rival.z - player.z); }
  function faceToward(ent, tx, tz) { ent.facingYaw = Math.atan2(tx - ent.x, tz - ent.z); }

  function toggleSheathe() {
    if (player.action || player.staggerT > 0 || player.drawT>0) return;
    player.sheathed = !player.sheathed;
    player.drawT = 0.30;
    audio.playDraw(!player.sheathed);
    renderer.breakTrail('player');
    if (btnSheathe) btnSheathe.classList.toggle('active', player.sheathed);
    if (!player.sheathed) {
      showCallout('BLADE DRAWN', 'cyan', 0.65);
      renderer.spawnRing([player.x, player.y + 1.15, player.z], [0, 1, 0], 0.18, 1.35, [0.35, 0.90, 1.0], 0.24);
    } else {
      showCallout('SHEATHED', 'silver', 0.65);
    }
  }

  function startPlayerAction(actName) {
    const meta = SLASH_META[actName];
    if (!meta || player.staggerT > 0) return;
    if (player.sheathed || fig.isSheathed) {
      player.sheathed = false;
      player.drawT = 0;
      fig.setSheathed(false, 0);
      audio.playDraw(true);
      if (calloutEl && calloutEl.textContent==='SHEATHED') calloutEl.className='';
      if (btnSheathe) btnSheathe.classList.remove('active');
    }
    player.blocking = false;
    player.action = actName;
    player.actionElapsed = 0;
    player.actionDur = meta.dur * (player.awakenedT > 0 ? 0.84 : 1.0);
    player.hitTicksDone = 0;
    player.m1Queued = false;
    player.prevBlade = null;
    renderer.breakTrail('player');

    // Soft target magnetism when rival is within duel range
    const d = distToRival();
    if (rival.visible && d < 6.0) faceToward(player, rival.x, rival.z);
    const sinF = Math.sin(player.facingYaw), cosF = Math.cos(player.facingYaw);
    player.vx = sinF * meta.lunge;
    player.vz = cosF * meta.lunge;
    if (actName === 'iaido') {
      renderer.spawnLightning([player.x, player.y + 1.1, player.z], [player.x + sinF * 3.8, player.y + 1.1, player.z + cosF * 3.8], P_TRAIL_A, 0.22, 0.35);
      renderer.spawnRing([player.x, player.y + 1.0, player.z], [sinF, 0, cosF], 0.25, 1.9, P_TRAIL_B, 0.26);
      audio.playDash();
    } else if (actName === 'crescent') {
      player.vy = Math.max(player.vy, 5.2);
      player.grounded = false;
    }
    audio.playSlash(player.comboStep, meta.heavy);
  }

  function triggerM1() {
    if (player.staggerT > 0 || player.blocking || intermission) return;
    if (player.action) {
      if (player.action.startsWith('m1_') && player.actionElapsed / player.actionDur > 0.36) {
        player.m1Queued = true;
      }
      return;
    }
    player.comboStep = player.comboWin > 0 ? (player.comboStep % 4) + 1 : 1;
    player.comboWin = 0.85;
    startPlayerAction(`m1_${player.comboStep}`);
  }

  function triggerSkill(idx) {
    if(mode==='local') return;
    if (player.staggerT > 0 || player.cds[idx] > 0) return;
    if (player.action && player.actionElapsed / player.actionDur < 0.55) return;
    const names = ['iaido', 'crescent', 'flurry'];
    const labels = ['IAIDO FLASH', 'CRESCENT CLEAVE', 'TEMPEST FLURRY'];
    player.cds[idx] = SKILL_CD[idx] * (player.awakenedT > 0 ? 0.65 : 1.0);
    showCallout(labels[idx], idx === 0 ? 'gold' : 'cyan', 0.85);
    startPlayerAction(names[idx]);
  }

  function triggerAwaken() {
    if(mode==='local') return;
    if (player.awaken < 100 && player.awakenedT <= 0) {
      showCallout(`無限 ${Math.round(player.awaken)}%`, 'silver', 0.65);
      return;
    }
    if (player.awakenedT > 0) return;
    player.awaken = 100;
    player.awakenedT = 12.0;
    player.awakenAnimT = 0.55;
    player.hp = Math.min(100, player.hp + 25);
    impactFlash = 0.85; shakeAmt = 0.36; hitStopT = 0.08;
    audio.playAwaken();
    showCallout('AWAKENED 無限', 'gold', 1.45);
    const p = [player.x, player.y + 1.15, player.z];
    renderer.spawnRing(p, [0, 1, 0], 0.3, 4.8, P_AWK_A, 0.52);
    renderer.spawnRing(p, [1, 0.4, 0], 0.3, 3.6, P_AWK_B, 0.44);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      renderer.spawnLightning(p, [p[0] + Math.cos(a) * 3.8, p[1] + 2.8, p[2] + Math.sin(a) * 3.8], i % 2 ? P_AWK_B : P_AWK_A, 0.34, 0.45);
    }
    fxLightPos = p; fxLightCol = [3.6, 2.5, 0.8];
  }

  function triggerDash() {
    if (intermission || player.dashCD > 0 || player.staggerT > 0) return;
    const p0 = [player.x, player.y + 1.0, player.z];
    const dir = getDesiredMoveDir();
    const dx = dir.len > 0.1 ? dir.mx : Math.sin(player.facingYaw);
    const dz = dir.len > 0.1 ? dir.mz : Math.cos(player.facingYaw);
    player.vx = dx * 19.5;
    player.vz = dz * 19.5;
    player.dashT = 0.20;
    player.dashCD = 0.95;
    player.action = null;
    audio.playDash();
    renderer.spawnLightning(p0, [p0[0] + dx * 3.4, p0[1], p0[2] + dz * 3.4], player.awakenedT > 0 ? P_AWK_A : P_TRAIL_B, 0.22, 0.32);
    renderer.spawnBurst(p0[0], p0[1], p0[2], 12, P_TRAIL_B, 2.8, 0.08);
    fxLightPos = p0; fxLightCol = [0.6, 2.2, 3.0];
  }

  function triggerChase() {
    if(mode==='local') return;
    if (player.chaseCD > 0 || !rival.visible || player.staggerT > 0) return;
    faceToward(player, rival.x, rival.z);
    const d = distToRival();
    if (d > 1.8) {
      const p0 = [player.x, player.y + 1.1, player.z];
      const jumpD = Math.min(d - 1.5, 7.5);
      const nx = (rival.x - player.x) / d, nz = (rival.z - player.z) / d;
      player.x += nx * jumpD; player.z += nz * jumpD;
      player.y = groundHeight(player.x, player.z);
      renderer.spawnLightning(p0, [player.x, player.y + 1.1, player.z], P_TRAIL_A, 0.24, 0.42);
      renderer.spawnRing([player.x, player.y + 1.0, player.z], [nx, 0, nz], 0.2, 2.0, P_TRAIL_B, 0.24);
      audio.playDash();
    }
    player.chaseCD = 3.2;
    showCallout('CHASE!', 'cyan', 0.6);
    triggerM1();
  }

  function pressBlock() {
    if (player.staggerT > 0 || player.action || intermission) return;
    if (player.sheathed || fig.isSheathed) {
      player.drawT=0; player.sheathed = false; fig.setSheathed(false, 0); audio.playDraw(true);
      if (btnSheathe) btnSheathe.classList.remove('active');
    }
    player.blocking = true;
    if (mode==='local'?player.blockMeter>=20:player.parryMeter>=20) {
      if(mode==='local') player.blockMeter-=14;
      player.parryWin = 0.24;
      player.parryMeter = Math.max(0, player.parryMeter - 14);
    }
  }
  function releaseBlock() { player.blocking = false; }

  // ---- Input Handling (Keyboard + Mouse + Full Multi-Touch Per-pointerId) ----
  const keys = new Set();
  const blockPointers = new Set();
  const m1Pointers = new Set();
  const jumpPointers = new Set();
  const lookPointers = new Map();
  let joyPointerId = null, joyX = 0, joyY = 0;
  let touchSprint = false;
  let pinch = null;
  function clearLook() {
    lookPointers.clear();
    pinch = null;
  }
  function resetView() {
    clearLook();
    cam.dist = 4.25;
    cam.pitch = .245;
    cam.yaw = player.facingYaw - Math.PI;
  }
  document.getElementById('btnCamera').onclick = () => {
    resetView();
    topSettings.classList.remove('open');
  };
  // Safari can also emit native gestures while the canvas receives pointer events.
  const stopGameZoom = e => {
    if (!opening() && e.cancelable) e.preventDefault();
  };
  for (const name of ['gesturestart','gesturechange','gestureend','dblclick']) {
    document.addEventListener(name, stopGameZoom, {capture:true, passive:false});
  }
  for (const name of ['touchstart','touchmove','touchend']) {
    document.addEventListener(name, e => {
      // These controls are handled by Pointer Events. Leave settings clicks intact.
      if (e.touches.length > 1 || e.target.closest('#gameCanvas,#mobileControls,.hotbar-wrap')) stopGameZoom(e);
    }, {capture:true, passive:false});
  }
  window.addEventListener('orientationchange',clearLook);
  document.addEventListener('visibilitychange',clearLook);
  let mouseMovedDist = 0;

  function getDesiredMoveDir() {
    const held=(letter,arrow)=>Number(keys.has(letter)||(mode!=='local'&&keys.has(arrow)));
    const fwdKey=held('w','arrowup')-held('s','arrowdown');
    const strKey=held('d','arrowright')-held('a','arrowleft');
    const fwdIn = clamp(fwdKey - joyY, -1, 1);
    const strIn = clamp(strKey + joyX, -1, 1);
    const heading=mode==='local'?0:player.lockOn&&rival.visible?Math.atan2(player.x-rival.x,player.z-rival.z):cam.yaw;
    const sinY = Math.sin(heading), cosY = Math.cos(heading);
    let mx = -sinY * fwdIn + cosY * strIn;
    let mz = -cosY * fwdIn - sinY * strIn;
    const len = Math.hypot(mx, mz);
    if (len > 0.001) { mx /= len; mz /= len; }
    return { mx, mz, len: Math.min(1, Math.hypot(fwdIn, strIn)) };
  }

  window.addEventListener('keydown', (e) => {
    audio.unlock();
    const k = e.key.toLowerCase();
    if (['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright',' '].includes(k)) e.preventDefault();
    if(opening()) return;
    if(k==='escape'){menu();return}
    if(intermission) return;
    if (!keys.has(k)) {
      if (k === ' ') player.jumpBuf = 0.14;
      if (k === 'e') toggleSheathe();
      if (k === 'f') pressBlock();
      if (k === 'q') triggerDash();
      if (k === 'c') triggerChase();
      if (k === 't' && rival.visible) { player.lockOn = !player.lockOn; if (btnLock) btnLock.classList.toggle('active', player.lockOn); }
      if (k === '1') triggerSkill(0);
      if (k === '2') triggerSkill(1);
      if (k === '3') triggerSkill(2);
      if (k === 'g') triggerAwaken();
      if (k === 'b') setFinish(player.finish === 'gray' ? 'black' : 'gray');
      if (k === 'm') {
        const on = audio.toggle();
        const bm = document.getElementById('btnAudio'); if (bm) bm.classList.toggle('active', on);
      }
      if (k === 'r') begin(mode);
    }
    keys.add(k);
  });
  window.addEventListener('keyup', (e) => {
    const k = e.key.toLowerCase();
    keys.delete(k);
    if (k === 'l') {rival.heldGuard=false; if(mode==='local') rival.blocking=false;}
    if (k === 'f' && blockPointers.size === 0) releaseBlock();
  });

  window.addEventListener('blur', () => {
    keys.clear(); blockPointers.clear(); m1Pointers.clear(); jumpPointers.clear(); clearLook();
    joyPointerId = null; joyX = 0; joyY = 0;
    if (joyKnob) joyKnob.style.transform = 'translate3d(0px,0px,0)';
    if (joyBase) joyBase.classList.remove('active', 'sprinting');
    releaseBlock();
  });

  const overlay = document.getElementById('startOverlay');
  for(const b of overlay.querySelectorAll('[data-mode]')) b.onclick=()=>{
    audio.unlock();
    begin(b.dataset.mode);
  };

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    audio.unlock();
    if (overlay) overlay.classList.add('hidden');
    if (document.pointerLockElement === canvas && e.pointerType === 'mouse') {
      if (e.button === 0) triggerM1();
      if (e.button === 2) pressBlock();
      return;
    }
    if (e.pointerType === 'mouse' && e.button === 2) { pressBlock(); return; }
    if (lookPointers.size >= 2) return;
    mouseMovedDist = 0;
    lookPointers.set(e.pointerId, { x: e.clientX, y: e.clientY, touch:e.pointerType==='touch' });
    try { canvas.setPointerCapture(e.pointerId); } catch {}
    if (lookPointers.size === 2) {
      const pts = [...lookPointers.values()];
      const gap = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinch = pts.every(p=>p.touch) && gap>32 ? {gap, distance:cam.dist} : null;
    }
  });
  window.addEventListener('pointermove', (e) => {
    if (document.pointerLockElement === canvas) {
      cam.yaw -= e.movementX * 0.0032;
      cam.pitch = clamp(cam.pitch + e.movementY * 0.0026, -0.38, 0.72);
    } else if (lookPointers.has(e.pointerId)) {
      if (lookPointers.size === 1) {
        const prev = lookPointers.get(e.pointerId);
        const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
        mouseMovedDist += Math.hypot(dx, dy);
        prev.x = e.clientX; prev.y = e.clientY;
        const sx = e.pointerType === 'touch' ? 0.0086 : 0.0065;
        const sy = e.pointerType === 'touch' ? 0.0068 : 0.0052;
        cam.yaw -= dx * sx;
        cam.pitch = clamp(cam.pitch + dy * sy, -0.38, 0.72);
      } else {
        if (!pinch) return;
        Object.assign(lookPointers.get(e.pointerId),{x:e.clientX,y:e.clientY});
        const [a,b]=lookPointers.values();
        const gap=Math.hypot(a.x-b.x,a.y-b.y);
        const delta=gap-pinch.gap;
        const travel=Math.sign(delta)*Math.max(0,Math.abs(delta)-12);
        cam.dist=clamp(pinch.distance*Math.exp(-travel*.0035),2.65,7.5);
      }
    }
  });
  const endLook = (e) => {
    if (e.pointerType === 'mouse' && e.button === 2 && blockPointers.size === 0 && !keys.has('f')) releaseBlock();
    if (e.type === 'pointerup' && e.pointerType === 'mouse' && e.button === 0 && lookPointers.has(e.pointerId) && mouseMovedDist < 6) triggerM1();
    if (lookPointers.delete(e.pointerId)) pinch = null;
  };
  canvas.addEventListener('pointerup', endLook);
  canvas.addEventListener('pointercancel', endLook);
  canvas.addEventListener('lostpointercapture', endLook);
  window.addEventListener('pointerup', (e) => { if (lookPointers.has(e.pointerId)) endLook(e); });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (e.ctrlKey || opening()) return;
    cam.dist = clamp(cam.dist + e.deltaY * 0.0035, 2.35, 8.2);
  }, { passive: false });

  // Virtual Joystick (bottom-left)
  function updateJoy(cx, cy) {
    if (!joyBase || !joyKnob) return;
    const rect = joyBase.getBoundingClientRect();
    const maxR = rect.width * 0.39;
    const dx = cx - (rect.left + rect.width * 0.5);
    const dy = cy - (rect.top + rect.height * 0.5);
    const dist = Math.hypot(dx, dy);
    const clampedD = Math.min(dist, maxR);
    const kx = dist > 0.01 ? (dx / dist) * clampedD : 0;
    const ky = dist > 0.01 ? (dy / dist) * clampedD : 0;
    joyKnob.style.transform = `translate3d(${kx.toFixed(1)}px, ${ky.toFixed(1)}px, 0)`;
    const raw = Math.min(1, dist / Math.max(1, maxR));
    if (raw < 0.10) { joyX = 0; joyY = 0; }
    else {
      const mag = (raw - 0.10) / 0.90;
      joyX = (dx / dist) * mag;
      joyY = (dy / dist) * mag;
    }
    joyBase.classList.toggle('sprinting', raw > 0.86 || touchSprint);
  }
  if (joyZone) {
    joyZone.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation(); audio.unlock();
      if (overlay) overlay.classList.add('hidden');
      if (joyPointerId === null) {
        joyPointerId = e.pointerId;
        try { joyZone.setPointerCapture(e.pointerId); } catch {}
        if (joyBase) joyBase.classList.add('active');
        updateJoy(e.clientX, e.clientY);
      }
    });
    joyZone.addEventListener('pointermove', (e) => {
      if (e.pointerId === joyPointerId) { e.preventDefault(); updateJoy(e.clientX, e.clientY); }
    });
    const endJoy = (e) => {
      if (e.pointerId === joyPointerId) {
        joyPointerId = null; joyX = 0; joyY = 0;
        if (joyKnob) joyKnob.style.transform = 'translate3d(0px,0px,0)';
        if (joyBase) joyBase.classList.remove('active', 'sprinting');
      }
    };
    joyZone.addEventListener('pointerup', endJoy);
    joyZone.addEventListener('pointercancel', endJoy);
    joyZone.addEventListener('lostpointercapture', endJoy);
  }

  // Mobile Touch Buttons
  const bindHold = (el, set, onDown, onUp) => {
    if (!el) return;
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation(); audio.unlock();
      if (overlay) overlay.classList.add('hidden');
      set.add(e.pointerId);
      el.classList.add('pressed');
      try { el.setPointerCapture(e.pointerId); } catch {}
      onDown();
    });
    const up = (e) => {
      set.delete(e.pointerId);
      if (set.size === 0) { el.classList.remove('pressed'); if (onUp) onUp(); }
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
  };
  bindHold(btnJump, jumpPointers, () => { player.jumpBuf = 0.14; });
  bindHold(btnM1, m1Pointers, () => { triggerM1(); });
  bindHold(btnBlock, blockPointers, () => { pressBlock(); }, () => { if (!keys.has('f')) releaseBlock(); });

  const bindTap = (el, fn) => {
    if (!el) return;
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation(); audio.unlock();
      if (overlay) overlay.classList.add('hidden');
      fn();
    });
  };
  bindTap(btnDash, triggerDash);
  bindTap(btnChase, triggerChase);
  bindTap(btnSheathe, toggleSheathe);
  bindTap(btnLock, () => { if(!rival.visible) return; player.lockOn = !player.lockOn; if (btnLock) btnLock.classList.toggle('active', player.lockOn); });
  bindTap(btnSprint, () => { touchSprint = !touchSprint; if (btnSprint) btnSprint.classList.toggle('active', touchSprint); });

  // Hotbar Skill Slots (both clickable on desktop & tappable on mobile!)
  ['sk1', 'sk2', 'sk3'].forEach((id, idx) => bindTap(document.getElementById(id), () => triggerSkill(idx)));
  bindTap(document.getElementById('skG'), triggerAwaken);

  // Settings pills
  document.querySelectorAll('[data-finish]').forEach((b) => b.addEventListener('click', () => { audio.unlock(); setFinish(b.dataset.finish); }));
  document.querySelectorAll('[data-qual]').forEach((b) => b.addEventListener('click', () => { audio.unlock(); setQuality(b.dataset.qual); }));
  const btnA = document.getElementById('btnAudio');
  if (btnA) btnA.addEventListener('click', () => { audio.unlock(); btnA.classList.toggle('active', audio.toggle()); });
  const btnR = document.getElementById('btnReset');
  if (btnR) btnR.addEventListener('click', () => begin(mode));
  if (btnTouch) btnTouch.addEventListener('click', () => setTouchHud(!touchHudOn));
  if (btnPvp) btnPvp.addEventListener('click', menu);
  if (btnGear && topSettings) btnGear.addEventListener('click', () => topSettings.classList.toggle('open'));

  function resize() {
    const qual = QUALITY_PRESETS[renderer.qualityKey] || QUALITY_PRESETS.ultra;
    const dpr = Math.min(window.devicePixelRatio || 1, qual.dprCap, Math.sqrt((isTouchDevice?2100000:5000000)/Math.max(1,innerWidth*innerHeight)));
    const rect = canvas.getBoundingClientRect();
    renderer.resize(rect.width * dpr, rect.height * dpr);
  }
  window.addEventListener('resize', resize);
  if (isTouchDevice) setQuality('high');
  else resize();
  setTouchHud(touchHudOn);
  setFinish('black');

  function sampleSupportHeight(x, z, curY) {
    let h = groundHeight(x, z);
    for (const pl of forest.colliders.platforms) {
      const dx = x - pl.x, dz = z - pl.z;
      if (dx * dx + dz * dz < pl.r * pl.r && curY >= pl.topY - 0.55 && pl.topY > h) h = pl.topY;
    }
    return h;
  }

  function applyCollisions(ent) {
    const b = forest.colliders.bounds;
    ent.x = clamp(ent.x, b.minX, b.maxX);
    ent.z = clamp(ent.z, b.minZ, b.maxZ);
    const pRad = 0.30;
    for (const tr of forest.colliders.trunks) {
      const dx = ent.x - tr.x, dz = ent.z - tr.z;
      const d = Math.hypot(dx, dz), minD = tr.r + pRad;
      if (d < minD && d > 1e-4) {
        ent.x = tr.x + (dx / d) * minD;
        ent.z = tr.z + (dz / d) * minD;
      }
    }
  }

  function resolveBladeTrail(who, ent, figObj, colA, colB) {
    const meta = SLASH_META[ent.action];
    const t = meta ? ent.actionElapsed / ent.actionDur : 0;
    const flurry = ent.action === 'flurry';
    const stroke = flurry ? Math.min(4,Math.floor(t*5)) : 0;
    const phase = flurry ? t*5-stroke : t;
    // Don't paint a triangle across the draw, recovery or a change of direction.
    const active = meta && !ent.sheathed && (flurry ? phase>.05 && phase<.96 :
      t >= meta.hit0-.12 && t <= meta.hit1+.035);
    if (!active) {
      if (ent.prevBlade) renderer.breakTrail(who);
      ent.prevBlade = null;
      return;
    }
    const cur = getBladeWorld(figObj);
    const prev = ent.prevBlade;
    const life = flurry ? .095 : meta.heavy ? .17 : .135;
    const strength = meta.heavy ? 1.65 : 1.3;
    const direction = v3.sub(cur.tip,cur.base);
    const last = prev && v3.sub(prev.tip,prev.base);
    if (!prev || prev.stroke!==stroke || v3.dist(cur.base,prev.base)>.65 || v3.dot(last,direction)<0) {
      renderer.breakTrail(who);
      renderer.pushTrail(who,cur.base,cur.tip,colA,colB,life,strength);
    } else {
      // Interpolate the direction on a sphere so the blade never shortens mid-cut.
      const steps = Math.min(6,Math.max(1,Math.ceil(v3.dist(prev.tip,cur.tip)/.095)));
      for(let i=1;i<=steps;i++) {
        const u=i/steps;
        const base=v3.lerp(prev.base,cur.base,u);
        const axis=v3.norm(v3.lerp(last,direction,u));
        const tip=v3.add(base,v3.scale(axis,v3.dist(cur.base,cur.tip)));
        renderer.pushTrail(who,base,tip,colA,colB,life,strength);
      }
    }
    cur.stroke=stroke;
    ent.prevBlade=cur;
  }

  function handlePlayerHitOnRival(meta) {
    const d = distToRival();
    if (!rival.visible || d > meta.range || Math.abs(player.y-rival.y)>1.5 || rival.dashT>.06) return;
    if(rival.parryWin>0){
      rival.parryWin=0; player.staggerT=1.5; player.action=null; player.m1Queued=false;
      audio.playClash(true); hitStopT=.09; impactFlash=.6;
      renderer.spawnBurst(rival.x,rival.y+1,rival.z,25,P_TRAIL_B,4,.08);
      showCallout('COUNTER PARRY','cyan',.7);
      return;
    }
    const mid = [(player.x + rival.x) * 0.5, (player.y + rival.y) * 0.5 + 1.15, (player.z + rival.z) * 0.5];
    const dirX = (rival.x - player.x) / Math.max(0.05, d);
    const dirZ = (rival.z - player.z) / Math.max(0.05, d);

    // Simultaneous blade clash!
    if (rival.action && rival.actionElapsed / rival.actionDur > 0.15 && rival.actionElapsed / rival.actionDur < 0.72) {
      hitStopT = 0.085; impactFlash = 0.62; shakeAmt = 0.30;
      player.vx = -dirX * 5.0; player.vz = -dirZ * 5.0;
      rival.vx = dirX * 5.0; rival.vz = dirZ * 5.0;
      player.action = null; rival.action = null;
      player.awaken = Math.min(100, player.awaken + 14);
      audio.playClash(false);
      showCallout('BLADE CLASH!', 'gold', 0.85);
      renderer.spawnRing(mid, [dirX, 0, dirZ], 0.2, 2.5, P_TRAIL_A, 0.28);
      renderer.spawnBurst(mid[0], mid[1], mid[2], 24, [1.0, 0.85, 0.35], 3.8, 0.09);
      renderer.spawnLightning([mid[0], mid[1] - 0.6, mid[2]], [mid[0], mid[1] + 1.2, mid[2]], P_TRAIL_B, 0.22, 0.42);
      fxLightPos = mid; fxLightCol = [3.6, 2.8, 1.0];
      return;
    }

    if (rival.blocking && rival.staggerT <= 0 && (mode==='local'|| !meta.heavy)) {
      rival.guard=Math.max(0,rival.guard-(meta.heavy?24:14));
      rival.vx = dirX * 3.0; rival.vz = dirZ * 3.0;
      audio.playBlock();
      showCallout('GUARDED', 'silver', 0.55);
      renderer.spawnBurst(mid[0], mid[1], mid[2], 12, [0.95, 0.78, 0.42], 2.5, 0.075);
      fxLightPos = mid; fxLightCol = [2.2, 1.6, 0.6];
      return;
    }

    const dmg = meta.dmg * (player.awakenedT > 0 ? 1.45 : 1.0);
    rival.hp = Math.max(0, rival.hp - dmg);
    rival.vx = dirX * meta.kb; rival.vz = dirZ * meta.kb;
    if (meta.launch) { rival.vy = meta.launch; rival.grounded = false; }
    rival.staggerT = meta.heavy ? 0.52 : 0.28;
    rival.action = null; rival.telegraphT = 0; rival.blocking = false;
    player.awaken = Math.min(100, player.awaken + (meta.heavy ? 14 : 9));
    hitStopT = meta.heavy ? 0.065 : 0.032;
    shakeAmt = meta.heavy ? 0.26 : 0.12;
    impactFlash = meta.heavy ? 0.42 : 0.16;
    audio.playHit(meta.heavy);
    renderer.spawnBurst(rival.x, rival.y + 1.15, rival.z, meta.heavy ? 22 : 12, meta.heavy ? P_TRAIL_A : P_TRAIL_B, meta.heavy ? 3.8 : 2.6, 0.09);
    renderer.spawnLightning([player.x, player.y + 1.2, player.z], [rival.x, rival.y + 1.1, rival.z], player.awakenedT > 0 ? P_AWK_A : P_TRAIL_B, 0.18, 0.28);
    if (meta.heavy) renderer.spawnRing([rival.x, rival.y + 1.1, rival.z], [dirX, 0.3, dirZ], 0.15, 2.2, P_TRAIL_A, 0.24);
    fxLightPos = mid; fxLightCol = meta.heavy ? [3.4, 2.2, 0.6] : [1.0, 2.4, 3.2];

    if (rival.hp <= 0 && !intermission) {
      rival.visible = false;
      player.awaken = Math.min(100, player.awaken + 26);
      impactFlash = 0.78; shakeAmt = 0.38;
      point(0);
      renderer.spawnRing([rival.x, rival.y + 1.0, rival.z], [0, 1, 0], 0.2, 4.2, P_TRAIL_A, 0.46);
      renderer.spawnBurst(rival.x, rival.y + 1.0, rival.z, 34, R_TRAIL_A, 4.4, 0.11);
      audio.playClash(true);
    }
  }

  function handleRivalHitOnPlayer(meta) {
    const d = distToRival();
    if (Math.abs(player.y-rival.y)>1.5 || d > meta.range + 0.25 || player.dashT > 0.06) return;
    const mid = [(player.x + rival.x) * 0.5, (player.y + rival.y) * 0.5 + 1.15, (player.z + rival.z) * 0.5];
    const dirX = (player.x - rival.x) / Math.max(0.05, d);
    const dirZ = (player.z - rival.z) / Math.max(0.05, d);

    // PERFECT PARRY!!
    if (player.parryWin > 0) {
      player.parryWin = 0; player.parryFlash = 1.0; player.parryMeter = 100;
      player.awaken = Math.min(100, player.awaken + 28);
      rival.staggerT = 1.50; rival.action = null; rival.telegraphT = 0;
      rival.vx = -dirX * 6.5; rival.vz = -dirZ * 6.5;
      hitStopT = 0.11; impactFlash = 0.88; shakeAmt = 0.36;
      audio.playClash(true);
      showCallout('PERFECT PARRY!', 'cyan', 1.10);
      renderer.spawnRing(mid, [dirX, 0, dirZ], 0.22, 3.6, P_TRAIL_B, 0.34);
      renderer.spawnRing(mid, [0, 1, 0], 0.22, 2.8, P_TRAIL_A, 0.30);
      renderer.spawnBurst(mid[0], mid[1], mid[2], 32, P_TRAIL_B, 4.6, 0.10);
      for (let i = 0; i < 4; i++) {
        renderer.spawnLightning(mid, [mid[0] + (Math.random() - 0.5) * 3.0, mid[1] + 0.8 + Math.random() * 1.4, mid[2] + (Math.random() - 0.5) * 3.0], i % 2 ? P_TRAIL_A : P_TRAIL_B, 0.26, 0.42);
      }
      fxLightPos = mid; fxLightCol = [1.4, 3.2, 4.2];
      return;
    }

    // Blocked!
    if (player.blocking && player.blockMeter > 8) {
      player.blockMeter = Math.max(0, player.blockMeter - (meta.heavy ? 24 : 14));
      player.vx = dirX * 3.6; player.vz = dirZ * 3.6;
      hitStopT = 0.032; shakeAmt = 0.10;
      audio.playBlock();
      showCallout('BLOCKED', 'gold', 0.48);
      renderer.spawnRing(mid, [dirX, 0, dirZ], 0.14, 1.3, P_TRAIL_A, 0.18);
      renderer.spawnBurst(mid[0], mid[1], mid[2], 14, P_TRAIL_A, 2.8, 0.075);
      fxLightPos = mid; fxLightCol = [2.8, 1.9, 0.6];
      return;
    }

    // Clean hit on player
    player.hp = Math.max(0, player.hp - meta.dmg * (mode==='local'?1:.82));
    player.staggerT = 0.26; player.action = null;
    player.vx = dirX * 3.8; player.vz = dirZ * 3.8;
    shakeAmt = 0.22; impactFlash = 0.30;
    audio.playHit(false);
    renderer.spawnBurst(player.x, player.y + 1.15, player.z, 16, R_TRAIL_A, 3.0, 0.09);
    fxLightPos = [player.x, player.y + 1.1, player.z]; fxLightCol = [3.2, 0.5, 1.0];
    if (player.hp <= 0 && !intermission) {
      point(1);
      renderer.spawnRing([player.x, player.y + 1.0, player.z], [0, 1, 0], 0.2, 3.2, R_TRAIL_A, 0.42);
    }
  }

  function controlSecond(dt){
    faceToward(rival,player.x,player.z);
    if(rival.dashT>0) return;
    const x=Number(keys.has('arrowright'))-Number(keys.has('arrowleft'));
    const z=Number(keys.has('arrowdown'))-Number(keys.has('arrowup'));
    const len=Math.hypot(x,z);
    const defending=keys.has('l');
    if(!defending) rival.guard=Math.min(100,rival.guard+20*dt);
    rival.blocking=defending&&rival.guard>8;
    if(rival.blocking&&!rival.heldGuard&&rival.guard>=20){
      rival.parryWin=.24; rival.guard-=14;
    }
    rival.heldGuard=defending;
    const speed=(rival.blocking?2.3:5.1)/Math.max(1,len);
    rival.vx=x*speed; rival.vz=z*speed;
    if(keys.has('i')&&rival.grounded){rival.vy=8.4;rival.grounded=false}
    if(rival.blocking) return;
    if(keys.has('j')&&!rival.dashCD){
      rival.dashT=.20; rival.dashCD=.95;
      rival.vx=19.5*(len?x/len:Math.sin(rival.facingYaw));
      rival.vz=19.5*(len?z/len:Math.cos(rival.facingYaw));
      audio.playDash();
    } else if(keys.has('k')){
      rival.chain=rival.chainT?rival.chain%4+1:1;
      rival.chainT=.83;
      rival.action='m1_'+rival.chain;
      const meta=SLASH_META[rival.action];
      rival.actionDur=meta.dur; rival.actionElapsed=0; rival.hitTicksDone=0;
      rival.vx=Math.sin(rival.facingYaw)*meta.lunge;
      rival.vz=Math.cos(rival.facingYaw)*meta.lunge;
      rival.prevBlade=null; renderer.breakTrail('rival'); audio.playSlash(rival.chain,meta.heavy);
    }
  }

  function stepRivalAI(dt) {
    if (!rival.visible) return;
    rival.dashCD=Math.max(0,rival.dashCD-dt);
    rival.chainT=Math.max(0,rival.chainT-dt);
    rival.parryWin=Math.max(0,rival.parryWin-dt);
    rival.staggerT = Math.max(0, rival.staggerT - dt);
    rival.parryFlash = Math.max(0, rival.parryFlash - dt * 3.5);
    rival.dashT = Math.max(0, rival.dashT - dt);
    if(mode!=='local' && rival.blockTimer > 0) { rival.blockTimer -= dt; rival.blocking = rival.blockTimer > 0; }
    else rival.blocking = false;

    const d = distToRival();
    if (rival.staggerT <= 0) {
      if (rival.telegraphT > 0) {
        faceToward(rival, player.x, player.z);
        rival.telegraphT -= dt;
        if (rival.telegraphT <= 0 && rival.queuedAction) {
          const act = rival.queuedAction; rival.queuedAction = null;
          rival.action = act; rival.actionElapsed = 0; rival.actionDur = SLASH_META[act].dur * 1.12;
          rival.hitTicksDone = 0; rival.prevBlade = null;
          renderer.breakTrail('rival');
          const s = Math.sin(rival.facingYaw), c = Math.cos(rival.facingYaw);
          rival.vx = s * SLASH_META[act].lunge * 0.9; rival.vz = c * SLASH_META[act].lunge * 0.9;
          audio.playSlash(1, SLASH_META[act].heavy);
        }
      } else if (rival.action) {
        rival.actionElapsed += dt;
        const meta = SLASH_META[rival.action];
        const t = rival.actionElapsed / rival.actionDur;
        if (rival.hitTicksDone === 0 && t >= meta.hit0 && t <= meta.hit1) {
          rival.hitTicksDone = 1;
          handleRivalHitOnPlayer(meta);
        }
        if (t >= 1.0) {
          rival.action = null;
          if (rival.comboLeft > 0 && d < 3.6) {
            rival.comboLeft--;
            rival.queuedAction = rival.comboLeft === 0 ? 'm1_3' : 'm1_2';
            rival.telegraphT = rival.telegraphDur = 0.28;
          } else {
            rival.aiTimer = 0.72 + Math.random() * 0.65;
          }
        }
      } else if(mode==='local'){
        controlSecond(dt);
      } else if (mode==='hunt') {
        faceToward(rival, player.x, player.z);
        rival.aiTimer -= dt;
        const toX = (player.x - rival.x) / Math.max(0.05, d);
        const toZ = (player.z - rival.z) / Math.max(0.05, d);
        const strX = -toZ * rival.strafeSign, strZ = toX * rival.strafeSign;
        if (d > 3.1) {
          rival.vx = lerp(rival.vx, toX * 4.5 + strX * 1.6, 1 - Math.exp(-9 * dt));
          rival.vz = lerp(rival.vz, toZ * 4.5 + strZ * 1.6, 1 - Math.exp(-9 * dt));
        } else {
          rival.vx = lerp(rival.vx, strX * 2.8, 1 - Math.exp(-9 * dt));
          rival.vz = lerp(rival.vz, strZ * 2.8, 1 - Math.exp(-9 * dt));
        }
        if (rival.aiTimer <= 0) {
          if (d < 3.3) {
            if (Math.random() < 0.26) { rival.blockTimer = 0.72; rival.aiTimer = 0.9; }
            else {
              rival.queuedAction = 'm1_1'; rival.comboLeft = Math.random() < 0.65 ? 2 : 1;
              rival.telegraphT = rival.telegraphDur = 0.42;
            }
          } else if (d < 8.5 && Math.random() < 0.55) {
            // Eerie shadow flash-step closer!
            const p0 = [rival.x, rival.y + 1.0, rival.z];
            rival.vx = toX * 13.5; rival.vz = toZ * 13.5; rival.dashT = 0.22; rival.aiTimer = 0.48;
            renderer.spawnLightning(p0, [p0[0] + toX * 2.8, p0[1], p0[2] + toZ * 2.8], R_TRAIL_A, 0.20, 0.30);
            audio.playDash();
          } else {
            rival.strafeSign *= -1;
            rival.aiTimer = 0.55;
          }
        }
      } else {
        faceToward(rival, player.x, player.z);
        rival.vx *= Math.exp(-8 * dt); rival.vz *= Math.exp(-8 * dt);
      }
    } else {
      rival.vx *= Math.exp(-6 * dt); rival.vz *= Math.exp(-6 * dt);
    }

    rival.vy -= 19.2 * dt;
    rival.x += rival.vx * dt; rival.z += rival.vz * dt; rival.y += rival.vy * dt;
    if (!rival.action && rival.dashT <= 0) { rival.vx *= Math.exp(-3.5 * dt); rival.vz *= Math.exp(-3.5 * dt); }
    applyCollisions(rival);
    const rf = sampleSupportHeight(rival.x, rival.z, rival.y);
    if(mode==='local'&&rival.y>rf+.08) rival.grounded=false;
    if (rival.y <= rf) { rival.y = rf; rival.vy = 0; rival.grounded = true; }

    rivalAnim.update(dt, {
      speed: rival.action ? 0 : Math.hypot(rival.vx, rival.vz), maxRun: 4.9, maxSprint: 8.4,
      grounded: rival.grounded, vy: rival.vy, lookYawDiff: 0,
      worldX: rival.x, worldY: rival.y, worldZ: rival.z, facingYaw: rival.facingYaw,
      combat: {
        sheathed: rival.sheathed, drawT: 0, action: rival.action,
        queued: mode==='local' && keys.has('k'),
        actionT: rival.action ? rival.actionElapsed / rival.actionDur : 0,
        blocking: rival.blocking, parryFlash: rival.parryFlash,
        staggerT: rival.staggerT > 0 ? Math.min(1, rival.staggerT * 1.4) : 0,
        dashT: rival.dashT > 0 ? Math.min(1, rival.dashT * 5) : 0,
        telegraphT: rival.telegraphT > 0 ? (1 - rival.telegraphT / Math.max(0.01, rival.telegraphDur)) : 0,
      },
    });
    resolveBladeTrail('rival', rival, rivalFig, R_TRAIL_A, R_TRAIL_B);
  }

  function stepPhysics(dt) {
    if (calloutT > 0) {
      calloutT -= dt;
      if (calloutT <= 0 && calloutEl) calloutEl.className = '';
    }
    if(intermission>0){
      intermission=Math.max(0,intermission-dt);
      renderer.updateParticles(dt,[player.x,player.y,player.z]);
      if(!intermission){
        if(score.includes(3)){menu();return}
        resetPlayer(); showCallout('ROUND '+(1+score[0]+score[1]),'gold',.85);
      }
      return;
    }
    fxLightCol[0] *= Math.exp(-7.5 * dt);
    fxLightCol[1] *= Math.exp(-7.5 * dt);
    fxLightCol[2] *= Math.exp(-7.5 * dt);
    impactFlash = Math.max(0, impactFlash - dt * 3.6);
    shakeAmt = Math.max(0, shakeAmt - dt * 1.8);

    if (hitStopT > 0) {
      hitStopT -= dt;
      renderer.updateParticles(dt * 0.2, [player.x, player.y, player.z]);
      return;
    }

    player.drawT = Math.max(0, player.drawT - dt);
    player.comboWin = Math.max(0, player.comboWin - dt);
    player.parryWin = Math.max(0, player.parryWin - dt);
    player.parryFlash = Math.max(0, player.parryFlash - dt * 3.6);
    player.staggerT = Math.max(0, player.staggerT - dt);
    player.dashT = Math.max(0, player.dashT - dt);
    player.dashCD = Math.max(0, player.dashCD - dt);
    player.chaseCD = Math.max(0, player.chaseCD - dt);
    player.awakenAnimT = Math.max(0, player.awakenAnimT - dt);
    for (let i = 0; i < 3; i++) player.cds[i] = Math.max(0, player.cds[i] - dt);
    if (player.awakenedT > 0) {
      player.awakenedT = Math.max(0, player.awakenedT - dt);
      player.awaken = (player.awakenedT / 12.0) * 100;
      if (Math.random() < dt * 7) {
        renderer.spawnLightning([player.x + (Math.random()-0.5)*0.7, player.y + 0.3, player.z + (Math.random()-0.5)*0.7],
          [player.x + (Math.random()-0.5)*0.9, player.y + 1.9, player.z + (Math.random()-0.5)*0.9], Math.random() < 0.5 ? P_AWK_A : P_AWK_B, 0.14, 0.22);
      }
    }
    if (!player.blocking) player.blockMeter = Math.min(100, player.blockMeter + dt * 20);
    player.parryMeter = Math.min(100, player.parryMeter + dt * 28);

    // Hold M1 to keep chaining fast combos!
    if (m1Pointers.size > 0 || keys.has('x')) triggerM1();

    // Sync scabbard mount smoothly during draw/sheathe
    if (player.drawT>0 && !player.action && !player.blocking) {
      const progress = player.drawT/.30;
      const drawn = player.sheathed ? progress : 1-progress;
      fig.setSheathed(drawn<.5,drawn*.93);
    } else fig.setSheathed(player.sheathed,0);

    // Player movement (suppressed partially during slash/dash/stagger)
    const mv = getDesiredMoveDir();
    const joyMag = Math.hypot(joyX, joyY);
    const sprinting = mode!=='local' && (keys.has('shift') || touchSprint || joyMag > 0.86);
    const maxRun = 5.1, maxSprint = player.awakenedT > 0 ? 10.2 : 8.7;
    if (!player.action && player.dashT <= 0 && player.staggerT <= 0) {
      const spdMul = player.blocking ? 0.45 : 1.0;
      const targetSpd = (sprinting ? maxSprint : maxRun) * mv.len * spdMul;
      const accel = player.grounded ? 20.0 : 8.5;
      player.vx = lerp(player.vx, mv.mx * targetSpd, 1 - Math.exp(-accel * dt));
      player.vz = lerp(player.vz, mv.mz * targetSpd, 1 - Math.exp(-accel * dt));
      if (mv.len > 0.05 && !player.lockOn) {
        player.facingYaw += wrapAngle(Math.atan2(mv.mx, mv.mz) - player.facingYaw) * (1 - Math.exp(-16 * dt));
      } else if (player.lockOn && rival.visible) {
        player.facingYaw += wrapAngle(Math.atan2(rival.x - player.x, rival.z - player.z) - player.facingYaw) * (1 - Math.exp(-18 * dt));
      }
    } else if (player.action || player.staggerT > 0) {
      player.vx *= Math.exp(-5.8 * dt);
      player.vz *= Math.exp(-5.8 * dt);
    }

    // Active Player Attack Hit Check
    if (player.action) {
      player.actionElapsed += dt;
      const meta = SLASH_META[player.action];
      const t = player.actionElapsed / player.actionDur;
      if (meta.multi) {
        const expected = Math.min(meta.multi, Math.floor(t * meta.multi + .5));
        if (expected > player.hitTicksDone && t >= meta.hit0) {
          player.hitTicksDone = expected;
          audio.playSlash(expected, false);
          handlePlayerHitOnRival(meta);
        }
      } else if (player.hitTicksDone === 0 && t >= meta.hit0 && t <= meta.hit1) {
        player.hitTicksDone = 1;
        handlePlayerHitOnRival(meta);
      }
      if (t >= 1.0) {
        player.action = null;
        if (player.m1Queued) { player.m1Queued = false; triggerM1(); }
      }
    }

    if (player.grounded) { player.coyote = 0.13; player.jumpsLeft = 2; }
    else player.coyote = Math.max(0, player.coyote - dt);
    if (player.jumpBuf > 0) player.jumpBuf -= dt;

    if (player.jumpBuf > 0 && (player.coyote > 0 || (mode!=='local' && player.jumpsLeft > 0)) && player.staggerT <= 0) {
      const isDouble = player.coyote <= 0;
      player.vy = isDouble ? 7.8 : 8.5;
      player.grounded = false; player.coyote = 0; player.jumpBuf = 0;
      player.jumpsLeft = isDouble ? 0 : 1;
      if (isDouble) {
        animator.triggerDoubleJump();
        renderer.spawnRing([player.x, player.y + 0.15, player.z], [0, 1, 0], 0.15, 1.35, P_TRAIL_B, 0.24);
        renderer.spawnBurst(player.x, player.y + 0.18, player.z, 18, P_TRAIL_B, 2.7, 0.09);
      } else {
        renderer.spawnBurst(player.x, player.y + 0.05, player.z, 12, [0.55, 0.65, 0.78], 1.7, 0.08);
      }
      audio.playJump(isDouble);
    }

    const jumpHeld = keys.has(' ') || jumpPointers.size > 0;
    if (!jumpHeld && player.vy > 3.6) player.vy *= 0.90;
    player.vy -= 19.2 * dt;

    const oldX=player.x, oldZ=player.z;
    player.x += player.vx * dt; player.z += player.vz * dt; player.y += player.vy * dt;
    applyCollisions(player);

    const floorY = sampleSupportHeight(player.x, player.z, player.y);
    if (player.y <= floorY) {
      if (!player.grounded && player.vy < -3.0) {
        const str = clamp(-player.vy / 12.0, 0.25, 1.0);
        animator.triggerLand(str); audio.playLand(str);
        renderer.spawnBurst(player.x, floorY + 0.05, player.z, 14, [0.62, 0.72, 0.86], 2.0 * str, 0.08);
      }
      player.y = floorY; player.vy = 0; player.grounded = true;
    } else if (player.y > floorY + 0.08) player.grounded = false;

    const hSpd = Math.hypot(player.vx, player.vz);
    animator.update(dt, {
      speed: player.action ? 0 : Math.min(hSpd,Math.hypot(player.x-oldX,player.z-oldZ)/Math.max(dt,.0001)), maxRun, maxSprint, grounded: player.grounded, vy: player.vy,
      lookYawDiff: wrapAngle(cam.yaw + Math.PI - player.facingYaw),
      worldX: player.x, worldY: player.y, worldZ: player.z, facingYaw: player.facingYaw,
      combat: {
        sheathed: player.sheathed,
        drawT: player.drawT > 0 ? (1 - player.drawT / 0.30) : 0,
        action: player.action, queued:player.m1Queued,
        actionT: player.action ? player.actionElapsed / player.actionDur : 0,
        blocking: player.blocking, parryFlash: player.parryFlash,
        staggerT: player.staggerT > 0 ? Math.min(1, player.staggerT * 2.5) : 0,
        dashT: player.dashT > 0 ? Math.min(1, player.dashT * 5) : 0,
        awakenT: player.awakenAnimT > 0 ? (1 - player.awakenAnimT / 0.55) : 0,
      },
    });
    if (animator.footPlantEvent && hSpd > 0.8 && !player.action) {
      audio.playStep(sprinting);
      renderer.spawnBurst(player.x, player.y + 0.03, player.z, sprinting ? 7 : 3, [0.58, 0.68, 0.82], 1.1, 0.055);
    }

    const pTA = player.awakenedT > 0 ? P_AWK_A : P_TRAIL_A;
    const pTB = player.awakenedT > 0 ? P_AWK_B : P_TRAIL_B;
    resolveBladeTrail('player', player, fig, pTA, pTB);

    stepRivalAI(dt);

    // Camera with lock-on & subtle dynamic combat shake
    if (mode!=='local' && player.lockOn && rival.visible) {
      const wantYaw = Math.atan2(player.x-rival.x,player.z-rival.z)+.44;
      cam.yaw += wrapAngle(wantYaw - cam.yaw) * (1 - Math.exp(-8 * dt));
    }
    const wantFov = lerp(49, 59, clamp((hSpd - 3.8) / 7.5, 0, 1)) + (player.dashT > 0 ? 7 : 0);
    cam.fov = lerp(cam.fov, wantFov, 1 - Math.exp(-8 * dt));
    const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    const shOff = 0.42;
    const tgt = [
      player.x + Math.cos(cam.yaw) * shOff * 0.25,
      player.y + 1.04,
      player.z - Math.sin(cam.yaw) * shOff * 0.25,
    ];
    let cx = tgt[0] + Math.sin(cam.yaw) * cp * cam.dist + Math.cos(cam.yaw) * shOff * 0.4;
    let cy = tgt[1] + sp * cam.dist + 0.14;
    let cz = tgt[2] + Math.cos(cam.yaw) * cp * cam.dist - Math.sin(cam.yaw) * shOff * 0.4;
    if(player.lockOn && rival.visible && mode==='hunt'){
      const offset=Math.min(distToRival()*.24,.88);
      tgt[0]+=Math.cos(cam.yaw)*offset;
      tgt[2]-=Math.sin(cam.yaw)*offset;
    }
    if(mode==='local'){
      cam.yaw=0;
      tgt[0]=(player.x+rival.x)/2; tgt[2]=(player.z+rival.z)/2; tgt[1]=(player.y+rival.y)/2+.75;
      const distance=4.1+distToRival()*.84*Math.max(1,canvas.height/canvas.width);
      cx=tgt[0]; cy=tgt[1]+distance*.64; cz=tgt[2]+distance*.78;
    }
    // Stop the shoulder camera before it passes behind a trunk.
    if(mode!=='local'){
      const dx=cx-tgt[0],dz=cz-tgt[2],len=Math.hypot(dx,dz);
      let travel=len;
      for(const trunk of forest.colliders.trunks){
        const x=trunk.x-tgt[0], z=trunk.z-tgt[2];
        const along=(x*dx+z*dz)/len,side=(x*dz-z*dx)/len;
        const radius=trunk.r+.16;
        if(along>0 && Math.abs(side)<radius) travel=Math.min(travel,Math.max(1.65,along-Math.sqrt(radius*radius-side*side)));
      }
      cx=tgt[0]+dx*travel/len;cz=tgt[2]+dz*travel/len;
    }
    cy = Math.max(cy, groundHeight(cx, cz) + 0.45);
    const ck = 1 - Math.exp(-12 * dt);
    cam.pos[0] = lerp(cam.pos[0], cx, ck); cam.pos[1] = lerp(cam.pos[1], cy, ck); cam.pos[2] = lerp(cam.pos[2], cz, ck);
    cam.target[0] = lerp(cam.target[0], tgt[0], ck); cam.target[1] = lerp(cam.target[1], tgt[1], ck); cam.target[2] = lerp(cam.target[2], tgt[2], ck);

    renderer.updateParticles(dt, [player.x, player.y, player.z]);

    // Update HUD bars & live cooldown overlays
    if (pHpFill) pHpFill.style.width = `${player.hp}%`;
    if (pGuardFill) pGuardFill.style.width = `${player.blockMeter}%`;
    if (pParryFill) pParryFill.style.width = `${player.parryMeter}%`;
    if (pAwkFill) pAwkFill.style.width = `${player.awaken}%`;
    if (rHpFill) rHpFill.style.width = `${(rival.hp / rival.maxHp) * 100}%`;
    if (rHud) rHud.style.opacity = rival.visible ? '1' : '0.35';
    document.getElementById('rGuard').style.width=rival.guard+'%';
    if (hudStreak) hudStreak.textContent = mode==='roam'?'ROAM':score.join(' : ');
    if (hudState) {
      hudState.textContent = player.parryWin > 0 ? 'PARRY'
        : player.blocking ? 'GUARD'
        : player.action ? ({m1_1:'RISE',m1_2:'SWEEP',m1_3:'CROSS',m1_4:'FINISH'})[player.action] || player.action.toUpperCase()
        : player.sheathed ? 'SHEATHED'
        : !player.grounded ? (player.jumpsLeft === 0 ? '2× JUMP' : 'LEAP')
        : hSpd > 5.8 ? 'SPRINT' : hSpd > 0.6 ? 'RUN' : 'READY';
    }
    if (btnJump) {
      btnJump.classList.toggle('air-double', !player.grounded && player.jumpsLeft === 1);
      if (jumpSub) jumpSub.textContent = !player.grounded && player.jumpsLeft === 1 ? '2× AIR' : 'JUMP';
    }
    ['sk1', 'sk2', 'sk3'].forEach((id, i) => {
      const el = document.getElementById(id);
      if (!el) return;
      const cdEl = el.querySelector('.cd');
      el.classList.toggle('cooling', player.cds[i] > 0);
      if (cdEl) cdEl.textContent = player.cds[i] > 0 ? player.cds[i].toFixed(1) : '';
    });
    const skG = document.getElementById('skG');
    if (skG) skG.classList.toggle('ready', player.awaken >= 100 || player.awakenedT > 0);
  }

  function renderFrame() {
    const shX = (Math.random() - 0.5) * shakeAmt;
    const shY = (Math.random() - 0.5) * shakeAmt;
    const cp = [cam.pos[0] + shX, cam.pos[1] + shY, cam.pos[2]];
    const rAura = rival.telegraphT > 0 ? [1.0, 0.16, 0.28] : rival.staggerT > 0 ? [0.28, 0.90, 1.0] : [0.55, 0.12, 0.25];
    const rAuraAmt = opening()?0:rival.telegraphT > 0 ? 0.95 : rival.staggerT > 0 ? 0.45 : rival.blocking ? 0.35 : 0.10;
    const pAura = player.parryWin > 0 ? P_TRAIL_B : player.awakenedT > 0 ? P_AWK_A : player.blocking ? P_TRAIL_A : P_TRAIL_B;
    const pAuraAmt = player.parryWin > 0 ? 0.85 : player.awakenedT > 0 ? 0.72 : player.blocking ? 0.38 : 0.0;
    renderer.render(
      cp, cam.target, cam.fov, [player.x, player.y, player.z],
      [{ fig: rivalFig, isRival: true, visible: rival.visible, rimCol: [0.68, 0.82, 1.02], auraCol: rAura, auraAmt: rAuraAmt }],
      { lightPos: fxLightPos, lightCol: fxLightCol, impactFlash, playerAuraCol: pAura, playerAuraAmt: pAuraAmt }
    );
  }

  function titleShot(){
    renderer.updateParticles(2,[spawnX,groundHeight(spawnX,spawnZ),spawnZ]);
    const narrow=canvas.width/canvas.height<1;
    const pose=(anim,x,y,z,yaw)=>anim.update(.016,{
      speed:0,maxRun:5,maxSprint:8,grounded:true,vy:0,lookYawDiff:0,
      worldX:x,worldY:y,worldZ:z,facingYaw:yaw,combat:{sheathed:false}
    });
    fig.setSheathed(false);
    const y=groundHeight(spawnX,spawnZ);
    pose(animator,spawnX,y,spawnZ,Math.PI-.55);
    pose(rivalAnim,spawnX-(narrow?.38:.56),y,spawnZ+.84,Math.PI-.25);
    cam.pos=[spawnX+.21,y+1.34,spawnZ-1.21];
    cam.target=[spawnX+(narrow?-.074:.24),y+(narrow?1.02:1.23),spawnZ];
    cam.fov=narrow?55:42;
    rival.visible=true; player.action=null;
    shakeAmt=0; impactFlash=0;
    Object.assign(rival,{telegraphT:0,staggerT:0,blocking:false});
    Object.assign(player,{parryWin:0,awakenedT:0,blocking:false});
    fxLightPos=[spawnX+.48,y+1.35,spawnZ-.42]; fxLightCol=[.37,.21,.115];
    renderFrame();
  }
  titleShot();
  window.addEventListener('resize',()=>{if(opening()) titleShot()});
  let lastT = performance.now(), fpsAcc = 0, fpsCnt = 0;
  function loop(now) {
    const dt = clamp((now-lastT)*.001,0,.067); lastT = now;
    if(opening()){requestAnimationFrame(loop);return}
    const steps=Math.max(1,Math.ceil(dt*60));
    for(let i=0;i<steps&&!opening();i++) stepPhysics(dt/steps);
    if(!opening()) renderFrame();
    fpsAcc += 1 / Math.max(0.001, dt); fpsCnt++;
    if (fpsCnt >= 15 && hudFps) { hudFps.textContent = Math.round(fpsAcc / fpsCnt) + ' FPS'; fpsAcc = 0; fpsCnt = 0; }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
}
