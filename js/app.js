// ===== SPACE 应用：路由 / 外壳 / 首页 / 各模块 =====
const App = {
  cur: 'home',
  activeCat: null,   // 知识学习当前分类
  hotTab: 'wb',
  dietTab: 'meals',
  exTab: 'plan',
  exMonth: new Date(),
  NAV: [
    { id: 'home', icon: '🏠', name: '首页', title: '首页' },
    { id: 'knowledge', icon: '📚', name: '知识学习', title: '知识学习' },
    { id: 'reading', icon: '📖', name: '每日阅读', title: '每日阅读' },
    { id: 'exercise', icon: '🏃', name: '好好锻炼', title: '好好锻炼' },
    { id: 'diet', icon: '🍱', name: '好好吃饭', title: '好好吃饭' },
    { id: 'hotspots', icon: '🔥', name: '每日热点', title: '每日热点' },
    { id: 'review', icon: '📝', name: '每日复盘', title: '每日复盘' },
    { id: 'wishlist', icon: '🌱', name: '种草清单', title: '种草清单' },
    { id: 'memorial', icon: '🎀', name: '纪念时刻', title: '纪念时刻' }
  ],

  async init() {
    await Store.load();
    // 云端同步：如果已登录，拉取云端数据
    if (Sync.isLoggedIn()) {
      const pulled = await Sync.syncFromCloud();
      if (pulled) this.toast('已从云端同步最新数据 ☁️');
    }
    // 主题
    const t = localStorage.getItem('space_theme') || 'light';
    document.documentElement.setAttribute('data-theme', t);
    document.getElementById('themeToggle').textContent = t === 'dark' ? '☀️' : '🌙';
    // 导航
    this.buildNav();
    // 路由
    window.addEventListener('hashchange', () => this.route());
    this.route();
    // 外壳事件
    this.bindShell();
    // 定位天气
    this.locate();
    // 时钟
    setInterval(() => { if (this.cur === 'home') this.tickClock(); }, 1000);
    // SW
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  },

  // ---- 导航 ----
  buildNav() {
    const nav = [...this.NAV];
    (Store.state.meta.customModules || []).forEach(m => nav.push({ id: 'custom:' + m.id, icon: m.icon, name: m.name, title: m.name, custom: m.id }));
    nav.push({ id: '__add__', icon: '➕', name: '新建板块', title: '新建板块' });
    document.getElementById('navList').innerHTML = nav.map(n =>
      `<div class="nav-item" data-nav="${n.id}"><div class="ico">${n.icon}</div><span>${n.name}</span></div>`).join('');
  },
  route() {
    let h = (location.hash || '#/home').replace('#/', '');
    this.cur = h;
    this.buildNav();
    document.querySelectorAll('.nav-item').forEach(el => el.classList.toggle('active', el.dataset.nav === h));
    const item = [...this.NAV, ...(Store.state.meta.customModules || []).map(m => ({ id: 'custom:' + m.id, title: m.name }))]
      .find(n => n.id === h);
    document.getElementById('topbarTitle').textContent = (item && item.title) || '首页';
    const view = document.getElementById('view');
    view.scrollTop = 0;
    this.render();
    this.closeSidebar();
  },
  go(id) { location.hash = '#/' + id; },

  bindShell() {
    document.getElementById('hamburger').onclick = () => this.openSidebar();
    document.getElementById('sidebarMask').onclick = () => this.closeSidebar();
    document.getElementById('themeToggle').onclick = () => {
      const cur = document.documentElement.getAttribute('data-theme');
      const next = cur === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      localStorage.setItem('space_theme', next);
      document.getElementById('themeToggle').textContent = next === 'dark' ? '☀️' : '🌙';
      this.render();
    };
    document.getElementById('settingsBtn').onclick = () => this.openSettings();
    document.getElementById('exportBtn').onclick = () => Store.exportJSON();
    document.getElementById('importBtn').onclick = () => document.getElementById('importFile').click();
    document.getElementById('importFile').onchange = (e) => {
      const f = e.target.files[0]; if (!f) return;
      const fr = new FileReader();
      fr.onload = () => { try { Store.importJSON(fr.result); this.toast('导入成功'); this.route(); } catch { this.toast('导入失败'); } };
      fr.readAsText(f);
    };
    document.getElementById('navList').addEventListener('click', (e) => {
      const it = e.target.closest('.nav-item'); if (!it) return;
      if (it.dataset.nav === '__add__') { this.addCustomModule(); return; }
      this.go(it.dataset.nav);
    });
    // 全局点击委托
    document.getElementById('view').addEventListener('click', (e) => this.delegate(e));
    // 首页打卡输入框实时同步到 dailyLog 与对应版块
    document.getElementById('view').addEventListener('input', (e) => this.debouncedPunchInput(e));
    document.getElementById('modalX').onclick = () => this.closeModal();
    document.getElementById('modalMask').addEventListener('click', (e) => { if (e.target.id === 'modalMask') this.closeModal(); });
  },

  openSidebar() { document.getElementById('sidebar').classList.add('open'); document.getElementById('sidebarMask').classList.add('open'); },
  closeSidebar() { document.getElementById('sidebar').classList.remove('open'); document.getElementById('sidebarMask').classList.remove('open'); },

  // ---- 渲染分发 ----
  render() {
    const v = document.getElementById('view');
    if (this.cur.startsWith('custom:')) { v.innerHTML = this.viewCustom(this.cur.split(':')[1]); this.afterRender(); return; }
    const fn = this['view_' + this.cur] || this.view_home;
    v.innerHTML = fn.call(this);
    this.afterRender();
  },
  afterRender() { /* 子类钩子，用于额外绑定 */ },

  // ---- 点击委托 ----
  delegate(e) {
    const t = e.target.closest('[data-act]'); if (!t) return;
    const act = t.dataset.act, id = t.dataset.id, cat = t.dataset.cat, extra = t.dataset.extra;
    const fn = this['act_' + act];
    if (fn) fn.call(this, { id, cat, extra, el: t, e });
  },

  // ============ UI 工具 ============
  toast(msg) {
    const t = document.getElementById('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(this._tt); this._tt = setTimeout(() => t.classList.remove('show'), 1800);
  },
  esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); },
  openModal({ title, html, confirmText = '保存', onConfirm }) {
    document.getElementById('modalTitle').textContent = title;
    document.getElementById('modalBody').innerHTML = html;
    const foot = document.getElementById('modalFoot');
    foot.innerHTML = `<button class="btn ghost" data-act="closemodal">取消</button><button class="btn" id="modalOk">${confirmText}</button>`;
    document.getElementById('modalMask').hidden = false;
    document.querySelector('[data-act=closemodal]').onclick = () => this.closeModal();
    document.getElementById('modalOk').onclick = () => { if (!onConfirm || onConfirm() !== false) this.closeModal(); };
    // 自动聚焦首个输入
    setTimeout(() => { const i = document.querySelector('#modalBody input,#modalBody textarea'); if (i) i.focus(); }, 60);
  },
  closeModal() { document.getElementById('modalMask').hidden = true; },
  val(key) { const el = document.querySelector(`#modalBody [data-key="${key}"]`); return el ? (el.type === 'checkbox' ? el.checked : el.value) : ''; },

  // ============ 定位 & 天气 ============
  async locate() {
    const p = Store.state.profile;
    // 有缓存直接用
    if (p.lat != null) { this.refreshLoc(); return; }
    if (!navigator.geolocation) { this.setLocPill('📍 未授权'); return; }
    navigator.geolocation.getCurrentPosition(async (pos) => {
      p.lat = pos.coords.latitude; p.lon = pos.coords.longitude;
      const city = await Widgets.geocode(p.lat, p.lon);
      if (city) p.city = city;
      Store.save(); this.refreshLoc();
    }, () => this.setLocPill('📍 点击定位'), { timeout: 8000 });
  },
  async refreshLoc() {
    const p = Store.state.profile;
    if (p.lat == null) { this.setLocPill('📍 点击定位'); return; }
    this.setLocPill('📍 ' + (p.city || '定位') + ' …');
    const w = await Widgets.weather(p.lat, p.lon);
    this._w = w;
    this.setLocPill(`${w.ico} ${p.city || ''} ${w.temp}°`);
    if (this.cur === 'home') this.render();
  },
  setLocPill(txt) { document.getElementById('locPill').textContent = txt; },
  tickClock() { const el = document.getElementById('hTime'); if (el) el.textContent = this.clock(); },
  clock() { const d = new Date(), p = x => String(x).padStart(2, '0'); return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`; },

  // ============ 首页 ============
  view_home() {
    const s = Store.state;
    const p = s.profile;
    const w = this._w || { temp: '--', desc: '加载中', ico: '🌡️' };
    const d = new Date();
    const q = Widgets.quote();
    const streak = this.calcStreak();

    return `
    <!-- 顶部档案 -->
    <div class="profile-card">
      <div class="profile-left">
        <div class="avatar">🐰</div>
        <div>
          <div class="profile-name">${this.esc(p.name)} <span class="edit-ico" data-act="editProfile">✏️</span></div>
          <div class="profile-stage">当前阶段：${this.esc(p.stage)}</div>
          <div class="profile-slogan">愿你在每一个支线里，遇见更好的自己 ✨</div>
        </div>
      </div>
      <div class="profile-right">
        <div class="streak-pill">🔥 持续推进 ${streak} 天</div>
        <div class="weather-pill">${w.ico} ${p.city || '定位中'} ${w.temp}°</div>
      </div>
    </div>

    <!-- 本月重点 -->
    <div class="card focus-card">
      <div class="section-title" style="margin:0">🎯 本月重点</div>
      <div class="focus-text">${this.esc(p.focus)}</div>
    </div>

    <!-- 主线卡片 -->
    <div class="section-title" style="margin-top:22px">🌟 我的人生支线</div>
    ${(s.tracks || []).map(t => this.trackCard(t)).join('')}

    <!-- 保持中的支线 -->
    <div style="display:flex;justify-content:space-between;align-items:center;margin-top:22px">
      <div class="section-title" style="margin:0">🌿 保持中的支线</div>
      <span class="more" data-act="editBranches">管理 ›</span>
    </div>
    <div class="branch-grid">
      ${(s.branches || []).map(b => {
        const goal = this.branchGoal(b);
        const progress = this.branchProgress(b);
        return `
        <div class="branch-card" data-act="goto" data-extra="${goal}" style="cursor:pointer">
          <div style="display:flex;align-items:center;gap:8px">
            <div class="branch-ico" style="background:${b.color}22;color:${b.color}">${b.icon}</div>
            <div class="branch-name">${b.name}</div>
          </div>
          <div class="branch-freq">${b.freq} · 点击打开 ›</div>
          <div class="branch-progress"><div class="branch-bar"><div class="branch-fill" style="width:${progress}%;background:${b.color}"></div></div><span>${progress}%</span></div>
        </div>
      `;}).join('')}
    </div>

    <!-- 今日打卡 -->
    <div class="section-title" style="margin-top:22px">📊 今日打卡 <span class="more" data-act="savePunch">保存</span></div>
    ${this.view_punch()}

    <!-- 一周趋势 -->
    <div class="section-title" style="margin-top:22px">📈 一周趋势</div>
    <div class="card"><div class="chart-wrap"><canvas id="weekChart"></canvas></div></div>

    <!-- 理财指数 -->
    <div class="section-title" style="margin-top:22px">💰 理财指数</div>
    <div class="card" id="finBox"><div class="muted">加载中…</div></div>

    <!-- 推荐阅读/观看 -->
    <div class="section-title" style="margin-top:22px">✨ 今日推荐</div>
    <div class="grid cols-1" style="gap:10px">
      ${Widgets.todayRecommends().map(r => `
        <div class="card recommend-card" data-act="openLink" data-extra="${this.esc(r.url)}" style="cursor:pointer;display:flex;align-items:center;gap:14px">
          <div class="rec-ico">${r.icon}</div>
          <div style="flex:1;min-width:0">
            <div style="display:flex;align-items:center;gap:6px;margin-bottom:4px">
              <span class="rec-tag">${r.tag}</span>
              <span class="rec-platform">${r.platform}</span>
            </div>
            <div class="rec-title">${this.esc(r.title)}</div>
            <div class="rec-desc">${this.esc(r.desc)}</div>
          </div>
          <div class="rec-arrow">›</div>
        </div>
      `).join('')}
    </div>

    <!-- 底部预览 -->
    <div class="grid cols-2" style="margin-top:16px">
      <div>
        <div class="section-title">🌱 种草清单 <span class="more" data-act="goto" data-extra="wishlist">全部 ›</span></div>
        ${this.previewWishlist(3)}
      </div>
      <div>
        <div class="section-title">🎀 纪念时刻 <span class="more" data-act="goto" data-extra="memorial">全部 ›</span></div>
        ${this.previewMemorial(3)}
      </div>
    </div>
    <div style="height:30px"></div>`;
  },
  view_punch() {
    const log = Store.state.dailyLog[today()] || { sleep: '', exercise: '', water: '', study: '' };
    const waterMl = this.waterMlOn(today());
    return `<div class="punch-grid">
      <div class="punch-cell" data-act="goto" data-extra="review" style="cursor:pointer">
        <div class="pc-label">😴 睡眠 <span class="pc-go">去复盘 ›</span></div>
        <div class="pc-val">${log.sleep || '--'}<span style="font-size:13px;color:var(--ink-2)"> h</span></div>
        <input type="number" step="0.1" placeholder="昨晚睡了几个小时" data-punch="sleep" value="${log.sleep || ''}" onclick="event.stopPropagation()">
      </div>
      <div class="punch-cell" data-act="goto" data-extra="exercise" style="cursor:pointer">
        <div class="pc-label">🏃 运动 <span class="pc-go">去锻炼 ›</span></div>
        <div class="pc-val">${log.exercise || '--'}<span style="font-size:13px;color:var(--ink-2)"> min</span></div>
        <input type="number" placeholder="今日运动总分钟数" data-punch="exercise" value="${log.exercise || ''}" onclick="event.stopPropagation()">
      </div>
      <div class="punch-cell punch-water" data-act="goto" data-extra="diet" style="cursor:pointer">
        <div class="pc-label">💧 饮水 <span class="pc-go">去记录 ›</span></div>
        <div class="pc-val">${waterMl} <span style="font-size:13px;color:var(--ink-2)"> ml</span></div>
        <div class="pc-sub">约 ${(waterMl/250).toFixed(1)} 杯</div>
        <div class="pc-btns">
          <button class="btn xs ghost" data-act="waterAdd" data-extra="200" onclick="event.stopPropagation()">+200ml</button>
          <button class="btn xs ghost" data-act="waterSub" data-extra="200" onclick="event.stopPropagation()">-200ml</button>
        </div>
      </div>
      <div class="punch-cell" data-act="goto" data-extra="knowledge" style="cursor:pointer">
        <div class="pc-label">📖 学习 <span class="pc-go">去学习 ›</span></div>
        <div class="pc-val">${log.study || '--'}<span style="font-size:13px;color:var(--ink-2)"> min</span></div>
        <input type="number" placeholder="今天学习分钟数" data-punch="study" value="${log.study || ''}" onclick="event.stopPropagation()">
      </div>
    </div>`;
  },
  // 某天饮水总量（ml），与「好好吃饭」共用同一数据源
  waterMlOn(date) {
    return Math.max(0, (Store.state.diet.water || []).filter(w => w.date === date).reduce((a, w) => a + Number(w.ml || 0), 0));
  },

  // ---- 首页打卡输入实时联动 ----
  debouncedPunchInput(e) {
    const el = e.target.closest('[data-punch]'); if (!el) return;
    clearTimeout(this._punchInputTimer);
    this._punchInputTimer = setTimeout(() => this.handlePunchInput(el), 300);
  },
  handlePunchInput(el) {
    const key = el.dataset.punch;
    const log = Store.state.dailyLog; const d = today(); log[d] = log[d] || {};
    const raw = el.value.trim();
    log[d][key] = raw;
    if (key === 'sleep' && raw) this.syncSleepToReview(d, Number(raw));
    if (key === 'exercise' && raw) this.syncExerciseToRecords(d, Number(raw));
    Store.save();
  },
  // 首页输入运动 → 同步到 exercise.records（首页输入视为「今日运动总时长」，与计划打卡累加）
  syncExerciseToRecords(date, minutes) {
    const recs = Store.state.exercise.records;
    const planTotal = recs.filter(r => r.date === date && !r.source).reduce((a, r) => a + (Number(r.duration) || 0), 0);
    const idx = recs.findIndex(r => r.date === date && r.source === 'punch');
    const punchMinutes = Math.max(0, minutes - planTotal);
    if (idx >= 0) {
      if (punchMinutes > 0) recs[idx].duration = punchMinutes;
      else recs.splice(idx, 1);
    } else if (punchMinutes > 0) {
      recs.push({ id: uid(), source: 'punch', type: '其他', duration: punchMinutes, date, note: '首页打卡' });
    }
    this.syncDailyLogExercise(date);
  },
  // 从 exercise.records 重新计算 dailyLog.exercise
  syncDailyLogExercise(date) {
    const total = Store.state.exercise.records.filter(r => r.date === date).reduce((a, r) => a + (Number(r.duration) || 0), 0);
    Store.state.dailyLog[date] = Store.state.dailyLog[date] || {};
    Store.state.dailyLog[date].exercise = total || '';
  },
  // 首页输入睡眠 → 同步到 review.entries
  syncSleepToReview(date, hours) {
    const entries = Store.state.review.entries;
    let e = entries.find(x => x.date === date);
    if (!e) { e = { id: uid(), date, mood: 3, goal: '', done: '', note: '' }; entries.push(e); }
    e.sleep = hours;
    this.syncDailyLogSleep(date);
  },
  // 从 review.entries 重新计算 dailyLog.sleep
  syncDailyLogSleep(date) {
    const e = Store.state.review.entries.find(x => x.date === date);
    Store.state.dailyLog[date] = Store.state.dailyLog[date] || {};
    Store.state.dailyLog[date].sleep = e && e.sleep ? Number(e.sleep) : '';
  },
  // 支线目标模块兜底（兼容旧数据没有 goalModule 的情况）
  branchGoal(b) {
    const map = { finance: 'finance', life: 'diet', inner: 'knowledge', read: 'reading' };
    return b.goalModule || map[b.id] || 'home';
  },
  // 计算支线进度（基于最近 7 天实际活动 vs 目标频率）
  branchProgress(b) {
    const days = last7Days();
    const target = parseInt((b.freq || '').match(/\d+/)?.[0] || '3', 10) || 1;
    const s = Store.state;
    let active = 0;
    if (b.id === 'finance') {
      // 财务暂无独立记录，以「事业复盘」或自定义板块活动作为 proxy
      active = days.filter(d => (s.review.entries || []).some(e => e.date === d) || Object.values(s.custom || {}).some(c => (c.items || []).some(i => i.date === d))).length;
    } else if (b.id === 'life') {
      active = days.filter(d => (s.diet.meals || []).some(m => m.date === d) || (s.diet.water || []).some(w => w.date === d) || (s.diet.medications || []).some(m => m.log && m.log[d])).length;
    } else if (b.id === 'inner') {
      active = days.filter(d => (s.knowledge.categories || []).some(c => (c.items || []).some(i => i.date === d))).length;
    } else if (b.id === 'read') {
      active = days.filter(d => (s.reading.books || []).some(book => book.date === d || (book.updatedAt || '').startsWith(d))).length;
    } else {
      active = days.filter(d => Object.values(s.custom || {}).some(c => (c.items || []).some(i => i.date === d))).length;
    }
    return Math.min(100, Math.round(active / target * 100));
  },
  trackCard(t) {
    const days = last7Days();
    const data = this.trackData(t.id, days);
    const max = Math.max(...data, t.dailyGoal || 1, 1);
    const xp = Store.trackXP(t.id);
    const stage = Store.trackStage(xp);
    const goalDays = t.goalDays || parseInt((t.freq || '').match(/\d+/)?.[0] || '3', 10) || 3;
    const dailyGoal = t.dailyGoal || 1;
    const metDays = days.filter(d => this.trackMet(t.id, d, dailyGoal)).length;
    const progress = Math.min(100, Math.round(metDays / goalDays * 100));
    const unit = t.id === 'health' ? 'min' : t.id === 'study' ? 'min' : '次';
    return `
    <div class="card track-card">
      <div class="track-top" data-act="goto" data-extra="${t.goalModule}" style="cursor:pointer">
        <div class="track-ico" style="background:${t.color}22;color:${t.color}">${t.icon}</div>
        <div class="track-info">
          <div class="track-name">${t.name}</div>
          <div class="track-slogan">${t.slogan} ✨</div>
          <div class="track-meta"><span class="tag" style="background:${t.color}22;color:${t.color}">${stage.icon} ${stage.name}</span><span class="sub">${xp} 经验 · 目标 ${goalDays}天/周 · 每日${dailyGoal}${unit}</span></div>
        </div>
        <div class="track-ring" style="--p:${progress};--track-c:${t.color}"><span>${progress}%</span></div>
      </div>
      <div class="track-chart" data-act="goto" data-extra="${t.goalModule}" style="cursor:pointer">
        ${days.map((d, i) => `<div class="tbar" style="--h:${Math.max(4, Math.min(100, (data[i] / max * 100)))}%;--c:${t.color}" title="${d}: ${data[i]}"></div>`).join('')}
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center">
        <div class="track-action" style="--c:${t.color}" data-act="goto" data-extra="${t.goalModule}">${t.action} ›</div>
        <div class="icon-btn" data-act="editTrack" data-id="${t.id}" style="font-size:15px">⚙️</div>
      </div>
    </div>`;
  },
  trackData(id, days) {
    const s = Store.state;
    if (id === 'study') return days.map(d => Number((s.dailyLog[d] && s.dailyLog[d].study) || 0));
    if (id === 'health') return days.map(d => Number((s.dailyLog[d] && s.dailyLog[d].exercise) || 0) + Number((s.dailyLog[d] && s.dailyLog[d].sleep) || 0) * 10);
    if (id === 'career') return days.map(d => (s.review.entries.filter(e => e.date === d).length >= 1 ? 60 : 0));
    return days.map(() => 0);
  },
  trackMet(id, d, goal) {
    const v = this.trackData(id, [d])[0];
    return v >= (goal || 1);
  },
  trackProgress(id) {
    const t = (Store.state.tracks || []).find(x => x.id === id);
    const days = last7Days();
    const goalDays = t ? (t.goalDays || parseInt((t.freq || '').match(/\d+/)?.[0] || '3', 10) || 3) : 3;
    const dailyGoal = t ? (t.dailyGoal || 1) : 1;
    const met = days.filter(d => this.trackMet(id, d, dailyGoal)).length;
    return Math.min(100, Math.round(met / goalDays * 100));
  },
  calcStreak() {
    const dates = new Set();
    const log = Store.state.dailyLog || {};
    Object.keys(log).forEach(d => { if (log[d].exercise || log[d].study) dates.add(d); });
    Store.state.exercise.records.forEach(r => dates.add(r.date));
    Store.state.review.entries.forEach(e => dates.add(e.date));
    let streak = 0; const d = new Date();
    while (true) { const s = fmtDate(d); if (dates.has(s)) { streak++; d.setDate(d.getDate() - 1); } else break; }
    return streak;
  },

  previewWishlist(n) {
    const items = Store.state.wishlist.items.slice(-n).reverse();
    if (!items.length) return `<div class="card muted" style="text-align:center">还没有种草，去添加第一个吧 🌱</div>`;
    return items.map(i => `<div class="list-item"><div class="li-ico">${i.done ? '✅' : '🛍'}</div><div class="li-main"><div class="li-title">${this.esc(i.name)}</div><div class="li-sub">${i.done ? '已入手' : (this.esc(i.reason) || '心动中')}</div></div></div>`).join('');
  },
  previewMemorial(n) {
    const items = Store.state.memorial.items.slice(0, n);
    if (!items.length) return `<div class="card muted" style="text-align:center">还没有纪念的日子 🎀</div>`;
    return items.map(i => { const c = this.countdown(i.date); return `<div class="list-item"><div class="li-ico">${i.icon || '🎀'}</div><div class="li-main"><div class="li-title">${this.esc(i.title)}</div><div class="li-sub">${this.esc(i.date)} · ${c}</div></div></div>`; }).join('');
  },
  countdown(date) {
    if (!date) return '';
    const d = new Date(date + 'T00:00:00'); if (isNaN(d)) return '';
    const now = new Date(); now.setHours(0, 0, 0, 0);
    const diff = Math.round((d - now) / 86400000);
    if (diff === 0) return '就是今天 🎉';
    if (diff > 0) return `还有 ${diff} 天`;
    return `已过 ${-diff} 天`;
  },

  // ---- 首页动作 ----
  act_locateNow() { Store.state.profile.lat = null; Store.state.profile.lon = null; this.locate(); },
  act_refreshHome() { this.refreshLoc(); this.render(); },
  act_goto(o) { this.go(o.extra); },
  act_editProfile() {
    const p = Store.state.profile;
    this.openModal({ title: '编辑个人档案', html: `
      <div class="field"><label>昵称</label><input class="input" data-key="name" value="${this.esc(p.name)}"></div>
      <div class="field"><label>当前阶段</label><input class="input" data-key="stage" value="${this.esc(p.stage)}"></div>
      <div class="field"><label>本月重点（用顿号分隔）</label><input class="input" data-key="focus" value="${this.esc(p.focus)}"></div>`,
      onConfirm: () => {
        p.name = this.val('name').trim() || p.name;
        p.stage = this.val('stage').trim() || p.stage;
        p.focus = this.val('focus').trim() || p.focus;
        Store.save(); this.render();
      } });
  },
  act_editBranches() {
    const goalOptions = [
      { id: 'finance', name: '理财指数' },
      { id: 'diet', name: '好好吃饭' },
      { id: 'knowledge', name: '知识学习' },
      { id: 'reading', name: '每日阅读' },
      { id: 'exercise', name: '运动健身' },
      { id: 'review', name: '事业复盘' },
      { id: 'wishlist', name: '种草清单' },
      { id: 'memorial', name: '纪念时刻' },
      { id: 'home', name: '首页' }
    ];
    this.openModal({ title: '管理支线', html: `
      <div class="sub" style="margin-bottom:12px">修改名称、图标、频率和跳转目标。进度会根据最近 7 天的实际记录自动计算。</div>
      ${(Store.state.branches || []).map((b, idx) => `
        <div class="branch-edit" data-bidx="${idx}" style="margin-bottom:16px;padding:12px;background:var(--surface-2);border-radius:var(--radius-sm)">
          <div style="display:flex;gap:8px;margin-bottom:8px">
            <input type="text" data-key="icon_${idx}" value="${this.esc(b.icon)}" style="width:50px;text-align:center" placeholder="图标">
            <input type="text" data-key="name_${idx}" value="${this.esc(b.name)}" style="flex:1" placeholder="名称">
          </div>
          <div style="display:flex;gap:8px;margin-bottom:8px">
            <input type="text" data-key="freq_${idx}" value="${this.esc(b.freq)}" style="flex:1" placeholder="频率，如：每周 3 天">
            <select data-key="goal_${idx}" style="flex:1">
              ${goalOptions.map(g => `<option value="${g.id}" ${this.branchGoal(b) === g.id ? 'selected' : ''}>${g.name}</option>`).join('')}
            </select>
          </div>
          <div style="display:flex;gap:8px;align-items:center">
            <input type="color" data-key="color_${idx}" value="${this.esc(b.color || '#ff6f97')}" style="width:44px;height:32px;border:none;padding:0;background:none">
            <span class="sub">进度：${this.branchProgress(b)}%（自动计算）</span>
          </div>
        </div>`).join('')}`,
      onConfirm: () => {
        (Store.state.branches || []).forEach((b, idx) => {
          b.icon = this.val(`icon_${idx}`).trim() || b.icon;
          b.name = this.val(`name_${idx}`).trim() || b.name;
          b.freq = this.val(`freq_${idx}`).trim() || b.freq;
          b.goalModule = this.val(`goal_${idx}`) || this.branchGoal(b);
          b.color = this.val(`color_${idx}`) || b.color;
        });
        Store.save(); this.render(); this.toast('支线已更新');
      }
    });
  },
  act_editTrack(o) {
    const t = (Store.state.tracks || []).find(x => x.id === o.id); if (!t) return;
    const goalOptions = [
      { id: 'knowledge', name: '知识学习' },
      { id: 'reading', name: '每日阅读' },
      { id: 'exercise', name: '好好锻炼' },
      { id: 'diet', name: '好好吃饭' },
      { id: 'review', name: '每日复盘' },
      { id: 'wishlist', name: '种草清单' },
      { id: 'memorial', name: '纪念时刻' },
      { id: 'home', name: '首页' }
    ];
    const unit = t.id === 'health' ? '分钟' : t.id === 'study' ? '分钟' : '次';
    this.openModal({ title: '编辑主线目标', html: `
      <div class="sub" style="margin-bottom:12px">设置每周打卡天数和每日目标，进度会按实际记录自动计算。</div>
      <div style="display:flex;gap:8px;margin-bottom:12px">
        <input type="text" data-key="icon" value="${this.esc(t.icon)}" style="width:50px;text-align:center" placeholder="图标">
        <input type="text" data-key="name" value="${this.esc(t.name)}" style="flex:1" placeholder="名称">
      </div>
      <div class="field"><label>口号</label><input class="input" data-key="slogan" value="${this.esc(t.slogan)}" placeholder="激励语"></div>
      <div class="row">
        <div class="field"><label>每周目标天数</label><input class="input" type="number" min="1" max="7" data-key="goalDays" value="${t.goalDays || parseInt((t.freq || '').match(/\d+/)?.[0] || '3', 10) || 3}"></div>
        <div class="field"><label>每日目标（${unit}）</label><input class="input" type="number" min="1" data-key="dailyGoal" value="${t.dailyGoal || 1}"></div>
      </div>
      <div class="field"><label>频率文案</label><input class="input" data-key="freq" value="${this.esc(t.freq)}" placeholder="如：每周 6 天"></div>
      <div class="field"><label>快捷动作文案</label><input class="input" data-key="action" value="${this.esc(t.action)}" placeholder="如：背词汇 20min"></div>
      <div style="display:flex;gap:8px;align-items:center;margin-top:8px">
        <input type="color" data-key="color" value="${this.esc(t.color || '#9b6fd6')}" style="width:44px;height:32px;border:none;padding:0;background:none">
        <select data-key="goalModule" style="flex:1;padding:9px 12px;border-radius:12px;border:1px solid var(--border);background:var(--surface)">
          ${goalOptions.map(g => `<option value="${g.id}" ${(t.goalModule || 'home') === g.id ? 'selected' : ''}>${g.name}</option>`).join('')}
        </select>
      </div>`,
      onConfirm: () => {
        t.icon = this.val('icon').trim() || t.icon;
        t.name = this.val('name').trim() || t.name;
        t.slogan = this.val('slogan').trim() || t.slogan;
        t.freq = this.val('freq').trim() || t.freq;
        t.goalDays = Math.max(1, Math.min(7, Number(this.val('goalDays')) || t.goalDays || 3));
        t.dailyGoal = Math.max(1, Number(this.val('dailyGoal')) || t.dailyGoal || 1);
        t.action = this.val('action').trim() || t.action;
        t.color = this.val('color') || t.color;
        t.goalModule = this.val('goalModule') || t.goalModule;
        Store.save(); this.render(); this.toast('主线目标已更新');
      }
    });
  },
  act_savePunch() {
    const log = Store.state.dailyLog; const t = today(); log[t] = log[t] || {};
    document.querySelectorAll('[data-punch]').forEach(el => { log[t][el.dataset.punch] = el.value; });
    if (log[t].sleep) this.syncSleepToReview(t, Number(log[t].sleep));
    if (log[t].exercise) this.syncExerciseToRecords(t, Number(log[t].exercise));
    Store.save(); this.toast('已保存今日打卡 ✨'); this.render();
  },

  // ============ 知识学习 ============
  view_knowledge() {
    const cats = Store.state.knowledge.categories;
    if (!this.activeCat || !cats.find(c => c.id === this.activeCat)) this.activeCat = cats[0] && cats[0].id;
    const cat = cats.find(c => c.id === this.activeCat) || cats[0];
    const items = cat ? (cat.items || []) : [];
    return `
    <div class="section-title">📚 知识学习 <span class="more" data-act="addCat">＋ 分类</span></div>
    <div class="card" style="margin-bottom:14px;background:var(--pink-50);display:flex;align-items:center;gap:12px">
      <div style="font-size:24px">📝</div>
      <div class="sub" style="flex:1">记录学习笔记、技能心得和灵感。<b>读书笔记已迁移到「每日阅读」</b>，请在每本书下管理。</div>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px">
      ${cats.map(c => `<div class="chip ${c.id === this.activeCat ? 'active' : ''}" data-act="selCat" data-cat="${c.id}">${c.icon} ${this.esc(c.name)}</div>`).join('')}
    </div>
    <div class="card" style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px">
      <div><div style="font-weight:700">${cat ? cat.icon + ' ' + this.esc(cat.name) : ''}</div><div class="sub">${items.length} 条笔记</div></div>
      <button class="btn sm" data-act="addNote" data-cat="${cat ? cat.id : ''}">＋ 添加笔记</button>
    </div>
    ${items.length ? items.map(it => this.noteCard(it, cat.id)).join('') : `<div class="empty"><div class="e-ico">📝</div>还没有笔记，点「添加笔记」记录你的学习</div>`}
    <div style="height:30px"></div>`;
  },
  noteCard(it, catId) {
    const imgs = it.images || [];
    return `<div class="card" style="margin-bottom:14px">
      <div style="display:flex;justify-content:space-between;align-items:flex-start">
        <div style="font-weight:700;font-size:16px">${this.esc(it.title)}</div>
        <div class="li-actions"><div class="icon-btn" data-act="editNote" data-cat="${catId}" data-id="${it.id}">✏️</div><div class="icon-btn danger" data-act="delNote" data-cat="${catId}" data-id="${it.id}">🗑</div></div>
      </div>
      ${it.content ? `<div class="sub" style="margin-top:8px;white-space:pre-wrap">${this.esc(it.content)}</div>` : ''}
      ${imgs.length ? `<div class="thumb-row">${imgs.map((src, i) => `<div class="thumb"><img src="${src}" alt=""></div>`).join('')}</div>` : ''}
      <div class="tiny" style="margin-top:8px">${this.esc(it.date || '')}</div>
    </div>`;
  },
  act_selCat(o) { this.activeCat = o.cat; this.render(); },
  act_addCat() {
    this.openModal({ title: '新建分类', html: `
      <div class="field"><label>分类名称</label><input class="input" data-key="name" placeholder="如：摄影 / 编程"></div>
      <div class="field"><label>图标（emoji）</label><input class="input" data-key="icon" placeholder="🧠" value="📒"></div>
      <div class="field"><label>颜色</label><input class="input" data-key="color" type="color" value="#ff8fab"></div>`,
      onConfirm: () => {
        const name = this.val('name').trim(); if (!name) { this.toast('名称不能为空'); return false; }
        Store.state.knowledge.categories.push({ id: uid(), name, icon: this.val('icon') || '📒', color: this.val('color') || '#ff8fab', items: [] });
        Store.save(); this.render();
      } });
  },
  act_addNote(o) { this.editNote(o.cat, null); },
  act_editNote(o) { const cat = Store.state.knowledge.categories.find(c => c.id === o.cat); const it = cat.items.find(i => i.id === o.id); this.editNote(o.cat, it); },
  editNote(catId, it) {
    const tmp = { images: it ? [...(it.images || [])] : [] };
    const renderImgs = () => tmp.images.map((src, i) => `<div class="thumb"><img src="${src}"><div class="del" data-imgdel="${i}">✕</div></div>`).join('') + `<label class="img-pick">＋<input type="file" accept="image/*" id="noteImg" hidden multiple></label>`;
    this.openModal({ title: it ? '编辑笔记' : '添加笔记', html: `
      <div class="field"><label>标题</label><input class="input" data-key="title" placeholder="如：React Hooks 笔记" value="${it ? this.esc(it.title) : ''}"></div>
      <div class="field"><label>内容</label><textarea class="textarea" data-key="content" placeholder="详细记录...">${it ? this.esc(it.content) : ''}</textarea></div>
      <div class="field"><label>为今天补充学习时长（分钟，0 表示不补充）</label><input class="input" type="number" min="0" data-key="studyMin" value="${it ? '0' : '15'}"></div>
      <div class="field"><label>图片</label><div class="thumb-row" id="imgArea">${renderImgs()}</div></div>`,
      onConfirm: () => {
        const title = this.val('title').trim(); if (!title) { this.toast('标题不能为空'); return false; }
        const cat = Store.state.knowledge.categories.find(c => c.id === catId);
        if (it) { it.title = title; it.content = this.val('content'); it.images = tmp.images; }
        else cat.items.push({ id: uid(), title, content: this.val('content'), images: tmp.images, date: today() });
        const addMin = Number(this.val('studyMin')) || 0;
        if (addMin > 0) {
          Store.state.dailyLog[today()] = Store.state.dailyLog[today()] || {};
          Store.state.dailyLog[today()].study = (Number(Store.state.dailyLog[today()].study) || 0) + addMin;
        }
        Store.save(); this.render();
      } });
    // 图片绑定
    const area = document.getElementById('imgArea');
    const refresh = () => { area.innerHTML = renderImgs(); bind(); };
    const bind = () => {
      const inp = document.getElementById('noteImg');
      if (inp) inp.onchange = (e) => {
        const files = [...e.target.files]; let n = 0;
        files.forEach(f => this.readImage(f, (data) => { tmp.images.push(data); if (++n === files.length) refresh(); }));
      };
      area.querySelectorAll('[data-imgdel]').forEach(b => b.onclick = () => { tmp.images.splice(b.dataset.imgdel, 1); refresh(); });
    };
    bind();
  },
  readImage(file, cb) {
    const r = new FileReader();
    r.onload = () => {
      const img = new Image(); img.onload = () => {
        const max = 900, sc = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas'); c.width = img.width * sc; c.height = img.height * sc;
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        cb(c.toDataURL('image/jpeg', 0.72));
      }; img.src = r.result;
    }; r.readAsDataURL(file);
  },
  act_delNote(o) {
    this.confirm('删除这条笔记？', () => {
      const cat = Store.state.knowledge.categories.find(c => c.id === o.cat);
      cat.items = cat.items.filter(i => i.id !== o.id); Store.save(); this.render();
    });
  },

  // ============ 每日阅读 ============
  view_reading() {
    const books = Store.state.reading.books;
    const statusMap = { want: '想读', reading: '在读', done: '已读' };
    return `
    <div class="section-title">📖 每日阅读 <span class="more" data-act="addBook">＋ 添加书籍</span></div>
    <div class="card" style="margin-bottom:14px;background:var(--pink-50);display:flex;align-items:center;gap:16px">
      <div style="font-size:28px">📚</div>
      <div><div style="font-weight:700">我的书架</div><div class="sub">管理想读、在读、已读的书，并为每本书记录读书笔记。</div></div>
      <div style="margin-left:auto;text-align:right"><div class="big" style="font-size:22px">${books.length}</div><div class="tiny">本</div></div>
    </div>
    ${books.length ? books.map(b => {
      const notes = b.notes || [];
      const pct = (b.total && b.page) ? Math.min(100, Math.round(b.page / b.total * 100)) : null;
      return `<div class="list-item">
      <div class="li-ico" style="background:${b.status === 'done' ? '#e3f7ec' : 'var(--pink-100)'}">📕</div>
      <div class="li-main" style="flex:1;min-width:0">
        <div class="li-title">${this.esc(b.title)}${b.author ? ' · ' + this.esc(b.author) : ''}</div>
        <div class="li-sub"><span class="tag ${b.status === 'done' ? 'green' : b.status === 'reading' ? 'pink' : 'gray'}">${statusMap[b.status] || '想读'}</span> ${b.page ? '· 📖 第 ' + b.page + ' 页' : ''} ${b.note ? '· ' + this.esc(b.note) : ''} · 📝 ${notes.length} 条笔记</div>
        ${pct !== null ? `<div class="book-progress"><div class="book-bar" style="width:${pct}%"></div></div><div class="tiny" style="margin-top:3px">已读 ${pct}%（${b.page}/${b.total}）</div>` : ''}
      </div>
      <div class="li-actions">
        <div class="icon-btn" data-act="bookNotes" data-id="${b.id}">📝</div>
        <div class="icon-btn" data-act="editBook" data-id="${b.id}">✏️</div>
        <div class="icon-btn danger" data-act="delBook" data-id="${b.id}">🗑</div>
      </div>
    </div>`;
    }).join('') : `<div class="empty"><div class="e-ico">📚</div>书架空空，添加一本想读的书吧</div>`}
    <div style="height:30px"></div>`;
  },
  act_addBook() { this.editBook(null); },
  act_editBook(o) { this.editBook(Store.state.reading.books.find(b => b.id === o.id)); },
  editBook(b) {
    this.openModal({ title: b ? '编辑书籍' : '添加书籍', html: `
      <div class="field"><label>书名</label><input class="input" data-key="title" value="${b ? this.esc(b.title) : ''}" placeholder="如：小王子"></div>
      <div class="row"><div class="field"><label>作者</label><input class="input" data-key="author" value="${b ? this.esc(b.author) : ''}" placeholder="作者"></div>
      <div class="field"><label>状态</label><select class="select" data-key="status">
        <option value="want" ${b && b.status === 'want' ? 'selected' : ''}>想读</option>
        <option value="reading" ${b && b.status === 'reading' ? 'selected' : ''}>在读</option>
        <option value="done" ${b && b.status === 'done' ? 'selected' : ''}>已读</option>
      </select></div></div>
      <div class="row"><div class="field"><label>读到第几页</label><input class="input" type="number" min="0" data-key="page" value="${b ? (b.page || 0) : 0}" placeholder="如：128"></div>
      <div class="field"><label>总页数（选填）</label><input class="input" type="number" min="0" data-key="total" value="${b && b.total ? b.total : ''}" placeholder="如：320"></div></div>
      <div class="field"><label>笔记</label><textarea class="textarea" data-key="note" placeholder="一句话感想...">${b ? this.esc(b.note) : ''}</textarea></div>`,
      onConfirm: () => {
        const title = this.val('title').trim(); if (!title) { this.toast('书名不能为空'); return false; }
        const page = parseInt(this.val('page')) || 0;
        const total = parseInt(this.val('total')) || null;
        const obj = { title, author: this.val('author'), status: this.val('status'), note: this.val('note'), page, total, updatedAt: today() };
        if (b) Object.assign(b, obj); else Store.state.reading.books.push(Object.assign({ id: uid(), date: today(), updatedAt: today() }, obj));
        Store.save(); this.render();
      } });
  },
  act_delBook(o) { this.confirm('删除这本书？', () => { Store.state.reading.books = Store.state.reading.books.filter(b => b.id !== o.id); Store.save(); this.render(); }); },
  act_bookNotes(o) {
    const b = Store.state.reading.books.find(x => x.id === o.id); if (!b) return;
    this._noteBookId = b.id;
    this.openModal({ title: `📝 《${b.title}》读书笔记`, confirmText: '关闭', html: this.renderBookNotes(b) });
    this.bindBookNoteEvents(b);
  },
  renderBookNotes(b) {
    const notes = b.notes || [];
    return `
      <div style="margin-bottom:12px">
        <button class="btn sm" data-act="addBookNote" data-id="${b.id}">＋ 添加笔记</button>
      </div>
      ${notes.length ? notes.map((n, idx) => `
        <div class="card" style="margin-bottom:12px">
          <div style="display:flex;justify-content:space-between;align-items:flex-start">
            <div style="font-weight:700">${this.esc(n.title || '摘录')}</div>
            <div class="li-actions">
              <div class="icon-btn" data-act="editBookNote" data-bid="${b.id}" data-nidx="${idx}">✏️</div>
              <div class="icon-btn danger" data-act="delBookNote" data-bid="${b.id}" data-nidx="${idx}">🗑</div>
            </div>
          </div>
          ${n.page ? `<div class="tiny" style="margin-top:4px">📖 第 ${n.page} 页</div>` : ''}
          ${n.content ? `<div class="sub" style="margin-top:8px;white-space:pre-wrap">${this.esc(n.content)}</div>` : ''}
          <div class="tiny" style="margin-top:6px;color:var(--ink-3)">${this.esc(n.date || '')}</div>
        </div>
      `).join('') : `<div class="empty"><div class="e-ico">📝</div>还没有读书笔记，添加第一条吧</div>`}`;
  },
  bindBookNoteEvents(b) {
    // 重新渲染 modal body 后需要重新绑定，openModal 本身会走事件委托，但这里确保新增按钮可用
  },
  act_addBookNote(o) {
    const b = Store.state.reading.books.find(x => x.id === o.id); if (!b) return;
    this.editBookNote(b, null);
  },
  act_editBookNote(o) {
    const b = Store.state.reading.books.find(x => x.id === o.bid); if (!b) return;
    const notes = b.notes || []; const n = notes[o.nidx]; if (!n) return;
    this.editBookNote(b, n, o.nidx);
  },
  editBookNote(b, n, idx) {
    this.openModal({ title: n ? '编辑笔记' : '添加读书笔记', html: `
      <div class="field"><label>标题/摘录</label><input class="input" data-key="title" value="${n ? this.esc(n.title || '') : ''}" placeholder="一句话或金句"></div>
      <div class="field"><label>页码</label><input class="input" type="number" min="0" data-key="page" value="${n ? (n.page || '') : (b.page || '')}" placeholder="如：128"></div>
      <div class="field"><label>心得/备注</label><textarea class="textarea" data-key="content" placeholder="写下你的思考...">${n ? this.esc(n.content || '') : ''}</textarea></div>
      <div class="field"><label>日期</label><input class="input" type="date" data-key="date" value="${n ? (n.date || today()) : today()}"></div>`,
      onConfirm: () => {
        b.notes = b.notes || [];
        const obj = { title: this.val('title').trim() || '摘录', page: parseInt(this.val('page')) || null, content: this.val('content'), date: this.val('date') };
        const isNew = !n;
        if (n) Object.assign(n, obj); else b.notes.push(Object.assign({ id: uid() }, obj));
        // 新增读书笔记时同步 15 分钟阅读时长到 dailyLog
        if (isNew) this.logReadingMinutes(15);
        Store.save(); this.render(); this.toast('读书笔记已保存');
        // 重新打开笔记列表
        setTimeout(() => this.act_bookNotes({ id: b.id }), 0);
      }
    });
  },
  act_delBookNote(o) {
    const b = Store.state.reading.books.find(x => x.id === o.bid); if (!b) return;
    this.confirm('删除这条读书笔记？', () => {
      b.notes = (b.notes || []).filter((_, i) => i !== Number(o.nidx));
      Store.save(); this.render(); this.toast('已删除');
      setTimeout(() => this.act_bookNotes({ id: b.id }), 0);
    });
  },
  // 记录阅读时长到 dailyLog，供首页联动
  logReadingMinutes(min) {
    const d = today();
    Store.state.dailyLog[d] = Store.state.dailyLog[d] || {};
    Store.state.dailyLog[d].reading = (Number(Store.state.dailyLog[d].reading) || 0) + min;
  },

  // ============ 好好锻炼（手绘可爱风） ============
  view_exercise() {
    const tab = this.exTab || 'plan';
    if (tab === 'calendar') return this.view_exCalendar();
    if (tab === 'analysis') return this.view_exAnalysis();
    if (tab === 'achieve') return this.view_exAchieve();
    return this.view_exPlan();
  },
  exTabs() {
    return `
    <div class="tabbar">
      <div class="tab ${this.exTab === 'plan' ? 'active' : ''}" data-act="selExTab" data-extra="plan">📝 训练计划</div>
      <div class="tab ${this.exTab === 'calendar' ? 'active' : ''}" data-act="selExTab" data-extra="calendar">📅 打卡日历</div>
      <div class="tab ${this.exTab === 'analysis' ? 'active' : ''}" data-act="selExTab" data-extra="analysis">📊 数据分析</div>
      <div class="tab ${this.exTab === 'achieve' ? 'active' : ''}" data-act="selExTab" data-extra="achieve">🏅 成就奖励</div>
    </div>`;
  },
  view_exPlan() {
    const plan = Store.state.exercise.plan;
    return `
    <div class="section-title">🏃 好好锻炼</div>
    ${this.exTabs()}
    <div class="card doodle" style="margin-bottom:16px">
      <div style="display:flex;justify-content:space-between;align-items:center">
        <div><div class="big" style="font-size:26px">${this.exDoneToday()}</div><div class="muted">今日完成项</div></div>
        <button class="btn sm" data-act="addExPlan">＋ 添加计划</button>
      </div>
    </div>
    ${plan.length ? plan.map(p => {
      const done = !!(p.log && p.log[today()]);
      return `<div class="list-item ex-plan ${done ? 'done' : ''}">
        <div class="li-ico doodle-ico">${done ? '✅' : '🏃'}</div>
        <div class="li-main">
          <div class="li-title">${this.esc(p.name)} · ${p.duration}min</div>
          <div class="li-sub">${this.esc(p.type)}${p.note ? ' · ' + this.esc(p.note) : ''}</div>
        </div>
        <div class="li-actions">
          <div class="icon-btn" data-act="toggleExPlan" data-id="${p.id}">${done ? '↩️' : '✔️'}</div>
          <div class="icon-btn danger" data-act="delExPlan" data-id="${p.id}">🗑</div>
        </div>
      </div>`;
    }).join('') : `<div class="empty"><div class="e-ico doodle-ico">🏃</div>还没有训练计划，添加第一条吧<br>完成后会获得成就贴纸 ✨</div>`}
    <div style="height:30px"></div>`;
  },
  view_exCalendar() {
    const d = this.exMonth;
    const y = d.getFullYear(), m = d.getMonth();
    const first = new Date(y, m, 1).getDay();
    const days = new Date(y, m + 1, 0).getDate();
    const recs = Store.state.exercise.records;
    const map = {};
    recs.forEach(r => { map[r.date] = (map[r.date] || 0) + r.duration; });
    let cells = '';
    for (let i = 0; i < first; i++) cells += '<div class="cal-cell empty"></div>';
    for (let day = 1; day <= days; day++) {
      const date = fmtDate(new Date(y, m, day));
      const min = map[date] || 0;
      const isToday = date === today();
      cells += `<div class="cal-cell ${isToday ? 'today' : ''} ${min ? 'has' : ''}" data-act="exCalDate" data-extra="${date}">
        <div class="cal-num">${day}</div>
        ${min ? `<div class="cal-dot"></div>` : ''}
      </div>`;
    }
    return `
    <div class="section-title">🏃 好好锻炼</div>
    ${this.exTabs()}
    <div class="card doodle">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
        <div class="icon-btn" data-act="exCalPrev">‹</div>
        <div style="font-weight:800">${y}年 ${m + 1}月</div>
        <div class="icon-btn" data-act="exCalNext">›</div>
      </div>
      <div class="cal-grid">
        <div class="cal-head">日</div><div class="cal-head">一</div><div class="cal-head">二</div><div class="cal-head">三</div><div class="cal-head">四</div><div class="cal-head">五</div><div class="cal-head">六</div>
        ${cells}
      </div>
      <div class="sub" style="margin-top:10px">💡 点击日期可快速补记运动</div>
    </div>
    <div style="height:30px"></div>`;
  },
  view_exAnalysis() {
    const recs = Store.state.exercise.records;
    const totalMin = recs.reduce((a, r) => a + (Number(r.duration) || 0), 0);
    const totalTimes = recs.length;
    const typeMap = {};
    recs.forEach(r => { typeMap[r.type] = (typeMap[r.type] || 0) + r.duration; });
    const types = Object.entries(typeMap).sort((a, b) => b[1] - a[1]);
    const days = last7Days();
    const data = days.map(d => recs.filter(r => r.date === d).reduce((a, r) => a + r.duration, 0));
    const max = Math.max(...data, 1);
    return `
    <div class="section-title">🏃 好好锻炼</div>
    ${this.exTabs()}
    <div class="grid cols-2" style="margin-bottom:16px">
      <div class="card doodle"><div class="muted">累计运动</div><div class="big">${totalMin}</div><div class="sub">分钟</div></div>
      <div class="card doodle"><div class="muted">运动次数</div><div class="big">${totalTimes}</div><div class="sub">次</div></div>
    </div>
    <div class="card doodle" style="margin-bottom:16px">
      <div class="section-title" style="margin-top:0;font-size:14px">近7天运动时长趋势</div>
      <div class="mini-chart">
        ${days.map((d, i) => `<div class="bar-wrap"><div class="bar" style="height:${(data[i]/max*100)||4}%"></div><div class="bar-label">${d.slice(5)}</div></div>`).join('')}
      </div>
    </div>
    <div class="card doodle">
      <div class="section-title" style="margin-top:0;font-size:14px">运动类型分布</div>
      ${types.length ? types.map(([t, m]) => `<div class="type-row"><span>${this.esc(t)}</span><div class="type-bar"><div class="type-fill" style="width:${Math.round(m/totalMin*100)}%"></div></div><span>${Math.round(m)}min</span></div>`).join('') : '<div class="sub">还没有运动数据</div>'}
    </div>
    <div style="height:30px"></div>`;
  },
  view_exAchieve() {
    const stickers = [
      { id: 'first', name: '初次起航', icon: '🚀', desc: '第一次记录运动', cond: () => Store.state.exercise.records.length > 0 },
      { id: 'three', name: '坚持三天', icon: '🩰', desc: '连续3天有运动', cond: () => this.exStreak() >= 3 },
      { id: 'week', name: '一周之约', icon: '🎀', desc: '连续7天有运动', cond: () => this.exStreak() >= 7 },
      { id: 'half', name: '半月坚持', icon: '🏆', desc: '连续15天有运动', cond: () => this.exStreak() >= 15 },
      { id: 'month', name: '满月达成', icon: '🌕', desc: '连续30天有运动', cond: () => this.exStreak() >= 30 },
      { id: 'hundred', name: '百日不渝', icon: '💎', desc: '累计运动100次', cond: () => Store.state.exercise.records.length >= 100 },
      { id: 'runner', name: '奔跑达人', icon: '👟', desc: '跑步累计300分钟', cond: () => Store.state.exercise.records.filter(r => r.type === '跑步').reduce((a, r) => a + r.duration, 0) >= 300 },
      { id: 'yogi', name: '柔韧精灵', icon: '🧘', desc: '瑜伽累计300分钟', cond: () => Store.state.exercise.records.filter(r => r.type === '瑜伽').reduce((a, r) => a + r.duration, 0) >= 300 },
      { id: 'strong', name: '力量觉醒', icon: '💪', desc: '健身累计300分钟', cond: () => Store.state.exercise.records.filter(r => r.type === '健身').reduce((a, r) => a + r.duration, 0) >= 300 },
    ];
    const unlocked = Store.state.exercise.stickers || [];
    return `
    <div class="section-title">🏃 好好锻炼</div>
    ${this.exTabs()}
    <div class="card doodle" style="margin-bottom:16px"><div class="muted">成就达成记录册</div><div class="big">${unlocked.length}<span style="font-size:16px">/${stickers.length}</span></div></div>
    <div class="sticker-grid">
      ${stickers.map(s => {
        const ok = s.cond();
        if (ok && !unlocked.includes(s.id)) { unlocked.push(s.id); Store.save(); }
        return `<div class="sticker ${ok ? 'unlocked' : 'locked'}">
          <div class="sticker-ico">${s.icon}</div>
          <div class="sticker-name">${s.name}</div>
          <div class="sticker-desc">${s.desc}</div>
        </div>`;
      }).join('')}
    </div>
    <div style="height:30px"></div>`;
  },
  exDoneToday() {
    return (Store.state.exercise.plan || []).filter(p => p.log && p.log[today()]).length;
  },
  exStreak() {
    const dates = new Set(Store.state.exercise.records.map(r => r.date));
    let streak = 0; const d = new Date();
    while (true) { const s = fmtDate(d); if (dates.has(s)) { streak++; d.setDate(d.getDate() - 1); } else break; }
    return streak;
  },
  act_selExTab(o) { this.exTab = o.extra; this.render(); },
  act_addExPlan() { this.editExPlan(null); },
  act_editExPlan(o) { this.editExPlan(Store.state.exercise.plan.find(p => p.id === o.id)); },
  editExPlan(p) {
    this.openModal({ title: p ? '编辑计划' : '添加训练计划', html: `
      <div class="field"><label>项目名称</label><input class="input" data-key="name" value="${p ? this.esc(p.name) : ''}" placeholder="如：晨跑 / 瑜伽拉伸"></div>
      <div class="row"><div class="field"><label>类型</label><select class="select" data-key="type"><option>跑步</option><option>健身</option><option>瑜伽</option><option>骑行</option><option>游泳</option><option>散步</option><option>其他</option></select></div>
      <div class="field"><label>时长(分钟)</label><input class="input" type="number" data-key="duration" value="${p ? p.duration : '30'}"></div></div>
      <div class="field"><label>备注</label><input class="input" data-key="note" value="${p ? this.esc(p.note) : ''}" placeholder="如：Keep 课程"></div>`,
      onConfirm: () => {
        const name = this.val('name').trim(); if (!name) { this.toast('项目名称不能为空'); return false; }
        const obj = { name, type: this.val('type'), duration: Number(this.val('duration')) || 30, note: this.val('note') };
        if (p) Object.assign(p, obj); else Store.state.exercise.plan.push(Object.assign({ id: uid(), log: {} }, obj));
        Store.save(); this.render();
      } });
  },
  act_toggleExPlan(o) {
    const p = Store.state.exercise.plan.find(x => x.id === o.id);
    p.log = p.log || {};
    const d = today();
    const done = !p.log[d];
    p.log[d] = done;
    // 同步到 records（带 planId 以便取消时精确删除）
    if (done) Store.state.exercise.records.push({ id: uid(), planId: p.id, type: p.type, duration: p.duration, date: d, note: p.name });
    else Store.state.exercise.records = Store.state.exercise.records.filter(r => !(r.date === d && r.planId === p.id));
    this.syncDailyLogExercise(d);
    Store.save(); this.render();
  },
  act_delExPlan(o) { this.confirm('删除这条训练计划？', () => { Store.state.exercise.plan = Store.state.exercise.plan.filter(p => p.id !== o.id); Store.save(); this.render(); }); },
  act_exCalPrev() { this.exMonth.setMonth(this.exMonth.getMonth() - 1); this.render(); },
  act_exCalNext() { this.exMonth.setMonth(this.exMonth.getMonth() + 1); this.render(); },
  act_exCalDate(o) {
    this.openModal({ title: '补记运动', html: `
      <div class="row"><div class="field"><label>类型</label><select class="select" data-key="type"><option>跑步</option><option>健身</option><option>瑜伽</option><option>骑行</option><option>游泳</option><option>散步</option><option>其他</option></select></div>
      <div class="field"><label>时长(分钟)</label><input class="input" type="number" data-key="duration" placeholder="30"></div></div>
      <div class="field"><label>备注</label><input class="input" data-key="note" placeholder="感受 / 距离"></div>`,
      onConfirm: () => {
        const dur = this.val('duration'); if (!dur) { this.toast('请填时长'); return false; }
        Store.state.exercise.records.push({ id: uid(), type: this.val('type'), duration: Number(dur), date: o.extra, note: this.val('note') });
        this.syncDailyLogExercise(o.extra);
        Store.save(); this.render();
      } });
  },
  act_delEx(o) {
    this.confirm('删除？', () => {
      const r = Store.state.exercise.records.find(x => x.id === o.id);
      Store.state.exercise.records = Store.state.exercise.records.filter(x => x.id !== o.id);
      if (r) this.syncDailyLogExercise(r.date);
      Store.save(); this.render();
    });
  },

  // ============ 好好吃饭 + 用药提醒 ============
  view_diet() {
    const tab = this.dietTab || 'meals';
    if (tab === 'meds') return this.view_medications();
    const meals = Store.state.diet.meals.slice().sort((a, b) => b.date.localeCompare(a.date));
    const water = Store.state.diet.water.filter(w => w.date === today()).reduce((a, w) => a + Number(w.ml || 0), 0);
    const todayMeals = meals.filter(m => m.date === today());
    const dp = Widgets.todayDiet();
    // 按日期分组
    const groups = {};
    meals.forEach(m => { groups[m.date] = groups[m.date] || []; groups[m.date].push(m); });
    const dates = Object.keys(groups).sort((a, b) => b.localeCompare(a));
    return `
    <div class="section-title">🍱 好好吃饭</div>
    <div class="tabbar">
      <div class="tab ${tab === 'meals' ? 'active' : ''}" data-act="selDietTab" data-extra="meals">🍱 饮食记录</div>
      <div class="tab ${tab === 'meds' ? 'active' : ''}" data-act="selDietTab" data-extra="meds">💊 用药提醒</div>
    </div>
    <!-- 每日推荐饮食 -->
    <div class="card diet-rec-card" style="margin-bottom:14px">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
        <div class="section-title" style="margin:0">🍽 今日推荐饮食</div>
        <span class="rec-kcal">${dp.kcal}</span>
      </div>
      <div class="diet-meal-row">
        <div class="diet-meal-item"><div class="diet-meal-label">🌅 早餐</div><div class="diet-meal-text">${this.esc(dp.breakfast)}</div></div>
        <div class="diet-meal-item"><div class="diet-meal-label">☀️ 午餐</div><div class="diet-meal-text">${this.esc(dp.lunch)}</div></div>
        <div class="diet-meal-item"><div class="diet-meal-label">🌙 晚餐</div><div class="diet-meal-text">${this.esc(dp.dinner)}</div></div>
      </div>
      <div class="diet-tip">💡 ${this.esc(dp.tip)}</div>
    </div>
    <div class="grid cols-2" style="margin-bottom:14px">
      <div class="card"><div class="muted">今日餐数</div><div class="big" style="color:var(--pink-600)">${todayMeals.length}</div></div>
      <div class="card"><div class="muted">今日饮水（约 ${(water/250).toFixed(1)} 杯，1 杯 = 250ml）</div><div class="big" style="color:#1f9d57">${water} <span style="font-size:16px">ml</span></div>
        <div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap">
          <button class="btn sm ghost" data-act="waterAdd" data-extra="200" onclick="event.stopPropagation()">+200ml</button>
          <button class="btn sm ghost" data-act="waterAdd" data-extra="500" onclick="event.stopPropagation()">+500ml</button>
          <button class="btn sm ghost" data-act="waterSub" data-extra="200" onclick="event.stopPropagation()">-200ml</button>
          <button class="btn sm ghost" data-act="waterSub" data-extra="500" onclick="event.stopPropagation()">-500ml</button>
        </div></div>
    </div>
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
      <div class="section-title" style="margin:0">历史记录</div>
      <button class="btn sm" data-act="addMeal">＋ 记录</button>
    </div>
    ${dates.length ? dates.map(d => `
      <div class="date-group">
        <div class="date-label">${d === today() ? '今天' : d}</div>
        ${groups[d].map(m => `<div class="list-item"><div class="li-ico">🍱</div><div class="li-main"><div class="li-title">${this.esc(m.meal)}</div><div class="li-sub">${this.esc(m.content)}</div></div><div class="icon-btn danger" data-act="delMeal" data-id="${m.id}">🗑</div></div>`).join('')}
      </div>`).join('') : `<div class="empty"><div class="e-ico">🍽</div>还没有饮食记录，添加第一餐吧</div>`}
    <div style="height:30px"></div>`;
  },
  view_medications() {
    const meds = Store.state.diet.medications.slice().sort((a, b) => a.time.localeCompare(b.time));
    const doneToday = meds.filter(m => m.log && m.log[today()]).length;
    return `
    <div class="section-title">💊 用药提醒</div>
    <div class="tabbar">
      <div class="tab" data-act="selDietTab" data-extra="meals">🍱 饮食记录</div>
      <div class="tab active" data-act="selDietTab" data-extra="meds">💊 用药提醒</div>
    </div>
    <div class="card" style="margin-bottom:14px;display:flex;align-items:center;gap:16px">
      <div class="ring" style="--p:${meds.length ? Math.round(doneToday / meds.length * 100) : 0}"><span>${meds.length ? Math.round(doneToday / meds.length * 100) : 0}%</span></div>
      <div><div class="big">${doneToday}<span style="font-size:16px">/${meds.length}</span></div><div class="muted">今日已完成</div></div>
    </div>
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
      <div class="section-title" style="margin:0">今日用药</div>
      <button class="btn sm" data-act="addMed">＋ 添加</button>
    </div>
    ${meds.length ? meds.map(m => {
      const done = !!(m.log && m.log[today()]);
      return `<div class="list-item med-card ${done ? 'done' : ''}">
        <div class="li-ico" style="background:${done ? '#e3f7ec' : 'var(--pink-100)'};font-size:20px">${done ? '✅' : '💊'}</div>
        <div class="li-main">
          <div class="li-title">${this.esc(m.time)} · ${this.esc(m.name)}</div>
          <div class="li-sub">${this.esc(m.note || '')} · ${this.esc(m.when || '随餐')}</div>
        </div>
        <div class="li-actions">
          <div class="icon-btn" data-act="toggleMed" data-id="${m.id}">${done ? '↩️' : '✔️'}</div>
          <div class="icon-btn" data-act="editMed" data-id="${m.id}">✏️</div>
          <div class="icon-btn danger" data-act="delMed" data-id="${m.id}">🗑</div>
        </div>
      </div>`;
    }).join('') : `<div class="empty"><div class="e-ico">💊</div>还没有用药提醒，添加第一条吧</div>`}
    <div style="height:30px"></div>`;
  },
  act_selDietTab(o) { this.dietTab = o.extra; this.render(); },
  act_addMeal() {
    this.openModal({ title: '记录一餐', html: `
      <div class="row"><div class="field"><label>餐别</label><select class="select" data-key="meal"><option>早餐</option><option>午餐</option><option>晚餐</option><option>加餐</option></select></div>
      <div class="field"><label>日期</label><input class="input" type="date" data-key="date" value="${today()}"></div></div>
      <div class="field"><label>吃了什么</label><textarea class="textarea" data-key="content" placeholder="如：燕麦粥 + 鸡蛋 + 牛油果"></textarea></div>`,
      onConfirm: () => {
        const c = this.val('content').trim(); if (!c) { this.toast('写点吃的吧'); return false; }
        Store.state.diet.meals.push({ id: uid(), meal: this.val('meal'), content: c, date: this.val('date') });
        Store.save(); this.render();
      } });
  },
  act_waterAdd(o) {
    o.e && o.e.stopPropagation && o.e.stopPropagation();
    if (this._waterLock) return; this._waterLock = true; setTimeout(() => this._waterLock = false, 300);
    Store.state.diet.water.push({ id: uid(), ml: Number(o.extra), date: today() }); Store.save(); this.toast('+' + o.extra + 'ml 💧'); this.render();
  },
  act_waterSub(o) {
    o.e && o.e.stopPropagation && o.e.stopPropagation();
    if (this._waterLock) return; this._waterLock = true; setTimeout(() => this._waterLock = false, 300);
    const n = Number(o.extra);
    const todayTotal = this.waterMlOn(today());
    if (todayTotal <= 0) { this.toast('今天还没有饮水记录'); return; }
    Store.state.diet.water.push({ id: uid(), ml: -Math.min(n, todayTotal), date: today() });
    Store.save(); this.toast('-' + Math.min(n, todayTotal) + 'ml 💧'); this.render();
  },
  act_delMeal(o) { this.confirm('删除？', () => { Store.state.diet.meals = Store.state.diet.meals.filter(m => m.id !== o.id); Store.save(); this.render(); }); },
  act_addMed() { this.editMed(null); },
  act_editMed(o) { this.editMed(Store.state.diet.medications.find(m => m.id === o.id)); },
  editMed(m) {
    this.openModal({ title: m ? '编辑用药' : '添加用药提醒', html: `
      <div class="row"><div class="field"><label>药品名称</label><input class="input" data-key="name" value="${m ? this.esc(m.name) : ''}" placeholder="如：维生素D"></div>
      <div class="field"><label>服用时间</label><input class="input" type="time" data-key="time" value="${m ? this.esc(m.time) : '08:00'}"></div></div>
      <div class="row"><div class="field"><label>服用时机</label><select class="select" data-key="when"><option>餐前</option><option>餐后</option><option>空腹</option><option>随餐</option><option>睡前</option></select></div>
      <div class="field"><label>图标</label><input class="input" data-key="icon" value="${m ? this.esc(m.icon) : '💊'}" placeholder="💊"></div></div>
      <div class="field"><label>说明</label><textarea class="textarea" data-key="note" placeholder="如：餐后服用吸收更好">${m ? this.esc(m.note) : ''}</textarea></div>`,
      onConfirm: () => {
        const name = this.val('name').trim(); if (!name) { this.toast('药品名称不能为空'); return false; }
        const obj = { name, time: this.val('time'), when: this.val('when'), icon: this.val('icon') || '💊', note: this.val('note') };
        if (m) Object.assign(m, obj); else Store.state.diet.medications.push(Object.assign({ id: uid(), log: {} }, obj));
        Store.save(); this.render();
      } });
  },
  act_toggleMed(o) { const m = Store.state.diet.medications.find(x => x.id === o.id); m.log = m.log || {}; m.log[today()] = !m.log[today()]; Store.save(); this.render(); },
  act_delMed(o) { this.confirm('删除这条用药提醒？', () => { Store.state.diet.medications = Store.state.diet.medications.filter(m => m.id !== o.id); Store.save(); this.render(); }); },

  // ============ 每日热点 ============
  view_hotspots() {
    const tabs = [{ k: 'wb', n: '微博' }, { k: 'bili', n: 'B站' }, { k: 'douyin', n: '抖音' }, { k: 'baidu', n: '百度' }];
    return `
    <div class="section-title">🔥 每日热点</div>
    <div style="display:flex;gap:8px;margin-bottom:14px">${tabs.map(t => `<div class="chip ${t.k === this.hotTab ? 'active' : ''}" data-act="selHot" data-extra="${t.k}">${t.n}</div>`).join('')}</div>
    <div id="hotBox"><div class="card muted">加载中…</div></div>
    <div style="height:30px"></div>`;
  },
  act_selHot(o) { this.hotTab = o.extra; this.render(); this.loadHot(); },
  async loadHot() {
    const box = document.getElementById('hotBox'); if (!box) return;
    const data = await Widgets.hotspots(this.hotTab);
    if (!data || !data.length) { box.innerHTML = `<div class="card muted">热搜获取失败，稍后再试 🥲<br><span class="tiny">（第三方接口可能限流）</span></div>`; return; }
    box.innerHTML = data.map(h => `
      <div class="card recommend-card" data-act="openLink" data-extra="${this.esc(h.url)}" style="cursor:pointer;display:flex;align-items:center;gap:14px">
        <div class="rec-ico">${h.icon || '🔥'}</div>
        <div style="flex:1;min-width:0">
          <div style="display:flex;align-items:center;gap:6px;margin-bottom:4px">
            <span class="rec-tag">${h.tag}</span>
            <span class="rec-platform">${h.platform}</span>
          </div>
          <div class="rec-title">${this.esc(h.title)}</div>
          <div class="rec-desc">${this.esc(h.desc || '')}</div>
        </div>
        <div class="rec-arrow">›</div>
      </div>`).join('');
  },
  act_openLink(o) { if (o.extra) window.open(o.extra, '_blank'); },

  // ============ 每日复盘 ============
  view_review() {
    const entries = Store.state.review.entries.slice().reverse();
    const moodIco = { 1: '😢', 2: '😐', 3: '🙂', 4: '😊', 5: '🥰' };
    return `
    <div class="section-title">📝 每日复盘 <span class="more" data-act="addRev">＋ 今日复盘</span></div>
    ${entries.length ? entries.map(e => `<div class="card" style="margin-bottom:14px">
      <div style="display:flex;justify-content:space-between;align-items:center"><div style="font-weight:700">${moodIco[e.mood] || '📝'} ${this.esc(e.date)}</div>
      <div class="li-actions"><div class="icon-btn" data-act="editRev" data-id="${e.id}">✏️</div><div class="icon-btn danger" data-act="delRev" data-id="${e.id}">🗑</div></div></div>
      ${e.goal ? `<div class="sub" style="margin-top:8px"><b>目标：</b>${this.esc(e.goal)}</div>` : ''}
      ${e.done ? `<div class="sub"><b>完成：</b>${this.esc(e.done)}</div>` : ''}
      ${e.note ? `<div class="sub" style="white-space:pre-wrap">${this.esc(e.note)}</div>` : ''}
      ${e.sleep ? `<div class="tag gray" style="margin-top:6px">😴 睡眠 ${e.sleep}h</div>` : ''}
    </div>`).join('') : `<div class="empty"><div class="e-ico">📝</div>开始记录你的第一篇复盘</div>`}
    <div style="height:30px"></div>`;
  },
  act_addRev() { this.editRev(null); },
  act_editRev(o) { this.editRev(Store.state.review.entries.find(e => e.id === o.id)); },
  editRev(e) {
    this.openModal({ title: e ? '编辑复盘' : '今日复盘', html: `
      <div class="row"><div class="field"><label>日期</label><input class="input" type="date" data-key="date" value="${e ? e.date : today()}"></div>
      <div class="field"><label>心情(1-5)</label><input class="input" type="number" min="1" max="5" data-key="mood" value="${e ? e.mood : 4}"></div></div>
      <div class="field"><label>今日目标</label><input class="input" data-key="goal" value="${e ? this.esc(e.goal) : ''}" placeholder="如：完成报告 + 运动30分钟"></div>
      <div class="field"><label>完成情况</label><textarea class="textarea" data-key="done" placeholder="完成了哪些...">${e ? this.esc(e.done) : ''}</textarea></div>
      <div class="field"><label>感悟</label><textarea class="textarea" data-key="note" placeholder="今天有什么想说的...">${e ? this.esc(e.note) : ''}</textarea></div>
      <div class="field"><label>睡眠(小时)</label><input class="input" type="number" step="0.1" data-key="sleep" value="${e ? e.sleep : ''}" placeholder="7.5"></div>`,
      onConfirm: () => {
        const obj = { date: this.val('date'), mood: Number(this.val('mood')) || 3, goal: this.val('goal'), done: this.val('done'), note: this.val('note'), sleep: this.val('sleep') };
        if (e) Object.assign(e, obj); else Store.state.review.entries.push(Object.assign({ id: uid() }, obj));
        // 同步睡眠到 dailyLog
        Store.state.dailyLog[obj.date] = Store.state.dailyLog[obj.date] || {};
        if (obj.sleep) Store.state.dailyLog[obj.date].sleep = Number(obj.sleep);
        Store.save(); this.render();
      } });
  },
  act_delRev(o) { this.confirm('删除？', () => { Store.state.review.entries = Store.state.review.entries.filter(e => e.id !== o.id); Store.save(); this.render(); }); },

  // ============ 种草清单（累积） ============
  view_wishlist() {
    const items = Store.state.wishlist.items.slice().reverse();
    return `
    <div class="section-title">🌱 种草清单 <span class="more" data-act="addWish">＋ 添加</span></div>
    ${items.length ? items.map(i => `<div class="list-item">
      <div class="li-ico">${i.done ? '✅' : '🛍'}</div>
      <div class="li-main"><div class="li-title">${this.esc(i.name)}</div><div class="li-sub">${i.done ? '已入手' : (this.esc(i.reason) || '心动中')}${i.link ? ' · 有链接' : ''}</div></div>
      <div class="li-actions">
        <div class="icon-btn" data-act="toggleWish" data-id="${i.id}">${i.done ? '↩️' : '✔️'}</div>
        ${i.link ? `<div class="icon-btn" data-act="openLink" data-extra="${this.esc(i.link)}">🔗</div>` : ''}
        <div class="icon-btn" data-act="editWish" data-id="${i.id}">✏️</div>
        <div class="icon-btn danger" data-act="delWish" data-id="${i.id}">🗑</div>
      </div></div>`).join('') : `<div class="empty"><div class="e-ico">🌱</div>种下一片草原～添加你心动的东西</div>`}
    <div style="height:30px"></div>`;
  },
  act_addWish() { this.editWish(null); },
  act_editWish(o) { this.editWish(Store.state.wishlist.items.find(i => i.id === o.id)); },
  editWish(w) {
    this.openModal({ title: w ? '编辑' : '种草一件好物', html: `
      <div class="field"><label>名称</label><input class="input" data-key="name" value="${w ? this.esc(w.name) : ''}" placeholder="如：AirPods Pro"></div>
      <div class="field"><label>心动理由</label><textarea class="textarea" data-key="reason" placeholder="为什么想要它...">${w ? this.esc(w.reason) : ''}</textarea></div>
      <div class="field"><label>链接（可选）</label><input class="input" data-key="link" value="${w ? this.esc(w.link) : ''}" placeholder="https://"></div>`,
      onConfirm: () => {
        const name = this.val('name').trim(); if (!name) { this.toast('名称不能为空'); return false; }
        const obj = { name, reason: this.val('reason'), link: this.val('link') };
        if (w) Object.assign(w, obj); else Store.state.wishlist.items.push(Object.assign({ id: uid(), done: false, date: today() }, obj));
        Store.save(); this.render();
      } });
  },
  act_toggleWish(o) { const i = Store.state.wishlist.items.find(x => x.id === o.id); i.done = !i.done; Store.save(); this.toast(i.done ? '已入手 🎉' : '重新种草 🌱'); this.render(); },
  act_delWish(o) { this.confirm('移除这件种草？', () => { Store.state.wishlist.items = Store.state.wishlist.items.filter(i => i.id !== o.id); Store.save(); this.render(); }); },

  // ============ 纪念时刻（累积 + 倒计时） ============
  view_memorial() {
    const items = Store.state.memorial.items.slice().sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    return `
    <div class="section-title">🎀 纪念时刻 <span class="more" data-act="addMem">＋ 添加</span></div>
    ${items.length ? items.map(i => `<div class="card cumul-card" style="margin-bottom:14px">
      <div class="badge">${this.countdown(i.date)}</div>
      <div style="display:flex;align-items:center;gap:14px">
        <div class="li-ico" style="width:54px;height:54px;font-size:26px">${i.icon || '🎀'}</div>
        <div class="li-main"><div class="li-title" style="font-size:17px">${this.esc(i.title)}</div><div class="li-sub">${this.esc(i.date)}</div>${i.note ? `<div class="sub" style="margin-top:4px">${this.esc(i.note)}</div>` : ''}</div>
      </div>
      <div class="li-actions" style="margin-top:10px"><div class="icon-btn" data-act="editMem" data-id="${i.id}">✏️</div><div class="icon-btn danger" data-act="delMem" data-id="${i.id}">🗑</div></div>
    </div>`).join('') : `<div class="empty"><div class="e-ico">🎀</div>记录一个值得纪念的日子</div>`}
    <div style="height:30px"></div>`;
  },
  act_addMem() { this.editMem(null); },
  act_editMem(o) { this.editMem(Store.state.memorial.items.find(i => i.id === o.id)); },
  editMem(m) {
    this.openModal({ title: m ? '编辑' : '纪念一个日子', html: `
      <div class="field"><label>名称</label><input class="input" data-key="title" value="${m ? this.esc(m.title) : ''}" placeholder="如：我们的纪念日"></div>
      <div class="row"><div class="field"><label>日期</label><input class="input" type="date" data-key="date" value="${m ? m.date : today()}"></div>
      <div class="field"><label>图标</label><input class="input" data-key="icon" value="${m ? this.esc(m.icon) : '🎀'}" placeholder="🎀"></div></div>
      <div class="field"><label>备注</label><textarea class="textarea" data-key="note" placeholder="这一天发生了什么...">${m ? this.esc(m.note) : ''}</textarea></div>`,
      onConfirm: () => {
        const title = this.val('title').trim(); if (!title) { this.toast('名称不能为空'); return false; }
        const obj = { title, date: this.val('date'), icon: this.val('icon') || '🎀', note: this.val('note') };
        if (m) Object.assign(m, obj); else Store.state.memorial.items.push(Object.assign({ id: uid() }, obj));
        Store.save(); this.render();
      } });
  },
  act_delMem(o) { this.confirm('删除这个纪念？', () => { Store.state.memorial.items = Store.state.memorial.items.filter(i => i.id !== o.id); Store.save(); this.render(); }); },

  // ============ 自定义板块 ============
  viewCustom(modId) {
    const m = Store.state.meta.customModules.find(x => x.id === modId);
    if (!m) return '<div class="empty">板块不存在</div>';
    const data = Store.ensureCustom(modId);
    const items = data.items.slice().reverse();
    return `
    <div class="section-title">${m.icon} ${this.esc(m.name)} <span class="more" data-act="addCustomItem" data-extra="${modId}">＋ 添加</span><span class="more" data-act="delCustomModule" data-extra="${modId}" style="margin-left:8px;color:#f54d7d">删除板块</span></div>
    ${items.length ? items.map(i => `<div class="list-item"><div class="li-ico" style="background:${m.color}22;color:${m.color}">${m.icon}</div>
      <div class="li-main"><div class="li-title" style="white-space:normal">${this.esc(i.text)}</div><div class="li-sub">${this.esc(i.date)}</div></div>
      <div class="li-actions"><div class="icon-btn danger" data-act="delCustomItem" data-extra="${modId}" data-id="${i.id}">🗑</div></div></div>`).join('') : `<div class="empty"><div class="e-ico">${m.icon}</div>还没有内容，添加第一条吧</div>`}
    <div style="height:30px"></div>`;
  },
  openSettings() {
    const proxy = localStorage.getItem('space_proxy') || '';
    const syncConfigured = Sync.isConfigured();
    const syncLoggedIn = Sync.isLoggedIn();
    const syncUser = Sync.username || '';
    this.openModal({ title: '设置', confirmText: '保存', html: `
      <div class="section-title" style="font-size:15px">☁️ 云端同步</div>
      ${syncLoggedIn ? `
        <div class="card" style="margin-bottom:14px;background:var(--pink-50);border:1px solid var(--pink-200)">
          <div style="display:flex;align-items:center;gap:10px;margin-bottom:10px">
            <div style="font-size:24px">✅</div>
            <div><div style="font-weight:700">${this.esc(syncUser)}</div><div class="sub">已登录，数据自动同步</div></div>
          </div>
          <div style="display:flex;gap:8px">
            <button class="btn sm ghost" data-act="syncPull">📥 拉取云端</button>
            <button class="btn sm ghost" data-act="syncPush">📤 推送本地</button>
            <button class="btn sm ghost" data-act="syncLogout" style="color:var(--pink-600)">退出登录</button>
          </div>
        </div>
      ` : `
        <div class="field"><label>服务器地址</label><input class="input" data-key="serverUrl" value="${this.esc(Sync.serverUrl)}" placeholder="如 https://your-server.onrender.com"></div>
        <div class="sub" style="margin-bottom:12px">部署方法见下方说明。填好后点注册或登录。</div>
        <div class="row">
          <div class="field"><label>用户名</label><input class="input" data-key="syncUser" placeholder="2 字以上"></div>
          <div class="field"><label>密码</label><input class="input" type="password" data-key="syncPass" placeholder="4 字以上"></div>
        </div>
        <div style="display:flex;gap:8px;margin-bottom:14px">
          <button class="btn sm" data-act="syncRegister">注册</button>
          <button class="btn sm ghost" data-act="syncLogin">登录</button>
        </div>
      `}
      <div class="sub" style="margin-bottom:14px;line-height:1.7">
        <b>如何部署同步服务器：</b><br>
        1. 进入 SPACE/server 目录<br>
        2. 运行 <code>npm install</code> 安装依赖<br>
        3. 运行 <code>node index.js</code> 启动服务<br>
        4. 本机使用填 <code>http://localhost:3001</code><br>
        5. 手机同步需部署到公网（推荐 Render.com 免费版）
      </div>

      <div class="section-title" style="font-size:15px">🔧 其他设置</div>
      <div class="field"><label>代理地址（解决外部数据抓取失败）</label><input class="input" data-key="proxy" value="${this.esc(proxy)}" placeholder="如 http://localhost:3456?url="></div>
      <div class="sub" style="margin-bottom:10px">若热搜/天气持续获取失败，可运行 <code>node proxy-server.js</code> 后填入地址。</div>
      <div class="section-title" style="font-size:14px;margin-top:14px">外部 App 数据导入</div>
      <div class="sub" style="margin-bottom:8px">浏览器无法直接读取 Apple 健康 / 训记。请先从 App 导出 CSV/JSON，再通过侧栏 ⬆️ 导入。</div>
      <button class="btn sm ghost block" data-act="showImportHelp" style="margin-bottom:14px">查看导入说明</button>`,
      onConfirm: () => {
        const p = this.val('proxy').trim();
        if (p) { localStorage.setItem('space_proxy', p); Widgets.proxyBase = p; }
        else { localStorage.removeItem('space_proxy'); Widgets.proxyBase = ''; }
        const su = this.val('serverUrl').trim();
        if (su) Sync.configure(su);
        this.toast('设置已保存');
      } });
  },
  act_syncRegister() {
    const u = this.val('syncUser').trim(), p = this.val('syncPass');
    const url = this.val('serverUrl').trim();
    if (url) Sync.configure(url);
    if (!Sync.isConfigured()) { this.toast('请先填写服务器地址'); return; }
    if (!u || !p) { this.toast('请填写用户名和密码'); return; }
    Sync.register(u, p).then(j => {
      if (j.token) { this.toast('注册成功，已自动登录 ☁️'); this.closeModal(); setTimeout(() => Sync.syncFromCloud().then(() => this.render()), 500); }
      else this.toast(j.error || '注册失败');
    }).catch(() => this.toast('网络错误，检查服务器地址'));
  },
  act_syncLogin() {
    const u = this.val('syncUser').trim(), p = this.val('syncPass');
    const url = this.val('serverUrl').trim();
    if (url) Sync.configure(url);
    if (!Sync.isConfigured()) { this.toast('请先填写服务器地址'); return; }
    if (!u || !p) { this.toast('请填写用户名和密码'); return; }
    Sync.login(u, p).then(j => {
      if (j.token) { this.toast('登录成功 ☁️'); this.closeModal(); setTimeout(() => Sync.syncFromCloud().then(() => this.render()), 500); }
      else this.toast(j.error || '登录失败');
    }).catch(() => this.toast('网络错误，检查服务器地址'));
  },
  async act_syncPull() {
    this.toast('正在拉取云端数据…');
    const ok = await Sync.syncFromCloud();
    this.toast(ok ? '已拉取最新云端数据 ✅' : '本地已是最新');
    this.render();
  },
  async act_syncPush() {
    this.toast('正在推送…');
    await Sync.push(Store.state);
    this.toast('已推送到云端 ✅');
  },
  act_syncLogout() {
    Sync.logout();
    this.toast('已退出登录');
    this.closeModal();
    this.render();
  },
  act_showImportHelp() {
    this.openModal({ title: '如何导入外部数据', confirmText: '知道了', html: `
      <div class="sub" style="line-height:1.8">
        <b>Apple 健康 / 训记：</b><br>
        1. 在 iPhone 上导出运动数据（CSV/JSON）并传到 Mac。<br>
        2. 回到 SPACE，进入「好好锻炼」点导入，选择文件。<br>
        3. 系统会自动匹配日期、时长、类型。<br><br>
        <b>iCloud Drive 备份：</b><br>
        侧栏 ⬇️ 导出 JSON → 手动移动到 iCloud Drive → 换设备时下载再 ⬆️ 导入。
      </div>` });
  },

  addCustomModule() {
    this.openModal({ title: '新建自定义板块', html: `
      <div class="field"><label>板块名称</label><input class="input" data-key="name" placeholder="如：旅行计划 / 观影记录"></div>
      <div class="row"><div class="field"><label>图标</label><input class="input" data-key="icon" value="⭐" placeholder="⭐"></div>
      <div class="field"><label>颜色</label><input class="input" type="color" data-key="color" value="#ffd29e"></div></div>`,
      onConfirm: () => {
        const name = this.val('name').trim(); if (!name) { this.toast('名称不能为空'); return false; }
        Store.state.meta.customModules.push({ id: uid(), name, icon: this.val('icon') || '⭐', color: this.val('color') || '#ffd29e' });
        Store.save(); this.toast('已创建 ✨'); this.go('home');
      } });
  },
  act_addCustomItem(o) {
    this.openModal({ title: '添加内容', html: `<div class="field"><label>内容</label><textarea class="textarea" data-key="text" placeholder="写下你想记录的..."></textarea></div>`,
      onConfirm: () => { const t = this.val('text').trim(); if (!t) { this.toast('不能为空'); return false; } Store.ensureCustom(o.extra).items.push({ id: uid(), text: t, date: today() }); Store.save(); this.render(); } });
  },
  act_delCustomItem(o) { this.confirm('删除？', () => { Store.ensureCustom(o.extra).items = Store.ensureCustom(o.extra).items.filter(i => i.id !== o.id); Store.save(); this.render(); }); },
  act_delCustomModule(o) {
    this.confirm('删除整个板块及其内容？', () => {
      Store.state.meta.customModules = Store.state.meta.customModules.filter(x => x.id !== o.extra);
      delete Store.state.custom[o.extra]; Store.save(); this.toast('已删除'); this.go('home');
    });
  },

  // ============ 通用确认框 ============
  confirm(msg, onOk) {
    this.openModal({ title: '确认', html: `<div style="padding:8px 4px;font-size:15px">${msg}</div>`, confirmText: '确定', onConfirm: () => { onOk && onOk(); } });
  }
};

// 渲染后钩子：首页加载图表/金融，热点加载
const _render = App.render.bind(App);
App.render = function () { _render(); if (this.cur === 'home') { const c = document.getElementById('weekChart'); if (c) Widgets.renderChart(c); this.loadFinance(); } if (this.cur === 'hotspots') this.loadHot(); };
App.loadFinance = async function () {
  const box = document.getElementById('finBox'); if (!box) return;
  const data = await Widgets.finance();
  const tip = Widgets.financeTip();
  if (!data) { box.innerHTML = `<div class="muted">指数获取失败，稍后再试 <span class="tiny">（接口限流）</span></div><div style="margin-top:10px;padding:10px 14px;background:var(--pink-50);border-radius:14px"><span class="tag pink">💡 理财小知识</span> <span class="tiny" style="font-size:12px">${tip}</span></div>`; return; }
  // 分两列展示
  const half = Math.ceil(data.length / 2);
  const col = (arr) => arr.map(d => { const up = d.chg >= 0; return `<div class="fin-row"><span class="fin-name">${this.esc(d.name)}</span><span class="fin-price">${d.price}</span><span class="fin-chg ${up ? 'up' : 'down'}">${up ? '▲' : '▼'} ${Math.abs(d.chg)}%</span></div>`; }).join('');
  box.innerHTML = `<div class="grid cols-2" style="gap:0 20px;margin-bottom:10px">${col(data.slice(0, half))}${col(data.slice(half))}</div>`
    + `<div style="padding:12px 14px;background:var(--pink-50);border-radius:14px;border:1px dashed var(--pink-200)"><span class="tag pink">💡 理财小知识</span> <span style="font-size:13px;font-weight:600">${tip}</span></div>`;
};

// 注意：初始化事件已在 index.html 中绑定，避免重复绑定导致事件监听注册两次
window.App = App;
