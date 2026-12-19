// 合并构建：node tools/build.js
// 读取 data/real_2022..2027.json + data/batches.json + shards/<batch>.json
// 产出 output/kao-politics.json 与 output/kao-politics.js
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const DATA = path.join(__dirname, 'data');
const SHARDS = path.join(__dirname, 'shards');
const OUT = path.join(ROOT, 'output');

const MODULES = [
  { id: 'mayuan', short: '马原', name: '马克思主义基本原理' },
  { id: 'xixiang', short: '习思想', name: '习近平新时代中国特色社会主义思想' },
  { id: 'maozhongte', short: '毛中特', name: '毛泽东思想和中国特色社会主义理论体系概论' },
  { id: 'shigang', short: '史纲', name: '中国近现代史纲要' },
  { id: 'sixiu', short: '思修法治', name: '思想道德与法治' },
  { id: 'shizheng', short: '时政', name: '形势与政策' }
];
const MODULE_IDS = MODULES.map(m => m.id);
const YEARS = [2022, 2023, 2024, 2025, 2026, 2027];

function fail(msg) { console.error('构建失败: ' + msg); process.exit(1); }

// 1) 真题
const real = [];
for (const y of YEARS) {
  const f = path.join(DATA, `real_${y}.json`);
  if (!fs.existsSync(f)) fail(`缺少 ${f}`);
  const arr = JSON.parse(fs.readFileSync(f, 'utf8'));
  if (arr.length !== 33) fail(`${y} 真题应为 33 题，实际 ${arr.length}`);
  for (const q of arr) real.push(q);
}
real.sort((a, b) => a.year - b.year || a.number - b.number);

// 2) 原创分片
const batches = JSON.parse(fs.readFileSync(path.join(DATA, 'batches.json'), 'utf8'));
const orig = [];
let missing = [];
for (const b of batches) {
  const f = path.join(SHARDS, `${b.batch}.json`);
  if (!fs.existsSync(f)) { missing.push(b.batch); continue; }
  let shard;
  try { shard = JSON.parse(fs.readFileSync(f, 'utf8')); }
  catch (e) { fail(`${b.batch}.json JSON 解析失败: ${e.message}`); }
  const qs = Array.isArray(shard) ? shard : shard.questions;
  if (!Array.isArray(qs)) fail(`${b.batch}.json 缺少 questions 数组`);
  if (shard.moduleId && shard.moduleId !== b.moduleId) fail(`${b.batch} moduleId 不一致`);
  const ns = qs.filter(q => q.kind === 'single').length;
  const nm = qs.filter(q => q.kind === 'multiple').length;
  if (qs.length !== b.single + b.multiple || ns !== b.single || nm !== b.multiple) {
    fail(`${b.batch} 题量不符: 期望 ${b.single}+${b.multiple}，实际 单选${ns} 多选${nm} 共${qs.length}`);
  }
  for (const q of qs) {
    orig.push({
      kind: q.kind,
      moduleId: q.moduleId || b.moduleId,
      stemHtml: q.stemHtml,
      options: q.options,
      answer: q.answer,
      explanation: q.explanation
    });
  }
}
if (missing.length) {
  console.error(`提示: 尚有 ${missing.length} 个分片未就绪: ${missing.join(', ')}`);
}

// 3) 赋 id / number
let origSeq = 0;
for (const q of orig) {
  origSeq++;
  q.id = 'zz-orig-' + String(origSeq).padStart(4, '0');
  q.year = 2026;
  q.number = origSeq;
  q.source = '原创';
  q.sourceNote = '2026 原创模拟';
}

const all = real.map(q => ({
  id: q.id, year: q.year, number: q.number, kind: q.kind, moduleId: q.moduleId,
  source: q.source || '真题', sourceNote: q.sourceNote || `${q.year}年考研政治真题`,
  stemHtml: q.stemHtml, options: q.options, answer: q.answer, explanation: q.explanation
})).concat(orig);

// 4) papers（新→旧）
const papers = [];
for (const y of YEARS.slice().reverse()) {
  const ids = real.filter(q => q.year === y).sort((a, b) => a.number - b.number).map(q => q.id);
  if (ids.length !== 33) fail(`${y} 真题 id 数 ${ids.length}`);
  papers.push({
    id: `zz-${y}`, year: y, title: `${y}年考研政治真题（选择题）`,
    minutes: 60, fullScore: 50, questionIds: ids
  });
}

const db = {
  version: 1,
  title: '考研政治选择题 1033 题',
  disclaimer: '考研政治选择题由近年真题（含 2027 年考生回忆整理版）与原创模拟题整理编写，非官方原卷、非官方答案；仅供学习练习。',
  modules: MODULES,
  questions: all,
  papers
};

fs.mkdirSync(OUT, { recursive: true });
const json = JSON.stringify(db);
fs.writeFileSync(path.join(OUT, 'kao-politics.json'), json + '\n', 'utf8');
fs.writeFileSync(path.join(OUT, 'kao-politics.js'), 'window.KAO_POLITICS = ' + json + ';\n', 'utf8');

// 5) 统计
const stat = { total: all.length, single: 0, multiple: 0, real: real.length, orig: orig.length, mod: {}, modKind: {} };
for (const q of all) {
  stat[q.kind]++;
  stat.mod[q.moduleId] = (stat.mod[q.moduleId] || 0) + 1;
  const k = q.moduleId + '/' + q.kind;
  stat.modKind[k] = (stat.modKind[k] || 0) + 1;
}
console.log(`已生成 ${path.join(OUT, 'kao-politics.json')} 与 kao-politics.js`);
console.log(`总计 ${stat.total} 题（单选 ${stat.single} / 多选 ${stat.multiple}）| 真题 ${stat.real} | 原创 ${stat.orig}`);
console.log('模块分布: ' + MODULE_IDS.map(id => `${id}=${stat.mod[id] || 0}(单${stat.modKind[id + '/single'] || 0}/多${stat.modKind[id + '/multiple'] || 0})`).join(' '));
console.log(`字节数: json ${fs.statSync(path.join(OUT, 'kao-politics.json')).size}, js ${fs.statSync(path.join(OUT, 'kao-politics.js')).size}`);
