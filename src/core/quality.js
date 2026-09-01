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
    beltRocks: 400,
    beltDust: 1600,
    ringParticles: 1200,
    jupiterRingParticles: 350,
    bhSteps: 60,
    pixelRatio: 1
  },
  medium: {
    label: '均衡',
    texSize: 1024,
    segPlanet: 96,
    segSun: 128,
    beltRocks: 900,
    beltDust: 3600,
    ringParticles: 2600,
    jupiterRingParticles: 700,
    bhSteps: 110,
    pixelRatio: 1.5
  },
  high: {
    label: '极致',
    texSize: 2048,
    segPlanet: 128,
    segSun: 160,
    beltRocks: 1600,
    beltDust: 6400,
    ringParticles: 4500,
    jupiterRingParticles: 1200,
    bhSteps: 170,
    pixelRatio: 2
  }
};

export const QUALITY_ORDER = ['low', 'medium', 'high'];

let currentKey = 'medium';

export function getQualityKey() {
  return currentKey;
}

export function getQuality() {
  return QUALITY_PRESETS[currentKey];
}

export function setQualityKey(key) {
  if (QUALITY_PRESETS[key]) currentKey = key;
}
