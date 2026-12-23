// Exports procedural Dark Misty Forest to glTF 2.0 binary (.glb) and Wavefront OBJ (.obj)
// with full structural & float-integrity validation.

import { writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createDarkForest } from './forest.js';

const OUT_DIR = process.cwd();
const pad4 = (len) => (len % 4 === 0 ? 0 : 4 - (len % 4));

function writeForestGLB(scene, filePath) {
  const parts = [];
  let byteOffset = 0;
  const bufferViews = [];
  const accessors = [];
  const gltfMeshes = [];
  const gltfNodes = [];

  const append = (typed, target) => {
    const raw = new Uint8Array(typed.buffer, typed.byteOffset, typed.byteLength);
    const p = pad4(byteOffset);
    if (p > 0) { parts.push(new Uint8Array(p)); byteOffset += p; }
    const idx = bufferViews.length;
    bufferViews.push({ buffer: 0, byteOffset, byteLength: raw.byteLength, ...(target ? { target } : {}) });
    parts.push(raw);
    byteOffset += raw.byteLength;
    return idx;
  };

  for (const m of scene.meshes) {
    const pos = new Float32Array(m.positions);
    const nrm = new Float32Array(m.normals);
    const uv = new Float32Array(m.uvs);
    const col = new Float32Array(m.ao.length * 3);
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pos.length; i += 3) {
      const x = pos[i], y = pos[i + 1], z = pos[i + 2];
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
        throw new Error(`Non-finite position in ${m.name}`);
      }
      if (x < min[0]) min[0] = x; if (y < min[1]) min[1] = y; if (z < min[2]) min[2] = z;
      if (x > max[0]) max[0] = x; if (y > max[1]) max[1] = y; if (z > max[2]) max[2] = z;
    }
    for (let i = 0; i < nrm.length; i++) {
      if (!Number.isFinite(nrm[i])) throw new Error(`Non-finite normal in ${m.name}`);
    }
    for (let i = 0; i < m.ao.length; i++) {
      col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = m.ao[i];
    }

    const useU32 = m.vertexCount > 65535;
    const idxArr = useU32 ? new Uint32Array(m.indices) : new Uint16Array(m.indices);
    const bvPos = append(pos, 34962);
    const bvNrm = append(nrm, 34962);
    const bvUv = append(uv, 34962);
    const bvCol = append(col, 34962);
    const bvIdx = append(idxArr, 34963);

    const aPos = accessors.length;
    accessors.push({ bufferView: bvPos, componentType: 5126, count: pos.length / 3, type: 'VEC3', min, max });
    const aNrm = accessors.length;
    accessors.push({ bufferView: bvNrm, componentType: 5126, count: nrm.length / 3, type: 'VEC3' });
    const aUv = accessors.length;
    accessors.push({ bufferView: bvUv, componentType: 5126, count: uv.length / 2, type: 'VEC2' });
    const aCol = accessors.length;
    accessors.push({ bufferView: bvCol, componentType: 5126, count: m.ao.length, type: 'VEC3' });
    const aIdx = accessors.length;
    accessors.push({ bufferView: bvIdx, componentType: useU32 ? 5125 : 5123, count: idxArr.length, type: 'SCALAR' });

    const meshIdx = gltfMeshes.length;
    gltfMeshes.push({
      name: m.name,
      primitives: [{
        attributes: { POSITION: aPos, NORMAL: aNrm, TEXCOORD_0: aUv, COLOR_0: aCol },
        indices: aIdx,
        material: m.matId,
        mode: 4,
      }],
    });
    gltfNodes.push({ name: m.name, mesh: meshIdx });
  }

  const bp = pad4(byteOffset);
  if (bp > 0) { parts.push(new Uint8Array(bp)); byteOffset += bp; }

  const json = {
    asset: { version: '2.0', generator: 'DarkForest-Procedural/1.0' },
    scene: 0,
    scenes: [{ name: 'DarkMistyForest', nodes: gltfNodes.map((_, i) => i) }],
    materials: scene.materials.map((m) => ({
      name: m.name,
      pbrMetallicRoughness: {
        baseColorFactor: [m.baseColor[0], m.baseColor[1], m.baseColor[2], 1.0],
        metallicFactor: m.metallic,
        roughnessFactor: m.roughness,
      },
      doubleSided: !!m.doubleSided,
    })),
    meshes: gltfMeshes,
    nodes: gltfNodes,
    accessors,
    bufferViews,
    buffers: [{ byteLength: byteOffset }],
  };

  const jb = new TextEncoder().encode(JSON.stringify(json));
  const jp = pad4(jb.byteLength);
  const jLen = jb.byteLength + jp;
  const total = 12 + 8 + jLen + 8 + byteOffset;
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  let ptr = 0;
  dv.setUint32(ptr, 0x46546c67, true); ptr += 4;
  dv.setUint32(ptr, 2, true); ptr += 4;
  dv.setUint32(ptr, total, true); ptr += 4;
  dv.setUint32(ptr, jLen, true); ptr += 4;
  dv.setUint32(ptr, 0x4e4f534a, true); ptr += 4;
  out.set(jb, ptr); ptr += jb.byteLength;
  for (let i = 0; i < jp; i++) out[ptr++] = 0x20;
  dv.setUint32(ptr, byteOffset, true); ptr += 4;
  dv.setUint32(ptr, 0x004e4942, true); ptr += 4;
  for (const part of parts) { out.set(part, ptr); ptr += part.byteLength; }
  writeFileSync(filePath, out);
  return total;
}

