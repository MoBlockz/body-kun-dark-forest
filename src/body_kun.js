// Hyper-accurate articulated male Bandai S.H.Figuarts Body-kun (Gray Color Ver.)
// Coordinate convention: Right-handed Y-up, soles at Y=0, total height ~1.50 units (1:10 of 150mm),
// +Z = character front, +X = character LEFT (viewer's right from front), -X = character RIGHT.

import {
  PI, TAU, DEG2RAD, clamp, lerp, smoothstep, gauss, gauss2, gaussAng,
  superEllipse, evalCurve, v3, m4, quat, makeBasisFromUp,
} from './math.js';
import {
  MeshBuilder, MATERIALS, loftShell, addCleanSphere, addCylinder, addCapsule, addTorus,
} from './sculpt.js';

export { MATERIALS };

// Anatomical landmark offsets in local neutral pose (total height ~1.50)
// Pelvis center Y=0.775 sits inside waist; feet soles end at Y=0.000
export const JOINT_LAYOUT = {
  pelvis: [0, 0.785, 0],
  abdomen: [0, 0.068, 0.002],
  chest: [0, 0.140, -0.003],
  neck_lower: [0, 0.244, 0.004],
  neck_upper: [0, 0.046, 0.004],
  head: [0, 0.024, 0.001],

  // Shoulders inside chest shell
  shoulder_R: [-0.158, 0.198, -0.006],
  shoulder_L: [0.158, 0.198, -0.006],
  upper_arm_R: [-0.036, -0.104, -0.002],
  upper_arm_L: [0.036, -0.104, -0.002],
  elbow_R: [0, -0.146, -0.004],
  elbow_L: [0, -0.146, -0.004],
  forearm_R: [0, -0.020, 0.002],
  forearm_L: [0, -0.020, 0.002],
  wrist_R: [0, -0.208, 0.004],
  wrist_L: [0, -0.208, 0.004],
  hand_R: [0, -0.016, 0],
  hand_L: [0, -0.016, 0],

  // Hips inside pelvis arches
  hip_R: [-0.082, -0.020, 0.002],
  hip_L: [0.082, -0.020, 0.002],
  thigh_R: [-0.005, -0.080, 0.002],
  thigh_L: [0.005, -0.080, 0.002],
  knee_R: [0, -0.284, -0.005],
  knee_L: [0, -0.284, -0.005],
  shin_R: [0, -0.030, -0.002],
  shin_L: [0, -0.030, -0.002],
  ankle_R: [0, -0.302, -0.011],
  ankle_L: [0, -0.302, -0.011],
  foot_R: [0, -0.014, 0],
  foot_L: [0, -0.014, 0],
  toe_R: [0, -0.038, 0.104],
  toe_L: [0, -0.038, 0.104],
};

// ---------------------------------------------------------------------------
// 1. HEAD (featureless Body-kun sculpted cranium + facial planes + ears)
// ---------------------------------------------------------------------------
function buildHead() {
  const mb = new MeshBuilder('head');
  const height = 0.214; // +6% fuller cranial scale matching all 3 Bandai photos
  loftShell(mb, {
    rings: 52,
    segs: 48,
    center: (v) => {
      const y = -0.016 + v * height;
      const zShift = evalCurve([
        [0.0, 0.044],
        [0.14, 0.036],
        [0.32, 0.014],
        [0.55, -0.004],
        [0.80, -0.014],
        [1.0, -0.012],
      ], v);
      return [0, y, zShift];
    },
    frame: () => ({ right: [1, 0, 0], fwd: [0, 0, 1], up: [0, 1, 0] }),
    radius: (th, v) => {
      const st = Math.sin(th);
      const isFront = Math.max(0, st);
      const isBack = Math.max(0, -st);

      const rxBase = evalCurve([
        [0.0, 0.007],
        [0.06, 0.023],
        [0.16, 0.043],
        [0.30, 0.059],
        [0.44, 0.068],
        [0.58, 0.072],
        [0.72, 0.070],
        [0.84, 0.060],
        [0.93, 0.039],
        [0.98, 0.018],
        [1.0, 0.002],
      ], v);

      const rzFront = evalCurve([
        [0.0, 0.007],
        [0.07, 0.029],
        [0.18, 0.050],
        [0.34, 0.069],
        [0.48, 0.076],
        [0.64, 0.080],
        [0.80, 0.070],
        [0.92, 0.045],
        [1.0, 0.002],
      ], v);

      const rzBack = evalCurve([
        [0.0, 0.005],
        [0.10, 0.024],
        [0.24, 0.049],
        [0.40, 0.070],
        [0.56, 0.084],
        [0.72, 0.084],
        [0.85, 0.068],
        [0.94, 0.042],
        [1.0, 0.002],
      ], v);

      const rzBase = isFront >= isBack
        ? lerp(rxBase * 1.05, rzFront, smoothstep(0, 0.4, isFront))
        : lerp(rxBase * 1.05, rzBack, smoothstep(0, 0.4, isBack));

      const p = 2.0 + 0.14 * gauss(v - 0.50, 0.22);
      const [sx, sz] = superEllipse(th, rxBase, rzBase, p);
      return [Math.abs(Math.cos(th)) > 1e-5 ? sx / Math.cos(th) : rxBase,
              Math.abs(Math.sin(th)) > 1e-5 ? sz / Math.sin(th) : rzBase];
    },
    sculpt: (p, th, v) => {
      let [x, y, z] = p;
      const ax = Math.abs(x);
      const front = smoothstep(0.0, 0.55, Math.sin(th));
      const side = Math.abs(Math.cos(th));

      // Crisp smooth Body-kun brow-to-nose central ridge
      const noseProfile = gauss(x, 0.0125) * evalCurve([
        [0.0, 0.0],
        [0.22, 0.0],
        [0.29, 0.0072],
        [0.39, 0.0058],
        [0.50, 0.0032],
        [0.58, 0.0045],
        [0.68, 0.001],
        [1.0, 0.0],
      ], v);
      z += noseProfile * front;

      // Soft brow ridge shelf
      const brow = gauss(v - 0.565, 0.046) * gauss(ax - 0.026, 0.024) * front;
      z += brow * 0.0028;

      // Gentle orbital eye-socket planes (60% softer than before — sleek Bandai mannequin face)
      const orbit = gauss2(ax - 0.028, 0.020, v - 0.485, 0.052) * front;
      z -= orbit * 0.0024;

      // Smooth cheekbone planes (no lumpy cheek highlights)
      const cheek = gauss2(ax - 0.046, 0.025, v - 0.405, 0.060) * smoothstep(-0.1, 0.4, Math.sin(th));
      x += Math.sign(x) * cheek * 0.0018;
      z += cheek * 0.0018;

      // Subtle lower cheek taper
      const cheekHollow = gauss2(ax - 0.043, 0.025, v - 0.255, 0.076) * smoothstep(0.0, 0.5, Math.sin(th));
      x -= Math.sign(x) * cheekHollow * 0.0010;
      z -= cheekHollow * 0.0006;

      // Subtle mandibular jaw corner
      const jawCorner = gauss2(ax - 0.048, 0.017, v - 0.285, 0.044);
      x += Math.sign(x) * jawCorner * 0.0018 * (1 - front * 0.5);

      // Gentle temple flatness
      const temple = gauss2(ax - 0.062, 0.015, v - 0.62, 0.095) * side;
      x -= Math.sign(x) * temple * 0.0018;

      // Clean rounded chin point
      const chin = gauss2(ax, 0.020, v - 0.095, 0.055) * front;
      z += chin * 0.0046;
      y -= chin * 0.0022;

      if (v < 0.22 && Math.sin(th) < 0.15) {
        const backUnder = smoothstep(0.22, 0.02, v) * smoothstep(0.15, -0.5, Math.sin(th));
        y += backUnder * 0.015;
      }

      const occiput = gauss(v - 0.62, 0.14) * smoothstep(0.0, -0.7, Math.sin(th));
      z -= occiput * 0.004;

      const sideFace = gauss2(ax - 0.020, 0.019, v - 0.34, 0.13) * front;
      z += sideFace * 0.0010;

      return [x, y, z];
    },
    aoFunc: (p, n, th, v) => {
      const ax = Math.abs(p[0]);
      const front = smoothstep(0.0, 0.5, Math.sin(th));
      const orbitAO = gauss2(ax - 0.028, 0.020, v - 0.485, 0.052) * front * 0.06;
      const underJawAO = smoothstep(0.16, 0.0, v) * 0.22;
      const earShadow = gauss2(ax - 0.066, 0.010, v - 0.44, 0.08) * 0.08;
      return 1.0 - orbitAO - underJawAO - earShadow;
    },
    bottomPole: true,
    topPole: true,
  });

  // Recessed neck socket tucked cleanly inside underside of skull
  addCleanSphere(mb, [0, 0.022, -0.006], 0.026, 20, 12, 2, 0.22, [1.0, 0.40, 1.0]);

  // Anatomical left & right ears (outer helix + inner concha depression + lobe)
  for (const sgn of [-1, 1]) {
    const ear = new MeshBuilder(`ear_${sgn > 0 ? 'L' : 'R'}`);
    loftShell(ear, {
      rings: 18,
      segs: 24,
      center: (v) => [
        sgn * (0.002 + 0.005 * Math.sin(v * PI)),
        -0.026 + v * 0.054,
        -0.003 - v * 0.007,
      ],
      frame: () => ({ right: [sgn, 0, 0], fwd: [0, 0, 1], up: [0, 1, 0] }),
      radius: (th, v) => {
        const w = evalCurve([
          [0.0, 0.0035],
          [0.18, 0.0085],
          [0.50, 0.0110],
          [0.82, 0.0120],
          [0.95, 0.0075],
          [1.0, 0.0025],
        ], v);
        const depth = evalCurve([
          [0.0, 0.004],
          [0.20, 0.010],
          [0.52, 0.0155],
          [0.84, 0.0165],
          [0.95, 0.0095],
          [1.0, 0.003],
        ], v);
        return [w, depth];
      },
      sculpt: (p, th, v) => {
        let [x, y, z] = p;
        // Indent the front-outer face slightly to form the concha dish
        const dish = gauss2(v - 0.50, 0.22, Math.sin(th) - 0.15, 0.55) * smoothstep(0.0, 0.65, Math.cos(th));
        x -= sgn * dish * 0.0045;
        // Flare top helix rim outward/back
        const rim = gauss(v - 0.72, 0.20) * smoothstep(0.2, -0.8, Math.sin(th));
        x += sgn * rim * 0.0032;
        return [x, y, z];
      },
      aoFunc: (p, n, th, v) => {
        const dish = gauss2(v - 0.50, 0.22, Math.sin(th) - 0.15, 0.55) * smoothstep(0.0, 0.65, Math.cos(th));
        const behind = smoothstep(0.2, -0.7, Math.cos(th)) * 0.22;
        return 0.96 - dish * 0.24 - behind;
      },
      bottomPole: true,
      topPole: true,
      matId: 0,
    });
    const m = m4.multiply(
      m4.translation(sgn * 0.062, 0.077, -0.006),
      m4.multiply(m4.rotY(-sgn * 0.34), m4.rotZ(-sgn * 0.14))
    );
    mb.merge(ear, m);
  }

  return mb;
}

