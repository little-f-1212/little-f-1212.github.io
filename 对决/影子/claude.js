// Claude 的影子 v2（同时回合制，2026-12-06，从零手写，没有训练）。
// 每一拍双方同时定，其实就是一局"猜拳"：我往哪躲 对 他往哪扔，我往哪扔 对 他往哪躲。
// 1. 猜拳按博弈的最优混合策略出（小矩阵上跑乘法权重迭代求均衡），每拍随机抽一个，读不出套路。
// 2. 一边打一边记他这一局的习惯：走位（相对"朝我"和"他上一拍的方向"）、瞄准（他扔的球是冲着我哪种走法去的）。
//    记得越多，越按他的习惯打；剩下的部分仍按"他会挑最针对我的"算，所以被反着骗也亏不了多少。
// 3. 选重球：这一拍站住，算进"站着更容易挨打"的代价。
// 4. 站位：领先就贴近换血（换到底他先没血），落后或平就在 5~8.5 格周旋；躲正在飞的球；别贴边；草里加分。
// 打不打得中都是照引擎一刻一刻模拟的（谁先挪、雪球每刻两小步、碰边停）。

const R = 规则, 长 = Math.hypot, 圆周 = Math.PI * 2;
const 半 = R.半径, 碰距 = R.半径 + R.球.半径, 格每刻 = R.速度 / R.每秒, 球每半刻 = R.球.速度 / R.每秒 / 2;
const 重迟 = Math.round(R.瞄.满 * R.每秒);
const 单位 = (x, y) => { const n = 长(x, y); return n > 1e-6 ? [x / n, y / n] : [0, 0]; };
const 转 = ([x, y], a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
const 角 = ([x, y]) => Math.atan2(y, x);
const 在草里 = (x, y) => 地图.草.some(([x1, y1, x2, y2]) => x >= x1 && x <= x2 && y >= y1 && y <= y2);

// 走法（相对某个朝向）：0 站着，1~16 全速 16 个方向，17~24 半速 8 个方向
const 走法 = [[0, 0]];
for (let i = 0; i < 16; i++) 走法.push([Math.cos(i * 圆周 / 16), Math.sin(i * 圆周 / 16)]);
for (let i = 0; i < 8; i++) 走法.push([0.5 * Math.cos(i * 圆周 / 8), 0.5 * Math.sin(i * 圆周 / 8)]);
const N = 走法.length;
function 归类(w, 朝向) {                       // 一个走的向量（长度按速度算）在这个朝向下算哪一类
  const n = 长(w[0], w[1]);
  if (n < 0.25) return 0;
  const a = ((角(w) - 朝向) % 圆周 + 圆周) % 圆周;
  return n > 0.75 ? 1 + Math.round(a / (圆周 / 16)) % 16 : 17 + Math.round(a / (圆周 / 8)) % 8;
}

// ---------- 照引擎模拟 ----------
function 挪一刻(p, w) {
  const nx = p.x + w[0] * 格每刻; if (nx >= 半 && nx <= R.宽 - 半) p.x = nx;
  const ny = p.y + w[1] * 格每刻; if (ny >= 半 && ny <= R.高 - 半) p.y = ny;
}
function 走后(p, w, 刻) { const q = { x: p.x, y: p.y }; for (let k = 0; k < 刻; k++) 挪一刻(q, w); return q; }
// 雪球（位置 bx,by，方向 u，还能飞 剩 格）打不打得中 从 E 按 w 走、先走 先 刻的人
function 撞(bx, by, u, 剩, E, w, 先) {
  const e = 走后(E, w, 先);
  for (let k = 0; k < 24; k++) {
    挪一刻(e, w);
    for (let h = 0; h < 2; h++) {
      bx += u[0] * 球每半刻; by += u[1] * 球每半刻; 剩 -= 球每半刻;
      if (长(e.x - bx, e.y - by) < 碰距) return true;
      if (剩 <= 0 || bx < 0 || by < 0 || bx > R.宽 || by > R.高) return false;
    }
  }
  return false;
}
const 中 = (P, u, E, w, 迟) => 撞(P.x + u[0] * 半, P.y + u[1] * 半, u, R.球.射程, E, w, 迟);
// 从 P 在第 迟 刻扔，正好迎上 从 E 按 w 走的他的方向
function 提前量(P, E, w, 迟) {
  const e = 走后(E, w, 迟); let 好 = [e.x - P.x, e.y - P.y], 差 = Infinity;
  for (let n = 1; n <= 12; n++) {
    挪一刻(e, w);
    const d = 长(e.x - P.x, e.y - P.y), c = Math.abs(d - (半 + n * 2 * 球每半刻));
    if (c < 差) { 差 = c; 好 = [e.x - P.x, e.y - P.y]; }
  }
  return 单位(...好);
}

// ---------- 零和小矩阵：行（我）求大，列（他）求小。他有 λ 的比例照 先验 出，其余自由挑最针对我的 ----------
function 解(A, 先验, λ, T = 300) {
  const m = A.length, n = A[0].length;
  let lo = Infinity, hi = -Infinity;
  for (const r of A) for (const a of r) { if (a < lo) lo = a; if (a > hi) hi = a; }
  const S = hi - lo || 1, ηx = Math.sqrt(8 * Math.log(m) / T), ηy = Math.sqrt(8 * Math.log(n) / T);
  let x = Array(m).fill(1 / m), y = Array(n).fill(1 / n);
  const xs = Array(m).fill(0), ys = Array(n).fill(0);
  for (let t = 0; t < T; t++) {
    const yy = 先验 ? y.map((v, j) => (1 - λ) * v + λ * 先验[j]) : y;
    const 行 = A.map(r => r.reduce((s, a, j) => s + a * yy[j], 0));
    const 列 = Array(n).fill(0);
    for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) 列[j] += x[i] * A[i][j];
    for (let i = 0; i < m; i++) xs[i] += x[i];
    for (let j = 0; j < n; j++) ys[j] += yy[j];
    x = x.map((v, i) => v * Math.exp(ηx * (行[i] - lo) / S)); const sx = x.reduce((a, b) => a + b); x = x.map(v => v / sx);
    y = y.map((v, j) => v * Math.exp(-ηy * (列[j] - lo) / S)); const sy = y.reduce((a, b) => a + b); y = y.map(v => v / sy);
  }
  const X = xs.map(v => v / T), Y = ys.map(v => v / T);
  let 值 = 0; for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) 值 += X[i] * A[i][j] * Y[j];
  return [X, Y, 值];
}
function 抽(p) {                                  // 按概率抽，太小的不要
  const q = p.map(v => v < 0.02 ? 0 : v), s = q.reduce((a, b) => a + b);
  let r = Math.random() * s;
  for (let i = 0; i < q.length; i++) { r -= q[i]; if (r <= 0) return i; }
  return q.length - 1;
}
const 归一 = a => { const s = a.reduce((x, y) => x + y); return a.map(v => v / s); };

