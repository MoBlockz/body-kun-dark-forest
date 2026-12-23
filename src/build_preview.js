// Bundles src/math.js, src/sculpt.js, src/body_kun.js, and a self-contained WebGL2 PBR studio viewer
// into preview.html with zero external dependencies and synchronous initial render.

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();

function stripImportsExports(code) {
  return code
    .replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];\s*$/gm, '')
    .replace(/^\s*export\s+\{[^}]*\};\s*$/gm, '')
    .replace(/^\s*export\s+(?=(const|let|var|function|class)\b)/gm, '');
}

const mathSrc = stripImportsExports(readFileSync(join(ROOT, 'src', 'math.js'), 'utf8'));
const sculptSrc = stripImportsExports(readFileSync(join(ROOT, 'src', 'sculpt.js'), 'utf8'));
const bodyKunSrc = stripImportsExports(readFileSync(join(ROOT, 'src', 'body_kun.js'), 'utf8'));

const viewerScript = `
// ==================== WebGL2 PBR STUDIO VIEWER ====================
(function () {
  const errBox = document.getElementById('errBox');
  function showErr(msg) {
    errBox.textContent = msg;
    errBox.style.display = 'block';
    console.error(msg);
  }

  const canvas = document.getElementById('studioCanvas');
  const gl = canvas.getContext('webgl2', {
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  });
  if (!gl) {
    showErr('WebGL2 is unavailable in this viewer.');
    return;
  }

  // ---- Color-coded pastel palette for "Joint Map" diagnostic shading mode ----
  const JOINT_COLORS = {
    pelvis: [0.58, 0.72, 0.88],
    abdomen: [0.68, 0.83, 0.70],
    chest: [0.89, 0.72, 0.62],
    neck_lower: [0.84, 0.78, 0.60],
    neck_upper: [0.50, 0.52, 0.56],
    head: [0.88, 0.82, 0.75],
    shoulder_R: [0.76, 0.64, 0.86],
    shoulder_L: [0.76, 0.64, 0.86],
    upper_arm_R: [0.60, 0.79, 0.86],
    upper_arm_L: [0.60, 0.79, 0.86],
    elbow_R: [0.46, 0.50, 0.58],
    elbow_L: [0.46, 0.50, 0.58],
    forearm_R: [0.70, 0.84, 0.75],
    forearm_L: [0.70, 0.84, 0.75],
    wrist_R: [0.46, 0.50, 0.58],
    wrist_L: [0.46, 0.50, 0.58],
    hand_R: [0.90, 0.78, 0.66],
    hand_L: [0.90, 0.78, 0.66],
    hip_R: [0.86, 0.66, 0.72],
    hip_L: [0.86, 0.66, 0.72],
    thigh_R: [0.64, 0.76, 0.88],
    thigh_L: [0.64, 0.76, 0.88],
    knee_R: [0.46, 0.50, 0.58],
    knee_L: [0.46, 0.50, 0.58],
    shin_R: [0.72, 0.83, 0.72],
    shin_L: [0.72, 0.83, 0.72],
    ankle_R: [0.46, 0.50, 0.58],
    ankle_L: [0.46, 0.50, 0.58],
    foot_R: [0.88, 0.76, 0.66],
    foot_L: [0.88, 0.76, 0.66],
    toe_R: [0.80, 0.66, 0.58],
    toe_L: [0.80, 0.66, 0.58],
    katana: [0.68, 0.72, 0.78],
  };

  function compileShader(type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh);
      gl.deleteShader(sh);
      throw new Error('Shader compile error: ' + log);
    }
    return sh;
  }

  function createProgram(vsSrc, fsSrc) {
    const p = gl.createProgram();
    gl.attachShader(p, compileShader(gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(p, compileShader(gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error('Program link error: ' + gl.getProgramInfoLog(p));
    }
    return p;
  }

  // ---- Shadow Map Depth Program (RGBA8 packed for 100% SwiftShader/WebGL2 compatibility) ----
  const SHADOW_SIZE = 2048;
  const shadowVS = \`#version 300 es
    layout(location=0) in vec3 aPos;
    uniform mat4 uModel;
    uniform mat4 uLightVP;
    void main() {
      gl_Position = uLightVP * uModel * vec4(aPos, 1.0);
    }
  \`;
  const shadowFS = \`#version 300 es
    precision highp float;
    out vec4 fragColor;
    vec4 packDepth(float d) {
      const vec4 bitShift = vec4(1.0, 255.0, 65025.0, 16581375.0);
      const vec4 bitMask  = vec4(1.0/255.0, 1.0/255.0, 1.0/255.0, 0.0);
      vec4 comp = fract(d * bitShift);
      comp -= comp.xxyz * bitMask;
      return comp;
    }
    void main() {
      fragColor = packDepth(gl_FragCoord.z);
    }
  \`;
  const shadowProg = createProgram(shadowVS, shadowFS);
  const shLoc = {
    uModel: gl.getUniformLocation(shadowProg, 'uModel'),
    uLightVP: gl.getUniformLocation(shadowProg, 'uLightVP'),
  };

  // Shadow FBO (RGBA8 color texture + DEPTH_COMPONENT24 renderbuffer)
  const shadowTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, shadowTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, SHADOW_SIZE, SHADOW_SIZE, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  const shadowRB = gl.createRenderbuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER, shadowRB);
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, SHADOW_SIZE, SHADOW_SIZE);

  const shadowFBO = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFBO);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, shadowTex, 0);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, shadowRB);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
    throw new Error('Shadow framebuffer incomplete');
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  // ---- Main PBR Matte-PVC Studio Shader ----
  const mainVS = \`#version 300 es
    layout(location=0) in vec3 aPos;
    layout(location=1) in vec3 aNorm;
    layout(location=2) in float aAO;
    layout(location=3) in float aMatId;

    uniform mat4 uModel;
    uniform mat3 uNormalMat;
    uniform mat4 uVP;
    uniform mat4 uLightVP;

    out vec3 vWorldPos;
    out vec3 vNormal;
    out float vAO;
    out float vMatId;
    out vec4 vShadowCoord;

    void main() {
      vec4 wp = uModel * vec4(aPos, 1.0);
      vWorldPos = wp.xyz;
      vNormal = normalize(uNormalMat * aNorm);
      vAO = aAO;
      vMatId = aMatId;
      vShadowCoord = uLightVP * vec4(wp.xyz + vNormal * 0.004, 1.0);
      gl_Position = uVP * wp;
    }
  \`;

  const mainFS = \`#version 300 es
    precision highp float;

    in vec3 vWorldPos;
    in vec3 vNormal;
    in float vAO;
    in float vMatId;
    in vec4 vShadowCoord;

    uniform vec3 uCamPos;
    uniform sampler2D uShadowMap;
    uniform int uShadeMode; // 0 = studio clay, 1 = joint map, 2 = wire overlay
    uniform vec3 uJointColor;
    uniform vec3 uMatColor[5];
    uniform float uMatRough[5];
    uniform float uMatMetal[5];
    uniform int uIsWire;

    out vec4 fragColor;

    float unpackDepth(vec4 rgba) {
      const vec4 bitShift = vec4(1.0, 1.0/255.0, 1.0/65025.0, 1.0/16581375.0);
      return dot(rgba, bitShift);
    }

    float sampleShadow(vec4 sc, float bias) {
      vec3 proj = sc.xyz / sc.w;
      proj = proj * 0.5 + 0.5;
      if (proj.x < 0.0 || proj.x > 1.0 || proj.y < 0.0 || proj.y > 1.0 || proj.z > 1.0) return 1.0;
      float texel = 1.0 / 2048.0;
      float lit = 0.0;
      for (int x = -1; x <= 1; x++) {
        for (int y = -1; y <= 1; y++) {
          float sd = unpackDepth(texture(uShadowMap, proj.xy + vec2(x, y) * texel * 1.6));
          lit += (proj.z - bias <= sd) ? 1.0 : 0.0;
        }
      }
      return lit / 9.0;
    }

    // GGX microfacet specular
    float D_GGX(float NoH, float a) {
      float a2 = a * a;
      float d = (NoH * NoH) * (a2 - 1.0) + 1.0;
      return a2 / (3.14159265 * d * d + 1e-6);
    }
    float G_Smith(float NoV, float NoL, float rough) {
      float k = (rough + 1.0);
      k = (k * k) * 0.125;
      float gv = NoV / (NoV * (1.0 - k) + k + 1e-6);
      float gl = NoL / (NoL * (1.0 - k) + k + 1e-6);
      return gv * gl;
    }
    vec3 F_Schlick(float cosT, vec3 F0) {
      return F0 + (1.0 - F0) * pow(1.0 - cosT, 5.0);
    }

    vec3 evalLight(vec3 N, vec3 V, vec3 L, vec3 radiance, vec3 albedo, float rough, float metal, float wrap) {
      vec3 H = normalize(V + L);
      float NoV = max(dot(N, V), 1e-4);
      float NoLraw = dot(N, L);
      float NoL = max(NoLraw, 0.0);
      float NoLwrap = clamp((NoLraw + wrap) / (1.0 + wrap), 0.0, 1.0);
      float NoH = max(dot(N, H), 0.0);
      float VoH = max(dot(V, H), 0.0);

      vec3 F0 = mix(vec3(0.04), albedo, metal);
      float a = max(rough * rough, 0.04);
      float D = D_GGX(NoH, a);
      float G = G_Smith(NoV, NoL, rough);
      vec3 F = F_Schlick(VoH, F0);
      vec3 spec = (D * G * F) / max(4.0 * NoV * NoL, 0.001);
      vec3 kD = (vec3(1.0) - F) * (1.0 - metal);
      vec3 diff = kD * albedo / 3.14159265;
      return (diff * NoLwrap + spec * NoL) * radiance;
    }

    vec3 acesTone(vec3 x) {
      const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
      return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
    }

    void main() {
      if (uIsWire == 1) {
        fragColor = vec4(0.16, 0.20, 0.26, 1.0);
        return;
      }

      int mid = clamp(int(floor(vMatId + 0.5)), 0, 4);
      vec3 albedo = uMatColor[mid];
      float rough = uMatRough[mid];
      float metal = uMatMetal[mid];

      if (uShadeMode == 1) {
        // Keep dark socket interiors readable in joint map
        albedo = (mid == 2) ? vec3(0.12, 0.13, 0.15) : uJointColor;
        rough = 0.56;
        metal = 0.03;
      }

      vec3 N = normalize(vNormal);
      vec3 V = normalize(uCamPos - vWorldPos);

      // 3-point photography lighting calibrated for true linear mid-gray & Solid Black Bandai PVC
      vec3 keyDir  = normalize(vec3(-0.55, 0.85, 0.72));
      vec3 fillDir = normalize(vec3(0.82, 0.32, 0.52));
      vec3 rimDir  = normalize(vec3(0.45, 0.65, -0.82));

      float shadowBias = max(0.0020 * (1.0 - max(dot(N, keyDir), 0.0)), 0.0009);
      float sh = sampleShadow(vShadowCoord, shadowBias);
      float keyVis = mix(0.24, 1.0, sh);

      vec3 col = vec3(0.0);
      col += evalLight(N, V, keyDir, vec3(2.22, 2.20, 2.18) * keyVis, albedo, rough, metal, 0.12);
      col += evalLight(N, V, fillDir, vec3(0.68, 0.72, 0.78), albedo, rough, metal, 0.24);
      col += evalLight(N, V, rimDir, vec3(1.26, 1.30, 1.36), albedo, rough, metal, 0.08);

      float hemi = N.y * 0.5 + 0.5;
      vec3 envAmb = mix(vec3(0.16, 0.17, 0.19), vec3(0.42, 0.44, 0.47), hemi);
      float fres = pow(1.0 - max(dot(N, V), 0.0), 3.8);
      vec3 rimSheen = vec3(0.20, 0.21, 0.23) * fres * (1.0 - rough * 0.45);

      float ao = mix(0.20, 1.0, clamp(vAO, 0.0, 1.0));
      col += (albedo * envAmb + rimSheen) * ao;

      // Subtle height-based floor bounce lift
      col += albedo * vec3(0.04) * smoothstep(0.35, 0.0, vWorldPos.y) * ao;

      vec3 mapped = acesTone(col * 0.88);
      vec3 srgb = pow(mapped, vec3(1.0 / 2.2));
      fragColor = vec4(srgb, 1.0);
    }
  \`;
  const mainProg = createProgram(mainVS, mainFS);
  const mLoc = {
    uModel: gl.getUniformLocation(mainProg, 'uModel'),
    uNormalMat: gl.getUniformLocation(mainProg, 'uNormalMat'),
    uVP: gl.getUniformLocation(mainProg, 'uVP'),
    uLightVP: gl.getUniformLocation(mainProg, 'uLightVP'),
    uCamPos: gl.getUniformLocation(mainProg, 'uCamPos'),
    uShadowMap: gl.getUniformLocation(mainProg, 'uShadowMap'),
    uShadeMode: gl.getUniformLocation(mainProg, 'uShadeMode'),
    uJointColor: gl.getUniformLocation(mainProg, 'uJointColor'),
    uMatColor: gl.getUniformLocation(mainProg, 'uMatColor'),
    uMatRough: gl.getUniformLocation(mainProg, 'uMatRough'),
    uMatMetal: gl.getUniformLocation(mainProg, 'uMatMetal'),
    uIsWire: gl.getUniformLocation(mainProg, 'uIsWire'),
  };

  // ---- Seamless Studio Backdrop + Ground Contact Shadow Shader ----
  const bgVS = \`#version 300 es
    out vec2 vUV;
    void main() {
      vec2 p = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
      vUV = p * 0.5 + 0.5;
      gl_Position = vec4(p, 0.9999, 1.0);
    }
  \`;
  const bgFS = \`#version 300 es
    precision highp float;
    in vec2 vUV;
    out vec4 fragColor;
    void main() {
      // Soft studio sweep mimicking Bandai product photography background
      vec2 d = (vUV - vec2(0.5, 0.44)) * vec2(1.15, 1.0);
      float r = length(d);
      vec3 top = vec3(0.895, 0.900, 0.912);
      vec3 mid = vec3(0.952, 0.955, 0.962);
      vec3 bot = vec3(0.922, 0.926, 0.935);
      vec3 base = mix(bot, mid, smoothstep(0.0, 0.45, vUV.y));
      base = mix(base, top, smoothstep(0.50, 1.0, vUV.y));
      base -= smoothstep(0.35, 1.25, r) * 0.032;
      fragColor = vec4(base, 1.0);
    }
  \`;
  const bgProg = createProgram(bgVS, bgFS);
  const bgVAO = gl.createVertexArray();

  const floorVS = \`#version 300 es
    layout(location=0) in vec3 aPos;
    uniform mat4 uVP;
    uniform mat4 uLightVP;
    out vec3 vWP;
    out vec4 vSC;
    void main() {
      vWP = aPos;
      vSC = uLightVP * vec4(aPos, 1.0);
      gl_Position = uVP * vec4(aPos, 1.0);
    }
  \`;
  const floorFS = \`#version 300 es
    precision highp float;
    in vec3 vWP;
    in vec4 vSC;
    uniform sampler2D uShadowMap;
    out vec4 fragColor;
    float unpackDepth(vec4 rgba) {
      return dot(rgba, vec4(1.0, 1.0/255.0, 1.0/65025.0, 1.0/16581375.0));
    }
    void main() {
      vec3 proj = (vSC.xyz / vSC.w) * 0.5 + 0.5;
      float texel = 1.0 / 2048.0;
      float sh = 0.0;
      for (int x = -2; x <= 2; x++) {
        for (int y = -2; y <= 2; y++) {
          float sd = unpackDepth(texture(uShadowMap, proj.xy + vec2(x, y) * texel * 2.2));
          sh += (proj.z - 0.0012 <= sd) ? 1.0 : 0.0;
        }
      }
      sh /= 25.0;
      float distFade = 1.0 - smoothstep(0.4, 2.2, length(vWP.xz));
      float castAlpha = (1.0 - sh) * 0.24 * distFade;
      float contact = exp(-dot(vWP.xz, vWP.xz) * 7.5) * 0.08;
      float a = clamp(castAlpha + contact, 0.0, 0.34);
      fragColor = vec4(0.18, 0.20, 0.23, a);
    }
  \`;
  const floorProg = createProgram(floorVS, floorFS);
  const fLoc = {
    uVP: gl.getUniformLocation(floorProg, 'uVP'),
    uLightVP: gl.getUniformLocation(floorProg, 'uLightVP'),
    uShadowMap: gl.getUniformLocation(floorProg, 'uShadowMap'),
  };

  // Floor quad
  const floorVAO = gl.createVertexArray();
  gl.bindVertexArray(floorVAO);
  const fVerts = new Float32Array([-3,0,-3,  3,0,-3,  3,0,3,  -3,0,-3,  3,0,3,  -3,0,3]);
  const fBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, fBuf);
  gl.bufferData(gl.ARRAY_BUFFER, fVerts, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  // ---- Upload MeshBuilder to GPU VAO (cached per unique MeshBuilder) ----
  const gpuCache = new Map();
  function uploadMesh(mb) {
    if (gpuCache.has(mb)) return gpuCache.get(mb);
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    const posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mb.positions), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

    const nrmBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, nrmBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mb.normals), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

    const aoBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, aoBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mb.ao), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 0, 0);

    const matBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, matBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mb.matIds), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 0, 0);

    const useU32 = mb.vertexCount > 65535;
    const idxArr = useU32 ? new Uint32Array(mb.indices) : new Uint16Array(mb.indices);
    const idxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idxArr, gl.STATIC_DRAW);

    // Wireframe edge indices
    const wire = [];
    for (let i = 0; i < mb.indices.length; i += 3) {
      const a = mb.indices[i], b = mb.indices[i + 1], c = mb.indices[i + 2];
      wire.push(a, b, b, c, c, a);
    }
    const wireArr = useU32 ? new Uint32Array(wire) : new Uint16Array(wire);
    const wireBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wireBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, wireArr, gl.STATIC_DRAW);

    // Rebind triangle index buffer as default
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    gl.bindVertexArray(null);

    const entry = {
      vao,
      idxBuf,
      wireBuf,
      triCount: mb.indices.length,
      wireCount: wire.length,
      indexType: useU32 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
    };
    gpuCache.set(mb, entry);
    return entry;
  }

  // ---- Material uniform arrays ----
  const matColors = new Float32Array(15);
  const matRough = new Float32Array(5);
  const matMetal = new Float32Array(5);
  MATERIALS.forEach((m, i) => {
    matColors[i * 3 + 0] = m.baseColor[0];
    matColors[i * 3 + 1] = m.baseColor[1];
    matColors[i * 3 + 2] = m.baseColor[2];
    matRough[i] = m.roughness;
    matMetal[i] = m.metallic;
  });

  // ---- Camera presets matching reference photo framing ----
  const CAM_PRESETS = {
    ref:   { az: -15 * DEG2RAD, el: -2 * DEG2RAD,  dist: 3.30, target: [-0.01, 0.82, 0.0] },
    front: { az: 0,             el: 2 * DEG2RAD,   dist: 3.22, target: [0.0,   0.78, 0.0] },
    side:  { az: 88 * DEG2RAD,  el: 2 * DEG2RAD,   dist: 3.10, target: [0.0,   0.78, 0.0] },
    back:  { az: 180 * DEG2RAD, el: 3 * DEG2RAD,   dist: 3.22, target: [0.0,   0.78, 0.0] },
    upper: { az: -12 * DEG2RAD, el: 2 * DEG2RAD,   dist: 1.54, target: [0.03,  1.15, 0.02] },
    legs:  { az: -12 * DEG2RAD, el: -4 * DEG2RAD,  dist: 1.68, target: [0.0,   0.40, 0.0] },
  };

  let state = {
    pose: 'reference',
    finish: 'gray',
    katana: true,
    shade: 0, // 0 clay, 1 joint map, 2 wire
    az: CAM_PRESETS.ref.az,
    el: CAM_PRESETS.ref.el,
    dist: CAM_PRESETS.ref.dist,
    target: CAM_PRESETS.ref.target.slice(),
    fig: null,
  };

  function applyFinish(finish) {
    state.finish = finish;
    if (finish === 'black') {
      // Official Bandai S.H.Figuarts Solid Black Body-kun (satin obsidian plastic)
      matColors[0] = 0.024; matColors[1] = 0.026; matColors[2] = 0.030; matRough[0] = 0.34; matMetal[0] = 0.08;
      matColors[3] = 0.016; matColors[4] = 0.018; matColors[5] = 0.022; matRough[1] = 0.30; matMetal[1] = 0.08;
      matColors[6] = 0.007; matColors[7] = 0.008; matColors[8] = 0.010; matRough[2] = 0.72; matMetal[2] = 0.00;
      matColors[9] = 0.16;  matColors[10] = 0.17; matColors[11] = 0.19; matRough[3] = 0.28; matMetal[3] = 0.36;
      matColors[12] = 0.03; matColors[13] = 0.03; matColors[14] = 0.035; matRough[4] = 0.56; matMetal[4] = 0.10;
    } else {
      MATERIALS.forEach((m, i) => {
        matColors[i * 3 + 0] = m.baseColor[0];
        matColors[i * 3 + 1] = m.baseColor[1];
        matColors[i * 3 + 2] = m.baseColor[2];
        matRough[i] = m.roughness;
        matMetal[i] = m.metallic;
      });
    }
  }

  // Light VP (upper-front-left key casting crisp studio shadows)
  const keyEye = [-1.65, 2.55, 2.15];
  const lightView = m4.lookAt(keyEye, [0, 0.72, 0], [0, 1, 0]);
  const lightProj = m4.ortho(-1.25, 1.25, -1.15, 1.35, 0.4, 7.5);
  const lightVP = m4.multiply(lightProj, lightView);

  function rebuildFigure() {
    state.fig = createBodyKun(state.pose, { showKatana: state.katana });
    for (const n of state.fig.nodes) uploadMesh(n.mesh);
    const s = state.fig.stats;
    document.getElementById('statReadout').textContent =
      s.parts + ' parts · ' + s.triangles.toLocaleString() + ' tris · h=' + s.bodyHeight.toFixed(2);
    renderShadowMap();
    renderThumbnails();
    renderMain();
  }

  function renderShadowMap() {
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFBO);
    gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
    gl.clearColor(1, 1, 1, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.useProgram(shadowProg);
    gl.uniformMatrix4fv(shLoc.uLightVP, false, lightVP);

    for (const n of state.fig.nodes) {
      const g = gpuCache.get(n.mesh);
      gl.uniformMatrix4fv(shLoc.uModel, false, n.worldMatrix);
      gl.bindVertexArray(g.vao);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.idxBuf);
      gl.drawElements(gl.TRIANGLES, g.triCount, g.indexType, 0);
    }
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  function renderScene(width, height, camPreset, shadeOverride = null) {
    gl.viewport(0, 0, width, height);
    gl.clearColor(0.94, 0.945, 0.953, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // 1. Studio backdrop sweep
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(bgProg);
    gl.bindVertexArray(bgVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Camera matrices
    const cp = Math.cos(camPreset.el), sp = Math.sin(camPreset.el);
    const camPos = [
      camPreset.target[0] + Math.sin(camPreset.az) * cp * camPreset.dist,
      camPreset.target[1] + sp * camPreset.dist,
      camPreset.target[2] + Math.cos(camPreset.az) * cp * camPreset.dist,
    ];
    const view = m4.lookAt(camPos, camPreset.target, [0, 1, 0]);
    const proj = m4.perspective(30 * DEG2RAD, width / height, 0.08, 25);
    const vp = m4.multiply(proj, view);

    // 2. Ground shadow overlay
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.useProgram(floorProg);
    gl.uniformMatrix4fv(fLoc.uVP, false, vp);
    gl.uniformMatrix4fv(fLoc.uLightVP, false, lightVP);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, shadowTex);
    gl.uniform1i(fLoc.uShadowMap, 0);
    gl.bindVertexArray(floorVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.depthMask(true);
    gl.disable(gl.BLEND);

    // 3. Body-kun articulated nodes
    const shadeMode = shadeOverride !== null ? shadeOverride : state.shade;
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.useProgram(mainProg);
    gl.uniformMatrix4fv(mLoc.uVP, false, vp);
    gl.uniformMatrix4fv(mLoc.uLightVP, false, lightVP);
    gl.uniform3fv(mLoc.uCamPos, camPos);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, shadowTex);
    gl.uniform1i(mLoc.uShadowMap, 0);
    gl.uniform1i(mLoc.uShadeMode, shadeMode === 2 ? 0 : shadeMode);
    gl.uniform3fv(mLoc.uMatColor, matColors);
    gl.uniform1fv(mLoc.uMatRough, matRough);
    gl.uniform1fv(mLoc.uMatMetal, matMetal);
    gl.uniform1i(mLoc.uIsWire, 0);

    for (const n of state.fig.nodes) {
      const g = gpuCache.get(n.mesh);
      const jc = JOINT_COLORS[n.name] || [0.7, 0.7, 0.72];
      gl.uniform3fv(mLoc.uJointColor, jc);
      gl.uniformMatrix4fv(mLoc.uModel, false, n.worldMatrix);
      gl.uniformMatrix3fv(mLoc.uNormalMat, false, m4.normalMatrix3(n.worldMatrix));
      gl.bindVertexArray(g.vao);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.idxBuf);
      gl.drawElements(gl.TRIANGLES, g.triCount, g.indexType, 0);
    }

    if (shadeMode === 2) {
      gl.uniform1i(mLoc.uIsWire, 1);
      gl.enable(gl.POLYGON_OFFSET_LINE);
      gl.depthFunc(gl.LEQUAL);
      for (const n of state.fig.nodes) {
        const g = gpuCache.get(n.mesh);
        gl.uniformMatrix4fv(mLoc.uModel, false, n.worldMatrix);
        gl.bindVertexArray(g.vao);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.wireBuf);
        gl.drawElements(gl.LINES, g.wireCount, g.indexType, 0);
      }
      gl.depthFunc(gl.LESS);
    }
    gl.bindVertexArray(null);
  }

  function sizeMainCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(300, Math.round(rect.width * dpr));
    const h = Math.max(300, Math.round(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  }

  function renderMain() {
    sizeMainCanvas();
    renderScene(canvas.width, canvas.height, {
      az: state.az,
      el: state.el,
      dist: state.dist,
      target: state.target,
    });
  }

  // Render 4 turntable angle thumbnails synchronously using the same WebGL context
  function renderThumbnails() {
    const tw = 240, th = 220;
    const prevW = canvas.width, prevH = canvas.height;
    canvas.width = tw;
    canvas.height = th;
    const views = [
      { id: 'thumbFront', preset: CAM_PRESETS.front },
      { id: 'thumbSide',  preset: CAM_PRESETS.side },
      { id: 'thumbBack',  preset: CAM_PRESETS.back },
      { id: 'thumbUpper', preset: CAM_PRESETS.upper },
    ];
    for (const v of views) {
      renderScene(tw, th, v.preset, state.shade === 1 ? 1 : 0);
      const img = document.getElementById(v.id);
      if (img) img.src = canvas.toDataURL('image/png');
    }
    canvas.width = prevW;
    canvas.height = prevH;
  }

  // ---- Interactive Controls ----
  let dragging = false, panMode = false, lastX = 0, lastY = 0;
  canvas.addEventListener('pointerdown', (e) => {
    dragging = true;
    panMode = e.shiftKey || e.button === 2;
    lastX = e.clientX;
    lastY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    if (panMode) {
      const s = state.dist * 0.0016;
      const rightX = Math.cos(state.az), rightZ = -Math.sin(state.az);
      state.target[0] -= rightX * dx * s;
      state.target[2] -= rightZ * dx * s;
      state.target[1] += dy * s;
    } else {
      state.az -= dx * 0.0085;
      state.el = clamp(state.el + dy * 0.007, -0.85, 1.32);
    }
    renderMain();
  });
  canvas.addEventListener('pointerup', () => { dragging = false; });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    state.dist = clamp(state.dist * (1 + e.deltaY * 0.001), 0.75, 6.0);
    renderMain();
  }, { passive: false });

  function setActive(groupSel, btn) {
    document.querySelectorAll(groupSel).forEach((el) => el.classList.remove('active'));
    if (btn) btn.classList.add('active');
  }

  document.querySelectorAll('[data-pose]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.pose = btn.dataset.pose;
      state.katana = (state.pose === 'reference' || state.pose === 'action');
      document.getElementById('btnKatana').classList.toggle('active', state.katana);
      setActive('[data-pose]', btn);
      rebuildFigure();
    });
  });

  document.querySelectorAll('[data-finish]').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyFinish(btn.dataset.finish);
      setActive('[data-finish]', btn);
      renderThumbnails();
      renderMain();
    });
  });

  function applyCam(key) {
    const p = CAM_PRESETS[key];
    if (!p) return;
    state.az = p.az;
    state.el = p.el;
    state.dist = p.dist;
    state.target = p.target.slice();
    document.querySelectorAll('[data-cam]').forEach((el) => {
      el.classList.toggle('active', el.dataset.cam === key);
    });
    renderMain();
  }

  document.querySelectorAll('[data-cam]').forEach((btn) => {
    btn.addEventListener('click', () => applyCam(btn.dataset.cam));
  });
  document.querySelectorAll('.thumb-card').forEach((card) => {
    card.addEventListener('click', () => applyCam(card.dataset.thumbCam));
  });

  document.querySelectorAll('[data-shade]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.shade = parseInt(btn.dataset.shade, 10);
      setActive('[data-shade]', btn);
      renderThumbnails();
      renderMain();
    });
  });

  document.getElementById('btnKatana').addEventListener('click', (e) => {
    state.katana = !state.katana;
    e.currentTarget.classList.toggle('active', state.katana);
    rebuildFigure();
  });

  window.addEventListener('resize', renderMain);

  // Initial synchronous build + shadow + 4-angle strip + main viewport
  try {
    rebuildFigure();
  } catch (e) {
    showErr(e && e.stack ? e.stack : String(e));
  }
})();
`;

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Male Body-kun (S.H.Figuarts Gray Ver.) — 3D Studio Preview</title>
<style>
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    font-family: var(--font-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif);
    color: var(--foreground, #1e2228);
  }
  .wrap {
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .viewport {
    position: relative;
    width: 100%;
    height: 510px;
    border-radius: var(--radius, 10px);
    overflow: hidden;
    border: 1px solid var(--border, #d6dae0);
    background: #f0f1f4;
  }
  #studioCanvas {
    width: 100%;
    height: 100%;
    display: block;
    cursor: grab;
    touch-action: none;
  }
  #studioCanvas:active { cursor: grabbing; }
  .hud-hint {
    position: absolute;
    left: 10px;
    bottom: 8px;
    font-size: 11px;
    color: #555c66;
    background: rgba(255,255,255,0.72);
    backdrop-filter: blur(4px);
    padding: 3px 8px;
    border-radius: 6px;
    pointer-events: none;
  }
  .hud-stat {
    position: absolute;
    right: 10px;
    bottom: 8px;
    font-size: 11px;
    font-family: var(--font-mono, ui-monospace, monospace);
    color: #4b525c;
    background: rgba(255,255,255,0.72);
    backdrop-filter: blur(4px);
    padding: 3px 8px;
    border-radius: 6px;
    pointer-events: none;
  }
  .controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 6px 8px;
    border-radius: var(--radius, 8px);
    border: 1px solid var(--border, #d6dae0);
    background: var(--card, #f7f8fa);
  }
  .ctrl-group {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-wrap: wrap;
  }
  button.pill {
    appearance: none;
    border: 1px solid var(--border, #cdd2d9);
    background: transparent;
    color: var(--foreground, #23272e);
    font-size: 11px;
    font-weight: 500;
    padding: 3px 8px;
    border-radius: 6px;
    cursor: pointer;
    line-height: 1.4;
  }
  button.pill:hover {
    background: var(--secondary, #e9ecf0);
  }
  button.pill.active {
    background: var(--primary, #2b303a);
    color: var(--primary-foreground, #ffffff);
    border-color: var(--primary, #2b303a);
  }
  .thumbs {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 8px;
  }
  .thumb-card {
    position: relative;
    height: 148px;
    border-radius: var(--radius, 8px);
    overflow: hidden;
    border: 1px solid var(--border, #d6dae0);
    background: #eff1f4;
    cursor: pointer;
    padding: 0;
  }
  .thumb-card img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
  .thumb-label {
    position: absolute;
    left: 6px;
    bottom: 5px;
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.02em;
    color: #3f4650;
    background: rgba(255,255,255,0.78);
    padding: 1px 6px;
    border-radius: 4px;
  }
  #errBox {
    display: none;
    color: #b91c1c;
    background: #fef2f2;
    border: 1px solid #fecaca;
    padding: 8px 10px;
    border-radius: 6px;
    font-size: 11px;
    white-space: pre-wrap;
    font-family: var(--font-mono, monospace);
  }
</style>
</head>
<body>
<div class="wrap">
  <div id="errBox"></div>
  <div class="viewport">
    <canvas id="studioCanvas" width="712" height="510"></canvas>
    <div class="hud-hint">Drag to orbit · Scroll to zoom · Shift-drag to pan</div>
    <div class="hud-stat" id="statReadout">loading...</div>
  </div>
  <div class="controls">
    <div class="ctrl-group">
      <button class="pill active" data-pose="reference">Reference</button>
      <button class="pill" data-pose="standing">Standing</button>
      <button class="pill" data-pose="apose">A-Pose</button>
      <button class="pill" data-pose="action">Guard</button>
      <button class="pill active" id="btnKatana">Katana</button>
    </div>
    <div class="ctrl-group">
      <button class="pill active" data-finish="gray">Gray</button>
      <button class="pill" data-finish="black">Black</button>
    </div>
    <div class="ctrl-group">
      <button class="pill active" data-cam="ref">Ref</button>
      <button class="pill" data-cam="front">Front</button>
      <button class="pill" data-cam="side">Side</button>
      <button class="pill" data-cam="back">Back</button>
      <button class="pill" data-cam="upper">Upper</button>
      <button class="pill" data-cam="legs">Legs</button>
    </div>
    <div class="ctrl-group">
      <button class="pill active" data-shade="0">Clay</button>
      <button class="pill" data-shade="1">Joints</button>
      <button class="pill" data-shade="2">Wire</button>
    </div>
  </div>
  <div class="thumbs">
    <button class="thumb-card" data-thumb-cam="front" type="button"><img id="thumbFront" alt="Front view"><span class="thumb-label">Front</span></button>
    <button class="thumb-card" data-thumb-cam="side" type="button"><img id="thumbSide" alt="Side view"><span class="thumb-label">Side</span></button>
    <button class="thumb-card" data-thumb-cam="back" type="button"><img id="thumbBack" alt="Back view"><span class="thumb-label">Back</span></button>
    <button class="thumb-card" data-thumb-cam="upper" type="button"><img id="thumbUpper" alt="Upper body close-up"><span class="thumb-label">Upper Body</span></button>
  </div>
</div>
<script>
${mathSrc}
${sculptSrc}
${bodyKunSrc}
${viewerScript}
</script>
</body>
</html>
`;

const outPath = join(ROOT, 'preview.html');
writeFileSync(outPath, html, 'utf8');
console.log(`Built preview.html (${(Buffer.byteLength(html, 'utf8') / 1024).toFixed(1)} KB)`);
