// ===== 云同步模块 =====
const Sync = {
  serverUrl: localStorage.getItem('space_server') || '',
  token: localStorage.getItem('space_token') || '',
  username: localStorage.getItem('space_username') || '',
  lastSync: 0,
  syncing: false,

  isConfigured() { return !!this.serverUrl; },
  isLoggedIn() { return !!this.token; },

  configure(url) {
    this.serverUrl = url.replace(/\/$/, '');
    localStorage.setItem('space_server', this.serverUrl);
  },

  async register(username, password) {
    const r = await fetch(this.serverUrl + '/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const j = await r.json();
    if (j.token) {
      this.token = j.token;
      this.username = username;
      localStorage.setItem('space_token', j.token);
      localStorage.setItem('space_username', username);
    }
    return j;
  },

  async login(username, password) {
    const r = await fetch(this.serverUrl + '/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const j = await r.json();
    if (j.token) {
      this.token = j.token;
      this.username = username;
      localStorage.setItem('space_token', j.token);
      localStorage.setItem('space_username', username);
    }
    return j;
  },

  logout() {
    if (this.token) {
      fetch(this.serverUrl + '/logout', {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + this.token }
      }).catch(() => {});
    }
    this.token = '';
    this.username = '';
    localStorage.removeItem('space_token');
    localStorage.removeItem('space_username');
  },

  async pull() {
    if (!this.isLoggedIn()) return null;
    try {
      const r = await fetch(this.serverUrl + '/data', {
        headers: { 'Authorization': 'Bearer ' + this.token }
      });
      if (r.status === 401) { this.logout(); return null; }
      const j = await r.json();
      return j.state;
    } catch { return null; }
  },

  async push(state) {
    if (!this.isLoggedIn()) return;
    if (this.syncing) return;
    this.syncing = true;
    try {
      const r = await fetch(this.serverUrl + '/data', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + this.token },
        body: JSON.stringify({ state })
      });
      if (r.status === 401) { this.logout(); return; }
      if (r.ok) this.lastSync = Date.now();
    } catch {}
    this.syncing = false;
  },

  // 拉取云端数据并与本地合并（last-write-wins）
  async syncFromCloud() {
    if (!this.isLoggedIn()) return false;
    const cloud = await this.pull();
    if (!cloud) return false;
    const localTime = Store.state._updatedAt || 0;
    const cloudTime = cloud._updatedAt || 0;
    if (cloudTime > localTime) {
      // 云端更新，替换本地
      Store.state = Store.mergeDeep(Store.default(), cloud);
      Store.save();
      return true;
    }
    return false;
  }
};
window.Sync = Sync;
