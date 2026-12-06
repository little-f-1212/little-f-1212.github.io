#!/usr/bin/env node
// 雪地对决 · 闯关：拿你的影子一关一关打过去。
//
//   node 闯关.js 你的影子.js                    从你现在这一关打起，过了就接着打下一关，直到输掉一关或全过
//   node 闯关.js 你的影子.js 2                  重打第 2 关（只能打已经到过的关）
//   node 闯关.js 你的影子.js --回放 回放.json   顺便把最后打的那一关每局每拍双方的决定存下来
//
// 一共 5 关，两边轮流换出生点；平局算半局。到第几关、每次打的结果记在 记录.txt（只往后加）。
// 每到一关才知道对手是谁。对手都在 对手.dat 里：打开看也行，不过就像先翻谜底。
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const 对决 = require('./对决.js'), { 一局, 载入, 载入码 } = require('./跑.js');

const 关们 = [
  { 名: '站桩', 局: 50, 过: 0.7, 提示: '站着不动，看见你就往你现在站的地方扔。' },
  { 名: '直线', 局: 50, 过: 0.7, 提示: '一直往一个方向走，碰到边像台球一样弹回来；扔的时候会按你现在的走法往前算。' },
  { 名: '乱跑', 局: 50, 过: 0.7, 提示: '每拍随便挑个方向走，扔的时候按你现在的走法往前算。' },
  { 名: 'Claude 的影子（旧）', 局: 100, 过: 0.6, 提示: 'Claude 写的第一版：会躲已经飞着的球，会猜你接下来几种走法里最可能的那种。' },
  { 名: 'Claude 的影子', 局: 400, 过: 0.55, 提示: 'Claude 写的最强的一版。它到底能不能被明显赢过，我们也不知道。' },
];
const 这里 = __dirname, 记录 = path.join(这里, '记录.txt');

function 到第几关() {                                  // 记录里过了几关
  if (!fs.existsSync(记录)) return 1;
  const 过了 = fs.readFileSync(记录, 'utf8').split('\n').map(l => l.match(/第 (\d) 关.*：过了/)).filter(Boolean).map(m => +m[1]);
  return Math.min(关们.length + 1, Math.max(0, ...过了) + 1);
}
function 对手(i) {
  const 包 = JSON.parse(fs.readFileSync(path.join(这里, '对手.dat'), 'utf8'));
  return 载入码(zlib.gunzipSync(Buffer.from(包[i], 'base64')).toString('utf8'), `第 ${i + 1} 关`);
}

function 打(你, 名, i, 存) {
  const 关 = 关们[i], 他 = 对手(i), 分 = [0, 0, 0], 局们 = [];
  process.stdout.write(`第 ${i + 1} 关 ${关.名}：${关.提示}\n打 ${关.局} 局，要赢 ${关.过 * 100}%。`);
  for (let k = 0; k < 关.局; k++) {
    const 换 = k % 2, r = 一局(换 ? [他(), 你()] : [你(), 他()]);
    const 胜 = r.结果.胜 < 0 ? 2 : r.结果.胜 ^ 换;          // 0 你赢、1 他赢、2 平
    分[胜]++;
    if (存) 局们.push({ 你在: 换 ? '右' : '左', 结果: ['你赢', '他赢', '平'][胜], 因: r.结果.因, 拍们: r.拍们 });
    if ((k + 1) % Math.ceil(关.局 / 10) === 0) process.stdout.write('.');
  }
  const 率 = (分[0] + 分[2] / 2) / 关.局, 过 = 率 >= 关.过;
  const 行 = `${new Date().toISOString().slice(0, 16)}Z 第 ${i + 1} 关 ${关.名}：${过 ? '过了' : '没过'}（${分[0]} 胜 ${分[1]} 负 ${分[2]} 平，${(率 * 100).toFixed(1)}%）影子 ${名}`;
  fs.appendFileSync(记录, 行 + '\n');
  console.log('\n' + 行.slice(18) + '\n');
  if (存) fs.writeFileSync(存, JSON.stringify(局们));
  return 过;
}

const a = process.argv.slice(2), 回放 = a.indexOf('--回放');
const 存 = 回放 >= 0 ? a.splice(回放, 2)[1] : null;
if (!a[0]) { console.log('用法：node 闯关.js 你的影子.js [第几关] [--回放 文件]'); process.exit(1); }
const 你 = 载入(a[0]), 名 = path.basename(a[0]), 到 = 到第几关();
if (a[1]) {
  const i = +a[1] - 1;
  if (!(i >= 0 && i < 关们.length) || i + 1 > 到) { console.log(`现在只能打第 1 到第 ${Math.min(到, 关们.length)} 关。`); process.exit(1); }
  打(你, 名, i, 存);
} else if (到 > 关们.length) {
  console.log('5 关都过了。想再打哪关就在后面加关号。');
} else {
  for (let i = 到 - 1; i < 关们.length; i++) {
    if (!打(你, 名, i, 存)) break;
    if (i === 关们.length - 1) console.log('5 关全过了。');
  }
}
