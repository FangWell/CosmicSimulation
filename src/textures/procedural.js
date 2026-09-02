/**
 * 程序化纹理生成器 v2
 * - 1024×512 等距柱状投影，逐像素 fBm 值噪声（x 方向周期环绕，无接缝）
 * - 结果按参数缓存，场景切换瞬间复用
 */
import * as THREE from 'three';

const TAU = Math.PI * 2;

/** 可复现的伪随机数生成器 */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ── 纹理缓存 ──
const TEX_CACHE = new Map();
function cached(key, gen) {
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const tex = gen();
  TEX_CACHE.set(key, tex);
  return tex;
}

function makeCanvas(size) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return canvas;
}

function toTexture(canvas) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16; // three 会自动钳制到硬件上限
  return tex;
}

function clamp01(v) {
  return Math.min(1, Math.max(0, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function sstep(a, b, x) {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

function hexToRgb(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** hex 调色板 → 256 级 RGB 查找表 */
function paletteLUT(palette, n = 256) {
  const lut = new Uint8ClampedArray(n * 3);
  for (let i = 0; i < n; i++) {
    const t = (i / (n - 1)) * (palette.length - 1);
    const k = Math.min(palette.length - 2, Math.floor(t));
    const f = t - k;
    const a = hexToRgb(palette[k]);
    const b = hexToRgb(palette[k + 1]);
    lut[i * 3] = a[0] + (b[0] - a[0]) * f;
    lut[i * 3 + 1] = a[1] + (b[1] - a[1]) * f;
    lut[i * 3 + 2] = a[2] + (b[2] - a[2]) * f;
  }
  return lut;
}

// ── 周期性值噪声 / fBm（x 方向按 px 周期环绕，保证球面经度无缝） ──
// 也导出供陨石几何等外部使用
export function createNoise(rand) {
  const perm = new Uint8Array(512);
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = (rand() * (i + 1)) | 0;
    const t = p[i];
    p[i] = p[j];
    p[j] = t;
  }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];

  function lattice(x, y, px) {
    return perm[(perm[x % px] + (y & 255)) & 255] / 255;
  }

  function noise(x, y, px) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    let x0 = xi % px;
    if (x0 < 0) x0 += px;
    const x1 = x0 + 1 === px ? 0 : x0 + 1;
    const y0 = yi & 255;
    const y1 = (yi + 1) & 255;
    const a = lattice(x0, y0, px);
    const b = lattice(x1, y0, px);
    const c = lattice(x0, y1, px);
    const d = lattice(x1, y1, px);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }

  function fbm(x, y, octaves, px) {
    let sum = 0;
    let amp = 1;
    let freq = 1;
    let norm = 0;
    let period = px;
    for (let o = 0; o < octaves; o++) {
      sum += noise(x * freq, y * freq, period) * amp;
      norm += amp;
      amp *= 0.5;
      freq *= 2;
      period *= 2;
    }
    return sum / norm;
  }

  return { noise, fbm };
}

/** 三维值噪声 / fBm（用于星云等体素结构，任意方向无接缝要求） */
export function createNoise3D(rand) {
  const perm = new Uint8Array(512);
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = (rand() * (i + 1)) | 0;
    const t = p[i];
    p[i] = p[j];
    p[j] = t;
  }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];

  function lattice(ix, iy, iz) {
    return perm[(perm[(perm[ix & 255] + (iy & 255)) & 255] + (iz & 255)) & 255] / 255;
  }

  function noise(x, y, z) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const zi = Math.floor(z);
    const xf = x - xi;
    const yf = y - yi;
    const zf = z - zi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const w = zf * zf * (3 - 2 * zf);
    const c000 = lattice(xi, yi, zi);
    const c100 = lattice(xi + 1, yi, zi);
    const c010 = lattice(xi, yi + 1, zi);
    const c110 = lattice(xi + 1, yi + 1, zi);
    const c001 = lattice(xi, yi, zi + 1);
    const c101 = lattice(xi + 1, yi, zi + 1);
    const c011 = lattice(xi, yi + 1, zi + 1);
    const c111 = lattice(xi + 1, yi + 1, zi + 1);
    const x00 = c000 + (c100 - c000) * u;
    const x10 = c010 + (c110 - c010) * u;
    const x01 = c001 + (c101 - c001) * u;
    const x11 = c011 + (c111 - c011) * u;
    const y0 = x00 + (x10 - x00) * v;
    const y1 = x01 + (x11 - x01) * v;
    return y0 + (y1 - y0) * w;
  }

  function fbm(x, y, z, octaves) {
    let sum = 0;
    let amp = 1;
    let freq = 1;
    let norm = 0;
    for (let o = 0; o < octaves; o++) {
      sum += noise(x * freq, y * freq, z * freq) * amp;
      norm += amp;
      amp *= 0.5;
      freq *= 2;
    }
    return sum / norm;
  }

  return { noise, fbm };
}

