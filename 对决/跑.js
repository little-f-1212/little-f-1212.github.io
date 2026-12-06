#!/usr/bin/env node
// 让两个影子在终端里对打（不用浏览器）。和网页一样的节拍制规则。
//
//   node 跑.js 影子A.js 影子B.js [局数，默认 10]      两边轮流换出生点
//   node 跑.js 影子A.js 影子B.js 1 --回放 回放.json  顺便存回放（每拍双方的决定）
//
// 影子是一个 .js 文件，里面写一个函数 出手(看到, 过程)，每一拍（1 秒）的拍点被叫一次，返回这一拍的决定
//   {走: [x, y], 放: null | '球' | '重球', 朝: [x, y]}
// 双方的决定同时生效，管一整拍。全局里有 规则、地图 两个对象（见 对决.js）。
// 看到 是拍点这一刻的局面，过程 是上一拍里每一刻的局面（20 个，人在画面上看得到的也就这些），样子都见 对决.js 的 看()。影子可以用全局变量记东西，一局里一直在；每局重新加载。
const fs = require('fs'), vm = require('vm'), path = require('path');
const 对决 = require('./对决.js');

// 返回一个"新开一局"的函数：每叫一次，影子重新加载一遍（全局变量清零），给出它的 出手
function 载入码(码, 名) {
  return () => {
    const 境 = vm.createContext({ 规则: structuredClone(对决.规则), 地图: structuredClone(对决.地图), Math, console });
    vm.runInContext(码, 境, { filename: 名 });
    if (typeof 境.出手 !== 'function') throw new Error(名 + ' 里没有 出手(看到, 过程) 函数');
    return 境.出手;
  };
}
const 载入 = 文件 => 载入码(fs.readFileSync(文件, 'utf8'), 文件);

// 一局。选手是 出手 函数（影子）。返回 {结果, 刻, 血, 拍们}
function 一局(出手们) {
  const s = 对决.新局(), 拍们 = [], 过程 = [[], []];
  let A = [{}, {}];
  while (!s.结果) {
    const k = s.刻 % 对决.规则.拍;
    if (k === 0) {
      A = 出手们.map((f, i) => {
        try { return 对决.决定(f(对决.看(s, i), 过程[i].splice(0))); }
        catch (e) { console.error(`第 ${i} 个影子出错：${e.message}`); return 对决.决定({}); }
      });
      拍们.push(A);
    }
    对决.步(s, A.map(a => 对决.拍里(a, k)));
    for (let i = 0; i < 2; i++) 过程[i].push(对决.看(s, i));
  }
  return { 结果: s.结果, 刻: s.刻, 血: s.人.map(p => p.血), 拍们 };
}

if (require.main === module) {
  const a = process.argv.slice(2), 回放 = a.indexOf('--回放');
  const 存 = 回放 >= 0 ? a.splice(回放, 2)[1] : null;
  if (a.length < 2) { console.log('用法：node 跑.js 影子A.js 影子B.js [局数] [--回放 文件]'); process.exit(1); }
  const [A, B] = [载入(a[0]), 载入(a[1])], 名 = [path.basename(a[0]), path.basename(a[1])], n = +(a[2] || 10);
  const 分 = [0, 0, 0], 局们 = [];
  for (let k = 0; k < n; k++) {
    const 换 = k % 2;                                  // 换 = 1 时 A 在右边出生
    const r = 一局(换 ? [B(), A()] : [A(), B()]);
    const 胜 = r.结果.胜 < 0 ? -1 : r.结果.胜 ^ 换;      // 换算成 0 = A 赢、1 = B 赢
    分[胜 < 0 ? 2 : 胜]++;
    const 血 = 换 ? r.血.slice().reverse() : r.血;
    console.log(`第 ${k + 1} 局：${胜 < 0 ? '平' : 名[胜] + ' 赢'}（${r.结果.因}，${(r.刻 / 对决.规则.每秒).toFixed(1)} 秒，血 ${血[0]} : ${血[1]}）`);
    局们.push({ 左: 换 ? 名[1] : 名[0], 右: 换 ? 名[0] : 名[1], 结果: r.结果, 拍们: r.拍们 });
  }
  console.log(`\n${名[0]} ${分[0]} 胜，${名[1]} ${分[1]} 胜，平 ${分[2]}`);
  if (存) fs.writeFileSync(存, JSON.stringify(局们));
}
module.exports = { 一局, 载入, 载入码 };
