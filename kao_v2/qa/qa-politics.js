/* kao_v2 QA · 首页初始 / 政治专项刷题 / 错题重做 / 历年真题（限时·不限时·答题卡·超时自动交卷·报告） */
const { createCtx } = require("./qa-helpers");

const L = "ABCD";

(async () => {
  const c = await createCtx("qa-politics.log");
  const { ev, wait, go, reload, clearAll, getStore, text, count, exists, attr, click, clickByText, toast, confirmOk, page, overflow, assert, eq, log } = c;
  const K = "yukao_kao_politics_v1";
  await clearAll();

  log("== A. 首页初始 / 顶栏品牌 / 切换方向按钮 ==");
  eq(await ev("document.documentElement.getAttribute('data-direction')"), "kao", "html data-direction=kao");
  eq(await attr(".k-app", "data-route"), "home", "home route");
  eq(await count(".k-tab"), 4, "4 tabs");
  eq(await ev("Array.from(document.querySelectorAll('.k-tab-label')).map(e=>e.textContent).join('|')"), "首页|政治|英语|我的", "tab labels");
  eq(await attr(".k-hero", "data-hero"), "words", "hero=words initially");
  let heroTxt = await text(".k-hero");
  assert(heroTxt.includes("今日单词") && heroTxt.includes("已学 0 / 目标 30") && heroTxt.includes("开始背单词"), "hero words content: " + heroTxt.replace(/\n/g, " | "));
  await click("[data-yk-switch]");
  await wait(120);
  eq(await toast(), "切换方向：请在完整版中操作", "standalone switch toast");
  assert((await text(".k-brand")).includes("豫考") && (await text(".k-brand")).includes("考研"), "brand 豫考 + 考研");
  eq(await overflow(), 0, "home no horizontal overflow");

  log("");
  log("== B. 专项刷题：设置 / 单选即判 / 多选确定 / 解析 / 续做 / 小结 ==");
  await go("#/kao/politics/practice");
  eq(await count('[data-k-action="sel-module"]'), 7, "module chips = 全部 + 6");
  eq(await count('[data-k-action="sel-kind"]'), 3, "kind chips = 混合/单选/多选");
  eq(await count('[data-k-action="sel-size"]'), 3, "size chips = 10/20/全部");
  await click('[data-k-action="sel-module"][data-value="mayuan"]'); await wait(240);
  await click('[data-k-action="sel-kind"][data-value="mixed"]'); await wait(240);
  await click('[data-k-action="sel-size"][data-value="10"]'); await wait(240);
  let metaTxt = await text(".k-setup-meta");
  assert(metaTxt.includes("12") && metaTxt.includes("随机抽取 10"), "pool 12 → draw 10: " + metaTxt);
  let selPersisted = (await getStore(K)).practiceSel;
  eq(JSON.stringify(selPersisted), JSON.stringify({ moduleId: "mayuan", kind: "mixed", size: 10 }), "practiceSel saved");
  await click('[data-k-action="practice-start"]'); await wait(360);
  eq(await page(), "quiz", "entered quiz");
  let sess0 = (await getStore(K)).practice;
  eq(sess0.qids.length, 10, "session 10 qids");
  assert(sess0.title.includes("马原") && sess0.title.includes("专项刷题"), "session title: " + sess0.title);
  assert((await text(".k-quiz-progress")).includes("第 1 / 10 题"), "progress 第 1 / 10");
  assert((await text(".k-tags")).includes("马原"), "question module tag 马原");

  async function curQ() {
    return ev(`(() => { const el = document.querySelector('[data-quiz-qid]'); if (!el) return null; const id = el.getAttribute('data-quiz-qid'); const q = window.KAO_POLITICS.questions.find(x => x.id === id); return { id, kind: q.kind, answer: q.answer, source: q.source || '原创', moduleId: q.moduleId }; })()`);
  }
  async function clickOpt(i) { await click(`[data-k-action="pick-opt"][data-opt="${i}"]`); await wait(260); }
  async function clickConfirm() { await click('[data-k-action="quiz-confirm"]'); await wait(260); }
  async function clickNext() { await click('[data-k-action="quiz-next"]'); await wait(320); }
  function letters(ans) {
    if (Array.isArray(ans)) return ans.map((i) => L[i]).join("");
    return L[ans];
  }

  // ---- Q1: answer wrong ----
  let q1 = await curQ();
  let q1Choice = null;
  if (q1.kind === "single") { q1Choice = (q1.answer + 1) % 4; await clickOpt(q1Choice); }
  else { q1Choice = [0, 1, 2, 3].find((i) => q1.answer.indexOf(i) < 0); await clickOpt(q1Choice); await clickConfirm(); }
  eq(await attr(".k-feedback", "data-feedback"), "bad", "Q1 judged wrong");
  eq(await count(".k-opt.is-correct"), q1.kind === "single" ? 1 : q1.answer.length, "correct options highlighted green");
  eq(await count(".k-opt.is-wrong"), 1, "chosen wrong option highlighted red");
  let q1NoAns = await ev("!!document.querySelector('.k-feedback .k-explain') && document.querySelector('.k-feedback .k-explain').innerText.length > 20");
  assert(q1NoAns, "explanation shown after judging");
  assert((await text(".k-feedback")).includes("正确答案：" + letters(q1.answer)), "feedback shows 正确答案");
  assert((await ev("document.querySelector('[data-k-action=\"quiz-next\"]').innerText")).includes("下一题"), "next button label");
  let st1 = await getStore(K);
  assert(st1.wrong[q1.id] && st1.wrong[q1.id].count === 1 && st1.wrong[q1.id].rightCount === 0 && st1.wrong[q1.id].corrected === false, "wrong book: count=1 rightCount=0 corrected=false");
  eq(st1.wrong[q1.id].lastWrongChoice, L[q1Choice], "lastWrongChoice recorded");
  eq(st1.stats.totalAnswered, 1, "stats totalAnswered 1");
  eq(st1.stats.totalCorrect, 0, "stats totalCorrect 0");
  eq(st1.practice.answers[q1.id].correct, false, "session answer q1 false");
  eq(st1.practice.index, 0, "index still 0 before next");
  await clickNext();
  assert((await text(".k-quiz-progress")).includes("第 2 / 10 题"), "moved to 第 2 / 10");

  // ---- Q2: exit confirm / cancel / save & resume ----
  log("-- 中途退出 / 保存续做 --");
  await click('[data-k-action="quiz-exit"]'); await wait(160);
  assert((await text(".k-center")).includes("退出练习"), "exit confirm dialog");
  await click('[data-k-close="1"]'); await wait(160);
  eq(await page(), "quiz", "cancel exit stays in quiz");
  await click('[data-k-action="quiz-exit"]'); await wait(160);
  await confirmOk(); await wait(300);
  eq(await page(), "practice", "confirmed exit back to practice setup");
  let rTxt = await text(".k-resume");
  assert(rTxt.includes("已答 1 / 10 题") && rTxt.includes("还剩 9 题"), "resume card 1/10: " + rTxt.replace(/\n/g, " | "));
  await reload(260);
  assert((await text(".k-resume")).includes("已答 1 / 10 题"), "resume card persists after reload");
  await clickByText("a", "继续答题"); await wait(340);
  assert((await text(".k-quiz-progress")).includes("第 2 / 10 题"), "resumed at 第 2 / 10");
  eq(await count(".k-feedback"), 0, "Q2 unanswered on resume");

  // ---- Q2: answer correct (multi tests confirm + pending toggle) ----
  let q2 = await curQ();
  if (q2.kind === "single") {
    await clickOpt(q2.answer);
  } else {
    assert(await ev("document.querySelector('[data-k-action=\"quiz-confirm\"]').disabled"), "multi confirm disabled before selection");
    await clickOpt(q2.answer[0]);
    assert(!(await ev("document.querySelector('[data-k-action=\"quiz-confirm\"]').disabled")), "multi confirm enabled after selecting one");
    await clickOpt(q2.answer[0]);
    assert(await ev("document.querySelector('[data-k-action=\"quiz-confirm\"]').disabled"), "multi confirm disabled after deselecting");
    for (const a of q2.answer.slice(0, -1)) await clickOpt(a);
    assert((await text(".k-foot-hint")).includes("已选 " + (q2.answer.length - 1) + " 项"), "foot hint selected count");
    await clickOpt(q2.answer[q2.answer.length - 1]);
    eq(await count(".k-opt.is-selected"), q2.answer.length, "multi selected count matches");
    await clickConfirm();
  }
  eq(await attr(".k-feedback", "data-feedback"), "ok", "Q2 correct");
  if (q2.kind === "multiple") {
    eq(await count(".k-opt.is-correct"), q2.answer.length, "multi all-correct highlighted");
    assert((await text(".k-feedback")).includes("回答正确"), "multi feedback 回答正确");
  }
  // Verify multi didn't get added to wrong book
  assert(!(await getStore(K)).wrong[q2.id], "correct Q2 not in wrong book");
  await clickNext();

  // ---- Q3..Q10 all correct ----
  for (let i = 3; i <= 10; i++) {
    assert((await text(".k-quiz-progress")).includes("第 " + i + " / 10 题"), "at 第 " + i + " / 10");
    let q = await curQ();
    if (q.kind === "single") await clickOpt(q.answer);
    else { for (const a of q.answer) await clickOpt(a); await clickConfirm(); }
    eq(await attr(".k-feedback", "data-feedback"), "ok", "Q" + i + " correct");
    if (i < 10) await clickNext();
  }
  assert((await ev("document.querySelector('[data-k-action=\"quiz-next\"]').innerText")).includes("查看结果"), "last question button 查看结果");
  await clickNext(); await wait(380);

  log("-- 小结 --");
  eq(await page(), "practice-result", "result page");
  assert((await text(".k-result-num")).replace(/\s+/g, "").includes("9/10"), "result 9/10: " + await text(".k-result-num"));
  assert((await text(".k-result-rate")).includes("90%"), "result rate 90%");
  let sTxt = await text('[data-stat="single"]');
  let mTxt = await text('[data-stat="multiple"]');
  assert(sTxt.includes("正确率") && mTxt.includes("正确率"), "single & multiple rates shown");
  let resultBtns = await text(".k-stack");
  assert(resultBtns.includes("重做错题（1 题）") && resultBtns.includes("再来一组") && resultBtns.includes("返回刷题首页"), "result buttons: " + resultBtns.replace(/\n/g, " | "));
  let st2 = await getStore(K);
  eq(st2.practice, null, "practice session cleared after finish");
  eq(st2.stats.totalAnswered, 10, "stats totalAnswered 10");
  eq(st2.stats.totalCorrect, 9, "stats totalCorrect 9");
  eq(st2.stats.byModule.mayuan.answered, 10, "module stats mayuan answered 10");
  eq(st2.stats.byModule.mayuan.correct, 9, "module stats mayuan correct 9");
  eq(st2.history[0].type, "practice", "history[0] type practice");
  eq(st2.history[0].total, 10, "history[0] total 10");
  eq(st2.history[0].correct, 9, "history[0] correct 9");
  eq(st2.lastPracticeResult.wrongQids.length, 1, "wrongQids length 1");
  eq(st2.lastPracticeResult.wrongQids[0], q1.id, "wrongQids is q1");
  eq(st2.lastPracticeResult.single.total + st2.lastPracticeResult.multiple.total, 10, "single+multiple total 10");
  eq(st2.practiceSel.kind, "mixed", "practiceSel.kind mixed");

  // ---- 再来一组 / 放弃 ----
  log("-- 再来一组 / 放弃本次 --");
  await click('[data-k-action="result-again"]'); await wait(380);
  eq(await page(), "quiz", "再来一组 enters quiz");
  let sessAgain = (await getStore(K)).practice;
  assert(sessAgain && sessAgain.qids.length === 10 && Object.keys(sessAgain.answers).length === 0, "再来一组 new empty session with 10 qids");
  assert(sessAgain.moduleId === "mayuan" && sessAgain.kind === "mixed" && sessAgain.size === 10, "再来一组 keeps selection");
  await click('[data-k-action="quiz-exit"]'); await wait(160); await confirmOk(); await wait(280);
  await click('[data-k-action="practice-abandon"]'); await wait(160);
  assert((await text(".k-center")).includes("放弃本次练习"), "abandon confirm dialog");
  await confirmOk(); await wait(280);
  assert(!(await exists(".k-resume")), "resume banner gone after abandon");
  eq((await getStore(K)).practice, null, "practice null after abandon");

  // ---- Second session: 马原 单选 7 题 → result-redo ----
  log("-- 第二组：马原 单选（7 题），用于测试「重做错题」入口 --");
  await click('[data-k-action="sel-module"][data-value="mayuan"]'); await wait(240);
  await click('[data-k-action="sel-kind"][data-value="single"]'); await wait(240);
  assert((await text(".k-setup-meta")).includes("7"), "mayuan single pool = 7: " + await text(".k-setup-meta"));
  await click('[data-k-action="practice-start"]'); await wait(360);
  let s2 = (await getStore(K)).practice;
  eq(s2.qids.length, 7, "session2 7 qids");
  eq(s2.kind, "single", "session2 kind single");
  eq(await count(".k-opts.is-multi"), 0, "no multi options in single session");
  let sq1 = null;
  for (let i = 1; i <= 7; i++) {
    let q = await curQ();
    eq(q.kind, "single", "session2 Q" + i + " single");
    if (sq1 === null && q.id !== q1.id) {
      sq1 = q;
      await clickOpt((q.answer + 1) % 4);
      eq(await attr(".k-feedback", "data-feedback"), "bad", "session2 wrong target " + q.id);
    } else {
      await clickOpt(q.answer);
      eq(await attr(".k-feedback", "data-feedback"), "ok", "session2 Q" + i + " correct");
    }
    await clickNext();
  }
  assert(sq1 && sq1.id !== q1.id, "session2 wrong target is a new question distinct from q1");
  eq(await page(), "practice-result", "result page 2");
  assert((await text(".k-result-num")).replace(/\s+/g, "").includes("6/7"), "result 6/7");
  assert((await text(".k-stack")).includes("重做错题（1 题）"), "重做错题（1 题） button");
  let st3 = await getStore(K);
  assert(st3.wrong[sq1.id] && st3.wrong[sq1.id].count === 1 && st3.wrong[sq1.id].rightCount === 0, "sq1 collected count=1");
  eq(st3.stats.totalAnswered, 17, "stats totalAnswered 17");
  eq(st3.stats.totalCorrect, 15, "stats totalCorrect 15");

  log("");
  log("== C. 错题重做：1 次留 / 答错保留已对 / 2 次订正 / 已订正与移回 ==");
  await click('[data-k-action="result-redo"]'); await wait(380);
  eq(await page(), "quiz", "重做错题 enters redo quiz");
  let redoS = (await getStore(K)).redo;
  assert(redoS && redoS.mode === "redo" && redoS.qids.length === 1 && redoS.qids[0] === sq1.id, "redo session 1 qid = sq1");
  let rq = await curQ();
  eq(rq.id, sq1.id, "redo current question is sq1");
  await clickOpt(rq.answer); // correct #1
  eq(await attr(".k-feedback", "data-feedback"), "ok", "redo 1st correct");
  assert((await text(".k-redo-note")).includes("累计答对 1 / 2 次"), "redo note 累计答对 1 / 2 次: " + await text(".k-redo-note"));
  let st4 = await getStore(K);
  eq(st4.wrong[sq1.id].rightCount, 1, "rightCount=1 after 1st correct");
  eq(st4.wrong[sq1.id].corrected, false, "not corrected after 1st correct");
  assert((await ev("document.querySelector('[data-k-action=\"quiz-next\"]').innerText")).includes("查看小结"), "redo last button 查看小结");
  await clickNext(); await wait(380);
  eq(await page(), "redo-result", "redo result page");
  assert((await text('[data-stat="corrected"]')).replace(/\s+/g, "").includes("0题"), "newly corrected 0");
  assert((await text('[data-stat="pending"]')).replace(/\s+/g, "").includes("1题"), "still pending 1");
  assert((await text(".k-result-note")).includes("还有 2 道错题待订正") || (await text(".k-result-note")).includes("再答对 1 次"), "redo result note");
  await clickByText("a", "返回错题本"); await wait(380);
  eq(await page(), "wrong", "back to wrong page");
  let segTxt = await text(".k-subseg");
  const segNorm = segTxt.replace(/\s+/g, "");
  assert(segNorm.includes("待订正2") && segNorm.includes("已订正0"), "wrong counts 2 / 0: " + segTxt.replace(/\n/g, " "));
  eq(await count(".k-wrong-item"), 2, "2 pending wrong rows");
  // ordering: count desc → lastWrongAt desc (both count 1; sq1 answered later → first)
  let rowOrder = await ev("Array.from(document.querySelectorAll('.k-wrong-item')).map(e => e.getAttribute('data-qid'))");
  eq(rowOrder[0], sq1.id, "default sort: recent wrong first (sq1)");
  eq(rowOrder[1], q1.id, "default sort: older second (q1)");
  let rowTxt = await text(`.k-wrong-item[data-qid="${sq1.id}"]`);
  assert(rowTxt.includes("×1") && rowTxt.includes("已对 1 / 2 次") && rowTxt.includes("重做"), "pending row shows ×1 / 已对 1/2 / 重做");
  assert(rowTxt.includes("上次错选 " + L[(sq1.answer + 1) % 4]) && rowTxt.includes("正确答案 " + L[sq1.answer]), "row shows 上次错选/正确答案: " + rowTxt.replace(/\n/g, " | ").slice(0, 180));

  // ---- filters ----
  log("-- 错题筛选（模块 / 来源 / 题型） --");
  await click('[data-k-action="wfilter-module"][data-value="shigang"]'); await wait(280);
  eq(await count(".k-wrong-item"), 0, "filter 史纲 → 0 rows");
  assert((await text(".k-empty")).includes("当前筛选下没有错题"), "filter empty state");
  await click('[data-k-action="wfilter-clear"]'); await wait(280);
  eq(await count(".k-wrong-item"), 2, "clear filters → 2 rows");
  const qsInfo = await ev(`(() => { const out = {}; for (const id of ${JSON.stringify([q1.id, sq1.id])}) { const q = window.KAO_POLITICS.questions.find(x => x.id === id); out[id] = { kind: q.kind, source: q.source || (q.sourceNote && q.sourceNote.indexOf('真题') >= 0 ? '真题' : '原创'), moduleId: q.moduleId }; } return out; })()`);
  const expCount = (pred) => [q1.id, sq1.id].filter((id) => pred(qsInfo[id])).length;
  await click('[data-k-action="wfilter-source"][data-value="真题"]'); await wait(280);
  eq(await count(".k-wrong-item"), expCount((x) => x.source === "真题"), "filter source 真题 count");
  await click('[data-k-action="wfilter-source"][data-value="原创"]'); await wait(280);
  eq(await count(".k-wrong-item"), expCount((x) => x.source === "原创"), "filter source 原创 count");
  await click('[data-k-action="wfilter-kind"][data-value="multiple"]'); await wait(280);
  eq(await count(".k-wrong-item"), expCount((x) => x.source === "原创" && x.kind === "multiple"), "filter 原创 + 多选 count");
  await click('[data-k-action="wfilter-clear"]'); await wait(280);
  eq(await count(".k-wrong-item"), 2, "filters cleared → 2 rows");

  // ---- per-row redo on sq1: wrong again → count+1, rightCount preserved ----
  log("-- 单题重做（答错：错误次数 +1，已对次数保留） --");
  await click(`.k-wrong-item[data-qid="${sq1.id}"] [data-k-action="redo-one"]`); await wait(380);
  eq(await page(), "quiz", "row 重做 enters redo quiz");
  let rq2 = await curQ();
  eq(rq2.id, sq1.id, "redo-one targets sq1");
  await clickOpt((rq2.answer + 1) % 4);
  eq(await attr(".k-feedback", "data-feedback"), "bad", "redo wrong judged");
  let noteBad = await text(".k-redo-note");
  assert(noteBad.includes("错误次数 +1（共 2 次）") && noteBad.includes("已对次数保留（1 / 2 次）"), "wrong-again note: " + noteBad);
  let st6 = await getStore(K);
  eq(st6.wrong[sq1.id].count, 2, "sq1 count 2");
  eq(st6.wrong[sq1.id].rightCount, 1, "sq1 rightCount preserved 1");
  eq(st6.wrong[sq1.id].corrected, false, "sq1 remains pending");
  await clickNext(); await wait(380);
  assert((await text(".k-result-num")).replace(/\s+/g, "").includes("0/1"), "redo result 0/1");
  await clickByText("a", "返回错题本"); await wait(380);
  let rowOrder2 = await ev("Array.from(document.querySelectorAll('.k-wrong-item')).map(e => e.getAttribute('data-qid'))");
  eq(rowOrder2[0], sq1.id, "count desc sort: sq1(×2) first");
  assert((await text(`.k-wrong-item[data-qid="${sq1.id}"]`)).includes("×2"), "row shows ×2");
  assert((await text(`.k-wrong-item[data-qid="${sq1.id}"]`)).includes("已对 1 / 2 次"), "row still 已对 1/2");

  // ---- redo sheet with filter scope, redo both correctly → corrected ----
  log("-- 重做错题弹层（当前筛选 / 全部 / 10·20·全部），答对累计 2 次 → 订正 --");
  let narrow = null;
  if (qsInfo[q1.id].kind !== qsInfo[sq1.id].kind) narrow = { action: "wfilter-kind", value: q1.kind === "multiple" ? "single" : "multiple", clear: '[data-k-action="wfilter-kind"][data-value="all"]' };
  else if (qsInfo[q1.id].source !== qsInfo[sq1.id].source) narrow = { action: "wfilter-source", value: qsInfo[q1.id].source, clear: '[data-k-action="wfilter-source"][data-value="all"]' };
  if (narrow) {
    await click(`[data-k-action="${narrow.action}"][data-value="${narrow.value}"]`); await wait(280);
    eq(await count(".k-wrong-item"), 1, "narrow filter yields 1 row");
  }
  await click('[data-k-action="wrong-start"]'); await wait(260);
  assert(await exists(".k-sheet"), "redo options sheet open");
  let sheetTxt = await text(".k-sheet");
  assert(sheetTxt.includes("重做错题") && sheetTxt.includes("10 题") && sheetTxt.includes("20 题"), "sheet has 10 / 20 / 全部 count options");
  if (narrow) {
    assert(sheetTxt.includes("全部待订正（2 题）") && sheetTxt.includes("仅当前筛选（1 题）"), "scope options shown when filter narrows");
    assert(sheetTxt.includes("全部（1 题）") && (await text(".k-sheet-tip")).includes("随机抽取 1"), "default scope = filtered → take 1");
    await click('[data-k-action="redo-scope"][data-value="all"]'); await wait(280);
    let sheetTxt2 = await text(".k-sheet");
    assert(sheetTxt2.includes("全部（2 题）") && (await text(".k-sheet-tip")).includes("待重做共 2 题"), "scope switched to all → 2 题");
  } else {
    assert(sheetTxt.includes("全部（2 题）") && !sheetTxt.includes("重做范围"), "no filter → no scope options, 全部（2 题）");
  }
  await click('[data-k-action="redo-count"][data-value="0"]'); await wait(260);
  assert((await text('[data-k-action="redo-start"]')).includes("2 题"), "start button shows 2 题");
  await click('[data-k-action="redo-start"]'); await wait(400);
  let redoAll = (await getStore(K)).redo;
  eq(redoAll.qids.length, 2, "redo-all session 2 qids");
  assert(redoAll.qids.includes(q1.id) && redoAll.qids.includes(sq1.id), "redo-all includes q1 & sq1");
  for (let i = 1; i <= 2; i++) {
    let q = await curQ();
    if (q.kind === "single") await clickOpt(q.answer);
    else { for (const a of q.answer) await clickOpt(a); await clickConfirm(); }
    eq(await attr(".k-feedback", "data-feedback"), "ok", "redo-all Q" + i + " correct");
    if (q.id === sq1.id) {
      assert((await text(".k-redo-note")).includes("已订正：累计答对 2 次"), "sq1 (had 1/2) → corrected note: " + await text(".k-redo-note"));
    } else {
      assert((await text(".k-redo-note")).includes("累计答对 1 / 2 次"), "q1 (had 0/2) → 1/2 stays pending: " + await text(".k-redo-note"));
    }
    await clickNext();
  }
  eq(await page(), "redo-result", "redo-all result page");
  assert((await text('[data-stat="corrected"]')).replace(/\s+/g, "").includes("1题"), "newly corrected 1 题");
  assert((await text('[data-stat="pending"]')).replace(/\s+/g, "").includes("1题"), "still pending 1 题");
  let st7 = await getStore(K);
  assert(st7.wrong[sq1.id].corrected === true && st7.wrong[sq1.id].rightCount === 2 && !!st7.wrong[sq1.id].correctedAt, "sq1 corrected with rightCount=2 & correctedAt");
  assert(st7.wrong[q1.id].corrected === false && st7.wrong[q1.id].rightCount === 1, "q1 still pending with rightCount=1");
  eq(st7.history.filter((h) => h.type === "redo").length, 3, "3 redo history records");

  // back to wrong book: narrow filter now yields no pending rows → clear filter → q1 remains
  await clickByText("a", "返回错题本"); await wait(400);
  if (narrow) {
    if (narrow.action === "wfilter-source") {
      // 来源筛选值 = q1 的来源 → 剩余待订正 q1 仍匹配
      eq(await count(".k-wrong-item"), 1, "narrow source filter keeps pending q1");
      await click(narrow.clear); await wait(300);
    } else {
      // 题型筛选值 = sq1 的题型 → 待订正 q1 被筛掉，显示筛选空状态
      assert((await text(".k-empty")).includes("当前筛选下没有错题"), "filtered pending view empty state");
      await click('[data-k-action="wfilter-clear"]'); await wait(300);
    }
  }
  eq(await count(".k-wrong-item"), 1, "pending tab shows 1 remaining wrong (q1)");
  let rowQ1 = await text(`.k-wrong-item[data-qid="${q1.id}"]`);
  assert(rowQ1.includes("已对 1 / 2 次"), "q1 row shows 已对 1 / 2 次: " + rowQ1.replace(/\n/g, " | ").slice(0, 140));
  // redo q1 once more → corrected → pending empty → 错题已全部订正
  await click('[data-k-action="wrong-start"]'); await wait(260);
  assert((await text('[data-k-action="redo-start"]')).includes("1 题"), "sheet takes 1 题");
  await click('[data-k-action="redo-start"]'); await wait(400);
  let qLast = await curQ();
  eq(qLast.id, q1.id, "last pending is q1");
  if (qLast.kind === "single") await clickOpt(qLast.answer);
  else { for (const a of qLast.answer) await clickOpt(a); await clickConfirm(); }
  assert((await text(".k-redo-note")).includes("已订正：累计答对 2 次"), "q1 second correct → corrected note");
  await clickNext(); await wait(340);
  assert((await text('[data-stat="corrected"]')).replace(/\s+/g, "").includes("1题"), "newly corrected 1 题 (q1)");
  assert((await text('[data-stat="pending"]')).replace(/\s+/g, "").includes("0题"), "still pending 0");
  let st7b = await getStore(K);
  assert(st7b.wrong[q1.id].corrected === true && st7b.wrong[q1.id].rightCount === 2, "q1 now corrected");
  assert(st7b.history.filter((h) => h.type === "redo").length === 4, "4 redo history records");
  await clickByText("a", "返回错题本"); await wait(400);
  assert((await text(".k-empty")).includes("错题已全部订正"), "pending empty state 错题已全部订正");
  await clickByText(".k-empty-action button", "查看已订正"); await wait(340);
  eq(await count(".k-wrong-item.is-corrected"), 2, "corrected tab shows 2");
  let corrTxt = await text(".k-wrong-item.is-corrected");
  assert(corrTxt.includes("已订正") && corrTxt.includes("移回错题本") && corrTxt.includes("累计答对 2 次"), "corrected row info");
  // 移回 sq1 → pending with rightCount 0 (×2 kept)
  await click(`.k-wrong-item[data-qid="${sq1.id}"] [data-k-action="wrong-restore"]`); await wait(340);
  eq(await toast(), "已移回错题本，需重新累计答对 2 次", "restore toast");
  let st8 = await getStore(K);
  eq(st8.wrong[sq1.id].corrected, false, "sq1 restored: corrected=false");
  eq(st8.wrong[sq1.id].rightCount, 0, "sq1 restored: rightCount=0");
  eq(await count(".k-wrong-item.is-corrected"), 1, "corrected tab now 1");
  await click('[data-k-action="wrong-tab"][data-value="pending"]'); await wait(340);
  eq(await count(".k-wrong-item"), 1, "pending tab 1 row after restore");
  let rowBack = await text(`.k-wrong-item[data-qid="${sq1.id}"]`);
  assert(rowBack.includes("已对 0 / 2 次") && rowBack.includes("×2"), "restored row 已对 0/2 ×2: " + rowBack.replace(/\n/g, " | ").slice(0, 150));
  assert((await text(".k-wrong-entry")).includes("1"), "header 错题本 badge = 1");
  // redo once correct → 1/2 stays pending
  await click('[data-k-action="wrong-start"]'); await wait(260);
  await click('[data-k-action="redo-start"]'); await wait(400);
  let qOne = await curQ();
  eq(qOne.id, sq1.id, "single pending qid is sq1");
  await clickOpt(qOne.answer); await wait(280);
  assert((await text(".k-redo-note")).includes("累计答对 1 / 2 次"), "after restore + 1 correct → 1/2");
  await clickNext(); await wait(400);
  await clickByText("a", "返回错题本"); await wait(400);
  eq(await count(".k-wrong-item"), 1, "still 1 pending");
  assert((await text(".k-wrong-item")).includes("已对 1 / 2 次"), "pending row 已对 1/2");
  assert((await text(".k-wrong-entry")).includes("1"), "header badge still 1");

  log("== D. 历年真题：不限时 / 答题卡 / 刷新恢复 / 退出续做 / 交卷 / 报告 ==");
  const wrongBeforeExam = ((await getStore(K)).wrong) || {};
  await go("#/kao/politics/papers");
  eq(await count(".k-paper"), 1, "1 demo paper card");
  let paperTxt = await text(".k-paper");
  assert(paperTxt.includes("2026") && paperTxt.includes("33 题") && paperTxt.includes("单选 16 + 多选 17") && paperTxt.includes("满分 50"), "paper card info");
  assert((await text(".k-demo-tip")).includes("DEMO"), "demo tip shown");
  await click('[data-k-action="exam-start"]'); await wait(240);
  let modeSheet = await text(".k-sheet");
  assert(modeSheet.includes("限时 60 分钟") && modeSheet.includes("不限时"), "mode sheet shows 限时 60 分钟 / 不限时");
  eq(await count(".k-mode-card.is-active"), 1, "one mode active by default");
  eq(await attr(".k-mode-card.is-active", "data-value"), "timed", "default timed");
  await click('[data-k-action="exam-mode"][data-value="untimed"]'); await wait(140);
  eq(await attr(".k-mode-card.is-active", "data-value"), "untimed", "untimed selected");
  await click('[data-k-action="exam-mode-start"]'); await wait(420);
  eq(await page(), "exam", "entered exam");
  let ex0 = (await getStore(K)).exam;
  eq(ex0.mode, "untimed", "exam mode untimed");
  assert(ex0.deadlineAt == null, "untimed has no deadline");
  eq(Object.keys(ex0.answers || {}).length, 0, "no answers initially");
  let cd1 = await text("[data-k-countdown]");
  await wait(1200);
  let cd2 = await text("[data-k-countdown]");
  assert(/^00:0\d$/.test(cd1) && /^00:0\d$/.test(cd2), "untimed elapsed clock 00:0x: " + cd1 + " → " + cd2);
  let q1e = await curQ();
  eq(q1e.id, "zz-2026-01", "exam starts at zz-2026-01");
  eq(q1e.kind, "single", "Q1 single");
  assert((await text(".k-exam-pos")).includes("第 1 / 33 题"), "pos 1/33");
  eq(await count(".k-feedback"), 0, "exam shows no immediate feedback");
  await click(`[data-k-action="exam-pick"][data-opt="${q1e.answer}"]`); await wait(280);
  eq(await count(".k-opt.is-selected"), 1, "Q1 selected");
  eq(await count(".k-opt.is-correct, .k-opt.is-wrong"), 0, "exam no judging colors");
  let ex1 = (await getStore(K)).exam;
  eq(ex1.answers["zz-2026-01"], q1e.answer, "answer saved immediately");
  await click('[data-k-action="exam-next"]'); await wait(300);
  assert((await text(".k-exam-pos")).includes("第 2 / 33 题"), "next → Q2");
  await click('[data-k-action="open-card"]'); await wait(220);
  assert(await exists(".k-sheet"), "answer sheet open");
  eq(await count(".k-card-group"), 2, "two groups (单选/多选)");
  eq(await count(".k-card-cell"), 33, "33 cells");
  let cellGroups = await ev("Array.from(document.querySelectorAll('.k-card-group')).map(g => g.querySelectorAll('.k-card-cell').length)");
  eq(JSON.stringify(cellGroups), "[16,17]", "16 single cells + 17 multi cells");
  eq(await count(".k-card-cell.is-answered"), 1, "1 answered cell");
  eq(await ev("document.querySelector('.k-card-cell.is-current').innerText.trim()"), "2", "current cell is 2");
  await click('.k-card-cell[data-index="16"]'); await wait(340);
  assert((await text(".k-exam-pos")).includes("第 17 / 33 题"), "jump to Q17");
  let q17 = await curQ();
  eq(q17.id, "zz-2026-17", "Q17 id");
  eq(q17.kind, "multiple", "Q17 multiple");
  await click('[data-k-action="exam-pick"][data-opt="0"]'); await wait(250);
  await click('[data-k-action="exam-pick"][data-opt="1"]'); await wait(250);
  eq(await count(".k-opt.is-selected"), 2, "Q17 two selected");
  await click('[data-k-action="exam-pick"][data-opt="1"]'); await wait(250);
  eq(await count(".k-opt.is-selected"), 1, "Q17 toggle off → 1 selected");
  await click('[data-k-action="exam-pick"][data-opt="1"]'); await wait(250);
  eq(await count(".k-opt.is-selected"), 2, "Q17 toggle on → 2 selected");
  // reload → resume
  await reload(480);
  eq(await page(), "exam", "reload stays in exam");
  assert((await text(".k-exam-pos")).includes("第 17 / 33 题"), "resume at Q17 after reload");
  eq(await count(".k-opt.is-selected"), 2, "selections restored after reload");
  let exR = (await getStore(K)).exam;
  eq(JSON.stringify(exR.answers["zz-2026-17"]), JSON.stringify([0, 1]), "Q17 answer [0,1] persisted");
  assert(JSON.stringify(exR.answers["zz-2026-17"]) !== JSON.stringify(q17.answer), "Q17 chosen is wrong (partial)");
  await click('[data-k-action="exam-prev"]'); await wait(280);
  assert((await text(".k-exam-pos")).includes("第 16 / 33 题"), "prev works");
  await click('[data-k-action="exam-next"]'); await wait(280);
  assert((await text(".k-exam-pos")).includes("第 17 / 33 题"), "next works");
  // exit confirm
  await click('[data-k-action="exam-exit"]'); await wait(160);
  let exitDlg = await text(".k-center");
  assert(exitDlg.includes("退出考试") && exitDlg.includes("进度已自动保存"), "exam exit dialog: " + exitDlg.replace(/\n/g, " | ").slice(0, 110));
  await click('[data-k-close="1"]'); await wait(160);
  eq(await page(), "exam", "cancel exit stays in exam");
  await click('[data-k-action="exam-exit"]'); await wait(160); await confirmOk(); await wait(340);
  eq(await page(), "papers", "exit → papers");
  let paperIP = await text(".k-paper");
  assert(paperIP.includes("继续考试") && paperIP.includes("进行中 · 已答 2 / 33"), "papers in-progress card: " + paperIP.replace(/\n/g, " | "));
  await clickByText(".k-paper a", "继续考试"); await wait(380);
  assert((await text(".k-exam-pos")).includes("第 17 / 33 题"), "continue exam at Q17");
  // submit cancel → submit confirm
  await click('[data-k-action="open-card"]'); await wait(220);
  await click('.k-sheet [data-k-action="exam-submit"]'); await wait(220);
  let subDlg = await text(".k-center");
  assert(subDlg.includes("确认交卷") && subDlg.includes("已答 2") && subDlg.includes("未答 31"), "submit confirm dialog: " + subDlg.replace(/\n/g, " | ").slice(0, 130));
  await click('[data-k-close="1"]'); await wait(180);
  eq(await page(), "exam", "cancel submit stays on exam");
  await click('[data-k-action="open-card"]'); await wait(220);
  await click('.k-sheet [data-k-action="exam-submit"]'); await wait(220);
  await confirmOk(); await wait(560);
  let curHash = await ev("location.hash");
  assert(curHash.indexOf("#/kao/politics/exam/report/") === 0, "navigated to report: " + curHash);
  eq(await page(), "report", "report page");
  let rec1 = await ev(`(() => { const h = JSON.parse(localStorage.getItem('yukao_kao_politics_v1')); const id = decodeURIComponent(location.hash.split('/').pop()); return h.history.find(x => x.id === id); })()`);
  eq(rec1.score, 1, "report score = 1 (单选 1 分，多选少选 0 分)");
  eq(rec1.correct, 1, "record correct 1");
  eq(rec1.single.correct, 1, "single correct 1");
  eq(rec1.multiple.correct, 0, "multiple correct 0");
  eq(rec1.answered, 2, "answered 2");
  assert(rec1.elapsedMs > 0, "elapsedMs recorded");
  assert((await text(".k-report-score")).replace(/\s+/g, "").includes("1/50"), "report shows 1 / 50");
  assert((await text(".k-report-rate")).includes("答对 1 / 33 题"), "report rate line");
  assert((await text('[data-stat="single"]')).replace(/\s+/g, "").includes("1/16"), "single breakdown 1/16");
  assert((await text('[data-stat="multiple"]')).replace(/\s+/g, "").includes("0/17"), "multiple breakdown 0/17");
  assert(await count(".k-mod-row") >= 5, "module performance rows (" + await count(".k-mod-row") + ")");
  eq(await count(".k-review-item"), 33, "33 review items");
  let rv1 = await text('.k-review-item[data-review="zz-2026-01"]');
  assert(rv1.includes("正确") && rv1.includes("你的答案") && rv1.includes("正确答案") && rv1.includes("解析"), "review item 1 fields");
  let rv17 = await text('.k-review-item[data-review="zz-2026-17"]');
  assert(rv17.includes("错误") && rv17.includes("你的答案 AB") && rv17.includes("正确答案") && rv17.includes("解析"), "review item 17 shows wrong/AB: " + rv17.replace(/\n/g, " | ").slice(0, 130));
  let st9 = await getStore(K);
  eq(st9.exam, null, "exam cleared after submit");
  assert(st9.wrong["zz-2026-17"] && st9.wrong["zz-2026-17"].count === 1 && st9.wrong["zz-2026-17"].lastWrongChoice === "AB", "exam wrong collected with lastWrongChoice AB");
  if (wrongBeforeExam["zz-2026-01"]) {
    assert(st9.wrong["zz-2026-01"] && st9.wrong["zz-2026-01"].count === wrongBeforeExam["zz-2026-01"].count && st9.wrong["zz-2026-01"].rightCount === wrongBeforeExam["zz-2026-01"].rightCount, "correct exam answer leaves pre-existing wrong-book entry untouched");
  } else {
    assert(!st9.wrong["zz-2026-01"], "correct exam answer not collected");
  }
  eq(st9.stats.totalAnswered, 25, "stats totalAnswered 25 (17 practice + 6 redo + 2 exam)");
  eq(st9.stats.totalCorrect, 21, "stats totalCorrect 21");
  await clickByText("a", "返回真题列表"); await wait(380);
  let paperPost = await text(".k-paper");
  assert(paperPost.includes("最好分 1 / 50") && paperPost.includes("已考 1 次") && paperPost.includes("查看报告"), "papers updated with best score/report: " + paperPost.replace(/\n/g, " | "));
  eq(await count(".k-hist-row"), 1, "1 exam history row");
  await click(".k-hist-row"); await wait(380);
  eq(await page(), "report", "history row opens report");
  assert((await text(".k-report-score")).replace(/\s+/g, "").includes("1/50"), "history report score 1/50");

  log("");
  log("== D2. 限时考试：倒计时 / 断点续做 / 超时自动交卷 / 多选全对 2 分 ==");
  await go("#/kao/politics/papers");
  await click('[data-k-action="exam-start"]'); await wait(240);
  eq(await attr(".k-mode-card.is-active", "data-value"), "timed", "default mode timed");
  await click('[data-k-action="exam-mode-start"]'); await wait(440);
  let exT = (await getStore(K)).exam;
  eq(exT.mode, "timed", "timed mode saved");
  assert(exT.deadlineAt && exT.deadlineAt - exT.startedAt === 60 * 60000, "deadline = startedAt + 60min");
  let cdt1 = await text("[data-k-countdown]");
  await wait(1300);
  let cdt2 = await text("[data-k-countdown]");
  assert(/^59:[0-5]\d$/.test(cdt1), "countdown starts 59:xx: " + cdt1);
  assert(cdt1 !== cdt2, "countdown ticking: " + cdt1 + " → " + cdt2);
  await click('[data-k-action="open-card"]'); await wait(220);
  await click('.k-card-cell[data-index="17"]'); await wait(340);
  let w18Before = ((await getStore(K)).wrong || {})["zz-2026-18"] || null;
  let q18 = await curQ();
  eq(q18.id, "zz-2026-18", "Q18 id");
  eq(q18.kind, "multiple", "Q18 multiple");
  for (const a of q18.answer) { await click('[data-k-action="exam-pick"][data-opt="' + a + '"]'); await wait(250); }
  eq(await count(".k-opt.is-selected"), q18.answer.length, "Q18 all correct options selected");
  await click('[data-k-action="exam-exit"]'); await wait(160);
  let exitT = await text(".k-center");
  assert(exitT.includes("退出考试") && exitT.includes("倒计时不会暂停"), "timed exit dialog mentions countdown: " + exitT.replace(/\n/g, " | ").slice(0, 140));
  await confirmOk(); await wait(340);
  await wait(900);
  await clickByText(".k-paper a", "继续考试"); await wait(420);
  assert((await text(".k-exam-pos")).includes("第 18 / 33 题"), "resume timed exam at Q18");
  eq(await count(".k-opt.is-selected"), q18.answer.length, "Q18 selection persisted");
  let exT2 = (await getStore(K)).exam;
  eq(exT2.deadlineAt, exT.deadlineAt, "deadline absolute unchanged on resume");
  let cdt3 = await text("[data-k-countdown]");
  assert(/^59:[0-5]\d$/.test(cdt3) && cdt3 < cdt1, "countdown continues after exit/resume: " + cdt1 + " → " + cdt3);
  // simulate timeout: set deadline in past in localStorage, reload → auto submit + toast
  await ev(`(() => { const k='yukao_kao_politics_v1'; const s=JSON.parse(localStorage.getItem(k)); s.exam.deadlineAt = Date.now() - 1500; const j=JSON.stringify(s); localStorage.setItem(k,j); localStorage.setItem(k+'_backup',j); return true; })()`);
  await reload(750);
  eq(await page(), "report", "timeout auto-submitted → report");
  let curH2 = await ev("location.hash");
  assert(curH2.indexOf("#/kao/politics/exam/report/") === 0, "auto submit navigates to report hash");
  let autoToast = await toast();
  assert(autoToast && autoToast.includes("考试时间到，已自动交卷"), "auto-submit toast: " + autoToast);
  let rec2 = await ev(`(() => { const h = JSON.parse(localStorage.getItem('yukao_kao_politics_v1')); const id = decodeURIComponent(location.hash.split('/').pop()); return h.history.find(x => x.id === id); })()`);
  eq(rec2.score, 2, "timed report score = 2 (多选全对 2 分)");
  eq(rec2.correct, 1, "timed correct 1");
  eq(rec2.single.correct, 0, "timed single correct 0");
  eq(rec2.multiple.correct, 1, "timed multiple correct 1");
  eq(rec2.mode, "timed", "record mode timed");
  eq(rec2.answered, 1, "timed answered 1");
  assert(rec2.elapsedMs <= 60 * 60000, "elapsed capped at 60min");
  assert((await text(".k-report-score")).replace(/\s+/g, "").includes("2/50"), "timed report shows 2/50");
  let st10 = await getStore(K);
  eq(st10.exam, null, "exam cleared after auto submit");
  eq(st10.history.filter((h) => h.type === "exam").length, 2, "2 exam history records");
  eq(st10.history[0].score, 2, "latest history record first (score 2)");
  let w18 = st10.wrong["zz-2026-18"];
  if (w18Before) {
    assert(w18 && w18.corrected === true && w18.count === w18Before.count && w18.rightCount === w18Before.rightCount, "correct exam multi leaves existing corrected wrong entry untouched");
  } else {
    assert(!w18, "correct exam multi not collected into wrong book");
  }
  await clickByText("a", "返回真题列表"); await wait(380);
  let paperBest = await text(".k-paper");
  assert(paperBest.includes("最好分 2 / 50") && paperBest.includes("已考 2 次"), "best score 2 / 2 attempts: " + paperBest.replace(/\n/g, " | "));
  eq(await count(".k-hist-row"), 2, "2 history rows");
  await go("#/kao/politics/exam/report/nope-123"); await wait(280);
  assert((await text(".k-empty")).includes("未找到该考试报告"), "missing report empty state");

  log("");
  log("== 首页（政治后）：速览 / 最近学习 / 本周 与存储一致 ==");
  await go("#/kao/home"); await wait(320);
  eq(await attr(".k-hero", "data-hero"), "words", "hero still words while vocab pending");
  let stHome = await getStore(K);
  let acc = stHome.stats.totalAnswered ? Math.round(stHome.stats.totalCorrect / stHome.stats.totalAnswered * 100) + "%" : "—";
  let pendingN = Object.keys(stHome.wrong).filter((id) => !stHome.wrong[id].corrected).length;
  let tilePol = await text('[data-tile="politics"]');
  assert(tilePol.includes(stHome.stats.totalAnswered + " 题") && tilePol.includes("正确率 " + acc) && tilePol.includes("错题 " + pendingN), "politics tile matches store: " + tilePol.replace(/\n/g, " | "));
  eq(stHome.stats.totalAnswered, 26, "final stats totalAnswered 26");
  eq(stHome.stats.totalCorrect, 22, "final stats totalCorrect 22");
  eq(pendingN, 2, "pending wrong = 2 (sq1 + zz-2026-17)");
  let recentTxt = await text(".k-recent");
  assert(recentTxt.includes("政治 · ") && recentTxt.split("政治 ·").length - 1 <= 2, "recent shows 1–2 items: " + recentTxt.replace(/\n/g, " | ").slice(0, 160));
  let wkQ = await ev("document.querySelectorAll('.k-week-num')[1].innerText");
  eq(wkQ, "26", "week questions = stats.totalAnswered (26)");
  assert((await text('[data-tile="writing"]')).includes("4 组") && (await text('[data-tile="writing"]')).includes("6 个模板"), "writing tile");
  eq(await overflow(), 0, "home overflow 0 after data");

  const res = c.finish("qa-politics.log");
  process.exit(res.fail || res.errors || res.external ? 1 : 0);
})().catch((e) => { console.error("FATAL", e); process.exit(2); });
