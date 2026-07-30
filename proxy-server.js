// ===== 本地 CORS 代理（Mac 用户可选）=====
// 用法：node proxy-server.js
// 然后 SPACE 设置页填入代理地址 http://localhost:3456
// 作用：转发天气/热搜/金融等请求，绕过浏览器 CORS 限制
const http = require('http');
const https = require('https');
const url = require('url');

const PORT = 3456;

const server = http.createServer((req, res) => {
  const q = url.parse(req.url, true);
  const target = q.query.url;
  if (!target || !/^https?:\/\//.test(target)) {
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: '缺少 ?url= 参数' }));
    return;
  }
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

  const proto = target.startsWith('https') ? https : http;
  const clientReq = proto.request(target, { method: req.method, headers: { 'User-Agent': 'SPACE-Proxy/1.0' } }, (clientRes) => {
    res.writeHead(clientRes.statusCode, clientRes.headers);
    clientRes.pipe(res);
  });
  clientReq.on('error', (e) => { res.writeHead(502); res.end(JSON.stringify({ error: e.message })); });
  req.pipe(clientReq);
});

server.listen(PORT, () => console.log(`SPACE 代理已启动：http://localhost:${PORT}?url=https://...`));
