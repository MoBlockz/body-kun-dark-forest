// Procedural curved Katana, lacquered left-hip Saya scabbard, and eerie Witch-Hat Rival gear.
// Kept separate from src/body_kun.js so preview.html and GLB exports remain clean and reusable.

import { DEG2RAD, PI, TAU, clamp, lerp, smoothstep, v3 } from './math.js';
import { MeshBuilder, loftShell, addCapsule, addCleanSphere, addBox } from './sculpt.js';

// Extra material slots 3..7 appended after Body-kun's 0..2 materials in renderer charProg
export const EXTRA_MATERIALS = [
  { id: 3, name: 'Katana_Steel',    baseColor: [0.68, 0.73, 0.82], roughness: 0.14, metallic: 0.94 },
  { id: 4, name: 'Katana_Lacquer',  baseColor: [0.018, 0.020, 0.028], roughness: 0.28, metallic: 0.12 },
  { id: 5, name: 'Katana_Gold',     baseColor: [0.76, 0.56, 0.16], roughness: 0.24, metallic: 0.90 },
  { id: 6, name: 'Rival_Porcelain', baseColor: [0.64, 0.68, 0.74], roughness: 0.42, metallic: 0.02 },
  { id: 7, name: 'Rival_Obsidian',  baseColor: [0.010, 0.012, 0.018], roughness: 0.68, metallic: 0.04 },
];

function soriY(z) {
  const t = clamp((z - 0.08) / 0.88, 0, 1);
  return 0.032 * t * t;
}

