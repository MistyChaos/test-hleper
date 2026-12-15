#!/usr/bin/env node
/* Validator for KAO_READINGS drafts / merged data.
 * Usage: node tools/check_readings.js <file-or-dir> [--plan work/reading_plan.json] [--partial]
 */
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
let target = null, planPath = null, partial = false, verbose = false;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--plan') planPath = args[++i];
  else if (args[i] === '--partial') partial = true;
  else if (args[i] === '--verbose') verbose = true;
  else if (!target) target = args[i];
}
if (!target) { console.error('usage: node tools/check_readings.js <file-or-dir> [--plan path] [--partial]'); process.exit(2); }
if (planPath && !path.isAbsolute(planPath)) planPath = path.resolve(process.cwd(), planPath);
const TOPICS = ['经济', '科技', '社会', '教育', '环境', '心理', '文化', '健康'];
const RANGES = { '简单': [300, 350], '中等': [380, 430], '较难': [440, 500] };
const MINUTES = { '简单': [5, 6], '中等': [7, 8], '较难': [9, 10] };
const ALLOWED_TAGS = new Set(['p', 'span', 'em', 'b', 'strong', 'i', 'br']);

function collectFiles(p) {
  const st = fs.statSync(p);
  if (st.isDirectory()) {
    return fs.readdirSync(p).filter(f => f.endsWith('.json')).sort().map(f => path.join(p, f));
  }
  return [p];
}
function loadItems(files) {
  const items = [];
  for (const f of files) {
    let d;
    try { d = JSON.parse(fs.readFileSync(f, 'utf8')); }
    catch (e) { items.push({ __file: f, __parseError: e.message }); continue; }
    if (Array.isArray(d)) d.forEach(x => items.push(Object.assign({ __file: f }, x)));
    else if (d && Array.isArray(d.readings)) d.readings.forEach(x => items.push(Object.assign({ __file: f }, x)));
    else if (d && typeof d === 'object') items.push(Object.assign({ __file: f }, d));
    else items.push({ __file: f, __parseError: 'bad json root' });
  }
  return items;
}
function stripEm(html) { return html.replace(/<em>[\s\S]*?<\/em>/g, ' '); }
function textOf(html) { return stripEm(html).replace(/<[^>]+>/g, ' ').replace(/&(amp|lt|gt|quot|#39|nbsp);/g, ' x '); }
function countWords(html) {
  const t = textOf(html).trim();
  if (!t) return 0;
  return t.split(/\s+/).filter(x => /[A-Za-z0-9]/.test(x)).length;
}
function wordsOf(s) { return (s.match(/[A-Za-z0-9]+(?:['’][A-Za-z]+)?/g) || []).map(x => x.toLowerCase().replace(/’/g, "'")); }
function cjkCount(s) { return (s.match(/[\u4e00-\u9fff]/g) || []).length; }

// Parse & validate an HTML fragment restricted to safe tags, returning errors + span list.
function checkHtml(html, opts) {
  const errs = [];
  const spans = [];
  const allowSpan = opts.allowSpan !== false;
  const emOnlyInTerm = opts.emOnlyInTerm !== false;
  // 1) tokenize tags and check text / balance / attributes
  let i = 0, stack = [], topLevel = [];
  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt === -1) {
      const t = html.slice(i);
      if (/[<>]/.test(t)) errs.push('raw < or > in text: ' + t.slice(0, 60));
      break;
    }
    const t = html.slice(i, lt);
    if (/[<>]/.test(t)) errs.push('raw < or > in text: ' + t.slice(0, 60));
    const gt = html.indexOf('>', lt);
    if (gt === -1) { errs.push('unclosed tag at ' + lt); break; }
    const raw = html.slice(lt + 1, gt).trim();
    if (raw.startsWith('!')) { errs.push('comments/doctype not allowed'); i = gt + 1; continue; }
    const closing = raw.startsWith('/');
    const nameMatch = raw.match(/^\/?([a-zA-Z0-9]+)/);
    if (!nameMatch) { errs.push('malformed tag <' + raw + '>'); i = gt + 1; continue; }
    const name = nameMatch[1].toLowerCase();
    if (!ALLOWED_TAGS.has(name)) { errs.push('tag <' + name + '> not allowed'); i = gt + 1; continue; }
    if (name === 'span' && !allowSpan) errs.push('<span> not allowed here');
    if (closing) {
      if (raw !== '/' + name) errs.push('bad closing tag </' + raw + '>');
      if (!stack.length || stack[stack.length - 1].name !== name) errs.push('mismatched closing </' + name + '>');
      else {
        const el = stack.pop();
        if (!stack.length) topLevel.push(el.name);
      }
      i = gt + 1; continue;
    }
    const attrStr = raw.slice(nameMatch[1].length).replace(/\/$/, '').trim();
    if (name === 'br') {
      i = gt + 1; continue;
    }
    if (/\/$/.test(raw)) { errs.push('self-closing <' + name + '/> not allowed'); i = gt + 1; continue; }
    if (name === 'p' && stack.length) errs.push('<p> must not be nested');
    if (name === 'span') {
      if (stack.some(s => s.name === 'span')) errs.push('nested span not allowed');
      const attrs = {};
      let leftover = attrStr;
      const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*"([^"]*)"/g;
      let m;
      while ((m = re.exec(attrStr))) attrs[m[1].toLowerCase()] = m[2];
      leftover = attrStr.replace(/([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*"([^"]*)"/g, '').trim();
      if (leftover) errs.push('bad attributes in <' + raw + '>');
      if (/on\w+\s*=/i.test(attrStr) || /style\s*=/i.test(attrStr)) errs.push('event/style attr not allowed');
      if (Object.keys(attrs).sort().join(',') !== 'class,data-gloss') errs.push('span attrs must be class + data-gloss, got: ' + Object.keys(attrs).join(','));
      if (!['gloss', 'term'].includes(attrs['class'])) errs.push('span class must be gloss or term: ' + attrs['class']);
      if (!/^g\d+$/.test(attrs['data-gloss'] || '')) errs.push('bad data-gloss: ' + attrs['data-gloss']);
      stack.push({ name, cls: attrs['class'], gid: attrs['data-gloss'] });
      i = gt + 1; continue;
    }
    stack.push({ name });
    i = gt + 1;
  }
  if (stack.length) errs.push('unclosed tags: ' + stack.map(s => s.name).join(','));
  if (topLevel.some(t => t !== 'p')) errs.push('top-level elements must be <p> only');
  // 2) extract spans with regex (nested spans already rejected above)
  const spanRe = /<span\s+([^>]*)>([\s\S]*?)<\/span>/g;
  let m;
  while ((m = spanRe.exec(html))) {
    const attrs = {};
    const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*"([^"]*)"/g;
    let a;
    while ((a = re.exec(m[1]))) attrs[a[1].toLowerCase()] = a[2];
    spans.push({ cls: attrs['class'], gid: attrs['data-gloss'], inner: m[2], where: m.index });
  }
  // 3) em only inside term spans
  if (emOnlyInTerm) {
    const withoutTerms = html.replace(/<span\s+class="term"[^>]*>[\s\S]*?<\/span>/g, '');
    if (/<em>|<\/em>/i.test(withoutTerms)) errs.push('<em> only allowed as term hint inside span.term');
  }
  // 4) paragraphs
  const ps = [];
  const pRe = /<p>([\s\S]*?)<\/p>/g;
  while ((m = pRe.exec(html))) ps.push({ inner: m[1] });
  return { errs, spans, ps, topLevel };
}

function validateItem(r, planMap, errs, warns) {
  const id = r.id || '?';
  const E = (m) => errs.push('[' + id + '] ' + m);
  if (r.__parseError) { E('JSON parse error: ' + r.__parseError); return; }
  const req = ['id', 'title', 'topic', 'difficulty', 'wordCount', 'minutes', 'html', 'glossary', 'englishSummary', 'translationHtml', 'sourceNote'];
  for (const k of req) if (r[k] === undefined || r[k] === null || r[k] === '') E('missing field: ' + k);
  if (r.id && !/^rd-(0[1-9]|[1-5][0-9]|60)$/.test(r.id)) E('bad id format: ' + r.id);
  if (!TOPICS.includes(r.topic)) E('bad topic: ' + r.topic);
  const range = RANGES[r.difficulty];
  if (!range) E('bad difficulty: ' + r.difficulty);
  if (range) {
    if (!Number.isInteger(r.wordCount)) E('wordCount must be integer');
    if (!Number.isInteger(r.minutes) || r.minutes < MINUTES[r.difficulty][0] || r.minutes > MINUTES[r.difficulty][1]) E('minutes ' + r.minutes + ' not in ' + MINUTES[r.difficulty]);
  }
  if (planMap) {
    const p = planMap[r.id];
    if (!p) E('id not in plan: ' + r.id);
    else {
      if (p.topic !== r.topic) E('topic ' + r.topic + ' != plan ' + p.topic);
      if (p.difficulty !== r.difficulty) E('difficulty ' + r.difficulty + ' != plan ' + p.difficulty);
      if (p.minutes !== r.minutes) E('minutes ' + r.minutes + ' != plan ' + p.minutes);
    }
  }
  // forbidden strings anywhere
  const flat = JSON.stringify(r);
  if (/https?:\/\//i.test(flat)) E('contains http(s) URL');
  if (/www\./i.test(flat)) E('contains www.');
  if (/<script/i.test(flat) || /javascript:/i.test(flat)) E('contains script/javascript');
  if (/<img/i.test(flat) || /<a\s/i.test(flat) || /<iframe/i.test(flat)) E('contains forbidden tag');
  if (/\son\w+\s*=/i.test(flat)) E('contains event handler attribute');
  if (typeof r.title !== 'string' || r.title.length < 3 || r.title.length > 120 || /[<>]/.test(r.title)) E('bad title');
  if (r.title && cjkCount(r.title) > 0) warns.push('[' + id + '] title contains CJK characters');
  // HTML checks
  let htmlRes = { errs: [], spans: [], ps: [] };
  if (typeof r.html === 'string') {
    if (!/^<p>[\s\S]*<\/p>$/.test(r.html.trim())) E('html must start with <p> and end with </p>');
    htmlRes = checkHtml(r.html.trim(), { allowSpan: true });
    htmlRes.errs.forEach(e => E('html: ' + e));
    const actual = countWords(r.html);
    if (range && (actual < range[0] || actual > range[1])) E('actual word count ' + actual + ' outside ' + range[0] + '-' + range[1]);
    if (Number.isInteger(r.wordCount) && Math.abs(r.wordCount - actual) > 5) E('wordCount ' + r.wordCount + ' differs from actual ' + actual + ' by >5');
    if (r.wordCount !== actual) warns.push('[' + id + '] wordCount ' + r.wordCount + ' != actual ' + actual + ' (within ±5)');
    if (htmlRes.ps.length < 3 || htmlRes.ps.length > 8) E('paragraph count ' + htmlRes.ps.length + ' should be 3-8');
    for (const p of htmlRes.ps) {
      const w = countWords(p.inner);
      if (w < 20) E('paragraph too short (' + w + ' words)');
    }
    const plain = textOf(r.html);
    if (/[\u4e00-\u9fff]/.test(plain)) E('Chinese characters in body outside <em> hints');
    if (/&[a-z#0-9]+;/i.test(r.html) && /&(?!amp;|lt;|gt;|quot;|#39;|nbsp;)[a-z#0-9]+;/i.test(r.html)) E('unsupported HTML entity in html');
  }
  // Glossary
  const gl = Array.isArray(r.glossary) ? r.glossary : [];
  if (gl.length < 8 || gl.length > 15) E('glossary size ' + gl.length + ' not in 8-15');
  const gmap = {};
  gl.forEach((g, idx) => {
    const tag = 'glossary[' + (idx + 1) + ']';
    if (!g || typeof g !== 'object') { E(tag + ' not object'); return; }
    if (g.id !== 'g' + (idx + 1)) E(tag + ' id should be g' + (idx + 1) + ', got ' + g.id);
    if (gmap[g.id]) E('duplicate glossary id ' + g.id);
    gmap[g.id] = g;
    if (!g.word || typeof g.word !== 'string') E(tag + ' missing word');
    if (!g.phonetic || typeof g.phonetic !== 'string' || g.phonetic.length < 3 || g.phonetic[0] !== '/' || !/\/$/.test(g.phonetic.trim())) E(tag + ' bad phonetic: ' + g.phonetic);
    if (!g.meaning || typeof g.meaning !== 'string') E(tag + ' missing meaning');
    if (!['word', 'term'].includes(g.kind)) E(tag + ' bad kind: ' + g.kind);
    if (g.kind === 'term') {
      if (!g.hint || typeof g.hint !== 'string') E(tag + ' term missing hint');
      if (cjkCount(g.hint || '') < 1) E(tag + ' term hint should contain Chinese');
    } else if (g.kind === 'word') {
      if ('hint' in g && g.hint !== undefined && g.hint !== '') E(tag + ' word must not have hint');
    }
  });
  const terms = gl.filter(g => g && g.kind === 'term');
  const words = gl.filter(g => g && g.kind === 'word');
  if (terms.length < 3 || terms.length > 8) E('term count ' + terms.length + ' not in 3-8');
  if (words.length < 2) E('word count ' + words.length + ' too few (need >=2)');
  // spans vs glossary
  const seen = {};
  for (const s of htmlRes.spans) {
    const g = gmap[s.gid];
    if (!g) { E('span references unknown glossary id ' + s.gid); continue; }
    if (seen[s.gid]) E('glossary id ' + s.gid + ' referenced more than once');
    seen[s.gid] = true;
    const expectCls = g.kind === 'term' ? 'term' : 'gloss';
    if (s.cls !== expectCls) E('span class "' + s.cls + '" for ' + s.gid + ' should be "' + expectCls + '"');
    const inner = s.inner.replace(/\s+/g, ' ').trim();
    if (g.kind === 'word') {
      if (/<[^>]+>/.test(inner)) E('gloss span ' + s.gid + ' must contain the word only');
      if (inner.toLowerCase() !== String(g.word).trim().toLowerCase()) E('gloss span text "' + inner + '" != glossary word "' + g.word + '"');
    } else {
      const m = inner.match(/^(.+?)<em>([^<]+)<\/em>$/);
      if (!m) E('term span ' + s.gid + ' must be: word<em>hint</em>');
      else {
        if (m[1].trim().toLowerCase() !== String(g.word).trim().toLowerCase()) E('term span text "' + m[1].trim() + '" != glossary word "' + g.word + '"');
        if (m[2].trim() !== String(g.hint).trim()) E('term span hint "' + m[2].trim() + '" != glossary hint "' + g.hint + '"');
      }
    }
  }
  for (const g of gl) {
    if (g && !seen[g.id]) E('glossary ' + g.id + ' (' + g.word + ') not referenced in html');
  }
  // summary
  if (typeof r.englishSummary === 'string') {
    const s = r.englishSummary.trim();
    const wc = countWords(s.replace(/\n/g, ' '));
    if (wc < 60 || wc > 100) E('englishSummary words ' + wc + ' not in 60-100');
    const sents = s.split(/[.!?]+(?=\s|$)/).map(x => x.trim()).filter(Boolean);
    if (sents.length < 3 || sents.length > 4) E('englishSummary sentences ' + sents.length + ' not 3-4');
    if (/[\u4e00-\u9fff]/.test(s)) E('englishSummary contains Chinese');
    if (typeof r.html === 'string') {
      const artW = wordsOf(textOf(r.html));
      const sumW = wordsOf(s);
      const artSet = new Set();
      for (let i = 0; i + 6 <= artW.length; i++) artSet.add(artW.slice(i, i + 6).join(' '));
      for (let i = 0; i + 6 <= sumW.length; i++) {
        if (artSet.has(sumW.slice(i, i + 6).join(' '))) { E('englishSummary copies a 6-word sequence from article: "' + sumW.slice(i, i + 6).join(' ') + '"'); break; }
      }
    }
  }
  // translation
  if (typeof r.translationHtml === 'string') {
    const th = r.translationHtml.trim();
    if (!/^<p>[\s\S]*<\/p>$/.test(th)) E('translationHtml must start with <p> and end with </p>');
    const tr = checkHtml(th, { allowSpan: false, emOnlyInTerm: false });
    tr.errs.forEach(e => E('translationHtml: ' + e));
    if (tr.ps.length < 2) E('translationHtml needs >=2 paragraphs');
    const plainTr = th.replace(/<[^>]+>/g, '');
    const cjk = cjkCount(plainTr);
    if (cjk < 1.0 * (r.wordCount || 0)) E('translation too short: ' + cjk + ' CJK chars vs wordCount ' + r.wordCount);
    if (cjk > 3.2 * (r.wordCount || 1)) warns.push('[' + id + '] translation very long: ' + cjk + ' CJK chars');
    if (/<span/i.test(th)) E('translationHtml should not contain <span>');
    if (typeof r.html === 'string' && r.html) {
      const np = htmlRes.ps.length, tp = tr.ps.length;
      if (Math.abs(np - tp) > 1) warns.push('[' + id + '] paragraph count html=' + np + ' translation=' + tp);
    }
  }
  if (typeof r.sourceNote === 'string') {
    if (!/原创/.test(r.sourceNote) || !/非考研真题/.test(r.sourceNote)) E('sourceNote must contain 原创 and 非考研真题');
  }
}

// main
const files = collectFiles(target);
const items = loadItems(files);
let planMap = null, plan = null;
if (planPath) {
  plan = JSON.parse(fs.readFileSync(planPath, 'utf8'));
  planMap = {};
  for (const p of plan.plan) planMap[p.id] = p;
}
const errs = [], warns = [];
const ids = {};
for (const r of items) {
  if (r.id) { if (ids[r.id]) errs.push('duplicate id: ' + r.id); ids[r.id] = true; }
  validateItem(r, planMap, errs, warns);
}
if (planMap && !partial) {
  for (const p of plan.plan) if (!ids[p.id]) errs.push('missing planned reading: ' + p.id);
}
const stats = { files: files.length, items: items.length, difficulties: {}, topics: {}, words: 0, glossary: 0, terms: 0 };
const byWc = {};
for (const r of items) {
  stats.difficulties[r.difficulty] = (stats.difficulties[r.difficulty] || 0) + 1;
  stats.topics[r.topic] = (stats.topics[r.topic] || 0) + 1;
  if (typeof r.wordCount === 'number') { stats.words += r.wordCount; }
  if (Array.isArray(r.glossary)) { stats.glossary += r.glossary.length; stats.terms += r.glossary.filter(g => g.kind === 'term').length; }
  if (typeof r.html === 'string') byWc[r.id] = countWords(r.html);
}
if (verbose) {
  for (const r of items) {
    console.log((r.id || '?') + ' | ' + r.difficulty + ' | ' + r.topic + ' | wc=' + r.wordCount + ' actual=' + (byWc[r.id] || '?') + ' | gl=' + (r.glossary ? r.glossary.length : 0) + ' term=' + (r.glossary ? r.glossary.filter(g => g.kind === 'term').length : 0) + ' | sum=' + (r.englishSummary ? countWords(r.englishSummary) : '?'));
  }
}
if (warns.length) { console.log('WARNINGS (' + warns.length + '):'); warns.forEach(w => console.log('  ! ' + w)); }
if (errs.length) {
  console.log('ERRORS (' + errs.length + '):');
  errs.forEach(e => console.log('  x ' + e));
  console.log('STATS ' + JSON.stringify(stats));
  process.exit(1);
}
console.log('OK ' + JSON.stringify(stats));
