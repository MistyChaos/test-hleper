/* 豫考 V2.0 · 主流程回归（Edge CDP，端口 9223）
 * 覆盖：首次启动选方向 → 考研占位 → 考公 4 Tab → 行测 5 套/120 题/答题卡/材料表格/图推/图片缩放/刷新恢复/交卷/120 题回顾
 *       → 分类 600 题即时反馈/续练/完成 → 申论 9 套遍历/模板/草稿/超限/已练 → 模板 Tab → 我的/清空历史/清空数据/方向切换 → 无报错无外链
 */
const fs = require("fs");
const { Cdp } = require("./cdp-lib");
const APP = "file:///C:/Users/32306/Desktop/national%20worker/app_v2/index.html";
const SHOTS = "screens/";
const logs = [];
function log(...args) { const line = args.map(a => typeof a === "string" ? a : JSON.stringify(a)).join(" "); console.log(line); logs.push(line); }
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); };

(async () => {
  const cdp = await Cdp.connect();
  const exceptions = [], errors = [], external = [], requests = [];
  cdp.on("Runtime.exceptionThrown", (p) => exceptions.push(p.exceptionDetails.text + " " + (p.exceptionDetails.exception && p.exceptionDetails.exception.description || "")));
  cdp.on("Runtime.consoleAPICalled", (p) => { if (p.type === "error") errors.push((p.args || []).map(a => a.value || a.description).join(" ")); });
  cdp.on("Network.requestWillBeSent", (p) => {
    const u = p.request.url;
    requests.push(u);
    if (!/^file:\/\//.test(u) && !/^data:/.test(u) && !/^blob:/.test(u)) external.push(u);
  });
  await cdp.send("Page.enable"); await cdp.send("Runtime.enable"); await cdp.send("Log.enable"); await cdp.send("Network.enable");
  const ev = (x) => cdp.evaluate(x);
  const wait = (ms = 500) => cdp.delay(ms);
  const shot = (name) => cdp.screenshot(SHOTS + name.replace(/^390-/, "390-m"));
  const nav = async (hash, ms = 900) => { await cdp.navigate(APP + (hash || ""), ms); };
  const go = async (hash, ms = 650) => { await ev(`location.hash = ${JSON.stringify(hash)}; true`); await wait(ms); };
  const hardReload = async (targetHash, ms = 1000) => { if (targetHash) await ev(`history.replaceState(null, "", ${JSON.stringify(targetHash)}); true`); await cdp.send("Page.reload", { ignoreCache: true }); await wait(ms); };
  const txt = () => ev("document.body.innerText");
  const hash = () => ev("location.hash");
  const ls = (k) => ev(`localStorage.getItem(${JSON.stringify(k)})`);
  const setSettings = (dir) => ev(`localStorage.setItem('yukao_v2_settings', JSON.stringify({version:2,direction:${JSON.stringify(dir)},onboarded:true,updatedAt:Date.now()})); true`);
  const overflow = () => ev("document.documentElement.scrollWidth - window.innerWidth");
  const clickConfirm = async () => { await cdp.click("[data-yk-dialog='confirm']"); await wait(450); };
  const clickCancel = async () => { await cdp.click("[data-yk-dialog='cancel']"); await wait(300); };

  try {
    await cdp.viewport(390, 844);

    /* ---------------- A. 首次启动：方向选择 ---------------- */
    await nav("#/gong/home", 800);
    await ev("localStorage.clear(); true");
    await nav("", 900);
    let t = await txt();
    assert(t.includes("选择你的备考方向") && t.includes("考公 · 河南省考") && t.includes("考研 · 政治 + 英语"), "onboarding content");
    assert((await ev("document.querySelectorAll('[data-yk-pick]').length")) === 2, "two onboarding cards");
    assert((await ev("document.documentElement.hasAttribute('data-direction')")) === false, "onboarding neutral direction");
    assert((await overflow()) === 0, "onboarding overflow 390");
    await shot("390-01-onboarding.png");
    await cdp.click("[data-yk-pick='gong']");
    await wait(900);
    assert((await hash()) === "#/gong/home", "pick gong → #/gong/home");
    assert((await ev("document.documentElement.getAttribute('data-direction')")) === "gong", "direction gong after pick");
    let st = JSON.parse(await ls("yukao_v2_settings"));
    assert(st.version === 2 && st.direction === "gong" && st.onboarded === true && typeof st.updatedAt === "number", "settings written on pick");
    t = await txt();
    assert(t.includes("开始第一套") && t.includes("行测真题") && t.includes("申论真题") && t.includes("申论模板") && t.includes("申论已练"), "home initial content");
    assert(t.includes("5\n套") || (t.includes("5") && t.includes("套")), "glance 5 papers");
    assert(t.includes("9") && t.includes("5") && t.includes("0") && t.includes("38"), "glance counts");
    assert(!t.includes("模块正确率"), "home has no module accuracy list");
    let tabs = await ev("Array.from(document.querySelectorAll('.g-tabbar-item')).map(e => e.innerText.trim())");
    assert(JSON.stringify(tabs) === JSON.stringify(["首页", "题库", "模板", "我的"]), "4 tabs labels " + JSON.stringify(tabs));
    await shot("390-02-home-empty.png");
    log("ONBOARD_GONG_OK", JSON.stringify(st));

    /* ---------------- B. 首次启动选考研 → 占位页 → 切回考公 ---------------- */
    await ev("localStorage.clear(); true");
    await nav("", 900);
    await cdp.click("[data-yk-pick='kao']");
    await wait(900);
    assert((await hash()) === "#/kao/home", "pick kao → #/kao/home");
    assert((await ev("document.documentElement.getAttribute('data-direction')")) === "kao", "direction kao");
    t = await txt();
    assert(t.includes("今日单词") && t.includes("政治") && t.includes("英语"), "real kao module text");
    assert((await ev("document.querySelectorAll('[data-yk-switch]').length")) >= 1, "placeholder has data-yk-switch");
    assert((await overflow()) === 0, "kao placeholder overflow");
    st = JSON.parse(await ls("yukao_v2_settings"));
    assert(st.direction === "kao" && st.onboarded === true, "settings kao");
    await shot("390-03-kao-placeholder.png");
    await ev("document.querySelector('[data-yk-switch]').click(); true");
    await wait(400);
    assert((await ev("document.querySelectorAll('.yk-drawer').length")) === 1, "drawer opens from placeholder");
    assert((await ev("document.querySelector('.yk-dir-card.is-current').getAttribute('data-yk-choose')")) === "kao", "drawer current = kao");
    await shot("390-04-drawer-kao.png");
    await cdp.click("[data-yk-choose='gong']");
    await wait(900);
    assert((await hash()) === "#/gong/home" && (await ev("document.documentElement.getAttribute('data-direction')")) === "gong", "switch back to gong");
    assert((await ev("document.querySelectorAll('.yk-drawer').length")) === 0, "drawer closed after choose");
    log("ONBOARD_KAO_AND_SWITCH_OK");

    /* ---------------- 准备干净考公状态 ---------------- */
    await ev("localStorage.clear(); true");
    await setSettings("gong");
    await hardReload("#/gong/home", 1000);

    /* ---------------- D/E. 题库 4 Tab / 行测套卷 / 分类 / 申论 ---------------- */
    await cdp.click(".g-tabbar-item[data-tab='bank']");
    await wait(700);
    assert((await hash()) === "#/gong/bank", "bank tab hash");
    let papers = await ev("document.querySelectorAll('.g-paper-card').length");
    assert(papers === 5, "5 paper cards");
    let bankText = await txt();
    assert(bankText.includes("行测") && bankText.includes("申论") && bankText.includes("套卷") && bankText.includes("分类"), "bank segments");
    assert((await ev("document.querySelector('.g-tab.is-active').innerText.trim()")) === "行测", "xingce active");
    assert((await ev("document.querySelector('.g-subseg-btn.is-active').innerText.trim()")) === "套卷", "papers active");
    await shot("390-05-bank-papers.png");
    await cdp.click(".g-subseg-btn[href='#/gong/bank/xingce/category']");
    await wait(700);
    let modules = await ev("Array.from(document.querySelectorAll('.g-module-card')).map(e => e.innerText.replace(/\\s+/g, ' ').trim())");
    assert(modules.length === 6, "6 module cards");
    assert(modules[0].includes("政治理论") && modules[0].includes("30 题"), "module 1");
    const totalQ = await ev("QUESTION_BANK.papers.reduce((n,p)=>n+p.sections.reduce((m,s)=>m+s.questions.length,0),0)");
    assert(totalQ === 600, "600 total questions");
    await shot("390-06-bank-category.png");
    assert((await overflow()) === 0, "category overflow");
    await cdp.click(".g-tab[href='#/gong/bank/shenlun']");
    await wait(700);
    let slCards = await ev("document.querySelectorAll('.g-sl-card').length");
    assert(slCards === 9, "9 shenlun cards");
    bankText = await txt();
    assert(bankText.includes("已练 0 / 38 题") && bankText.includes("已练 0 / 4 题"), "shenlun overview");
    await shot("390-07-bank-shenlun.png");
    await cdp.click(".g-tab[href='#/gong/bank/xingce/papers']");
    await wait(650);
    log("BANK_OK", JSON.stringify({ papers, modules: modules.length, slCards, totalQ }));

    /* ---------------- F. 套卷详情 → 120 分钟考试 ---------------- */
    await cdp.click(".g-paper-card");
    await wait(700);
    assert((await hash()) === "#/gong/paper/2026", "paper detail hash");
    t = await txt();
    assert(t.includes("套卷详情") && t.includes("120") && t.includes("分钟") && t.includes("试卷结构") && t.includes("言语理解与表达"), "paper detail content");
    await shot("390-08-paper-detail.png");
    await cdp.click("[data-action='start-exam']");
    await wait(400);
    t = await txt();
    assert(t.includes("开始考试") && t.includes("开始计时") && t.includes("128") === false && t.includes("120"), "start dialog");
    await shot("390-09-start-dialog.png");
    await clickCancel();
    assert((await ev("JSON.parse(localStorage.getItem('yukao_gong_progress')||'null')?.activeExam || null")) === null, "cancel start does not create exam");
    await cdp.click("[data-action='start-exam']");
    await wait(400);
    await clickConfirm();
    await wait(600);
    assert((await hash()) === "#/gong/exam", "exam hash");
    let prog = JSON.parse(await ls("yukao_gong_progress"));
    assert(prog.activeExam && prog.activeExam.paperId === "2026" && prog.activeExam.endAt - prog.activeExam.startedAt === 120 * 60 * 1000, "activeExam 120 minutes");
    assert((await ev("document.querySelectorAll('.g-option').length")) === 4, "exam 4 options");
    assert(/^\d+:\d{2}:\d{2}$/.test(await ev("document.querySelector('.js-timer-value').innerText")), "timer format");
    await shot("390-10-exam.png");
    // Q1 correct (B = 1)
    await cdp.click(".g-option[data-index='1']");
    await wait(250);
    assert((await ev("document.querySelector('.g-option[data-index=\"1\"]').classList.contains('is-selected')")) === true, "Q1 selected");
    assert((await ev("document.querySelector('.js-answered-count').innerText")) === "1", "answered count 1");
    assert((await ev("JSON.parse(localStorage.getItem('yukao_gong_progress')).activeExam.answers['2026-001']")) === 1, "Q1 answer saved");
    // sheet
    await cdp.click("[data-action='open-sheet']");
    await wait(450);
    let sheet = await ev(`(() => ({
      nums: document.querySelectorAll('.g-sheet-num').length,
      sections: Array.from(document.querySelectorAll('.g-sheet-section')).map(s => s.querySelector('.g-sheet-section-head').innerText.replace(/\\s+/g,' ').trim()),
      answered: document.querySelectorAll('.g-sheet-num.is-answered').length,
      current: document.querySelectorAll('.g-sheet-num.is-current').length,
      answeredText: document.querySelector('[data-sheet-answered]').innerText,
      overflow: document.documentElement.scrollWidth - innerWidth
    }))()`);
    assert(sheet.nums === 120 && sheet.answered === 1 && sheet.current === 1 && sheet.answeredText === "1 / 120", "sheet 120 nums " + JSON.stringify(sheet));
    assert(sheet.sections.length === 6 && sheet.sections[0].includes("言语理解与表达") && sheet.sections[0].includes("30 题"), "sheet sections");
    await shot("390-11-sheet-120.png");
    // jump Q106 (index 105)
    await ev("document.querySelectorAll('.g-sheet-num')[105].click(); true");
    await wait(650);
    let q106 = await ev(`(() => ({
      number: document.querySelector('.g-q-number').innerText,
      materialOpen: document.querySelector('.g-material')?.hasAttribute('open'),
      materialText: document.querySelector('.g-material-body')?.innerText.length,
      tables: document.querySelectorAll('.g-material .g-table-wrap table').length,
      wrap: (() => { const w = document.querySelector('.g-table-wrap'); return w ? { sw: w.scrollWidth, cw: w.clientWidth } : null; })(),
      overflow: document.documentElement.scrollWidth - innerWidth
    }))()`);
    assert(q106.number.includes("106") && q106.materialOpen === true && q106.materialText > 500, "Q106 material");
    assert(q106.tables >= 1 && q106.wrap && q106.wrap.sw > 0 && q106.overflow === 0, "Q106 table scroll wrapper " + JSON.stringify(q106));
    await shot("390-12-exam-table.png");
    // collapse / expand material
    await cdp.click(".g-material-sum");
    await wait(250);
    assert((await ev("document.querySelector('.g-material').hasAttribute('open')")) === false, "material collapsed");
    await cdp.click(".g-material-sum");
    await wait(250);
    assert((await ev("document.querySelector('.g-material').hasAttribute('open')")) === true, "material reopened");
    // choose Q106 correct (B)
    await cdp.click(".g-option[data-index='1']");
    await wait(200);
    // jump Q46 (index 45) figure
    await cdp.click("[data-action='open-sheet']");
    await wait(450);
    await ev("document.querySelectorAll('.g-sheet-num')[45].click(); true");
    await wait(650);
    let fig = await ev(`(() => ({
      number: document.querySelector('.g-q-number').innerText,
      imgs: document.querySelectorAll('.g-q-stem img').length,
      loaded: Array.from(document.querySelectorAll('.g-q-stem img')).every(i => i.complete && i.naturalWidth > 0),
      overflow: document.documentElement.scrollWidth - innerWidth
    }))()`);
    assert(fig.number.includes("46") && fig.imgs >= 1 && fig.loaded && fig.overflow === 0, "Q46 figure " + JSON.stringify(fig));
    await shot("390-13-exam-figure.png");
    // image preview fit / actual / close
    await cdp.click(".g-q-stem img");
    await wait(500);
    let pv = await ev(`(() => ({
      open: !!document.querySelector('.g-image-preview'),
      zoomText: document.querySelector('.g-image-preview-zoom')?.innerText,
      caption: document.querySelector('.g-image-preview-caption')?.innerText,
      imgLoaded: document.querySelector('.g-image-preview-stage img')?.naturalWidth > 0,
      locked: document.documentElement.classList.contains('is-locked')
    }))()`);
    assert(pv.open && pv.zoomText === "查看原图" && pv.imgLoaded && pv.locked, "preview fit " + JSON.stringify(pv));
    await shot("390-14-preview-fit.png");
    await cdp.click(".g-image-preview-zoom");
    await wait(350);
    pv = await ev(`(() => ({
      actual: document.querySelector('.g-image-preview-stage').classList.contains('is-actual'),
      zoomText: document.querySelector('.g-image-preview-zoom').innerText,
      pressed: document.querySelector('.g-image-preview-zoom').getAttribute('aria-pressed'),
      overflow: (() => { const s = document.querySelector('.g-image-preview-stage'); return s.scrollWidth > s.clientWidth || s.scrollHeight > s.clientHeight; })()
    }))()`);
    assert(pv.actual && pv.zoomText === "适应屏幕" && pv.pressed === "true" && pv.overflow, "preview actual " + JSON.stringify(pv));
    await shot("390-15-preview-actual.png");
    await cdp.click(".g-image-preview-zoom");
    await wait(300);
    assert((await ev("document.querySelector('.g-image-preview-zoom').innerText")) === "查看原图", "preview fit back");
    await cdp.click(".g-image-preview-close");
    await wait(300);
    assert((await ev("!!document.querySelector('.g-image-preview')")) === false, "preview closed");
    // choose Q46 correct (B)
    await cdp.click(".g-option[data-index='1']");
    await wait(200);
    // refresh recovery (true reload)
    await ev("window.__preReload = 1; true");
    await hardReload("#/gong/exam", 1100);
    assert((await ev("typeof window.__preReload")) === "undefined", "exam page truly reloaded");
    let resumed = await ev(`(() => ({
      hash: location.hash,
      number: document.querySelector('.g-q-number')?.innerText,
      selected: document.querySelector('.g-option.is-selected')?.getAttribute('data-index'),
      answered: document.querySelector('.js-answered-count')?.innerText,
      timer: document.querySelector('.js-timer-value')?.innerText
    }))()`);
    assert(resumed.hash === "#/gong/exam" && resumed.number.includes("46") && resumed.selected === "1" && resumed.answered === "3", "refresh recovery " + JSON.stringify(resumed));
    log("EXAM_REFRESH_RECOVERY_OK", JSON.stringify(resumed));
    // exit confirm cancel / confirm
    await cdp.click("[data-action='exit-exam']");
    await wait(350);
    assert((await txt()).includes("保存并退出本次考试"), "exit dialog");
    await clickCancel();
    assert((await hash()) === "#/gong/exam", "exit cancel stays");
    await cdp.click("[data-action='exit-exam']");
    await wait(350);
    await clickConfirm();
    await wait(800);
    assert((await hash()) === "#/gong/home", "exit → home");
    t = await txt();
    assert(t.includes("继续学习 · 行测套卷") && t.includes("2026年河南省考行测真题") && t.includes("已答 3 / 120 题") && t.includes("继续答题"), "home continue hero");
    await shot("390-16-home-continue.png");
    await ev("window.__preReload = 1; true");
    await hardReload("#/gong/home", 1000);
    assert((await ev("typeof window.__preReload")) === "undefined", "home truly reloaded");
    t = await txt();
    assert(t.includes("继续学习 · 行测套卷") && t.includes("已答 3 / 120 题"), "home continue after refresh");
    // bank card active
    await go("#/gong/bank/xingce/papers");
    assert((await ev("document.querySelectorAll('.g-paper-card.is-active').length")) === 1 && (await txt()).includes("继续上次"), "active paper card highlight");
    await shot("390-17-bank-papers-active.png");
    // continue exam, change Q1 to wrong, answer Q106 correct
    await go("#/gong/home");
    await cdp.click("[data-action='continue-exam']");
    await wait(700);
    assert((await hash()) === "#/gong/exam", "continue → exam");
    assert((await ev("document.querySelector('.g-q-number').innerText")).includes("46"), "continue at last viewed Q46");
    await cdp.click("[data-action='open-sheet']");
    await wait(450);
    await ev("document.querySelectorAll('.g-sheet-num')[0].click(); true");
    await wait(650);
    assert((await ev("document.querySelector('.g-q-number').innerText")).includes("1"), "jump to Q1");
    await cdp.click(".g-option[data-index='0']"); // A wrong
    await wait(200);
    assert((await ev("JSON.parse(localStorage.getItem('yukao_gong_progress')).activeExam.answers['2026-001']")) === 0, "Q1 changed to A");
    await cdp.click("[data-action='open-sheet']");
    await wait(450);
    await ev("document.querySelectorAll('.g-sheet-num')[105].click(); true");
    await wait(650);
    assert((await ev("document.querySelector('.g-option.is-selected')?.getAttribute('data-index')")) === "1", "Q106 answer kept");
    // submit: cancel then confirm
    await cdp.click("[data-action='open-sheet']");
    await wait(450);
    await cdp.click("[data-action='request-submit']");
    await wait(450);
    let dlg = await txt();
    assert(dlg.includes("交卷确认") && dlg.includes("已答 3 / 120 题") && dlg.includes("117"), "submit dialog counts");
    await shot("390-18-submit-dialog.png");
    await clickCancel();
    assert((await hash()) === "#/gong/exam", "submit cancel stays in exam");
    await cdp.click("[data-action='open-sheet']");
    await wait(450);
    await cdp.click("[data-action='request-submit']");
    await wait(450);
    await clickConfirm();
    await wait(1000);
    const resultHash = await hash();
    assert(resultHash.startsWith("#/gong/result/"), "result hash " + resultHash);
    prog = JSON.parse(await ls("yukao_gong_progress"));
    assert(prog.activeExam === null, "activeExam cleared");
    let hist = JSON.parse(await ls("yukao_gong_history"));
    assert(hist.records.length === 1 && hist.records[0].mode === "exam" && hist.records[0].answered === 3 && hist.records[0].correct === 2, "exam record " + JSON.stringify(hist.records[0] && {a: hist.records[0].answered, c: hist.records[0].correct, s: hist.records[0].score}));
    let res = await ev(`(() => ({
      title: document.querySelector('.g-result-title')?.innerText,
      score: document.querySelector('.g-score-big')?.innerText.replace(/\\s+/g,' ').trim(),
      stats: Array.from(document.querySelectorAll('.g-result-stats > div')).map(e => e.innerText.replace(/\\s+/g,' ').trim()),
      modules: document.querySelectorAll('.g-module-result-row').length,
      reviews: document.querySelectorAll('.g-review-item').length,
      filters: Array.from(document.querySelectorAll('.g-filter')).map(e => e.innerText.replace(/\\s+/g,'')),
      overflow: document.documentElement.scrollWidth - innerWidth
    }))()`);
    assert(res.title.includes("2026年河南省考行测真题"), "result title");
    assert(res.score.includes("2") && res.score.includes("分"), "result score " + res.score);
    assert(res.stats[0].includes("67%") && res.stats[2].includes("2") && res.stats[2].includes("/120"), "result stats " + JSON.stringify(res.stats));
    assert(res.modules === 6 && res.reviews === 120 && res.overflow === 0, "result modules/reviews");
    assert(JSON.stringify(res.filters) === JSON.stringify(["全部120", "错题1", "未答117", "待补0"]), "review filters " + JSON.stringify(res.filters));
    await shot("390-19-result.png");
    // filters
    await cdp.click(".g-filter[data-filter='wrong']");
    await wait(300);
    let wr = await ev("({n: document.querySelectorAll('.g-review-item').length, wrongOpts: document.querySelectorAll('.g-review-item .g-option.is-wrong').length, hasCorrectTag: document.body.innerText.includes('正确答案')})");
    assert(wr.n === 1 && wr.wrongOpts === 1 && wr.hasCorrectTag, "wrong filter " + JSON.stringify(wr));
    await ev("document.querySelector('.g-review-item').setAttribute('open',''); document.querySelector('.g-review-item').scrollIntoView({block:'start'}); true");
    await wait(300);
    await shot("390-20-review-wrong-open.png");
    await cdp.click(".g-filter[data-filter='unanswered']");
    await wait(300);
    assert((await ev("document.querySelectorAll('.g-review-item').length")) === 117, "unanswered filter 117");
    await cdp.click(".g-filter[data-filter='pending']");
    await wait(300);
    assert((await ev("document.querySelectorAll('.g-review-item').length")) === 0 && (await txt()).includes("这个分类下没有题目"), "pending filter empty");
    await cdp.click(".g-filter[data-filter='all']");
    await wait(400);
    // open review Q106 (index 105) to verify material/table/explanation
    let rev106 = await ev(`(() => {
      const items = document.querySelectorAll('.g-review-item');
      const it = items[105];
      it.querySelector('summary').click();
      it.scrollIntoView({block: 'start'});
      return { open: it.open, tables: it.querySelectorAll('.g-table-wrap table').length, correct: it.querySelectorAll('.g-option.is-correct').length, hasExpl: (it.querySelector('.g-analysis-body')?.innerText || '').length > 10 };
    })()`);
    assert(rev106.open && rev106.tables >= 1 && rev106.correct >= 1 && rev106.hasExpl, "review Q106 detail " + JSON.stringify(rev106));
    await wait(350);
    await shot("390-21-review-q106-open.png");
    // open review Q46 (index 45) figure image
    let rev46 = await ev(`(() => {
      const items = document.querySelectorAll('.g-review-item');
      const it = items[45];
      it.querySelector('summary').click();
      it.scrollIntoView({block: 'start'});
      return { open: it.open, imgs: it.querySelectorAll('.g-q-stem img').length, correct: it.querySelectorAll('.g-option.is-correct').length };
    })()`);
    assert(rev46.open && rev46.imgs >= 1 && rev46.correct >= 1, "review Q46 detail");
    await wait(300);
    await shot("390-22-review-q46-open.png");
    log("EXAM_AND_RESULT_OK", JSON.stringify({ score: res.score, filters: res.filters, reviews: res.reviews }));

    /* ---------------- G. 分类练习 10 题：即时反馈 / 续练 / 完成 ---------------- */
    await go("#/gong/bank/xingce/category");
    await ev("Array.from(document.querySelectorAll('.g-module-card')).find(e => e.innerText.includes('数量关系')).click(); true");
    await wait(700);
    assert((await hash()) === "#/gong/module/" + encodeURIComponent("数量关系"), "module route");
    let modDetail = await txt();
    assert(modDetail.includes("数量关系") && modDetail.includes("共 65 题") && modDetail.includes("10 题") && modDetail.includes("20 题") && modDetail.includes("全部") && modDetail.includes("本次将从 65 道题中随机抽取 10 道"), "module detail");
    await shot("390-23-module-detail.png");
    await cdp.click(".g-size-opt[data-size='20']");
    await wait(200);
    assert((await ev("document.querySelector('.js-size-note').innerText")).includes("随机抽取 20 道") && (await ev("document.querySelector('.js-begin-count').innerText")) === "20", "size 20");
    await cdp.click(".g-size-opt[data-size='0']");
    await wait(200);
    assert((await ev("document.querySelector('.js-size-note').innerText")).includes("全部 65 道题") && (await ev("document.querySelector('.js-begin-count').innerText")) === "65", "size all");
    await cdp.click(".g-size-opt[data-size='10']");
    await wait(200);
    await cdp.click("[data-action='begin-practice']");
    await wait(800);
    assert((await hash()) === "#/gong/practice", "practice route");
    let pr = await ev(`(() => ({
      counter: document.querySelector('.g-practice-counter')?.innerText.replace(/\\s+/g,''),
      options: document.querySelectorAll('.g-option[data-action="choose-practice"]').length,
      module: document.querySelector('.g-practice-copy strong')?.innerText,
      overflow: document.documentElement.scrollWidth - innerWidth
    }))()`);
    assert(pr.counter === "1/10" && pr.options === 4 && pr.module === "数量关系" && pr.overflow === 0, "practice start " + JSON.stringify(pr));
    await shot("390-24-practice.png");
    await cdp.click(".g-option[data-action='choose-practice'][data-index='0']");
    await wait(700);
    let fb = await ev(`(() => ({
      feedback: document.querySelector('.js-feedback')?.innerText.replace(/\\s+/g,' ').trim(),
      analysis: (document.querySelector('.g-analysis-card')?.innerText || '').length,
      revealed: document.querySelectorAll('.g-option--static').length,
      tags: document.querySelectorAll('.g-option-tag').length,
      nextEnabled: !document.querySelector('[data-action="next-practice"]').disabled,
      nextText: document.querySelector('[data-action="next-practice"]').innerText.trim(),
      answered: document.querySelector('.g-practice-answered')?.innerText.replace(/\\s+/g,' ').trim(),
      stored: JSON.parse(localStorage.getItem('yukao_gong_progress')).activePractice.answers[0]
    }))()`);
    assert(fb.feedback && (fb.feedback.includes("回答正确") || fb.feedback.includes("回答错误")) && fb.analysis > 20 && fb.revealed === 4 && fb.tags >= 1 && fb.nextEnabled && fb.nextText.includes("下一题") && fb.stored === 0, "practice feedback " + JSON.stringify(fb));
    await shot("390-25-practice-feedback.png");
    await cdp.click("[data-action='next-practice']");
    await wait(550);
    assert((await ev("document.querySelector('.g-practice-counter').innerText.replace(/\\s+/g,'')")) === "2/10", "practice q2");
    // answer q2 then refresh → resume on q2 with revealed
    await cdp.click(".g-option[data-action='choose-practice'][data-index='0']");
    await wait(550);
    let q2Feedback = await ev("document.querySelector('.js-feedback')?.innerText || ''");
    await ev("window.__preReload = 1; true");
    await hardReload("#/gong/practice", 1000);
    assert((await ev("typeof window.__preReload")) === "undefined", "practice truly reloaded");
    let resumedP = await ev(`(() => ({
      hash: location.hash,
      counter: document.querySelector('.g-practice-counter')?.innerText.replace(/\\s+/g,''),
      revealed: document.querySelectorAll('.g-option--static').length,
      feedback: !!document.querySelector('.js-feedback'),
      answered: document.querySelector('.g-practice-answered')?.innerText.replace(/\\s+/g,' ').trim()
    }))()`);
    assert(resumedP.hash === "#/gong/practice" && resumedP.counter === "2/10" && resumedP.revealed === 4 && resumedP.feedback && resumedP.answered === "已答 2 / 10 题", "practice resume " + JSON.stringify(resumedP));
    await shot("390-26-practice-resumed.png");
    // exit confirm, resume strip on category
    await cdp.click("[data-action='exit-practice']");
    await wait(350);
    assert((await txt()).includes("退出这组分类练习"), "exit practice dialog");
    await clickConfirm();
    await wait(800);
    assert((await hash()) === "#/gong/bank/xingce/category", "exit practice → category");
    let strip = await ev("document.querySelector('.g-resume')?.innerText.replace(/\\s+/g,' ').trim()");
    assert(strip && strip.includes("数量关系") && strip.includes("已答 2 / 10 题") && strip.includes("继续"), "resume strip " + strip);
    assert((await ev("document.querySelectorAll('.g-module-card.is-active').length")) === 1, "active module highlighted");
    await shot("390-27-category-resume.png");
    await cdp.click(".g-resume .g-btn");
    await wait(700);
    assert((await hash()) === "#/gong/practice" && (await ev("document.querySelector('.g-practice-counter').innerText.replace(/\\s+/g,'')")) === "2/10", "resume strip continues practice");
    // complete remaining questions (currently resumed on Q2, already answered)
    for (let i = 0; i < 12; i++) {
      const canChoose = await ev("!!document.querySelector('.g-option[data-action=\"choose-practice\"]')");
      if (canChoose) {
        await cdp.click(".g-option[data-action='choose-practice'][data-index='1']");
        await wait(300);
      }
      await cdp.click("[data-action='next-practice']");
      await wait(450);
      if ((await hash()).startsWith("#/gong/result/")) break;
    }
    const prResultHash = await hash();
    assert(prResultHash.startsWith("#/gong/result/"), "practice result hash " + prResultHash);
    let prRes = await ev(`(() => ({
      title: document.querySelector('.g-result-title')?.innerText,
      mode: document.querySelector('.g-score-side strong')?.innerText,
      score: document.querySelector('.g-score-big')?.innerText.replace(/\\s+/g,' ').trim(),
      modules: document.querySelectorAll('.g-module-result-row').length,
      reviews: document.querySelectorAll('.g-review-item').length,
      filters: Array.from(document.querySelectorAll('.g-filter')).map(e => e.innerText.replace(/\\s+/g,'')),
      body: document.body.innerText.includes("练习正确率")
    }))()`);
    assert(prRes.title.includes("数量关系") && prRes.mode === "练习正确率" && prRes.modules === 1 && prRes.reviews === 10 && prRes.filters[0] === "全部10" && prRes.filters[3] === "待补0" && prRes.body, "practice result " + JSON.stringify(prRes));
    await shot("390-28-practice-result.png");
    hist = JSON.parse(await ls("yukao_gong_history"));
    assert(hist.records.length === 2 && hist.records[0].mode === "category" && hist.records[0].total === 10, "two history records");
    log("PRACTICE_OK", JSON.stringify({ prRes: prRes.title, score: prRes.score, q2Feedback: q2Feedback.slice(0, 20) }));

    /* ---------------- H. 申论 9 套遍历 + 模板 + 草稿 + 超限 + 已练 ---------------- */
    const slPapers = await ev("SHENLUN_BANK.papers.map(p => ({id:p.id, year:p.year, level:p.level, mats:p.materials.length, qs:p.questions.length, title:p.title}))");
    assert(slPapers.length === 9, "9 real shenlun papers");
    let totalSlQ = 0, totalTplBlocks = 0;
    for (const p of slPapers) {
      await go("#/gong/shenlun/" + p.id, 700);
      let mats = await ev("document.querySelectorAll('.g-sl-material').length");
      let matLen = await ev("Array.from(document.querySelectorAll('.g-sl-material-body')).reduce((n,e)=>n+e.innerText.length,0)");
      assert(mats === p.mats, p.id + " material cards " + mats + " != " + p.mats);
      assert(matLen > p.mats * 300, p.id + " material text too short " + matLen);
      if (!(await ev("document.querySelector('.g-sl-answer') !== null"))) {
        await cdp.click("[data-action='sl-switch-view'][data-view='answer']");
        await wait(550);
      }
      let view = await ev(`(() => ({
        cards: document.querySelectorAll('.g-sl-qcard').length,
        navs: document.querySelectorAll('.g-sl-qnav-btn').length,
        bad: /undefined|NaN|\\[object Object\\]/.test(document.body.innerText),
        noScore: !document.querySelector('.score-big, [data-action="request-submit"]'),
        types: Array.from(document.querySelectorAll('.g-sl-qcard')).map(c => c.querySelector('.g-sl-typetag')?.innerText.trim() + '|' + c.querySelectorAll('.g-sl-qmeta .g-pill').length),
        overflow: document.documentElement.scrollWidth - innerWidth
      }))()`);
      assert(view.cards === p.qs && view.navs === p.qs, p.id + " question cards " + view.cards + " != " + p.qs);
      assert(!view.bad && view.noScore && view.overflow === 0, p.id + " view sanity " + JSON.stringify(view));
      // expand every template
      const btns = await ev("document.querySelectorAll('[data-action=\"sl-toggle-template\"]').length");
      assert(btns === p.qs, p.id + " template buttons");
      for (let i = 0; i < btns; i++) {
        await ev(`document.querySelectorAll('[data-action="sl-toggle-template"]')[${i}].click(); true`);
        await wait(90);
      }
      await wait(200);
      let tpl = await ev(`(() => {
        const panels = Array.from(document.querySelectorAll('.g-sl-tpl'));
        return {
          open: panels.filter(x => !x.hidden).length,
          blocks: panels.map(x => x.querySelectorAll('.g-tpl-block').length),
          titles: panels[0] ? Array.from(panels[0].querySelectorAll('.g-tpl-title')).map(e => e.innerText.replace(/^\\d+\\s*/, '').replace(/\\s*非官方答案$/, '').trim()) : [],
          emptySample: panels.filter(x => !(x.querySelector('.g-tpl-sample')?.innerText || '').trim()).length,
          shortPoints: panels.filter(x => x.querySelectorAll('.g-tpl-list--points li').length < 3).length,
          steps: panels.map(x => x.querySelectorAll('.g-tpl-step').length),
          links: panels.map(x => x.querySelector('.g-sl-tpl-foot a')?.getAttribute('href')),
          bad: /undefined|NaN|\\[object Object\\]/.test(document.body.innerText)
        };
      })()`);
      assert(tpl.open === p.qs, p.id + " open templates " + tpl.open);
      assert(tpl.blocks.every(b => b === 5), p.id + " template blocks " + JSON.stringify(tpl.blocks));
      assert(tpl.emptySample === 0 && tpl.shortPoints === 0 && tpl.bad === false, p.id + " empty template content");
      assert(tpl.steps.every(s => s >= 3), p.id + " steps " + JSON.stringify(tpl.steps));
      assert(tpl.links.every(l => /^#\/gong\/template\/(guina|fenxi|duice|guanche|wenzhang)$/.test(l || "")), p.id + " type links " + JSON.stringify(tpl.links));
      assert(JSON.stringify(tpl.titles) === JSON.stringify(["审题思路", "作答结构", "要点方向", "避坑提示", "参考示例"]), p.id + " template 5 titles " + JSON.stringify(tpl.titles));
      totalSlQ += view.cards; totalTplBlocks += tpl.blocks.reduce((a, b) => a + b, 0);
      log("SL_PAPER_OK", p.id, p.year + p.level, "mats=" + mats, "qs=" + view.cards, "blocks=" + tpl.blocks.join(","), "matChars=" + matLen);
      if (p.id === "sl-2025-xianji") {
        await shot("390-29-sl-all-templates.png");
      }
    }
    assert(totalSlQ === 38, "shenlun total questions 38, got " + totalSlQ);
    log("SL_ALL_OK", JSON.stringify({ papers: slPapers.length, totalSlQ, totalTplBlocks }));

    // Draft save / restore / overlimit / done / template persisted
    await go("#/gong/shenlun/sl-2026-xianji", 800);
    if (!(await ev("document.querySelector('.g-sl-answer') !== null"))) {
      await cdp.click("[data-action='sl-switch-view'][data-view='answer']");
      await wait(550);
    }
    const q1id = "sl-2026-xianji-q1";
    const typeDraft = async (text) => ev(`(() => {
      const ta = document.querySelector('.g-sl-textarea[data-sl-draft=${JSON.stringify(q1id)}]');
      ta.value = ${JSON.stringify(text)};
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`);
    await typeDraft("这是一段申论作答草稿，用来验证自动保存与恢复。");
    await wait(500);
    let slStored = JSON.parse(await ls("yukao_gong_shenlun"));
    assert(slStored.drafts[q1id] === "这是一段申论作答草稿，用来验证自动保存与恢复。" && slStored.lastPaperId === "sl-2026-xianji", "draft autosaved");
    let cnt = await ev("document.querySelector('.g-sl-counter').innerText.replace(/\\s+/g,' ').trim()");
    assert(cnt.includes("已写 23 / 300 字"), "draft counter " + cnt);
    // over limit 305 chars
    await typeDraft("字".repeat(305));
    await wait(500);
    let over = await ev(`(() => ({
      ta: document.querySelector('.g-sl-textarea').classList.contains('is-over'),
      counter: document.querySelector('.g-sl-counter').innerText.replace(/\\s+/g,' ').trim(),
      counterOver: document.querySelector('.g-sl-counter').classList.contains('is-over'),
      warnHidden: document.querySelector('.g-sl-warning').hidden,
      warn: document.querySelector('.g-sl-warning').innerText,
      storedLen: JSON.parse(localStorage.getItem('yukao_gong_shenlun')).drafts[${JSON.stringify(q1id)}].length
    }))()`);
    assert(over.ta && over.counterOver && over.warnHidden === false && over.warn.includes("已超出字数限制 5 字") && over.counter.includes("超出 5 字") && over.storedLen === 305, "over limit " + JSON.stringify(over));
    await ev("window.scrollTo(0, 0); true");
    await shot("390-30-sl-overlimit.png");
    const draftText = "这是一段申论作答草稿，用来验证自动保存与恢复。";
    await typeDraft(draftText);
    await wait(400);
    assert((await ev("document.querySelector('.g-sl-warning').hidden")) === true, "warning hides when back within limit");
    // toggle done q2 + template q1 already saved revealed from loop? lastPaper state persisted during loop; open q1 template state check
    await ev("document.querySelectorAll('[data-action=\"sl-toggle-done\"]')[1].click(); true");
    await wait(350);
    let doneState = await ev(`(() => ({
      done: JSON.parse(localStorage.getItem('yukao_gong_shenlun')).done['sl-2026-xianji-q2'],
      count: document.querySelector('.js-sl-done-count').innerText,
      navDone: document.querySelectorAll('.g-sl-qnav-btn.is-done').length,
      tplOpenQ1: !document.querySelectorAll('.g-sl-tpl')[0].hidden,
      storedRevealed: !!JSON.parse(localStorage.getItem('yukao_gong_shenlun')).revealed['sl-2026-xianji-q1']
    }))()`);
    assert(doneState.done === true && doneState.count === "1" && doneState.navDone === 1 && doneState.tplOpenQ1 === true && doneState.storedRevealed === true, "done & template persisted " + JSON.stringify(doneState));
    // reload restore (true reload)
    await ev("window.__preReload = 1; true");
    await hardReload("#/gong/shenlun/sl-2026-xianji", 1100);
    assert((await ev("typeof window.__preReload")) === "undefined", "shenlun page truly reloaded");
    let restored = await ev(`(() => ({
      answerView: !!document.querySelector('.g-sl-answer'),
      draft: document.querySelector('.g-sl-textarea[data-sl-draft="${q1id}"]')?.value,
      doneCount: document.querySelector('.js-sl-done-count')?.innerText,
      tplQ1Open: !document.querySelectorAll('.g-sl-tpl')[0].hidden,
      navDone: document.querySelectorAll('.g-sl-qnav-btn.is-done').length,
      doneFlag: !document.querySelectorAll('.g-sl-doneflag')[1].hidden
    }))()`);
    assert(restored.answerView && restored.draft === draftText && restored.doneCount === "1" && restored.tplQ1Open && restored.navDone === 1 && restored.doneFlag, "shenlun restore after reload " + JSON.stringify(restored));
    await shot("390-31-sl-restored.png");
    // material jump from question chip
    await cdp.click(".g-sl-qcard .g-sl-mchip");
    await wait(750);
    let jump = await ev(`(() => ({
      materials: !!document.querySelector('.g-sl-materials'),
      banner: document.querySelector('.g-sl-return')?.innerText.replace(/\\s+/g,' ').trim(),
      flashed: !!document.querySelector('.g-sl-material.is-flash'),
      open: document.querySelector('.g-sl-material[data-material-id="m1"]')?.hasAttribute('open')
    }))()`);
    assert(jump.materials && jump.banner && jump.banner.includes("正在查看第 1 题对应的材料") && jump.open, "material jump " + JSON.stringify(jump));
    await wait(300);
    await shot("390-32-sl-material-jump.png");
    await cdp.click(".g-sl-return .g-btn");
    await wait(700);
    assert((await hash()) === "#/gong/shenlun/sl-2026-xianji" && (await ev("!!document.querySelector('.g-sl-answer')")) === true, "return to answer from material");
    // type tag → template detail
    await cdp.click(".g-sl-qcard .g-sl-typetag");
    await wait(700);
    assert((await hash()) === "#/gong/template/fenxi", "type tag → template detail");
    t = await txt();
    assert(t.includes("综合分析") && t.includes("审题要点") && t.includes("答题框架"), "template detail from shenlun");
    // home shenlun hero
    await go("#/gong/home");
    t = await txt();
    assert(t.includes("继续学习 · 申论") && t.includes("2026 县级卷") && t.includes("已练 1 / 4 题") && t.includes("草稿 1 题"), "home shenlun continue hero");
    await shot("390-33-home-shenlun-continue.png");
    log("SHENLUN_DRAFT_AND_RESTORE_OK");

    /* ---------------- I. 模板 Tab ---------------- */
    await cdp.click(".g-tabbar-item[data-tab='templates']");
    await wait(700);
    assert((await hash()) === "#/gong/templates", "templates route");
    let types = await ev("Array.from(document.querySelectorAll('.g-type-card')).map(e => e.querySelector('.g-type-name strong').innerText)");
    assert(JSON.stringify(types) === JSON.stringify(["归纳概括", "综合分析", "提出对策", "贯彻执行", "文章论述"]), "5 types " + JSON.stringify(types));
    await shot("390-34-templates.png");
    await ev("document.querySelectorAll('.g-type-card')[0].click(); true");
    await wait(700);
    assert((await hash()) === "#/gong/template/guina", "template detail hash");
    let tplDetail = await ev(`(() => ({
      h1: document.querySelector('.g-type-hero h1')?.innerText,
      tips: document.querySelectorAll('.g-tips-list li').length,
      blocks: document.querySelectorAll('.g-tpl-block').length,
      titles: Array.from(document.querySelectorAll('.g-tpl-title')).map(e => e.innerText.replace(/^\\d+\\s*/, '').replace(/\\s*非官方答案$/, '').trim()),
      sampleLen: (document.querySelector('.g-tpl-sample')?.innerText || '').trim().length,
      actions: Array.from(document.querySelectorAll('.g-detail-actions a')).map(a => a.getAttribute('href')),
      overflow: document.documentElement.scrollWidth - innerWidth
    }))()`);
    assert(tplDetail.h1 === "归纳概括" && tplDetail.tips >= 3 && tplDetail.blocks === 5 && tplDetail.sampleLen > 30 && tplDetail.overflow === 0, "template detail " + JSON.stringify(tplDetail));
    assert(JSON.stringify(tplDetail.titles) === JSON.stringify(["审题思路", "作答结构", "要点方向", "避坑提示", "参考示例"]), "type template 5 blocks " + JSON.stringify(tplDetail.titles));
    assert(tplDetail.actions[0] === "#/gong/bank/shenlun" && tplDetail.actions[1] === "#/gong/templates", "template detail actions");
    await shot("390-35-template-detail.png");
    await cdp.click(".g-detail-actions a[href='#/gong/bank/shenlun']");
    await wait(700);
    assert((await hash()) === "#/gong/bank/shenlun", "template → shenlun list");

    /* ---------------- J. 我的 / 清空历史（草稿仍在） / 方向切换 / 清空考公数据 ---------------- */
    await cdp.click(".g-tabbar-item[data-tab='me']");
    await wait(700);
    assert((await hash()) === "#/gong/me", "me route");
    let me = await ev(`(() => ({
      stats: Array.from(document.querySelectorAll('.g-me-stat')).map(e => e.innerText.replace(/\\s+/g,' ').trim()),
      rows: Array.from(document.querySelectorAll('.g-recent-row')).map(e => e.innerText.replace(/\\s+/g,' ').trim()),
      overflow: document.documentElement.scrollWidth - innerWidth
    }))()`);
    assert(me.stats.length === 4 && me.stats[2].includes("行测最佳") && me.stats[3].includes("申论已练") && me.stats[3].includes("1") && me.overflow === 0, "me stats " + JSON.stringify(me.stats));
    assert(me.rows.length === 3 && me.rows.some(r => r.includes("申论练习") && r.includes("2026 县级卷")) && me.rows.some(r => r.includes("分类练习")), "me records rows " + JSON.stringify(me.rows));
    await shot("390-36-me.png");
    // seed a fake kao key to verify clear gong doesn't touch it
    await ev("localStorage.setItem('yukao_kao_vocab_v1', JSON.stringify({keep: true})); true");
    // clear history → shenlun drafts remain
    await cdp.click("[data-action='clear-history']");
    await wait(400);
    let chDlg = await txt();
    assert(chDlg.includes("清空行测成绩记录") && chDlg.includes("申论草稿与已练记录不受影响"), "clear history dialog");
    await clickConfirm();
    await wait(800);
    hist = JSON.parse(await ls("yukao_gong_history"));
    slStored = JSON.parse(await ls("yukao_gong_shenlun"));
    assert(hist.records.length === 0, "history cleared");
    assert(slStored.drafts[q1id] === draftText && slStored.done["sl-2026-xianji-q2"] === true, "shenlun drafts/done kept after clear history");
    t = await txt();
    assert(t.includes("申论练习") && (await ev("!!document.querySelector('[data-action=\"clear-history\"]')")) === false, "me keeps shenlun record, hides clear-history when no xingce records");
    await shot("390-37-me-after-clear-history.png");
    // switch to kao via Me settings button, state preserved, switch back
    await cdp.click(".g-setting-row [data-yk-switch]");
    await wait(450);
    assert((await ev("document.querySelectorAll('.yk-drawer').length")) === 1, "drawer from me settings");
    await shot("390-38-drawer-from-me.png");
    await cdp.click("[data-yk-choose='kao']");
    await wait(900);
    assert((await hash()) === "#/kao/home" && (await ev("document.documentElement.getAttribute('data-direction')")) === "kao", "switch to kao from me");
    assert((await txt()).includes("今日单词"), "kao module after switch");
    assert(JSON.parse(await ls("yukao_v2_settings")).direction === "kao", "settings direction kao");
    // return via drawer
    await ev("document.querySelector('[data-yk-switch]').click(); true");
    await wait(400);
    assert((await ev("document.querySelector('.yk-dir-card.is-current').getAttribute('data-yk-choose')")) === "kao", "current kao in drawer");
    await cdp.click("[data-yk-choose='gong']");
    await wait(900);
    assert((await hash()) === "#/gong/home" && (await ev("document.documentElement.getAttribute('data-direction')")) === "gong", "back to gong");
    t = await txt();
    assert(t.includes("继续学习 · 申论") && t.includes("草稿 1 题"), "gong state preserved after direction roundtrip");
    slStored = JSON.parse(await ls("yukao_gong_shenlun"));
    assert(slStored.drafts[q1id] === draftText && slStored.done["sl-2026-xianji-q2"] === true, "drafts remain after switch roundtrip");
    // clear gong data
    await go("#/gong/me");
    await cdp.click("[data-action='clear-gong-data']");
    await wait(400);
    let cg = await txt();
    assert(cg.includes("清空考公方向全部数据") && cg.includes("考研方向的数据与当前学习方向设置不受影响"), "clear gong dialog");
    await shot("390-39-clear-gong-dialog.png");
    await clickConfirm();
    await wait(800);
    prog = JSON.parse(await ls("yukao_gong_progress"));
    slStored = JSON.parse(await ls("yukao_gong_shenlun"));
    hist = JSON.parse(await ls("yukao_gong_history"));
    assert(prog.activeExam === null && prog.activePractice === null && prog.stats.totalAnswered === 0, "clear gong progress");
    assert(Object.keys(slStored.drafts).length === 0 && Object.keys(slStored.done).length === 0 && slStored.lastPaperId === null, "clear gong shenlun");
    assert(hist.records.length === 0, "clear gong history");
    assert(await ls("yukao_kao_vocab_v1") === JSON.stringify({ keep: true }), "kao key untouched by clear gong");
    assert(JSON.parse(await ls("yukao_v2_settings")).direction === "gong", "settings kept");
    t = await txt();
    assert(t.includes("还没有练习记录"), "me empty after clear");
    await go("#/gong/home");
    t = await txt();
    assert(t.includes("从第一套行测真题开始") && t.includes("开始第一套") && t.includes("0\n/ 38 题") || (t.includes("开始第一套") && t.includes("申论已练")), "home reset after clear");
    await shot("390-40-home-after-clear.png");
    log("ME_CLEAR_SWITCH_OK");

    /* ---------------- K. 历史记录上限 100 ---------------- */
    const many = [];
    for (let i = 0; i < 105; i++) {
      many.push({ id: "r_seed_" + i, mode: "category", title: "言语理解与表达 · 分类练习", submittedAt: new Date(Date.now() - i * 60000).toISOString(), durationSec: 60 + i, total: 2, answered: 2, scorable: 2, graded: 2, correct: 1, score: 50, modules: [{ name: "言语理解与表达", total: 2, answered: 2, scorable: 2, graded: 2, correct: 1 }], items: [["2026", "2026-001", 0], ["2026", "2026-002", 0]] });
    }
    await ev(`localStorage.setItem('yukao_gong_history', JSON.stringify({version:1, records: ${JSON.stringify(many)}})); true`);
    await ev("window.__preReload = 1; true");
    await hardReload("#/gong/me", 1000);
    assert((await ev("typeof window.__preReload")) === "undefined", "me truly reloaded");
    let lim = await ev(`(() => ({
      total: document.querySelector('.g-count')?.innerText,
      rows: document.querySelectorAll('.g-recent-row').length,
      more: document.querySelector('[data-action="load-more-history"]')?.innerText || '',
      stored: JSON.parse(localStorage.getItem('yukao_gong_history')).records.length
    }))()`);
    assert(lim.stored === 100 && lim.total === "100" && lim.rows === 20 && lim.more.includes("还有 80 条"), "history limit 100 " + JSON.stringify(lim));
    log("HISTORY_LIMIT_OK", JSON.stringify(lim));

    /* ---------------- 收尾：控制台与外部请求 ---------------- */
    assert(exceptions.length === 0, "exceptions: " + JSON.stringify(exceptions.slice(0, 5)));
    assert(errors.length === 0, "console errors: " + JSON.stringify(errors.slice(0, 5)));
    assert(external.length === 0, "external requests: " + JSON.stringify(external.slice(0, 5)));
    assert(requests.every(u => !/^https?:/.test(u)), "no http requests in file mode");
    log("REQUESTS", JSON.stringify({ total: requests.length, external }));
    log("CONSOLE_ERRORS", JSON.stringify(errors));
    log("EXCEPTIONS", JSON.stringify(exceptions));
    log("MAIN_QA_PASS");
    fs.writeFileSync("qa/main.log", logs.join("\n") + "\n");
    cdp.ws.close();
  } catch (e) {
    log("MAIN_QA_FAIL", e && e.stack || String(e));
    try { await cdp.screenshot(SHOTS + "failure.png"); } catch (x) {}
    fs.writeFileSync("qa/main.log", logs.join("\n") + "\n");
    console.error(e);
    cdp.ws.close();
    process.exit(1);
  }
})();
