// Core 3D math, vector/matrix/quaternion utilities, and smooth sculpting helpers.
// Shared between Bun GLB/OBJ exporters and the bundled WebGL2 browser preview.

export const PI = Math.PI;
export const TAU = Math.PI * 2;
export const DEG2RAD = Math.PI / 180;

export function clamp(x, lo, hi) {
  return x < lo ? lo : x > hi ? hi : x;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1e-9), 0, 1);
  return t * t * (3 - 2 * t);
}

export function smootherstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1e-9), 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export function gauss(d, sigma) {
  const k = d / sigma;
  return Math.exp(-0.5 * k * k);
}

export function gauss2(dx, sx, dy, sy) {
  const a = dx / sx;
  const b = dy / sy;
  return Math.exp(-0.5 * (a * a + b * b));
}

export function wrapAngle(a) {
  let r = a % TAU;
  if (r > PI) r -= TAU;
  if (r < -PI) r += TAU;
  return r;
}

export function angDiff(a, b) {
  return wrapAngle(a - b);
}

export function gaussAng(theta, center, sigma) {
  return gauss(angDiff(theta, center), sigma);
}

export function superEllipse(theta, rx, rz, p = 2) {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  const e = 2 / p;
  const x = Math.sign(c) * Math.pow(Math.abs(c), e) * rx;
  const z = Math.sign(s) * Math.pow(Math.abs(s), e) * rz;
  return [x, z];
}

// Vec3 helpers (arrays of length 3)
export const v3 = {
  create: (x = 0, y = 0, z = 0) => [x, y, z],
  clone: (a) => [a[0], a[1], a[2]],
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  scale: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  addScaled: (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ],
  lenSq: (a) => a[0] * a[0] + a[1] * a[1] + a[2] * a[2],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  norm: (a) => {
    const l = Math.hypot(a[0], a[1], a[2]);
    return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0];
  },
  lerp: (a, b, t) => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ],
  dist: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
  transformPoint: (m, p) => [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
  ],
  transformDir: (m, p) => [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2],
  ],
};

// Catmull-Rom 1D & 3D spline evaluation
export function catmullRom1(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (
    2 * p1 +
    (-p0 + p2) * t +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * t3
  );
}

export function catmullRom3(p0, p1, p2, p3, t) {
  return [
    catmullRom1(p0[0], p1[0], p2[0], p3[0], t),
    catmullRom1(p0[1], p1[1], p2[1], p3[1], t),
    catmullRom1(p0[2], p1[2], p2[2], p3[2], t),
  ];
}

// Smooth piecewise interpolation along an array of [t, val] keyframes
export function evalCurve(keys, t) {
  if (t <= keys[0][0]) return keys[0][1];
  const n = keys.length;
  if (t >= keys[n - 1][0]) return keys[n - 1][1];
  let i = 0;
  while (i < n - 2 && t > keys[i + 1][0]) i++;
  const k0 = keys[Math.max(0, i - 1)];
  const k1 = keys[i];
  const k2 = keys[i + 1];
  const k3 = keys[Math.min(n - 1, i + 2)];
  const span = k2[0] - k1[0];
  const u = span > 1e-9 ? (t - k1[0]) / span : 0;
  return catmullRom1(k0[1], k1[1], k2[1], k3[1], u);
}

export function evalPolyline(pts, t) {
  const n = pts.length;
  if (n === 1) return v3.clone(pts[0]);
  const f = clamp(t, 0, 1) * (n - 1);
  const i = Math.min(n - 2, Math.floor(f));
  const u = f - i;
  const p0 = pts[Math.max(0, i - 1)];
  const p1 = pts[i];
  const p2 = pts[i + 1];
  const p3 = pts[Math.min(n - 1, i + 2)];
  return catmullRom3(p0, p1, p2, p3, u);
}

