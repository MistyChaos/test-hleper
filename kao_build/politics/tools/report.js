// 生成统计表（Markdown）：node tools/report.js > tools/review/stats.md
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const DB = JSON.parse(fs.readFileSync(path.join(ROOT, 'output/kao-politics.json'), 'utf8'));
const plain = h => String(h || '').replace(/<[^>]+>/g, '').replace(/\s+/g, '').trim();
const MODNAME = { mayuan: '马原', xixiang: '习思想', maozhongte: '毛中特', shigang: '史纲', sixiu: '思修法治', shizheng: '时政' };
const Q = DB.questions;
const stats = { total: Q.length, single: 0, multiple: 0, real: 0, orig: 0, mod: {}, year: {}, singleDist: [0, 0, 0, 0], multiLen: { 2: 0, 3: 0, 4: 0 } };
Q.forEach(q => {
  stats[q.kind]++; stats[q.source === '真题' ? 'real' : 'orig']++;
  const m = stats.mod[q.moduleId] = stats.mod[q.moduleId] || { single: 0, multiple: 0, total: 0, s: [0, 0, 0, 0], m: { 2: 0, 3: 0, 4: 0 } };
  m.total++; m[q.kind]++;
  if (q.kind === 'single') { m.s[q.answer]++; stats.singleDist[q.answer]++; }
  else { m.m[q.answer.length]++; stats.multiLen[q.answer.length]++; }
  stats.year[q.year] = stats.year[q.year] || { single: 0, multiple: 0, total: 0 };
  stats.year[q.year].total++; stats.year[q.year][q.kind]++;
});
const expLens = Q.map(q => plain(q.explanation).length);
const stemLens = Q.map(q => plain(q.stemHtml).length);
const optLens = [].concat(...Q.map(q => q.options.map(o => o.length)));
const avg = a => (a.reduce((x, y) => x + y, 0) / a.length);
const pct = (a, b) => (a / b * 100).toFixed(1) + '%';
const L = [];
L.push('### 总体统计');
L.push('');
L.push('| 指标 | 数值 |');
L.push('| --- | ---: |');
L.push(`| 总题数 | **${stats.total}** |`);
L.push(`| 单选 / 多选 | ${stats.single} / ${stats.multiple}（${pct(stats.single, stats.total)} / ${pct(stats.multiple, stats.total)}） |`);
L.push(`| 真题 / 原创 | ${stats.real} / ${stats.orig} |`);
L.push(`| 解析纯文本长度 | 最短 ${Math.min(...expLens)} 字，平均 ${avg(expLens).toFixed(0)} 字，最长 ${Math.max(...expLens)} 字；≥120 字 ${expLens.filter(n => n >= 120).length} 题（${pct(expLens.filter(n => n >= 120).length, Q.length)}） |`);
L.push(`| 题干纯文本长度 | 平均 ${avg(stemLens).toFixed(0)} 字；≥80 字（材料/情境型估算）${stemLens.filter(n => n >= 80).length} 题（${pct(stemLens.filter(n => n >= 80).length, Q.length)}） |`);
L.push(`| 选项平均长度 | ${avg(optLens).toFixed(1)} 字 |`);
L.push('');
L.push('### 各模块题数与题型');
L.push('');
L.push('| 模块 | id | 总题数 | 单选 | 多选 | 单选答案分布(A/B/C/D) | 多选 2/3/4 项 |');
L.push('| --- | --- | ---: | ---: | ---: | --- | --- |');
for (const id of ['mayuan', 'xixiang', 'maozhongte', 'shigang', 'sixiu', 'shizheng']) {
  const m = stats.mod[id];
  L.push(`| ${MODNAME[id]} | \`${id}\` | ${m.total} | ${m.single} | ${m.multiple} | ${m.s.join('/')} | ${m.m[2]}/${m.m[3]}/${m.m[4]} |`);
}
L.push(`| **合计** | — | **${stats.total}** | **${stats.single}** | **${stats.multiple}** | ${stats.singleDist.join('/')} | ${stats.multiLen[2]}/${stats.multiLen[3]}/${stats.multiLen[4]} |`);
L.push('');
L.push('### 年份 / 来源');
L.push('');
L.push('| 年份 | 总题数 | 单选 | 多选 | 来源 | 备注 |');
L.push('| --- | ---: | ---: | ---: | --- | --- |');
for (const y of [2026, 2025, 2024, 2023, 2022]) {
  const v = stats.year[y];
  L.push(`| ${y} | ${v.total} | ${v.single} | ${v.multiple} | ${v.total === 33 ? '真题 33' : '真题 33 + 原创 ' + (v.total - 33)} | ${v.total === 33 ? '一套完整选择题（题号 1–33）' : '含原创模拟题'} |`);
}
L.push('');
L.push('### 答案分布');
L.push('');
L.push(`- 单选答案分布：A=${stats.singleDist[0]}（${pct(stats.singleDist[0], stats.single)}）、B=${stats.singleDist[1]}（${pct(stats.singleDist[1], stats.single)}）、C=${stats.singleDist[2]}（${pct(stats.singleDist[2], stats.single)}）、D=${stats.singleDist[3]}（${pct(stats.singleDist[3], stats.single)}）。`);
L.push(`- 多选答案长度：2 项 ${stats.multiLen[2]}（${pct(stats.multiLen[2], stats.multiple)}）、3 项 ${stats.multiLen[3]}（${pct(stats.multiLen[3], stats.multiple)}）、4 项全选 ${stats.multiLen[4]}（${pct(stats.multiLen[4], stats.multiple)}）。`);
L.push('');
L.push('### 试卷（papers）');
L.push('');
L.push('| id | year | 标题 | 题数 | 单选 | 多选 | 满分 | 时长 |');
L.push('| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: |');
for (const p of DB.papers) {
  const qs = p.questionIds.map(id => Q.find(q => q.id === id));
  L.push(`| ${p.id} | ${p.year} | ${p.title} | ${qs.length} | ${qs.filter(q => q.kind === 'single').length} | ${qs.filter(q => q.kind === 'multiple').length} | ${p.fullScore} | ${p.minutes} 分钟 |`);
}
L.push('');
console.log(L.join('\n'));
