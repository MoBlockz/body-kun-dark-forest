// Samurai Jack Pitch-Black Midnight HDR WebGL2 Renderer:
// - ALWAYS pitch-black night: zero daytime/dawn modes
// - Giant luminous silver full moon with craters & corona peering through black crooked branches
// - Stark chiaroscuro dual shadows (2048x2048 alpha-cutout static + 1024x1024 dynamic player)
// - Razor-sharp silver Fresnel moonlight rim lighting on Body-kun, wet bark, twigs, rocks & ferns
// - Animated concentric raindrop puddle ripples & slanted falling silver night rain streaks
// - 16-step Interleaved Gradient Noise volumetric silver moonbeams
// - Readable depth texture + 8-tap rotated-spiral contact SSAO (with safe fallback)
// - 2-level wide separable HDR bloom + ACES filmic grading + subtle chromatic aberration & film grain

import { DEG2RAD, m4, v3 } from './math.js';
import { MATERIALS } from './sculpt.js';

export const QUALITY_PRESETS = {
  ultra: { name: 'Ultra', raySteps: 16, dprCap: 2.0, bloom: true, ssao: true, rainCount: 380 },
  high:  { name: 'High',  raySteps: 10, dprCap: 1.5, bloom: true, ssao: true, rainCount: 260 },
  perf:  { name: 'Perf',  raySteps: 5,  dprCap: 1.0, bloom: false, ssao: false, rainCount: 140 },
};

