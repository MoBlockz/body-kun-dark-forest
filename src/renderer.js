// MugeN (無限) Pitch-Black Midnight HDR WebGL2 Renderer:
// - Oppressive ink-black darkness & murky night fog matching Roblox Mugen horror-anime aesthetics
// - Stark pale silver-blue moonlit Fresnel rim carving Body-kun, Witch-Hat Rival & wet bark from void
// - Blazing HDR 3D GPU katana slash ribbon trails (gold-amber -> electric-cyan / crimson-silver)
// - Crackling 3D lightning bolts, expanding shockwave rings & dynamic combat point lighting
// - Dual shadow maps (2048x2048 static alpha-cutout + 1024x1024 dynamic fighters)
// - Animated raindrop puddle ripples (soft organic edges), slanted silver rain, 16-step moonbeams
// - Depth-texture 8-tap SSAO, 2-level wide HDR bloom, impact flash/chromatic aberration & film grain

import { DEG2RAD, m4, v3 } from './math.js';
import { MATERIALS } from './sculpt.js';
import { EXTRA_MATERIALS } from './weapons.js';

export const QUALITY_PRESETS = {
  ultra: { name: 'Ultra', raySteps: 14, dprCap: 2.0, bloom: true, ssao: true, rainCount: 380 },
  high:  { name: 'High',  raySteps: 9,  dprCap: 1.5, bloom: true, ssao: true, rainCount: 260 },
  perf:  { name: 'Perf',  raySteps: 4,  dprCap: 1.0, bloom: false, ssao: false, rainCount: 140 },
};

