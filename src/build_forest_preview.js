// Bundles src/math.js, src/forest.js, and a photo-grade WebGL2 PBR + alpha-cutout foliage
// + high-contrast fog + 12-step IGN volumetric god-ray renderer into forest-preview.html.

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
const forestSrc = stripImportsExports(readFileSync(join(ROOT, 'src', 'forest.js'), 'utf8'));

const viewerScript = `
(function () {
  const errBox = document.getElementById('errBox');
  function showErr(msg) {
    errBox.textContent = msg;
    errBox.style.display = 'block';
    console.error(msg);
  }

  const canvas = document.getElementById('forestCanvas');
  const gl = canvas.getContext('webgl2', {
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  });
  if (!gl) { showErr('WebGL2 unavailable.'); return; }

  function compileShader(type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      throw new Error('Shader error: ' + gl.getShaderInfoLog(sh));
    }
    return sh;
  }
  function createProgram(vs, fs) {
    const p = gl.createProgram();
    gl.attachShader(p, compileShader(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, compileShader(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error('Link error: ' + gl.getProgramInfoLog(p));
    }
    return p;
  }

  // Shared GLSL procedural foliage alpha-cutout helper (pine needles, serrated ferns, lacy canopy leaves!)
  const ALPHA_GLSL = \`
    float aHash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
    }
    float alphaCut(int matId, vec2 uv, vec3 wp) {
      if (matId == 3) {
        // Feathery spruce twig + fine angled radiating pine needles
        float du = abs(uv.x - 0.5) * 2.0; // 0 at stem, 1 at outer edge
        float stem = step(du, 0.055) * (1.0 - smoothstep(0.88, 1.0, uv.y));
        float env = sin(clamp(uv.y, 0.0, 1.0) * 3.14159 * 0.92 + 0.12);
        // Diagonal radiating needle comb (~42 deg angle)
        float diag = uv.y * 28.0 - du * 7.2;
        float needleIdx = floor(diag);
        float fracN = fract(diag);
        float jitter = aHash(vec2(needleIdx, floor(wp.x * 3.0 + wp.z * 3.0)));
        float nLen = env * (0.68 + 0.30 * jitter);
        float comb = step(du, nLen) * step(0.18, fracN) * step(fracN, 0.68);
        return max(stem, comb);
      } else if (matId == 5) {
        // Arching bipinnate woodland fern: slender rachis + 18 pairs of serrated tapering leaflets!
        float du = abs(uv.x - 0.5) * 2.0;
        float stem = step(du, 0.032) * (1.0 - smoothstep(0.92, 1.0, uv.y));
        float env = sin(pow(clamp(uv.y, 0.0, 1.0), 0.72) * 3.14159);
        float pCoord = uv.y * 18.0 - du * 2.8;
        float pFrac = fract(pCoord);
        float pShape = sin(clamp(pFrac, 0.0, 1.0) * 3.14159);
        // Serration along each leaflet
        float serrate = 0.86 + 0.14 * sin(du * 26.0);
        float leaflet = step(du, env * serrate) * step(0.24, pShape);
        return max(stem, leaflet);
      } else if (matId == 4) {
        // Lacy cluster of 7 overlapping ovate woodland leaves per spray card
        float hit = 0.0;
        vec2 centers[7] = vec2[7](
          vec2(0.50, 0.52), vec2(0.26, 0.34), vec2(0.74, 0.38),
          vec2(0.32, 0.72), vec2(0.70, 0.70), vec2(0.50, 0.22), vec2(0.52, 0.84)
        );
        for (int i = 0; i < 7; i++) {
          vec2 d = (uv - centers[i]) * vec2(3.6, 3.0);
          float r = length(d) - 0.08 * sin(atan(d.y, d.x) * 3.0);
          if (r < 0.62) hit = 1.0;
        }
        return hit;
      }
      return 1.0;
    }
  \`;

  // ---- RGBA8-packed 2048x2048 Shadow Map WITH Alpha Cutout! ----
  const SHADOW_SIZE = 2048;
  const shadowVS = \`#version 300 es
    layout(location=0) in vec3 aPos;
    layout(location=2) in vec2 aUV;
    uniform mat4 uLightVP;
    out vec2 vUV;
    out vec3 vWP;
    void main() {
      vUV = aUV;
      vWP = aPos;
      gl_Position = uLightVP * vec4(aPos, 1.0);
    }
  \`;
  const shadowFS = \`#version 300 es
    precision highp float;
    in vec2 vUV;
    in vec3 vWP;
    uniform int uMatId;
    out vec4 fragColor;
    \${ALPHA_GLSL}
    void main() {
      if (alphaCut(uMatId, vUV, vWP) < 0.5) discard;
      const vec4 bs = vec4(1.0, 255.0, 65025.0, 16581375.0);
      const vec4 bm = vec4(1.0/255.0, 1.0/255.0, 1.0/255.0, 0.0);
      vec4 c = fract(gl_FragCoord.z * bs);
      c -= c.xxyz * bm;
      fragColor = c;
    }
  \`;
  const shadowProg = createProgram(shadowVS, shadowFS);
  const shLoc = {
    uLightVP: gl.getUniformLocation(shadowProg, 'uLightVP'),
    uMatId: gl.getUniformLocation(shadowProg, 'uMatId'),
  };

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
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  // ---- Luminous Overcast Misty Forest Sky Dome ----
  const skyVS = \`#version 300 es
    out vec2 vNDC;
    void main() {
      vec2 p = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
      vNDC = p;
      gl_Position = vec4(p, 0.9999, 1.0);
    }
  \`;
  const skyFS = \`#version 300 es
    precision highp float;
    in vec2 vNDC;
    uniform mat4 uInvVP;
    uniform vec3 uCamPos;
    uniform vec3 uLightDir;
    uniform vec3 uFogCol;
    uniform vec3 uSkyTop;
    uniform vec3 uGlowCol;
    uniform float uGodRay;
    out vec4 fragColor;
    vec3 aces(vec3 x) { return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }
    void main() {
      vec4 far = uInvVP * vec4(vNDC, 1.0, 1.0);
      vec3 rd = normalize(far.xyz / far.w - uCamPos);
      float h = clamp(rd.y * 0.5 + 0.5, 0.0, 1.0);
      vec3 col = mix(uFogCol * 0.88, uSkyTop, smoothstep(0.42, 0.92, h));
      float mu = max(dot(rd, normalize(uLightDir)), 0.0);
      float mie = pow(mu, 4.0) * 0.72 + pow(mu, 20.0) * 1.15;
      col += uGlowCol * mie * (0.55 + 0.50 * uGodRay);
      col = aces(col);
      fragColor = vec4(pow(col, vec3(1.0 / 2.2)), 1.0);
    }
  \`;
  const skyProg = createProgram(skyVS, skyFS);
  const skyLoc = {
    uInvVP: gl.getUniformLocation(skyProg, 'uInvVP'),
    uCamPos: gl.getUniformLocation(skyProg, 'uCamPos'),
    uLightDir: gl.getUniformLocation(skyProg, 'uLightDir'),
    uFogCol: gl.getUniformLocation(skyProg, 'uFogCol'),
    uSkyTop: gl.getUniformLocation(skyProg, 'uSkyTop'),
    uGlowCol: gl.getUniformLocation(skyProg, 'uGlowCol'),
    uGodRay: gl.getUniformLocation(skyProg, 'uGodRay'),
  };
  const skyVAO = gl.createVertexArray();

  // ---- Main Procedural PBR + Alpha-Cutout + High-Contrast Fog + 12-Step IGN God-Rays ----
  const mainVS = \`#version 300 es
    layout(location=0) in vec3 aPos;
    layout(location=1) in vec3 aNorm;
    layout(location=2) in vec2 aUV;
    layout(location=3) in float aAO;
    uniform mat4 uVP;
    uniform mat4 uLightVP;
    out vec3 vWP;
    out vec3 vN;
    out vec2 vUV;
    out float vAO;
    out vec4 vSC;
    void main() {
      vWP = aPos;
      vN = aNorm;
      vUV = aUV;
      vAO = aAO;
      vSC = uLightVP * vec4(aPos, 1.0);
      gl_Position = uVP * vec4(aPos, 1.0);
    }
  \`;

  const mainFS = \`#version 300 es
    precision highp float;

    in vec3 vWP;
    in vec3 vN;
    in vec2 vUV;
    in float vAO;
    in vec4 vSC;

    uniform int uMatId;
    uniform int uShadeMode;
    uniform float uGodRay;
    uniform float uFogDensity;
    uniform float uFogStart;
    uniform vec3 uCamPos;
    uniform vec3 uLightDir;
    uniform vec3 uKeyCol;
    uniform vec3 uFogCol;
    uniform vec3 uGlowCol;
    uniform vec3 uAmbCol;
    uniform mat4 uLightVP;
    uniform sampler2D uShadowMap;

    out vec4 fragColor;

    \${ALPHA_GLSL}

    float hash31(vec3 p) {
      p = fract(p * 0.1031);
      p += dot(p, p.yzx + 33.33);
      return fract((p.x + p.y) * p.z);
    }
    float n3(vec3 x) {
      vec3 i = floor(x), f = fract(x);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(mix(hash31(i+vec3(0,0,0)), hash31(i+vec3(1,0,0)), f.x),
            mix(hash31(i+vec3(0,1,0)), hash31(i+vec3(1,1,0)), f.x), f.y),
        mix(mix(hash31(i+vec3(0,0,1)), hash31(i+vec3(1,0,1)), f.x),
            mix(hash31(i+vec3(0,1,1)), hash31(i+vec3(1,1,1)), f.x), f.y),
        f.z
      );
    }
    float fbm(vec3 p) {
      float v = 0.0, a = 0.5;
      for (int i = 0; i < 4; i++) {
        v += a * n3(p);
        p = p * 2.08 + 13.7;
        a *= 0.5;
      }
      return v;
    }

    float unpackD(vec4 c) {
      return dot(c, vec4(1.0, 1.0/255.0, 65025.0/4228250625.0, 1.0/16581375.0));
    }
    float unpackDepth(vec4 c) {
      return dot(c, vec4(1.0, 1.0/255.0, 1.0/65025.0, 1.0/16581375.0));
    }

    float shadowSample(vec3 wp) {
      vec4 sc = uLightVP * vec4(wp, 1.0);
      vec3 proj = (sc.xyz / sc.w) * 0.5 + 0.5;
      if (proj.x < 0.0 || proj.x > 1.0 || proj.y < 0.0 || proj.y > 1.0 || proj.z > 1.0) return 1.0;
      return (proj.z - 0.0024 <= unpackDepth(texture(uShadowMap, proj.xy))) ? 1.0 : 0.0;
    }

    float shadowPCF(vec4 sc, float bias) {
      vec3 proj = (sc.xyz / sc.w) * 0.5 + 0.5;
      if (proj.x < 0.0 || proj.x > 1.0 || proj.y < 0.0 || proj.y > 1.0 || proj.z > 1.0) return 1.0;
      float t = 1.0 / 2048.0, s = 0.0;
      for (int x = -1; x <= 1; x++) {
        for (int y = -1; y <= 1; y++) {
          s += (proj.z - bias <= unpackDepth(texture(uShadowMap, proj.xy + vec2(x, y) * t * 1.4))) ? 1.0 : 0.0;
        }
      }
      return s / 9.0;
    }

    // Smooth Interleaved Gradient Noise (zero blocky grid artifacts!)
    float ign(vec2 p) {
      return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
    }

    vec3 aces(vec3 x) { return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }

    void main() {
      if (alphaCut(uMatId, vUV, vWP) < 0.5) discard;

      vec3 N = normalize(vN);
      if (!gl_FrontFacing) N = -N;
      vec3 V = normalize(uCamPos - vWP);
      vec3 L = normalize(uLightDir);
      float dist = length(uCamPos - vWP);

      vec3 albedo = vec3(0.03);
      float rough = 0.85;
      float sss = 0.0;
      vec3 np = vWP;

      if (uShadeMode == 1) {
        albedo = vec3(0.28, 0.29, 0.30);
        rough = 0.72;
      } else if (uMatId == 0) {
        // Scaly dark wet conifer bark + crisp high-contrast silvery-sage crustose lichen specks!
        float plate = fbm(vec3(np.x * 15.0, np.y * 2.2, np.z * 15.0));
        float fissure = smoothstep(0.22, 0.76, plate);
        float fine = n3(vec3(np.x * 42.0, np.y * 14.0, np.z * 42.0));
        float lichN = fbm(vec3(np.x * 8.5, np.y * 6.5, np.z * 8.5));
        float lichen = smoothstep(0.55, 0.70, lichN) * smoothstep(0.32, 0.76, fine);
        float mossBase = smoothstep(1.9, 0.08, np.y) * smoothstep(0.42, 0.70, fbm(np * 3.8));

        // Slight lift on bark fissure ridges + crisp crustose lichen flecks (matches Image 1 hero trunks!)
        vec3 darkBark = vec3(0.015, 0.013, 0.012);
        vec3 ridgeBark = vec3(0.052, 0.046, 0.041);
        albedo = mix(darkBark, ridgeBark, fissure);
        albedo = mix(albedo, vec3(0.28, 0.30, 0.255), lichen * 0.90);
        albedo = mix(albedo, vec3(0.026, 0.062, 0.022), mossBase * 0.72);
        // Screen-space derivative bump for razor-sharp bark crevices at any zoom
        float h = fissure * 0.7 + fine * 0.3;
        vec3 dx = dFdx(np), dy = dFdy(np);
        vec3 r1 = cross(dy, N), r2 = cross(N, dx);
        float det = dot(dx, r1);
        if (abs(det) > 1e-6) {
          vec3 surfGrad = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
          N = normalize(abs(det) * N - surfGrad * 1.45);
        }
        rough = mix(0.90, 0.68, mossBase * 0.4 + lichen * 0.3);
      } else if (uMatId == 1) {
        // Sunken damp dark-brown earth + fallen wet autumn leaf specks -> lush dark emerald moss banks
        float trailMask = vUV.x;
        float leaf = fbm(np * 5.2);
        float speck = n3(np * 22.0);
        float mossN = fbm(np * 2.6 + 4.1);
        vec3 mud = mix(vec3(0.012, 0.008, 0.005), vec3(0.052, 0.030, 0.018), smoothstep(0.42, 0.78, leaf));
        mud += vec3(0.032, 0.018, 0.009) * smoothstep(0.72, 0.90, speck);
        vec3 moss = mix(vec3(0.010, 0.034, 0.013), vec3(0.028, 0.088, 0.030), smoothstep(0.28, 0.78, mossN));
        albedo = mix(mud, moss, smoothstep(0.18, 0.74, trailMask + (leaf - 0.5) * 0.30));
        rough = mix(0.52, 0.90, trailMask);
      } else if (uMatId == 2) {
        // Smooth-shaded craggy wet dark basalt boulder + tufted olive-emerald moss blanket on top
        float rockN = fbm(np * 4.8);
        float speck = n3(np * 28.0);
        float mossCap = smoothstep(0.36, 0.74, N.y + (rockN - 0.5) * 0.48);
        vec3 basalt = mix(vec3(0.018, 0.019, 0.021), vec3(0.056, 0.058, 0.057), smoothstep(0.28, 0.78, rockN));
        basalt += vec3(0.055, 0.058, 0.050) * smoothstep(0.76, 0.92, speck) * 0.48;
        vec3 moss = mix(vec3(0.018, 0.048, 0.018), vec3(0.048, 0.095, 0.030), speck);
        albedo = mix(basalt, moss, mossCap * 0.85);
        float h = rockN * 0.7 + speck * 0.3;
        vec3 dx = dFdx(np), dy = dFdy(np);
        vec3 r1 = cross(dy, N), r2 = cross(N, dx);
        float det = dot(dx, r1);
        if (abs(det) > 1e-6) {
          vec3 surfGrad = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
          N = normalize(abs(det) * N - surfGrad * 1.15);
        }
        rough = mix(0.60, 0.90, mossCap);
      } else if (uMatId == 3) {
        // Dark olive-pine spruce needles with subtle warm rusty-amber tips (exact Image 1 bough color!)
        float nf = fbm(np * 7.5);
        float du = abs(vUV.x - 0.5) * 2.0;
        vec3 core = vec3(0.018, 0.014, 0.009);
        vec3 deepPine = vec3(0.018, 0.036, 0.014);
        vec3 oliveAmber = vec3(0.098, 0.074, 0.022);
        vec3 needleCol = mix(deepPine, oliveAmber, smoothstep(0.22, 0.88, du) * (0.45 + 0.50 * nf));
        albedo = mix(core, needleCol, smoothstep(0.04, 0.14, du));
        rough = 0.72;
        sss = 0.65;
      } else if (uMatId == 4) {
        float lf = fbm(np * 4.2);
        albedo = mix(vec3(0.012, 0.036, 0.016), vec3(0.038, 0.082, 0.032), lf);
        rough = 0.68;
        sss = 0.72;
      } else if (uMatId == 5 || uMatId == 7) {
        // Rich dark woodland emerald fern fronds (moody, never neon)
        float ff = fbm(np * 5.8);
        float tip = smoothstep(0.18, 0.95, vUV.y);
        albedo = mix(vec3(0.012, 0.048, 0.018), vec3(0.036, 0.128, 0.042), tip * (0.55 + 0.45 * ff));
        rough = 0.60;
        sss = 0.80;
      } else {
        // Deep wet obsidian-umber gnarled bark & brittle dead twigs (Image 2!)
        float bf = fbm(vec3(np.x * 10.0, np.y * 4.0, np.z * 10.0));
        float wetMoss = smoothstep(0.46, 0.86, N.y + (bf - 0.5) * 0.35);
        albedo = mix(vec3(0.008, 0.009, 0.008), vec3(0.026, 0.024, 0.022), bf);
        albedo = mix(albedo, vec3(0.020, 0.048, 0.020), wetMoss * 0.52);
        rough = mix(0.72, 0.48, smoothstep(0.5, 0.8, bf));
      }

      float sh = shadowPCF(vSC, max(0.0028 * (1.0 - max(dot(N, L), 0.0)), 0.0012));
      float NoL = max(dot(N, L), 0.0);
      float NoV = max(dot(N, V), 0.0);
      vec3 H = normalize(V + L);
      float spec = pow(max(dot(N, H), 0.0), mix(56.0, 10.0, rough)) * (1.0 - rough) * 0.42;
      float backLit = pow(max(dot(V, -L), 0.0), 3.0) * sss;

      float hemi = N.y * 0.5 + 0.5;
      float envScale = mix(0.28, 1.25, hemi);
      vec3 envAmb = uAmbCol * envScale;
      float ao = mix(0.18, 1.0, clamp(vAO, 0.0, 1.0));

      vec3 col = albedo * envAmb * ao;
      col += (albedo * NoL + vec3(spec) * NoL) * uKeyCol * mix(0.12, 1.0, sh);
      col += albedo * vec3(1.18, 1.44, 0.94) * backLit * (0.45 + 0.55 * sh) * 1.05;

      // Crisp wet rim edge separating near-black foreground trunks & twigs from silver mist
      float rim = pow(1.0 - NoV, 3.4) * (0.18 + 0.60 * max(dot(V, L), 0.0));
      col += uGlowCol * rim * (1.0 - rough * 0.50) * 0.44 * ao;

      // High-contrast depth fog starting past foreground so hero dark silhouettes stay razor sharp!
      float fogDist = max(0.0, dist - uFogStart);
      float heightFactor = exp(-max(0.0, vWP.y + 0.2) * 0.24);
      float fogAmt = 1.0 - exp(-fogDist * (uFogDensity * (1.0 + 0.62 * heightFactor)));
      fogAmt = clamp(fogAmt, 0.0, 0.95);
      float mu = max(dot(-V, L), 0.0);
      float mie = pow(mu, 4.0) * 0.68 + pow(mu, 16.0) * 0.80;
      vec3 fogColor = mix(uFogCol, uGlowCol, clamp(mie * 0.85, 0.0, 0.92));
      col = mix(col, fogColor, fogAmt);

      // 12-step silky Interleaved Gradient Noise volumetric shadow-map god-rays
      if (uGodRay > 0.01) {
        float marchDist = min(dist, 24.0);
        float jitter = ign(gl_FragCoord.xy);
        float rayAccum = 0.0;
        vec3 stepVec = (-V) * (marchDist / 12.0);
        vec3 p = uCamPos + stepVec * jitter;
        for (int i = 0; i < 12; i++) {
          float lit = shadowSample(p);
          float hFade = exp(-max(0.0, p.y - 1.5) * 0.12);
          rayAccum += lit * hFade;
          p += stepVec;
        }
        float phase = 0.28 + 0.72 * pow(mu, 3.0);
        col += uGlowCol * (rayAccum / 12.0) * (marchDist / 24.0) * phase * uGodRay * 0.34;
      }

      col = aces(col * 0.98);
      fragColor = vec4(pow(col, vec3(1.0 / 2.2)), 1.0);
    }
  \`;
  const mainProg = createProgram(mainVS, mainFS);
  const mLoc = {
    uVP: gl.getUniformLocation(mainProg, 'uVP'),
    uLightVP: gl.getUniformLocation(mainProg, 'uLightVP'),
    uMatId: gl.getUniformLocation(mainProg, 'uMatId'),
    uShadeMode: gl.getUniformLocation(mainProg, 'uShadeMode'),
    uGodRay: gl.getUniformLocation(mainProg, 'uGodRay'),
    uFogDensity: gl.getUniformLocation(mainProg, 'uFogDensity'),
    uFogStart: gl.getUniformLocation(mainProg, 'uFogStart'),
    uCamPos: gl.getUniformLocation(mainProg, 'uCamPos'),
    uLightDir: gl.getUniformLocation(mainProg, 'uLightDir'),
    uKeyCol: gl.getUniformLocation(mainProg, 'uKeyCol'),
    uFogCol: gl.getUniformLocation(mainProg, 'uFogCol'),
    uGlowCol: gl.getUniformLocation(mainProg, 'uGlowCol'),
    uAmbCol: gl.getUniformLocation(mainProg, 'uAmbCol'),
    uShadowMap: gl.getUniformLocation(mainProg, 'uShadowMap'),
  };

  // ---- Build Scene & Upload GPU VAOs ----
  const scene = createDarkForest();
  const gpuMeshes = scene.meshes.map((m) => {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const makeBuf = (arr, loc, comps) => {
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, comps, gl.FLOAT, false, 0, 0);
    };
    makeBuf(m.positions, 0, 3);
    makeBuf(m.normals, 1, 3);
    makeBuf(m.uvs, 2, 2);
    makeBuf(m.ao, 3, 1);
    const u32 = m.vertexCount > 65535;
    const idxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, u32 ? new Uint32Array(m.indices) : new Uint16Array(m.indices), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { name: m.name, matId: m.matId, doubleSided: m.doubleSided, vao, idxBuf, count: m.indices.length, idxType: u32 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT };
  });

  // High-contrast atmospheric mood presets
  const MOODS = {
    mist: {
      fogCol: [0.22, 0.25, 0.245],
      skyTop: [0.58, 0.64, 0.62],
      glowCol: [0.88, 0.94, 0.91],
      keyCol: [2.05, 2.15, 2.08],
      ambCol: [0.16, 0.20, 0.19],
      fogDensity: 0.095,
      fogStart: 3.2,
    },
    twilight: {
      fogCol: [0.06, 0.09, 0.13],
      skyTop: [0.16, 0.22, 0.30],
      glowCol: [0.36, 0.50, 0.66],
      keyCol: [1.15, 1.38, 1.75],
      ambCol: [0.10, 0.14, 0.22],
      fogDensity: 0.105,
      fogStart: 2.8,
    },
    dawn: {
      fogCol: [0.30, 0.31, 0.29],
      skyTop: [0.68, 0.70, 0.64],
      glowCol: [1.05, 0.98, 0.84],
      keyCol: [2.45, 2.28, 1.98],
      ambCol: [0.22, 0.24, 0.21],
      fogDensity: 0.082,
      fogStart: 3.5,
    },
  };

  // Exact photographic camera presets matching BOTH reference images
  const CAM_PRESETS = {
    deep:     { eye: [0.18, 1.50, 7.2],   target: [-0.25, 2.35, -6.2], fov: 42 },
    trunks:   { eye: [0.42, 2.10, 4.9],   target: [-2.18, 2.50, -2.0], fov: 33 },
    trail:    { eye: [0.22, 1.15, 6.2],   target: [-0.15, 3.25, -9.8], fov: 48 },
    canopy:   { eye: [0.05, 1.55, 3.8],   target: [0.85, 10.2, -9.2],  fov: 54 },
    overview: { eye: [9.4, 8.8, 12.2],    target: [-0.4, 2.6, -5.2],   fov: 44 },
  };

  const lightEye = [5.5, 22.0, -14.0];
  const lightTarget = [0.0, 2.0, -4.0];
  const lightDir = v3.norm(v3.sub(lightEye, lightTarget));
  const lightVP = m4.multiply(
    m4.ortho(-14, 14, -14, 14, 2, 46),
    m4.lookAt(lightEye, lightTarget, [0, 1, 0])
  );

  // Build shadow map with alpha cutout!
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFBO);
  gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
  gl.clearColor(1, 1, 1, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST);
  gl.disable(gl.CULL_FACE);
  gl.useProgram(shadowProg);
  gl.uniformMatrix4fv(shLoc.uLightVP, false, lightVP);
  for (const g of gpuMeshes) {
    gl.uniform1i(shLoc.uMatId, g.matId);
    gl.bindVertexArray(g.vao);
    gl.drawElements(gl.TRIANGLES, g.count, g.idxType, 0);
  }
  gl.bindVertexArray(null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  let state = {
    cam: 'deep', mood: 'mist', godRay: 1.0, shade: 0,
    eye: CAM_PRESETS.deep.eye.slice(), target: CAM_PRESETS.deep.target.slice(), fov: CAM_PRESETS.deep.fov,
  };

  function invertMat4(m) {
    const out = new Float32Array(16);
    const a00=m[0],a01=m[1],a02=m[2],a03=m[3],a10=m[4],a11=m[5],a12=m[6],a13=m[7];
    const a20=m[8],a21=m[9],a22=m[10],a23=m[11],a30=m[12],a31=m[13],a32=m[14],a33=m[15];
    const b00=a00*a11-a01*a10,b01=a00*a12-a02*a10,b02=a00*a13-a03*a10;
    const b03=a01*a12-a02*a11,b04=a01*a13-a03*a11,b05=a02*a13-a03*a12;
    const b06=a20*a31-a21*a30,b07=a20*a32-a22*a30,b08=a20*a33-a23*a30;
    const b09=a21*a32-a22*a31,b10=a21*a33-a23*a31,b11=a22*a33-a23*a32;
    let det = b00*b11-b01*b10+b02*b09+b03*b08-b04*b07+b05*b06;
    if (Math.abs(det) < 1e-12) return m4.identity();
    det = 1/det;
    out[0]=(a11*b11-a12*b10+a13*b09)*det; out[1]=(a02*b10-a01*b11-a03*b09)*det;
    out[2]=(a31*b05-a32*b04+a33*b03)*det; out[3]=(a22*b04-a21*b05-a23*b03)*det;
    out[4]=(a12*b08-a10*b11-a13*b07)*det; out[5]=(a00*b11-a02*b08+a03*b07)*det;
    out[6]=(a32*b02-a30*b05-a33*b01)*det; out[7]=(a20*b05-a22*b02+a23*b01)*det;
    out[8]=(a10*b10-a11*b08+a13*b06)*det; out[9]=(a01*b08-a00*b10-a03*b06)*det;
    out[10]=(a30*b04-a31*b02+a33*b00)*det; out[11]=(a21*b02-a20*b04-a23*b00)*det;
    out[12]=(a11*b07-a10*b09-a12*b06)*det; out[13]=(a00*b09-a01*b07+a02*b06)*det;
    out[14]=(a31*b01-a30*b03-a32*b00)*det; out[15]=(a20*b03-a21*b01+a22*b00)*det;
    return out;
  }

  function renderView(w, h, eye, target, fov, shadeOverride = null) {
    const mood = MOODS[state.mood];
    const vp = m4.multiply(m4.perspective(fov * DEG2RAD, w / h, 0.12, 85), m4.lookAt(eye, target, [0, 1, 0]));
    const invVP = invertMat4(vp);
    gl.viewport(0, 0, w, h);
    gl.clearColor(mood.fogCol[0], mood.fogCol[1], mood.fogCol[2], 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    gl.useProgram(skyProg);
    gl.uniformMatrix4fv(skyLoc.uInvVP, false, invVP);
    gl.uniform3fv(skyLoc.uCamPos, eye);
    gl.uniform3fv(skyLoc.uLightDir, lightDir);
    gl.uniform3fv(skyLoc.uFogCol, mood.fogCol);
    gl.uniform3fv(skyLoc.uSkyTop, mood.skyTop);
    gl.uniform3fv(skyLoc.uGlowCol, mood.glowCol);
    gl.uniform1f(skyLoc.uGodRay, state.godRay);
    gl.bindVertexArray(skyVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(mainProg);
    gl.uniformMatrix4fv(mLoc.uVP, false, vp);
    gl.uniformMatrix4fv(mLoc.uLightVP, false, lightVP);
    gl.uniform1i(mLoc.uShadeMode, shadeOverride !== null ? shadeOverride : state.shade);
    gl.uniform1f(mLoc.uGodRay, state.godRay);
    gl.uniform1f(mLoc.uFogDensity, mood.fogDensity);
    gl.uniform1f(mLoc.uFogStart, mood.fogStart);
    gl.uniform3fv(mLoc.uCamPos, eye);
    gl.uniform3fv(mLoc.uLightDir, lightDir);
    gl.uniform3fv(mLoc.uKeyCol, mood.keyCol);
    gl.uniform3fv(mLoc.uFogCol, mood.fogCol);
    gl.uniform3fv(mLoc.uGlowCol, mood.glowCol);
    gl.uniform3fv(mLoc.uAmbCol, mood.ambCol);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, shadowTex);
    gl.uniform1i(mLoc.uShadowMap, 0);

    for (const g of gpuMeshes) {
      if (g.doubleSided) gl.disable(gl.CULL_FACE);
      else { gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); }
      gl.uniform1i(mLoc.uMatId, g.matId);
      gl.bindVertexArray(g.vao);
      gl.drawElements(gl.TRIANGLES, g.count, g.idxType, 0);
    }
    gl.bindVertexArray(null);
  }

  function sizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const r = canvas.getBoundingClientRect();
    const w = Math.max(300, Math.round(r.width * dpr));
    const h = Math.max(260, Math.round(r.height * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }
  function renderMain() { sizeCanvas(); renderView(canvas.width, canvas.height, state.eye, state.target, state.fov); }
  function renderThumbs() {
    const tw = 240, th = 190, pw = canvas.width, ph = canvas.height;
    canvas.width = tw; canvas.height = th;
    for (const [id, p] of [['thumbTrunks', CAM_PRESETS.trunks], ['thumbTrail', CAM_PRESETS.trail], ['thumbCanopy', CAM_PRESETS.canopy], ['thumbOver', CAM_PRESETS.overview]]) {
      renderView(tw, th, p.eye, p.target, p.fov, state.shade === 1 ? 1 : 0);
      const el = document.getElementById(id); if (el) el.src = canvas.toDataURL('image/png');
    }
    canvas.width = pw; canvas.height = ph;
  }

  let dragging = false, panMode = false, lx = 0, ly = 0;
  canvas.addEventListener('pointerdown', (e) => { dragging = true; panMode = e.shiftKey || e.button === 2; lx = e.clientX; ly = e.clientY; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - lx, dy = e.clientY - ly; lx = e.clientX; ly = e.clientY;
    const off = v3.sub(state.eye, state.target);
    if (panMode) {
      const fwd = v3.norm(v3.sub(state.target, state.eye));
      const right = v3.norm(v3.cross(fwd, [0, 1, 0]));
      const shift = v3.add(v3.scale(right, -dx * 0.014), [0, dy * 0.014, 0]);
      state.eye = v3.add(state.eye, shift); state.target = v3.add(state.target, shift);
    } else {
      const r = v3.len(off);
      const az = Math.atan2(off[0], off[2]) - dx * 0.006;
      const el = clamp(Math.asin(clamp(off[1] / r, -0.99, 0.99)) + dy * 0.005, -0.45, 1.35);
      state.eye = [state.target[0] + Math.sin(az)*Math.cos(el)*r, state.target[1] + Math.sin(el)*r, state.target[2] + Math.cos(az)*Math.cos(el)*r];
    }
    renderMain();
  });
  canvas.addEventListener('pointerup', () => { dragging = false; });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const fwd = v3.norm(v3.sub(state.target, state.eye));
    state.eye = v3.addScaled(state.eye, fwd, -clamp(e.deltaY * 0.008, -1.5, 1.5));
    renderMain();
  }, { passive: false });

  function applyCam(key) {
    const p = CAM_PRESETS[key]; if (!p) return;
    state.cam = key; state.eye = p.eye.slice(); state.target = p.target.slice(); state.fov = p.fov;
    document.querySelectorAll('[data-cam]').forEach((b) => b.classList.toggle('active', b.dataset.cam === key));
    renderMain();
  }
  document.querySelectorAll('[data-cam]').forEach((b) => b.addEventListener('click', () => applyCam(b.dataset.cam)));
  document.querySelectorAll('.thumb-card').forEach((c) => c.addEventListener('click', () => applyCam(c.dataset.thumbCam)));
  document.querySelectorAll('[data-mood]').forEach((b) => b.addEventListener('click', () => {
    state.mood = b.dataset.mood;
    document.querySelectorAll('[data-mood]').forEach((x) => x.classList.toggle('active', x === b));
    renderThumbs(); renderMain();
  }));
  document.getElementById('btnRays').addEventListener('click', (e) => {
    state.godRay = state.godRay > 0.5 ? 0.0 : 1.0;
    e.currentTarget.classList.toggle('active', state.godRay > 0.5);
    renderThumbs(); renderMain();
  });
  document.querySelectorAll('[data-shade]').forEach((b) => b.addEventListener('click', () => {
    state.shade = state.shade === 1 ? 0 : 1;
    b.classList.toggle('active', state.shade === 1);
    renderThumbs(); renderMain();
  }));
  window.addEventListener('keydown', (e) => {
    const fwd = v3.norm([state.target[0] - state.eye[0], 0, state.target[2] - state.eye[2]]);
    const right = v3.norm(v3.cross(fwd, [0, 1, 0]));
    let move = [0, 0, 0];
    if (e.key === 'w' || e.key === 'ArrowUp') move = v3.scale(fwd, 0.55);
    if (e.key === 's' || e.key === 'ArrowDown') move = v3.scale(fwd, -0.55);
    if (e.key === 'a' || e.key === 'ArrowLeft') move = v3.scale(right, -0.55);
    if (e.key === 'd' || e.key === 'ArrowRight') move = v3.scale(right, 0.55);
    if (v3.lenSq(move) > 0) { state.eye = v3.add(state.eye, move); state.target = v3.add(state.target, move); renderMain(); }
  });
  window.addEventListener('resize', renderMain);

  document.getElementById('statReadout').textContent =
    scene.stats.groups + ' groups · ' + scene.stats.triangles.toLocaleString() + ' tris';
  try { renderThumbs(); renderMain(); } catch (e) { showErr(e && e.stack ? e.stack : String(e)); }
})();
`;

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Dark Misty Forest — Interactive 3D Environment</title>
<style>
  * { box-sizing: border-box; }
  html, body {
    margin: 0; padding: 0;
    font-family: var(--font-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif);
    color: var(--foreground, #1e2228);
  }
  .wrap { width: 100%; display: flex; flex-direction: column; gap: 8px; }
  .viewport {
    position: relative; width: 100%; height: 490px;
    border-radius: var(--radius, 10px); overflow: hidden;
    border: 1px solid var(--border, #2b3230); background: #0d1211;
  }
  #forestCanvas { width: 100%; height: 100%; display: block; cursor: grab; touch-action: none; }
  #forestCanvas:active { cursor: grabbing; }
  .hud-hint, .hud-stat {
    position: absolute; bottom: 8px; font-size: 11px;
    color: #e4ebe7; background: rgba(10,14,13,0.68); backdrop-filter: blur(4px);
    padding: 3px 8px; border-radius: 6px; pointer-events: none;
  }
  .hud-hint { left: 10px; }
  .hud-stat { right: 10px; font-family: var(--font-mono, ui-monospace, monospace); }
  .controls {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
    gap: 6px; padding: 6px 8px; border-radius: var(--radius, 8px);
    border: 1px solid var(--border, #d6dae0); background: var(--card, #f7f8fa);
  }
  .ctrl-group { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
  button.pill {
    appearance: none; border: 1px solid var(--border, #cdd2d9); background: transparent;
    color: var(--foreground, #23272e); font-size: 11px; font-weight: 500;
    padding: 3px 8px; border-radius: 6px; cursor: pointer; line-height: 1.4;
  }
  button.pill:hover { background: var(--secondary, #e9ecf0); }
  button.pill.active {
    background: var(--primary, #1f2825); color: var(--primary-foreground, #ffffff);
    border-color: var(--primary, #1f2825);
  }
  .thumbs { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
  .thumb-card {
    position: relative; height: 142px; border-radius: var(--radius, 8px);
    overflow: hidden; border: 1px solid var(--border, #2c3533); background: #0d1211;
    cursor: pointer; padding: 0;
  }
  .thumb-card img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .thumb-label {
    position: absolute; left: 6px; bottom: 5px; font-size: 10px; font-weight: 600;
    color: #e6ece9; background: rgba(10,14,13,0.72); padding: 1px 6px; border-radius: 4px;
  }
  #errBox {
    display: none; color: #b91c1c; background: #fef2f2; border: 1px solid #fecaca;
    padding: 8px 10px; border-radius: 6px; font-size: 11px; white-space: pre-wrap;
    font-family: var(--font-mono, monospace);
  }
</style>
</head>
<body>
<div class="wrap">
  <div id="errBox"></div>
  <div class="viewport">
    <canvas id="forestCanvas" width="712" height="490"></canvas>
    <div class="hud-hint">Drag to orbit · Scroll to zoom · Shift-drag to pan · WASD to walk</div>
    <div class="hud-stat" id="statReadout">loading...</div>
  </div>
  <div class="controls">
    <div class="ctrl-group">
      <button class="pill active" data-cam="deep">Deep Woods</button>
      <button class="pill" data-cam="trunks">Trunks (Ref 1)</button>
      <button class="pill" data-cam="trail">Trail (Ref 2)</button>
      <button class="pill" data-cam="canopy">Canopy</button>
      <button class="pill" data-cam="overview">Overview</button>
    </div>
    <div class="ctrl-group">
      <button class="pill active" data-mood="mist">Deep Mist</button>
      <button class="pill" data-mood="twilight">Twilight</button>
      <button class="pill" data-mood="dawn">Silver Dawn</button>
      <button class="pill active" id="btnRays">God-Rays</button>
      <button class="pill" data-shade="1">Clay</button>
    </div>
  </div>
  <div class="thumbs">
    <button class="thumb-card" data-thumb-cam="trunks" type="button"><img id="thumbTrunks" alt="Trunks view"><span class="thumb-label">Trunks (Ref 1)</span></button>
    <button class="thumb-card" data-thumb-cam="trail" type="button"><img id="thumbTrail" alt="Trail view"><span class="thumb-label">Trail (Ref 2)</span></button>
    <button class="thumb-card" data-thumb-cam="canopy" type="button"><img id="thumbCanopy" alt="Canopy view"><span class="thumb-label">Canopy Arch</span></button>
    <button class="thumb-card" data-thumb-cam="overview" type="button"><img id="thumbOver" alt="Overview"><span class="thumb-label">Overview</span></button>
  </div>
</div>
<script>
${mathSrc}
${forestSrc}
${viewerScript}
</script>
</body>
</html>
`;

const outPath = join(ROOT, 'forest-preview.html');
writeFileSync(outPath, html, 'utf8');
console.log(`Built forest-preview.html (${(Buffer.byteLength(html, 'utf8') / 1024).toFixed(1)} KB)`);
