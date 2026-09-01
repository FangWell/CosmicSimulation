/**
 * 太阳系场景：太阳 + 八大行星 + 土星环 + 木星环 + 月球 + 小行星带
 * - 完整三维轨道根数：偏心率 e、近日点经度 ϖ、轨道倾角 i、升交点经度 Ω（非共面真实轨道）
 * - 开普勒方程牛顿迭代，公转周期遵循第三定律 n ∝ a^(-3/2)
 * - 画质预设驱动：纹理尺寸 / 网格精度 / 陨石与环粒子数量
 * - 小行星带 = 实例化 3D 陨石 + 微型砾石层（差速公转+翻滚）；行星环 = 粒子冰砾（含卡西尼缝）
 */
import * as THREE from 'three';
import {
  rockyTexture,
  earthTexture,
  saturnRingTexture,
  softDotTexture,
  glowTexture,
  mulberry32,
  createNoise
} from '../textures/procedural.js';
import { createSunMaterial, createGasGiantMaterial, createCloudMaterial } from '../materials/dynamic.js';
import { realTex } from '../textures/realMaps.js';
import { tagPickable, atmosphereGlow } from '../core/util.js';
import { keplerState, ellipsePoints } from '../core/kepler.js';
import { getQuality } from '../core/quality.js';

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

