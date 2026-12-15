/* kao_v2 QA · 英语单词：今日进度 / 目标设置 / 三键与盒级 / 翻面 / 音频与降级 / 30 词小结 / 刷新续做 / 跨天重置 / 已掌握 / 单词表筛选 */
const { createCtx } = require("./qa-helpers");

(async () => {
  const c = await createCtx("qa-vocab.log");
  const { ev, wait, go, fresh, reload, clearAll, getStore, setStore, text, count, exists, attr, click, clickByText, toast, page, overflow, assert, eq, log } = c;
  const K = "yukao_kao_vocab_v1";
  await clearAll();

  const dates = await ev(`(() => { const pad = n => n < 10 ? "0" + n : "" + n; const f = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); const t = new Date(); const mk = k => new Date(t.getFullYear(), t.getMonth(), t.getDate() + k); return { today: f(t), yesterday: f(mk(-1)), tomorrow: f(mk(1)), plus2: f(mk(2)), plus15: f(mk(15)) }; })()`);

  log("== 1. 单词首页 / 目标设置 ==");
  await go("#/kao/english/words");
  assert((await text(".k-seg")).replace(/\s+/g, "").includes("单词阅读作文"), "english segment 单词|阅读|作文");
  let wt = await text(".k-words-today");
  assert(wt.includes("今日进度") && wt.includes("0") && wt.includes("/ 30 词") && wt.includes("开始学习"), "words today card: " + wt.replace(/\n+/g, " | ").slice(0, 140));
  assert(wt.includes("待复习") && wt.includes("已掌握") && wt.includes("未学"), "today stats labels");
  eq(await count(".k-goal-chips .k-chip"), 3, "goal options 20/30/50");
  eq(await attr(".k-goal-chips .k-chip.is-active", "data-goal"), "30", "default goal 30");
  assert((await text(".k-entry")).includes("单词表") && (await text(".k-entry")).includes("共 64 词"), "word list entry");
  eq(await overflow(), 0, "words page no overflow");
  // goal set 50 → persist → 20 → 30
  await click('[data-k-action="goal-set"][data-goal="50"]'); await wait(280);
  eq(await toast(), "每日目标已设为 50 词", "goal toast");
  eq(await attr(".k-goal-chips .k-chip.is-active", "data-goal"), "50", "goal chip active 50");
  eq((await getStore(K)).goal, 50, "goal 50 saved");
  await reload(260);
  eq(await attr(".k-goal-chips .k-chip.is-active", "data-goal"), "50", "goal 50 persisted after reload");
  await click('[data-k-action="goal-set"][data-goal="20"]'); await wait(260);
  eq((await getStore(K)).goal, 20, "goal 20 saved");
  await click('[data-k-action="goal-set"][data-goal="30"]'); await wait(260);
  eq((await getStore(K)).goal, 30, "goal 30 saved");

  log("");
  log("== 2. 开始学习：单词卡 / 翻面 / 音频 / 三键 / 盒级 ==");
  await clickByText(".k-words-today a", "开始学习"); await wait(420);
  eq(await page(), "study", "entered study");
  let s0 = (await getStore(K)).session;
  assert(s0 && s0.queue.length === 30 && s0.queue.every((q) => q.type === "new"), "initial queue = 30 new");
  eq(await text(".k-word-main"), "abandon", "first word abandon");
  assert((await text(".k-word-phonetic")).includes("/əˈbændən/"), "phonetic shown");
  assert((await text(".k-word-tags")).includes("新词") && (await text(".k-word-tags")).includes("高频"), "tags 新词/高频");
  assert(await exists(".k-speaker"), "w0001 has speaker (data URI audio)");
  assert((await attr("audio[data-k-audio]", "src") || "").indexOf("data:audio/wav;base64,") === 0, "audio element with src");
  assert((await text(".k-flip-hint")).includes("轻点卡片看释义"), "flip hint");
  // flip card
  await click(".k-wordcard"); await wait(120);
  assert(await ev("document.querySelector('.k-wordcard').classList.contains('is-flipped')"), "card flipped after tap");
  let backTxt = await text(".k-face-back");
  assert(backTxt.includes("放弃；抛弃；遗弃") && backTxt.includes("abandoned the plan") && backTxt.includes("由于资金不足") && backTxt.includes("abandon hope"), "card back shows meaning/example/zh/phrase");
  await click(".k-wordcard"); await wait(120);
  assert(!(await ev("document.querySelector('.k-wordcard').classList.contains('is-flipped')")), "card flips back");
  // audio play w0001
  await click('[data-k-action="play-audio"]'); await wait(450);
  let spk1 = await ev("(() => { const b = document.querySelector('.k-speaker'); const a = document.querySelector('audio[data-k-audio]'); return { disabled: b.classList.contains('is-disabled'), failed: a.getAttribute('data-failed'), err: a.error ? a.error.code : null }; })()");
  assert(!spk1.disabled && !spk1.failed, "w0001 audio plays without degradation: " + JSON.stringify(spk1));
  eq(await count('[data-k-action="rate"]'), 3, "three rate buttons");
  assert((await text(".k-rate-row")).includes("不认识") && (await text(".k-rate-row")).includes("模糊") && (await text(".k-rate-row")).includes("认识"), "rate labels 不认识/模糊/认识");

  // rate w0001 模糊
  await click('[data-k-action="rate"][data-rate="fuzzy"]'); await wait(320);
  let st1 = await getStore(K);
  assert(st1.words.w0001 && st1.words.w0001.box === 0 && st1.words.w0001.fuzzy === 1 && st1.words.w0001.seen === true && st1.words.w0001.due === dates.today && st1.words.w0001.lastDay === dates.today && !st1.words.w0001.mastered, "w0001 fuzzy → box 0, due today");
  eq(st1.today.newCount, 1, "today newCount 1");
  eq(st1.session.judged, 1, "session judged 1");
  eq(st1.session.queue.length, 30, "queue 29 remaining + 1 repeat = 30");
  eq(st1.session.queue[st1.session.queue.length - 1].id, "w0001", "w0001 re-appended to end of round");
  eq(st1.session.queue[st1.session.queue.length - 1].repeat, 1, "repeat flag 1");
  eq(await text(".k-word-main"), "absorb", "next word absorb");
  assert((await text(".k-study-top")).includes("1") && (await text(".k-study-top")).includes("本轮进度 1 / 31"), "study top progress: " + await text(".k-study-top"));

  // rate w0002 不认识
  await click('[data-k-action="rate"][data-rate="unknown"]'); await wait(320);
  let st2 = await getStore(K);
  assert(st2.words.w0002 && st2.words.w0002.box === 0 && st2.words.w0002.unknown === 1 && st2.words.w0002.due === dates.today && st2.words.w0002.seen, "w0002 不认识 → box 0 due today");
  eq(st2.today.newCount, 2, "today newCount 2");
  eq(st2.session.queue.length, 30, "queue 28 new + 2 repeats = 30");
  eq(await text(".k-word-main"), "abstract", "next word abstract");

  // w0003 broken audio → degrade + 认识 without flipping
  assert(await exists(".k-speaker"), "w0003 speaker shown (non-empty audio path)");
  await click('[data-k-action="play-audio"]'); await wait(700);
  let spk3 = await ev("(() => { const b = document.querySelector('.k-speaker'); const a = document.querySelector('audio[data-k-audio]'); return { disabled: b.classList.contains('is-disabled'), failed: a.getAttribute('data-failed') }; })()");
  assert(spk3.disabled && spk3.failed === "1", "w0003 broken audio → speaker disabled: " + JSON.stringify(spk3));
  let t3 = await toast();
  assert(t3 && t3.includes("发音加载失败"), "audio failure toast: " + t3);
  await click('[data-k-action="rate"][data-rate="know"]'); await wait(320);
  let st3 = await getStore(K);
  assert(st3.words.w0003.box === 1 && st3.words.w0003.know === 1 && st3.words.w0003.due === dates.tomorrow, "w0003 认识 without flip → box 1 due tomorrow");
  eq(st3.today.newCount, 3, "today newCount 3");
  eq(await text(".k-word-main"), "academic", "next word academic");
  // w0004 has no audio → no speaker
  eq(await count(".k-speaker"), 0, "w0004 (empty audio) no speaker");
  eq(await count("audio[data-k-audio]"), 0, "w0004 no audio element");
  await click('[data-k-action="rate"][data-rate="know"]'); await wait(320);
  let st4 = await getStore(K);
  assert(st4.words.w0004.box === 1 && st4.words.w0004.due === dates.tomorrow, "w0004 认识 → box 1");
  eq(await text(".k-word-main"), "accelerate", "next word accelerate");

  log("");
  log("== 3. 刷新续做 / 30 词小结 / 本轮重现 / 今日完成 ==");
  await reload(380);
  eq(await page(), "study", "reload stays in study");
  eq(await text(".k-word-main"), "accelerate", "queue resumes at accelerate after reload");
  let stR = await getStore(K);
  eq(stR.session.judged, 4, "judged 4 after reload");
  assert((await text(".k-study-top")).includes("本轮进度 4 / 32"), "progress 4 / 32 after reload (2 repeats queued): " + await text(".k-study-top"));
  // 26 more 认识 to reach judged 30 (w0005..w0030)
  for (let i = 0; i < 26; i++) {
    await click('[data-k-action="rate"][data-rate="know"]');
    await wait(230);
  }
  assert(await exists(".k-study-summary"), "30-word mid summary shown after 30 judgments");
  let sumTxt = await text(".k-study-summary");
  assert(sumTxt.includes("阶段小结") && sumTxt.includes("已完成 30 词") && sumTxt.includes("本轮还剩 2 个词"), "summary text: " + sumTxt.replace(/\n+/g, " | ").slice(0, 140));
  let sumVals = await ev("Array.from(document.querySelectorAll('.k-sum-grid b')).map(e => e.innerText.trim())");
  eq(JSON.stringify(sumVals), JSON.stringify(["28", "1", "1"]), "summary counts 认识 28 / 模糊 1 / 不认识 1");
  let stSum = await getStore(K);
  eq(stSum.today.newCount, 30, "newCount 30 at summary");
  eq(stSum.session.summary.n, undefined, "summary stored");
  assert(stSum.session.summary && stSum.session.summary.remaining === 2, "session.summary remaining 2");
  await click('[data-k-action="study-continue"]'); await wait(340);
  eq(await text(".k-word-main"), "abandon", "repeat card w0001 appears first");
  assert((await text(".k-word-tags")).includes("本轮重现"), "repeat tag 本轮重现");
  await click('[data-k-action="rate"][data-rate="know"]'); await wait(320);
  eq(await text(".k-word-main"), "absorb", "second repeat card absorb");
  await click('[data-k-action="rate"][data-rate="know"]'); await wait(380);
  assert(await exists(".k-study-done"), "completion view shown");
  let doneTxt = await text(".k-study-done");
  assert(doneTxt.includes("今日任务完成") && doneTxt.includes("新学单词") && doneTxt.includes("复习单词"), "completion view: " + doneTxt.replace(/\n+/g, " | ").slice(0, 160));
  let doneVals = await ev("Array.from(document.querySelectorAll('.k-done-grid b')).map(e => e.innerText.trim())");
  eq(JSON.stringify(doneVals), JSON.stringify(["30", "0", "30", "1", "1"]), "completion stats 新学30/复习0/认识30/模糊1/不认识1");
  let stDone = await getStore(K);
  eq(stDone.session, null, "session cleared after completion");
  eq(stDone.completedDate, dates.today, "completedDate today");
  assert(stDone.lastSummary && stDone.lastSummary.newCount === 30 && stDone.lastSummary.known === 30 && stDone.lastSummary.fuzzy === 1 && stDone.lastSummary.unknown === 1, "lastSummary saved");
  assert(stDone.words.w0001.box === 1 && stDone.words.w0001.fuzzy === 1 && stDone.words.w0001.know === 1 && stDone.words.w0001.due === dates.tomorrow, "w0001 repeat 认识 → box 1");
  assert(stDone.words.w0002.box === 1 && stDone.words.w0002.unknown === 1 && stDone.words.w0002.know === 1, "w0002 repeat 认识 → box 1");
  await reload(320);
  assert(await exists(".k-study-done"), "completion view persists after reload");
  await clickByText("a", "返回单词首页"); await wait(340);
  eq(await page(), "words", "back to words home");
  let wtDone = await text(".k-words-today");
  assert(wtDone.includes("今日任务已完成") && wtDone.includes("查看今日小结") && wtDone.includes("30") && wtDone.includes("/ 30 词"), "words home after completion: " + wtDone.replace(/\n+/g, " | ").slice(0, 140));
  assert((await text(".k-entry")).includes("已学 30"), "word list entry 已学 30");

  log("");
  log("== 4. 单词表：List 分组 / 筛选 / 详情与发音 ==");
  await click(".k-entry"); await wait(360);
  eq(await page(), "wordlist", "word list page");
  let chips = await text(".k-wl-filter");
  assert(chips.includes("全部 64") && chips.includes("未学 34") && chips.includes("已掌握 0") && chips.includes("高频 56"), "word list filter counts: " + chips.replace(/\n+/g, " "));
  eq(await count(".k-wl-group"), 2, "2 lists");
  eq(await count(".k-wl-row"), 64, "all 64 rows");
  eq(await count(".k-wl-row[data-status='new']"), 34, "34 new rows");
  await click('[data-k-action="wl-filter"][data-value="new"]'); await wait(280);
  eq(await count(".k-wl-row"), 34, "filter 未学 → 34 rows");
  assert((await text(".k-wl-row")).includes("attribute"), "first unseen row attribute");
  await click('[data-k-action="wl-filter"][data-value="high"]'); await wait(280);
  eq(await count(".k-wl-row"), 56, "filter 高频 → 56 rows");
  await click('[data-k-action="wl-filter"][data-value="mastered"]'); await wait(280);
  eq(await count(".k-wl-row"), 0, "filter 已掌握 → 0 rows");
  assert((await text(".k-empty")).includes("没有符合条件的单词"), "word list empty state");
  await clickByText(".k-empty-action button", "查看全部单词"); await wait(280);
  eq(await count(".k-wl-row"), 64, "back to all 64 rows");
  // detail: no-audio word (w0004 academic)
  await click('.k-wl-row[data-id="w0004"]'); await wait(240);
  let d4 = await text(".k-sheet");
  assert(d4.includes("academic") && d4.includes("学术的") && d4.includes("学习中") && d4.includes("academic journals"), "word detail w0004: " + d4.replace(/\n+/g, " | ").slice(0, 150));
  eq(await count(".k-sheet .k-speaker"), 0, "w0004 detail no speaker");
  await click(".k-sheet [data-k-close]"); await wait(160);
  // detail with audio: w0033
  await click('.k-wl-row[data-id="w0033"]'); await wait(240);
  assert(await exists(".k-sheet .k-speaker"), "w0033 detail has speaker");
  await click(".k-sheet [data-k-action='play-audio']"); await wait(420);
  let spk33 = await ev("(() => { const b = document.querySelector('.k-sheet .k-speaker'); return { disabled: b.classList.contains('is-disabled') }; })()");
  assert(!spk33.disabled, "w0033 audio plays in detail sheet");
  await click(".k-sheet [data-k-close]"); await wait(160);

  log("");
  log("== 5. 盒 4 → 已掌握（15 天）与单词表已掌握筛选 ==");
  let stSeed = await getStore(K);
  stSeed.today = { date: dates.today, newCount: 30, reviewCount: 0 };
  stSeed.completedDate = null;
  stSeed.session = null;
  stSeed.lastSummary = null;
  stSeed.words.w0033 = { box: 4, due: dates.today, seen: true, know: 4, fuzzy: 0, unknown: 0, mastered: false, lastDay: dates.yesterday };
  await setStore(K, stSeed);
  await reload(320);
  await go("#/kao/english/words"); await wait(300);
  let wtDue = await text(".k-words-today");
  assert(wtDue.includes("待复习") && wtDue.includes("开始学习"), "due review pending → 开始学习");
  let dueNow = await ev("document.querySelectorAll('.k-wt-stats b')[0].innerText.trim()");
  eq(dueNow, "1", "待复习 1");
  await clickByText(".k-words-today a", "开始学习"); await wait(420);
  eq(await text(".k-word-main"), "available", "due review word available");
  assert((await text(".k-word-tags")).includes("复习"), "tag 复习");
  let sDue = (await getStore(K)).session;
  assert(sDue.reviewPlanned === 1 && sDue.newPlanned === 0, "session: 1 review, 0 new (goal reached)");
  await click('[data-k-action="rate"][data-rate="know"]'); await wait(400);
  assert(await exists(".k-study-done"), "completion after review");
  let stM = await getStore(K);
  assert(stM.words.w0033.mastered === true && stM.words.w0033.box === 4 && stM.words.w0033.due === dates.plus15, "w0033 box4 + 认识 → mastered, due +15 days: " + JSON.stringify(stM.words.w0033));
  assert(stM.lastSummary && stM.lastSummary.reviewCount === 1 && stM.lastSummary.newCount === 30 && stM.lastSummary.known === 1, "review summary: today new 30 / review 1 / known 1: " + JSON.stringify(stM.lastSummary));
  await clickByText("a", "查看单词表"); await wait(360);
  assert((await text(".k-wl-filter")).includes("已掌握 1"), "word list 已掌握 1");
  await click('[data-k-action="wl-filter"][data-value="mastered"]'); await wait(280);
  eq(await count(".k-wl-row"), 1, "已掌握 filter → 1 row");
  assert((await text(".k-wl-row")).includes("available") && (await text(".k-wl-row")).includes("已掌握"), "mastered row shows available / 已掌握");

  log("");
  log("== 6. 跨天重置今日计数；到期复习优先于新词 ==");
  let stDay = await getStore(K);
  stDay.today = { date: dates.yesterday, newCount: 12, reviewCount: 3 };
  stDay.completedDate = dates.yesterday;
  stDay.lastSummary = { date: dates.yesterday, at: Date.now() - 86400000, known: 10, fuzzy: 1, unknown: 1, newCount: 12, reviewCount: 3, judged: 14 };
  stDay.session = null;
  stDay.words.w0001 = { box: 1, due: dates.today, seen: true, know: 1, fuzzy: 1, unknown: 0, mastered: false, lastDay: dates.yesterday };
  stDay.words.w0002 = { box: 1, due: dates.today, seen: true, know: 1, fuzzy: 0, unknown: 1, mastered: false, lastDay: dates.yesterday };
  await setStore(K, stDay);
  await reload(320);
  await go("#/kao/english/words"); await wait(300);
  let stNextDay = await getStore(K);
  eq(stNextDay.today.date, dates.today, "today.date rolled to today");
  eq(stNextDay.today.newCount, 0, "today newCount reset 0 across days");
  eq(stNextDay.today.reviewCount, 0, "today reviewCount reset 0 across days");
  eq(stNextDay.completedDate, null, "completedDate reset across days");
  let wtDay = await text(".k-words-today");
  assert(wtDay.includes("0") && wtDay.includes("/ 30 词"), "words home today 0 / 30 after day rollover");
  eq(await ev("document.querySelectorAll('.k-wt-stats b')[0].innerText.trim()"), "2", "待复习 2 (two due words)");
  await clickByText(".k-words-today a", "开始学习"); await wait(420);
  let sDay = (await getStore(K)).session;
  assert(sDay.reviewPlanned === 2 && sDay.newPlanned === 30 && sDay.queue.length === 32, "queue = 2 due reviews + 30 new (total 32)");
  eq(sDay.queue[0].type, "review", "first queue item review");
  eq(sDay.queue[1].type, "review", "second queue item review");
  eq(sDay.queue[2].type, "new", "third queue item new");
  eq(sDay.queue[0].id, "w0001", "oldest due word w0001 first");
  assert((await text(".k-word-tags")).includes("复习") && (await text(".k-word-main")) === "abandon", "first card is due review abandon");
  await click('[data-k-action="rate"][data-rate="know"]'); await wait(320);
  let stDay2 = await getStore(K);
  assert(stDay2.words.w0001.box === 2 && stDay2.words.w0001.due === dates.plus2, "review 认识: box 1→2, due +2 days");
  eq(stDay2.today.newCount, 0, "reviewing does not consume new quota");
  eq(stDay2.today.reviewCount, 1, "reviewCount 1");
  eq(await text(".k-word-main"), "absorb", "next is second due review w0002");
  // back home: session in progress indicator + hero
  await click(".k-iconbtn"); await wait(340);
  eq(await page(), "words", "back to words home from study");
  let wtProg = await text(".k-words-today");
  assert(wtProg.includes("进行中") && wtProg.includes("继续学习"), "words home shows in-progress session: " + wtProg.replace(/\n+/g, " | ").slice(0, 140));
  await go("#/kao/home"); await wait(320);
  let hero = await text(".k-hero");
  assert((await attr(".k-hero", "data-hero")) === "words" && hero.includes("继续背单词") && hero.includes("进行中"), "home hero words in-progress: " + hero.replace(/\n+/g, " | ").slice(0, 140));
  let tileVoc = await text('[data-tile="words"]');
  assert(tileVoc.includes("31") && tileVoc.includes("已掌握 1"), "home vocab tile 已学 31 / 已掌握 1: " + tileVoc.replace(/\n+/g, " | "));

  const res = c.finish("qa-vocab.log");
  process.exit(res.fail || res.errors || res.external ? 1 : 0);
})().catch((e) => { console.error("FATAL", e); process.exit(2); });
