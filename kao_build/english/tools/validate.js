#!/usr/bin/env node
/* Final validator for kao_build/english/output: kao-vocab.js, kao-readings.js, kao-writing.js + audio.
 * Loads JS through Node vm (simulated window) and asserts the V2.0 data contract.
 * Usage: node tools/validate.js
 */
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'output');
const errors = [], warns = [];
const stats = {};
function E(m) { errors.push(m); }
function W(m) { warns.push(m); }
function approx(v, target, tol) { return Math.abs(v - target) <= tol; }
function isStr(x) { return typeof x === 'string' && x.trim().length > 0; }
function cjk(s) { return (s.match(/[一-鿿]/g) || []).length; }
function tokCount(s) { const t = s.trim(); return t ? t.split(/\s+/).filter(x => /[A-Za-z0-9]/.test(x)).length : 0; }
function statusLine(v) { return v.trim().split(/\r?\n/)[0]; }
function stripEm(html) { return html.replace(/<em>[\s\S]*?<\/em>/g, ' '); }
function htmlText(html) { return stripEm(html).replace(/<[^>]+>/g, ' ').replace(/&(amp|lt|gt|quot|#39|nbsp);/g, ' x '); }
function readingWordCount(html) { const t = htmlText(html).trim(); return t ? t.split(/\s+/).filter(x => /[A-Za-z0-9]/.test(x)).length : 0; }
function enTokens(s) { return (s.match(/[A-Za-z0-9]+(?:['’][A-Za-z]+)?/g) || []).map(x => x.toLowerCase().replace(/’/g, "'")); }
function cjkStr(s) { return (s.match(/[一-鿿]/g) || []).length; }
function loadJs(name, varName) {
  const jsPath = path.join(OUT, name + '.js'), jsonPath = path.join(OUT, name + '.json');
  const raw = fs.readFileSync(jsPath, 'utf8');
  if (raw.charCodeAt(0) === 0xFEFF) E(name + '.js has BOM');
  const re = new RegExp('^window\\.' + varName + '\\s*=\\s*([\\s\\S]*);\\s*$');
  const m = raw.match(re);
  if (!m) { E(name + '.js must have strict form window.' + varName + ' = {...};'); return null; }
  const ctx = { window: {} };
  vm.createContext(ctx);
  vm.runInContext(raw, ctx, { timeout: 5000 });
  const obj = ctx.window[varName];
  if (!obj || typeof obj !== 'object') { E(name + '.js did not define window.' + varName); return null; }
  let jsonObj = null;
  try { jsonObj = JSON.parse(fs.readFileSync(jsonPath, 'utf8')); } catch (e) { E(name + '.json parse error: ' + e.message); }
  if (jsonObj && JSON.stringify(jsonObj) !== JSON.stringify(obj)) E(name + '.js and ' + name + '.json differ');
  for (const pat of [/https?:\/\//i, /<script/i, /javascript:/i, /\bwww\./i, /<iframe/i]) {
    if (pat.test(raw)) E(name + '.js contains forbidden pattern ' + pat);
  }
  return obj;
}
// ---------- 1. VOCAB ----------
function validateVocab() {
  const v = loadJs('kao-vocab', 'KAO_VOCAB');
  if (!v) return;
  const S = stats.vocab = {};
  if (v.version !== 1) E('vocab.version != 1');
  if (!isStr(v.title)) E('vocab.title missing');
  if (!isStr(v.disclaimer)) E('vocab.disclaimer missing');
  if (JSON.stringify(v.dailyGoalOptions) !== '[20,30,50]') E('vocab.dailyGoalOptions must be [20,30,50]');
  const words = Array.isArray(v.words) ? v.words : [];
  const lists = Array.isArray(v.lists) ? v.lists : [];
  S.words = words.length;
  if (!approx(words.length, 5500, 60)) E('vocab words count ' + words.length + ' not ~5500');
  const wids = new Set(), exactWords = new Set(), lowWords = {};
  const tagCount = { '高频': 0, '熟词僻义': 0, '基础': 0 };
  const highWords = [];
  let exFilled = 0, phFilled = 0, descExtra = 0;
  words.forEach((w, i) => {
    const T = (m) => E('vocab[' + (i + 1) + ' ' + (w && w.word) + '] ' + m);
    if (!w || typeof w !== 'object') { T('not object'); return; }
    const expectId = 'w' + String(i + 1).padStart(4, '0');
    if (w.id !== expectId) T('id expected ' + expectId + ' got ' + w.id);
    if (wids.has(w.id)) T('duplicate id'); wids.add(w.id);
    if (exactWords.has(w.word)) T('duplicate word'); exactWords.add(w.word);
    if (lowWords[w.word.toLowerCase()]) { descExtra++; } else lowWords[w.word.toLowerCase()] = w.id;
    if (!isStr(w.word)) T('word missing');
    if (!isStr(w.phonetic) || w.phonetic[0] !== '/' || !/\/$/.test(w.phonetic.trim())) T('bad phonetic: ' + w.phonetic);
    if (!isStr(w.pos)) T('pos missing');
    if (!isStr(w.meaning) || cjkStr(w.meaning) < 1) T('meaning missing/no Chinese');
    if (w.meaning && w.meaning.length > 40) T('meaning too long: ' + w.meaning);
    if (!Array.isArray(w.tags) || !w.tags.length) T('tags missing');
    else {
      if (w.tags.some(t => !['高频', '熟词僻义', '基础'].includes(t))) T('invalid tags ' + w.tags);
      if (w.tags.filter(t => ['高频', '基础'].includes(t)).length !== 1) T('tags must contain exactly one of 高频/基础');
      w.tags.forEach(t => { tagCount[t] = (tagCount[t] || 0) + 1; });
    }
    if (!('example' in w) || !('exampleZh' in w) || !('phrase' in w)) T('example/exampleZh/phrase keys must exist');
    if (typeof w.audio !== 'string' || !/^audio\/list-\d{2,3}\/w\d{4}\.mp3$/.test(w.audio)) T('bad audio path: ' + w.audio);
    if (w.tags && w.tags.includes('高频')) {
      highWords.push(w);
      if (!isStr(w.example) || !isStr(w.exampleZh) || !isStr(w.phrase)) T('high-freq word missing example/exampleZh/phrase');
      else {
        exFilled++; phFilled++;
        const wc = tokCount(w.example);
        if (wc < 6 || wc > 24) T('example length ' + wc + ' not 6-24');
        if (cjkStr(w.example) > 0) T('example contains Chinese');
        if (cjkStr(w.exampleZh) < 3) T('exampleZh too short');
        if (!/[A-Za-z]/.test(w.phrase) || cjkStr(w.phrase) < 2) T('phrase needs English + Chinese: ' + w.phrase);
      }
    } else {
      if (w.example !== '' || w.exampleZh !== '' || w.phrase !== '') {
        if (!isStr(w.example) || !isStr(w.exampleZh) || !isStr(w.phrase)) T('non-high word has partial example fields');
      }
    }
    for (const k of ['word', 'phonetic', 'pos', 'meaning', 'example', 'exampleZh', 'phrase']) {
      if (typeof w[k] !== 'string') T(k + ' must be string');
    }
  });
  S.tags = tagCount;
  S.highWithExample = exFilled; S.highWithPhrase = phFilled;
  S.caseVariantPairs = descExtra;
  if (!approx(tagCount['高频'], 2000, 50)) E('高频 count ' + tagCount['高频'] + ' not ~2000');
  if (tagCount['熟词僻义'] < 50) E('熟词僻义 count ' + tagCount['熟词僻义'] + ' too few');
  if (tagCount['基础'] < 3000) E('基础 count ' + tagCount['基础'] + ' too few');
  // lists
  S.lists = lists.length;
  if (!approx(lists.length, 110, 6)) E('lists count ' + lists.length + ' not ~110');
  const seenInLists = new Set();
  let orderOk = true;
  lists.forEach((l, i) => {
    const expectId = 'list-' + String(i + 1).padStart(2, '0');
    if (l.id !== expectId) E('list[' + (i + 1) + '] id expected ' + expectId + ' got ' + l.id);
    if (l.name !== 'List ' + (i + 1)) E('list ' + l.id + ' name expected List ' + (i + 1));
    if (!Array.isArray(l.wordIds) || l.wordIds.length === 0 || l.wordIds.length > 50) E('list ' + l.id + ' bad wordIds length');
    if (i < lists.length - 1 && l.wordIds.length !== 50) E('list ' + l.id + ' should have 50 words, has ' + l.wordIds.length);
    for (const id of l.wordIds) {
      if (seenInLists.has(id)) E('word ' + id + ' appears in multiple lists');
      seenInLists.add(id);
      const w = words.find(x => x.id === id);
      if (!w) E('list ' + l.id + ' references unknown word ' + id);
      else if (w.audio !== 'audio/' + l.id + '/' + id + '.mp3') E('word ' + id + ' audio path does not match list ' + l.id);
    }
    const expect = words.slice(i * 50, i * 50 + 50).map(x => x.id);
    if (l.wordIds.length !== expect.length || l.wordIds.some((x, j) => x !== expect[j])) orderOk = false;
  });
  if (seenInLists.size !== words.length) E('lists cover ' + seenInLists.size + ' words, expected ' + words.length);
  if (!orderOk) E('list wordIds do not follow the sequential word order');
  // audio files
  const audioDir = path.join(OUT, 'audio');
  S.audio = { expected: words.length, missing: 0, empty: 0, badHeader: 0, bytes: 0, files: 0, lists: 0 };
  let audioSum = 0;
  const listDirs = fs.existsSync(audioDir) ? fs.readdirSync(audioDir).filter(d => fs.statSync(path.join(audioDir, d)).isDirectory()) : [];
  S.audio.lists = listDirs.length;
  for (const d of listDirs) {
    for (const f of fs.readdirSync(path.join(audioDir, d))) {
      if (!f.endsWith('.mp3')) continue;
      const st = fs.statSync(path.join(audioDir, d, f));
      S.audio.files++; audioSum += st.size;
    }
  }
  for (const w of words) {
    const p = path.join(OUT, w.audio || '');
    if (!fs.existsSync(p)) { S.audio.missing++; if (S.audio.missing <= 5) E('audio missing: ' + w.audio); continue; }
    const st = fs.statSync(p);
    if (st.size < 500) { S.audio.empty++; if (S.audio.empty <= 5) E('audio too small (' + st.size + '): ' + w.audio); }
    const fd = fs.openSync(p, 'r');
    const b = Buffer.alloc(4); fs.readSync(fd, b, 0, 4, 0); fs.closeSync(fd);
    if (!(b[0] === 0xFF && (b[1] & 0xE0) === 0xE0)) { S.audio.badHeader++; if (S.audio.badHeader <= 5) E('bad MP3 header in ' + w.audio + ': ' + b.toString('hex')); }
    S.audio.bytes += st.size;
  }
  if (S.audio.files !== words.length) E('audio file count on disk ' + S.audio.files + ' != words ' + words.length);
  const sizeMB = audioSum / (1024 * 1024);
  S.audio.totalMB = +sizeMB.toFixed(2);
  S.audio.avgKB = +(audioSum / words.length / 1024).toFixed(2);
  if (sizeMB < 11 || sizeMB > 22) E('audio total size ' + sizeMB.toFixed(2) + ' MB not in 11-22 MB');
  // vocabulary diversity + uniqueness of examples
  const exSet = new Set();
  let dupEx = 0;
  for (const w of highWords) { if (w.example) { const k = w.example.toLowerCase().trim(); if (exSet.has(k)) dupEx++; exSet.add(k); } }
  S.exampleDup = dupEx;
  if (dupEx > 0) W('duplicate example sentences: ' + dupEx);
  S.wordCount = words.length;
}

// ---------- 2. READINGS ----------
const TOPICS = ['经济', '科技', '社会', '教育', '环境', '心理', '文化', '健康'];
const RANGES = { '简单': [300, 350], '中等': [380, 430], '较难': [440, 500] };
const MINUTES = { '简单': [5, 6], '中等': [7, 8], '较难': [9, 10] };
const DIFF_TOPIC_EXPECT = {
  '简单': { '经济': 3, '科技': 3, '社会': 2, '教育': 2, '环境': 2, '心理': 2, '文化': 2, '健康': 2 },
  '中等': { '经济': 3, '科技': 3, '社会': 3, '教育': 3, '环境': 3, '心理': 3, '文化': 3, '健康': 3 },
  '较难': { '经济': 2, '科技': 2, '社会': 3, '教育': 2, '环境': 2, '心理': 2, '文化': 2, '健康': 3 },
};
const SAFE_TAGS = new Set(['p', 'span', 'em', 'b', 'strong', 'i', 'br']);
function checkFragment(html, { allowSpan, emOnlyInTerm }) {
  const errs = [];
  if (typeof html !== 'string' || !html.trim()) return ['empty html'];
  let i = 0; const stack = []; const top = [];
  while (i < html.length) {
    const lt = html.indexOf('<', i);
    const txt = lt === -1 ? html.slice(i) : html.slice(i, lt);
    if (/[<>]/.test(txt)) errs.push('raw < or > in text');
    if (lt === -1) break;
    const gt = html.indexOf('>', lt);
    if (gt === -1) { errs.push('unclosed tag'); break; }
    const raw = html.slice(lt + 1, gt).trim();
    if (raw.startsWith('!')) { errs.push('comment/doctype not allowed'); i = gt + 1; continue; }
    const closing = raw.startsWith('/');
    const nm = raw.match(/^\/?([a-zA-Z0-9]+)/);
    if (!nm) { errs.push('malformed tag <' + raw + '>'); i = gt + 1; continue; }
    const name = nm[1].toLowerCase();
    if (!SAFE_TAGS.has(name)) { errs.push('tag <' + name + '> not allowed'); i = gt + 1; continue; }
    if (name === 'span' && !allowSpan) errs.push('span not allowed');
    if (closing) {
      if (raw !== '/' + name) errs.push('bad closing tag');
      if (!stack.length || stack[stack.length - 1] !== name) errs.push('mismatched </' + name + '>');
      else { stack.pop(); if (!stack.length) top.push(name); }
      i = gt + 1; continue;
    }
    if (name === 'br') { i = gt + 1; continue; }
    if (/\/$/.test(raw)) { errs.push('self-closing not allowed'); i = gt + 1; continue; }
    if (name === 'p' && stack.length) errs.push('nested <p>');
    if (name === 'span') {
      if (stack.includes('span')) errs.push('nested span');
      const attrs = {};
      const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*"([^"]*)"/g; let m;
      while ((m = re.exec(raw.slice(nm[1].length)))) attrs[m[1].toLowerCase()] = m[2];
      if (Object.keys(attrs).sort().join(',') !== 'class,data-gloss') errs.push('span must have only class + data-gloss');
      if (!['gloss', 'term'].includes(attrs['class'])) errs.push('bad span class ' + attrs['class']);
      if (!/^g\d+$/.test(attrs['data-gloss'] || '')) errs.push('bad data-gloss');
      if (/style=|on\w+=/i.test(raw)) errs.push('bad attr in span');
    }
    stack.push(name);
    i = gt + 1;
  }
  if (stack.length) errs.push('unclosed tags: ' + stack.join(','));
  if (top.some(t => t !== 'p')) errs.push('top-level must be <p> only');
  if (emOnlyInTerm) {
    const withoutTerms = html.replace(/<span\s+class="term"[^>]*>[\s\S]*?<\/span>/g, '');
    if (/<em>|<\/em>/i.test(withoutTerms)) errs.push('<em> only allowed inside span.term');
  }
  return errs;
}
function validateReadings() {
  const R = loadJs('kao-readings', 'KAO_READINGS');
  if (!R) return;
  const S = stats.readings = { difficulties: {}, topics: {}, totalWords: 0, glossaryItems: 0, terms: 0, summaryWords: [] };
  if (R.version !== 1) E('readings.version != 1');
  if (!isStr(R.title)) E('readings.title missing');
  if (!isStr(R.disclaimer) || !/非考研真题/.test(R.disclaimer)) E('readings.disclaimer missing or lacks 非考研真题');
  const rs = Array.isArray(R.readings) ? R.readings : [];
  S.count = rs.length;
  if (rs.length !== 60) E('readings count ' + rs.length + ' != 60');
  const ids = new Set();
  const titles = new Set();
  const mat = {};
  rs.forEach((r, idx) => {
    const T = (m) => E('reading[' + (r && r.id) + '] ' + m);
    if (!r || typeof r !== 'object') { T('not object'); return; }
    const expectId = 'rd-' + String(idx + 1).padStart(2, '0');
    if (r.id !== expectId) T('id expected ' + expectId + ' got ' + r.id);
    if (ids.has(r.id)) T('duplicate id'); ids.add(r.id);
    if (titles.has(r.title)) T('duplicate title'); titles.add(r.title);
    const req = ['id', 'title', 'topic', 'difficulty', 'wordCount', 'minutes', 'html', 'glossary', 'englishSummary', 'translationHtml', 'sourceNote'];
    for (const k of req) if (r[k] === undefined || r[k] === null || r[k] === '') T('missing ' + k);
    if (!TOPICS.includes(r.topic)) T('bad topic ' + r.topic);
    if (!RANGES[r.difficulty]) T('bad difficulty ' + r.difficulty);
    if (!isStr(r.title) || /[<>]/.test(r.title) || cjkStr(r.title) > 0) T('bad title');
    if (!Number.isInteger(r.minutes) || !MINUTES[r.difficulty] || r.minutes < MINUTES[r.difficulty][0] || r.minutes > MINUTES[r.difficulty][1]) T('bad minutes ' + r.minutes);
    S.difficulties[r.difficulty] = (S.difficulties[r.difficulty] || 0) + 1;
    S.topics[r.topic] = (S.topics[r.topic] || 0) + 1;
    mat[r.difficulty] = mat[r.difficulty] || {}; mat[r.difficulty][r.topic] = (mat[r.difficulty][r.topic] || 0) + 1;
    // html
    if (!/^<p>[\s\S]*<\/p>$/.test((r.html || '').trim())) T('html must start <p> and end </p>');
    checkFragment((r.html || '').trim(), { allowSpan: true, emOnlyInTerm: true }).forEach(e => T('html: ' + e));
    const actual = readingWordCount(r.html || '');
    const range = RANGES[r.difficulty];
    if (range && (actual < range[0] || actual > range[1])) T('actual word count ' + actual + ' outside ' + range[0] + '-' + range[1]);
    if (!Number.isInteger(r.wordCount) || Math.abs(r.wordCount - actual) > 5) T('wordCount ' + r.wordCount + ' vs actual ' + actual + ' diff > 5');
    if (r.wordCount !== actual) W('[' + r.id + '] wordCount ' + r.wordCount + ' != actual ' + actual);
    S.totalWords += actual;
    if (/[一-鿿]/.test(htmlText(r.html || ''))) T('Chinese outside <em> hints');
    if (/&[a-z#0-9]+;/i.test(r.html || '')) { if (/&(?!amp;|lt;|gt;|quot;|#39;|nbsp;)[a-z#0-9]+;/i.test(r.html)) T('unsupported entity in html'); }
    // paragraphs
    const paras = (r.html || '').match(/<p>[\s\S]*?<\/p>/g) || [];
    if (paras.length < 3 || paras.length > 8) T('paragraphs ' + paras.length + ' not 3-8');
    // glossary
    const gl = Array.isArray(r.glossary) ? r.glossary : [];
    if (gl.length < 8 || gl.length > 15) T('glossary size ' + gl.length + ' not 8-15');
    const gmap = {};
    let terms = 0, wordsG = 0;
    gl.forEach((g, i) => {
      if (!g || typeof g !== 'object') { T('glossary item not object'); return; }
      if (g.id !== 'g' + (i + 1)) T('glossary id expected g' + (i + 1));
      if (gmap[g.id]) T('duplicate glossary id ' + g.id);
      gmap[g.id] = g;
      if (!isStr(g.word)) T('glossary missing word');
      if (!isStr(g.phonetic) || g.phonetic[0] !== '/' || !/\/$/.test(g.phonetic.trim())) T('glossary bad phonetic for ' + g.word);
      if (!isStr(g.meaning)) T('glossary missing meaning for ' + g.word);
      if (g.kind === 'term') {
        terms++;
        if (!isStr(g.hint) || cjkStr(g.hint) < 1) T('term missing hint: ' + g.word);
      } else if (g.kind === 'word') {
        wordsG++;
        if ('hint' in g && g.hint) T('word entry must not have hint: ' + g.word);
      } else T('bad glossary kind: ' + g.kind);
    });
    if (terms < 3 || terms > 8) T('term count ' + terms + ' not 3-8');
    if (wordsG < 2) T('gloss word count ' + wordsG + ' too few');
    S.glossaryItems += gl.length; S.terms += terms;
    // spans vs glossary
    const spans = [];
    const sre = /<span\s+([^>]*)>([\s\S]*?)<\/span>/g; let sm;
    while ((sm = sre.exec(r.html || ''))) {
      const attrs = {};
      const are = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*"([^"]*)"/g; let am;
      while ((am = are.exec(sm[1]))) attrs[am[1].toLowerCase()] = am[2];
      spans.push({ cls: attrs['class'], gid: attrs['data-gloss'], inner: sm[2] });
    }
    const seen = {};
    spans.forEach(s => {
      const g = gmap[s.gid];
      if (!g) { T('span references unknown ' + s.gid); return; }
      if (seen[s.gid]) T('glossary id ' + s.gid + ' used more than once');
      seen[s.gid] = true;
      const expectCls = g.kind === 'term' ? 'term' : 'gloss';
      if (s.cls !== expectCls) T('span ' + s.gid + ' class should be ' + expectCls);
      const inner = s.inner.replace(/\s+/g, ' ').trim();
      if (g.kind === 'word') {
        if (/<[^>]+>/.test(inner) || inner.toLowerCase() !== String(g.word).trim().toLowerCase()) T('gloss span ' + s.gid + ' text mismatch: ' + inner);
      } else {
        const m = inner.match(/^(.+?)<em>([^<]+)<\/em>$/);
        if (!m) T('term span ' + s.gid + ' must be word<em>hint</em>');
        else {
          if (m[1].trim().toLowerCase() !== String(g.word).trim().toLowerCase()) T('term span ' + s.gid + ' word mismatch');
          if (m[2].trim() !== String(g.hint).trim()) T('term span ' + s.gid + ' hint mismatch');
        }
      }
    });
    gl.forEach(g => { if (g && !seen[g.id]) T('glossary ' + g.id + ' (' + g.word + ') not referenced in html'); });
    // summary
    if (typeof r.englishSummary === 'string') {
      const s = r.englishSummary.trim();
      const wc = tokCount(s);
      S.summaryWords.push(wc);
      if (wc < 60 || wc > 100) T('summary words ' + wc + ' not 60-100');
      const sents = s.split(/[.!?]+(?=\s|$)/).map(x => x.trim()).filter(Boolean);
      if (sents.length < 3 || sents.length > 4) T('summary sentences ' + sents.length + ' not 3-4');
      if (cjkStr(s) > 0) T('summary contains Chinese');
      if (/https?:|www\./i.test(s)) T('summary contains URL');
      const artW = enTokens(htmlText(r.html || ''));
      const sumW = enTokens(s);
      const grams = new Set();
      for (let i = 0; i + 6 <= artW.length; i++) grams.add(artW.slice(i, i + 6).join(' '));
      for (let i = 0; i + 6 <= sumW.length; i++) {
        if (grams.has(sumW.slice(i, i + 6).join(' '))) { T('summary copies 6+ words from article: "' + sumW.slice(i, i + 6).join(' ') + '"'); break; }
      }
      const s1 = enTokens(sents[0] || '').slice(0, 6).join(' ');
      const sLast = enTokens(sents[sents.length - 1] || '').slice(0, 6).join(' ');
      if (s1 && grams.has(s1)) T('summary copies article opening');
      if (sLast && grams.has(sLast)) T('summary copies article closing');
    }
    // translation
    if (typeof r.translationHtml === 'string') {
      const th = r.translationHtml.trim();
      if (!/^<p>[\s\S]*<\/p>$/.test(th)) T('translationHtml must start <p> and end </p>');
      checkFragment(th, { allowSpan: false, emOnlyInTerm: false }).forEach(e => T('translation: ' + e));
      if (/<span/i.test(th)) T('translation must not contain span');
      const tps = th.match(/<p>[\s\S]*?<\/p>/g) || [];
      if (tps.length < 2) T('translation needs >= 2 paragraphs');
      const cjkN = cjkStr(th.replace(/<[^>]+>/g, ''));
      if (cjkN < 1.0 * (r.wordCount || 0)) T('translation too short: ' + cjkN + ' chars vs ' + r.wordCount + ' words');
      if (Math.abs(tps.length - paras.length) > 1) W('[' + r.id + '] paragraph count html=' + paras.length + ' translation=' + tps.length);
      if (/[A-Za-z]{4,}\s+[A-Za-z]{4,}\s+[A-Za-z]{4,}/.test(th.replace(/<[^>]+>/g, ''))) W('[' + r.id + '] translation contains long English text');
    }
    if (typeof r.sourceNote === 'string') {
      if (!/原创/.test(r.sourceNote) || !/非考研真题/.test(r.sourceNote)) T('sourceNote must contain 原创 and 非考研真题');
    }
    const flat = JSON.stringify(r);
    if (/https?:\/\//i.test(flat)) T('contains http URL');
    if (/www\./i.test(flat)) T('contains www.');
    if (/<script|<img|<iframe|<a\s/i.test(flat)) T('contains forbidden tag');
    if (/javascript:/i.test(flat)) T('contains javascript:');
    if (/\son\w+\s*=/i.test(flat)) T('contains event handler');
  });
  // aggregate checks
  const expD = { '简单': 18, '中等': 24, '较难': 18 };
  for (const d of ['简单', '中等', '较难']) if (S.difficulties[d] !== expD[d]) E('difficulty ' + d + ' count ' + S.difficulties[d] + ' != ' + expD[d]);
  for (const t of TOPICS) if ((S.topics[t] || 0) < 7 || (S.topics[t] || 0) > 8) E('topic ' + t + ' count ' + (S.topics[t] || 0) + ' not 7-8');
  for (const d of ['简单', '中等', '较难']) for (const t of TOPICS) {
    const got = (mat[d] && mat[d][t]) || 0;
    if (got !== DIFF_TOPIC_EXPECT[d][t]) E('matrix ' + d + '/' + t + ' = ' + got + ', expected ' + DIFF_TOPIC_EXPECT[d][t]);
  }
  S.avgWords = Math.round(S.totalWords / rs.length);
  S.matrix = DIFF_TOPIC_EXPECT;
}

// ---------- 3. WRITING ----------
function validateWriting() {
  const Wr = loadJs('kao-writing', 'KAO_WRITING');
  if (!Wr) return;
  const S = stats.writing = { groups: 0, items: 0, parts: 0, sentences: 0, swaps: 0, tips: 0, demoMin: 999, demoMax: 0, perGroup: {} };
  if (Wr.version !== 1) E('writing.version != 1');
  if (!isStr(Wr.title)) E('writing.title missing');
  if (!isStr(Wr.disclaimer)) E('writing.disclaimer missing');
  const groups = Array.isArray(Wr.groups) ? Wr.groups : [];
  S.groups = groups.length;
  const expectGroups = [['xiaozuowen', '小作文'], ['dayitu', '大作文 · 图画'], ['dazhuangtu', '大作文 · 图表'], ['universal', '万能句型']];
  if (groups.length !== 4) E('writing groups count ' + groups.length + ' != 4');
  groups.forEach((g, gi) => {
    const ex = expectGroups[gi] || [];
    if (g.id !== ex[0]) E('group[' + gi + '] id expected ' + ex[0] + ' got ' + g.id);
    if (g.name !== ex[1]) E('group ' + g.id + ' name expected ' + ex[1] + ' got ' + g.name);
    if (!isStr(g.subtitle)) E('group ' + g.id + ' subtitle missing');
    const items = Array.isArray(g.items) ? g.items : [];
    S.perGroup[g.id] = items.length;
    if (items.length < 5 || items.length > 8) E('group ' + g.id + ' items ' + items.length + ' not 5-8');
    items.forEach((it, ii) => {
      const T = (m) => E('writing[' + g.id + '/' + (it && it.id) + '] ' + m);
      if (!it || typeof it !== 'object') { T('not object'); return; }
      S.items++;
      if (!isStr(it.id) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(it.id)) T('bad id');
      if (!isStr(it.name)) T('name missing');
      if (!isStr(it.scene) || it.scene.length < 8) T('scene missing/short');
      const parts = Array.isArray(it.parts) ? it.parts : [];
      if (parts.length < 3 || parts.length > 5) T('parts ' + parts.length + ' not 3-5');
      let sents = 0, xx = 0, partsXX = 0;
      parts.forEach((p, pi) => {
        S.parts++;
        if (!isStr(p.label)) T('part ' + (pi + 1) + ' label missing');
        const ss = Array.isArray(p.sentences) ? p.sentences : [];
        if (ss.length < 2 || ss.length > 5) T('part ' + (pi + 1) + ' sentences ' + ss.length + ' not 2-5');
        let pxx = 0;
        ss.forEach((s, si) => {
          S.sentences++; sents++;
          if (!s || !isStr(s.en) || !isStr(s.zh)) { T('sentence missing en/zh'); return; }
          if (!/[A-Za-z]/.test(s.en)) T('en has no English');
          if (cjkStr(s.en) > 0) T('en contains Chinese');
          if (cjkStr(s.zh) < 2) T('zh too short');
          if (s.en.includes('××')) { xx++; pxx++; }
        });
        if (pxx > 0) partsXX++;
      });
      if (sents < 6) T('total sentences ' + sents + ' too few');
      if (xx < 3) T('only ' + xx + ' sentences with ×× (need >=3)');
      if (partsXX < 2) T('only ' + partsXX + ' parts with ×× (need >=2)');
      const swaps = Array.isArray(it.swaps) ? it.swaps : [];
      if (swaps.length < 3 || swaps.length > 8) T('swaps ' + swaps.length + ' not 3-8');
      swaps.forEach((sw, si) => {
        S.swaps++;
        if (!sw || !isStr(sw.basic) || !isStr(sw.better)) T('swap ' + (si + 1) + ' missing basic/better');
        else if (sw.basic.trim().toLowerCase() === sw.better.trim().toLowerCase()) T('swap basic == better');
      });
      const tips = Array.isArray(it.tips) ? it.tips : [];
      if (tips.length < 1 || tips.length > 3) T('tips ' + tips.length + ' not 1-3');
      tips.forEach(t => { S.tips++; if (!isStr(t) || cjkStr(t) < 4) T('tip too short'); });
      if (!isStr(it.demo)) T('demo missing');
      else {
        const dw = tokCount(it.demo);
        S.demoMin = Math.min(S.demoMin, dw); S.demoMax = Math.max(S.demoMax, dw);
        if (dw < 100 || dw > 150) T('demo words ' + dw + ' not 100-150');
        if (cjkStr(it.demo) > 0) T('demo contains Chinese');
        if (it.demo.includes('××')) T('demo should be a finished paragraph, not contain ××');
      }
      const flat = JSON.stringify(it);
      if (/https?:\/\/|www\.|<script|javascript:/i.test(flat)) T('forbidden string');
    });
  });
  if (S.items < 22 || S.items > 28) E('writing total items ' + S.items + ' not 22-28');
  // unique ids globally
  const used = new Set();
  for (const g of groups) for (const it of (g.items || [])) { if (used.has(it.id)) E('duplicate writing item id ' + it.id); used.add(it.id); }
}

// ---------- run ----------
try {
  validateVocab();
  validateReadings();
  validateWriting();
} catch (e) {
  E('validator crashed: ' + e.stack);
}
const summary = {
  vocab: stats.vocab ? { words: stats.vocab.words, lists: stats.vocab.lists, tags: stats.vocab.tags, highWithExample: stats.vocab.highWithExample, audio: stats.vocab.audio } : null,
  readings: stats.readings ? { count: stats.readings.count, difficulties: stats.readings.difficulties, topics: stats.readings.topics, totalWords: stats.readings.totalWords, avgWords: stats.readings.avgWords, glossaryItems: stats.readings.glossaryItems, terms: stats.readings.terms, summaryWords: [Math.min(...stats.readings.summaryWords), Math.max(...stats.readings.summaryWords)] } : null,
  writing: stats.writing ? { groups: stats.writing.groups, items: stats.writing.items, perGroup: stats.writing.perGroup, parts: stats.writing.parts, sentences: stats.writing.sentences, swaps: stats.writing.swaps, tips: stats.writing.tips, demoWords: [stats.writing.demoMin, stats.writing.demoMax] } : null,
};
console.log('=== STATS ===');
console.log(JSON.stringify(summary, null, 2));
if (warns.length) { console.log('\n=== WARNINGS (' + warns.length + ') ==='); warns.slice(0, 40).forEach(w => console.log(' ! ' + w)); if (warns.length > 40) console.log(' ...'); }
if (errors.length) {
  console.log('\n=== ERRORS (' + errors.length + ') ===');
  errors.slice(0, 100).forEach(e => console.log(' x ' + e));
  if (errors.length > 100) console.log(' ... (' + (errors.length - 100) + ' more)');
  process.exit(1);
}
console.log('\nALL CHECKS PASSED');