// Column-major 4x4 matrices (WebGL & glTF standard)
export const m4 = {
  identity: () => new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1,
  ]),
  clone: (a) => new Float32Array(a),
  multiply: (a, b) => {
    const out = new Float32Array(16);
    for (let col = 0; col < 4; col++) {
      const b0 = b[col * 4 + 0];
      const b1 = b[col * 4 + 1];
      const b2 = b[col * 4 + 2];
      const b3 = b[col * 4 + 3];
      out[col * 4 + 0] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
      out[col * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
      out[col * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
      out[col * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
    }
    return out;
  },
  translation: (x, y, z) => new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    x, y, z, 1,
  ]),
  rotX: (rad) => {
    const c = Math.cos(rad), s = Math.sin(rad);
    return new Float32Array([
      1, 0, 0, 0,
      0, c, s, 0,
      0, -s, c, 0,
      0, 0, 0, 1,
    ]);
  },
  rotY: (rad) => {
    const c = Math.cos(rad), s = Math.sin(rad);
    return new Float32Array([
      c, 0, -s, 0,
      0, 1, 0, 0,
      s, 0, c, 0,
      0, 0, 0, 1,
    ]);
  },
  rotZ: (rad) => {
    const c = Math.cos(rad), s = Math.sin(rad);
    return new Float32Array([
      c, s, 0, 0,
      -s, c, 0, 0,
      0, 0, 1, 0,
      0, 0, 0, 1,
    ]);
  },
  trs: (pos, rotXYZ, scale = [1, 1, 1]) => {
    const q = quat.fromEulerXYZ(rotXYZ[0], rotXYZ[1], rotXYZ[2]);
    return m4.fromQuatPosScale(q, pos, scale);
  },
  fromQuatPosScale: (q, pos, s = [1, 1, 1]) => {
    const x = q[0], y = q[1], z = q[2], w = q[3];
    const x2 = x + x, y2 = y + y, z2 = z + z;
    const xx = x * x2, xy = x * y2, xz = x * z2;
    const yy = y * y2, yz = y * z2, zz = z * z2;
    const wx = w * x2, wy = w * y2, wz = w * z2;
    const sx = s[0], sy = s[1], sz = s[2];
    return new Float32Array([
      (1 - (yy + zz)) * sx, (xy + wz) * sx, (xz - wy) * sx, 0,
      (xy - wz) * sy, (1 - (xx + zz)) * sy, (yz + wx) * sy, 0,
      (xz + wy) * sz, (yz - wx) * sz, (1 - (xx + yy)) * sz, 0,
      pos[0], pos[1], pos[2], 1,
    ]);
  },
  perspective: (fovYRad, aspect, near, far) => {
    const f = 1 / Math.tan(fovYRad * 0.5);
    const nf = 1 / (near - far);
    return new Float32Array([
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) * nf, -1,
      0, 0, 2 * far * near * nf, 0,
    ]);
  },
  ortho: (l, r, b, t, n, f) => {
    const rl = 1 / (r - l);
    const tb = 1 / (t - b);
    const fn = 1 / (f - n);
    return new Float32Array([
      2 * rl, 0, 0, 0,
      0, 2 * tb, 0, 0,
      0, 0, -2 * fn, 0,
      -(r + l) * rl, -(t + b) * tb, -(f + n) * fn, 1,
    ]);
  },
  lookAt: (eye, target, up = [0, 1, 0]) => {
    const z = v3.norm(v3.sub(eye, target));
    let x = v3.cross(up, z);
    if (v3.lenSq(x) < 1e-8) x = v3.cross([0, 0, 1], z);
    x = v3.norm(x);
    const y = v3.cross(z, x);
    return new Float32Array([
      x[0], y[0], z[0], 0,
      x[1], y[1], z[1], 0,
      x[2], y[2], z[2], 0,
      -v3.dot(x, eye), -v3.dot(y, eye), -v3.dot(z, eye), 1,
    ]);
  },
  normalMatrix3: (m) => {
    const a00 = m[0], a01 = m[1], a02 = m[2];
    const a10 = m[4], a11 = m[5], a12 = m[6];
    const a20 = m[8], a21 = m[9], a22 = m[10];
    const b01 = a22 * a11 - a12 * a21;
    const b11 = -a22 * a10 + a12 * a20;
    const b21 = a21 * a10 - a11 * a20;
    let det = a00 * b01 + a01 * b11 + a02 * b21;
    if (Math.abs(det) < 1e-12) {
      return new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    }
    det = 1 / det;
    // inverse-transpose in column-major
    return new Float32Array([
      b01 * det,
      b11 * det,
      b21 * det,
      (-a22 * a01 + a02 * a21) * det,
      (a22 * a00 - a02 * a20) * det,
      (-a21 * a00 + a01 * a20) * det,
      (a12 * a01 - a02 * a11) * det,
      (-a12 * a00 + a02 * a10) * det,
      (a11 * a00 - a01 * a10) * det,
    ]);
  },
};