// Fixed pitch-black midnight palette (Samurai Jack high-contrast silver-on-ink)
const NIGHT = {
  fogCol:   [0.0018, 0.0028, 0.0048],
  skyBot:   [0.0020, 0.0032, 0.0060],
  skyTop:   [0.0045, 0.0080, 0.0170],
  glowCol:  [0.86, 0.94, 1.06],
  keyCol:   [4.8, 5.4, 6.4],
  ambCol:   [0.011, 0.017, 0.030],
  fogDens:  0.088,
  fogStart: 3.4,
  exposure: 1.06,
  bloomAmt: 0.44,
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

    // Giant Samurai Jack full moon slightly lower so it sits squarely inside the canopy archway on opening frame!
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

    this._initPrograms();
    this._initShadows();
    this._uploadForest();
    this._uploadBodyKun();
    this._initParticles();
    this._initRain();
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

    // 2. Pitch-black midnight sky dome + stars + GIANT Samurai Jack silver full moon with lunar craters!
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
      uniform float uTime, uFogDens, uFogStart;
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
        // Pitch-black midnight void!
        vec3 col = mix(vec3(0.0018, 0.0028, 0.0055), vec3(0.0040, 0.0072, 0.0155), smoothstep(0.0, 0.72, h));

        // Faint crisp twinkling stars high in midnight sky
        if (rd.y > 0.08) {
          vec3 sp = floor(rd * 260.0);
          float sr = h31(sp);
          if (sr > 0.9965) {
            float tw = 0.65 + 0.35 * sin(uTime * 2.2 + sr * 120.0);
            col += vec3(0.55, 0.66, 0.85) * pow((sr - 0.9965) / 0.0035, 2.0) * tw * 1.4;
          }
        }

        // Subtle giant luminous full moon disc (Samurai Jack stark silhouette backdrop!)
        float mu = max(dot(rd, L), 0.0);
        col += vec3(0.22, 0.28, 0.36) * pow(mu, 12.0) * 1.15;
        col += vec3(0.85, 0.94, 1.08) * pow(mu, 90.0) * 1.6;

        float discEdge = smoothstep(0.9912, 0.9926, mu);
        if (discEdge > 0.001) {
          // Subtle lunar maria craters inside the crisp full moon disc
          float maria = n3(rd * 26.0) * 0.6 + n3(rd * 58.0) * 0.4;
          vec3 moonCol = mix(vec3(2.4, 2.8, 3.4), vec3(5.6, 6.2, 7.2), smoothstep(0.28, 0.72, maria));
          col = mix(col, moonCol, discEdge);
        }
        fragColor = vec4(col, 1.0);
      }
    `);

    // 3. Rain-slick high-contrast Samurai Jack forest shader (HDR + puddle ripples + 16-step volumetric moonbeams)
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
        if (uMatId == 3 || uMatId == 4 || uMatId == 5) {
          float amp = (uMatId == 5) ? 0.048 * aUV.y : 0.072 * aUV.y;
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
      // Animated concentric raindrop ripples across wet muddy trail puddles!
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

        vec3 albedo = vec3(0.015);
        float rough = 0.65, sss = 0.0;
        vec3 np = vWP;

        if (uMatId == 0) {
          // High-relief wet scaly conifer bark + crisp silver-sage crustose lichen flecks
          float fissure = smoothstep(0.22, 0.78, fbm(vec3(np.x * 14.0, np.y * 2.2, np.z * 14.0)));
          float fine = n3(vec3(np.x * 38.0, np.y * 12.0, np.z * 38.0));
          float lichen = smoothstep(0.54, 0.70, fbm(vec3(np.x * 7.8, np.y * 6.0, np.z * 7.8))) * smoothstep(0.32, 0.76, fine);
          float moss = smoothstep(1.9, 0.08, np.y) * smoothstep(0.42, 0.72, fbm(np * 3.6));
          albedo = mix(vec3(0.008, 0.008, 0.009), vec3(0.036, 0.034, 0.036), fissure);
          albedo = mix(albedo, vec3(0.24, 0.27, 0.26), lichen * 0.90);
          albedo = mix(albedo, vec3(0.016, 0.044, 0.022), moss * 0.70);
          N = perturbNormal(N, np, vec3(14.0, 2.6, 14.0), 0.014, 1.05);
          rough = mix(0.56, 0.34, fissure * 0.4 + lichen * 0.35);
        } else if (uMatId == 1) {
          // Wet muddy trail + glossy puddles with animated concentric raindrop ripples!
          float trailMask = vUV.x;
          float leaf = fbm(np * 4.8);
          float mossN = fbm(np * 2.5 + 4.1);
          float puddle = smoothstep(0.50, 0.66, fbm(np * 0.85 + 9.2)) * (1.0 - smoothstep(0.06, 0.44, trailMask));
          vec3 mud = mix(vec3(0.009, 0.007, 0.007), vec3(0.034, 0.022, 0.016), smoothstep(0.42, 0.78, leaf));
          vec3 moss = mix(vec3(0.008, 0.026, 0.014), vec3(0.022, 0.068, 0.028), smoothstep(0.28, 0.78, mossN));
          albedo = mix(mud, moss, smoothstep(0.18, 0.72, trailMask + (leaf - 0.5) * 0.30));
          albedo = mix(albedo, vec3(0.010, 0.014, 0.020), puddle * 0.55);
          rough = mix(mix(0.40, 0.78, trailMask), 0.08, puddle);
          if (puddle > 0.08) {
            vec3 ripN = rainRipples(np.xz, uTime);
            N = normalize(mix(N, ripN, puddle * 0.90));
          }
        } else if (uMatId == 2) {
          float rockN = fbm(np * 3.6);
          float speck = n3(np * 24.0);
          float mossCap = smoothstep(0.32, 0.72, N.y + (rockN - 0.5) * 0.42);
          vec3 basalt = mix(vec3(0.014, 0.016, 0.020), vec3(0.048, 0.052, 0.058), smoothstep(0.25, 0.78, rockN));
          vec3 moss = mix(vec3(0.014, 0.042, 0.020), vec3(0.040, 0.086, 0.034), speck);
          albedo = mix(basalt, moss, mossCap * 0.85);
          N = perturbNormal(N, np, vec3(4.5), 0.025, 0.55);
          rough = mix(0.38, 0.76, mossCap);
        } else if (uMatId == 3) {
          float du = abs(vUV.x - 0.5) * 2.0;
          albedo = mix(vec3(0.010, 0.010, 0.010), mix(vec3(0.012, 0.028, 0.016), vec3(0.054, 0.056, 0.032), smoothstep(0.25, 0.9, du)), smoothstep(0.04, 0.14, du));
          rough = 0.48; sss = 0.78;
        } else if (uMatId == 4) {
          albedo = mix(vec3(0.009, 0.024, 0.014), vec3(0.028, 0.062, 0.030), fbm(np * 4.2));
          rough = 0.46; sss = 0.82;
        } else if (uMatId == 5) {
          float tip = smoothstep(0.18, 0.95, vUV.y);
          albedo = mix(vec3(0.009, 0.036, 0.018), vec3(0.028, 0.105, 0.042), tip);
          rough = 0.42; sss = 0.90;
        } else {
          float bf = fbm(vec3(np.x * 10.0, np.y * 4.0, np.z * 10.0));
          albedo = mix(vec3(0.005, 0.006, 0.008), vec3(0.018, 0.020, 0.024), bf);
          rough = mix(0.48, 0.28, smoothstep(0.45, 0.78, bf));
        }

        float shStatic = pcf(uStaticShadow, vSC, max(0.0028 * (1.0 - max(dot(N, L), 0.0)), 0.0012), 1.0 / 2048.0);
        float shPlayer = (uMatId == 1 || uMatId == 2) ? pcf(uPlayerShadow, vPC, 0.0024, 1.0 / 1024.0) : 1.0;
        float sh = min(shStatic, shPlayer);

        float NoL = max(dot(N, L), 0.0);
        float NoV = max(dot(N, V), 0.0);
        vec3 H = normalize(V + L);
        float spec = pow(max(dot(N, H), 0.0), mix(110.0, 12.0, rough)) * (1.0 - rough) * mix(0.65, 2.8, step(rough, 0.20));
        float backLit = pow(max(dot(V, -L), 0.0), 3.0) * sss;

        // Soft cool rain-slick specular & razor-sharp Samurai Jack rim outline (readable in total midnight!)
        float hemi = N.y * 0.5 + 0.5;
        vec3 envAmb = uAmbCol * mix(0.42, 1.85, hemi);
        float ao = mix(0.18, 1.0, clamp(vAO, 0.0, 1.0));

        vec3 col = albedo * envAmb * ao;
        col += (albedo * NoL + vec3(spec) * NoL) * uKeyCol * sh;
        col += albedo * vec3(0.78, 1.10, 0.96) * backLit * (0.28 + 0.72 * sh) * 1.5;

        // Gleaming wet puddle reflection of the luminous full moon!
        if (uMatId == 1 && rough < 0.20) {
          float fres = pow(1.0 - NoV, 3.6);
          float moonGlint = pow(max(dot(reflect(-V, N), L), 0.0), 56.0) * 5.8;
          col += uGlowCol * (fres * 0.72 + moonGlint * (0.35 + 0.65 * sh));
        }

        // Razor-sharp Samurai Jack silver Fresnel rim outline carving every dark trunk & twig out of the black night!
        float rim = pow(1.0 - NoV, 2.8) * (0.28 + 0.72 * max(dot(V, -L) * 0.5 + 0.5, 0.0));
        col += uGlowCol * rim * (1.0 - rough * 0.42) * 0.30 * ao;

        // Pitch-black midnight distance swallow (distant trees vanish into total ink black!)
        float fogDist = max(0.0, dist - uFogStart);
        float fogAmt = clamp(1.0 - exp(-fogDist * uFogDens), 0.0, 0.985);
        col = mix(col, uFogCol, fogAmt);

        // 16-step smooth IGN volumetric silver moonbeams slicing through the pitch-black trees!
        if (uRaySteps > 0) {
          float marchDist = min(dist, 24.0);
          float jitter = ign(gl_FragCoord.xy);
          vec3 stepV = (-V) * (marchDist / float(uRaySteps));
          vec3 p = uCamPos + stepV * jitter;
          float acc = 0.0;
          for (int i = 0; i < 16; i++) {
            if (i >= uRaySteps) break;
            float mistN = 0.65 + 0.35 * n3(p * 0.38 + vec3(uTime * 0.10, 0.0, uTime * 0.06));
            acc += shadowTap(p) * exp(-max(0.0, p.y - 1.2) * 0.10) * mistN;
            p += stepV;
          }
          float mu = max(dot(-V, L), 0.0);
          float phase = 0.18 + 0.82 * pow(mu, 3.6);
          col += uGlowCol * (acc / float(uRaySteps)) * (marchDist / 24.0) * phase * 0.52;
        }
        fragColor = vec4(col, 1.0);
      }
    `);

    // 4. Samurai Jack moonlit Body-kun GGX PBR shader (3 unarmed materials, razor-sharp silver rim!)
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
      in vec3 vWP, vN;
      in float vAO, vMatId;
      in vec4 vSC;
      uniform vec3 uCamPos, uLightDir, uKeyCol, uFogCol, uGlowCol, uAmbCol;
      uniform float uFogDens, uFogStart;
      uniform vec3 uMatColor[3];
      uniform float uMatRough[3], uMatMetal[3];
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
        int mid = clamp(int(floor(vMatId + 0.5)), 0, 2);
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

        // Dramatic moonlit sculptural key + cool subtle bounce + iconic Samurai Jack razor-sharp silver rim!
        float hemi = N.y * 0.5 + 0.5;
        vec3 env = mix(uAmbCol * 1.4, uAmbCol * 4.2, hemi);
        float ao = mix(0.22, 1.0, clamp(vAO, 0.0, 1.0));
        vec3 col = (kD * albedo * env + (kD * albedo / 3.14159 + spec) * NoL * uKeyCol * mix(0.18, 1.0, sh)) * ao;

        // Subtle cool side silhouette bounce so muscular planes stay crisp inside pitch-black night
        vec3 fillDir = normalize(vec3(-0.65, 0.35, 0.65));
        float fNoL = max((dot(N, fillDir) + 0.15) / 1.15, 0.0);
        col += kD * albedo * vec3(0.12, 0.17, 0.26) * fNoL * ao;

        // Bold crisp silver moonlight rim edge (iconic Samurai Jack hero silhouette!)
        float rim = pow(1.0 - NoV, 2.75);
        col += uGlowCol * rim * (0.48 + 0.72 * max(dot(N, L) * 0.5 + 0.5, 0.0)) * (1.0 - rough * 0.35) * 0.92 * ao;

        float dist = length(uCamPos - vWP);
        float fogAmt = clamp(1.0 - exp(-max(0.0, dist - uFogStart) * (uFogDens * 0.70)), 0.0, 0.92);
        col = mix(col, uFogCol, fogAmt);
        fragColor = vec4(col, 1.0);
      }
    `);

    // Pitch-black rain streaks & bold silver rim light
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
        float fade = 1.0 - smoothstep(2.0, 15.0, vDist);
        float a = mix(0.08, 0.68, vTip) * fade;
        fragColor = vec4(vec3(0.78, 0.88, 1.0) * a * 1.8, a);
      }
    `);

    // 6. Ground-mist wisps & dynamic jump/landing splash particles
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
        fragColor = vec4(vCol * soft * vAlpha, soft * vAlpha);
      }
    `);

    // 7. 2-Level Wide Separable HDR Bloom + 8-Tap Contact SSAO + ACES Night Composite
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
        fragColor = vec4(c * smoothstep(0.62, 1.55, lum), 1.0);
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
      uniform float uBloomAmt, uExposure, uTime, uNear, uFar;
      uniform int uUseSSAO;
      uniform vec2 uInvRes;
      out vec4 fragColor;

      float linDepth(float d) {
        float z = d * 2.0 - 1.0;
        return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear));
      }
      float computeSSAO(vec2 uv) {
        float d0 = linDepth(texture(uDepth, uv).r);
        if (d0 > 26.0) return 1.0;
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
        return 1.0 - (occ / 8.0) * 0.42;
      }
      vec3 aces(vec3 x) { return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }

      void main() {
        // Subtle radial lens chromatic aberration
        vec2 q = vUV - 0.5;
        vec2 ca = q * 0.0018;
        vec3 scene = vec3(
          texture(uScene, vUV + ca).r,
          texture(uScene, vUV).g,
          texture(uScene, vUV - ca).b
        );
        if (uUseSSAO == 1) scene *= computeSSAO(vUV);

        vec3 bloom = texture(uBloom1, vUV).rgb * 0.60 + texture(uBloom2, vUV).rgb * 0.75;
        vec3 col = aces((scene + bloom * uBloomAmt) * uExposure);
        // Deep Samurai Jack cinema vignette + fine ISO midnight film grain
        float vig = 1.0 - smoothstep(0.28, 0.84, dot(q, q) * 1.72) * 0.44;
        col *= vig;
        float grain = (fract(sin(dot(vUV * 640.0 + uTime * 1.1, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.016;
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
    this._matCols = new Float32Array(9);
    this._matRough = new Float32Array(3);
    this._matMetal = new Float32Array(3);
    this.setFinish('gray');
  }

  setFinish(finish) {
    this.finish = finish;
    if (finish === 'black') {
      this._matCols.set([0.022,0.024,0.030, 0.014,0.016,0.022, 0.006,0.007,0.010]);
      this._matRough.set([0.32, 0.28, 0.72]);
      this._matMetal.set([0.08, 0.08, 0.00]);
    } else {
      MATERIALS.forEach((m, i) => {
        this._matCols[i*3] = m.baseColor[0]; this._matCols[i*3+1] = m.baseColor[1]; this._matCols[i*3+2] = m.baseColor[2];
        this._matRough[i] = m.roughness; this._matMetal[i] = m.metallic;
      });
    }
  }

  _initParticles() {
    const gl = this.gl;
    this.maxParts = 300;
    this.moteCount = 160;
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
      this.partCol[i*4] = 0.72; this.partCol[i*4+1] = 0.84; this.partCol[i*4+2] = 0.98;
      this.partCol[i*4+3] = 0.05 + r2 * 0.08;
      this.partAlpha[i] = 0.22 + r3 * 0.30;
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
      this.partAlpha[idx] = 0.85;
    }
  }

  updateParticles(dt, playerPos) {
    this.time += dt;
    for (let i = 0; i < this.moteCount; i++) {
      this.partPos[i*3] += Math.sin(this.time * 0.4 + i) * 0.10 * dt;
      this.partPos[i*3+1] += (0.03 + Math.cos(this.time * 0.55 + i * 1.7) * 0.04) * dt;
      if (this.partPos[i*3+1] > 2.5) this.partPos[i*3+1] = 0.15;
    }
    for (let i = this.moteCount; i < this.maxParts; i++) {
      if (this.partLife[i] <= 0) { this.partAlpha[i] = 0; continue; }
      this.partLife[i] -= dt;
      this.partVel[i*3+1] -= 3.2 * dt;
      this.partPos[i*3] += this.partVel[i*3] * dt;
      this.partPos[i*3+1] += this.partVel[i*3+1] * dt;
      this.partPos[i*3+2] += this.partVel[i*3+2] * dt;
      this.partAlpha[i] = Math.max(0, this.partLife[i] * 1.15);
    }
    // Update slanted falling night rain wrapping inside an 18x12x18m volume around player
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

  _renderPlayerShadow(px, py, pz) {
    const gl = this.gl;
    const eye = [px + this.lightDir[0] * 12, py + this.lightDir[1] * 12, pz + this.lightDir[2] * 12];
    this.playerLightVP = m4.multiply(m4.ortho(-3.6, 3.6, -3.6, 3.6, 2, 26), m4.lookAt(eye, [px, py + 0.8, pz], [0, 1, 0]));
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.playerShadow.fbo);
    gl.viewport(0, 0, this.playerShadow.size, this.playerShadow.size);
    gl.clearColor(1, 1, 1, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    gl.useProgram(this.shadowProg);
    const uMVP = gl.getUniformLocation(this.shadowProg, 'uMVP');
    gl.uniform1i(gl.getUniformLocation(this.shadowProg, 'uMatId'), 0);
    for (const n of this.fig.nodes) {
      const g = this.meshCache.get(n.mesh);
      if (!g) continue;
      gl.uniformMatrix4fv(uMVP, false, m4.multiply(this.playerLightVP, n.worldMatrix));
      gl.bindVertexArray(g.vao);
      gl.drawElements(gl.TRIANGLES, g.count, g.idxType, 0);
    }
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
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

  render(camPos, camTarget, fovDeg, playerPos) {
    const gl = this.gl;
    const qual = QUALITY_PRESETS[this.qualityKey] || QUALITY_PRESETS.ultra;
    this._renderPlayerShadow(playerPos[0], playerPos[1], playerPos[2]);

    const near = 0.14, far = 95;
    const vp = m4.multiply(m4.perspective(fovDeg * DEG2RAD, this.width / this.height, near, far), m4.lookAt(camPos, camTarget, [0, 1, 0]));
    const invVP = invertMat4(vp);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.hdrRT.fbo);
    gl.viewport(0, 0, this.width, this.height);
    gl.clearColor(NIGHT.fogCol[0], NIGHT.fogCol[1], NIGHT.fogCol[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // Pitch-black midnight sky dome + giant silver full moon
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    gl.useProgram(this.skyProg);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.skyProg, 'uInvVP'), false, invVP);
    gl.uniform3fv(gl.getUniformLocation(this.skyProg, 'uCamPos'), camPos);
    gl.uniform3fv(gl.getUniformLocation(this.skyProg, 'uLightDir'), this.lightDir);
    gl.uniform1f(gl.getUniformLocation(this.skyProg, 'uTime'), this.time);
    gl.bindVertexArray(this.quadVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Forest geometry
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

    // Articulated unarmed Body-kun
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
    gl.uniform1f(gl.getUniformLocation(this.charProg, 'uFogDens'), NIGHT.fogDens);
    gl.uniform1f(gl.getUniformLocation(this.charProg, 'uFogStart'), NIGHT.fogStart);
    gl.uniform3fv(gl.getUniformLocation(this.charProg, 'uMatColor'), this._matCols);
    gl.uniform1fv(gl.getUniformLocation(this.charProg, 'uMatRough'), this._matRough);
    gl.uniform1fv(gl.getUniformLocation(this.charProg, 'uMatMetal'), this._matMetal);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.staticShadow.tex);
    gl.uniform1i(gl.getUniformLocation(this.charProg, 'uStaticShadow'), 0);

    const uModel = gl.getUniformLocation(this.charProg, 'uModel');
    const uNrm = gl.getUniformLocation(this.charProg, 'uNormalMat');
    for (const n of this.fig.nodes) {
      const g = this.meshCache.get(n.mesh);
      if (!g) continue;
      gl.uniformMatrix4fv(uModel, false, n.worldMatrix);
      gl.uniformMatrix3fv(uNrm, false, m4.normalMatrix3(n.worldMatrix));
      gl.bindVertexArray(g.vao);
      gl.drawElements(gl.TRIANGLES, g.count, g.idxType, 0);
    }

    // Slanted falling silver night rain streaks
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE); gl.depthMask(false); gl.disable(gl.CULL_FACE);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.rainBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.rainVerts);
    gl.useProgram(this.rainProg);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.rainProg, 'uVP'), false, vp);
    gl.uniform3fv(gl.getUniformLocation(this.rainProg, 'uCamPos'), camPos);
    gl.bindVertexArray(this.rainVAO);
    gl.drawArrays(gl.LINES, 0, Math.min(this.maxRain, qual.rainCount) * 2);

    // Low mist wisps & dynamic jump/footstep particles
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pPosBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.partPos);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pColBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.partCol);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pAlpBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.partAlpha);
    gl.useProgram(this.partProg);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.partProg, 'uVP'), false, vp);
    gl.uniform1f(gl.getUniformLocation(this.partProg, 'uScaleH'), this.height * 0.9);
    gl.bindVertexArray(this.partVAO);
    gl.drawArrays(gl.POINTS, 0, this.maxParts);
    gl.depthMask(true); gl.disable(gl.BLEND);

    // 2-Level Wide Separable HDR Bloom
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

    // Final composite with SSAO, wide bloom, ACES tone mapping, chromatic aberration & night film grain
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
    gl.uniform2f(gl.getUniformLocation(this.compProg, 'uInvRes'), 1 / this.width, 1 / this.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }
}