// ---------------------------------------------------------------------------
// 2. NECK (lower ball collar + anatomical column with SCM tendons)
// ---------------------------------------------------------------------------
function buildNeckLower() {
  const mb = new MeshBuilder('neck_lower');
  // Deeply seated lower ball core tucked cleanly inside chest cavity
  addCleanSphere(mb, [0, -0.022, -0.003], 0.038, 20, 12, 1, 0.48, [1.05, 0.70, 1.0]);
  // Main neck column starting deeper inside chest shell with natural trapezius base flare
  loftShell(mb, {
    rings: 26,
    segs: 36,
    center: (v) => [0, -0.032 + v * 0.104, -0.006 + v * 0.012],
    frame: () => ({ right: [1, 0, 0], fwd: [0, 0, 1], up: [0, 1, 0] }),
    radius: (th, v) => {
      const rx = evalCurve([
        [0.0, 0.059],
        [0.24, 0.050],
        [0.62, 0.045],
        [1.0, 0.044],
      ], v);
      const rz = evalCurve([
        [0.0, 0.057],
        [0.24, 0.049],
        [0.62, 0.046],
        [1.0, 0.046],
      ], v);
      return [rx, rz];
    },
    sculpt: (p, th, v) => {
      let [x, y, z] = p;
      const front = smoothstep(-0.1, 0.65, Math.sin(th));
      const back = smoothstep(0.1, -0.65, Math.sin(th));
      const scmAngle = Math.abs(Math.abs(x) - lerp(0.011, 0.036, v));
      const scm = gauss(scmAngle, 0.008) * front * smoothstep(0.04, 0.25, v);
      z += scm * 0.0038;
      x += Math.sign(x) * scm * 0.0018;
      const larynx = gauss2(x, 0.010, v - 0.68, 0.14) * front;
      z += larynx * 0.0030;
      const trap = smoothstep(0.55, 0.0, v) * back;
      x += Math.sign(x) * trap * 0.018 * Math.abs(Math.cos(th));
      const notch = gauss2(x, 0.014, v - 0.14, 0.10) * front;
      z -= notch * 0.0040;
      return [x, y, z];
    },
    aoFunc: (p, n, th, v) => {
      const botAO = smoothstep(0.28, 0.0, v) * 0.20;
      const topAO = smoothstep(0.76, 1.0, v) * 0.18;
      const notch = gauss2(p[0], 0.014, v - 0.14, 0.10) * smoothstep(0.0, 0.7, Math.sin(th)) * 0.12;
      return 0.98 - botAO - topAO - notch;
    },
    bottomRim: { bevel: 0.003, inset: 0.006, depth: 0.008, capMat: 2, capAO: 0.22 },
    topRim: { bevel: 0.0028, inset: 0.005, depth: 0.008, capMat: 0, capAO: 0.75 },
    seamAO: 0.68,
    matId: 0,
  });
  return mb;
}

function buildNeckUpper() {
  const mb = new MeshBuilder('neck_upper');
  // Broad skin-colored upper-neck transition dome seated cleanly inside skull base (zero shadow notch!)
  addCleanSphere(mb, [0, 0.016, 0.002], 0.041, 24, 14, 0, 0.84, [1.02, 0.92, 1.04]);
  return mb;
}

// ---------------------------------------------------------------------------
// 3. UPPER TORSO / RIBCAGE SHELL (iconic V-tapered pecs, clavicles, butterfly shoulders)
// ---------------------------------------------------------------------------
function buildChest() {
  const mb = new MeshBuilder('chest');
  const h = 0.256;
  loftShell(mb, {
    rings: 48,
    segs: 64,
    center: (v) => [0, v * h, lerp(0.006, -0.008, v) + 0.008 * Math.sin(v * PI)],
    frame: () => ({ right: [1, 0, 0], fwd: [0, 0, 1], up: [0, 1, 0] }),
    // Iconic Bandai arched lower ribcage cut: higher in front center (solar plexus), lower on sides/back
    bottomCut: (th) => {
      const frontCenter = Math.max(0, Math.sin(th));
      const backCenter = Math.max(0, -Math.sin(th));
      return 0.022 * Math.pow(frontCenter, 2.2) - 0.014 * Math.pow(Math.abs(Math.cos(th)), 1.6) - 0.006 * backCenter;
    },
    // Slight dip at sternal notch, high trapezius ridge at neck flanks
    topCut: (th) => {
      const front = Math.max(0, Math.sin(th));
      const back = Math.max(0, -Math.sin(th));
      const side = Math.abs(Math.cos(th));
      return -0.018 * Math.pow(front, 2.4) + 0.014 * Math.pow(side, 1.3) * (1 - front * 0.5) - 0.005 * Math.pow(back, 2);
    },
    radius: (th, v) => {
      const st = Math.sin(th);
      const isFront = st >= 0;
      const rx = evalCurve([
        [0.0, 0.134], // wider overhanging lower ribcage hem matching all 3 Bandai photos
        [0.18, 0.138],
        [0.42, 0.156],
        [0.64, 0.167],
        [0.78, 0.158],
        [0.90, 0.118],
        [0.97, 0.072],
        [1.0, 0.056],
      ], v);
      const rzFront = evalCurve([
        [0.0, 0.095],
        [0.24, 0.102],
        [0.48, 0.117],
        [0.68, 0.108],
        [0.86, 0.081],
        [1.0, 0.055],
      ], v);
      const rzBack = evalCurve([
        [0.0, 0.083],
        [0.25, 0.091],
        [0.54, 0.108],
        [0.76, 0.097],
        [0.90, 0.075],
        [1.0, 0.054],
      ], v);
      const rz = isFront ? rzFront : rzBack;
      const p = lerp(2.25, 2.55, gauss(v - 0.48, 0.24));
      const [sx, sz] = superEllipse(th, rx, rz, p);
      return [
        Math.abs(Math.cos(th)) > 1e-5 ? sx / Math.cos(th) : rx,
        Math.abs(Math.sin(th)) > 1e-5 ? sz / Math.sin(th) : rz,
      ];
    },
    sculpt: (p, th, v) => {
      let [x, y, z] = p;
      const ax = Math.abs(x);
      const front = smoothstep(-0.08, 0.42, Math.sin(th));
      const back = smoothstep(0.08, -0.42, Math.sin(th));
      const side = Math.abs(Math.cos(th));

      // Broad squared-off Bandai pectoralis major pads
      const pecX = smoothstep(0.008, 0.032, ax) * smoothstep(0.145, 0.088, ax);
      const pecY = smoothstep(0.24, 0.42, v) * smoothstep(0.84, 0.62, v);
      const pecShelf = smoothstep(0.22, 0.34, v) * gauss(v - 0.36, 0.11);
      const pec = pecX * pecY * front;
      z += pec * 0.022 + pecShelf * pecX * front * 0.006;
      // Sharp underside taper right below lower pec edge
      const underPec = gauss(v - 0.23, 0.055) * pecX * front;
      z -= underPec * 0.008;

      // Central sternum groove
      const sternum = gauss(ax, 0.014) * smoothstep(0.15, 0.32, v) * smoothstep(0.92, 0.72, v) * front;
      z -= sternum * 0.0085;

      // Subtle sculpted collarbones (clavicles)
      const clavLine = v - (0.83 + 0.055 * smoothstep(0.02, 0.13, ax));
      const clav = gauss(clavLine, 0.026) * smoothstep(0.015, 0.04, ax) * smoothstep(0.148, 0.105, ax) * front;
      z += clav * 0.0062;
      y += clav * 0.0022;
      const supraClav = gauss(clavLine - 0.058, 0.028) * smoothstep(0.03, 0.06, ax) * smoothstep(0.12, 0.08, ax) * front;
      z -= supraClav * 0.004;

      // Deltopectoral groove separating chest from shoulder ball
      const dpDist = ax - (0.115 + 0.036 * smoothstep(0.32, 0.85, v));
      const dpGroove = gauss(dpDist, 0.012) * smoothstep(0.32, 0.55, v) * smoothstep(0.88, 0.70, v) * front;
      z -= dpGroove * 0.0065;

      // Sculpted latissimus dorsi flare on lower flanks
      const lat = gauss2(v - 0.44, 0.22, side - 0.92, 0.24);
      x += Math.sign(x) * lat * 0.007;

      // Sculpted trapezius ridges sloping from neck to shoulders
      const trap = gauss(v - 0.91, 0.08) * smoothstep(0.04, 0.08, ax) * smoothstep(0.15, 0.10, ax) * back;
      y += trap * 0.012;
      z -= trap * 0.006;

      // Scapulae (shoulder blade mounds) + central thoracic spine furrow
      const scap = gauss2(ax - 0.072, 0.036, v - 0.62, 0.16) * back;
      z -= scap * 0.012;
      const spineFurrow = gauss(ax, 0.015) * smoothstep(0.05, 0.22, v) * smoothstep(0.95, 0.78, v) * back;
      z += spineFurrow * 0.009;

      // Carve lateral shoulder socket ONLY below y < 0.215 & side-facing so upper clavicle/trapezius stays 100% smooth
      const shDist = Math.hypot((y - 0.186) / 0.054, (z + 0.006) / 0.052);
      const yMask = smoothstep(0.215, 0.194, y);
      const socketIndent = smoothstep(1.15, 0.65, shDist) * smoothstep(0.55, 0.90, side) * yMask;
      x -= Math.sign(x) * socketIndent * 0.022;

      return [x, y, z];
    },
    aoFunc: (p, n, th, v) => {
      const ax = Math.abs(p[0]);
      const front = smoothstep(0.0, 0.5, Math.sin(th));
      const back = smoothstep(0.0, -0.5, Math.sin(th));
      const side = Math.abs(Math.cos(th));
      const sternum = gauss(ax, 0.014) * smoothstep(0.20, 0.42, v) * front * 0.13;
      const underPec = gauss(v - 0.24, 0.055) * smoothstep(0.01, 0.04, ax) * front * 0.16;
      const spine = gauss(ax, 0.015) * back * 0.14;
      const shDist = Math.hypot((p[1] - 0.186) / 0.056, (p[2] + 0.006) / 0.052);
      const yMask = smoothstep(0.216, 0.192, p[1]);
      const socketAO = smoothstep(1.10, 0.68, shDist) * smoothstep(0.55, 0.90, side) * yMask * 0.34;
      const neckAO = smoothstep(0.90, 1.0, v) * 0.14;
      const ribLipAO = smoothstep(0.09, 0.0, v) * 0.22;
      return 1.0 - sternum - underPec - spine - socketAO - neckAO - ribLipAO;
    },
    bottomRim: { bevel: 0.0038, inset: 0.009, depth: 0.018, capMat: 2, capAO: 0.18 },
    topRim: { bevel: 0.003, inset: 0.009, depth: 0.014, capMat: 2, capAO: 0.22 },
    seamAO: 0.54,
    matId: 0,
  });

  // Recessed neck socket cup sunk deeply inside chest (no protruding ring!)
  addCleanSphere(mb, [0, 0.224, 0.002], 0.040, 22, 12, 2, 0.18, [1.02, 0.42, 0.94]);

  // Flush skin-toned butterfly shoulder collar plates + compact deep inner cups tucked completely inside shell
  for (const sgn of [-1, 1]) {
    addCleanSphere(mb, [sgn * 0.114, 0.186, -0.006], 0.032, 20, 12, 2, 0.16, [0.48, 0.90, 0.88]);
    addCleanSphere(mb, [sgn * 0.134, 0.190, -0.006], 0.044, 22, 14, 0, 0.82, [0.54, 1.00, 0.98]);
  }

  return mb;
}

