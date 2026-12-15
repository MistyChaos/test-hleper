/* Minimal CDP helper for merged app_v2 integration QA (port 9224). */
const fs = require("fs");
const path = require("path");
const PORT = 9224;
const APP = "file:///C:/Users/32306/Desktop/national%20worker/app_v2/index.html";
const SHOTS = path.join(__dirname, "screens");

class Cdp {
  constructor(ws) {
    this.ws = ws; this.nextId = 1; this.pending = new Map(); this.listeners = new Map();
    ws.addEventListener("message", (e) => {
      const m = JSON.parse(e.data);
      if (m.id && this.pending.has(m.id)) { const p = this.pending.get(m.id); this.pending.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); return; }
      if (m.method) for (const cb of this.listeners.get(m.method) || []) cb(m.params);
    });
  }
  static async connect() {
    const list = await fetch(`http://127.0.0.1:${PORT}/json/list`).then(r => r.json());
    const page = list.find(t => t.type === "page") || list[0];
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.addEventListener("open", res, { once: true }); ws.addEventListener("error", rej, { once: true }); });
    return new Cdp(ws);
  }
  send(method, params) { const id = this.nextId++; return new Promise((resolve, reject) => { this.pending.set(id, { resolve, reject }); this.ws.send(JSON.stringify({ id, method, params: params || {} })); }); }
  on(m, cb) { if (!this.listeners.has(m)) this.listeners.set(m, []); this.listeners.get(m).push(cb); }
  delay(ms) { return new Promise(r => setTimeout(r, ms)); }
  async ev(expr) { const r = await this.send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error("EVAL: " + JSON.stringify(r.exceptionDetails).slice(0, 600)); return r.result ? r.result.value : undefined; }
  async click(sel) { return this.ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return {ok:false};e.click();return {ok:true,text:(e.innerText||'').trim().slice(0,60)};})()`); }
  async clickText(sel, text) { return this.ev(`(()=>{const els=Array.from(document.querySelectorAll(${JSON.stringify(sel)}));const e=els.find(x=>(x.innerText||'').includes(${JSON.stringify(text)}));if(!e)return {ok:false,options:els.map(x=>(x.innerText||'').trim()).slice(0,12)};e.click();return {ok:true,text:(e.innerText||'').trim().slice(0,60)};})()`); }
  async shot(name) { const r = await this.send("Page.captureScreenshot", { format: "png", fromSurface: true, captureBeyondViewport: false }); const out = path.join(SHOTS, name); fs.writeFileSync(out, Buffer.from(r.data, "base64")); console.log("SHOT", name); return out; }
  async viewport(w, h) { await this.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: true, screenWidth: w, screenHeight: h }); }
  async nav(url, ms = 900) { await this.send("Page.navigate", { url }); await this.delay(ms); }
}
module.exports = { Cdp, APP, SHOTS };
