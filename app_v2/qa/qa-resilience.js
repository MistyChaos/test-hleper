/* 豫考 V2.0 · 迁移 / 容错 / 降级 / 路由回归（Edge CDP 9223）
 * 覆盖：V1.1 旧键迁移（进度/历史/草稿、备份、标记、旧键保留、不重复迁移）、损坏恢复（主坏读备份/双坏重置/申论/历史/设置坏）、
 *       缺失 SHENLUN_BANK 降级、缺失 QUESTION_BANK fatal、旧 hash 重定向、直接 #/kao、非法子路由回退、抽屉 Escape
 */
const fs = require("fs");
const { Cdp } = require("./cdp-lib");
const FILE_APP = "file:///C:/Users/32306/Desktop/national%20worker/app_v2/index.html";
const HTTP_APP = "http://127.0.0.1:8765/index.html";
const logs = [];
function log(...args) { const line = args.map(a => typeof a === "string" ? a : JSON.stringify(a)).join(" "); console.log(line); logs.push(line); }
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); };

(async () => {
  const cdp = await Cdp.connect();
  const exceptions = [], errors = [], logEntries = [], external = [];
  cdp.on("Runtime.exceptionThrown", (p) => exceptions.push(p.exceptionDetails.text));
  cdp.on("Runtime.consoleAPICalled", (p) => { if (p.type === "error") errors.push((p.args || []).map(a => a.value || a.description).join(" ")); });
  cdp.on("Log.entryAdded", (p) => { if (p.entry && p.entry.level === "error") logEntries.push(p.entry.text + " " + (p.entry.url || "")); });
  cdp.on("Network.requestWillBeSent", (p) => { const u = p.request.url; if (!/^file:\/\//.test(u) && !/^http:\/\/127\.0\.0\.1:8765\//.test(u) && !/^data:/.test(u) && !/^blob:/.test(u)) external.push(u); });
  await cdp.send("Page.enable"); await cdp.send("Runtime.enable"); await cdp.send("Log.enable"); await cdp.send("Network.enable");
  const ev = (x) => cdp.evaluate(x);
  const wait = (ms = 500) => cdp.delay(ms);
  const shot = (name) => cdp.screenshot("screens/" + name);
  const go = async (hash, ms = 700) => { await ev(`location.hash = ${JSON.stringify(hash)}; true`); await wait(ms); };
  const reloadAt = async (hash, ms = 1000) => { await ev(`(() => { history.replaceState(null, "", ${JSON.stringify(hash)}); setTimeout(() => location.reload(), 20); return true; })()`); await wait(ms); };
  const hash = () => ev("location.hash");
  const txt = () => ev("document.body.innerText");
  const ls = (k) => ev(`localStorage.getItem(${JSON.stringify(k)})`);
  const toastText = () => ev("document.querySelector('.yk-toast') ? document.querySelector('.yk-toast').innerText : ''");

  try {
    await cdp.viewport(390, 844);

    /* ============================================================
     * 1. V1.1 旧键迁移
     * ============================================================ */
    await cdp.navigate(FILE_APP, 900);
    await ev("localStorage.clear(); true");
    const oldData = await ev(`(() => {
      const now = Date.now();
      const d = new Date(now); const day = d.getDay() || 7;
      const mon = new Date(d.getFullYear(), d.getMonth(), d.getDate()); mon.setDate(mon.getDate() - day + 1);
      const wk = mon.getFullYear() + "-" + String(mon.getMonth() + 1).padStart(2, "0") + "-" + String(mon.getDate()).padStart(2, "0");
      const progress = { version: 1, activeExam: { paperId: "2026", startedAt: now - 120000, endAt: now - 120000 + 7200000, current: 2, answers: { "2026-001": 1, "2026-002": 3 } }, activePractice: null, stats: { totalAnswered: 5, weekStart: wk, weekAnswered: 2, modules: { "言语理解与表达": { attempted: 4, correct: 3 } } } };
      const history = { version: 1, records: [{ id: "r_legacy_1", mode: "exam", title: "2026年河南省考行测真题", paperId: "2026", submittedAt: new Date(now - 3600000).toISOString(), startedAt: new Date(now - 8000000).toISOString(), durationSec: 4300, autoSubmitted: false, total: 4, answered: 4, scorable: 4, graded: 4, correct: 3, score: 75, modules: [{ name: "言语理解与表达", total: 4, answered: 4, scorable: 4, graded: 4, correct: 3 }], items: [["2026", "2026-001", 1], ["2026", "2026-002", 3], ["2026", "2026-003", 0], ["2026", "2026-004", 1]] }] };
      const shenlun = { version: 1, drafts: { "sl-2026-xianji-q1": "旧版申论草稿：从 V1.1 迁移而来。" }, revealed: {}, done: { "sl-2026-xianji-q2": true }, lastPaperId: "sl-2026-xianji", updatedAt: now - 60000 };
      localStorage.setItem("yukao_progress_v1", JSON.stringify(progress));
      localStorage.setItem("yukao_progress_v1_backup", JSON.stringify({ version: 1, stats: { totalAnswered: 999 } }));
      localStorage.setItem("yukao_history_v1", JSON.stringify(history));
      localStorage.setItem("yukao_shenlun_v1", JSON.stringify(shenlun));
      localStorage.setItem("yukao_v2_settings", JSON.stringify({ version: 2, direction: "gong", onboarded: true, updatedAt: now }));
      return { progress: JSON.stringify(progress), history: JSON.stringify(history), shenlun: JSON.stringify(shenlun) };
    })()`);
    await reloadAt("#/gong/home", 1100);
    const mig = await ev(`(() => ({
      newProgress: localStorage.getItem("yukao_gong_progress"),
      newProgressBackup: localStorage.getItem("yukao_gong_progress_backup"),
      newHistory: localStorage.getItem("yukao_gong_history"),
      newHistoryBackup: localStorage.getItem("yukao_gong_history_backup"),
      newShenlun: localStorage.getItem("yukao_gong_shenlun"),
      newShenlunBackup: localStorage.getItem("yukao_gong_shenlun_backup"),
      marker: localStorage.getItem("yukao_legacy_migrated"),
      oldProgress: localStorage.getItem("yukao_progress_v1"),
      oldHistory: localStorage.getItem("yukao_history_v1"),
      oldShenlun: localStorage.getItem("yukao_shenlun_v1"),
      toast: document.querySelector(".yk-toast") ? document.querySelector(".yk-toast").innerText : "",
      body: document.body.innerText
    }))()`);
    assert(mig.newProgress === oldData.progress && mig.newProgressBackup === oldData.progress, "progress migrated + backup");
    assert(mig.newHistory === oldData.history && mig.newHistoryBackup === oldData.history, "history migrated + backup");
    assert(mig.newShenlun === oldData.shenlun && mig.newShenlunBackup === oldData.shenlun, "shenlun migrated + backup");
    assert(mig.oldProgress === oldData.progress && mig.oldHistory === oldData.history && mig.oldShenlun === oldData.shenlun, "old keys kept");
    const marker = JSON.parse(mig.marker);
    assert(marker && marker.from === "v1.1" && Array.isArray(marker.keys) && marker.keys.length === 3, "legacy marker " + mig.marker);
    assert(mig.body.includes("继续学习 · 行测套卷") && mig.body.includes("已答 2 / 120 题") && mig.body.includes("申论已练"), "legacy home shows old progress");
    assert(mig.body.includes("75") && mig.body.includes("2026 县级卷"), "legacy home recent shows old record & shenlun");
    assert(mig.toast.includes("已自动迁移 V1.1 旧版学习数据"), "migration toast: " + mig.toast);
    await shot("390-r01-legacy-home.png");
    // me shows legacy history
    await go("#/gong/me");
    let meTxt = await txt();
    assert(meTxt.includes("2026年河南省考行测真题") && meTxt.includes("75") && meTxt.includes("申论练习") && meTxt.includes("行测最佳\n75") || (meTxt.includes("75") && meTxt.includes("行测最佳")), "legacy me history");
    // shenlun shows legacy draft & done
    await go("#/gong/shenlun/sl-2026-xianji", 900);
    let slLegacy = await ev(`(() => ({
      answer: !!document.querySelector('.g-sl-answer'),
      draft: document.querySelector('.g-sl-textarea')?.value,
      done: document.querySelector('.js-sl-done-count')?.innerText,
      navDone: document.querySelectorAll('.g-sl-qnav-btn.is-done').length
    }))()`);
    assert(slLegacy.answer && slLegacy.draft === "旧版申论草稿：从 V1.1 迁移而来。" && slLegacy.done === "1" && slLegacy.navDone === 1, "legacy shenlun draft/done " + JSON.stringify(slLegacy));
    await shot("390-r02-legacy-shenlun.png");
    log("LEGACY_MIGRATION_OK", JSON.stringify({ marker, legacyDraft: slLegacy.draft.slice(0, 10) + "…" }));
    // 标记存在时不再重复迁移（即使新键被移除）
    await ev("['yukao_gong_progress','yukao_gong_progress_backup','yukao_gong_history','yukao_gong_history_backup','yukao_gong_shenlun','yukao_gong_shenlun_backup'].forEach(k => localStorage.removeItem(k)); true");
    await reloadAt("#/gong/home", 1000);
    let remig = await ev(`(() => ({ body: document.body.innerText, prog: localStorage.getItem("yukao_gong_progress"), hist: localStorage.getItem("yukao_gong_history") }))()`);
    assert(remig.body.includes("从第一套行测真题开始") && !remig.body.includes("已答 2 / 120 题"), "marker prevents re-migration");
    assert(remig.prog === null && remig.hist === null, "no re-migration writes");
    log("MIGRATION_MARKER_GUARD_OK");

    /* ============================================================
     * 2. 损坏恢复
     * ============================================================ */
    // (a) 进度主键坏 + 备份有效 → 读备份
    await ev(`localStorage.clear(); localStorage.setItem('yukao_v2_settings', JSON.stringify({version:2,direction:'gong',onboarded:true,updatedAt:Date.now()})); true`);
    const backupProgress = await ev(`(() => {
      const now = Date.now();
      const p = { version: 1, activeExam: { paperId: "2026", startedAt: now - 60000, endAt: now - 60000 + 7200000, current: 1, answers: { "2026-001": 1 } }, activePractice: null, stats: { totalAnswered: 7, weekStart: "2026-12-14", weekAnswered: 7, modules: {} } };
      localStorage.setItem("yukao_gong_progress", "{broken json");
      localStorage.setItem("yukao_gong_progress_backup", JSON.stringify(p));
      return JSON.stringify(p);
    })()`);
    await reloadAt("#/gong/home", 1100);
    let rec = await ev(`(() => ({
      body: document.body.innerText,
      toast: document.querySelector('.yk-toast') ? document.querySelector('.yk-toast').innerText : '',
      main: localStorage.getItem('yukao_gong_progress'),
      backup: localStorage.getItem('yukao_gong_progress_backup')
    }))()`);
    assert(rec.toast.includes("检测到本地进度异常，已恢复最近一次备份"), "backup recovery toast: " + rec.toast);
    assert(rec.body.includes("继续学习 · 行测套卷") && rec.body.includes("已答 1 / 120 题"), "backup recovery UI");
    let parsedMain = JSON.parse(rec.main);
    assert(parsedMain.activeExam && parsedMain.activeExam.paperId === "2026" && parsedMain.stats.totalAnswered === 7, "progress repaired from backup");
    assert(rec.backup === backupProgress, "backup kept");
    await shot("390-r03-corrupt-backup-recovered.png");
    log("CORRUPT_PROGRESS_BACKUP_OK");
    // (b) 进度双坏 → 重置为空并提示
    await ev("localStorage.setItem('yukao_gong_progress', '{bad'); localStorage.setItem('yukao_gong_progress_backup', 'also bad'); true");
    await reloadAt("#/gong/home", 1100);
    rec = await ev(`(() => ({
      body: document.body.innerText,
      toast: document.querySelector('.yk-toast') ? document.querySelector('.yk-toast').innerText : '',
      main: localStorage.getItem('yukao_gong_progress')
    }))()`);
    assert(rec.toast.includes("检测到本地数据异常，已重置异常数据"), "double corrupt toast: " + rec.toast);
    assert(rec.body.includes("从第一套行测真题开始") && (await ev("document.querySelectorAll('.g-tabbar-item').length")) === 4, "double corrupt resets to usable home");
    parsedMain = JSON.parse(rec.main);
    assert(parsedMain.activeExam === null && parsedMain.stats.totalAnswered === 0, "progress reset");
    await shot("390-r04-corrupt-reset.png");
    log("CORRUPT_PROGRESS_RESET_OK");
    // (c) 历史主坏 + 备份有效
    await ev(`(() => {
      const now = Date.now();
      const h = { version: 1, records: [{ id: "r_bk_1", mode: "category", title: "言语理解与表达 · 分类练习", submittedAt: new Date(now - 60000).toISOString(), durationSec: 120, total: 2, answered: 2, scorable: 2, graded: 2, correct: 2, score: 100, modules: [{ name: "言语理解与表达", total: 2, answered: 2, scorable: 2, graded: 2, correct: 2 }], items: [["2026", "2026-001", 1], ["2026", "2026-002", 3]] }] };
      localStorage.setItem("yukao_gong_history", "{bad history");
      localStorage.setItem("yukao_gong_history_backup", JSON.stringify(h));
      return true;
    })()`);
    await reloadAt("#/gong/me", 1100);
    rec = await ev(`(() => ({ body: document.body.innerText, toast: document.querySelector('.yk-toast') ? document.querySelector('.yk-toast').innerText : '', hist: JSON.parse(localStorage.getItem('yukao_gong_history')).records.length }))()`);
    assert(rec.toast.includes("检测到成绩记录异常，已恢复最近一次备份"), "history backup toast: " + rec.toast);
    assert(rec.hist === 1 && rec.body.includes("言语理解与表达 · 分类练习") && rec.body.includes("100"), "history restored");
    log("CORRUPT_HISTORY_BACKUP_OK");
    // (d) 申论主坏 + 备份有效
    await ev(`(() => {
      const s = { version: 1, drafts: { "sl-2026-xianji-q1": "备份恢复的申论草稿" }, revealed: {}, done: {}, lastPaperId: "sl-2026-xianji", updatedAt: Date.now() };
      localStorage.setItem("yukao_gong_shenlun", "[]");
      localStorage.setItem("yukao_gong_shenlun_backup", JSON.stringify(s));
      return true;
    })()`);
    await reloadAt("#/gong/shenlun/sl-2026-xianji", 1100);
    rec = await ev(`(() => ({ draft: document.querySelector('.g-sl-textarea')?.value, toast: document.querySelector('.yk-toast') ? document.querySelector('.yk-toast').innerText : '', stored: JSON.parse(localStorage.getItem('yukao_gong_shenlun')).drafts['sl-2026-xianji-q1'] }))()`);
    assert(rec.draft === "备份恢复的申论草稿" && rec.stored === "备份恢复的申论草稿" && rec.toast.includes("检测到申论练习记录异常，已恢复最近一次备份"), "shenlun backup recovery " + JSON.stringify(rec));
    log("CORRUPT_SHENLUN_BACKUP_OK");
    // (e) 申论双坏 → 重置
    await ev("localStorage.setItem('yukao_gong_shenlun', '{bad'); localStorage.setItem('yukao_gong_shenlun_backup', 'bad too'); true");
    await reloadAt("#/gong/shenlun/sl-2026-xianji", 1100);
    const resetToast = await toastText();
    if (await ev("!!document.querySelector('[data-action=\"sl-switch-view\"][data-view=\"answer\"]')")) {
      await cdp.click('[data-action="sl-switch-view"][data-view="answer"]');
      await wait(600);
    }
    rec = await ev(`(() => ({ draft: document.querySelector('.g-sl-textarea')?.value, stored: JSON.parse(localStorage.getItem('yukao_gong_shenlun')) }))()`);
    assert(rec.draft === "" && resetToast.includes("已重置申论练习记录") && rec.stored && typeof rec.stored === "object" && Object.keys(rec.stored.drafts).length === 0, "shenlun double corrupt reset " + JSON.stringify({ draft: rec.draft, toast: resetToast }));
    log("CORRUPT_SHENLUN_RESET_OK");
    // (f) 设置键损坏 → 回退到首次启动选择页
    await ev("localStorage.setItem('yukao_v2_settings', 'not-json-settings'); true");
    await reloadAt("", 1000);
    let ob = await ev(`(() => ({ body: document.body.innerText, picks: document.querySelectorAll('[data-yk-pick]').length, dir: document.documentElement.getAttribute('data-direction') }))()`);
    assert(ob.body.includes("选择你的备考方向") && ob.picks === 2 && ob.dir === null, "corrupt settings → onboarding");
    await cdp.click("[data-yk-pick='gong']");
    await wait(900);
    assert((await hash()) === "#/gong/home" && JSON.parse(await ls("yukao_v2_settings")).onboarded === true, "onboarding recovers from corrupt settings");
    log("CORRUPT_SETTINGS_ONBOARDING_OK");

    /* ============================================================
     * 3. 路由边界 / 旧 hash 重定向 / 抽屉 Escape
     * ============================================================ */
    await ev("localStorage.clear(); localStorage.setItem('yukao_v2_settings', JSON.stringify({version:2,direction:'gong',onboarded:true,updatedAt:Date.now()})); true");
    await reloadAt("#/home", 1000);
    assert((await hash()) === "#/gong/home", "legacy #/home → #/gong/home, got " + (await hash()));
    assert((await ev("document.documentElement.getAttribute('data-direction')")) === "gong", "legacy hash direction gong");
    await go("#/kao");
    assert((await hash()) === "#/kao/home", "#/kao → #/kao/home");
    assert((await ev("document.documentElement.getAttribute('data-direction')")) === "kao" && JSON.parse(await ls("yukao_v2_settings")).direction === "kao", "direct #/kao writes settings direction");
    assert((await txt()).includes("考研模块未加载"), "kao placeholder");
    await go("#/gong");
    assert((await hash()) === "#/gong/home" && (await ev("document.documentElement.getAttribute('data-direction')")) === "gong", "#/gong → home + direction gong");
    const redirects = [
      ["#/gong/xyz", "#/gong/home"],
      ["#/gong/result/nope", "#/gong/me"],
      ["#/gong/paper/nope", "#/gong/bank/xingce/papers"],
      ["#/gong/module/nope", "#/gong/bank/xingce/category"],
      ["#/gong/exam", "#/gong/bank/xingce/papers"],
      ["#/gong/practice", "#/gong/bank/xingce/category"],
      ["#/gong/shenlun/nope", "#/gong/bank/shenlun"],
      ["#/gong/shenlun", "#/gong/bank/shenlun"],
      ["#/gong/template/nope", "#/gong/templates"],
      ["#/scores", "#/gong/home"],
      ["#/shenlun/sl-2026-xianji", "#/gong/home"]
    ];
    for (const [from, to] of redirects) {
      await go(from, 550);
      const h = await hash();
      assert(h === to, `${from} → ${to}, got ${h}`);
    }
    // legacy old hash on full load
    await reloadAt("#/papers", 950);
    assert((await hash()) === "#/gong/home", "legacy #/papers on boot → #/gong/home, got " + (await hash()));
    // drawer Escape close
    await cdp.click("[data-yk-switch]");
    await wait(400);
    assert((await ev("document.querySelectorAll('.yk-drawer').length")) === 1 && (await ev("document.documentElement.classList.contains('is-locked')")), "drawer open & locked");
    await ev("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true");
    await wait(300);
    assert((await ev("document.querySelectorAll('.yk-drawer').length")) === 0 && (await ev("document.documentElement.classList.contains('is-locked')")) === false, "drawer Escape closes & unlocks");
    // switch button works from a deep gong page and resets to home
    await go("#/gong/templates");
    await cdp.click("[data-yk-switch]");
    await wait(400);
    assert((await ev("document.querySelectorAll('.yk-drawer').length")) === 1, "drawer from templates page");
    await ev("document.querySelector('.yk-drawer-backdrop').click(); true");
    await wait(300);
    assert((await ev("document.querySelectorAll('.yk-drawer').length")) === 0 && (await hash()) === "#/gong/templates", "drawer backdrop closes without navigation");
    log("ROUTES_AND_DRAWER_OK");
    await shot("390-r05-templates-after-drawer.png");

    /* ============================================================
     * 4. 缺失 SHENLUN_BANK 降级（HTTP + 拦截）
     * ============================================================ */
    await cdp.send("Network.setBlockedURLs", { urls: ["*shenlun-bank.js*"] });
    await cdp.navigate(HTTP_APP, 1000);
    await ev("localStorage.clear(); localStorage.setItem('yukao_v2_settings', JSON.stringify({version:2,direction:'gong',onboarded:true,updatedAt:Date.now()})); true");
    await reloadAt("#/gong/home", 1100);
    let homeNoSl = await ev(`(() => ({
      body: document.body.innerText,
      glance: Array.from(document.querySelectorAll('.g-glance-cell')).map(e => e.innerText.replace(/\\s+/g,' ').trim()),
      hero: document.querySelector('.g-hero-kicker')?.innerText,
      overflow: document.documentElement.scrollWidth - innerWidth
    }))()`);
    assert(homeNoSl.body.includes("从第一套行测真题开始") && homeNoSl.glance[1].includes("未加载") && homeNoSl.glance[2].includes("未加载") && homeNoSl.glance[3].includes("—") && homeNoSl.overflow === 0, "home degrades without SHENLUN_BANK " + JSON.stringify(homeNoSl.glance));
    await shot("390-r06-no-shenlun-home.png");
    await go("#/gong/bank/shenlun");
    let unav = await ev(`(() => ({
      body: document.querySelector('.g-unavail')?.innerText || '',
      has: !!document.querySelector('[data-sl-unavailable]'),
      tab: document.querySelector('.g-tab.is-active')?.innerText.trim(),
      overflow: document.documentElement.scrollWidth - innerWidth
    }))()`);
    assert(unav.has && unav.tab === "申论" && unav.body.includes("申论题库暂未加载") && unav.body.includes("重新加载") && unav.overflow === 0, "bank shenlun unavailable " + JSON.stringify(unav));
    await shot("390-r07-no-shenlun-bank.png");
    await go("#/gong/templates");
    assert((await ev("!!document.querySelector('[data-sl-unavailable]')")) === true, "templates unavailable card");
    await shot("390-r08-no-shenlun-templates.png");
    await go("#/gong/template/guina");
    assert((await txt()).includes("申论题库暂未加载") && (await ev("!!document.querySelector('.g-subhead')")), "template detail unavailable");
    await go("#/gong/shenlun/sl-2026-xianji");
    assert((await txt()).includes("申论题库暂未加载") && (await ev("!!document.querySelector('.g-subhead')")), "shenlun paper unavailable");
    await shot("390-r09-no-shenlun-paper.png");
    // xingce still works
    await go("#/gong/bank/xingce/papers");
    assert((await ev("document.querySelectorAll('.g-paper-card').length")) === 5, "xingce papers work without shenlun");
    await cdp.click(".g-paper-card");
    await wait(700);
    await cdp.click("[data-action='start-exam']");
    await wait(400);
    await cdp.click("[data-yk-dialog='confirm']");
    await wait(800);
    assert((await hash()) === "#/gong/exam" && (await ev("document.querySelectorAll('.g-option').length")) === 4, "exam works without shenlun bank");
    await cdp.click("[data-action='exit-exam']");
    await wait(350);
    await cdp.click("[data-yk-dialog='confirm']");
    await wait(800);
    log("MISSING_SHENLUN_BANK_DEGRADE_OK");

    /* ============================================================
     * 5. 缺失 QUESTION_BANK → fatal 页（HTTP + 拦截）
     * ============================================================ */
    await cdp.send("Network.setBlockedURLs", { urls: ["*question-bank.js*"] });
    await cdp.navigate(HTTP_APP + "?missing=1#/gong/home", 1100);
    let fatal = await ev(`(() => ({
      body: document.body.innerText,
      fatal: !!document.querySelector('.g-fatal'),
      tabs: document.querySelectorAll('.g-tabbar-item').length,
      reloadBtn: !!document.querySelector('[data-action="reload-app"]'),
      overflow: document.documentElement.scrollWidth - innerWidth,
      dir: document.documentElement.getAttribute('data-direction')
    }))()`);
    assert(fatal.fatal && fatal.body.includes("行测题库还没有加载") && fatal.body.includes("题库文件缺失") && fatal.tabs === 0 && fatal.reloadBtn && fatal.overflow === 0 && fatal.dir === "gong", "fatal page " + JSON.stringify(fatal));
    await shot("390-r10-missing-question-bank.png");
    log("MISSING_QUESTION_BANK_FATAL_OK");
    await cdp.send("Network.setBlockedURLs", { urls: [] });

    /* ---------------- 汇总 ---------------- */
    assert(exceptions.length === 0, "exceptions: " + JSON.stringify(exceptions.slice(0, 5)));
    assert(errors.length === 0, "console errors: " + JSON.stringify(errors.slice(0, 5)));
    assert(external.length === 0, "external requests: " + JSON.stringify(external.slice(0, 5)));
    const expectedBlocked = logEntries.filter(t => /question-bank\.js|shenlun-bank\.js/.test(t));
    const unexpectedLogs = logEntries.filter(t => !/question-bank\.js|shenlun-bank\.js/.test(t));
    log("LOG_ENTRIES", JSON.stringify({ total: logEntries.length, expectedBlocked: expectedBlocked.length, unexpected: unexpectedLogs.slice(0, 5) }));
    log("EXTERNAL_REQUESTS", JSON.stringify(external));
    log("RESILIENCE_QA_PASS");
    fs.writeFileSync("qa/resilience.log", logs.join("\n") + "\n");
    cdp.ws.close();
  } catch (e) {
    log("RESILIENCE_QA_FAIL", e && e.stack || String(e));
    try { await cdp.screenshot("screens/failure-resilience.png"); } catch (x) {}
    fs.writeFileSync("qa/resilience.log", logs.join("\n") + "\n");
    console.error(e);
    cdp.ws.close();
    process.exit(1);
  }
})();
