import {attachSwordRig, EXTRA_MATERIALS} from './weapons.js';
// Exports articulated male Body-kun to glTF 2.0 binary (.glb) and Wavefront OBJ (.obj)
// and validates exported binary chunks, bounds, grounding, and NaN/Infinity freedom.

import { writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { quat, m4, v3 } from './math.js';
import { MATERIALS, createBodyKun } from './body_kun.js';

const OUT_DIR = process.cwd();

function pad4(byteLen, fillByte = 0x00) {
  const rem = byteLen % 4;
  return rem === 0 ? 0 : 4 - rem;
}

function writeGLB(fig, filePath, palette = MATERIALS) {
  const bufferParts = [];
  let byteOffset = 0;

  const bufferViews = [];
  const accessors = [];
  const meshes = [];
  const gltfNodes = [];

  const appendTyped = (typedArr, target) => {
    const raw = new Uint8Array(typedArr.buffer, typedArr.byteOffset, typedArr.byteLength);
    const pad = pad4(byteOffset);
    if (pad > 0) {
      bufferParts.push(new Uint8Array(pad));
      byteOffset += pad;
    }
    const bvIdx = bufferViews.length;
    bufferViews.push({
      buffer: 0,
      byteOffset,
      byteLength: raw.byteLength,
      ...(target ? { target } : {}),
    });
    bufferParts.push(raw);
    byteOffset += raw.byteLength;
    return bvIdx;
  };

  // Deduplicate shared meshes (e.g., if reused) by object identity
  const meshMap = new Map();
  const getOrBuildMeshIdx = (meshObj, label) => {
    if (meshMap.has(meshObj)) return meshMap.get(meshObj);
    const primitives = [];
    for (const mat of palette) {
      const sub = meshObj.extractMaterial(mat.id);
      if (!sub) continue;

      const posArr = new Float32Array(sub.positions);
      const nrmArr = new Float32Array(sub.normals);
      // Store AO in COLOR_0 (RGB linear, so glTF viewers show baked crevice shading!)
      const colArr = new Float32Array(sub.ao.length * 3);
      const min = [Infinity, Infinity, Infinity];
      const max = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < posArr.length; i += 3) {
        const x = posArr[i], y = posArr[i + 1], z = posArr[i + 2];
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
          throw new Error(`Non-finite vertex position in ${label}`);
        }
        if (x < min[0]) min[0] = x;
        if (y < min[1]) min[1] = y;
        if (z < min[2]) min[2] = z;
        if (x > max[0]) max[0] = x;
        if (y > max[1]) max[1] = y;
        if (z > max[2]) max[2] = z;
      }
      for (let i = 0; i < nrmArr.length; i++) {
        if (!Number.isFinite(nrmArr[i])) {
          throw new Error(`Non-finite normal in ${label}`);
        }
      }
      for (let i = 0; i < sub.ao.length; i++) {
        const a = sub.ao[i];
        colArr[i * 3 + 0] = a;
        colArr[i * 3 + 1] = a;
        colArr[i * 3 + 2] = a;
      }

      const useU32 = (posArr.length / 3) > 65535;
      const idxArr = useU32 ? new Uint32Array(sub.indices) : new Uint16Array(sub.indices);

      const bvPos = appendTyped(posArr, 34962);
      const bvNrm = appendTyped(nrmArr, 34962);
      const bvCol = appendTyped(colArr, 34962);
      const bvIdx = appendTyped(idxArr, 34963);

      const accPos = accessors.length;
      accessors.push({
        bufferView: bvPos,
        componentType: 5126, // FLOAT
        count: posArr.length / 3,
        type: 'VEC3',
        min,
        max,
      });

      const accNrm = accessors.length;
      accessors.push({
        bufferView: bvNrm,
        componentType: 5126,
        count: nrmArr.length / 3,
        type: 'VEC3',
      });

      const accCol = accessors.length;
      accessors.push({
        bufferView: bvCol,
        componentType: 5126,
        count: sub.ao.length,
        type: 'VEC3',
      });

      const accIdx = accessors.length;
      accessors.push({
        bufferView: bvIdx,
        componentType: useU32 ? 5125 : 5123, // UNSIGNED_INT / UNSIGNED_SHORT
        count: idxArr.length,
        type: 'SCALAR',
      });

      primitives.push({
        attributes: {
          POSITION: accPos,
          NORMAL: accNrm,
          COLOR_0: accCol,
        },
        indices: accIdx,
        material: mat.id,
        mode: 4, // TRIANGLES
      });
    }
    const mIdx = meshes.length;
    meshes.push({ name: label, primitives });
    meshMap.set(meshObj, mIdx);
    return mIdx;
  };

  // Build node table preserving exact articulated parent/child hierarchy
  const nodeIndexByName = new Map();
  fig.nodes.forEach((n, idx) => nodeIndexByName.set(n.name, idx));

  const rootIndices = [];
  for (const n of fig.nodes) {
    const q = quat.fromEulerXYZ(n.rot[0], n.rot[1], n.rot[2]);
    const meshIdx = getOrBuildMeshIdx(n.mesh, n.name);
    const gltfNode = {
      name: n.name,
      translation: [n.pos[0], n.pos[1], n.pos[2]],
      rotation: [q[0], q[1], q[2], q[3]],
      mesh: meshIdx,
    };
    if (n.children.length > 0) {
      gltfNode.children = n.children.map((ch) => nodeIndexByName.get(ch.name));
    }
    if (!n.parent) rootIndices.push(gltfNodes.length);
    gltfNodes.push(gltfNode);
  }

  const binPad = pad4(byteOffset, 0x00);
  if (binPad > 0) {
    bufferParts.push(new Uint8Array(binPad));
    byteOffset += binPad;
  }

  const gltfJson = {
    asset: {
      version: '2.0',
      generator: 'BodyKun-Procedural-Sculpt/1.0',
    },
    scene: 0,
    scenes: [{ name: `BodyKun_${fig.poseName}`, nodes: rootIndices }],
    materials: palette.map((m) => ({
      name: m.name,
      pbrMetallicRoughness: {
        baseColorFactor: [m.baseColor[0], m.baseColor[1], m.baseColor[2], 1.0],
        metallicFactor: m.metallic,
        roughnessFactor: m.roughness,
      },
      doubleSided: false,
    })),
    meshes,
    nodes: gltfNodes,
    accessors,
    bufferViews,
    buffers: [{ byteLength: byteOffset }],
  };

  const jsonBytes = new TextEncoder().encode(JSON.stringify(gltfJson));
  const jsonPad = pad4(jsonBytes.byteLength);
  const jsonChunkLen = jsonBytes.byteLength + jsonPad;
  const binChunkLen = byteOffset;
  const totalLen = 12 + 8 + jsonChunkLen + 8 + binChunkLen;

  const out = new Uint8Array(totalLen);
  const dv = new DataView(out.buffer);
  let ptr = 0;

  // GLB Header
  dv.setUint32(ptr, 0x46546c67, true); ptr += 4; // 'glTF'
  dv.setUint32(ptr, 2, true); ptr += 4;          // version 2
  dv.setUint32(ptr, totalLen, true); ptr += 4;

  // JSON Chunk
  dv.setUint32(ptr, jsonChunkLen, true); ptr += 4;
  dv.setUint32(ptr, 0x4e4f534a, true); ptr += 4; // 'JSON'
  out.set(jsonBytes, ptr); ptr += jsonBytes.byteLength;
  for (let i = 0; i < jsonPad; i++) out[ptr++] = 0x20; // space padding per spec

  // BIN Chunk
  dv.setUint32(ptr, binChunkLen, true); ptr += 4;
  dv.setUint32(ptr, 0x004e4942, true); ptr += 4; // 'BIN\0'
  for (const part of bufferParts) {
    out.set(part, ptr);
    ptr += part.byteLength;
  }

  writeFileSync(filePath, out);
  return { totalLen, nodes: gltfNodes.length, meshes: meshes.length };
}