// Oppressive pitch-black Mugen horror-anime night palette (true ink-black shadows + blazing HDR VFX)
const NIGHT = {
  fogCol:   [0.0026, 0.0052, 0.0084],
  skyBot:   [0.0004, 0.0007, 0.0016],
  skyTop:   [0.0012, 0.0024, 0.0060],
  glowCol:  [0.72, 0.84, 1.04],
  keyCol:   [1.35, 1.55, 1.98],
  ambCol:   [0.029, 0.047, 0.067],
  fogDens:  0.102,
  fogStart: 2.2,
  exposure: 0.96,
  bloomAmt: 0.28,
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
    this.qualityKey = 'ultra';
    this.finish = 'gray';
    this.time = 0;
    this.hasDepthTex = false;

    this.lightDir = v3.norm([0.16, 0.24, -0.95]);
    this.staticLightVP = m4.multiply(
      m4.ortho(-19, 19, -15, 21, 2, 58),
      m4.lookAt(v3.scale(this.lightDir, 30), [0, 2.0, -4.0], [0, 1, 0])
    );
    this.playerLightVP = m4.identity();

    this.width = 0; this.height = 0;
    this.hdrRT = null;
    this.bloom1A = null; this.bloom1B = null;
    this.bloom2A = null; this.bloom2B = null;

    this.meshCache = new Map();
    this._matCols = new Float32Array(24);
    this._matRough = new Float32Array(8);
    this._matMetal = new Float32Array(8);
    this._rivalCols = new Float32Array(24);
    this._rivalRough = new Float32Array(8);
    this._rivalMetal = new Float32Array(8);

    this._initPrograms();
    this._initShadows();
    this._uploadForest();
    this._initPalettes();
    this.uploadFigure(this.fig);
    this._initParticles();
    this._initRain();
    this._initTrails();
    this._initLightning();
    this._initRings();
    this._renderStaticShadowMap();

    this.quadVAO = gl.createVertexArray();
    this.resize(canvas.width || 720, canvas.height || 500);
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

  _makeRT(w, h, useHDR, withDepthTex = false) {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, useHDR ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, useHDR ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);

    let depthTex = null, rb = null;
    if (withDepthTex) {
      depthTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, depthTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, w, h, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.NONE);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depthTex, 0);
    } else {
      rb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
    }
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!ok) {
      gl.deleteTexture(tex);
      if (depthTex) gl.deleteTexture(depthTex);
      if (rb) gl.deleteRenderbuffer(rb);
      gl.deleteFramebuffer(fbo);
      return null;
    }
    return { fbo, tex, depthTex, rb, w, h };
  }

  resize(w, h) {
    const iw = Math.max(240, Math.round(w));
    const ih = Math.max(180, Math.round(h));
    if (this.width === iw && this.height === ih && this.hdrRT) return;
    this.width = iw; this.height = ih;
    this.canvas.width = iw; this.canvas.height = ih;
    const gl = this.gl;
    const kill = (rt) => {
      if (!rt) return;
      gl.deleteTexture(rt.tex);
      if (rt.depthTex) gl.deleteTexture(rt.depthTex);
      if (rt.rb) gl.deleteRenderbuffer(rt.rb);
      gl.deleteFramebuffer(rt.fbo);
    };
    kill(this.hdrRT); kill(this.bloom1A); kill(this.bloom1B); kill(this.bloom2A); kill(this.bloom2B);

    this.hdrRT = (this.hdrSupported ? this._makeRT(iw, ih, true, true) : null)
              || this._makeRT(iw, ih, false, true)
              || (this.hdrSupported ? this._makeRT(iw, ih, true, false) : null)
              || this._makeRT(iw, ih, false, false);
    this.hasDepthTex = !!(this.hdrRT && this.hdrRT.depthTex);

    const w1 = Math.max(120, iw >> 1), h1 = Math.max(90, ih >> 1);
    const w2 = Math.max(60, iw >> 2), h2 = Math.max(45, ih >> 2);
    this.bloom1A = (this.hdrSupported ? this._makeRT(w1, h1, true) : null) || this._makeRT(w1, h1, false);
    this.bloom1B = (this.hdrSupported ? this._makeRT(w1, h1, true) : null) || this._makeRT(w1, h1, false);
    this.bloom2A = (this.hdrSupported ? this._makeRT(w2, h2, true) : null) || this._makeRT(w2, h2, false);
    this.bloom2B = (this.hdrSupported ? this._makeRT(w2, h2, true) : null) || this._makeRT(w2, h2, false);
  }

  _initPrograms() {
    // 1. Alpha-cutout shadow depth packer (highp matched across stages)
    this.shadowProg = this._prog(`#version 300 es
      precision highp float; precision highp int;
      layout(location=0) in vec3 aPos;
      layout(location=2) in vec2 aUV;
      uniform mat4 uMVP;
      out vec2 vUV; out vec3 vWP;
      void main() { vUV = aUV; vWP = aPos; gl_Position = uMVP * vec4(aPos, 1.0); }
    `, `#version 300 es
      precision highp float; precision highp int;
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

    // 2. Oppressive pitch-black Mugen sky dome + brooding cloud wisps + pale haunting full moon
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
      uniform vec3 uCamPos, uLightDir;
      uniform float uTime;
      out vec4 fragColor;

      float h31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
      float n3(vec3 x) {
        vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(h31(i), h31(i+vec3(1,0,0)), f.x), mix(h31(i+vec3(0,1,0)), h31(i+vec3(1,1,0)), f.x), f.y),
          mix(mix(h31(i+vec3(0,0,1)), h31(i+vec3(1,0,1)), f.x), mix(h31(i+vec3(0,1,1)), h31(i+vec3(1,1,1)), f.x), f.y), f.z
        );
      }

      void main() {
        vec4 far = uInvVP * vec4(vNDC, 1.0, 1.0);
        vec3 rd = normalize(far.xyz / far.w - uCamPos);
        vec3 L = normalize(uLightDir);
        float h = clamp(rd.y, 0.0, 1.0);
        // Ultra-dark Mugen midnight void with subtle brooding storm-cloud texture
        vec3 col = mix(vec3(0.0004, 0.0007, 0.0016), vec3(0.0012, 0.0024, 0.0060), smoothstep(0.0, 0.72, h));
        float cloud = n3(rd * 5.2 + vec3(uTime * 0.015, 0.0, 0.0)) * 0.65 + n3(rd * 11.4 - vec3(0.0, uTime * 0.01, 0.0)) * 0.35;
        col += vec3(0.0025, 0.004, 0.008) * smoothstep(0.48, 0.88, cloud) * smoothstep(0.02, 0.45, h);

        if (rd.y > 0.08) {
          vec3 sp = floor(rd * 260.0);
          float sr = h31(sp);
          if (sr > 0.9972) {
            float tw = 0.65 + 0.35 * sin(uTime * 2.2 + sr * 120.0);
            col += vec3(0.42, 0.52, 0.72) * pow((sr - 0.9972) / 0.0028, 2.0) * tw * 0.9;
          }
        }

        // Haunting pale full moon veiled behind dark storm clouds
        float mu = max(dot(rd, L), 0.0);
        float veil = 0.45 + 0.45 * cloud;
        col += vec3(0.055, 0.08, 0.12) * pow(mu, 16.0) * veil;
        col += vec3(0.28, 0.34, 0.44) * pow(mu, 96.0) * veil;

        float discEdge = smoothstep(0.9912, 0.9926, mu);
        if (discEdge > 0.001) {
          float maria = n3(rd * 26.0) * 0.6 + n3(rd * 58.0) * 0.4;
          vec3 moonCol = mix(vec3(0.85, 1.05, 1.35), vec3(2.3, 2.6, 3.2), smoothstep(0.28, 0.72, maria)) * veil;
          col = mix(col, moonCol, discEdge);
        }
        fragColor = vec4(col, 1.0);
      }
    `);

    // 3. Oppressive Mugen dark forest shader (puddle ripples + dynamic combat glow + volumetric shafts)
    this.forestProg = this._prog(`#version 300 es
      precision highp float; precision highp int;
      layout(location=0) in vec3 aPos;
      layout(location=1) in vec3 aNorm;
      layout(location=2) in vec2 aUV;
      layout(location=3) in float aAO;
      uniform mat4 uVP, uStaticLightVP, uPlayerLightVP;
      uniform int uMatId;
      uniform float uTime;
      out vec3 vWP, vN;
      out vec2 vUV;
      out float vAO;
      out vec4 vSC, vPC;
      void main() {
        vec3 wp = aPos;
        if (uMatId == 3 || uMatId == 4 || uMatId == 5 || uMatId == 7) {
          float amp = (uMatId == 5 || uMatId == 7) ? 0.048 * aUV.y : 0.072 * aUV.y;
          float ph = uTime * 1.65 + wp.x * 0.6 + wp.z * 0.5;
          wp.x += sin(ph) * amp;
          wp.z += cos(ph * 0.85) * amp * 0.7;
        }
        vWP = wp; vN = aNorm; vUV = aUV; vAO = aAO;
        vSC = uStaticLightVP * vec4(wp, 1.0);
        vPC = uPlayerLightVP * vec4(wp, 1.0);
        gl_Position = uVP * vec4(wp, 1.0);
      }
    `, `#version 300 es
      precision highp float; precision highp int;
      in vec3 vWP, vN;
      in vec2 vUV;
      in float vAO;
      in vec4 vSC, vPC;
      uniform int uMatId, uRaySteps;
      uniform float uTime, uFogDens, uFogStart;
      uniform vec3 uCamPos, uLightDir, uFogCol, uGlowCol, uKeyCol, uAmbCol;
      uniform vec3 uFxPos, uFxCol;
      uniform mat4 uStaticLightVP;
      uniform sampler2D uStaticShadow, uPlayerShadow;
      out vec4 fragColor;
      ${ALPHA_GLSL}

      float hash31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
      float n3(vec3 x) {
        vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash31(i), hash31(i+vec3(1,0,0)), f.x), mix(hash31(i+vec3(0,1,0)), hash31(i+vec3(1,1,0)), f.x), f.y),
          mix(mix(hash31(i+vec3(0,0,1)), hash31(i+vec3(1,0,1)), f.x), mix(hash31(i+vec3(0,1,1)), hash31(i+vec3(1,1,1)), f.x), f.y), f.z
        );
      }
      float fbm(vec3 p) {
        float v = 0.0, a = 0.5;
        for (int i = 0; i < 3; i++) { v += a * n3(p); p = p * 2.08 + 13.7; a *= 0.5; }
        return v;
      }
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
      vec3 rainRipples(vec2 p, float t) {
        vec2 n = vec2(0.0);
        for (int i = 0; i < 2; i++) {
          vec2 q = p * (i == 0 ? 1.8 : 2.9) + vec2(float(i) * 4.3, float(i) * 2.1);
          vec2 cell = floor(q);
          vec2 fp = fract(q) - 0.5;
          float rnd = fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
          float life = fract(t * (0.9 + rnd * 0.45) + rnd * 7.0);
          float d = length(fp);
          float ring = sin((d - life * 0.48) * 58.0) * exp(-abs(d - life * 0.48) * 18.0) * (1.0 - life);
          if (d > 0.005) n += (fp / d) * ring * 0.35;
        }
        return normalize(vec3(-n.x, 1.0, -n.y));
      }
      float unpackD(vec4 c) { return dot(c, vec4(1.0, 1.0/255.0, 1.0/65025.0, 1.0/16581375.0)); }
      float pcf(sampler2D map, vec4 sc, float bias, float invSz) {
        vec3 p = (sc.xyz / sc.w) * 0.5 + 0.5;
        if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0 || p.z > 1.0) return 1.0;
        float s = 0.0;
        for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++)
          s += (p.z - bias <= unpackD(texture(map, p.xy + vec2(x, y) * invSz * 1.35))) ? 1.0 : 0.0;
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

        vec3 albedo = vec3(0.012);
        float rough = 0.65, sss = 0.0;
        vec3 np = vWP;

        if (uMatId == 7) {
          albedo=mix(vec3(.006,.015,.009),vec3(.054,.103,.048),vUV.y);
          rough=.6; sss=.32;
        } else if (uMatId == 0) {
          float fissure = smoothstep(0.22, 0.78, fbm(vec3(np.x * 14.0, np.y * 2.2, np.z * 14.0)));
          float fine = n3(vec3(np.x * 38.0, np.y * 12.0, np.z * 38.0));
          float lichen = smoothstep(0.56, 0.72, fbm(vec3(np.x * 7.8, np.y * 6.0, np.z * 7.8))) * smoothstep(0.32, 0.76, fine);
          float moss = (1.0-smoothstep(0.08,1.9,np.y)) * smoothstep(0.42, 0.72, fbm(np * 3.6));
          albedo = mix(vec3(0.006, 0.006, 0.008), vec3(0.026, 0.026, 0.030), fissure);
          albedo = mix(albedo, vec3(0.16, 0.19, 0.20), lichen * 0.85);
          albedo = mix(albedo, vec3(0.010, 0.028, 0.016), moss * 0.68);
          float scale = n3(np*vec3(85.,27.,85.));
          float plates = abs(fbm(np*vec3(25.,4.,25.) + fine*.4)-.49);
          albedo *= .55+.68*smoothstep(.015,.10,plates)+.24*scale;
          albedo += vec3(.12,.14,.115)*smoothstep(.61,.79,scale)*lichen;
          N = perturbNormal(N, np, vec3(14.0, 2.6, 14.0), 0.014, 1.05);
          rough = mix(0.56, 0.34, fissure * 0.4 + lichen * 0.35);
        } else if (uMatId == 1) {
          float trailMask = vUV.x;
          float leaf = fbm(np * 4.8);
          float mossN = fbm(np * 2.5 + 4.1);
          float puddle = smoothstep(0.50, 0.66, fbm(np * 0.85 + 9.2)) * (1.0 - smoothstep(0.06, 0.44, trailMask));
          vec3 mud = mix(vec3(0.006, 0.005, 0.006), vec3(0.022, 0.016, 0.014), smoothstep(0.42, 0.78, leaf));
          vec3 moss = mix(vec3(0.006, 0.018, 0.010), vec3(0.015, 0.044, 0.020), smoothstep(0.28, 0.78, mossN));
          albedo = mix(mud, moss, smoothstep(0.18, 0.72, trailMask + (leaf - 0.5) * 0.30));
          albedo = mix(albedo, vec3(0.006, 0.009, 0.014), puddle * 0.55);
          float grit = n3(np*102.);
          float shale = abs(n3(np*vec3(19.,6.,23.)+leaf*2.)-.5);
          albedo = mix(albedo,vec3(.068,.057,.043),smoothstep(.26,.42,shale)*grit*(1.-puddle));
          albedo *= .66+.74*grit;
          N = perturbNormal(N,np,vec3(23.,8.,23.),.006,.38*(1.-puddle));
          rough = mix(mix(0.40, 0.78, trailMask), 0.08, puddle);
          if (puddle > 0.08) {
            vec3 ripN = rainRipples(np.xz, uTime);
            N = normalize(mix(N, ripN, puddle * 0.90));
          }
        } else if (uMatId == 2) {
          float rockN = fbm(np * 3.6);
          float speck = n3(np * 24.0);
          float mossCap = smoothstep(0.32, 0.72, N.y + (rockN - 0.5) * 0.42);
          vec3 basalt = mix(vec3(0.010, 0.012, 0.016), vec3(0.036, 0.040, 0.046), smoothstep(0.25, 0.78, rockN));
          vec3 moss = mix(vec3(0.010, 0.028, 0.014), vec3(0.026, 0.056, 0.024), speck);
          albedo = mix(basalt, moss, mossCap * 0.85);
          N = perturbNormal(N, np, vec3(4.5), 0.025, 0.55);
          rough = mix(0.38, 0.76, mossCap);
        } else if (uMatId == 3) {
          float du = abs(vUV.x - 0.5) * 2.0;
          albedo = mix(vec3(0.007, 0.008, 0.009), mix(vec3(0.009, 0.020, 0.013), vec3(0.038, 0.040, 0.025), smoothstep(0.25, 0.9, du)), smoothstep(0.04, 0.14, du));
          rough = 0.48; sss = 0.68;
        } else if (uMatId == 4) {
          albedo = mix(vec3(0.006, 0.016, 0.010), vec3(0.018, 0.042, 0.022), fbm(np * 4.2));
          rough = 0.46; sss = 0.72;
        } else if (uMatId == 5) {
          float tip = smoothstep(0.18, 0.95, vUV.y);
          albedo = mix(vec3(0.006, 0.022, 0.012), vec3(0.018, 0.068, 0.028), tip);
          rough = 0.42; sss = 0.82;
        } else {
          float bf = fbm(vec3(np.x * 10.0, np.y * 4.0, np.z * 10.0));
          albedo = mix(vec3(0.003, 0.004, 0.006), vec3(0.014, 0.016, 0.020), bf);
          rough = mix(0.48, 0.28, smoothstep(0.45, 0.78, bf));
        }

        float shStatic = pcf(uStaticShadow, vSC, max(0.0028 * (1.0 - max(dot(N, L), 0.0)), 0.0012), 1.0 / 2048.0);
        float shPlayer = (uMatId == 1 || uMatId == 2) ? pcf(uPlayerShadow, vPC, 0.0024, 1.0 / 1024.0) : 1.0;
        float sh = min(shStatic, shPlayer);

        float NoL = max(dot(N, L), 0.0);
        float NoV = max(dot(N, V), 0.0);
        vec3 H = normalize(V + L);
        float spec = pow(max(dot(N, H), 0.0), mix(110.0, 12.0, rough)) * (1.0 - rough) * mix(0.55, 2.2, step(rough, 0.20));
        float backLit = pow(max(dot(V, -L), 0.0), 3.0) * sss;

        float hemi = N.y * 0.5 + 0.5;
        vec3 envAmb = uAmbCol * mix(0.32, 1.55, hemi);
        float ao = mix(0.14, 1.0, clamp(vAO, 0.0, 1.0));

        vec3 col = albedo * envAmb * ao;
        col += (albedo * NoL + vec3(spec) * NoL) * uKeyCol * sh;
        col += albedo * vec3(0.68, 0.94, 0.88) * backLit * (0.20 + 0.80 * sh) * 1.1;

        // Soft organic glossy black puddle reflections catching the moon & ripples
        if (uMatId == 1) {
          float puddleMask = smoothstep(0.32, 0.08, rough);
          if (puddleMask > 0.005) {
            float fres = pow(1.0 - NoV, 4.2);
            float moonGlint = pow(max(dot(reflect(-V, N), L), 0.0), 72.0) * 1.4;
            col += uGlowCol * puddleMask * (fres * 0.13 + moonGlint * (0.30 + 0.70 * sh));
          }
        }

        // Dynamic sword combat point light illuminating wet mud, bark & puddles!
        vec3 fxVec = uFxPos - vWP;
        float fxDist2 = dot(fxVec, fxVec);
        float fxAtt = 1.0 / (1.0 + fxDist2 * 0.24);
        vec3 fxL = fxVec * inversesqrt(max(fxDist2, 1e-4));
        float fxNoL = max(dot(N, fxL), 0.0);
        vec3 fxH = normalize(V + fxL);
        float fxSpec = pow(max(dot(N, fxH), 0.0), mix(90.0, 14.0, rough)) * (1.0 - rough);
        col += (albedo * fxNoL * 1.8 + vec3(fxSpec) * 1.05) * uFxCol * fxAtt;

        // Subtle ink-black silhouette rim on bark & ferns (no grey wash!)
        float rim = pow(1.0 - NoV, 3.6) * (0.18 + 0.82 * max(dot(V, -L) * 0.5 + 0.5, 0.0));
        col += uGlowCol * rim * (1.0 - rough * 0.45) * 0.085 * ao;

        float fogDist = max(0.0, dist - uFogStart);
        float fogAmt = clamp(1.0 - exp(-fogDist * uFogDens), 0.0, 0.995);
        float bank = exp(-abs(np.y-1.9)*.31)*smoothstep(1.,9.,dist);
        float vapour = n3(np*vec3(.22,.58,.22)+vec3(.041*uTime,0.,0.));
        vec3 haze = uFogCol + vec3(.021,.055,.092)*bank*(.25+smoothstep(.19,.84,vapour));
        float lowFog=exp(-abs(np.y-.46-.27*vapour)*2.2)*smoothstep(2.,10.,dist);
        haze += vec3(.012,.038,.048)*lowFog;
        col = mix(col,haze,fogAmt);
        float shaft = smoothstep(.46,.81,n3(vec3(np.xz*.35-np.y*L.xz*.37,uTime*.022)));
        col += vec3(.004,.014,.023)*shaft*fogAmt*bank;
        if (uRaySteps > 0) {
          float marchDist = min(dist, 20.0);
          float jitter = ign(gl_FragCoord.xy);
          vec3 stepV = (-V) * (marchDist / float(uRaySteps));
          vec3 p = uCamPos + stepV * jitter;
          float acc = 0.0;
          for (int i = 0; i < 16; i++) {
            if (i >= uRaySteps) break;
            float mistN = 0.72 + 0.28 * n3(p * 0.34 + vec3(uTime * 0.08, 0.0, uTime * 0.05));
            acc += shadowTap(p) * exp(-max(0.0, p.y - 1.2) * 0.14) * mistN;
            p += stepV;
          }
          float mu = max(dot(-V, L), 0.0);
          float phase = 0.10 + 0.90 * pow(mu, 4.8);
          col += uGlowCol * (acc / float(uRaySteps)) * (marchDist / 20.0) * phase * 0.10;
        }
        fragColor = vec4(col, 1.0);
      }
    `);

    // 4. Dual-fighter GGX PBR shader (8 materials: Body-kun + Katana + Saya + Rival Witch Gear)
    this.charProg = this._prog(`#version 300 es
      layout(location=0) in vec3 aPos;
      layout(location=1) in vec3 aNorm;
      layout(location=2) in float aAO;
      layout(location=3) in float aMatId;
      uniform mat4 uModel, uVP, uStaticLightVP;
      uniform mat3 uNormalMat;
      out vec3 vWP, vN;
      out float vAO, vMatId; out vec3 localP;
      out vec4 vSC;
      void main() {
        vec4 wp = uModel * vec4(aPos, 1.0);
        vWP = wp.xyz;
        vN = normalize(uNormalMat * aNorm);
        localP=aPos; vAO = aAO; vMatId = aMatId;
        vSC = uStaticLightVP * wp;
        gl_Position = uVP * wp;
      }
    `, `#version 300 es
      precision highp float;
      in vec3 vWP, vN;
      in float vAO, vMatId; in vec3 localP;
      in vec4 vSC;
      uniform vec3 uCamPos, uLightDir, uKeyCol, uFogCol, uGlowCol, uAmbCol;
      uniform vec3 uFxPos, uFxCol, uRimCol, uAuraCol;
      uniform float uFogDens, uFogStart, uAuraAmt;
      uniform vec3 uMatColor[8];
      uniform float uMatRough[8], uMatMetal[8];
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
        int mid = clamp(int(floor(vMatId + 0.5)), 0, 7);
        vec3 albedo = uMatColor[mid];
        float rough = uMatRough[mid], metal = uMatMetal[mid];
        // Object-space finishes stay registered to each rotating part.
        vec3 q = localP * 570.;
        float grain = sin(q.x+q.y)*sin(q.z-q.y)*.5+.5;
        float detail = 1.-smoothstep(.9,3.2,length(fwidth(q)));
        if(mid==7){
          float weave=sin(q.x+q.z)*sin(q.y*1.4);
          albedo *= .94+.24*weave*detail;
          rough = .77+.09*weave*detail;
        } else if(mid==3){
          float hamon=smoothstep(.38,.61,sin(localP.z*59.+sin(localP.z*23.))+localP.y*80.);
          albedo *= .72+.28*hamon;
          rough += .11*hamon+.06*grain*detail;
        } else if(mid==4){
          float strand=sin(q.x+q.z+4.*sin(localP.y*30.));
          rough+=.09*strand*detail;
          albedo*=1.+.32*strand*detail;
        } else rough+=.038*grain*detail;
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

        float hemi = N.y * 0.5 + 0.5;
        vec3 env = mix(uAmbCol * 1.2, uAmbCol * 3.8, hemi);
        float ao = mix(0.20, 1.0, clamp(vAO, 0.0, 1.0));
        vec3 col = (kD * albedo * env + (kD * albedo / 3.14159 + spec) * NoL * uKeyCol * mix(0.18, 1.0, sh)) * ao;

        // Cold Mugen anime key-bounce so face/mask/blades pop cleanly inside ink-black night
        vec3 fillDir = normalize(vec3(-0.62, 0.36, 0.68));
        float fNoL = max((dot(N, fillDir) + 0.16) / 1.16, 0.0);
        col += kD * albedo * vec3(0.09, 0.13, 0.22) * fNoL * ao;

        // Dynamic sword combat point light (gold-amber / electric-cyan flashes!)
        vec3 fxVec = uFxPos - vWP;
        float fxDist2 = dot(fxVec, fxVec);
        float fxAtt = 1.0 / (1.0 + fxDist2 * 0.30);
        vec3 fxL = fxVec * inversesqrt(max(fxDist2, 1e-4));
        float fxNoL = max(dot(N, fxL), 0.0);
        vec3 fxH = normalize(V + fxL);
        vec3 fxSpec = D_GGX(max(dot(N, fxH), 0.0), max(rough * rough, 0.04)) * F * 0.32;
        col += (kD * albedo * fxNoL + fxSpec) * uFxCol * fxAtt;

        // Extra crisp razor sheen on Katana Steel blade!
        if (mid == 3) {
          float edgeGleam = pow(1.0 - NoV, 1.8) * 1.4 + pow(max(dot(reflect(-V, N), L), 0.0), 42.0) * 3.2;
          col += vec3(0.84, 0.92, 1.05) * edgeGleam * 0.33;
        }
        // Stark eerie pale visibility lift for porcelain Rival face/bangs & sharp Mugen key rim
        if (mid == 6) {
          col += albedo * vec3(0.20, 0.25, 0.34) * max(dot(N, fillDir) * 0.5 + 0.5, 0.0);
        }

        // Sharp pale moonlight rim + combat telegraph/awakening Fresnel aura!
        // Hard light breaks and a cool edge on cloth and lacquer.
        float facing=dot(N,normalize(vec3(-.58,.75,-.34)));
        float band=.32+.44*smoothstep(-.14,-.085,facing)+.38*smoothstep(.54,.59,facing);
        if(mid!=3 && mid!=5){
          vec3 ink=vec3(.004,.012,.024)+albedo*vec3(.14,.23,.34);
          col=mix(col,ink*band*ao,.34)+col*.18*band;
          col+=vec3(.015,.042,.066)*smoothstep(.72,.77,facing)*ao;
          col*=.48+.52*smoothstep(.012,.065,NoV);
        }
        float rim = mix(pow(1.0-NoV,2.55),1.-smoothstep(.11,.22,NoV),.55);
        if(mid==3) col+=vec3(.09,.13,.17)*ao;
        col += uRimCol * rim * (0.09 + 0.42 * max(dot(N, L) * 0.5 + 0.5, 0.0)) * (1.0 - rough * 0.28) * .72 * ao;
        if (uAuraAmt > 0.005) {
          col += uAuraCol * pow(1.0 - NoV, 2.1) * uAuraAmt * 1.85;
        }

        float dist = length(uCamPos - vWP);
        float fogAmt = clamp(1.0 - exp(-max(0.0, dist - uFogStart) * (uFogDens * 0.62)), 0.0, 0.90);
        col = mix(col, uFogCol, fogAmt);
        fragColor = vec4(col, 1.0);
      }
    `);

    // 5. Real-time 3D HDR GPU Katana Slash Ribbon Trail shader!
    this.trailProg = this._prog(`#version 300 es
      layout(location=0) in vec3 aPos;
      layout(location=1) in vec2 aUV;
      layout(location=2) in vec3 aColA;
      layout(location=3) in vec3 aColB;
      layout(location=4) in float aAlpha;
      uniform mat4 uVP;
      out vec2 vUV;
      out vec3 vColA, vColB;
      out float vAlpha;
      void main() {
        vUV = aUV; vColA = aColA; vColB = aColB; vAlpha = aAlpha;
        gl_Position = uVP * vec4(aPos, 1.0);
      }
    `, `#version 300 es
      precision highp float;
      in vec2 vUV;
      in vec3 vColA, vColB;
      in float vAlpha;
      uniform float uTime;
      out vec4 fragColor;
      void main() {
        float ageFade = clamp(1.0 - vUV.x, 0.0, 1.0);
        float edge = 1.-.065*vUV.x*vUV.x;
        float tipMask = smoothstep(.48+.35*vUV.x,.94,vUV.y)*(1.-smoothstep(edge-.025,edge,vUV.y));
        float core=1.-smoothstep(.008,.038,abs(vUV.y-edge+.047));
        float thread=1.-smoothstep(.003,.014,abs(vUV.y-edge+.15+.04*vUV.x));
        vec3 color=mix(vColA,vColB,smoothstep(.18,.94,vUV.y));
        float a=(.29*tipMask+.91*core+.38*thread)*ageFade*clamp(vAlpha,0.,1.2);
        fragColor=vec4(mix(color*1.38,vec3(2.1,2.4,2.65),core*.75),min(1.,a));
      }
    `);

    // 6. 3D Crackling Lightning Bolts shader
    this.vfxLineProg = this._prog(`#version 300 es
      layout(location=0) in vec3 aPos;
      layout(location=1) in vec3 aCol;
      layout(location=2) in float aAlpha;
      uniform mat4 uVP;
      out vec3 vCol; out float vAlpha;
      void main() {
        vCol = aCol; vAlpha = aAlpha;
        gl_Position = uVP * vec4(aPos, 1.0);
      }
    `, `#version 300 es
      precision highp float;
      in vec3 vCol; in float vAlpha;
      out vec4 fragColor;
      void main() {
        if (vAlpha < 0.01) discard;
        fragColor = vec4(vCol * vAlpha * 3.4, vAlpha);
      }
    `);

    // 7. Expanding 3D Shockwave Ring shader
    this.ringProg = this._prog(`#version 300 es
      layout(location=0) in vec3 aPos;
      layout(location=1) in vec3 aCol;
      layout(location=2) in float aAlpha;
      uniform mat4 uVP;
      out vec3 vCol; out float vAlpha;
      void main() {
        vCol = aCol; vAlpha = aAlpha;
        gl_Position = uVP * vec4(aPos, 1.0);
      }
    `, `#version 300 es
      precision highp float;
      in vec3 vCol; in float vAlpha;
      out vec4 fragColor;
      void main() {
        if (vAlpha < 0.01) discard;
        fragColor = vec4(vCol * vAlpha * 1.15, vAlpha);
      }
    `);

    // 8. Slanted falling silver night rain streaks
    this.rainProg = this._prog(`#version 300 es
      layout(location=0) in vec3 aPos;
      layout(location=1) in float aTip;
      uniform mat4 uVP;
      out float vTip; out float vDist;
      uniform vec3 uCamPos;
      void main() {
        vTip = aTip;
        vDist = length(aPos - uCamPos);
        gl_Position = uVP * vec4(aPos, 1.0);
      }
    `, `#version 300 es
      precision highp float;
      in float vTip; in float vDist;
      out vec4 fragColor;
      void main() {
        float fade = 1.0 - smoothstep(2.0, 14.0, vDist);
        float a = mix(0.06, 0.56, vTip) * fade;
        fragColor = vec4(vec3(0.72, 0.84, 1.0) * a * 1.5, a);
      }
    `);

    // 9. Ground mist wisps & high-velocity steel spark particles
    this.partProg = this._prog(`#version 300 es
      layout(location=0) in vec3 aPos;
      layout(location=1) in vec4 aColSize;
      layout(location=2) in float aAlpha;
      uniform mat4 uVP;
      uniform float uScaleH;
      out vec3 vCol; out float vAlpha;
      void main() {
        vec4 cp = uVP * vec4(aPos, 1.0);
        gl_Position = cp;
        gl_PointSize = clamp((aColSize.w * uScaleH) / max(0.35, cp.w), 1.5, 28.0);
        vCol = aColSize.rgb; vAlpha = aAlpha;
      }
    `, `#version 300 es
      precision highp float;
      in vec3 vCol; in float vAlpha;
      out vec4 fragColor;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float soft = pow(max(0.0, 1.0 - d), 2.4);
        if (soft < 0.02) discard;
        fragColor = vec4(vCol * soft * vAlpha * 1.6, soft * vAlpha);
      }
    `);

    // 10. 2-Level Wide Separable HDR Bloom + 8-Tap Contact SSAO + ACES + Anime Impact Flash
    const postVS = `#version 300 es
      out vec2 vUV;
      void main() {
        vec2 p = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
        vUV = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0);
      }
    `;
    this.brightProg = this._prog(postVS, `#version 300 es
      precision highp float;
      in vec2 vUV; uniform sampler2D uTex; out vec4 fragColor;
      void main() {
        vec3 c = texture(uTex, vUV).rgb;
        float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
        fragColor = vec4(c * smoothstep(0.50, 1.35, lum), 1.0);
      }
    `);
    this.blurProg = this._prog(postVS, `#version 300 es
      precision highp float;
      in vec2 vUV; uniform sampler2D uTex; uniform vec2 uDir; out vec4 fragColor;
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
      uniform sampler2D uScene, uBloom1, uBloom2, uDepth;
      uniform float uBloomAmt, uExposure, uTime, uNear, uFar, uImpactFlash;
      uniform int uUseSSAO;
      uniform vec2 uInvRes;
      out vec4 fragColor;

      float linDepth(float d) {
        float z = d * 2.0 - 1.0;
        return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear));
      }
      float computeSSAO(vec2 uv) {
        float d0 = linDepth(texture(uDepth, uv).r);
        if (d0 > 24.0) return 1.0;
        float occ = 0.0;
        float ang = fract(sin(dot(uv * 512.0, vec2(12.9898, 78.233))) * 43758.5453) * 6.28318;
        float rad = clamp(0.45 / max(0.8, d0), 0.004, 0.022);
        for (int i = 0; i < 8; i++) {
          float a = ang + float(i) * 0.785398;
          vec2 off = vec2(cos(a), sin(a)) * rad * (0.45 + 0.55 * float(i) / 7.0);
          float ds = linDepth(texture(uDepth, uv + off).r);
          float diff = d0 - ds;
          if (diff > 0.03 && diff < 0.72) occ += 1.0;
        }
        return 1.0 - (occ / 8.0) * 0.48;
      }
      vec3 aces(vec3 x) { return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }

      void main() {
        vec2 q = vUV - 0.5;
        vec2 ca = q * (0.00045 + uImpactFlash * 0.0035);
        vec3 scene = vec3(
          texture(uScene, vUV + ca).r,
          texture(uScene, vUV).g,
          texture(uScene, vUV - ca).b
        );
        if(uUseSSAO==1){
          scene*=computeSSAO(vUV);
          float center=linDepth(texture(uDepth,vUV).r);
          vec2 du=uInvRes*vec2(1.1,0.);
          float closest=min(min(linDepth(texture(uDepth,vUV+du).r),linDepth(texture(uDepth,vUV-du).r)),
                            min(linDepth(texture(uDepth,vUV+du.yx).r),linDepth(texture(uDepth,vUV-du.yx).r)));
          float outline=smoothstep(.06,.19,(center-closest)/max(.1,center))*(1.-smoothstep(5.,12.,closest));
          scene*=1.-.68*outline;
        }

        vec3 bloom = texture(uBloom1, vUV).rgb * 0.65 + texture(uBloom2, vUV).rgb * 0.85;
        vec3 col = aces((scene + bloom * uBloomAmt) * uExposure);
        // Subtle cool-desaturated anime horror grading + heavy Mugen dark edge vignette
        float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
        col = mix(vec3(lum) * vec3(0.92, 0.96, 1.05), col, 0.88);
        col = mix(col, vec3(0.85, 0.94, 1.0) * 1.15, clamp(uImpactFlash, 0.0, 1.0) * 0.055);
        float vig = 1.0 - smoothstep(0.22, 0.78, dot(q, q) * 1.95) * 0.58;
        col *= vig;
        float grain = (fract(sin(dot(vUV * 640.0 + uTime * 1.1, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.009;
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
      return { matId: m.matId, doubleSided: m.doubleSided, vao, count: m.indices.length, idxType: u32 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT };
    });
  }

  uploadFigure(fig) {
    const gl = this.gl;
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
    for (const n of fig.nodes) upload(n.mesh);
    if (fig.meshes) Object.values(fig.meshes).forEach(upload);
  }

  _initPalettes() {
    // Slots 3..7 shared across Player & Rival (steel, lacquer, gold, porcelain, obsidian)
    for (const m of EXTRA_MATERIALS) {
      this._matCols[m.id*3] = m.baseColor[0]; this._matCols[m.id*3+1] = m.baseColor[1]; this._matCols[m.id*3+2] = m.baseColor[2];
      this._matRough[m.id] = m.roughness; this._matMetal[m.id] = m.metallic;
      this._rivalCols[m.id*3] = m.baseColor[0]; this._rivalCols[m.id*3+1] = m.baseColor[1]; this._rivalCols[m.id*3+2] = m.baseColor[2];
      this._rivalRough[m.id] = m.roughness; this._rivalMetal[m.id] = m.metallic;
    }
    // Rival body slots 0..2: obsidian shadow figure
    this._rivalCols.set([0.015,0.017,0.024, 0.010,0.012,0.018, 0.004,0.005,0.008], 0);
    this._rivalRough.set([0.46, 0.40, 0.85], 0);
    this._rivalMetal.set([0.06, 0.08, 0.00], 0);
    this.setFinish('gray');
  }

  setFinish(finish) {
    this.finish = finish;
    if (finish === 'black') {
      this._matCols.set([0.022,0.024,0.030, 0.014,0.016,0.022, 0.006,0.007,0.010], 0);
      this._matRough.set([0.32, 0.28, 0.72], 0);
      this._matMetal.set([0.08, 0.08, 0.00], 0);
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
    this.moteCount = 150;
    this.partPos = new Float32Array(this.maxParts * 3);
    this.partCol = new Float32Array(this.maxParts * 4);
    this.partAlpha = new Float32Array(this.maxParts);
    this.partVel = new Float32Array(this.maxParts * 3);
    this.partLife = new Float32Array(this.maxParts);
    this.partCursor = this.moteCount;

    for (let i = 0; i < this.moteCount; i++) {
      const r1 = ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1;
      const r2 = ((Math.sin(i * 78.233) * 43758.5453) % 1 + 1) % 1;
      const r3 = ((Math.sin(i * 39.425) * 43758.5453) % 1 + 1) % 1;
      this.partPos[i*3] = (r1 - 0.5) * 24;
      this.partPos[i*3+1] = 0.15 + r2 * 2.2;
      this.partPos[i*3+2] = -18 + r3 * 28;
      this.partCol[i*4] = 0.58; this.partCol[i*4+1] = 0.72; this.partCol[i*4+2] = 0.90;
      this.partCol[i*4+3] = 0.05 + r2 * 0.08;
      this.partAlpha[i] = 0.16 + r3 * 0.24;
    }

    this.partVAO = gl.createVertexArray();
    gl.bindVertexArray(this.partVAO);
    this.pPosBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pPosBuf); gl.bufferData(gl.ARRAY_BUFFER, this.partPos, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    this.pColBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pColBuf); gl.bufferData(gl.ARRAY_BUFFER, this.partCol, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
    this.pAlpBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pAlpBuf); gl.bufferData(gl.ARRAY_BUFFER, this.partAlpha, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }

  _initRain() {
    const gl = this.gl;
    this.maxRain = 380;
    this.rainSeeds = new Float32Array(this.maxRain * 3);
    this.rainVerts = new Float32Array(this.maxRain * 6);
    const tips = new Float32Array(this.maxRain * 2);
    for (let i = 0; i < this.maxRain; i++) {
      this.rainSeeds[i*3]   = (((Math.sin(i * 19.31) * 43758.5453) % 1) + 1) % 1;
      this.rainSeeds[i*3+1] = (((Math.sin(i * 47.77) * 43758.5453) % 1) + 1) % 1;
      this.rainSeeds[i*3+2] = (((Math.sin(i * 91.13) * 43758.5453) % 1) + 1) % 1;
      tips[i*2] = 0; tips[i*2+1] = 1;
    }
    this.rainVAO = gl.createVertexArray();
    gl.bindVertexArray(this.rainVAO);
    this.rainBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.rainBuf); gl.bufferData(gl.ARRAY_BUFFER, this.rainVerts, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    const tBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, tBuf); gl.bufferData(gl.ARRAY_BUFFER, tips, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }

  _initTrails() {
    const gl = this.gl;
    this.trails = { player: [], rival: [] };
    this.maxTrailVerts = 1024;
    this.trPos = new Float32Array(this.maxTrailVerts * 3);
    this.trUV = new Float32Array(this.maxTrailVerts * 2);
    this.trColA = new Float32Array(this.maxTrailVerts * 3);
    this.trColB = new Float32Array(this.maxTrailVerts * 3);
    this.trAlp = new Float32Array(this.maxTrailVerts);

    this.trailVAO = gl.createVertexArray();
    gl.bindVertexArray(this.trailVAO);
    const mk = (arr, loc, comps) => {
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, arr, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, comps, gl.FLOAT, false, 0, 0);
      return b;
    };
    this.trPosBuf = mk(this.trPos, 0, 3);
    this.trUVBuf = mk(this.trUV, 1, 2);
    this.trColABuf = mk(this.trColA, 2, 3);
    this.trColBBuf = mk(this.trColB, 3, 3);
    this.trAlpBuf = mk(this.trAlp, 4, 1);
    gl.bindVertexArray(null);
  }

  _initLightning() {
    const gl = this.gl;
    this.bolts = [];
    this.maxBoltSegs = 256;
    this.ltPos = new Float32Array(this.maxBoltSegs * 6);
    this.ltCol = new Float32Array(this.maxBoltSegs * 6);
    this.ltAlp = new Float32Array(this.maxBoltSegs * 2);
    this.ltVAO = gl.createVertexArray();
    gl.bindVertexArray(this.ltVAO);
    const mk = (arr, loc, comps) => {
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, arr, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, comps, gl.FLOAT, false, 0, 0);
      return b;
    };
    this.ltPosBuf = mk(this.ltPos, 0, 3);
    this.ltColBuf = mk(this.ltCol, 1, 3);
    this.ltAlpBuf = mk(this.ltAlp, 2, 1);
    gl.bindVertexArray(null);
  }

  _initRings() {
    const gl = this.gl;
    this.rings = [];
    this.maxRingVerts = 16 * 24 * 6;
    this.rgPos = new Float32Array(this.maxRingVerts * 3);
    this.rgCol = new Float32Array(this.maxRingVerts * 3);
    this.rgAlp = new Float32Array(this.maxRingVerts);
    this.rgVAO = gl.createVertexArray();
    gl.bindVertexArray(this.rgVAO);
    const mk = (arr, loc, comps) => {
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, arr, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, comps, gl.FLOAT, false, 0, 0);
      return b;
    };
    this.rgPosBuf = mk(this.rgPos, 0, 3);
    this.rgColBuf = mk(this.rgCol, 1, 3);
    this.rgAlpBuf = mk(this.rgAlp, 2, 1);
    gl.bindVertexArray(null);
  }

  pushTrail(who, base, tip, colA, colB, maxAge = 0.22, intensity = 1.8) {
    const list = this.trails[who];
    if (!list) return;
    list.push({
      base: [base[0], base[1], base[2]],
      tip: [tip[0], tip[1], tip[2]],
      colA: [colA[0], colA[1], colA[2]],
      colB: [colB[0], colB[1], colB[2]],
      age: 0,
      maxAge,
      intensity,
      brk: false,
    });
    if (list.length > 72) list.shift();
  }

  breakTrail(who) {
    const list = this.trails[who];
    if (list && list.length > 0) list[list.length - 1].brk = true;
  }

  spawnLightning(p0, p1, color = [1.0, 0.78, 0.24], life = 0.20, jag = 0.28) {
    const steps = 7;
    const pts = [[p0[0], p0[1], p0[2]]];
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const j = jag * Math.sin(t * Math.PI);
      pts.push([
        p0[0] + (p1[0] - p0[0]) * t + (Math.random() - 0.5) * j * 2,
        p0[1] + (p1[1] - p0[1]) * t + (Math.random() - 0.5) * j * 2,
        p0[2] + (p1[2] - p0[2]) * t + (Math.random() - 0.5) * j * 2,
      ]);
    }
    pts.push([p1[0], p1[1], p1[2]]);
    for (let i = 0; i < steps; i++) {
      this.bolts.push({ a: pts[i], b: pts[i + 1], col: color, age: 0, life });
    }
    if (this.bolts.length > this.maxBoltSegs) this.bolts.splice(0, this.bolts.length - this.maxBoltSegs);
  }

  spawnRing(pos, normal, r0, r1, color = [0.28, 0.90, 1.0], life = 0.28) {
    const n = v3.norm(normal || [0, 1, 0]);
    const ref = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const u = v3.norm(v3.cross(n, ref));
    const v = v3.norm(v3.cross(n, u));
    this.rings.push({ pos: v3.clone(pos), u, v, r0, r1, col: color, age: 0, life });
    if (this.rings.length > 16) this.rings.shift();
  }

  spawnBurst(x, y, z, count, color = [0.76, 0.86, 1.0], speed = 1.9, size = 0.085) {
    for (let i = 0; i < count; i++) {
      const idx = this.partCursor;
      this.partCursor = this.moteCount + ((this.partCursor - this.moteCount + 1) % (this.maxParts - this.moteCount));
      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.35 + Math.random() * 0.85);
      this.partPos[idx*3] = x + (Math.random() - 0.5) * 0.28;
      this.partPos[idx*3+1] = y + Math.random() * 0.12;
      this.partPos[idx*3+2] = z + (Math.random() - 0.5) * 0.28;
      this.partVel[idx*3] = Math.cos(ang) * spd;
      this.partVel[idx*3+1] = 0.65 + Math.random() * speed * 0.85;
      this.partVel[idx*3+2] = Math.sin(ang) * spd;
      this.partCol[idx*4] = color[0]; this.partCol[idx*4+1] = color[1]; this.partCol[idx*4+2] = color[2];
      this.partCol[idx*4+3] = size * (0.7 + Math.random() * 0.6);
      this.partLife[idx] = 0.42 + Math.random() * 0.36;
      this.partAlpha[idx] = 0.90;
    }
  }

  updateVFX(dt) {
    for (const key of ['player', 'rival']) {
      const list = this.trails[key];
      let i = 0;
      while (i < list.length) {
        list[i].age += dt;
        if (list[i].age >= list[i].maxAge) list.splice(i, 1);
        else i++;
      }
    }
    let bi = 0;
    while (bi < this.bolts.length) {
      this.bolts[bi].age += dt;
      if (this.bolts[bi].age >= this.bolts[bi].life) this.bolts.splice(bi, 1);
      else bi++;
    }
    let ri = 0;
    while (ri < this.rings.length) {
      this.rings[ri].age += dt;
      if (this.rings[ri].age >= this.rings[ri].life) this.rings.splice(ri, 1);
      else ri++;
    }
  }

  updateParticles(dt, playerPos) {
    this.time += dt;
    this.updateVFX(dt);
    for (let i = 0; i < this.moteCount; i++) {
      this.partPos[i*3] += Math.sin(this.time * 0.4 + i) * 0.10 * dt;
      this.partPos[i*3+1] += (0.03 + Math.cos(this.time * 0.55 + i * 1.7) * 0.04) * dt;
      if (this.partPos[i*3+1] > 2.5) this.partPos[i*3+1] = 0.15;
    }
    for (let i = this.moteCount; i < this.maxParts; i++) {
      if (this.partLife[i] <= 0) { this.partAlpha[i] = 0; continue; }
      this.partLife[i] -= dt;
      this.partVel[i*3+1] -= 3.8 * dt;
      this.partPos[i*3] += this.partVel[i*3] * dt;
      this.partPos[i*3+1] += this.partVel[i*3+1] * dt;
      this.partPos[i*3+2] += this.partVel[i*3+2] * dt;
      this.partAlpha[i] = Math.max(0, this.partLife[i] * 1.25);
    }
    const px = playerPos[0], py = playerPos[1], pz = playerPos[2];
    for (let i = 0; i < this.maxRain; i++) {
      const s0 = this.rainSeeds[i*3], s1 = this.rainSeeds[i*3+1], s2 = this.rainSeeds[i*3+2];
      const rx = px + (s0 - 0.5) * 18.0 + ((this.time * -1.4 + s2 * 10.0) % 18.0 - 9.0) * 0.25;
      const ry = py + 11.0 - (((this.time * (14.5 + s0 * 4.5) + s1 * 12.0)) % 12.0);
      const rz = pz + (s2 - 0.5) * 18.0;
      const len = 0.52 + s1 * 0.34;
      this.rainVerts[i*6]   = rx + 0.08; this.rainVerts[i*6+1] = ry + len; this.rainVerts[i*6+2] = rz - 0.03;
      this.rainVerts[i*6+3] = rx;        this.rainVerts[i*6+4] = ry;       this.rainVerts[i*6+5] = rz;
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

  _renderPlayerShadow(px, py, pz, extraFigs) {
    const gl = this.gl;
    const eye = [px + this.lightDir[0] * 12, py + this.lightDir[1] * 12, pz + this.lightDir[2] * 12];
    this.playerLightVP = m4.multiply(m4.ortho(-4.8, 4.8, -4.8, 4.8, 2, 26), m4.lookAt(eye, [px, py + 0.8, pz], [0, 1, 0]));
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.playerShadow.fbo);
    gl.viewport(0, 0, this.playerShadow.size, this.playerShadow.size);
    gl.clearColor(1, 1, 1, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    gl.useProgram(this.shadowProg);
    const uMVP = gl.getUniformLocation(this.shadowProg, 'uMVP');
    gl.uniform1i(gl.getUniformLocation(this.shadowProg, 'uMatId'), 0);
    const drawFigShadow = (fig) => {
      for (const n of fig.nodes) {
        const g = this.meshCache.get(n.mesh);
        if (!g) continue;
        gl.uniformMatrix4fv(uMVP, false, m4.multiply(this.playerLightVP, n.worldMatrix));
        gl.bindVertexArray(g.vao);
        gl.drawElements(gl.TRIANGLES, g.count, g.idxType, 0);
      }
    };
    drawFigShadow(this.fig);
    if (extraFigs) for (const ef of extraFigs) if (ef.fig && ef.visible !== false) drawFigShadow(ef.fig);
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  _buildTrailBuffer() {
    let v = 0;
    const pushV = (p, u, vv, cA, cB, a) => {
      if (v >= this.maxTrailVerts) return;
      this.trPos[v*3] = p[0]; this.trPos[v*3+1] = p[1]; this.trPos[v*3+2] = p[2];
      this.trUV[v*2] = u; this.trUV[v*2+1] = vv;
      this.trColA[v*3] = cA[0]; this.trColA[v*3+1] = cA[1]; this.trColA[v*3+2] = cA[2];
      this.trColB[v*3] = cB[0]; this.trColB[v*3+1] = cB[1]; this.trColB[v*3+2] = cB[2];
      this.trAlp[v] = a;
      v++;
    };
    for (const key of ['player', 'rival']) {
      const list = this.trails[key];
      for (let i = 0; i < list.length - 1; i++) {
        const s0 = list[i], s1 = list[i + 1];
        if (s0.brk) continue;
        const u0 = s0.age / s0.maxAge;
        const u1 = s1.age / s1.maxAge;
        pushV(s0.base, u0, 0, s0.colA, s0.colB, s0.intensity);
        pushV(s0.tip,  u0, 1, s0.colA, s0.colB, s0.intensity);
        pushV(s1.tip,  u1, 1, s1.colA, s1.colB, s1.intensity);
        pushV(s0.base, u0, 0, s0.colA, s0.colB, s0.intensity);
        pushV(s1.tip,  u1, 1, s1.colA, s1.colB, s1.intensity);
        pushV(s1.base, u1, 0, s1.colA, s1.colB, s1.intensity);
      }
    }
    return v;
  }

  _buildLightningBuffer() {
    let v = 0;
    for (const b of this.bolts) {
      if (v + 2 > this.maxBoltSegs * 2) break;
      const a = Math.max(0, 1 - b.age / b.life);
      this.ltPos[v*3] = b.a[0]; this.ltPos[v*3+1] = b.a[1]; this.ltPos[v*3+2] = b.a[2];
      this.ltCol[v*3] = b.col[0]; this.ltCol[v*3+1] = b.col[1]; this.ltCol[v*3+2] = b.col[2];
      this.ltAlp[v] = a; v++;
      this.ltPos[v*3] = b.b[0]; this.ltPos[v*3+1] = b.b[1]; this.ltPos[v*3+2] = b.b[2];
      this.ltCol[v*3] = b.col[0]; this.ltCol[v*3+1] = b.col[1]; this.ltCol[v*3+2] = b.col[2];
      this.ltAlp[v] = a; v++;
    }
    return v;
  }

  _buildRingBuffer() {
    let v = 0;
    const segs = 24;
    for (const rg of this.rings) {
      const t = rg.age / rg.life;
      if (t >= 1) continue;
      const ease = 1 - Math.pow(1 - t, 3);
      const rMid = rg.r0 + (rg.r1 - rg.r0) * ease;
      const w = (0.035 + 0.065 * (1 - t)) * Math.max(0.45, rMid * 0.14);
      const rIn = Math.max(0.02, rMid - w), rOut = rMid + w;
      const a = Math.pow(1 - t, 1.5);
      for (let i = 0; i < segs; i++) {
        if (v + 6 > this.maxRingVerts) break;
        const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
        const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
        const pt = (r, c, s) => [
          rg.pos[0] + (rg.u[0]*c + rg.v[0]*s) * r,
          rg.pos[1] + (rg.u[1]*c + rg.v[1]*s) * r,
          rg.pos[2] + (rg.u[2]*c + rg.v[2]*s) * r,
        ];
        const i0 = pt(rIn, c0, s0), o0 = pt(rOut, c0, s0), o1 = pt(rOut, c1, s1), i1 = pt(rIn, c1, s1);
        for (const p of [i0, o0, o1, i0, o1, i1]) {
          this.rgPos[v*3] = p[0]; this.rgPos[v*3+1] = p[1]; this.rgPos[v*3+2] = p[2];
          this.rgCol[v*3] = rg.col[0]; this.rgCol[v*3+1] = rg.col[1]; this.rgCol[v*3+2] = rg.col[2];
          this.rgAlp[v] = a; v++;
        }
      }
    }
    return v;
  }

  _blurPass(srcRT, dstRT, dx, dy) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, dstRT.fbo);
    gl.viewport(0, 0, dstRT.w, dstRT.h);
    gl.useProgram(this.blurProg);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, srcRT.tex);
    gl.uniform1i(gl.getUniformLocation(this.blurProg, 'uTex'), 0);
    gl.uniform2f(gl.getUniformLocation(this.blurProg, 'uDir'), dx, dy);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  render(camPos, camTarget, fovDeg, playerPos, extraFigs = [], fxState = null) {
    const gl = this.gl;
    const qual = QUALITY_PRESETS[this.qualityKey] || QUALITY_PRESETS.ultra;
    const fxPos = (fxState && fxState.lightPos) ? fxState.lightPos : [playerPos[0], playerPos[1] + 1.4, playerPos[2]];
    const fxCol = (fxState && fxState.lightCol) ? fxState.lightCol : [0, 0, 0];
    const impactFlash = (fxState && fxState.impactFlash) ? fxState.impactFlash : 0;

    this._renderPlayerShadow(playerPos[0], playerPos[1], playerPos[2], extraFigs);

    const near = 0.14, far = 95;
    const vp = m4.multiply(m4.perspective(fovDeg * DEG2RAD, this.width / this.height, near, far), m4.lookAt(camPos, camTarget, [0, 1, 0]));
    const invVP = invertMat4(vp);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.hdrRT.fbo);
    gl.viewport(0, 0, this.width, this.height);
    gl.clearColor(NIGHT.fogCol[0], NIGHT.fogCol[1], NIGHT.fogCol[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // 1. Pitch-black Mugen sky dome
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    gl.useProgram(this.skyProg);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.skyProg, 'uInvVP'), false, invVP);
    gl.uniform3fv(gl.getUniformLocation(this.skyProg, 'uCamPos'), camPos);
    gl.uniform3fv(gl.getUniformLocation(this.skyProg, 'uLightDir'), this.lightDir);
    gl.uniform1f(gl.getUniformLocation(this.skyProg, 'uTime'), this.time);
    gl.bindVertexArray(this.quadVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // 2. Dark forest geometry
    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(this.forestProg);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.forestProg, 'uVP'), false, vp);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.forestProg, 'uStaticLightVP'), false, this.staticLightVP);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.forestProg, 'uPlayerLightVP'), false, this.playerLightVP);
    gl.uniform1f(gl.getUniformLocation(this.forestProg, 'uTime'), this.time);
    gl.uniform1f(gl.getUniformLocation(this.forestProg, 'uFogDens'), NIGHT.fogDens);
    gl.uniform1f(gl.getUniformLocation(this.forestProg, 'uFogStart'), NIGHT.fogStart);
    gl.uniform1i(gl.getUniformLocation(this.forestProg, 'uRaySteps'), qual.raySteps);
    gl.uniform3fv(gl.getUniformLocation(this.forestProg, 'uCamPos'), camPos);
    gl.uniform3fv(gl.getUniformLocation(this.forestProg, 'uLightDir'), this.lightDir);
    gl.uniform3fv(gl.getUniformLocation(this.forestProg, 'uKeyCol'), NIGHT.keyCol);
    gl.uniform3fv(gl.getUniformLocation(this.forestProg, 'uFogCol'), NIGHT.fogCol);
    gl.uniform3fv(gl.getUniformLocation(this.forestProg, 'uGlowCol'), NIGHT.glowCol);
    gl.uniform3fv(gl.getUniformLocation(this.forestProg, 'uAmbCol'), NIGHT.ambCol);
    gl.uniform3fv(gl.getUniformLocation(this.forestProg, 'uFxPos'), fxPos);
    gl.uniform3fv(gl.getUniformLocation(this.forestProg, 'uFxCol'), fxCol);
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

    // 3. Player Body-kun + Witch-Hat Rival
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    gl.useProgram(this.charProg);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.charProg, 'uVP'), false, vp);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.charProg, 'uStaticLightVP'), false, this.staticLightVP);
    gl.uniform3fv(gl.getUniformLocation(this.charProg, 'uCamPos'), camPos);
    gl.uniform3fv(gl.getUniformLocation(this.charProg, 'uLightDir'), this.lightDir);
    gl.uniform3fv(gl.getUniformLocation(this.charProg, 'uKeyCol'), NIGHT.keyCol);
    gl.uniform3fv(gl.getUniformLocation(this.charProg, 'uFogCol'), NIGHT.fogCol);
    gl.uniform3fv(gl.getUniformLocation(this.charProg, 'uGlowCol'), NIGHT.glowCol);
    gl.uniform3fv(gl.getUniformLocation(this.charProg, 'uAmbCol'), NIGHT.ambCol);
    gl.uniform3fv(gl.getUniformLocation(this.charProg, 'uFxPos'), fxPos);
    gl.uniform3fv(gl.getUniformLocation(this.charProg, 'uFxCol'), fxCol);
    gl.uniform1f(gl.getUniformLocation(this.charProg, 'uFogDens'), NIGHT.fogDens);
    gl.uniform1f(gl.getUniformLocation(this.charProg, 'uFogStart'), NIGHT.fogStart);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.staticShadow.tex);
    gl.uniform1i(gl.getUniformLocation(this.charProg, 'uStaticShadow'), 0);

    const uModel = gl.getUniformLocation(this.charProg, 'uModel');
    const uNrm = gl.getUniformLocation(this.charProg, 'uNormalMat');
    const uMatC = gl.getUniformLocation(this.charProg, 'uMatColor');
    const uMatR = gl.getUniformLocation(this.charProg, 'uMatRough');
    const uMatM = gl.getUniformLocation(this.charProg, 'uMatMetal');
    const uRimC = gl.getUniformLocation(this.charProg, 'uRimCol');
    const uAuraC = gl.getUniformLocation(this.charProg, 'uAuraCol');
    const uAuraA = gl.getUniformLocation(this.charProg, 'uAuraAmt');

    const drawFig = (fig, cols, roughs, metals, rimCol, auraCol, auraAmt) => {
      gl.uniform3fv(uMatC, cols);
      gl.uniform1fv(uMatR, roughs);
      gl.uniform1fv(uMatM, metals);
      gl.uniform3fv(uRimC, rimCol);
      gl.uniform3fv(uAuraC, auraCol);
      gl.uniform1f(uAuraA, auraAmt);
      for (const n of fig.nodes) {
        const g = this.meshCache.get(n.mesh);
        if (!g) continue;
        gl.uniformMatrix4fv(uModel, false, n.worldMatrix);
        gl.uniformMatrix3fv(uNrm, false, m4.normalMatrix3(n.worldMatrix));
        gl.bindVertexArray(g.vao);
        gl.drawElements(gl.TRIANGLES, g.count, g.idxType, 0);
      }
    };

    const pRim = (fxState && fxState.playerRim) || NIGHT.glowCol;
    const pAura = (fxState && fxState.playerAuraCol) || [1.0, 0.72, 0.16];
    const pAuraA = (fxState && fxState.playerAuraAmt) || 0.0;
    drawFig(this.fig, this._matCols, this._matRough, this._matMetal, pRim, pAura, pAuraA);

    for (const ef of extraFigs) {
      if (!ef.fig || ef.visible === false) continue;
      drawFig(
        ef.fig,
        ef.isRival ? this._rivalCols : this._matCols,
        ef.isRival ? this._rivalRough : this._matRough,
        ef.isRival ? this._rivalMetal : this._matMetal,
        ef.rimCol || [0.72, 0.84, 1.02],
        ef.auraCol || [0.95, 0.18, 0.34],
        ef.auraAmt || 0.0
      );
    }

    // 4. HDR Additive Combat VFX (3D Blade Trails, Shockwave Rings, Lightning, Rain, Sparks!)
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE); gl.depthMask(false); gl.disable(gl.CULL_FACE);

    const trailVCount = this._buildTrailBuffer();
    if (trailVCount > 0) {
      gl.useProgram(this.trailProg);
      gl.uniformMatrix4fv(gl.getUniformLocation(this.trailProg, 'uVP'), false, vp);
      gl.uniform1f(gl.getUniformLocation(this.trailProg, 'uTime'), this.time);
      gl.bindVertexArray(this.trailVAO);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.trPosBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.trPos.subarray(0, trailVCount * 3));
      gl.bindBuffer(gl.ARRAY_BUFFER, this.trUVBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.trUV.subarray(0, trailVCount * 2));
      gl.bindBuffer(gl.ARRAY_BUFFER, this.trColABuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.trColA.subarray(0, trailVCount * 3));
      gl.bindBuffer(gl.ARRAY_BUFFER, this.trColBBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.trColB.subarray(0, trailVCount * 3));
      gl.bindBuffer(gl.ARRAY_BUFFER, this.trAlpBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.trAlp.subarray(0, trailVCount));
      gl.drawArrays(gl.TRIANGLES, 0, trailVCount);
    }

    const ringVCount = this._buildRingBuffer();
    if (ringVCount > 0) {
      gl.useProgram(this.ringProg);
      gl.uniformMatrix4fv(gl.getUniformLocation(this.ringProg, 'uVP'), false, vp);
      gl.bindVertexArray(this.rgVAO);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.rgPosBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.rgPos.subarray(0, ringVCount * 3));
      gl.bindBuffer(gl.ARRAY_BUFFER, this.rgColBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.rgCol.subarray(0, ringVCount * 3));
      gl.bindBuffer(gl.ARRAY_BUFFER, this.rgAlpBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.rgAlp.subarray(0, ringVCount));
      gl.drawArrays(gl.TRIANGLES, 0, ringVCount);
    }

    const ltVCount = this._buildLightningBuffer();
    if (ltVCount > 0) {
      gl.useProgram(this.vfxLineProg);
      gl.uniformMatrix4fv(gl.getUniformLocation(this.vfxLineProg, 'uVP'), false, vp);
      gl.bindVertexArray(this.ltVAO);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.ltPosBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.ltPos.subarray(0, ltVCount * 3));
      gl.bindBuffer(gl.ARRAY_BUFFER, this.ltColBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.ltCol.subarray(0, ltVCount * 3));
      gl.bindBuffer(gl.ARRAY_BUFFER, this.ltAlpBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.ltAlp.subarray(0, ltVCount));
      gl.drawArrays(gl.LINES, 0, ltVCount);
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, this.rainBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.rainVerts);
    gl.useProgram(this.rainProg);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.rainProg, 'uVP'), false, vp);
    gl.uniform3fv(gl.getUniformLocation(this.rainProg, 'uCamPos'), camPos);
    gl.bindVertexArray(this.rainVAO);
    gl.drawArrays(gl.LINES, 0, Math.min(this.maxRain, qual.rainCount) * 2);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.pPosBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.partPos);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pColBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.partCol);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pAlpBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.partAlpha);
    gl.useProgram(this.partProg);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.partProg, 'uVP'), false, vp);
    gl.uniform1f(gl.getUniformLocation(this.partProg, 'uScaleH'), this.height * 0.9);
    gl.bindVertexArray(this.partVAO);
    gl.drawArrays(gl.POINTS, 0, this.maxParts);
    gl.depthMask(true); gl.disable(gl.BLEND);

    // 5. 2-Level Wide Separable HDR Bloom
    gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(this.quadVAO);
    if (qual.bloom) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloom1A.fbo);
      gl.viewport(0, 0, this.bloom1A.w, this.bloom1A.h);
      gl.useProgram(this.brightProg);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.hdrRT.tex);
      gl.uniform1i(gl.getUniformLocation(this.brightProg, 'uTex'), 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      this._blurPass(this.bloom1A, this.bloom1B, 1.4 / this.bloom1A.w, 0.0);
      this._blurPass(this.bloom1B, this.bloom1A, 0.0, 1.4 / this.bloom1A.h);
      this._blurPass(this.bloom1A, this.bloom2B, 2.2 / this.bloom2A.w, 0.0);
      this._blurPass(this.bloom2B, this.bloom2A, 0.0, 2.2 / this.bloom2A.h);
    }

    // 6. Final composite
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);
    gl.useProgram(this.compProg);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.hdrRT.tex);
    gl.uniform1i(gl.getUniformLocation(this.compProg, 'uScene'), 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, qual.bloom ? this.bloom1A.tex : this.hdrRT.tex);
    gl.uniform1i(gl.getUniformLocation(this.compProg, 'uBloom1'), 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, qual.bloom ? this.bloom2A.tex : this.hdrRT.tex);
    gl.uniform1i(gl.getUniformLocation(this.compProg, 'uBloom2'), 2);
    const useSSAO = this.hasDepthTex && qual.ssao;
    if (useSSAO) {
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, this.hdrRT.depthTex);
      gl.uniform1i(gl.getUniformLocation(this.compProg, 'uDepth'), 3);
    }
    gl.uniform1i(gl.getUniformLocation(this.compProg, 'uUseSSAO'), useSSAO ? 1 : 0);
    gl.uniform1f(gl.getUniformLocation(this.compProg, 'uBloomAmt'), qual.bloom ? NIGHT.bloomAmt : 0.0);
    gl.uniform1f(gl.getUniformLocation(this.compProg, 'uExposure'), NIGHT.exposure);
    gl.uniform1f(gl.getUniformLocation(this.compProg, 'uTime'), this.time);
    gl.uniform1f(gl.getUniformLocation(this.compProg, 'uNear'), near);
    gl.uniform1f(gl.getUniformLocation(this.compProg, 'uFar'), far);
    gl.uniform1f(gl.getUniformLocation(this.compProg, 'uImpactFlash'), impactFlash);
    gl.uniform2f(gl.getUniformLocation(this.compProg, 'uInvRes'), 1 / this.width, 1 / this.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }
}
