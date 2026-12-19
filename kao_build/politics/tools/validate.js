// 最终校验：node tools/validate.js
// 用 Node vm 加载 output/kao-politics.js，按规范断言并打印统计。任何断言失败则退出码非 0。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'output');
const JS_FILE = path.join(OUT, 'kao-politics.js');
const JSON_FILE = path.join(OUT, 'kao-politics.json');

const errors = [];
const warnings = [];
function ok(cond, msg) { if (!cond) errors.push(msg); }
function warn(cond, msg) { if (!cond) warnings.push(msg); }

ok(fs.existsSync(JS_FILE), '缺少 output/kao-politics.js');
ok(fs.existsSync(JSON_FILE), '缺少 output/kao-politics.json');
if (errors.length) { errors.forEach(e => console.error('✗ ' + e)); process.exit(1); }

// 1) vm 加载
const code = fs.readFileSync(JS_FILE, 'utf8');
ok(/^window\.KAO_POLITICS\s*=\s*\{[\s\S]*\};\s*$/.test(code.trim()), 'kao-politics.js 必须严格为 window.KAO_POLITICS = {...}; 形式');
const sandbox = { window: {} };
try { vm.runInNewContext(code, sandbox, { filename: 'kao-politics.js', timeout: 10000 }); }
catch (e) { console.error('✗ vm 加载失败: ' + e.message); process.exit(1); }
const DB = sandbox.window.KAO_POLITICS;
ok(DB && typeof DB === 'object', 'window.KAO_POLITICS 未定义');
if (!DB) process.exit(1);

// 2) 与 json 同内容
let DBJ;
try { DBJ = JSON.parse(fs.readFileSync(JSON_FILE, 'utf8')); }
catch (e) { errors.push('kao-politics.json 解析失败: ' + e.message); }
if (DBJ) ok(JSON.stringify(DB) === JSON.stringify(DBJ), 'kao-politics.js 与 kao-politics.json 内容不一致');

// 3) 顶层字段
const EXPECT_MODULES = [
  ['mayuan', '马原'], ['xixiang', '习思想'], ['maozhongte', '毛中特'],
  ['shigang', '史纲'], ['sixiu', '思修法治'], ['shizheng', '时政']
];
ok(DB.version === 1, 'version 必须为 1');
ok(typeof DB.title === 'string' && DB.title.length > 0, 'title 缺失');
ok(typeof DB.disclaimer === 'string' && DB.disclaimer.length > 10, 'disclaimer 缺失或过短');
ok(Array.isArray(DB.modules) && DB.modules.length === 6, 'modules 必须为 6 项');
const modIds = [];
if (Array.isArray(DB.modules)) {
  DB.modules.forEach((m, i) => {
    const exp = EXPECT_MODULES[i];
    ok(m && m.id === exp[0] && m.short === exp[1], `modules[${i}] 应为 {id:"${exp[0]}", short:"${exp[1]}"}，实际 ${JSON.stringify(m)}`);
    modIds.push(m && m.id);
  });
}
ok(Array.isArray(DB.questions), 'questions 必须为数组');
ok(Array.isArray(DB.papers), 'papers 必须为数组');
const Q = DB.questions || [];
const P = DB.papers || [];
const QMAP = new Map();
const Y = DB.title || '';

