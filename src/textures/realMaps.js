/**
 * NASA 真实行星贴图加载器
 * 优先加载本地 public/textures/（构建时随站点分发，无网络依赖），
 * 本地缺失时回退远程 raw.githubusercontent.com（CORS 开放），
 * 全部失败时返回空缓存，场景自动回退到程序化纹理。
 */
import * as THREE from 'three';

const LOCAL = './textures/';
const REMOTE = 'https://raw.githubusercontent.com/jeromeetienne/threex.planets/master/images/';

// key → 文件；color: 需要 sRGB 的颜色贴图，linear: 数据贴图（凹凸/云alpha）
// 文件名已对照 threex.planets 仓库实际内容（earthlights 不存在，已移除）
const FILES = {
  mercury: { file: 'mercurymap.jpg', type: 'color' },
  mercuryBump: { file: 'mercurybump.jpg', type: 'linear' },
  venus: { file: 'venusmap.jpg', type: 'color' },
  venusBump: { file: 'venusbump.jpg', type: 'linear' },
  earth: { file: 'earthmap1k.jpg', type: 'color' },
  earthBump: { file: 'earthbump1k.jpg', type: 'linear' },
  earthClouds: { file: 'earthcloudmap.jpg', type: 'linear' },
  earthCloudsTrans: { file: 'earthcloudmaptrans.jpg', type: 'linear' },
  moon: { file: 'moonmap1k.jpg', type: 'color' },
  moonBump: { file: 'moonbump1k.jpg', type: 'linear' },
  mars: { file: 'marsmap1k.jpg', type: 'color' },
  marsBump: { file: 'marsbump1k.jpg', type: 'linear' },
  jupiter: { file: 'jupitermap.jpg', type: 'color' },
  saturn: { file: 'saturnmap.jpg', type: 'color' },
  uranus: { file: 'uranusmap.jpg', type: 'color' },
  neptune: { file: 'neptunemap.jpg', type: 'color' }
};

const cache = new Map();
let loadPromise = null;

/**
 * 预加载全部真实贴图（带超时；部分失败不影响其余）
 * @returns {Promise<Map>} key → THREE.Texture
 */
export function preloadRealMaps(timeoutMs = 9000) {
  if (loadPromise) return loadPromise;
  loadPromise = new Promise((resolve) => {
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin('anonymous');
    const keys = Object.keys(FILES);
    let pending = keys.length;
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve(cache);
    };
    // 安全网：超时后无论如何放行（已完成的贴图仍可用）
    const timer = setTimeout(finish, timeoutMs);

    const adopt = (key, def, tex) => {
      if (def.type === 'color') tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 16;
      tex.wrapS = THREE.RepeatWrapping; // 供差速流动的 u 偏移采样
      cache.set(key, tex);
      if (--pending === 0) {
        clearTimeout(timer);
        finish();
      }
    };

    for (const [key, def] of Object.entries(FILES)) {
      // 本地优先；404/失败时回退远程
      loader.load(
        LOCAL + def.file,
        (tex) => adopt(key, def, tex),
        undefined,
        () => {
          loader.load(
            REMOTE + def.file,
            (tex) => adopt(key, def, tex),
            undefined,
            () => {
              if (--pending === 0) {
                clearTimeout(timer);
                finish();
              }
            }
          );
        }
      );
    }
  });
  return loadPromise;
}

/** 获取已加载的真实贴图（未加载/失败返回 undefined） */
export function realTex(key) {
  return cache.get(key);
}
