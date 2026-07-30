// ===== 数据层：IndexedDB 持久化（解决 localStorage 容量限制导致的历史丢失） =====

// ---- IndexedDB 轻量封装 ----
const IDB = {
  db: null,
  async open() {
    return new Promise((resolve) => {
      try {
        const req = indexedDB.open('space_db', 1);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
        };
        req.onsuccess = (e) => { this.db = e.target.result; resolve(true); };
        req.onerror = () => resolve(false);
      } catch { resolve(false); }
    });
  },
  async get(key) {
    if (!this.db) return null;
    return new Promise((resolve) => {
      try {
        const tx = this.db.transaction('kv', 'readonly');
        const req = tx.objectStore('kv').get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      } catch { resolve(null); }
    });
  },
  async set(key, val) {
    if (!this.db) return false;
    return new Promise((resolve) => {
      try {
        const tx = this.db.transaction('kv', 'readwrite');
        tx.objectStore('kv').put(val, key);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch { resolve(false); }
    });
  }
};

const Store = {
  KEY: 'space_state_v3',
  state: null,
  _syncTimer: null,

  default() {
    return {
      profile: { name: '我', city: null, lat: null, lon: null, stage: '备考成长季', focus: '英语、睡眠、自媒体' },
      meta: { customModules: [], homeLayout: 'standard' },
      knowledge: { categories: [
        { id: uid(), name: '技能提升', icon: '🧠', color: '#ff8fab', items: [] },
        { id: uid(), name: '语言学习', icon: '🌍', color: '#c8a2ff', items: [] },
        { id: uid(), name: '灵感收集', icon: '💡', color: '#9be7c4', items: [] }
      ]},
      reading: { books: [] },
      exercise: { records: [], plan: [], stickers: [] },
      diet: { meals: [], water: [], medications: [] },
      review: { entries: [] },
      wishlist: { items: [] },
      memorial: { items: [] },
      custom: {},
      dailyLog: {},
      tracks: [
        { id: 'study', icon: '📚', name: '学习成长', slogan: '每天进步一点点，未来更自由', freq: '每周 6 天', goalDays: 6, dailyGoal: 30, action: '背词汇 20min', color: '#9b6fd6', goalModule: 'knowledge' },
        { id: 'health', icon: '👟', name: '身体健康', slogan: '健康是所有热爱的底气', freq: '每周 5 天', goalDays: 5, dailyGoal: 30, action: '今晚 23:30 前睡', color: '#6fc4a3', goalModule: 'exercise' },
        { id: 'career', icon: '💼', name: '事业赚钱', slogan: '把热爱变现，创造更多可能', freq: '每周 3 天', goalDays: 3, dailyGoal: 1, action: '发布 1 篇笔记', color: '#ffaa5c', goalModule: 'review' }
      ],
      branches: [
        { id: 'finance', icon: '💰', name: '财务管理', freq: '每周 2 天', color: '#ff6f97', goalModule: 'finance' },
        { id: 'life', icon: '📋', name: '生活秩序', freq: '每周 3 天', color: '#9be7c4', goalModule: 'diet' },
        { id: 'inner', icon: '🌱', name: '内在成长', freq: '每周 2 天', color: '#ff8fab', goalModule: 'knowledge' },
        { id: 'read', icon: '📖', name: '阅读积累', freq: '每周 4 天', color: '#c8a2ff', goalModule: 'reading' }
      ],
      _updatedAt: 0
    };
  },

  async load() {
    await IDB.open();
    // 优先从 IndexedDB 读取
    let raw = await IDB.get(this.KEY);
    // 降级 1：从 localStorage 读取 v3（当前 key — 修复数据丢失的核心）
    if (!raw) {
      try { raw = localStorage.getItem(this.KEY); } catch {}
    }
    // 降级 2：从 localStorage 读取 v2（旧版数据迁移）
    if (!raw) {
      try { raw = localStorage.getItem('space_state_v2'); } catch {}
    }
    if (raw) {
      try {
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        this.state = this.mergeDeep(this.default(), parsed);
      } catch { this.state = this.default(); }
    } else {
      this.state = this.default();
    }
    // 确保所有默认字段存在
    const d = this.default();
    for (const k in d) if (!(k in this.state)) this.state[k] = d[k];
    // 如果从 localStorage 迁移过来，立即写入 IndexedDB 确保持久化
    if (raw && !await IDB.get(this.KEY)) {
      IDB.set(this.KEY, JSON.stringify(this.state));
    }
    return this.state;
  },

  // 深度合并（确保嵌套字段也存在）
  mergeDeep(target, source) {
    const out = Object.assign({}, target);
    for (const k in source) {
      if (source[k] && typeof source[k] === 'object' && !Array.isArray(source[k]) && target[k] && typeof target[k] === 'object' && !Array.isArray(target[k])) {
        out[k] = this.mergeDeep(target[k], source[k]);
      } else {
        out[k] = source[k];
      }
    }
    return out;
  },

  save() {
    this.state._updatedAt = Date.now();
    const json = JSON.stringify(this.state);
    // IndexedDB 为主存储（容量大，不会因图片 base64 溢出）
    // 返回 Promise 以便调用方可 await
    const p = IDB.set(this.KEY, json);
    // localStorage 做轻量备份（best-effort，失败不影响）
    try { localStorage.setItem(this.KEY, json); } catch {}
    // 触发 debounced 云同步
    if (window.Sync && Sync.isLoggedIn()) {
      clearTimeout(this._syncTimer);
      this._syncTimer = setTimeout(() => Sync.push(this.state).catch(() => {}), 3000);
    }
    return p;
  },

  ensureCustom(id) {
    if (!this.state.custom[id]) this.state.custom[id] = { items: [] };
    return this.state.custom[id];
  },

  // ---- 经验值计算（基于真实活动量，替代硬编码等级） ----
  trackXP(trackId) {
    const s = this.state;
    if (trackId === 'study') {
      const studyMin = Object.values(s.dailyLog || {}).reduce((a, l) => a + (Number(l.study) || 0), 0);
      const notes = (s.knowledge.categories || []).reduce((a, c) => a + (c.items || []).length, 0);
      const books = (s.reading.books || []).filter(b => b.status === 'done').length;
      return Math.round(studyMin + notes * 15 + books * 50);
    }
    if (trackId === 'health') {
      const exMin = (s.exercise.records || []).reduce((a, r) => a + (Number(r.duration) || 0), 0);
      const logEx = Object.values(s.dailyLog || {}).reduce((a, l) => a + (Number(l.exercise) || 0), 0);
      const sleep = Object.values(s.dailyLog || {}).reduce((a, l) => a + (Number(l.sleep) || 0), 0);
      const waterMl = (s.diet.water || []).reduce((a, w) => a + Number(w.ml || 0), 0);
      const waterCups = waterMl / 250;
      return Math.round(exMin + logEx + sleep * 8 + waterCups * 3);
    }
    if (trackId === 'career') {
      const reviews = (s.review.entries || []).length;
      const wishes = (s.wishlist.items || []).filter(w => w.done).length;
      const custom = Object.values(s.custom || {}).reduce((a, c) => a + (c.items || []).length, 0);
      return reviews * 25 + wishes * 8 + custom * 5;
    }
    return 0;
  },

  trackStage(xp) {
    if (xp >= 5000) return { name: '通透', icon: '🌟', next: null, base: 5000, max: 5000 };
    if (xp >= 2000) return { name: '精进', icon: '✨', next: 5000, base: 2000 };
    if (xp >= 500)  return { name: '稳定', icon: '🌳', next: 2000, base: 500 };
    if (xp >= 100)  return { name: '成长', icon: '🌿', next: 500,  base: 100 };
    return { name: '萌芽', icon: '🌱', next: 100, base: 0 };
  },

  exportJSON() {
    const blob = new Blob([JSON.stringify(this.state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'space-backup-' + today() + '.json';
    a.click();
    URL.revokeObjectURL(a.href);
  },

  importJSON(text) {
    const obj = JSON.parse(text);
    this.state = this.mergeDeep(this.default(), obj);
    this.save();
  }
};

function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function today() { return fmtDate(new Date()); }
function fmtDate(d) {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
function last7Days() {
  const arr = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i);
    arr.push(fmtDate(d));
  }
  return arr;
}
window.Store = Store; window.IDB = IDB; window.uid = uid; window.today = today; window.fmtDate = fmtDate; window.last7Days = last7Days;
