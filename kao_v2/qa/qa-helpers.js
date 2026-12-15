/* Shared helpers for kao_v2 QA scripts (Edge headless CDP, port 9222). */
const fs = require("fs");
const path = require("path");
const { Cdp } = require("./cdp-lib");

const BASE = "file:///C:/Users/32306/Desktop/national%20worker/kao_v2/index.html";
let seq = 0;

async function createCtx(logFile) {
  const cdp = await Cdp.connect();
  const errors = [];
  const warnings = [];
  const requests = [];
  const logs = [];
  let pass = 0, fail = 0;
  const failures = [];

  const log = (...a) => {
    const line = a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" ");
    logs.push(line);
    console.log(line);
  };
  const assert = (cond, msg) => {
    if (cond) { pass++; }
    else { fail++; failures.push(msg); log("  [FAIL] " + msg); }
  };
  const eq = (a, b, msg) => assert(a === b, msg + " (expected " + JSON.stringify(b) + ", got " + JSON.stringify(a) + ")");

  cdp.on("Runtime.exceptionThrown", (p) => {
    const d = p.exceptionDetails || {};
    errors.push((d.exception && d.exception.description) || d.text || "exception");
  });
  cdp.on("Runtime.consoleAPICalled", (p) => {
    const text = (p.args || []).map((a) => (a.value != null ? a.value : (a.description || ""))).join(" ");
    if (p.type === "error") {
      if (/w0003\.mp3|ERR_FILE_NOT_FOUND/.test(text)) return;
      errors.push("console.error: " + text);
    } else if (p.type === "warning") {
      warnings.push("console.warn: " + text);
    }
  });
  cdp.on("Log.entryAdded", (p) => {
    const e = p.entry || {};
    if (e.level === "error") {
      if ((e.url && /w0003\.mp3/.test(e.url)) || /w0003\.mp3/.test(e.text || "")) return;
      errors.push("log.error: " + (e.text || "") + " " + (e.url || ""));
    }
  });
  cdp.on("Network.requestWillBeSent", (p) => {
    if (p.request && p.request.url) requests.push(p.request.url);
  });

  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Log.enable");
  await cdp.send("Network.enable");
  await cdp.viewport(390, 844);

  const ev = (expr) => cdp.evaluate(expr);
  const wait = (ms) => cdp.delay(ms == null ? 230 : ms);
  const fresh = async (hash) => {
    seq++;
    await cdp.navigate(BASE + "?t=" + Date.now() + "_" + seq + (hash || "#/kao/home"), 720);
  };
  const go = async (hash, ms) => {
    await ev("location.hash = " + JSON.stringify(hash));
    await wait(ms == null ? 320 : ms);
  };
  const reload = async (ms) => {
    const h = await ev("location.hash");
    await fresh(h || "#/kao/home");
    await wait(ms == null ? 160 : ms);
  };
  const clearAll = async () => {
    const added = await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: "try{localStorage.clear();}catch(e){}" });
    await fresh("#/kao/home");
    if (added && added.identifier) {
      try { await cdp.send("Page.removeScriptToEvaluateOnNewDocument", { identifier: added.identifier }); } catch (e) {}
    }
    await wait(160);
  };
  const getStore = async (key) => ev(`(() => { try { return JSON.parse(localStorage.getItem(${JSON.stringify(key)})); } catch(e) { return null; } })()`);
  const setStore = async (key, obj) => ev(`(() => { const s = JSON.stringify(${JSON.stringify(obj)}); localStorage.setItem(${JSON.stringify(key)}, s); localStorage.setItem(${JSON.stringify(key)} + "_backup", s); return true; })()`);
  const text = async (sel) => ev(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); return el ? el.innerText : null; })()`);
  const count = async (sel) => ev(`document.querySelectorAll(${JSON.stringify(sel)}).length`);
  const exists = async (sel) => ev(`!!document.querySelector(${JSON.stringify(sel)})`);
  const attr = async (sel, name) => ev(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); return el ? el.getAttribute(${JSON.stringify(name)}) : null; })()`);
  const click = async (sel) => {
    const r = await ev(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return false; el.click(); return true; })()`);
    assert(r, "click missing: " + sel);
    return r;
  };
  const clickByText = async (sel, txt) => {
    const r = await ev(`(() => { const els = Array.from(document.querySelectorAll(${JSON.stringify(sel)})); const el = els.find(e => (e.innerText || "").includes(${JSON.stringify(txt)})); if (!el) return false; el.click(); return true; })()`);
    assert(r, "clickByText missing: " + sel + " / " + txt);
    return r;
  };
  const toast = async () => text(".k-toast");
  const confirmOk = async () => { await click('[data-k-action="confirm-ok"]'); await wait(260); };
  const page = async () => ev("(document.querySelector('[data-page]') || {}).getAttribute ? document.querySelector('[data-page]').getAttribute('data-page') : null");
  const overflow = async () => ev("document.documentElement.scrollWidth - window.innerWidth");
  const closeOverlayIfAny = async () => {
    const has = await ev("!!document.querySelector('.k-layer .k-mask, .k-layer .k-sel-toolbar')");
    if (has) { await ev("document.querySelector('.k-layer [data-k-mask], .k-layer [data-k-close]') && (document.querySelector('.k-layer [data-k-close]') || document.querySelector('.k-layer [data-k-mask]')).click()"); await wait(150); }
  };

  const finish = (name) => {
    log("");
    log("==== SUMMARY " + name + ": pass=" + pass + " fail=" + fail + " ====");
    const ext = requests.filter((u) => /^https?:/i.test(u));
    const badFile = requests.filter((u) => /^file:/i.test(u) && !/kao_v2\/|kao_v2%20|kao_v2\?/i.test(u.replace(/%20/g, " ")));
    if (errors.length) log("[ERRORS] " + JSON.stringify(errors));
    if (ext.length) log("[EXTERNAL REQUESTS] " + JSON.stringify(ext));
    if (badFile.length) log("[UNEXPECTED FILE REQUESTS] " + JSON.stringify(badFile));
    log("console/Runtime errors: " + errors.length + " | external requests: " + ext.length + " | warnings: " + warnings.length + " | total requests: " + requests.length);
    if (failures.length) log("FAILURES:\n - " + failures.join("\n - "));
    const out = path.join(__dirname, logFile || (name + ".log"));
    fs.writeFileSync(out, logs.join("\n") + "\n");
    console.log("log written: " + out);
    return { pass, fail, errors: errors.length, external: ext.length };
  };

  return { cdp, ev, wait, fresh, go, reload, clearAll, getStore, setStore, text, count, exists, attr, click, clickByText, toast, confirmOk, page, overflow, closeOverlayIfAny, assert, eq, log, finish, errors, warnings, requests };
}

/* 页面内选区助手：按「段落序号 + 段内字符偏移（不含 em 行内提示）」设置系统选区并触发 selectionchange */
const SELECT_HELPER = `
window.__qaSelect = function(paraIdx, start, end) {
  var p = document.querySelectorAll('.k-reader-body .k-para')[paraIdx];
  if (!p) return { ok: false, reason: 'no para' };
  var walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT, null);
  var nodes = [], total = 0, n;
  while ((n = walker.nextNode())) {
    var el = n.parentElement, skip = false;
    while (el && el !== p) { if (el.tagName === 'EM') { skip = true; break; } el = el.parentElement; }
    if (skip) continue;
    nodes.push({ n: n, start: total, end: total + n.nodeValue.length });
    total += n.nodeValue.length;
  }
  function locate(off, isEnd) {
    for (var i = 0; i < nodes.length; i++) {
      var x = nodes[i];
      if (isEnd ? (off > x.start && off <= x.end) : (off >= x.start && off < x.end)) return { node: x.n, offset: off - x.start };
    }
    return null;
  }
  var a = locate(start, false), b = locate(end, true);
  if (!a || !b) return { ok: false, reason: 'bad offsets', total: total };
  var base = nodes.map(function(x){ return x.n.nodeValue; }).join('');
  var range = document.createRange();
  range.setStart(a.node, a.offset);
  range.setEnd(b.node, b.offset);
  var sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  document.dispatchEvent(new Event('selectionchange'));
  return { ok: true, text: base.slice(start, end), total: total };
};
window.__qaClearSel = function() {
  try { window.getSelection().removeAllRanges(); } catch (e) {}
  document.dispatchEvent(new Event('selectionchange'));
  return true;
};
'ok';
`;

module.exports = { createCtx, BASE, SELECT_HELPER };
