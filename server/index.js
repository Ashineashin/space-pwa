// ===== SPACE 云同步后端 =====
// 部署：npm install && node index.js
// 或部署到 Render.com（免费 Node Web Service）
const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3001;
const DB_FILE = path.join(__dirname, 'data.json');
const MAX_STATE_SIZE = 80 * 1024 * 1024; // 80MB 限制

app.use(cors());
app.use(express.json({ limit: '100mb' }));

// ---- 数据存储 ----
function loadDB() {
  try { return JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); }
  catch { return { users: {}, tokens: {}, states: {} }; }
}
function saveDB(db) {
  fs.writeFileSync(DB_FILE, JSON.stringify(db));
}

// ---- 认证中间件 ----
function auth(req, res, next) {
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  if (!token) return res.status(401).json({ error: '请先登录' });
  const db = loadDB();
  const userId = db.tokens[token];
  if (!userId) return res.status(401).json({ error: '登录已过期，请重新登录' });
  req.userId = userId;
  req.token = token;
  next();
}

// ---- 注册 ----
app.post('/register', (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ error: '用户名和密码不能为空' });
  if (username.length < 2) return res.status(400).json({ error: '用户名至少 2 个字符' });
  if (password.length < 4) return res.status(400).json({ error: '密码至少 4 个字符' });

  const db = loadDB();
  if (db.users[username]) return res.status(400).json({ error: '用户名已存在' });

  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  const userId = crypto.randomUUID();
  const token = crypto.randomUUID();

  db.users[username] = { id: userId, salt, hash, createdAt: Date.now() };
  db.tokens[token] = userId;
  saveDB(db);

  res.json({ token, userId, username });
});

// ---- 登录 ----
app.post('/login', (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ error: '用户名和密码不能为空' });

  const db = loadDB();
  const user = db.users[username];
  if (!user) return res.status(400).json({ error: '用户不存在' });

  const hash = crypto.scryptSync(password, user.salt, 64).toString('hex');
  if (hash !== user.hash) return res.status(400).json({ error: '密码错误' });

  const token = crypto.randomUUID();
  db.tokens[token] = user.id;
  saveDB(db);

  res.json({ token, userId: user.id, username });
});

// ---- 获取数据 ----
app.get('/data', auth, (req, res) => {
  const db = loadDB();
  const state = db.states[req.userId] || null;
  res.json({ state, updatedAt: state ? (state._updatedAt || 0) : 0 });
});

// ---- 保存数据 ----
app.put('/data', auth, (req, res) => {
  const state = req.body.state;
  if (!state) return res.status(400).json({ error: '数据为空' });
  const size = JSON.stringify(state).length;
  if (size > MAX_STATE_SIZE) return res.status(413).json({ error: '数据过大（超过 80MB）' });

  const db = loadDB();
  const existing = db.states[req.userId];
  // 简单冲突检测：如果云端数据比客户端发送的更新，返回冲突
  if (existing && existing._updatedAt && state._updatedAt && existing._updatedAt > state._updatedAt) {
    return res.status(409).json({ error: '云端有更新的数据', cloudUpdatedAt: existing._updatedAt });
  }
  db.states[req.userId] = state;
  saveDB(db);
  res.json({ ok: true, updatedAt: state._updatedAt || Date.now() });
});

// ---- 登出 ----
app.post('/logout', auth, (req, res) => {
  const db = loadDB();
  delete db.tokens[req.token];
  saveDB(db);
  res.json({ ok: true });
});

// ---- 健康检查 ----
app.get('/health', (req, res) => {
  res.json({ ok: true, time: Date.now() });
});

app.listen(PORT, () => {
  console.log(`SPACE server running on http://localhost:${PORT}`);
  console.log('Endpoints: /register /login /data /logout /health');
});
