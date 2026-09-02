/**
 * 太阳系场景：太阳 + 八大行星 + 土星环 + 木星环 + 各行星主要卫星 + 小行星带
 * - 完整三维轨道根数：偏心率 e、近日点经度 ϖ、轨道倾角 i、升交点经度 Ω（非共面真实轨道）
 * - 开普勒方程牛顿迭代，公转周期遵循第三定律 n ∝ a^(-3/2)
 * - 画质预设驱动：纹理尺寸 / 网格精度 / 陨石与环粒子数量
 * - 小行星带 = 实例化 3D 陨石 + 微型砾石层（差速公转+翻滚），呈结节状非均匀分布；
 *   含柯克伍德缝、随木星共转的希尔达三角群与木星 L4/L5 的特洛伊/希腊群；行星环 = 粒子冰砾（含卡西尼缝）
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
    key: 'mercury', name: '水星 ☿', radius: 0.45, a: 7.0, e: 0.2056, inc: 7.0, node: 48.3, varpi: 77 * DEG, tilt: 0.03 * DEG, spin: 0.03,
    tex: () => rockyTexture({ base: '#9c8e7e', shades: ['#6e635a', '#b0a292', '#57504a', '#c2b5a4'], craters: 170, seed: 11, size: getQuality().texSize }),
    desc: '距离太阳最近的行星，轨道偏心率高达 0.206（八大行星中最扁），轨道面还偏离黄道 7°，表面昼夜温差超过 600℃。'
  },
  {
    key: 'venus', name: '金星 ♀', radius: 1.10, a: 11, e: 0.0068, inc: 3.4, node: 76.7, varpi: 131 * DEG, tilt: 2.6 * DEG, spin: -0.015, atmo: [0xffdf9e, 0.9],
    dyn: {
      colA: '#f8ecc8', colB: '#c8a060', colC: '#e8d0a0', colD: '#d8c8a8', rim: '#ffdf9e',
      flow: 0.1, bands: 4,
      map: realTex('venus') || null,
      mapBump: realTex('venusBump') || null
    },
    desc: '被浓密的二氧化碳大气与硫酸云层包裹，温室效应使其成为太阳系最热的行星。云顶以远超自转的速度超速流动（动态渲染），云层纹理下隐约可见雷达测绘的地形阴影。'
  },
  {
    key: 'earth', name: '地球 ♁', radius: 1.17, a: 15, e: 0.0167, inc: 0.0, node: 0.0, varpi: 103 * DEG, tilt: 23.4 * DEG, spin: 0.4, atmo: [0x7fb4ff, 1.3],
    tex: () => earthTexture(11, getQuality().texSize),
    desc: '目前已知唯一存在生命的星球，71% 的表面被海洋覆盖。地球轨道面即黄道面（倾角 0°），注意观察大气边缘的瑞利散射蓝辉光。'
  },
  {
    key: 'mars', name: '火星 ♂', radius: 0.62, a: 22.5, e: 0.0934, inc: 1.85, node: 49.6, varpi: 336 * DEG, tilt: 25.2 * DEG, spin: 0.38, atmo: [0xff9a70, 0.4],
    tex: () => rockyTexture({ base: '#c1583a', shades: ['#7a3520', '#a34a2c', '#d97a4e', '#e89a6a'], craters: 90, polar: 0.085, seed: 13, size: getQuality().texSize }),
    desc: '红色的荒漠行星，拥有太阳系最高的火山——奥林帕斯山，两极覆盖着二氧化碳干冰极冠。'
  },
  {
    key: 'jupiter', name: '木星 ♃', radius: 12.7, a: 78, e: 0.0484, inc: 1.3, node: 100.5, varpi: 14 * DEG, tilt: 3.1 * DEG, spin: 0.95, atmo: [0xd8b28a, 0.35], faintRing: true,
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
    key: 'saturn', name: '土星 ♄', radius: 10.6, a: 143, e: 0.0542, inc: 2.49, node: 113.7, varpi: 93 * DEG, tilt: 26.7 * DEG, spin: 0.9, ring: true, atmo: [0xe6d3a8, 0.3],
    dyn: {
      colA: '#f4e6c2', colB: '#b08a50', colC: '#d8b878', colD: '#a8b0a0', rim: '#e6d3a8',
      flow: 0.035, bands: 8,
      smallSpots: [{ lat: 42, lon: 80, w: 0.06, col: '#f8eed4' }]
    },
    desc: '以壮观的冰质光环著称，平均密度比水还低。光环由无数冰砾与岩屑构成——放大观察可以看到单独的颗粒，卡西尼缝处几乎没有物质。'
  },
  {
    key: 'uranus', name: '天王星 ♅', radius: 4.6, a: 288, e: 0.0472, inc: 0.77, node: 74.0, varpi: 173 * DEG, tilt: 97.8 * DEG, spin: 0.55, atmo: [0xa8e4ea, 0.5],
    dyn: {
      colA: '#c8ecf0', colB: '#5a9aa8', colC: '#8ec4cc', colD: '#b8d8dc', rim: '#a8e4ea',
      flow: 0.02, bands: 3
    },
    desc: '一颗"躺着"自转的冰巨星，自转轴倾角约 98°，可能源于远古的巨型撞击。'
  },
  {
    key: 'neptune', name: '海王星 ♆', radius: 4.45, a: 451, e: 0.0086, inc: 1.77, node: 131.8, varpi: 48 * DEG, tilt: 28.3 * DEG, spin: 0.62, atmo: [0x6f9fff, 0.6],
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

// 各行星的天然卫星（真实主要卫星；因行星半径被视觉放大 ×700，轨道距离按可读性压缩）
// 字段：name/desc/radius(半径)/a(半长轴)/e(偏心率)/incDeg(轨道倾角)/varpi/n(角速度)/base/shades/craters/polar/seed
const PLANET_MOONS = {
  mars: [
    { name: '火卫一 福波斯', desc: '火星最大的卫星，形状像一枚被陨石坑覆盖的土豆，距火星仅 6000km，正以每年 1.8m 的速度螺旋靠近火星。', radius: 0.055, a: 0.85, e: 0.015, incDeg: 1, varpi: 0.5, n: 2.2, base: '#7d766f', shades: ['#5f5a53', '#9a938c', '#4a443e', '#aca59c'], craters: 150, seed: 41 },
    { name: '火卫二 得摩斯', desc: '火星外侧的微型卫星，表面被一层细尘覆盖，坑洞大多被掩埋，看起来比火卫一光滑得多。', radius: 0.04, a: 1.15, e: 0.0005, incDeg: 2, varpi: 1.2, n: 1.5, base: '#98918a', shades: ['#6e6761', '#b8b1a9', '#57514b', '#c9c2bb'], craters: 80, seed: 42 }
  ],
  jupiter: [
    { name: '木卫一 艾奥', desc: '太阳系火山活动最剧烈的天体，表面遍布黄色硫岩与黑色熔岩湖，被木星的潮汐力持续拉扯。', radius: 0.22, a: 22, e: 0.004, incDeg: 0.2, varpi: 0.3, n: 0.55, base: '#d8b54a', shades: ['#b8913a', '#e8cc72', '#a87c2f', '#f0e09a'], craters: 40, polar: 0, seed: 51 },
    { name: '木卫二 欧罗巴', desc: '一颗冰壳星球，冰下藏有液态海洋——被认为是太阳系中除地球外最可能存在生命的地方。', radius: 0.19, a: 24.5, e: 0.009, incDeg: 0.4, varpi: 1.1, n: 0.48, base: '#dcd6c8', shades: ['#b8b2a2', '#efeadf', '#a89e8f', '#f6f2ea'], craters: 20, polar: 0.6, seed: 52 },
    { name: '木卫三 盖尼米德', desc: '太阳系最大的卫星，比水星还大。拥有自己的磁场与冰封表面下的咸水海洋。', radius: 0.30, a: 28, e: 0.001, incDeg: 0.2, varpi: 0.8, n: 0.40, base: '#a8988a', shades: ['#8a7b6e', '#c2b4a6', '#6e5f52', '#d4c8ba'], craters: 120, polar: 0.3, seed: 53 },
    { name: '木卫四 卡利斯托', desc: '太阳系陨石坑最密集的天体，古老表面几乎未被改造，布满冰川与撞击坑。', radius: 0.27, a: 32, e: 0.007, incDeg: 0.2, varpi: 1.6, n: 0.33, base: '#7d7468', shades: ['#5f574c', '#9a9286', '#483f35', '#a89f92'], craters: 180, seed: 54 },
    { name: '木卫五 阿马尔塞', desc: '木星内侧的一颗红色不规则卫星，表面布满陨石坑与火山口，藏身于木星暗淡的尘埃环之内。', radius: 0.07, a: 18, e: 0.003, incDeg: 0.3, varpi: 0.9, n: 0.65, base: '#c08a6a', shades: ['#9f6a4a', '#d9a97e', '#8a5638', '#e2bb90'], craters: 120, seed: 55 },
    { name: '木卫六 希玛利亚', desc: '木星最大的不规则卫星，灰暗色，是一组在椭圆轨道上绕木星旋转的逆行小卫星群的成员。', radius: 0.08, a: 36, e: 0.15, incDeg: 6, varpi: 1.2, n: 0.23, base: '#7a7268', shades: ['#5c554c', '#9a9288', '#463f38', '#aba297'], craters: 100, seed: 56 }
  ],
  saturn: [
    { name: '土卫二 恩克拉多斯', desc: '喷发冰泉的冰卫星，南极"虎纹"裂缝不断向太空喷出水汽——这些冰晶正是土星 E 环的物质来源。', radius: 0.11, a: 26, e: 0.005, incDeg: 0.4, varpi: 0.9, n: 0.40, base: '#eef3f7', shades: ['#d0d8e0', '#ffffff', '#c0ccd8', '#f2f6fa'], craters: 30, polar: 1, seed: 61 },
    { name: '土卫六 泰坦', desc: '土星最大的卫星，拥有浓密的氮气大气与甲烷湖泊，是目前唯一被证实有稳定液态地表的天体。', radius: 0.32, a: 30, e: 0.029, incDeg: 0.3, varpi: 0.4, n: 0.30, base: '#d8a75f', shades: ['#c08f45', '#e8c67f', '#a87a38', '#f0dca0'], craters: 10, polar: 0.2, seed: 62 },
    { name: '土卫一 弥玛斯', desc: '土星内侧的冰卫星，巨大的赫歇尔陨石坑令它酷似《星球大战》中的"死星"，紧贴主环外缘运行。', radius: 0.06, a: 25.5, e: 0.02, incDeg: 0.3, varpi: 1.4, n: 0.39, base: '#d8dcde', shades: ['#b8bcc0', '#eef0f2', '#a8acb0', '#f2f4f6'], craters: 160, polar: 0.2, seed: 63 },
    { name: '土卫三 忒堤斯', desc: '冰质卫星，表面布满陨石坑，一条横贯全球的巨大峡谷"伊萨卡峡谷"令它格外醒目。', radius: 0.13, a: 27.0, e: 0.001, incDeg: 0.3, varpi: 0.8, n: 0.36, base: '#e8ecec', shades: ['#ccd0d2', '#ffffff', '#c2c8cc', '#f6f8f8'], craters: 90, polar: 0.5, seed: 64 },
    { name: '土卫四 狄俄涅', desc: '冰卫星，表面分布着被称为"细丝"的浅色亮纹，可能与冰崖或构造断裂有关。', radius: 0.13, a: 28.0, e: 0.002, incDeg: 0.3, varpi: 1.1, n: 0.34, base: '#e4e8e8', shades: ['#c6ccce', '#f8faf8', '#b8c0c2', '#f2f4f2'], craters: 100, polar: 0.4, seed: 65 },
    { name: '土卫五 瑞亚', desc: '土星第二大卫星，冰质表面密布陨石坑，是太阳系中最古老的表面之一。', radius: 0.15, a: 29.0, e: 0.001, incDeg: 0.3, varpi: 0.5, n: 0.32, base: '#d0d4d6', shades: ['#b0b6b8', '#e8ecec', '#a0a6a8', '#f0f2f2'], craters: 150, polar: 0.3, seed: 66 },
    { name: '土卫七 许珀里翁', desc: '形状不规则、像海绵一样多孔的冰卫星，自转混沌，是太阳系中已知最大的非球形天体。', radius: 0.07, a: 31.5, e: 0.02, incDeg: 0.4, varpi: 1.7, n: 0.28, base: '#b09a82', shades: ['#8a7862', '#cdbfa8', '#77664f', '#d8ccb8'], craters: 220, seed: 67 },
    { name: '土卫八 伊阿珀托斯', desc: '以"阴阳脸"闻名的冰卫星——一面亮如白雪，另一面暗如沥青，赤道还有一条环脊横贯全球。', radius: 0.15, a: 33, e: 0.03, incDeg: 0.4, varpi: 1.0, n: 0.26, base: '#7a6a55', shades: ['#554736', '#a89478', '#3f332a', '#c9b79a'], craters: 90, polar: 0.5, seed: 68 },
    { name: '土卫九 福柏', desc: '土星最外层的大卫星，暗色、形状不规则并逆向公转，可能是被土星俘获的柯伊伯带天体。', radius: 0.07, a: 40, e: 0.16, incDeg: 5, varpi: 0.4, n: -0.20, base: '#5a554e', shades: ['#423e38', '#736d64', '#34302b', '#8a847a'], craters: 180, seed: 69 }
  ],
  uranus: [
    { name: '天卫五 米兰达', desc: '地形反差极大的冰卫星，拥有太阳系最高的悬崖——高达 20km 的维罗纳断崖。', radius: 0.055, a: 6.0, e: 0.001, incDeg: 0.1, varpi: 0.6, n: 0.95, base: '#c8c8c0', shades: ['#a8a8a0', '#e0e0d8', '#909088', '#ececea'], craters: 40, seed: 71 },
    { name: '天卫一 艾瑞尔', desc: '天王星最亮的卫星，表面布满沟壑与峡谷，可能是冰火山活动的遗迹。', radius: 0.11, a: 7.5, e: 0.001, incDeg: 0.1, varpi: 1.0, n: 0.72, base: '#d4d8d4', shades: ['#b0b6b2', '#eef0ee', '#9aa09c', '#f4f6f4'], craters: 50, polar: 0.4, seed: 72 },
    { name: '天卫二 乌姆柏里厄', desc: '天王星最暗的卫星，表面布满古老撞击坑，可能是最原始、未被改造过的天王星卫星。', radius: 0.10, a: 8.5, e: 0.004, incDeg: 0.2, varpi: 0.2, n: 0.60, base: '#88888a', shades: ['#6a6a6c', '#a4a4a6', '#555557', '#b6b6b8'], craters: 130, seed: 73 },
    { name: '天卫三 泰坦妮亚', desc: '天王星最大的卫星，表面被峡谷与断层切割，天空中悬着暗淡的环带。', radius: 0.16, a: 10.5, e: 0.001, incDeg: 0.1, varpi: 1.3, n: 0.50, base: '#c6c4c0', shades: ['#a2a09c', '#e4e2de', '#8a8884', '#eeece8'], craters: 90, polar: 0.2, seed: 74 },
    { name: '天卫四 奥伯伦', desc: '天王星第二大的卫星，也是它最外面的大卫星，表面遍布撞击坑，坑底常呈现出暗色物质。', radius: 0.14, a: 12.0, e: 0.001, incDeg: 0.1, varpi: 0.9, n: 0.45, base: '#abada6', shades: ['#8a8c85', '#c8cac2', '#6c6e66', '#d6d8d0'], craters: 110, seed: 75 }
  ],
  neptune: [
    { name: '海卫一 特里同', desc: '海王星最大的卫星，逆向公转（轨道方向与海王星自转相反），可能是被海王星俘获的柯伊伯带天体，表面有冰火山喷发。', radius: 0.19, a: 7.5, e: 0.0005, incDeg: 130.0, varpi: 0.7, n: -0.60, base: '#cfe0f0', shades: ['#aac4dc', '#eef6ff', '#93aed0', '#f4f8ff'], craters: 25, polar: 0.7, seed: 81 },
    { name: '海卫八 普罗透斯', desc: '海王星第二大卫星，形状不规则、暗色，表面布满陨石坑，紧贴海王星以极短周期快速公转。', radius: 0.10, a: 5.4, e: 0.0005, incDeg: 0.2, varpi: 0.6, n: 3.9, base: '#6e6a66', shades: ['#55524e', '#8a8680', '#45423c', '#9a968e'], craters: 140, seed: 82 },
    { name: '海卫二 涅瑞伊得', desc: '海王星内侧冰卫星，拥有太阳系中最极端的离心轨道之一（偏心约 0.75），远离海王星缓慢游移。', radius: 0.07, a: 15, e: 0.3, incDeg: 8, varpi: 1.1, n: 0.86, base: '#8a8478', shades: ['#6e695f', '#a49d90', '#59554c', '#b2ab9e'], craters: 80, seed: 83 }
  ]
};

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
  // 自发光下限：真实小天体反射阳光，不会漆黑一片。给每个材料一个
  // 基于自身颜色的微弱自发光(HDR)，保证在黑暗背景下仍隐约可见。
  const mat = new THREE.MeshStandardMaterial({
    color, roughness: 1, metalness: 0, flatShading: true,
    emissive: new THREE.Color(color).multiplyScalar(0.10),
    emissiveIntensity: 1
  });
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
    let yRot;
    if (d.e !== undefined) {
      // 开普勒轨道：平近点角匀速推进，而真近点角/半径随偏心率变化 → 变角速度
      // （近日点快、远日点慢）。远日点的慢速正是希尔达群在三"角"堆叠的成因。
      keplerState(d.a, d.e, d.varpi + (d.varpiW || 0) * t, d.M0 + d.n * t, _pos);
      _pos.y = d.y || 0;
      yRot = Math.atan2(_pos.z, _pos.x);
    } else {
      // 行星环等近圆结构：保持匀速圆轨道
      const a = d.a0 + d.w * t;
      _pos.set(Math.cos(a) * d.r, d.y, Math.sin(a) * d.r);
      yRot = a;
    }
    _eu.set(d.rx + d.wx * t, yRot, d.rz + d.wz * t);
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

  group.add(new THREE.AmbientLight(0x8899bb, 0.75));
  const sunLight = new THREE.PointLight(0xfff0dd, 3.2, 0, 0); // decay=0：真实距离下外行星也能被照亮
  group.add(sunLight);

  // ── 太阳（NASA 贴图 + 动态着色器：对流米粒/黑子/临边昏暗/差速自转） ──
  const sunMat = createSunMaterial(realTex('sun') || null);
  dynamics.push(sunMat);
  const sun = new THREE.Mesh(
    // 太阳 r=4.5：轨道压缩（1AU=15），水星近日点 5.56 > 4.5+0.45=4.95 安全
    new THREE.SphereGeometry(4.5, q.segSun, Math.round(q.segSun * 0.65)),
    sunMat
  );
  tagPickable(sun, { name: '太阳 ☀️', desc: SUN_DESC, focusRadius: 4.5 });
  group.add(sun);
  pickables.push(sun);

  const glow1 = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture('255,190,90'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.85
  }));
  glow1.scale.set(9, 9, 1);
  sun.add(glow1);
  const glow2 = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture('255,150,60'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.3
  }));
  glow2.scale.set(13, 13, 1);
  sun.add(glow2);

  // ── 行星 ──
  const K = 7; // 开普勒常数（1AU=15 单位，地球年约 52 秒）
  let moonMesh = null;

  // 通用卫星：程序化岩石/冰面纹理 + 椭圆轨道（轨道倾角通过 group 旋转表达，与月球一致）
  function makeMoon(holder, mo) {
    const orbit = new THREE.Group();
    orbit.rotation.x = (mo.incDeg || 0) * DEG;
    holder.add(orbit);
    const moonMap = rockyTexture({ base: mo.base, shades: mo.shades, craters: mo.craters ?? 90, polar: mo.polar ?? 0, seed: mo.seed, size: q.texSize });
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(mo.radius, Math.round(q.segPlanet * 0.62), Math.round(q.segPlanet * 0.46)),
      new THREE.MeshStandardMaterial({ map: moonMap, roughness: 1, metalness: 0 })
    );
    orbit.add(mesh);
    tagPickable(mesh, { name: mo.name, desc: mo.desc, focusRadius: mo.radius * 1.18, bodyRadius: mo.radius });
    pickables.push(mesh);
    movers.push({ obj: mesh, a: mo.a, e: mo.e ?? 0, inc: 0, node: 0, varpi: mo.varpi ?? 0, n: mo.n, M0: rand() * TAU, tidal: true });
    return mesh;
  }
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
    tagPickable(mesh, { name: p.name, desc: p.desc, focusRadius: p.ring ? p.radius * 2.3 : p.radius, bodyRadius: p.radius });
    pickables.push(mesh);
    spinners.push({ mesh, s: p.spin });

    // 椭圆轨道线（完整三维轨道根数：倾角 + 升交点）——亮度提升增强结构感
    group.add(new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(ellipsePoints(p.a, p.e, p.varpi, Math.min(2048, Math.max(256, Math.round(p.a * 2))), p.inc * DEG, p.node * DEG)),
      new THREE.LineBasicMaterial({ color: 0x5a6f9e, transparent: true, opacity: 0.75 })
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
        new THREE.SphereGeometry(0.27, Math.round(seg * 0.66), Math.round(seg * 0.5)),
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
      tagPickable(moon, { name: '月球 🌙', desc: MOON_DESC, focusRadius: 0.3, bodyRadius: 0.27 });
      pickables.push(moon);
      movers.push({ obj: moon, a: 1.7, e: 0.0549, inc: 0, node: 0, varpi: 0.8, n: 1.63, M0: 2.0, tidal: true });
      moonMesh = moon;
    }

    // 该行星的主要天然卫星（真实主要卫星；轨道距离视觉压缩）
    for (const mo of (PLANET_MOONS[p.key] || [])) makeMoon(holder, mo);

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
            s: 0.012 + Math.pow(rand(), 1.6) * 0.036,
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
  // 参考真实主带而非均匀圆环：角向聚簇成结节状、径向留出柯克伍德缝；
  // 并在木星轨道附近加入特洛伊/希腊群（L4/L5）与共轨外缘的希尔达群。
  const BELT_IN = 33, BELT_OUT = 48; // 真实主带 2.2~3.2 AU（压缩后数值）

  // 木星初始黄经：用于把特洛伊/希腊群锚定在 L4/L5（±60°）
  const jupiterMover = movers.find((m) => m.a === 78 && m.e === 0.0484);
  const jp = PLANETS.find((p) => p.key === 'jupiter');
  const _jupPos = new THREE.Vector3();
  keplerState(jp.a, jp.e, jp.varpi, jupiterMover.M0, _jupPos, jp.inc * DEG, jp.node * DEG);
  const jupiterAngle0 = Math.atan2(_jupPos.z, _jupPos.x);

  // 角向聚簇中心：真实主带并非均匀圆环，而是由若干"小行星家族"（主核高度堆积）
  // 与弥漫背景组成。给每个聚簇一个权重，主核窄而密、次级稍宽而稀，形成明显疏密对比。
  const CLUMPS = [];
  let clumpWgt = 0;
  for (let i = 0; i < 4; i++) { // 主家族核：窄、密
    const wgt = 0.55 + rand() * 0.45;
    CLUMPS.push({ c: rand() * TAU, w: 0.10 + rand() * 0.12, wgt });
    clumpWgt += wgt;
  }
  for (let i = 0; i < 5; i++) { // 次级家族：稍宽、较稀
    const wgt = 0.18 + rand() * 0.30;
    CLUMPS.push({ c: rand() * TAU, w: 0.22 + rand() * 0.26, wgt });
    clumpWgt += wgt;
  }
  const BELT_GAPS = [];
  for (let i = 0; i < 4; i++) BELT_GAPS.push({ c: rand() * TAU, w: 0.10 + rand() * 0.16 });

  const angDist = (a, b) => { const d = ((a - b) % TAU + TAU) % TAU; return Math.min(d, TAU - d); };
  const gauss = () => rand() + rand() + rand() - 1.5; // ~N(0,1) 近似

  // 把(半长轴 a, 偏心率 e, 目标初始黄经 theta0)转为开普勒轨道根数。
  // 随机相位 E0 表示"此刻在轨道上哪一点"，使 t=0 时黄经=theta0，随后以真近点角
  // 变角速度公转（近日快、远日慢），从而满足真实小天体"非匀速"的轨道运动。
  function orbitalElements(a, e, theta0) {
    const E0 = rand() * TAU;
    const M0 = E0 - e * Math.sin(E0);
    const nu0 = 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E0 / 2), Math.sqrt(1 - e) * Math.cos(E0 / 2));
    return { a, e, varpi: theta0 - nu0, M0, n: 7 / Math.pow(a, 1.5) };
  }

  // 非均匀主带角向：72% 按权重落入家族核（主核更密），28% 弥漫背景并避开家族核心
  function beltAngle() {
    if (rand() < 0.72) {
      let t = rand() * clumpWgt;
      for (const cl of CLUMPS) {
        t -= cl.wgt;
        if (t <= 0) return cl.c + gauss() * cl.w;
      }
      return CLUMPS[0].c + gauss() * CLUMPS[0].w;
    }
    for (let k = 0; k < 8; k++) {
      const a = rand() * TAU;
      let inCore = false;
      for (const cl of CLUMPS) if (angDist(a, cl.c) < cl.w * 0.8) { inCore = true; break; }
      let gap = false;
      for (const g of BELT_GAPS) if (angDist(a, g.c) < g.w) { gap = true; break; }
      if (!inCore && !gap) return a;
    }
    return rand() * TAU;
  }
  // 径向采样：2.2~3.2 AU（33~48），留出 3:1 / 5:2 / 7:3 柯克伍德共振缝与边缘稀疏带，
  // 呈现真实主带的径向"分层+空洞"结构。
  function beltRadius() {
    for (let k = 0; k < 10; k++) {
      const r = BELT_IN + rand() * (BELT_OUT - BELT_IN);
      if (r > 36.4 && r < 38.6 && rand() < 0.85) continue; // 3:1 共振缝 (~2.5AU)
      if (r > 41.6 && r < 43.0 && rand() < 0.6) continue;  // 5:2 共振缝 (~2.82AU)
      if (r > 43.8 && r < 44.9 && rand() < 0.5) continue;  // 7:3 共振缝 (~2.95AU)
      if (r > 44.6 && r < 46.0 && rand() < 0.5) continue;  // 外缘稀疏
      return r;
    }
    return BELT_IN + rand() * (BELT_OUT - BELT_IN);
  }

  const rockColors = [0x9a8d7a, 0x7d7268, 0x8f7f6a];
  const rockGeos = [makeRockGeometry(101), makeRockGeometry(202), makeRockGeometry(303)];
  const perMesh = Math.ceil(q.beltRocks / rockGeos.length);
  const beltSample = () => {
    const a = beltRadius();
    return {
      ...orbitalElements(a, 0.02 + rand() * 0.06, beltAngle()),
      y: (rand() - 0.5) * 1.2,
      s: 0.04 + Math.pow(rand(), 2.8) * 0.10,
      rx: rand() * TAU, rz: rand() * TAU, wx: (rand() - 0.5) * 2.4, wz: (rand() - 0.5) * 2.4
    };
  };
  for (let g = 0; g < rockGeos.length; g++) {
    const swarm = makeInstancedSwarm({
      geometry: rockGeos[g],
      color: rockColors[g],
      count: perMesh,
      brightness: 0.22,
      sample: beltSample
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
      const a = 36 + rand() * 11;
      return {
        ...orbitalElements(a, 0.04 + rand() * 0.08, beltAngle()),
        y: (rand() - 0.5) * 0.9,
        s: 0.10 + rand() * 0.06,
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
      const a = beltRadius();
      return {
        ...orbitalElements(a, 0.02 + rand() * 0.06, beltAngle()),
        y: (rand() - 0.5) * 0.9,
        s: 0.02 + Math.pow(rand(), 1.7) * 0.04,
        rx: rand() * TAU, rz: rand() * TAU, wx: (rand() - 0.5) * 3.0, wz: (rand() - 0.5) * 3.0
      };
    }
  });
  group.add(pebbleSwarm.im);
  swarms.push(pebbleSwarm);

  // ── 希尔达群（3:2 共振）：真实开普勒轨道，三"角"堆叠由变角速度自发形成 ──
  // 真实 Hilda 群每颗天体走一条偏心椭圆，远日点(aphelion)指向木星周围并与木星共转。
  // 由于开普勒第二定律，远日点处角速度最小、停留时间最长 → 物质自然在
  // 指向 L3/L4/L5 的三个"角"堆叠。堆叠不再是"预先摆好再整体旋转"，而是由
  // "非匀速运动"这一动力学成因实时涌现。轨道周期为木星的 2/3（3:2 共振）。
  const nJ = 7 / Math.pow(78, 1.5); // 木星平均角速度（K=7, a=78）
  const HILDA_APEX = [Math.PI / 3, -Math.PI / 3, Math.PI]; // L4, L5, L3 相对木星黄经
  const hildaCount = Math.max(140, Math.round(q.beltDust * 0.10));
  const hildaSwarm = makeInstancedSwarm({
    geometry: makeRockGeometry(606, 1),
    color: 0x7f9a6e,
    count: hildaCount,
    brightness: 0.28,
    sample: () => {
      // 每颗希尔达体：半长轴≈3.97 AU（3:2 共振），中高偏心率，远日点指向某一共振角。
      // 由于开普勒第二定律，轨道在远日点（即"角"）停留最久、最近日点掠过最快，
      // 因此均匀轨道相位下物质的时均密度在三个"角"自然堆积 → 三角形由动力学自发形成。
      const apex = HILDA_APEX[(rand() * 3) | 0];
      const a = 59.5 + gauss() * 1.2;                       // ≈3.97 AU 共振半长轴
      const e = 0.15 + rand() * 0.10;                       // 中高偏心率 → 角部停留显著（三角形明显）
      const M0 = rand() * TAU;                              // 均匀轨道相位，密度由变角速度自然形成
      const varpi = jupiterAngle0 + apex - Math.PI + gauss() * 0.09; // 远日点(倒拱点)指向共振角
      return {
        a, e, varpi, M0, varpiW: nJ, n: 7 / Math.pow(a, 1.5), // n≈1.5nJ：随木星共振共转
        y: (rand() - 0.5) * 0.7,
        s: 0.05 + Math.pow(rand(), 2.0) * 0.05,
        rx: rand() * TAU, rz: rand() * TAU, wx: (rand() - 0.5) * 2.0, wz: (rand() - 0.5) * 2.0
      };
    }
  });
  group.add(hildaSwarm.im);
  swarms.push(hildaSwarm);

  // ── 特洛伊群（木星 L4，领先 +60°）与希腊群（L5，落后 -60°）：与木星 1:1 共轨 ──
  const trojCount = Math.max(120, Math.round(q.beltRocks * 0.16));
  const trojanSwarm = makeInstancedSwarm({
    geometry: makeRockGeometry(909, 0),
    color: 0x86a077,
    count: trojCount,
    brightness: 0.26,
    sample: () => {
      const a = 76 + rand() * 4;
      return {
        ...orbitalElements(a, 0.02 + rand() * 0.06, jupiterAngle0 + Math.PI / 3 + gauss() * 0.38),
        y: (rand() - 0.5) * 0.6,
        s: 0.05 + rand() * 0.04,
        rx: rand() * TAU, rz: rand() * TAU, wx: (rand() - 0.5) * 2.0, wz: (rand() - 0.5) * 2.0
      };
    }
  });
  group.add(trojanSwarm.im);
  swarms.push(trojanSwarm);

  const greekSwarm = makeInstancedSwarm({
    geometry: makeRockGeometry(910, 0),
    color: 0x8fae7a,
    count: trojCount,
    brightness: 0.26,
    sample: () => {
      const a = 76 + rand() * 4;
      return {
        ...orbitalElements(a, 0.02 + rand() * 0.06, jupiterAngle0 - Math.PI / 3 + gauss() * 0.38),
        y: (rand() - 0.5) * 0.6,
        s: 0.05 + rand() * 0.04,
        rx: rand() * TAU, rz: rand() * TAU, wx: (rand() - 0.5) * 2.0, wz: (rand() - 0.5) * 2.0
      };
    }
  });
  group.add(greekSwarm.im);
  swarms.push(greekSwarm);

  // ── 柯伊伯带（真实 30~50 AU）：冷/热经典带 + 共振群 + 角向结节，非均匀环 ──
  // 真实柯伊伯带并非均匀圆环，而是由不同种群叠成：冷经典带（低倾角→薄而密）、
  // 热经典带（高倾角→厚而散）、冥族（3:2）、Twotino（2:1）等共振群，并在各处
  // 存在密度起伏与角向疏密，而非一圈等宽的尘埃环。
  const KUIPER_BANDS = [
    { r: 592, w: 10, th: 4, p: 0.14 }, // 冥族 3:2 共振 (~39.5AU)
    { r: 640, w: 14, th: 3, p: 0.22 }, // 冷经典带 (~42.7AU) 低倾角→薄而密
    { r: 668, w: 22, th: 8, p: 0.20 }, // 热经典带 (~44.5AU) 高倾角→厚而散
    { r: 700, w: 16, th: 6, p: 0.16 }, // 经典带外缘 (~46.7AU)
    { r: 718, w: 8,  th: 5, p: 0.12 }, // Twotino 2:1 (~47.9AU)
    { r: 738, w: 12, th: 9, p: 0.16 }  // 散射盘 / 外缘 (~49.2AU)
  ];
  let kuiperBandTotal = 0;
  for (const b of KUIPER_BANDS) kuiperBandTotal += b.p;
  const kuiperClumps = [];
  let kuiperClumpWgt = 0;
  for (let i = 0; i < 6; i++) {
    const wgt = 0.4 + rand() * 0.6;
    kuiperClumps.push({ c: rand() * TAU, w: 0.25 + rand() * 0.40, wgt });
    kuiperClumpWgt += wgt;
  }
  // 按权重选一个径向带，再用高斯偏离该带中心 → 径向密度峰/谷
  function kuiperRadius() {
    let t = rand() * kuiperBandTotal;
    for (const b of KUIPER_BANDS) {
      t -= b.p;
      if (t <= 0) return b.r + gauss() * b.w;
    }
    return 700;
  }
  function kuiperThickness() {
    let t = rand() * kuiperBandTotal;
    for (const b of KUIPER_BANDS) {
      t -= b.p;
      if (t <= 0) return b.th;
    }
    return 6;
  }
  function kuiperAngle() {
    if (rand() < 0.65) {
      let t = rand() * kuiperClumpWgt;
      for (const c of kuiperClumps) {
        t -= c.wgt;
        if (t <= 0) return c.c + gauss() * c.w;
      }
      return kuiperClumps[0].c + gauss() * kuiperClumps[0].w;
    }
    return rand() * TAU;
  }
  const kuiperCount = Math.round(q.beltDust * 2.5);
  const kuiperSwarm = makeInstancedSwarm({
    geometry: makeRockGeometry(808, 0),
    color: 0x9fb0c4,
    count: kuiperCount,
    brightness: 0.34,
    sample: () => {
      const a = kuiperRadius();
      return {
        ...orbitalElements(a, 0.01 + rand() * 0.05, kuiperAngle()),
        y: gauss() * kuiperThickness(),
        s: 0.06 + Math.pow(rand(), 2.0) * 0.16,
        rx: rand() * TAU, rz: rand() * TAU, wx: (rand() - 0.5) * 2.0, wz: (rand() - 0.5) * 2.0
      };
    }
  });
  group.add(kuiperSwarm.im);
  swarms.push(kuiperSwarm);

  // ── 彗星：高偏心椭圆轨道 + 朝背阳方向的动态彗尾（尘埃尾 + 离子尾） ──
  const comets = [];
  // 彗核真实尺度 ~5km，×700 后约 0.035；轨道颜色各异便于区分
  const cometDefs = [
    { a: 520, e: 0.85, inc: 12, node: 40, varpi: 200 * DEG, n: K / Math.pow(520, 1.5) * 1.3, size: 0.055, color: 0x6fd8ff },
    { a: 700, e: 0.9, inc: 28, node: 130, varpi: 320 * DEG, n: K / Math.pow(700, 1.5) * 1.2, size: 0.048, color: 0xffd86f },
    { a: 430, e: 0.75, inc: 5, node: 300, varpi: 80 * DEG, n: K / Math.pow(430, 1.5) * 1.5, size: 0.04, color: 0xff8fa8 }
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
    coma.scale.setScalar(cd.size * 24);
    holder.add(coma);
    // 彗星轨道线（独立颜色，与行星轨道区分）
    group.add(new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(ellipsePoints(cd.a, cd.e, cd.varpi, Math.min(4096, Math.max(1024, Math.round(cd.a * 3))), cd.inc * DEG, cd.node * DEG)),
      new THREE.LineBasicMaterial({ color: cd.color, transparent: true, opacity: 0.55 })
    ));
    // 彗尾：纯粒子方案——900 个微小粒子沿尾轴指数扩散，加法混合自然形成柔和渐隐尾形
    // （锥体网格方案失败：实心面片看起来像塑料片，真实彗尾本就是无数颗粒）
    const tailN = 900;
    const tailGeo = new THREE.BufferGeometry();
    const tailPos = new Float32Array(tailN * 3);
    const tailCol = new Float32Array(tailN * 3);
    tailGeo.setAttribute('position', new THREE.BufferAttribute(tailPos, 3));
    tailGeo.setAttribute('color', new THREE.BufferAttribute(tailCol, 3));
    const tail = new THREE.Points(tailGeo, new THREE.PointsMaterial({
      size: cd.size * 1.6, map: softDotTexture(), vertexColors: true, transparent: true,
      opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true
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
    comets.push({ holder, tail, tailPos, tailCol, tailSeeds, tailN, coma, ...cd, M0: rand() * TAU });}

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
      desc: '比例标定：行星轨道为真实距离（1 AU = 15 单位），天体半径 ×700（地球 1.17, 木星 12.7, 太阳 4.5）。行星保持真实大小比例；为显示内侧行星，太阳盘相对缩小，故木星视直径大于太阳盘（仅为视觉可读性）。水星近日点 5.6 安全大于太阳半径。小行星带 2.2~3.2 AU（含柯克伍德共振空隙，呈结节状分布），木星特洛伊群/希腊群位于其拉格朗日 L4/L5 点，另有 3:2 共振的希尔达群（随木星共转的旋转三角形，物质在指向木星 L3/L4/L5 的三个角堆叠）；柯伊伯带 30~50 AU。'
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
      const newLod = camDist < 4000 ? 0 : camDist < 15000 ? 1 : 2;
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
      // 使底板在贴近土星（d≤12，即缩放下限处）完全透明，露出「无数冰晶」的实例颗粒
      if (saturnRingMat && saturnHolder && camera) {
        _wp.setFromMatrixPosition(saturnHolder.matrixWorld);
        const d = camera.position.distanceTo(_wp);
        saturnRingMat.opacity = THREE.MathUtils.clamp((d - 12) / 10, 0.0, 1);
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

      // 彗星：开普勒轨道 + 双彗尾（锥体体积感 + 粒子细节）
      // 尾轴方向在世界系计算，锥体用 lookAt 对齐；粒子在局部系沿 -X 锥内分布
      for (const cm of comets) {
        keplerState(cm.a, cm.e, cm.varpi, cm.M0 + cm.n * t, cm.holder.position, cm.inc * DEG, cm.node * DEG);
        cm.holder.rotation.y = t * 0.5;
        cm.holder.updateMatrixWorld();
        const rSun = cm.holder.position.length();
        // 活跃度：近日点强、远日点弱（冰升华率）
        const activity = THREE.MathUtils.clamp(1.6 - rSun / cm.a, 0.15, 1.0);
        // 背阳方向（世界系）
        const away = _pos.copy(cm.holder.position).normalize();
        // 轨道运动方向（世界系，近似）
        const velDir = _scl.set(-away.z, 0, away.x).normalize();
        // 世界方向 → 局部方向（holder.matrixWorld 逆的旋转部分）
        const invRot = _m4.copy(cm.holder.matrixWorld).invert();
        const awayL = away.clone().transformDirection(invRot);
        const velL = velDir.clone().transformDirection(invRot);

        // 尾长随活跃度（真实彗尾可达 0.1~1 AU，此处取视觉合适值）
        const ionLen = 3.4 * activity;
        const dustLen = 2.4 * activity;
        const half = cm.tailN / 2;
        for (let i = 0; i < cm.tailN; i++) {
          const sd = cm.tailSeeds[i];
          let px, py, pz, fade;
          if (i < half) {
            // ── 离子尾：笔直背阳，窄锥形扩散（指数变细），淡蓝 ──
            const d = sd.o * ionLen;
            const spread = 0.015 + d * 0.11;
            px = awayL.x * d + (rand() - 0.5) * spread;
            py = awayL.y * d + (rand() - 0.5) * spread;
            pz = awayL.z * d + (rand() - 0.5) * spread;
            fade = Math.pow(1 - sd.o, 1.4) * activity;
            cm.tailCol[i * 3] = 0.5 * fade;
            cm.tailCol[i * 3 + 1] = 0.72 * fade;
            cm.tailCol[i * 3 + 2] = 1.0 * fade;
          } else {
            // ── 尘埃尾：沿轨道反向弯曲的宽弧（暖白），粒子更密 ──
            const d = sd.o * dustLen;
            const spread = 0.03 + d * 0.22;
            const back = -d * 0.5;
            px = awayL.x * d + velL.x * back + (rand() - 0.5) * spread;
            py = awayL.y * d + velL.y * back + (rand() - 0.5) * spread * 0.75;
            pz = awayL.z * d + velL.z * back + (rand() - 0.5) * spread;
            fade = Math.pow(1 - sd.o, 1.2) * activity;
            cm.tailCol[i * 3] = 1.0 * fade;
            cm.tailCol[i * 3 + 1] = 0.94 * fade;
            cm.tailCol[i * 3 + 2] = 0.82 * fade;
          }
          cm.tailPos[i * 3] = px;
          cm.tailPos[i * 3 + 1] = py;
          cm.tailPos[i * 3 + 2] = pz;
        }
        cm.tail.geometry.attributes.position.needsUpdate = true;
        cm.tail.geometry.attributes.color.needsUpdate = true;
        cm.tail.material.opacity = 0.3 + 0.45 * activity;
        cm.coma.material.opacity = 0.3 + 0.55 * activity;
      }
    }
  };
}
