// 雪地对决：1v1 即时对战的规则引擎。网页和 node 用的是同一份。
//
// 一秒 20 刻。双方每刻各给一个操作：{走: [x, y]（长度 ≤1，摇杆推多少走多快）, 放: null | '球' | '冲' | '墙', 朝: [x, y]}。
//   雪球：往"朝"的方向扔，飞得不快、有射程，打中掉血；从草丛里扔会暴露自己 1 秒。
//   冲刺：往"朝"的方向（没给就往走的方向）一下冲出一段，撞到石头停下。
//   冰墙：在面前竖一道短墙，挡人也挡雪球，过几秒化掉。
// 草丛里的人对面看不见，除非对面离得很近、或者也在同一丛草里。热可可每隔一阵出现在正中间，捡到回血。
// 血打空就输；时间到了比血多。
//
// 影子（程序选手）还有两条限制，人没有：它看到的是 3 刻（0.15 秒）以前的样子；每 4 刻（每秒 5 次）才能换一次操作。
// 这两条由网页和 跑.js 执行，引擎本身对双方一样。
(function (导出) {
  'use strict';
  const 规则 = {
    每秒: 20, 宽: 32, 高: 18, 半径: 0.5, 速度: 4.5, 血: 100, 限时: 90,
    球: { 速度: 13, 射程: 11, 半径: 0.3, 伤害: 20, 冷却: 0.9, 暴露: 1 },
    冲: { 距离: 4.5, 刻数: 4, 冷却: 4 },
    墙: { 长: 3.2, 厚: 0.5, 离: 2.2, 持续: 3, 冷却: 9 },
    可可: { 首次: 10, 间隔: 15, 回血: 25, 半径: 0.4 },
    看得见: 2.5,                     // 草丛里的人，离这么近就看得见
    影子: { 延迟: 3, 每几刻: 4 },
  };
  const 地图 = {
    石: [[10, 3, 12, 6], [20, 12, 22, 15], [10, 12, 12, 15], [20, 3, 22, 6]],     // [x1, y1, x2, y2]
    草: [[14, 0.6, 18, 4], [14, 14, 18, 17.4], [5.5, 7, 7.5, 11], [24.5, 7, 26.5, 11]],
    出生: [[4, 9], [28, 9]],
    可可: [16, 9],
  };
  const 刻 = s => Math.round(s * 规则.每秒);

  function 新局() {
    return {
      刻: 0,
      人: 地图.出生.map(([x, y], i) => ({ x, y, 血: 规则.血, 朝: [i ? -1 : 1, 0], 冷: { 球: 0, 冲: 0, 墙: 0 }, 冲刺: null, 暴露: 0 })),
      球: [], 墙: [], 可可: null, 下次可可: 刻(规则.可可.首次), 结果: null, 事: [],
    };
  }

  const 在框里 = (x, y, r, [x1, y1, x2, y2]) => {
    const dx = x - Math.max(x1, Math.min(x, x2)), dy = y - Math.max(y1, Math.min(y, y2));
    return dx * dx + dy * dy < r * r;
  };
  const 墙框 = w => [Math.min(w.x1, w.x2) - 规则.墙.厚 / 2, Math.min(w.y1, w.y2) - 规则.墙.厚 / 2,
                     Math.max(w.x1, w.x2) + 规则.墙.厚 / 2, Math.max(w.y1, w.y2) + 规则.墙.厚 / 2];
  function 碰(s, x, y, r) {
    if (x < r || y < r || x > 规则.宽 - r || y > 规则.高 - r) return true;
    for (const b of 地图.石) if (在框里(x, y, r, b)) return true;
    for (const w of s.墙) if (在框里(x, y, r, 墙框(w))) return true;
    return false;
  }
  function 在草里(x, y) {
    for (let i = 0; i < 地图.草.length; i++) {
      const [x1, y1, x2, y2] = 地图.草[i];
      if (x >= x1 && x <= x2 && y >= y1 && y <= y2) return i;
    }
    return -1;
  }
  function 看得见(s, 我, 他) {
    const a = s.人[我], b = s.人[他], g = 在草里(b.x, b.y);
    if (g < 0 || b.暴露 > 0) return true;
    if (在草里(a.x, a.y) === g) return true;
    return Math.hypot(a.x - b.x, a.y - b.y) <= 规则.看得见;
  }
  const 单位 = (v, 备) => {
    const n = v ? Math.hypot(v[0], v[1]) : 0;
    return n > 1e-6 ? [v[0] / n, v[1] / n] : 备;
  };
  function 挪(s, p, dx, dy) {             // 分两个方向挪，撞了那个方向就不动
    let ok = true;
    if (!碰(s, p.x + dx, p.y, 规则.半径)) p.x += dx; else ok = false;
    if (!碰(s, p.x, p.y + dy, 规则.半径)) p.y += dy; else ok = false;
    return ok;
  }

  function 步(s, 操作们) {
    if (s.结果) return s;
    s.刻++; s.事 = [];
    const R = 规则;
    s.人.forEach((p, i) => {
      const o = 操作们[i] || {};
      for (const k in p.冷) if (p.冷[k] > 0) p.冷[k]--;
      if (p.暴露 > 0) p.暴露--;
      let 走 = o.走 || [0, 0];
      const n = Math.hypot(走[0], 走[1]);
      if (n > 1) 走 = [走[0] / n, 走[1] / n];
      if (n > 0.05) p.朝 = 单位(走, p.朝);
      if (p.冲刺) {
        const [dx, dy] = p.冲刺.方向, v = R.冲.距离 / R.冲.刻数;
        if (!挪(s, p, dx * v, dy * v) || --p.冲刺.剩 <= 0) p.冲刺 = null;
        return;
      }
      const 朝 = 单位(o.朝, p.朝);
      if (o.放 === '球' && p.冷.球 === 0) {
        p.冷.球 = 刻(R.球.冷却); p.暴露 = 刻(R.球.暴露);
        const v = R.球.速度 / R.每秒;
        s.球.push({ x: p.x + 朝[0] * R.半径, y: p.y + 朝[1] * R.半径, vx: 朝[0] * v, vy: 朝[1] * v, 剩: R.球.射程, 谁: i });
        s.事.push(['球', i]);
      } else if (o.放 === '冲' && p.冷.冲 === 0) {
        p.冷.冲 = 刻(R.冲.冷却);
        p.冲刺 = { 方向: 单位(o.朝 || (n > 0.05 ? 走 : null), p.朝), 剩: R.冲.刻数 };
        s.事.push(['冲', i]);
      } else if (o.放 === '墙' && p.冷.墙 === 0) {
        // 墙只有横竖两种：朝的方向偏左右就竖着放，偏上下就横着放；压到人就放不下，不扣冷却
        const cx = p.x + 朝[0] * R.墙.离, cy = p.y + 朝[1] * R.墙.离, h = R.墙.长 / 2;
        const 竖 = Math.abs(朝[0]) >= Math.abs(朝[1]);
        const w = 竖 ? { x1: cx, y1: cy - h, x2: cx, y2: cy + h } : { x1: cx - h, y1: cy, x2: cx + h, y2: cy };
        w.剩 = 刻(R.墙.持续); w.谁 = i;
        if (!s.人.some(q => 在框里(q.x, q.y, R.半径, 墙框(w)))) {
          s.墙 = s.墙.filter(x => x.谁 !== i); s.墙.push(w); p.冷.墙 = 刻(R.墙.冷却);
          s.事.push(['墙', i]);
        }
      }
      const v = R.速度 / R.每秒;
      挪(s, p, 走[0] * v, 走[1] * v);
    });
    // 雪球：每刻分 2 小步走，碰到人、石头、墙、边就没了
    const 留 = [];
    球: for (const b of s.球) {
      for (let k = 0; k < 2; k++) {
        b.x += b.vx / 2; b.y += b.vy / 2; b.剩 -= Math.hypot(b.vx, b.vy) / 2;
        const 他 = s.人[1 - b.谁];
        if (Math.hypot(他.x - b.x, 他.y - b.y) < R.半径 + R.球.半径) {
          他.血 = Math.max(0, 他.血 - R.球.伤害); s.事.push(['中', b.谁]);
          continue 球;
        }
        if (b.剩 <= 0 || b.x < 0 || b.y < 0 || b.x > R.宽 || b.y > R.高) continue 球;
        if (地图.石.some(r => 在框里(b.x, b.y, R.球.半径, r)) || s.墙.some(w => 在框里(b.x, b.y, R.球.半径, 墙框(w)))) continue 球;
      }
      留.push(b);
    }
    s.球 = 留;
    s.墙 = s.墙.filter(w => --w.剩 > 0);
    if (!s.可可 && s.刻 >= s.下次可可) s.可可 = { x: 地图.可可[0], y: 地图.可可[1] };
    if (s.可可) {
      const 谁 = s.人.findIndex(p => Math.hypot(p.x - s.可可.x, p.y - s.可可.y) < R.半径 + R.可可.半径);
      if (谁 >= 0) {
        const p = s.人[谁]; p.血 = Math.min(R.血, p.血 + R.可可.回血);
        s.可可 = null; s.下次可可 = s.刻 + 刻(R.可可.间隔); s.事.push(['可可', 谁]);
      }
    }
    const [a, b] = s.人;
    if (a.血 <= 0 || b.血 <= 0) s.结果 = { 胜: a.血 > 0 ? 0 : b.血 > 0 ? 1 : -1, 因: '打空' };
    else if (s.刻 >= 刻(R.限时)) s.结果 = { 胜: a.血 > b.血 ? 0 : b.血 > a.血 ? 1 : -1, 因: '时间到' };
    return s;
  }

  // 第 我 个人看到的局面（坐标都是真实的；对面看不见就是 null）。网页给人画的、给影子的，都是这个。
  function 看(s, 我) {
    const p = s.人[我], q = s.人[1 - 我];
    const 拷 = o => ({ x: o.x, y: o.y, 血: o.血 });
    return {
      刻: s.刻, 剩: 刻(规则.限时) - s.刻,
      我: { ...拷(p), 朝: p.朝.slice(), 冷却: { ...p.冷 }, 冲刺中: !!p.冲刺, 在草里: 在草里(p.x, p.y) >= 0, 暴露: p.暴露 > 0 },
      敌: 看得见(s, 我, 1 - 我) ? { ...拷(q), 在草里: 在草里(q.x, q.y) >= 0, 冲刺中: !!q.冲刺 } : null,
      敌血: q.血,                                          // 血条两边都看得到
      球: s.球.map(b => ({ x: b.x, y: b.y, vx: b.vx * 规则.每秒, vy: b.vy * 规则.每秒, 我的: b.谁 === 我 })),
      墙: s.墙.map(w => ({ x1: w.x1, y1: w.y1, x2: w.x2, y2: w.y2, 剩: w.剩, 我的: w.谁 === 我 })),
      可可: s.可可 && { ...s.可可 },
      事: s.事.map(([k, i]) => [k, i === 我 ? '我' : '敌']),
    };
  }

  导出.规则 = 规则; 导出.地图 = 地图; 导出.新局 = 新局; 导出.步 = 步; 导出.看 = 看; 导出.在草里 = 在草里;
})(typeof module !== 'undefined' ? module.exports : (window.对决 = {}));
