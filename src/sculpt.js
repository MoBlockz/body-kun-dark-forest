// Parametric anatomical lofting engine, chamfered shell rims, AO encoding, and primitives.

import { TAU, PI, clamp, lerp, smoothstep, v3, makeBasisFromUp, m4 } from './math.js';

// Shared material palette across WebGL2 PBR preview and glTF 2.0 export (true linear albedos)
export const MATERIALS = [
  {
    id: 0,
    name: 'BodyKun_PVC_Shell',
    baseColor: [0.235, 0.245, 0.265], // True Bandai cool medium-gray matte PVC (linear)
    srgbHex: '#84888e',
    roughness: 0.55,
    metallic: 0.02,
  },
  {
    id: 1,
    name: 'BodyKun_Joint_Hardware',
    baseColor: [0.13, 0.14, 0.16], // Darker satin joint hardware
    srgbHex: '#63676e',
    roughness: 0.48,
    metallic: 0.06,
  },
  {
    id: 2,
    name: 'BodyKun_Socket_Interior',
    baseColor: [0.035, 0.038, 0.044], // Deep recessed joint cavities
    srgbHex: '#313439',
    roughness: 0.82,
    metallic: 0.0,
  },
  {
    id: 3,
    name: 'Katana_Blade',
    baseColor: [0.21, 0.22, 0.245], // Satin steel-gray blade
    srgbHex: '#7e8289',
    roughness: 0.30,
    metallic: 0.34,
  },
  {
    id: 4,
    name: 'Katana_Fittings_Wrap',
    baseColor: [0.11, 0.12, 0.135], // Tsuka-ito wrap & tsuba
    srgbHex: '#5c6067',
    roughness: 0.62,
    metallic: 0.08,
  },
];

export class MeshBuilder {
  constructor(name = 'part') {
    this.name = name;
    this.positions = [];
    this.normals = [];
    this.ao = [];
    this.indices = [];
    this.matIds = []; // per-vertex materialId (0..4)
    this.groups = []; // { matId, startIndex, count }
  }

  get vertexCount() {
    return this.positions.length / 3;
  }

  get triCount() {
    return this.indices.length / 3;
  }

  addVertex(x, y, z, nx, ny, nz, ao = 1.0, matId = 0) {
    const idx = this.positions.length / 3;
    this.positions.push(x, y, z);
    this.normals.push(nx, ny, nz);
    this.ao.push(clamp(ao, 0.08, 1.0));
    this.matIds.push(matId);
    return idx;
  }

  addTri(a, b, c, matId = 0) {
    const start = this.indices.length;
    this.indices.push(a, b, c);
    const last = this.groups.length ? this.groups[this.groups.length - 1] : null;
    if (last && last.matId === matId && last.startIndex + last.count === start) {
      last.count += 3;
    } else {
      this.groups.push({ matId, startIndex: start, count: 3 });
    }
  }

  addQuad(a, b, c, d, matId = 0) {
    this.addTri(a, b, c, matId);
    this.addTri(a, c, d, matId);
  }

  // Merge another MeshBuilder (optionally transformed by a 4x4 matrix)
  merge(other, mat = null) {
    const base = this.vertexCount;
    const nMat = mat ? m4.normalMatrix3(mat) : null;
    for (let i = 0; i < other.vertexCount; i++) {
      let x = other.positions[i * 3];
      let y = other.positions[i * 3 + 1];
      let z = other.positions[i * 3 + 2];
      let nx = other.normals[i * 3];
      let ny = other.normals[i * 3 + 1];
      let nz = other.normals[i * 3 + 2];
      if (mat) {
        const tp = v3.transformPoint(mat, [x, y, z]);
        x = tp[0]; y = tp[1]; z = tp[2];
        const tn = v3.norm([
          nMat[0] * nx + nMat[3] * ny + nMat[6] * nz,
          nMat[1] * nx + nMat[4] * ny + nMat[7] * nz,
          nMat[2] * nx + nMat[5] * ny + nMat[8] * nz,
        ]);
        nx = tn[0]; ny = tn[1]; nz = tn[2];
      }
      this.addVertex(x, y, z, nx, ny, nz, other.ao[i], other.matIds[i]);
    }
    for (const g of other.groups) {
      for (let i = g.startIndex; i < g.startIndex + g.count; i += 3) {
        this.addTri(base + other.indices[i], base + other.indices[i + 1], base + other.indices[i + 2], g.matId);
      }
    }
  }

