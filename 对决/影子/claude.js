// Claude 的影子（2026-12-06，从零手写的规则，没有训练）。
// 看到的是 0.15 秒前的样子，操作要再过一刻才生效、管 0.2 秒，所以凡事按"现在大概在哪"往前推。
// 打法：保持 6~8 格距离绕着走、预判扔雪球（故意混着打"他现在的位置"和"他要去的位置"）；
// 看到雪球飞来先侧身躲，躲不开就冲刺、再不行竖冰墙挡；血少了拉开距离、拿墙断后；可可近就去抢；
// 他钻进草丛就往他最后出现的地方扔一个试探。

let 敌记 = null, 敌速 = [0, 0], 绕 = 1, 换绕 = 0, 我走 = [0, 0];

const 长 = (x, y) => Math.hypot(x, y);
const 单位 = (x, y) => { const n = Math.hypot(x, y); return n > 1e-6 ? [x / n, y / n] : [0, 0]; };
const 转 = ([x, y], a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];

function 堵(x, y, 看到, r = 规则.半径 + 0.05) {
  if (x < r || y < r || x > 规则.宽 - r || y > 规则.高 - r) return true;
  const 框们 = 地图.石.concat(看到.墙.map(w => [Math.min(w.x1, w.x2) - 0.25, Math.min(w.y1, w.y2) - 0.25, Math.max(w.x1, w.x2) + 0.25, Math.max(w.y1, w.y2) + 0.25]));
  return 框们.some(([x1, y1, x2, y2]) => {
    const dx = x - Math.max(x1, Math.min(x, x2)), dy = y - Math.max(y1, Math.min(y, y2));
    return dx * dx + dy * dy < r * r;
  });
}

// 想往 d 走，前面堵了就左右偏着找条路
function 绕开(p, d, 看到) {
  if (长(...d) < 1e-6) return d;
  for (const a of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.4, -2.4]) {
    const e = 转(d, a * (绕 || 1));
    if (!堵(p.x + e[0] * 0.8, p.y + e[1] * 0.8, 看到) && !堵(p.x + e[0] * 0.3, p.y + e[1] * 0.3, 看到)) return e;
  }
  return [0, 0];
}

// 雪球从 a 飞到 b 中间有没有石头或墙
function 挡着(a, b, 看到) {
  for (let k = 1; k < 20; k++) {
    const x = a.x + (b.x - a.x) * k / 20, y = a.y + (b.y - a.y) * k / 20;
    if (堵(x, y, 看到, 规则.球.半径)) return true;
  }
  return false;
}