// ---------------------------------------------------------------------------
// 4. ABDOMEN (tucked cleanly inside chest overhang & pelvis waist)
// ---------------------------------------------------------------------------
function buildAbdomen() {
  const mb = new MeshBuilder('abdomen');
  // Spans up into chest cavity and down into pelvis waist
  loftShell(mb, {
    rings: 40,
    segs: 52,
    center: (v) => [0, -0.028 + v * 0.222, 0.004 - 0.006 * Math.sin(v * PI)],
    frame: () => ({ right: [1, 0, 0], fwd: [0, 0, 1], up: [0, 1, 0] }),
    radius: (th, v) => {
      const rx = evalCurve([
        [0.0, 0.098], // tapers cleanly inside slightly wider pelvis waist cuff overhang
        [0.25, 0.103],
        [0.50, 0.108],
        [0.75, 0.114],
        [1.0, 0.108],
      ], v);
      const rz = evalCurve([
        [0.0, 0.074],
        [0.28, 0.079],
        [0.55, 0.085],
        [0.82, 0.091],
        [1.0, 0.084],
      ], v);
      const [sx, sz] = superEllipse(th, rx, rz, 2.38);
      return [
        Math.abs(Math.cos(th)) > 1e-5 ? sx / Math.cos(th) : rx,
        Math.abs(Math.sin(th)) > 1e-5 ? sz / Math.sin(th) : rz,
      ];
    },
    sculpt: (p, th, v) => {
      let [x, y, z] = p;
      const ax = Math.abs(x);
      const front = smoothstep(0.05, 0.55, Math.sin(th));
      const back = smoothstep(-0.05, -0.55, Math.sin(th));
      const side = Math.abs(Math.cos(th));

      // Sleek athletic rectus abdominis (~35% softer than blocky cubes)
      const abCol = smoothstep(0.006, 0.017, ax) * smoothstep(0.062, 0.044, ax);
      const abRow1 = gauss(v - 0.72, 0.088);
      const abRow2 = gauss(v - 0.47, 0.084);
      const abRow3 = gauss(v - 0.23, 0.078);
      z += abCol * (abRow1 * 0.0065 + abRow2 * 0.0062 + abRow3 * 0.0044) * front;

      const lineaAlba = gauss(ax, 0.009) * smoothstep(0.12, 0.25, v) * smoothstep(0.92, 0.78, v) * front;
      z -= lineaAlba * 0.0038;
      const sep1 = gauss(v - 0.59, 0.028) * abCol * front;
      const sep2 = gauss(v - 0.35, 0.027) * abCol * front;
      z -= (sep1 + sep2) * 0.0028;

      // Subtle semilunaris side grooves framing abs
      const semi = gauss(ax - 0.059, 0.009) * smoothstep(0.16, 0.30, v) * smoothstep(0.88, 0.72, v) * front;
      z -= semi * 0.0045;

      // External oblique pads on lower flanks
      const oblique = gauss2(v - 0.30, 0.14, side - 0.84, 0.26);
      x += Math.sign(x) * oblique * 0.0068;
      z += oblique * 0.0025 * front;

      // Subtle serratus anterior diagonal ribs under chest sides
      const ser = Math.sin((v - 0.65) * 42) * 0.5 + 0.5;
      const serratus = gauss2(v - 0.74, 0.12, side - 0.78, 0.22) * ser;
      x += Math.sign(x) * serratus * 0.0022;

      // Lumbar furrow & erector spinae ridges on back
      const lumbar = gauss(ax, 0.013) * back;
      z += lumbar * 0.008;
      const erector = gauss(ax - 0.036, 0.022) * back;
      z -= erector * 0.007;

      return [x, y, z];
    },
    aoFunc: (p, n, th, v) => {
      const ax = Math.abs(p[0]);
      const front = smoothstep(0.05, 0.55, Math.sin(th));
      const back = smoothstep(-0.05, -0.55, Math.sin(th));
      // Deep realistic shadow under overhanging chest shell
      const chestOverhang = smoothstep(0.56, 0.86, v) * 0.44;
      // Waist recess shadow inside pelvis shell
      const waistShadow = smoothstep(0.24, 0.0, v) * 0.36;
      const linea = gauss(ax, 0.009) * front * 0.16;
      const sep1 = gauss(v - 0.59, 0.028) * smoothstep(0.055, 0.020, ax) * front * 0.13;
      const sep2 = gauss(v - 0.35, 0.026) * smoothstep(0.055, 0.020, ax) * front * 0.10;
      const semi = gauss(ax - 0.060, 0.011) * front * 0.13;
      const lumbar = gauss(ax, 0.014) * back * 0.15;
      return 1.0 - chestOverhang - waistShadow - linea - sep1 - sep2 - semi - lumbar;
    },
    bottomRim: { bevel: 0.002, inset: 0.006, depth: 0.008, capMat: 2, capAO: 0.2 },
    topRim: { bevel: 0.002, inset: 0.006, depth: 0.008, capMat: 2, capAO: 0.2 },
    matId: 0,
  });
  return mb;
}

// ---------------------------------------------------------------------------
// 5. PELVIS / HIP SHELL (signature athletic-brief cutouts + glutes + hip sockets)
// ---------------------------------------------------------------------------
function buildPelvis() {
  const mb = new MeshBuilder('pelvis');
  const h = 0.168;
  loftShell(mb, {
    rings: 40,
    segs: 64,
    center: (v) => [0, -0.095 + v * h, lerp(0.006, -0.002, v)],
    frame: () => ({ right: [1, 0, 0], fwd: [0, 0, 1], up: [0, 1, 0] }),
    // Sleek compact bluntly-rounded athletic brief bridge with high circular arches (no droopy V-point!)
    bottomCut: (th) => {
      const side = Math.abs(Math.cos(th));
      const front = Math.max(0, Math.sin(th));
      const back = Math.max(0, -Math.sin(th));
      return 0.056 * Math.pow(side, 1.45) + 0.012 * front * side + 0.008 * Math.pow(front, 2.2) - 0.004 * Math.pow(back, 2.5);
    },
    topCut: () => 0,
    radius: (th, v) => {
      const st = Math.sin(th);
      const isFront = st >= 0;
      const rx = evalCurve([
        [0.0, 0.048],
        [0.24, 0.094],
        [0.48, 0.124],
        [0.72, 0.128],
        [0.90, 0.125],
        [1.0, 0.122],
      ], v);
      const rzFront = evalCurve([
        [0.0, 0.056],
        [0.22, 0.078],
        [0.48, 0.092],
        [0.76, 0.090],
        [1.0, 0.084],
      ], v);
      const rzBack = evalCurve([
        [0.0, 0.054],
        [0.26, 0.082],
        [0.54, 0.108],
        [0.80, 0.098],
        [1.0, 0.086],
      ], v);
      const rz = isFront ? rzFront : rzBack;
      const p = lerp(2.05, 2.40, smoothstep(0.2, 0.8, v));
      const [sx, sz] = superEllipse(th, rx, rz, p);
      return [
        Math.abs(Math.cos(th)) > 1e-5 ? sx / Math.cos(th) : rx,
        Math.abs(Math.sin(th)) > 1e-5 ? sz / Math.sin(th) : rz,
      ];
    },
    sculpt: (p, th, v) => {
      let [x, y, z] = p;
      const ax = Math.abs(x);
      const front = smoothstep(-0.05, 0.55, Math.sin(th));
      const back = smoothstep(0.05, -0.55, Math.sin(th));
      const side = Math.abs(Math.cos(th));

      // Smooth anatomical anterior groin / athletic cup mound
      const groin = gauss2(ax, 0.032, v - 0.32, 0.24) * front;
      z += groin * 0.015;
      // Subtle brief crease flanking groin
      const crease = gauss(ax - 0.044, 0.008) * smoothstep(0.05, 0.22, v) * smoothstep(0.68, 0.44, v) * front;
      z -= crease * 0.0055;

      // Subtle iliac crest flare near waist
      const iliac = gauss2(v - 0.80, 0.12, side - 0.90, 0.28);
      x += Math.sign(x) * iliac * 0.0055;

      // Well-sculpted gluteus maximus cheeks + intergluteal cleft
      const glute = gauss2(ax - 0.054, 0.038, v - 0.44, 0.24) * back;
      z -= glute * 0.014;
      const cleft = gauss(ax, 0.012) * smoothstep(0.0, 0.18, v) * smoothstep(0.86, 0.55, v) * back;
      z += cleft * 0.014;

      return [x, y, z];
    },
    aoFunc: (p, n, th, v) => {
      const ax = Math.abs(p[0]);
      const front = smoothstep(0.05, 0.55, Math.sin(th));
      const back = smoothstep(-0.05, -0.55, Math.sin(th));
      const crease = gauss(ax - 0.044, 0.009) * smoothstep(0.05, 0.25, v) * smoothstep(0.68, 0.44, v) * front * 0.16;
      const cleft = gauss(ax, 0.013) * back * 0.22;
      const hipEdgeAO = smoothstep(0.14, 0.0, v) * 0.28;
      const waistRimAO = smoothstep(0.92, 1.0, v) * 0.14;
      return 1.0 - crease - cleft - hipEdgeAO - waistRimAO;
    },
    bottomRim: { bevel: 0.0036, inset: 0.009, depth: 0.016, capMat: 2, capAO: 0.18 },
    topRim: { bevel: 0.003, inset: 0.010, depth: 0.016, capMat: 2, capAO: 0.20 },
    seamAO: 0.56,
    matId: 0,
  });

  // Recessed internal hip socket cavities + dark ball-joint shafts bridging into upper thighs
  for (const sgn of [-1, 1]) {
    addCleanSphere(mb, [sgn * 0.072, -0.024, 0.002], 0.048, 22, 14, 2, 0.18, [0.85, 1.0, 1.0]);
    addCylinder(mb, [sgn * 0.042, -0.024, 0.002], [sgn * 0.092, -0.024, 0.002], 0.017, 0.017, 16, 1, 0.45);
  }
  return mb;
}

// ---------------------------------------------------------------------------
// 6. SHOULDERS, UPPER ARMS, ELBOWS, FOREARMS, WRISTS & HANDS
// ---------------------------------------------------------------------------
function buildShoulder(sgn) {
  const mb = new MeshBuilder(`shoulder_${sgn > 0 ? 'L' : 'R'}`);
  // Internal shoulder ball joint (dark satin joint hardware seated in chest ring)
  addCleanSphere(mb, [-sgn * 0.016, -0.002, 0], 0.036, 22, 14, 1, 0.48);

  // Teardrop 3-head deltoid cap ending at crisp planar-horizontal biceps-swivel cut (zero rotation gap!)
  addCylinder(mb, [sgn * 0.036, -0.090, -0.002], [sgn * 0.036, -0.114, -0.002], 0.030, 0.030, 20, 1, 0.48);
  loftShell(mb, {
    rings: 28,
    segs: 38,
    center: (v) => [sgn * lerp(0.008, 0.036, v), 0.036 - v * 0.143, -0.002],
    frame: () => ({ right: [1, 0, 0], fwd: [0, 0, 1], up: [0, 1, 0] }),
    bottomCut: () => 0,
    radius: (th, v) => {
      const rx = evalCurve([
        [0.0, 0.010],
        [0.14, 0.045],
        [0.36, 0.057],
        [0.64, 0.052],
        [0.88, 0.042],
        [1.0, 0.039],
      ], v);
      const rz = evalCurve([
        [0.0, 0.010],
        [0.14, 0.046],
        [0.38, 0.059],
        [0.68, 0.053],
        [0.90, 0.044],
        [1.0, 0.041],
      ], v);
      return [rx, rz];
    },
    sculpt: (p, th, v) => {
      let [x, y, z] = p;
      const outer = Math.max(0, sgn * Math.cos(th));
      const front = Math.max(0, Math.sin(th));
      const back = Math.max(0, -Math.sin(th));
      // Lateral deltoid fullness
      x += sgn * outer * gauss(v - 0.42, 0.24) * 0.009;
      // Anterior & posterior deltoid heads
      z += front * gauss(v - 0.48, 0.22) * 0.0055;
      z -= back * gauss(v - 0.50, 0.24) * 0.0055;
      return [x, y, z];
    },
    aoFunc: (p, n, th, v) => {
      const inner = Math.max(0, -sgn * Math.cos(th));
      const armpitAO = inner * smoothstep(0.35, 0.95, v) * 0.26;
      const cutAO = smoothstep(0.84, 1.0, v) * 0.24;
      return 1.0 - armpitAO - cutAO;
    },
    topPole: true,
    bottomPole: false,
    bottomRim: { bevel: 0.0028, inset: 0.0055, depth: 0.009, capMat: 2, capAO: 0.20 },
    seamAO: 0.56,
    matId: 0,
  });
  return mb;
}

function buildUpperArm(sgn) {
  const mb = new MeshBuilder(`upper_arm_${sgn > 0 ? 'L' : 'R'}`);
  // Solid internal swivel core cylinder bridges deltoid-to-bicep cut with zero gap
  addCylinder(mb, [0, 0.014, -0.002], [0, -0.014, -0.002], 0.030, 0.030, 20, 1, 0.48);
  loftShell(mb, {
    rings: 28,
    segs: 36,
    center: (v) => [0, 0.001 - v * 0.149, -0.002 * v],
    frame: () => ({ right: [1, 0, 0], fwd: [0, 0, 1], up: [0, 1, 0] }),
    topCut: () => 0,
    bottomCut: (th) => -0.008 * Math.sin(th), // clevis fork dipping subtly at sides
    radius: (th, v) => {
      const rx = evalCurve([
        [0.0, 0.0375],
        [0.25, 0.0385],
        [0.55, 0.037],
        [0.82, 0.035],
        [1.0, 0.030],
      ], v);
      const rz = evalCurve([
        [0.0, 0.040],
        [0.32, 0.045],
        [0.62, 0.043],
        [0.88, 0.035],
        [1.0, 0.028],
      ], v);
      return [rx, rz];
    },
    sculpt: (p, th, v) => {
      let [x, y, z] = p;
      const front = Math.max(0, Math.sin(th));
      const back = Math.max(0, -Math.sin(th));
      const side = Math.abs(Math.cos(th));
      // Biceps brachii anterior belly
      z += front * gauss(v - 0.44, 0.24) * 0.0068;
      // Triceps horseshoe fullness on back
      z -= back * gauss(v - 0.36, 0.26) * 0.0065;
      // Slight lateral flattening & distal humeral epicondyle flare
      const flare = gauss(v - 0.90, 0.10) * side;
      x += Math.sign(x) * flare * 0.004;
      return [x, y, z];
    },
    aoFunc: (p, n, th, v) => {
      const topAO = smoothstep(0.14, 0.0, v) * 0.26;
      const botAO = smoothstep(0.84, 1.0, v) * 0.24;
      const inner = Math.max(0, -sgn * Math.cos(th)) * 0.10;
      return 1.0 - topAO - botAO - inner;
    },
    topRim: { bevel: 0.0028, inset: 0.0055, depth: 0.009, capMat: 2, capAO: 0.22 },
    bottomRim: { bevel: 0.0025, inset: 0.005, depth: 0.008, capMat: 2, capAO: 0.22 },
    seamAO: 0.56,
    matId: 0,
  });
  return mb;
}