// 4) 题目断言
const ALLOWED_TAGS = new Set(['p', 'b', 'strong', 'br', 'ol', 'ul', 'li']);
const BANS = [/https?:\/\//i, /\bwww\./i, /<script/i, /<\/script/i, /<img/i, /\bonclick/i, /\bonerror/i, /javascript:/i, /\[IMAGE\]/i, /<iframe/i, /<a\s/i, /style=/i];
const ID_REAL = /^zz-(20(2[2-7]))-(\d{2})$/;
const ID_ORIG = /^zz-orig-\d{4}$/;
const SOURCES = new Set(['真题', '原创']);
const KINDS = new Set(['single', 'multiple']);
const stems = new Map();
let minExpl = 1e9, shortExpl = 0, noKaodian = 0, weakOptionAnalysis = 0;
const lenSum = { stem: 0, expl: 0, opt: 0 };
const singleDist = [0, 0, 0, 0];
const multiLen = { 2: 0, 3: 0, 4: 0 };
const modCount = {}, modKind = {}, yearCount = {}, srcCount = {}, topic = {};
let realCount = 0, origCount = 0, nSingle = 0, nMulti = 0;

function checkHtml(html, where) {
  if (typeof html !== 'string' || !html.trim()) { errors.push(`${where} 为空`); return ''; }
  if (!/^<p>[\s\S]*<\/p>$/.test(html.trim())) errors.push(`${where} 必须整体包裹在 <p>...</p> 中`);
  const tags = html.match(/<\/?([a-zA-Z0-9]+)[^>]*>/g) || [];
  const stack = [];
  for (const t of tags) {
    const m = t.match(/^<(\/?)([a-zA-Z0-9]+)/);
    const closing = m[1] === '/', name = m[2].toLowerCase();
    if (!ALLOWED_TAGS.has(name)) errors.push(`${where} 含不允许标签 <${name}>`);
    if (name === 'br') { if (closing) errors.push(`${where} 出现 </br>`); continue; }
    if (!closing) stack.push(name);
    else { const top = stack.pop(); if (top !== name) errors.push(`${where} 标签配对错误: </${name}> 对应 <${top}>`); }
  }
  if (stack.length) errors.push(`${where} 标签未闭合: ${stack.join(',')}`);
  for (const b of BANS) if (b.test(html)) errors.push(`${where} 含禁止内容 ${b}`);
  return html.replace(/<[^>]+>/g, '').replace(/&[a-z]+;/g, ' ').replace(/\s+/g, '').trim();
}

Q.forEach((q, i) => {
  const w = `questions[${i}](${q && q.id})`;
  if (!q || typeof q !== 'object') { errors.push(`${w} 非对象`); return; }
  const keys = Object.keys(q).sort().join(',');
  ok(keys === 'answer,explanation,id,kind,moduleId,number,options,source,sourceNote,stemHtml,year', `${w} 字段集合不规范: ${keys}`);
  // id
  if (typeof q.id !== 'string') errors.push(`${w} id 非字符串`);
  else if (QMAP.has(q.id)) errors.push(`${w} id 重复: ${q.id}`);
  QMAP.set(q.id, q);
  const isReal = ID_REAL.test(q.id || '');
  const isOrig = ID_ORIG.test(q.id || '');
  ok(isReal || isOrig, `${w} id 格式非法: ${q.id}`);
  ok(Number.isInteger(q.year) && q.year >= 2022 && q.year <= 2027, `${w} year 非法: ${q.year}`);
  ok(Number.isInteger(q.number) && q.number >= 1, `${w} number 非法`);
  ok(KINDS.has(q.kind), `${w} kind 非法: ${q.kind}`);
  ok(modIds.includes(q.moduleId), `${w} moduleId 非法: ${q.moduleId}`);
  ok(SOURCES.has(q.source), `${w} source 非法: ${q.source}`);
  ok(typeof q.sourceNote === 'string' && q.sourceNote.length > 0, `${w} sourceNote 为空`);
  if (isReal) {
    realCount++;
    const ym = q.id.match(ID_REAL);
    ok(q.source === '真题', `${w} 真题 source 必须为 真题`);
    ok(q.year === Number(ym[1]), `${w} id 年份 ${ym[1]} 与 year ${q.year} 不一致`);
    ok(q.number === Number(ym[3]) && q.number >= 1 && q.number <= 33, `${w} 真题 number 应为 01–33 且与 id 一致`);
    ok(q.sourceNote === `${q.year}年考研政治真题` || q.sourceNote === `${q.year}年考研政治真题（考生回忆整理版）`, `${w} sourceNote 应为「${q.year}年考研政治真题」`);
  } else if (isOrig) {
    origCount++;
    ok(q.source === '原创', `${w} 原创 source 必须为 原创`);
    ok(q.year === 2026, `${w} 原创 year 必须为 2026`);
    ok(q.sourceNote === '2026 原创模拟', `${w} 原创 sourceNote 应为「2026 原创模拟」`);
  }
  // options
  if (!Array.isArray(q.options) || q.options.length !== 4) errors.push(`${w} 必须 4 个选项`);
  else {
    const seen = new Set();
    q.options.forEach((o, oi) => {
      const L = 'ABCD'[oi];
      if (typeof o !== 'string' || !o.trim()) { errors.push(`${w} 选项 ${L} 为空`); return; }
      if (/^[A-DＡ-Ｄ]\s*[\.、．:：\)）]/.test(o.trim())) errors.push(`${w} 选项 ${L} 含前缀: ${o.slice(0, 12)}`);
      if (BANS.some(b => b.test(o))) errors.push(`${w} 选项 ${L} 含禁止内容`);
      if (seen.has(o.trim())) errors.push(`${w} 选项 ${L} 与前面选项重复`);
      seen.add(o.trim());
      lenSum.opt += o.length;
    });
  }
  // answer
  if (q.kind === 'single') {
    nSingle++; singleDist[q.answer]++;
    ok(Number.isInteger(q.answer) && q.answer >= 0 && q.answer <= 3, `${w} single answer 必须为 0–3 整数: ${JSON.stringify(q.answer)}`);
    ok(!Array.isArray(q.answer), `${w} single answer 不能是数组`);
  } else if (q.kind === 'multiple') {
    nMulti++;
    if (!Array.isArray(q.answer)) errors.push(`${w} multiple answer 必须为数组: ${JSON.stringify(q.answer)}`);
    else {
      ok(q.answer.length >= 2 && q.answer.length <= 4, `${w} multiple answer 长度必须 2–4: ${JSON.stringify(q.answer)}`);
      ok(q.answer.every(x => Number.isInteger(x) && x >= 0 && x <= 3), `${w} multiple answer 含非法索引: ${JSON.stringify(q.answer)}`);
      ok(new Set(q.answer).size === q.answer.length, `${w} multiple answer 有重复: ${JSON.stringify(q.answer)}`);
      const sorted = q.answer.slice().sort((a, b) => a - b);
      ok(JSON.stringify(sorted) === JSON.stringify(q.answer), `${w} multiple answer 必须升序: ${JSON.stringify(q.answer)}`);
      if (q.answer.length >= 2 && q.answer.length <= 4) multiLen[q.answer.length]++;
    }
  }
  // stem
  const stemPlain = checkHtml(q.stemHtml, `${w}.stemHtml`);
  lenSum.stem += stemPlain.length;
  if (stemPlain.length < 10) errors.push(`${w} stemHtml 纯文本过短 (${stemPlain.length})`);
  const skey = stemPlain.slice(0, 50);
  if (stems.has(skey)) errors.push(`${w} 题干与 ${stems.get(skey)} 重复/高度相似`);
  stems.set(skey, q.id);
  // explanation
  const explPlain = checkHtml(q.explanation, `${w}.explanation`);
  lenSum.expl += explPlain.length;
  if (explPlain.length < 30) { errors.push(`${w} explanation 过短 (${explPlain.length} < 30)`); shortExpl++; }
  if (explPlain.length < 120) warn(false, `${w} explanation 偏短 (${explPlain.length})`);
  if (explPlain.length < minExpl) minExpl = explPlain.length;
  if (!/考点|考查|本题考查|命题意图/.test(explPlain)) { noKaodian++; warn(false, `${w} explanation 未标明考点`); }
  const letters = ['A', 'B', 'C', 'D'].filter(L => new RegExp(`(^|[^A-Za-z])${L}(?![A-Za-z])`).test(explPlain));
  if (letters.length < 3) { weakOptionAnalysis++; warn(false, `${w} explanation 疑似未逐项辨析 (提到 ${letters.join('') || '无'})`); }
  // 统计
  modCount[q.moduleId] = (modCount[q.moduleId] || 0) + 1;
  modKind[q.moduleId + '/' + q.kind] = (modKind[q.moduleId + '/' + q.kind] || 0) + 1;
  yearCount[q.year] = (yearCount[q.year] || 0) + 1;
  srcCount[q.source] = (srcCount[q.source] || 0) + 1;
});

