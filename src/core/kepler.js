/**
 * 开普勒轨道求解
 * M = E - e·sinE（牛顿迭代）→ 真近点角 ν → 焦点系位置
 */
import * as THREE from 'three';

const TWO_PI = Math.PI * 2;

/** 牛顿迭代解开普勒方程，返回偏近点角 E */
export function solveKepler(M, e) {
  M = M % TWO_PI;
  if (M < 0) M += TWO_PI;
  if (M > Math.PI) M -= TWO_PI;
  let E = M + e * Math.sin(M);
  for (let i = 0; i < 5; i++) {
    const f = E - e * Math.sin(E) - M;
    E -= f / (1 - e * Math.cos(E));
  }
  return E;
}

/**
 * 由平近点角 M 求轨道位置（焦点/中心天体在原点）
 * a: 半长轴  e: 偏心率  varpi: 近日点经度
 * inc: 轨道倾角  Omega: 升交点经度（默认 0 → 轨道位于参考平面）
 */
export function keplerState(a, e, varpi, M, out, inc = 0, Omega = 0) {
  const E = solveKepler(M, e);
  const nu = 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2));
  const r = a * (1 - e * Math.cos(E));
  orbitalToScene(r, nu, varpi, inc, Omega, out);
  return { r, nu };
}

/** 轨道平面坐标 → 场景坐标（含倾角 i 与升交点 Ω 的三维旋转） */
function orbitalToScene(r, nu, varpi, inc, Omega, out) {
  const u = varpi - Omega + nu; // 幅角 = 近日点幅角 + 真近点角
  const cO = Math.cos(Omega);
  const sO = Math.sin(Omega);
  const cu = Math.cos(u);
  const su = Math.sin(u);
  const ci = Math.cos(inc);
  const si = Math.sin(inc);
  out.set(
    r * (cO * cu - sO * su * ci),
    r * (su * si),
    r * (sO * cu + cO * su * ci)
  );
}

/** 生成椭圆轨道线顶点（焦点在原点，支持三维轨道根数） */
export function ellipsePoints(a, e, varpi, segments = 256, inc = 0, Omega = 0) {
  const pts = [];
  const p = a * (1 - e * e);
  for (let i = 0; i < segments; i++) {
    const nu = (i / segments) * TWO_PI;
    const r = p / (1 + e * Math.cos(nu));
    const v = new THREE.Vector3();
    orbitalToScene(r, nu, varpi, inc, Omega, v);
    pts.push(v);
  }
  return pts;
}