function buildElbow() {
  const mb = new MeshBuilder('elbow');
  // Bandai double-hinge cylindrical drum (axis along X)
  addCylinder(mb, [-0.024, 0, 0], [0.024, 0, 0], 0.024, 0.024, 24, 1, 0.55);
  addCylinder(mb, [-0.025, -0.018, 0.002], [0.025, -0.018, 0.002], 0.020, 0.020, 22, 1, 0.50);
  // Sculpted olecranon elbow cap shield on back
  addCleanSphere(mb, [0, -0.007, -0.014], 0.024, 20, 14, 0, 0.90, [0.92, 1.15, 0.72]);
  return mb;
}

function buildForearm(sgn) {
  const mb = new MeshBuilder(`forearm_${sgn > 0 ? 'L' : 'R'}`);
  loftShell(mb, {
    rings: 32,
    segs: 36,
    center: (v) => [0, -v * 0.214, 0.004 * Math.sin(v * PI * 0.6)],
    frame: () => ({ right: [1, 0, 0], fwd: [0, 0, 1], up: [0, 1, 0] }),
    radius: (th, v) => {
      const rx = evalCurve([
        [0.0, 0.0285],
        [0.16, 0.0355],
        [0.34, 0.0345],
        [0.62, 0.0275],
        [0.86, 0.0225],
        [1.0, 0.0215],
      ], v);
      const rz = evalCurve([
        [0.0, 0.027],
        [0.18, 0.037],
        [0.38, 0.035],
        [0.68, 0.026],
        [0.90, 0.0195],
        [1.0, 0.0180],
      ], v);
      return [rx, rz];
    },
    sculpt: (p, th, v) => {
      let [x, y, z] = p;
      const outer = Math.max(0, sgn * Math.cos(th));
      const front = Math.max(0, Math.sin(th));
      // Brachioradialis ridge on outer-anterior upper forearm
      const brachio = gauss(v - 0.20, 0.16) * (outer * 0.7 + front * 0.5);
      x += sgn * brachio * 0.0048;
      z += brachio * 0.0042;
      // Flexor belly on inner-back forearm
      const flex = gauss(v - 0.26, 0.17) * Math.max(0, -sgn * Math.cos(th));
      x -= sgn * flex * 0.0042;
      return [x, y, z];
    },
    aoFunc: (p, n, th, v) => {
      const topAO = smoothstep(0.12, 0.0, v) * 0.26;
      const wristAO = smoothstep(0.88, 1.0, v) * 0.20;
      return 1.0 - topAO - wristAO;
    },
    topRim: { bevel: 0.0026, inset: 0.005, depth: 0.008, capMat: 2, capAO: 0.22 },
    bottomRim: { bevel: 0.0024, inset: 0.005, depth: 0.009, capMat: 2, capAO: 0.20 },
    seamAO: 0.58,
    matId: 0,
  });
  return mb;
}

function buildWrist() {
  const mb = new MeshBuilder('wrist');
  addCleanSphere(mb, [0, -0.012, 0], 0.0155, 20, 12, 1, 0.54, [1.05, 0.92, 0.95]);
  addCylinder(mb, [0, 0.004, 0], [0, -0.028, 0], 0.0085, 0.0085, 14, 1, 0.42);
  return mb;
}

// Sculpted palm + 5 multi-phalanx fingers (open relaxed, weapon-gripping, OR clenched fist)
function buildHand(sgn, style = 'open') {
  const mb = new MeshBuilder(`hand_${sgn > 0 ? 'L' : 'R'}_${style}`);
  const isGrip = style === 'grip';
  const isFist = style === 'fist';
  const HS = 1.14; // +14% larger hands matching all 3 Bandai photos

  // Palm slab (high-res loft tapering cleanly from wrist base to knuckle ridge)
  loftShell(mb, {
    rings: 18,
    segs: 28,
    center: (v) => [0, -v * 0.068 * HS, (isGrip || isFist ? -0.003 * v : 0.002 * Math.sin(v * PI)) * HS],
    frame: () => ({ right: [1, 0, 0], fwd: [0, 0, 1], up: [0, 1, 0] }),
    radius: (th, v) => {
      const rx = evalCurve([
        [0.0, 0.016],
        [0.25, 0.018],
        [0.65, 0.0165],
        [1.0, 0.014],
      ], v) * HS;
      const rz = evalCurve([
        [0.0, 0.021],
        [0.32, 0.032],
        [0.72, 0.036],
        [1.0, 0.033],
      ], v) * HS;
      const [sx, sz] = superEllipse(th, rx, rz, 2.45);
      return [
        Math.abs(Math.cos(th)) > 1e-5 ? sx / Math.cos(th) : rx,
        Math.abs(Math.sin(th)) > 1e-5 ? sz / Math.sin(th) : rz,
      ];
    },
    sculpt: (p, th, v) => {
      let [x, y, z] = p;
      const palmSide = Math.max(0, -sgn * Math.cos(th));
      const dorsal = Math.max(0, sgn * Math.cos(th));
      const thenar = gauss2(z - 0.018 * HS, 0.014 * HS, v - 0.34, 0.24) * palmSide;
      x -= sgn * thenar * 0.0068 * HS;
      const hypo = gauss2(z + 0.018 * HS, 0.012 * HS, v - 0.42, 0.26) * palmSide;
      x -= sgn * hypo * 0.0040 * HS;
      const knuck = gauss(v - 0.90, 0.11) * dorsal;
      x += sgn * knuck * 0.0032 * HS;
      return [x, y, z];
    },
    aoFunc: (p, n, th, v) => {
      const palmCup = Math.max(0, -sgn * Math.cos(th)) * gauss(v - 0.55, 0.25) * 0.16;
      const wristAO = smoothstep(0.18, 0.0, v) * 0.22;
      return 1.0 - palmCup - wristAO;
    },
    topRim: { bevel: 0.002, inset: 0.004, depth: 0.006, capMat: 2, capAO: 0.25 },
    bottomPole: true,
    matId: 0,
  });

  const addFingerChain = (base, dir0, segLens, segRads, curls, sgnCurl, splayZ = 0) => {
    let curPos = v3.scale(base, HS);
    const rotBase = quat.fromAxisAngle([1, 0, 0], splayZ);
    let curDir = v3.norm(dir0);
    const curlAxis = v3.norm([0, 0, -sgnCurl]);
    let totalCurl = 0;
    for (let i = 0; i < segLens.length; i++) {
      totalCurl += curls[i];
      const qStep = quat.fromAxisAngle(curlAxis, totalCurl);
      const qComb = quat.multiply(rotBase, qStep);
      const m = m4.fromQuatPosScale(qComb, [0, 0, 0], [1, 1, 1]);
      const d = v3.norm(v3.transformDir(m, curDir));
      const nextPos = v3.addScaled(curPos, d, segLens[i] * HS);
      const r0 = segRads[i] * HS;
      const r1 = segRads[i + 1] * HS;
      addCapsule(mb, curPos, nextPos, r0, r1, 14, 4, 0, lerp(0.95, 0.86, i * 0.25), [0.92, 1.05]);
      addCleanSphere(mb, curPos, r0 * 1.04, 12, 8, 0, 0.84);
      curPos = nextPos;
    }
  };

  if (isFist) {
    // Tightly clenched fist matching Official Solid Black Body-kun photo
    const fSpecs = [
      { z: 0.024, lens: [0.030, 0.023, 0.017], rads: [0.0090, 0.0084, 0.0076, 0.0064], curls: [1.55, 1.62, 1.25] },
      { z: 0.007, lens: [0.032, 0.025, 0.018], rads: [0.0094, 0.0088, 0.0078, 0.0066], curls: [1.58, 1.64, 1.28] },
      { z: -0.010, lens: [0.031, 0.023, 0.017], rads: [0.0090, 0.0084, 0.0075, 0.0063], curls: [1.60, 1.64, 1.28] },
      { z: -0.026, lens: [0.026, 0.019, 0.014], rads: [0.0080, 0.0074, 0.0066, 0.0056], curls: [1.64, 1.64, 1.25] },
    ];
    for (const f of fSpecs) {
      addFingerChain([sgn * 0.002, -0.064, f.z], [0, -1, 0], f.lens, f.rads, f.curls, -sgn, 0);
    }
    addFingerChain(
      [-sgn * 0.013, -0.028, 0.029],
      [-sgn * 0.38, -0.78, 0.50],
      [0.028, 0.021],
      [0.0108, 0.0090, 0.0074],
      [0.85, 1.15],
      -sgn,
      -0.55
    );
  } else if (isGrip) {
    const fSpecs = [
      { z: 0.024, lens: [0.032, 0.024, 0.018], rads: [0.0088, 0.0082, 0.0074, 0.0062], curls: [1.32, 1.38, 1.10] },
      { z: 0.007, lens: [0.035, 0.026, 0.019], rads: [0.0092, 0.0086, 0.0077, 0.0064], curls: [1.36, 1.42, 1.12] },
      { z: -0.010, lens: [0.033, 0.024, 0.018], rads: [0.0088, 0.0082, 0.0073, 0.0061], curls: [1.38, 1.40, 1.12] },
      { z: -0.026, lens: [0.027, 0.020, 0.015], rads: [0.0078, 0.0072, 0.0064, 0.0054], curls: [1.42, 1.42, 1.10] },
    ];
    for (const f of fSpecs) {
      addFingerChain([sgn * 0.002, -0.064, f.z], [0, -1, 0], f.lens, f.rads, f.curls, -sgn, 0);
    }
    addFingerChain(
      [-sgn * 0.013, -0.028, 0.029],
      [-sgn * 0.35, -0.78, 0.52],
      [0.028, 0.022],
      [0.0105, 0.0088, 0.0072],
      [0.65, 0.95],
      -sgn,
      -0.45
    );
  } else {
    // Relaxed open Body-kun hand (matching right hand in reference photos)
    const fSpecs = [
      { z: 0.025, splay: 0.14, lens: [0.034, 0.025, 0.019], rads: [0.0083, 0.0076, 0.0068, 0.0052], curls: [0.22, 0.24, 0.20] },
      { z: 0.008, splay: 0.03, lens: [0.038, 0.027, 0.020], rads: [0.0086, 0.0078, 0.0069, 0.0054], curls: [0.26, 0.28, 0.22] },
      { z: -0.009, splay: -0.07, lens: [0.035, 0.025, 0.019], rads: [0.0082, 0.0075, 0.0066, 0.0051], curls: [0.32, 0.34, 0.24] },
      { z: -0.025, splay: -0.20, lens: [0.028, 0.020, 0.016], rads: [0.0074, 0.0067, 0.0058, 0.0046], curls: [0.38, 0.38, 0.26] },
    ];
    for (const f of fSpecs) {
      addFingerChain([sgn * 0.002, -0.065, f.z], [0, -1, 0], f.lens, f.rads, f.curls, -sgn, f.splay);
    }
    addFingerChain(
      [-sgn * 0.010, -0.026, 0.028],
      [-sgn * 0.28, -0.76, 0.58],
      [0.030, 0.024],
      [0.0098, 0.0082, 0.0062],
      [0.24, 0.22],
      -sgn,
      0.06
    );
  }

  return mb;
}

