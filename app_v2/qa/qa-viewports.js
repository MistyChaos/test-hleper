/* 豫考 V2.0 · 360 / 390 / 412 视口回归 + 主要页面截图
 * 检查：无横向溢出、4 Tab 不换行不溢出、主要页面视觉截图（qa/screens/{360,390,412}-*.png）
 */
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
  const reloadAt = async (hash, ms = 1000) => {
    await ev(`(() => { history.replaceState(null, "", ${JSON.stringify(hash)}); setTimeout(() => location.reload(), 20); return true; })()`);
    await wait(ms);
  };
  const CHECK_JS = `(() => {
    const de = document.documentElement;
    const tab = document.querySelector('.g-tabbar');
    const items = Array.from(document.querySelectorAll('.g-tabbar-item'));
    const labels = Array.from(document.querySelectorAll('.g-tabbar-label'));
    const labelWrap = labels.some(l => l.getClientRects().length > 1 || l.scrollWidth > l.clientWidth + 1);
    const itemOverflow = items.some(i => i.scrollWidth > i.clientWidth + 1);
    const tabRect = tab ? tab.getBoundingClientRect() : null;
    return {
      overflow: de.scrollWidth - innerWidth,
      bodyOverflow: document.body.scrollWidth - innerWidth,
      tabbar: tab ? { items: items.length, labelWrap, itemOverflow, top: Math.round(tabRect.top), bottom: Math.round(tabRect.bottom), h: Math.round(tabRect.height), vh: innerHeight, w: Math.round(tabRect.width) } : null
    };
  })()`;
  const checks = [];

  const seed = async () => ev(`(() => {
    const now = Date.now();
    const d = new Date(now);
    const day = d.getDay() || 7;
    const mon = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    mon.setDate(mon.getDate() - day + 1);
    const wk = mon.getFullYear() + "-" + String(mon.getMonth() + 1).padStart(2, "0") + "-" + String(mon.getDate()).padStart(2, "0");
    const p26 = QUESTION_BANK.papers.find(p => p.id === "2026");
    const qs = p26.sections.flatMap(s => s.questions);
    const activeExam = { paperId: "2026", startedAt: now - 758000, endAt: now - 758000 + 7200000, current: 1, answers: { [qs[0].id]: 1, [qs[1].id]: 0 } };
    // 分类练习：判断推理 3 题，第 1 题已答
    const pd = QUESTION_BANK.papers.flatMap(p => p.sections.filter(s => s.name === "判断推理").flatMap(s => s.questions.map(q => ({ paperId: p.id, q: q }))));
    const apItems = pd.slice(0, 3);
    const activePractice = { sectionKey: "判断推理", sectionName: "判断推理", target: 3, items: apItems.map(x => [x.paperId, x.q.id]), answers: [apItems[0].q.answer, null, null], index: 1, startedAt: now - 60000 };
    // 历史记录：一套整卷 + 一组分类
    function buildRecord(id, mode, title, paperId, sectionName, list, chosen, submittedAt, durationSec) {
      const items = list.map((q, i) => [q.paperId || paperId, q.id, chosen[i]]);
      const mm = {};
      let correct = 0, answered = 0;
      list.forEach((q, i) => {
        const name = q.sectionName || sectionName || "整卷";
        if (!mm[name]) mm[name] = { name, total: 0, answered: 0, scorable: 0, graded: 0, correct: 0 };
        mm[name].total++; mm[name].scorable++;
        if (chosen[i] !== null && chosen[i] !== undefined) { mm[name].answered++; mm[name].graded++; answered++; if (chosen[i] === q.answer) { mm[name].correct++; correct++; } }
      });
      return { id, mode, title, paperId, sectionName: sectionName || "", submittedAt: new Date(submittedAt).toISOString(), startedAt: new Date(submittedAt - durationSec * 1000).toISOString(), durationSec, autoSubmitted: false, total: list.length, answered, scorable: list.length, graded: answered, correct, score: Math.round(correct / list.length * 100), modules: Object.values(mm), items };
    }
    const examQs = qs.slice(0, 8);
    const examChosen = examQs.map((q, i) => i < 5 ? q.answer : (q.answer + 1) % q.options.length);
    const examRec = buildRecord("r_visual_exam", "exam", "2026年河南省考行测真题", "2026", "", examQs, examChosen, now - 3600000, 4980);
    const catQs = pd.slice(0, 10);
    const catChosen = catQs.map((x, i) => i < 7 ? x.q.answer : (x.q.answer + 1) % x.q.options.length);
    const catRec = buildRecord("r_visual_cat", "category", "判断推理 · 分类练习", null, "判断推理", catQs.map(x => x.q), catChosen, now - 7200000, 420);
    const slDraft = "一、运营师的价值在于双向赋能。\\n1. 把外部资源“翻译”为村民听得懂、用得上的方案；\\n2. 带动村民共同参与运营，实现共建共享；\\n3. 形成可持续的乡村文化产业机制。";
    const progress = { version: 1, activeExam, activePractice, stats: { totalAnswered: 186, weekStart: wk, weekAnswered: 64, modules: { "言语理解与表达": { attempted: 60, correct: 41 }, "数量关系": { attempted: 20, correct: 12 }, "判断推理": { attempted: 58, correct: 40 }, "资料分析": { attempted: 48, correct: 33 } } } };
    const history = { version: 1, records: [examRec, catRec] };
    const shenlun = { version: 1, drafts: { "sl-2026-xianji-q1": slDraft }, revealed: { "sl-2026-xianji-q1": true }, done: { "sl-2026-xianji-q2": true, "sl-2026-xianji-q3": true }, lastPaperId: "sl-2026-xianji", updatedAt: now - 120000 };
    localStorage.clear();
    localStorage.setItem("yukao_v2_settings", JSON.stringify({ version: 2, direction: "gong", onboarded: true, updatedAt: now }));
    localStorage.setItem("yukao_gong_progress", JSON.stringify(progress));
    localStorage.setItem("yukao_gong_history", JSON.stringify(history));
    localStorage.setItem("yukao_gong_shenlun", JSON.stringify(shenlun));
    return true;
  })()`);

  try {
    await cdp.navigate(APP, 900);
    for (const vp of [{ w: 360, h: 800 }, { w: 390, h: 844 }, { w: 412, h: 915 }]) {
      const w = vp.w;
      await cdp.viewport(w, vp.h);
      const checkPage = async (name, expectTab) => {
        const r = await ev(CHECK_JS);
        assert(r.overflow <= 0 && r.bodyOverflow <= 0, `${w} ${name} horizontal overflow: ${JSON.stringify(r)}`);
        if (expectTab) {
          assert(r.tabbar && r.tabbar.items === 4, `${w} ${name} tabbar items`);
          assert(!r.tabbar.labelWrap && !r.tabbar.itemOverflow, `${w} ${name} tab label wrap/overflow ${JSON.stringify(r.tabbar)}`);
          assert(r.tabbar.bottom <= r.tabbar.vh + 1 && r.tabbar.bottom >= r.tabbar.vh - 3, `${w} ${name} tabbar pinned to bottom ${JSON.stringify(r.tabbar)}`);
        }
        checks.push({ w, name, overflow: r.overflow, tab: r.tabbar });
      };

      // 1. onboarding
      await ev("localStorage.clear(); true");
      await reloadAt("", 900);
      await checkPage("onboarding");
      await shot(`${w}-01-onboarding.png`);
      // 2. seeded home
      await seed();
      await reloadAt("#/gong/home", 1000);
      await checkPage("home", true);
      await shot(`${w}-02-home.png`);
      // 3. bank papers
      await go("#/gong/bank/xingce/papers");
      await checkPage("bank-papers", true);
      await shot(`${w}-03-bank-papers.png`);
      // 4. bank category (with resume strip)
      await go("#/gong/bank/xingce/category");
      await checkPage("bank-category", true);
      await shot(`${w}-04-bank-category.png`);
      // 5. bank shenlun
      await go("#/gong/bank/shenlun");
      await checkPage("bank-shenlun", true);
      await shot(`${w}-05-bank-shenlun.png`);
      // 6. templates
      await go("#/gong/templates");
      await checkPage("templates", true);
      await shot(`${w}-06-templates.png`);
      // 7. template detail
      await go("#/gong/template/guina");
      await checkPage("template-detail");
      await shot(`${w}-07-template-detail.png`);
      // 8. me
      await go("#/gong/me");
      await checkPage("me", true);
      await shot(`${w}-08-me.png`);
      // 9. paper detail
      await go("#/gong/paper/2026");
      await checkPage("paper-detail");
      await shot(`${w}-09-paper-detail.png`);
      // 10. module detail (判断推理，进行中)
      await go("#/gong/module/" + encodeURIComponent("判断推理"));
      await checkPage("module-detail");
      await shot(`${w}-10-module-detail.png`);
      // 11. exam
      await go("#/gong/exam");
      await checkPage("exam");
      await shot(`${w}-11-exam.png`);
      await cdp.click("[data-action='open-sheet']");
      await wait(500);
      await checkPage("sheet");
      await shot(`${w}-12-sheet.png`);
      await cdp.click("[data-action='close-sheet']");
      await wait(300);
      // 12. practice (Q2 unanswered) + feedback
      await go("#/gong/practice");
      await checkPage("practice");
      await shot(`${w}-13-practice.png`);
      await cdp.click(".g-option[data-action='choose-practice'][data-index='2']");
      await wait(700);
      await checkPage("practice-feedback");
      await shot(`${w}-14-practice-feedback.png`);
      // 13. result
      await go("#/gong/result/r_visual_exam");
      await checkPage("result");
      await shot(`${w}-15-result.png`);
      await ev("document.querySelectorAll('.g-review-item')[0].setAttribute('open',''); document.querySelectorAll('.g-review-item')[0].scrollIntoView({block:'start'}); true");
      await wait(350);
      await shot(`${w}-16-review-open.png`);
      // 14. shenlun answer + template
      await go("#/gong/shenlun/sl-2026-xianji", 800);
      await checkPage("shenlun-answer");
      await shot(`${w}-17-shenlun-answer.png`);
      await ev("const el = document.getElementById('sl-tpl-1'); if (el) el.scrollIntoView({block:'start'}); window.scrollBy(0,-80); true");
      await wait(350);
      await shot(`${w}-18-shenlun-template.png`);
      // 15. shenlun materials
      await cdp.click("[data-action='sl-switch-view'][data-view='materials']");
      await wait(700);
      await checkPage("shenlun-materials");
      await shot(`${w}-19-shenlun-materials.png`);
      // 16. kao placeholder
      await go("#/kao/home", 800);
      await checkPage("kao-placeholder");
      await shot(`${w}-20-kao-placeholder.png`);
      // 17. drawer over gong home
      await go("#/gong/home", 800);
      await cdp.click("[data-yk-switch]");
      await wait(500);
      await shot(`${w}-21-drawer.png`);
      await cdp.click("[data-yk-drawer-close]");
      await wait(300);
      log(`VIEWPORT_${w}_OK`, JSON.stringify(checks.filter(c => c.w === w).map(c => c.name)));
    }
    assert(exceptions.length === 0, "exceptions " + JSON.stringify(exceptions.slice(0, 3)));
    assert(errors.length === 0, "console errors " + JSON.stringify(errors.slice(0, 3)));
    assert(external.length === 0, "external requests " + JSON.stringify(external.slice(0, 3)));
    log("VIEWPORT_CHECKS_TOTAL", String(checks.length));
    log("VIEWPORTS_QA_PASS");
    fs.writeFileSync("qa/viewports.log", logs.join("\n") + "\n");
    cdp.ws.close();
  } catch (e) {
    log("VIEWPORTS_QA_FAIL", e && e.stack || String(e));
    try { await cdp.screenshot("screens/failure-viewport.png"); } catch (x) {}
    fs.writeFileSync("qa/viewports.log", logs.join("\n") + "\n");
    console.error(e);
    cdp.ws.close();
    process.exit(1);
  }
})();