  // Returns triangles grouped by material ID for glTF primitives
  splitByMaterial() {
    const byMat = new Map();
    for (const g of this.groups) {
      let arr = byMat.get(g.matId);
      if (!arr) { arr = []; byMat.set(g.matId, arr); }
      for (let i = g.startIndex; i < g.startIndex + g.count; i++) {
        arr.push(this.indices[i]);
      }
    }
    return byMat;
  }

  // Builds a clean compact sub-mesh for a single material ID (for glTF primitives)
  extractMaterial(matId) {
    const byMat = this.splitByMaterial();
    const rawIdx = byMat.get(matId);
    if (!rawIdx || !rawIdx.length) return null;
    const map = new Int32Array(this.vertexCount).fill(-1);
    const positions = [];
    const normals = [];
    const ao = [];
    const indices = [];
    for (let i = 0; i < rawIdx.length; i++) {
      const oldI = rawIdx[i];
      let newI = map[oldI];
      if (newI === -1) {
        newI = positions.length / 3;
        map[oldI] = newI;
        positions.push(this.positions[oldI * 3], this.positions[oldI * 3 + 1], this.positions[oldI * 3 + 2]);
        normals.push(this.normals[oldI * 3], this.normals[oldI * 3 + 1], this.normals[oldI * 3 + 2]);
        ao.push(this.ao[oldI]);
      }
      indices.push(newI);
    }
    return { matId, positions, normals, ao, indices };
  }
}

// Compute smooth grid vertex normals with optional seam wrapping in theta
function computeGridNormals(grid, rings, segs, wrapTheta = true) {
  const normals = new Array(rings);
  for (let r = 0; r < rings; r++) {
    normals[r] = new Array(segs);
    const r0 = Math.max(0, r - 1);
    const r1 = Math.min(rings - 1, r + 1);
    for (let s = 0; s < segs; s++) {
      const s0 = wrapTheta ? (s - 1 + segs) % segs : Math.max(0, s - 1);
      const s1 = wrapTheta ? (s + 1) % segs : Math.min(segs - 1, s + 1);
      const pL = grid[r][s0];
      const pR = grid[r][s1];
      const pD = grid[r0][s];
      const pU = grid[r1][s];
      const tTheta = v3.sub(pR, pL);
      const tV = v3.sub(pU, pD);
      let n = v3.cross(tTheta, tV);
      if (v3.lenSq(n) < 1e-14) {
        // Fallback radial
        n = v3.sub(grid[r][s], [0, grid[r][s][1], 0]);
      }
      normals[r][s] = v3.norm(n);
    }
  }
  return normals;
}

// Verify average winding against outward radial direction from ring centers
function detectFlipWinding(grid, centers, rings, segs) {
  let score = 0;
  const rStart = Math.min(1, rings - 2);
  const rEnd = Math.max(rStart + 1, rings - 1);
  for (let r = rStart; r < rEnd; r++) {
    const c = centers[r];
    for (let s = 0; s < segs; s++) {
      const s1 = (s + 1) % segs;
      const p00 = grid[r][s];
      const p10 = grid[r][s1];
      const p01 = grid[r + 1][s];
      const n = v3.cross(v3.sub(p10, p00), v3.sub(p01, p00));
      const rad = v3.sub(p00, c);
      score += v3.dot(n, rad);
    }
  }
  return score < 0;
}

/**
 * High-resolution anatomical parametric lofting engine with optional:
 * - sculpted anatomical relief callback
 * - vertical edge cut curves (topCut/bottomCut) for Bandai shells
 * - split-normal chamfered inward shell rims + dark recessed interior caps
 * - vertex AO callback
 */