// Curved single-edged katana (local grip origin [0,0,0], extending along +Z)
function buildKatana() {
  const mb = new MeshBuilder('katana');

  // 1. Wrapped tsuka hilt (z = -0.205 .. +0.062)
  loftShell(mb, {
    rings: 22,
    segs: 20,
    center: (v) => {
      const z = lerp(-0.205, 0.062, v);
      return [0, -0.008 * Math.pow(1 - v, 2.0), z];
    },
    frame: () => ({ right: [1, 0, 0], fwd: [0, 1, 0], up: [0, 0, 1] }),
    radius: (th, v) => {
      const wrap = 1.0 + 0.085 * Math.abs(Math.sin(v * PI * 11.0 + Math.cos(th) * 1.4));
      return [0.0112 * wrap, 0.0168 * wrap];
    },
    matId: 4,
    aoFunc: (_p, _n, _th, v) => 0.72 + 0.26 * Math.abs(Math.sin(v * PI * 11.0)),
    bottomPole: true,
    topPole: true,
  });

  // Gold kashira pommel cap & fuchi collar
  addCapsule(mb, [0, -0.009, -0.214], [0, -0.008, -0.194], 0.0125, 0.0145, 16, 4, 5, 0.90, [0.85, 1.18]);
  addCapsule(mb, [0, 0, 0.046], [0, 0, 0.063], 0.0148, 0.0155, 16, 3, 5, 0.92, [0.82, 1.24]);

  // 2. Oval tsuba handguard (gold rim)
  loftShell(mb, {
    rings: 6,
    segs: 28,
    center: (v) => [0, 0, lerp(0.062, 0.072, v)],
    frame: () => ({ right: [1, 0, 0], fwd: [0, 1, 0], up: [0, 0, 1] }),
    radius: (_th, v) => {
      const bev = Math.sin(clamp(v, 0.08, 0.92) * PI);
      const s = 0.86 + 0.14 * bev;
      return [0.036 * s, 0.044 * s];
    },
    matId: 5,
    aoFunc: () => 0.94,
    bottomPole: true,
    topPole: true,
  });

  // Brass habaki blade collar
  loftShell(mb, {
    rings: 6,
    segs: 14,
    center: (v) => [0, soriY(lerp(0.072, 0.098, v)), lerp(0.072, 0.098, v)],
    frame: () => ({ right: [1, 0, 0], fwd: [0, 1, 0], up: [0, 0, 1] }),
    radius: (th, v) => {
      const taper = lerp(1.0, 0.90, v);
      const st = Math.sin(th);
      const wX = st > 0 ? 0.0058 : 0.0072;
      return [wX * taper, 0.020 * taper];
    },
    matId: 5,
    aoFunc: () => 0.92,
    bottomPole: true,
    topPole: true,
  });

  // 3. Curved razor steel nagasa blade (z = 0.095 .. 0.96, single-edged diamond/shinogi-zukuri profile)
  const rings = 28;
  const segs = 12;
  const grid = [];
  for (let r = 0; r < rings; r++) {
    const t = r / (rings - 1);
    const z = lerp(0.095, 0.96, t);
    const y0 = soriY(z);
    // Sharp kissaki taper in final 12%
    const tipT = smoothstep(0.84, 1.0, t);
    const halfH = lerp(0.0175, 0.0115, t) * (1 - tipT * 0.96);
    const halfT = lerp(0.0044, 0.0024, t) * (1 - tipT * 0.95);
    const edgeDrop = lerp(0.0, 0.010, tipT * tipT);
    const row = [];
    for (let s = 0; s < segs; s++) {
      const th = (s / segs) * TAU;
      const cx = Math.cos(th);
      const cy = Math.sin(th);
      // Spine at -Y (slightly thicker), razor cutting edge at +Y (pinched flat!)
      let px = cx * halfT;
      let py = cy * halfH + edgeDrop;
      if (cy > 0.15) {
        const edgePinch = Math.pow(cy, 1.4);
        px *= lerp(1.0, 0.08, edgePinch);
      } else if (cy < -0.25) {
        px *= 0.85;
      }
      // Subtle shinogi ridge line
      if (Math.abs(cy + 0.15) < 0.22) px *= 1.18;
      if (r === rings - 1) {
        row.push([0, y0 + halfH * 0.62, z]);
      } else {
        row.push([px, y0 + py, z]);
      }
    }
    grid.push(row);
  }
  const idxG = [];
  for (let r = 0; r < rings; r++) {
    const t = r / (rings - 1);
    const r0 = Math.max(0, r - 1), r1 = Math.min(rings - 1, r + 1);
    const rowI = [];
    for (let s = 0; s < segs; s++) {
      const sL = (s - 1 + segs) % segs, sR = (s + 1) % segs;
      const p = grid[r][s];
      let n = v3.cross(v3.sub(grid[r][sR], grid[r][sL]), v3.sub(grid[r1][s], grid[r0][s]));
      const c = [0, soriY(lerp(0.095, 0.96, t)), lerp(0.095, 0.96, t)];
      if (v3.lenSq(n) < 1e-12) n = v3.sub(p, c);
      n = v3.norm(n);
      if (r === rings - 1) n = [0, 0.25, 0.96];
      else if (v3.dot(n, v3.sub(p, c)) < 0) n = v3.scale(n, -1);
      // Brighter specular edge AO near cutting edge
      const ao = p[1] > c[1] ? 1.0 : 0.86;
      rowI.push(mb.addVertex(p[0], p[1], p[2], n[0], n[1], n[2], ao, 3));
    }
    idxG.push(rowI);
  }
  for (let r = 0; r < rings - 1; r++) {
    for (let s = 0; s < segs; s++) {
      const s1 = (s + 1) % segs;
      mb.addQuad(idxG[r][s], idxG[r][s1], idxG[r + 1][s1], idxG[r + 1][s], 3);
    }
  }
  return mb;
}

// Matching obsidian lacquered saya scabbard with gold mouth, sageo band, and kojiri end-cap
function buildSaya() {
  const mb = new MeshBuilder('saya');
  loftShell(mb, {
    rings: 24,
    segs: 18,
    center: (v) => {
      const z = lerp(0.068, 0.985, v);
      return [0, soriY(z), z];
    },
    frame: () => ({ right: [1, 0, 0], fwd: [0, 1, 0], up: [0, 0, 1] }),
    radius: (_th, v) => {
      const taper = lerp(1.0, 0.82, v);
      return [0.0145 * taper, 0.0255 * taper];
    },
    matId: 4,
    aoFunc: (_p, _n, _th, v) => lerp(0.84, 0.95, v),
    bottomPole: true,
    topPole: true,
  });

  // Gold koiguchi mouth band
  loftShell(mb, {
    rings: 5,
    segs: 18,
    center: (v) => { const z = lerp(0.066, 0.095, v); return [0, soriY(z), z]; },
    frame: () => ({ right: [1, 0, 0], fwd: [0, 1, 0], up: [0, 0, 1] }),
    radius: () => [0.0162, 0.0272],
    matId: 5,
    aoFunc: () => 0.94,
    bottomPole: true,
    topPole: true,
  });

  // Gold sageo cord wrap band
  loftShell(mb, {
    rings: 6,
    segs: 18,
    center: (v) => { const z = lerp(0.22, 0.295, v); return [0, soriY(z), z]; },
    frame: () => ({ right: [1, 0, 0], fwd: [0, 1, 0], up: [0, 0, 1] }),
    radius: (_th, v) => {
      const rib = 1.0 + 0.06 * Math.sin(v * PI * 6.0);
      return [0.0164 * rib, 0.0274 * rib];
    },
    matId: 5,
    aoFunc: () => 0.90,
    bottomPole: true,
    topPole: true,
  });

  // Gold kojiri tail end-cap
  loftShell(mb, {
    rings: 5,
    segs: 18,
    center: (v) => { const z = lerp(0.945, 0.992, v); return [0, soriY(z), z]; },
    frame: () => ({ right: [1, 0, 0], fwd: [0, 1, 0], up: [0, 0, 1] }),
    radius: (_th, v) => {
      const s = lerp(0.84, 0.42, v * v);
      return [0.0155 * s, 0.0262 * s];
    },
    matId: 5,
    aoFunc: () => 0.95,
    bottomPole: true,
    topPole: true,
  });

  return mb;
}