/** 逐像素生成 canvas，fill(u, v, out[4]) 写出 RGBA */
function pixelCanvas(w, h, fill) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(w, h);
  const d = img.data;
  const out = [0, 0, 0, 255];
  let i = 0;
  for (let y = 0; y < h; y++) {
    const v = y / (h - 1);
    for (let x = 0; x < w; x++) {
      out[0] = 0;
      out[1] = 0;
      out[2] = 0;
      out[3] = 255;
      fill(x / w, v, out);
      d[i] = out[0];
      d[i + 1] = out[1];
      d[i + 2] = out[2];
      d[i + 3] = out[3];
      i += 4;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/** 绘制一个径向渐变斑块，并在水平方向环绕三次以避免球面接缝 */
function wrapBlob(ctx, size, x, y, r, rgb, alpha) {
  for (const dx of [-size, 0, size]) {
    const g = ctx.createRadialGradient(x + dx, y, r * 0.1, x + dx, y, r);
    g.addColorStop(0, `rgba(${rgb},${alpha})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x + dx, y, r, 0, TAU);
    ctx.fill();
  }
}

/** 恒星表面：fBm 米粒组织 + 活动区亮斑 + 黑子 */
export function sunTexture(seed = 7, size = 1024) {
  return cached(`sun|${seed}|${size}`, () => {
    const w = size;
    const h = size / 2;
    const rand = mulberry32(seed);
    const { fbm } = createNoise(rand);
    const P = 10;
    const canvas = pixelCanvas(w, h, (u, v, out) => {
      const n = fbm(u * P, v * P * 0.5 + 1.1, 4, P);
      const g = fbm(u * P * 3 + 4.4, v * P * 1.5 + 2.8, 3, P * 3);
      const t = clamp01(n * 0.72 + g * 0.28);
      out[0] = 255;
      out[1] = 118 + t * 125;
      out[2] = 18 + t * t * 165;
      const hot = sstep(0.68, 0.88, t);
      out[1] += hot * 28;
      out[2] += hot * 70;
    });
    const ctx = canvas.getContext('2d');
    for (let i = 0; i < 16; i++) {
      wrapBlob(ctx, w, rand() * w, rand() * h, 26 + rand() * 48, '255,250,220', 0.14);
    }
    for (let i = 0; i < 7; i++) {
      wrapBlob(ctx, w, rand() * w, h * (0.25 + rand() * 0.5), 8 + rand() * 15, '70,22,0', 0.35);
    }
    return toTexture(canvas);
  });
}

/** 岩石行星：fBm 地形明暗 + 陨石坑 + 噪声边缘极冠 */
export function rockyTexture({ base = '#8f8478', shades = ['#6f6459', '#a89a88', '#55504a', '#b5a897'], craters = 90, polar = 0, seed = 1, size = 1024 } = {}) {
  const key = `rocky|${seed}|${size}|${base}|${shades.join(',')}|${craters}|${polar}`;
  return cached(key, () => {
    const w = size;
    const h = size / 2;
    const rand = mulberry32(seed);
    const { fbm } = createNoise(rand);
    const P = 8;
    const ramp = paletteLUT([shades[0] || base, base, shades[1] || base, shades[2] || base, shades[3] || shades[1] || base]);
    const canvas = pixelCanvas(w, h, (u, v, out) => {
      const e = fbm(u * P, v * P * 0.5 + 3.7, 5, P);
      const m = fbm((u * P) / 2 + 11.2, v * P / 4 + 7.9, 3, P / 2);
      const i = (clamp01(e * 0.62 + m * 0.38) * 255) | 0;
      const sh = 0.9 + fbm(u * P * 4, v * P * 2 + 2.2, 2, P * 4) * 0.2;
      let r = ramp[i * 3] * sh;
      let g = ramp[i * 3 + 1] * sh;
      let b = ramp[i * 3 + 2] * sh;
      if (polar > 0) {
        const lat = Math.abs(v - 0.5) * 2;
        const edge = 1 - polar * 2.2 + (fbm(u * P * 2, v * P * 2 + 5.5, 3, P * 2) - 0.5) * 0.12;
        if (lat > edge) {
          const t2 = clamp01((lat - edge) / 0.05);
          r += (245 - r) * t2;
          g += (248 - g) * t2;
          b += (252 - b) * t2;
        }
      }
      out[0] = r;
      out[1] = g;
      out[2] = b;
    });
    const ctx = canvas.getContext('2d');
    const scale = w / 512;
    const n = Math.round(craters * scale);
    for (let i = 0; i < n; i++) {
      const x = rand() * w;
      const y = h * (0.1 + rand() * 0.8);
      const r0 = (2 + rand() * 9) * scale;
      for (const dx of [-w, 0, w]) {
        ctx.beginPath();
        ctx.arc(x + dx, y, r0, 0, TAU);
        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(x + dx - r0 * 0.25, y - r0 * 0.25, r0 * 0.75, 0, TAU);
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.fill();
      }
    }
    return toTexture(canvas);
  });
}

/** 气态巨行星：域扭曲湍流条纹 + 细噪声 + 风暴斑 */
export function bandedTexture({ palette = ['#d8b28a', '#a67c52', '#e8d0a8', '#c49a6c', '#8a5a3a'], bands = 7, turbulence = 0.5, spot = null, seed = 3, size = 1024 } = {}) {
  const key = `banded|${seed}|${size}|${bands}|${turbulence}|${palette.join(',')}|${spot ? spot.x + ',' + spot.y : ''}`;
  return cached(key, () => {
    const w = size;
    const h = size / 2;
    const rand = mulberry32(seed);
    const { fbm } = createNoise(rand);
    const lut = paletteLUT(palette);
    const p1 = rand() * 10;
    const p2 = rand() * 10;
    const P = 8;
    const canvas = pixelCanvas(w, h, (u, v, out) => {
      // 域扭曲：用低频噪声扰动纬度，形成湍流带
      const wx = fbm(u * P, v * P * 1.5 + p1, 4, P);
      const band = v + (wx - 0.5) * 0.24 * turbulence;
      const n =
        Math.sin(band * TAU * bands + p1) * 0.5 +
        Math.sin(band * TAU * bands * 2.63 + p2) * 0.25 +
        Math.sin(band * TAU * bands * 0.41 - p2) * 0.35;
      let tt = clamp01(0.5 + n * (0.25 + turbulence * 0.35));
      const fine = fbm(u * P * 4, v * 46 + p2, 2, P * 4);
      tt = clamp01(tt + (fine - 0.5) * 0.14 * turbulence);
      const i = (tt * 255) | 0;
      const sh = 0.93 + fine * 0.14;
      out[0] = lut[i * 3] * sh;
      out[1] = lut[i * 3 + 1] * sh;
      out[2] = lut[i * 3 + 2] * sh;
    });
    if (spot) {
      const ctx = canvas.getContext('2d');
      const scale = w / 512;
      const x = w * spot.x;
      const y = h * spot.y;
      const rx = spot.rx * scale;
      const ry = spot.ry * scale;
      for (const dx of [-w, 0, w]) {
        ctx.save();
        ctx.translate(x + dx, y);
        ctx.scale(1, ry / rx);
        const g2 = ctx.createRadialGradient(0, 0, rx * 0.12, 0, 0, rx);
        g2.addColorStop(0, `rgba(${spot.color},0.95)`);
        g2.addColorStop(0.7, `rgba(${spot.color},0.7)`);
        g2.addColorStop(0.92, `rgba(${spot.color},0.35)`);
        g2.addColorStop(1, `rgba(${spot.color},0)`);
        ctx.fillStyle = g2;
        ctx.beginPath();
        ctx.arc(0, 0, rx, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
    }
    return toTexture(canvas);
  });
}

/** 地球：fBm 大陆/海洋、湿度植被、山地雪线、噪声边缘冰盖 */
export function earthTexture(seed = 11, size = 1024) {
  return cached(`earth|${seed}|${size}`, () => {
    const w = size;
    const h = size / 2;
    const { fbm } = createNoise(mulberry32(seed));
    const P = 6;
    const SEA = 0.5;
    const deepSea = [10, 36, 92];
    const midSea = [22, 74, 148];
    const shore = [46, 128, 178];
    const beach = [178, 162, 112];
    const grass = [56, 116, 52];
    const forest = [34, 88, 42];
    const desert = [178, 146, 92];
    const rock = [128, 120, 108];
    const snow = [240, 242, 245];
    const canvas = pixelCanvas(w, h, (u, v, out) => {
      const lat = Math.abs(v - 0.5) * 2;
      const c1 = fbm(u * P, v * P * 0.5 + 5.2, 5, P);
      const c2 = fbm(u * P * 2 + 9.1, v * P + 1.3, 4, P * 2);
      const e = c1 * 0.7 + c2 * 0.3 + 0.04 * Math.sin(v * Math.PI * 3 + 1.0) - 0.02;
      const iceEdge = 0.88 - (fbm(u * P * 3, v * P * 3 + 8.8, 3, P * 3) - 0.5) * 0.1;
      let r, g, b;
      if (lat > iceEdge) {
        r = snow[0];
        g = snow[1];
        b = snow[2];
      } else if (e > SEA) {
        const hgt = (e - SEA) / (1 - SEA);
        const moist = fbm(u * P * 1.5 + 21.7, v * P * 0.8 + 4.4, 3, P + P / 2);
        const dry = clamp01(0.9 - moist * 2.1) * clamp01(1.35 - lat);
        let vr = grass[0] + (desert[0] - grass[0]) * dry;
        let vg = grass[1] + (desert[1] - grass[1]) * dry;
        let vb = grass[2] + (desert[2] - grass[2]) * dry;
        const fo = clamp01(moist * 1.6 - 0.75);
        vr += (forest[0] - vr) * fo;
        vg += (forest[1] - vg) * fo;
        vb += (forest[2] - vb) * fo;
        if (hgt < 0.05) {
          const t = (1 - hgt / 0.05) * 0.7;
          vr += (beach[0] - vr) * t;
          vg += (beach[1] - vg) * t;
          vb += (beach[2] - vb) * t;
        }
        if (hgt > 0.32) {
          const t = clamp01((hgt - 0.32) / 0.28);
          vr += (rock[0] - vr) * t;
          vg += (rock[1] - vg) * t;
          vb += (rock[2] - vb) * t;
        }
        const snowLine = clamp01((hgt - 0.58) / 0.2) + clamp01((lat - 0.78) / 0.1);
        if (snowLine > 0) {
          const t = clamp01(snowLine);
          vr += (snow[0] - vr) * t;
          vg += (snow[1] - vg) * t;
          vb += (snow[2] - vb) * t;
        }
        r = vr;
        g = vg;
        b = vb;
      } else {
        const depth = clamp01((SEA - e) / SEA);
        const sh = clamp01(depth * 2);
        r = shore[0] + (midSea[0] - shore[0]) * sh;
        g = shore[1] + (midSea[1] - shore[1]) * sh;
        b = shore[2] + (midSea[2] - shore[2]) * sh;
        const deep = clamp01(depth * 2 - 1);
        r += (deepSea[0] - r) * deep;
        g += (deepSea[1] - g) * deep;
        b += (deepSea[2] - b) * deep;
      }
      out[0] = r;
      out[1] = g;
      out[2] = b;
    });
    return toTexture(canvas);
  });
}

/** 云层：带状加权的 fBm 云（透明贴图，叠在地球表面外层） */
export function cloudTexture(seed = 21, size = 1024) {
  return cached(`cloud|${seed}|${size}`, () => {
    const w = size;
    const h = size / 2;
    const { fbm } = createNoise(mulberry32(seed));
    const P = 7;
    const canvas = pixelCanvas(w, h, (u, v, out) => {
      const n = fbm(u * P, v * P * 0.7 + 7.7, 5, P);
      const bandW = 0.55 + 0.3 * Math.sin(v * Math.PI * 4.2 + 0.8) + 0.15 * Math.sin(v * Math.PI * 9 + 2);
      let a = sstep(0.5, 0.68, n * (0.6 + bandW * 0.55));
      a *= 0.8 + 0.2 * fbm(u * P * 4 + 3.3, v * P * 4, 2, P * 4);
      out[0] = 255;
      out[1] = 255;
      out[2] = 255;
      out[3] = a * 235;
    });
    return toTexture(canvas);
  });
}

/** 土星环：沿 u（内→外半径）方向的环带 + 卡西尼缝 + 噪声条纹 */
export function saturnRingTexture(seed = 5, width = 1024) {
  return cached(`ring|${seed}|${width}`, () => {
    const w = width;
    const h = 16;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    const rand = mulberry32(seed);
    const { noise } = createNoise(rand);
    const stops = [
      [0.0, 0.0], [0.05, 0.0], [0.08, 0.55], [0.16, 0.35], [0.2, 0.75],
      [0.26, 0.3], [0.28, 0.05], [0.33, 0.65], [0.45, 0.55], [0.58, 0.75],
      [0.7, 0.6], [0.8, 0.35], [0.9, 0.18], [1.0, 0.05]
    ];
    for (let x = 0; x < w; x++) {
      const t = x / (w - 1);
      let a0 = stops[0];
      let a1 = stops[stops.length - 1];
      for (let i = 0; i < stops.length - 1; i++) {
        if (t >= stops[i][0] && t <= stops[i + 1][0]) {
          a0 = stops[i];
          a1 = stops[i + 1];
          break;
        }
      }
      const f = (t - a0[0]) / Math.max(a1[0] - a0[0], 1e-6);
      const jitter = (noise(t * 120, 0.5, 120) - 0.5) * 0.4 + (rand() - 0.5) * 0.16;
      const alpha = clamp01(lerp(a0[1], a1[1], f) * (1 + jitter));
      const shade = Math.min(255, Math.floor(205 * (0.9 + jitter * 0.5)));
      ctx.fillStyle = `rgba(${shade},${Math.floor(shade * 0.88)},${Math.floor(shade * 0.68)},${alpha})`;
      ctx.fillRect(x, 0, 1, h);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 16;
    return tex;
  });
}

/** 光晕精灵（恒星辉光/星云亮星） */
export function glowTexture(rgb = '255,240,200') {
  const size = 256;
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, `rgba(${rgb},1)`);
  g.addColorStop(0.18, `rgba(${rgb},0.55)`);
  g.addColorStop(0.45, `rgba(${rgb},0.16)`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return toTexture(canvas);
}

/** 柔和圆点（粒子贴图） */
export function softDotTexture() {
  const size = 64;
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.85)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return toTexture(canvas);
}

/** 环形辉光（黑洞光子环） */
export function ringGlowTexture(rgb = '170,205,255') {
  const size = 256;
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, `rgba(${rgb},0)`);
  g.addColorStop(0.4, `rgba(${rgb},0)`);
  g.addColorStop(0.48, `rgba(${rgb},0.9)`);
  g.addColorStop(0.54, `rgba(${rgb},0.28)`);
  g.addColorStop(0.72, `rgba(${rgb},0.05)`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return toTexture(canvas);
}