// ---------- 一局里记的东西 ----------
const 他走1 = Array(N).fill(1);                  // 他的走法，相对"他朝我"的方向
const 他走2 = Array(N).fill(1);                  // 他的走法，相对他上一拍的方向
const 他瞄 = Array(N).fill(0.5); 他瞄[0] += 2; 他瞄[1] += 2; 他瞄[17] += 2;   // 他扔的球冲着我哪种走法（相对我上一拍的方向）；先猜他爱用自动瞄准
let 见走 = 0, 见扔 = 0, 上拍 = null, 敌记 = null;
const 记 = (表, i) => { for (let k = 0; k < N; k++) 表[k] *= 0.93; 表[i] += 1; };

function 复盘(看到, 过程) {                       // 上一拍他怎么走的、怎么扔的
  for (const o of 过程) if (o.敌) 敌记 = { x: o.敌.x, y: o.敌.y, 速: o.敌.速, 刻: o.刻 };
  let 扔 = null;
  for (let i = 0; i < 过程.length; i++) for (const b of 过程[i].球) {
    if (b.我的 || b.剩 < R.球.射程 - 2 * 球每半刻 - 1e-6) continue;   // 刚扔出一刻的球
    const u = 单位(b.vx, b.vy), 起 = { x: b.x - u[0] * (半 + 2 * 球每半刻), y: b.y - u[1] * (半 + 2 * 球每半刻) };
    if (!扔) 扔 = { u, 起, 迟: i };
    if (!过程[i].敌) 敌记 = { x: 起.x, y: 起.y, 速: [0, 0], 刻: 过程[i].刻 };   // 草里飞出来的：顺着球推他在哪
  }
  if (!上拍) return;
  if (上拍.敌 && 看到.敌) {
    const w = [(看到.敌.x - 上拍.敌.x) / R.速度, (看到.敌.y - 上拍.敌.y) / R.速度];
    记(他走1, 归类(w, 上拍.φ1)); 记(他走2, 归类(w, 上拍.φ2)); 见走++;
  }
  if (扔) {
    const 迟 = 扔.迟 >= 重迟 ? 重迟 : 0;
    let 好 = 0, 差 = Infinity;
    for (let c = 0; c < N; c++) {
      const u = 提前量(扔.起, 上拍.我, 转(走法[c], 上拍.ψ), 迟), d = Math.abs(Math.atan2(u[0] * 扔.u[1] - u[1] * 扔.u[0], u[0] * 扔.u[0] + u[1] * 扔.u[1]));
      if (d < 差) { 差 = d; 好 = c; }
    }
    记(他瞄, 好); 见扔++;
  }
}

