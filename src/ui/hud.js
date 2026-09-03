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
    { name: '火星 ♂', color: '#e07a50', au: 1.52 },
    { name: '木星 ♃', color: '#d8b28a', au: 5.2 },
    { name: '土星 ♄', color: '#e6d3a8', au: 9.5 },
    { name: '天王星 ♅', color: '#a8e4ea', au: 19.2 },
    { name: '海王星 ♆', color: '#6f9fff', au: 30.1 },
    { group: '卫星' },
    { name: '月球 🌙', color: '#c8c6c2', au: 1.0 },
    { name: '火卫一 福波斯', color: '#9a938c', au: 1.52 },
    { name: '火卫二 得摩斯', color: '#b8b1a9', au: 1.52 },
    { name: '木卫一 艾奥', color: '#d8b54a', au: 5.2 },
    { name: '木卫二 欧罗巴', color: '#dcd6c8', au: 5.2 },
    { name: '木卫三 盖尼米德', color: '#c2b4a6', au: 5.2 },
    { name: '木卫四 卡利斯托', color: '#9a9286', au: 5.2 },
    { name: '木卫五 阿马尔塞', color: '#c08a6a', au: 5.2 },
    { name: '木卫六 希玛利亚', color: '#7a7268', au: 5.2 },
    { name: '土卫二 恩克拉多斯', color: '#eef3f7', au: 9.5 },
    { name: '土卫六 泰坦', color: '#d8a75f', au: 9.5 },
    { name: '土卫一 弥玛斯', color: '#d8dcde', au: 9.5 },
    { name: '土卫三 忒堤斯', color: '#e8ecec', au: 9.5 },
    { name: '土卫四 狄俄涅', color: '#e4e8e8', au: 9.5 },
    { name: '土卫五 瑞亚', color: '#d0d4d6', au: 9.5 },
    { name: '土卫七 许珀里翁', color: '#b09a82', au: 9.5 },
    { name: '土卫八 伊阿珀托斯', color: '#7a6a55', au: 9.5 },
    { name: '土卫九 福柏', color: '#5a554e', au: 9.5 },
    { name: '天卫五 米兰达', color: '#d0d0c8', au: 19.2 },
    { name: '天卫一 艾瑞尔', color: '#d4d8d4', au: 19.2 },
    { name: '天卫二 乌姆柏里厄', color: '#9a9a9c', au: 19.2 },
    { name: '天卫三 泰坦妮亚', color: '#c6c4c0', au: 19.2 },
    { name: '天卫四 奥伯伦', color: '#abada6', au: 19.2 },
    { name: '海卫一 特里同', color: '#aecde6', au: 30.1 },
    { name: '海卫二 涅瑞伊得', color: '#8a8478', au: 30.1 },
    { name: '海卫八 普罗透斯', color: '#6e6a66', au: 30.1 },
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

  // ── 可收缩面板 ──
  function wireCollapsible(panelId, tabId) {
    const panel = $(panelId);
    const tab = $(tabId);
    if (!panel || !tab) return;
    document.querySelectorAll(`.panel-toggle[data-panel="${panelId}"]`).forEach((btn) => {
      btn.addEventListener('click', () => {
        panel.classList.add('collapsed');
        tab.hidden = false;
      });
    });
    tab.addEventListener('click', () => {
      panel.classList.remove('collapsed');
      tab.hidden = true;
    });
  }
  wireCollapsible('bodyPanel', 'bodyPanelTab');
  wireCollapsible('infoPanel', 'infoPanelTab');

  // 默认进入太阳系
  app.switchScene('solar');
}
