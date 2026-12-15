// 交叉检查（三审辅助）：node tools/crosscheck.js
// 对所有原创分片 + 真题做：总数/分布、近重复题干、结论与答案一致性、过时表述、绝对化正确项、送分型选项等扫描。
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const DATA = path.join(__dirname, 'data');
const SHARDS = path.join(__dirname, 'shards');

const batches = JSON.parse(fs.readFileSync(path.join(DATA, 'batches.json'), 'utf8'));
const real = [];
for (const y of [2022, 2023, 2024, 2025, 2026]) {
  for (const q of JSON.parse(fs.readFileSync(path.join(DATA, `real_${y}.json`), 'utf8'))) real.push(q);
}
function plain(h) { return String(h || '').replace(/<[^>]+>/g, '').replace(/&[a-z]+;/g, ' ').replace(/\s+/g, ''); }
function bigrams(s) { const m = new Map(); for (let i = 0; i < s.length - 1; i++) { const g = s.slice(i, i + 2); m.set(g, (m.get(g) || 0) + 1); } return m; }
function jaccard(a, b) { let inter = 0, uni = 0; for (const [k, v] of a) { uni += v; inter += Math.min(v, b.get(k) || 0); } for (const [k, v] of b) if (!a.has(k)) uni += v; return uni ? inter / uni : 0; }

const all = [];
let missing = [];
for (const b of batches) {
  const f = path.join(SHARDS, `${b.batch}.json`);
  if (!fs.existsSync(f)) { missing.push(b.batch); continue; }
  const shard = JSON.parse(fs.readFileSync(f, 'utf8'));
  const qs = Array.isArray(shard) ? shard : shard.questions;
  qs.forEach((q, i) => all.push({ ...q, _file: b.batch, _idx: i + 1, _module: q.moduleId || b.moduleId }));
}
console.log(`原创分片: ${batches.length - missing.length}/${batches.length} 已就绪；原创题 ${all.length} 题` + (missing.length ? `；缺失: ${missing.join(', ')}` : ''));

const errors = [], warns = [];
// 1) 每题扫描
const OUTDATED = [
  [/人民日益增长的物质文化需要同落后的社会生产之间的矛盾/, '旧社会主要矛盾表述'],
  [/全面建成小康社会(?!.*(2020|2021|历史|实现|完成|决胜))/, '“全面建成小康社会”作为当前目标（应使用全面建设社会主义现代化国家）'],
  [/计划生育/, '计划生育旧政策表述'],
  [/以GDP(增长)?论英雄/, '旧发展观表述'],
  [/三期叠加|新常态/, '旧形势判断表述（可作为历史背景，但不宜作为当前形势）'],
  [/十个明确.*(?:是|为).*最新/, '“十个明确”单独作为最新表述'],
  [/https?:\/\/|www\.|script|<img|onclick|\[IMAGE\]/i, '禁止内容']
];
const ABS = /(所有|一切|全部|完全|彻底|唯一|总是|必然|绝对|同步|已经实现|决定了|消除一切|无关)/;
const GIVE = /以上(都|均|全|皆)?(对|正确|错误|不对)|以上说法|上述(都|均)/;
const stemSeen = [];
const concMismatch = [];
const absCorrect = [];
const giveAway = [];
const singleDistByBatch = {};
all.forEach((q, i) => {
  const stem = plain(q.stemHtml), expl = plain(q.explanation);
  const ansLetters = q.kind === 'single' ? 'ABCD'[q.answer] : q.answer.map(x => 'ABCD'[x]).join('');
  // 结论一致性
  let concl = '';
  const ms = [...expl.matchAll(/故(?:本题)?选\s*([A-D]{1,4})|故选\s*([A-D]{1,4})|正确答案(?:为|是)\s*([A-D]{1,4})|答案为\s*([A-D]{1,4})/g)];
  if (ms.length) { const m = ms[ms.length - 1]; concl = m[1] || m[2] || m[3] || m[4]; }
  if (concl && concl !== ansLetters) concMismatch.push(`${q._file}#${q._idx} 答案 ${ansLetters} 但解析结论“故选 ${concl}”`);
  if (!concl && !(q.kind === 'multiple' && q.answer.length === 4 && /均正确|全选|都正确/.test(expl))) concMismatch.push(`${q._file}#${q._idx} 解析未找到“故选 X”结论（答案 ${ansLetters}）`);
  // 正确项绝对化
  (Array.isArray(q.answer) ? q.answer : [q.answer]).forEach(ai => {
    const opt = q.options && q.options[ai] || '';
    if (ABS.test(opt)) absCorrect.push(`${q._file}#${q._idx} 正确项 ${'ABCD'[ai]} 含绝对化词: ${opt.slice(0, 40)}`);
  });
  // 送分型选项
  (q.options || []).forEach((o, oi) => { if (GIVE.test(o)) giveAway.push(`${q._file}#${q._idx} 选项 ${'ABCD'[oi]} 疑似送分型: ${o}`); });
  // 过时表述（时政/习思想/毛中特新编题重点查）
  if (['xixiang', 'shizheng'].includes(q._module)) {
    for (const [re, desc] of OUTDATED) if (re.test(stem + expl)) warns.push(`${q._file}#${q._idx} 疑似过时表述（${desc}）`);
  }
  // 长度与字数
  if (q.options && q.options.length === 4) {
    const lens = q.options.map(o => o.length);
    const maxI = lens.indexOf(Math.max(...lens));
    const correctArr = Array.isArray(q.answer) ? q.answer : [q.answer];
    if (q.kind === 'single' && maxI === q.answer && lens[maxI] - Math.min(...lens) > 18 && lens[maxI] > 42) warns.push(`${q._file}#${q._idx} 正确项明显最长（${lens[q.answer]} vs ${Math.min(...lens)}）`);
  }
  // 近似题干
  const bg = bigrams(stem.slice(0, 60));
  for (let j = 0; j < stemSeen.length; j++) {
    if (Math.abs(stemSeen[j].stem.length - stem.length) > 80) continue;
    const jac = jaccard(bg, stemSeen[j].bg);
    if (jac > 0.55) warns.push(`近重复 ${q._file}#${q._idx} 与 ${stemSeen[j].id}（相似度 ${(jac * 100).toFixed(0)}%）: ${stem.slice(0, 26)}…`);
  }
  stemSeen.push({ id: `${q._file}#${q._idx}`, stem, bg });
});

