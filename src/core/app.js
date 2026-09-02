/**
 * 应用主框架：渲染器 / 相机 / 控制器 / 场景注册与切换 / 拾取聚焦 / 时间流速 / 主循环
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createStarfield } from './starfield.js';
import { createPostFX } from './postfx.js';
import { createSolarSystem } from '../scenes/solarSystem.js';
import { createBinaryStars } from '../scenes/binaryStars.js';
import { createNebula } from '../scenes/nebula.js';
import { createBlackHole } from '../scenes/blackHole.js';
import { disposeObject, easeInOutCubic } from './util.js';
import { getQuality, getQualityKey, setQualityKey, getTurbulence, setTurbulence as setTurbGlobal } from './quality.js';

const SCENES = {
  solar: { create: createSolarSystem, overview: { pos: [0, 1100, 2400], target: [0, 0, 0] } },
  binary: { create: createBinaryStars, overview: { pos: [0, 24, 50], target: [0, 0, 0] } },
  nebula: { create: createNebula, overview: { pos: [12, 12, 66], target: [0, 0, 0] } },
  blackhole: { create: createBlackHole, overview: { pos: [9, 6, 22], target: [0, 0, 0] } }
};

export function createApp(container) {
  // ── 渲染器 ──
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, getQuality().pixelRatio));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  container.appendChild(renderer.domElement);

  // ── 场景 / 相机 ──
  const scene = new THREE.Scene();
  // 宇宙背景并非纯黑：真实星空带极暗的深蓝底（微弱的星际光与CBR余辉）。
  // 用一个很暗但不漆黑的颜色，让小行星带等暗小天体在背景上"浮"出来。
  scene.background = new THREE.Color(0x0a0d18);
  const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.05, 3000000);
  camera.position.set(0, 1100, 2400);

  // ── 轨道控制器 ──
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 0.5;
  controls.maxDistance = 900000;
  controls.zoomSpeed = 1.6; // 真实尺度下跨度大，加快缩放

  // ── 星空背景（常驻）与后期特效 ──
  const starfield = createStarfield();
  scene.add(starfield.group);
  const postfx = createPostFX(renderer, scene, camera);

  // ── 状态 ──
  const clock = new THREE.Clock();
  let currentKey = null;
  let current = null;
  let speed = 1;
  let paused = false;
  let elapsed = 0;
  let tween = null;
  // 聚焦跟踪状态：镜头跟随天体平移，OrbitControls 继续接管旋转/缩放
  let tracked = null;
  const _trackWp = new THREE.Vector3();
  const _trackDelta = new THREE.Vector3();
  let trackInit = false; // 首帧对齐标记（避免跳变）
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let downX = 0;
  let downY = 0;
  const callbacks = { onSceneChanged: null, onPicked: null, onReady: null };
  let readyNotified = false;

  function flyTo(pos, target, dur = 1.5) {
    tween = {
      p0: camera.position.clone(),
      t0: controls.target.clone(),
      p1: new THREE.Vector3(pos[0], pos[1], pos[2]),
      t1: new THREE.Vector3(target[0], target[1], target[2]),
      t: 0,
      dur
    };
  }

  function switchScene(key) {
    tracked = null; // 切换场景时取消跟踪
    if (current) {
      scene.remove(current.group);
      disposeObject(current.group);
      current = null;
    }
    current = SCENES[key].create();
    scene.add(current.group);
    currentKey = key;
    const ov = SCENES[key].overview;
    flyTo(ov.pos, ov.target, 1.6);
    callbacks.onSceneChanged?.(key, current.info);
  }

  function focusOn(obj) {
    tracked = obj;
    trackInit = false; // 下一帧先平滑飞到目标
    tween = null;
    const fr = obj.userData.focusRadius || 1;
    // 缩放下限基于「真实天体半径」而非「取景半径」：
    // 取景半径（focusRadius）含环/包络，若以此为下限，土星（含环 2.3R）将无法放大到环近处。
    // 需把下限降到贴近行星表面（bodyRadius），外行星环/大包络天体才可放大观察冰晶颗粒。
    const bodyR = obj.userData.bodyRadius || fr;
    controls.minDistance = Math.max(0.35, bodyR * 1.12);
    callbacks.onPicked?.(obj.userData);
  }

  function overview() {
    tracked = null; // 取消跟踪，回到全景
    controls.minDistance = 0.5;
    if (!current) return;
    const ov = SCENES[currentKey].overview;
    flyTo(ov.pos, ov.target, 1.2);
  }

  // ── 点击拾取（区分拖拽与点击） ──
  renderer.domElement.addEventListener('pointerdown', (e) => {
    downX = e.clientX;
    downY = e.clientY;
  });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
    pointer.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(current?.pickables || [], false);
    if (hits.length) focusOn(hits[0].object);
  });

  window.addEventListener('resize', onResize);
  function onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    postfx.setSize(w, h);
  }

  // ── 画质切换：重建当前场景（纹理按尺寸缓存，旧档可即时复用） ──
  function applyQuality(key) {
    setQualityKey(key);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, getQuality().pixelRatio));
    postfx.setPixelRatio(renderer.getPixelRatio()); // 同步后期链像素比
    postfx.bh.uniforms.uSteps.value = getQuality().bhSteps; // 黑洞步进步数
    onResize();
    switchScene(currentKey || 'solar');
  }

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') overview();
  });

  // ── 主循环 ──
  function animate() {
    requestAnimationFrame(animate);
    const rawDt = Math.min(clock.getDelta(), 0.05);
    const simDt = paused ? 0 : rawDt * speed;
    elapsed += simDt;

    if (tween) {
      tween.t += rawDt / tween.dur;
      const k = easeInOutCubic(Math.min(tween.t, 1));
      camera.position.lerpVectors(tween.p0, tween.p1, k);
      controls.target.lerpVectors(tween.t0, tween.t1, k);
      if (tween.t >= 1) tween = null;
    }

    // 聚焦跟踪：只平移相机与目标点（保持用户相对视角/距离），
    // OrbitControls 继续接管旋转/缩放 —— 跟随与自由环绕叠加
    if (tracked && tracked.parent) {
      tracked.getWorldPosition(_trackWp);
      if (!trackInit) {
        // 首帧：平滑飞向目标（保持当前视角方向）
        const fr = tracked.userData.focusRadius || 1;
        const dir = _trackDelta.copy(camera.position).sub(controls.target).normalize();
        const goalP = _trackWp.clone().addScaledVector(dir, Math.max(fr * 4.2, 2.2));
        tween = {
          p0: camera.position.clone(),
          t0: controls.target.clone(),
          p1: goalP,
          t1: _trackWp.clone(),
          t: 0,
          dur: 1.1
        };
        trackInit = true;
      } else if (!tween) {
        // 后续帧：目标移动量 → 相机同步平移（不改变相对偏移）
        _trackDelta.copy(_trackWp).sub(controls.target);
        if (_trackDelta.lengthSq() > 1e-10) {
          controls.target.add(_trackDelta);
          camera.position.add(_trackDelta);
        }
      }
    }

    starfield.update(rawDt);
    current?.update?.(elapsed, simDt, rawDt, camera);
    controls.update();

    // 引力透镜已由黑洞测地线光线步进 pass 取代（物理正确）
    postfx.lens.enabled = false;
    const bhOn = currentKey === 'blackhole';
    postfx.bh.enabled = bhOn;
    if (bhOn) postfx.bh.uniforms.uTime.value = elapsed;

    postfx.composer.render();

    if (!readyNotified) {
      readyNotified = true;
      callbacks.onReady?.();
    }
  }

  return {
    switchScene,
    overview,
    focusOn,
    // 画质切换（低/中/高，重建当前场景）
    setQuality: applyQuality,
    get qualityKey() {
      return getQualityKey();
    },
    // 行星湍流开关（关闭后气态行星为静态真实贴图）
    setTurbulence(v) {
      setTurbGlobal(v);
      for (const m of current?.dynamics || []) {
        if (m.uniforms && m.uniforms.uTurb) m.uniforms.uTurb.value = v ? 1 : 0;
      }
    },
    get turbulence() {
      return getTurbulence();
    },
    // 按天体名称聚焦（调试/自动化测试用）
    focusByName(name) {
      const obj = (current?.pickables || []).find((o) => o.userData.name === name);
      if (obj) focusOn(obj);
      return !!obj;
    },
    get camera() {
      return camera;
    },
    get current() {
      return current;
    },
    get postfx() {
      return postfx;
    },
    callbacks,
    get speed() { return speed; },
    set speed(v) { speed = v; },
    get paused() { return paused; },
    set paused(v) { paused = v; },
    start() {
      animate();
    }
  };
}
