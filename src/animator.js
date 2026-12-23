// Real-time 32-joint unarmed procedural animator for S.H.Figuarts Male Body-kun.
// ZERO sword — pure martial-arts poised idle, energetic sprint, and soaring "Jump Good" parkour.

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

    const strideFreq = lerp(1.8, 12.2, Math.pow(moveNorm, 0.85));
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
    const breath = Math.sin(this.breathT * 2.0);

    const bounce = mv * lerp(0.024, 0.062, run) * Math.abs(c);
    const squash = this.landSquash * 0.145;
    const idlePelvisY = 0.782 + breath * 0.006;
    const airTuckY = air * clamp(this.smoothVy * 0.015, -0.02, 0.045);
    const pelvisY = idlePelvisY - bounce * 0.65 - squash + airTuckY;

    nm.pelvis.pos[0] = p.worldX;
    nm.pelvis.pos[1] = p.worldY + pelvisY;
    nm.pelvis.pos[2] = p.worldZ;

    // Dramatic sprint forward lean + agile aerial somersault tuck on double-jump!
    const flipX = this.doubleJumpSpin > 0 ? Math.sin(this.doubleJumpSpin * Math.PI) * 320 : 0;
    const leanX = mv * lerp(8, 24, run) + squash * 92 + air * (flipX > 0.1 ? flipX : clamp(-this.smoothVy * 2.4, -18, 15));
    const twistY = mv * s * lerp(8, 16, run) * (1 - air);
    const rollZ = mv * s * lerp(1.6, 3.8, run) * (1 - air);

    nm.pelvis.rot[0] = leanX * DEG2RAD;
    nm.pelvis.rot[1] = p.facingYaw + twistY * DEG2RAD;
    nm.pelvis.rot[2] = rollZ * DEG2RAD;

    setR(nm.abdomen, 2 + breath * 1.2 + mv * 5 + squash * 36, -twistY * 0.58, -rollZ * 0.5);
    setR(nm.chest, 2 + breath * 1.8 + mv * 6 + squash * 24, -twistY * 0.75, -rollZ * 0.4);

    const gazeY = clamp(p.lookYawDiff * 57.2958, -32, 32);
    setR(nm.neck_lower, -leanX * 0.22 + 3, gazeY * 0.45, 0);
    setR(nm.neck_upper, -leanX * 0.18 + 2, gazeY * 0.30, 0);
    setR(nm.head, -leanX * 0.14 + 3 + breath * 0.7, gazeY * 0.35, -mv * s * 1.5);

    // Legs: athletic knee drive + soaring "Jump Good" tuck + toe-cap push-off
    const hipSwing = mv * lerp(28, 56, run);
    const hipRA = lerp(s * hipSwing, -36 + clamp(this.smoothVy * 4.5, -20, 26), air);
    const hipLA = lerp(-s * hipSwing, 22 + clamp(-this.smoothVy * 3.5, -18, 22), air);

    const kneeR = lerp(
      mv > 0.03 ? lerp(6, 86, Math.max(0, -c) * lerp(0.55, 1.0, run) * mv + Math.max(0, s) * 0.18 * mv) : 3,
      62 + this.doubleJumpSpin * 46,
      air
    ) + squash * 160;
    const kneeL = lerp(
      mv > 0.03 ? lerp(6, 86, Math.max(0, c) * lerp(0.55, 1.0, run) * mv + Math.max(0, -s) * 0.18 * mv) : 3,
      30 + this.doubleJumpSpin * 56,
      air
    ) + squash * 160;

    setR(nm.hip_R, -hipRA - squash * 85, -3, -6 - mv * 2);
    setR(nm.thigh_R, 0, 2, 0);
    setR(nm.knee_R, kneeR, 0, 0);
    setR(nm.shin_R, 0, 0, 0);
    setR(nm.ankle_R, -kneeR * 0.42 + hipRA * 0.38 + (air ? 26 : 0), 0, 6);
    setR(nm.foot_R, 0, 0, 0);
    setR(nm.toe_R, mv * Math.max(0, -s) * -32 * (1 - air), 0, 0);

    setR(nm.hip_L, -hipLA - squash * 85, 4, 7 + mv * 2);
    setR(nm.thigh_L, 0, -2, 0);
    setR(nm.knee_L, kneeL, 0, 0);
    setR(nm.shin_L, 0, 0, 0);
    setR(nm.ankle_L, -kneeL * 0.42 + hipLA * 0.38 + (air ? 30 : 0), 0, -7);
    setR(nm.foot_L, 0, 0, 0);
    setR(nm.toe_L, mv * Math.max(0, s) * -32 * (1 - air), 0, 0);

    // Symmetric athletic unarmed pumping arms
    const armSwing = mv * lerp(28, 56, run);
    const armBent = lerp(16, 82, run * mv);
    setR(nm.shoulder_R, lerp(5 - s * armSwing + breath * 1.1, -38, air), 8, -18 - mv * 5 - air * 26);
    setR(nm.upper_arm_R, 0, -8, 0);
    setR(nm.elbow_R, lerp(-armBent - Math.max(0, -s) * 20 * mv, -58, air), 0, 0);
    setR(nm.forearm_R, 0, 10, 0);
    setR(nm.wrist_R, -4, 0, 6);
    setR(nm.hand_R, 0, -8, 4);

    setR(nm.shoulder_L, lerp(5 + s * armSwing + breath * 1.1, -38, air), -8, 18 + mv * 5 + air * 26);
    setR(nm.upper_arm_L, 0, 8, 0);
    setR(nm.elbow_L, lerp(-armBent - Math.max(0, s) * 20 * mv, -58, air), 0, 0);
    setR(nm.forearm_L, 0, -10, 0);
    setR(nm.wrist_L, -4, 0, -6);
    setR(nm.hand_L, 0, 8, -4);

    this.fig.updateWorld();
  }
}
