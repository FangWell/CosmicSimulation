/**
 * 渲染画质预设
 * 切换画质会以新参数重建当前场景（纹理按尺寸缓存，切换回旧画质可即时复用）
 */
export const QUALITY_PRESETS = {
  low: {
    label: '流畅',
    texSize: 512,
    segPlanet: 48,
    segSun: 80,
    beltRocks: 800,
    beltDust: 3000,
    ringParticles: 3000,
    jupiterRingParticles: 500,
    bhSteps: 60,
    pixelRatio: 1
  },
  medium: {
    label: '均衡',
    texSize: 1024,
    segPlanet: 96,
    segSun: 128,
    beltRocks: 1600,
    beltDust: 6000,
    ringParticles: 5200,
    jupiterRingParticles: 900,
    bhSteps: 110,
    pixelRatio: 1.5
  },
  high: {
    label: '极致',
    texSize: 2048,
    segPlanet: 128,
    segSun: 160,
    beltRocks: 2800,
    beltDust: 10000,
    ringParticles: 9000,
    jupiterRingParticles: 1500,
    bhSteps: 170,
    pixelRatio: 2
  }
};

export const QUALITY_ORDER = ['low', 'medium', 'high'];

let currentKey = 'medium';

// 行星表面湍流全局开关（关闭后气态行星为静态真实贴图）
let turbulenceOn = true;

export function getTurbulence() {
  return turbulenceOn;
}

export function setTurbulence(v) {
  turbulenceOn = !!v;
}

export function getQualityKey() {
  return currentKey;
}

export function getQuality() {
  return QUALITY_PRESETS[currentKey];
}

export function setQualityKey(key) {
  if (QUALITY_PRESETS[key]) currentKey = key;
}
