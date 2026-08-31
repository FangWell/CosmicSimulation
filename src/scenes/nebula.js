/**
 * 星云场景：多团彩色气体云（加法混合粒子）+ 新生恒星 + 照明
 */
import * as THREE from 'three';
import { mulberry32, softDotTexture, glowTexture } from '../textures/procedural.js';
import { tagPickable } from '../core/util.js';

export function createNebula() {
  const group = new THREE.Group();
  const pickables = [];
  const rand = mulberry32(777);
  const dot = softDotTexture();

  function gauss() {
    let u = 0;
    let v = 0;
    while (!u) u = rand();
    while (!v) v = rand();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  const palette = [
    { c: [0.62, 0.2, 0.75], n: 2600, spread: [16, 9, 12] },  // 紫红
    { c: [0.2, 0.55, 0.85], n: 2200, spread: [13, 7, 11] },  // 蓝
    { c: [0.95, 0.38, 0.55], n: 2000, spread: [10, 6, 9] },  // 粉
    { c: [0.95, 0.62, 0.3], n: 1500, spread: [8, 5, 7] },    // 橙
    { c: [0.25, 0.85, 0.78], n: 1300, spread: [7, 4, 6] }    // 青
  ];
  const centers = [
    [-18, 2, -6], [2, 6, 4], [16, -3, 2], [28, 4, -8], [-30, -4, 4]
  ];
  const clouds = [];

  palette.forEach((cfg, ci) => {
    const n = cfg.n;
    const positions = new Float32Array(n * 3);
    const colors = new Float32Array(n * 3);
    const center = centers[ci];
    for (let i = 0; i < n; i++) {
      positions[i * 3] = center[0] + gauss() * cfg.spread[0];
      positions[i * 3 + 1] = center[1] + gauss() * cfg.spread[1];
      positions[i * 3 + 2] = center[2] + gauss() * cfg.spread[2];
      const b = 0.35 + rand() * 0.65;
      const w = rand() * 0.3; // 掺白
      colors[i * 3] = (cfg.c[0] * (1 - w) + w) * b;
      colors[i * 3 + 1] = (cfg.c[1] * (1 - w) + w) * b;
      colors[i * 3 + 2] = (cfg.c[2] * (1 - w) + w) * b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
      size: 2.2 + rand() * 1.2,
      map: dot,
      transparent: true,
      opacity: 0.5,
      vertexColors: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true
    });
    const cloud = new THREE.Points(geo, mat);
    cloud.userData.spin = (rand() - 0.5) * 0.02;
    group.add(cloud);
    clouds.push(cloud);
  });

  // ── 新生恒星 ──
  const starDefs = [
    { p: [-14, 3, -2], c: '200,220,255', s: 6 },
    { p: [4, 8, 2], c: '255,255,255', s: 5 },
    { p: [18, -2, 0], c: '255,230,180', s: 7 },
    { p: [26, 5, -6], c: '180,200,255', s: 4.5 },
    { p: [-28, -3, 2], c: '255,220,200', s: 4 },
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
      for (const c of clouds) c.rotation.y = t * c.userData.spin;
    }
  };
}