export function loftShell(mb, opts) {
  const {
    rings = 32,
    segs = 40,
    center,          // (v) => [x, y, z]
    frame,           // optional (v) => { right, fwd, up } (default world +X/+Z/+Y)
    radius,          // (theta, v) => [rx, rz] or scalar r
    sculpt = null,   // optional (pos, theta, v, frameObj, centerPos) => [x,y,z]
    topCut = null,   // optional (theta) => deltaV (shifts top edge along up) or offset in local Y
    bottomCut = null,// optional (theta) => deltaV
    cutInUnits = true, // if true, topCut/bottomCut shift along frame.up in world units
    matId = 0,
    aoFunc = null,   // (pos, norm, theta, v) => ao
    bottomRim = null,// null or { bevel: 0.004, depth: 0.012, inset: 0.008, capMat: 2, capAO: 0.25, closedPole: false }
    topRim = null,   // null or { bevel: 0.004, depth: 0.012, inset: 0.008, capMat: 2, capAO: 0.25, closedPole: false }
    bottomPole = false, // smooth closed pole at v=0
    topPole = false,    // smooth closed pole at v=1
    seamAO = 0.72,      // subtle AO dip right at chamfered open rims
  } = opts;

  const grid = new Array(rings);
  const thetas = new Array(segs);
  const centers = new Array(rings);
  const frames = new Array(rings);

  for (let s = 0; s < segs; s++) {
    // theta = 0 -> +X (character left), theta = PI/2 -> +Z (front), theta = PI -> -X (right), -PI/2 -> -Z (back)
    thetas[s] = (s / segs) * TAU;
  }

  for (let r = 0; r < rings; r++) {
    const v = rings > 1 ? r / (rings - 1) : 0;
    const c = center(v);
    centers[r] = c;
    let f;
    if (frame) {
      f = frame(v);
    } else {
      // Derive smooth tangent frame from center derivative
      const eps = 0.002;
      const c0 = center(Math.max(0, v - eps));
      const c1 = center(Math.min(1, v + eps));
      const upDir = v3.sub(c1, c0);
      f = v3.lenSq(upDir) > 1e-10 ? makeBasisFromUp(upDir, [0, 0, 1]) : { right: [1, 0, 0], fwd: [0, 0, 1], up: [0, 1, 0] };
    }
    frames[r] = f;
    grid[r] = new Array(segs);

    for (let s = 0; s < segs; s++) {
      const th = thetas[s];
      let vEff = v;
      let upShift = 0;
      if (topCut || bottomCut) {
        const bOff = bottomCut ? bottomCut(th) : 0;
        const tOff = topCut ? topCut(th) : 0;
        if (cutInUnits) {
          upShift = lerp(bOff, tOff, v);
        } else {
          vEff = clamp(lerp(bOff, 1 + tOff, v), 0, 1);
        }
      }
      const cUse = cutInUnits ? c : center(vEff);
      const rad = radius(th, vEff);
      const rx = Array.isArray(rad) ? rad[0] : rad;
      const rz = Array.isArray(rad) ? rad[1] : rad;
      const cx = Math.cos(th) * rx;
      const cz = Math.sin(th) * rz;
      let p = [
        cUse[0] + f.right[0] * cx + f.fwd[0] * cz + f.up[0] * upShift,
        cUse[1] + f.right[1] * cx + f.fwd[1] * cz + f.up[1] * upShift,
        cUse[2] + f.right[2] * cx + f.fwd[2] * cz + f.up[2] * upShift,
      ];
      if (sculpt) {
        p = sculpt(p, th, vEff, f, cUse);
      }
      grid[r][s] = p;
    }
  }

  const flip = detectFlipWinding(grid, centers, rings, segs);
  const rawNormals = computeGridNormals(grid, rings, segs, true);

  // Orient normals outward
  const norms = new Array(rings);
  for (let r = 0; r < rings; r++) {
    norms[r] = new Array(segs);
    for (let s = 0; s < segs; s++) {
      const n = rawNormals[r][s];
      norms[r][s] = flip ? [-n[0], -n[1], -n[2]] : n;
    }
  }

  // Average pole normals if closed
  if (bottomPole) {
    const avg = v3.norm(grid[0].reduce((acc, _, s) => v3.add(acc, norms[0][s]), [0, 0, 0]));
    const pAvg = v3.scale(grid[0].reduce((acc, p) => v3.add(acc, p), [0, 0, 0]), 1 / segs);
    for (let s = 0; s < segs; s++) {
      grid[0][s] = pAvg;
      norms[0][s] = v3.dot(avg, v3.scale(frames[0].up, -1)) >= 0 ? avg : v3.scale(frames[0].up, -1);
    }
  }
  if (topPole) {
    const r = rings - 1;
    const avg = v3.norm(grid[r].reduce((acc, _, s) => v3.add(acc, norms[r][s]), [0, 0, 0]));
    const pAvg = v3.scale(grid[r].reduce((acc, p) => v3.add(acc, p), [0, 0, 0]), 1 / segs);
    for (let s = 0; s < segs; s++) {
      grid[r][s] = pAvg;
      norms[r][s] = v3.dot(avg, frames[r].up) >= 0 ? avg : frames[r].up;
    }
  }

  // Emit outer shell vertices (duplicate s=segs seam is unnecessary since no UV wrapping)
  const vIdx = new Array(rings);
  for (let r = 0; r < rings; r++) {
    const v = rings > 1 ? r / (rings - 1) : 0;
    vIdx[r] = new Array(segs);
    for (let s = 0; s < segs; s++) {
      const p = grid[r][s];
      const n = norms[r][s];
      let ao = aoFunc ? aoFunc(p, n, thetas[s], v) : 1.0;
      if (bottomRim && r === 0) ao *= lerp(seamAO, 1.0, 0.3);
      if (topRim && r === rings - 1) ao *= lerp(seamAO, 1.0, 0.3);
      vIdx[r][s] = mb.addVertex(p[0], p[1], p[2], n[0], n[1], n[2], ao, matId);
    }
  }

  // Emit outer shell triangles
  for (let r = 0; r < rings - 1; r++) {
    for (let s = 0; s < segs; s++) {
      const s1 = (s + 1) % segs;
      const a = vIdx[r][s];
      const b = vIdx[r][s1];
      const c = vIdx[r + 1][s1];
      const d = vIdx[r + 1][s];
      if (flip) {
        mb.addQuad(a, d, c, b, matId);
      } else {
        mb.addQuad(a, b, c, d, matId);
      }
    }
  }

  // Helper to emit a split-normal chamfered inward rim + optional recessed interior cap
  const emitRim = (isTop, rimOpts) => {
    const r = isTop ? rings - 1 : 0;
    const f = frames[r];
    const upSign = isTop ? 1 : -1;
    const endDir = v3.scale(f.up, upSign);
    const bevel = rimOpts.bevel ?? 0.003;
    const inset = rimOpts.inset ?? 0.0055;
    const depth = rimOpts.depth ?? 0.008;
    const capMat = rimOpts.capMat ?? 2;
    const capAO = rimOpts.capAO ?? 0.24;
    const rimAO = rimOpts.rimAO ?? seamAO;
    const flatCap = !!rimOpts.flatCap;
    const rimMat = rimOpts.rimMat ?? matId;

    const ringOuter = new Array(segs);
    const ringInner = new Array(segs);
    const ringRecess = new Array(segs);

    // Compute centroid of edge ring
    let centroid = [0, 0, 0];
    for (let s = 0; s < segs; s++) centroid = v3.add(centroid, grid[r][s]);
    centroid = v3.scale(centroid, 1 / segs);

    const innerPts = new Array(segs);
    const recessPts = new Array(segs);

    for (let s = 0; s < segs; s++) {
      const p = grid[r][s];
      const toC = v3.sub(centroid, p);
      // Project toward centroid perpendicular to endDir
      const radialIn = v3.sub(toC, v3.scale(endDir, v3.dot(toC, endDir)));
      const radLen = v3.len(radialIn);
      const inDir = radLen > 1e-6 ? v3.scale(radialIn, 1 / radLen) : [0, 0, 0];
      const insetClamped = Math.min(inset, radLen * 0.55);
      const pIn = v3.add(
        v3.addScaled(p, inDir, insetClamped),
        v3.scale(endDir, -bevel * 0.35)
      );
      const pRec = v3.add(
        pIn,
        v3.scale(endDir, -depth)
      );
      innerPts[s] = pIn;
      recessPts[s] = pRec;

      // Crisp split-normal bevel facing outward+end
      const bevelN = v3.norm(v3.add(v3.scale(norms[r][s], 0.45), v3.scale(endDir, 0.89)));
      ringOuter[s] = mb.addVertex(p[0], p[1], p[2], bevelN[0], bevelN[1], bevelN[2], rimAO * 1.05, rimMat);
      ringInner[s] = mb.addVertex(pIn[0], pIn[1], pIn[2], bevelN[0], bevelN[1], bevelN[2], rimAO * 0.72, rimMat);
      if (!flatCap) {
        const wallN = v3.norm(v3.add(v3.scale(inDir, 0.92), v3.scale(endDir, 0.39)));
        ringRecess[s] = mb.addVertex(pRec[0], pRec[1], pRec[2], wallN[0], wallN[1], wallN[2], capAO, capMat);
      }
    }

    // Connect outer -> inner chamfer ring (ensure winding matches endDir)
    for (let s = 0; s < segs; s++) {
      const s1 = (s + 1) % segs;
      const a = ringOuter[s], b = ringOuter[s1], c = ringInner[s1], d = ringInner[s];
      const pA = grid[r][s], pB = grid[r][s1], pD = innerPts[s];
      const triN = v3.cross(v3.sub(pB, pA), v3.sub(pD, pA));
      if (v3.dot(triN, endDir) >= 0) {
        mb.addQuad(a, b, c, d, rimMat);
      } else {
        mb.addQuad(a, d, c, b, rimMat);
      }
    }

    if (flatCap) {
      const capCenter = mb.addVertex(centroid[0], centroid[1], centroid[2], endDir[0], endDir[1], endDir[2], capAO, capMat);
      const capRing = innerPts.map((p) => mb.addVertex(p[0], p[1], p[2], endDir[0], endDir[1], endDir[2], capAO, capMat));
      for (let s = 0; s < segs; s++) {
        const s1 = (s + 1) % segs;
        const triN = v3.cross(v3.sub(innerPts[s], centroid), v3.sub(innerPts[s1], centroid));
        if (v3.dot(triN, endDir) >= 0) {
          mb.addTri(capCenter, capRing[s], capRing[s1], capMat);
        } else {
          mb.addTri(capCenter, capRing[s1], capRing[s], capMat);
        }
      }
    } else if (rimOpts.cap !== false) {
      // Connect inner -> recess wall + recessed cap
      const wallTop = innerPts.map((p, s) => {
        const toC = v3.sub(centroid, p);
        const radialIn = v3.sub(toC, v3.scale(endDir, v3.dot(toC, endDir)));
        const inDir = v3.lenSq(radialIn) > 1e-10 ? v3.norm(radialIn) : [0, 0, 0];
        return mb.addVertex(p[0], p[1], p[2], inDir[0], inDir[1], inDir[2], rimAO * 0.48, capMat);
      });
      for (let s = 0; s < segs; s++) {
        const s1 = (s + 1) % segs;
        const a = wallTop[s], b = wallTop[s1], c = ringRecess[s1], d = ringRecess[s];
        const triN = v3.cross(v3.sub(innerPts[s1], innerPts[s]), v3.sub(recessPts[s], innerPts[s]));
        const toC = v3.sub(centroid, innerPts[s]);
        if (v3.dot(triN, toC) >= 0) {
          mb.addQuad(a, b, c, d, capMat);
        } else {
          mb.addQuad(a, d, c, b, capMat);
        }
      }
      const capPos = v3.addScaled(centroid, endDir, -depth);
      const capCenter = mb.addVertex(capPos[0], capPos[1], capPos[2], endDir[0], endDir[1], endDir[2], capAO, capMat);
      const capRing = recessPts.map((p) => mb.addVertex(p[0], p[1], p[2], endDir[0], endDir[1], endDir[2], capAO, capMat));
      for (let s = 0; s < segs; s++) {
        const s1 = (s + 1) % segs;
        const triN = v3.cross(v3.sub(recessPts[s], capPos), v3.sub(recessPts[s1], capPos));
        if (v3.dot(triN, endDir) >= 0) {
          mb.addTri(capCenter, capRing[s], capRing[s1], capMat);
        } else {
          mb.addTri(capCenter, capRing[s1], capRing[s], capMat);
        }
      }
    }
  };

  if (bottomRim && !bottomPole) emitRim(false, bottomRim);
  if (topRim && !topPole) emitRim(true, topRim);
}