// Eerie pale-faced Witch-Hat Rival headgear inspired by the user's Mugen reference image
function buildWitchHat() {
  const mb = new MeshBuilder('witch_hat');

  // 1. Wide flat-flared dark obsidian brim (y = 0.140..0.156)
  loftShell(mb, {
    rings: 8,
    segs: 32,
    center: (v) => [0, lerp(0.146, 0.162, v * v), -0.004],
    frame: () => ({ right: [1, 0, 0], fwd: [0, 0, 1], up: [0, 1, 0] }),
    radius: (th, v) => {
      const ripple = 1.0 + 0.045 * Math.sin(th * 3.0 + 0.5) * v;
      const r = evalCurve([[0.0, 0.095], [0.35, 0.255], [0.55, 0.262], [0.85, 0.19], [1.0, 0.092]], v);
      return [r * ripple, r * ripple * 1.04];
    },
    matId: 7,
    aoFunc: (_p, _n, _th, v) => 0.52 + 0.36 * v,
    bottomPole: true,
    topPole: true,
  });

  // 2. Tall slightly crooked pointed witch cone (y = 0.156 .. 0.52)
  loftShell(mb, {
    rings: 18,
    segs: 24,
    center: (v) => [
      0.032 * v * v,
      lerp(0.156, 0.52, v) - 0.035 * Math.pow(Math.max(0, v - 0.7), 2.0),
      -0.008 - 0.068 * Math.pow(v, 2.2),
    ],
    frame: () => ({ right: [1, 0, 0], fwd: [0, 0, 1], up: [0, 1, 0] }),
    radius: (_th, v) => {
      const r = Math.max(0.004, 0.106 * Math.pow(1.0 - v, 0.92));
      return [r, r * 1.04];
    },
    matId: 7,
    aoFunc: (_p, _n, _th, v) => lerp(0.55, 0.96, v),
    bottomPole: true,
    topPole: true,
  });

  // Subtle gold hat band around cone base
  loftShell(mb, {
    rings: 4,
    segs: 24,
    center: (v) => [0, lerp(0.158, 0.178, v), -0.008],
    frame: () => ({ right: [1, 0, 0], fwd: [0, 0, 1], up: [0, 1, 0] }),
    radius: () => [0.108, 0.112],
    matId: 5,
    aoFunc: () => 0.92,
    bottomPole: false,
    topPole: false,
  });

  // 3. Eerie pale porcelain face mask shell + stark hollow black eyes & chilling grin
  loftShell(mb, {
    rings: 14,
    segs: 20,
    center: (v) => [0, lerp(0.015, 0.165, v), 0.022],
    frame: () => ({ right: [1, 0, 0], fwd: [0, 0, 1], up: [0, 1, 0] }),
    radius: (th, v) => {
      const st = Math.sin(th);
      if (st < -0.15) return [0.002, 0.002];
      const rx = evalCurve([[0, 0.025], [0.22, 0.056], [0.55, 0.072], [0.85, 0.068], [1, 0.032]], v);
      const rz = evalCurve([[0, 0.024], [0.25, 0.054], [0.58, 0.066], [0.88, 0.058], [1, 0.024]], v);
      return [rx, rz];
    },
    matId: 6,
    aoFunc: (_p, _n, _th, v) => lerp(0.75, 1.0, smoothstep(0.05, 0.45, v)),
    bottomPole: true,
    topPole: true,
  });

  // Stark hollow obsidian eye ovals flush on porcelain face
  for (const sgn of [-1, 1]) {
    addCleanSphere(mb, [sgn * 0.029, 0.095, 0.080], 0.0165, 14, 10, 2, 0.08, [0.92, 1.24, 0.42]);
  }
  // Eerie dark gaping smile / grin arc
  addCleanSphere(mb, [0, 0.048, 0.077], 0.014, 14, 10, 2, 0.08, [1.55, 0.62, 0.35]);
  // Tiny subtle porcelain fangs hint inside top of grin
  addCleanSphere(mb, [-0.010, 0.054, 0.082], 0.0032, 8, 6, 6, 0.95, [0.8, 1.3, 0.6]);
  addCleanSphere(mb, [0.010, 0.054, 0.082], 0.0032, 8, 6, 6, 0.95, [0.8, 1.3, 0.6]);

  // 4. Pale straight witch-hair bangs & side curtains framing face
  const bangAngles = [-0.62, -0.32, -0.08, 0.14, 0.38, 0.64];
  for (let i = 0; i < bangAngles.length; i++) {
    const a = bangAngles[i];
    const topP = [Math.sin(a) * 0.072, 0.160, Math.cos(a) * 0.072 + 0.012];
    const botY = Math.abs(a) > 0.45 ? 0.032 : 0.112 + (i % 2) * 0.010;
    const botP = [Math.sin(a) * 0.080, botY, Math.cos(a) * 0.082 + 0.016];
    addCapsule(mb, topP, botP, 0.015, 0.0045, 10, 3, 6, 0.92, [1.15, 0.48]);
  }
  // Long pale side locks draping past shoulders
  for (const sgn of [-1, 1]) {
    addCapsule(mb, [sgn * 0.078, 0.146, 0.018], [sgn * 0.105, -0.045, 0.032], 0.020, 0.0055, 10, 3, 6, 0.88, [0.85, 1.35]);
    addCapsule(mb, [sgn * 0.082, 0.142, -0.025], [sgn * 0.112, -0.065, -0.015], 0.022, 0.006, 10, 3, 6, 0.78, [0.85, 1.35]);
    // Pointed pale elf ears projecting cleanly past hat brim shadow
    addCapsule(mb, [sgn * 0.066, 0.095, -0.004], [sgn * 0.148, 0.086, -0.014], 0.015, 0.003, 10, 3, 6, 0.92, [1.0, 0.52]);
  }
  // Back pale hair curtain
  loftShell(mb, {
    rings: 8,
    segs: 16,
    center: (v) => [0, lerp(-0.04, 0.155, v), -0.030],
    frame: () => ({ right: [1, 0, 0], fwd: [0, 0, 1], up: [0, 1, 0] }),
    radius: (th, v) => {
      if (Math.sin(th) > 0.12) return [0.002, 0.002];
      const r = lerp(0.115, 0.082, v);
      return [r, r * 0.92];
    },
    matId: 6,
    aoFunc: (_p, _n, _th, v) => lerp(0.62, 0.92, v),
    bottomPole: true,
    topPole: true,
  });

  return mb;
}