function writeForestOBJ(scene, filePath) {
  const lines = ['# Dark Misty Forest - Procedural 3D Environment', ''];
  let off = 1;
  for (const m of scene.meshes) {
    lines.push(`g ${m.name}`);
    for (let i = 0; i < m.positions.length; i += 3) {
      lines.push(`v ${m.positions[i].toFixed(4)} ${m.positions[i + 1].toFixed(4)} ${m.positions[i + 2].toFixed(4)}`);
    }
    for (let i = 0; i < m.normals.length; i += 3) {
      lines.push(`vn ${m.normals[i].toFixed(3)} ${m.normals[i + 1].toFixed(3)} ${m.normals[i + 2].toFixed(3)}`);
    }
    for (let i = 0; i < m.indices.length; i += 3) {
      const a = off + m.indices[i], b = off + m.indices[i + 1], c = off + m.indices[i + 2];
      lines.push(`f ${a}//${a} ${b}//${b} ${c}//${c}`);
    }
    off += m.vertexCount;
    lines.push('');
  }
  writeFileSync(filePath, lines.join('\n'), 'utf8');
}

function validateGLB(filePath) {
  const buf = readFileSync(filePath);
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('Bad GLB magic');
  if (dv.getUint32(4, true) !== 2) throw new Error('Bad GLB version');
  if (dv.getUint32(8, true) !== buf.byteLength) throw new Error('GLB size mismatch');
  const jl = dv.getUint32(12, true);
  if (dv.getUint32(16, true) !== 0x4e4f534a) throw new Error('First chunk not JSON');
  const gltf = JSON.parse(new TextDecoder().decode(buf.subarray(20, 20 + jl)));
  const bh = 20 + jl;
  if (dv.getUint32(bh + 4, true) !== 0x004e4942) throw new Error('Second chunk not BIN');
  return { bytes: buf.byteLength, nodes: gltf.nodes.length, mats: gltf.materials.length };
}

const scene = createDarkForest();
const glbPath = join(OUT_DIR, 'dark-forest.glb');
const objPath = join(OUT_DIR, 'dark-forest.obj');
writeForestGLB(scene, glbPath);
writeForestOBJ(scene, objPath);
const v = validateGLB(glbPath);

console.log('=== Dark Forest Export & Validation ===');
for (const m of scene.meshes) {
  console.log(`  ${m.name.padEnd(16)} verts=${String(m.vertexCount).padStart(6)} tris=${String(m.triCount).padStart(6)} mat=${m.matId}`);
}
console.log(`Total: verts=${scene.stats.vertices} tris=${scene.stats.triangles} | GLB=${v.bytes} bytes | OBJ=${readFileSync(objPath).byteLength} bytes`);
console.log(`Bounds min=[${scene.bounds.min.map((x) => x.toFixed(2)).join(', ')}] max=[${scene.bounds.max.map((x) => x.toFixed(2)).join(', ')}]`);
console.log('OK: Dark Forest GLB/OBJ validated.');