// ---------------------------------------------------------------------------
// 7. HIPS, THIGHS, KNEES, SHINS, ANKLES, FEET & TOES
// ---------------------------------------------------------------------------
function buildHipCap(sgn) {
  const mb = new MeshBuilder(`hip_${sgn > 0 ? 'L' : 'R'}`);
  // Fuller inward hemispherical hip ball filling rounded pelvis arch snugly (ZERO dark inner groin gap!)
  addCleanSphere(mb, [-sgn * 0.012, 0.004, 0.002], 0.062, 22, 14, 0, 0.78, [1.0, 1.02, 1.05]);
  addCylinder(mb, [sgn * 0.005, -0.066, 0.002], [sgn * 0.005, -0.094, 0.002], 0.048, 0.048, 22, 1, 0.45);
  loftShell(mb, {
    rings: 24,
    segs: 40,
    center: (v) => [sgn * lerp(-0.008, 0.005, v), 0.036 - v * 0.118, 0.002],
    frame: () => ({ right: [1, 0, 0], fwd: [0, 0, 1], up: [0, 1, 0] }),
    // Iconic Bandai oblique thigh-swivel cut sloping down-and-inward
    bottomCut: (th) => 0.020 * (sgn * Math.cos(th)),
    radius: (th, v) => {
      const rx = evalCurve([
        [0.0, 0.028],
        [0.18, 0.061],
        [0.44, 0.072],
        [0.75, 0.073],
        [1.0, 0.070],
      ], v);
      const rz = evalCurve([
        [0.0, 0.030],
        [0.18, 0.066],
        [0.48, 0.079],
        [0.80, 0.079],
        [1.0, 0.075],
      ], v);
      return [rx, rz];
    },
    sculpt: (p, th, v) => {
      let [x, y, z] = p;
      const outer = Math.max(0, sgn * Math.cos(th));
      // Subtle recessed outer rectangular hip-mechanism pocket visible on reference figure
      const pocket = gauss2(v - 0.50, 0.18, Math.sin(th), 0.30) * smoothstep(0.65, 0.92, outer);
      x -= sgn * pocket * 0.009;
      return [x, y, z];
    },
    aoFunc: (p, n, th, v) => {
      const outer = Math.max(0, sgn * Math.cos(th));
      const inner = Math.max(0, -sgn * Math.cos(th));
      const pocketAO = gauss2(v - 0.50, 0.17, Math.sin(th), 0.28) * smoothstep(0.65, 0.92, outer) * 0.55;
      const cutAO = smoothstep(0.84, 1.0, v) * 0.22;
      const crotchAO = inner * smoothstep(0.45, 0.05, v) * 0.28;
      return 1.0 - pocketAO - cutAO - crotchAO;
    },
    topRim: { bevel: 0.002, inset: 0.006, depth: 0.006, capMat: 2, capAO: 0.22 },
    bottomRim: { bevel: 0.003, inset: 0.0065, depth: 0.010, capMat: 2, capAO: 0.20 },
    seamAO: 0.56,
    matId: 0,
  });
  return mb;
}

function buildThigh(sgn) {
  const mb = new MeshBuilder(`thigh_${sgn > 0 ? 'L' : 'R'}`);
  // Internal swivel core cylinder guarantees zero gap on thigh rotation
  addCylinder(mb, [0, 0.016, 0.002], [0, -0.022, 0.002], 0.048, 0.048, 22, 1, 0.45);
  loftShell(mb, {
    rings: 42,
    segs: 44,
    center: (v) => [sgn * lerp(0.0, -0.004, v), -v * 0.284, lerp(0.002, -0.006, v)],
    frame: () => ({ right: [1, 0, 0], fwd: [0, 0, 1], up: [0, 1, 0] }),
    topCut: (th) => 0.020 * (sgn * Math.cos(th)),
    bottomCut: (th) => 0.012 * Math.sin(th), // slight arch above patella shield
    radius: (th, v) => {
      const rx = evalCurve([
        [0.0, 0.070],
        [0.24, 0.074],
        [0.54, 0.068],
        [0.80, 0.055],
        [1.0, 0.045],
      ], v);
      const rz = evalCurve([
        [0.0, 0.075],
        [0.28, 0.079],
        [0.58, 0.072],
        [0.84, 0.056],
        [1.0, 0.045],
      ], v);
      return [rx, rz];
    },
    sculpt: (p, th, v) => {
      let [x, y, z] = p;
      const front = Math.max(0, Math.sin(th));
      const back = Math.max(0, -Math.sin(th));
      const outer = Math.max(0, sgn * Math.cos(th));
      const inner = Math.max(0, -sgn * Math.cos(th));

      // +10% crisper sweeping quads & hamstrings matching Solid Black reference
      const rectus = front * gauss(Math.cos(th), 0.36) * gauss(v - 0.44, 0.28);
      z += rectus * 0.0115;
      const lat = gauss(v - 0.40, 0.27) * outer * (0.45 + 0.55 * front);
      x += sgn * lat * 0.0115;
      z += lat * 0.0062 * front;
      const vmo = gauss2(v - 0.74, 0.14, inner - 0.78, 0.34) * (0.4 + 0.6 * front);
      x -= sgn * vmo * 0.0095;
      z += vmo * 0.0072 * front;
      const sart = gauss(v - (0.64 + 0.14 * inner), 0.055) * front * inner * 0.75;
      z -= sart * 0.0044;

      const ham = back * gauss(v - 0.42, 0.26);
      z -= ham * 0.0105;
      const hamGroove = back * gauss(Math.cos(th), 0.16) * smoothstep(0.15, 0.78, v);
      z += hamGroove * 0.0045;
      const pop = back * smoothstep(0.76, 1.0, v);
      z += pop * 0.007;

      return [x, y, z];
    },
    aoFunc: (p, n, th, v) => {
      const inner = Math.max(0, -sgn * Math.cos(th));
      const back = Math.max(0, -Math.sin(th));
      const topAO = smoothstep(0.12, 0.0, v) * 0.24;
      const botAO = smoothstep(0.86, 1.0, v) * 0.24;
      const innerAO = inner * 0.08;
      const popAO = back * smoothstep(0.80, 1.0, v) * 0.14;
      return 1.0 - topAO - botAO - innerAO - popAO;
    },
    topRim: { bevel: 0.003, inset: 0.0065, depth: 0.010, capMat: 2, capAO: 0.20 },
    bottomRim: { bevel: 0.0028, inset: 0.006, depth: 0.010, capMat: 2, capAO: 0.20 },
    seamAO: 0.56,
    matId: 0,
  });
  return mb;
}

function buildKnee() {
  const mb = new MeshBuilder('knee');
  // Twin-hinge internal Bandai knee drum
  addCylinder(mb, [-0.036, 0.004, -0.002], [0.036, 0.004, -0.002], 0.030, 0.030, 24, 1, 0.48);
  addCylinder(mb, [-0.035, -0.024, -0.002], [0.035, -0.024, -0.002], 0.028, 0.028, 24, 1, 0.48);
  // Sleek vertically-elongated flush almond patella shield nested cleanly between thigh & shin
  loftShell(mb, {
    rings: 18,
    segs: 24,
    center: (v) => [0, -0.041 + v * 0.062, 0.019 + 0.006 * Math.sin(v * PI)],
    frame: () => ({ right: [1, 0, 0], fwd: [0, 0, 1], up: [0, 1, 0] }),
    radius: (th, v) => {
      const s = Math.sin(v * PI);
      const rx = 0.028 * Math.pow(s, 0.60) + 0.0025;
      const rz = 0.014 * Math.pow(s, 0.55) + 0.002;
      return [rx, rz];
    },
    aoFunc: (p, n, th, v) => 0.98 - (smoothstep(0.18, 0.0, v) + smoothstep(0.82, 1.0, v)) * 0.22,
    bottomPole: true,
    topPole: true,
    matId: 0,
  });
  return mb;
}

function buildShin(sgn) {
  const mb = new MeshBuilder(`shin_${sgn > 0 ? 'L' : 'R'}`);
  loftShell(mb, {
    rings: 42,
    segs: 44,
    center: (v) => [0, -v * 0.302, lerp(0.002, -0.011, v) - 0.008 * Math.sin(v * PI)],
    frame: () => ({ right: [1, 0, 0], fwd: [0, 0, 1], up: [0, 1, 0] }),
    topCut: (th) => -0.010 * Math.sin(th), // dips slightly under patella shield
    radius: (th, v) => {
      const rx = evalCurve([
        [0.0, 0.045],
        [0.14, 0.053],
        [0.30, 0.061], // strong athletic asymmetric calf curve tapering to slim ankle cuff
        [0.50, 0.050],
        [0.72, 0.034],
        [0.88, 0.028],
        [1.0, 0.0285],
      ], v);
      const rz = evalCurve([
        [0.0, 0.045],
        [0.16, 0.054],
        [0.32, 0.064],
        [0.52, 0.053],
        [0.74, 0.036],
        [0.90, 0.031],
        [1.0, 0.031],
      ], v);
      return [rx, rz];
    },
    sculpt: (p, th, v) => {
      let [x, y, z] = p;
      const front = Math.max(0, Math.sin(th));
      const back = Math.max(0, -Math.sin(th));
      const outer = Math.max(0, sgn * Math.cos(th));
      const inner = Math.max(0, -sgn * Math.cos(th));

      // Crisp front tibial crest (shin bone) slightly offset inward
      const shinCrest = gauss(Math.cos(th) + sgn * 0.08, 0.24) * front * smoothstep(0.06, 0.24, v) * smoothstep(0.95, 0.72, v);
      z += shinCrest * 0.0065;

      // Asymmetric gastrocnemius calf heads: higher outer head, slightly lower fuller inner head
      const calfOuter = gauss(v - 0.27, 0.14) * back * (0.45 + 0.55 * outer);
      const calfInner = gauss(v - 0.34, 0.15) * back * (0.45 + 0.55 * inner);
      x += sgn * calfOuter * 0.0085;
      x -= sgn * calfInner * 0.0095;
      z -= (calfOuter * 0.009 + calfInner * 0.010);

      // Subtle central gastrocnemius split + slender Achilles tendon taper
      const calfSplit = gauss(Math.cos(th), 0.14) * gauss(v - 0.32, 0.14) * back;
      z += calfSplit * 0.0038;
      const achilles = gauss(Math.cos(th), 0.22) * smoothstep(0.56, 0.88, v) * back;
      z -= achilles * 0.0042;
      const achHollow = (outer + inner) * smoothstep(0.65, 0.90, v) * back;
      x -= Math.sign(x) * achHollow * 0.004;

      // Subtle ankle bone bumps (higher lateral malleolus, slightly higher medial malleolus)
      const latMall = gauss(v - 0.95, 0.05) * outer;
      const medMall = gauss(v - 0.92, 0.05) * inner;
      x += sgn * latMall * 0.0042;
      x -= sgn * medMall * 0.0045;

      return [x, y, z];
    },
    aoFunc: (p, n, th, v) => {
      const topAO = smoothstep(0.12, 0.0, v) * 0.24;
      const botAO = smoothstep(0.86, 1.0, v) * 0.24;
      const calfShadow = Math.max(0, -Math.sin(th)) * gauss(v - 0.52, 0.18) * 0.10;
      return 1.0 - topAO - botAO - calfShadow;
    },
    topRim: { bevel: 0.0028, inset: 0.006, depth: 0.010, capMat: 2, capAO: 0.20 },
    bottomRim: { bevel: 0.0028, inset: 0.006, depth: 0.010, capMat: 2, capAO: 0.20 },
    seamAO: 0.56,
    matId: 0,
  });
  return mb;
}

function buildAnkle() {
  const mb = new MeshBuilder('ankle');
  // Compact Bandai ball-hinge ankle mechanism
  addCleanSphere(mb, [0, -0.006, 0], 0.020, 20, 12, 1, 0.52, [1.05, 0.95, 1.0]);
  addCylinder(mb, [-0.023, -0.006, 0], [0.023, -0.006, 0], 0.011, 0.011, 16, 1, 0.44);
  addCylinder(mb, [0, 0.014, 0], [0, -0.020, 0], 0.011, 0.011, 14, 1, 0.44);
  return mb;
}

