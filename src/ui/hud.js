/**
 * HUD：场景切换按钮 / 时间控制 / 信息面板 / 加载遮罩
 */
export function createHUD(app) {
  const $ = (id) => document.getElementById(id);
  const buttons = [...document.querySelectorAll('.scene-btn')];
  const infoTitle = $('infoTitle');
  const infoDesc = $('infoDesc');
  const pauseBtn = $('pauseBtn');
  const slider = $('speedSlider');
  const speedLabel = $('speedLabel');
  const loading = $('loading');
  const qualitySelect = $('qualitySelect');

  buttons.forEach((b) => {
    b.addEventListener('click', () => app.switchScene(b.dataset.scene));
  });

  app.callbacks.onSceneChanged = (key, info) => {
    buttons.forEach((b) => b.classList.toggle('active', b.dataset.scene === key));
    infoTitle.textContent = info.title;
    infoDesc.textContent = info.desc;
    loading.classList.add('hidden'); // 画质重建完成后关闭遮罩
  };

  app.callbacks.onPicked = (u) => {
    infoTitle.textContent = u.name;
    infoDesc.textContent = u.desc;
  };

  app.callbacks.onReady = () => loading.classList.add('hidden');

  pauseBtn.addEventListener('click', () => {
    app.paused = !app.paused;
    pauseBtn.textContent = app.paused ? '▶ 继续' : '⏸ 暂停';
  });

  slider.addEventListener('input', () => {
    const v = parseFloat(slider.value);
    app.speed = v;
    speedLabel.textContent = '×' + v.toFixed(1);
  });

  if (qualitySelect) {
    qualitySelect.value = app.qualityKey;
    qualitySelect.addEventListener('change', () => {
      loading.textContent = '正在生成纹理与天体 …';
      loading.classList.remove('hidden');
      // 让遮罩先绘制，再阻塞主线程生成纹理
      setTimeout(() => app.setQuality(qualitySelect.value), 80);
    });
  }

  const turbToggle = $('turbToggle');
  if (turbToggle) {
    turbToggle.checked = app.turbulence;
    turbToggle.addEventListener('change', () => app.setTurbulence(turbToggle.checked));
  }

  // 默认进入太阳系
  app.switchScene('solar');
}