// 2) 与真题近似题干
real.forEach(rq => {
  const rs = plain(rq.stemHtml); const rb = bigrams(rs.slice(0, 60));
  for (const s of stemSeen) {
    if (Math.abs(s.stem.length - rs.length) > 80) continue;
    const jac = jaccard(rb, s.bg);
    if (jac > 0.55) warns.push(`与真题 ${rq.id} 近似 ${s.id}（${(jac * 100).toFixed(0)}%）`);
  }
});

// 3) 分布
const byBatch = {};
for (const q of all) {
  const b = byBatch[q._file] = byBatch[q._file] || { s: [0, 0, 0, 0], m: { 2: 0, 3: 0, 4: 0 }, n: 0 };
  b.n++;
  if (q.kind === 'single') b.s[q.answer]++; else b.m[q.answer.length]++;
}

console.log(`扫描完成：结论不一致/缺失 ${concMismatch.length}；正确项绝对化 ${absCorrect.length}；送分型选项 ${giveAway.length}；警告 ${warns.length}`);
if (concMismatch.length) { console.log('\n== 结论与答案不一致 / 缺结论（必须修复）=='); concMismatch.forEach(x => console.log('  ✗ ' + x)); }
if (absCorrect.length) { console.log('\n== 正确项含绝对化词（需人工确认，多为基础概念表述可忽略）=='); absCorrect.slice(0, 40).forEach(x => console.log('  ! ' + x)); }
if (giveAway.length) { console.log('\n== 送分型选项 =='); giveAway.forEach(x => console.log('  ! ' + x)); }
if (warns.length) { console.log('\n== 其他警告 =='); warns.slice(0, 80).forEach(x => console.log('  ⚠ ' + x)); if (warns.length > 80) console.log(`  ...另有 ${warns.length - 80} 条`); }
console.log('\n各分片分布:');
Object.keys(byBatch).forEach(k => console.log(`  ${k}: ${byBatch[k].n} 题 | 单选 A${byBatch[k].s[0]} B${byBatch[k].s[1]} C${byBatch[k].s[2]} D${byBatch[k].s[3]} | 多选 2项${byBatch[k].m[2]} 3项${byBatch[k].m[3]} 4项${byBatch[k].m[4]}`));
process.exit(concMismatch.length ? 1 : 0);
