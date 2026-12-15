/* kao_v2 QA · 360 / 390 / 412 三视口：种子数据 + 18 个主要页面截图 + 横向溢出 / 4 Tab 不换行 / 触控尺寸 / console / 外部请求 */
const fs = require("fs");
const path = require("path");
const { createCtx } = require("./qa-helpers");

function seedInPage() {
  var pad = function (n) { return n < 10 ? "0" + n : "" + n; };
  var f = function (d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); };
  var t = new Date();
  var mk = function (k) { return new Date(t.getFullYear(), t.getMonth(), t.getDate() + k); };
  var today = f(t), yest = f(mk(-1)), tom = f(mk(1)), plus2 = f(mk(2)), plus15 = f(mk(15));
  var now = Date.now();
  var P = window.KAO_POLITICS, R = window.KAO_READINGS;
  var qmap = {}; P.questions.forEach(function (q) { qmap[q.id] = q; });
  function put(k, obj) {
    var s = JSON.stringify(obj);
    localStorage.setItem(k, s); localStorage.setItem(k + "_backup", s);
  }

  /* ===== 政治 ===== */
  var wrong = {
    "zz-orig-0001": { count: 2, lastWrongAt: now - 3600e3, lastWrongChoice: "C", rightCount: 1, corrected: false, correctedAt: null },
    "zz-2026-17": { count: 2, lastWrongAt: now - 1200e3, lastWrongChoice: "AB", rightCount: 0, corrected: false, correctedAt: null },
    "zz-orig-0017": { count: 1, lastWrongAt: now - 600e3, lastWrongChoice: "D", rightCount: 0, corrected: false, correctedAt: null },
    "zz-orig-0014": { count: 1, lastWrongAt: now - 300e3, lastWrongChoice: "B", rightCount: 0, corrected: false, correctedAt: null },
    "zz-orig-0026": { count: 1, lastWrongAt: now - 86400e3, lastWrongChoice: "A", rightCount: 2, corrected: true, correctedAt: now - 7200e3 },
    "zz-orig-0031": { count: 1, lastWrongAt: now - 172800e3, lastWrongChoice: "B", rightCount: 2, corrected: true, correctedAt: now - 86400e3 }
  };
  var paper = P.papers[0];
  var details = [], wrongS = 0, wrongM = 0, modT = {}, modC = {}, modOrder = [];
  paper.questionIds.forEach(function (qid, i) {
    var q = qmap[qid]; var choice, ok;
    if (q.kind === "single") {
      if (wrongS < 2 && i % 5 === 1) { wrongS++; choice = (q.answer + 1) % 4; ok = false; } else { choice = q.answer; ok = true; }
    } else {
      if (wrongM < 3 && i % 6 === 2) { wrongM++; choice = [q.answer[0]]; ok = false; } else { choice = q.answer.slice(); ok = true; }
    }
    details.push({ qid: qid, choice: choice, correct: ok, answered: true });
    if (modT[q.moduleId] == null) { modT[q.moduleId] = 0; modC[q.moduleId] = 0; modOrder.push(q.moduleId); }
    modT[q.moduleId]++; if (ok) modC[q.moduleId]++;
  });
  var modShort = {}; P.modules.forEach(function (m) { modShort[m.id] = m.short; });
  var modules = modOrder.map(function (mid) { return { id: mid, short: modShort[mid], total: modT[mid], correct: modC[mid] }; });
  var examRec = {
    id: "exam-demo-1", type: "exam", paperId: paper.id, year: paper.year, title: paper.title, mode: "timed", minutes: 60,
    at: now - 5400e3, startedAt: now - 5400e3 - 2568000, elapsedMs: 2568000, score: 42, fullScore: 50,
    total: 33, answered: 33, correct: 28,
    single: { total: 16, correct: 14 }, multiple: { total: 17, correct: 14 },
    modules: modules, questionIds: paper.questionIds.slice(), details: details
  };
  var practiceRec = { id: "res-demo", type: "practice", at: now - 1800e3, title: "马原 · 专项刷题", total: 10, correct: 9, moduleId: "mayuan" };
  var redoRec = { id: "res-redo-demo", type: "redo", at: now - 900e3, title: "错题重做", total: 4, correct: 3, corrected: 2 };
  var quizQids = ["zz-orig-0001", "zz-orig-0005", "zz-orig-0009", "zz-orig-0011", "zz-orig-0014", "zz-orig-0017", "zz-2026-02", "zz-2026-04", "zz-2026-08", "zz-2026-11"];
  var examAnswers = {};
  examAnswers["zz-2026-01"] = qmap["zz-2026-01"].answer;
  examAnswers["zz-2026-02"] = (qmap["zz-2026-02"].answer + 1) % 4;
  examAnswers["zz-2026-03"] = qmap["zz-2026-03"].answer;
  examAnswers["zz-2026-17"] = [0, 1];
  put("yukao_kao_politics_v1", {
    version: 1,
    practiceSel: { moduleId: "all", kind: "mixed", size: 10 },
    practice: {
      id: "pr-demo", mode: "practice", createdAt: now - 300e3, moduleId: "mayuan", kind: "mixed", size: 10,
      title: "马原 · 专项刷题", qids: quizQids, index: 0,
      answers: { "zz-orig-0001": { choice: 2, correct: false } }, pending: []
    },
    lastPracticeResult: { id: "res-demo", type: "practice", at: now - 1800e3, title: "马原 · 专项刷题", moduleId: "mayuan", kind: "mixed", size: 10, total: 10, correct: 9, single: { total: 6, correct: 6 }, multiple: { total: 4, correct: 3 }, wrongQids: ["zz-orig-0001"] },
    redo: null,
    lastRedoResult: { id: "res-redo-demo", type: "redo", at: now - 900e3, title: "错题重做", total: 4, correct: 3, newlyCorrected: 2, stillPending: 2, wrongQids: ["zz-2026-17"], correctedQids: ["zz-orig-0017", "zz-orig-0014"] },
    exam: {
      id: "ex-demo", paperId: paper.id, year: paper.year, title: paper.title, mode: "timed", minutes: 60,
      startedAt: now - 480e3, deadlineAt: now + (3600 - 480) * 1000,
      answers: examAnswers, index: 4
    },
    history: [examRec, practiceRec, redoRec],
    wrong: wrong,
    fav: [],
    stats: { totalAnswered: 24, totalCorrect: 19, byModule: { mayuan: { answered: 8, correct: 6 }, xixiang: { answered: 5, correct: 4 }, shigang: { answered: 4, correct: 3 }, sixiu: { answered: 4, correct: 3 }, shizheng: { answered: 3, correct: 3 } } },
    daily: { [yest]: { answered: 12, correct: 10 }, [today]: { answered: 24, correct: 19 } }
  });

  /* ===== 单词 ===== */
  var vWords = {};
  for (var i = 1; i <= 12; i++) {
    var id = "w00" + (i < 10 ? "0" + i : "" + i);
    vWords[id] = { box: i % 3 + 1, due: tom, seen: true, know: Math.max(1, 4 - (i % 3)), fuzzy: i % 2, unknown: i % 4 === 0 ? 1 : 0, mastered: false, lastDay: today };
  }
  vWords.w0002 = { box: 4, due: plus15, seen: true, know: 5, fuzzy: 0, unknown: 0, mastered: true, lastDay: today };
  vWords.w0005 = { box: 4, due: plus15, seen: true, know: 5, fuzzy: 1, unknown: 0, mastered: true, lastDay: today };
  vWords.w0011 = { box: 2, due: today, seen: true, know: 2, fuzzy: 1, unknown: 0, mastered: false, lastDay: yest };
  vWords.w0012 = { box: 1, due: today, seen: true, know: 1, fuzzy: 1, unknown: 0, mastered: false, lastDay: yest };
  var vQueue = [];
  for (var j = 33; j <= 50; j++) vQueue.push({ id: "w00" + j, type: "new", repeat: 0 });
  put("yukao_kao_vocab_v1", {
    version: 1, goal: 30, words: vWords,
    today: { date: today, newCount: 12, reviewCount: 3 },
    daily: { [yest]: { new: 8, review: 5 }, [today]: { new: 12, review: 3 } },
    session: { id: "vs-demo", date: today, createdAt: now - 600e3, queue: vQueue, judged: 12, chunk: { known: 9, fuzzy: 2, unknown: 1, n: 12 }, stats: { known: 9, fuzzy: 2, unknown: 1 }, summary: null, totalPlanned: 30, newPlanned: 28, reviewPlanned: 2 },
    completedDate: null,
    lastSummary: { date: yest, at: now - 86400e3, known: 9, fuzzy: 2, unknown: 1, newCount: 8, reviewCount: 5, judged: 13 }
  });

  /* ===== 阅读 ===== */
  function baseOf(pHtml) {
    return String(pHtml).replace(/<em>[\s\S]*?<\/em>/g, "").replace(/<[^>]+>/g, "");
  }
  var art = null; R.readings.forEach(function (r) { if (r.id === "rd-01") art = r; });
  var paras = []; (function () {
    var tmp = document.createElement("div"); tmp.innerHTML = art.html;
    var ps = tmp.querySelectorAll("p"); for (var k = 0; k < ps.length; k++) paras.push(ps[k].innerHTML);
  })();
  var bases = paras.map(baseOf);
  function mkAnno(id, para, needle, note, at) {
    var s = bases[para].indexOf(needle);
    if (s < 0) return null;
    return { id: id, para: para, start: s, end: s + needle.length, text: needle, note: note || "", createdAt: at };
  }
  var annos = [
    mkAnno("an-demo-1", 0, "an age when", "", now - 500e3),
    mkAnno("an-demo-2", 0, "the convenience we enjoy is rarely free", "作者观点句，可能是全文主旨。", now - 480e3),
    mkAnno("an-demo-3", 3, "conceal these costs behind a low price", "对应后文骑手与环境成本。", now - 460e3)
  ].filter(Boolean);
  put("yukao_kao_readings_v1", {
    version: 1,
    read: {
      "rd-01": { progress: 100, done: true, seconds: 420, lastAt: now - 420e3, doneAt: now - 420e3 },
      "rd-02": { progress: 45, done: false, seconds: 96, lastAt: now - 1800e3, doneAt: null }
    },
    annotations: { "rd-01": annos },
    fontSize: 1, termHints: true, translationOpen: false, lastId: "rd-01",
    daily: { [today]: { reads: 1, seconds: 420 } }
  });
  return { annos: annos.length };
}