// a=半长轴 e=偏心率 inc=轨道倾角 node=升交点经度 varpi=近日点经度
// tilt=自转轴倾角 spin=自转速度（金星为负=逆行）—— 轨道要素取真实值
const PLANETS = [
  {
    key: 'mercury', name: '水星 ☿', radius: 0.00049, a: 11.61, e: 0.2056, inc: 7.0, node: 48.3, varpi: 77 * DEG, tilt: 0.03 * DEG, spin: 0.03,
    tex: () => rockyTexture({ base: '#9c8e7e', shades: ['#6e635a', '#b0a292', '#57504a', '#c2b5a4'], craters: 170, seed: 11, size: getQuality().texSize }),
    desc: '距离太阳最近的行星，轨道偏心率高达 0.206（八大行星中最扁），轨道面还偏离黄道 7°，表面昼夜温差超过 600℃。'
  },
  {
    key: 'venus', name: '金星 ♀', radius: 0.00121, a: 21.69, e: 0.0068, inc: 3.4, node: 76.7, varpi: 131 * DEG, tilt: 2.6 * DEG, spin: -0.015, atmo: [0xffdf9e, 0.9],
    dyn: {
      colA: '#f8ecc8', colB: '#c8a060', colC: '#e8d0a0', colD: '#d8c8a8', rim: '#ffdf9e',
      flow: 0.1, bands: 4,
      map: realTex('venus') || null,
      mapBump: realTex('venusBump') || null
    },
    desc: '被浓密的二氧化碳大气与硫酸云层包裹，温室效应使其成为太阳系最热的行星。云顶以远超自转的速度超速流动（动态渲染），云层纹理下隐约可见雷达测绘的地形阴影。'
  },
  {
    key: 'earth', name: '地球 ♁', radius: 0.00128, a: 30, e: 0.0167, inc: 0.0, node: 0.0, varpi: 103 * DEG, tilt: 23.4 * DEG, spin: 0.4, atmo: [0x7fb4ff, 1.3],
    tex: () => earthTexture(11, getQuality().texSize),
    desc: '目前已知唯一存在生命的星球，71% 的表面被海洋覆盖。地球轨道面即黄道面（倾角 0°），注意观察大气边缘的瑞利散射蓝辉光。'
  },
  {
    key: 'mars', name: '火星 ♂', radius: 0.00068, a: 45.72, e: 0.0934, inc: 1.85, node: 49.6, varpi: 336 * DEG, tilt: 25.2 * DEG, spin: 0.38, atmo: [0xff9a70, 0.4],
    tex: () => rockyTexture({ base: '#c1583a', shades: ['#7a3520', '#a34a2c', '#d97a4e', '#e89a6a'], craters: 90, polar: 0.085, seed: 13, size: getQuality().texSize }),
    desc: '红色的荒漠行星，拥有太阳系最高的火山——奥林帕斯山，两极覆盖着二氧化碳干冰极冠。'
  },
  {
    key: 'jupiter', name: '木星 ♃', radius: 0.014, a: 156.1, e: 0.0484, inc: 1.3, node: 100.5, varpi: 14 * DEG, tilt: 3.1 * DEG, spin: 0.95, atmo: [0xd8b28a, 0.35], faintRing: true,
    dyn: {
      colA: '#f2e8d8', colB: '#96562e', colC: '#c8823e', colD: '#8fa0b5', rim: '#e8cfa8',
      flow: 0.05, bands: 9,
      spot: { lat: -20, lon: 126, w: 0.3, col: '#c96a28' },
      smallSpots: [
        { lat: 18, lon: 40, w: 0.07, col: '#f4ead8' },
        { lat: -34, lon: 250, w: 0.055, col: '#efe4d0' },
        { lat: 40, lon: 190, w: 0.05, col: '#f0e6d4' }
      ]
    },
    desc: '太阳系最大的行星。条带为动态渲染：不同纬度的急流以不同速度流动，大红斑涡旋在缓慢旋转。它还拥有一圈紧贴行星的暗淡尘埃环（约 1.40~1.62 R_J），与小行星带并不相交。'
  },
  {
    key: 'saturn', name: '土星 ♄', radius: 0.0117, a: 286.1, e: 0.0542, inc: 2.49, node: 113.7, varpi: 93 * DEG, tilt: 26.7 * DEG, spin: 0.9, ring: true, atmo: [0xe6d3a8, 0.3],
    dyn: {
      colA: '#f4e6c2', colB: '#b08a50', colC: '#d8b878', colD: '#a8b0a0', rim: '#e6d3a8',
      flow: 0.035, bands: 8,
      smallSpots: [{ lat: 42, lon: 80, w: 0.06, col: '#f8eed4' }]
    },
    desc: '以壮观的冰质光环著称，平均密度比水还低。光环由无数冰砾与岩屑构成——放大观察可以看到单独的颗粒，卡西尼缝处几乎没有物质。'
  },
  {
    key: 'uranus', name: '天王星 ♅', radius: 0.0051, a: 575.7, e: 0.0472, inc: 0.77, node: 74.0, varpi: 173 * DEG, tilt: 97.8 * DEG, spin: 0.55, atmo: [0xa8e4ea, 0.5],
    dyn: {
      colA: '#c8ecf0', colB: '#5a9aa8', colC: '#8ec4cc', colD: '#b8d8dc', rim: '#a8e4ea',
      flow: 0.02, bands: 3
    },
    desc: '一颗"躺着"自转的冰巨星，自转轴倾角约 98°，可能源于远古的巨型撞击。'
  },
  {
    key: 'neptune', name: '海王星 ♆', radius: 0.0049, a: 902.1, e: 0.0086, inc: 1.77, node: 131.8, varpi: 48 * DEG, tilt: 28.3 * DEG, spin: 0.62, atmo: [0x6f9fff, 0.6],
    dyn: {
      colA: '#4a7de0', colB: '#16276e', colC: '#2e4ab0', colD: '#7a9ae8', rim: '#6f9fff',
      flow: 0.09, bands: 5,
      spot: { lat: -40, lon: 200, w: 0.22, col: '#0e1848' },
      smallSpots: [{ lat: 25, lon: 60, w: 0.07, col: '#8aa8f0' }]
    },
    desc: '太阳系最远的行星，拥有超音速的强风（动态渲染的快速流动条带），深蓝色来自大气中的甲烷，偶现大暗斑风暴。'
  }
];

const SUN_DESC = '太阳系的中心恒星（G 型主序星）。表面叠加 NASA 真实贴图与动态渲染：对流米粒组织不断翻滚、黑子随磁场缓慢演化，并呈现真实的临边昏暗与差速自转。';
const MOON_DESC = '地球唯一的天然卫星，沿椭圆轨道潮汐锁定运行，永远以同一面朝向地球。';

/** 用方向哈希噪声制作不规则陨石几何（同方向同位移 → 无裂缝） */
function makeRockGeometry(seed, detail = 1) {
  const geo = new THREE.IcosahedronGeometry(1, detail);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  const { fbm } = createNoise(mulberry32(seed));
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    const n = fbm(v.x * 2 + 8, (v.y + v.z) * 2 + 3, 3, 64);
    const s = 0.68 + n * 0.6;
    pos.setXYZ(i, v.x * s, v.y * s * 0.85, v.z * s);
  }
  geo.computeVertexNormals();
  return geo;
}

