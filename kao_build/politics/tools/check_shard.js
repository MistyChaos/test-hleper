// 校验单个原创题分片 JSON：node tools/check_shard.js tools/shards/xxx.json
const fs = require('fs');
const path = require('path');

const file = process.argv[2];
if (!file) { console.error('用法: node tools/check_shard.js <shard.json>'); process.exit(2); }
let data;
try { data = JSON.parse(fs.readFileSync(file, 'utf8')); }
catch (e) { console.error('JSON 解析失败:', e.message); process.exit(1); }

const MODULES = ['mayuan', 'xixiang', 'maozhongte', 'shigang', 'sixiu', 'shizheng'];
const questions = Array.isArray(data) ? data : data.questions;
if (!Array.isArray(questions)) { console.error('缺少 questions 数组'); process.exit(1); }
const batch = Array.isArray(data) ? '(array)' : (data.batch || '?');
const moduleId = Array.isArray(data) ? (questions[0] && questions[0].moduleId) : data.moduleId;

const errors = [], warnings = [];
const ALLOWED_TAG = /^(p|b|strong|br|ol|ul|li)$/i;
function checkHtml(html, field, idx, minPlain, maxPlain) {
  if (typeof html !== 'string' || !html.trim()) { errors.push(`#${idx + 1} ${field} 为空`); return; }
  if (!/^<p>[\s\S]*<\/p>$/.test(html.trim())) errors.push(`#${idx + 1} ${field} 必须整体包裹在 <p>...</p> 中`);
  const tags = html.match(/<\/?([a-zA-Z0-9]+)[^>]*>/g) || [];
  const stack = [];
  for (const t of tags) {
    const m = t.match(/^<(\/?)([a-zA-Z0-9]+)/);
    const closing = m[1] === '/', name = m[2].toLowerCase();
    if (!ALLOWED_TAG.test(name)) errors.push(`#${idx + 1} ${field} 含不允许的标签 <${name}>`);
    if (['br'].includes(name)) continue;
    if (!closing) stack.push(name);
    else { const top = stack.pop(); if (top !== name) errors.push(`#${idx + 1} ${field} 标签配对错误: </${name}> (期望 </${top}>)`); }
  }
  if (stack.length) errors.push(`#${idx + 1} ${field} 标签未闭合: ${stack.join(',')}`);
  const plain = html.replace(/<[^>]+>/g, '').replace(/&[a-z]+;/g, 'x').trim();
  if (plain.length < minPlain) errors.push(`#${idx + 1} ${field} 纯文本过短 (${plain.length} < ${minPlain})`);
  if (maxPlain && plain.length > maxPlain) warnings.push(`#${idx + 1} ${field} 偏长 (${plain.length} > ${maxPlain})`);
  const bans = [/https?:\/\//i, /www\./i, /<script/i, /<img/i, /onclick/i, /onerror/i, /javascript:/i, /\[IMAGE\]/i, /!\[/];
  for (const b of bans) if (b.test(html)) errors.push(`#${idx + 1} ${field} 含被禁止内容 ${b}`);
  return plain;
}

const stems = new Map();
let nSingle = 0, nMulti = 0;
const singleDist = [0, 0, 0, 0];
const multiLen = { 2: 0, 3: 0, 4: 0 };
const multiFull = [];

questions.forEach((q, i) => {
  const n = i + 1;
  if (!q || typeof q !== 'object') { errors.push(`#${n} 不是对象`); return; }
  const allowedKeys = ['kind', 'stemHtml', 'options', 'answer', 'explanation', 'moduleId'];
  for (const k of Object.keys(q)) if (!allowedKeys.includes(k)) warnings.push(`#${n} 含多余字段 ${k}`);
  if (!['single', 'multiple'].includes(q.kind)) errors.push(`#${n} kind 非法: ${q.kind}`);
  const mod = q.moduleId || moduleId;
  if (!MODULES.includes(mod)) errors.push(`#${n} moduleId 非法: ${mod}`);
  if (moduleId && q.moduleId && q.moduleId !== moduleId) errors.push(`#${n} moduleId 与分片不一致`);
  if (!Array.isArray(q.options) || q.options.length !== 4) errors.push(`#${n} options 必须为 4 个`);
  else {
    q.options.forEach((o, oi) => {
      if (typeof o !== 'string' || !o.trim()) errors.push(`#${n} 选项 ${'ABCD'[oi]} 为空`);
      else {
        if (/^[A-DＡ-Ｄ]\s*[\.、．:：\)）]/.test(o.trim())) errors.push(`#${n} 选项 ${'ABCD'[oi]} 不应带 A./A、 前缀`);
        if (/^[①②③④]\s*/.test(o.trim()) && o.trim().length < 3) warnings.push(`#${n} 选项 ${'ABCD'[oi]} 过短`);
        if (o.length > 90) warnings.push(`#${n} 选项 ${'ABCD'[oi]} 偏长 (${o.length})`);
        if (/https?:\/\//i.test(o)) errors.push(`#${n} 选项含链接`);
      }
    });
    const dup = new Set(q.options.map(o => String(o).trim()));
    if (dup.size < 4) errors.push(`#${n} 选项有重复`);
  }
  if (q.kind === 'single') {
    nSingle++;
    if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer > 3) errors.push(`#${n} single answer 必须为 0-3 整数`);
    else if (q.answer !== 0 && q.answer !== 1 && q.answer !== 2 && q.answer !== 3) errors.push(`#${n} answer 越界`);
    else singleDist[q.answer]++;
  } else if (q.kind === 'multiple') {
    nMulti++;
    if (!Array.isArray(q.answer) || q.answer.length < 2 || q.answer.length > 4) errors.push(`#${n} multiple answer 必须为 2-4 个索引`);
    else {
      const ok = q.answer.every(x => Number.isInteger(x) && x >= 0 && x <= 3);
      const sorted = q.answer.slice().sort((a, b) => a - b);
      if (!ok) errors.push(`#${n} multiple answer 含非法索引`);
      if (JSON.stringify(sorted) !== JSON.stringify(q.answer)) errors.push(`#${n} multiple answer 必须升序`);
      if (new Set(q.answer).size !== q.answer.length) errors.push(`#${n} multiple answer 有重复`);
      if (q.answer.length === 4) multiFull.push(n);
      multiLen[q.answer.length] = (multiLen[q.answer.length] || 0) + 1;
    }
  }
  const stemPlain = checkHtml(q.stemHtml, 'stemHtml', i, 18, 420);
  const explPlain = checkHtml(q.explanation, 'explanation', i, 100, 700);
  const key = stemPlain.replace(/\s+/g, '').slice(0, 28);
  if (stems.has(key)) errors.push(`#${n} 与 #${stems.get(key)} 题干开头重复`);
  stems.set(key, n);
  if (q.kind === 'multiple' && q.answer && q.answer.length === 1) errors.push(`#${n} 多选题答案不能只有 1 项`);
  // 解析质量启发式
  if (explPlain && !/考点|考查|本题考查|命题意图/.test(explPlain)) warnings.push(`#${n} 解析未标明考点`);
  const letters = ['A', 'B', 'C', 'D'].filter(L => new RegExp(`(^|[^A-Za-z])${L}\\s*(项|、|[\\s，。；：）]|$)`).test(explPlain));
  if (explPlain && letters.length < 3) warnings.push(`#${n} 解析对选项的辨析不足（仅提及 ${letters.join('') || '无'}）`);
  if (explPlain && q.kind === 'multiple') {
    const ansLetters = q.answer.map(x => 'ABCD'[x]).join('');
    if (!explPlain.includes('故选') && !explPlain.includes('故本题选') && !explPlain.includes('均正确')) warnings.push(`#${n} 解析缺少明确结论`);
  }
});

