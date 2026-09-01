/**
 * 物理驱动的动态天体表面材质（GLSL 着色器）
 * - 太阳：对流米粒组织、黑子演化、临边昏暗、差速自转
 * - 气态行星：纬向急流（不同纬度流速不同）、风暴涡旋、湍流演化
 * - 地球云层：云形随时间演化 + 太阳照射明暗
 * 噪声直接在球面方向向量上采样（3D），天然无接缝
 */
import * as THREE from 'three';
import { getTurbulence } from '../core/quality.js';

/** 共享 GLSL：3D 值噪声 / fBm / 旋转工具 */
const NOISE_GLSL = /* glsl */ `
  float hash3(vec3 p) {
    p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float vnoise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    float n000 = hash3(i);
    float n100 = hash3(i + vec3(1.0, 0.0, 0.0));
    float n010 = hash3(i + vec3(0.0, 1.0, 0.0));
    float n110 = hash3(i + vec3(1.0, 1.0, 0.0));
    float n001 = hash3(i + vec3(0.0, 0.0, 1.0));
    float n101 = hash3(i + vec3(1.0, 0.0, 1.0));
    float n011 = hash3(i + vec3(0.0, 1.0, 1.0));
    float n111 = hash3(i + vec3(1.0, 1.0, 1.0));
    return mix(
      mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
      mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
      f.z
    );
  }
  float fbm(vec3 p) {
    float s = 0.0;
    float a = 0.5;
    for (int i = 0; i < 5; i++) {
      s += a * vnoise(p);
      p = p * 2.03 + vec3(11.7);
      a *= 0.5;
    }
    return s;
  }
  vec3 rotY(vec3 p, float a) {
    float c = cos(a);
    float s = sin(a);
    return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
  }
  vec3 rotAxis(vec3 p, vec3 axis, float a) {
    axis = normalize(axis);
    return p * cos(a) + cross(axis, p) * sin(a) + axis * dot(axis, p) * (1.0 - cos(a));
  }
`;

const SURFACE_VERT = /* glsl */ `
  varying vec3 vPos;
  varying vec3 vW;
  varying vec3 vWN;
  varying vec3 vN;
  varying vec3 vV;
  varying vec2 vUv;
  void main() {
    vPos = position;
    vUv = uv;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    vWN = normalize(mat3(modelMatrix) * normal);
    vec4 mv = viewMatrix * w;
    vN = normalize(normalMatrix * normal);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

/** 太阳：动态对流米粒 + 黑子 + 临边昏暗 + 差速自转 */
export function createSunMaterial(map = null) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uMap: { value: map }, uHasMap: { value: map ? 1 : 0 } },
    vertexShader: SURFACE_VERT,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform sampler2D uMap;
      uniform float uHasMap;
      varying vec3 vPos;
      varying vec3 vN;
      varying vec3 vV;
      varying vec2 vUv;
      ${NOISE_GLSL}
      void main() {
        vec3 p = normalize(vPos);
        float lat = asin(clamp(p.y, -1.0, 1.0));
        // 差速自转：赤道比两极快约 19%（真实太阳约 25%）
        vec3 q = rotY(p, uTime * 0.05 * (1.0 - 0.19 * pow(sin(lat), 2.0)));
        // 对流米粒组织：脊状噪声形成胞状对流（亮胞中心 + 暗边界）
        float g1 = fbm(q * 14.0 + vec3(0.0, -uTime * 0.12, 0.0));
        float g2 = fbm(q * 28.0 + vec3(3.3, -uTime * 0.2, 7.1));
        float cell = g1 * 0.72 + g2 * 0.28;
        float gran = 1.0 - abs(cell * 2.0 - 1.0);          // 脊状 → 胞状亮斑
        gran = pow(gran, 1.6);
        // 超米粒组织中尺度流场
        float meso = fbm(q * 4.0 + vec3(uTime * 0.025, 0.0, 0.0));
        // 光球亮度：米粒亮胞 + 中尺度调制
        float I = 0.62 + gran * 0.75 + (meso - 0.5) * 0.5;
        // 黑子：稀少而集中（高阈值），本影+半影结构
        float spots = fbm(q * 1.9 + vec3(7.7, 3.1, 9.4) + uTime * 0.004);
        float umbra = smoothstep(0.315, 0.27, spots);       // 本影（最暗）
        float penumbra = smoothstep(0.38, 0.315, spots);    // 半影（过渡）
        I *= 1.0 - penumbra * 0.55 - umbra * 0.4;
        // 色温映射：黑子暗红 → 橙 → 黄 → 白热（真实 G 型星光球 ~5772K 偏黄白）
        float t = clamp(I, 0.0, 1.5);
        vec3 c = mix(vec3(0.45, 0.08, 0.0), vec3(1.0, 0.42, 0.04), smoothstep(0.0, 0.5, t));
        c = mix(c, vec3(1.0, 0.72, 0.22), smoothstep(0.5, 0.85, t));
        c = mix(c, vec3(1.0, 0.94, 0.72), smoothstep(0.85, 1.15, t));
        c = mix(c, vec3(1.0, 1.0, 0.95), smoothstep(1.15, 1.45, t));
        c = mix(c, vec3(0.22, 0.04, 0.0), umbra * 0.9);
        // 真实贴图细节叠加（保留动态米粒调制）
        if (uHasMap > 0.5) {
          float u = fract(vUv.x + uTime * 0.05 / 6.2831853);
          vec3 tex = texture2D(uMap, vec2(u, vUv.y)).rgb;
          c = mix(c, tex * (0.85 + gran * 0.5), 0.55);
        }
        // 临边昏暗：I(μ)/I(1) ≈ 0.4 + 0.6·μ^0.6
        float mu = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
        float limb = 0.35 + 0.65 * pow(mu, 0.55);
        float bright = limb * (0.55 + 0.45 * clamp(I, 0.0, 1.4));
        gl_FragColor = vec4(c * bright * 5.5, 1.0);
      }
    `
  });
}