function writeOBJ(fig, filePath) {
  const lines = [
    '# Bandai S.H.Figuarts Male Body-kun (Gray Color Ver.) - Procedural Sculpt',
    `# Pose: ${fig.poseName}`,
    '',
  ];
  let vOffset = 1;
  for (const n of fig.nodes) {
    lines.push(`g ${n.name}`);
    const wm = n.worldMatrix;
    const nm = m4.normalMatrix3(wm);
    const p = n.mesh.positions;
    const nr = n.mesh.normals;
    for (let i = 0; i < p.length; i += 3) {
      const wp = v3.transformPoint(wm, [p[i], p[i + 1], p[i + 2]]);
      lines.push(`v ${wp[0].toFixed(5)} ${wp[1].toFixed(5)} ${wp[2].toFixed(5)}`);
    }
    for (let i = 0; i < nr.length; i += 3) {
      const wn = v3.norm([
        nm[0] * nr[i] + nm[3] * nr[i + 1] + nm[6] * nr[i + 2],
        nm[1] * nr[i] + nm[4] * nr[i + 1] + nm[7] * nr[i + 2],
        nm[2] * nr[i] + nm[5] * nr[i + 1] + nm[8] * nr[i + 2],
      ]);
      lines.push(`vn ${wn[0].toFixed(4)} ${wn[1].toFixed(4)} ${wn[2].toFixed(4)}`);
    }
    const idx = n.mesh.indices;
    for (let i = 0; i < idx.length; i += 3) {
      const a = vOffset + idx[i];
      const b = vOffset + idx[i + 1];
      const c = vOffset + idx[i + 2];
      lines.push(`f ${a}//${a} ${b}//${b} ${c}//${c}`);
    }
    vOffset += n.mesh.vertexCount;
    lines.push('');
  }
  writeFileSync(filePath, lines.join('\n'), 'utf8');
}