// 5) 数量断言
ok(Q.length >= 980, `总题数 ${Q.length} < 980`);
ok(Q.length >= 1000, `总题数 ${Q.length} < 1000（目标 1000）`);
ok(Q.length <= 1080, `总题数 ${Q.length} 远超 1033`);
ok(realCount === 198, `真题数 ${realCount} != 198`);
ok(nSingle >= 550 && nSingle <= 640, `单选数 ${nSingle} 不在合理区间 550–640`);
ok(nMulti >= 360 && nMulti <= 450, `多选数 ${nMulti} 不在合理区间 360–450`);
EXPECT_MODULES.forEach(([id]) => {
  ok((modCount[id] || 0) >= 90, `模块 ${id} 题数过少: ${modCount[id] || 0}`);
  ok((modKind[id + '/single'] || 0) > 30, `模块 ${id} 单选过少`);
  ok((modKind[id + '/multiple'] || 0) > 20, `模块 ${id} 多选过少`);
});

// 6) papers 断言
ok(P.length === 6, `papers 应为 6 套，实际 ${P.length}`);
const paperYears = new Set();
let paperQCount = 0;
P.forEach((p, i) => {
  const w = `papers[${i}](${p && p.id})`;
  ok(p.id === `zz-${p.year}`, `${w} id 应为 zz-年份`);
  ok(p.title === `${p.year}年考研政治真题（选择题）`, `${w} title 不规范: ${p.title}`);
  ok(p.minutes === 60, `${w} minutes 应为 60`);
  ok(p.fullScore === 50, `${w} fullScore 应为 50`);
  ok(Array.isArray(p.questionIds) && p.questionIds.length === 33, `${w} questionIds 必须 33 个`);
  paperYears.add(p.year);
  const nums = new Set();
  let s = 0, m = 0;
  (p.questionIds || []).forEach((qid, k) => {
    const q = QMAP.get(qid);
    if (!q) { errors.push(`${w} questionIds 含不存在的题 ${qid}`); return; }
    ok(q.year === p.year, `${w} ${qid} 年份不匹配`);
    ok(q.source === '真题', `${w} ${qid} 来源应为真题`);
    ok(q.number === k + 1, `${w} ${qid} 题号应为 ${k + 1}，实际 ${q.number}`);
    ok(!nums.has(q.number), `${w} 题号重复 ${q.number}`);
    nums.add(q.number);
    if (q.kind === 'single') s++; else m++;
  });
  ok(s === 16, `${w} 单选应 16 题，实际 ${s}`);
  ok(m === 17, `${w} 多选应 17 题，实际 ${m}`);
  paperQCount += (p.questionIds || []).length;
});
for (const y of [2022, 2023, 2024, 2025, 2026, 2027]) ok(paperYears.has(y), `papers 缺少 ${y} 年`);
ok(paperQCount === 198, `papers 覆盖题目数 ${paperQCount} != 198`);
ok(realCount === paperQCount, `真题总数 ${realCount} 与 papers 覆盖数 ${paperQCount} 不一致（真题应全部进入 papers）`);

