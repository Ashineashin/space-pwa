# SPACE · GitHub 上传与云端部署指南

> 如果你想把 SPACE 项目保存到 GitHub，并部署到云端实现手机/电脑数据互通，按这份指南一步步操作即可。

---

## 一、把项目上传到 GitHub

### 1. 注册/登录 GitHub
打开 [https://github.com](https://github.com)，注册一个账号并登录。

### 2. 创建新仓库
1. 点击右上角 `+` → `New repository`
2. 填写仓库名，例如 `space-pwa`
3. **重要**：不要勾选 "Initialize this repository with a README"（因为我们本地已经有文件了）
4. 点击 `Create repository`
5. 创建成功后，页面会显示一段推送命令，类似：
   ```bash
   git remote add origin https://github.com/你的用户名/space-pwa.git
   git branch -M main
   git push -u origin main
   ```

### 3. 在本地初始化并推送
在终端中进入 SPACE 项目文件夹（也就是包含 `index.html`、`js/`、`css/`、`server/` 的那个文件夹）：

```bash
# 进入项目目录
cd /Users/macbookpro/WorkBuddy/2026-07-29-14-39-55/SPACE

# 初始化 git
git init

# 添加所有文件
git add .

# 提交
git commit -m "first commit: SPACE v2.3"

# 关联远程仓库（把下面地址换成你刚才创建的仓库地址）
git remote add origin https://github.com/你的用户名/space-pwa.git

# 推送
git branch -M main
git push -u origin main
```

推送成功后，刷新 GitHub 页面就能看到所有代码了。

### 4. 以后更新代码
每次修改后，执行：
```bash
git add .
git commit -m "描述这次修改"
git push
```

---

## 二、为什么需要云端部署？

SPACE 的数据默认存在浏览器本地（IndexedDB），如果你：
- 换了一台设备打开
- 清除了浏览器缓存
- 想手机端和电脑端同步

就需要把**后端同步服务**部署到云端，再在前端设置里登录账号，这样数据才会存在服务器上，实现多端互通。

整个架构是：
- **前端**：HTML/CSS/JS，部署到任意静态托管平台
- **后端**：`server/` 目录里的 Node.js 服务，部署到 Railway/Render 等平台
- **数据**：后端会生成一个 `data.json` 文件保存用户数据

---

## 三、前端部署（让用户能打开网页）

前端只需要托管静态文件。推荐以下方案：

### 方案 A：CloudStudio（当前使用，最简单）
1. 在 WorkBuddy 里直接调用部署命令
2. 会自动生成一个公网链接
3. 适合快速预览和分享

### 方案 B：Vercel（推荐长期使用）
1. 登录 [https://vercel.com](https://vercel.com)，用 GitHub 账号登录
2. 点击 `Add New Project`
3. 选择你的 `space-pwa` 仓库
4. **Root Directory** 保持默认（项目根目录）
5. 框架预设选 `Other`
6. Build Command 留空，Output Directory 留空
7. 点击 Deploy
8. 部署成功后得到一个 `xxx.vercel.app` 域名

### 方案 C：Netlify
1. 登录 [https://www.netlify.com](https://www.netlify.com)
2. 拖拽 SPACE 项目文件夹到 Netlify 网站
3. 自动部署，获得域名

---

## 四、后端部署（实现数据互通）

后端负责账号注册、登录和数据同步。必须部署到支持持久化文件存储的平台。

### 推荐：Railway（免费额度足够个人使用）

1. 打开 [https://railway.app](https://railway.app)，用 GitHub 登录
2. 点击 `New Project` → `Deploy from GitHub repo`
3. 选择你的 `space-pwa` 仓库
4. 创建项目后，点击项目进入设置
5. 找到 **Root Directory** 设置，填写 `server`
6. 找到 **Start Command** 或 **Deploy Command**，确保是：
   ```bash
   npm start
   ```
   或
   ```bash
   node index.js
   ```
7. 点击 Deploy
8. 部署成功后，Railway 会给你一个域名，例如：
   ```
   https://space-pwa-production.up.railway.app
   ```
9. 复制这个地址，这就是你的后端地址

### 备选：Render

1. 打开 [https://render.com](https://render.com)，用 GitHub 登录
2. 点击 `New Web Service`
3. 选择你的仓库
4. 填写：
   - Name: `space-pwa-server`
   - Root Directory: `server`
   - Runtime: `Node`
   - Build Command: `npm install`
   - Start Command: `npm start`
5. 选择免费套餐，点击 Create Web Service
6. 部署成功后获得类似 `xxx.onrender.com` 的地址

### ⚠️ 不推荐 Vercel 部署后端

Vercel 的 Serverless 函数文件系统是临时的，每次重启后 `data.json` 会丢失，所以**不适合部署这个后端**。

---

## 五、配置数据互通

1. 打开你部署好的前端网页
2. 点击左上角菜单 → 侧栏底部的 `⚙️ 设置`
3. 找到「云端同步」面板
4. 填入后端地址，例如：
   ```
   https://space-pwa-production.up.railway.app
   ```
5. 点击「注册账号」，输入用户名和密码
6. 注册成功后点击「登录」
7. 点击「立即同步到云端」

之后每次你修改数据，3 秒后会自动同步到云端。

### 多端登录
在手机或另一台电脑上：
1. 打开同一个前端网址
2. 设置 → 云端同步 → 填入同一个后端地址
3. 用同一个账号登录
4. 点击「从云端拉取数据」

这样两台设备的数据就互通了。

---

## 六、完整链路总结

```
[手机浏览器] ←→ [前端网页：Vercel/CloudStudio]
                     ↓
              [后端 API：Railway/Render]
                     ↓
              [data.json 用户数据]

[电脑浏览器] ←→ [同一个前端网页]
                     ↓
              [同一个后端 API]
                     ↓
              [同一个 data.json]
```

每个人注册自己的账号，数据相互隔离，不会串。

---

## 七、常见问题

**Q：前端和后端必须分开部署吗？**
A：是的。前端是静态网页，后端是 Node.js 服务，运行环境不同。

**Q：后端数据安全吗？**
A：密码用 `crypto.scryptSync` 哈希存储，不会明文保存。但不建议存敏感信息。

**Q：免费套餐够用吗？**
A：Railway 和 Render 的免费套餐对个人使用完全够用。

**Q：如何备份数据？**
A：在设置页点击「导出备份」，可以下载 JSON 文件。建议定期导出。

**Q：后端地址填错了怎么办？**
A：重新在设置页修改后端地址，重新登录即可。
