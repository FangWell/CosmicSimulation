import { createApp } from './core/app.js';
import { createHUD } from './ui/hud.js';
import { preloadRealMaps } from './textures/realMaps.js';

const loading = document.getElementById('loading');
loading.textContent = '正在加载 NASA 行星贴图 …';

// 预加载真实贴图（9s 超时；离线时自动回退程序化纹理）
preloadRealMaps(9000).then(() => {
  const app = createApp(document.getElementById('app'));
  createHUD(app);
  app.start();

  // 调试句柄（控制台可用：__cosmic.focusByName('地球 ♁') 等）
  window.__cosmic = app;
});
