import * as THREE from 'three';

/** 缓入缓出（三次） */
export function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/** 为天体挂载拾取信息 */
export function tagPickable(obj, { name, desc, focusRadius, bodyRadius }) {
  obj.userData = { ...obj.userData, name, desc, focusRadius, bodyRadius };
  return obj;
}

/** 圆形轨道线 */
export function orbitLine(radius, color = 0x445577, opacity = 0.45, segments = 160) {
  const pts = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius));
  }
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity });
  return new THREE.LineLoop(geo, mat);
}

/** 深度释放场景对象的几何体 / 材质 / 纹理 */
export function disposeObject(root) {
  root.traverse((o) => {
    if (o.isInstancedMesh) o.dispose(); // 释放实例矩阵等实例属性
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        for (const k in m) {
          const v = m[k];
          if (v && v.isTexture) v.dispose();
        }
        m.dispose();
      }
    }
  });
}

/**
 * 菲涅尔大气辉光（背面渲染）：只在天体轮廓边缘发亮，模拟大气散射
 */
export function atmosphereGlow(radius, color = 0x6fa8ff, intensity = 1) {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uIntensity: { value: intensity }
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vNormal = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uIntensity;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        float rim = pow(1.0 - abs(dot(normalize(vNormal), normalize(vView))), 3.2);
        gl_FragColor = vec4(uColor * rim * uIntensity, rim);
      }
    `,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  return new THREE.Mesh(new THREE.SphereGeometry(radius, 64, 48), mat);
}
