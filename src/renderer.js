// High-graphics WebGL2 HDR PBR + Dual-Shadow + Volumetric God-Ray + Separable Bloom renderer.
// Fixes rock zebra stripes cleanly by using tangent-plane-projected 3D world-space finite-difference normals.

import { DEG2RAD, clamp, m4, v3 } from './math.js';
import { MATERIALS } from './sculpt.js';

export const MOODS = {
  mist: {
    name: 'Deep Mist',
    fogCol: [0.22, 0.25, 0.245],
    skyTop: [0.60, 0.66, 0.64],
    glowCol: [0.92, 0.98, 0.94],
    keyCol: [2.25, 2.34, 2.26],
    ambCol: [0.20, 0.24, 0.23],
    fogDensity: 0.088,
    fogStart: 3.4,
    exposure: 1.02,
    bloomStrength: 0.36,
  },
  twilight: {
    name: 'Twilight',
    fogCol: [0.055, 0.085, 0.13],
    skyTop: [0.15, 0.22, 0.34],
    glowCol: [0.42, 0.58, 0.78],
    keyCol: [1.35, 1.58, 2.05],
    ambCol: [0.12, 0.16, 0.25],
    fogDensity: 0.095,
    fogStart: 3.0,
    exposure: 1.10,
    bloomStrength: 0.44,
  },
  dawn: {
    name: 'Silver Dawn',
    fogCol: [0.30, 0.31, 0.29],
    skyTop: [0.72, 0.74, 0.68],
    glowCol: [1.18, 1.08, 0.90],
    keyCol: [2.75, 2.52, 2.15],
    ambCol: [0.24, 0.26, 0.23],
    fogDensity: 0.078,
    fogStart: 3.8,
    exposure: 0.96,
    bloomStrength: 0.34,
  },
};

