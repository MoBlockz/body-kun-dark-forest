// Real-time 33-joint procedural animator for S.H.Figuarts Male Body-kun.
// Smoothly drives Idle, Walk, Run, Sprint, Jump, Double-Jump, Fall, Land, and Katana Slash
// directly on the figure's mutable node tree with zero geometry rebuilds and zero allocations.

import { DEG2RAD, clamp, lerp } from './math.js';

function setR(node, rxDeg, ryDeg, rzDeg) {
  node.rot[0] = rxDeg * DEG2RAD;
  node.rot[1] = ryDeg * DEG2RAD;
  node.rot[2] = rzDeg * DEG2RAD;
}

export class BodyKunAnimator {
  constructor(fig) {
    this.fig = fig;
    this.phase = 0;
    this.prevSin = 0;
    this.breathT = 0;
    this.slashT = -1; // >=0 while active
    this.landSquash = 0;
    this.doubleJumpSpin = 0;
    this.smoothMove = 0; // 0..1 walk..sprint
    this.smoothAir = 0;  // 0 grounded, 1 airborne
    this.smoothVy = 0;
    this.footPlantEvent = null;
  }

  triggerSlash() {
    if (this.slashT < 0 || this.slashT > 0.26) {
      this.slashT = 0;
    }
  }

  triggerDoubleJump() {
    this.doubleJumpSpin = 1.0;
  }

  triggerLand(strength = 1.0) {
    this.landSquash = Math.max(this.landSquash, clamp(strength, 0.25, 1.0));
  }

