/**
 * 星云场景：程序化发射星云（域扭曲 fBm）+ 暗尘埃带 + 新生恒星 + 照明
 *
 * 现实中的星云并非一个个浑圆的色球，而是由涡旋、纤维状气体与尘埃带构成的多尺度结构。
 * 这里用"域扭曲 fBm"驱动粒子密度，产生絮状、成缕的形态与暗尘埃走廊，
 * 并按 Hα(红/洋红)、OIII(青)、反射星光(蓝) 的物理配色逐像素渐变；密度高处为明亮电离核心，低处为黯淡卷须。
 */
import * as THREE from 'three';
import { mulberry32, softDotTexture, glowTexture, createNoise3D } from '../textures/procedural.js';
import { tagPickable } from '../core/util.js';

function clamp01(v) {
  return Math.min(1, Math.max(0, v));
}

function sstep(a, b, x) {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

function hexToRgb(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** 星云配色：蓝(反射星光) → 青(OIII 电离氧) → 粉 → Hα(电离氢)红 → 暖白电离核心 */
const NEBULA_PALETTE = [
  ['#2b45d8', 0.0],
  ['#3f7be8', 0.2],
  ['#2ecfb9', 0.42],
  ['#ff6f9e', 0.62],
  ['#ff4b52', 0.82],
  ['#ffd9b0', 1.0]
];

function rampColor(t, out) {
  t = clamp01(t);
  for (let i = 0; i < NEBULA_PALETTE.length - 1; i++) {
    const [ca, ta] = NEBULA_PALETTE[i];
    const [cb, tb] = NEBULA_PALETTE[i + 1];
    if (t <= tb) {
      const f = (t - ta) / Math.max(tb - ta, 1e-6);
      const a = hexToRgb(ca);
      const b = hexToRgb(cb);
      out[0] = (a[0] + (b[0] - a[0]) * f) / 255;
      out[1] = (a[1] + (b[1] - a[1]) * f) / 255;
      out[2] = (a[2] + (b[2] - a[2]) * f) / 255;
      return out;
    }
  }
  const c = hexToRgb(NEBULA_PALETTE[NEBULA_PALETTE.length - 1][0]);
  out[0] = c[0] / 255;
  out[1] = c[1] / 255;
  out[2] = c[2] / 255;
  return out;
}

export function createNebula() {
  const group = new THREE.Group();
  const pickables = [];
  const rand = mulberry32(777);
  const dot = softDotTexture();

  const nfGas = createNoise3D(mulberry32(1001));
  const nfDust = createNoise3D(mulberry32(2002));
  const nfHue = createNoise3D(mulberry32(3003));

  // 发射区：以低频大尺度色相场为主，让多个色区连成一座连贯的"恒星育婴室"
  const zones = [
    { c: [-24, 2, -4], r: 19, warp: 5.4, freq: 0.034, samples: 11000 },
    { c: [2, 4, 3],    r: 17, warp: 6.0, freq: 0.038, samples: 9800 },
    { c: [24, 0, 0],   r: 15, warp: 5.7, freq: 0.04,  samples: 8200 },
    { c: [-8, -2, 8],  r: 14, warp: 5.0, freq: 0.042, samples: 7600 },
    { c: [16, 3, -10], r: 13, warp: 5.3, freq: 0.042, samples: 6400 }
  ];

  const pos = [];
  const col = [];
  const tmp = [0, 0, 0];

  for (const zn of zones) {
    const off = [rand() * 100, rand() * 100, rand() * 100];
    const offD = rand() * 100;
    const offH = rand() * 100;
    const zoneRadius = zn.r;
    for (let s = 0; s < zn.samples; s++) {
      // 在半径内均匀采样候选点
      const ux = rand() * 2 - 1;
      const uy = rand() * 2 - 1;
      const uz = rand() * 2 - 1;
      const rad = zoneRadius * Math.cbrt(rand());
      const px = zn.c[0] + ux * rad;
      const py = zn.c[1] + uy * rad;
      const pz = zn.c[2] + uz * rad;

      const wx = px * zn.freq;
      const wy = py * zn.freq;
      const wz = pz * zn.freq;

      // 域扭曲：低频噪声把采样点推离球面，形成卷须涡旋，且比球体更大更蓬松
      const n1 = nfGas.fbm(wx + off[0], wy + off[1], wz + off[2], 3);
      const n2 = nfDust.fbm(wx + off[1], wy + off[2], wz + off[0], 3);

      const dw = zn.warp * 0.2;
      const gx = wx + (n1 - 0.5) * dw;
      const gy = wy + (n2 - 0.5) * dw;
      const gz = wz + (n1 * 0.5 + n2 * 0.5 - 0.5) * dw;

      // 主气体密度（平滑、连续，无硬裁切窗口）
      let gas = nfGas.fbm(gx, gy, gz, 4);

      // 暗尘埃脉络：细条状吸收带，沿噪声脊线压制气体，形成"裂缝"
      const ridged = 1 - Math.abs(2 * nfDust.fbm(wx * 1.8 + offD, wy * 1.8 + offD, wz * 1.8 + offD, 3) - 1);
      const lane = sstep(0.72, 0.94, ridged);
      gas *= 1 - lane * 0.62;

      // 包络：向外平滑衰减，避免硬边界
      const cxx = px - zn.c[0];
      const cyy = py - zn.c[1];
      const czz = pz - zn.c[2];
      const dist = Math.sqrt(cxx * cxx + cyy * cyy + czz * czz);
      const env = 1 - sstep(0.6, 1.0, dist / zoneRadius);

      const density = gas * env;

      // 色相：低频大尺度场决定一个大区域的整体颜色，中频噪声做柔和过渡
      const hue = clamp01(
        nfHue.fbm(wx * 0.6 + offH, wy * 0.6 + offH, wz * 0.6 + offH, 3) * 0.9 +
        (n1 - 0.5) * 0.18 + 0.1
      );

      // 亮度：密度越高越亮，形成"亮核 → 边缘黯淡"的连续过渡
      const bright = Math.pow(density, 0.85) * 1.25;

      rampColor(hue, tmp);
      pos.push(px, py, pz);
      col.push(
        clamp01(tmp[0] * bright),
        clamp01(tmp[1] * bright),
        clamp01(tmp[2] * bright)
      );
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({
    size: 3.4,
    map: dot,
    transparent: true,
    opacity: 0.5,
    vertexColors: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true
  });
  const nebula = new THREE.Points(geo, mat);
  group.add(nebula);

  // ── 新生恒星 ──
  const starDefs = [
    { p: [-16, 3, -2], c: '200,220,255', s: 6 },
    { p: [4, 8, 2], c: '255,255,255', s: 5 },
    { p: [18, -2, 0], c: '255,230,180', s: 7 },
    { p: [28, 5, -6], c: '180,200,255', s: 4.5 },
    { p: [-29, -3, 2], c: '255,220,200', s: 4 },
    { p: [8, -5, 6], c: '220,235,255', s: 5.5 }
  ];
  for (const sd of starDefs) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture(sd.c), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true
    }));
    sp.position.set(sd.p[0], sd.p[1], sd.p[2]);
    sp.scale.set(sd.s, sd.s, 1);
    tagPickable(sp, {
      name: '新生恒星 ✦',
      desc: '星云中引力坍缩点燃的年轻恒星，其紫外线正把周围气体电离成绚丽的发射星云。',
      focusRadius: sd.s * 0.5
    });
    group.add(sp);
    pickables.push(sp);
  }

  const l1 = new THREE.PointLight(0x9fb8ff, 1400, 0, 2);
  l1.position.set(18, 0, 2);
  const l2 = new THREE.PointLight(0xffc9a0, 900, 0, 2);
  l2.position.set(-14, 3, -2);
  group.add(l1, l2);

  return {
    group,
    pickables,
    info: {
      title: '星云 Nebula',
      desc: '恒星在这里诞生：弥漫的气体与尘埃在引力下坍缩、点燃新生恒星。红色来自电离氢、青色来自电离氧、蓝色是尘埃反射的星光。拖动视角，从不同角度欣赏这座"恒星育婴室"。'
    },
    update(t) {
      // 星云在人类时间尺度上几乎静止，保持不动更贴近现实
    }
  };
}