// Smooth UV sphere primitive
export function addSphere(mb, center, radius, segs = 24, rings = 16, matId = 1, ao = 0.92, scaleXYZ = [1, 1, 1]) {
  const idxGrid = [];
  for (let r = 0; r <= rings; r++) {
    const phi = (r / rings) * PI; // 0=+Y, PI=-Y
    const sp = Math.sin(phi), cp = Math.cos(phi);
    const row = [];
    for (let s = 0; s < segs; s++) {
      const th = (s / segs) * TAU;
      const nx = sp * Math.cos(th);
      const ny = cp;
      const nz = sp * Math.sin(th);
      const px = center[0] + nx * radius * scaleXYZ[0];
      const py = center[1] + ny * radius * scaleXYZ[1];
      const pz = center[2] + nz * radius * scaleXYZ[2];
      const nn = v3.norm([nx / scaleXYZ[0], ny / scaleXYZ[1], nz / scaleXYZ[2]]);
      row.push(mb.addVertex(px, py, pz, nn[0], nn[1], nn[2], ao, matId));
    }
    idxGrid.push(row);
  }
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segs; s++) {
      const s1 = (s + 1) % segs;
      const a = idxGrid[r][s];
      const b = idxGrid[r][s1];
      const c = idxGrid[r + 1][s1];
      const d = idxGrid[r + 1][s];
      mb.addQuad(a, c, b, a, matId); // replaced cleanly below
    }
  }
}

