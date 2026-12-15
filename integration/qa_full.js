/* Merged app_v2 full integration QA with REAL data (politics 1000 / vocab 5530+audio / readings 60 / writing 26). */
const fs = require("fs");
const path = require("path");
const { Cdp, APP } = require("./cdp");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); };
const APP_DIR = path.resolve(__dirname, "..", "app_v2");

(async () => {
  const cdp = await Cdp.connect();
  const exceptions = [], consoleErrors = [], requests = [];
  cdp.on("Runtime.exceptionThrown", p => { const d = p.exceptionDetails || {}; exceptions.push(d.text || (d.exception && d.exception.description) || "ex"); });
  cdp.on("Runtime.consoleAPICalled", p => { if (p.type === "error") consoleErrors.push((p.args || []).map(a => a.value || a.description || "").join(" ")); });
  cdp.on("Network.requestWillBeSent", p => requests.push(p.request.url));
  await cdp.send("Page.enable"); await cdp.send("Runtime.enable"); await cdp.send("Network.enable");
  await cdp.viewport(390, 844);
  const wait = ms => cdp.delay(ms);
  const ev = expr => cdp.ev(expr);
  const go = async (hash, ms = 750) => { await ev("location.hash = " + JSON.stringify(hash) + "; true"); await wait(ms); };
  const overflow = () => ev("document.documentElement.scrollWidth - window.innerWidth");
  const checkOv = async label => { const d = await overflow(); assert(d === 0, label + " horizontal overflow " + d); };
  const shot = async (name, ms = 250) => { await wait(ms); await cdp.shot(name); };

  await cdp.nav(APP + "?qa=" + Date.now(), 1200);
  await ev("localStorage.clear(); location.reload(); true"); await wait(1300);
  // 1. onboarding → 考研
  assert(await ev("!!document.querySelector('.yk-onboard')"), "onboarding missing");
  await cdp.click('[data-yk-pick="kao"]'); await wait(1000);
  const home = await ev(`(()=>({hash:location.hash,dir:document.documentElement.dataset.direction,kao:!!document.querySelector('.k-app'),
    vocab:KAO_VOCAB.words.length,lists:KAO_VOCAB.lists.length,readings:KAO_READINGS.readings.length,writing:KAO_WRITING.groups.reduce((n,g)=>n+g.items.length,0),
    polQ:KAO_POLITICS.questions.length,polP:KAO_POLITICS.papers.length,polSingle:KAO_POLITICS.questions.filter(q=>q.kind==='single').length,
    text:document.body.innerText.slice(0,260)}))()`);
  console.log("HOME", JSON.stringify({ ...home, text: home.text.slice(0, 90) }));
  assert(home.dir === "kao" && home.kao && home.hash === "#/kao/home", "kao home not rendered");
  assert(home.vocab === 5530 && home.readings === 60 && home.writing === 26 && home.polQ === 1000 && home.polP === 5, "real data counts wrong");
  await checkOv("kao home");
  await shot("full-01-kao-home.png");

  // 2. politics practice: 10 questions, answer all WRONG deliberately → result, wrong book
  await go("#/kao/politics/practice");
  const setup = await ev(`(()=>({chips:document.querySelectorAll('[data-k-action="sel-module"]').length,start:!!document.querySelector('[data-k-action="practice-start"]'),hint:document.body.innerText.match(/当前题库符合条件[^\\n]*/)?.[0]}))()`);
  console.log("PRACTICE_SETUP", JSON.stringify(setup));
  assert(setup.chips === 7 && setup.start, "practice setup missing");
  await cdp.click('[data-k-action="practice-start"]'); await wait(700);
  let steps = 0;
  for (let i = 0; i < 12; i++) {
    if (await ev("location.hash.includes('/result')")) break;
    const st = await ev(`(()=>{const card=document.querySelector('.k-qcard');if(!card)return {none:true,hash:location.hash};
      const q=window.KAO_POLITICS.questions.find(x=>x.id===card.getAttribute('data-quiz-qid'));
      return {qid:card.getAttribute('data-quiz-qid'),kind:card.getAttribute('data-kind'),answer:q.answer,judged:!!card.querySelector('.k-feedback'),confirm:!!document.querySelector('[data-k-action="quiz-confirm"]'),next:!!document.querySelector('[data-k-action="quiz-next"]')};})()`);
    if (st.none) { console.log("quiz state none", st); break; }
    if (!st.judged) {
      if (st.kind === "single") {
        const wrongIdx = (st.answer + 1) % 4;
        await cdp.click(`.k-qcard .k-opt[data-k-action="pick-opt"][data-opt="${wrongIdx}"]`); await wait(160);
      } else {
        // pick exactly one wrong option if possible, else single correct one (multi needs all → wrong)
        const wrongIdx = [0, 1, 2, 3].find(x => !st.answer.includes(x));
        const pick = wrongIdx != null ? wrongIdx : st.answer[0];
        await cdp.click(`.k-qcard .k-opt[data-k-action="pick-opt"][data-opt="${pick}"]`); await wait(120);
        await cdp.click('[data-k-action="quiz-confirm"]'); await wait(200);
      }
      steps++;
      const fb = await ev("document.querySelector('.k-feedback')?.getAttribute('data-feedback')");
      assert(fb === "bad", "deliberately wrong answer was judged correct?! " + st.qid);
    }
    const hasNext = await ev("!!document.querySelector('[data-k-action=\"quiz-next\"]')");
    if (hasNext) { await cdp.click('[data-k-action="quiz-next"]'); await wait(260); }
    else break;
  }
  await wait(500);
  const pres = await ev(`(()=>({hash:location.hash,text:document.body.innerText.slice(0,500),wrongStored:Object.keys((JSON.parse(localStorage.getItem('yukao_kao_politics_v1')||'{}').wrong)||{}).length}))()`);
  console.log("PRACTICE_RESULT", JSON.stringify({ hash: pres.hash, wrongStored: pres.wrongStored, text: pres.text.replace(/\s+/g, " ").slice(0, 200) }));
  assert(steps === 10 && pres.hash.includes("/result") && pres.wrongStored === 10, "practice result/wrong book wrong: steps=" + steps + " wrong=" + pres.wrongStored);
  await shot("full-02-practice-result.png");

  // 3. wrong redo: answer correctly twice → 已订正 → 移回
  await go("#/kao/politics/wrong", 850);
  const wtxt0 = await ev("document.body.innerText.replace(/\\s+/g,' ').slice(0, 260)");
  console.log("WRONG_PAGE", wtxt0.slice(0, 170));
  const pendingBefore = await ev(`document.querySelectorAll('[data-k-action="redo-one"]').length`);
  console.log("WRONG_PENDING_ROWS", pendingBefore);
  assert(pendingBefore === 10, "wrong pending rows expected 10, got " + pendingBefore);
  await shot("full-03-wrong-list.png");
  const firstQid = await ev("document.querySelector('[data-k-action=\"redo-one\"]').getAttribute('data-qid')");
  for (let round = 1; round <= 2; round++) {
    if (round === 1) { await cdp.click(`[data-k-action="redo-one"][data-qid="${firstQid}"]`); await wait(750); }
    const st = await ev(`(()=>{const card=document.querySelector('.k-qcard');const q=window.KAO_POLITICS.questions.find(x=>x.id===card.getAttribute('data-quiz-qid'));return {qid:card.getAttribute('data-quiz-qid'),kind:card.getAttribute('data-kind'),answer:q.answer,judged:!!card.querySelector('.k-feedback')};})()`);
    assert(st.qid === firstQid, "redo opened wrong qid");
    if (st.kind === "single") {
      await cdp.click(`.k-qcard .k-opt[data-k-action="pick-opt"][data-opt="${st.answer}"]`); await wait(260);
    } else {
      for (const idx of st.answer) { await cdp.click(`.k-qcard .k-opt[data-k-action="pick-opt"][data-opt="${idx}"]`); await wait(80); }
      await cdp.click('[data-k-action="quiz-confirm"]'); await wait(260);
    }
    const fb = await ev("document.querySelector('.k-feedback')?.getAttribute('data-feedback')");
    const note = await ev("document.querySelector('.k-redo-note')?.innerText || ''");
    const wrec = await ev(`(()=>{const w=(JSON.parse(localStorage.getItem('yukao_kao_politics_v1')||'{}').wrong||{})[${JSON.stringify(firstQid)}];return w?{count:w.count,rightCount:w.rightCount,corrected:w.corrected}:null;})()`);
    console.log("REDO_ROUND" + round, JSON.stringify({ fb, note: note.slice(0, 60), wrec }));
    assert(fb === "ok", "redo correct answer judged wrong");
    assert(wrec.rightCount === round, "rightCount expected " + round + " got " + JSON.stringify(wrec));
    if (round === 1) {
      assert(!wrec.corrected, "round1 should not be corrected yet");
      await ev("location.hash = '#/kao/politics/wrong'; true"); await wait(750);
      const rcTxt = await ev("document.body.innerText.replace(/\\s+/g,' ')");
      assert(/已对 1 \/ 2 次|已对 1\/ 2 次|已对 1/.test(rcTxt), "wrong list missing 已对 1/2 次 hint");
      await ev(`document.querySelector('[data-k-action="redo-one"][data-qid="${firstQid}"]').click(); true`); await wait(750);
    } else {
      assert(wrec.corrected === true, "round2 should mark corrected");
      await wait(300);
      const nextBtn = await ev("!!document.querySelector('[data-k-action=\"redo-continue\"]')");
      // go to result page via direct hash (finish single redo)
      await go("#/kao/politics/wrong/result", 650);
      const rtxt = await ev("document.body.innerText.replace(/\\s+/g,' ').slice(0, 200)");
      console.log("REDO_RESULT", rtxt.slice(0, 130), "nextBtn=" + nextBtn);
    }
  }
  await go("#/kao/politics/wrong", 800);
  const afterCorrect = await ev(`(()=>{const dots=document.querySelectorAll('[data-k-action="redo-one"]').length; const tabs=Array.from(document.querySelectorAll('[data-k-action="wrong-tab"]')).map(e=>e.innerText.replace(/\\s+/g,' ').trim()); return {pendingRows:dots,tabs};})()`);
  console.log("WRONG_AFTER_CORRECT", JSON.stringify(afterCorrect));
  assert(afterCorrect.pendingRows === 9, "pending rows after corrected expected 9, got " + afterCorrect.pendingRows);
  // 已订正 tab → 移回
  await cdp.click('[data-k-action="wrong-tab"][data-value="corrected"]'); await wait(400);
  const correctedRows = await ev("document.querySelectorAll('[data-k-action=\"wrong-restore\"]').length");
  assert(correctedRows === 1, "corrected rows expected 1 got " + correctedRows);
  await shot("full-04-wrong-corrected.png");
  await cdp.click('[data-k-action="wrong-restore"]'); await wait(450);
  const restored = await ev(`(()=>{const w=(JSON.parse(localStorage.getItem('yukao_kao_politics_v1')||'{}').wrong||{})[${JSON.stringify(firstQid)}];return w?{rightCount:w.rightCount,corrected:w.corrected}:null;})()`);
  console.log("RESTORED", JSON.stringify(restored));
  assert(restored.corrected === false, "restore to wrong book failed");

  // 4. real 真题 exam (2026, timed): start → answer 1 → reload resume → submit → report 33 review
  await go("#/kao/politics/papers", 800);
  const papers = await ev(`(()=>Array.from(document.querySelectorAll('.k-paper')).map(p=>({paper:p.getAttribute('data-paper'),text:p.innerText.replace(/\\s+/g,' ').slice(0,80)})))()`);
  console.log("PAPERS", JSON.stringify(papers.map(p => p.paper + " | " + p.text.slice(0, 54))));
  assert(papers.length === 5 && papers[0].paper === "zz-2026" && papers[4].paper === "zz-2022", "papers cards wrong");
  assert(!(await ev("document.body.innerText.includes('DEMO')")), "DEMO tip should be gone with real 5 papers");
  await cdp.click('[data-k-action="exam-start"][data-paper="zz-2026"]'); await wait(500);
  await shot("full-05-exam-mode.png");
  await cdp.click('[data-k-action="exam-mode-start"]'); await wait(800);
  const exam0 = await ev(`(()=>({hash:location.hash,kind:document.querySelector('.k-qcard')?.getAttribute('data-kind'),hasOpts:document.querySelectorAll('[data-k-action="exam-pick"]').length,timer:document.body.innerText.match(/\\d{2}:\\d{2}(:\\d{2})?/)?.[0]||'',total:document.body.innerText.match(/1\\s*\\/\\s*33/)?.[0]||''}))()`);
  console.log("EXAM_START", JSON.stringify(exam0));
  assert(exam0.hash.includes("/politics/exam") && exam0.hasOpts === 4, "exam not started");
  await cdp.click('[data-k-action="exam-pick"][data-opt="0"]'); await wait(300);
  await ev("location.reload(); true"); await wait(1300);
  const examResumed = await ev(`(()=>({hash:location.hash,hasCard:!!document.querySelector('.k-qcard'),prog:document.body.innerText.match(/已答\\s*\\d+\\s*\\/\\s*33/)?.[0]||'',filled:document.querySelectorAll('[data-k-action="exam-pick"].is-selected, [data-k-action="exam-pick"].is-picked').length}))()`);
  console.log("EXAM_RESUMED", JSON.stringify(examResumed));
  assert(examResumed.hash.includes("/politics/exam") && examResumed.hasCard, "exam not resumed after reload");
  await cdp.click('[data-k-action="open-card"]'); await wait(450);
  const sheet = await ev(`(()=>({cells:document.querySelectorAll('[data-k-action="exam-jump"]').length,groups:document.querySelectorAll('.k-card-group-title, .k-ansgroup-title, .k-card-sheet-title').length,text:document.body.innerText.slice(-260)}))()`);
  console.log("EXAM_SHEET", JSON.stringify({ cells: sheet.cells }));
  assert(sheet.cells === 33, "exam answer sheet should have 33 cells, got " + sheet.cells);
  await shot("full-06-exam-sheet.png");
  await cdp.click('[data-k-action="exam-submit"]'); await wait(400);
  await cdp.click('[data-k-action="confirm-ok"]'); await wait(1400);
  const report = await ev(`(()=>({hash:location.hash,text:document.body.innerText.replace(/\\s+/g,' ').slice(0,420),overflow:document.documentElement.scrollWidth-innerWidth}))()`);
  console.log("EXAM_REPORT", JSON.stringify({ hash: report.hash, text: report.text.slice(0, 210), overflow: report.overflow }));
  assert(report.hash.includes("/politics/exam/report/"), "exam report route missing");
  assert(/满分 50|50/.test(report.text) && /33/.test(report.text), "report score/review count missing");
  await checkOv("exam report");
  await shot("full-07-exam-report.png");

  // 5. English words: real audio + study 3 words
  await go("#/kao/english/words/study", 850);
  let audioSrc = "";
  for (let i = 0; i < 3; i++) {
    const w = await ev(`(()=>{const c=document.querySelector('.k-wordcard');const a=document.querySelector('.k-audio');const sp=document.querySelector('.k-speaker');return {wid:c?c.getAttribute('data-wid'):'',word:document.body.innerText.match(/[A-Za-z][A-Za-z-]+/)?.[0]||'',audio:a?a.getAttribute('src'):'',speaker:!!sp,done:!!document.querySelector('.k-study-done'),summary:!!document.querySelector('.k-study-summary')};})()`);
    if (w.done || !w.wid) { console.log("study ended early", i, JSON.stringify(w)); break; }
    if (i === 0) {
      audioSrc = w.audio;
      console.log("WORD_CARD_0", JSON.stringify(w));
      assert(w.speaker && w.audio && /^audio\/list-\d+\/w\d+\.mp3$/.test(w.audio), "real word audio missing: " + JSON.stringify(w));
      assert(fs.existsSync(path.join(APP_DIR, w.audio)), "audio file missing on disk: " + w.audio);
      await shot("full-08-word-card.png");
      await cdp.click('.k-speaker[data-k-action="play-audio"]'); await wait(250);
      await cdp.click('.k-wordcard'); await wait(260); // flip
      await shot("full-09-word-card-back.png");
    }
    await cdp.click('[data-k-action="rate"][data-rate="know"]'); await wait(320);
    if (await ev("!!document.querySelector('[data-k-action=\"study-continue\"]')")) { await cdp.click('[data-k-action="study-continue"]'); await wait(320); }
  }
  const vocSt = await ev(`(()=>{const s=JSON.parse(localStorage.getItem('yukao_kao_vocab_v1')||'{}');const ids=Object.keys(s.words||{});return {learned:ids.length,newCount:s.today&&s.today.newCount,first:s.words[ids[0]]?{box:s.words[ids[0]].box,seen:s.words[ids[0]].seen}:null};})()`);
  console.log("VOCAB_STATE", JSON.stringify(vocSt));
  assert(vocSt.learned >= 3 && vocSt.first && vocSt.first.seen === true, "word study not persisted, learned=" + vocSt.learned);
  await go("#/kao/english/words", 700);
  const wordsHome = await ev("document.body.innerText.replace(/\\s+/g,' ').slice(0, 220)");
  console.log("WORDS_HOME", wordsHome.slice(0, 140));
  assert(!wordsHome.includes("DEMO"), "DEMO tip still in words home");

  // 6. English reading: real 60 list, open rd-12, term hint, gloss card, toggle hints, translation, summary, mark done, annotation
  await go("#/kao/english/reading", 750);
  const rl = await ev(`(()=>({count:document.body.innerText.match(/共 (\\d+) 篇/)?.[1],cards:document.querySelectorAll('.k-read-card, a[href^="#/kao/english/reader/"]').length,text:document.body.innerText.slice(0,200)}))()`);
  console.log("READING_LIST", JSON.stringify({ count: rl.count, cards: rl.cards }));
  assert(rl.count === "60" && rl.cards >= 60, "reading list should show 60 articles, got " + rl.count + "/" + rl.cards);
  await go("#/kao/english/reader/rd-12", 900);
  const rd0 = await ev(`(()=>{const a=KAO_READINGS.readings.find(r=>r.id==='rd-12');return {terms:document.querySelectorAll('.k-reader-body .term').length, termEm:document.querySelectorAll('.k-reader-body .term em').length,gloss:document.querySelectorAll('.k-reader-body .gloss').length,title:document.querySelector('.k-reader-title')?.innerText,summaryPresent:document.querySelector('.k-reader-body, .k-reader-wrap')?document.body.innerText.includes(a.englishSummary.slice(0,40)):false, meta:document.querySelector('.k-reader-meta')?.innerText,expectTerm:a.glossary.filter(g=>g.kind==='term').length,expectWord:a.glossary.filter(g=>g.kind==='word').length};})()`);
  console.log("READER_RD12", JSON.stringify(rd0));
  assert(rd0.terms === rd0.expectTerm && rd0.gloss === rd0.expectWord && rd0.termEm === rd0.expectTerm, "real term/gloss span mismatch");
  await shot("full-10-reader-top.png");
  // gloss tap → card
  await cdp.click(".k-reader-body .gloss"); await wait(400);
  const glossCard = await ev("document.querySelector('.k-sheet')?.innerText.replace(/\\s+/g,' ').slice(0,120) || ''");
  console.log("GLOSS_CARD", glossCard.slice(0, 80));
  assert(glossCard.length > 4, "gloss card did not open");
  await ev("document.querySelector('.k-sheet [data-k-close], .k-sheet .k-sheet-close')?.click(); true"); await wait(350);
  // term hint toggle
  await cdp.click('[data-k-action="toggle-hints"]'); await wait(300);
  const hintOff = await ev(`(()=>{const b=document.querySelector('.k-reader-body');const em=b.querySelector('.term em');return {cls:b.className,emDisplay:em?getComputedStyle(em).display:'',hs:b.classList.contains('k-hints-off')};})()`);
  console.log("HINTS_OFF", JSON.stringify(hintOff));
  assert(hintOff.hs && hintOff.emDisplay === "none", "term hints toggle off failed: " + JSON.stringify(hintOff));
  await shot("full-11-reader-hints-off.png");
  await cdp.click('[data-k-action="toggle-hints"]'); await wait(250);
  // translation toggle
  await cdp.click('[data-k-action="toggle-translation"]'); await wait(350);
  const trans = await ev("document.body.innerText.includes('碳定价')");
  console.log("TRANSLATION_SHOWN", trans);
  assert(trans, "translation not shown");
  await cdp.click('[data-k-action="toggle-translation"]'); await wait(250);
  // scroll to end → summary visible in DOM & mark done via button
  const sum = await ev(`(()=>{const a=KAO_READINGS.readings.find(r=>r.id==='rd-12');const t=document.body.innerText;return {hasSummary:t.includes(a.englishSummary.slice(0,50)),hasSummaryTitle:/SUMMARY|阅读梗概/i.test(t),hasDoneBtn:!!document.querySelector('[data-k-action="mark-done"]')};})()`);
  console.log("SUMMARY", JSON.stringify(sum));
  assert(sum.hasSummary && sum.hasSummaryTitle, "English summary card missing");
  await ev("window.scrollTo(0, document.body.scrollHeight); true"); await wait(500);
  if (await ev("!!document.querySelector('[data-k-action=\"mark-done\"]:not([disabled])')")) { await cdp.click('[data-k-action="mark-done"]'); await wait(350); }
  const doneSt = await ev(`(()=>{const s=JSON.parse(localStorage.getItem('yukao_kao_readings_v1')||'{}');const r=(s.read||{})['rd-12'];return r?{done:r.done,progress:r.progress,seconds:r.seconds}:null;})()`);
  console.log("READ_DONE_STATE", JSON.stringify(doneSt));
  assert(doneSt && doneSt.done === true, "reading not marked done");
  await shot("full-12-reader-summary.png");
  // annotation: programmatic selection + mouseup
  const selInfo = await ev(`(()=>{window.scrollTo(0,0);const body=document.querySelector('.k-reader-body');const p=body.querySelector('p');const walker=document.createTreeWalker(p,NodeFilter.SHOW_TEXT);let tn=null;while(walker.nextNode()){const n=walker.currentNode;if(n.nodeValue.trim().length>30&&n.parentElement.closest('em,button')===null){tn=n;break;}}if(!tn)return {ok:false};const r=document.createRange();r.setStart(tn,0);r.setEnd(tn,24);const sel=getSelection();sel.removeAllRanges();sel.addRange(r);const wrap=document.querySelector('.k-reader-wrap');wrap.dispatchEvent(new MouseEvent('mouseup',{bubbles:true}));return {ok:true,text:r.toString()};})()`);
  await wait(500);
  const tb = await ev("!!document.querySelector('.k-sel-toolbar [data-k-action=\"sel-highlight\"]')");
  console.log("SELECTION", JSON.stringify({ ok: selInfo.ok, text: (selInfo.text || "").slice(0, 30), toolbar: tb }));
  if (tb) {
    await shot("full-13-reader-selection-toolbar.png", 100);
    await cdp.click('[data-k-action="sel-highlight"]'); await wait(450);
    const anno = await ev(`(()=>{const marks=document.querySelectorAll('.k-reader-body mark.k-anno').length;const s=JSON.parse(localStorage.getItem('yukao_kao_readings_v1')||'{}');const a=(s.annotations||{})['rd-12']||[];return {marks,stored:a.length,note:a[0]?{text:a[0].text.slice(0,24),para:a[0].para}:null,btn:document.querySelector('[data-k-action="open-annos"]')?.innerText};})()`);
    console.log("ANNOTATION", JSON.stringify(anno));
    assert(anno.marks >= 1 && anno.stored === 1, "annotation not saved");
    await cdp.click('[data-k-action="open-annos"]'); await wait(450);
    const annoSheet = await ev("document.querySelector('.k-sheet')?.innerText.replace(/\\s+/g,' ').slice(0,160) || ''");
    console.log("ANNO_SHEET", annoSheet.slice(0, 100));
    assert(/本篇标注|标注/.test(annoSheet), "annotation drawer missing");
    await shot("full-14-reader-anno-drawer.png");
    await ev("document.querySelector('.k-sheet [data-k-close], .k-sheet .k-sheet-close')?.click(); true"); await wait(300);
  } else { console.log("WARN selection toolbar not shown in headless"); }

  // 7. writing: 4 groups, 26 templates, item + copy
  await go("#/kao/english/writing", 750);
  const wr = await ev(`(()=>({text:document.body.innerText.replace(/\\s+/g,' ').slice(0,220),links:document.querySelectorAll('a[href^="#/kao/english/writing/"]').length}))()`);
  console.log("WRITING_HOME", JSON.stringify({ links: wr.links, text: wr.text.slice(0, 110) }));
  assert(wr.text.includes("4 组") && wr.text.includes("26 个模板"), "writing home summary wrong");
  await go("#/kao/english/writing/xiaozuowen/letter-advice", 800);
  const wd = await ev(`(()=>({text:document.body.innerText.replace(/\\s+/g,' ').slice(0,300),copyBtns:document.querySelectorAll('[data-k-action="copy-sentence"]').length}))()`);
  console.log("WRITING_ITEM", JSON.stringify({ copyBtns: wd.copyBtns, text: wd.text.slice(0, 100) }));
  assert(wd.copyBtns >= 6, "writing sentences/copy buttons missing");
  await cdp.click('[data-k-action="copy-sentence"]'); await wait(350);
  const toastTxt = await ev("document.querySelector('.k-toast')?.innerText || document.body.innerText.match(/已复制/g)?.[0] || ''");
  console.log("COPY_TOAST", toastTxt.slice(0, 30));
  await shot("full-15-writing-item.png");

  // 8. me + switch direction (gong ↔ kao) + state preserved
  await go("#/kao/me", 800);
  const me = await ev("(()=>({text:document.body.innerText.replace(/\\s+/g,' ').slice(0,260),overflow:document.documentElement.scrollWidth-innerWidth}))()");
  console.log("ME", JSON.stringify({ text: me.text.slice(0, 150), overflow: me.overflow }));
  await checkOv("kao me");
  await shot("full-16-kao-me.png");
  await ev("document.querySelector('[data-yk-switch]').click(); true"); await wait(500);
  assert(await ev("!!document.querySelector('[data-yk-choose=\"gong\"]')"), "direction drawer missing in merged app");
  await shot("full-17-direction-drawer.png");
  await cdp.click('[data-yk-choose="gong"]'); await wait(900);
  const g = await ev(`(()=>({hash:location.hash,dir:document.documentElement.dataset.direction,kao:!!document.querySelector('.k-app'),text:document.body.innerText.replace(/\\s+/g,' ').slice(0,120),overflow:document.documentElement.scrollWidth-innerWidth}))()`);
  console.log("GONG_HOME", JSON.stringify(g));
  assert(g.dir === "gong" && !g.kao && g.hash === "#/gong/home", "switch to gong failed");
  await checkOv("gong home");
  await shot("full-18-gong-home.png");
  // switch back to kao and confirm state kept
  await ev("document.querySelector('[data-yk-switch]').click(); true"); await wait(450);
  await cdp.click('[data-yk-choose="kao"]'); await wait(900);
  const back = await ev(`(()=>{const s=JSON.parse(localStorage.getItem('yukao_kao_vocab_v1')||'{}');return {hash:location.hash,dir:document.documentElement.dataset.direction,learned:Object.keys(s.words||{}).length};})()`);
  console.log("BACK_TO_KAO", JSON.stringify(back));
  assert(back.hash === "#/kao/home" && back.dir === "kao" && back.learned >= 3, "switch back to kao/state failed");

  // 9. viewports 360 / 412 on key pages
  for (const [w, h] of [[360, 800], [412, 915]]) {
    await cdp.viewport(w, h); await wait(350);
    for (const hash of ["#/kao/home", "#/kao/politics", "#/kao/english/words", "#/kao/english/reading", "#/kao/english/writing", "#/kao/me"]) {
      await go(hash, 650);
      assert((await overflow()) === 0, w + " " + hash + " overflow");
    }
    await shot("full-" + w + "-kao-home.png", 200);
    await go("#/kao/english/reader/rd-12", 700);
    assert((await overflow()) === 0, w + " reader overflow");
    await ev("location.hash = '#/gong/home'; true"); await wait(750);
    assert((await overflow()) === 0, w + " gong home overflow");
    await go("#/gong/bank", 700).catch(() => {});
    console.log("VIEWPORT_OK", w, "hash=" + (await ev("location.hash")));
  }
  await cdp.viewport(390, 844); await wait(250);

  const external = requests.filter(u => /^https?:/i.test(u));
  console.log("CONSOLE_ERRORS", JSON.stringify(consoleErrors.slice(0, 8)));
  console.log("EXCEPTIONS", JSON.stringify(exceptions.slice(0, 8)));
  console.log("EXTERNAL", JSON.stringify(external.slice(0, 5)));
  assert(exceptions.length === 0, "runtime exceptions: " + JSON.stringify(exceptions.slice(0, 3)));
  assert(consoleErrors.length === 0, "console errors: " + JSON.stringify(consoleErrors.slice(0, 3)));
  assert(external.length === 0, "external requests: " + JSON.stringify(external.slice(0, 3)));
  console.log("FULL_INTEGRATION_QA_PASS");
  cdp.ws.close();
})().catch(e => { console.error(e); process.exit(1); });
