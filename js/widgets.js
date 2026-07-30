// ===== 组件与外部数据获取（全部带 fallback） =====
const Widgets = {
  proxyBase: localStorage.getItem('space_proxy') || '',

  viaProxy(url) {
    const p = this.proxyBase;
    if (!p) return url;
    return p + (p.includes('allorigins') ? encodeURIComponent(url) : url);
  },

  // 带超时的 fetch
  async _fetchTimeout(url, ms) {
    try {
      return await Promise.race([
        fetch(url),
        new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms || 4000))
      ]);
    } catch { return null; }
  },

  // ---- JSONP 通用 ----
  jsonp(url, key) {
    return new Promise((resolve, reject) => {
      const cb = 'jp_' + Math.random().toString(36).slice(2);
      const t = setTimeout(() => { cleanup(); reject(new Error('timeout')); }, 6000);
      function cleanup() { delete window[cb]; script.remove(); clearTimeout(t); }
      window[cb] = (data) => { cleanup(); resolve(data); };
      const script = document.createElement('script');
      script.src = url + (url.indexOf('?') >= 0 ? '&' : '?') + (key || 'cb') + '=' + cb;
      script.onerror = () => { cleanup(); reject(new Error('net')); };
      document.head.appendChild(script);
    });
  },

  // ---- 反查城市（BigDataCloud，免 key、CORS 友好） ----
  async geocode(lat, lon) {
    try {
      const r = await this._fetchTimeout(this.viaProxy(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=zh`));
      if (!r) return null;
      const j = await r.json();
      return j.city || j.locality || j.principalSubdivision || j.countryName || '未知';
    } catch { return null; }
  },

  // ---- 天气（Open-Meteo，免 key） ----
  async weather(lat, lon) {
    const W = { 0:['晴','☀️'],1:['晴朗','🌤️'],2:['多云','⛅'],3:['阴','☁️'],45:['雾','🌫️'],48:['雾凇','🌫️'],
      51:['毛毛雨','🌦️'],53:['小雨','🌦️'],55:['中雨','🌧️'],61:['小雨','🌧️'],63:['中雨','🌧️'],65:['大雨','🌧️'],
      71:['小雪','🌨️'],73:['中雪','🌨️'],75:['大雪','🌨️'],77:['雪粒','🌨️'],80:['阵雨','🌦️'],81:['阵雨','🌧️'],
      82:['强阵雨','⛈️'],85:['阵雪','🌨️'],86:['强阵雪','🌨️'],95:['雷阵雨','⛈️'],96:['雷雨冰雹','⛈️'],99:['强雷暴','⛈️'] };
    try {
      const r = await this._fetchTimeout(this.viaProxy(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code,wind_speed_10m,relative_humidity_2m`));
      if (!r) return { temp: '--', desc: '获取失败', ico: '🌡️', wind: '--', hum: '--' };
      const j = await r.json();
      const c = j.current; const [desc, ico] = W[c.weather_code] || ['未知','🌡️'];
      return { temp: Math.round(c.temperature_2m), desc, ico, wind: Math.round(c.wind_speed_10m), hum: c.relative_humidity_2m };
    } catch { return { temp: '--', desc: '获取失败', ico: '🌡️', wind: '--', hum: '--' }; }
  },

  // ---- 金融指数（东方财富 push2 JSONP） ----
  async finance() {
    const list = [
      { secid: '1.000001', name: '上证指数' }, { secid: '0.399001', name: '深证成指' },
      { secid: '0.399006', name: '创业板指' }, { secid: '1.000300', name: '沪深300' },
      { secid: '0.399005', name: '中小板指' }, { secid: '1.000688', name: '科创50' },
      { secid: '100.HSI', name: '恒生指数' }, { secid: '100.DJIA', name: '道琼斯' },
      { secid: '100.NDX', name: '纳斯达克' }
    ];
    const secids = list.map(i => i.secid).join(',');
    try {
      const j = await this.jsonp(`https://push2.eastmoney.com/api/qt/ulist.np/get?fields=f2,f3,f4,f12,f14&secids=${secids}`);
      const diff = (j.data && j.data.diff) || [];
      return diff.map((d, i) => ({ name: list[i].name, price: d.f2, chg: d.f3 }));
    } catch { return null; }
  },

  // ---- 理财小知识（轮换展示） ----
  financeTips: [
    '坚持定投，平摊成本，时间是散户最好的朋友',
    '只用闲钱理财，永远留足 3-6 个月生活备用金',
    '不要把鸡蛋放在一个篮子里 — 资产配置是免费的午餐',
    '复利是世界第八大奇迹：每月 1000 元，年化 8%，30 年后是 150 万',
    '追涨杀跌是散户亏钱的主因 — 逆向思考，顺向操作',
    '指数基金费率低、透明度高，适合大多数普通投资者',
    '理财先理心：控制消费欲望，比提高收益更重要',
    '定投微笑曲线：下跌是攒份额的好时机，不要停',
    '保险先保大人后保小孩，先保障后理财',
    '紧急备用金放货币基金，随用随取，年化 2% 左右',
    '房产、股票、债券、黄金 — 四类资产相关性低，分散配置降低风险',
    '年化 10% 看似不高，但持续 20 年就是 6.7 倍'
  ],
  financeTip() {
    return this.financeTips[new Date().getDate() % this.financeTips.length];
  },

  // ---- 每日热点（策划的具体帖子，按日期轮换，点击跳转到对应平台） ----
  hotPosts: {
    wb: [
      { platform: '微博', icon: '🔥', tag: '热搜', title: '年轻人流行「公园20分钟效应」', desc: '研究：每天在公园待 20 分钟，压力值明显下降', url: 'https://s.weibo.com/top/summary' },
      { platform: '微博', icon: '🔥', tag: '热搜', title: '打工人带饭成新型社交', desc: '办公室带饭文化兴起，同事互安利低脂食谱', url: 'https://s.weibo.com/top/summary' },
      { platform: '微博', icon: '🔥', tag: '热搜', title: '一周轻断食挑战火了', desc: '营养师科普 5+2 轻断食，附一日食谱', url: 'https://s.weibo.com/top/summary' },
      { platform: '微博', icon: '🔥', tag: '热搜', title: '睡前刷手机为何睡不着', desc: '蓝光抑制褪黑素，建议睡前 1 小时放下手机', url: 'https://s.weibo.com/top/summary' },
      { platform: '微博', icon: '🔥', tag: '热搜', title: '极简主义收纳大法', desc: '断舍离博主分享 30 件该扔的生活杂物', url: 'https://s.weibo.com/top/summary' },
      { platform: '微博', icon: '🔥', tag: '热搜', title: '副业刚需：数字游民生活', desc: '远程工作+旅居，年轻人的新生活方式', url: 'https://s.weibo.com/top/summary' },
      { platform: '微博', icon: '🔥', tag: '热搜', title: '早起打卡第100天变化', desc: '博主分享早起后精力与皮肤改善实录', url: 'https://s.weibo.com/top/summary' },
      { platform: '微博', icon: '🔥', tag: '热搜', title: '通勤路上听什么播客', desc: '网友整理通勤向自我提升播客清单', url: 'https://s.weibo.com/top/summary' }
    ],
    bili: [
      { platform: 'B站', icon: '🎬', tag: '热门视频', title: '30分钟全身燃脂跟练（无器械）', desc: '居家也能练，弹幕都在喊累但有效', url: 'https://www.bilibili.com/v/popular/rank/all' },
      { platform: 'B站', icon: '🎬', tag: '热门视频', title: '沉浸式学习vlog：考研倒数100天', desc: '图书馆+自习室高效节奏记录', url: 'https://www.bilibili.com/v/popular/rank/all' },
      { platform: 'B站', icon: '🎬', tag: '热门视频', title: '手绘入门：画出你的第一行插画', desc: '零基础友好，从线条到上色全流程', url: 'https://www.bilibili.com/v/popular/rank/all' },
      { platform: 'B站', icon: '🎬', tag: '热门视频', title: '一周不重样减脂餐', desc: '好吃不胖，附采购清单与热量表', url: 'https://www.bilibili.com/v/popular/rank/all' },
      { platform: 'B站', icon: '🎬', tag: '热门视频', title: '北欧风小房间改造全记录', desc: '2000 元爆改出租屋，氛围感拉满', url: 'https://www.bilibili.com/v/popular/rank/all' },
      { platform: 'B站', icon: '🎬', tag: '热门视频', title: 'Python自动化办公实战', desc: '用脚本解放双手，打工人必看', url: 'https://www.bilibili.com/v/popular/rank/all' },
      { platform: 'B站', icon: '🎬', tag: '热门视频', title: '治愈系白噪音歌单推荐', desc: '学习/睡眠/冥想背景音合集', url: 'https://www.bilibili.com/v/popular/rank/all' },
      { platform: 'B站', icon: '🎬', tag: '热门视频', title: '读书博主的一年书单', desc: '读完 52 本书后的真心推荐', url: 'https://www.bilibili.com/v/popular/rank/all' }
    ],
    douyin: [
      { platform: '抖音', icon: '🎵', tag: '热榜', title: '5分钟搞定金汤力早餐', desc: '打工人快手早餐教程，点赞破百万', url: 'https://www.douyin.com/hot' },
      { platform: '抖音', icon: '🎵', tag: '热榜', title: '原地踏步也能瘦', desc: '没时间健身？每天15分钟居家燃脂', url: 'https://www.douyin.com/hot' },
      { platform: '抖音', icon: '🎵', tag: '热榜', title: '情侣居家健身挑战', desc: '两个人一起练，趣味又坚持', url: 'https://www.douyin.com/hot' },
      { platform: '抖音', icon: '🎵', tag: '热榜', title: '租房党的10件收纳神器', desc: '几十块让小屋瞬间整洁', url: 'https://www.douyin.com/hot' },
      { platform: '抖音', icon: '🎵', tag: '热榜', title: '学生党平价护肤清单', desc: '百元内搞定基础护肤', url: 'https://www.douyin.com/hot' },
      { platform: '抖音', icon: '🎵', tag: '热榜', title: '通勤穿搭一周不重样', desc: '5 套公式搞定职场穿搭', url: 'https://www.douyin.com/hot' },
      { platform: '抖音', icon: '🎵', tag: '热榜', title: '新手理财第一步：记账', desc: '3 分钟学会用表格管钱', url: 'https://www.douyin.com/hot' },
      { platform: '抖音', icon: '🎵', tag: '热榜', title: '睡前拉伸助眠操', desc: '放松全身，一觉到天亮', url: 'https://www.douyin.com/hot' }
    ],
    baidu: [
      { platform: '百度', icon: '🔍', tag: '热搜', title: '今日天气：冷空气来袭注意保暖', desc: '多地降温，及时添衣防感冒', url: 'https://top.baidu.com/board?tab=realtime' },
      { platform: '百度', icon: '🔍', tag: '热搜', title: '年轻人为什么爱逛菜市场', desc: '治愈感与烟火气成新解压方式', url: 'https://top.baidu.com/board?tab=realtime' },
      { platform: '百度', icon: '🔍', tag: '热搜', title: '如何科学安排一日三餐', desc: '营养师给出三餐时间建议', url: 'https://top.baidu.com/board?tab=realtime' },
      { platform: '百度', icon: '🔍', tag: '热搜', title: '长期熬夜的身体变化', desc: '科普熬夜对免疫与代谢的影响', url: 'https://top.baidu.com/board?tab=realtime' },
      { platform: '百度', icon: '🔍', tag: '热搜', title: '极简生活从记账开始', desc: '理清消费结构，减少冲动支出', url: 'https://top.baidu.com/board?tab=realtime' },
      { platform: '百度', icon: '🔍', tag: '热搜', title: '周末周边游攻略合集', desc: '城市近郊小众目的地推荐', url: 'https://top.baidu.com/board?tab=realtime' },
      { platform: '百度', icon: '🔍', tag: '热搜', title: '防脱发从洗头开始', desc: '正确洗头频率与手法科普', url: 'https://top.baidu.com/board?tab=realtime' },
      { platform: '百度', icon: '🔍', tag: '热搜', title: '成年人必学的时间管理', desc: '番茄工作法+任务拆解法', url: 'https://top.baidu.com/board?tab=realtime' }
    ]
  },
  // 今日热点（按日期轮换，展示 6 条具体帖子）
  todayHotPosts(type) {
    const arr = this.hotPosts[type] || this.hotPosts.wb;
    const n = arr.length;
    const start = (new Date().getDate() - 1) % n;
    return Array.from({ length: Math.min(6, n) }, (_, i) => arr[(start + i) % n]);
  },
  async hotspots(type) {
    return this.todayHotPosts(type);
  },

  // ---- 时髦名言库 ----
  quotes: [
    ['把日子过成粉色的诗。','— SPACE'],
    ['你只管发光，宇宙自会安排相遇。','— 佚名'],
    ['今天也要元气满满地可爱呀！','— 日剧台词'],
    ['所有的努力都不会完全白费。','— 村上春树'],
    ['愿你成为自己的太阳，无需借谁的光。','— 佚名'],
    ['生活明朗，万物可爱，人间值得，未来可期。','— 张兆和'],
    ['种自己的花，爱自己的宇宙。','— 佚名'],
    ['保持热爱，奔赴山海。','— 佚名'],
    ['你做三四月的事，在八九月自有答案。','— 余世存'],
    ['先自沉稳，而后爱人。','— 佚名'],
    ['愿你眼里有光，心中有爱，钱包有钱。','— 当代青年'],
    ['世界那么大，我想去看看。','— 顾少强'],
    ['慢慢来，比较快。','— 佚名'],
    ['余生很贵，请别浪费。','— 佚名'],
    ['愿你历尽千帆，归来仍是少年。','— 苏轼·化用'],
    ['我与我周旋久，宁做我。','— 《世说新语》'],
    ['别慌，月亮也正在大海某处迷茫。','— 佚名'],
    ['去爱，去生活，去受伤。','— 《我的阿勒泰》'],
    ['人生是旷野，不是轨道。','— 佚名'],
    ['允许一切发生，做真实的自己。','— 佚名'],
    ['今天也要好好吃饭，好好睡觉，好好爱自己。','— SPACE'],
    ['你今天真好看。','— 《你今天真好看》'],
    ['山高路远，看世界，也找自己。','— 佚名'],
    ['把喜欢的事做到极致，就是浪漫。','— 佚名'],
    ['万事胜意，岁岁平安。','— 八月长安'],
    ['我们各自努力，最高处见。','— 佚名'],
    ['愿你有前进一寸的勇气，亦有后退一尺的从容。','— 佚名'],
    ['生活不止眼前的苟且，还有诗和远方的田野。','— 高晓松'],
    ['你是一树一树的花开，是燕在梁间呢喃。','— 林徽因'],
    ['心若向阳，无谓悲伤。','— 佚名']
  ],
  quote() {
    const q = this.quotes[new Date().getDate() % this.quotes.length];
    return { text: q[0], author: q[1] };
  },

  // ---- 首页推荐内容（按日期轮换，多平台跳转） ----
  recommends: [
    { platform: '知乎', icon: '💡', tag: '推荐文章', title: '普通人如何建立自己的知识体系', desc: '从碎片信息到系统化管理的实用方法论', url: 'https://www.zhihu.com/hot' },
    { platform: 'B站', icon: '🎬', tag: '推荐视频', title: '自律vlog：我的一天是怎么度过的', desc: '沉浸式记录高效学习与生活的节奏', url: 'https://www.bilibili.com/v/popular/rank/all' },
    { platform: '小红书', icon: '📖', tag: '推荐笔记', title: '手账排版灵感 | 极简风周计划', desc: '零基础也能学会的手账排版技巧', url: 'https://www.xiaohongshu.com/explore' },
    { platform: '微信读书', icon: '📚', tag: '推荐书籍', title: '《微习惯》——每天只做一点点', desc: '用最小的行动撬动最大的改变', url: 'https://weread.qq.com/' },
    { platform: '知乎', icon: '💡', tag: '推荐文章', title: '有哪些值得坚持的小习惯', desc: '高赞回答：这些习惯正在悄悄改变我的人生', url: 'https://www.zhihu.com/hot' },
    { platform: 'B站', icon: '🎬', tag: '推荐视频', title: '零基础手绘入门教程', desc: '30 分钟画出可爱的手绘小插画', url: 'https://www.bilibili.com/v/popular/rank/all' },
    { platform: '小红书', icon: '📖', tag: '推荐笔记', title: '一周不重样的营养早餐', desc: '快手又好吃的早餐做法合集', url: 'https://www.xiaohongshu.com/explore' },
    { platform: '豆瓣', icon: '🎬', tag: '推荐电影', title: '本周高分电影推荐', desc: '口碑与票房齐飞的佳片不容错过', url: 'https://movie.douban.com/explore' },
    { platform: '知乎', icon: '💡', tag: '推荐文章', title: '如何科学地管理个人财务', desc: '从记账到投资的全流程指南', url: 'https://www.zhihu.com/hot' },
    { platform: 'B站', icon: '🎬', tag: '推荐视频', title: '居家运动 20 分钟全身燃脂', desc: '无器械跟练，在家就能出汗', url: 'https://www.bilibili.com/v/popular/rank/all' },
    { platform: '小红书', icon: '📖', tag: '推荐笔记', title: '租房改造 | 小空间收纳神器', desc: '让小房间瞬间整洁的收纳方案', url: 'https://www.xiaohongshu.com/explore' },
    { platform: '微信读书', icon: '📚', tag: '推荐书籍', title: '《原子习惯》——微小改变巨大成果', desc: '四大法则帮你建立好习惯戒掉坏习惯', url: 'https://weread.qq.com/' },
    { platform: '知乎', icon: '💡', tag: '推荐文章', title: '适合独处时做的 50 件小事', desc: '一个人的时光也可以充实而美好', url: 'https://www.zhihu.com/hot' },
    { platform: 'B站', icon: '🎬', tag: '推荐视频', title: '治愈系纯音乐歌单推荐', desc: '学习、工作、睡前必备的背景音乐', url: 'https://www.bilibili.com/v/popular/rank/all' },
    { platform: '小红书', icon: '📖', tag: '推荐笔记', title: '夏日穿搭灵感 | 简约风搭配', desc: '通勤休闲都能驾驭的穿搭公式', url: 'https://www.xiaohongshu.com/explore' },
    { platform: '豆瓣', icon: '🎬', tag: '推荐书籍', title: '豆瓣高分书单 TOP 10', desc: '评分 9.0 以上的必读好书推荐', url: 'https://book.douban.com/explore' },
    { platform: '知乎', icon: '💡', tag: '推荐文章', title: '如何克服拖延症开始行动', desc: '心理学角度拆解拖延的根源与解法', url: 'https://www.zhihu.com/hot' },
    { platform: 'B站', icon: '🎬', tag: '推荐视频', title: '考研复习规划全攻略', desc: '上岸学长学姐的备考经验分享', url: 'https://www.bilibili.com/v/popular/rank/all' },
    { platform: '小红书', icon: '📖', tag: '推荐笔记', title: '旅行攻略 | 冷门绝美目的地', desc: '避开人潮的小众旅行地大盘点', url: 'https://www.xiaohongshu.com/explore' },
    { platform: '微信读书', icon: '📚', tag: '推荐书籍', title: '《被讨厌的勇气》——阿德勒心理学', desc: '一切烦恼都来自人际关系，解法在这里', url: 'https://weread.qq.com/' },
    { platform: '知乎', icon: '💡', tag: '推荐文章', title: '极简生活：如何减少不必要的消费', desc: '断舍离不是扔东西而是重新认识需求', url: 'https://www.zhihu.com/hot' },
    { platform: 'B站', icon: '🎬', tag: '推荐视频', title: 'Python 零基础入门完整教程', desc: '从安装到第一个项目，手把手教学', url: 'https://www.bilibili.com/v/popular/rank/all' },
    { platform: '小红书', icon: '📖', tag: '推荐笔记', title: '家居好物 | 提升幸福感的 10 件小物', desc: '几十块就能提升生活品质的好东西', url: 'https://www.xiaohongshu.com/explore' },
    { platform: '豆瓣', icon: '🎬', tag: '推荐电影', title: '治愈系电影合集', desc: '心情不好时看这些电影会被温暖到', url: 'https://movie.douban.com/explore' },
    { platform: '知乎', icon: '💡', tag: '推荐文章', title: '普通人如何发展副业增加收入', desc: '从技能变现到自媒体的实操路径', url: 'https://www.zhihu.com/hot' },
    { platform: 'B站', icon: '🎬', tag: '推荐视频', title: '手账排版进阶技巧分享', desc: '让你的手账从入门到精致的排版秘诀', url: 'https://www.bilibili.com/v/popular/rank/all' },
    { platform: '小红书', icon: '📖', tag: '推荐笔记', title: '减脂餐食谱 | 好吃不胖的一周搭配', desc: '营养均衡又美味的减脂餐方案', url: 'https://www.xiaohongshu.com/explore' },
    { platform: '微信读书', icon: '📚', tag: '推荐书籍', title: '《非暴力沟通》——好好说话的力量', desc: '用爱的语言化解冲突建立连接', url: 'https://weread.qq.com/' },
    { platform: '知乎', icon: '💡', tag: '推荐文章', title: '如何建立高质量的人际关系', desc: '社交不是技巧而是真诚与边界感', url: 'https://www.zhihu.com/hot' },
    { platform: 'B站', icon: '🎬', tag: '推荐视频', title: 'Vlog ｜ 一人食的治愈日常', desc: '认真对待每一餐的独居生活记录', url: 'https://www.bilibili.com/v/popular/rank/all' },
    { platform: '小红书', icon: '📖', tag: '推荐笔记', title: '读书笔记模板分享', desc: '高效阅读法与读书笔记记录格式', url: 'https://www.xiaohongshu.com/explore' }
  ],
  // 获取今日推荐（按日期轮换，每天 3 条不同内容）
  todayRecommends() {
    const day = new Date().getDate();
    const n = this.recommends.length;
    const idx = (day - 1) * 3 % n;
    return [this.recommends[idx], this.recommends[(idx + 1) % n], this.recommends[(idx + 2) % n]];
  },

  // ---- 周折线图 ----
  renderChart(canvas) {
    const days = last7Days();
    const log = Store.state.dailyLog || {};
    const ex = days.map(d => Number((log[d] && log[d].exercise) || 0));
    const st = days.map(d => Number((log[d] && log[d].study) || 0));
    const sl = days.map(d => Number((log[d] && log[d].sleep) || 0));
    const wt = days.map(d => Math.round((Store.state.diet.water || []).filter(w => w.date === d).reduce((a, w) => a + Number(w.ml || 0), 0) / 250));
    const labels = days.map(d => d.slice(5));
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const grid = isDark ? 'rgba(255,255,255,.08)' : 'rgba(255,111,151,.10)';
    const tick = isDark ? '#c9aec0' : '#8a7286';
    if (window._spaceChart) window._spaceChart.destroy();
    window._spaceChart = new Chart(canvas, {
      type: 'line',
      data: { labels, datasets: [
        { label: '运动(min)', data: ex, borderColor: '#ff6f97', backgroundColor: 'rgba(255,111,151,.12)', tension: .4, fill: true },
        { label: '学习(min)', data: st, borderColor: '#9b6fd6', backgroundColor: 'rgba(155,111,214,.12)', tension: .4, fill: true },
        { label: '睡眠(h)', data: sl, borderColor: '#5aa9ff', backgroundColor: 'rgba(90,169,255,.12)', tension: .4, fill: true },
        { label: '饮水(杯)', data: wt, borderColor: '#1f9d57', backgroundColor: 'rgba(31,157,87,.12)', tension: .4, fill: true }
      ]},
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { labels: { color: tick, usePointStyle: true, boxWidth: 8, font: { size: 11 } } } },
        scales: {
          x: { grid: { color: grid }, ticks: { color: tick, font: { size: 11 } } },
          y: { grid: { color: grid }, ticks: { color: tick, font: { size: 11 } }, beginAtZero: true }
        }
      }
    });
  },

  // ---- 每日推荐饮食（按日期轮换，每天更新） ----
  dietPlans: [
    { breakfast: '燕麦粥 + 水煮蛋 + 蓝莓', lunch: '糙米饭 + 番茄炒蛋 + 蒜蓉西兰花', dinner: '小米粥 + 清蒸鲈鱼 + 凉拌菠菜', tip: '早餐补充优质蛋白，晚餐清淡助眠', kcal: '~1600kcal' },
    { breakfast: '全麦吐司 + 牛油果 + 黑咖啡', lunch: '荞麦面 + 鸡胸肉沙拉 + 紫菜蛋花汤', dinner: '杂粮饭 + 芹菜炒牛肉 + 拌黄瓜', tip: '粗粮替代精米面，增加膳食纤维', kcal: '~1500kcal' },
    { breakfast: '小米粥 + 鸡蛋饼 + 圣女果', lunch: '藜麦饭 + 香煎三文鱼 + 炒时蔬', dinner: '红薯粥 + 白灼虾 + 拌木耳', tip: '深海鱼富含 Omega-3，一周吃 2-3 次', kcal: '~1700kcal' },
    { breakfast: '豆浆 + 全麦包子 + 苹果', lunch: '糙米饭 + 糖醋里脊 + 清炒油麦菜', dinner: '南瓜粥 + 蒸蛋羹 + 凉拌豆芽', tip: '豆制品补充植物蛋白，适合素食日', kcal: '~1550kcal' },
    { breakfast: '酸奶麦片 + 香蕉 + 坚果', lunch: '意面 + 番茄肉酱 + 蔬菜汤', dinner: '杂粮饭 + 麻婆豆腐 + 拌海带丝', tip: '坚果每天一小把，补充好脂肪', kcal: '~1650kcal' },
    { breakfast: '皮蛋瘦肉粥 + 蒸饺 + 橙子', lunch: '米饭 + 宫保鸡丁 + 蛋花汤', dinner: '蔬菜面 + 煎三文鱼 + 拌秋葵', tip: '水果放在早餐或加餐，避免晚上吃太多', kcal: '~1750kcal' },
    { breakfast: '紫薯 + 牛奶 + 水煮蛋', lunch: '糙米饭 + 清蒸排骨 + 蒜蓉生菜', dinner: '杂粮粥 + 香煎鸡胸 + 凉拌胡萝卜', tip: '紫薯富含花青素，抗氧化好帮手', kcal: '~1500kcal' },
    { breakfast: '红枣银耳羹 + 全麦面包 + 葡萄', lunch: '小米饭 + 番茄牛腩 + 炒豆角', dinner: '蔬菜粥 + 虾仁蒸蛋 + 拌芹菜', tip: '银耳补胶质，女生养颜好食材', kcal: '~1600kcal' },
    { breakfast: '杂粮煎饼 + 豆浆 + 猕猴桃', lunch: '藜麦饭 + 香煎鸡腿排 + 烤蔬菜', dinner: '小米粥 + 清蒸鲈鱼 + 凉拌豆腐', tip: '猕猴桃维C含量高，提升免疫力', kcal: '~1650kcal' },
    { breakfast: '南瓜饼 + 热牛奶 + 坚果碎', lunch: '糙米饭 + 青椒肉丝 + 番茄蛋汤', dinner: '红薯 + 蒜蓉虾 + 拌菠菜', tip: '南瓜富含 β-胡萝卜素，护眼明目', kcal: '~1550kcal' },
    { breakfast: '馄饨 + 茶叶蛋 + 小番茄', lunch: '杂粮饭 + 土豆炖牛肉 + 炒青菜', dinner: '蔬菜面片汤 + 鸡丝 + 拌黄瓜', tip: '土豆当主食替代米饭，饱腹感更强', kcal: '~1700kcal' },
    { breakfast: '红薯粥 + 葱花蛋饼 + 蓝莓', lunch: '米饭 + 葱油拌面 + 清炒虾仁', dinner: '杂粮粥 + 蒸排骨 + 拌秋葵', tip: '红薯高纤维低脂，通便排毒', kcal: '~1600kcal' },
    { breakfast: '玉米 + 豆浆 + 苹果', lunch: '糙米饭 + 香菇滑鸡 + 上汤娃娃菜', dinner: '小米粥 + 煎蛋 + 凉拌海带', tip: '玉米富含叶黄素，用眼多的必吃', kcal: '~1500kcal' },
    { breakfast: '杂粮面包 + 牛油果 + 黑咖', lunch: '意面 + 奶油蘑菇汤 + 鸡胸沙拉', dinner: '杂粮饭 + 清蒸鱼 + 蒜蓉西兰花', tip: '牛油果富含好脂肪，适合健身增肌日', kcal: '~1700kcal' },
    { breakfast: '小米南瓜粥 + 鸡蛋 + 橙子', lunch: '藜麦饭 + 糖醋排骨 + 炒油麦菜', dinner: '蔬菜粥 + 虾仁 + 拌木耳', tip: '南瓜小米养胃，适合肠胃不舒服的日子', kcal: '~1550kcal' },
    { breakfast: '全麦三明治 + 热牛奶 + 香蕉', lunch: '糙米饭 + 番茄炒蛋 + 清蒸鲈鱼', dinner: '红薯粥 + 鸡丝 + 拌菠菜', tip: '三明治自己做，控油控盐更健康', kcal: '~1600kcal' },
    { breakfast: '红豆粥 + 茶叶蛋 + 葡萄', lunch: '米饭 + 麻婆豆腐 + 清炒生菜', dinner: '杂粮粥 + 白灼虾 + 拌黄瓜', tip: '红豆利水消肿，适合湿气重的日子', kcal: '~1500kcal' },
    { breakfast: '玉米饼 + 豆浆 + 猕猴桃', lunch: '藜麦饭 + 香煎鸡排 + 番茄汤', dinner: '小米粥 + 蒸蛋羹 + 凉拌胡萝卜', tip: '藜麦是完整蛋白来源，素食者福音', kcal: '~1650kcal' },
    { breakfast: '燕麦牛奶 + 蓝莓 + 坚果', lunch: '糙米饭 + 芹菜牛肉 + 蛋花汤', dinner: '蔬菜面 + 清蒸鱼 + 拌秋葵', tip: '燕麦富含 β-葡聚糖，有助降低胆固醇', kcal: '~1600kcal' },
    { breakfast: '紫薯粥 + 葱花饼 + 圣女果', lunch: '杂粮饭 + 青椒肉丝 + 上汤娃娃菜', dinner: '小米粥 + 虾仁蒸蛋 + 拌芹菜', tip: '彩虹饮食法：每天吃 5 种颜色蔬果', kcal: '~1550kcal' },
    { breakfast: '南瓜小米粥 + 茶叶蛋 + 苹果', lunch: '米饭 + 宫保鸡丁 + 番茄蛋汤', dinner: '杂粮粥 + 清蒸鲈鱼 + 凉拌豆腐', tip: '细嚼慢咽，每口至少嚼 20 下', kcal: '~1650kcal' },
    { breakfast: '全麦吐司 + 牛油果 + 黑咖', lunch: '意面 + 鸡胸沙拉 + 蘑菇汤', dinner: '杂粮饭 + 麻婆豆腐 + 拌海带', tip: '咖啡在上午喝，不影响夜间睡眠', kcal: '~1500kcal' },
    { breakfast: '杂粮煎饼 + 豆浆 + 香蕉', lunch: '藜麦饭 + 香煎三文鱼 + 烤蔬菜', dinner: '蔬菜粥 + 蒸蛋 + 拌菠菜', tip: '每餐七分饱，给消化系统留空间', kcal: '~1600kcal' },
    { breakfast: '红薯 + 牛奶 + 水煮蛋 + 蓝莓', lunch: '糙米饭 + 糖醋里脊 + 清炒西兰花', dinner: '小米粥 + 白灼虾 + 拌黄瓜', tip: '早餐吃水果比晚餐吃吸收更好', kcal: '~1700kcal' },
    { breakfast: '玉米 + 豆浆 + 坚果 + 橙子', lunch: '米饭 + 土豆炖牛肉 + 蒜蓉生菜', dinner: '蔬菜面片汤 + 鸡丝 + 拌木耳', tip: '坚果选原味无盐的，更健康', kcal: '~1550kcal' },
    { breakfast: '小米粥 + 鸡蛋饼 + 圣女果', lunch: '糙米饭 + 清蒸排骨 + 上汤娃娃菜', dinner: '杂粮粥 + 煎三文鱼 + 拌秋葵', tip: '晚餐在 7 点前吃完，给身体 3 小时消化', kcal: '~1650kcal' },
    { breakfast: '燕麦粥 + 牛油果 + 黑咖啡', lunch: '藜麦饭 + 番茄炒蛋 + 清炒虾仁', dinner: '红薯 + 蒸蛋羹 + 凉拌菠菜', tip: '少油少盐少糖，多蒸煮少煎炸', kcal: '~1500kcal' },
    { breakfast: '全麦包子 + 热牛奶 + 葡萄', lunch: '杂粮饭 + 香煎鸡排 + 番茄蛋汤', dinner: '小米粥 + 清蒸鲈鱼 + 拌芹菜', tip: '每口饭嚼 20-30 下，帮助消化吸收', kcal: '~1600kcal' },
    { breakfast: '南瓜饼 + 豆浆 + 猕猴桃', lunch: '米饭 + 芹菜牛肉 + 蛋花汤', dinner: '蔬菜面 + 白灼虾 + 凉拌海带', tip: '吃饭时不看手机，专注享受食物', kcal: '~1550kcal' },
    { breakfast: '紫薯 + 牛奶 + 鸡蛋 + 苹果', lunch: '糙米饭 + 宫保鸡丁 + 清炒油麦菜', dinner: '杂粮粥 + 蒜蓉虾 + 拌胡萝卜', tip: '主食粗细搭配，精米和粗粮各一半', kcal: '~1650kcal' },
    { breakfast: '红豆粥 + 全麦吐司 + 蓝莓', lunch: '藜麦饭 + 番茄牛腩 + 炒豆角', dinner: '小米粥 + 蒸蛋 + 凉拌豆腐', tip: '每天至少喝 8 杯水，小口慢饮', kcal: '~1600kcal' }
  ],
  // 获取今日推荐饮食（按日期轮换）
  todayDiet() {
    return this.dietPlans[(new Date().getDate() - 1) % this.dietPlans.length];
  }
};
window.Widgets = Widgets;