// Quaternions [x, y, z, w]
export const quat = {
  identity: () => [0, 0, 0, 1],
  multiply: (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ],
  normalize: (q) => {
    const l = Math.hypot(q[0], q[1], q[2], q[3]);
    return l > 1e-12 ? [q[0] / l, q[1] / l, q[2] / l, q[3] / l] : [0, 0, 0, 1];
  },
  // Matches extrinsic Z * Y * X (i.e. apply X, then Y, then Z)
  fromEulerXYZ: (rx, ry, rz) => {
    const cx = Math.cos(rx * 0.5), sx = Math.sin(rx * 0.5);
    const cy = Math.cos(ry * 0.5), sy = Math.sin(ry * 0.5);
    const cz = Math.cos(rz * 0.5), sz = Math.sin(rz * 0.5);
    return quat.normalize([
      sx * cy * cz - cx * sy * sz,
      cx * sy * cz + sx * cy * sz,
      cx * cy * sz - sx * sy * cz,
      cx * cy * cz + sx * sy * sz,
    ]);
  },
  fromAxisAngle: (axis, rad) => {
    const a = v3.norm(axis);
    const s = Math.sin(rad * 0.5);
    return [a[0] * s, a[1] * s, a[2] * s, Math.cos(rad * 0.5)];
  },
  fromUnitVectors: (from, to) => {
    const a = v3.norm(from);
    const b = v3.norm(to);
    const d = v3.dot(a, b);
    if (d < -0.999999) {
      let ortho = v3.cross([1, 0, 0], a);
      if (v3.lenSq(ortho) < 1e-6) ortho = v3.cross([0, 0, 1], a);
      return quat.fromAxisAngle(ortho, PI);
    }
    const c = v3.cross(a, b);
    return quat.normalize([c[0], c[1], c[2], 1 + d]);
  },
  toEulerXYZ: (q) => {
    // Convert quaternion to matrix then extract XYZ matching rotZ*rotY*rotX
    const m = m4.fromQuatPosScale(q, [0, 0, 0], [1, 1, 1]);
    // m[2] = -sin(y)
    const sy = clamp(-m[2], -1, 1);
    const ry = Math.asin(sy);
    let rx, rz;
    if (Math.abs(sy) < 0.9999) {
      rx = Math.atan2(m[6], m[10]);
      rz = Math.atan2(m[1], m[0]);
    } else {
      rx = Math.atan2(-m[9], m[5]);
      rz = 0;
    }
    return [rx, ry, rz];
  },
};

export function makeBasisFromUp(upDir, fwdHint = [0, 0, 1]) {
  const up = v3.norm(upDir);
  let right = v3.cross(up, fwdHint);
  if (v3.lenSq(right) < 1e-6) right = v3.cross(up, [1, 0, 0]);
  right = v3.norm(right);
  const fwd = v3.norm(v3.cross(right, up));
  return { right, fwd, up };
}