// Shadowy flared dark shoulder mantle/cape for the Witch-Hat Rival silhouette
function buildRivalCape() {
  const mb = new MeshBuilder('rival_cape');
  loftShell(mb, {
    rings: 12,
    segs: 24,
    center: (v) => [0, lerp(-0.46, 0.21, v), lerp(-0.08, -0.004, v)],
    frame: () => ({ right: [1, 0, 0], fwd: [0, 0, 1], up: [0, 1, 0] }),
    radius: (th, v) => {
      const flare = evalCurve([[0.0, 0.34], [0.45, 0.27], [0.78, 0.20], [0.95, 0.12], [1.0, 0.088]], v);
      const frontCut = Math.sin(th) > 0.38 ? 0.62 : 1.0;
      return [flare * 1.12, flare * 0.68 * frontCut];
    },
    matId: 7,
    aoFunc: (_p, _n, _th, v) => lerp(0.32, 0.85, v),
    bottomPole: false,
    topPole: false,
  });
  // Crisp diamond chest motif line (subtle pale trim nodding to Mugen witch design!)
  addBox(mb, [0, 0.08, 0.118], [0.16, 0.006, 0.006], 6, 0.72);
  addBox(mb, [0, 0.01, 0.120], [0.14, 0.006, 0.006], 6, 0.62);
  return mb;
}

