/**
 * 背景星空：均匀球壳星场 + 倾斜银河带 + 少量亮星
 */
import * as THREE from 'three';
import { mulberry32, softDotTexture } from '../textures/procedural.js';

function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function createStarfield() {
  const group = new THREE.Group();
  const rand = mulberry32(1234);
  const tex = softDotTexture();
  const palette = [
    [255, 255, 255],
    [214, 230, 255],
    [255, 236, 200],
    [255, 214, 214],
    [200, 255, 235]
  ];

  function gauss() {
    let u = 0;
    let v = 0;
    while (!u) u = rand();
    while (!v) v = rand();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  function makeCloud(count, posFn, size, opacity) {
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const p = posFn();
      positions[i * 3] = p[0];
      positions[i * 3 + 1] = p[1];
      positions[i * 3 + 2] = p[2];
      const c = palette[(rand() * palette.length) | 0];
      const b = 0.45 + rand() * 0.4;
      colors[i * 3] = (c[0] / 255) * b;
      colors[i * 3 + 1] = (c[1] / 255) * b;
      colors[i * 3 + 2] = (c[2] / 255) * b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
      size,
      map: tex,
      sizeAttenuation: false,
      transparent: true,
      opacity,
      vertexColors: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    const pts = new THREE.Points(geo, mat);
    group.add(pts);
    return pts;
  }

  function spherePos(rMin, rMax) {
    const u = rand() * 2 - 1;
    const ph = rand() * Math.PI * 2;
    const r = lerp(rMin, rMax, rand());
    const s = Math.sqrt(1 - u * u);
    return [Math.cos(ph) * s * r, u * r, Math.sin(ph) * s * r];
  }

  function bandPos() {
    const r = 160000 + rand() * 70000;
    const a = rand() * Math.PI * 2;
    const lat = gauss() * 0.1;
    return [Math.cos(a) * Math.cos(lat) * r, Math.sin(lat) * r, Math.sin(a) * Math.cos(lat) * r];
  }

  const uniform = makeCloud(3200, () => spherePos(130000, 220000), 1.5, 0.9);
  const band = makeCloud(2600, bandPos, 1.8, 0.75);
  band.rotation.set(0.45, 0, 0.3);
  makeCloud(160, () => spherePos(120000, 200000), 2.4, 0.85);

  return {
    group,
    update(rawDt) {
      uniform.rotation.y += rawDt * 0.0025;
    }
  };
}