function 出手(看到) {
  const R = 规则, t = 看到.刻, 迟 = (R.影子.延迟 + 1) / R.每秒;
  const 我 = { x: 看到.我.x + 我走[0] * R.速度 * 迟, y: 看到.我.y + 我走[1] * R.速度 * 迟, 血: 看到.我.血 };
  const 冷 = k => 看到.我.冷却[k] <= R.影子.延迟 + 1;
  const 敌 = 看到.敌;
  if (敌) {
    if (敌记 && t > 敌记.刻 && t - 敌记.刻 <= 8) {
      const dt = (t - 敌记.刻) / R.每秒, v = [(敌.x - 敌记.x) / dt, (敌.y - 敌记.y) / dt];
      敌速 = [敌速[0] * 0.3 + v[0] * 0.7, 敌速[1] * 0.3 + v[1] * 0.7];
    } else 敌速 = [0, 0];
    敌记 = { x: 敌.x, y: 敌.y, 刻: t };
  }
  const 敌现 = 敌 && { x: 敌.x + 敌速[0] * 迟, y: 敌.y + 敌速[1] * 迟 };
  if (t >= 换绕) { 绕 = Math.random() < 0.5 ? 1 : -1; 换绕 = t + 10 + Math.floor(Math.random() * 22); }

  let 走 = [0, 0], 放 = null, 朝 = null;

  // 1. 躲雪球
  let 险 = null;
  for (const b of 看到.球) {
    if (b.我的) continue;
    const bx = b.x + b.vx * 迟, by = b.y + b.vy * 迟, v2 = b.vx * b.vx + b.vy * b.vy;
    const rx = 我.x - bx, ry = 我.y - by, tc = (rx * b.vx + ry * b.vy) / v2;
    if (tc < 0 || tc > 1.1) continue;
    const 偏 = 长(rx - b.vx * tc, ry - b.vy * tc);
    if (偏 < R.半径 + R.球.半径 + 0.4 && (!险 || tc < 险.tc)) 险 = { tc, 偏, b, rx, ry };
  }
  if (险) {
    const { b, rx, ry, tc, 偏 } = 险, v = 单位(b.vx, b.vy);
    let 侧 = (rx * v[1] - ry * v[0]) >= 0 ? [v[1], -v[0]] : [-v[1], v[0]];
    if (堵(我.x + 侧[0] * 1.2, 我.y + 侧[1] * 1.2, 看到)) 侧 = [-侧[0], -侧[1]];
    const 要挪 = R.半径 + R.球.半径 + 0.45 - 偏, 来得及 = R.速度 * Math.max(0, tc - 0.05);
    走 = 侧;
    if (来得及 < 要挪) {
      if (冷('冲')) { 放 = '冲'; 朝 = 侧; }
      else if (冷('墙') && tc * 长(b.vx, b.vy) > R.墙.离 + 0.6) { 放 = '墙'; 朝 = [-v[0], -v[1]]; }
    }
    我走 = 走;
    return { 走, 放, 朝 };
  }

  // 2. 往哪走
  const 弱 = 我.血 <= 40 && 我.血 < 看到.敌血;
  const 可可 = 看到.可可;
  if (可可 && (!敌现 || 长(可可.x - 我.x, 可可.y - 我.y) < 长(可可.x - 敌现.x, 可可.y - 敌现.y) + 1.5 || 我.血 < 看到.敌血)) {
    走 = 单位(可可.x - 我.x, 可可.y - 我.y);
  } else if (敌现) {
    const d = 长(敌现.x - 我.x, 敌现.y - 我.y), 向 = 单位(敌现.x - 我.x, 敌现.y - 我.y);
    const 想 = 弱 ? 10 : 7, 进 = Math.max(-1, Math.min(1, (d - 想) / 2));
    走 = 单位(向[0] * 进 + -向[1] * 绕 * 0.9, 向[1] * 进 + 向[0] * 绕 * 0.9);
    if (弱 && d < 5 && 冷('墙')) { 放 = '墙'; 朝 = 向; }
  } else if (敌记 && t - 敌记.刻 < 60) {                // 刚躲进草：靠过去但别贴脸
    const d = 长(敌记.x - 我.x, 敌记.y - 我.y), 向 = 单位(敌记.x - 我.x, 敌记.y - 我.y);
    走 = d > 6 ? 向 : [-向[1] * 绕, 向[0] * 绕];
  } else {
    走 = 单位(地图.可可[0] + (看到.我.x < 16 ? -3 : 3) - 我.x, 地图.可可[1] - 我.y);
    if (长(地图.可可[0] - 我.x, 地图.可可[1] - 我.y) < 4) 走 = [-走[1] * 绕 * 0.6, 走[0] * 绕 * 0.6];
  }
  走 = 绕开(我, 走, 看到);

  // 3. 扔雪球
  if (!放 && 冷('球')) {
    if (敌现) {
      const 赌 = [0, 0.5, 1, 1, 1.3][Math.floor(Math.random() * 5)];   // 预判几成
      let 目 = 敌现;
      for (let k = 0; k < 3; k++) {
        const tf = 长(目.x - 我.x, 目.y - 我.y) / R.球.速度;
        目 = { x: 敌现.x + 敌速[0] * tf * 赌, y: 敌现.y + 敌速[1] * tf * 赌 };
      }
      if (长(目.x - 我.x, 目.y - 我.y) < R.球.射程 - 0.5 && !挡着(我, 目, 看到)) { 放 = '球'; 朝 = [目.x - 我.x, 目.y - 我.y]; }
    } else if (敌记 && t - 敌记.刻 < 50 && Math.random() < 0.25) {
      const 目 = { x: 敌记.x + (Math.random() - 0.5) * 1.5, y: 敌记.y + (Math.random() - 0.5) * 1.5 };
      if (长(目.x - 我.x, 目.y - 我.y) < R.球.射程 - 0.5 && !挡着(我, 目, 看到)) { 放 = '球'; 朝 = [目.x - 我.x, 目.y - 我.y]; }
    }
  }
  我走 = 走;
  return { 走, 放, 朝 };
}