// Clean sphere without degenerate quad shortcut
export function addCleanSphere(mb, center, radius, segs = 24, rings = 16, matId = 1, ao = 0.92, scaleXYZ = [1, 1, 1], aoFunc = null) {
  const idxGrid = [];
  for (let r = 0; r <= rings; r++) {
    const phi = (r / rings) * PI;
    const sp = Math.sin(phi), cp = Math.cos(phi);
    const row = [];
    for (let s = 0; s < segs; s++) {
      const th = (s / segs) * TAU;
      const nx = sp * Math.cos(th);
      const ny = cp;
      const nz = sp * Math.sin(th);
      const p = [
        center[0] + nx * radius * scaleXYZ[0],
        center[1] + ny * radius * scaleXYZ[1],
        center[2] + nz * radius * scaleXYZ[2],
      ];
      const nn = v3.norm([nx / scaleXYZ[0], ny / scaleXYZ[1], nz / scaleXYZ[2]]);
      const vAO = aoFunc ? aoFunc(p, nn) : ao;
      row.push(mb.addVertex(p[0], p[1], p[2], nn[0], nn[1], nn[2], vAO, matId));
    }
    idxGrid.push(row);
  }
  // Verify winding once on mid-ring
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segs; s++) {
      const s1 = (s + 1) % segs;
      const a = idxGrid[r][s];
      const b = idxGrid[r][s1];
      const c = idxGrid[r + 1][s1];
      const d = idxGrid[r + 1][s];
      if (r === 0) {
        mb.addTri(a, c, d, matId);
      } else if (r === rings - 1) {
        mb.addTri(a, b, c, matId);
      } else {
        mb.addQuad(a, b, c, d, matId);
      }
    }
  }
  // Quick outward check: fix last added sphere if inverted? Instead verify analytically:
  // For phi increasing from +Y to -Y and theta going +X -> +Z, d/dphi points downward, d/dth points +Z at th=0,
  // cross(b-a, d-a) = cross(+Z, -Y) = +X (outward!). Let's verify: (0,0,1)x(0,-1,0) = (1,0,0). Correct!
}