let _weaponMeshes = null;
function getWeaponMeshes() {
  if (_weaponMeshes) return _weaponMeshes;
  _weaponMeshes = {
    katana: buildKatana(),
    saya: buildSaya(),
    witch_hat: buildWitchHat(),
    rival_cape: buildRivalCape(),
  };
  return _weaponMeshes;
}

function evalCurve(pts, t) {
  if (t <= pts[0][0]) return pts[0][1];
  for (let i = 0; i < pts.length - 1; i++) {
    if (t <= pts[i + 1][0]) {
      const u = (t - pts[i][0]) / Math.max(1e-6, pts[i + 1][0] - pts[i][0]);
      return lerp(pts[i][1], pts[i + 1][1], u * u * (3 - 2 * u));
    }
  }
  return pts[pts.length - 1][1];
}

// Attach Katana + left-hip Saya scabbard (and optional Witch-Hat Rival gear) to a Body-kun rig
export function attachSwordRig(fig, { isRival = false, startSheathed = false } = {}) {
  const wm = getWeaponMeshes();
  fig.meshes.katana = wm.katana;
  fig.meshes.saya = wm.saya;

  const pushNode = (name, parent, pos, rot, mesh) => {
    const node = {
      name,
      parent,
      pos: v3.clone(pos),
      rot: v3.clone(rot),
      mesh,
      localMatrix: null,
      worldMatrix: null,
      children: [],
    };
    fig.nodes.push(node);
    fig.nodeMap[name] = node;
    if (parent && fig.nodeMap[parent]) fig.nodeMap[parent].children.push(node);
    return node;
  };

  // Left-hip scabbard (pelvis +X side, angled sleekly downward-backward along left flank)
  pushNode('saya', 'pelvis', [0.125, -0.020, 0.025], [22 * DEG2RAD, 156 * DEG2RAD, -6 * DEG2RAD], wm.saya);
  // Katana placed AFTER both 'saya' and 'hand_R' in fig.nodes so updateWorld() always sees its parent!
  const katana = pushNode('katana', startSheathed ? 'saya' : 'hand_R', [0.014, -0.056, 0.008], [0, 0, 0], wm.katana);

  if (isRival) {
    fig.meshes.witch_hat = wm.witch_hat;
    fig.meshes.rival_cape = wm.rival_cape;
    pushNode('witch_hat', 'head', [0, 0, 0], [0, 0, 0], wm.witch_hat);
    pushNode('rival_cape', 'chest', [0, 0.04, 0], [0, 0, 0], wm.rival_cape);
  }

  fig.setSheathed = (sheathed, slideOut = 0) => {
    fig.isSheathed = !!sheathed;
    if (sheathed) {
      katana.parent = 'saya';
      katana.pos[0] = 0; katana.pos[1] = 0; katana.pos[2] = -slideOut;
      katana.rot[0] = 0; katana.rot[1] = 0; katana.rot[2] = 0;
      if (fig.nodeMap.hand_R && fig.meshes.hand_R_open) {
        fig.nodeMap.hand_R.mesh = fig.meshes.hand_R_open;
      }
    } else {
      katana.parent = 'hand_R';
      katana.pos[0] = 0.014; katana.pos[1] = -0.056; katana.pos[2] = 0.008;
      katana.rot[0] = 0; katana.rot[1] = 0; katana.rot[2] = 0;
      if (fig.nodeMap.hand_R && fig.meshes.hand_R_fist) {
        fig.nodeMap.hand_R.mesh = fig.meshes.hand_R_fist;
      }
    }
  };

  fig.setSheathed(startSheathed, 0);
  fig.updateWorld();
  return fig;
}

// Returns world-space base (habaki) and tip (kissaki) of the fighter's katana for 3D trails & hit checks
export function getBladeWorld(fig) {
  const k = fig && fig.nodeMap && fig.nodeMap.katana;
  if (!k || !k.worldMatrix) {
    return { base: [0, 1, 0], tip: [0, 1, 0.9] };
  }
  const m = k.worldMatrix;
  return {
    base: v3.transformPoint(m, [0, 0.003, 0.10]),
    tip: v3.transformPoint(m, [0, 0.032, 0.96]),
  };
}
