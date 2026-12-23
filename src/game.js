// Third-person game controller tying together Body-kun physics, walkable boulders/logs,
// tree-trunk collision, spring camera, procedural animator, audio, HDR WebGL2 renderer & HUD.

import { clamp, lerp, wrapAngle } from './math.js';
import { createBodyKun } from './body_kun.js';
import { createDarkForest, groundHeight, trailX } from './forest.js';
import { BodyKunAnimator } from './animator.js';
import { ForestGameRenderer, MOODS, QUALITY_PRESETS } from './renderer.js';
import { ForestAudio } from './audio.js';

export function bootGame(opts = {}) {
  const canvas = document.getElementById('gameCanvas');
  const errEl = document.getElementById('errBox');
  const hudState = document.getElementById('hudState');
  const hudFps = document.getElementById('hudFps');

  let renderer, forest, fig, animator, audio;
  try {
    forest = createDarkForest();
    fig = createBodyKun('reference', { showKatana: true });
    animator = new BodyKunAnimator(fig);
    renderer = new ForestGameRenderer(canvas, forest, fig);
    audio = new ForestAudio();
  } catch (e) {
    if (errEl) { errEl.textContent = e && e.stack ? e.stack : String(e); errEl.style.display = 'block'; }
    console.error(e);
    return;
  }

  // Player physics state spawned right on the winding misty forest trail looking into -Z
  const spawnZ = 4.6;
  const spawnX = trailX(spawnZ);
  const player = {
    x: spawnX,
    y: groundHeight(spawnX, spawnZ),
    z: spawnZ,
    vx: 0,
    vy: 0,
    vz: 0,
    facingYaw: Math.PI, // Body-kun's +Z front faces down the trail toward -Z!
    grounded: true,
    coyote: 0.12,
    jumpBuf: 0,
    jumpsLeft: 2,
    hasKatana: true,
    finish: 'gray',
  };

  // Smooth third-person spring camera state
  const cam = {
    yaw: 0,      // 0 = behind player looking toward -Z
    pitch: 0.14, // subtle cinematic upward view framing canopy arch
    dist: 4.15,
    fov: 46,
    pos: [spawnX + 0.45, player.y + 2.05, spawnZ + 4.15],
    target: [spawnX, player.y + 1.15, spawnZ],
  };

  const keys = new Set();
  let dragging = false, lastX = 0, lastY = 0;

  function setFinish(fin) {
    player.finish = fin;
    renderer.setFinish(fin);
    document.querySelectorAll('[data-finish]').forEach((b) => b.classList.toggle('active', b.dataset.finish === fin));
  }
  function setMood(m) {
    if (!MOODS[m]) return;
    renderer.moodKey = m;
    document.querySelectorAll('[data-mood]').forEach((b) => b.classList.toggle('active', b.dataset.mood === m));
  }
  function setQuality(q) {
    if (!QUALITY_PRESETS[q]) return;
    renderer.qualityKey = q;
    resize();
    document.querySelectorAll('[data-qual]').forEach((b) => b.classList.toggle('active', b.dataset.qual === q));
  }
  function triggerSlash() {
    if (!player.hasKatana) return;
    animator.triggerSlash();
    audio.playSlash();
    renderer.spawnBurst(player.x + Math.sin(player.facingYaw) * 0.9, player.y + 1.1, player.z + Math.cos(player.facingYaw) * 0.9, 14, [0.78, 0.88, 0.82], 2.2, 0.065);
  }
  function resetPlayer() {
    player.x = spawnX; player.z = spawnZ; player.y = groundHeight(spawnX, spawnZ);
    player.vx = 0; player.vy = 0; player.vz = 0; player.facingYaw = Math.PI;
    player.grounded = true; player.jumpsLeft = 2; cam.yaw = 0; cam.pitch = 0.14;
  }

  window.addEventListener('keydown', (e) => {
    audio.unlock();
    const k = e.key.toLowerCase();
    if (['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright',' '].includes(k)) e.preventDefault();
    if (!keys.has(k)) {
      if (k === ' ') player.jumpBuf = 0.13;
      if (k === 'e') triggerSlash();
      if (k === 'b') setFinish(player.finish === 'gray' ? 'black' : 'gray');
      if (k === 'f') {
        player.hasKatana = !player.hasKatana;
        const bk = document.getElementById('btnKatana'); if (bk) bk.classList.toggle('active', player.hasKatana);
      }
      if (k === '1') setMood('mist');
      if (k === '2') setMood('twilight');
      if (k === '3') setMood('dawn');
      if (k === 'g') {
        const order = ['ultra', 'high', 'perf'];
        setQuality(order[(order.indexOf(renderer.qualityKey) + 1) % order.length]);
      }
      if (k === 'm') {
        const on = audio.toggle();
        const bm = document.getElementById('btnAudio'); if (bm) bm.classList.toggle('active', on);
      }
      if (k === 'r') resetPlayer();
    }
    keys.add(k);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

  // Pointer lock on click (with smooth drag fallback when unlocked / in embedded frames)
  const overlay = document.getElementById('startOverlay');
  canvas.addEventListener('pointerdown', (e) => {
    audio.unlock();
    if (overlay) overlay.classList.add('hidden');
    if (e.button === 0 && document.pointerLockElement === canvas) {
      triggerSlash();
      return;
    }
    dragging = true; lastX = e.clientX; lastY = e.clientY;
    try { canvas.setPointerCapture(e.pointerId); } catch {}
  });
  if (overlay) {
    overlay.addEventListener('click', () => {
      audio.unlock();
      overlay.classList.add('hidden');
      if (!opts.noPointerLock && canvas.requestPointerLock) {
        try { canvas.requestPointerLock(); } catch {}
      }
    });
  }
  window.addEventListener('pointerup', () => { dragging = false; });
  window.addEventListener('pointermove', (e) => {
    if (document.pointerLockElement === canvas) {
      cam.yaw -= e.movementX * 0.0032;
      cam.pitch = clamp(cam.pitch + e.movementY * 0.0026, -0.32, 0.78);
    } else if (dragging) {
      const dx = e.clientX - lastX, dy = e.clientY - lastY; lastX = e.clientX; lastY = e.clientY;
      cam.yaw -= dx * 0.0065;
      cam.pitch = clamp(cam.pitch + dy * 0.0052, -0.32, 0.78);
    }
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    cam.dist = clamp(cam.dist + e.deltaY * 0.0035, 2.35, 8.2);
  }, { passive: false });

  // Wire UI buttons
  document.querySelectorAll('[data-finish]').forEach((b) => b.addEventListener('click', () => { audio.unlock(); setFinish(b.dataset.finish); }));
  document.querySelectorAll('[data-mood]').forEach((b) => b.addEventListener('click', () => { audio.unlock(); setMood(b.dataset.mood); }));
  document.querySelectorAll('[data-qual]').forEach((b) => b.addEventListener('click', () => { audio.unlock(); setQuality(b.dataset.qual); }));
  const btnK = document.getElementById('btnKatana');
  if (btnK) btnK.addEventListener('click', () => { player.hasKatana = !player.hasKatana; btnK.classList.toggle('active', player.hasKatana); });
  const btnA = document.getElementById('btnAudio');
  if (btnA) btnA.addEventListener('click', () => { audio.unlock(); btnA.classList.toggle('active', audio.toggle()); });
  const btnR = document.getElementById('btnReset');
  if (btnR) btnR.addEventListener('click', resetPlayer);
  const btnS = document.getElementById('btnSlash');
  if (btnS) btnS.addEventListener('click', () => { audio.unlock(); triggerSlash(); });

  function resize() {
    const qual = QUALITY_PRESETS[renderer.qualityKey] || QUALITY_PRESETS.ultra;
    const dpr = Math.min(window.devicePixelRatio || 1, qual.dprCap);
    const rect = canvas.getBoundingClientRect();
    renderer.resize(rect.width * dpr, rect.height * dpr);
  }
  window.addEventListener('resize', resize);
  resize();

  // Compute walkable floor height at (x, z), including mossy boulders & fallen logs!
  function sampleSupportHeight(x, z, curY) {
    let h = groundHeight(x, z);
    for (const pl of forest.colliders.platforms) {
      const dx = x - pl.x, dz = z - pl.z;
      if (dx * dx + dz * dz < pl.r * pl.r && curY >= pl.topY - 0.55) {
        if (pl.topY > h) h = pl.topY;
      }
    }
    return h;
  }

  function stepPhysics(dt) {
    const fwdIn = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
    const strIn = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
    const sprinting = keys.has('shift');
    const maxRun = 4.6, maxSprint = 7.9;
    const targetSpd = sprinting ? maxSprint : maxRun;

    // Camera-relative movement direction
    const sinY = Math.sin(cam.yaw), cosY = Math.cos(cam.yaw);
    let mx = -sinY * fwdIn + cosY * strIn;
    let mz = -cosY * fwdIn - sinY * strIn;
    const mLen = Math.hypot(mx, mz);
    if (mLen > 0.001) { mx /= mLen; mz /= mLen; }

    const accel = player.grounded ? 18.0 : 7.5;
    player.vx = lerp(player.vx, mx * targetSpd, 1 - Math.exp(-accel * dt));
    player.vz = lerp(player.vz, mz * targetSpd, 1 - Math.exp(-accel * dt));

    const hSpd = Math.hypot(player.vx, player.vz);
    if (mLen > 0.01) {
      const wantYaw = Math.atan2(mx, mz);
      player.facingYaw += wrapAngle(wantYaw - player.facingYaw) * (1 - Math.exp(-14 * dt));
    }

    // Coyote time & jump buffer + double jump
    if (player.grounded) { player.coyote = 0.12; player.jumpsLeft = 2; }
    else player.coyote = Math.max(0, player.coyote - dt);
    if (player.jumpBuf > 0) player.jumpBuf -= dt;

    if (player.jumpBuf > 0 && (player.coyote > 0 || player.jumpsLeft > 0)) {
      const isDouble = player.coyote <= 0;
      player.vy = isDouble ? 6.6 : 7.2;
      player.grounded = false;
      player.coyote = 0;
      player.jumpBuf = 0;
      player.jumpsLeft = isDouble ? 0 : 1;
      if (isDouble) {
        animator.triggerDoubleJump();
        renderer.spawnBurst(player.x, player.y + 0.18, player.z, 18, [0.76, 0.88, 0.80], 2.4, 0.09);
      } else {
        renderer.spawnBurst(player.x, player.y + 0.05, player.z, 10, [0.38, 0.34, 0.28], 1.5, 0.08);
      }
      audio.playJump(isDouble);
    }

    // Variable jump height cut when Space released early
    if (!keys.has(' ') && player.vy > 3.2) player.vy *= 0.90;
    player.vy -= 18.8 * dt;

    player.x += player.vx * dt;
    player.z += player.vz * dt;
    player.y += player.vy * dt;

    // Soft playable forest bounds
    const b = forest.colliders.bounds;
    player.x = clamp(player.x, b.minX, b.maxX);
    player.z = clamp(player.z, b.minZ, b.maxZ);

    // Trunk cylinder collision push-out
    const pRad = 0.30;
    for (const tr of forest.colliders.trunks) {
      const dx = player.x - tr.x, dz = player.z - tr.z;
      const dist = Math.hypot(dx, dz);
      const minD = tr.r + pRad;
      if (dist < minD && dist > 1e-4) {
        player.x = tr.x + (dx / dist) * minD;
        player.z = tr.z + (dz / dist) * minD;
      }
    }

    // Ground & walkable rock/log landing detection
    const floorY = sampleSupportHeight(player.x, player.z, player.y);
    if (player.y <= floorY) {
      if (!player.grounded && player.vy < -3.0) {
        const str = clamp(-player.vy / 12.0, 0.25, 1.0);
        animator.triggerLand(str);
        audio.playLand(str);
        renderer.spawnBurst(player.x, floorY + 0.05, player.z, 12, [0.40, 0.38, 0.32], 1.8 * str, 0.085);
      }
      player.y = floorY;
      player.vy = 0;
      player.grounded = true;
    } else if (player.y > floorY + 0.08) {
      player.grounded = false;
    }

    // Procedural 33-joint animation + footstep events
    const lookYawDiff = wrapAngle(cam.yaw + Math.PI - player.facingYaw);
    animator.update(dt, {
      speed: hSpd,
      maxRun,
      maxSprint,
      grounded: player.grounded,
      vy: player.vy,
      lookYawDiff,
      hasKatana: player.hasKatana,
      worldX: player.x,
      worldY: player.y,
      worldZ: player.z,
      facingYaw: player.facingYaw,
    });
    if (animator.footPlantEvent && hSpd > 0.8) {
      audio.playStep(sprinting);
      renderer.spawnBurst(player.x, player.y + 0.03, player.z, sprinting ? 6 : 3, [0.34, 0.30, 0.24], 0.9, 0.06);
    }

    // Smooth third-person spring camera with terrain clearance & subtle FOV sprint boost
    const wantFov = lerp(46, 53, clamp((hSpd - 3.5) / 4.4, 0, 1));
    cam.fov = lerp(cam.fov, wantFov, 1 - Math.exp(-8 * dt));
    const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    // Slight right-shoulder framing showcasing Body-kun & open misty forest trail ahead!
    const shOff = 0.42;
    const tgt = [player.x + Math.cos(cam.yaw) * shOff * 0.35, player.y + 1.24, player.z - Math.sin(cam.yaw) * shOff * 0.35];
    let cx = tgt[0] + Math.sin(cam.yaw) * cp * cam.dist + Math.cos(cam.yaw) * shOff * 0.4;
    let cy = tgt[1] + sp * cam.dist + 0.22;
    let cz = tgt[2] + Math.cos(cam.yaw) * cp * cam.dist - Math.sin(cam.yaw) * shOff * 0.4;
    cy = Math.max(cy, groundHeight(cx, cz) + 0.45);
    const ck = 1 - Math.exp(-12 * dt);
    cam.pos[0] = lerp(cam.pos[0], cx, ck); cam.pos[1] = lerp(cam.pos[1], cy, ck); cam.pos[2] = lerp(cam.pos[2], cz, ck);
    cam.target[0] = lerp(cam.target[0], tgt[0], ck); cam.target[1] = lerp(cam.target[1], tgt[1], ck); cam.target[2] = lerp(cam.target[2], tgt[2], ck);

    renderer.updateParticles(dt);

    if (hudState) {
      const label = !player.grounded ? (player.jumpsLeft === 0 ? 'DOUBLE JUMP' : 'AIRBORNE')
        : animator.slashT >= 0 ? 'SLASH'
        : hSpd > 5.4 ? 'SPRINT'
        : hSpd > 0.6 ? 'RUN' : 'IDLE';
      hudState.textContent = label;
    }
  }

  // Render first frame synchronously so static captures / html_preview always get a complete shot!
  animator.update(0.016, {
    speed: 0, maxRun: 4.6, maxSprint: 7.9, grounded: true, vy: 0,
    lookYawDiff: 0, hasKatana: true, worldX: player.x, worldY: player.y, worldZ: player.z, facingYaw: player.facingYaw,
  });
  // Frame opening hero shot slightly behind-right of Body-kun looking down the misty gothic archway
  cam.pos = [player.x + 0.72, player.y + 1.88, player.z + 3.95];
  cam.target = [player.x - 0.12, player.y + 1.28, player.z - 2.6];
  renderer.render(cam.pos, cam.target, cam.fov, [player.x, player.y, player.z]);

  let lastT = performance.now();
  let fpsAcc = 0, fpsCnt = 0;
  function loop(now) {
    const dt = Math.min(0.05, (now - lastT) * 0.001);
    lastT = now;
    stepPhysics(dt);
    renderer.render(cam.pos, cam.target, cam.fov, [player.x, player.y, player.z]);
    fpsAcc += 1 / Math.max(0.001, dt); fpsCnt++;
    if (fpsCnt >= 15 && hudFps) {
      hudFps.textContent = Math.round(fpsAcc / fpsCnt) + ' FPS';
      fpsAcc = 0; fpsCnt = 0;
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
}