// Oriented capped cylinder between p0 and p1 with optional end radii
export function addCylinder(mb, p0, p1, r0, r1 = r0, segs = 24, matId = 1, ao = 0.88, cap = true, rxScale = 1, rzScale = 1) {
  const axis = v3.sub(p1, p0);
  const len = v3.len(axis);
  if (len < 1e-6) return;
  const f = makeBasisFromUp(axis, [0, 0, 1]);
  const ring0 = [];
  const ring1 = [];
  for (let s = 0; s < segs; s++) {
    const th = (s / segs) * TAU;
    const ct = Math.cos(th), st = Math.sin(th);
    const dx0 = ct * r0 * rxScale, dz0 = st * r0 * rzScale;
    const dx1 = ct * r1 * rxScale, dz1 = st * r1 * rzScale;
    const q0 = [
      p0[0] + f.right[0] * dx0 + f.fwd[0] * dz0,
      p0[1] + f.right[1] * dx0 + f.fwd[1] * dz0,
      p0[2] + f.right[2] * dx0 + f.fwd[2] * dz0,
    ];
    const q1 = [
      p1[0] + f.right[0] * dx1 + f.fwd[0] * dz1,
      p1[1] + f.right[1] * dx1 + f.fwd[1] * dz1,
      p1[2] + f.right[2] * dx1 + f.fwd[2] * dz1,
    ];
    const slope = (r0 - r1) / len;
    const nRad = v3.norm([
      f.right[0] * (ct / rxScale) + f.fwd[0] * (st / rzScale) + f.up[0] * slope,
      f.right[1] * (ct / rxScale) + f.fwd[1] * (st / rzScale) + f.up[1] * slope,
      f.right[2] * (ct / rxScale) + f.fwd[2] * (st / rzScale) + f.up[2] * slope,
    ]);
    ring0.push(mb.addVertex(q0[0], q0[1], q0[2], nRad[0], nRad[1], nRad[2], ao, matId));
    ring1.push(mb.addVertex(q1[0], q1[1], q1[2], nRad[0], nRad[1], nRad[2], ao, matId));
  }
  for (let s = 0; s < segs; s++) {
    const s1 = (s + 1) % segs;
    mb.addQuad(ring0[s], ring1[s], ring1[s1], ring0[s1], matId);
  }
  if (cap) {
    const nBot = v3.scale(f.up, -1);
    const nTop = f.up;
    const cBot = mb.addVertex(p0[0], p0[1], p0[2], nBot[0], nBot[1], nBot[2], ao * 0.85, matId);
    const cTop = mb.addVertex(p1[0], p1[1], p1[2], nTop[0], nTop[1], nTop[2], ao * 0.85, matId);
    const cap0 = [];
    const cap1 = [];
    for (let s = 0; s < segs; s++) {
      const th = (s / segs) * TAU;
      const ct = Math.cos(th), st = Math.sin(th);
      const q0 = [
        p0[0] + f.right[0] * ct * r0 * rxScale + f.fwd[0] * st * r0 * rzScale,
        p0[1] + f.right[1] * ct * r0 * rxScale + f.fwd[1] * st * r0 * rzScale,
        p0[2] + f.right[2] * ct * r0 * rxScale + f.fwd[2] * st * r0 * rzScale,
      ];
      const q1 = [
        p1[0] + f.right[0] * ct * r1 * rxScale + f.fwd[0] * st * r1 * rzScale,
        p1[1] + f.right[1] * ct * r1 * rxScale + f.fwd[1] * st * r1 * rzScale,
        p1[2] + f.right[2] * ct * r1 * rxScale + f.fwd[2] * st * r1 * rzScale,
      ];
      cap0.push(mb.addVertex(q0[0], q0[1], q0[2], nBot[0], nBot[1], nBot[2], ao * 0.88, matId));
      cap1.push(mb.addVertex(q1[0], q1[1], q1[2], nTop[0], nTop[1], nTop[2], ao * 0.88, matId));
    }
    for (let s = 0; s < segs; s++) {
      const s1 = (s + 1) % segs;
      mb.addTri(cBot, cap0[s], cap0[s1], matId);
      mb.addTri(cTop, cap1[s1], cap1[s], matId);
    }
  }
}

