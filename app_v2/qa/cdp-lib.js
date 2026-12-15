/* Minimal Chrome DevTools Protocol driver for app_v2 QA (port 9223). */
const fs = require("fs");
const path = require("path");
const CDP_HTTP = process.env.CDP_HTTP || "http://127.0.0.1:9223";

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
    this.listeners = new Map();
    ws.addEventListener("message", (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(JSON.stringify(msg.error)));
        else resolve(msg.result);
        return;
      }
      if (msg.method) {
        this.events.push(msg);
        const callbacks = this.listeners.get(msg.method) || [];
        callbacks.forEach((cb) => cb(msg.params));
      }
    });
  }

  static async connect() {
    const list = await fetch(`${CDP_HTTP}/json/list`).then((r) => r.json());
    const pages = list.filter((t) => t.type === "page");
    const page = pages.find((t) => t.url === "about:blank") || pages.find((t) => !t.url.startsWith("edge://")) || pages[0] || list[0];
    if (!page) throw new Error("No CDP page target");
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener("open", resolve, { once: true });
      ws.addEventListener("error", reject, { once: true });
    });
    const cdp = new Cdp(ws);
    cdp.target = page;
    return cdp;
  }

  send(method, params) {
    const id = this.nextId++;
    const payload = JSON.stringify({ id, method, params: params || {} });
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(payload);
    });
  }

  on(method, callback) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(callback);
  }

  delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async evaluate(expression) {
    const result = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true
    });
    if (result.exceptionDetails) {
      throw new Error("Evaluation failed: " + JSON.stringify(result.exceptionDetails));
    }
    return result.result ? result.result.value : undefined;
  }

  async click(selector) {
    return this.evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return { ok: false, reason: "missing", selector: ${JSON.stringify(selector)} };
      el.click();
      return { ok: true, tag: el.tagName, text: (el.innerText || "").trim().slice(0, 80) };
    })()`);
  }

  async clickText(selector, text) {
    return this.evaluate(`(() => {
      const els = Array.from(document.querySelectorAll(${JSON.stringify(selector)}));
      const el = els.find(e => (e.innerText || "").includes(${JSON.stringify(text)}));
      if (!el) return { ok: false, reason: "missing", options: els.map(e => (e.innerText || "").trim()).slice(0, 20) };
      el.click();
      return { ok: true, tag: el.tagName, text: (el.innerText || "").trim().slice(0, 80) };
    })()`);
  }

  async screenshot(filename) {
    const result = await this.send("Page.captureScreenshot", {
      format: "png",
      fromSurface: true,
      captureBeyondViewport: false
    });
    const out = path.join(__dirname, filename);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, Buffer.from(result.data, "base64"));
    console.log("screenshot", filename);
    return out;
  }

  async viewport(width, height) {
    await this.send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: true,
      screenWidth: width,
      screenHeight: height
    });
  }

  async navigate(url, waitMs) {
    await this.send("Page.navigate", { url });
    await this.delay(waitMs == null ? 800 : waitMs);
  }
}

module.exports = { Cdp };