export const QUALITY_PRESETS = {
  ultra: { name: 'Ultra', raySteps: 12, dprCap: 2.0, bloom: true },
  high:  { name: 'High',  raySteps: 8,  dprCap: 1.5, bloom: true },
  perf:  { name: 'Perf',  raySteps: 4,  dprCap: 1.0, bloom: false },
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
  det = 1 / det;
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

const ALPHA_GLSL = `
  float aHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float alphaCut(int matId, vec2 uv, vec3 wp) {
    if (matId == 3) {
      float du = abs(uv.x - 0.5) * 2.0;
      float stem = step(du, 0.055) * (1.0 - smoothstep(0.88, 1.0, uv.y));
      float env = sin(clamp(uv.y, 0.0, 1.0) * 3.14159 * 0.92 + 0.12);
      float diag = uv.y * 28.0 - du * 7.2;
      float jitter = aHash(vec2(floor(diag), floor(wp.x * 3.0 + wp.z * 3.0)));
      float nLen = env * (0.68 + 0.30 * jitter);
      float fracN = fract(diag);
      return max(stem, step(du, nLen) * step(0.18, fracN) * step(fracN, 0.68));
    } else if (matId == 5) {
      float du = abs(uv.x - 0.5) * 2.0;
      float stem = step(du, 0.032) * (1.0 - smoothstep(0.92, 1.0, uv.y));
      float env = sin(pow(clamp(uv.y, 0.0, 1.0), 0.72) * 3.14159);
      float pShape = sin(clamp(fract(uv.y * 18.0 - du * 2.8), 0.0, 1.0) * 3.14159);
      float serrate = 0.86 + 0.14 * sin(du * 26.0);
      return max(stem, step(du, env * serrate) * step(0.24, pShape));
    } else if (matId == 4) {
      float hit = 0.0;
      vec2 cs[7] = vec2[7](
        vec2(0.50,0.52), vec2(0.26,0.34), vec2(0.74,0.38),
        vec2(0.32,0.72), vec2(0.70,0.70), vec2(0.50,0.22), vec2(0.52,0.84)
      );
      for (int i = 0; i < 7; i++) {
        vec2 d = (uv - cs[i]) * vec2(3.6, 3.0);
        if (length(d) - 0.08 * sin(atan(d.y, d.x) * 3.0) < 0.62) hit = 1.0;
      }
      return hit;
    }
    return 1.0;
  }
`;

export class ForestGameRenderer {
  constructor(canvas, forestScene, bodyKunFig) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('WebGL2 is required for this game.');
    this.gl = gl;
    this.hdrSupported = !!gl.getExtension('EXT_color_buffer_float');
    this.forest = forestScene;
    this.fig = bodyKunFig;
    this.moodKey = 'mist';
    this.qualityKey = 'ultra';
    this.finish = 'gray';
    this.time = 0;

    // Light direction coming from high canopy skylight opening
    this.lightEye = [5.8, 23.0, -14.5];
    this.lightTarget = [0.0, 2.0, -4.0];
    this.lightDir = v3.norm(v3.sub(this.lightEye, this.lightTarget));
    this.staticLightVP = m4.multiply(
      m4.ortho(-18, 18, -18, 18, 2, 52),
      m4.lookAt(this.lightEye, this.lightTarget, [0, 1, 0])
    );
    this.playerLightVP = m4.identity();

    this.width = 0;
    this.height = 0;
    this.hdrFBO = null; this.hdrTex = null; this.hdrRB = null;
    this.bloomA = null; this.bloomB = null;

    this._initPrograms();
    this._initShadows();
    this._uploadForest();
    this._uploadBodyKun();
    this._initParticles();
    this._renderStaticShadowMap();

    this.quadVAO = gl.createVertexArray();
    this.resize(canvas.width || 720, canvas.height || 540);
  }

  _compile(type, src) {
    const gl = this.gl;
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      throw new Error('Shader compile failed: ' + gl.getShaderInfoLog(s));
    }
    return s;
  }

  _prog(vs, fs) {
    const gl = this.gl;
    const p = gl.createProgram();
    gl.attachShader(p, this._compile(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, this._compile(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error('Program link failed: ' + gl.getProgramInfoLog(p));
    }
    return p;
  }

  _makeShadowFBO(size) {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const rb = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, size, size);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fbo, tex, rb, size };
  }

  _initShadows() {
    this.staticShadow = this._makeShadowFBO(2048);
    this.playerShadow = this._makeShadowFBO(1024);
  }

  _makeRenderTarget(w, h, useHDR) {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    const intFmt = useHDR ? gl.RGBA16F : gl.RGBA8;
    const type = useHDR ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
    gl.texImage2D(gl.TEXTURE_2D, 0, intFmt, w, h, 0, gl.RGBA, type, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const rb = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!ok) {
      gl.deleteTexture(tex); gl.deleteRenderbuffer(rb); gl.deleteFramebuffer(fbo);
      return null;
    }
    return { fbo, tex, rb, w, h };
  }

  resize(w, h) {
    const iw = Math.max(240, Math.round(w));
    const ih = Math.max(180, Math.round(h));
    if (this.width === iw && this.height === ih && this.hdrRT) return;
    this.width = iw; this.height = ih;
    this.canvas.width = iw; this.canvas.height = ih;
    const gl = this.gl;
    const kill = (rt) => { if (rt) { gl.deleteTexture(rt.tex); gl.deleteRenderbuffer(rt.rb); gl.deleteFramebuffer(rt.fbo); } };
    kill(this.hdrRT); kill(this.bloomA); kill(this.bloomB);

    this.hdrRT = (this.hdrSupported ? this._makeRenderTarget(iw, ih, true) : null) || this._makeRenderTarget(iw, ih, false);
    const bw = Math.max(120, iw >> 1), bh = Math.max(90, ih >> 1);
    this.bloomA = (this.hdrSupported ? this._makeRenderTarget(bw, bh, true) : null) || this._makeRenderTarget(bw, bh, false);
    this.bloomB = (this.hdrSupported ? this._makeRenderTarget(bw, bh, true) : null) || this._makeRenderTarget(bw, bh, false);
  }

  _initPrograms() {
    const gl = this.gl;

    // Shadow map depth packer — keep precision highp across both shaders
    this.shadowProg = this._prog(`#version 300 es
      layout(location=0) in vec3 aPos;
      layout(location=2) in vec2 aUV;
      uniform mat4 uMVP;
      out vec2 vUV; out vec3 vWP;
      void main() { vUV = aUV; vWP = aPos; gl_Position = uMVP * vec4(aPos, 1.0); }
    `, `#version 300 es
      precision highp float;
      precision highp int;
      in vec2 vUV; in vec3 vWP;
      uniform int uMatId;
      out vec4 fragColor;
      ${ALPHA_GLSL}
      void main() {
        if (uMatId >= 3 && uMatId <= 5 && alphaCut(uMatId, vUV, vWP) < 0.5) discard;
        const vec4 bs = vec4(1.0, 255.0, 65025.0, 16581375.0);
        const vec4 bm = vec4(1.0/255.0, 1.0/255.0, 1.0/255.0, 0.0);
        vec4 c = fract(gl_FragCoord.z * bs);
        fragColor = c - c.xxyz * bm;
      }
    `);

    // 2. Luminous overcast HDR forest sky dome
    this.skyProg = this._prog(`#version 300 es
      out vec2 vNDC;
      void main() {
        vec2 p = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
        vNDC = p; gl_Position = vec4(p, 0.9999, 1.0);
      }
    `, `#version 300 es
      precision highp float;
      in vec2 vNDC;
      uniform mat4 uInvVP;
      uniform vec3 uCamPos, uLightDir, uFogCol, uSkyTop, uGlowCol;
      out vec4 fragColor;
      void main() {
        vec4 far = uInvVP * vec4(vNDC, 1.0, 1.0);
        vec3 rd = normalize(far.xyz / far.w - uCamPos);
        float h = clamp(rd.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 col = mix(uFogCol * 0.90, uSkyTop, smoothstep(0.42, 0.92, h));
        float mu = max(dot(rd, normalize(uLightDir)), 0.0);
        col += uGlowCol * (pow(mu, 4.0) * 0.85 + pow(mu, 22.0) * 1.65);
        fragColor = vec4(col, 1.0);
      }
    `);

    // 3. Forest shader (HDR output, wind sway, tangent-plane 3D micro-normals — ZERO rock zebra stripes!)
    this.forestProg = this._prog(`#version 300 es
      layout(location=0) in vec3 aPos;
      layout(location=1) in vec3 aNorm;
      layout(location=2) in vec2 aUV;
      layout(location=3) in float aAO;
      uniform mat4 uVP, uStaticLightVP, uPlayerLightVP;
      uniform highp int uMatId;
      uniform float uTime;
      out vec3 vWP, vN;
      out vec2 vUV;
      out float vAO;
      out vec4 vSC, vPC;
      void main() {
        vec3 wp = aPos;
        // Subtle organic wind sway on spruce needles, canopy leaves & arching ferns
        if (uMatId == 3 || uMatId == 4 || uMatId == 5) {
          float amp = (uMatId == 5) ? 0.045 * aUV.y : 0.065 * aUV.y;
          float ph = uTime * 1.35 + wp.x * 0.55 + wp.z * 0.45;
          wp.x += sin(ph) * amp;
          wp.z += cos(ph * 0.82) * amp * 0.65;
        }
        vWP = wp; vN = aNorm; vUV = aUV; vAO = aAO;
        vSC = uStaticLightVP * vec4(wp, 1.0);
        vPC = uPlayerLightVP * vec4(wp, 1.0);
        gl_Position = uVP * vec4(wp, 1.0);
      }
    `, `#version 300 es
      precision highp float;
      precision highp int;
      in vec3 vWP, vN;
      in vec2 vUV;
      in float vAO;
      in vec4 vSC, vPC;
      uniform int uMatId, uRaySteps;
      uniform float uFogDensity, uFogStart;
      uniform vec3 uCamPos, uLightDir, uKeyCol, uFogCol, uGlowCol, uAmbCol;
      uniform mat4 uStaticLightVP;
      uniform sampler2D uStaticShadow, uPlayerShadow;
      out vec4 fragColor;
      ${ALPHA_GLSL}

      float hash31(vec3 p) {
        p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33);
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
        for (int i = 0; i < 3; i++) { v += a * n3(p); p = p * 2.08 + 13.7; a *= 0.5; }
        return v;
      }
      // Clean world-space finite-difference normal perturbation projected onto tangent plane!
      vec3 perturbNormal(vec3 N, vec3 p, vec3 freq, float eps, float strength) {
        float c0 = fbm(p * freq);
        vec3 g = vec3(
          fbm((p + vec3(eps,0,0)) * freq) - c0,
          fbm((p + vec3(0,eps,0)) * freq) - c0,
          fbm((p + vec3(0,0,eps)) * freq) - c0
        ) / eps;
        vec3 tang = g - N * dot(g, N);
        float len = length(tang);
        if (len > 0.45) tang *= 0.45 / len;
        return normalize(N - tang * strength);
      }
      float unpackD(vec4 c) { return dot(c, vec4(1.0, 1.0/255.0, 1.0/65025.0, 1.0/16581375.0)); }
      float pcf(sampler2D map, vec4 sc, float bias, float invSz) {
        vec3 p = (sc.xyz / sc.w) * 0.5 + 0.5;
        if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0 || p.z > 1.0) return 1.0;
        float s = 0.0;
        for (int x = -1; x <= 1; x++) {
          for (int y = -1; y <= 1; y++) {
            s += (p.z - bias <= unpackD(texture(map, p.xy + vec2(x, y) * invSz * 1.35))) ? 1.0 : 0.0;
          }
        }
        return s / 9.0;
      }
      float shadowTap(vec3 wp) {
        vec4 sc = uStaticLightVP * vec4(wp, 1.0);
        vec3 p = (sc.xyz / sc.w) * 0.5 + 0.5;
        if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0 || p.z > 1.0) return 1.0;
        return (p.z - 0.0024 <= unpackD(texture(uStaticShadow, p.xy))) ? 1.0 : 0.0;
      }
      float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

      void main() {
        if (uMatId >= 3 && uMatId <= 5 && alphaCut(uMatId, vUV, vWP) < 0.5) discard;
        vec3 N = normalize(vN);
        if (!gl_FrontFacing) N = -N;
        vec3 V = normalize(uCamPos - vWP);
        vec3 L = normalize(uLightDir);
        float dist = length(uCamPos - vWP);

        vec3 albedo = vec3(0.03);
        float rough = 0.85, sss = 0.0;
        vec3 np = vWP;

        if (uMatId == 0) {
          float fissure = smoothstep(0.22, 0.78, fbm(vec3(np.x * 14.0, np.y * 2.2, np.z * 14.0)));
          float fine = n3(vec3(np.x * 38.0, np.y * 12.0, np.z * 38.0));
          float lichen = smoothstep(0.54, 0.70, fbm(vec3(np.x * 7.8, np.y * 6.0, np.z * 7.8))) * smoothstep(0.32, 0.76, fine);
          float moss = smoothstep(1.9, 0.08, np.y) * smoothstep(0.42, 0.72, fbm(np * 3.6));
          albedo = mix(vec3(0.014, 0.012, 0.011), vec3(0.052, 0.046, 0.041), fissure);
          albedo = mix(albedo, vec3(0.28, 0.30, 0.255), lichen * 0.90);
          albedo = mix(albedo, vec3(0.026, 0.062, 0.022), moss * 0.72);
          N = perturbNormal(N, np, vec3(14.0, 2.6, 14.0), 0.014, 0.85);
          rough = mix(0.88, 0.66, moss * 0.4 + lichen * 0.28);
        } else if (uMatId == 1) {
          float trailMask = vUV.x;
          float leaf = fbm(np * 4.8);
          float speck = n3(np * 22.0);
          float mossN = fbm(np * 2.5 + 4.1);
          // Damp muddy path with wet specular puddles reflecting the misty sky!
          float puddle = smoothstep(0.58, 0.72, fbm(np * 0.85 + 9.2)) * (1.0 - smoothstep(0.08, 0.38, trailMask));
          vec3 mud = mix(vec3(0.014, 0.009, 0.006), vec3(0.054, 0.032, 0.019), smoothstep(0.42, 0.78, leaf));
          mud += vec3(0.034, 0.020, 0.010) * smoothstep(0.72, 0.90, speck);
          vec3 moss = mix(vec3(0.011, 0.038, 0.015), vec3(0.032, 0.098, 0.034), smoothstep(0.28, 0.78, mossN));
          albedo = mix(mud, moss, smoothstep(0.18, 0.74, trailMask + (leaf - 0.5) * 0.30));
          albedo = mix(albedo, vec3(0.012, 0.014, 0.013), puddle * 0.55);
          rough = mix(mix(0.54, 0.90, trailMask), 0.14, puddle);
          if (puddle > 0.1) N = normalize(mix(N, vec3(0,1,0), puddle * 0.85));
        } else if (uMatId == 2) {
          // Smooth craggy basalt boulder + thick velvet moss blanket (tangent-plane perturbation — ZERO zebra!)
          float rockN = fbm(np * 3.6);
          float speck = n3(np * 24.0);
          float mossCap = smoothstep(0.32, 0.72, N.y + (rockN - 0.5) * 0.42);
          vec3 basalt = mix(vec3(0.020, 0.022, 0.024), vec3(0.062, 0.065, 0.064), smoothstep(0.25, 0.78, rockN));
          basalt += vec3(0.065, 0.070, 0.060) * smoothstep(0.76, 0.92, speck) * 0.45;
          vec3 moss = mix(vec3(0.020, 0.056, 0.020), vec3(0.054, 0.106, 0.034), speck);
          albedo = mix(basalt, moss, mossCap * 0.86);
          N = perturbNormal(N, np, vec3(4.5), 0.025, 0.55);
          rough = mix(0.58, 0.90, mossCap);
        } else if (uMatId == 3) {
          float nf = fbm(np * 7.5);
          float du = abs(vUV.x - 0.5) * 2.0;
          vec3 core = vec3(0.018, 0.014, 0.009);
          vec3 pine = vec3(0.018, 0.038, 0.014);
          vec3 amber = vec3(0.105, 0.078, 0.024);
          albedo = mix(core, mix(pine, amber, smoothstep(0.22, 0.88, du) * (0.45 + 0.50 * nf)), smoothstep(0.04, 0.14, du));
          rough = 0.72; sss = 0.70;
        } else if (uMatId == 4) {
          float lf = fbm(np * 4.2);
          albedo = mix(vec3(0.013, 0.038, 0.017), vec3(0.040, 0.088, 0.034), lf);
          rough = 0.66; sss = 0.76;
        } else if (uMatId == 5) {
          float ff = fbm(np * 5.8);
          float tip = smoothstep(0.18, 0.95, vUV.y);
          albedo = mix(vec3(0.012, 0.052, 0.020), vec3(0.038, 0.138, 0.046), tip * (0.55 + 0.45 * ff));
          rough = 0.60; sss = 0.84;
        } else {
          float bf = fbm(vec3(np.x * 10.0, np.y * 4.0, np.z * 10.0));
          float wetMoss = smoothstep(0.46, 0.86, N.y + (bf - 0.5) * 0.35);
          albedo = mix(vec3(0.010, 0.011, 0.010), vec3(0.030, 0.028, 0.025), bf);
          albedo = mix(albedo, vec3(0.022, 0.052, 0.022), wetMoss * 0.54);
          rough = mix(0.70, 0.44, smoothstep(0.5, 0.8, bf));
        }

        float shStatic = pcf(uStaticShadow, vSC, max(0.0028 * (1.0 - max(dot(N, L), 0.0)), 0.0012), 1.0 / 2048.0);
        float shPlayer = (uMatId == 1 || uMatId == 2) ? pcf(uPlayerShadow, vPC, 0.0024, 1.0 / 1024.0) : 1.0;
        float sh = min(shStatic, shPlayer);

        float NoL = max(dot(N, L), 0.0);
        float NoV = max(dot(N, V), 0.0);
        vec3 H = normalize(V + L);
        float spec = pow(max(dot(N, H), 0.0), mix(96.0, 10.0, rough)) * (1.0 - rough) * mix(0.45, 1.45, step(rough, 0.25));
        float backLit = pow(max(dot(V, -L), 0.0), 3.0) * sss;

        float hemi = N.y * 0.5 + 0.5;
        vec3 envAmb = uAmbCol * mix(0.30, 1.28, hemi);
        float ao = mix(0.20, 1.0, clamp(vAO, 0.0, 1.0));

        vec3 col = albedo * envAmb * ao;
        col += (albedo * NoL + vec3(spec) * NoL) * uKeyCol * mix(0.14, 1.0, sh);
        col += albedo * vec3(1.18, 1.44, 0.94) * backLit * (0.45 + 0.55 * sh) * 1.05;
        // Wet puddle sky reflection
        if (uMatId == 1 && rough < 0.25) {
          float fres = pow(1.0 - NoV, 4.0);
          col += uGlowCol * fres * 0.55 * (1.0 - rough * 2.5);
        }
        float rim = pow(1.0 - NoV, 3.4) * (0.18 + 0.58 * max(dot(V, L), 0.0));
        col += uGlowCol * rim * (1.0 - rough * 0.50) * 0.42 * ao;

        // Brighten readable mid-bark & emerald contrast slightly while keeping rich deep shadows
        float fogDist = max(0.0, dist - uFogStart);
        float hFade = exp(-max(0.0, vWP.y + 0.2) * 0.22);
        float fogAmt = clamp(1.0 - exp(-fogDist * (uFogDensity * (1.0 + 0.56 * hFade))), 0.0, 0.94);
        float mu = max(dot(-V, L), 0.0);
        vec3 fogColor = mix(uFogCol, uGlowCol, clamp((pow(mu, 4.0) * 0.68 + pow(mu, 16.0) * 0.80) * 0.85, 0.0, 0.92));
        col = mix(col, fogColor, fogAmt);

        if (uRaySteps > 0) {
          float marchDist = min(dist, 24.0);
          float jitter = ign(gl_FragCoord.xy);
          vec3 stepV = (-V) * (marchDist / float(uRaySteps));
          vec3 p = uCamPos + stepV * jitter;
          float acc = 0.0;
          for (int i = 0; i < 12; i++) {
            if (i >= uRaySteps) break;
            acc += shadowTap(p) * exp(-max(0.0, p.y - 1.5) * 0.12);
            p += stepV;
          }
          col += uGlowCol * (acc / float(uRaySteps)) * (marchDist / 24.0) * (0.28 + 0.72 * pow(mu, 3.0)) * 0.34;
        }
        fragColor = vec4(col, 1.0);
      }
    `);

    // 4. Unified Forest-Lit Articulated Male Body-kun GGX PBR Shader
    this.charProg = this._prog(`#version 300 es
      layout(location=0) in vec3 aPos;
      layout(location=1) in vec3 aNorm;
      layout(location=2) in float aAO;
      layout(location=3) in float aMatId;
      uniform mat4 uModel, uVP, uStaticLightVP;
      uniform mat3 uNormalMat;
      out vec3 vWP, vN;
      out float vAO, vMatId;
      out vec4 vSC;
      void main() {
        vec4 wp = uModel * vec4(aPos, 1.0);
        vWP = wp.xyz;
        vN = normalize(uNormalMat * aNorm);
        vAO = aAO; vMatId = aMatId;
        vSC = uStaticLightVP * wp;
        gl_Position = uVP * wp;
      }
    `, `#version 300 es
      precision highp float;
      precision highp int;
      in vec3 vWP, vN;
      in float vAO, vMatId;
      in vec4 vSC;
      uniform vec3 uCamPos, uLightDir, uKeyCol, uFogCol, uGlowCol, uAmbCol;
      uniform float uFogDensity, uFogStart;
      uniform vec3 uMatColor[5];
      uniform float uMatRough[5], uMatMetal[5];
      uniform sampler2D uStaticShadow;
      out vec4 fragColor;

      float unpackD(vec4 c) { return dot(c, vec4(1.0, 1.0/255.0, 1.0/65025.0, 1.0/16581375.0)); }
      float pcf(vec4 sc, float bias) {
        vec3 p = (sc.xyz / sc.w) * 0.5 + 0.5;
        if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0 || p.z > 1.0) return 1.0;
        float s = 0.0, t = 1.0 / 2048.0;
        for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++)
          s += (p.z - bias <= unpackD(texture(uStaticShadow, p.xy + vec2(x, y) * t * 1.4))) ? 1.0 : 0.0;
        return s / 9.0;
      }
      float D_GGX(float NoH, float a) { float a2 = a*a, d = NoH*NoH*(a2-1.0)+1.0; return a2/(3.14159*d*d+1e-6); }
      float G_Smith(float NoV, float NoL, float r) { float k = (r+1.0)*(r+1.0)*0.125; return (NoV/(NoV*(1.0-k)+k+1e-6))*(NoL/(NoL*(1.0-k)+k+1e-6)); }
      vec3 F_S(float c, vec3 F0) { return F0 + (1.0 - F0) * pow(1.0 - c, 5.0); }

      void main() {
        int mid = clamp(int(floor(vMatId + 0.5)), 0, 4);
        vec3 albedo = uMatColor[mid];
        float rough = uMatRough[mid], metal = uMatMetal[mid];
        vec3 N = normalize(vN);
        vec3 V = normalize(uCamPos - vWP);
        vec3 L = normalize(uLightDir);
        vec3 H = normalize(V + L);

        float sh = pcf(vSC, 0.0022);
        float NoL = max(dot(N, L), 0.0), NoV = max(dot(N, V), 1e-4), NoH = max(dot(N, H), 0.0), VoH = max(dot(V, H), 0.0);
        vec3 F0 = mix(vec3(0.04), albedo, metal);
        vec3 F = F_S(VoH, F0);
        vec3 spec = (D_GGX(NoH, max(rough*rough, 0.04)) * G_Smith(NoV, NoL, rough) * F) / max(4.0 * NoV * NoL, 0.001);
        vec3 kD = (vec3(1.0) - F) * (1.0 - metal);

        // Strong readable rim + front soft fill so Body-kun pops heroically inside the dark woods!
        vec3 frontFill = normalize(vec3(-0.35, 0.45, 0.85));
        float fNoL = max((dot(N, frontFill) + 0.25) / 1.25, 0.0);
        float hemi = N.y * 0.5 + 0.5;
        vec3 env = mix(uAmbCol * 0.65, uAmbCol * 1.95, hemi);
        float ao = mix(0.24, 1.0, clamp(vAO, 0.0, 1.0));

        vec3 col = (kD * albedo * env + (kD * albedo / 3.14159 + spec) * NoL * uKeyCol * mix(0.28, 1.0, sh)) * ao;
        col += kD * albedo * uGlowCol * fNoL * 0.48 * ao;
        float rim = pow(1.0 - NoV, 3.2);
        col += uGlowCol * rim * mix(0.26, 0.65, max(dot(V, -L), 0.0)) * (1.0 - rough * 0.45) * 0.58 * ao;
        // Katana blade glint for HDR bloom!
        if (mid == 3) col += uGlowCol * pow(NoH, 48.0) * 1.8;

        float dist = length(uCamPos - vWP);
        float fogDist = max(0.0, dist - uFogStart);
        float fogAmt = clamp(1.0 - exp(-fogDist * (uFogDensity * 0.72)), 0.0, 0.82);
        col = mix(col, mix(uFogCol, uGlowCol, 0.35), fogAmt);
        fragColor = vec4(col, 1.0);
      }
    `);

    // 5. Atmospheric motes & dust/mud/slash particles (additive soft glowing quads via GL_POINTS)
    this.partProg = this._prog(`#version 300 es
      layout(location=0) in vec3 aPos;
      layout(location=1) in vec4 aColSize; // rgb + size
      layout(location=2) in float aAlpha;
      uniform mat4 uVP;
      uniform float uScaleH;
      out vec3 vCol; out float vAlpha;
      void main() {
        vec4 cp = uVP * vec4(aPos, 1.0);
        gl_Position = cp;
        gl_PointSize = clamp((aColSize.w * uScaleH) / max(0.35, cp.w), 1.5, 22.0);
        vCol = aColSize.rgb; vAlpha = aAlpha;
      }
    `, `#version 300 es
      precision highp float;
      in vec3 vCol; in float vAlpha;
      out vec4 fragColor;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float soft = pow(max(0.0, 1.0 - d), 2.2);
        if (soft < 0.02) discard;
        fragColor = vec4(vCol * soft * vAlpha, soft * vAlpha);
      }
    `);

    // 6. Bright-pass, Separable 9-tap Gaussian Bloom, and Final ACES Filmic Composite
    const postVS = `#version 300 es
      out vec2 vUV;
      void main() {
        vec2 p = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
        vUV = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0);
      }
    `;
    this.brightProg = this._prog(postVS, `#version 300 es
      precision highp float;
      in vec2 vUV;
      uniform sampler2D uTex;
      out vec4 fragColor;
      void main() {
        vec3 c = texture(uTex, vUV).rgb;
        float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
        float w = smoothstep(0.68, 1.45, lum);
        fragColor = vec4(c * w, 1.0);
      }
    `);
    this.blurProg = this._prog(postVS, `#version 300 es
      precision highp float;
      in vec2 vUV;
      uniform sampler2D uTex;
      uniform vec2 uDir;
      out vec4 fragColor;
      void main() {
        float w[5] = float[5](0.227027, 0.1945946, 0.1216216, 0.054054, 0.016216);
        vec3 c = texture(uTex, vUV).rgb * w[0];
        for (int i = 1; i < 5; i++) {
          c += texture(uTex, vUV + uDir * float(i)).rgb * w[i];
          c += texture(uTex, vUV - uDir * float(i)).rgb * w[i];
        }
        fragColor = vec4(c, 1.0);
      }
    `);
    this.compProg = this._prog(postVS, `#version 300 es
      precision highp float;
      in vec2 vUV;
      uniform sampler2D uScene, uBloom;
      uniform float uBloomAmt, uExposure, uTime;
      out vec4 fragColor;
      vec3 aces(vec3 x) { return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }
      void main() {
        vec3 col = texture(uScene, vUV).rgb + texture(uBloom, vUV).rgb * uBloomAmt;
        col = aces(col * uExposure);
        // Subtle moody woodland grading + soft photographic vignette + fine film grain
        vec2 q = vUV - 0.5;
        float vig = 1.0 - smoothstep(0.32, 0.85, dot(q, q) * 1.65) * 0.34;
        col *= vig;
        float grain = (fract(sin(dot(vUV * 612.3 + uTime * 0.7, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.012;
        fragColor = vec4(clamp(pow(max(col, 0.0), vec3(1.0 / 2.2)) + grain, 0.0, 1.0), 1.0);
      }
    `);
  }

  _uploadForest() {
    const gl = this.gl;
    this.forestGPU = this.forest.meshes.map((m) => {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const buf = (arr, loc, comps) => {
        const b = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, b);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, comps, gl.FLOAT, false, 0, 0);
      };
      buf(m.positions, 0, 3); buf(m.normals, 1, 3); buf(m.uvs, 2, 2); buf(m.ao, 3, 1);
      const u32 = m.vertexCount > 65535;
      const idx = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idx);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, u32 ? new Uint32Array(m.indices) : new Uint16Array(m.indices), gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      return { name: m.name, matId: m.matId, doubleSided: m.doubleSided, vao, count: m.indices.length, idxType: u32 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT };
    });
  }

  _uploadBodyKun() {
    const gl = this.gl;
    this.meshCache = new Map();
    const upload = (mb) => {
      if (!mb || this.meshCache.has(mb)) return;
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const buf = (arr, loc, comps) => {
        const b = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, b);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, comps, gl.FLOAT, false, 0, 0);
      };
      buf(mb.positions, 0, 3); buf(mb.normals, 1, 3); buf(mb.ao, 2, 1); buf(mb.matIds, 3, 1);
      const u32 = mb.vertexCount > 65535;
      const idx = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idx);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, u32 ? new Uint32Array(mb.indices) : new Uint16Array(mb.indices), gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      this.meshCache.set(mb, { vao, count: mb.indices.length, idxType: u32 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT });
    };
    for (const n of this.fig.nodes) upload(n.mesh);
    if (this.fig.meshes) Object.values(this.fig.meshes).forEach(upload);
    this._matCols = new Float32Array(15);
    this._matRough = new Float32Array(5);
    this._matMetal = new Float32Array(5);
    this.setFinish('gray');
  }

  setFinish(finish) {
    this.finish = finish;
    if (finish === 'black') {
      this._matCols.set([0.024,0.026,0.030, 0.016,0.018,0.022, 0.007,0.008,0.010, 0.16,0.17,0.19, 0.03,0.03,0.035]);
      this._matRough.set([0.34, 0.30, 0.72, 0.28, 0.56]);
      this._matMetal.set([0.08, 0.08, 0.00, 0.36, 0.10]);
    } else {
      MATERIALS.forEach((m, i) => {
        this._matCols[i*3] = m.baseColor[0]; this._matCols[i*3+1] = m.baseColor[1]; this._matCols[i*3+2] = m.baseColor[2];
        this._matRough[i] = m.roughness; this._matMetal[i] = m.metallic;
      });
    }
  }

  _initParticles() {
    const gl = this.gl;
    this.maxParts = 360;
    this.moteCount = 240;
    this.partPos = new Float32Array(this.maxParts * 3);
    this.partCol = new Float32Array(this.maxParts * 4);
    this.partAlpha = new Float32Array(this.maxParts);
    this.partVel = new Float32Array(this.maxParts * 3);
    this.partLife = new Float32Array(this.maxParts);
    this.partCursor = this.moteCount;

    // Seed floating woodland mist motes/spores drifting gently through sun shafts
    for (let i = 0; i < this.moteCount; i++) {
      const s = Math.sin(i * 12.9898) * 43758.5453;
      const r1 = s - Math.floor(s);
      const r2 = ((Math.sin(i * 78.233) * 43758.5453) % 1 + 1) % 1;
      const r3 = ((Math.sin(i * 39.425) * 43758.5453) % 1 + 1) % 1;
      this.partPos[i*3] = (r1 - 0.5) * 26;
      this.partPos[i*3+1] = 0.4 + r2 * 7.5;
      this.partPos[i*3+2] = -20 + r3 * 30;
      this.partCol[i*4] = 0.72; this.partCol[i*4+1] = 0.85; this.partCol[i*4+2] = 0.76;
      this.partCol[i*4+3] = 0.045 + r2 * 0.055;
      this.partAlpha[i] = 0.35 + r3 * 0.45;
      this.partLife[i] = 1.0;
    }

    this.partVAO = gl.createVertexArray();
    gl.bindVertexArray(this.partVAO);
    this.pPosBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pPosBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.partPos, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    this.pColBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pColBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.partCol, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
    this.pAlpBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pAlpBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.partAlpha, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }

  spawnBurst(x, y, z, count, color = [0.45, 0.50, 0.44], speed = 1.8, size = 0.09) {
    for (let i = 0; i < count; i++) {
      const idx = this.partCursor;
      this.partCursor = this.moteCount + ((this.partCursor - this.moteCount + 1) % (this.maxParts - this.moteCount));
      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.35 + Math.random() * 0.85);
      this.partPos[idx*3] = x + (Math.random() - 0.5) * 0.25;
      this.partPos[idx*3+1] = y + Math.random() * 0.14;
      this.partPos[idx*3+2] = z + (Math.random() - 0.5) * 0.25;
      this.partVel[idx*3] = Math.cos(ang) * spd;
      this.partVel[idx*3+1] = 0.6 + Math.random() * speed * 0.9;
      this.partVel[idx*3+2] = Math.sin(ang) * spd;
      this.partCol[idx*4] = color[0]; this.partCol[idx*4+1] = color[1]; this.partCol[idx*4+2] = color[2];
      this.partCol[idx*4+3] = size * (0.7 + Math.random() * 0.6);
      this.partLife[idx] = 0.45 + Math.random() * 0.45;
      this.partAlpha[idx] = 0.75;
    }
  }

  updateParticles(dt) {
    this.time += dt;
    for (let i = 0; i < this.moteCount; i++) {
      this.partPos[i*3] += Math.sin(this.time * 0.35 + i) * 0.08 * dt;
      this.partPos[i*3+1] += (0.04 + Math.cos(this.time * 0.5 + i * 1.7) * 0.05) * dt;
      if (this.partPos[i*3+1] > 8.5) this.partPos[i*3+1] = 0.4;
    }
    for (let i = this.moteCount; i < this.maxParts; i++) {
      if (this.partLife[i] <= 0) { this.partAlpha[i] = 0; continue; }
      this.partLife[i] -= dt;
      this.partVel[i*3+1] -= 3.2 * dt;
      this.partPos[i*3] += this.partVel[i*3] * dt;
      this.partPos[i*3+1] += this.partVel[i*3+1] * dt;
      this.partPos[i*3+2] += this.partVel[i*3+2] * dt;
      this.partAlpha[i] = Math.max(0, this.partLife[i] * 1.1);
    }
  }

  _renderStaticShadowMap() {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.staticShadow.fbo);
    gl.viewport(0, 0, this.staticShadow.size, this.staticShadow.size);
    gl.clearColor(1, 1, 1, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    gl.useProgram(this.shadowProg);
    const uMVP = gl.getUniformLocation(this.shadowProg, 'uMVP');
    const uMat = gl.getUniformLocation(this.shadowProg, 'uMatId');
    gl.uniformMatrix4fv(uMVP, false, this.staticLightVP);
    for (const g of this.forestGPU) {
      gl.uniform1i(uMat, g.matId);
      gl.bindVertexArray(g.vao);
      gl.drawElements(gl.TRIANGLES, g.count, g.idxType, 0);
    }
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  _renderPlayerShadow(px, py, pz) {
    const gl = this.gl;
    const eye = [px + this.lightDir[0] * 10, py + this.lightDir[1] * 10, pz + this.lightDir[2] * 10];
    this.playerLightVP = m4.multiply(m4.ortho(-3.2, 3.2, -3.2, 3.2, 2, 22), m4.lookAt(eye, [px, py + 0.8, pz], [0, 1, 0]));
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.playerShadow.fbo);
    gl.viewport(0, 0, this.playerShadow.size, this.playerShadow.size);
    gl.clearColor(1, 1, 1, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    gl.useProgram(this.shadowProg);
    const uMVP = gl.getUniformLocation(this.shadowProg, 'uMVP');
    const uMat = gl.getUniformLocation(this.shadowProg, 'uMatId');
    gl.uniform1i(uMat, 0);
    for (const n of this.fig.nodes) {
      if (n.hidden) continue;
      const g = this.meshCache.get(n.mesh);
      if (!g) continue;
      gl.uniformMatrix4fv(uMVP, false, m4.multiply(this.playerLightVP, n.worldMatrix));
      gl.bindVertexArray(g.vao);
      gl.drawElements(gl.TRIANGLES, g.count, g.idxType, 0);
    }
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  render(camPos, camTarget, fovDeg, playerPos) {
    const gl = this.gl;
    const mood = MOODS[this.moodKey] || MOODS.mist;
    const qual = QUALITY_PRESETS[this.qualityKey] || QUALITY_PRESETS.ultra;

    // 1. Dynamic player shadow pass
    this._renderPlayerShadow(playerPos[0], playerPos[1], playerPos[2]);

    // 2. HDR Scene pass
    const vp = m4.multiply(m4.perspective(fovDeg * DEG2RAD, this.width / this.height, 0.14, 90), m4.lookAt(camPos, camTarget, [0, 1, 0]));
    const invVP = invertMat4(vp);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.hdrRT.fbo);
    gl.viewport(0, 0, this.width, this.height);
    gl.clearColor(mood.fogCol[0], mood.fogCol[1], mood.fogCol[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // Sky dome
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    gl.useProgram(this.skyProg);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.skyProg, 'uInvVP'), false, invVP);
    gl.uniform3fv(gl.getUniformLocation(this.skyProg, 'uCamPos'), camPos);
    gl.uniform3fv(gl.getUniformLocation(this.skyProg, 'uLightDir'), this.lightDir);
    gl.uniform3fv(gl.getUniformLocation(this.skyProg, 'uFogCol'), mood.fogCol);
    gl.uniform3fv(gl.getUniformLocation(this.skyProg, 'uSkyTop'), mood.skyTop);
    gl.uniform3fv(gl.getUniformLocation(this.skyProg, 'uGlowCol'), mood.glowCol);
    gl.bindVertexArray(this.quadVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Forest
    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(this.forestProg);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.forestProg, 'uVP'), false, vp);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.forestProg, 'uStaticLightVP'), false, this.staticLightVP);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.forestProg, 'uPlayerLightVP'), false, this.playerLightVP);
    gl.uniform1f(gl.getUniformLocation(this.forestProg, 'uTime'), this.time);
    gl.uniform1i(gl.getUniformLocation(this.forestProg, 'uRaySteps'), qual.raySteps);
    gl.uniform1f(gl.getUniformLocation(this.forestProg, 'uFogDensity'), mood.fogDensity);
    gl.uniform1f(gl.getUniformLocation(this.forestProg, 'uFogStart'), mood.fogStart);
    gl.uniform3fv(gl.getUniformLocation(this.forestProg, 'uCamPos'), camPos);
    gl.uniform3fv(gl.getUniformLocation(this.forestProg, 'uLightDir'), this.lightDir);
    gl.uniform3fv(gl.getUniformLocation(this.forestProg, 'uKeyCol'), mood.keyCol);
    gl.uniform3fv(gl.getUniformLocation(this.forestProg, 'uFogCol'), mood.fogCol);
    gl.uniform3fv(gl.getUniformLocation(this.forestProg, 'uGlowCol'), mood.glowCol);
    gl.uniform3fv(gl.getUniformLocation(this.forestProg, 'uAmbCol'), mood.ambCol);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.staticShadow.tex);
    gl.uniform1i(gl.getUniformLocation(this.forestProg, 'uStaticShadow'), 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.playerShadow.tex);
    gl.uniform1i(gl.getUniformLocation(this.forestProg, 'uPlayerShadow'), 1);

    const uFMat = gl.getUniformLocation(this.forestProg, 'uMatId');
    for (const g of this.forestGPU) {
      if (g.doubleSided) gl.disable(gl.CULL_FACE);
      else { gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); }
      gl.uniform1i(uFMat, g.matId);
      gl.bindVertexArray(g.vao);
      gl.drawElements(gl.TRIANGLES, g.count, g.idxType, 0);
    }

    // Body-kun articulated character
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    gl.useProgram(this.charProg);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.charProg, 'uVP'), false, vp);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.charProg, 'uStaticLightVP'), false, this.staticLightVP);
    gl.uniform3fv(gl.getUniformLocation(this.charProg, 'uCamPos'), camPos);
    gl.uniform3fv(gl.getUniformLocation(this.charProg, 'uLightDir'), this.lightDir);
    gl.uniform3fv(gl.getUniformLocation(this.charProg, 'uKeyCol'), mood.keyCol);
    gl.uniform3fv(gl.getUniformLocation(this.charProg, 'uFogCol'), mood.fogCol);
    gl.uniform3fv(gl.getUniformLocation(this.charProg, 'uGlowCol'), mood.glowCol);
    gl.uniform3fv(gl.getUniformLocation(this.charProg, 'uAmbCol'), mood.ambCol);
    gl.uniform1f(gl.getUniformLocation(this.charProg, 'uFogDensity'), mood.fogDensity);
    gl.uniform1f(gl.getUniformLocation(this.charProg, 'uFogStart'), mood.fogStart);
    gl.uniform3fv(gl.getUniformLocation(this.charProg, 'uMatColor'), this._matCols);
    gl.uniform1fv(gl.getUniformLocation(this.charProg, 'uMatRough'), this._matRough);
    gl.uniform1fv(gl.getUniformLocation(this.charProg, 'uMatMetal'), this._matMetal);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.staticShadow.tex);
    gl.uniform1i(gl.getUniformLocation(this.charProg, 'uStaticShadow'), 0);

    const uModel = gl.getUniformLocation(this.charProg, 'uModel');
    const uNrm = gl.getUniformLocation(this.charProg, 'uNormalMat');
    for (const n of this.fig.nodes) {
      if (n.hidden) continue;
      const g = this.meshCache.get(n.mesh);
      if (!g) continue;
      gl.uniformMatrix4fv(uModel, false, n.worldMatrix);
      gl.uniformMatrix3fv(uNrm, false, m4.normalMatrix3(n.worldMatrix));
      gl.bindVertexArray(g.vao);
      gl.drawElements(gl.TRIANGLES, g.count, g.idxType, 0);
    }

    // Floating atmospheric mist motes + dynamic footsteps/jump/slash particles
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pPosBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.partPos);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pColBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.partCol);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pAlpBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.partAlpha);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE); gl.depthMask(false); gl.disable(gl.CULL_FACE);
    gl.useProgram(this.partProg);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.partProg, 'uVP'), false, vp);
    gl.uniform1f(gl.getUniformLocation(this.partProg, 'uScaleH'), this.height * 0.9);
    gl.bindVertexArray(this.partVAO);
    gl.drawArrays(gl.POINTS, 0, this.maxParts);
    gl.depthMask(true); gl.disable(gl.BLEND);

    // 3. Separable Bloom + ACES Tone-Mapped Composite
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(this.quadVAO);
    if (qual.bloom) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomA.fbo);
      gl.viewport(0, 0, this.bloomA.w, this.bloomA.h);
      gl.useProgram(this.brightProg);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.hdrRT.tex);
      gl.uniform1i(gl.getUniformLocation(this.brightProg, 'uTex'), 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.useProgram(this.blurProg);
      gl.uniform1i(gl.getUniformLocation(this.blurProg, 'uTex'), 0);
      const uDir = gl.getUniformLocation(this.blurProg, 'uDir');
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomB.fbo);
      gl.bindTexture(gl.TEXTURE_2D, this.bloomA.tex);
      gl.uniform2f(uDir, 1.5 / this.bloomA.w, 0.0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomA.fbo);
      gl.bindTexture(gl.TEXTURE_2D, this.bloomB.tex);
      gl.uniform2f(uDir, 0.0, 1.5 / this.bloomA.h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);
    gl.useProgram(this.compProg);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.hdrRT.tex);
    gl.uniform1i(gl.getUniformLocation(this.compProg, 'uScene'), 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, qual.bloom ? this.bloomA.tex : this.hdrRT.tex);
    gl.uniform1i(gl.getUniformLocation(this.compProg, 'uBloom'), 1);
    gl.uniform1f(gl.getUniformLocation(this.compProg, 'uBloomAmt'), qual.bloom ? mood.bloomStrength : 0.0);
    gl.uniform1f(gl.getUniformLocation(this.compProg, 'uExposure'), mood.exposure);
    gl.uniform1f(gl.getUniformLocation(this.compProg, 'uTime'), this.time);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }
}