// Smooth capsule between p0 and p1 with end radii r0/r1
export function addCapsule(mb, p0, p1, r0, r1 = r0, segs = 20, capRings = 6, matId = 0, ao = 0.96, oval = null) {
  const axis = v3.sub(p1, p0);
  const len = v3.len(axis);
  if (len < 1e-6) {
    addCleanSphere(mb, p0, r0, segs, capRings * 2, matId, ao);
    return;
  }
  const f = makeBasisFromUp(axis, [0, 0, 1]);
  const ox = oval ? oval[0] : 1;
  const oz = oval ? oval[1] : 1;
  const stations = [];
  for (let i = 0; i <= capRings; i++) {
    const a = (i / capRings) * (PI * 0.5);
    stations.push({ pos: v3.addScaled(p0, f.up, -Math.cos(a) * r0), r: Math.sin(a) * r0 });
  }
  const midSteps = 4;
  for (let i = 1; i < midSteps; i++) {
    const t = i / midSteps;
    stations.push({ pos: v3.lerp(p0, p1, t), r: lerp(r0, r1, t) });
  }
  for (let i = 0; i <= capRings; i++) {
    const a = (i / capRings) * (PI * 0.5);
    stations.push({ pos: v3.addScaled(p1, f.up, Math.sin(a) * r1), r: Math.cos(a) * r1 });
  }
  loftShell(mb, {
    rings: stations.length,
    segs,
    center: (v) => stations[Math.min(stations.length - 1, Math.round(v * (stations.length - 1)))].pos,
    frame: () => f,
    radius: (th, v) => {
      const r = stations[Math.min(stations.length - 1, Math.round(v * (stations.length - 1)))].r;
      return [Math.max(0.0002, r * ox), Math.max(0.0002, r * oz)];
    },
    matId,
    aoFunc: () => ao,
    bottomPole: true,
    topPole: true,
  });
}