/** 实例化小天体集合（小行星带陨石 / 行星环冰砾共用） */
function makeInstancedSwarm({ geometry, color, count, sample, brightness = 0.15 }) {
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 1, metalness: 0, flatShading: true });
  const im = new THREE.InstancedMesh(geometry, mat, count);
  im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  im.frustumCulled = false; // 实例分散在各处，禁用视锥剔除防止整体消失
  const data = [];
  const c = new THREE.Color();
  for (let k = 0; k < count; k++) {
    const d = sample(k);
    d.idx = k;
    d.im = im;
    data.push(d);
    c.setScalar(1 - brightness / 2 + Math.random() * brightness);
    im.setColorAt(k, c);
  }
  if (im.instanceColor) im.instanceColor.needsUpdate = true;
  return { im, data };
}

/**
 * LOD 更新：只刷新 fraction 比例的实例（按 idx % n == phase 过滤），
 * 未刷新的实例保持上一帧矩阵——远处运动在屏上位移极小，视觉无差异
 */
const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _eu = new THREE.Euler();
const _pos = new THREE.Vector3();
const _scl = new THREE.Vector3();
function updateSwarm(sw, t, fraction, phase) {
  const n = Math.max(1, Math.round(1 / fraction));
  for (const d of sw.data) {
    if (d.idx % n !== phase % n) continue;
    const a = d.a0 + d.w * t;
    _pos.set(Math.cos(a) * d.r, d.y, Math.sin(a) * d.r);
    _eu.set(d.rx + d.wx * t, a, d.rz + d.wz * t);
    _q.setFromEuler(_eu);
    _scl.setScalar(d.s);
    _m4.compose(_pos, _q, _scl);
    d.im.setMatrixAt(d.idx, _m4);
  }
}

