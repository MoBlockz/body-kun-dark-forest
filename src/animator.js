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

// Blade sweep angles, elevation and normalized wind-up / contact / follow-through.
const CUTS = {
  m1_1:     {yaw:[-86,83], pitch:[-31,42], timing:[.14,.30,.64]},
  m1_2:     {yaw:[85,-102],pitch:[14,-8], timing:[.12,.28,.60]},
  m1_3:     {yaw:[-89,64], pitch:[58,-31], timing:[.18,.35,.68]},
  m1_4:     {yaw:[45,-28], pitch:[102,-36], timing:[.18,.35,.66]},
  iaido:    {yaw:[82,-112],pitch:[-12,14], timing:[.22,.35,.63]},
  crescent: {yaw:[-29,27], pitch:[-29,105], timing:[.09,.26,.44]},
  flurry:   {yaw:[-77,77], pitch:[-12,27], timing:[0,.5,1]},
};

function cutSample(action, t) {
  const cut = CUTS[action];
  const [start, impact, end] = cut.timing;
  // The blade accelerates into contact, then takes longer to settle.
  const a = clamp((t-start)/(impact-start),0,1);
  const b = clamp((t-impact)/(end-impact),0,1);
  let u = .5*a*a + .5*(1-(1-b)**3);
  let yaw = lerp(...cut.yaw,u);
  let pitch = lerp(...cut.pitch,u);
  if(action==='crescent' && t>.44){
    u=smoothstep(.44,.79,t);
    pitch=lerp(105,-35,u);
    yaw=lerp(27,-18,u);
  }
  if(action==='flurry'){
    const wave = Math.cos(5*Math.PI*t);
    yaw = -76*wave;
    pitch = 9+wave*24*Math.cos(2*Math.PI*t);
    u=(1-wave)*.5;
  }
  return {yaw,pitch,extension:Math.sin(u*Math.PI),end};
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

    const cut = action && CUTS[action] ? cutSample(action,at) : null;
    const blend = cut ? smoothstep(0,action==='flurry' ? .07 : .15,at) *
      (cm.queued ? 1 : 1-smoothstep(action==='flurry' ? .94 : action==='crescent' ? .81 : cut.end,1,at)) : 0;
    const bounce = mv * lerp(0.024, 0.062, run) * Math.abs(c);
    const squash = this.landSquash * 0.145 + (action==='iaido' ? .06*(1-smoothstep(.17,.43,at))*blend : 0);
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

    const carrying = drawT>0 && !action ? (drawT<.5 ? !sheathed : sheathed) : sheathed;
    if (carrying && !blocking) {
      // Poised samurai hand resting near left-hip saya scabbard!
      shL = [lerp(20, 12, mv)+s*mv*10, -26, 26];
      elL = [-68, 0, 0];
      wrL = [8, -14, 18];
      shR = [lerp(8, -14, mv)-s*mv*28, -10, -16 - mv * 10];
      elR = [lerp(-24, -46, mv), 0, 0];
      wrR = [-6, 0, 10];
    } else if (!carrying && !blocking && !telegraphT && !staggerT) {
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
      wrR = wrR.map((v,i)=>lerp(v,[-12,22,-20][i],e));
      shL = shL.map((v,i)=>lerp(v,[26,-34,24][i],e));
      elL = [lerp(elL[0],-72,e),0,0];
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

    if (cut) {
      const {yaw,pitch,extension} = cut;
      const heavy = action==='m1_4' || action==='crescent';
      const drive = smoothstep(.12,.48,at);
      const mixArm = (base,target) => base.map((v,i)=>lerp(v,target[i],blend));
      // Hips lead, ribs turn next, then the elbow opens to put the edge through the target.
      const lead = (CUTS[action].yaw[1] - CUTS[action].yaw[0]) * .045 * extension;
      twistY = lerp(twistY, yaw*.16 + lead, blend);
      abRy = lerp(abRy,yaw*.13,blend);
      chRy = lerp(chRy,yaw*.19,blend);
      leanX = lerp(leanX, (heavy?-6:3)+drive*(heavy?20:9),blend);
      abRx = lerp(abRx,3+drive*4,blend);
      chRx = lerp(chRx,2-pitch*.06,blend);
      rollZ = lerp(rollZ,-yaw*.055,blend);
      const lift = clamp(pitch,-35,95);
      const shoulder = -47-lift*.76-16*extension;
      const elbow = -37+22*extension;
      shR = mixArm(shR,[shoulder,yaw*.37+12,-12+yaw*.12]);
      elR = mixArm(elR,[elbow,0,0]);
      wrR = mixArm(wrR,[-shoulder-elbow-pitch-leanX-abRx-chRx, yaw*.14, -yaw*.12]);
      shL = mixArm(shL,[-31+drive*37,-yaw*.21,28+15*extension]);
      elL = mixArm(elL,[-68+drive*20,0,0]);
      wrL = mixArm(wrL,[4,-14,12]);
      nm.pelvis.pos[1] -= blend*(1-air)*(.024+.028*drive);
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
    nm.pelvis.rot[1] = p.facingYaw + twistY * DEG2RAD;
    nm.pelvis.rot[2] = rollZ * DEG2RAD;

    setR(nm.abdomen, abRx, abRy, abRz);
    setR(nm.chest, chRx, chRy, chRz);

    const gazeY = clamp(p.lookYawDiff * 57.2958, -32, 32);
    setR(nm.neck_lower, -leanX * 0.22 + 3, gazeY * 0.45, 0);
    setR(nm.neck_upper, -leanX * 0.18 + 2, gazeY * 0.30, 0);
    setR(nm.head, -leanX * 0.14 + 3 + breath * 0.7 - (awakenT > 0 ? 18 : 0), gazeY * 0.35, -mv * s * 1.5);

    // Legs: athletic knee drive + soaring Jump tuck + wide sword stance during attacks!
    const stanceSpread = action ? blend*(16+9*smoothstep(.1,.52,at)) : blocking ? 12 : 0;
    const hipSwing = mv * lerp(28, 56, run);
    const hipRA = lerp(s * hipSwing, -36 + clamp(this.smoothVy * 4.5, -20, 26), air) + stanceSpread * 0.6;
    const hipLA = lerp(-s * hipSwing, 22 + clamp(-this.smoothVy * 3.5, -18, 22), air) - stanceSpread * 0.6;

    const kneeR = lerp(
      mv > 0.03 ? lerp(6, 86, Math.max(0, -c) * lerp(0.55, 1.0, run) * mv + Math.max(0, s) * 0.18 * mv) : (blocking ? 16 : 3+blend*23),
      62 + this.doubleJumpSpin * 46,
      air
    ) + squash * 160;
    const kneeL = lerp(
      mv > 0.03 ? lerp(6, 86, Math.max(0, c) * lerp(0.55, 1.0, run) * mv + Math.max(0, -s) * 0.18 * mv) : (blocking ? 14 : 3+blend*12),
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

      if (blocking) addR(nm.wrist_R, 14, -18, 22);
    }

    // Carry the outgoing pose into the next attack, including interrupted combos.
    if (action && (this.lastAction!==action || at<this.lastPhase)) this.entryPose=this.lastPose;
    if (action && this.entryPose && at<.16){
      const entry = smoothstep(0,.16,at);
      for (const [name,angles] of Object.entries(this.entryPose)){
        const rot=nm[name].rot;
        for(let i=0;i<3;i++){
          const delta=rot[i]-angles[i];
          rot[i]=angles[i]+Math.atan2(Math.sin(delta),Math.cos(delta))*entry;
        }
      }
    }
    this.lastAction=action;
    this.lastPhase=at;
    this.lastPose={};
    for(const name of ['pelvis','abdomen','chest','shoulder_R','elbow_R','wrist_R','shoulder_L','elbow_L','wrist_L','hip_R','hip_L','knee_R','knee_L']){
      this.lastPose[name]=nm[name].rot.slice();
    }
    this.fig.updateWorld();
  }
}
