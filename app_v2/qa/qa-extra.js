/* 豫考 V2.0 · 补充回归：无 hash 按设置进方向、超时自动交卷（实时 + 启动时）、路由切换清理弹层 */
const fs = require("fs");
const { Cdp } = require("./cdp-lib");
const APP = "file:///C:/Users/32306/Desktop/national%20worker/app_v2/index.html";
const logs = [];
function log(...args) { const line = args.map(a => typeof a === "string" ? a : JSON.stringify(a)).join(" "); console.log(line); logs.push(line); }
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); };

(async () => {
  const cdp = await Cdp.connect();
  const exceptions = [], errors = [], external = [];
  cdp.on("Runtime.exceptionThrown", (p) => exceptions.push(p.exceptionDetails.text));
  cdp.on("Runtime.consoleAPICalled", (p) => { if (p.type === "error") errors.push((p.args || []).map(a => a.value || a.description).join(" ")); });
  cdp.on("Network.requestWillBeSent", (p) => { const u = p.request.url; if (!/^file:\/\//.test(u) && !/^data:/.test(u) && !/^blob:/.test(u)) external.push(u); });
  await cdp.send("Page.enable"); await cdp.send("Runtime.enable"); await cdp.send("Network.enable");
  const ev = (x) => cdp.evaluate(x);
  const wait = (ms = 500) => cdp.delay(ms);
  const shot = (name) => cdp.screenshot("screens/" + name);
  const go = async (hash, ms = 650) => { await ev(`location.hash = ${JSON.stringify(hash)}; true`); await wait(ms); };
  const reloadAt = async (hash, ms = 1000) => { await ev(`(() => { history.replaceState(null, "", ${JSON.stringify(hash)}); setTimeout(() => location.reload(), 20); return true; })()`); await wait(ms); };
  const hash = () => ev("location.hash");
  const ls = (k) => ev(`localStorage.getItem(${JSON.stringify(k)})`);

  try {
    await cdp.viewport(390, 844);
    await cdp.navigate(APP, 900);

    /* A. 无 hash 时按 settings.direction 进入对应 home */
    await ev("localStorage.clear(); localStorage.setItem('yukao_v2_settings', JSON.stringify({version:2,direction:'gong',onboarded:true,updatedAt:Date.now()})); true");
    await cdp.navigate(APP, 1000);
    assert((await hash()) === "#/gong/home" && (await ev("document.documentElement.getAttribute('data-direction')")) === "gong", "no hash + settings gong → gong home, got " + (await hash()));
    await ev("localStorage.clear(); localStorage.setItem('yukao_v2_settings', JSON.stringify({version:2,direction:'kao',onboarded:true,updatedAt:Date.now()})); true");
    await cdp.navigate(APP, 1000);
    assert((await hash()) === "#/kao/home" && (await ev("document.documentElement.getAttribute('data-direction')")) === "kao", "no hash + settings kao → kao home, got " + (await hash()));
    assert((await ev("document.body.innerText")).includes("考研模块未加载"), "kao placeholder on default kao");
    log("DEFAULT_BY_SETTINGS_OK");

    /* B. 实时超时自动交卷 */
    await ev(`localStorage.clear(); (() => {
      const now = Date.now();
      localStorage.setItem('yukao_v2_settings', JSON.stringify({version:2,direction:'gong',onboarded:true,updatedAt:now}));
      localStorage.setItem('yukao_gong_progress', JSON.stringify({version:1, activeExam:{paperId:'2026', startedAt: now - 600000, endAt: now + 3200, current: 0, answers:{'2026-001': 1}}, activePractice:null, stats:{totalAnswered:0, weekStart:'2026-12-14', weekAnswered:0, modules:{}}}));
      localStorage.setItem('yukao_gong_history', JSON.stringify({version:1, records:[]}));
      return true;
    })()`);
    await reloadAt("#/gong/exam", 900);
    assert((await hash()) === "#/gong/exam" && !!(await ev("document.querySelector('[data-exam-timer]')")), "exam page before timeout");
    await wait(3800);
    assert((await hash()).startsWith("#/gong/result/"), "live timeout auto submit → result, got " + (await hash()));
    let live = await ev(`(() => ({
      toast: document.querySelector('.yk-toast') ? document.querySelector('.yk-toast').innerText : '',
      body: document.body.innerText,
      banner: document.querySelector('.g-notice--info')?.innerText || '',
      prog: JSON.parse(localStorage.getItem('yukao_gong_progress') || '{}').activeExam,
      hist: JSON.parse(localStorage.getItem('yukao_gong_history') || '{"records":[]}').records
    }))()`);
    assert(live.prog === null && live.hist.length === 1 && live.hist[0].autoSubmitted === true && live.hist[0].answered === 1, "live auto-submit record " + JSON.stringify({ a: live.hist[0] && live.hist[0].answered, auto: live.hist[0] && live.hist[0].autoSubmitted }));
    assert(live.banner.includes("考试时间到，系统已自动交卷"), "auto submit banner: " + live.banner);
    assert(live.toast.includes("考试时间到，已自动交卷"), "auto submit toast: " + live.toast);
    await shot("390-r11-timeout-autosubmit.png");
    log("LIVE_TIMEOUT_AUTOSUBMIT_OK", JSON.stringify({ banner: live.banner, toast: live.toast }));
    // cancel any dialogs via navigate after
    await wait(300);

    /* C. 启动时发现已超时 → 自动交卷并进入报告 */
    await ev(`localStorage.clear(); (() => {
      const now = Date.now();
      localStorage.setItem('yukao_v2_settings', JSON.stringify({version:2,direction:'gong',onboarded:true,updatedAt:now}));
      localStorage.setItem('yukao_gong_progress', JSON.stringify({version:1, activeExam:{paperId:'2025', startedAt: now - 8000000, endAt: now - 5000, current: 3, answers:{'2025-001': 0}}, activePractice:null, stats:{totalAnswered:0, weekStart:'2026-12-14', weekAnswered:0, modules:{}}}));
      localStorage.setItem('yukao_gong_history', JSON.stringify({version:1, records:[]}));
      return true;
    })()`);
    await reloadAt("#/gong/exam", 1100);
    let bootExpired = await ev(`(() => ({
      hash: location.hash,
      toast: document.querySelector('.yk-toast') ? document.querySelector('.yk-toast').innerText : '',
      prog: JSON.parse(localStorage.getItem('yukao_gong_progress') || '{}').activeExam,
      hist: JSON.parse(localStorage.getItem('yukao_gong_history') || '{"records":[]}').records,
      title: document.querySelector('.g-result-title')?.innerText || ''
    }))()`);
    assert(bootExpired.hash.startsWith("#/gong/result/") && bootExpired.title.includes("2025年河南省考行测真题"), "expired on boot → result " + JSON.stringify({ h: bootExpired.hash, t: bootExpired.title }));
    assert(bootExpired.toast.includes("上次考试时间已到，系统已自动交卷"), "expired boot toast: " + bootExpired.toast);
    assert(bootExpired.prog === null && bootExpired.hist.length === 1 && bootExpired.hist[0].autoSubmitted === true, "expired boot record saved");
    log("BOOT_TIMEOUT_AUTOSUBMIT_OK", JSON.stringify({ toast: bootExpired.toast, title: bootExpired.title }));

    /* D. 路由切换清理残留弹层（答题卡 / 图片预览 / 确认弹窗） */
    await ev(`localStorage.clear(); (() => {
      const now = Date.now();
      localStorage.setItem('yukao_v2_settings', JSON.stringify({version:2,direction:'gong',onboarded:true,updatedAt:now}));
      localStorage.setItem('yukao_gong_progress', JSON.stringify({version:1, activeExam:{paperId:'2026', startedAt: now - 60000, endAt: now + 7000000, current: 0, answers:{}}, activePractice:null, stats:{totalAnswered:0, weekStart:'2026-12-14', weekAnswered:0, modules:{}}}));
      return true;
    })()`);
    await reloadAt("#/gong/exam", 1000);
    await cdp.click("[data-action='open-sheet']");
    await wait(450);
    assert((await ev("!!document.getElementById('answer-sheet') && !document.getElementById('answer-sheet').hidden && document.documentElement.classList.contains('is-locked')")) === true, "sheet open & locked");
    await go("#/gong/home", 700);
    assert((await ev("!document.getElementById('answer-sheet') && !document.documentElement.classList.contains('is-locked')")) === true, "sheet cleaned on navigation");
    // image preview cleanup
    await go("#/gong/exam", 700);
    assert((await ev("document.querySelector('.g-q-number').innerText")).includes("1"), "exam resumes at Q1");
    await cdp.click("[data-action='open-sheet']");
    await wait(450);
    await ev("document.querySelectorAll('.g-sheet-num')[45].click(); true");
    await wait(650);
    await cdp.click(".g-q-stem img");
    await wait(450);
    assert((await ev("!!document.querySelector('.g-image-preview') && document.documentElement.classList.contains('is-locked')")) === true, "preview open & locked");
    await go("#/gong/home", 700);
    assert((await ev("!document.querySelector('.g-image-preview') && !document.documentElement.classList.contains('is-locked')")) === true, "preview cleaned on navigation");
    // dialog cleanup + no side effect on active exam
    await go("#/gong/paper/2025", 700);
    await cdp.click("[data-action='start-exam']");
    await wait(450);
    assert((await ev("!!document.querySelector('.yk-dialog') && document.documentElement.classList.contains('is-locked')")) === true, "confirm dialog open & locked");
    await go("#/gong/home", 700);
    assert((await ev("!document.querySelector('.yk-dialog') && !document.documentElement.classList.contains('is-locked')")) === true, "dialog cleaned on navigation");
    let progAfter = JSON.parse(await ls("yukao_gong_progress"));
    assert(progAfter.activeExam && progAfter.activeExam.paperId === "2026" && progAfter.activeExam.answers && Object.keys(progAfter.activeExam.answers).length === 0, "active 2026 exam untouched by cancelled dialog");
    let homeBody = await ev("document.body.innerText");
    assert(homeBody.includes("继续学习 · 行测套卷") && homeBody.includes("2026年河南省考行测真题"), "home still shows 2026 continue");
    log("OVERLAY_CLEANUP_ON_NAV_OK");

    assert(exceptions.length === 0, "exceptions " + JSON.stringify(exceptions.slice(0, 3)));
    assert(errors.length === 0, "console errors " + JSON.stringify(errors.slice(0, 3)));
    assert(external.length === 0, "external requests " + JSON.stringify(external.slice(0, 3)));
    log("EXTRA_QA_PASS");
    fs.writeFileSync("qa/extra.log", logs.join("\n") + "\n");
    cdp.ws.close();
  } catch (e) {
    log("EXTRA_QA_FAIL", e && e.stack || String(e));
    try { await cdp.screenshot("screens/failure-extra.png"); } catch (x) {}
    fs.writeFileSync("qa/extra.log", logs.join("\n") + "\n");
    console.error(e);
    cdp.ws.close();
    process.exit(1);
  }
})();
