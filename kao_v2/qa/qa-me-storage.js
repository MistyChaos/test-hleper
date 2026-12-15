/* kao_v2 QA · 我的统计 / 清空数据 / 存储容错（备份恢复·双损坏重置·防抖） / 缺失数据空状态 / 首页动态主卡 */
const { createCtx } = require("./qa-helpers");

(async () => {
  const c = await createCtx("qa-me-storage.log");
  const { cdp, ev, wait, go, fresh, reload, clearAll, getStore, setStore, text, count, exists, attr, click, clickByText, toast, confirmOk, page, overflow, assert, eq, log } = c;

  const dates = await ev(`(() => { const pad = n => n < 10 ? "0" + n : "" + n; const f = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); const t = new Date(); const mk = k => new Date(t.getFullYear(), t.getMonth(), t.getDate() + k); return { today: f(t), yesterday: f(mk(-1)), tomorrow: f(mk(1)), plus2: f(mk(2)), plus15: f(mk(15)) }; })()`);
  const now = Date.now();

  log("== 1. 我的：统计与记录（基于确定性种子数据） ==");
  await clearAll();
  // seed vocab: 12 seen today (w0001..w0012), w0002 mastered
  let vWords = {};
  for (let i = 1; i <= 12; i++) {
    const id = "w00" + (i < 10 ? "0" + i : "" + i);
    vWords[id] = { box: 1, due: dates.tomorrow, seen: true, know: 1, fuzzy: 0, unknown: 0, mastered: false, lastDay: dates.today };
  }
  vWords.w0002 = { box: 4, due: dates.plus15, seen: true, know: 5, fuzzy: 0, unknown: 0, mastered: true, lastDay: dates.today };
  await setStore("yukao_kao_vocab_v1", {
    version: 1, goal: 30, words: vWords,
    today: { date: dates.today, newCount: 12, reviewCount: 3 },
    daily: { [dates.today]: { new: 12, review: 3 } },
    session: null, completedDate: null,
    lastSummary: { date: dates.today, at: now - 1000, known: 11, fuzzy: 2, unknown: 2, newCount: 12, reviewCount: 3, judged: 15 }
  });
  await setStore("yukao_kao_politics_v1", {
    version: 1, practiceSel: { moduleId: "all", kind: "mixed", size: 10 },
    practice: null, lastPracticeResult: null, redo: null, lastRedoResult: null, exam: null,
    history: [
      { id: "exam-demo-1", type: "exam", paperId: "zz-2026", year: 2026, title: "2026年考研政治真题（选择题）", mode: "timed", minutes: 60, at: now - 2000, startedAt: now - 602000, elapsedMs: 600000, score: 42, fullScore: 50, total: 33, answered: 33, correct: 28, single: { total: 16, correct: 14 }, multiple: { total: 17, correct: 14 }, modules: [{ id: "mayuan", short: "马原", total: 6, correct: 5 }], questionIds: [], details: [] },
      { id: "pr-demo-1", type: "practice", at: now - 5000, title: "马原 · 专项刷题", total: 10, correct: 8 },
      { id: "rd-demo-1", type: "redo", at: now - 9000, title: "错题重做", total: 4, correct: 3, corrected: 2 }
    ],
    wrong: {
      "zz-orig-0001": { count: 2, lastWrongAt: now - 3000, lastWrongChoice: "B", rightCount: 1, corrected: false, correctedAt: null },
      "zz-orig-0005": { count: 1, lastWrongAt: now - 4000, lastWrongChoice: "AC", rightCount: 2, corrected: true, correctedAt: now - 500 }
    },
    fav: [],
    stats: { totalAnswered: 20, totalCorrect: 15, byModule: { mayuan: { answered: 10, correct: 8 } } },
    daily: { [dates.today]: { answered: 20, correct: 15 } }
  });
  await setStore("yukao_kao_readings_v1", {
    version: 1,
    read: {
      "rd-01": { progress: 100, done: true, seconds: 420, lastAt: now - 1000, doneAt: now - 1000 },
      "rd-02": { progress: 45, done: false, seconds: 95, lastAt: now - 3000, doneAt: null }
    },
    annotations: {
      "rd-01": [
        { id: "an-1", para: 0, start: 0, end: 10, text: "In an age", note: "开篇句", createdAt: now - 2000 },
        { id: "an-2", para: 1, start: 0, end: 5, text: "hello", note: "", createdAt: now - 1500 }
      ]
    },
    fontSize: 1, termHints: true, translationOpen: false, lastId: "rd-02", daily: {}
  });
  await reload(320);
  await go("#/kao/home"); await wait(320);
  let hero = await text(".k-hero");
  assert((await attr(".k-hero", "data-hero")) === "words" && hero.includes("12") && hero.includes("/ 30") && hero.includes("已学 12 / 目标 30") && hero.includes("暂无到期复习"), "home hero from seed: " + hero.replace(/\n+/g, " | ").slice(0, 130));
  let tilePol = await text('[data-tile="politics"]');
  assert(tilePol.includes("20 题") && tilePol.includes("正确率 75%") && tilePol.includes("错题 1"), "home politics tile: " + tilePol.replace(/\n+/g, " | "));
  let tileRd = await text('[data-tile="reading"]');
  assert(tileRd.includes("1") && tileRd.includes("/ 60") && tileRd.includes("9 分钟"), "home reading tile (515s → 9 分钟): " + tileRd.replace(/\n+/g, " | "));
  let tileVoc = await text('[data-tile="words"]');
  assert(tileVoc.includes("12 词") && tileVoc.includes("已掌握 1"), "home vocab tile 12 / 已掌握 1: " + tileVoc.replace(/\n+/g, " | "));
  let recent = await text(".k-recent");
  assert(recent.includes("单词 · 新学 12") && recent.includes("读完《The Quiet Cost of Conveni"), "home recent learning: " + recent.replace(/\n+/g, " | ").slice(0, 160));
  let wk = await ev("Array.from(document.querySelectorAll('.k-week-num')).map(e => e.innerText.trim())");
  eq(JSON.stringify(wk), JSON.stringify(["15", "20", "1"]), "week stats 单词15 / 刷题20 / 阅读1");

  await go("#/kao/me"); await wait(340);
  eq(await page(), "me", "me page");
  let cards = await ev("Array.from(document.querySelectorAll('.k-me-card')).map(e => e.innerText)");
  let wordCard = cards.find((t) => t.includes("单词统计"));
  let polCard = cards.find((t) => t.includes("政治刷题"));
  let rdCard = cards.find((t) => t.includes("阅读统计"));
  let wordVals = await ev("(() => { const c = Array.from(document.querySelectorAll('.k-me-card')).find(e => e.innerText.includes('单词统计')); return Array.from(c.querySelectorAll('.k-me-grid > div')).map(d => d.innerText.replace(/\\s+/g, ' ')); })()");
  assert(wordVals[0].includes("12") && wordVals[0].includes("今日已学") && wordVals[0].includes("目标 30"), "me word today: " + wordVals[0]);
  assert(wordVals[1].includes("12") && wordVals[1].includes("累计已学"), "me word cumulative 12: " + wordVals[1]);
  assert(wordVals[2].includes("1") && wordVals[2].includes("已掌握"), "me word mastered 1: " + wordVals[2]);
  let polStats = await ev("(() => { const c = Array.from(document.querySelectorAll('.k-me-card')).find(e => e.innerText.includes('政治刷题')); return Array.from(c.querySelectorAll('.k-me-grid > div')).map(d => d.innerText.replace(/\\s+/g, ' ')); })()");
  assert(polStats[0].includes("20 累计刷题") && polStats[1].includes("75% 正确率") && polStats[2].includes("1 错题待订正") && polStats[3].includes("1 已订正"), "me politics stats: " + JSON.stringify(polStats));
  assert(polCard.includes("错题本（待订正 1）") && polCard.includes("真题与报告"), "me politics entries");
  assert(polCard.includes("2026 真题 42/50 分") && polCard.includes("马原 · 专项刷题 8/10 正确") && polCard.includes("错题重做 3/4 · 订正 2 题"), "me recent politics history: " + polCard.replace(/\n+/g, " | ").slice(0, 260));
  let rdStats = await ev("(() => { const c = Array.from(document.querySelectorAll('.k-me-card')).find(e => e.innerText.includes('阅读统计')); return Array.from(c.querySelectorAll('.k-me-grid > div')).map(d => d.innerText.replace(/\\s+/g, ' ')); })()");
  assert(rdStats[0].includes("1 / 60") && rdStats[0].includes("已读篇数"), "me reading done 1/60: " + rdStats[0]);
  assert(rdStats[1].includes("9 分钟") && rdStats[2].includes("2 标注条数"), "me reading duration/annotations: " + JSON.stringify(rdStats));
  assert(cards.some((t) => t.includes("关于与免责声明") && t.includes("完全离线") && t.includes("非官方")), "me about/disclaimer");
  assert(await exists(".k-me-settings [data-yk-switch]"), "me switch button with data-yk-switch");
  await click(".k-me-settings [data-yk-switch]"); await wait(140);
  eq(await toast(), "切换方向：请在完整版中操作", "me switch toast");
  // exam history row → report
  await click(".k-me-hist a.k-me-hist-row"); await wait(400);
  eq(await page(), "report", "me exam history → report");
  assert((await text(".k-report-score")).replace(/\s+/g, "").includes("42/50"), "seeded exam report 42/50");
  await click(".k-iconbtn"); await wait(360);
  eq(await page(), "papers", "report back → papers list");
  await go("#/kao/me"); await wait(320);

  log("");
  log("== 2. 清空考研数据（二次确认 / 仅清 yukao_kao_* / 不影响其他键） ==");
  await ev(`(() => { localStorage.setItem("yukao_v2_settings", JSON.stringify({version:2, direction:"kao", onboarded:true})); localStorage.setItem("yukao_gong_progress", JSON.stringify({x:1})); localStorage.setItem("unrelated_key", "keep"); return true; })()`);
  await click('[data-k-action="clear-data"]'); await wait(180);
  let dlg = await text(".k-center");
  assert(dlg.includes("清空考研数据") && dlg.includes("操作不可恢复") && dlg.includes("考公数据与其他设置不受影响"), "clear confirm dialog: " + dlg.replace(/\n+/g, " | ").slice(0, 150));
  await click('[data-k-close="1"]'); await wait(180);
  assert(await exists(".k-me-card"), "cancel keeps data & page");
  assert(((await getStore("yukao_kao_vocab_v1")) || {}).goal === 30, "cancel keeps vocab store");
  await click('[data-k-action="clear-data"]'); await wait(180);
  await confirmOk(); await wait(460);
  eq(await page(), "home", "after clear → home");
  let tClear = await toast();
  assert(tClear && tClear.includes("已清空考研数据"), "clear toast: " + tClear);
  let keysAfter = await ev("Object.keys(localStorage).sort()");
  assert(keysAfter.every((k) => k.indexOf("yukao_kao_") !== 0), "all yukao_kao_* keys & backups removed: " + JSON.stringify(keysAfter));
  assert(keysAfter.includes("yukao_v2_settings") && keysAfter.includes("yukao_gong_progress") && keysAfter.includes("unrelated_key"), "other keys preserved: " + JSON.stringify(keysAfter));
  assert((await ev("localStorage.getItem('yukao_v2_settings')")).includes("onboarded"), "yukao_v2_settings untouched");
  let heroAfter = await text(".k-hero");
  assert(heroAfter.includes("今日单词") && heroAfter.includes("已学 0 / 目标 30"), "home reset after clear: " + heroAfter.replace(/\n+/g, " | ").slice(0, 100));
  eq(await ev("document.querySelectorAll('.k-week-num')[1].innerText.trim()"), "0", "week questions 0 after clear");

  log("");
  log("== 3. 首页动态主卡：今日单词 → 已完成引导 → 继续刷题 → 继续真题 → 最近阅读 ==");
  // complete 20 words (goal 20)
  await go("#/kao/english/words"); await wait(320);
  await click('[data-k-action="goal-set"][data-goal="20"]'); await wait(300);
  await clickByText(".k-words-today a", "开始学习"); await wait(420);
  assert((await ev("document.querySelectorAll('.k-study-top').length")) === 1, "study page open");
  for (let i = 0; i < 20; i++) { await click('[data-k-action="rate"][data-rate="know"]'); await wait(205); }
  assert(await exists(".k-study-done"), "20 words → completion");
  await go("#/kao/home"); await wait(340);
  assert((await attr(".k-hero", "data-hero")) === "guide" && (await text(".k-hero")).includes("今日单词 · 已完成") && (await text(".k-hero")).includes("去政治刷题"), "hero guide after words done: " + await attr(".k-hero", "data-hero"));
  // start practice, answer 1, exit → hero practice
  await go("#/kao/politics/practice"); await wait(320);
  await click('[data-k-action="sel-module"][data-value="mayuan"]'); await wait(260);
  await click('[data-k-action="sel-kind"][data-value="single"]'); await wait(260);
  await click('[data-k-action="practice-start"]'); await wait(380);
  let pq = await ev("(() => { const el = document.querySelector('[data-quiz-qid]'); const q = window.KAO_POLITICS.questions.find(x => x.id === el.getAttribute('data-quiz-qid')); return { id: q.id, answer: q.answer }; })()");
  await click(`[data-k-action="pick-opt"][data-opt="${pq.answer}"]`); await wait(280);
  await click('[data-k-action="quiz-next"]'); await wait(300);
  await click('[data-k-action="quiz-exit"]'); await wait(160); await confirmOk(); await wait(320);
  await go("#/kao/home"); await wait(340);
  let hPr = await text(".k-hero");
  let hPrNorm = hPr.replace(/\s+/g, " ");
  assert((await attr(".k-hero", "data-hero")) === "practice" && hPrNorm.includes("继续刷题") && hPrNorm.includes("1 / 7 题") && hPrNorm.includes("继续答题"), "hero practice: " + hPrNorm.slice(0, 150));
  await clickByText(".k-hero a", "继续答题"); await wait(380);
  eq(await page(), "quiz", "hero CTA → quiz");
  assert((await text(".k-quiz-progress")).includes("第 2 / 7 题"), "hero resume at Q2");
  await click('[data-k-action="quiz-exit"]'); await wait(160); await confirmOk(); await wait(320);
  await click('[data-k-action="practice-abandon"]'); await wait(160); await confirmOk(); await wait(300);
  await go("#/kao/home"); await wait(340);
  assert((await attr(".k-hero", "data-hero")) === "guide", "hero back to guide after abandon");
  // start exam, answer 1, exit → hero exam
  await go("#/kao/politics/papers"); await wait(320);
  await click('[data-k-action="exam-start"]'); await wait(240);
  await click('[data-k-action="exam-mode-start"]'); await wait(420);
  let eq1 = await ev("(() => { const el = document.querySelector('[data-quiz-qid]'); const q = window.KAO_POLITICS.questions.find(x => x.id === el.getAttribute('data-quiz-qid')); return { id: q.id, answer: q.answer }; })()");
  await click(`[data-k-action="exam-pick"][data-opt="${eq1.answer}"]`); await wait(280);
  await click('[data-k-action="exam-exit"]'); await wait(160); await confirmOk(); await wait(340);
  await go("#/kao/home"); await wait(340);
  let hEx = await text(".k-hero");
  assert((await attr(".k-hero", "data-hero")) === "exam" && hEx.includes("继续真题") && hEx.includes("1") && hEx.includes("/ 33 题") && hEx.includes("继续考试"), "hero exam: " + hEx.replace(/\n+/g, " | ").slice(0, 140));
  await clickByText(".k-hero a", "继续考试"); await wait(400);
  eq(await page(), "exam", "hero CTA → exam");
  await click('[data-k-action="open-card"]'); await wait(220);
  await click('.k-sheet [data-k-action="exam-submit"]'); await wait(220);
  await confirmOk(); await wait(560);
  eq(await page(), "report", "exam submitted from resumed session");
  await go("#/kao/home"); await wait(340);
  assert((await attr(".k-hero", "data-hero")) === "guide", "hero guide again after exam submitted (no reading yet)");
  // open a reading article then leave → hero reading
  await go("#/kao/english/reader/rd-01"); await wait(600);
  await click(".k-reader-back"); await wait(380);
  await go("#/kao/home"); await wait(340);
  let hRd = await text(".k-hero");
  assert((await attr(".k-hero", "data-hero")) === "reading" && hRd.includes("继续阅读") && hRd.includes("The Quiet Cost of Convenience") && hRd.includes("继续阅读 →"), "hero reading: " + hRd.replace(/\n+/g, " | ").slice(0, 160));
  await clickByText(".k-hero a", "继续阅读"); await wait(460);
  eq(await page(), "reader", "hero CTA → reader");

  log("");
  log("== 4. 防抖写入 / 主键损坏读备份 / 双损坏重置 ==");
  // debounced save (practiceSel)
  await go("#/kao/politics/practice"); await wait(340);
  log("  debug before debounce: page=" + await page() + " hash=" + await ev("location.hash") + " chips=" + await count('[data-k-action="sel-module"]'));
  await click('[data-k-action="sel-module"][data-value="xixiang"]'); await wait(360);
  let polDeb = await getStore("yukao_kao_politics_v1");
  eq(polDeb.practiceSel.moduleId, "xixiang", "debounced save: practiceSel.moduleId persisted");
  let polBackup = await ev("JSON.parse(localStorage.getItem('yukao_kao_politics_v1_backup')).practiceSel.moduleId");
  eq(polBackup, "xixiang", "backup mirror updated");
  // corrupt vocab main only → recover from backup
  let vocBefore = await getStore("yukao_kao_vocab_v1");
  await ev("localStorage.setItem('yukao_kao_vocab_v1', '{broken json'); true");
  await fresh("#/kao/home"); await wait(180);
  let tRec = await toast();
  assert(tRec && tRec.includes("数据已从备份恢复"), "backup recovery toast: " + tRec);
  let vocAfter = await getStore("yukao_kao_vocab_v1");
  assert(vocAfter && vocAfter.goal === vocBefore.goal && Object.keys(vocAfter.words).length === Object.keys(vocBefore.words).length, "vocab recovered from backup (goal " + vocAfter.goal + ")");
  // corrupt politics main only → recover
  let polBefore = await getStore("yukao_kao_politics_v1");
  await ev("localStorage.setItem('yukao_kao_politics_v1', 'not-json'); true");
  await fresh("#/kao/home"); await wait(180);
  let tRec2 = await toast();
  assert(tRec2 && tRec2.includes("数据已从备份恢复"), "politics recovery toast: " + tRec2);
  let polAfter = await getStore("yukao_kao_politics_v1");
  assert(polAfter && polAfter.stats.totalAnswered === polBefore.stats.totalAnswered && polAfter.practiceSel.moduleId === "xixiang", "politics recovered from backup");
  // corrupt readings main only → recover
  await ev("localStorage.setItem('yukao_kao_readings_v1', JSON.stringify({version:1, read:{}, annotations:{}, fontSize:0, termHints:false, translationOpen:false, lastId:'x', daily:{}})); localStorage.setItem('yukao_kao_readings_v1_backup', JSON.stringify({version:1, read:{'rd-01':{progress:62, done:false, seconds:123, lastAt:1, doneAt:null}}, annotations:{}, fontSize:2, termHints:true, translationOpen:false, lastId:'rd-01', daily:{}})); true");
  await ev("localStorage.setItem('yukao_kao_readings_v1', '{oops'); true");
  await fresh("#/kao/home"); await wait(180);
  let tRec3 = await toast();
  assert(tRec3 && tRec3.includes("数据已从备份恢复"), "readings recovery toast: " + tRec3);
  let rdAfter = await getStore("yukao_kao_readings_v1");
  assert(rdAfter && rdAfter.read["rd-01"] && rdAfter.read["rd-01"].progress === 62 && rdAfter.fontSize === 2, "readings recovered from backup (progress 62, fontSize 2)");
  // both corrupt → reset with toast, no white screen
  await ev("localStorage.setItem('yukao_kao_vocab_v1', '###'); localStorage.setItem('yukao_kao_vocab_v1_backup', '###'); true");
  await fresh("#/kao/home"); await wait(180);
  let tReset = await toast();
  assert(tReset && tReset.includes("数据异常，已重置"), "double-corrupt reset toast: " + tReset);
  let vocReset = await getStore("yukao_kao_vocab_v1");
  assert(vocReset && vocReset.goal === 30 && Object.keys(vocReset.words).length === 0 && vocReset.session === null, "vocab reset to defaults");
  assert(await exists(".k-app"), "app rendered after double corrupt");
  // both corrupt politics & readings → reset
  await ev("localStorage.setItem('yukao_kao_politics_v1', '{x'); localStorage.setItem('yukao_kao_politics_v1_backup', '[y'); true");
  await fresh("#/kao/home"); await wait(180);
  let tReset2 = await toast();
  assert(tReset2 && tReset2.includes("数据异常，已重置"), "politics double-corrupt toast: " + tReset2);
  let polReset = await getStore("yukao_kao_politics_v1");
  assert(polReset && polReset.stats.totalAnswered === 0 && Object.keys(polReset.wrong).length === 0 && polReset.history.length === 0, "politics reset to defaults");
  await ev("localStorage.setItem('yukao_kao_readings_v1', '{x'); localStorage.setItem('yukao_kao_readings_v1_backup', '[]'); true");
  await fresh("#/kao/home"); await wait(180);
  let tReset3 = await toast();
  assert(tReset3 && tReset3.includes("数据异常，已重置"), "readings double-corrupt toast: " + tReset3);
  let rdReset = await getStore("yukao_kao_readings_v1");
  assert(rdReset && Object.keys(rdReset.read).length === 0 && Object.keys(rdReset.annotations).length === 0 && rdReset.fontSize === 1, "readings reset to defaults");
  await go("#/kao/me"); await wait(300);
  assert((await text(".k-me-card")).includes("0"), "me renders after resets");
  await go("#/kao/home"); await wait(300);
  assert((await attr(".k-hero", "data-hero")) === "words" && (await text(".k-hero")).includes("0"), "home renders after resets");

  log("");
  log("== 5. 缺失数据文件：对应模块友好空状态，其余正常 ==");
  const blockTargets = [
    ["KAO_POLITICS", ["#/kao/politics/practice", "政治题库未加载"], ["#/kao/politics/papers", "政治题库未加载"], ["#/kao/politics/wrong", "政治题库未加载"]],
    ["KAO_VOCAB", ["#/kao/english/words", "单词数据未加载"], ["#/kao/english/words/study", "单词数据未加载"], ["#/kao/english/words/list", "单词数据未加载"]],
    ["KAO_READINGS", ["#/kao/english/reading", "阅读数据未加载"], ["#/kao/english/reader/rd-01", "阅读数据未加载"]],
    ["KAO_WRITING", ["#/kao/english/writing", "作文模板未加载"], ["#/kao/english/writing/xiaozuowen", "作文模板未加载"], ["#/kao/english/writing/xiaozuowen/letter-advice", "作文模板未加载"]]
  ];
  for (const [target, ...pages] of blockTargets) {
    await clearAll();
    const added = await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `Object.defineProperty(window, ${JSON.stringify(target)}, { configurable: true, get: function () { return undefined; }, set: function () {} });`
    });
    try {
      await fresh("#/kao/home"); await wait(260);
      assert(await exists(".k-app .k-hero"), target + " blocked: home still renders");
      for (const [hash, expectTxt] of pages) {
        await go(hash); await wait(320);
        assert((await text(".k-empty") || "").includes(expectTxt), target + " blocked → " + hash + " empty state: " + expectTxt);
        assert((await text(".k-topbar")) !== null, target + " blocked → topbar still present");
      }
      if (target === "KAO_POLITICS") {
        // english still works
        await go("#/kao/english/words"); await wait(320);
        assert(await exists(".k-words-today"), "politics missing → words still works");
        await go("#/kao/english/reading"); await wait(320);
        eq(await count(".k-rcard"), 6, "politics missing → reading list still works");
        await go("#/kao/home"); await wait(300);
        let tile = await text('[data-tile="politics"]');
        assert(tile.includes("—") && tile.includes("题库未加载"), "politics missing → home tile placeholder: " + tile.replace(/\n+/g, " | "));
        let hh = await text(".k-hero");
        assert((await attr(".k-hero", "data-hero")) === "words", "politics missing → hero falls to words");
      } else if (target === "KAO_VOCAB") {
        await go("#/kao/home"); await wait(300);
        let heroTxt = await text(".k-hero");
        assert((await attr(".k-hero", "data-hero")) === "guide" && heroTxt.includes("考研政治选择题"), "vocab missing → hero guides to politics");
        let tile = await text('[data-tile="words"]');
        assert(tile.includes("—") && tile.includes("数据未加载"), "vocab missing → home tile placeholder");
        await go("#/kao/politics/practice"); await wait(300);
        assert(await exists(".k-setup"), "vocab missing → politics still works");
        await go("#/kao/english/reading"); await wait(300);
        eq(await count(".k-rcard"), 6, "vocab missing → reading still works");
      } else if (target === "KAO_READINGS") {
        await go("#/kao/home"); await wait(300);
        let tile = await text('[data-tile="reading"]');
        assert(tile.includes("—") && tile.includes("数据未加载"), "readings missing → home tile placeholder");
        await go("#/kao/english/words"); await wait(300);
        assert(await exists(".k-words-today"), "readings missing → words still works");
        await go("#/kao/english/writing"); await wait(300);
        eq(await count(".k-wgroup"), 4, "readings missing → writing still works");
      } else if (target === "KAO_WRITING") {
        await go("#/kao/home"); await wait(300);
        let tile = await text('[data-tile="writing"]');
        assert(tile.includes("—") && tile.includes("数据未加载"), "writing missing → home tile placeholder");
        await go("#/kao/english/words"); await wait(300);
        assert(await exists(".k-words-today"), "writing missing → words still works");
        await go("#/kao/me"); await wait(300);
        assert(await exists(".k-about"), "writing missing → me about still renders");
      }
    } finally {
      try { await cdp.send("Page.removeScriptToEvaluateOnNewDocument", { identifier: added.identifier }); } catch (e) {}
    }
  }
  await fresh("#/kao/home"); await wait(300);
  assert((await attr(".k-hero", "data-hero")) === "words", "after unblocking data, home normal again");

  log("");
  log("== 6. 结束检查 ==");
  eq(await overflow(), 0, "final home no overflow");
  assert(c.errors.length === 0, "console/runtime errors = 0: " + JSON.stringify(c.errors.slice(0, 3)));
  const ext = c.requests.filter((u) => /^https?:/i.test(u));
  eq(ext.length, 0, "no external requests");

  const res = c.finish("qa-me-storage.log");
  process.exit(res.fail || res.errors || res.external ? 1 : 0);
})().catch((e) => { console.error("FATAL", e); process.exit(2); });
