/* kao_v2 DEMO 数据结构校验（node vm 加载 4 份 data 脚本） */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const DATA_DIR = path.join(__dirname, "..", "data");
const logs = [];
let pass = 0, fail = 0;
const log = (...a) => { const l = a.join(" "); logs.push(l); console.log(l); };
const assert = (cond, msg) => { if (cond) pass++; else { fail++; log("  [FAIL] " + msg); } };
const eq = (a, b, msg) => assert(a === b, msg + " (expected " + JSON.stringify(b) + ", got " + JSON.stringify(a) + ")");

const ctx = { window: {} };
vm.createContext(ctx);
for (const f of ["kao-politics.js", "kao-vocab.js", "kao-readings.js", "kao-writing.js"]) {
  const src = fs.readFileSync(path.join(DATA_DIR, f), "utf8");
  assert(/DEMO DATA，集成时整体替换/.test(src.slice(0, 260)), f + " header notes DEMO DATA");
  vm.runInContext(src, ctx, { filename: f });
}
const P = ctx.window.KAO_POLITICS, V = ctx.window.KAO_VOCAB, R = ctx.window.KAO_READINGS, W = ctx.window.KAO_WRITING;

log("== 政治 window.KAO_POLITICS ==");
assert(!!P && P.version === 1, "version 1");
const modIds = ["mayuan", "xixiang", "maozhongte", "shigang", "sixiu", "shizheng"];
eq(P.modules.map((m) => m.id).join(","), modIds.join(","), "6 modules fixed ids");
eq(P.modules.map((m) => m.short).join(","), "马原,习思想,毛中特,史纲,思修法治,时政", "module shorts");
const qids = new Set();
let bad = [];
for (const q of P.questions) {
  if (qids.has(q.id)) bad.push("dup " + q.id);
  qids.add(q.id);
  if (!Array.isArray(q.options) || q.options.length !== 4) bad.push(q.id + " options!=4");
  if (!["single", "multiple"].includes(q.kind)) bad.push(q.id + " kind");
  if (q.kind === "single" && !(Number.isInteger(q.answer) && q.answer >= 0 && q.answer <= 3)) bad.push(q.id + " single answer");
  if (q.kind === "multiple" && !(Array.isArray(q.answer) && q.answer.length >= 2 && q.answer.length <= 4 && q.answer.every((a, i, ar) => a >= 0 && a <= 3 && (i === 0 || a > ar[i - 1])))) bad.push(q.id + " multiple answer");
  if (!modIds.includes(q.moduleId)) bad.push(q.id + " moduleId");
  if (!["真题", "原创"].includes(q.source)) bad.push(q.id + " source");
  if (!q.stemHtml || q.stemHtml.length < 10) bad.push(q.id + " stem");
  if (!q.explanation || q.explanation.length < 30) bad.push(q.id + " explanation");
  if (/<script|https?:\/\/|onclick=/i.test(q.stemHtml + q.explanation + q.options.join(""))) bad.push(q.id + " unsafe html");
  if (!q.sourceNote) bad.push(q.id + " sourceNote");
  if (!q.year || !q.number) bad.push(q.id + " year/number");
}
eq(bad.length, 0, "question field checks: " + bad.join("; "));
const orig = P.questions.filter((q) => q.source === "原创");
assert(orig.length >= 30, "≥30 original questions (" + orig.length + ")");
log("  total " + P.questions.length + " = 原创 " + orig.length + " + 真题 " + (P.questions.length - orig.length) + "；single " + P.questions.filter((q) => q.kind === "single").length + " / multiple " + P.questions.filter((q) => q.kind === "multiple").length);
for (const m of P.modules) {
  const oq = orig.filter((q) => q.moduleId === m.id);
  assert(oq.length >= 5, "module " + m.id + " has ≥5 original questions (" + oq.length + ")");
  assert(oq.some((q) => q.kind === "single") && oq.some((q) => q.kind === "multiple"), "module " + m.id + " has single + multiple in originals");
}
assert(P.papers.length >= 1, "≥1 paper");
for (const p of P.papers) {
  const qs = p.questionIds.map((id) => P.questions.find((q) => q.id === id));
  eq(p.questionIds.length, 33, p.id + " 33 questionIds");
  assert(qs.every(Boolean), p.id + " all questionIds exist");
  const s = qs.filter((q) => q.kind === "single").length, m = qs.filter((q) => q.kind === "multiple").length;
  eq(s, 16, p.id + " 16 single");
  eq(m, 17, p.id + " 17 multiple");
  eq(s * 1 + m * 2, p.fullScore || 50, p.id + " points sum = fullScore " + (p.fullScore || 50));
  assert(qs.every((q) => q.year === p.year), p.id + " question years match paper year");
  assert(new Set(p.questionIds).size === 33, p.id + " unique questionIds");
}
log("  papers: " + P.papers.map((p) => p.id + "(" + p.year + ", " + p.questionIds.length + "题, 满分" + p.fullScore + ", " + p.minutes + "min)").join(", "));