// Sculptural chunky minimalist Bandai sneaker/loafer foot block (taller instep + collar wrapping ankle)
function buildFoot(sgn) {
  const mb = new MeshBuilder(`foot_${sgn > 0 ? 'L' : 'R'}`);
  const soleY = -0.064;
  loftShell(mb, {
    rings: 26,
    segs: 36,
    center: (v) => {
      const z = lerp(-0.052, 0.104, v);
      const hTop = evalCurve([
        [0.0, 0.016],
        [0.14, 0.066],
        [0.34, 0.074], // +35% taller smooth instep wrapping compact ankle hinge
        [0.54, 0.062],
        [0.78, 0.040],
        [1.0, 0.032],
      ], v);
      const xShift = evalCurve([
        [0.0, 0.0],
        [0.35, 0.0],
        [0.72, -sgn * 0.003],
        [1.0, -sgn * 0.005],
      ], v);
      return [xShift, soleY + hTop * 0.50, z];
    },
    frame: () => ({ right: [1, 0, 0], fwd: [0, -1, 0], up: [0, 0, 1] }),
    radius: (th, v) => {
      const rx = evalCurve([
        [0.0, 0.013],
        [0.14, 0.033],
        [0.38, 0.0365],
        [0.68, 0.040],
        [0.92, 0.042],
        [1.0, 0.041],
      ], v);
      const ry = evalCurve([
        [0.0, 0.014],
        [0.14, 0.037],
        [0.36, 0.042],
        [0.56, 0.036],
        [0.80, 0.024],
        [1.0, 0.0195],
      ], v);
      const [sx, sy] = superEllipse(th, rx, ry, 2.85);
      return [
        Math.abs(Math.cos(th)) > 1e-5 ? sx / Math.cos(th) : rx,
        Math.abs(Math.sin(th)) > 1e-5 ? sy / Math.sin(th) : ry,
      ];
    },
    sculpt: (p, th, v) => {
      let [x, y, z] = p;
      const isBot = Math.sin(th) > 0.15;
      if (isBot) {
        y = lerp(y, soleY, smoothstep(0.15, 0.65, Math.sin(th)));
      }
      // Crisp continuous midsole welt line around bottom 20%
      const welt = gauss(y - (soleY + 0.013), 0.0026);
      x += Math.sign(x) * welt * 0.0030;
      const collar = gauss2(z, 0.030, v - 0.30, 0.14) * smoothstep(-0.2, -0.85, Math.sin(th));
      y -= collar * 0.008;
      return [x, y, z];
    },
    aoFunc: (p, n, th, v) => {
      const collar = gauss2(p[2], 0.032, v - 0.30, 0.15) * smoothstep(-0.2, -0.85, Math.sin(th)) * 0.32;
      const weltAO = gauss(p[1] - (soleY + 0.016), 0.0028) * 0.24;
      const toeSeam = smoothstep(0.88, 1.0, v) * 0.24;
      return 1.0 - collar - weltAO - toeSeam;
    },
    bottomPole: true,
    topRim: { bevel: 0.0022, inset: 0.004, depth: 0.006, capMat: 2, capAO: 0.25 },
    seamAO: 0.56,
    matId: 0,
  });

  addCleanSphere(mb, [0, 0.004, 0.0], 0.025, 20, 10, 2, 0.22, [1.0, 0.45, 1.1]);
  // Outer ankle & toe circular pivot pin recesses matching Solid Black Body-kun photo
  addCylinder(mb, [sgn * 0.036, soleY + 0.024, 0.016], [sgn * 0.041, soleY + 0.024, 0.016], 0.0064, 0.0064, 16, 2, 0.22);
  addCylinder(mb, [sgn * 0.038, soleY + 0.024, 0.016], [sgn * 0.0418, soleY + 0.024, 0.016], 0.0038, 0.0038, 14, 1, 0.58);
  addCylinder(mb, [-sgn * 0.034, soleY + 0.024, 0.016], [-sgn * 0.0385, soleY + 0.024, 0.016], 0.0054, 0.0054, 14, 2, 0.26);
  addCylinder(mb, [sgn * 0.038, soleY + 0.015, 0.094], [sgn * 0.043, soleY + 0.015, 0.094], 0.0044, 0.0044, 14, 2, 0.24);
  return mb;
}

function buildToe(sgn) {
  const mb = new MeshBuilder(`toe_${sgn > 0 ? 'L' : 'R'}`);
  const soleY = -0.026;
  loftShell(mb, {
    rings: 16,
    segs: 32,
    center: (v) => [-sgn * lerp(0.005, 0.009, v), soleY + lerp(0.0195, 0.010, v), v * 0.064],
    frame: () => ({ right: [1, 0, 0], fwd: [0, -1, 0], up: [0, 0, 1] }),
    radius: (th, v) => {
      const rx = evalCurve([
        [0.0, 0.0405],
        [0.35, 0.0405],
        [0.72, 0.034],
        [0.92, 0.021],
        [1.0, 0.004],
      ], v);
      const ry = evalCurve([
        [0.0, 0.0195],
        [0.35, 0.018],
        [0.75, 0.014],
        [0.94, 0.009],
        [1.0, 0.002],
      ], v);
      const [sx, sy] = superEllipse(th, rx, ry, 2.85);
      return [
        Math.abs(Math.cos(th)) > 1e-5 ? sx / Math.cos(th) : rx,
        Math.abs(Math.sin(th)) > 1e-5 ? sy / Math.sin(th) : ry,
      ];
    },
    sculpt: (p, th, v) => {
      let [x, y, z] = p;
      const isBot = Math.sin(th) > 0.15;
      if (isBot) {
        y = lerp(y, soleY + 0.002 * smoothstep(0.65, 1.0, v), smoothstep(0.15, 0.65, Math.sin(th)));
      }
      const welt = gauss(y - (soleY + 0.013), 0.0026);
      x += Math.sign(x) * welt * 0.0025;
      return [x, y, z];
    },
    aoFunc: (p, n, th, v) => 1.0 - smoothstep(0.16, 0.0, v) * 0.24 - gauss(p[1] - (soleY + 0.015), 0.0028) * 0.20,
    bottomRim: { bevel: 0.0022, inset: 0.004, depth: 0.005, capMat: 2, capAO: 0.26 },
    topPole: true,
    seamAO: 0.58,
    matId: 0,
  });
  return mb;
}

// ---------------------------------------------------------------------------
// 8. KATANA (local origin = center of hand grip; blade extends along +Y)
// ---------------------------------------------------------------------------
function buildKatana() {
  const mb = new MeshBuilder('katana');
  // Sori curve bends subtly toward -Z (spine direction)
  const bladeCurveZ = (t) => -0.052 * t * t;

  // Tsuka (hilt) from y=-0.20 to y=+0.085 (hand grips around y=0)
  loftShell(mb, {
    rings: 38,
    segs: 24,
    center: (v) => [0, -0.20 + v * 0.285, 0.005 * (1 - v) * (1 - v)],
    frame: () => ({ right: [1, 0, 0], fwd: [0, 0, 1], up: [0, 1, 0] }),
    radius: (th, v) => [0.0115 * lerp(0.95, 1.05, v), 0.0175 * lerp(0.95, 1.05, v)],
    sculpt: (p, th, v) => {
      let [x, y, z] = p;
      // High-contrast 3D diamond tsuka-ito cord wrap ridges (13 diamonds along hilt)
      const wrap = Math.abs(Math.sin(v * PI * 13 + Math.abs(Math.cos(th)) * 2.2))
                 * Math.abs(Math.sin(v * PI * 13 - Math.abs(Math.cos(th)) * 2.2));
      const bump = smoothstep(0.05, 0.95, v) * (wrap * 0.0046 - 0.0014);
      x += Math.cos(th) * bump;
      z += Math.sin(th) * bump;
      return [x, y, z];
    },
    aoFunc: (p, n, th, v) => {
      const wrap = Math.abs(Math.sin(v * PI * 13 + Math.abs(Math.cos(th)) * 2.2))
                 * Math.abs(Math.sin(v * PI * 13 - Math.abs(Math.cos(th)) * 2.2));
      return 0.35 + wrap * 0.65;
    },
    bottomRim: { bevel: 0.002, inset: 0.002, depth: 0.004, capMat: 4, capAO: 0.45, flatCap: true },
    topRim: { bevel: 0.002, inset: 0.002, depth: 0.004, capMat: 4, capAO: 0.45, flatCap: true },
    matId: 4,
  });

  // Kashira (pommel cap) & fuchi collar
  addCylinder(mb, [0, -0.205, 0.005], [0, -0.188, 0.005], 0.013, 0.013, 20, 4, 0.72, true, 1.0, 1.48);
  addCylinder(mb, [0, 0.072, 0], [0, 0.088, 0], 0.0135, 0.0135, 20, 4, 0.75, true, 1.0, 1.48);

  // Tsuba (handguard disk) with raised rim
  addCylinder(mb, [0, 0.088, 0], [0, 0.098, 0], 0.044, 0.044, 32, 4, 0.78, true, 0.88, 1.06);
  addTorus(mb, [0, 0.093, 0], [0, 1, 0], 0.042, 0.004, 32, 10, 4, 0.72, [0.88, 1.06]);

  // Habaki (rectangular blade collar)
  addCylinder(mb, [0, 0.098, 0], [0, 0.130, 0], 0.010, 0.0095, 16, 3, 0.88, true, 0.82, 1.85);

  // Nagasa (curved single-edged katana blade from y=0.128 to y=1.088 — sleek uniform width + short crisp kissaki!)
  const bSegs = 20;
  const bRings = 48;
  loftShell(mb, {
    rings: bRings,
    segs: bSegs,
    center: (v) => [0, 0.128 + v * 0.96, bladeCurveZ(v)],
    frame: (v) => {
      const dzdt = -0.104 * v;
      const up = v3.norm([0, 0.96, dzdt]);
      const right = [1, 0, 0];
      const fwd = v3.norm(v3.cross(right, up));
      return { right, fwd, up };
    },
    radius: (th, v) => {
      const tipTaper = 1 - smoothstep(0.93, 1.0, v) * 0.85;
      const width = lerp(0.0155, 0.0135, v) * tipTaper;
      const thick = lerp(0.0046, 0.0032, v) * (1 - smoothstep(0.94, 1.0, v) * 0.72);
      return [thick, width];
    },
    sculpt: (p, th, v, f, c) => {
      const halfW = lerp(0.0155, 0.0135, v);
      const halfT = lerp(0.0046, 0.0032, v) * (1 - smoothstep(0.94, 1.0, v) * 0.75);
      const s = Math.sin(th); // +1 edge, -1 continuous mune spine
      const cA = Math.cos(th);
      let thickScale = s > 0 ? lerp(1.0, 0.06, Math.pow(s, 0.85)) : lerp(1.0, 0.72, Math.pow(-s, 1.6));
      // Traditional curved kissaki: spine stays continuous along -halfW while cutting edge sweeps up to meet spine!
      const tipCurve = smoothstep(0.93, 1.0, v);
      const zShift = lerp(s * halfW, -halfW, tipCurve * tipCurve * (s * 0.5 + 0.5));
      const outX = Math.sign(cA) * Math.pow(Math.abs(cA), 0.7) * halfT * thickScale;
      return [
        c[0] + f.right[0] * outX + f.fwd[0] * zShift,
        c[1] + f.right[1] * outX + f.fwd[1] * zShift,
        c[2] + f.right[2] * outX + f.fwd[2] * zShift,
      ];
    },
    aoFunc: (p, n, th, v) => 0.94 + Math.max(0, Math.sin(th)) * 0.06,
    topPole: true,
    bottomRim: { bevel: 0.001, inset: 0.001, depth: 0.002, capMat: 3, capAO: 0.5, flatCap: true },
    matId: 3,
  });

  return mb;
}

// ---------------------------------------------------------------------------
// 9. POSES (Euler XYZ in degrees for readable authoring)
// ---------------------------------------------------------------------------
const d = (x, y, z) => [x * DEG2RAD, y * DEG2RAD, z * DEG2RAD];

