/**
 * 双星系统场景：两颗恒星绕共同质心沿椭圆轨道旋转
 * 开普勒方程求解：平近点角 → 偏近点角 → 真近点角（近星点明显加速，开普勒第二定律）
 */
import * as THREE from 'three';
import { sunTexture, rockyTexture, glowTexture } from '../textures/procedural.js';
import { orbitLine, tagPickable } from '../core/util.js';
import { solveKepler } from '../core/kepler.js';
import { getQuality } from '../core/quality.js';

function makeGlow(rgb, scale, opacity) {
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture(rgb), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity
  }));
  sp.scale.set(scale, scale, 1);
  return sp;
}

export function createBinaryStars() {
  const group = new THREE.Group();
  const pickables = [];
  const q = getQuality();

  group.add(new THREE.AmbientLight(0x334466, 0.5));

  // ── 双星轨道参数 ──
  const mA = 1.6;      // 主星质量（黄白色 F 型星）
  const mB = 0.9;      // 伴星质量（红矮星）
  const M = mA + mB;
  const a = 17;        // 相对轨道半长轴
  const e = 0.42;      // 偏心率
  const baryA = (a * mB) / M; // 主星到质心的半长轴
  const baryB = (a * mA) / M; // 伴星到质心的半长轴
  const n = (2 * Math.PI) / 15; // 平均运动（周期约 15 秒）
  const M0 = 2.2;      // 初始平近点角

  const starA = new THREE.Mesh(
    new THREE.SphereGeometry(2.6, q.segSun, Math.round(q.segSun * 0.65)),
    new THREE.MeshBasicMaterial({ map: sunTexture(31, q.texSize), color: 0xfff3c8 })
  );
  const starB = new THREE.Mesh(
    new THREE.SphereGeometry(1.5, Math.round(q.segSun * 0.7), Math.round(q.segSun * 0.45)),
    new THREE.MeshBasicMaterial({ map: sunTexture(37, q.texSize), color: 0xffa060 })
  );
  tagPickable(starA, { name: '主星 · 黄白恒星', desc: 'F 型主序星，质量约为伴星的 1.8 倍，绕质心画出一个较小的椭圆。', focusRadius: 2.6 });
  tagPickable(starB, { name: '伴星 · 红矮星', desc: '体积虽小却很活跃，沿大椭圆轨道绕行；经过近星点时速度明显加快——开普勒第二定律的直观体现。', focusRadius: 1.5 });
  pickables.push(starA, starB);
  group.add(starA, starB);

  const glowA = makeGlow('255,235,170', 16, 0.85);
  const haloA = makeGlow('255,240,200', 34, 0.25);
  const glowB = makeGlow('255,140,70', 9, 0.9);
  const haloB = makeGlow('255,160,90', 20, 0.3);
  starA.add(glowA, haloA);
  starB.add(glowB, haloB);

  const lightA = new THREE.PointLight(0xffe8b8, 2200, 0, 2);
  const lightB = new THREE.PointLight(0xff9a5c, 700, 0, 2);
  group.add(lightA, lightB);

  // ── 轨道椭圆线（绕质心） ──
  function ellipseLine(scale) {
    const pts = [];
    for (let i = 0; i < 180; i++) {
      const th = (i / 180) * Math.PI * 2;
      const r = (a * (1 - e * e)) / (1 + e * Math.cos(th));
      pts.push(new THREE.Vector3(Math.cos(th) * r * scale, 0, Math.sin(th) * r * scale));
    }
    return new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color: 0x5a6ca8, transparent: true, opacity: 0.5 })
    );
  }
  // 两颗恒星始终位于质心两侧，因此它们的近星点方向必然相差 180°。
  // 主星轨道的近星点在 +x 轴（ellipseLine 默认），伴星轨道须旋转 π，伴星才会落在自己的轨道线上。
  const orbitA = ellipseLine(baryA / a);
  const orbitB = ellipseLine(baryB / a);
  orbitB.rotation.y = Math.PI;
  group.add(orbitA, orbitB);

  // ── 环双星行星 ──
  const planet = new THREE.Mesh(
    new THREE.SphereGeometry(0.9, q.segPlanet, Math.round(q.segPlanet * 0.7)),
    new THREE.MeshStandardMaterial({
      map: rockyTexture({ base: '#3f8f86', shades: ['#2c6e68', '#57b3a8', '#24504c'], craters: 40, seed: 41, size: q.texSize }),
      roughness: 1
    })
  );
  planet.position.x = 46;
  const planetPivot = new THREE.Group();
  planetPivot.add(planet);
  tagPickable(planet, { name: '环双星行星', desc: '一颗同时绕两颗恒星公转的行星（环双星行星），天空中永远悬挂着两个"太阳"。', focusRadius: 0.9 });
  pickables.push(planet);
  group.add(planetPivot, orbitLine(46, 0x3f8f86, 0.5));

  return {
    group,
    pickables,
    info: {
      title: '双星系统 Binary Stars',
      desc: '约半数类太阳恒星其实处于双星或多星系统中。两颗恒星绕共同质心旋转：主星轨道小而稳重，红矮星则沿大椭圆高速掠过近星点（角动量守恒）。外围还有一颗同时沐浴两个"太阳"的环双星行星。'
    },
    update(t) {
      // 开普勒方程：M → E → ν，近日点处可见明显加速
      const E = solveKepler(M0 + n * t, e);
      const nu = 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2));
      const r = a * (1 - e * Math.cos(E));
      const dA = r * (baryA / a);
      const dB = r * (baryB / a);
      starA.position.set(Math.cos(nu) * dA, 0, Math.sin(nu) * dA);
      starB.position.set(-Math.cos(nu) * dB, 0, -Math.sin(nu) * dB);
      lightA.position.copy(starA.position);
      lightB.position.copy(starB.position);
      starA.rotation.y = t * 0.05;
      starB.rotation.y = t * 0.08;
      // 恒星大气闪烁
      const fA = 1 + Math.sin(t * 6.3) * 0.03;
      const fB = 1 + Math.sin(t * 8.7 + 2) * 0.05;
      glowA.scale.set(16 * fA, 16 * fA, 1);
      glowB.scale.set(9 * fB, 9 * fB, 1);
      planetPivot.rotation.y = t * 0.09;
    }
  };
}
