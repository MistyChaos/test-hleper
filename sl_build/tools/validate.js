#!/usr/bin/env node
/* Validate sl_build/output/shenlun-bank.{js,json}.
 * Usage: node tools/validate.js
 * Uses Node vm to load the JS bank, then asserts structure, content hygiene,
 * template completeness and output statistics. Exits non-zero on any failure.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'output');
const JS_PATH = path.join(OUT, 'shenlun-bank.js');
const JSON_PATH = path.join(OUT, 'shenlun-bank.json');
const STATS_PATH = path.join(ROOT, 'work', 'validation_result.json');

const EXPECTED_PAPERS = [
  ['sl-2026-xianji', 2026, '县级', 4, 4],
  ['sl-2025-xianji', 2025, '县级', 5, 5],
  ['sl-2025-shiji', 2025, '市级', 4, 5],
  ['sl-2024-shiji', 2024, '市级', 4, 5],
  ['sl-2024-xianji', 2024, '县级', 4, 5],
  ['sl-2023-shiji', 2023, '市级', 4, 6],
  ['sl-2023-xianji', 2023, '县级', 5, 5],
  ['sl-2022-xianji', 2022, '县级', 4, 5],
  ['sl-2022-xiangzhen', 2022, '乡镇', 4, 4],
];
const TYPE_ORDER = ['guina', 'fenxi', 'duice', 'guanche', 'wenzhang'];
const TYPE_NAMES = {
  guina: '归纳概括',
  fenxi: '综合分析',
  duice: '提出对策',
  guanche: '贯彻执行',
  wenzhang: '文章论述',
};
const ALLOWED_TAGS = new Set(['p', 'b', 'strong', 'br', 'ol', 'ul', 'li']);
const NOISE_TOKENS = [
  'http', 'https', 'www.', 'script', '<img', 'javascript:', 'onclick=',
  '注：篇幅有限', '下载真题', '爱真题', '猜你喜欢', '相关推荐',
  'fufei', 'paydown', '严禁折叠', '一、注意事项', '二、给定材料', '三、作答要求',
];

const errors = [];
function fail(msg) { errors.push(msg); }
function assert(cond, msg) { if (!cond) fail(msg); return !!cond; }
function isNonEmptyString(v) { return typeof v === 'string' && v.trim().length > 0; }
function stripTags(s) { return String(s).replace(/<[^>]*>/g, ''); }
function textLen(s) { return stripTags(s).replace(/\s+/g, '').length; }
function cjkLen(s) { return (stripTags(s).match(/[一-鿿]/g) || []).length; }

function checkHtml(label, str, requireP) {
  if (!isNonEmptyString(str)) { fail(`${label}: 为空`); return; }
  const tagRe = /<\/?([a-zA-Z][a-zA-Z0-9]*)\b[^>]*>/g;
  const stack = [];
  let m;
  let ok = true;
  while ((m = tagRe.exec(str))) {
    const full = m[0];
    const name = m[1].toLowerCase();
    if (!ALLOWED_TAGS.has(name)) {
      fail(`${label}: 非法标签 ${full}`);
      ok = false;
      continue;
    }
    if (name === 'br') {
      if (/^<\//.test(full)) { fail(`${label}: 非法闭合 br`); ok = false; }
      continue;
    }
    if (/^<\//.test(full)) {
      const top = stack.pop();
      if (top !== name) { fail(`${label}: 标签不配对，期望 </${top}> 实际 </${name}>`); ok = false; }
    } else {
      stack.push(name);
    }
  }
  if (stack.length) { fail(`${label}: 标签未闭合 ${stack.join(',')}`); ok = false; }
  const residue = str.replace(tagRe, '');
  if (/[<>]/.test(residue)) { fail(`${label}: 文本中出现未转义的尖括号`); ok = false; }
  if (requireP) {
    if (!/^<p>/.test(str) || !/<\/p>$/.test(str)) {
      fail(`${label}: 应以 <p> 开头并以 </p> 结尾`);
      ok = false;
    }
  }
  return ok;
}

function scanNoise(label, str) {
  if (typeof str !== 'string') return;
  const low = str.toLowerCase();
  for (const tok of NOISE_TOKENS) {
    if (low.includes(tok.toLowerCase())) {
      fail(`${label}: 出现噪声/外链 token "${tok}"`);
    }
  }
}

function walkStrings(obj, basePath, fn) {
  if (typeof obj === 'string') { fn(basePath, obj); return; }
  if (Array.isArray(obj)) { obj.forEach((v, i) => walkStrings(v, `${basePath}[${i}]`, fn)); return; }
  if (obj && typeof obj === 'object') {
    for (const k of Object.keys(obj)) walkStrings(obj[k], `${basePath}.${k}`, fn);
  }
}

function checkTemplate(label, tpl, typeKey, opts = {}) {
  if (!tpl || typeof tpl !== 'object') { fail(`${label}: template 缺失`); return; }
  const base = opts.isType ? '题型' : '题目';
  for (const k of ['approach', 'structure', 'keyPoints', 'pitfalls', 'sample']) {
    assert(tpl[k] !== undefined && tpl[k] !== null && tpl[k] !== '', `${label}: template.${k} 为空`);
  }
  if (isNonEmptyString(tpl.approach)) {
    assert(tpl.approach.includes('参考模板'), `${label}: approach 应注明“参考模板”`);
    assert(textLen(tpl.approach) >= 25, `${label}: approach 过短 (${textLen(tpl.approach)})`);
    checkHtml(`${label}.approach`, tpl.approach, false);
  }
  if (Array.isArray(tpl.structure)) {
    assert(tpl.structure.length >= 3 && tpl.structure.length <= 5,
      `${label}: structure 须为3-5项，实际 ${tpl.structure.length}`);
    tpl.structure.forEach((s, i) => {
      const l = `${label}.structure[${i}]`;
      for (const f of ['label', 'guide', 'pattern', 'chars']) {
        assert(isNonEmptyString(s[f]), `${l}.${f} 为空`);
      }
      if (isNonEmptyString(s.label)) {
        assert([...s.label].length <= 8, `${l}.label 超过8字: ${s.label}`);
      }
      if (isNonEmptyString(s.guide)) assert(textLen(s.guide) >= 8, `${l}.guide 过短`);
      if (isNonEmptyString(s.pattern)) assert(textLen(s.pattern) >= 4, `${l}.pattern 过短`);
    });
  } else {
    fail(`${label}: structure 不是数组`);
  }
  if (Array.isArray(tpl.keyPoints)) {
    assert(tpl.keyPoints.length >= 3 && tpl.keyPoints.length <= 6,
      `${label}: keyPoints 须为3-6条，实际 ${tpl.keyPoints.length}`);
    tpl.keyPoints.forEach((x, i) => {
      assert(isNonEmptyString(x) && textLen(x) >= 10, `${label}: keyPoints[${i}] 过短或为空`);
    });
  } else {
    fail(`${label}: keyPoints 不是数组`);
  }
  if (Array.isArray(tpl.pitfalls)) {
    assert(tpl.pitfalls.length >= 1 && tpl.pitfalls.length <= 3,
      `${label}: pitfalls 须为1-3条，实际 ${tpl.pitfalls.length}`);
    tpl.pitfalls.forEach((x, i) => {
      assert(isNonEmptyString(x) && textLen(x) >= 8, `${label}: pitfalls[${i}] 过短或为空`);
    });
  } else {
    fail(`${label}: pitfalls 不是数组`);
  }
  if (isNonEmptyString(tpl.sample)) {
    assert(tpl.sample.includes('非官方答案'), `${label}: sample 应标明“非官方答案”`);
    checkHtml(`${label}.sample`, tpl.sample, false);
    const rawLen = textLen(tpl.sample);
    if (!opts.isType) {
      if (typeKey === 'wenzhang') {
        assert(rawLen >= 300, `${label}: 大作文示例过短 (${rawLen})`);
        for (const kw of ['标题', '开头', '分论点', '结尾']) {
          assert(tpl.sample.includes(kw), `${label}: 大作文示例缺少“${kw}”部分`);
        }
      } else {
        assert(rawLen >= 150 && rawLen <= 345, `${label}: 小题示例长度应在150-300字左右，实际 ${rawLen}`);
      }
    } else {
      assert(rawLen >= 120, `${label}: 题型示例过短 (${rawLen})`);
    }
  }
  // Tag / noise hygiene on all template strings
  walkStrings(tpl, `${label}.template`, (p, s) => {
    scanNoise(p, s);
    checkHtml(p, s, false);
  });
}

function main() {
  if (!fs.existsSync(JS_PATH)) throw new Error('缺少 output/shenlun-bank.js');
  if (!fs.existsSync(JSON_PATH)) throw new Error('缺少 output/shenlun-bank.json');

  const jsText = fs.readFileSync(JS_PATH, 'utf8');
  assert(jsText.replace(/^﻿/, '').startsWith('window.SHENLUN_BANK = '),
    'shenlun-bank.js 必须以 window.SHENLUN_BANK = 开头');
  assert(/;\s*$/.test(jsText), 'shenlun-bank.js 必须以分号结尾');

  const sandbox = { window: {} };
  vm.createContext(sandbox);
  let bank;
  try {
    vm.runInContext(jsText, sandbox, { timeout: 10000, filename: 'shenlun-bank.js' });
    bank = sandbox.window.SHENLUN_BANK;
  } catch (e) {
    throw new Error('vm 加载 shenlun-bank.js 失败: ' + e.message);
  }
  assert(bank && typeof bank === 'object', 'window.SHENLUN_BANK 未定义');

  const jsonBank = JSON.parse(fs.readFileSync(JSON_PATH, 'utf8'));
  try {
    require('assert').deepStrictEqual(jsonBank, JSON.parse(JSON.stringify(bank)));
  } catch (e) {
    fail('shenlun-bank.js 与 shenlun-bank.json 内容不一致');
  }

  assert(bank.version === 1, 'version 应为 1');
  assert(isNonEmptyString(bank.title), 'title 为空');
  assert(isNonEmptyString(bank.disclaimer) && bank.disclaimer.includes('非官方'), 'disclaimer 缺失或未说明非官方');
  scanNoise('disclaimer', bank.disclaimer);

  // ---------- papers ----------
  assert(Array.isArray(bank.papers), 'papers 不是数组');
  const expectedIds = EXPECTED_PAPERS.map(x => x[0]);
  assert(bank.papers.length === 9, `套数应为9，实际 ${bank.papers.length}`);
  const paperIds = bank.papers.map(p => p.id);
  assert(new Set(paperIds).size === paperIds.length, 'paper id 有重复');
  for (const id of expectedIds) assert(paperIds.includes(id), `缺少试卷 ${id}`);
  for (const id of paperIds) assert(expectedIds.includes(id), `多余/未知试卷 ${id}`);

  const qidSet = new Set();
  const typeDist = { guina: 0, fenxi: 0, duice: 0, guanche: 0, wenzhang: 0 };
  const stats = { papers: [], totals: {} };
  let totalMaterials = 0, totalQuestions = 0, totalTemplateChars = 0;
  let materialChars = 0, stemChars = 0, reqChars = 0, sampleChars = 0;
  const templateIds = [];

  for (const exp of EXPECTED_PAPERS) {
    const [eid, eyear, elevel, eqCount, eMatCount] = exp;
    const paper = bank.papers.find(p => p.id === eid);
    if (!paper) continue;
    const pl = `paper ${eid}`;
    assert(paper.year === eyear, `${pl}: year 应为 ${eyear}`);
    assert(paper.level === elevel, `${pl}: level 应为 ${elevel}`);
    assert(['县级', '市级', '乡镇'].includes(paper.level), `${pl}: level 非法`);
    assert(paper.minutes === 150, `${pl}: minutes 应为 150`);
    assert(paper.totalScore === 100, `${pl}: totalScore 应为 100`);
    assert(isNonEmptyString(paper.title) && paper.title.includes(String(eyear)), `${pl}: title 异常`);
    assert(isNonEmptyString(paper.shortTitle), `${pl}: shortTitle 为空`);
    assert(typeof paper.sourceUrl === 'string' && /^https:\/\/www\.aipta\.com\/article\/\d+\.html$/.test(paper.sourceUrl),
      `${pl}: sourceUrl 非法`);
    assert(!/^https?:\/\//.test(JSON.stringify(paper).replace(JSON.stringify(paper.sourceUrl), '')),
      `${pl}: 除 sourceUrl 外出现外链`);
    if (paper.note !== undefined) {
      assert(isNonEmptyString(paper.note) && [...paper.note].length <= 90, `${pl}: note 异常`);
    }

    // materials
    assert(Array.isArray(paper.materials) && paper.materials.length >= 4 && paper.materials.length <= 6,
      `${pl}: 材料数异常 (${paper.materials && paper.materials.length})`);
    assert(paper.materials.length === eMatCount, `${pl}: 材料数应为 ${eMatCount}，实际 ${paper.materials.length}`);
    const matIds = new Set();
    const matLabels = new Set();
    paper.materials.forEach((m, i) => {
      const ml = `${pl} material[${i}]`;
      assert(m.id === `m${i + 1}`, `${ml}: id 应为 m${i + 1}`);
      assert(isNonEmptyString(m.label) && /^(材料|给定资料)/.test(m.label), `${ml}: label 不规范`);
      assert(!matLabels.has(m.label), `${ml}: label 重复 ${m.label}`);
      matIds.add(m.id); matLabels.add(m.label);
      assert(isNonEmptyString(m.html), `${ml}: html 为空`);
      checkHtml(ml, m.html, true);
      scanNoise(ml, m.html);
      const cs = textLen(m.html);
      assert(cs >= 80, `${ml}: 材料文本过短 (${cs})`);
      materialChars += cs;
    });
    totalMaterials += paper.materials.length;

    // questions
    assert(Array.isArray(paper.questions) && paper.questions.length === eqCount,
      `${pl}: 题数应为 ${eqCount}，实际 ${paper.questions && paper.questions.length}`);
    assert(paper.questions.length >= 4 && paper.questions.length <= 5, `${pl}: 题数超出4-5题`);
    let scoreSum = 0;
    paper.questions.forEach((q, idx) => {
      const ql = `${pl} q${idx + 1}`;
      assert(q.id === `${paper.id}-q${idx + 1}`, `${ql}: id 应为 ${paper.id}-q${idx + 1}，实际 ${q.id}`);
      assert(!qidSet.has(q.id), `${ql}: question id 重复 ${q.id}`);
      qidSet.add(q.id);
      assert(q.number === idx + 1, `${ql}: number 应为 ${idx + 1}`);
      assert(TYPE_ORDER.includes(q.typeKey), `${ql}: typeKey 非法 ${q.typeKey}`);
      if (TYPE_NAMES[q.typeKey]) {
        assert(q.typeName === TYPE_NAMES[q.typeKey], `${ql}: typeName 与 typeKey 不匹配`);
        typeDist[q.typeKey] += 1;
      }
      assert(typeof q.score === 'number' && Number.isFinite(q.score) && q.score > 0, `${ql}: score 非法`);
      scoreSum += q.score || 0;
      assert(q.wordLimit === null || (Number.isInteger(q.wordLimit) && q.wordLimit > 0),
        `${ql}: wordLimit 应为正整数或 null`);
      assert(isNonEmptyString(q.wordLimitText), `${ql}: wordLimitText 为空`);
      if (q.wordLimit !== null) {
        assert(String(q.wordLimitText).includes(String(q.wordLimit)), `${ql}: wordLimitText 未包含 wordLimit 数字`);
      }
      assert(isNonEmptyString(q.stemHtml), `${ql}: stemHtml 为空`);
      checkHtml(`${ql}.stemHtml`, q.stemHtml, true);
      scanNoise(`${ql}.stemHtml`, q.stemHtml);
      const sc = textLen(q.stemHtml);
      assert(sc >= 15, `${ql}: 题干过短 (${sc})`);
      stemChars += sc;
      assert(isNonEmptyString(q.requirementHtml), `${ql}: requirementHtml 为空`);
      checkHtml(`${ql}.requirementHtml`, q.requirementHtml, false);
      scanNoise(`${ql}.requirementHtml`, q.requirementHtml);
      const rc = textLen(q.requirementHtml);
      assert(rc >= 6, `${ql}: 要求过短 (${rc})`);
      reqChars += rc;
      assert(Array.isArray(q.materialIds), `${ql}: materialIds 不是数组`);
      assert(new Set(q.materialIds).size === q.materialIds.length, `${ql}: materialIds 重复`);
      q.materialIds.forEach(mid => assert(matIds.has(mid), `${ql}: materialIds 引用了不存在的 ${mid}`));
      assert(q.materialIds.length >= 1, `${ql}: materialIds 为空`);

      // template
      checkTemplate(ql, q.template, q.typeKey, { isType: false });
      templateIds.push(q.id);
      totalTemplateChars += textLen(JSON.stringify(q.template));
      sampleChars += textLen(q.template.sample || '');
      scanNoise(`${ql}.stemHtml/allowed`, '');
    });
    assert(scoreSum === 100, `${pl}: 各题分值合计为 ${scoreSum}（应为100）`);
    totalQuestions += paper.questions.length;

    stats.papers.push({
      id: paper.id,
      year: paper.year,
      level: paper.level,
      title: paper.title,
      materials: paper.materials.length,
      questions: paper.questions.length,
      materialChars: paper.materials.reduce((a, m) => a + textLen(m.html), 0),
      scoreSum,
      typeCounts: paper.questions.reduce((acc, q) => { acc[q.typeKey] = (acc[q.typeKey] || 0) + 1; return acc; }, {}),
      templateCount: paper.questions.filter(q => q.template && q.template.sample).length,
    });
  }

  // ---------- types ----------
  assert(Array.isArray(bank.types) && bank.types.length === 5, `types 须恰好5项，实际 ${bank.types && bank.types.length}`);
  const typeKeys = bank.types.map(t => t.key);
  assert(typeKeys.join(',') === TYPE_ORDER.join(','), `types 顺序应为 ${TYPE_ORDER.join(',')}，实际 ${typeKeys.join(',')}`);
  bank.types.forEach((t, i) => {
    const tl = `type[${i}:${t.key}]`;
    assert(TYPE_NAMES[t.key] === t.name, `${tl}: name 应为 ${TYPE_NAMES[t.key]}`);
    assert(isNonEmptyString(t.subtitle) && [...t.subtitle].length <= 20, `${tl}: subtitle 为空或超过20字`);
    assert(isNonEmptyString(t.description), `${tl}: description 为空`);
    const dl = [...t.description].length;
    assert(dl >= 60 && dl <= 120, `${tl}: description 应为60-120字，实际 ${dl}`);
    scanNoise(`${tl}.description`, t.description);
    checkHtml(`${tl}.description`, t.description, false);
    assert(Array.isArray(t.examTips) && t.examTips.length >= 3 && t.examTips.length <= 5,
      `${tl}: examTips 须为3-5条，实际 ${t.examTips && t.examTips.length}`);
    t.examTips.forEach((x, j) => {
      assert(isNonEmptyString(x) && textLen(x) >= 10, `${tl}: examTips[${j}] 过短或为空`);
      scanNoise(`${tl}.examTips[${j}]`, x);
    });
    checkTemplate(tl, t.template, t.key, { isType: true });
    totalTemplateChars += textLen(JSON.stringify(t.template));
    templateIds.push('type:' + t.key);
  });

  // ---------- extra: all template samples unique ----------
  const samples = [];
  for (const p of bank.papers) for (const q of p.questions) samples.push(q.template.sample);
  bank.types.forEach(t => samples.push(t.template.sample));
  assert(new Set(samples).size === samples.length, '存在重复的模板 sample');
  const approaches = [];
  for (const p of bank.papers) for (const q of p.questions) approaches.push(q.template.approach);
  assert(new Set(approaches).size === approaches.length, '存在重复的题目 approach');

  const statsOut = {
    ok: errors.length === 0,
    errorCount: errors.length,
    papers: bank.papers.length,
    questions: totalQuestions,
    materials: totalMaterials,
    types: bank.types.length,
    templates: templateIds.length,
    templateBreakdown: { questionTemplates: totalQuestions, typeTemplates: bank.types.length },
    typeDistribution: {
      归纳概括: typeDist.guina,
      综合分析: typeDist.fenxi,
      提出对策: typeDist.duice,
      贯彻执行: typeDist.guanche,
      文章论述: typeDist.wenzhang,
    },
    chars: {
      materialsPlain: materialChars,
      stemsPlain: stemChars,
      requirementsPlain: reqChars,
      samplesPlain: sampleChars,
      templatesAll: totalTemplateChars,
      bankJsonBytes: fs.statSync(JSON_PATH).size,
      bankJsBytes: fs.statSync(JS_PATH).size,
    },
    perPaper: stats.papers,
    errors: errors.slice(),
  };

  fs.mkdirSync(path.dirname(STATS_PATH), { recursive: true });
  fs.writeFileSync(STATS_PATH, JSON.stringify(statsOut, null, 2) + '\n', 'utf8');

  console.log('=== 申论题库校验 ===');
  console.log(`套数: ${bank.papers.length} | 题目: ${totalQuestions} | 材料: ${totalMaterials} | 题型: ${bank.types.length} | 参考模板: ${templateIds.length}（逐题${totalQuestions} + 题型${bank.types.length}）`);
  console.log(`题型分布: 归纳概括=${typeDist.guina} 综合分析=${typeDist.fenxi} 提出对策=${typeDist.duice} 贯彻执行=${typeDist.guanche} 文章论述=${typeDist.wenzhang}`);
  console.log(`字数规模: 材料正文=${materialChars}字 | 题干=${stemChars}字 | 要求=${reqChars}字 | 示例=${sampleChars}字 | 模板合计≈${totalTemplateChars}字`);
  console.log(`文件规模: shenlun-bank.js=${statsOut.chars.bankJsBytes}B, shenlun-bank.json=${statsOut.chars.bankJsonBytes}B`);
  for (const p of stats.papers) {
    console.log(`  ${p.id}: 材料${p.materials} 题${p.questions} 分值${p.scoreSum} 模板${p.templateCount}`);
  }
  if (errors.length) {
    console.error(`\n校验失败，共 ${errors.length} 项：`);
    for (const e of errors.slice(0, 80)) console.error('  - ' + e);
    if (errors.length > 80) console.error(`  ... 另有 ${errors.length - 80} 项`);
    process.exit(1);
  }
  console.log(`\n校验通过：${bank.papers.length}套、${totalQuestions}题、${bank.types.length}题型、${templateIds.length}份模板全部满足硬门槛。`);
}

try {
  main();
} catch (e) {
  console.error('校验异常终止: ' + (e && e.stack ? e.stack : e));
  process.exit(1);
}
