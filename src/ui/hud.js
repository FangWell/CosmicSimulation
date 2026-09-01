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

  // ── 左侧可搜索天体栏 ──
  const bodySearch = $('bodySearch');
  const bodyList = $('bodyList');
  // 天体目录：名称 / 颜色点 / 距太阳（AU，显示用）
  const CATALOG = [
    { group: '行星' },
    { name: '水星 ☿', color: '#b8a894', au: 0.39 },
    { name: '金星 ♀', color: '#e8cf9a', au: 0.72 },
    { name: '地球 ♁', color: '#6fa8ff', au: 1.0 },
    { name: '月球 🌙', color: '#c8c6c2', au: 1.0 },
    { name: '火星 ♂', color: '#e07a50', au: 1.52 },
    { name: '木星 ♃', color: '#d8b28a', au: 5.2 },
    { name: '土星 ♄', color: '#e6d3a8', au: 9.5 },
    { name: '天王星 ♅', color: '#a8e4ea', au: 19.2 },
    { name: '海王星 ♆', color: '#6f9fff', au: 30.1 },
    { group: '小天体' },
    { name: '彗星 C/2024 S1', color: '#a8d8ff', au: '—' },
    { name: '彗星 C/2025 K2', color: '#a8d8ff', au: '—' },
    { name: '彗星 P/2023 L3', color: '#a8d8ff', au: '—' },
    { name: '太阳 ☀️', color: '#ffcf6a', au: 0 }
  ];
  let activeName = null;

  function renderList(filter = '') {
    bodyList.innerHTML = '';
    const f = filter.trim().toLowerCase();
    for (const item of CATALOG) {
      if (item.group) {
        const li = document.createElement('li');
        li.className = 'group-label';
        li.textContent = item.group;
        bodyList.appendChild(li);
        continue;
      }
      if (f && !item.name.toLowerCase().includes(f)) continue;
      const li = document.createElement('li');
      if (item.name === activeName) li.classList.add('active');
      const dot = document.createElement('span');
      dot.className = 'dot';
      dot.style.background = item.color;
      dot.style.color = item.color;
      const label = document.createElement('span');
      label.textContent = item.name;
      li.appendChild(dot);
      li.appendChild(label);
      if (item.au !== undefined) {
        const dist = document.createElement('span');
        dist.className = 'dist';
        dist.textContent = typeof item.au === 'number' ? item.au + ' AU' : item.au;
        li.appendChild(dist);
      }
      li.addEventListener('click', () => {
        app.focusByName(item.name);
        activeName = item.name;
        renderList(bodySearch.value);
      });
      bodyList.appendChild(li);
    }
  }

  if (bodySearch && bodyList) {
    renderList();
    bodySearch.addEventListener('input', () => renderList(bodySearch.value));
    // 聚焦变化时同步高亮
    app.callbacks.onPicked = (u) => {
      infoTitle.textContent = u.name;
      infoDesc.textContent = u.desc;
      activeName = u.name;
      renderList(bodySearch.value);
    };
  }

  // 默认进入太阳系
  app.switchScene('solar');
}