/**
 * 气态行星：真实 NASA 贴图 + 差速流动（离线回退程序化）
 * 真实地图提供细节，着色器叠加：纬向急流差速流动、带边界暖色湍流、风暴涡旋、光照
 * mapBump: 可选的地形凹凸图（如金星），用于在云层上投射暗色纹理阴影
 */
export function createGasGiantMaterial(opts) {
  const {
    map = null,
    mapBump = null,
    colA = '#f0e6d4', colB = '#9a5c30', colC = '#c8823e', colD = '#8fa0b5',
    rim = '#e8cfa8', flow = 0.05, bands = 9, spot = null, smallSpots = []
  } = opts || {};

  const toDir = (lat, lon) => {
    const la = (lat * Math.PI) / 180;
    const lo = (lon * Math.PI) / 180;
    return new THREE.Vector3(
      Math.cos(la) * Math.cos(lo),
      Math.sin(la),
      Math.cos(la) * Math.sin(lo)
    );
  };

  const list = [];
  if (spot) list.push(spot);
  for (const s of smallSpots || []) list.push(s);
  while (list.length < 4) list.push({ lat: 0, lon: 0, w: 0, col: '#000000' });

  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uFlow: { value: flow },
      uBands: { value: bands },
      uMap: { value: map },
      uHasMap: { value: map ? 1 : 0 },
      uBump: { value: mapBump },
      uHasBump: { value: mapBump ? 1 : 0 },
      uTurb: { value: getTurbulence() ? 1 : 0 },
      uColA: { value: new THREE.Color(colA) },
      uColB: { value: new THREE.Color(colB) },
      uColC: { value: new THREE.Color(colC) },
      uColD: { value: new THREE.Color(colD) },
      uRim: { value: new THREE.Color(rim) },
      uSpots: {
        value: list.map((s) => {
          const d = toDir(s.lat, s.lon);
          return new THREE.Vector4(d.x, d.y, d.z, s.w);
        })
      },
      uSpotCols: { value: list.map((s) => new THREE.Color(s.col)) }
    },
    vertexShader: SURFACE_VERT,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uFlow;
      uniform float uBands;
      uniform sampler2D uMap;
      uniform float uHasMap;
      uniform sampler2D uBump;
      uniform float uHasBump;
      uniform float uTurb;
      uniform vec3 uColA;
      uniform vec3 uColB;
      uniform vec3 uColC;
      uniform vec3 uColD;
      uniform vec3 uRim;
      uniform vec4 uSpots[4];
      uniform vec3 uSpotCols[4];
      varying vec3 vPos;
      varying vec3 vW;
      varying vec3 vWN;
      varying vec2 vUv;
      ${NOISE_GLSL}
      void main() {
        vec3 p = normalize(vPos);
        vec3 N = normalize(vWN);
        vec3 V = normalize(cameraPosition - vW);
        vec3 L = normalize(-vW); // 太阳位于原点
        float lat = asin(clamp(p.y, -1.0, 1.0));
        // 纬向急流：交替西风/东风带，不同纬度流速不同；uTurb=0 时冻结流动
        // v(lat) = cos(π·B·lat)：带中心风速最大，带边界为零（真实急流剖面）
        float jetPhase = lat * uBands * 3.14159;
        float jet = cos(jetPhase);
        float shift = uTurb > 0.5 ? uTime * uFlow * (0.55 + 0.75 * jet * jet) : 0.0;
        // 剪切强度 |dv/dlat|：带边界最大（真实湍流由剪切不稳定性驱动）
        float shear = abs(sin(jetPhase)) * uBands * 3.14159;
        vec3 q = rotY(p, shift);

        // 真实 NASA 贴图：按纬度差速偏移 u 采样（真实细节 + 流动）
        vec3 texCol = vec3(0.0);
        if (uHasMap > 0.5) {
          float u = fract(vUv.x + shift / 6.2831853);
          texCol = texture2D(uMap, vec2(u, vUv.y)).rgb;
        }
        // 地形凹凸图（如金星）：作为云层下的暗色纹理阴影，随云层差速漂移
        float bumpShade = 1.0;
        if (uHasBump > 0.5) {
          float u2 = fract(vUv.x + shift * 0.6 / 6.2831853);
          bumpShade = 0.72 + 0.5 * texture2D(uBump, vec2(u2, vUv.y)).r;
        }

        // 多尺度域扭曲：剪切驱动（级串时间尺度——大涡慢、小涡快）
        // 大尺度：缓慢演化（行星尺度涡旋寿命长）
        // 小尺度：快速翻转（局地湍流），且强度 ∝ 剪切（带边界最乱）
        float w1 = 0.5;
        float w2 = 0.5;
        float fil = 0.5;
        float fil2 = 0.5;
        if (uTurb > 0.5) {
          float shearN = clamp(shear * 0.22, 0.0, 1.6);
          w1 = fbm(q * 1.7 + vec3(0.0, uTime * 0.004, 0.0));
          w2 = fbm(q * 4.2 + vec3(7.3, uTime * 0.012 * (0.5 + shearN), 2.1) + w1 * (0.6 + shearN * 0.5));
        }

        // 扭曲纬度 → 波状混沌的带边界
        float latW = lat + (w1 - 0.5) * 0.32 + (w2 - 0.5) * 0.10;
        float bandV = sin(latW * uBands * 3.14159);

        // 沿经度拉伸的湍流丝：小尺度级串（快翻转）+ 剪切区增强
        if (uTurb > 0.5) {
          float shearN = clamp(shear * 0.22, 0.0, 1.6);
          fil  = fbm(vec3(q.x * 2.0, q.y * 10.0, q.z * 2.0) + vec3(w1 * 2.2) + vec3(uTime * 0.014 * (0.6 + shearN * 0.8)));
          fil2 = fbm(vec3(q.x * 1.3, q.y * 20.0, q.z * 1.3) + vec3(w2 * 1.8) + vec3(4.4, uTime * 0.02 * (0.5 + shearN * 0.6), 0.0));
        }        // 占位：保持行数稳定
        // 区（亮）/ 带（暗）基底
        float zoneMask = smoothstep(-0.35, 0.35, bandV);
        vec3 col = mix(uColB, uColA, zoneMask);

        // 带边界剪切区的暖色湍流混合（真实木星的混沌涡流区：强度 ∝ 剪切）
        float shearBand = pow(1.0 - abs(bandV), 1.5);
        vec3 warm = mix(uColC, uColA * 0.92, fil2);
        col = mix(col, warm, shearBand * (0.35 + 0.65 * fil));

        // 细丝明暗
        col *= 0.86 + fil * 0.28;

        // 石板蓝灰色调（真实木星带边缘的蓝灰特征）
        float blueM = smoothstep(0.62, 0.9, fil2) * zoneMask;
        col = mix(col, uColD, blueM * 0.4);

        // 真实贴图混合：细节来自 NASA，动态来自着色器（高权重保持真实感）
        if (uHasMap > 0.5) {
          col = mix(col, texCol * (0.94 + fil * 0.12), 0.94);
        }
        // 地形阴影调制（金星云层下的地形纹理）
        col *= bumpShade;

        // 风暴：主涡旋（螺旋臂）+ 小白斑
        for (int i = 0; i < 4; i++) {
          vec4 sp = uSpots[i];
          if (sp.w > 0.001) {
            vec3 sd = normalize(sp.xyz);
            float d = acos(clamp(dot(p, sd), -1.0, 1.0));
            if (d < sp.w) {
              float fall = smoothstep(sp.w, sp.w * 0.12, d);
              vec3 sw = rotAxis(p, sd, uTime * uTurb * 0.5 * fall + 0.1);
              float sn = fbm(sw * 12.0 + vec3(uTime * 0.05));
              vec3 sc = uSpotCols[i] * (0.72 + 0.5 * sn);
              if (i == 0) {
                // 主风暴：螺旋臂结构
                float ang = atan(dot(cross(sd, p), vec3(0.0, 1.0, 0.0)), dot(p, sd));
                sc *= 0.85 + 0.25 * sin(ang * 3.0 + uTime * uTurb * 0.4);
              }
              col = mix(col, sc, fall * 0.92);
            }
          }
        }

        // 光照：朗伯漫反射 + 气态行星临边变暗 + 大气边缘散射
        float diff = max(dot(N, L), 0.0);
        float mu = clamp(dot(N, V), 0.0, 1.0);
        float light = (0.05 + 1.35 * diff) * (0.55 + 0.45 * pow(mu, 0.4));
        float rimF = pow(1.0 - mu, 3.5);
        gl_FragColor = vec4(col * light + uRim * rimF * 0.5, 1.0);
      }
    `
  });
}

/** 地球云层：真实 NASA 云图 + 云形演化，随太阳照射明暗 */
export function createCloudMaterial(map = null) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uMap: { value: map }, uHasMap: { value: map ? 1 : 0 } },
    vertexShader: SURFACE_VERT,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform sampler2D uMap;
      uniform float uHasMap;
      varying vec3 vPos;
      varying vec3 vW;
      varying vec3 vWN;
      varying vec2 vUv;
      ${NOISE_GLSL}
      void main() {
        vec3 p = normalize(vPos);
        vec3 N = normalize(vWN);
        vec3 L = normalize(-vW);
        float a;
        if (uHasMap > 0.5) {
          // 真实云图：亮度作 alpha，缓慢漂移
          float u = fract(vUv.x + uTime * 0.004);
          a = texture2D(uMap, vec2(u, vUv.y)).r;
          a = smoothstep(0.35, 0.85, a);
        } else {
          // 云形演化：大尺度缓慢变形 + 小尺度快速飘移
          float n = fbm(p * 3.1 + vec3(uTime * 0.012, 0.0, uTime * 0.009));
          n += 0.45 * fbm(p * 6.5 + vec3(-uTime * 0.02, 3.7, 0.0));
          float lat = asin(clamp(p.y, -1.0, 1.0));
          float bandW = 0.85 + 0.25 * sin(lat * 9.0 + 1.0);
          a = smoothstep(0.62, 0.86, n * bandW);
        }
        float diff = max(dot(N, L), 0.0);
        float light = 0.1 + 1.2 * diff;
        gl_FragColor = vec4(vec3(1.0, 1.0, 1.02) * light, a * 0.92);
      }
    `,
    transparent: true,
    depthWrite: false
  });
}