  /**
   * Update all 33 joint rotations + root pelvis height offset.
   * @param {number} dt seconds
   * @param {object} p { speed, maxRun, maxSprint, grounded, vy, lookYawDiff, hasKatana, worldX, worldY, worldZ, facingYaw }
   */
  update(dt, p) {
    const nm = this.fig.nodeMap;
    this.footPlantEvent = null;
    this.breathT += dt;

    const moveNorm = clamp(p.speed / Math.max(0.1, p.maxSprint), 0, 1);
    const k = 1 - Math.exp(-14 * dt);
    this.smoothMove = lerp(this.smoothMove, p.grounded ? moveNorm : moveNorm * 0.35, k);
    this.smoothAir = lerp(this.smoothAir, p.grounded ? 0 : 1, 1 - Math.exp(-16 * dt));
    this.smoothVy = lerp(this.smoothVy, p.vy, 1 - Math.exp(-12 * dt));
    this.landSquash = Math.max(0, this.landSquash - dt * 4.5);
    this.doubleJumpSpin = Math.max(0, this.doubleJumpSpin - dt * 2.6);

    if (this.slashT >= 0) {
      this.slashT += dt;
      if (this.slashT >= 0.36) this.slashT = -1;
    }

    // Advance stride phase proportional to horizontal speed
    const strideFreq = lerp(1.6, 11.4, Math.pow(moveNorm, 0.85));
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

    // Swap left hand mesh dynamically (grip when katana equipped, open when unarmed)
    if (this.fig.meshes) {
      const targetL = p.hasKatana ? this.fig.meshes.hand_L_grip : this.fig.meshes.hand_L_open;
      if (nm.hand_L && nm.hand_L.mesh !== targetL) nm.hand_L.mesh = targetL;
    }
    if (nm.katana) nm.katana.hidden = !p.hasKatana;

    // Grounded idle/run hip height (neutral pelvisY = 0.785 puts feet cleanly on Y=0)
    const bounce = mv * (lerp(0.022, 0.058, run)) * Math.abs(c);
    const squash = this.landSquash * 0.14;
    const idlePelvisY = 0.782 + breath * 0.006;
    const airTuckY = air * clamp(this.smoothVy * 0.015, -0.02, 0.04);
    const pelvisY = idlePelvisY - bounce * 0.65 - squash + airTuckY;

    // Root pelvis position & yaw facing (+Z is Body-kun's front!)
    const spinExtra = this.doubleJumpSpin > 0 ? Math.sin(this.doubleJumpSpin * Math.PI) * 360 * DEG2RAD * 0.0 : 0;
    nm.pelvis.pos[0] = p.worldX;
    nm.pelvis.pos[1] = p.worldY + pelvisY;
    nm.pelvis.pos[2] = p.worldZ;

    // Forward pitch during run/sprint, landing, or double-jump somersault tilt
    const leanX = mv * lerp(8, 22, run) + squash * 95 + (air * (this.doubleJumpSpin > 0 ? Math.sin(this.doubleJumpSpin * Math.PI) * 340 : clamp(-this.smoothVy * 2.2, -16, 14)));
    const twistY = mv * s * lerp(8, 15, run) * (1 - air);
    const rollZ = mv * s * lerp(1.5, 3.5, run) * (1 - air);

    nm.pelvis.rot[0] = leanX * DEG2RAD;
    nm.pelvis.rot[1] = p.facingYaw + spinExtra + twistY * DEG2RAD;
    nm.pelvis.rot[2] = rollZ * DEG2RAD;

    // Torso counter-twist & breathing
    const slashP = this.slashT >= 0 ? this.slashT / 0.36 : -1;
    const slashCurve = slashP >= 0 ? Math.sin(Math.min(1, slashP * 1.15) * Math.PI) : 0;
    const slashTwist = slashP >= 0 ? lerp(-42, 48, Math.min(1, slashP * 1.25)) : 0;

    setR(nm.abdomen, 2 + breath * 1.2 + mv * 5 + squash * 38, -twistY * 0.55 + slashTwist * 0.35, -rollZ * 0.5);
    setR(nm.chest, 2 + breath * 1.8 + mv * 6 + squash * 24, -twistY * 0.72 + slashTwist * 0.65, -rollZ * 0.4);

    // Head subtly tracks camera/look yaw + counter-pitches forward lean
    const gazeY = clamp(p.lookYawDiff * 57.2958, -32, 32);
    setR(nm.neck_lower, -leanX * 0.25 + 3, gazeY * 0.45 - slashTwist * 0.2, 0);
    setR(nm.neck_upper, -leanX * 0.20 + 2, gazeY * 0.30, 0);
    setR(nm.head, -leanX * 0.15 + 3 + breath * 0.8, gazeY * 0.35, -mv * s * 1.5);

    // ---- Legs: smooth stride + articulated ankles/toes + jump/fall tuck ----
    const hipSwing = mv * lerp(26, 52, run);
    const hipRA = lerp(s * hipSwing, -28 + clamp(this.smoothVy * 4.5, -18, 22), air);
    const hipLA = lerp(-s * hipSwing, 18 + clamp(-this.smoothVy * 3.5, -16, 20), air);

    const kneeR = lerp(
      mv > 0.03 ? lerp(6, 78, Math.max(0, -c) * lerp(0.55, 1.0, run) * mv + Math.max(0, s) * 0.18 * mv) : 3,
      54 + this.doubleJumpSpin * 38,
      air
    ) + squash * 160;
    const kneeL = lerp(
      mv > 0.03 ? lerp(6, 78, Math.max(0, c) * lerp(0.55, 1.0, run) * mv + Math.max(0, -s) * 0.18 * mv) : 3,
      26 + this.doubleJumpSpin * 50,
      air
    ) + squash * 160;

    setR(nm.hip_R, -hipRA - squash * 85, -3, -6 - mv * 2);
    setR(nm.thigh_R, 0, 2, 0);
    setR(nm.knee_R, kneeR, 0, 0);
    setR(nm.shin_R, 0, 0, 0);
    setR(nm.ankle_R, -kneeR * 0.42 + hipRA * 0.38 + (air ? 24 : 0), 0, 6);
    setR(nm.foot_R, 0, 0, 0);
    setR(nm.toe_R, mv * Math.max(0, -s) * -28 * (1 - air), 0, 0);

    setR(nm.hip_L, -hipLA - squash * 85, 4, 7 + mv * 2);
    setR(nm.thigh_L, 0, -2, 0);
    setR(nm.knee_L, kneeL, 0, 0);
    setR(nm.shin_L, 0, 0, 0);
    setR(nm.ankle_L, -kneeL * 0.42 + hipLA * 0.38 + (air ? 28 : 0), 0, -7);
    setR(nm.foot_L, 0, 0, 0);
    setR(nm.toe_L, mv * Math.max(0, s) * -28 * (1 - air), 0, 0);

    // ---- Right Arm (free balancing swing opposite right leg) ----
    const armSwing = mv * lerp(22, 48, run);
    setR(
      nm.shoulder_R,
      lerp(6 - s * armSwing + breath * 1.2, -32, air) - slashCurve * 16,
      8,
      -18 - mv * 6 - air * 22
    );
    setR(nm.upper_arm_R, 0, -8, 0);
    setR(nm.elbow_R, lerp(-16 - mv * lerp(18, 42, run) - Math.max(0, -s) * 20 * mv, -52, air), 0, 0);
    setR(nm.forearm_R, 0, 10, 0);
    setR(nm.wrist_R, -4, 0, 6);
    setR(nm.hand_R, 0, -8, 4);

    // ---- Left Arm + Katana (heroic shoulder carry / running trail / diagonal slash!) ----
    if (slashP >= 0 && p.hasKatana) {
      // Dramatic high-right to low-left diagonal katana slash flourish!
      const sw = clamp(slashP * 1.28, 0, 1);
      const ease = sw * sw * (3 - 2 * sw);
      setR(nm.shoulder_L, lerp(-88, 28, ease), lerp(42, -48, ease), lerp(46, 18, ease));
      setR(nm.upper_arm_L, 0, -14, 0);
      setR(nm.elbow_L, lerp(-68, -22, ease), 0, 0);
      setR(nm.forearm_L, 0, -24, 0);
      setR(nm.wrist_L, lerp(16, -24, ease), 0, 0);
      setR(nm.hand_L, 0, 0, 0);
      setR(nm.katana, -12, 0, 74);
    } else if (p.hasKatana) {
      // Balanced ninja/samurai carry: swept back-outward while running, ready over shoulder when idle
      const kIdle = 1 - mv;
      setR(
        nm.shoulder_L,
        lerp(18 + s * armSwing * 0.45, -18, kIdle * 0.7) - air * 18,
        lerp(-18, -12, kIdle),
        lerp(28, 42, kIdle * 0.5) + air * 18
      );
      setR(nm.upper_arm_L, 0, -10, 0);
      setR(nm.elbow_L, lerp(-38 - mv * 18, -92, kIdle * 0.55) - air * 22, 0, 0);
      setR(nm.forearm_L, 0, -16, 0);
      setR(nm.wrist_L, lerp(-14, 8, kIdle), 0, -10);
      setR(nm.hand_L, 0, 0, 0);
      // Katana sweeps gracefully backward-left clear of torso & head
      setR(nm.katana, lerp(-28, 12, kIdle), lerp(-18, 8, kIdle), lerp(112, 86, kIdle));
    } else {
      // Unarmed balanced swinging arm
      setR(
        nm.shoulder_L,
        lerp(6 + s * armSwing + breath * 1.2, -32, air),
        -8,
        18 + mv * 6 + air * 22
      );
      setR(nm.upper_arm_L, 0, 8, 0);
      setR(nm.elbow_L, lerp(-16 - mv * lerp(18, 42, run) - Math.max(0, s) * 20 * mv, -52, air), 0, 0);
      setR(nm.forearm_L, 0, -10, 0);
      setR(nm.wrist_L, -4, 0, -6);
      setR(nm.hand_L, 0, 8, -4);
    }

    this.fig.updateWorld();
  }
}
