// Real-time 32-joint sword PvP procedural animator for S.H.Figuarts Male Body-kun & Witch-Hat Rival.
// Supports locomotion, soaring Jump/Double-Jump, Sheathed/Iaido draw, 4-hit slash combo sequences,
// 3 anime sword skills (Iaido Flash, Crescent Cleave, Tempest Flurry), Blocking, Perfect Parry,
// Telegraph windup, Flash-Step Dash, Stagger, and Awakening power release!

import { DEG2RAD, clamp, lerp, smoothstep } from './math.js';

function setR(node, rxDeg, ryDeg, rzDeg) {
  node.rot[0] = rxDeg * DEG2RAD;
  node.rot[1] = ryDeg * DEG2RAD;
  node.rot[2] = rzDeg * DEG2RAD;
}

function addR(node, rxDeg, ryDeg, rzDeg) {
  node.rot[0] += rxDeg * DEG2RAD;
  node.rot[1] += ryDeg * DEG2RAD;
  node.rot[2] += rzDeg * DEG2RAD;
}

export class BodyKunAnimator {
  constructor(fig) {
    this.fig = fig;
    this.phase = 0;
    this.prevSin = 0;
    this.breathT = 0;
    this.landSquash = 0;
    this.doubleJumpSpin = 0;
    this.smoothMove = 0;
    this.smoothAir = 0;
    this.smoothVy = 0;
    this.footPlantEvent = null;
  }

  triggerDoubleJump() {
    this.doubleJumpSpin = 1.0;
  }

  triggerLand(strength = 1.0) {
    this.landSquash = Math.max(this.landSquash, clamp(strength, 0.25, 1.0));
  }