export function createSolarSystem() {
  const q = getQuality();
  const group = new THREE.Group();
  const pickables = [];
  const movers = [];    // 开普勒轨道运动体
  const spinners = [];  // 自转
  const swarms = [];    // 实例化小天体集合（陨石/冰砾）
  const beacons = [];   // 行星信标（远处可见光标）
  const dynamics = [];  // 动态着色器材质（uTime 驱动）
  const rand = mulberry32(2024);

  group.add(new THREE.AmbientLight(0x8899bb, 0.45));
  const sunLight = new THREE.PointLight(0xfff0dd, 2.6, 0, 0); // decay=0：真实距离下外行星也能被照亮
  group.add(sunLight);

  // ── 太阳（NASA 贴图 + 动态着色器：对流米粒/黑子/临边昏暗/差速自转） ──
  const sunMat = createSunMaterial(realTex('sun') || null);
  dynamics.push(sunMat);
  const sun = new THREE.Mesh(
    // 太阳真实半径 0.00465 AU × 30 = 0.14 单位（与距离同尺度，真实比例）
    new THREE.SphereGeometry(0.14, q.segSun, Math.round(q.segSun * 0.65)),
    sunMat
  );
  tagPickable(sun, { name: '太阳 ☀️', desc: SUN_DESC, focusRadius: 5 });
  group.add(sun);
  pickables.push(sun);

  const glow1 = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture('255,190,90'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.85
  }));
  glow1.scale.set(1.2, 1.2, 1);
  sun.add(glow1);
  const glow2 = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture('255,150,60'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.3
  }));
  glow2.scale.set(2.6, 2.6, 1);
  sun.add(glow2);

  // ── 行星 ──
  const K = 20; // 开普勒常数（1AU=30 单位，地球年约 52 秒）
  let moonMesh = null;
  let saturnHolder = null;
  let saturnRingMat = null;

  for (const p of PLANETS) {
    const holder = new THREE.Group();
    const seg = q.segPlanet;
    // 真实 NASA 贴图优先，离线回退程序化
    const realMap = realTex(p.key);
    const realBump = realTex(p.key + 'Bump');
    let material;
    if (p.dyn) {
      material = createGasGiantMaterial({ ...p.dyn, map: realMap || null });
      dynamics.push(material);
    } else {
      const params = { map: realMap || p.tex(), roughness: 1, metalness: 0 };
      if (realMap) params.map = realMap;
      if (realBump) {
        params.bumpMap = realBump;
        params.bumpScale = Math.max(0.015, p.radius * 0.05);
      }
      material = new THREE.MeshStandardMaterial(params);
    }
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(p.radius, seg, Math.round(seg * 0.7)),
      material
    );
    holder.add(mesh);
    holder.rotation.z = p.tilt; // 真实自转轴倾角
    group.add(holder);
    tagPickable(mesh, { name: p.name, desc: p.desc, focusRadius: p.ring ? p.radius * 2.3 : p.radius });
    pickables.push(mesh);
    spinners.push({ mesh, s: p.spin });

    // 椭圆轨道线（完整三维轨道根数：倾角 + 升交点）——亮度提升增强结构感
    group.add(new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(ellipsePoints(p.a, p.e, p.varpi, 256, p.inc * DEG, p.node * DEG)),
      new THREE.LineBasicMaterial({ color: 0x5a6f9e, transparent: true, opacity: 0.62 })
    ));

    // 行星信标：远处可见的柔和光标（近处淡出），缓解空旷感
    const beacon = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture('150,190,255'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.5
    }));
    beacon.scale.setScalar(p.radius * 6);
    mesh.add(beacon);
    beacons.push({ sprite: beacon, mesh, radius: p.radius });

    movers.push({
      obj: holder, a: p.a, e: p.e, inc: p.inc * DEG, node: p.node * DEG, varpi: p.varpi,
      n: K / Math.pow(p.a, 1.5), M0: rand() * TAU
    });

    if (p.atmo) {
      mesh.add(atmosphereGlow(p.radius * 1.045, p.atmo[0], p.atmo[1]));
    }

    if (p.key === 'earth') {
      // 夜面城市灯光（真实 NASA 数据，自发光）
      const lights = realTex('earthLights');
      if (lights && !p.dyn) {
        material.emissiveMap = lights;
        material.emissive = new THREE.Color(0xffddaa);
        material.emissiveIntensity = 0.5;
      }
      // 云层（真实 NASA 云图 + 动态演化）
      const cloudMat = createCloudMaterial(realTex('earthClouds') || null);
      dynamics.push(cloudMat);
      const clouds = new THREE.Mesh(
        new THREE.SphereGeometry(p.radius * 1.03, seg, Math.round(seg * 0.7)),
        cloudMat
      );
      mesh.add(clouds);
      spinners.push({ mesh: clouds, s: p.spin * 1.15 });
      // 月球（5.1° 轨道倾角，椭圆轨道，潮汐锁定）
      const moonOrbit = new THREE.Group();
      moonOrbit.rotation.x = 5.1 * DEG;
      holder.add(moonOrbit);
      const moon = new THREE.Mesh(
        new THREE.SphereGeometry(0.00035, Math.round(seg * 0.66), Math.round(seg * 0.5)),
        (() => {
          const mReal = realTex('moon');
          const mBump = realTex('moonBump');
          const params = { map: mReal || rockyTexture({ base: '#b0aeaa', shades: ['#7d7b77', '#d4d2ce', '#66645f', '#e2e0dc'], craters: 240, seed: 18, size: q.texSize }), roughness: 1 };
          if (mBump) {
            params.bumpMap = mBump;
            params.bumpScale = 0.02;
          }
          return new THREE.MeshStandardMaterial(params);
        })()
      );
      moonOrbit.add(moon);
      tagPickable(moon, { name: '月球 🌙', desc: MOON_DESC, focusRadius: 0.28 });
      pickables.push(moon);
      movers.push({ obj: moon, a: 0.0077, e: 0.0549, inc: 0, node: 0, varpi: 0.8, n: 1.63, M0: 2.0, tidal: true });
      moonMesh = moon;
    }

    if (p.ring) {
      // 光环底板（远景）。近景时淡出，露出粒子冰砾
      // 真实环范围：内缘 1.24 R_S → 外缘 2.27 R_S（主环）
      const inner = p.radius * 1.24;
      const outer = p.radius * 2.27;
      const ringGeo = new THREE.RingGeometry(inner, outer, 256, 2);
      // 重映射 UV：u = 径向位置，使环带贴图由内向外展开
      const pos = ringGeo.attributes.position;
      const uv = ringGeo.attributes.uv;
      const v3 = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        v3.fromBufferAttribute(pos, i);
        uv.setXY(i, (v3.length() - inner) / (outer - inner), 0.5);
      }
      saturnRingMat = new THREE.MeshBasicMaterial({
        map: saturnRingTexture(5, Math.max(1024, q.texSize)),
        side: THREE.DoubleSide, transparent: true, depthWrite: false
      });
      const ring = new THREE.Mesh(ringGeo, saturnRingMat);
      ring.rotation.x = -Math.PI / 2;
      holder.add(ring);
      saturnHolder = holder;

      // 光环粒子冰砾：扁平冰晶（真实环粒为厘米~米级冰晶，相对行星极小）+ 冰蓝色调
      // 卡西尼缝真实位置：1.95~2.02 R_S（B 环与 A 环之间）
      const ringGap = [[0.69, 0.76]];
      const iceGeo = new THREE.CylinderGeometry(1, 1, 0.18, 6); // 扁平六角冰晶
      const swarm = makeInstancedSwarm({
        geometry: iceGeo,
        color: 0xcfe0ee,
        count: q.ringParticles,
        brightness: 0.3,
        sample: () => {
          let r;
          do {
            r = inner + rand() * (outer - inner);
          } while (ringGap.some(([g0, g1]) => r >= inner + (outer - inner) * g0 && r <= inner + (outer - inner) * g1));
          return {
            r, a0: rand() * TAU, w: 1.6 / Math.pow(r, 1.5),
            y: (rand() - 0.5) * 0.03,
            s: 0.008 + Math.pow(rand(), 1.5) * 0.022,
            rx: rand() * TAU, rz: rand() * TAU, wx: (rand() - 0.5) * 0.8, wz: (rand() - 0.5) * 0.8
          };
        }
      });
      holder.add(swarm.im);
      swarms.push(swarm);
    }

    if (p.faintRing) {
      // 木星尘埃环：暗淡、稀疏、紧贴木星（约 1.40~1.62 R_J，与小行星带严格不相交）
      const inner = p.radius * 1.4;
      const outer = p.radius * 1.62;
      const swarm = makeInstancedSwarm({
        geometry: new THREE.CylinderGeometry(1, 1, 0.15, 6),
        color: 0xb8a88c,
        count: q.jupiterRingParticles,
        brightness: 0.3,
        sample: () => {
          const r = inner + rand() * (outer - inner);
          return {
            r, a0: rand() * TAU, w: 1.6 / Math.pow(r, 1.5),
            y: (rand() - 0.5) * 0.06,
            s: 0.01 + Math.pow(rand(), 1.6) * 0.02,
            rx: rand() * TAU, rz: rand() * TAU, wx: (rand() - 0.5) * 1.0, wz: (rand() - 0.5) * 1.0
          };
        }
      });
      holder.add(swarm.im);
      swarms.push(swarm);
    }
  }

  // ── 小行星带：实例化 3D 陨石（三种形状/色调，差速公转 + 翻滚） ──
  const rockColors = [0x9a8d7a, 0x7d7268, 0x8f7f6a];
  const rockGeos = [makeRockGeometry(101), makeRockGeometry(202), makeRockGeometry(303)];
  const perMesh = Math.ceil(q.beltRocks / rockGeos.length);
  for (let g = 0; g < rockGeos.length; g++) {
    const swarm = makeInstancedSwarm({
      geometry: rockGeos[g],
      color: rockColors[g],
      count: perMesh,
      brightness: 0.22,
      sample: () => {
        const r = 66 + rand() * 30; // 真实主带 2.2~3.2 AU
        return {
          r, a0: rand() * TAU, w: 20 / Math.pow(r, 1.5),
          y: (rand() - 0.5) * 2.0,
          s: 0.02 + Math.pow(rand(), 3.2) * 0.05,
          rx: rand() * TAU, rz: rand() * TAU, wx: (rand() - 0.5) * 2.4, wz: (rand() - 0.5) * 2.4
        };
      }
    });
    group.add(swarm.im);
    swarms.push(swarm);
  }

  // ── 大型岩块（矮行星级别：谷神星/灶神星尺度，细节更高） ──
  const bigCount = Math.max(6, Math.round(q.beltRocks / 40));
  const bigSwarm = makeInstancedSwarm({
    geometry: makeRockGeometry(404, 2),
    color: 0x8a7f6d,
    count: bigCount,
    brightness: 0.2,
    sample: () => {
      const r = 70 + rand() * 22;
      return {
        r, a0: rand() * TAU, w: 20 / Math.pow(r, 1.5),
        y: (rand() - 0.5) * 1.2,
        s: 0.09 + rand() * 0.04,
        rx: rand() * TAU, rz: rand() * TAU, wx: (rand() - 0.5) * 1.2, wz: (rand() - 0.5) * 1.2
      };
    }
  });
  group.add(bigSwarm.im);
  swarms.push(bigSwarm);

  // ── 微型砾石层（替代旧点云尘埃：真正的 3D 小石头，消除气团感） ──
  const pebbleSwarm = makeInstancedSwarm({
    geometry: makeRockGeometry(505, 0),
    color: 0x93887a,
    count: q.beltDust,
    brightness: 0.25,
    sample: () => {
      const r = 66 + rand() * 30;
      return {
        r, a0: rand() * TAU, w: 20 / Math.pow(r, 1.5),
        y: (rand() - 0.5) * 1.6,
        s: 0.008 + Math.pow(rand(), 1.7) * 0.02,
        rx: rand() * TAU, rz: rand() * TAU, wx: (rand() - 0.5) * 3.0, wz: (rand() - 0.5) * 3.0
      };
    }
  });
  group.add(pebbleSwarm.im);
  swarms.push(pebbleSwarm);

  // ── 柯伊伯带（真实 30~50 AU）：冰质小天体环，填充外太阳系 ──
  const kuiperCount = Math.round(q.beltDust * 0.8);
  const kuiperSwarm = makeInstancedSwarm({
    geometry: makeRockGeometry(808, 0),
    color: 0x9fb0c4,
    count: kuiperCount,
    brightness: 0.3,
    sample: () => {
      const r = 900 + rand() * 600; // 30~50 AU
      return {
        r, a0: rand() * TAU, w: 20 / Math.pow(r, 1.5),
        y: (rand() - 0.5) * 30,
        s: 0.02 + Math.pow(rand(), 2.0) * 0.05,
        rx: rand() * TAU, rz: rand() * TAU, wx: (rand() - 0.5) * 2.0, wz: (rand() - 0.5) * 2.0
      };
    }
  });
  group.add(kuiperSwarm.im);
  swarms.push(kuiperSwarm);

  // ── 彗星：高偏心椭圆轨道 + 朝背阳方向的动态彗尾（尘埃尾 + 离子尾） ──
  const comets = [];
  const cometDefs = [
    { a: 90, e: 0.85, inc: 12, node: 40, varpi: 200 * DEG, n: K / Math.pow(90, 1.5) * 1.3, size: 0.3 },
    { a: 130, e: 0.9, inc: 28, node: 130, varpi: 320 * DEG, n: K / Math.pow(130, 1.5) * 1.2, size: 0.25 },
    { a: 70, e: 0.75, inc: 5, node: 300, varpi: 80 * DEG, n: K / Math.pow(70, 1.5) * 1.5, size: 0.22 }
  ];
  for (let ci = 0; ci < cometDefs.length; ci++) {
    const cd = cometDefs[ci];
    const holder = new THREE.Group();
    // 冰核（小而亮）
    const nucleus = new THREE.Mesh(
      makeRockGeometry(700 + ci, 1),
      new THREE.MeshStandardMaterial({ color: 0xcfd8e4, roughness: 0.7, emissive: 0x223344, emissiveIntensity: 0.4 })
    );
    nucleus.scale.setScalar(cd.size);
    holder.add(nucleus);
    // 彗发（发光晕）
    const coma = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture('190,220,255'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.75
    }));
    coma.scale.set(cd.size * 7, cd.size * 7, 1);
    holder.add(coma);
    // 彗尾：双尾粒子束（离子尾笔直背阳 + 尘埃尾沿轨道弯曲）
    const tailN = 260;
    const tailGeo = new THREE.BufferGeometry();
    const tailPos = new Float32Array(tailN * 3);
    const tailCol = new Float32Array(tailN * 3);
    tailGeo.setAttribute('position', new THREE.BufferAttribute(tailPos, 3));
    tailGeo.setAttribute('color', new THREE.BufferAttribute(tailCol, 3));
    const tail = new THREE.Points(tailGeo, new THREE.PointsMaterial({
      size: 0.16, map: softDotTexture(), vertexColors: true, transparent: true,
      opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true
    }));
    holder.add(tail);
    tagPickable(nucleus, {
      name: `彗星 ${['C/2024 S1', 'C/2025 K2', 'P/2023 L3'][ci]}`,
      desc: '冰与尘埃组成的“脏雪球”，高偏心椭圆轨道。接近太阳时冰升华形成彗发与彗尾——尘埃尾呈弧形，离子尾始终指向背离太阳的方向（太阳风推斥）。',
      focusRadius: cd.size
    });
    pickables.push(nucleus);
    group.add(holder);
    // 彗尾粒子种子
    const tailSeeds = [];
    for (let i = 0; i < tailN; i++) tailSeeds.push({ o: rand(), s: 0.5 + rand(), ph: rand() * TAU });
    comets.push({ holder, tail, tailPos, tailCol, tailSeeds, tailN, coma, ...cd, M0: rand() * TAU });
  }

  // LOD 状态：按相机距离分层更新实例（近全量/中半量/远 1/4 且隔帧）
  let lodLevel = -1;
  let frameCount = 0;
  const _wp = new THREE.Vector3();

  return {
    group,
    pickables,
    dynamics,
    info: {
      title: '太阳系 Solar System',
      desc: '完全真实比例：1 AU = 30 单位，太阳半径 0.14 单位，行星按真实大小（地球 0.0013 单位）——这就是真实的太阳系：空旷、渺小、孤独。行星在全景下不可见属正常，请用左侧列表或点击信标聚焦观察。'
    },
    update(t, simDt, rawDt, camera) {
      for (const m of dynamics) m.uniforms.uTime.value = t;
      for (const m of movers) {
        keplerState(m.a, m.e, m.varpi, m.M0 + m.n * t, m.obj.position, m.inc, m.node);
        if (m.tidal) m.obj.rotation.y = Math.PI - Math.atan2(m.obj.position.z, m.obj.position.x);
      }
      for (const s of spinners) s.mesh.rotation.y = s.s * t;

      // 陨石与冰砾：开普勒差速公转 + 自身翻滚（带距离 LOD）
      frameCount++;
      // 带中心距相机（小行星带在原点附近，半径 26）
      const camDist = camera ? camera.position.length() : 0;
      const newLod = camDist < 150 ? 0 : camDist < 400 ? 1 : 2;
      if (newLod !== lodLevel) {
        lodLevel = newLod;
        // 切档时全量刷新一次，避免跳变
        for (const sw of swarms) {
          updateSwarm(sw, t, 1, 1);
          sw.im.instanceMatrix.needsUpdate = true;
        }
      } else if (lodLevel === 0) {
        for (const sw of swarms) {
          updateSwarm(sw, t, 1, 1);
          sw.im.instanceMatrix.needsUpdate = true;
        }
      } else if (lodLevel === 1) {
        // 中距：一半实例每帧更新，两帧轮换
        const half = frameCount % 2 === 0 ? 0 : 1;
        for (const sw of swarms) {
          updateSwarm(sw, t, 0.5, half);
          sw.im.instanceMatrix.needsUpdate = true;
        }
      } else {
        // 远距：1/4 实例每帧更新，四帧轮换
        const quarter = frameCount % 4;
        for (const sw of swarms) {
          updateSwarm(sw, t, 0.25, quarter);
          sw.im.instanceMatrix.needsUpdate = true;
        }
      }

      // 靠近土星时淡出光滑环底板，突出粒子冰砾（更早淡出，中景即见颗粒）
      if (saturnRingMat && saturnHolder && camera) {
        _wp.setFromMatrixPosition(saturnHolder.matrixWorld);
        const d = camera.position.distanceTo(_wp);
        saturnRingMat.opacity = THREE.MathUtils.clamp((d - 9) / 12, 0.0, 1);
      }
      // 行星信标：远处亮、近处淡出（不干扰近景观察）
      if (camera) {
        for (const b of beacons) {
          b.mesh.getWorldPosition(_wp);
          const d = camera.position.distanceTo(_wp);
          b.sprite.material.opacity = THREE.MathUtils.clamp((d - b.radius * 12) / (b.radius * 40), 0, 0.55);
        }
      }
      if (moonMesh) moonMesh.rotation.y = Math.PI - Math.atan2(moonMesh.position.z, moonMesh.position.x);

      // 彗星：开普勒轨道 + 双彗尾（离子尾笔直背阳 + 尘埃尾沿轨道弯曲）
      // 方向全部在世界系计算，再经 holder.matrixWorld 逆变换转局部（holder 有平移/旋转）
      for (const cm of comets) {
        keplerState(cm.a, cm.e, cm.varpi, cm.M0 + cm.n * t, cm.holder.position, cm.inc * DEG, cm.node * DEG);
        cm.holder.rotation.y = t * 0.5;
        cm.holder.updateMatrixWorld();
        const rSun = cm.holder.position.length();
        // 活跃度：近日点强、远日点弱（冰升华率）
        const activity = THREE.MathUtils.clamp(1.6 - rSun / cm.a, 0.15, 1.0);
        // 背阳方向（世界系）：位置向量归一化
        const away = _pos.copy(cm.holder.position).normalize();
        // 轨道运动方向（世界系）：位置叉乘轨道角动量轴（近似 y 轴）
        const velDir = _scl.set(-away.z, 0, away.x).normalize();
        // 世界方向 → 局部方向（holder.matrixWorld 逆的旋转部分）
        const invRot = _m4.copy(cm.holder.matrixWorld).invert();
        const awayL = away.clone().transformDirection(invRot);
        const velL = velDir.clone().transformDirection(invRot);
        // 尾长随活跃度
        const ionLen = 2.6 * activity * cm.size * 10;
        const dustLen = 1.7 * activity * cm.size * 10;
        const half = cm.tailN / 2;
        for (let i = 0; i < cm.tailN; i++) {
          let px, py, pz, fade;
          if (i < half) {
            // ── 离子尾：笔直背阳，窄而直（淡蓝） ──
            const sd = cm.tailSeeds[i];
            const d = sd.o * ionLen;
            const spread = 0.02 + d * 0.06;
            px = awayL.x * d + (rand() - 0.5) * spread;
            py = awayL.y * d + (rand() - 0.5) * spread;
            pz = awayL.z * d + (rand() - 0.5) * spread;
            fade = (1 - sd.o * 0.9) * activity;
            cm.tailCol[i * 3] = 0.55 * fade;
            cm.tailCol[i * 3 + 1] = 0.75 * fade;
            cm.tailCol[i * 3 + 2] = 1.0 * fade;
          } else {
            // ── 尘埃尾：沿轨道反方向弯曲的弧形（暖白） ──
            const sd = cm.tailSeeds[i];
            const d = sd.o * dustLen;
            const spread = 0.03 + d * 0.14;
            // 位置 = 背阳分量 + 轨道反向分量（弯曲）
            const back = -d * 0.45; // 沿轨道运动反方向
            px = awayL.x * d + velL.x * back + (rand() - 0.5) * spread;
            py = awayL.y * d + velL.y * back + (rand() - 0.5) * spread * 0.7;
            pz = awayL.z * d + velL.z * back + (rand() - 0.5) * spread;
            fade = (1 - sd.o * 0.85) * activity;
            cm.tailCol[i * 3] = 1.0 * fade;
            cm.tailCol[i * 3 + 1] = 0.92 * fade;
            cm.tailCol[i * 3 + 2] = 0.78 * fade;
          }
          cm.tailPos[i * 3] = px;
          cm.tailPos[i * 3 + 1] = py;
          cm.tailPos[i * 3 + 2] = pz;
        }
        cm.tail.geometry.attributes.position.needsUpdate = true;
        cm.tail.geometry.attributes.color.needsUpdate = true;
        cm.tail.material.opacity = 0.35 + 0.5 * activity;
        cm.coma.material.opacity = 0.3 + 0.55 * activity;
      }
    }
  };
}
