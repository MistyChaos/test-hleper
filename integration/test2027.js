const { Cdp, APP } = require("./cdp");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); };
(async () => {
  const cdp = await Cdp.connect();
  const exceptions = [], errs = [], reqs = [];
  cdp.on("Runtime.exceptionThrown", p => exceptions.push(p.exceptionDetails.text));
  cdp.on("Runtime.consoleAPICalled", p => { if (p.type === "error") errs.push((p.args || []).map(a => a.value || a.description).join(" ")); });
  cdp.on("Network.requestWillBeSent", p => reqs.push(p.request.url));
  await cdp.send("Page.enable"); await cdp.send("Runtime.enable"); await cdp.send("Network.enable");
  await cdp.viewport(390, 844);
  const wait = ms => cdp.delay(ms);
  const ev = x => cdp.ev(x);
  await cdp.nav(APP + "?q=" + Date.now(), 1100);
  await ev("localStorage.clear(); localStorage.setItem('yukao_v2_settings', JSON.stringify({version:2,direction:'kao',onboarded:true,updatedAt:Date.now()})); location.reload(); true"); await wait(1300);
  assert(/^#\/kao/.test(await ev("location.hash")), "not in kao home: " + await ev("location.hash"));
  // politics practice pool & papers
  await ev("location.hash='#/kao/politics/practice'; true"); await wait(700);
  const pool = await ev("document.body.innerText.match(/当前题库符合条件[^\\n]*/)?.[0]");
  console.log("POOL", pool);
  assert(pool && pool.includes("1033"), "pool should be 1033");
  await ev("location.hash='#/kao/politics/papers'; true"); await wait(800);
  const papers = await ev(`(()=>Array.from(document.querySelectorAll('.k-paper')).map(p=>({paper:p.getAttribute('data-paper'),text:p.innerText.replace(/\\s+/g,' ').slice(0,70)})))()`);
  console.log("PAPERS", JSON.stringify(papers.map(p => p.paper + ' | ' + p.text.slice(0, 46))));
  assert(papers.length === 6 && papers[0].paper === "zz-2027" && papers[5].paper === "zz-2022", "papers list wrong");
  const head = await ev("document.body.innerText.includes('2027 → 2022')");
  console.log("TAGLINE_2027", head);
  assert(head, "tagline not updated");
  await cdp.shot("int-20-papers-2027.png");
  // start 2027 paper untimed
  await cdp.click('[data-k-action="exam-start"][data-paper="zz-2027"]'); await wait(500);
  await cdp.click('[data-k-action="exam-mode"][data-value="untimed"]'); await wait(200);
  await cdp.click('[data-k-action="exam-mode-start"]'); await wait(800);
  const exam = await ev(`(()=>{const c=document.querySelector('.k-qcard');return {hash:location.hash,qid:c?.getAttribute('data-quiz-qid'),kind:c?.getAttribute('data-kind'),text:c?.innerText.replace(/\\s+/g,' ').slice(0,160),opts:document.querySelectorAll('[data-k-action="exam-pick"]').length}})()`);
  console.log("EXAM_2027", JSON.stringify(exam));
  assert(exam.qid === "zz-2027-01" && exam.opts === 4 && exam.text.includes("治乱兴衰"), "2027 exam Q1 wrong");
  await cdp.shot("int-21-exam-2027-q1.png");
  // answer q1 (correct: ①②③ = option index 0), next to Q2, jump via sheet to 17 (multi), jump 33
  await cdp.click('[data-k-action="exam-pick"][data-opt="0"]'); await wait(250);
  await cdp.click('[data-k-action="exam-next"]'); await wait(350);
  const q2 = await ev("document.querySelector('.k-qcard')?.innerText.replace(/\\s+/g,' ').slice(0,110)");
  console.log("Q2", q2);
  assert(q2.includes("彼亦一是非"), "Q2 text wrong");
  await cdp.click('[data-k-action="open-card"]'); await wait(400);
  const cells = await ev("document.querySelectorAll('[data-k-action=\"exam-jump\"]').length");
  assert(cells === 33, "cells " + cells);
  await ev("document.querySelectorAll('[data-k-action=\"exam-jump\"]')[16].click(); true"); await wait(500);
  const q17 = await ev(`(()=>{const c=document.querySelector('.k-qcard');return {qid:c?.getAttribute('data-quiz-qid'),kind:c?.getAttribute('data-kind'),text:c?.innerText.replace(/\\s+/g,' ').slice(0,120),multiClass:!!document.querySelector('.k-opts.is-multi')}})()`);
  console.log("Q17", JSON.stringify(q17));
  assert(q17.qid === "zz-2027-17" && q17.kind === "multiple" && q17.multiClass, "Q17 wrong");
  await cdp.shot("int-22-exam-2027-q17.png");
  // exit via hash back to papers
  await ev("location.hash='#/kao/politics/papers'; true"); await wait(700);
  // reload and confirm no console errors
  console.log("EXCEPTIONS", JSON.stringify(exceptions), "ERRS", JSON.stringify(errs), "EXTERNAL", JSON.stringify(reqs.filter(u => /^https?:/i.test(u))));
  assert(exceptions.length === 0 && errs.length === 0, "errors");
  console.log("TEST2027_PASS");
  cdp.ws.close();
})().catch(e => { console.error(e); process.exit(1); });