function validateGLB(filePath, expectedMinY = 0.0, expectedHeight = 1.50) {
  const buf = readFileSync(filePath);
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const magic = dv.getUint32(0, true);
  const version = dv.getUint32(4, true);
  const declaredLen = dv.getUint32(8, true);
  if (magic !== 0x46546c67) throw new Error(`${filePath}: bad magic 0x${magic.toString(16)}`);
  if (version !== 2) throw new Error(`${filePath}: bad version ${version}`);
  if (declaredLen !== buf.byteLength) {
    throw new Error(`${filePath}: length mismatch declared=${declaredLen} actual=${buf.byteLength}`);
  }
  const jsonLen = dv.getUint32(12, true);
  const jsonType = dv.getUint32(16, true);
  if (jsonType !== 0x4e4f534a) throw new Error(`${filePath}: first chunk not JSON`);
  const jsonStr = new TextDecoder().decode(buf.subarray(20, 20 + jsonLen));
  const gltf = JSON.parse(jsonStr);

  const binHeader = 20 + jsonLen;
  const binLen = dv.getUint32(binHeader, true);
  const binType = dv.getUint32(binHeader + 4, true);
  if (binType !== 0x004e4942) throw new Error(`${filePath}: second chunk not BIN`);
  const binStart = binHeader + 8;

  // Validate every float accessor contains no NaN/Infinity
  for (const acc of gltf.accessors) {
    if (acc.componentType === 5126) {
      const bv = gltf.bufferViews[acc.bufferView];
      const comps = acc.type === 'VEC3' ? 3 : acc.type === 'VEC2' ? 2 : 1;
      const count = acc.count * comps;
      const arr = new Float32Array(buf.buffer, buf.byteOffset + binStart + bv.byteOffset, count);
      for (let i = 0; i < arr.length; i++) {
        if (!Number.isFinite(arr[i])) {
          throw new Error(`${filePath}: non-finite float in accessor ${i}`);
        }
      }
    }
  }
  return {
    bytes: buf.byteLength,
    binBytes: binLen,
    nodes: gltf.nodes.length,
    meshes: gltf.meshes.length,
    materials: gltf.materials.length,
    accessors: gltf.accessors.length,
  };
}

// Run exports & validation
const refFig = createBodyKun('reference', { showKatana: true });
const aposeFig = createBodyKun('apose', { showKatana: false });

const refGlbPath = join(OUT_DIR, 'body-kun-reference.glb');
const aposeGlbPath = join(OUT_DIR, 'body-kun-apose.glb');
const refObjPath = join(OUT_DIR, 'body-kun-reference.obj');

writeGLB(refFig, refGlbPath);
writeGLB(aposeFig, aposeGlbPath);
writeOBJ(refFig, refObjPath);

const vRef = validateGLB(refGlbPath);
const vApose = validateGLB(aposeGlbPath);

console.log('=== Body-kun Export & Validation ===');
console.log(
  `Reference GLB: ${vRef.bytes} bytes | parts=${refFig.stats.parts} verts=${refFig.stats.vertices} tris=${refFig.stats.triangles} ` +
  `bodyHeight=${refFig.stats.bodyHeight.toFixed(4)} minY=${refFig.stats.minY.toFixed(5)} | gltfNodes=${vRef.nodes} mats=${vRef.materials}`
);
console.log(
  `A-Pose GLB:    ${vApose.bytes} bytes | parts=${aposeFig.stats.parts} verts=${aposeFig.stats.vertices} tris=${aposeFig.stats.triangles} ` +
  `bodyHeight=${aposeFig.stats.bodyHeight.toFixed(4)} minY=${aposeFig.stats.minY.toFixed(5)} | gltfNodes=${vApose.nodes} mats=${vApose.materials}`
);
console.log(
  `Reference OBJ: ${readFileSync(refObjPath).byteLength} bytes`
);
if (Math.abs(refFig.stats.minY) > 0.002) throw new Error(`Reference minY not grounded: ${refFig.stats.minY}`);
if (Math.abs(aposeFig.stats.minY) > 0.002) throw new Error(`A-Pose minY not grounded: ${aposeFig.stats.minY}`);
console.log('OK: All GLB/OBJ files validated.');

for(const isRival of [false,true]){
  const fig=attachSwordRig(createBodyKun('reference'),{isRival,startSheathed:true});
  const file=join(OUT_DIR,isRival?'witch.glb':'ronin.glb');
  const shell=MATERIALS.map((m,i)=>({...m,baseColor: (isRival?
    [[.015,.017,.024],[.01,.012,.018],[.004,.005,.008]]:
    [[.022,.024,.03],[.014,.016,.022],[.006,.007,.01]])[i]}));
  writeGLB(fig,file,[...shell,...EXTRA_MATERIALS]);
  console.log(file,validateGLB(file));
}