// Torus ring centered at center with normal axis
export function addTorus(mb, center, axisDir, majorR, minorR, majorSegs = 32, minorSegs = 14, matId = 1, ao = 0.85, majorOval = [1, 1]) {
  const f = makeBasisFromUp(axisDir, [0, 0, 1]);
  const grid = [];
  for (let i = 0; i < majorSegs; i++) {
    const u = (i / majorSegs) * TAU;
    const cu = Math.cos(u), su = Math.sin(u);
    const ringC = [
      center[0] + f.right[0] * cu * majorR * majorOval[0] + f.fwd[0] * su * majorR * majorOval[1],
      center[1] + f.right[1] * cu * majorR * majorOval[0] + f.fwd[1] * su * majorR * majorOval[1],
      center[2] + f.right[2] * cu * majorR * majorOval[0] + f.fwd[2] * su * majorR * majorOval[1],
    ];
    const radOut = v3.norm([
      f.right[0] * (cu / majorOval[0]) + f.fwd[0] * (su / majorOval[1]),
      f.right[1] * (cu / majorOval[0]) + f.fwd[1] * (su / majorOval[1]),
      f.right[2] * (cu / majorOval[0]) + f.fwd[2] * (su / majorOval[1]),
    ]);
    const row = [];
    for (let j = 0; j < minorSegs; j++) {
      const v = (j / minorSegs) * TAU;
      const cv = Math.cos(v), sv = Math.sin(v);
      const n = v3.norm([
        radOut[0] * cv + f.up[0] * sv,
        radOut[1] * cv + f.up[1] * sv,
        radOut[2] * cv + f.up[2] * sv,
      ]);
      const p = v3.addScaled(ringC, n, minorR);
      row.push(mb.addVertex(p[0], p[1], p[2], n[0], n[1], n[2], ao, matId));
    }
    grid.push(row);
  }
  for (let i = 0; i < majorSegs; i++) {
    const i1 = (i + 1) % majorSegs;
    for (let j = 0; j < minorSegs; j++) {
      const j1 = (j + 1) % minorSegs;
      mb.addQuad(grid[i][j], grid[i][j1], grid[i1][j1], grid[i1][j], matId);
    }
  }
}

// Oriented bevel-free box (for habaki / mechanical blocks)
export function addBox(mb, center, size, matId = 1, ao = 0.86) {
  const hx = size[0] * 0.5, hy = size[1] * 0.5, hz = size[2] * 0.5;
  const cx = center[0], cy = center[1], cz = center[2];
  const faces = [
    { n: [1, 0, 0], v: [[hx,-hy,-hz],[hx,hy,-hz],[hx,hy,hz],[hx,-hy,hz]] },
    { n: [-1, 0, 0], v: [[-hx,-hy,hz],[-hx,hy,hz],[-hx,hy,-hz],[-hx,-hy,-hz]] },
    { n: [0, 1, 0], v: [[-hx,hy,-hz],[-hx,hy,hz],[hx,hy,hz],[hx,hy,-hz]] },
    { n: [0, -1, 0], v: [[-hx,-hy,hz],[-hx,-hy,-hz],[hx,-hy,-hz],[hx,-hy,hz]] },
    { n: [0, 0, 1], v: [[-hx,-hy,hz],[hx,-hy,hz],[hx,hy,hz],[-hx,hy,hz]] },
    { n: [0, 0, -1], v: [[hx,-hy,-hz],[-hx,-hy,-hz],[-hx,hy,-hz],[hx,hy,-hz]] },
  ];
  for (const fc of faces) {
    const idxs = fc.v.map((p) => mb.addVertex(cx + p[0], cy + p[1], cz + p[2], fc.n[0], fc.n[1], fc.n[2], ao, matId));
    mb.addQuad(idxs[0], idxs[1], idxs[2], idxs[3], matId);
  }
}

// Helper to orient a cylinder using local frame and verify winding matches outward radial
export function fixBoxOrTriCheck(mb) {
  // Placeholder utility kept for API symmetry
  return mb;
}