  update(dt, p) {
    const nm = this.fig.nodeMap;
    this.footPlantEvent = null;
    this.breathT += dt;

    const moveNorm = clamp(p.speed / Math.max(0.1, p.maxSprint), 0, 1);
    const k = 1 - Math.exp(-14 * dt);
    this.smoothMove = lerp(this.smoothMove, p.grounded ? moveNorm : moveNorm * 0.35, k);
    this.smoothAir = lerp(this.smoothAir, p.grounded ? 0 : 1, 1 - Math.exp(-16 * dt));
    this.smoothVy = lerp(this.smoothVy, p.vy, 1 - Math.exp(-12 * dt));
    this.landSquash = Math.max(0, this.landSquash - dt * 4.8);
    this.doubleJumpSpin = Math.max(0, this.doubleJumpSpin - dt * 2.4);

    const strideFreq = lerp(1.8, 12.6, Math.pow(moveNorm, 0.85));
    if (p.grounded && moveNorm > 0.04) {
      this.phase += dt * strideFreq;
      const curSin = Math.sin(this.phase);
      if (this.prevSin <= 0 && curSin > 0) this.footPlantEvent = 'R';
      else if (this.prevSin >= 0 && curSin < 0) this.footPlantEvent = 'L';
      this.prevSin = curSin;
    } else {
      this.prevSin = 0;
    }

    const mv = this.smoothMove;
    const air = this.smoothAir;
    const run = clamp((mv - 0.35) / 0.65, 0, 1);
    const ph = this.phase;
    const s = Math.sin(ph);
    const c = Math.cos(ph);
    const breath = Math.sin(this.breathT * 2.1);

    const cm = p.combat || null;
    const sheathed = cm ? !!cm.sheathed : false;
    const action = cm ? cm.action : null;
    const at = cm ? clamp(cm.actionT || 0, 0, 1) : 0;
    const drawT = cm ? clamp(cm.drawT || 0, 0, 1) : 0;
    const blocking = cm ? !!cm.blocking : false;
    const parryFlash = cm ? clamp(cm.parryFlash || 0, 0, 1) : 0;
    const staggerT = cm ? clamp(cm.staggerT || 0, 0, 1) : 0;
    const dashT = cm ? clamp(cm.dashT || 0, 0, 1) : 0;
    const telegraphT = cm ? clamp(cm.telegraphT || 0, 0, 1) : 0;
    const awakenT = cm ? clamp(cm.awakenT || 0, 0, 1) : 0;

    const bounce = mv * lerp(0.024, 0.062, run) * Math.abs(c);
    const squash = this.landSquash * 0.145 + (action === 'iaido' && at < 0.28 ? 0.085 : 0);
    const idlePelvisY = 0.782 + breath * 0.006;
    const airTuckY = air * clamp(this.smoothVy * 0.015, -0.02, 0.045);
    const pelvisY = idlePelvisY - bounce * 0.65 - squash + airTuckY;

    nm.pelvis.pos[0] = p.worldX;
    nm.pelvis.pos[1] = p.worldY + pelvisY;
    nm.pelvis.pos[2] = p.worldZ;

    // Base locomotion torso attitude
    const flipX = this.doubleJumpSpin > 0 ? Math.sin(this.doubleJumpSpin * Math.PI) * 320 : 0;
    let leanX = mv * lerp(8, 25, run) + squash * 90 + air * (flipX > 0.1 ? flipX : clamp(-this.smoothVy * 2.4, -18, 15));
    let twistY = mv * s * lerp(8, 16, run) * (1 - air);
    let rollZ = mv * s * lerp(1.6, 3.8, run) * (1 - air);
    let extraSpinY = 0;

    if (dashT > 0) leanX += 26 * dashT;
    if (staggerT > 0) { leanX -= 22 * staggerT; rollZ += Math.sin(staggerT * 14) * 6; }

    // Default drawn/sheathed sword arm & torso targets
    let abRx = 2 + breath * 1.2 + mv * 5 + squash * 32, abRy = -twistY * 0.58, abRz = -rollZ * 0.5;
    let chRx = 2 + breath * 1.8 + mv * 6 + squash * 20, chRy = -twistY * 0.75, chRz = -rollZ * 0.4;
    let shR = [lerp(5 - s * mv * lerp(24, 48, run) + breath * 1.1, -38, air), 8, -18 - mv * 5 - air * 24];
    let elR = [lerp(-lerp(16, 72, run * mv), -58, air), 0, 0];
    let wrR = [-4, 0, 6];
    let shL = [lerp(5 + s * mv * lerp(24, 48, run) + breath * 1.1, -38, air), -8, 18 + mv * 5 + air * 24];
    let elL = [lerp(-lerp(16, 72, run * mv), -58, air), 0, 0];
    let wrL = [-4, 0, -6];

    if (sheathed && !action && !blocking) {
      // Poised samurai hand resting near left-hip saya scabbard!
      shL = [lerp(20, 12, mv), -26, 26];
      elL = [-68, 0, 0];
      wrL = [8, -14, 18];
      shR = [lerp(8, -14, mv), -10, -16 - mv * 10];
      elR = [lerp(-24, -46, mv), 0, 0];
      wrR = [-6, 0, 10];
    } else if (!sheathed && !action && !blocking && !telegraphT && !staggerT) {
      // Athletic Mugen drawn katana guard carry (blade catches cold moonlight clearly!)
      twistY += lerp(-16, -24, mv);
      shR = [lerp(28, 38, mv) + breath * 1.5, -24, -36 - mv * 12];
      elR = [lerp(-36, -26, mv), 0, 0];
      wrR = [-18, -16, -8];
      shL = [lerp(-24, -18, mv) + breath * 1.2, 22, 26];
      elL = [lerp(-58, -68, mv), 0, 0];
      wrL = [6, 12, -10];
    }

    if (drawT > 0 && !action) {
      const e = Math.sin(drawT * Math.PI);
      twistY += 32 * e;
      shR = [lerp(shR[0], -28, e), lerp(shR[1], 56, e), lerp(shR[2], 32, e)];
      elR = [lerp(elR[0], -76, e), 0, 0];
      wrR = [-12, 22, -20];
      shL = [26, -34, 24];
      elL = [-72, 0, 0];
    }

    if (telegraphT > 0) {
      // Dramatic high-right windup telegraph so player can read & Perfect Parry!
      const e = smoothstep(0.0, 0.55, telegraphT);
      twistY = lerp(twistY, 44, e);
      chRy = lerp(chRy, 26, e);
      shR = [lerp(shR[0], -146, e), lerp(shR[1], -28, e), lerp(shR[2], -36, e)];
      elR = [lerp(elR[0], -42, e), 0, 0];
      wrR = [-22, 16, 14];
      shL = [-46, 26, 24];
      elL = [-58, 0, 0];
    }

    if (action) {
      // Crisp fast anime easing (quick windup, blistering snap, short follow-through)
      const e = smoothstep(0.12, 0.62, at);
      if (action === 'm1_1') {
        // Rising diagonal right -> left cut
        twistY = lerp(38, -46, e);
        abRy = lerp(18, -22, e); chRy = lerp(24, -26, e);
        shR = [lerp(36, -98, e), lerp(-28, 62, e), lerp(-48, 28, e)];
        elR = [lerp(-22, -46, e), 0, 0];
        wrR = [lerp(-18, 22, e), lerp(-18, 26, e), lerp(-22, 18, e)];
        shL = [lerp(-18, 34, e), -14, 34]; elL = [-58, 0, 0];
      } else if (action === 'm1_2') {
        // Sweeping horizontal backhand left -> right
        twistY = lerp(-44, 52, e);
        abRy = lerp(-20, 24, e); chRy = lerp(-26, 28, e);
        shR = [lerp(-60, -34, e), lerp(68, -72, e), lerp(36, -64, e)];
        elR = [lerp(-44, -18, e), 0, 0];
        wrR = [lerp(18, -14, e), lerp(24, -30, e), lerp(26, -34, e)];
        shL = [lerp(28, -26, e), 18, 38]; elL = [-62, 0, 0];
      } else if (action === 'm1_3') {
        // Spinning 360° overhead crescent cleave!
        extraSpinY = at * 360;
        leanX += lerp(-12, 22, e);
        shR = [lerp(-162, 28, e), lerp(8, 32, e), lerp(-16, 14, e)];
        elR = [lerp(-34, -18, e), 0, 0];
        wrR = [lerp(-24, 18, e), 0, 8];
        shL = [lerp(-118, 24, e), 14, 28]; elL = [-46, 0, 0];
      } else if (action === 'm1_4') {
        // Thunder finisher cross-slash lunge!
        leanX += lerp(8, 30, e);
        twistY = lerp(52, -62, e);
        chRy = lerp(28, -32, e);
        shR = [lerp(-124, 24, e), lerp(-42, 68, e), lerp(-54, 42, e)];
        elR = [lerp(-24, -10, e), 0, 0];
        wrR = [lerp(-16, 28, e), lerp(-22, 30, e), lerp(-24, 26, e)];
        shL = [-32, -24, 46]; elL = [-48, 0, 0];
      } else if (action === 'iaido') {
        // Skill 1: Crouch-sheath -> supersonic horizontal flash draw!
        if (at < 0.28) {
          const w = at / 0.28;
          leanX += 24 * w;
          twistY = -36 * w;
          shR = [16, 54, 16]; elR = [-86, 0, 0];
          shL = [28, -38, 20]; elL = [-76, 0, 0];
        } else {
          const f = smoothstep(0.28, 0.56, at);
          leanX += 28;
          twistY = lerp(-46, 68, f);
          chRy = lerp(-24, 34, f);
          shR = [lerp(-40, -28, f), lerp(68, -76, f), lerp(28, -68, f)];
          elR = [lerp(-58, -8, f), 0, 0];
          wrR = [10, -26, -24];
          shL = [22, -28, 42]; elL = [-68, 0, 0];
        }
      } else if (action === 'crescent') {
        // Skill 2: Rising upper cleave -> plunging overhead slam!
        if (at < 0.44) {
          const u = smoothstep(0.0, 0.40, at);
          leanX += lerp(20, -14, u);
          shR = [lerp(42, -162, u), lerp(0, 14, u), lerp(-18, -10, u)];
          elR = [-22, 0, 0];
          shL = [lerp(20, -128, u), 0, 26]; elL = [-36, 0, 0];
        } else {
          const d = smoothstep(0.44, 0.72, at);
          leanX += lerp(-14, 32, d);
          shR = [lerp(-162, 34, d), lerp(14, 18, d), lerp(-10, 10, d)];
          elR = [lerp(-22, -12, d), 0, 0];
          shL = [lerp(-128, 28, d), 0, 26]; elL = [-44, 0, 0];
        }
      } else if (action === 'flurry') {
        // Skill 3: Blistering 5-cut alternating katana storm!
        const cyc = Math.sin(at * Math.PI * 5.0);
        const cyc2 = Math.cos(at * Math.PI * 5.0);
        leanX += 20;
        twistY = cyc * 42;
        chRy = cyc * 28;
        shR = [-54 + cyc2 * 38, cyc * 64, cyc * 48];
        elR = [-34 - Math.abs(cyc) * 24, 0, 0];
        wrR = [cyc2 * 22, cyc * 28, cyc * 24];
        shL = [-34, -22, 36]; elL = [-68, 0, 0];
      }
    }

    if (blocking && !action) {
      // Diagonal defensive kendo guard braced across chest!
      leanX += 6; twistY = -18; chRy = -14;
      shR = [-68, 52, 24];
      elR = [-86, 0, 0];
      wrR = [16, -34, 48];
      shL = [-58, -40, -18];
      elL = [-88, 0, 0];
      wrL = [12, 22, -18];
    }

    if (parryFlash > 0) {
      // Outward deflection flourish!
      shR = [lerp(shR[0], -104, parryFlash), lerp(shR[1], -58, parryFlash), lerp(shR[2], -54, parryFlash)];
      elR = [-24, 0, 0];
      twistY += 28 * parryFlash;
    }

    if (staggerT > 0) {
      shR = [28, -42, -52 * (0.5 + staggerT * 0.5)];
      elR = [-24, 0, 0];
      shL = [18, 38, 56 * (0.5 + staggerT * 0.5)];
      elL = [-30, 0, 0];
    }

    if (awakenT > 0) {
      leanX = -16 * Math.sin(awakenT * Math.PI);
      shR = [-44, -48, -68]; elR = [-54, 0, 0];
      shL = [-44, 48, 68]; elL = [-54, 0, 0];
    }

    nm.pelvis.rot[0] = leanX * DEG2RAD;
    nm.pelvis.rot[1] = p.facingYaw + (twistY + extraSpinY) * DEG2RAD;
    nm.pelvis.rot[2] = rollZ * DEG2RAD;

    setR(nm.abdomen, abRx, abRy, abRz);
    setR(nm.chest, chRx, chRy, chRz);

    const gazeY = clamp(p.lookYawDiff * 57.2958, -32, 32);
    setR(nm.neck_lower, -leanX * 0.22 + 3, gazeY * 0.45, 0);
    setR(nm.neck_upper, -leanX * 0.18 + 2, gazeY * 0.30, 0);
    setR(nm.head, -leanX * 0.14 + 3 + breath * 0.7 - (awakenT > 0 ? 18 : 0), gazeY * 0.35, -mv * s * 1.5);

    // Legs: athletic knee drive + soaring Jump tuck + wide sword stance during attacks!
    const stanceSpread = action ? 14 : blocking ? 12 : 0;
    const hipSwing = mv * lerp(28, 56, run);
    const hipRA = lerp(s * hipSwing, -36 + clamp(this.smoothVy * 4.5, -20, 26), air) + stanceSpread * 0.6;
    const hipLA = lerp(-s * hipSwing, 22 + clamp(-this.smoothVy * 3.5, -18, 22), air) - stanceSpread * 0.6;

    const kneeR = lerp(
      mv > 0.03 ? lerp(6, 86, Math.max(0, -c) * lerp(0.55, 1.0, run) * mv + Math.max(0, s) * 0.18 * mv) : (action || blocking ? 16 : 3),
      62 + this.doubleJumpSpin * 46,
      air
    ) + squash * 160;
    const kneeL = lerp(
      mv > 0.03 ? lerp(6, 86, Math.max(0, c) * lerp(0.55, 1.0, run) * mv + Math.max(0, -s) * 0.18 * mv) : (action || blocking ? 14 : 3),
      30 + this.doubleJumpSpin * 56,
      air
    ) + squash * 160;

    setR(nm.hip_R, -hipRA - squash * 85, -3, -6 - mv * 2 - stanceSpread * 0.25);
    setR(nm.thigh_R, 0, 2, 0);
    setR(nm.knee_R, kneeR, 0, 0);
    setR(nm.shin_R, 0, 0, 0);
    setR(nm.ankle_R, -kneeR * 0.42 + hipRA * 0.38 + (air ? 26 : 0), 0, 6);
    setR(nm.foot_R, 0, 0, 0);
    setR(nm.toe_R, mv * Math.max(0, -s) * -32 * (1 - air), 0, 0);

    setR(nm.hip_L, -hipLA - squash * 85, 4, 7 + mv * 2 + stanceSpread * 0.25);
    setR(nm.thigh_L, 0, -2, 0);
    setR(nm.knee_L, kneeL, 0, 0);
    setR(nm.shin_L, 0, 0, 0);
    setR(nm.ankle_L, -kneeL * 0.42 + hipLA * 0.38 + (air ? 30 : 0), 0, -7);
    setR(nm.foot_L, 0, 0, 0);
    setR(nm.toe_L, mv * Math.max(0, s) * -32 * (1 - air), 0, 0);

    setR(nm.shoulder_R, shR[0], shR[1], shR[2]);
    setR(nm.upper_arm_R, 0, -8, 0);
    setR(nm.elbow_R, elR[0], elR[1], elR[2]);
    setR(nm.forearm_R, 0, 10, 0);
    setR(nm.wrist_R, wrR[0], wrR[1], wrR[2]);
    setR(nm.hand_R, 0, -8, 4);

    setR(nm.shoulder_L, shL[0], shL[1], shL[2]);
    setR(nm.upper_arm_L, 0, 8, 0);
    setR(nm.elbow_L, elL[0], elL[1], elL[2]);
    setR(nm.forearm_L, 0, -10, 0);
    setR(nm.wrist_L, wrL[0], wrL[1], wrL[2]);
    setR(nm.hand_L, 0, 8, -4);

    // Extra subtle sword rotation inside hand so edge slices cleanly during arcs
    if (nm.katana && !sheathed) {
      if (action === 'm1_1' || action === 'm1_4') addR(nm.wrist_R, 8, 0, -12);
      if (blocking) addR(nm.wrist_R, 14, -18, 22);
    }

    this.fig.updateWorld();
  }
}