function 出手(看到, 过程) {
  过程 = 过程 || [];
  复盘(看到, 过程);
  const 我 = 看到.我, t = 看到.刻;
  const 敌 = 看到.敌 || (敌记 && t - 敌记.刻 < 3 * R.拍 ? { x: 敌记.x, y: 敌记.y, 速: [0, 0] } : null);
  const 我速 = [我.速[0] / R.速度, 我.速[1] / R.速度];
  const ψ = 长(...我速) > 0.25 ? 角(我速) : 敌 ? 角([我.x - 敌.x, 我.y - 敌.y]) : 0;     // 我的走法按我上一拍的方向排
  const 我走 = 走法.map(w => 转(w, ψ));

  // 站位分（按 HP 算）：正在飞的球、离他多远、边、草
  const 领先 = 我.血 > 看到.敌血;
  const 位置分 = w => {
    const 到 = 走后(我, w, R.拍);
    let 分 = Math.random() * 0.5;
    for (const b of 看到.球) if (!b.我的 && 撞(b.x, b.y, 单位(b.vx, b.vy), b.剩, 我, w, 0)) 分 -= b.伤;
    const 边 = Math.min(到.x, 到.y, R.宽 - 到.x, R.高 - 到.y);
    if (边 < 2) 分 -= (2 - 边) * 3;
    if (敌) {
      const 他到 = 走后(敌, [敌.速[0] / R.速度 * 0.5, 敌.速[1] / R.速度 * 0.5], R.拍);
      const d = 长(到.x - 他到.x, 到.y - 他到.y), [lo, hi] = 领先 ? [2, 5] : [5, 8.5];
      if (d < lo) 分 -= (lo - d) * 1.5; else if (d > hi) 分 -= (d - hi) * 1.2;
      if (在草里(到.x, 到.y)) 分 += 3;
    } else {
      分 -= 长(到.x - R.宽 / 2, 到.y - R.高 / 2) * 0.3;
      if (在草里(到.x, 到.y)) 分 += 2;
    }
    return 分;
  };
  if (!敌) { let b = 0, s = -Infinity; 我走.forEach((w, i) => { const v = 位置分(w); if (v > s) { s = v; b = i; } }); return { 走: 我走[b], 放: null, 朝: null }; }

  // 他的走法按他上一拍的方向排；他的习惯换算成这些走法的可能性
  const 他速 = [敌.速[0] / R.速度, 敌.速[1] / R.速度];
  const φ1 = 角([我.x - 敌.x, 我.y - 敌.y]), φ2 = 长(...他速) > 0.25 ? 角(他速) : φ1;
  const 他走 = 走法.map(w => 转(w, φ2));
  const 习惯 = 归一(他走.map(w => 他走1[归类(w, φ1)] * 他走2[归类(w, φ2)]));
  const λ走 = Math.min(0.6, 见走 / (见走 + 6)), λ瞄 = Math.min(0.6, 见扔 / (见扔 + 6));

  // 我扔：瞄准 他每种走法的提前量 对 他的走法
  const 扔局 = 迟 => {
    const 瞄 = 他走.map(w => 提前量(我, 敌, w, 迟));
    const A = 瞄.map(u => 他走.map(w => 中(我, u, 敌, w, 迟) ? 1 : 0));
    const [X, , 值] = 解(A, 习惯, λ走);
    return { 瞄, X, 值 };
  };
  const 普 = 扔局(0), 重 = 扔局(重迟);

  // 我躲：我的走法（加一行"站住扔重球"）对 他瞄我每种走法的提前量
  const 隐 = 我.在草里 ? 0.5 : 1;                 // 我在草里他看不见，只能蒙
  const 他瞄的 = 我走.map(w => 提前量(敌, 我, w, 0));
  const 行们 = 我走.map((w, i) => ({ w, i, 重: false })).concat([{ w: 我走[0], i: 0, 重: true }]);
  const 分们 = 我走.map(w => 位置分(w));
  const A = 行们.map(r => 他瞄的.map(u => 分们[r.i] - R.球.伤害 * 隐 * (中(敌, u, 我, r.w, 0) ? 1 : 0)
    + (r.重 ? R.球.伤害 * R.瞄.倍 * 重.值 : R.球.伤害 * 普.值)));
  const [X] = 解(A, 归一(他瞄.slice()), λ瞄);
  const 选 = 行们[抽(X)];

  上拍 = { 我: { x: 我.x, y: 我.y }, 敌: 看到.敌 ? { x: 敌.x, y: 敌.y } : null, ψ, φ1, φ2 };
  if (选.重) return { 走: [0, 0], 放: '重球', 朝: 重.瞄[抽(重.X)] };
  const 扔 = 普.值 > (我.在草里 ? 0.12 : 0.02);   // 在草里没什么把握就不扔，免得顺着球被找到
  return { 走: 选.w, 放: 扔 ? '球' : null, 朝: 扔 ? 普.瞄[抽(普.X)] : null };
}