(async () => {
  const c = await createCtx("qa-screens.log");
  const { ev, wait, go, fresh, text, count, exists, attr, click, toast, assert, eq, log, cdp } = c;
  const SHOT_DIR = path.join(__dirname, "screens");
  // clean old tmp screenshots
  ["smoke-home.png"].forEach((f) => { try { fs.unlinkSync(path.join(SHOT_DIR, f)); } catch (e) {} });
  try { fs.readdirSync(SHOT_DIR).filter((f) => f.indexOf("tmp-") === 0).forEach((f) => fs.unlinkSync(path.join(SHOT_DIR, f))); } catch (e) {}

  const PAGES = [
    ["home", "#/kao/home"],
    ["practice", "#/kao/politics/practice"],
    ["quiz", "#/kao/politics/practice/quiz"],
    ["practice-result", "#/kao/politics/practice/result"],
    ["papers", "#/kao/politics/papers"],
    ["exam", "#/kao/politics/exam"],
    ["exam-report", "#/kao/politics/exam/report/exam-demo-1"],
    ["wrong", "#/kao/politics/wrong"],
    ["words", "#/kao/english/words"],
    ["study", "#/kao/english/words/study"],
    ["wordlist", "#/kao/english/words/list"],
    ["reading", "#/kao/english/reading"],
    ["reader", "#/kao/english/reader/rd-01"],
    ["writing", "#/kao/english/writing"],
    ["writing-group", "#/kao/english/writing/xiaozuowen"],
    ["writing-item", "#/kao/english/writing/xiaozuowen/letter-advice"],
    ["me", "#/kao/me"]
  ];
  const VIEWS = [[360, 800], [390, 844], [412, 915]];
  let shotCount = 0;

  for (const [vw, vh] of VIEWS) {
    log("");
    log("===== Viewport " + vw + " x " + vh + " =====");
    await cdp.viewport(vw, vh);
    await wait(160);
    await fresh("#/kao/home");
    let seedRes = await ev("(" + seedInPage.toString() + ")()");
    log("seeded annotations:", seedRes.annos);
    await fresh("#/kao/home");
    await wait(320);

    // --- 4 Tab 几何与不换行 ---
    let tabInfo = await ev(`(() => {
      const bar = document.querySelector('.k-tabbar');
      const tabs = Array.from(document.querySelectorAll('.k-tab'));
      return {
        barLeft: bar.getBoundingClientRect().left, barRight: bar.getBoundingClientRect().right, barWidth: bar.getBoundingClientRect().width,
        barScroll: bar.scrollWidth - bar.clientWidth,
        vw: window.innerWidth,
        tabs: tabs.map(t => { const r = t.getBoundingClientRect(); const l = t.querySelector('.k-tab-label'); const lr = l.getBoundingClientRect(); return { left: r.left, right: r.right, width: r.width, height: r.height, label: l.textContent, labelH: lr.height, labelL: lr.left, labelR: lr.right, labelScroll: l.scrollWidth - l.clientWidth }; })
      };
    })()`);
    eq(tabInfo.tabs.length, 4, vw + ": 4 tabs");
    eq(tabInfo.tabs.map((t) => t.label).join("|"), "首页|政治|英语|我的", vw + ": tab labels");
    assert(tabInfo.barScroll === 0, vw + ": tabbar no horizontal scroll");
    const widths = tabInfo.tabs.map((t) => t.width);
    assert(Math.max(...widths) - Math.min(...widths) <= 1.5, vw + ": 4 tabs equal width " + JSON.stringify(widths.map((x) => Math.round(x))));
    tabInfo.tabs.forEach((t) => {
      assert(t.labelH <= 18, vw + ": tab label single line (" + t.label + " h=" + t.labelH + ")");
      assert(t.labelL >= t.left - 1 && t.labelR <= t.right + 1, vw + ": tab label within item (" + t.label + ")");
      assert(t.labelScroll <= 1, vw + ": tab label not clipped (" + t.label + ")");
      assert(t.height >= 48, vw + ": tab touch height >= 48 (" + Math.round(t.height) + ")");
    });
    // --- 首页触控尺寸 ---
    let touch = await ev(`(() => {
      const h = s => { const e = document.querySelector(s); return e ? Math.round(e.getBoundingClientRect().height) : 0; };
      return { heroBtn: h('.k-hero .k-btn'), tile: h('.k-tile'), seg: h('.k-seg-item'), sw: h('.k-switch') };
    })()`);
    assert(touch.heroBtn >= 48, vw + ": hero primary button >= 48px (" + touch.heroBtn + ")");
    assert(touch.tile >= 48, vw + ": quick tile >= 48px (" + touch.tile + ")");

    // --- iterate pages ---
    for (const [name, hash] of PAGES) {
      await go(hash, name === "reader" ? 560 : 420);
      if (name === "reader") await ev("window.scrollTo(0, 0); true");
      await wait(name === "reader" ? 140 : 60);
      let ov = await ev("Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth");
      let appOv = await ev("(() => { const a = document.querySelector('.k-app'); return a ? a.scrollWidth - a.clientWidth : 0; })()");
      assert(ov === 0, vw + " " + name + ": no page horizontal overflow (diff=" + ov + ")");
      assert(appOv <= 1, vw + " " + name + ": .k-app no inner horizontal overflow (diff=" + appOv + ")");
      let pg = await ev("(document.querySelector('[data-page]') || {}).getAttribute ? document.querySelector('[data-page]').getAttribute('data-page') : ''");
      assert(pg !== "notfound" && !!pg, vw + " " + name + ": page rendered (" + pg + ")");
      // extra per-page checks
      if (name === "practice") {
        let segH = await ev("Math.round(document.querySelector('.k-seg-item').getBoundingClientRect().height)");
        assert(segH >= 42, vw + ": segmented item visual height (" + segH + ", hit area 50 via ::after)");
        let segOv = await ev("(() => { const s = document.querySelector('.k-seg'); return s.scrollWidth - s.clientWidth; })()");
        assert(segOv <= 1, vw + ": segment no internal overflow");
      }
      if (name === "quiz") {
        let optH = await ev("Math.round(document.querySelector('.k-opt').getBoundingClientRect().height)");
        assert(optH >= 48, vw + ": quiz option >= 48px (" + optH + ")");
        assert(await exists(".k-feedback.is-bad"), vw + ": quiz judged state visible");
      }
      if (name === "study") {
        let rateH = await ev("Math.round(document.querySelector('.k-rate').getBoundingClientRect().height)");
        let cardH = await ev("Math.round(document.querySelector('.k-wordcard').getBoundingClientRect().height)");
        assert(rateH >= 48, vw + ": rate button >= 48px (" + rateH + ")");
        assert(cardH >= 300, vw + ": wordcard height (" + cardH + ")");
        assert((await text(".k-word-main")) === "available", vw + ": study card seeded word available");
        assert(await exists(".k-speaker"), vw + ": study speaker visible (w0033 has audio)");
      }
      if (name === "exam") {
        assert((await text("[data-k-countdown]")).length === 5, vw + ": exam countdown mm:ss shown");
        let optH = await ev("Math.round(document.querySelector('.k-opt').getBoundingClientRect().height)");
        assert(optH >= 48, vw + ": exam option >= 48px (" + optH + ")");
      }
      if (name === "wrong") {
        eq(await count(".k-wrong-item"), 4, vw + ": wrong rows 4 (pending)");
        assert((await text(".k-subseg")).replace(/\s+/g, "").includes("待订正4"), vw + ": wrong pending count 4");
      }
      if (name === "reader") {
        eq(await ev("new Set(Array.from(document.querySelectorAll('mark.k-anno')).map(m => m.getAttribute('data-anno'))).size"), 3, vw + ": reader seeded 3 highlights (unique ids)");
        eq(await ev("new Set(Array.from(document.querySelectorAll('mark.k-anno.has-note')).map(m => m.getAttribute('data-anno'))).size"), 2, vw + ": reader 2 note marks (unique ids)");
        eq(await count("mark.k-anno"), 6, vw + ": reader marks split across text nodes/gloss spans = 6 segments");
        assert((await ev("getComputedStyle(document.querySelector('.term em')).display")) !== "none", vw + ": term hints visible");
        assert((await text(".k-reader-anno-btn")).includes("标注 (3)"), vw + ": 标注 (3)");
        await cdp.screenshot(path.join(SHOT_DIR, vw + "-" + name + ".png")); shotCount++;
        // scroll to summary card & screenshot
        await ev("(() => { const el = document.querySelector('.k-summary-card'); const y = el.getBoundingClientRect().top + window.scrollY - 150; window.scrollTo(0, Math.max(0, y)); window.dispatchEvent(new Event('scroll')); return true; })()");
        await wait(360);
        await cdp.screenshot(path.join(SHOT_DIR, vw + "-reader-summary.png")); shotCount++;
        let ov2 = await ev("Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth");
        assert(ov2 === 0, vw + " reader-summary: no horizontal overflow");
        continue;
      }
      await cdp.screenshot(path.join(SHOT_DIR, vw + "-" + name + ".png")); shotCount++;
    }
  }

  log("");
  log("screenshots written: " + shotCount + " → " + SHOT_DIR);
  const files = fs.readdirSync(SHOT_DIR).filter((f) => /^\d{3}-.+\.png$/.test(f));
  log("png files matching {vw}-{page}.png: " + files.length);
  assert(files.length >= 30, "at least 30 screenshots (" + files.length + ")");
  const exts = c.requests.filter((u) => /^https?:/i.test(u));
  eq(exts.length, 0, "no external requests");
  assert(c.errors.length === 0, "no console/runtime errors: " + JSON.stringify(c.errors.slice(0, 3)));

  const res = c.finish("qa-screens.log");
  process.exit(res.fail || res.errors || res.external ? 1 : 0);
})().catch((e) => { console.error("FATAL", e); process.exit(2); });
