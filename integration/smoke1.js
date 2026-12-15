const { Cdp, APP } = require("./cdp");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); };
(async () => {
  const cdp = await Cdp.connect();
  const exceptions = [], consoleErrors = [], reqs = [];
  cdp.on("Runtime.exceptionThrown", p => exceptions.push((p.exceptionDetails && (p.exceptionDetails.text || (p.exceptionDetails.exception && p.exceptionDetails.exception.description))) || "ex"));
  cdp.on("Runtime.consoleAPICalled", p => { if (p.type === "error") consoleErrors.push((p.args || []).map(a => a.value || a.description).join(" ")); });
  cdp.on("Network.requestWillBeSent", p => reqs.push(p.request.url));
  await cdp.send("Page.enable"); await cdp.send("Runtime.enable"); await cdp.send("Network.enable");
  await cdp.viewport(390, 844);
  const wait = ms => cdp.delay(ms);
  await cdp.nav(APP + "?q=" + Date.now(), 1100);
  await cdp.ev("localStorage.clear(); location.reload(); true"); await wait(1200);
  // onboarding
  const onb = await cdp.ev(`(()=>({onboard:!!document.querySelector('.yk-onboard'), picks:Array.from(document.querySelectorAll('[data-yk-pick]')).map(e=>e.getAttribute('data-yk-pick')), text:document.body.innerText.slice(0,120)}))()`);
  console.log("ONBOARD", JSON.stringify(onb));
  assert(onb.onboard && onb.picks.join(",") === "gong,kao", "onboarding missing");
  await cdp.shot("int-01-onboarding.png");
  await cdp.click('[data-yk-pick="kao"]'); await wait(1000);
  const home = await cdp.ev(`(()=>({hash:location.hash, dir:document.documentElement.getAttribute('data-direction'), hasKaoApp:!!document.querySelector('.k-app'), tabs:Array.from(document.querySelectorAll('#tabbar .tab-item')).map(e=>e.innerText.replace(/\\s+/g,' ').trim()), hasOldTabs:!!document.querySelector('#tabbar .g-tabbar, #tabbar.g-tabbar'), text:document.body.innerText.slice(0,400), overflow:document.documentElement.scrollWidth-innerWidth, vocab:window.KAO_VOCAB.words.length, readings:window.KAO_READINGS.readings.length, writing:window.KAO_WRITING.groups.reduce((n,g)=>n+g.items.length,0), polQ:window.KAO_POLITICS.questions.length, polP:window.KAO_POLITICS.papers.length}))()`);
  console.log("KAO_HOME", JSON.stringify(home, null, 2));
  assert(home.dir === "kao" && home.hasKaoApp && home.hash.includes("/kao/home"), "kao home not rendered");
  assert(home.vocab === 5530 && home.readings === 60 && home.writing === 26, "real english data not loaded");
  assert(home.overflow === 0, "kao home overflow");
  await cdp.shot("int-02-kao-home.png");

  // reading list & reader
  await cdp.nav(APP + "#/kao/english/reading", 900); await wait(400);
  const rl = await cdp.ev(`(()=>({cards:document.querySelectorAll('.k-read-card, [class*="read"] article, .k-reading-card').length, text:document.body.innerText.slice(0,300), overflow:document.documentElement.scrollWidth-innerWidth}))()`);
  console.log("READING_LIST", JSON.stringify({cards:rl.cards, text:rl.text.slice(0,160), overflow:rl.overflow}));
  await cdp.shot("int-03-kao-reading-list.png");
  await cdp.nav(APP + "#/kao/english/reader/rd-01", 900); await wait(500);
  const rd = await cdp.ev(`(()=>{const r=window.KAO_READINGS.readings[0]; const t=document.body.innerText; return {termSpans:document.querySelectorAll('.term').length, glossSpans:document.querySelectorAll('.gloss').length, termEm:document.querySelectorAll('.term em').length, hasSummary:/Summary|梗概/i.test(t), summaryText:r.englishSummary.slice(0,40), h:document.body.scrollHeight, overflow:document.documentElement.scrollWidth-innerWidth, text:t.slice(0,200)}})()`);
  console.log("READER", JSON.stringify(rd, null, 2));
  assert(rd.termSpans > 0 && rd.termEm > 0 && rd.glossSpans > 0, "term/gloss spans missing in reader");
  await cdp.shot("int-04-kao-reader-top.png");

  // words study
  await cdp.nav(APP + "#/kao/english/words", 800); await wait(400);
  const wl = await cdp.ev(`(()=>({text:document.body.innerText.slice(0,260), overflow:document.documentElement.scrollWidth-innerWidth, lists:window.KAO_VOCAB.lists.length}))()`);
  console.log("WORDS_HOME", JSON.stringify(wl));
  await cdp.shot("int-05-kao-words.png");

  // writing
  await cdp.nav(APP + "#/kao/english/writing", 800); await wait(400);
  const wr = await cdp.ev(`(()=>({text:document.body.innerText.slice(0,300), groups:document.querySelectorAll('.k-write-group, .k-group-card').length, overflow:document.documentElement.scrollWidth-innerWidth}))()`);
  console.log("WRITING", JSON.stringify({text:wr.text.slice(0,200), groups:wr.groups, overflow:wr.overflow}));
  await cdp.shot("int-06-kao-writing.png");

  // politics (demo data for now)
  await cdp.nav(APP + "#/kao/politics", 800); await wait(400);
  const pol = await cdp.ev(`(()=>({text:document.body.innerText.slice(0,400), overflow:document.documentElement.scrollWidth-innerWidth}))()`);
  console.log("POLITICS", JSON.stringify({text:pol.text.slice(0,240), overflow:pol.overflow}));
  await cdp.shot("int-07-kao-politics.png");

  // switch to gong via drawer
  await cdp.ev("document.querySelector('[data-yk-switch]').click(); true"); await wait(500);
  await cdp.shot("int-08-dir-drawer.png");
  await cdp.click('[data-yk-choose="gong"]'); await wait(900);
  const g = await cdp.ev(`(()=>({hash:location.hash, dir:document.documentElement.getAttribute('data-direction'), text:document.body.innerText.slice(0,220), overflow:document.documentElement.scrollWidth-innerWidth, hasKao:!!document.querySelector('.k-app')}))()`);
  console.log("GONG_HOME", JSON.stringify({hash:g.hash, dir:g.dir, hasKao:g.hasKao, overflow:g.overflow, text:g.text.slice(0,120)}));
  assert(g.dir === "gong" && !g.hasKao && g.hash.includes("/gong/home"), "switch to gong failed");
  await cdp.shot("int-09-gong-home.png");

  // refresh on kao route
  await cdp.nav(APP + "#/kao/english/reading", 900); await wait(500);
  const re = await cdp.ev(`(()=>({dir:document.documentElement.getAttribute('data-direction'), hash:location.hash, kao:!!document.querySelector('.k-app'), overflow:document.documentElement.scrollWidth-innerWidth}))()`);
  console.log("RELOAD_KAO", JSON.stringify(re));
  assert(re.dir === "kao" && re.kao, "direct kao route failed");

  const external = reqs.filter(u => /^https?:/i.test(u));
  console.log("EXCEPTIONS", JSON.stringify(exceptions.slice(0,5)));
  console.log("CONSOLE_ERRORS", JSON.stringify(consoleErrors.slice(0,8)));
  console.log("EXTERNAL", JSON.stringify(external.slice(0,5)));
  console.log("REQS_TOTAL", reqs.length);
  console.log("SMOKE1_DONE");
  cdp.ws.close();
})().catch(e => { console.error(e); process.exit(1); });