// 分布检查
if (nSingle >= 10) {
  const maxShare = Math.max(...singleDist) / nSingle;
  if (maxShare > 0.4) errors.push(`单选答案分布失衡: ${JSON.stringify(singleDist)}（最高占比 ${(maxShare * 100).toFixed(0)}%，应 ≤40%）`);
  if (singleDist.some(c => c === 0)) errors.push(`单选答案分布缺项: ${JSON.stringify(singleDist)}`);
}
if (nMulti >= 8) {
  if (multiLen[4] / nMulti > 0.34) errors.push(`多选题全选(ABCD)过多: ${multiLen[4]}/${nMulti}（应 ≤34%）`);
  if (multiLen[2] / nMulti < 0.2) errors.push(`双项答案过少: ${multiLen[2]}/${nMulti}（应 ≥20%）`);
  if (multiLen[3] / nMulti < 0.2) errors.push(`三项答案过少: ${multiLen[3]}/${nMulti}（应 ≥20%）`);
  if (multiLen[2] === 0 && nMulti >= 8) errors.push('缺少双项答案多选题');
}

console.log(`分片 ${batch} (${moduleId || '?'}): 共 ${questions.length} 题 | 单选 ${nSingle} ${JSON.stringify(singleDist)} | 多选 ${nMulti} 2项:${multiLen[2]} 3项:${multiLen[3]} 4项:${multiLen[4]} | 全选: ${multiFull.map(n => '#' + n).join(',') || '无'}`);
if (warnings.length) { console.log(`警告 ${warnings.length} 条:`); warnings.forEach(w => console.log('  ⚠ ' + w)); }
if (errors.length) { console.log(`错误 ${errors.length} 条:`); errors.forEach(e => console.log('  ✗ ' + e)); process.exit(1); }
console.log('✓ 分片结构校验通过');