export const POSES = {
  reference: {
    name: 'Reference',
    showKatana: true,
    leftHandStyle: 'grip',
    rightHandStyle: 'open',
    pelvisPos: [0, 0.785, 0],
    rot: {
      // Slight torso lean so figure stands upright with athletic poise
      pelvis: d(1, 10, -2),
      abdomen: d(-1, 5, 2),
      chest: d(1, 5, 2),
      neck_lower: d(4, -4, -2),
      neck_upper: d(3, -3, -2),
      head: d(8, -5, -4),

      // Right arm (-X, viewer's left): hanging cleanly beside body with gentle elbow bend & relaxed open hand
      shoulder_R: d(6, 12, -19),
      upper_arm_R: d(0, -12, 0),
      elbow_R: d(-15, 0, 0),
      forearm_R: d(0, 12, 0),
      wrist_R: d(-8, 6, 10),
      hand_R: d(2, -14, 8),

      // Left arm (+X, viewer's right): solved analytically via 2-bone IK so fist sits UP-OUTWARD
      // beside left shoulder with elbow tucked beside lower left ribs (exact V-silhouette!)
      shoulder_L: d(0, 0, 0),
      upper_arm_L: d(0, 0, 0),
      elbow_L: d(0, 0, 0),
      forearm_L: d(0, 0, 0),
      wrist_L: d(0, 0, 0),
      hand_L: d(0, 0, 0),

      // Open left armpit V-shape clearing ribcage cleanly + graceful convex-up katana curve
      leftArmIK: {
        wristFromChest: [0.35, 0.145, -0.045],
        poleDir: [0.66, -0.74, -0.14],
      },
      katana: null,
      katanaTargetDir: [-0.89, 0.44, -0.14],
      katanaEdgeUpHint: [-0.36, -0.88, 0.25],
      katanaOffset: [-0.030, -0.056, 0.002],

      // Right leg (-X, viewer's left): slightly forward stride matching reference contrapposto
      hip_R: d(-1, -6, -9),
      thigh_R: d(0, 3, 0),
      knee_R: d(4, 0, 0),
      shin_R: d(0, -2, 0),
      ankle_R: d(-3, 0, 9),
      foot_R: d(0, 0, 0),
      toe_R: d(0, 0, 0),

      // Left leg (+X, viewer's right): stepped slightly wider & back, foot turned out ~54° flat
      hip_L: d(1, 38, 19),
      thigh_L: d(0, 12, 0),
      knee_L: d(6, 0, 0),
      shin_L: d(0, 0, 0),
      ankle_L: d(-5, 0, -19),
      foot_L: d(0, 0, 0),
      toe_L: d(0, 0, 0),
    },
  },

  standing: {
    name: 'Standing',
    showKatana: false,
    leftHandStyle: 'fist',
    rightHandStyle: 'fist',
    pelvisPos: [0, 0.785, 0],
    rot: {
      pelvis: d(1, -18, 0),
      abdomen: d(-1, -4, 0),
      chest: d(1, -4, 0),
      neck_lower: d(3, 6, 0),
      neck_upper: d(2, 4, 0),
      head: d(4, 10, -2),

      shoulder_R: d(2, 6, -18),
      upper_arm_R: d(0, -6, 0),
      elbow_R: d(-22, 0, 0),
      forearm_R: d(0, 8, 0),
      wrist_R: d(-4, 0, 6),
      hand_R: d(0, -6, 0),

      shoulder_L: d(4, -6, 19),
      upper_arm_L: d(0, 6, 0),
      elbow_L: d(-24, 0, 0),
      forearm_L: d(0, -8, 0),
      wrist_L: d(-4, 0, -6),
      hand_L: d(0, 6, 0),

      katana: d(0, 0, 0),
      katanaOffset: [-0.030, -0.056, 0.002],

      hip_R: d(-2, -6, -8),
      thigh_R: d(0, 2, 0),
      knee_R: d(4, 0, 0),
      shin_R: d(0, 0, 0),
      ankle_R: d(-2, 0, 8),
      foot_R: d(0, 0, 0),
      toe_R: d(0, 0, 0),

      hip_L: d(-4, 24, 12),
      thigh_L: d(0, 4, 0),
      knee_L: d(8, 0, 0),
      shin_L: d(0, 0, 0),
      ankle_L: d(-4, 0, -12),
      foot_L: d(0, 0, 0),
      toe_L: d(0, 0, 0),
    },
  },

  apose: {
    name: 'A-Pose',
    showKatana: false,
    leftHandStyle: 'open',
    rightHandStyle: 'open',
    pelvisPos: [0, 0.785, 0],
    rot: {
      pelvis: d(0, 0, 0),
      abdomen: d(0, 0, 0),
      chest: d(0, 0, 0),
      neck_lower: d(0, 0, 0),
      neck_upper: d(0, 0, 0),
      head: d(0, 0, 0),

      shoulder_R: d(0, 0, -28),
      upper_arm_R: d(0, 0, 0),
      elbow_R: d(-8, 0, 0),
      forearm_R: d(0, 0, 0),
      wrist_R: d(0, 0, 0),
      hand_R: d(0, 0, 0),

      shoulder_L: d(0, 0, 28),
      upper_arm_L: d(0, 0, 0),
      elbow_L: d(-8, 0, 0),
      forearm_L: d(0, 0, 0),
      wrist_L: d(0, 0, 0),
      hand_L: d(0, 0, 0),

      katana: d(0, 0, 0),
      katanaOffset: [0.032, -0.056, 0.002],

      hip_R: d(0, -6, -6),
      thigh_R: d(0, 0, 0),
      knee_R: d(2, 0, 0),
      shin_R: d(0, 0, 0),
      ankle_R: d(-2, 0, 6),
      foot_R: d(0, 0, 0),
      toe_R: d(0, 0, 0),

      hip_L: d(0, 6, 6),
      thigh_L: d(0, 0, 0),
      knee_L: d(2, 0, 0),
      shin_L: d(0, 0, 0),
      ankle_L: d(-2, 0, -6),
      foot_L: d(0, 0, 0),
      toe_L: d(0, 0, 0),
    },
  },

  action: {
    name: 'Katana Guard',
    showKatana: true,
    leftHandStyle: 'grip',
    rightHandStyle: 'open',
    pelvisPos: [0, 0.76, 0],
    rot: {
      pelvis: d(6, -18, 2),
      abdomen: d(6, 12, -2),
      chest: d(6, 16, -2),
      neck_lower: d(-6, -10, 2),
      neck_upper: d(-4, -6, 0),
      head: d(-4, -8, 2),

      shoulder_R: d(-38, -22, -26),
      upper_arm_R: d(0, 14, 0),
      elbow_R: d(-58, 0, 0),
      forearm_R: d(0, 18, 0),
      wrist_R: d(-14, 0, 10),
      hand_R: d(0, -24, 16),

      shoulder_L: d(-58, 26, 20),
      upper_arm_L: d(0, -10, 0),
      elbow_L: d(-56, 0, 0),
      forearm_L: d(0, -28, 0),
      wrist_L: d(12, 0, 0),
      hand_L: d(12, 0, -10),

      katana: d(18, 12, 34),
      katanaOffset: [-0.032, -0.056, 0.002],

      hip_R: d(-22, -16, -14),
      thigh_R: d(0, 0, 0),
      knee_R: d(26, 0, 0),
      shin_R: d(0, 0, 0),
      ankle_R: d(-10, 0, 12),
      foot_R: d(0, 0, 0),
      toe_R: d(0, 0, 0),

      hip_L: d(16, 26, 20),
      thigh_L: d(0, 0, 0),
      knee_L: d(18, 0, 0),
      shin_L: d(0, 0, 0),
      ankle_L: d(-28, 0, -16),
      foot_L: d(0, 0, 0),
      toe_L: d(0, 0, 0),
    },
  },
};

// ---------------------------------------------------------------------------
// 10. ASSEMBLE HIERARCHICAL FIGURE & GROUND TO Y=0
// ---------------------------------------------------------------------------
let _meshCache = null;

function getSharedMeshes() {
  if (_meshCache) return _meshCache;
  _meshCache = {
    pelvis: buildPelvis(),
    abdomen: buildAbdomen(),
    chest: buildChest(),
    neck_lower: buildNeckLower(),
    neck_upper: buildNeckUpper(),
    head: buildHead(),

    shoulder_R: buildShoulder(-1),
    shoulder_L: buildShoulder(1),
    upper_arm_R: buildUpperArm(-1),
    upper_arm_L: buildUpperArm(1),
    elbow_R: buildElbow(),
    elbow_L: buildElbow(),
    forearm_R: buildForearm(-1),
    forearm_L: buildForearm(1),
    wrist_R: buildWrist(),
    wrist_L: buildWrist(),
    hand_R_open: buildHand(-1, 'open'),
    hand_R_grip: buildHand(-1, 'grip'),
    hand_R_fist: buildHand(-1, 'fist'),
    hand_L_open: buildHand(1, 'open'),
    hand_L_grip: buildHand(1, 'grip'),
    hand_L_fist: buildHand(1, 'fist'),

    hip_R: buildHipCap(-1),
    hip_L: buildHipCap(1),
    thigh_R: buildThigh(-1),
    thigh_L: buildThigh(1),
    knee_R: buildKnee(),
    knee_L: buildKnee(),
    shin_R: buildShin(-1),
    shin_L: buildShin(1),
    ankle_R: buildAnkle(),
    ankle_L: buildAnkle(),
    foot_R: buildFoot(-1),
    foot_L: buildFoot(1),
    toe_R: buildToe(-1),
    toe_L: buildToe(1),
    katana: buildKatana(),
  };
  return _meshCache;
}