log("");
log("== 词汇 window.KAO_VOCAB ==");
assert(!!V && V.version === 1, "version 1");
assert(Array.isArray(V.lists) && V.lists.length >= 2, "≥2 lists (" + V.lists.length + ")");
assert(V.words.length >= 60, "≥60 words (" + V.words.length + ")");
eq(V.dailyGoalOptions.join(","), "20,30,50", "dailyGoalOptions 20/30/50");
const wids = new Set();
let wbad = [];
for (const w of V.words) {
  if (wids.has(w.id)) wbad.push("dup " + w.id);
  wids.add(w.id);
  for (const f of ["id", "word", "phonetic", "pos", "meaning", "example", "exampleZh", "phrase"]) if (!w[f]) wbad.push(w.id + " missing " + f);
  if (!Array.isArray(w.tags) || !w.tags.length) wbad.push(w.id + " tags");
  if (w.tags.some((t) => !["高频", "熟词僻义", "基础"].includes(t))) wbad.push(w.id + " bad tag");
  if (typeof w.audio !== "string") wbad.push(w.id + " audio type");
}
eq(wbad.length, 0, "word field checks: " + wbad.join("; "));
for (const l of V.lists) {
  assert(l.wordIds.length >= 10, "list " + l.id + " words >= 10 (" + l.wordIds.length + ")");
  assert(l.wordIds.every((id) => wids.has(id)), "list " + l.id + " wordIds all exist");
}
const audioEmpty = V.words.filter((w) => !w.audio).length;
const audioData = V.words.filter((w) => /^data:audio\//.test(w.audio)).length;
const audioMissing = V.words.filter((w) => w.audio && !/^data:/.test(w.audio)).length;
log("  words " + V.words.length + "；audio 空 " + audioEmpty + " / data URI " + audioData + " / 缺失路径(降级测试) " + audioMissing);
assert(audioEmpty > 0 && audioData > 0 && audioMissing > 0, "audio degradation cases present");
const tagCounts = { "高频": 0, "熟词僻义": 0, "基础": 0 };
V.words.forEach((w) => w.tags.forEach((t) => tagCounts[t]++));
log("  tags: " + JSON.stringify(tagCounts));

log("");
log("== 阅读 window.KAO_READINGS ==");
assert(!!R && R.version === 1, "version 1");
assert(R.readings.length >= 3, "≥3 readings (" + R.readings.length + ")");
const diffs = new Set(R.readings.map((r) => r.difficulty));
assert(diffs.has("简单") && diffs.has("中等") && diffs.has("较难"), "covers 简单/中等/较难");
const strip = (h) => h.replace(/<[^>]+>/g, " ").replace(/&[a-z]+;/g, " ");
const rbad = [];
for (const r of R.readings) {
  for (const f of ["id", "title", "topic", "difficulty", "html", "englishSummary", "translationHtml", "sourceNote"]) if (!r[f]) rbad.push(r.id + " missing " + f);
  if (!/非考研真题原文/.test(r.sourceNote)) rbad.push(r.id + " sourceNote");
  const words = strip(r.html).trim().split(/\s+/).filter(Boolean).length;
  if (Math.abs(words - r.wordCount) > 4) rbad.push(r.id + " wordCount " + r.wordCount + " vs actual " + words);
  const sumWords = strip(r.englishSummary).trim().split(/\s+/).length;
  if (sumWords < 60 || sumWords > 100) rbad.push(r.id + " summary words " + sumWords);
  const htmlGloss = [...r.html.matchAll(/data-gloss="(g\d+)"/g)].map((m) => m[1]);
  const glos = r.glossary.map((g) => g.id);
  if (htmlGloss.length !== r.glossary.length) rbad.push(r.id + " gloss spans " + htmlGloss.length + " vs glossary " + r.glossary.length);
  if (htmlGloss.some((g) => !glos.includes(g)) || glos.some((g) => !htmlGloss.includes(g))) rbad.push(r.id + " gloss id mismatch");
  const terms = r.glossary.filter((g) => g.kind === "term");
  if (terms.length < 3 || terms.length > 8) rbad.push(r.id + " terms " + terms.length);
  if (r.glossary.length < 8 || r.glossary.length > 15) rbad.push(r.id + " glossary " + r.glossary.length);
  if (terms.some((g) => !g.hint)) rbad.push(r.id + " term without hint");
  if (r.glossary.some((g) => !["word", "term"].includes(g.kind) || !g.word || !g.phonetic || !g.meaning)) rbad.push(r.id + " glossary fields");
  const termSpans = (r.html.match(/class="term"/g) || []).length;
  const wordSpans = (r.html.match(/class="gloss"/g) || []).length;
  if (termSpans !== terms.length) rbad.push(r.id + " term spans " + termSpans + " vs " + terms.length);
  if (wordSpans !== r.glossary.length - terms.length) rbad.push(r.id + " word spans mismatch");
  if (!/<span class="term"[^>]*>[^<]+<em>[^<]+<\/em><\/span>/.test(r.html)) rbad.push(r.id + " term em pattern");
  if (!/<p>/.test(r.translationHtml)) rbad.push(r.id + " translation paragraphs");
  if (/<script|https?:\/\/|onclick=/i.test(r.html + r.translationHtml)) rbad.push(r.id + " unsafe html");
  log("  " + r.id + " " + r.difficulty + "·" + r.topic + " " + r.wordCount + "词/" + r.minutes + "min summary " + sumWords + "w glossary " + r.glossary.length + " (terms " + terms.length + ")");
}
eq(rbad.length, 0, "reading field checks: " + rbad.join("; "));

log("");
log("== 作文 window.KAO_WRITING ==");
assert(!!W && W.version === 1, "version 1");
eq(W.groups.map((g) => g.id).join(","), "xiaozuowen,dayitu,dazhuangtu,universal", "4 groups fixed ids");
let wtotal = 0;
const wwbad = [];
for (const g of W.groups) {
  assert(g.items.length >= 1 && g.items.length <= 2, "group " + g.id + " items 1–2 (" + g.items.length + ")");
  for (const it of g.items) {
    wtotal++;
    for (const f of ["id", "name", "scene", "demo"]) if (!it[f]) wwbad.push(g.id + "/" + it.id + " missing " + f);
    if (!Array.isArray(it.parts) || it.parts.length < 2) wwbad.push(it.id + " parts");
    (it.parts || []).forEach((p) => { if (!p.label || !p.sentences || !p.sentences.length) wwbad.push(it.id + " part"); (p.sentences || []).forEach((s, i) => { if (!s.en || !s.zh) wwbad.push(it.id + " sentence " + i); }); });
    if (!Array.isArray(it.swaps) || !it.swaps.length || it.swaps.some((s) => !s.basic || !s.better)) wwbad.push(it.id + " swaps");
    if (!Array.isArray(it.tips) || !it.tips.length) wwbad.push(it.id + " tips");
    const dw = it.demo.trim().split(/\s+/).length;
    if (dw < 80 || dw > 170) wwbad.push(it.id + " demo words " + dw);
    log("  " + g.id + "/" + it.id + " parts " + it.parts.length + " sentences " + it.parts.reduce((a, p) => a + p.sentences.length, 0) + " swaps " + it.swaps.length + " tips " + it.tips.length + " demo " + dw + "w");
  }
}
eq(wwbad.length, 0, "writing field checks: " + wwbad.join("; "));
log("  groups 4 / templates " + wtotal);

log("");
log("==== VALIDATE SUMMARY: pass=" + pass + " fail=" + fail + " ====");
if (fail) log("FAILURES: " + fail);
const out = path.join(__dirname, "qa-validate-data.log");
fs.writeFileSync(out, logs.join("\n") + "\n");
console.log("log written: " + out);
process.exit(fail ? 1 : 0);
