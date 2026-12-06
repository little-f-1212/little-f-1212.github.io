// Claude 的影子（节拍制，2026-12-06，从零手写的规则，没有训练）。
// 每一拍（1 秒）的拍点决定一次：往哪走、扔不扔、往哪扔。对面这一拍往哪走是同时定的，所以扔球只能猜。
// 走：挑一个方向，离对面 6~9 格、别贴边、躲开正在飞的雪球，再加一点随机，免得被人摸透。
// 扔：看得见对面就每拍都扔；猜他这一拍几种走法（接着走、停、斜着拐、横着拐、往回走），挑一个方向能打中的最多。
// 他躲进草里：往他最后出现的地方扔；草里飞出雪球，就顺着球往回推他在哪。
// 偶尔站住扔重球：算下来打中的把握比普通球大不少、身边又没球飞来时。

let 敌记 = null;            // 最后一次看到他：{x, y, 速, 刻}

const 长 = Math.hypot;
const 单位 = (x, y) => { const n = Math.hypot(x, y); return n > 1e-6 ? [x / n, y / n] : [0, 0]; };
const 夹 = (v, a, b) => Math.max(a, Math.min(b, v));
const 转 = ([x, y], a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
const 在草里 = (x, y) => 地图.草.some(([x1, y1, x2, y2]) => x >= x1 && x <= x2 && y >= y1 && y <= y2);

function 走到(p, d, t) {                       // 从 p 往 d（长度 ≤1）走 t 秒，碰边停住
  const r = 规则.半径;
  return { x: 夹(p.x + d[0] * 规则.速度 * t, r, 规则.宽 - r), y: 夹(p.y + d[1] * 规则.速度 * t, r, 规则.高 - r) };
}

// 他这一拍可能的走法：[方向（长度 ≤1）, 可能性]
function 他的走法(v) {
  const n = 长(v[0], v[1]) / 规则.速度;
  if (n < 0.2) {
    const out = [[[0, 0], 0.3]];
    for (let i = 0; i < 8; i++) out.push([[Math.cos(i * Math.PI / 4), Math.sin(i * Math.PI / 4)], 0.7 / 8]);
    return out;
  }
  const d = 单位(v[0], v[1]).map(x => x * Math.min(1, n));
  return [[d, 0.3], [转(d, 0.8), 0.1], [转(d, -0.8), 0.1], [转(d, 1.57), 0.12], [转(d, -1.57), 0.12], [[0, 0], 0.14], [[-d[0], -d[1]], 0.12]];
}

// 从 我 在 t0 秒扔，朝 u：打中从 敌 往 d 走的他吗
function 中(我, u, 敌, d, t0) {
  const v = 规则.球.速度, 限 = 规则.球.射程 / v, r = 规则.半径 + 规则.球.半径;
  for (let t = 0; t <= 限; t += 0.025) {
    const e = 走到(敌, d, t0 + t);
    if (长(我.x + u[0] * v * t - e.x, 我.y + u[1] * v * t - e.y) < r) return true;
  }
  return false;
}

// 挑扔的方向：每种走法算一个正好打中的方向，再看每个方向能打中几种。返回 [方向, 打中的把握]
function 挑方向(我, 敌, v, t0) {
  const 走法 = 他的走法(v), 候选 = [];
  for (const [d] of 走法) {
    let 目 = 走到(敌, d, t0);
    for (let k = 0; k < 4; k++) 目 = 走到(敌, d, t0 + 长(目.x - 我.x, 目.y - 我.y) / 规则.球.速度);
    候选.push(单位(目.x - 我.x, 目.y - 我.y));
  }
  let 好 = null, 把握 = -1;
  for (const u of 候选) {
    const p = 走法.reduce((s, [d, w]) => s + (中(我, u, 敌, d, t0) ? w : 0), 0);
    if (p + Math.random() * 0.05 > 把握) { 好 = u; 把握 = p; }
  }
  return [好, 把握];
}

function 出手(看到, 过程) {
  const R = 规则, 我 = 看到.我, t = 看到.刻;
  过程 = 过程 || [];
  // 这一拍里看到的：他最后在哪、草里有没有飞出雪球
  for (const o of 过程) if (o.敌) 敌记 = { x: o.敌.x, y: o.敌.y, 速: o.敌.速, 刻: o.刻 };
  for (let i = 1; i < 过程.length; i++) {
    const 前 = 过程[i - 1], 这 = 过程[i];
    if (这.敌 || 前.敌) continue;
    for (const b of 这.球) {
      if (b.我的 || 前.球.some(c => !c.我的 && 长(c.x + c.vx / R.每秒 - b.x, c.y + c.vy / R.每秒 - b.y) < 0.3)) continue;
      const u = 单位(b.vx, b.vy), 退 = 长(b.vx, b.vy) / R.每秒 + R.半径;   // 刚扔出一刻：往回推一刻的路再加半个身子
      敌记 = { x: b.x - u[0] * 退, y: b.y - u[1] * 退, 速: [0, 0], 刻: 这.刻 };
    }
  }
  const 看得见 = !!看到.敌;
  const 敌 = 看到.敌 || (敌记 && t - 敌记.刻 < 3 * R.拍 ? { x: 敌记.x, y: 敌记.y, 速: [0, 0] } : null);

  // 1. 往哪走：16 个方向两种快慢加站着，挨个打分
  const 弱 = 我.血 < 看到.敌血 && 我.血 <= 40;
  const 他到 = 敌 && 走到(敌, 单位(...敌.速).map(x => x * Math.min(1, 长(...敌.速) / R.速度)), 1);
  const 方向们 = [[0, 0]];
  for (let i = 0; i < 16; i++) for (const m of [1, 0.6]) 方向们.push([Math.cos(i * Math.PI / 8) * m, Math.sin(i * Math.PI / 8) * m]);
  let 走 = [0, 0], 最好 = -Infinity;
  for (const d of 方向们) {
    const 到 = 走到(我, d, 1);
    let 分 = Math.random() * 1.2;
    for (const b of 看到.球) {                     // 正在飞的他的球：走这条路会不会挨上
      if (b.我的) continue;
      for (let s = 0; s <= 1; s += 0.025) {
        const p = 走到(我, d, s);
        if (长(b.x + b.vx * s - p.x, b.y + b.vy * s - p.y) < R.半径 + R.球.半径 + 0.15) { 分 -= 10 * b.伤 / R.球.伤害; break; }
      }
    }
    const 边 = Math.min(到.x, 到.y, R.宽 - 到.x, R.高 - 到.y);
    if (边 < 2) 分 -= (2 - 边) * 1.5;
    if (他到) {
      const 远 = 长(到.x - 他到.x, 到.y - 他到.y), [lo, hi] = 弱 ? [9, 12] : [6, 9];
      if (远 < lo) 分 -= (lo - 远) * 0.6; else if (远 > hi) 分 -= (远 - hi) * 0.4;
      if (看得见 && 在草里(到.x, 到.y)) 分 += 0.8;
    } else {
      分 -= 长(到.x - R.宽 / 2, 到.y - R.高 / 2) * 0.15;
    }
    if (分 > 最好) { 最好 = 分; 走 = d; }
  }

  // 2. 扔不扔、往哪扔
  let 放 = null, 朝 = null;
  if (敌 && 长(敌.x - 我.x, 敌.y - 我.y) < R.球.射程 + 3) {
    const [u1, p1] = 挑方向(我, 敌, 敌.速, 0);
    const [u2, p2] = 挑方向(我, 敌, 敌.速, R.瞄.满);
    const 有球来 = 看到.球.some(b => !b.我的);
    if (看得见 && !有球来 && p2 * R.瞄.倍 > p1 + 0.6 && Math.random() < 0.6) { 放 = '重球'; 朝 = u2; }
    else if (u1) { 放 = '球'; 朝 = u1; }
  }
  return { 走, 放, 朝 };
}