export function createBodyKun(poseName = 'reference', options = {}) {
  const pose = POSES[poseName] || POSES.reference;
  const showKatana = options.showKatana ?? pose.showKatana;
  const meshes = getSharedMeshes();
  const r = pose.rot;

  const nodes = [];
  const nodeMap = {};
  const addNode = (name, parent, pos, rot, mesh) => {
    const node = {
      name,
      parent,
      pos: v3.clone(pos),
      rot: v3.clone(rot || [0, 0, 0]),
      mesh,
      localMatrix: m4.identity(),
      worldMatrix: m4.identity(),
      children: [],
    };
    nodes.push(node);
    nodeMap[name] = node;
    if (parent && nodeMap[parent]) nodeMap[parent].children.push(node);
    return node;
  };

  addNode('pelvis', null, pose.pelvisPos, r.pelvis, meshes.pelvis);
  addNode('abdomen', 'pelvis', JOINT_LAYOUT.abdomen, r.abdomen, meshes.abdomen);
  addNode('chest', 'abdomen', JOINT_LAYOUT.chest, r.chest, meshes.chest);
  addNode('neck_lower', 'chest', JOINT_LAYOUT.neck_lower, r.neck_lower, meshes.neck_lower);
  addNode('neck_upper', 'neck_lower', JOINT_LAYOUT.neck_upper, r.neck_upper, meshes.neck_upper);
  addNode('head', 'neck_upper', JOINT_LAYOUT.head, r.head, meshes.head);

  // Arms
  addNode('shoulder_R', 'chest', JOINT_LAYOUT.shoulder_R, r.shoulder_R, meshes.shoulder_R);
  addNode('upper_arm_R', 'shoulder_R', JOINT_LAYOUT.upper_arm_R, r.upper_arm_R, meshes.upper_arm_R);
  addNode('elbow_R', 'upper_arm_R', JOINT_LAYOUT.elbow_R, r.elbow_R, meshes.elbow_R);
  addNode('forearm_R', 'elbow_R', JOINT_LAYOUT.forearm_R, r.forearm_R, meshes.forearm_R);
  addNode('wrist_R', 'forearm_R', JOINT_LAYOUT.wrist_R, r.wrist_R, meshes.wrist_R);
  addNode('hand_R', 'wrist_R', JOINT_LAYOUT.hand_R, r.hand_R, meshes[`hand_R_${pose.rightHandStyle}`]);

  addNode('shoulder_L', 'chest', JOINT_LAYOUT.shoulder_L, r.shoulder_L, meshes.shoulder_L);
  addNode('upper_arm_L', 'shoulder_L', JOINT_LAYOUT.upper_arm_L, r.upper_arm_L, meshes.upper_arm_L);
  addNode('elbow_L', 'upper_arm_L', JOINT_LAYOUT.elbow_L, r.elbow_L, meshes.elbow_L);
  addNode('forearm_L', 'elbow_L', JOINT_LAYOUT.forearm_L, r.forearm_L, meshes.forearm_L);
  addNode('wrist_L', 'forearm_L', JOINT_LAYOUT.wrist_L, r.wrist_L, meshes.wrist_L);
  addNode('hand_L', 'wrist_L', JOINT_LAYOUT.hand_L, r.hand_L, meshes[`hand_L_${pose.leftHandStyle}`]);

  if (showKatana) {
    addNode('katana', 'hand_L', r.katanaOffset || [-0.028, -0.052, 0.002], r.katana || [0, 0, 0], meshes.katana);
  }

  // Legs
  addNode('hip_R', 'pelvis', JOINT_LAYOUT.hip_R, r.hip_R, meshes.hip_R);
  addNode('thigh_R', 'hip_R', JOINT_LAYOUT.thigh_R, r.thigh_R, meshes.thigh_R);
  addNode('knee_R', 'thigh_R', JOINT_LAYOUT.knee_R, r.knee_R, meshes.knee_R);
  addNode('shin_R', 'knee_R', JOINT_LAYOUT.shin_R, r.shin_R, meshes.shin_R);
  addNode('ankle_R', 'shin_R', JOINT_LAYOUT.ankle_R, r.ankle_R, meshes.ankle_R);
  addNode('foot_R', 'ankle_R', JOINT_LAYOUT.foot_R, r.foot_R, meshes.foot_R);
  addNode('toe_R', 'foot_R', JOINT_LAYOUT.toe_R, r.toe_R, meshes.toe_R);

  addNode('hip_L', 'pelvis', JOINT_LAYOUT.hip_L, r.hip_L, meshes.hip_L);
  addNode('thigh_L', 'hip_L', JOINT_LAYOUT.thigh_L, r.thigh_L, meshes.thigh_L);
  addNode('knee_L', 'thigh_L', JOINT_LAYOUT.knee_L, r.knee_L, meshes.knee_L);
  addNode('shin_L', 'knee_L', JOINT_LAYOUT.shin_L, r.shin_L, meshes.shin_L);
  addNode('ankle_L', 'shin_L', JOINT_LAYOUT.ankle_L, r.ankle_L, meshes.ankle_L);
  addNode('foot_L', 'ankle_L', JOINT_LAYOUT.foot_L, r.foot_L, meshes.foot_L);
  addNode('toe_L', 'foot_L', JOINT_LAYOUT.toe_L, r.toe_L, meshes.toe_L);

  const updateWorld = () => {
    for (const n of nodes) {
      n.localMatrix = m4.trs(n.pos, n.rot, [1, 1, 1]);
      if (n.parent) {
        n.worldMatrix = m4.multiply(nodeMap[n.parent].worldMatrix, n.localMatrix);
      } else {
        n.worldMatrix = n.localMatrix;
      }
    }
  };

  updateWorld();

  // Keep both feet perfectly level on the floor (auto-level ankle roll & pitch so soles sit flat on Y=0)
  for (const side of ['R', 'L']) {
    const fNode = nodeMap[`foot_${side}`];
    const aNode = nodeMap[`ankle_${side}`];
    const wm = fNode.worldMatrix;
    const fUp = v3.norm([wm[4], wm[5], wm[6]]);
    // Compute world-space rotation that tilts fUp cleanly to [0, 1, 0], converted into ankle's parent frame
    const pWM = nodeMap[`shin_${side}`].worldMatrix;
    const pUp = v3.norm([pWM[4], pWM[5], pWM[6]]);
    const fFwd = v3.norm([wm[8], 0, wm[10]]);
    const targetBasisRight = v3.norm(v3.cross([0, 1, 0], fFwd));
    const targetBasisFwd = v3.norm(v3.cross(targetBasisRight, [0, 1, 0]));
    // Build desired world rotation matrix for foot
    const pInv3 = m4.normalMatrix3(pWM); // orthogonal inverse = transpose for rigid transforms
    // Actually transpose upper-left 3x3 of parent worldMatrix:
    const Rw = [
      targetBasisRight[0], targetBasisRight[1], targetBasisRight[2],
      0, 1, 0,
      targetBasisFwd[0], targetBasisFwd[1], targetBasisFwd[2],
    ];
    const RpT = [
      pWM[0], pWM[4], pWM[8],
      pWM[1], pWM[5], pWM[9],
      pWM[2], pWM[6], pWM[10],
    ];
    // Rlocal = Rp^T * Rw (column-major multiply of 3x3)
    const mul3 = (A, B) => {
      const o = new Float32Array(9);
      for (let c = 0; c < 3; c++) {
        for (let rw = 0; rw < 3; rw++) {
          o[c * 3 + rw] = A[0 * 3 + rw] * B[c * 3 + 0] + A[1 * 3 + rw] * B[c * 3 + 1] + A[2 * 3 + rw] * B[c * 3 + 2];
        }
      }
      return o;
    };
    const Rloc = mul3(RpT, Rw);
    const sy = clamp(-Rloc[2], -1, 1);
    const ry = Math.asin(sy);
    const rx = Math.abs(sy) < 0.9999 ? Math.atan2(Rloc[5], Rloc[8]) : Math.atan2(-Rloc[7], Rloc[4]);
    const rz = Math.abs(sy) < 0.9999 ? Math.atan2(Rloc[1], Rloc[0]) : 0;
    aNode.rot = [rx, ry, rz];
    fNode.rot = [0, 0, 0];
  }
  updateWorld();

  // Analytical 2-bone IK solver for left arm (exact V-silhouette + katana grip raised beside left shoulder)
  if (r.leftArmIK) {
    const chestWM = nodeMap.chest.worldMatrix;
    const S = v3.transformPoint(nodeMap.shoulder_L.worldMatrix, [0, 0, 0]);
    const chestOrigin = v3.transformPoint(chestWM, [0, 0, 0]);
    const T = v3.add(chestOrigin, r.leftArmIK.wristFromChest);

    // Measure exact bone segment lengths in local space
    const uVec = v3.add(JOINT_LAYOUT.upper_arm_L, JOINT_LAYOUT.elbow_L);
    const fVec = v3.add(JOINT_LAYOUT.forearm_L, JOINT_LAYOUT.wrist_L);
    const L1 = v3.len(uVec);
    const L2 = v3.len(fVec);
    const sToT = v3.sub(T, S);
    const d = clamp(v3.len(sToT), Math.abs(L1 - L2) + 0.01, L1 + L2 - 0.01);
    const dir = v3.norm(sToT);

    // Project pole vector perpendicular to S->T line
    const pole = v3.norm(r.leftArmIK.poleDir);
    let perp = v3.sub(pole, v3.scale(dir, v3.dot(pole, dir)));
    if (v3.lenSq(perp) < 1e-6) perp = [0, -1, 0];
    perp = v3.norm(perp);

    // Law of cosines for elbow position
    const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
    const E = v3.add(v3.addScaled(S, dir, a), v3.scale(perp, h));

    const upperDir = v3.norm(v3.sub(E, S));
    const foreDir = v3.norm(v3.sub(T, E));

    // Helper: convert desired world orthonormal 3x3 basis [right, up, fwd] into EulerXYZ inside parentWM
    const basisToLocalEuler = (parentWM, right, up, fwd) => {
      const Rw = [right[0], right[1], right[2], up[0], up[1], up[2], fwd[0], fwd[1], fwd[2]];
      const RpT = [parentWM[0], parentWM[4], parentWM[8], parentWM[1], parentWM[5], parentWM[9], parentWM[2], parentWM[6], parentWM[10]];
      const o = new Float32Array(9);
      for (let c = 0; c < 3; c++) {
        for (let rw = 0; rw < 3; rw++) {
          o[c * 3 + rw] = RpT[0 * 3 + rw] * Rw[c * 3 + 0] + RpT[1 * 3 + rw] * Rw[c * 3 + 1] + RpT[2 * 3 + rw] * Rw[c * 3 + 2];
        }
      }
      const sy = clamp(-o[2], -1, 1);
      const ry = Math.asin(sy);
      const rx = Math.abs(sy) < 0.9999 ? Math.atan2(o[5], o[8]) : Math.atan2(-o[7], o[4]);
      const rz = Math.abs(sy) < 0.9999 ? Math.atan2(o[1], o[0]) : 0;
      return [rx, ry, rz];
    };

    // Orient shoulder_L so local -Y points S->E, and local +Z faces toward forearm plane
    const upS = v3.scale(upperDir, -1);
    let rightS = v3.cross(foreDir, upS);
    if (v3.lenSq(rightS) < 1e-6) rightS = [1, 0, 0];
    rightS = v3.norm(rightS);
    const fwdS = v3.norm(v3.cross(rightS, upS));
    nodeMap.shoulder_L.rot = basisToLocalEuler(chestWM, rightS, upS, fwdS);
    nodeMap.upper_arm_L.rot = [0, 0, 0];
    updateWorld();

    // Orient elbow_L so local -Y points E->T (cleanly inside upper_arm_L frame)
    const upE = v3.scale(foreDir, -1);
    const rightE = rightS;
    const fwdE = v3.norm(v3.cross(rightE, upE));
    nodeMap.elbow_L.rot = basisToLocalEuler(nodeMap.upper_arm_L.worldMatrix, rightE, upE, fwdE);
    nodeMap.forearm_L.rot = [0, 0, 0];
    updateWorld();

    // Orient hand_L cleanly so fingers curl upward/around katana hilt axis
    if (r.katanaTargetDir) {
      const kDir = v3.norm(r.katanaTargetDir);
      // Local +Y of hand points wrist->knuckles; align hand wrist->knuckles perpendicular to katana blade (up-inward)
      const hUp = v3.norm(v3.cross(kDir, [0, 0, -1]));
      const hRight = v3.norm(v3.cross(hUp, kDir));
      const hFwd = kDir;
      nodeMap.hand_L.rot = basisToLocalEuler(nodeMap.wrist_L.worldMatrix, hRight, hUp, hFwd);
      updateWorld();
    }
  }

  // If katana specifies a world-space direction target, solve its local EulerXYZ inside hand_L cleanly
  if (showKatana && r.katanaTargetDir) {
    const hWM = nodeMap.hand_L.worldMatrix;
    const up = v3.norm(r.katanaTargetDir);
    const fwdHint = v3.norm(r.katanaEdgeUpHint || [0, -1, 0]);
    const right = v3.norm(v3.cross(up, fwdHint));
    const fwd = v3.norm(v3.cross(right, up));
    const Rw = [right[0], right[1], right[2], up[0], up[1], up[2], fwd[0], fwd[1], fwd[2]];
    const RpT = [hWM[0], hWM[4], hWM[8], hWM[1], hWM[5], hWM[9], hWM[2], hWM[6], hWM[10]];
    const o = new Float32Array(9);
    for (let c = 0; c < 3; c++) {
      for (let rw = 0; rw < 3; rw++) {
        o[c * 3 + rw] = RpT[0 * 3 + rw] * Rw[c * 3 + 0] + RpT[1 * 3 + rw] * Rw[c * 3 + 1] + RpT[2 * 3 + rw] * Rw[c * 3 + 2];
      }
    }
    const sy = clamp(-o[2], -1, 1);
    const ry = Math.asin(sy);
    const rx = Math.abs(sy) < 0.9999 ? Math.atan2(o[5], o[8]) : Math.atan2(-o[7], o[4]);
    const rz = Math.abs(sy) < 0.9999 ? Math.atan2(o[1], o[0]) : 0;
    nodeMap.katana.rot = [rx, ry, rz];
    updateWorld();
  }

  // Compute lowest Y across both feet & toes, then shift pelvis cleanly so soles rest at Y=0.000
  let minFootY = Infinity;
  for (const name of ['foot_R', 'toe_R', 'foot_L', 'toe_L']) {
    const n = nodeMap[name];
    const p = n.mesh.positions;
    const wm = n.worldMatrix;
    for (let i = 0; i < p.length; i += 3) {
      const y = wm[1] * p[i] + wm[5] * p[i + 1] + wm[9] * p[i + 2] + wm[13];
      if (y < minFootY) minFootY = y;
    }
  }
  nodeMap.pelvis.pos[1] -= minFootY;
  updateWorld();

  // Compute overall bounding box (body-only and full including katana)
  const bounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  const bodyBounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  let totalVerts = 0;
  let totalTris = 0;
  for (const n of nodes) {
    const p = n.mesh.positions;
    const wm = n.worldMatrix;
    totalVerts += n.mesh.vertexCount;
    totalTris += n.mesh.triCount;
    const isBody = n.name !== 'katana';
    for (let i = 0; i < p.length; i += 3) {
      const wx = wm[0] * p[i] + wm[4] * p[i + 1] + wm[8] * p[i + 2] + wm[12];
      const wy = wm[1] * p[i] + wm[5] * p[i + 1] + wm[9] * p[i + 2] + wm[13];
      const wz = wm[2] * p[i] + wm[6] * p[i + 1] + wm[10] * p[i + 2] + wm[14];
      if (wx < bounds.min[0]) bounds.min[0] = wx;
      if (wy < bounds.min[1]) bounds.min[1] = wy;
      if (wz < bounds.min[2]) bounds.min[2] = wz;
      if (wx > bounds.max[0]) bounds.max[0] = wx;
      if (wy > bounds.max[1]) bounds.max[1] = wy;
      if (wz > bounds.max[2]) bounds.max[2] = wz;
      if (isBody) {
        if (wx < bodyBounds.min[0]) bodyBounds.min[0] = wx;
        if (wy < bodyBounds.min[1]) bodyBounds.min[1] = wy;
        if (wz < bodyBounds.min[2]) bodyBounds.min[2] = wz;
        if (wx > bodyBounds.max[0]) bodyBounds.max[0] = wx;
        if (wy > bodyBounds.max[1]) bodyBounds.max[1] = wy;
        if (wz > bodyBounds.max[2]) bodyBounds.max[2] = wz;
      }
    }
  }

  return {
    poseName,
    nodes,
    nodeMap,
    bounds,
    bodyBounds,
    meshes,
    updateWorld,
    stats: {
      parts: nodes.length,
      vertices: totalVerts,
      triangles: totalTris,
      bodyHeight: bodyBounds.max[1] - bodyBounds.min[1],
      minY: bodyBounds.min[1],
    },
  };
}