// 7) 统计打印
const line = s => console.log(s);
line('================ 考研政治题库校验 ================');
line(`标题: ${DB.title}`);
line(`总题数: ${Q.length}  |  单选: ${nSingle}  |  多选: ${nMulti}  |  来源: 真题 ${realCount} / 原创 ${origCount}`);
line(`单选答案分布: A=${singleDist[0]} B=${singleDist[1]} C=${singleDist[2]} D=${singleDist[3]}  (${singleDist.map(x => (x / nSingle * 100).toFixed(1) + '%').join(' / ')})`);
line(`多选答案长度分布: 2项=${multiLen[2]} 3项=${multiLen[3]} 4项(全选)=${multiLen[4]}  (${[2, 3, 4].map(k => (multiLen[k] / nMulti * 100).toFixed(1) + '%').join(' / ')})`);
line('模块分布:');
EXPECT_MODULES.forEach(([id, short]) => {
  line(`  ${short.padEnd(4, '　')} (${id.padEnd(10)}): ${String(modCount[id] || 0).padStart(3)} 题  [单选 ${String(modKind[id + '/single'] || 0).padStart(3)} / 多选 ${String(modKind[id + '/multiple'] || 0).padStart(3)}]`);
});
line('年份分布: ' + Object.keys(yearCount).sort().map(y => `${y}=${yearCount[y]}`).join('  '));
line(`试卷: ${P.map(p => `${p.year}(${p.questionIds.length}题)`).join('  ')}`);
line(`解析纯文本长度: 最短 ${minExpl} / 平均 ${(lenSum.expl / Q.length).toFixed(0)} 字；题干平均 ${(lenSum.stem / Q.length).toFixed(0)} 字；选项平均 ${(lenSum.opt / (Q.length * 4)).toFixed(1)} 字`);
line(`质量启发式: 解析<120字且≥30字 ${Q.filter(q => { const n = q.explanation.replace(/<[^>]+>/g, '').replace(/\s+/g, '').length; return n < 120; }).length} 题；未标考点 ${noKaodian} 题；未逐项辨析 ${weakOptionAnalysis} 题`);
line(`警告 ${warnings.length} 条；错误 ${errors.length} 条`);

// 8) 结论
if (errors.length) {
  line('---------------- 错误明细 ----------------');
  errors.slice(0, 120).forEach(e => line('  ✗ ' + e));
  if (errors.length > 120) line(`  ...另有 ${errors.length - 120} 条`);
  process.exit(1);
} else {
  line('✓ 全部断言通过');
  process.exit(0);
}
