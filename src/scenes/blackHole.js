/**
 * 黑洞场景：全屏测地线光线步进渲染（见 core/postfx.js 的 BlackHolePass）
 * - 事件视界阴影 / 引力透镜拱环 / 光子环 / 多普勒集束吸积盘全部由着色器实时积分
 * - 本场景仅保留一个不可见的拾取代理球
 * 单位：史瓦西半径 rs = 1（阴影角半径 ≈ 2.6 rs）
 */
import * as THREE from 'three';
import { tagPickable } from '../core/util.js';

export function createBlackHole() {
  const group = new THREE.Group();

  // 拾取代理（透明不可见，但可被射线命中）
  const proxy = new THREE.Mesh(
    new THREE.SphereGeometry(2.6, 24, 16),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
  );
  tagPickable(proxy, {
    name: '黑洞',
    desc: '引力在此取得最终胜利。画面由测地线光线步进实时渲染：吸积盘远端的光被引力弯折到阴影上方与下方形成拱环，近端盘穿过阴影前方；盘物质以接近光速旋转，朝向观察者的一侧因多普勒集束明显更亮偏蓝，光子环在阴影边缘自然涌现。',
    focusRadius: 2.6
  });
  group.add(proxy);

  return {
    group,
    pickables: [proxy],
    info: {
      title: '黑洞 Black Hole',
      desc: '基于史瓦西度规的光线回溯积分实时渲染：吸积盘的远端成像被引力弯折到阴影上方与下方（引力透镜拱环），近端盘从阴影前方穿过；阴影半径 ≈ 2.6 史瓦西半径，光子环由临界光线多次环绕穿盘自然涌现。多普勒集束使朝向我们运动的一侧显著更亮更蓝。'
    },
    update() {},
    dispose() {}
  };
}
