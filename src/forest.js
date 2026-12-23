// Photorealistic procedural 3D Dark Misty Forest matching BOTH reference photos:
// - Image 1: Massive crusty lichen-barked conifer trunks, ultra-dense horizontal dead brittle
//   branch & fine twig lattices, feathery alpha-cutout olive-amber spruce bough (upper-left),
//   smooth-shaded craggy wet mossy boulder (lower-right), 5 receding cold silver mist layers.
// - Image 2: Wild sinuous gnarled ancient trees with low bifurcations overarching a sunken damp
//   leaf-strewn trail flanked by dense lush feathery emerald ferns and mossy banks beneath a
//   luminous pale misty skylight break pouring volumetric light shafts down through the canopy.

import { TAU, PI, clamp, lerp, smoothstep, v3, makeBasisFromUp } from './math.js';

export const FOREST_MATERIALS = [
  { id: 0, name: 'Bark_Conifer_Lichen', baseColor: [0.036, 0.033, 0.030], roughness: 0.88, metallic: 0.0, doubleSided: false },
  { id: 1, name: 'Forest_Floor_Trail',  baseColor: [0.034, 0.038, 0.024], roughness: 0.84, metallic: 0.0, doubleSided: false },
  { id: 2, name: 'Mossy_Boulder',       baseColor: [0.044, 0.046, 0.047], roughness: 0.78, metallic: 0.02, doubleSided: false },
  { id: 3, name: 'Spruce_Needles',      baseColor: [0.032, 0.048, 0.022], roughness: 0.74, metallic: 0.0, doubleSided: true },
  { id: 4, name: 'Canopy_Foliage',      baseColor: [0.024, 0.056, 0.026], roughness: 0.68, metallic: 0.0, doubleSided: true },
  { id: 5, name: 'Forest_Ferns',        baseColor: [0.022, 0.078, 0.030], roughness: 0.62, metallic: 0.0, doubleSided: true },
  { id: 6, name: 'Gnarled_Bark_Wet',    baseColor: [0.020, 0.022, 0.020], roughness: 0.74, metallic: 0.0, doubleSided: false },
  { id: 7, name:'Sedge', baseColor:[.031,.064,.033], roughness:.68, metallic:0, doubleSided:true },
];

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(ix, iz) {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}
function hash3(ix, iy, iz) {
  const n = Math.sin(ix * 127.1 + iy * 311.7 + iz * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}
function noise2(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  return lerp(
    lerp(hash2(ix, iz), hash2(ix + 1, iz), ux),
    lerp(hash2(ix, iz + 1), hash2(ix + 1, iz + 1), ux),
    uz
  );
}
function fbm2(x, z, oct = 4) {
  let v = 0, amp = 0.5, freq = 1;
  for (let i = 0; i < oct; i++) {
    v += amp * (noise2(x * freq, z * freq) * 2 - 1);
    freq *= 2.04; amp *= 0.5;
  }
  return v;
}
function noise3(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
  return lerp(
    lerp(lerp(hash3(ix, iy, iz), hash3(ix + 1, iy, iz), ux), lerp(hash3(ix, iy + 1, iz), hash3(ix + 1, iy + 1, iz), ux), uy),
    lerp(lerp(hash3(ix, iy, iz + 1), hash3(ix + 1, iy, iz + 1), ux), lerp(hash3(ix, iy + 1, iz + 1), hash3(ix + 1, iy + 1, iz + 1), ux), uy),
    uz
  );
}
function fbm3(x, y, z, oct = 3) {
  let v = 0, amp = 0.5, freq = 1;
  for (let i = 0; i < oct; i++) {
    v += amp * (noise3(x * freq, y * freq, z * freq) * 2 - 1);
    freq *= 2.08; amp *= 0.5;
  }
  return v;
}

export function trailX(z) {
  return 0.85 * Math.sin(z * 0.14) - 0.32 * Math.cos(z * 0.075);
}

export function groundHeight(x, z) {
  const tx = trailX(z);
  const td = Math.abs(x - tx);
  const trailDip = -0.28 * (1 - smoothstep(0.45, 1.85, td));
  const bankHump = 0.28 * Math.exp(-Math.pow((td - 2.30) / 1.30, 2));
  const rightSlope = smoothstep(-2.0, 14.0, x) * 1.25;
  const backRise = smoothstep(4.0, -24.0, z) * 1.15;
  const rolling = fbm2(x * 0.16, z * 0.16, 3) * 0.38 + fbm2(x * 0.55, z * 0.55, 2) * 0.09;
  return trailDip + bankHump + rightSlope + backRise + rolling;
}

class ForestMesh {
  constructor(name, matId) {
    this.name = name;
    this.matId = matId;
    this.doubleSided = !!FOREST_MATERIALS[matId].doubleSided;
    this.positions = [];
    this.normals = [];
    this.uvs = [];
    this.ao = [];
    this.indices = [];
  }
  get vertexCount() { return this.positions.length / 3; }
  get triCount() { return this.indices.length / 3; }
  addV(x, y, z, nx, ny, nz, u, v, ao = 1.0) {
    const idx = this.positions.length / 3;
    this.positions.push(x, y, z);
    this.normals.push(nx, ny, nz);
    this.uvs.push(u, v);
    this.ao.push(clamp(ao, 0.08, 1.0));
    return idx;
  }
  addTri(a, b, c) { this.indices.push(a, b, c); }
  addQuad(a, b, c, d) { this.indices.push(a, b, c, a, c, d); }
}

// Organic bark-displaced spline tube with flared buttress roots
function addBarkTube(mesh, pts, radii, segs, opts = {}) {
  const {
    barkAmp = 0.0,
    barkFreq = 10.0,
    flareLobes = 0,
    flareAmp = 0.0,
    aoBot = 0.42,
    aoTop = 0.94,
    twist = 0.0,
    seed = 0,
    capTop = false,
  } = opts;

  const rings = pts.length;
  const grid = new Array(rings);
  let prevRight = null;

  for (let r = 0; r < rings; r++) {
    const t = rings > 1 ? r / (rings - 1) : 0;
    const p0 = pts[Math.max(0, r - 1)];
    const p1 = pts[Math.min(rings - 1, r + 1)];
    const tan = v3.norm(v3.sub(p1, p0));
    let right;
    if (!prevRight) {
      right = makeBasisFromUp(tan, [0, 0, 1]).right;
    } else {
      right = v3.sub(prevRight, v3.scale(tan, v3.dot(prevRight, tan)));
      if (v3.lenSq(right) < 1e-6) right = makeBasisFromUp(tan, [1, 0, 0]).right;
      right = v3.norm(right);
    }
    prevRight = right;
    const fwd = v3.norm(v3.cross(right, tan));
    const radBase = radii[r];
    const row = new Array(segs);

    for (let s = 0; s < segs; s++) {
      const th = (s / segs) * TAU + twist * t;
      let rad = radBase;
      if (flareLobes > 0 && t < 0.25) {
        const ft = 1 - t / 0.25;
        const lobe = 0.5 + 0.5 * Math.cos(th * flareLobes + seed * 5.0);
        rad += radBase * ft * ft * (0.48 + flareAmp * Math.pow(lobe, 1.8));
      }
      if (barkAmp > 0) {
        const disp = fbm3(Math.cos(th) * 2.5 + seed * 3.1, t * barkFreq, Math.sin(th) * 2.5 + seed * 1.7, 3);
        rad = Math.max(0.004, rad + disp * barkAmp * Math.min(1.0, radBase * 4.2));
      }
      row[s] = [
        pts[r][0] + (right[0] * Math.cos(th) + fwd[0] * Math.sin(th)) * rad,
        pts[r][1] + (right[1] * Math.cos(th) + fwd[1] * Math.sin(th)) * rad,
        pts[r][2] + (right[2] * Math.cos(th) + fwd[2] * Math.sin(th)) * rad,
      ];
    }
    grid[r] = row;
  }

  const idxGrid = new Array(rings);
  for (let r = 0; r < rings; r++) {
    const t = rings > 1 ? r / (rings - 1) : 0;
    const r0 = Math.max(0, r - 1), r1 = Math.min(rings - 1, r + 1);
    const ao = lerp(aoBot, aoTop, smoothstep(0.0, 0.35, t));
    idxGrid[r] = new Array(segs);
    for (let s = 0; s < segs; s++) {
      const sL = (s - 1 + segs) % segs, sR = (s + 1) % segs;
      let n = v3.cross(v3.sub(grid[r][sR], grid[r][sL]), v3.sub(grid[r1][s], grid[r0][s]));
      if (v3.lenSq(n) < 1e-12) n = v3.sub(grid[r][s], pts[r]);
      n = v3.norm(n);
      if (v3.dot(n, v3.sub(grid[r][s], pts[r])) < 0) n = v3.scale(n, -1);
      const p = grid[r][s];
      idxGrid[r][s] = mesh.addV(p[0], p[1], p[2], n[0], n[1], n[2], s / segs, t * 4.0, ao);
    }
  }
  let flip = false;
  if (rings > 1) {
    const a = grid[0][0], b = grid[0][1], c = grid[1][0];
    if (v3.dot(v3.cross(v3.sub(b, a), v3.sub(c, a)), v3.sub(a, pts[0])) < 0) flip = true;
  }
  for (let r = 0; r < rings - 1; r++) {
    for (let s = 0; s < segs; s++) {
      const s1 = (s + 1) % segs;
      const a = idxGrid[r][s], b = idxGrid[r][s1], c = idxGrid[r + 1][s1], d = idxGrid[r + 1][s];
      if (flip) mesh.addQuad(a, d, c, b);
      else mesh.addQuad(a, b, c, d);
    }
  }
  if (capTop && rings > 1) {
    const top = pts[rings - 1];
    const cIdx = mesh.addV(top[0], top[1], top[2], 0, 1, 0, 0.5, 1.0, aoTop);
    const rr = rings - 1;
    for (let s = 0; s < segs; s++) {
      mesh.addTri(cIdx, idxGrid[rr][s], idxGrid[rr][(s + 1) % segs]);
    }
  }
}

// Curved drooping alpha-cutout-ready spruce needle spray card (u=0..1 across twig, v=0..1 base->tip)
function addCurvedFoliageCard(mesh, basePos, dir, len, width, droop, rollAng, rng, segs = 4) {
  const f = makeBasisFromUp(dir, [0, 1, 0]);
  const cr = Math.cos(rollAng), sr = Math.sin(rollAng);
  const upN = v3.norm(v3.cross(f.right, f.up));
  const sideV = v3.norm(v3.add(v3.scale(f.right, cr), v3.scale(upN, sr)));
  const cardN = v3.norm(v3.add(v3.scale(upN, cr), v3.scale(f.right, -sr)));
  const prev = [];
  for (let k = 0; k <= segs; k++) {
    const v = k / segs;
    const cPos = [
      basePos[0] + f.up[0] * v * len,
      basePos[1] + f.up[1] * v * len - v * v * len * droop,
      basePos[2] + f.up[2] * v * len,
    ];
    const hw = width * 0.5;
    const pL = v3.addScaled(cPos, sideV, -hw);
    const pR = v3.addScaled(cPos, sideV, hw);
    const ao = lerp(0.45, 0.98, v);
    const n = v3.norm(v3.add(cardN, [0, 0.35, 0]));
    const iL = mesh.addV(pL[0], pL[1], pL[2], n[0], n[1], n[2], 0, v, ao);
    const iR = mesh.addV(pR[0], pR[1], pR[2], n[0], n[1], n[2], 1, v, ao);
    if (k > 0) mesh.addQuad(prev[0], prev[1], iR, iL);
    prev[0] = iL; prev[1] = iR;
  }
}

// Multi-layered spruce spray (crossed angled curved needle cards carved by shader discard!)
function addSpruceSpray(mesh, basePos, dir, length, width, rng) {
  const f = makeBasisFromUp(dir, [0, 1, 0]);
  const numSub = 5;
  for (let i = 0; i < numSub; i++) {
    const t = i / (numSub - 1);
    const origin = v3.addScaled(basePos, f.up, t * length * 0.78);
    const sgn = i % 2 === 0 ? 1 : -1;
    const sAng = sgn * lerp(0.62, 0.28, t) + (rng() - 0.5) * 0.22;
    const sDir = v3.norm([
      f.up[0] * Math.cos(sAng) + f.right[0] * Math.sin(sAng),
      f.up[1] * Math.cos(sAng) + f.right[1] * Math.sin(sAng) - lerp(0.28, 0.14, t),
      f.up[2] * Math.cos(sAng) + f.right[2] * Math.sin(sAng),
    ]);
    const slen = length * lerp(0.62, 0.38, t);
    const sw = width * lerp(0.68, 0.42, t);
    // Emit crossed pair for lush 3D needle silhouette from every camera angle
    addCurvedFoliageCard(mesh, origin, sDir, slen, sw, 0.26, sgn * 0.38, rng, 3);
    addCurvedFoliageCard(mesh, origin, sDir, slen * 0.94, sw * 0.85, 0.30, -sgn * 0.85, rng, 3);
  }
  // Leading tip shoot
  addCurvedFoliageCard(mesh, v3.addScaled(basePos, f.up, length * 0.65), f.up, length * 0.48, width * 0.46, 0.24, 0.2, rng, 3);
}

// Organic layered canopy leaf spray cluster (curved cards carved into overlapping ovate leaves via discard!)
function addCanopyCluster(mesh, center, radius, count, rng) {
  for (let i = 0; i < count; i++) {
    const th = rng() * TAU;
    const phi = Math.acos(2 * rng() - 1);
    const r = radius * Math.pow(rng(), 0.55);
    const base = [
      center[0] + Math.sin(phi) * Math.cos(th) * r * 1.15,
      center[1] + Math.cos(phi) * r * 0.55,
      center[2] + Math.sin(phi) * Math.sin(th) * r * 1.15,
    ];
    const dir = v3.norm([Math.cos(th), (rng() - 0.5) * 0.55, Math.sin(th)]);
    const sz = lerp(0.65, 1.15, rng());
    addCurvedFoliageCard(mesh, base, dir, sz, sz * 0.92, 0.18, (rng() - 0.5) * 1.4, rng, 2);
  }
}

// High-resolution smooth-shaded craggy wet basalt boulder (ZERO flat polygon facets!)
function addCraggyRock(mesh, center, scaleXYZ, rng, detail = 3) {
  let verts = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
  let tris = [[0,2,4],[4,2,1],[1,2,5],[5,2,0],[4,3,0],[1,3,4],[5,3,1],[0,3,5]];
  for (let s = 0; s < detail; s++) {
    const cache = new Map();
    const mid = (i0, i1) => {
      const k = i0 < i1 ? `${i0}_${i1}` : `${i1}_${i0}`;
      if (cache.has(k)) return cache.get(k);
      const m = v3.norm(v3.add(verts[i0], verts[i1]));
      const idx = verts.length; verts.push(m); cache.set(k, idx); return idx;
    };
    const next = [];
    for (const [a, b, c] of tris) {
      const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
      next.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    tris = next;
  }
  const planes = [];
  for (let i = 0; i < 6; i++) {
    const th = rng() * TAU, ph = Math.acos(2 * rng() - 1);
    planes.push({ n: [Math.sin(ph)*Math.cos(th), Math.cos(ph), Math.sin(ph)*Math.sin(th)], d: 0.72 + rng() * 0.24 });
  }
  const seed = rng() * 50;
  const dispPts = verts.map((v) => {
    let p = v3.clone(v);
    for (const pl of planes) {
      const dot = v3.dot(p, pl.n);
      if (dot > pl.d) p = v3.addScaled(p, pl.n, -(dot - pl.d) * 0.68);
    }
    const n1 = fbm3(p[0] * 2.2 + seed, p[1] * 2.2, p[2] * 2.2, 3);
    p = v3.scale(p, 1 + n1 * 0.22);
    return [center[0] + p[0] * scaleXYZ[0], center[1] + p[1] * scaleXYZ[1], center[2] + p[2] * scaleXYZ[2]];
  });

  // Compute SMOOTH averaged vertex normals so rock renders with organic wet stone curves
  const accN = verts.map(() => [0, 0, 0]);
  for (const [a, b, c] of tris) {
    const pa = dispPts[a], pb = dispPts[b], pc = dispPts[c];
    let fn = v3.cross(v3.sub(pb, pa), v3.sub(pc, pa));
    const avg = v3.scale(v3.add(v3.add(pa, pb), pc), 1 / 3);
    if (v3.dot(fn, v3.sub(avg, center)) < 0) fn = v3.scale(fn, -1);
    accN[a] = v3.add(accN[a], fn);
    accN[b] = v3.add(accN[b], fn);
    accN[c] = v3.add(accN[c], fn);
  }
  const baseIdx = mesh.vertexCount;
  for (let i = 0; i < dispPts.length; i++) {
    const p = dispPts[i];
    const n = v3.norm(accN[i]);
    const ao = lerp(0.28, 0.96, smoothstep(center[1] - scaleXYZ[1] * 0.85, center[1] + scaleXYZ[1] * 0.65, p[1]));
    mesh.addV(p[0], p[1], p[2], n[0], n[1], n[2], p[0] * 0.7, p[2] * 0.7, ao);
  }
  for (const [a, b, c] of tris) {
    const pa = dispPts[a], pb = dispPts[b], pc = dispPts[c];
    const avg = v3.scale(v3.add(v3.add(pa, pb), pc), 1 / 3);
    const fn = v3.cross(v3.sub(pb, pa), v3.sub(pc, pa));
    if (v3.dot(fn, v3.sub(avg, center)) < 0) mesh.addTri(baseIdx + a, baseIdx + c, baseIdx + b);
    else mesh.addTri(baseIdx + a, baseIdx + b, baseIdx + c);
  }
}

// Arching alpha-cutout fern frond ribbon (u=0..1 across pinnae, v=0..1 base->tip; carved into 18 serrated leaflet pairs!)
function addFernClump(mesh, basePos, scale, rng) {
  const numFronds = 10 + Math.floor(rng() * 5);
  const segs = 6;
  for (let f = 0; f < numFronds; f++) {
    const az = (f / numFronds) * TAU + (rng() - 0.5) * 0.42;
    const len = scale * (0.72 + rng() * 0.48);
    const width = len * (0.42 + rng() * 0.14);
    const lift = 0.46 + rng() * 0.44;
    const dx = Math.cos(az), dz = Math.sin(az);
    const rx = -dz, rz = dx;
    const prev = [];
    for (let k = 0; k <= segs; k++) {
      const v = k / segs;
      const dist = v * len;
      const y = Math.sin(v * PI * 0.86) * len * lift - v * v * len * 0.28;
      const hw = width * 0.5;
      const c = [basePos[0] + dx * dist, basePos[1] + y, basePos[2] + dz * dist];
      const n = v3.norm([dx * 0.15, 0.96, dz * 0.15]);
      const ao = lerp(0.28, 0.98, v);
      const iL = mesh.addV(c[0] - rx * hw, c[1] + 0.02 * hw, c[2] - rz * hw, n[0], n[1], n[2], 0, v, ao);
      const iC = mesh.addV(c[0], c[1], c[2], n[0], n[1], n[2], 0.5, v, ao * 0.86);
      const iR = mesh.addV(c[0] + rx * hw, c[1] + 0.02 * hw, c[2] + rz * hw, n[0], n[1], n[2], 1, v, ao);
      if (k > 0) {
        mesh.addQuad(prev[0], prev[1], iC, iL);
        mesh.addQuad(prev[1], prev[2], iR, iC);
      }
      prev[0] = iL; prev[1] = iC; prev[2] = iR;
    }
  }
}

export function createDarkForest() {
  const rng = mulberry32(20261223);

  const terrain = new ForestMesh('terrain', 1);
  const coniferTrunks = new ForestMesh('conifer_trunks', 0);
  const gnarledTrees = new ForestMesh('gnarled_trees', 0);
  const deadBranches = new ForestMesh('dead_branches', 6);
  const spruceBoughs = new ForestMesh('spruce_boughs', 3);
  const canopyFoliage = new ForestMesh('canopy_foliage', 4);
  const mossyRocks = new ForestMesh('mossy_rocks', 2);
  const ferns = new ForestMesh('ferns', 5);
  const fallenWood = new ForestMesh('fallen_wood', 6);

  // 1. Displaced terrain (104x104 grid covering X[-22,22], Z[-30,16])
  const nx = 104, nz = 104;
  const xMin = -22, xMax = 22, zMin = -30, zMax = 16;
  const colliders = {
    trunks: [],
    platforms: [],
    bounds: { minX: -19.5, maxX: 19.5, minZ: -27.5, maxZ: 13.5 },
  };
  const tGrid = [];
  for (let iz = 0; iz <= nz; iz++) {
    const z = lerp(zMin, zMax, iz / nz);
    const row = [];
    for (let ix = 0; ix <= nx; ix++) {
      const x = lerp(xMin, xMax, ix / nx);
      const y = groundHeight(x, z);
      const eps = 0.25;
      const n = v3.norm([groundHeight(x - eps, z) - groundHeight(x + eps, z), 2 * eps, groundHeight(x, z - eps) - groundHeight(x, z + eps)]);
      const trailMask = clamp(smoothstep(0.45, 2.0, Math.abs(x - trailX(z))), 0, 1);
      const ao = lerp(0.50, 0.96, trailMask) * (1 - smoothstep(-0.3, -24.0, z) * 0.14);
      row.push(terrain.addV(x, y, z, n[0], n[1], n[2], trailMask, iz / nz, ao));
    }
    tGrid.push(row);
  }
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      terrain.addQuad(tGrid[iz][ix], tGrid[iz + 1][ix], tGrid[iz + 1][ix + 1], tGrid[iz][ix + 1]);
    }
  }

  // Ultra-intricate crooked horizontal dead branch & spidery twig lattice (Image 1!)
  const spawnDeadLimb = (startPos, dir, len, rStart, depth = 0) => {
    const segs = depth === 0 ? 4 : (depth === 1 ? 3 : 2);
    const pts = [v3.clone(startPos)];
    const rads = [rStart];
    let cur = v3.clone(startPos);
    let d = v3.norm(dir);
    for (let i = 1; i <= segs; i++) {
      const t = i / segs;
      d = v3.norm([
        d[0] + (rng() - 0.5) * (depth === 0 ? 0.36 : 0.48),
        d[1] + (rng() - 0.44) * 0.30 - (depth === 0 ? 0.04 : 0.08),
        d[2] + (rng() - 0.5) * (depth === 0 ? 0.36 : 0.48),
      ]);
      cur = v3.addScaled(cur, d, len / segs);
      pts.push(cur);
      rads.push(lerp(rStart, Math.max(0.0045, rStart * (depth === 0 ? 0.28 : 0.35)), t));
      if (depth < 2 && i >= 1 && i < segs && rng() < (depth === 0 ? 0.85 : 0.62)) {
        const forkDir = v3.norm([
          d[0] + (rng() - 0.5) * 1.25,
          d[1] + (rng() - 0.32) * 0.72,
          d[2] + (rng() - 0.5) * 1.25,
        ]);
        spawnDeadLimb(cur, forkDir, len * (0.38 + rng() * 0.26), rads[i] * 0.62, depth + 1);
      }
    }
    addBarkTube(deadBranches, pts, rads, depth === 0 ? 5 : 4, { aoBot: 0.38, aoTop: 0.82 });
  };

  // Rugged-barked conifer/spruce trunk
  const addConifer = (x, z, radius, height, hero = false, extraDeadDensity = 1.0) => {
    const gy = groundHeight(x, z);
    colliders.trunks.push({ x, z, r: radius * 1.18 });
    const rings = hero ? 28 : 11;
    const segs = hero ? 20 : 9;
    const pts = [];
    const rads = [];
    const leanX = (rng() - 0.5) * 0.38;
    const leanZ = (rng() - 0.5) * 0.38;
    const seed = rng() * 100;
    for (let r = 0; r < rings; r++) {
      const t = r / (rings - 1);
      pts.push([
        x + leanX * t + Math.sin(t * PI * 1.8 + seed) * 0.06 * t,
        gy - 0.28 + t * (height + 0.28),
        z + leanZ * t + Math.cos(t * PI * 1.6 + seed) * 0.06 * t,
      ]);
      rads.push(radius * lerp(1.0, 0.24, Math.pow(t, 0.88)));
    }
    addBarkTube(coniferTrunks, pts, rads, segs, {
      barkAmp: hero ? 0.048 : 0.018, // stronger 3D ragged scaly bark silhouette!
      barkFreq: hero ? 16.0 : 8.5,
      flareLobes: hero ? 5 : 4,
      flareAmp: hero ? 0.52 : 0.26,
      aoBot: 0.36,
      aoTop: 0.94,
      seed,
      capTop: true,
    });

    // Exact photographic polish: lower contrast floor slightly so mid-bark & lichen read vividly against dark crevices
    const deadCount = Math.round((hero ? 16 + rng() * 5 : 3 + rng() * 3) * extraDeadDensity);
    for (let b = 0; b < deadCount; b++) {
      const t = lerp(0.06, 0.62, (b + rng() * 0.6) / deadCount);
      const rIdx = Math.min(rings - 1, Math.floor(t * (rings - 1)));
      const bp = pts[rIdx];
      const ang = rng() * TAU;
      const bDir = [Math.cos(ang), (rng() - 0.56) * 0.22, Math.sin(ang)];
      const bLen = (hero ? 1.15 + rng() * 1.45 : 0.65 + rng() * 1.15) * lerp(1.18, 0.68, t);
      spawnDeadLimb(bp, bDir, bLen, radius * (hero ? 0.12 : 0.11) * lerp(1.08, 0.62, t), 0);
    }

    const boughCount = hero ? 9 : 4;
    for (let b = 0; b < boughCount; b++) {
      const t = lerp(0.56, 0.96, b / Math.max(1, boughCount - 1));
      const rIdx = Math.min(rings - 1, Math.floor(t * (rings - 1)));
      const bp = pts[rIdx];
      const ang = b * 2.399 + seed;
      addSpruceSpray(spruceBoughs, bp, [Math.cos(ang), -0.18 + (t - 0.5) * 0.25, Math.sin(ang)],
        lerp(2.3, 1.0, (t - 0.56) / 0.44), lerp(1.15, 0.54, (t - 0.56) / 0.44), rng);
    }
  };

  // 2. Massive close hero spruce trio for Trunks (Ref 1) + foreground framing for Deep Woods
  addConifer(-3.45, -1.2, 0.36, 15.2, true, 1.35);
  addConifer(-1.92, -1.85, 0.40, 16.0, true, 1.45);
  addConifer(-1.12, -2.55, 0.31, 15.4, true, 1.35);
  addConifer(-4.65, 2.2, 0.34, 15.4, true, 1.25);
  addConifer(3.25, 1.35, 0.33, 14.8, true, 1.20);
  addConifer(2.35, -1.9, 0.31, 15.5, true, 1.25);
  addConifer(4.35, -3.4, 0.35, 16.2, true, 1.15);
  addConifer(-5.1, -4.8, 0.32, 15.5, true, 1.10);
  addConifer(-2.9, -6.4, 0.27, 15.2, true, 1.15);
  addConifer(3.2, -6.8, 0.29, 15.8, true, 1.10);

  // 5-tier receding spruce forest (48 trunks across expanded X[-20,20], Z[-28,-2])
  for (let i = 0; i < 48; i++) {
    let x, z, tries = 0;
    do {
      z = lerp(-2.2, -28.0, Math.pow(rng(), 0.85));
      x = lerp(-19.5, 19.5, rng());
      tries++;
    } while (tries < 20 && Math.abs(x - trailX(z)) < 1.95 && z > -16.0);
    addConifer(x, z, lerp(0.18, 0.32, rng()), lerp(13.0, 18.0, rng()), false, z > -10 ? 0.9 : 0.55);
  }

  // 3. Wild, sinuous, crooked ancient gnarled trees with low bifurcations (Image 2!)
  const spawnGnarledLimb = (startPos, dir, len, rStart, depth) => {
    const segs = depth === 0 ? 7 : (depth === 1 ? 4 : 3);
    const pts = [v3.clone(startPos)];
    const rads = [rStart];
    let cur = v3.clone(startPos);
    let d = v3.norm(dir);
    const seed = rng() * 60;
    for (let i = 1; i <= segs; i++) {
      const t = i / segs;
      d = v3.norm([
        d[0] + Math.sin(t * PI * 2.8 + seed) * 0.32 + (rng() - 0.5) * 0.22,
        d[1] + 0.09 + (rng() - 0.45) * 0.22,
        d[2] + Math.cos(t * PI * 2.3 + seed) * 0.24 + (rng() - 0.5) * 0.20,
      ]);
      cur = v3.addScaled(cur, d, len / segs);
      pts.push(cur);
      rads.push(lerp(rStart, Math.max(0.015, rStart * (depth === 0 ? 0.38 : 0.30)), t));
      if (depth < 2 && i >= 2 && i < segs && rng() < (depth === 0 ? 0.65 : 0.45)) {
        const subDir = v3.norm([
          d[0] + (rng() - 0.5) * 1.35,
          d[1] + 0.25 + rng() * 0.38,
          d[2] + (rng() - 0.5) * 1.15,
        ]);
        spawnGnarledLimb(cur, subDir, len * (0.48 + rng() * 0.24), rads[i] * 0.62, depth + 1);
      }
    }
    addBarkTube(gnarledTrees, pts, rads, depth === 0 ? 7 : 5, {
      barkAmp: depth === 0 ? 0.026 : 0.008, barkFreq: 10.0, twist: 2.0, aoBot: 0.36, aoTop: 0.88, seed,
    });
    if (depth >= 1) {
      // Clear wide moon-framing skylight opening along light vector (x~2.4, z~-14.0 above y>7.5)
      const distGap = Math.hypot(cur[0] - 2.4, cur[2] + 14.0);
      if (distGap > 3.4 || cur[1] < 7.5) {
        addCanopyCluster(canopyFoliage, cur, depth === 1 ? 1.15 : 0.88, depth === 1 ? 6 : 4, rng);
      }
    }
  };

  const addGnarledTree = (side, zPos, leanFactor = 1.0) => {
    const tx = trailX(zPos);
    const x = tx + side * (1.98 + rng() * 1.48);
    const gy = groundHeight(x, zPos);
    const h = 8.8 + rng() * 3.8;
    const rad = 0.24 + rng() * 0.14;
    colliders.trunks.push({ x, z: zPos, r: rad * 1.25 });
    const rings = 20;
    const pts = [];
    const rads = [];
    const seed = rng() * 100;
    for (let r = 0; r < rings; r++) {
      const t = r / (rings - 1);
      // Wild sinuous multi-bend S-curve arching over trail
      const archIn = -side * leanFactor * (Math.pow(t, 1.32) * 2.35 + Math.sin(t * PI * 2.4 + seed) * 0.42);
      const swayZ = Math.sin(t * PI * 2.6 + seed) * 0.48;
      pts.push([x + archIn, gy - 0.25 + t * h, zPos + swayZ]);
      rads.push(rad * lerp(1.0, 0.28, Math.pow(t, 0.82)));
    }
    addBarkTube(gnarledTrees, pts, rads, 12, {
      barkAmp: 0.032, barkFreq: 11.0, flareLobes: 5, flareAmp: 0.60, twist: side * 2.4, aoBot: 0.34, aoTop: 0.90, seed,
    });
    // Dramatic low trunk bifurcation (y~1.5..2.8) mimicking ancient cloud forest Image 2!
    const lowIdx = Math.floor(lerp(3, 6, rng()));
    const lowDir = v3.norm([-side * (0.48 + rng() * 0.42), 0.72 + rng() * 0.25, (rng() - 0.5) * 0.65]);
    spawnGnarledLimb(pts[lowIdx], lowDir, 3.8 + rng() * 1.8, rads[lowIdx] * 0.62, 0);

    const crownCount = 3 + Math.floor(rng() * 2);
    for (let c = 0; c < crownCount; c++) {
      const idx = Math.floor(lerp(rings * 0.46, rings * 0.95, c / crownCount));
      const lDir = v3.norm([-side * (0.58 + rng() * 0.45), 0.42 + rng() * 0.45, (rng() - 0.5) * 0.85]);
      spawnGnarledLimb(pts[idx], lDir, 3.3 + rng() * 2.3, rads[idx] * 0.72, 0);
    }
  };

  const trailTreeSpecs = [
    [-1, 4.8, 1.18], [1, 3.9, 1.08],
    [-1, 1.5, 1.25], [1, 0.8, 1.20],
    [-1, -2.4, 1.10], [1, -3.1, 1.25],
    [-1, -5.8, 1.20], [1, -6.5, 1.12],
    [-1, -9.4, 1.05], [1, -10.1, 1.18],
    [-1, -13.2, 1.14], [1, -13.9, 1.00],
    [-1, -17.0, 1.08], [1, -17.8, 1.04],
  ];
  for (const [side, zp, lean] of trailTreeSpecs) addGnarledTree(side, zp, lean);

  // 4. Feathery overhanging foreground dark-olive/amber spruce bough (upper-left corner of Deep Woods & Trunks!)
  // Higher/left overhanging spruce bough framing the midnight moon silhouette cleanly
  const boughOrigin = [-3.35, 2.85, 3.85];
  const boughPts = [];
  const boughRads = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    boughPts.push([
      boughOrigin[0] + 0.92 * t * 2.35,
      boughOrigin[1] - 0.16 * t * 2.35 - t * t * 0.28,
      boughOrigin[2] + 0.14 * t * 2.35,
    ]);
    boughRads.push(lerp(0.044, 0.008, t));
  }
  addBarkTube(deadBranches, boughPts, boughRads, 7, { aoBot: 0.48, aoTop: 0.80 });
  for (let i = 2; i <= 8; i++) {
    addSpruceSpray(spruceBoughs, boughPts[i], [0.76, -0.36, 0.28], lerp(1.18, 0.72, i / 8), lerp(0.76, 0.44, i / 8), rng);
    addSpruceSpray(spruceBoughs, boughPts[i], [0.58, -0.44, -0.46], lerp(1.06, 0.62, i / 8), lerp(0.68, 0.38, i / 8), rng);
  }

  // 5. High-res smooth-shaded craggy wet mossy boulders (detail=3!)
  const heroRocks = [
    { x: 1.88, z: 3.30, s: [0.86, 0.60, 0.76] },
    { x: 2.85, z: 2.40, s: [0.64, 0.44, 0.56] },
    { x: -2.45, z: 2.55, s: [0.72, 0.48, 0.62] },
    { x: -1.62, z: -0.95, s: [0.56, 0.38, 0.52] },
    { x: 2.18, z: -2.2, s: [0.78, 0.52, 0.66] },
  ];
  for (const hr of heroRocks) {
    const gy = groundHeight(hr.x, hr.z);
    addCraggyRock(mossyRocks, [hr.x, gy + hr.s[1] * 0.36, hr.z], hr.s, rng, 3);
    colliders.platforms.push({ x: hr.x, z: hr.z, r: Math.max(hr.s[0], hr.s[2]) * 0.82, topY: gy + hr.s[1] * 1.18, baseY: gy - 0.1 });
  }
  for (let i = 0; i < 14; i++) {
    const z = lerp(-22.0, 8.5, rng());
    const side = rng() < 0.5 ? -1 : 1;
    const x = trailX(z) + side * (1.85 + rng() * 8.5);
    const s = lerp(0.34, 0.78, rng());
    const gy = groundHeight(x, z);
    addCraggyRock(mossyRocks, [x, gy + s * 0.30, z], [s * 1.2, s * 0.75, s], rng, 2);
    colliders.platforms.push({ x, z, r: s * 0.92, topY: gy + s * 0.92, baseY: gy - 0.1 });
  }

  // Naturally scaled feathery emerald ferns keeping a clean 1.45m corridor along trailX(z)
  const fgFerns = [
    [-1.78, 5.4, 0.72], [-2.35, 4.9, 0.80], [-1.95, 4.2, 0.66], [-2.68, 3.5, 0.78],
    [-1.72, 3.0, 0.62], [-2.35, 2.2, 0.74], [-1.82, 1.3, 0.68], [-2.18, 0.4, 0.72],
    [1.76, 4.7, 0.68], [2.15, 3.9, 0.62], [2.72, 3.4, 0.74], [1.92, 2.4, 0.64], [2.42, 1.2, 0.70],
  ];
  for (const [fx, fz, sc] of fgFerns) addFernClump(ferns, [fx, groundHeight(fx, fz) - 0.03, fz], sc, rng);
  for (let i = 0; i < 62; i++) {
    const z = lerp(-18.5, 5.9, rng());
    const side = rng() < 0.56 ? -1 : 1;
    const x = trailX(z) + side * (1.48 + Math.pow(rng(), 0.7) * 4.8);
    addFernClump(ferns, [x, groundHeight(x, z) - 0.03, z], lerp(0.52, 0.78, rng()), rng);
  }

  // 7. Fallen mossy logs & trailside roots
  const logSpecs = [
    { x0: -3.2, z0: 0.4, dx: 1.8, dz: -0.9, r: 0.14 },
    { x0: 2.2, z0: -4.2, dx: 1.9, dz: 1.2, r: 0.16 },
    { x0: -3.6, z0: -5.8, dx: 2.1, dz: -0.6, r: 0.13 },
    { x0: 1.8, z0: -9.5, dx: 2.2, dz: -0.8, r: 0.15 },
    { x0: -2.9, z0: -12.4, dx: 1.7, dz: 0.9, r: 0.14 },
    { x0: 2.6, z0: 0.2, dx: 1.6, dz: -1.1, r: 0.12 },
  ];
  for (const ls of logSpecs) {
    const pts = [], rads = [];
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      const lx = ls.x0 + ls.dx * t, lz = ls.z0 + ls.dz * t;
      const ly = groundHeight(lx, lz) + ls.r * 0.42;
      pts.push([lx, ly, lz]);
      const lr = ls.r * lerp(1.05, 0.72, t);
      rads.push(lr);
      if (i % 2 === 1) {
        colliders.platforms.push({ x: lx, z: lz, r: lr * 2.4, topY: ly + lr * 0.92, baseY: ly - lr });
      }
    }
    addBarkTube(fallenWood, pts, rads, 10, { barkAmp: 0.015, aoBot: 0.32, aoTop: 0.85, capTop: true });
  }

  // A broken wall of slender trunks beyond the arena and crooked roots along the banks.
  const fringe = new ForestMesh('mist_pines',0);
  const roots = new ForestMesh('buttress_roots',0);
  for(let i=0;i<152;i++){
    const edge=i%4, offset=rng()*2.3;
    const x=edge<2?(edge?1:-1)*(19.6+offset):lerp(-21,21,rng());
    const z=edge<2?lerp(-29,15,rng()):edge===2?-27.6-offset:13.6+offset;
    const base=groundHeight(x,z)-.25,h=8+rng()*10,r=.065+rng()*.14;
    const dx=rng()-.5,dz=rng()-.5;
    addBarkTube(fringe,[[x,base,z],[x,base+1,z],[x+dx*.4,base+h*.55,z+dz*.4],[x+dx,base+h,z+dz]],[r*1.55,r,r*.8,.018],6);
    for(let k=0;k<6;k++){
      const t=.18+rng()*.46, a=rng()*TAU, px=x+dx*t,pz=z+dz*t,py=base+t*h;
      addBarkTube(deadBranches,[[px,py,pz],[px+Math.sin(a)*.7,py-.12,pz+Math.cos(a)*.7],[px+Math.sin(a)*1.45,py+.15,pz+Math.cos(a)*1.45]],[.034,.018,.001],3);
    }
  }
  for(const {x,z,r} of colliders.trunks) for(let j=0;j<6;j++){
    const a=(j+rng()*.6)*TAU/6, length=r*(2.8+2.5*rng()), path=[];
    for(let k=0;k<=6;k++){
      const t=k/6, angle=a+.19*Math.sin(7*t+j);
      const px=x+Math.cos(angle)*length*t, pz=z+Math.sin(angle)*length*t;
      path.push([px,groundHeight(px,pz)+r*1.65*(1-t)**6-.028*t,pz]);
    }
    addBarkTube(roots,path,[.52,.48,.36,.27,.18,.09,.015].map(w=>w*r),7,{barkAmp:.009});
  }
  // Extend the gnarled corridor behind the starting clearing.
  for(const z of [8.7,12.4]) for(const side of [-1,1]) addGnarledTree(side,z,1.18);
  for(let i=0;i<14;i++){
    const z=6+rng()*7, x=(i%2?1:-1)*(4.7+10*rng());
    addConifer(x,z,.17+rng()*.17,11+rng()*6,false,.7);
  }
  // Folded leaves and clumps of bent sedge, with a bare strip along the trail.
  const understory=new ForestMesh('woodland_sedge',7);
  for(let i=0;i<2850;i++){
    const z=rng()*40-26, x=trailX(z)+(i%2?1:-1)*(.83+12*rng()**1.6);
    const h=.045+.24*rng()**2;
    for(let j=0;j<5;j++){
      const a=TAU*rng(),c=Math.cos(a),s=Math.sin(a),w=.009+.012*rng();
      const px=x+.16*rng(),pz=z+.16*rng(),y=groundHeight(px,pz)-.022;
      const height=h*(.52+rng()*.76);
      const point=(u,v)=>understory.addV(px+c*height*v*v*.64-s*u*w,y+v*height,pz+s*height*v*v*.64+c*u*w,
        -c*.74,.67,-s*.74,u,v,.28+.72*v);
      const a0=point(-1,0),a1=point(1,0),b0=point(-.69,.56),b1=point(.69,.56);
      understory.addQuad(a0,a1,b1,b0);
      understory.addTri(b0,b1,point(0,1));
    }
  }
  const meshes = [
    understory,
    fringe, roots,
    terrain, coniferTrunks, gnarledTrees, deadBranches,
    spruceBoughs, canopyFoliage, mossyRocks, ferns, fallenWood,
  ];
  let totalVerts = 0, totalTris = 0;
  const bounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  for (const m of meshes) {
    totalVerts += m.vertexCount; totalTris += m.triCount;
    for (let i = 0; i < m.positions.length; i += 3) {
      const x = m.positions[i], y = m.positions[i + 1], z = m.positions[i + 2];
      if (x < bounds.min[0]) bounds.min[0] = x; if (y < bounds.min[1]) bounds.min[1] = y; if (z < bounds.min[2]) bounds.min[2] = z;
      if (x > bounds.max[0]) bounds.max[0] = x; if (y > bounds.max[1]) bounds.max[1] = y; if (z > bounds.max[2]) bounds.max[2] = z;
    }
  }
  return { meshes, materials: FOREST_MATERIALS, colliders, bounds, stats: { groups: meshes.length, vertices: totalVerts, triangles: totalTris } };
}
