/* ============================================================
 * 豫考 V2.0 · 壳（core.js）
 * 职责：
 *  - 主题切换（html[data-direction="gong"|"kao"]）
 *  - 首次启动方向选择（yukao_v2_settings）
 *  - hash 路由分发： #/kao* → window.YKKAO（缺失时友好占位）；其余 → 考公模块
 *  - 方向切换底部抽屉（document 捕获 [data-yk-switch]）
 *  - 通用 Toast / 确认弹窗 / 线性图标 / 滚动锁
 * 考研模块接口：window.YKKAO = { render(hash) → html, afterRender(hash, root) }
 * 考公模块接口：window.YKGONG = { render(hash) → html, afterRender(hash, root), leave() }
 * ============================================================ */
(function () {
  "use strict";

  const SETTINGS_KEY = "yukao_v2_settings";
  const DIRS = {
    gong: { key: "gong", label: "考公", short: "考公", full: "考公 · 河南省考", desc: "行测 · 申论 · 模板", home: "#/gong/home", bg: "#FAF6F1" },
    kao: { key: "kao", label: "考研", short: "考研", full: "考研 · 政治 + 英语", desc: "政治 · 单词 · 阅读 · 作文", home: "#/kao/home", bg: "#F3F9FE" }
  };

  const appEl = document.getElementById("app");
  const modalRoot = document.getElementById("modal-root");
  const toastRoot = document.getElementById("toast-root");

  let settings = null;
  let currentDir = "gong";
  let shellView = "app"; // "onboarding" | "app"
  let activeDialog = null;
  let switchDrawerEl = null;
  let lastFocusedElement = null;
  let toastHandle = null;
  const scrollLocks = Object.create(null);
  let lockCount = 0;

  /* ------------------------------------------------------------------ *
   * 工具
   * ------------------------------------------------------------------ */

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function icon(name, className) {
    const paths = {
      home: '<path d="M3.5 10.7 12 3.5l8.5 7.2"/><path d="M5.5 9.3V20.5h13V9.3"/><path d="M9.5 20.5v-5.7h5v5.7"/>',
      bank: '<rect x="3.5" y="4" width="7" height="7" rx="1.7"/><rect x="13.5" y="4" width="7" height="7" rx="1.7"/><rect x="3.5" y="13" width="7" height="7" rx="1.7"/><rect x="13.5" y="13" width="7" height="7" rx="1.7"/>',
      template: '<path d="M6.5 3.5H14l4 4v13H6.5z"/><path d="M13.8 3.8V8h4.2"/><path d="M9.2 12h5.6M9.2 15.4h5.6"/>',
      user: '<circle cx="12" cy="8.2" r="3.6"/><path d="M4.8 20c.6-3.6 3.4-5.6 7.2-5.6s6.6 2 7.2 5.6"/>',
      arrowLeft: '<path d="m14.6 5.5-6.5 6.5 6.5 6.5"/>',
      arrowRight: '<path d="m9.4 5.5 6.5 6.5-6.5 6.5"/>',
      chevron: '<path d="m9.5 5.5 6.5 6.5-6.5 6.5"/>',
      chevronDown: '<path d="m5.5 9.5 6.5 6.5 6.5-6.5"/>',
      check: '<path d="m4.8 12.3 4.7 4.8L19.3 6.9"/>',
      close: '<path d="m6 6 12 12M18 6 6 18"/>',
      circleCheck: '<circle cx="12" cy="12" r="8.5"/><path d="m8.2 12.2 2.5 2.5 5.2-5.4"/>',
      circleX: '<circle cx="12" cy="12" r="8.5"/><path d="m9 9 6 6M15 9l-6 6"/>',
      clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
      file: '<path d="M7 3.5h7l4 4v13H7z"/><path d="M14 3.8v4h4M10 12h4.8M10 15.3h4.8"/>',
      layers: '<path d="m12 3.5 8.2 4.3L12 12.1 3.8 7.8 12 3.5Z"/><path d="m4.2 12 7.8 4.1 7.8-4.1"/><path d="m4.2 16.2 7.8 4.1 7.8-4.1"/>',
      book: '<path d="M4 5.2c3.1-.7 5.8 0 8 2v13c-2.2-2-4.9-2.7-8-2z"/><path d="M20 5.2c-3.1-.7-5.8 0-8 2v13c2.2-2 4.9-2.7 8-2z"/>',
      pen: '<path d="M4 20l1.3-4.5L16.4 4.4a2.1 2.1 0 0 1 3 0l.2.2a2.1 2.1 0 0 1 0 3L8.5 18.7 4 20Z"/><path d="m14.6 6 3.2 3.2"/><path d="M12.5 20H20"/>',
      edit: '<path d="M4.5 19.5h4l10-10a2.6 2.6 0 0 0-3.7-3.7l-10 10z"/><path d="m13.7 7.3 3.7 3.7"/>',
      save: '<path d="M5 4.5h11l3 3v12H5z"/><path d="M8.5 4.8v4.4h6.2V4.8"/><path d="M8.5 19.2v-5.4h7v5.4"/>',
      trash: '<path d="M4.5 7h15M9.2 3.8h5.6l.9 3.2H8.3z"/><path d="M6.5 7 7.6 20h8.8L17.5 7"/><path d="M10 10.3v6M14 10.3v6"/>',
      alert: '<path d="M12 3.8 21 20H3z"/><path d="M12 9v5M12 17.2v.2"/>',
      flag: '<path d="M6 21V4.2h12l-2.4 4 2.4 4H6"/>',
      play: '<path d="M8.5 5.8v12.4L18 12z"/>',
      grid: '<rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1.6"/><rect x="14" y="3.5" width="6.5" height="6.5" rx="1.6"/><rect x="3.5" y="14" width="6.5" height="6.5" rx="1.6"/><rect x="14" y="14" width="6.5" height="6.5" rx="1.6"/>',
      trend: '<path d="m4 17 5-5 3.5 3L20 7"/><path d="M15 7h5v5"/>',
      skip: '<path d="m5 6 7 6-7 6V6ZM14 6v12"/>',
      eye: '<path d="M2.8 12s3.3-6 9.2-6 9.2 6 9.2 6-3.3 6-9.2 6-9.2-6-9.2-6Z"/><circle cx="12" cy="12" r="2.8"/>',
      chart: '<path d="M4 20.5V13h3.5v7.5M10.3 20.5V8.5h3.5v12M16.5 20.5V4.5H20v16"/><path d="M3 20.5h18"/>',
      target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.6"/><circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none"/>',
      refresh: '<path d="M20 11a8 8 0 0 0-14.6-4.2L4 8"/><path d="M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.6 4.2L20 16"/><path d="M20 20v-4h-4"/>',
      expand: '<path d="M9 4.5H4.5V9M15 4.5h4.5V9M9 19.5H4.5V15M15 19.5h4.5V15"/>',
      image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.6"/><circle cx="8.6" cy="9.4" r="1.4"/><path d="m4.5 17 4.4-4 3.3 2.8 2.8-2.4 4.5 3.8"/>'
    };
    const body = paths[name] || "";
    return '<svg class="yk-icon ' + (className || "") + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + body + "</svg>";
  }

  function brandMark() {
    return '<svg class="yk-brand-mark" viewBox="0 0 48 48" aria-hidden="true" focusable="false">' +
      '<rect x="1" y="1" width="46" height="46" rx="13" fill="#1B2430"/>' +
      '<rect x="4.2" y="4.2" width="39.6" height="39.6" rx="10" fill="none" stroke="rgba(255,255,255,.16)" stroke-width="1"/>' +
      '<text x="23" y="30.5" text-anchor="middle" font-family="Songti SC, STSong, SimSun, Noto Serif CJK SC, serif" font-weight="700" font-size="23" fill="#FFFFFF">豫</text>' +
      '<path d="M9 35.5h6.4v9l-3.2-2.1-3.2 2.1z" fill="#E5532A"/>' +
      '<path d="M32.6 35.5H39v9l-3.2-2.1-3.2 2.1z" fill="#1E9BE9"/>' +
      "</svg>";
  }

  /* ------------------------------------------------------------------ *
   * 设置读写（yukao_v2_settings）
   * ------------------------------------------------------------------ */

  function readSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
      return parsed;
    } catch (err) {
      return null;
    }
  }

  function isOnboarded(value) {
    return !!(value && value.onboarded === true && (value.direction === "gong" || value.direction === "kao"));
  }

  function buildSettings(dir) {
    return { version: 2, direction: dir, onboarded: true, updatedAt: Date.now() };
  }

  function persistSettings() {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
      return true;
    } catch (err) {
      console.warn("保存学习方向设置失败", err);
      return false;
    }
  }

  function setMetaTheme(color) {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", color);
  }

  function applyDirection(dir, persist) {
    currentDir = dir;
    document.documentElement.setAttribute("data-direction", dir);
    setMetaTheme(DIRS[dir].bg);
    if (persist) {
      if (!settings || settings.direction !== dir || settings.onboarded !== true || settings.version !== 2) {
        settings = buildSettings(dir);
        persistSettings();
      }
    }
  }

  /* ------------------------------------------------------------------ *
   * 滚动锁
   * ------------------------------------------------------------------ */

  function lockScroll(key, on) {
    if (on) {
      if (!scrollLocks[key]) {
        scrollLocks[key] = true;
        lockCount++;
      }
    } else if (scrollLocks[key]) {
      delete scrollLocks[key];
      lockCount = Math.max(0, lockCount - 1);
    }
    document.documentElement.classList.toggle("is-locked", lockCount > 0);
  }

  /* ------------------------------------------------------------------ *
   * Toast
   * ------------------------------------------------------------------ */

  function toast(message, tone, duration) {
    if (!toastRoot) return;
    if (toastHandle) {
      clearTimeout(toastHandle);
      toastHandle = null;
    }
    const old = toastRoot.querySelector(".yk-toast");
    if (old && old.parentNode) old.parentNode.removeChild(old);
    const el = document.createElement("div");
    el.className = "yk-toast" + (tone ? " yk-toast--" + tone : "");
    el.textContent = message;
    toastRoot.appendChild(el);
    requestAnimationFrame(function () {
      requestAnimationFrame(function () { el.classList.add("is-visible"); });
    });
    toastHandle = setTimeout(function () {
      el.classList.remove("is-visible");
      setTimeout(function () {
        if (el.parentNode) el.parentNode.removeChild(el);
      }, 220);
    }, duration || 2600);
  }

  /* ------------------------------------------------------------------ *
   * 确认弹窗（壳统一提供；返回 Promise<boolean>）
   * ------------------------------------------------------------------ */

  function openDialog(options) {
    return new Promise(function (resolve) {
      if (activeDialog) closeDialog(false);
      const opts = options || {};
      const title = opts.title || "请确认";
      const confirmText = opts.confirmText || "确定";
      const cancelText = opts.cancelText || "取消";
      const showCancel = opts.showCancel !== false;
      const tone = opts.tone === "danger" ? "danger" : "primary";
      lastFocusedElement = document.activeElement;
      const layer = document.createElement("div");
      layer.className = "yk-dialog-layer";
      layer.innerHTML =
        '<div class="yk-dialog-backdrop" data-yk-dialog="cancel"></div>' +
        '<section class="yk-dialog" role="dialog" aria-modal="true" aria-labelledby="yk-dialog-title" aria-describedby="yk-dialog-message">' +
          '<span class="yk-dialog-kicker">' + esc(opts.kicker || "请确认") + "</span>" +
          '<h2 id="yk-dialog-title">' + esc(title) + "</h2>" +
          '<div id="yk-dialog-message" class="yk-dialog-message">' + (opts.messageHtml || "") + "</div>" +
          '<div class="yk-dialog-actions">' +
            (showCancel ? '<button type="button" class="yk-btn yk-btn--ghost" data-yk-dialog="cancel">' + esc(cancelText) + "</button>" : "") +
            '<button type="button" class="yk-btn ' + (tone === "danger" ? "yk-btn--danger" : "yk-btn--primary") + '" data-yk-dialog="confirm">' + esc(confirmText) + "</button>" +
          "</div>" +
        "</section>";
      modalRoot.appendChild(layer);
      activeDialog = { layer: layer, resolve: resolve };
      lockScroll("dialog", true);
      layer.addEventListener("click", function (event) {
        const btn = event.target.closest("[data-yk-dialog]");
        if (!btn) return;
        if (btn.getAttribute("data-yk-dialog") === "confirm") closeDialog(true);
        else closeDialog(false);
      });
      requestAnimationFrame(function () {
        const preferred = layer.querySelector(tone === "danger" ? '[data-yk-dialog="cancel"]' : '[data-yk-dialog="confirm"]');
        if (preferred) {
          try { preferred.focus({ preventScroll: true }); } catch (err) { /* noop */ }
        }
      });
    });
  }

  function closeDialog(result) {
    if (!activeDialog) return;
    const dialog = activeDialog;
    activeDialog = null;
    if (dialog.layer && dialog.layer.parentNode) dialog.layer.parentNode.removeChild(dialog.layer);
    lockScroll("dialog", false);
    if (lastFocusedElement && typeof lastFocusedElement.focus === "function") {
      try { lastFocusedElement.focus({ preventScroll: true }); } catch (err) { /* noop */ }
    }
    lastFocusedElement = null;
    dialog.resolve(!!result);
  }

  function isDialogOpen() {
    return !!activeDialog;
  }

  /* ------------------------------------------------------------------ *
   * 方向切换底部抽屉
   * ------------------------------------------------------------------ */

  function dirCardHtml(key) {
    const dir = DIRS[key];
    const current = currentDir === key;
    const glyph = key === "gong" ? "公" : "研";
    return '<button type="button" class="yk-dir-card yk-dir-card--' + key + (current ? " is-current" : "") + '" data-yk-choose="' + key + '" aria-pressed="' + (current ? "true" : "false") + '">' +
      '<span class="yk-dir-mark" aria-hidden="true">' + glyph + "</span>" +
      '<span class="yk-dir-main"><strong>' + esc(dir.full) + "</strong><span>" + esc(dir.desc) + "</span></span>" +
      '<span class="yk-dir-check" aria-label="' + (current ? "当前方向" : "切换到该方向") + '">' + icon("check") + "</span>" +
    "</button>";
  }

  function openSwitchDrawer() {
    if (switchDrawerEl) return;
    if (!settings || !isOnboarded(settings)) return;
    if (activeDialog) closeDialog(false);
    const layer = document.createElement("div");
    layer.className = "yk-drawer-layer";
    layer.innerHTML =
      '<div class="yk-drawer-backdrop" data-yk-drawer-close></div>' +
      '<section class="yk-drawer" role="dialog" aria-modal="true" aria-labelledby="yk-switch-title">' +
        '<div class="yk-drawer-handle" aria-hidden="true"></div>' +
        '<header class="yk-drawer-head">' +
          '<div><span class="yk-drawer-eyebrow">学习方向</span><h2 id="yk-switch-title">切换备考方向</h2></div>' +
          '<button type="button" class="yk-drawer-close" data-yk-drawer-close aria-label="关闭">' + icon("close") + "</button>" +
        "</header>" +
        '<p class="yk-drawer-note">两个方向的进度、草稿与记录各自独立，切换不会丢失。</p>' +
        '<div class="yk-dir-cards">' + dirCardHtml("gong") + dirCardHtml("kao") + "</div>" +
        '<button type="button" class="yk-btn yk-btn--ghost yk-btn--block" data-yk-drawer-close>取消</button>' +
      "</section>";
    modalRoot.appendChild(layer);
    switchDrawerEl = layer;
    lockScroll("switch", true);
    layer.addEventListener("click", function (event) {
      if (event.target.closest("[data-yk-drawer-close]")) {
        closeSwitchDrawer();
        return;
      }
      const choose = event.target.closest("[data-yk-choose]");
      if (choose) chooseDirection(choose.getAttribute("data-yk-choose"));
    });
    requestAnimationFrame(function () {
      const current = layer.querySelector(".yk-dir-card.is-current") || layer.querySelector(".yk-dir-card");
      if (current) {
        try { current.focus({ preventScroll: true }); } catch (err) { /* noop */ }
      }
    });
  }

  function closeSwitchDrawer() {
    if (!switchDrawerEl) return;
    const el = switchDrawerEl;
    switchDrawerEl = null;
    if (el.parentNode) el.parentNode.removeChild(el);
    lockScroll("switch", false);
  }

  function chooseDirection(dir) {
    if (dir !== "gong" && dir !== "kao") return;
    settings = buildSettings(dir);
    persistSettings();
    const target = DIRS[dir].home;
    closeSwitchDrawer();
    if (location.hash === target) {
      renderForHash(target);
    } else {
      location.hash = target;
    }
  }

  /* ------------------------------------------------------------------ *
   * 首次启动 · 方向选择
   * ------------------------------------------------------------------ */

  function renderOnboarding() {
    return '<main class="yk-onboard">' +
      '<div class="yk-onboard-bar" aria-hidden="true"><i></i><i></i></div>' +
      '<div class="yk-onboard-inner">' +
        '<header class="yk-onboard-brand">' +
          brandMark() +
          '<span class="yk-onboard-brand-copy"><strong>豫考</strong><span>考公 · 考研 离线备考</span></span>' +
        "</header>" +
        '<section class="yk-onboard-hero">' +
          "<h1>选择你的备考方向</h1>" +
          "<p>考公与考研各自独立，进度、草稿与记录互不影响。之后可在顶部或「我的」随时切换。</p>" +
        "</section>" +
        '<div class="yk-onboard-cards">' +
          '<button type="button" class="yk-pick yk-pick--gong" data-yk-pick="gong">' +
            '<span class="yk-pick-top"><span class="yk-pick-badge">豫考 · 考公</span><span class="yk-pick-arrow" aria-hidden="true">' + icon("arrowRight") + "</span></span>" +
            '<span class="yk-pick-title">考公 · 河南省考</span>' +
            '<span class="yk-pick-desc">行测真题 5 套 · 申论真题 9 套 · 五大题型模板</span>' +
            '<span class="yk-pick-tags"><em>行测 120 题整卷</em><em>分类 600 题</em><em>申论不打分</em></span>' +
          "</button>" +
          '<button type="button" class="yk-pick yk-pick--kao" data-yk-pick="kao">' +
            '<span class="yk-pick-top"><span class="yk-pick-badge">豫考 · 考研</span><span class="yk-pick-arrow" aria-hidden="true">' + icon("arrowRight") + "</span></span>" +
            '<span class="yk-pick-title">考研 · 政治 + 英语</span>' +
            '<span class="yk-pick-desc">政治选择题 · 大纲词汇 5500 · 阅读 60 篇 · 作文模板</span>' +
            '<span class="yk-pick-tags"><em>政治刷题</em><em>背单词</em><em>阅读与作文</em></span>' +
          "</button>" +
        "</div>" +
        '<p class="yk-onboard-foot">完全离线 · 无账号 · 学习数据仅保存在本机</p>' +
      "</div>" +
    "</main>";
  }

  function showOnboarding() {
    shellView = "onboarding";
    currentDir = "gong";
    document.documentElement.removeAttribute("data-direction");
    setMetaTheme("#F7F4EF");
    document.title = "选择备考方向 · 豫考";
    if (appEl) {
      appEl.className = "yk-onboard-host";
      appEl.innerHTML = renderOnboarding();
    }
    window.scrollTo(0, 0);
  }

  function onboardPick(dir) {
    if (dir !== "gong" && dir !== "kao") return;
    settings = buildSettings(dir);
    persistSettings();
    shellView = "app";
    if (appEl) appEl.className = "";
    applyDirection(dir, false);
    const target = DIRS[dir].home;
    replaceHash(target);
    renderForHash(target);
  }

  /* ------------------------------------------------------------------ *
   * 路由分发
   * ------------------------------------------------------------------ */

  function replaceHash(hash) {
    try {
      window.history.replaceState(null, "", hash);
    } catch (err) {
      window.location.hash = hash;
    }
  }

  function renderForHash(input) {
    if (shellView !== "app") return;
    let hash = typeof input === "string" ? input : "";
    if (!hash || hash === "#" || hash === "#/") {
      const dir = settings && settings.direction === "kao" ? "kao" : "gong";
      hash = DIRS[dir].home;
      replaceHash(hash);
    }
    closeSwitchDrawer();
    if (activeDialog) closeDialog(false);

    const isKao = /^#\/kao(\/|$)/.test(hash);
    if (isKao) {
      let kaoHash = hash;
      if (kaoHash === "#/kao" || kaoHash === "#/kao/") {
        kaoHash = "#/kao/home";
        replaceHash(kaoHash);
      }
      applyDirection("kao", true);
      if (window.YKGONG && typeof window.YKGONG.leave === "function") {
        try { window.YKGONG.leave(); } catch (err) { console.warn("考公模块离开清理失败", err); }
      }
      const app = appEl;
      if (!app) return;
      if (window.YKKAO && typeof window.YKKAO.render === "function") {
        let html = "";
        try {
          html = window.YKKAO.render(kaoHash);
        } catch (err) {
          console.error("考研模块渲染失败", err);
          html = placeholderHtml("考研模块暂时无法显示", "考研模块在渲染时遇到问题。你的考研学习记录仍保存在本机，可重新加载后再试。", true);
        }
        app.innerHTML = html || "";
        document.title = "考研 · 豫考";
        if (typeof window.YKKAO.afterRender === "function") {
          try { window.YKKAO.afterRender(kaoHash, app); } catch (err) { console.error("考研模块 afterRender 失败", err); }
        }
        window.scrollTo(0, 0);
      } else {
        app.innerHTML = placeholderHtml(
          "考研模块未加载",
          "当前版本尚未集成考研模块（政治刷题、英语单词、阅读与作文模板）。你仍可使用考公方向的全部功能，考公的进度与记录不受影响。",
          false
        );
        document.title = "考研 · 豫考";
        window.scrollTo(0, 0);
      }
      return;
    }

    // 考公方向（含旧版 hash 自动重定向）
    applyDirection("gong", true);
    if (hash === "#/gong" || hash === "#/gong/" || (hash !== "#/gong" && !/^#\/gong(\/|$)/.test(hash))) {
      hash = "#/gong/home";
      replaceHash(hash);
    }
    const app = appEl;
    if (!app) return;
    if (window.YKGONG && typeof window.YKGONG.render === "function") {
      let html = "";
      try {
        html = window.YKGONG.render(hash);
      } catch (err) {
        console.error("考公模块渲染失败", err);
        html = '<main class="yk-placeholder-page"><div class="yk-ph-top"><div class="yk-brand">' + brandMark() + '<strong class="yk-brand-name">豫考</strong></div><button type="button" class="yk-switch-pill" data-yk-switch>考公 ▾</button></div><div class="yk-ph-main"><span class="yk-ph-kicker">考公 · 河南省考</span><h1>页面暂时无法显示</h1><p>渲染页面时遇到问题，你的本地记录不会因此丢失。请重新加载后再试。</p><div class="yk-ph-actions"><button type="button" class="yk-btn yk-btn--primary yk-btn--block" data-yk-gong-reload>重新加载</button></div></div></main>';
      }
      app.innerHTML = html || "";
      if (typeof window.YKGONG.afterRender === "function") {
        try { window.YKGONG.afterRender(hash, app); } catch (err) { console.error("考公模块 afterRender 失败", err); }
      }
    } else {
      app.innerHTML = '<main class="yk-placeholder-page"><div class="yk-ph-main"><span class="yk-ph-kicker">考公 · 河南省考</span><h1>考公模块未加载</h1><p>请确认 core/core.js 与 gong/gong.js 已随应用一起加载。</p></div></main>';
    }
  }

  function placeholderHtml(title, desc, withReload) {
    return '<div class="yk-placeholder-page">' +
      '<header class="yk-ph-top">' +
        '<div class="yk-brand">' + brandMark() + '<strong class="yk-brand-name">豫考</strong></div>' +
        '<button type="button" class="yk-switch-pill" data-yk-switch>考研 ' + icon("chevronDown") + "</button>" +
      "</header>" +
      '<main class="yk-ph-main">' +
        '<div class="yk-ph-icon">' + icon("book") + "</div>" +
        '<span class="yk-ph-kicker">考研 · 政治 + 英语</span>' +
        "<h1>" + esc(title) + "</h1>" +
        "<p>" + esc(desc) + "</p>" +
        '<div class="yk-ph-actions">' +
          '<a class="yk-btn yk-btn--primary yk-btn--block" href="#/gong/home">返回考公</a>' +
          (withReload ? '<button type="button" class="yk-btn yk-btn--ghost yk-btn--block" data-yk-reload>重新加载</button>' : "") +
          '<button type="button" class="yk-btn yk-btn--ghost yk-btn--block" data-yk-switch>切换学习方向</button>' +
        "</div>" +
        '<p class="yk-ph-foot">完全离线 · 学习记录仅保存在本机</p>' +
      "</main>" +
    "</div>";
  }

  /* ------------------------------------------------------------------ *
   * 全局事件
   * ------------------------------------------------------------------ */

  function trapFocus(event, container) {
    const focusable = Array.prototype.slice.call(container.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')).filter(function (el) {
      return !el.disabled && el.offsetParent !== null;
    });
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function bindGlobalEvents() {
    // 捕获阶段处理方向切换按钮，避免被内层模块的事件处理器消费
    document.addEventListener("click", function (event) {
      const target = event.target instanceof Element ? event.target.closest("[data-yk-switch]") : null;
      if (!target) return;
      if (!settings || !isOnboarded(settings)) return;
      event.preventDefault();
      event.stopPropagation();
      openSwitchDrawer();
    }, true);

    document.addEventListener("click", function (event) {
      if (!(event.target instanceof Element)) return;
      const reload = event.target.closest("[data-yk-reload], [data-yk-gong-reload]");
      if (reload) {
        event.preventDefault();
        window.location.reload();
        return;
      }
      if (shellView !== "app") {
        const pick = event.target.closest("[data-yk-pick]");
        if (pick) {
          event.preventDefault();
          onboardPick(pick.getAttribute("data-yk-pick"));
        }
      }
    });

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        if (switchDrawerEl) {
          event.preventDefault();
          closeSwitchDrawer();
          return;
        }
        if (activeDialog) {
          event.preventDefault();
          closeDialog(false);
          return;
        }
      }
      if (event.key === "Tab") {
        const container = switchDrawerEl || (activeDialog && activeDialog.layer);
        if (container) trapFocus(event, container);
      }
    });

    window.addEventListener("hashchange", function () {
      if (shellView !== "app") return;
      if (!settings || !isOnboarded(settings)) return;
      renderForHash(window.location.hash || "");
    });
  }

  function boot() {
    bindGlobalEvents();
    settings = readSettings();
    if (!isOnboarded(settings)) {
      settings = null;
      showOnboarding();
      return;
    }
    shellView = "app";
    renderForHash(window.location.hash || "");
  }

  /* ------------------------------------------------------------------ *
   * 对外接口
   * ------------------------------------------------------------------ */

  window.YK = {
    version: "2.0",
    esc: esc,
    icon: icon,
    brandMark: brandMark,
    toast: toast,
    openDialog: openDialog,
    closeDialog: closeDialog,
    isDialogOpen: isDialogOpen,
    lockScroll: lockScroll,
    openSwitch: openSwitchDrawer,
    getDirection: function () { return currentDir; },
    route: function () { renderForHash(window.location.hash || ""); },
    settingsKey: SETTINGS_KEY
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
