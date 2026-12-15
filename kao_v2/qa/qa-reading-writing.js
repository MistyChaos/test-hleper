/* kao_v2 QA · 英语阅读（列表筛选 / 阅读器 / 生词小卡 / 术语提示 / 选中高亮·笔记·抽屉·删除 / 重叠合并 / 译文 / 字号 / 已读 / 进度恢复）
 *            + 作文（4 组 / 模板详情 / 复制与降级） */
const { createCtx, SELECT_HELPER } = require("./qa-helpers");

(async () => {
  const c = await createCtx("qa-reading-writing.log");
  const { ev, wait, go, reload, clearAll, getStore, text, count, exists, attr, click, clickByText, toast, page, overflow, assert, eq, log } = c;
  const KR = "yukao_kao_readings_v1";
  await clearAll();

  log("== 1. 阅读列表：难度 / 题材 / 状态筛选 ==");
  await go("#/kao/english/reading");
  assert((await text(".k-seg")).replace(/\s+/g, "").includes("单词阅读作文"), "english seg");
  assert((await text(".k-sec-head")).includes("已读 0 / 60"), "reading header 已读 0 / 60");
  eq(await count(".k-rcard"), 6, "6 demo articles");
  let card0 = await text(".k-rcard");
  assert(card0.includes("The Quiet Cost of Convenience") && card0.includes("社会") && card0.includes("简单") && card0.includes("321 词") && card0.includes("未读"), "first card fields: " + card0.replace(/\n+/g, " | "));
  await click('[data-k-action="rd-diff"][data-value="简单"]'); await wait(280);
  eq(await count(".k-rcard"), 2, "简单 → 2");
  assert((await text(".k-rcard")).includes("The Quiet Cost of Convenience"), "简单 first title");
  await click('[data-k-action="rd-diff"][data-value="中等"]'); await wait(280);
  eq(await count(".k-rcard"), 2, "中等 → 2");
  assert((await text(".k-rcard")).includes("When Machines Learn to Explain"), "中等 first title");
  await click('[data-k-action="rd-diff"][data-value="较难"]'); await wait(280);
  eq(await count(".k-rcard"), 2, "较难 → 2");
  assert((await text(".k-rcard")).includes("The Slow Work of Climate Adaptation"), "较难 first title");
  await click('[data-k-action="rd-diff"][data-value="all"]'); await wait(280);
  await click('[data-k-action="rd-topic"][data-value="科技"]'); await wait(280);
  eq(await count(".k-rcard"), 1, "题材 科技 → 1");
  await click('[data-k-action="rd-status"][data-value="read"]'); await wait(280);
  eq(await count(".k-rcard"), 0, "科技 + 已读 → 0");
  assert((await text(".k-empty")).includes("没有符合条件的文章"), "filtered empty state");
  await clickByText(".k-empty-action button", "清除筛选"); await wait(280);
  eq(await count(".k-rcard"), 6, "clear filters → 6");
  await click('[data-k-action="rd-status"][data-value="unread"]'); await wait(280);
  eq(await count(".k-rcard"), 6, "未读 → 6");
  await click('[data-k-action="rd-status"][data-value="all"]'); await wait(280);

  log("");
  log("== 2. 阅读器：排版 / 术语提示 / 译文 / 字号 / 英文梗概 / 无题目 ==");
  await click('.k-rcard[data-id="rd-01"]'); await wait(520);
  eq(await page(), "reader", "entered reader");
  assert((await text(".k-reader-title")).includes("The Quiet Cost of Convenience"), "reader title");
  assert((await text(".k-reader-meta")).includes("社会") && (await text(".k-reader-meta")).includes("简单") && (await text(".k-reader-meta")).includes("321 词"), "reader meta");
  eq(await count(".k-reader-body .k-para"), 5, "5 paragraphs");
  eq(await count(".term em"), 4, "4 inline term hints");
  eq(await count(".k-reader-body .gloss"), 5, "5 gloss spans");
  eq(await count(".k-opt"), 0, "no quiz options in reader");
  eq(await count(".k-reader-body input, .k-reader-body button"), 0, "no inputs/buttons inside article");
  assert(!(await text(".k-main")).includes("得分"), "no scoring UI in reader");
  let ff = await ev("getComputedStyle(document.querySelector('.k-reader-body .k-para')).fontFamily");
  assert(/serif|song|sun|georgia|times/i.test(ff), "article uses serif stack: " + ff);
  let fsz = await ev("getComputedStyle(document.querySelector('.k-reader-body .k-para')).fontSize");
  eq(fsz, "17px", "default reading font-size 17px");
  let lh = await ev("getComputedStyle(document.querySelector('.k-reader-body .k-para')).lineHeight");
  assert(parseFloat(lh) >= 31 && parseFloat(lh) <= 34, "line-height ≈ 1.9 (32.3px): " + lh);
  let hintVis0 = await ev("(() => { const em = document.querySelector('.term em'); return em.offsetParent !== null && getComputedStyle(em).display !== 'none'; })()");
  assert(hintVis0, "term hints visible by default");
  assert((await text(".k-toggle.is-on")).includes("术语提示"), "术语提示 switch on by default");
  // summary card
  let sumTxt = await text(".k-summary-card");
  assert(sumTxt.includes("SUMMARY · 阅读梗概") && sumTxt.includes("英文梗概") && sumTxt.includes("非原文段落") && sumTxt.includes("The article argues that the convenience"), "summary card: " + sumTxt.replace(/\n+/g, " | ").slice(0, 140));
  let sumWords = await ev("document.querySelector('.k-summary-en').innerText.trim().split(/\\s+/).length");
  assert(sumWords >= 60 && sumWords <= 100, "englishSummary 60–100 words: " + sumWords);
  // toggle term hints off
  await click('[data-k-action="toggle-hints"]'); await wait(160);
  let hintVis1 = await ev("(() => { const em = document.querySelector('.term em'); return { display: getComputedStyle(em).display, off: document.querySelector('.k-reader-body').classList.contains('k-hints-off'), checked: document.querySelector('[data-k-action=\"toggle-hints\"]').getAttribute('aria-checked') }; })()");
  assert(hintVis1.display === "none" && hintVis1.off && hintVis1.checked === "false", "术语提示 off hides em: " + JSON.stringify(hintVis1));
  eq((await getStore(KR)).termHints, false, "termHints persisted false");
  await reload(520);
  let hintVis2 = await ev("(() => ({ off: document.querySelector('.k-reader-body').classList.contains('k-hints-off'), display: getComputedStyle(document.querySelector('.term em')).display, checked: document.querySelector('[data-k-action=\"toggle-hints\"]').getAttribute('aria-checked') }))()");
  assert(hintVis2.off && hintVis2.display === "none" && hintVis2.checked === "false", "术语提示 off persists after reload");
  await click('[data-k-action="toggle-hints"]'); await wait(180);
  assert((await ev("getComputedStyle(document.querySelector('.term em')).display")) !== "none", "术语提示 back on → em visible");
  // translation toggle
  eq(await ev("document.querySelector('[data-k-translation]').hasAttribute('hidden')"), true, "translation hidden initially");
  await click('[data-k-action="toggle-translation"]'); await wait(180);
  eq(await ev("document.querySelector('[data-k-translation]').hasAttribute('hidden')"), false, "翻译 shown after toggle");
  let transTxt = await text("[data-k-translation]");
  assert(transTxt.includes("参考译文") && transTxt.includes("在一个几乎所有服务都只需轻点一下的时代"), "translation content shown");
  eq((await getStore(KR)).translationOpen, true, "translationOpen persisted");
  await reload(520);
  eq(await ev("document.querySelector('[data-k-translation]').hasAttribute('hidden')"), false, "translation open persists after reload");
  await click('[data-k-action="toggle-translation"]'); await wait(180);
  eq(await ev("document.querySelector('[data-k-translation]').hasAttribute('hidden')"), true, "translation hidden after toggle off");
  // font size
  assert(await exists(".k-reader-body.k-fs-1"), "default font size level 1");
  eq(await attr('[data-k-action="font-dec"]', "disabled"), null, "A− enabled at level 1");
  await click('[data-k-action="font-inc"]'); await wait(300);
  assert(await exists(".k-reader-body.k-fs-2"), "A+ → k-fs-2");
  eq(await ev("document.querySelector('[data-k-action=\"font-inc\"]').disabled"), true, "A+ disabled at max");
  eq(await ev("getComputedStyle(document.querySelector('.k-reader-body .k-para')).fontSize"), "19px", "font-size 19px at level 2");
  eq((await getStore(KR)).fontSize, 2, "fontSize persisted 2");
  await reload(520);
  assert(await exists(".k-reader-body.k-fs-2"), "font size persists after reload");
  await click('[data-k-action="font-dec"]'); await wait(300);
  await click('[data-k-action="font-dec"]'); await wait(300);
  assert(await exists(".k-reader-body.k-fs-0"), "A− ×2 → k-fs-0");
  eq(await ev("document.querySelector('[data-k-action=\"font-dec\"]').disabled"), true, "A− disabled at min");
  eq(await ev("getComputedStyle(document.querySelector('.k-reader-body .k-para')).fontSize"), "15px", "font-size 15px at level 0");
  await click('[data-k-action="font-inc"]'); await wait(300);
  assert(await exists(".k-reader-body.k-fs-1"), "back to default font level 1");

  log("");
  log("== 3. 生词小卡 / 术语小卡 / 标记兜底 ==");
  await click('[data-k-action="open-annos"]'); await wait(240);
  let drawTxt = await text(".k-sheet");
  assert(drawTxt.includes("本篇标注 (0)") && drawTxt.includes("暂无标注") && drawTxt.includes("长按") && drawTxt.includes("高亮或写笔记"), "empty annotation drawer: " + drawTxt.replace(/\n+/g, " | ").slice(0, 140));
  await click(".k-sheet [data-k-close]"); await wait(160);
  let base0 = await ev(`(() => { const p = document.querySelector('.k-para[data-para="0"]'); let s = ''; (function w(n, inEm) { if (n.nodeType === 3) { if (!inEm) s += n.nodeValue; return; } if (n.nodeType !== 1) return; const e = inEm || n.tagName === 'EM'; for (let c = n.firstChild; c; c = c.nextSibling) w(c, e); })(p, false); return s; })()`);
  const ubiStart = base0.indexOf("ubiquitous");
  assert(ubiStart > 0, "base paragraph contains ubiquitous at " + ubiStart);
  await click('.gloss[data-gloss="g2"]'); await wait(240);
  let gc = await text(".k-sheet");
  assert(gc.includes("ubiquitous") && gc.includes("/juːˈbɪkwɪtəs/") && gc.includes("无处不在的") && gc.includes("生词") && gc.includes("标记"), "gloss card: " + gc.replace(/\n+/g, " | ").slice(0, 150));
  await click('[data-k-action="mark-word"]'); await wait(360);
  eq(await toast(), "已加入标注", "mark word toast");
  let st1 = await getStore(KR);
  eq(st1.annotations["rd-01"].length, 1, "1 annotation after mark");
  let a0 = st1.annotations["rd-01"][0];
  assert(a0.para === 0 && a0.text === "ubiquitous" && a0.start === ubiStart && a0.end === ubiStart + 10 && a0.note === "", "glossary annotation offsets: " + JSON.stringify(a0) + " expected start " + ubiStart);
  eq(await count(".k-reader-body mark.k-anno"), 1, "1 mark rendered");
  assert((await text(".k-reader-anno-btn")).includes("标注 (1)"), "header count 1");
  assert((await text(".k-reader-body")).includes("ubiquitous"), "article text intact");
  // term card
  await click('.term[data-gloss="g1"]'); await wait(240);
  let tc = await text(".k-sheet");
  assert(tc.includes("convenience") && tc.includes("术语") && tc.includes("行内中文提示：便利") && tc.includes("标记"), "term card: " + tc.replace(/\n+/g, " | ").slice(0, 140));
  await click(".k-sheet [data-k-close]"); await wait(160);

  log("");
  log("== 4. 选中文字 → 高亮 / 笔记 / 编辑 / 删除 / 重叠合并 / 抽屉跳转 ==");
  await ev(SELECT_HELPER);
  let sel1 = await ev("window.__qaSelect(0, 3, 14)");
  assert(sel1.ok && sel1.text === "an age when", "programmatic selection 'an age when': " + JSON.stringify(sel1));
  await wait(260);
  assert(await exists(".k-sel-toolbar"), "selection toolbar appears");
  let tbTxt = await text(".k-sel-toolbar");
  assert(tbTxt.includes("高亮") && tbTxt.includes("笔记") && tbTxt.includes("取消"), "toolbar buttons 高亮/笔记/取消");
  let tbRect = await ev("(() => { const r = document.querySelector('.k-sel-toolbar').getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, vw: innerWidth, vh: innerHeight }; })()");
  assert(tbRect.left >= 0 && tbRect.right <= tbRect.vw && tbRect.top >= 0 && tbRect.bottom <= tbRect.vh, "toolbar inside viewport: " + JSON.stringify(tbRect));
  await click('[data-k-action="sel-highlight"]'); await wait(380);
  eq(await toast(), "已高亮", "highlight toast");
  let st2 = await getStore(KR);
  eq(st2.annotations["rd-01"].length, 2, "2 annotations after highlight");
  let a1 = st2.annotations["rd-01"][1];
  assert(a1.para === 0 && a1.start === 3 && a1.end === 14 && a1.text === "an age when" && a1.note === "", "highlight annotation offsets: " + JSON.stringify(a1));
  eq(await count(".k-reader-body mark.k-anno"), 2, "2 marks");
  assert((await ev("window.getSelection().isCollapsed")) === true, "selection cleared after highlight");
  assert(!(await exists(".k-sel-toolbar")), "toolbar hidden after highlight");

  // selection note
  let sel2 = await ev("window.__qaSelect(0, 20, 46)");
  assert(sel2.ok, "second selection ok");
  await wait(280);
  assert(await exists(".k-sel-toolbar"), "toolbar for second selection");
  await click('[data-k-action="sel-note"]'); await wait(260);
  let nSheet = await text(".k-sheet");
  assert(nSheet.includes("添加笔记") && nSheet.includes(sel2.text.trim()), "note sheet shows selection");
  // maxlength behavior
  await ev(`(() => { const ta = document.querySelector('[data-k-note-input]'); ta.value = '长'.repeat(215); ta.dispatchEvent(new Event('input')); return true; })()`);
  await wait(100);
  let cntInfo = await ev("(() => ({ len: document.querySelector('[data-k-note-input]').value.length, count: document.querySelector('[data-k-note-count]').textContent }))()");
  assert(cntInfo.len === 200 && cntInfo.count === "200", "note limited to 200 chars: " + JSON.stringify(cntInfo));
  const NOTE1 = "作者观点句，可能是全文主旨。";
  await ev(`(() => { const ta = document.querySelector('[data-k-note-input]'); ta.value = ${JSON.stringify(NOTE1)}; ta.dispatchEvent(new Event('input')); return true; })()`);
  await wait(80);
  eq(await text("[data-k-note-count]"), String(NOTE1.length), "note counter updates");
  await click('[data-k-action="note-save"]'); await wait(400);
  eq(await toast(), "已保存笔记", "note save toast");
  let st3 = await getStore(KR);
  eq(st3.annotations["rd-01"].length, 3, "3 annotations after note");
  let a2 = st3.annotations["rd-01"][2];
  const sel2Trim = sel2.text.trim();
  const sel2Lead = sel2.text.length - sel2.text.replace(/^\s+/, "").length;
  assert(a2.para === 0 && a2.start === 20 + sel2Lead && a2.end === 20 + sel2Lead + sel2Trim.length && a2.text === sel2Trim && a2.note === NOTE1, "note annotation saved: " + JSON.stringify({ p: a2.para, s: a2.start, e: a2.end, t: a2.text, n: a2.note, exp: [20 + sel2Lead, 20 + sel2Lead + sel2Trim.length, sel2Trim] }));
  eq(await count("mark.k-anno.has-note"), 1, "note mark has-note class (icon)");
  assert((await text(".k-reader-anno-btn")).includes("标注 (3)"), "header 标注 (3)");

  // edit note via clicking mark
  await click("mark.k-anno.has-note"); await wait(240);
  let card = await text(".k-sheet");
  assert(card.includes("标注") && card.includes(sel2.text.trim()) && card.includes(NOTE1) && card.includes("编辑笔记") && card.includes("删除标注"), "annotation card fields: " + card.replace(/\n+/g, " | ").slice(0, 160));
  await click('[data-k-action="edit-anno"]'); await wait(240);
  let prefill = await ev("document.querySelector('[data-k-note-input]').value");
  eq(prefill, NOTE1, "note edit sheet prefilled");
  const NOTE2 = "作者观点句，可能是全文主旨；对应后文隐性成本。";
  await ev(`(() => { const ta = document.querySelector('[data-k-note-input]'); ta.value = ${JSON.stringify(NOTE2)}; ta.dispatchEvent(new Event('input')); return true; })()`);
  await click('[data-k-action="note-save"]'); await wait(400);
  eq(await toast(), "笔记已更新", "note edit toast");
  let st4 = await getStore(KR);
  eq(st4.annotations["rd-01"][2].note, NOTE2, "note updated in storage");
  await click("mark.k-anno.has-note"); await wait(240);
  assert((await text(".k-sheet")).includes(NOTE2), "annotation card shows updated note");
  await click(".k-sheet [data-k-close]"); await wait(160);

  // overlapping highlights merged
  let selA = await ev("window.__qaSelect(0, 0, 12)");
  await wait(260); await click('[data-k-action="sel-highlight"]'); await wait(360);
  let selB = await ev("window.__qaSelect(0, 6, 20)");
  await wait(260); await click('[data-k-action="sel-highlight"]'); await wait(380);
  let st5 = await getStore(KR);
  eq(st5.annotations["rd-01"].length, 5, "5 annotations after 2 overlapping highlights");
  let mergedInfo = await ev("(() => { const marks = Array.from(document.querySelectorAll('.k-reader-body .k-para[data-para=\"0\"] mark.k-anno')); return marks.map(m => ({ ids: m.getAttribute('data-anno').split(' '), text: m.innerText })); })()");
  let mergedMark = mergedInfo.find((m) => m.ids.length >= 2 && m.text === "In an age when almos");
  assert(!!mergedMark, "overlapping annotations merged into one mark [0,20): " + JSON.stringify(mergedInfo));
  let paraText0 = await ev("document.querySelector('.k-reader-body .k-para[data-para=\"0\"]').innerText");
  assert(paraText0.includes("In an age when almost every service is just a tap away"), "paragraph text intact after merging");

  // highlight in last paragraph for drawer jump
  let selFar = await ev("window.__qaSelect(4, 0, 28)");
  assert(selFar.ok, "selection in para 4");
  await wait(260); await click('[data-k-action="sel-highlight"]'); await wait(380);
  let st6 = await getStore(KR);
  eq(st6.annotations["rd-01"].length, 6, "6 annotations");
  let farAnno = st6.annotations["rd-01"][5];
  assert(farAnno.para === 4, "far annotation in para 4");
  await ev("window.scrollTo(0, 0); window.dispatchEvent(new Event('scroll')); true;");
  await wait(220);
  await click('[data-k-action="open-annos"]'); await wait(260);
  let drawer = await text(".k-sheet");
  assert(drawer.includes("本篇标注 (6)") && drawer.includes("作者观点句，可能是全文主旨"), "drawer lists annotations with notes: " + drawer.replace(/\n+/g, " | ").slice(0, 140));
  eq(await count(".k-anno-item"), 6, "drawer 6 items");
  eq(await count(".k-anno-item .k-anno-item-time"), 6, "each drawer item has time");
  await click(`.k-anno-item[data-id="${farAnno.id}"]`); await wait(500);
  assert(!(await exists(".k-sheet")), "drawer closes after jump");
  let sy = await ev("window.scrollY");
  assert(sy > 120, "drawer jump scrolls to annotation: scrollY=" + sy);
  assert(await exists("mark.k-anno.is-flash"), "jumped mark flashes");
  // back to top, delete note annotation via mark click
  await ev("window.scrollTo(0, 0); window.dispatchEvent(new Event('scroll')); true;");
  await wait(260);
  await click("mark.k-anno.has-note"); await wait(240);
  await click('[data-k-action="delete-anno"]'); await wait(420);
  eq(await toast(), "已删除标注", "delete annotation toast");
  let st7 = await getStore(KR);
  eq(st7.annotations["rd-01"].length, 5, "5 annotations after delete");
  eq(await count("mark.k-anno.has-note"), 0, "note mark removed");
  assert((await text(".k-reader-anno-btn")).includes("标注 (5)"), "header 标注 (5) after delete");
  // persist across reload
  await reload(560);
  eq(await count(".k-reader-body mark.k-anno"), 5, "5 marks persist after reload");
  assert((await text(".k-reader-body")).includes("In an age when"), "article text intact after reload");
  assert((await text(".k-reader-anno-btn")).includes("标注 (5)"), "annotation count persists");

  log("");
  log("== 5. 读完了 / 进度与时长保存恢复 / 滚到底已读 ==");
  await click('[data-k-action="mark-done"]'); await wait(300);
  eq(await toast(), "已标记为已读", "mark done toast");
  eq(await ev("document.querySelector('[data-k-action=\"mark-done\"]').disabled"), true, "mark-done disabled after done");
  assert((await text('[data-k-action="mark-done"]')).includes("已读完"), "mark-done label 已读完 ✓");
  let stDone = await getStore(KR);
  assert(stDone.read["rd-01"].done === true && stDone.read["rd-01"].progress === 100 && !!stDone.read["rd-01"].doneAt, "rd-01 read.done true progress 100");
  await reload(520);
  assert((await text('[data-k-action="mark-done"]')).includes("已读完"), "done state persists after reload");

  // rd-03: progress + time + restore
  await click(".k-reader-back"); await wait(380);
  eq(await page(), "reading", "back to list");
  assert((await text(".k-sec-head")).includes("已读 1 / 60"), "list header 已读 1 / 60");
  let c01 = await text('.k-rcard[data-id="rd-01"]');
  assert(c01.includes("已读 ✓") && c01.includes("已读完"), "rd-01 card shows 已读 ✓: " + c01.replace(/\n+/g, " | "));
  await click('.k-rcard[data-id="rd-03"]'); await wait(560);
  let max0 = await ev("Math.max(0, Math.max(document.documentElement.scrollHeight, document.body.scrollHeight) - window.innerHeight)");
  assert(max0 > 600, "rd-03 is scrollable: max=" + max0);
  await ev(`(() => { window.scrollTo(0, Math.round(${max0} * 0.42)); window.dispatchEvent(new Event('scroll')); return true; })()`);
  await wait(1300);
  let pctTxt = await text("[data-k-progress-pct]");
  let pctNum = parseInt(pctTxt, 10);
  assert(pctNum >= 36 && pctNum <= 48, "progress ~42%: " + pctTxt);
  let barW = await ev("document.querySelector('[data-k-progress-bar]').style.width");
  eq(barW, pctNum + "%", "progress bar width matches pct");
  let savedY = await ev("window.scrollY");
  await click(".k-reader-back"); await wait(420);
  let stRd = await getStore(KR);
  let e03 = stRd.read["rd-03"];
  assert(e03 && e03.done === false && e03.progress >= 36 && e03.progress <= 48, "rd-03 progress saved: " + JSON.stringify({ p: e03 && e03.progress, done: e03 && e03.done }));
  assert(e03.seconds > 0.5, "rd-03 reading seconds counted: " + e03.seconds);
  assert(stRd.lastId === "rd-03", "lastId = rd-03");
  await click('.k-rcard[data-id="rd-03"]'); await wait(650);
  let restoredY = await ev("window.scrollY");
  assert(Math.abs(restoredY - savedY) < 90, "scroll position restored: saved " + savedY + ", restored " + restoredY);
  let pctRestored = parseInt(await text("[data-k-progress-pct]"), 10);
  assert(Math.abs(pctRestored - pctNum) <= 4, "progress pct restored ~" + pctNum + ": " + pctRestored);
  // scroll to bottom → mark read
  await ev("(() => { window.scrollTo(0, Math.max(document.documentElement.scrollHeight, document.body.scrollHeight)); window.dispatchEvent(new Event('scroll')); return true; })()");
  await wait(600);
  let stBot = await getStore(KR);
  assert(stBot.read["rd-03"].done === true && stBot.read["rd-03"].progress === 100, "scroll to bottom marks rd-03 read");
  assert((await text('[data-k-action="mark-done"]')).includes("已读完"), "button shows 已读完 after scroll-bottom");
  // back to list → 已读 2; filters
  await click(".k-reader-back"); await wait(420);
  assert((await text(".k-sec-head")).includes("已读 2 / 60"), "list 已读 2 / 60");
  await click('[data-k-action="rd-status"][data-value="read"]'); await wait(280);
  eq(await count(".k-rcard"), 2, "filter 已读 → 2 cards");
  await click('[data-k-action="rd-status"][data-value="unread"]'); await wait(280);
  eq(await count(".k-rcard"), 4, "filter 未读 → 4 cards");
  await click('[data-k-action="rd-status"][data-value="all"]'); await wait(280);
  // missing article
  await go("#/kao/english/reader/rd-99"); await wait(320);
  assert((await text(".k-empty")).includes("文章不存在"), "missing article empty state");

  log("");
  log("== 6. 作文模板：4 组 / 模板详情 / 复制（clipboard 与兜底） ==");
  await go("#/kao/english/writing"); await wait(340);
  eq(await count(".k-wgroup"), 4, "4 writing groups");
  let groupsTxt = await ev("Array.from(document.querySelectorAll('.k-wgroup')).map(e => e.getAttribute('data-group') + ':' + e.querySelector('.k-wgroup-name').innerText + ':' + e.querySelector('.k-wgroup-count').innerText)");
  assert(groupsTxt[0].includes("xiaozuowen:小作文:2 个模板") && groupsTxt[1].includes("dayitu:大作文 · 图画:1 个模板") && groupsTxt[2].includes("dazhuangtu:大作文 · 图表:1 个模板") && groupsTxt[3].includes("universal:万能句型:2 个模板"), "group list: " + JSON.stringify(groupsTxt));
  const storageBefore = await ev("JSON.stringify(Object.keys(localStorage).sort())");
  // visit every template
  const plan = [
    ["xiaozuowen", "letter-advice", "建议信"],
    ["xiaozuowen", "notice", "通知（Notice）"],
    ["dayitu", "picture-essay", "图画作文通用模板"],
    ["dazhuangtu", "chart-essay", "图表作文通用模板"],
    ["universal", "universal-argue", "开头引出与论证衔接"],
    ["universal", "universal-end", "结尾总结与建议"]
  ];
  for (const [gid, iid, name] of plan) {
    await go("#/kao/english/writing/" + gid); await wait(320);
    eq(await page(), "writing-group", "group page " + gid);
    assert((await text(".k-main")).includes(name), "group lists " + name);
    await click(`.k-witem[data-item="${iid}"]`); await wait(340);
    eq(await page(), "writing-item", "item page " + iid);
    assert((await text(".k-top-title")) === name, "item title " + name);
    assert((await text(".k-wscene")).includes("适用场景"), "scene block " + iid);
    assert((await count(".k-wpart")) >= 3, "parts >= 3 for " + iid);
    assert((await count(".k-wsent")) >= 6, "sentences >= 6 for " + iid);
    assert((await count(".k-copybtn")) >= 6, "copy buttons for " + iid);
    assert((await text(".k-swaps")).includes("→"), "swaps for " + iid);
    assert((await text(".k-tips")).length > 10, "tips for " + iid);
    let demo = await text(".k-wdemo");
    assert(demo.includes("参考示例，非官方答案") && demo.includes("复制示例"), "demo block with disclaimer for " + iid);
  }
  // copy tests on letter-advice
  await go("#/kao/english/writing/xiaozuowen/letter-advice"); await wait(340);
  let firstEn = await ev("window.KAO_WRITING.groups[0].items[0].parts[0].sentences[0].en");
  let clipSupported = await ev(`(() => { try { const desc = Object.getOwnPropertyDescriptor(Navigator.prototype, 'clipboard'); window.__clipOrig = navigator.clipboard; Object.defineProperty(navigator, 'clipboard', { value: { writeText: (t) => { window.__copied = t; return Promise.resolve(); } }, configurable: true }); return !!(navigator.clipboard && navigator.clipboard.writeText); } catch (e) { return false; } })()`);
  await click(".k-copybtn[data-pi='0'][data-si='0']"); await wait(280);
  eq(await toast(), "已复制", "copy toast (clipboard path)");
  if (clipSupported) {
    let copied = await ev("window.__copied");
    eq(copied, firstEn, "clipboard.writeText got English sentence");
    // fallback path: clipboard rejects → execCommand
    await ev(`(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('denied')) }, configurable: true }); window.__copyFallback = null; document.addEventListener('copy', function () { window.__copyFallback = (document.activeElement && document.activeElement.value) || String(window.getSelection()); }, true); return true; })()`);
    await click(".k-copybtn[data-pi='1'][data-si='0']"); await wait(420);
    eq(await toast(), "已复制", "copy toast (execCommand fallback)");
    let fb = await ev("window.__copyFallback");
    let secondEn = await ev("window.KAO_WRITING.groups[0].items[0].parts[1].sentences[0].en");
    eq(fb, secondEn, "execCommand fallback copied English sentence");
  }
  // copy demo
  await ev(`(() => { try { Object.defineProperty(navigator, 'clipboard', { value: { writeText: (t) => { window.__copiedDemo = t; return Promise.resolve(); } }, configurable: true }); } catch (e) {} return true; })()`);
  await click('[data-k-action="copy-demo"]'); await wait(320);
  eq(await toast(), "已复制", "copy demo toast");
  let demoVal = await ev("window.KAO_WRITING.groups[0].items[0].demo");
  let copiedDemo = await ev("window.__copiedDemo || window.__copyFallback");
  if (clipSupported) eq(copiedDemo, demoVal, "copied demo text matches");
  // no progress stored for writing
  const storageAfter = await ev("JSON.stringify(Object.keys(localStorage).sort())");
  eq(storageAfter, storageBefore, "writing does not write any storage keys");
  // group back link chain
  await click(".k-iconbtn"); await wait(320);
  eq(await page(), "writing-group", "back to group page");
  await click(".k-iconbtn"); await wait(320);
  eq(await page(), "writing", "back to writing home");

  const res = c.finish("qa-reading-writing.log");
  process.exit(res.fail || res.errors || res.external ? 1 : 0);
})().catch((e) => { console.error("FATAL", e); process.exit(2); });
