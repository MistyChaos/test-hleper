/*
 * 豫考 V2.0 · 考研方向（kao_v2）主逻辑
 * 暴露：window.YKKAO = { render(hash), afterRender(hash, root) }
 * 独立开发页：window.YKKAO_STANDALONE = true 时自启动（hashchange + 渲染到 #app）
 * 说明：内部工具（toast / 弹层 / 存储 / 转义）全部自带，不依赖壳；样式统一 .k- 前缀；颜色全部用 tokens.css 变量。
 */
(function () {
  "use strict";

  var STANDALONE = !!window.YKKAO_STANDALONE;

  var KEY_POL = "yukao_kao_politics_v1";
  var KEY_VOC = "yukao_kao_vocab_v1";
  var KEY_RD = "yukao_kao_readings_v1";
  var STORE_KEYS = { politics: KEY_POL, vocab: KEY_VOC, readings: KEY_RD };
  var INTERVALS = [0, 1, 2, 4, 7]; // 盒 0–4 对应间隔（天）；盒 4 再答对 → 15 天并标记已掌握
  var READING_TOTAL = 60;

  var storeCache = { politics: null, vocab: null, readings: null };
  var pendingSaves = {};
  var notices = [];
  var activeCleanups = [];
  var lastAfterHash = null;
  var toastTimer = null;
  var confirmCtx = null;
  var overlayKind = ""; // "" | "center" | "sheet" | "toolbar"
  var overlayOnClose = null;
  var readerState = null;
  var pendingSelection = null;
  var glossCtx = null;
  var redoSheet = null;
  var examSheet = null;
  var noteCtx = null;
  var submittingExam = false;
  var wrongFilters = { tab: "pending", module: "all", source: "all", kind: "all" };
  var readingFilters = { difficulty: "all", topic: "all", status: "all" };
  var wordListFilter = "all";
  var dataCaches = {};

  /* =========================================================
   * 1. 通用工具
   * ========================================================= */
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function stripTags(html) {
    return String(html == null ? "" : html).replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
  }
  function truncate(s, n) {
    s = String(s == null ? "" : s);
    return s.length > n ? s.slice(0, n - 1) + "…" : s;
  }
  function pad2(n) { return n < 10 ? "0" + n : "" + n; }
  function dateStr(d) { d = d || new Date(); return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()); }
  function todayStr() { return dateStr(new Date()); }
  function parseDateStr(s) {
    var p = String(s || "").split("-");
    if (p.length < 3) return new Date();
    return new Date(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10));
  }
  function addDaysStr(base, n) {
    var d = parseDateStr(base);
    d.setDate(d.getDate() + n);
    return dateStr(d);
  }
  function fmtTime(ts) {
    if (!ts) return "";
    var d = new Date(ts);
    return pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()) + " " + pad2(d.getHours()) + ":" + pad2(d.getMinutes());
  }
  function fmtFullTime(ts) {
    if (!ts) return "";
    var d = new Date(ts);
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()) + " " + pad2(d.getHours()) + ":" + pad2(d.getMinutes());
  }
  function fmtClock(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    var m = Math.floor(sec / 60), s = sec % 60;
    return pad2(m) + ":" + pad2(s);
  }
  function fmtDuration(sec) {
    sec = Math.max(0, Math.round(sec || 0));
    if (sec < 60) return sec + " 秒";
    var m = Math.floor(sec / 60), s = sec % 60;
    return s ? m + " 分 " + s + " 秒" : m + " 分钟";
  }
  function fmtMinutes(sec) {
    sec = Math.max(0, Math.round(sec || 0));
    if (sec <= 0) return "0 分钟";
    if (sec < 60) return "<1 分钟";
    return Math.round(sec / 60) + " 分钟";
  }
  function greeting() {
    var h = new Date().getHours();
    if (h < 5) return "夜深了，注意休息";
    if (h < 11) return "早上好，按计划前进";
    if (h < 13) return "中午好，按计划前进";
    if (h < 18) return "下午好，按计划前进";
    return "晚上好，按计划前进";
  }
  function todayLabel() {
    var d = new Date();
    var wd = ["日", "一", "二", "三", "四", "五", "六"][d.getDay()];
    return (d.getMonth() + 1) + "月" + d.getDate() + "日 · 周" + wd;
  }
  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function uid(prefix) {
    return (prefix || "id") + "-" + Date.now().toString(36) + "-" + Math.floor(Math.random() * 1e6).toString(36);
  }
  function ic(name, size) {
    var s = size || 24;
    var open = '<svg class="k-ic" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
    var paths = {
      home: '<path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z"/>',
      politics: '<path d="M5 4h10.5L19 7.5V20H5z"/><path d="M9 10h6M9 14h6M9 17h3"/>',
      english: '<path d="M4 6c2.6-1 5.2-1 8 0v13c-2.8-1-5.4-1-8 0z"/><path d="M20 6c-2.6-1-5.2-1-8 0v13c2.8-1 5.4-1 8 0z"/>',
      me: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c.8-3.5 3.6-5.5 7-5.5s6.2 2 7 5.5"/>',
      back: '<path d="M15 5l-7 7 7 7"/>',
      next: '<path d="M9 5l7 7-7 7"/>',
      check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
      x: '<path d="M6 6l12 12M18 6L6 18"/>',
      clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
      volume: '<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
      pen: '<path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z"/><path d="M14.5 6.5l3 3"/>',
      trash: '<path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13"/><path d="M10 11v5M14 11v5"/>',
      copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2.2"/><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5"/>',
      book: '<path d="M5 4h10.5L19 7.5V20H5z"/><path d="M9 10h6M9 14h6"/>',
      bookmark: '<path d="M6 4h12v16l-6-4-6 4z"/>',
      edit: '<path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z"/>',
      note: '<path d="M5 4h14v12l-4 4H5z"/><path d="M9 9h6M9 13h4"/>',
      flag: '<path d="M6 21V4M6 5h11l-2.5 4L17 13H6"/>',
      grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>',
      info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.8v.4"/>',
      arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
      spark: '<path d="M12 3l2.2 6.3L20.5 12l-6.3 2.7L12 21l-2.2-6.3L3.5 12l6.3-2.7z"/>',
      bookopen: '<path d="M4 6c2.6-1 5.2-1 8 0v13c-2.8-1-5.4-1-8 0z"/><path d="M20 6c-2.6-1-5.2-1-8 0v13c2.8-1 5.4-1 8 0z"/>'
    };
    return open + (paths[name] || paths.info) + "</svg>";
  }

  /* ---------- Toast / 通知队列 ---------- */
  function notice(msg) { notices.push(msg); }
  function flushNotices() {
    if (!notices.length) return;
    var list = notices.slice();
    notices = [];
    // 依次展示（后一条覆盖前一条，稍作延迟让恢复类提示可见）
    if (list.length === 1) { toast(list[0]); return; }
    var delay = 0;
    list.forEach(function (m) {
      setTimeout(function () { toast(m); }, delay);
      delay += 1600;
    });
  }
  function layerEl() {
    var app = document.querySelector(".k-app");
    return app ? app.querySelector("[data-k-layer]") : null;
  }
  function toast(msg) {
    var layer = layerEl();
    if (!layer) return;
    var old = layer.querySelector(".k-toast");
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var el = document.createElement("div");
    el.className = "k-toast";
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    el.textContent = msg;
    layer.appendChild(el);
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 2000);
  }

  /* ---------- 复制（clipboard 不可用时 execCommand 兜底） ---------- */
  function copyText(text) {
    function fallback() {
      try {
        var ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "readonly");
        ta.style.position = "fixed";
        ta.style.top = "-1000px";
        ta.style.left = "0";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        ta.setSelectionRange(0, text.length);
        var ok = false;
        try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
        document.body.removeChild(ta);
        if (ok) toast("已复制");
        else toast("复制失败，请长按选择复制");
      } catch (e2) {
        toast("复制失败，请长按选择复制");
      }
    }
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        navigator.clipboard.writeText(text).then(function () { toast("已复制"); }, fallback);
      } else {
        fallback();
      }
    } catch (e) {
      fallback();
    }
  }

  /* =========================================================
   * 2. 存储（主键 + _backup；防抖写入；损坏恢复）
   * ========================================================= */
  function storageGet(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
  function storageSet(key, val) { try { localStorage.setItem(key, val); return true; } catch (e) { return false; } }
  function storageRemove(key) { try { localStorage.removeItem(key); } catch (e) {} }

  function defaultPoliticsStore() {
    return {
      version: 1,
      practiceSel: { moduleId: "all", kind: "mixed", size: 10 },
      practice: null,
      lastPracticeResult: null,
      redo: null,
      lastRedoResult: null,
      exam: null,
      history: [],
      wrong: {},
      fav: [],
      stats: { totalAnswered: 0, totalCorrect: 0, byModule: {} },
      daily: {}
    };
  }
  function defaultVocabStore() {
    return {
      version: 1,
      goal: 30,
      words: {},
      today: { date: todayStr(), newCount: 0, reviewCount: 0 },
      daily: {},
      session: null,
      completedDate: null,
      lastSummary: null
    };
  }
  function defaultReadingsStore() {
    return {
      version: 1,
      read: {},
      annotations: {},
      fontSize: 1,
      termHints: true,
      translationOpen: false,
      lastId: null,
      daily: {}
    };
  }

  function hydrateStore(name, data) {
    if (name === "politics") {
      var dp = defaultPoliticsStore();
      if (!data || typeof data !== "object") data = dp;
      if (!data.practiceSel || typeof data.practiceSel !== "object") data.practiceSel = dp.practiceSel;
      if (typeof data.practiceSel.moduleId !== "string") data.practiceSel.moduleId = "all";
      if (["mixed", "single", "multiple"].indexOf(data.practiceSel.kind) < 0) data.practiceSel.kind = "mixed";
      if ([10, 20, 0].indexOf(data.practiceSel.size) < 0) data.practiceSel.size = 10;
      if (!data.wrong || typeof data.wrong !== "object") data.wrong = {};
      if (!Array.isArray(data.fav)) data.fav = [];
      if (!Array.isArray(data.history)) data.history = [];
      if (!data.stats || typeof data.stats !== "object") data.stats = dp.stats;
      if (typeof data.stats.totalAnswered !== "number") data.stats.totalAnswered = 0;
      if (typeof data.stats.totalCorrect !== "number") data.stats.totalCorrect = 0;
      if (!data.stats.byModule || typeof data.stats.byModule !== "object") data.stats.byModule = {};
      if (!data.daily || typeof data.daily !== "object") data.daily = {};
      if (data.practice === undefined) data.practice = null;
      if (data.redo === undefined) data.redo = null;
      if (data.exam === undefined) data.exam = null;
      return data;
    }
    if (name === "vocab") {
      var dv = defaultVocabStore();
      if (!data || typeof data !== "object") data = dv;
      var opts = [20, 30, 50];
      if (opts.indexOf(data.goal) < 0) data.goal = 30;
      if (!data.words || typeof data.words !== "object") data.words = {};
      if (!data.today || typeof data.today !== "object") data.today = { date: todayStr(), newCount: 0, reviewCount: 0 };
      if (typeof data.today.newCount !== "number") data.today.newCount = 0;
      if (typeof data.today.reviewCount !== "number") data.today.reviewCount = 0;
      if (!data.daily || typeof data.daily !== "object") data.daily = {};
      if (data.session === undefined) data.session = null;
      if (data.completedDate === undefined) data.completedDate = null;
      if (data.lastSummary === undefined) data.lastSummary = null;
      return data;
    }
    if (name === "readings") {
      var dr = defaultReadingsStore();
      if (!data || typeof data !== "object") data = dr;
      if (!data.read || typeof data.read !== "object") data.read = {};
      if (!data.annotations || typeof data.annotations !== "object") data.annotations = {};
      if ([0, 1, 2].indexOf(data.fontSize) < 0) data.fontSize = 1;
      if (typeof data.termHints !== "boolean") data.termHints = true;
      if (typeof data.translationOpen !== "boolean") data.translationOpen = false;
      if (data.lastId === undefined) data.lastId = null;
      if (!data.daily || typeof data.daily !== "object") data.daily = {};
      return data;
    }
    return data || {};
  }

  function loadStore(name) {
    if (storeCache[name]) return storeCache[name];
    var key = STORE_KEYS[name];
    var bkey = key + "_backup";
    var raw = storageGet(key);
    var braw = storageGet(bkey);
    var data = null;
    var hadRaw = raw !== null && raw !== "";
    var hadBraw = braw !== null && braw !== "";
    if (hadRaw) {
      try {
        var p = JSON.parse(raw);
        if (p && typeof p === "object" && !Array.isArray(p)) data = p;
      } catch (e) { data = null; }
    }
    if (!data) {
      var bdata = null;
      if (hadBraw) {
        try {
          var bp = JSON.parse(braw);
          if (bp && typeof bp === "object" && !Array.isArray(bp)) bdata = bp;
        } catch (e2) { bdata = null; }
      }
      if (bdata) {
        data = bdata;
        storageSet(key, JSON.stringify(data));
        notice("数据已从备份恢复");
      } else if (hadRaw || hadBraw) {
        data = hydrateStore(name, null);
        storageSet(key, JSON.stringify(data));
        storageSet(bkey, JSON.stringify(data));
        notice("数据异常，已重置");
      } else {
        data = hydrateStore(name, null);
      }
    }
    data = hydrateStore(name, data);
    storeCache[name] = data;
    return data;
  }
  function getPoliticsStore() { return loadStore("politics"); }
  function getVocabStore() { return loadStore("vocab"); }
  function getReadingsStore() { return loadStore("readings"); }

  function flushStore(name) {
    var p = pendingSaves[name];
    if (!p) return;
    if (p.timer) { clearTimeout(p.timer); p.timer = null; }
    delete pendingSaves[name];
    try {
      var json = JSON.stringify(p.data);
      storageSet(p.key, json);
      storageSet(p.key + "_backup", json);
    } catch (e) {}
  }
  function saveStore(name, immediate) {
    var data = storeCache[name];
    if (!data) return;
    var key = STORE_KEYS[name];
    if (pendingSaves[name] && pendingSaves[name].timer) clearTimeout(pendingSaves[name].timer);
    pendingSaves[name] = { key: key, data: data, timer: null };
    if (immediate) {
      flushStore(name);
    } else {
      pendingSaves[name].timer = setTimeout(function () { flushStore(name); }, 140);
    }
  }
  function flushAllStores() {
    Object.keys(pendingSaves).forEach(function (k) { flushStore(k); });
  }
  function clearKaoStorage() {
    Object.keys(pendingSaves).forEach(function (k) {
      if (pendingSaves[k] && pendingSaves[k].timer) clearTimeout(pendingSaves[k].timer);
    });
    pendingSaves = {};
    var keys = [];
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf("yukao_kao_") === 0) keys.push(k);
      }
    } catch (e) {}
    keys.forEach(storageRemove);
    storeCache = { politics: null, vocab: null, readings: null };
    readerState = null;
    pendingSelection = null;
    notices = [];
  }

  /* =========================================================
   * 3. 数据访问（缺失时返回 null，不抛异常）
   * ========================================================= */
  function getPoliticsData() {
    var raw = window.KAO_POLITICS;
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.questions) || !Array.isArray(raw.modules)) return null;
    if (dataCaches.polRaw === raw) return dataCaches.pol;
    var qMap = {}, modMap = {};
    raw.modules.forEach(function (m) { modMap[m.id] = m; });
    raw.questions.forEach(function (q) { if (q && q.id) qMap[q.id] = q; });
    var papers = Array.isArray(raw.papers) ? raw.papers.slice().sort(function (a, b) { return (b.year || 0) - (a.year || 0); }) : [];
    var info = { raw: raw, modules: raw.modules, modMap: modMap, questions: raw.questions, qMap: qMap, papers: papers };
    dataCaches.polRaw = raw; dataCaches.pol = info;
    return info;
  }
  function getVocabData() {
    var raw = window.KAO_VOCAB;
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.words) || !raw.words.length) return null;
    if (dataCaches.vocRaw === raw) return dataCaches.voc;
    var byId = {}, words = raw.words.filter(function (w) { return w && w.id && w.word; });
    words.forEach(function (w) { byId[w.id] = w; });
    var lists = Array.isArray(raw.lists) && raw.lists.length
      ? raw.lists.map(function (l) { return { id: l.id, name: l.name || l.id, wordIds: (l.wordIds || []).filter(function (id) { return !!byId[id]; }) }; })
      : [{ id: "list-all", name: "全部词汇", wordIds: words.map(function (w) { return w.id; }) }];
    var info = { raw: raw, words: words, byId: byId, lists: lists, goalOptions: raw.dailyGoalOptions && raw.dailyGoalOptions.length ? raw.dailyGoalOptions : [20, 30, 50] };
    dataCaches.vocRaw = raw; dataCaches.voc = info;
    return info;
  }
  function getReadingsData() {
    var raw = window.KAO_READINGS;
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.readings) || !raw.readings.length) return null;
    if (dataCaches.rdRaw === raw) return dataCaches.rd;
    var byId = {}, list = raw.readings.filter(function (r) { return r && r.id; });
    list.forEach(function (r) { byId[r.id] = r; });
    var topicOrder = ["经济", "科技", "社会", "教育", "环境", "心理", "文化", "健康"];
    var topics = [];
    list.forEach(function (r) { if (r.topic && topics.indexOf(r.topic) < 0) topics.push(r.topic); });
    topics.sort(function (a, b) {
      var ia = topicOrder.indexOf(a), ib = topicOrder.indexOf(b);
      if (ia < 0) ia = 99; if (ib < 0) ib = 99;
      return ia - ib;
    });
    var info = { raw: raw, readings: list, byId: byId, topics: topics };
    dataCaches.rdRaw = raw; dataCaches.rd = info;
    return info;
  }
  function getWritingData() {
    var raw = window.KAO_WRITING;
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.groups) || !raw.groups.length) return null;
    if (dataCaches.wRaw === raw) return dataCaches.w;
    var gMap = {}, itemsMap = {};
    raw.groups.forEach(function (g) {
      if (!g || !g.id) return;
      gMap[g.id] = g;
      itemsMap[g.id] = {};
      (g.items || []).forEach(function (it) { if (it && it.id) itemsMap[g.id][it.id] = it; });
    });
    var info = { raw: raw, groups: raw.groups, groupMap: gMap, itemsMap: itemsMap };
    dataCaches.wRaw = raw; dataCaches.w = info;
    return info;
  }

  /* =========================================================
   * 4. 政治：判分与数据逻辑
   * ========================================================= */
  var LETTERS = ["A", "B", "C", "D"];
  function modShort(data, moduleId) {
    if (data && data.modMap && data.modMap[moduleId]) return data.modMap[moduleId].short || data.modMap[moduleId].name || moduleId;
    var fallback = { mayuan: "马原", xixiang: "习思想", maozhongte: "毛中特", shigang: "史纲", sixiu: "思修法治", shizheng: "时政" };
    return fallback[moduleId] || moduleId || "政治";
  }
  function qPoints(q) { return q.kind === "multiple" ? 2 : 1; }
  function qKindText(q) { return q.kind === "multiple" ? "多选" : "单选"; }
  function qSourceText(q) { return (q.source || (q.sourceNote && q.sourceNote.indexOf("真题") >= 0 ? "真题" : "原创")) || "原创"; }
  function qSourceLine(q) {
    var src = qSourceText(q);
    if (src === "真题") return "真题 · " + (q.year || "") + (q.number ? " · 第 " + q.number + " 题" : "");
    return "原创 · " + (q.year || "");
  }
  function choiceLetters(choice, q) {
    if (choice == null) return "未答";
    if (q && q.kind === "multiple") {
      if (!Array.isArray(choice) || !choice.length) return "未答";
      return choice.slice().sort(function (a, b) { return a - b; }).map(function (i) { return LETTERS[i] || "?"; }).join("");
    }
    if (typeof choice === "number" && choice >= 0 && choice <= 3) return LETTERS[choice];
    return "未答";
  }
  function answerLetters(q) {
    if (q.kind === "multiple") return (q.answer || []).slice().sort(function (a, b) { return a - b; }).map(function (i) { return LETTERS[i]; }).join("");
    return LETTERS[q.answer] || "?";
  }
  function isCorrectChoice(q, choice) {
    if (q.kind === "multiple") {
      if (!Array.isArray(choice) || !Array.isArray(q.answer)) return false;
      var a = choice.slice().sort(function (x, y) { return x - y; });
      var b = q.answer.slice().sort(function (x, y) { return x - y; });
      if (a.length !== b.length) return false;
      for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
      return true;
    }
    return choice === q.answer;
  }
  function isAnsweredChoice(q, choice) {
    if (choice == null) return false;
    if (q.kind === "multiple") return Array.isArray(choice) && choice.length > 0;
    return typeof choice === "number" && choice >= 0 && choice <= 3;
  }
  function wrongPendingList(store, data) {
    var out = [];
    Object.keys(store.wrong || {}).forEach(function (qid) {
      var w = store.wrong[qid];
      if (w && !w.corrected && data.qMap[qid]) out.push({ qid: qid, q: data.qMap[qid], w: w });
    });
    out.sort(function (a, b) { return (b.w.count || 0) - (a.w.count || 0) || (b.w.lastWrongAt || 0) - (a.w.lastWrongAt || 0); });
    return out;
  }
  function wrongPendingCount() {
    var data = getPoliticsData();
    if (!data) return 0;
    var store = getPoliticsStore();
    var n = 0;
    Object.keys(store.wrong || {}).forEach(function (qid) {
      var w = store.wrong[qid];
      if (w && !w.corrected && data.qMap[qid]) n++;
    });
    return n;
  }
  function bumpDaily(store, key, field, n) {
    var d = todayStr();
    if (!store.daily) store.daily = {};
    if (!store.daily[d]) store.daily[d] = { answered: 0, correct: 0 };
    store.daily[d][field] = (store.daily[d][field] || 0) + (n == null ? 1 : n);
  }
  function bumpModuleStat(store, q, correct) {
    if (!store.stats) store.stats = { totalAnswered: 0, totalCorrect: 0, byModule: {} };
    if (!store.stats.byModule) store.stats.byModule = {};
    var m = store.stats.byModule[q.moduleId] || { answered: 0, correct: 0 };
    m.answered += 1; if (correct) m.correct += 1;
    store.stats.byModule[q.moduleId] = m;
  }
  /* 普通刷题 / 真题答错 → 收集进错题本 */
  function collectWrong(store, q, choice) {
    if (!store.wrong) store.wrong = {};
    var now = Date.now();
    var cls = choiceLetters(choice, q);
    var rec = store.wrong[q.id];
    if (!rec) {
      store.wrong[q.id] = { count: 1, lastWrongAt: now, lastWrongChoice: cls, rightCount: 0, corrected: false, correctedAt: null };
    } else {
      rec.count = (rec.count || 0) + 1;
      rec.lastWrongAt = now;
      rec.lastWrongChoice = cls;
      if (rec.corrected) {
        // 已订正题目再次答错：重新打开，需重新累计
        rec.corrected = false;
        rec.rightCount = 0;
        rec.correctedAt = null;
      }
    }
  }
  /* 记录一次已判分作答（专项刷题 / 错题重做） */
  function recordPracticeAnswer(store, q, choice, correct, mode) {
    bumpModuleStat(store, q, correct);
    store.stats.totalAnswered = (store.stats.totalAnswered || 0) + 1;
    if (correct) store.stats.totalCorrect = (store.stats.totalCorrect || 0) + 1;
    bumpDaily(store, "answered", "answered", 1);
    if (correct) bumpDaily(store, "correct", "correct", 1);
    if (mode === "redo") {
      if (!store.wrong) store.wrong = {};
      var rec = store.wrong[q.id];
      if (!rec) {
        rec = store.wrong[q.id] = { count: 0, lastWrongAt: Date.now(), lastWrongChoice: "", rightCount: 0, corrected: false, correctedAt: null };
      }
      if (correct) {
        rec.rightCount = (rec.rightCount || 0) + 1;
        if (rec.rightCount >= 2 && !rec.corrected) {
          rec.corrected = true;
          rec.correctedAt = Date.now();
        }
      } else {
        rec.count = (rec.count || 0) + 1;
        rec.lastWrongAt = Date.now();
        rec.lastWrongChoice = choiceLetters(choice, q);
        // 已对次数保留
      }
      return;
    }
    if (!correct) collectWrong(store, q, choice);
  }
  function practiceTitle(data, moduleId, kind) {
    var m = moduleId === "all" ? "全部模块" : modShort(data, moduleId);
    return m + " · 专项刷题";
  }
  function createPracticeSession(data, sel) {
    var store = getPoliticsStore();
    var pool = data.questions.filter(function (q) {
      if (sel.moduleId !== "all" && q.moduleId !== sel.moduleId) return false;
      if (sel.kind === "single" && q.kind !== "single") return false;
      if (sel.kind === "multiple" && q.kind !== "multiple") return false;
      return true;
    });
    if (!pool.length) return false;
    var size = sel.size === 0 ? pool.length : Math.min(sel.size, pool.length);
    var qids = shuffle(pool.map(function (q) { return q.id; })).slice(0, size);
    store.practice = {
      id: uid("pr"),
      mode: "practice",
      createdAt: Date.now(),
      moduleId: sel.moduleId,
      kind: sel.kind,
      size: sel.size,
      title: practiceTitle(data, sel.moduleId, sel.kind),
      qids: qids,
      index: 0,
      answers: {},
      pending: []
    };
    store.practiceSel = { moduleId: sel.moduleId, kind: sel.kind, size: sel.size };
    saveStore("politics", true);
    return true;
  }
  function createRedoSession(qids, title) {
    var data = getPoliticsData();
    if (!data) return false;
    var valid = qids.filter(function (id) { return !!data.qMap[id]; });
    if (!valid.length) return false;
    var store = getPoliticsStore();
    store.redo = {
      id: uid("rd"),
      mode: "redo",
      createdAt: Date.now(),
      title: title || "错题重做",
      qids: shuffle(valid),
      index: 0,
      answers: {},
      pending: []
    };
    saveStore("politics", true);
    return true;
  }
  function finishPracticeSession(store, session, data) {
    var total = session.qids.length, correct = 0;
    var single = { total: 0, correct: 0 }, multiple = { total: 0, correct: 0 };
    var wrongQids = [];
    session.qids.forEach(function (qid) {
      var q = data.qMap[qid]; if (!q) return;
      var a = session.answers[qid];
      var ok = !!(a && a.correct);
      if (q.kind === "multiple") { multiple.total++; if (ok) multiple.correct++; } else { single.total++; if (ok) single.correct++; }
      if (ok) correct++; else wrongQids.push(qid);
    });
    var res = {
      id: uid("res"), type: "practice", at: Date.now(), title: session.title,
      moduleId: session.moduleId, kind: session.kind, size: session.size,
      total: total, correct: correct, single: single, multiple: multiple, wrongQids: wrongQids
    };
    store.lastPracticeResult = res;
    store.practice = null;
    store.history.unshift({ id: res.id, type: "practice", at: res.at, title: session.title, total: total, correct: correct, moduleId: session.moduleId });
    if (store.history.length > 120) store.history.length = 120;
    saveStore("politics", true);
    return res;
  }
  function finishRedoSession(store, session, data) {
    var total = session.qids.length, correct = 0, newlyCorrected = 0;
    var wrongQids = [], correctedQids = [];
    session.qids.forEach(function (qid) {
      var q = data.qMap[qid]; if (!q) return;
      var a = session.answers[qid];
      if (a && a.correct) correct++; else wrongQids.push(qid);
      var w = store.wrong[qid];
      if (w && w.corrected) { newlyCorrected++; correctedQids.push(qid); }
    });
    var res = {
      id: uid("res"), type: "redo", at: Date.now(), title: "错题重做",
      total: total, correct: correct, newlyCorrected: newlyCorrected,
      stillPending: total - newlyCorrected, wrongQids: wrongQids, correctedQids: correctedQids
    };
    store.lastRedoResult = res;
    store.redo = null;
    store.history.unshift({ id: res.id, type: "redo", at: res.at, title: "错题重做", total: total, correct: correct, corrected: newlyCorrected });
    if (store.history.length > 120) store.history.length = 120;
    saveStore("politics", true);
    return res;
  }
  function examPaper(data, paperId) {
    if (!data) return null;
    for (var i = 0; i < data.papers.length; i++) if (data.papers[i].id === paperId) return data.papers[i];
    return null;
  }
  function examAnsweredCount(data, session) {
    if (!data || !session) return 0;
    var n = 0;
    Object.keys(session.answers || {}).forEach(function (qid) {
      var q = data.qMap[qid];
      if (q && isAnsweredChoice(q, session.answers[qid])) n++;
    });
    return n;
  }
  function startExamSession(data, paper, mode) {
    var store = getPoliticsStore();
    var now = Date.now();
    var minutes = paper.minutes || 60;
    store.exam = {
      id: uid("ex"),
      paperId: paper.id,
      year: paper.year,
      title: paper.title,
      mode: mode === "untimed" ? "untimed" : "timed",
      minutes: minutes,
      startedAt: now,
      deadlineAt: mode === "untimed" ? null : now + minutes * 60000,
      answers: {},
      index: 0
    };
    saveStore("politics", true);
  }
  function examBestMap(store) {
    var map = {};
    (store.history || []).forEach(function (h) {
      if (h && h.type === "exam" && h.paperId) {
        if (map[h.paperId] == null || (h.score || 0) > map[h.paperId]) map[h.paperId] = h.score || 0;
      }
    });
    return map;
  }
  function examLastReport(store, paperId) {
    for (var i = 0; i < (store.history || []).length; i++) {
      var h = store.history[i];
      if (h && h.type === "exam" && h.paperId === paperId) return h;
    }
    return null;
  }
  function submitExam(auto) {
    if (submittingExam) return;
    var data = getPoliticsData();
    var store = getPoliticsStore();
    var ex = store.exam;
    if (!ex) return;
    var paper = examPaper(data, ex.paperId);
    if (!data || !paper) {
      store.exam = null; saveStore("politics", true);
      notice("试卷数据缺失，已结束本次考试");
      location.hash = "#/kao/politics/papers";
      return;
    }
    submittingExam = true;
    var now = Date.now();
    var qids = (paper.questionIds || []).filter(function (id) { return !!data.qMap[id]; });
    var score = 0, correctCount = 0, answeredCount = 0;
    var single = { total: 0, correct: 0 }, multiple = { total: 0, correct: 0 };
    var modTotals = {}, modCorrect = {}, modOrder = [];
    var details = [];
    qids.forEach(function (qid) {
      var q = data.qMap[qid];
      var choice = ex.answers ? ex.answers[qid] : undefined;
      var answered = isAnsweredChoice(q, choice);
      var ok = answered && isCorrectChoice(q, choice);
      var pts = qPoints(q);
      if (q.kind === "multiple") { multiple.total++; if (ok) multiple.correct++; } else { single.total++; if (ok) single.correct++; }
      if (modTotals[q.moduleId] == null) { modTotals[q.moduleId] = 0; modCorrect[q.moduleId] = 0; modOrder.push(q.moduleId); }
      modTotals[q.moduleId]++;
      if (answered) {
        answeredCount++;
        bumpModuleStat(store, q, ok);
        if (ok) { correctCount++; modCorrect[q.moduleId]++; score += pts; } else { collectWrong(store, q, choice); }
      }
      if (ok) score += 0;
      details.push({ qid: qid, choice: answered ? choice : null, correct: ok, answered: answered });
    });
    if (answeredCount > 0) {
      store.stats.totalAnswered = (store.stats.totalAnswered || 0) + answeredCount;
      store.stats.totalCorrect = (store.stats.totalCorrect || 0) + correctCount;
      bumpDaily(store, "answered", "answered", answeredCount);
      bumpDaily(store, "correct", "correct", correctCount);
    }
    var elapsedMs = Math.max(0, now - (ex.startedAt || now));
    if (ex.mode === "timed") elapsedMs = Math.min(elapsedMs, (ex.minutes || 60) * 60000);
    var modules = modOrder.map(function (mid) {
      return { id: mid, short: modShort(data, mid), total: modTotals[mid], correct: modCorrect[mid] };
    });
    var rec = {
      id: uid("exam"),
      type: "exam",
      paperId: paper.id,
      year: paper.year,
      title: paper.title,
      mode: ex.mode,
      minutes: ex.minutes || 60,
      at: now,
      startedAt: ex.startedAt,
      elapsedMs: elapsedMs,
      score: score,
      fullScore: paper.fullScore || 50,
      total: qids.length,
      answered: answeredCount,
      correct: correctCount,
      single: single,
      multiple: multiple,
      modules: modules,
      questionIds: qids,
      details: details
    };
    store.history.unshift(rec);
    if (store.history.length > 120) store.history.length = 120;
    store.exam = null;
    saveStore("politics", true);
    if (auto) notice("考试时间到，已自动交卷");
    location.hash = "#/kao/politics/exam/report/" + encodeURIComponent(rec.id);
  }
  function historyLabel(h) {
    if (!h) return "";
    if (h.type === "exam") return (h.title || "真题").replace(/年考研政治真题（选择题）/, " 真题") + " " + (h.score || 0) + "/" + (h.fullScore || 50) + " 分";
    if (h.type === "redo") return "错题重做 " + (h.correct || 0) + "/" + (h.total || 0) + (h.corrected ? " · 订正 " + h.corrected + " 题" : "");
    return (h.title || "专项刷题") + " " + (h.correct || 0) + "/" + (h.total || 0) + " 正确";
  }
  function historyTimeLabel(h) {
    if (h.type === "exam") {
      return (h.mode === "timed" ? "限时 " + (h.minutes || 60) + " 分钟" : "不限时") + " · 用时 " + fmtClock((h.elapsedMs || 0) / 1000);
    }
    return fmtTime(h.at);
  }

  /* =========================================================
   * 5. 单词：日期、队列与 Leitner 逻辑
   * ========================================================= */
  function ensureVocabDay(store) {
    var today = todayStr();
    var changed = false;
    if (!store.today || store.today.date !== today) {
      store.today = { date: today, newCount: 0, reviewCount: 0 };
      changed = true;
      if (store.session && store.session.date !== today) { store.session = null; }
      if (store.completedDate && store.completedDate !== today) { store.completedDate = null; }
    }
    if (!store.daily) { store.daily = {}; changed = true; }
    if (changed) saveStore("vocab");
    return changed;
  }
  function vocabWordState(store, id) {
    var rec = store.words[id];
    if (!rec) return { seen: false, mastered: false, box: 0, due: null, status: "new" };
    var st = "learning";
    if (rec.mastered) st = "mastered";
    else if (!rec.seen) st = "new";
    return { seen: !!rec.seen, mastered: !!rec.mastered, box: rec.box || 0, due: rec.due || null, status: st, raw: rec };
  }
  function vocabOverview() {
    var data = getVocabData();
    if (!data) return null;
    var store = getVocabStore();
    ensureVocabDay(store);
    var today = todayStr();
    var seen = 0, mastered = 0, dueIds = [], unseenIds = [];
    data.words.forEach(function (w) {
      var s = vocabWordState(store, w.id);
      if (s.seen) {
        seen++;
        if (s.mastered) mastered++;
        else if (s.due && s.due <= today && (!s.raw.lastDay || s.raw.lastDay !== today)) dueIds.push(w.id);
      } else {
        unseenIds.push(w.id);
      }
    });
    var goal = store.goal || 30;
    var todayNew = store.today.newCount || 0;
    var todayReview = store.today.reviewCount || 0;
    var remainingNew = Math.max(0, goal - todayNew);
    var completedToday = store.completedDate === today;
    var hasSession = !!store.session;
    var pending = hasSession || (!completedToday && (dueIds.length > 0 || (remainingNew > 0 && unseenIds.length > 0)));
    return {
      data: data, store: store, goal: goal, todayNew: todayNew, todayReview: todayReview,
      seen: seen, mastered: mastered, total: data.words.length,
      dueIds: dueIds, dueCount: dueIds.length, unseenIds: unseenIds, unseenCount: unseenIds.length,
      remainingNew: remainingNew, completedToday: completedToday, hasSession: hasSession,
      session: store.session || null, pending: pending
    };
  }
  function buildVocabQueue(ov) {
    var store = ov.store;
    var reviewItems = ov.dueIds.map(function (id) { return { id: id, type: "review", repeat: 0 }; });
    var takeNew = Math.max(0, Math.min(ov.remainingNew, ov.unseenCount));
    var newItems = ov.unseenIds.slice(0, takeNew).map(function (id) { return { id: id, type: "new", repeat: 0 }; });
    return { queue: reviewItems.concat(newItems), reviewPlanned: reviewItems.length, newPlanned: newItems.length };
  }
  function ensureVocabSession() {
    var data = getVocabData();
    if (!data) return { state: "nodata" };
    var store = getVocabStore();
    ensureVocabDay(store);
    if (store.session) return { state: "active", session: store.session };
    if (store.completedDate === todayStr()) return { state: "done", summary: store.lastSummary };
    var ov = vocabOverview();
    var built = buildVocabQueue(ov);
    if (!built.queue.length) {
      store.completedDate = todayStr();
      store.lastSummary = {
        date: todayStr(), at: Date.now(), known: 0, fuzzy: 0, unknown: 0,
        newCount: store.today.newCount || 0, reviewCount: store.today.reviewCount || 0, judged: 0, empty: true
      };
      saveStore("vocab", true);
      return { state: "done", summary: store.lastSummary };
    }
    store.session = {
      id: uid("vs"), date: todayStr(), createdAt: Date.now(),
      queue: built.queue,
      judged: 0,
      chunk: { known: 0, fuzzy: 0, unknown: 0, n: 0 },
      stats: { known: 0, fuzzy: 0, unknown: 0 },
      summary: null,
      totalPlanned: built.queue.length,
      newPlanned: built.newPlanned,
      reviewPlanned: built.reviewPlanned
    };
    saveStore("vocab", true);
    return { state: "active", session: store.session };
  }
  function rateVocabWord(result) {
    var data = getVocabData();
    if (!data) return;
    var store = getVocabStore();
    var s = store.session;
    if (!s || s.summary || !s.queue || !s.queue.length) return;
    ensureVocabDay(store);
    var item = s.queue.shift();
    var w = data.byId[item.id];
    if (!w) { saveStore("vocab", true); refresh({ scroll: "preserve" }); return; }
    var today = todayStr();
    var rec = store.words[item.id];
    var wasNew = !rec || !rec.seen;
    if (!rec) {
      rec = store.words[item.id] = { box: 0, due: today, seen: false, know: 0, fuzzy: 0, unknown: 0, mastered: false, lastDay: null };
    }
    if (result === "know") {
      rec.know = (rec.know || 0) + 1;
      if ((rec.box || 0) >= 4) {
        rec.box = 4;
        rec.mastered = true;
        rec.due = addDaysStr(today, 15);
      } else {
        rec.box = (rec.box || 0) + 1;
        rec.due = addDaysStr(today, INTERVALS[rec.box]);
      }
    } else if (result === "fuzzy") {
      rec.fuzzy = (rec.fuzzy || 0) + 1;
      rec.due = today;
    } else {
      rec.box = 0;
      rec.unknown = (rec.unknown || 0) + 1;
      rec.due = today;
    }
    rec.seen = true;
    rec.lastDay = today;
    if (wasNew) {
      store.today.newCount = (store.today.newCount || 0) + 1;
    } else if (item.type === "review" && !item.repeat) {
      store.today.reviewCount = (store.today.reviewCount || 0) + 1;
    }
    if (!store.daily) store.daily = {};
    if (!store.daily[today]) store.daily[today] = { new: 0, review: 0 };
    if (wasNew) store.daily[today].new = (store.daily[today].new || 0) + 1;
    else if (!item.repeat) store.daily[today].review = (store.daily[today].review || 0) + 1;
    var statKey = result === "know" ? "known" : result;
    s.judged = (s.judged || 0) + 1;
    s.chunk[statKey] = (s.chunk[statKey] || 0) + 1;
    s.chunk.n = (s.chunk.n || 0) + 1;
    s.stats[statKey] = (s.stats[statKey] || 0) + 1;
    // 模糊 / 不认识：本轮稍后再出现一次（同一词本轮最多重现一次，避免死循环）
    if ((result === "fuzzy" || result === "unknown") && (item.repeat || 0) < 1) {
      s.queue.push({ id: item.id, type: item.type, repeat: (item.repeat || 0) + 1 });
    }
    if (!s.queue.length) {
      store.lastSummary = {
        date: today, at: Date.now(),
        known: s.stats.known || 0, fuzzy: s.stats.fuzzy || 0, unknown: s.stats.unknown || 0,
        newCount: store.today.newCount || 0, reviewCount: store.today.reviewCount || 0,
        judged: s.judged || 0, empty: false
      };
      store.completedDate = today;
      store.session = null;
      saveStore("vocab", true);
      refresh({ scroll: "top" });
      return;
    }
    if ((s.chunk.n || 0) >= 30) {
      s.summary = { known: s.chunk.known || 0, fuzzy: s.chunk.fuzzy || 0, unknown: s.chunk.unknown || 0, remaining: s.queue.length };
      s.chunk = { known: 0, fuzzy: 0, unknown: 0, n: 0 };
      saveStore("vocab", true);
      refresh({ scroll: "top" });
      return;
    }
    saveStore("vocab", true);
    refresh({ scroll: "preserve" });
  }
  function weekStartDate() {
    var d = new Date();
    var day = d.getDay();
    var diff = day === 0 ? 6 : day - 1;
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() - diff);
  }
  function weekStats() {
    var ws = dateStr(weekStartDate());
    var wsTs = weekStartDate().getTime();
    var words = 0, questions = 0, reads = 0;
    var voc = getVocabStore();
    ensureVocabDay(voc);
    Object.keys(voc.daily || {}).forEach(function (k) {
      if (k >= ws) words += (voc.daily[k].new || 0) + (voc.daily[k].review || 0);
    });
    var pol = getPoliticsStore();
    Object.keys(pol.daily || {}).forEach(function (k) {
      if (k >= ws) questions += (pol.daily[k].answered || 0);
    });
    var rd = getReadingsStore();
    Object.keys(rd.read || {}).forEach(function (id) {
      var e = rd.read[id];
      if (e && e.done && e.doneAt && e.doneAt >= wsTs) reads++;
    });
    return { words: words, questions: questions, reads: reads };
  }
  function vocabRecentSummary() {
    var store = getVocabStore();
    if (!store.lastSummary || !store.lastSummary.at) return null;
    return store.lastSummary;
  }

  /* =========================================================
   * 6. 阅读：存储、段落解析、标注包裹、选区
   * ========================================================= */
  function ensureRead(store, id) {
    if (!store.read) store.read = {};
    if (!store.read[id]) store.read[id] = { progress: 0, done: false, seconds: 0, lastAt: 0, doneAt: null };
    var e = store.read[id];
    if (typeof e.progress !== "number") e.progress = 0;
    if (typeof e.done !== "boolean") e.done = false;
    if (typeof e.seconds !== "number") e.seconds = 0;
    if (!e.lastAt) e.lastAt = 0;
    if (e.doneAt === undefined) e.doneAt = null;
    return e;
  }
  function readingStats() {
    var data = getReadingsData();
    var store = getReadingsStore();
    var done = 0, seconds = 0, annos = 0, started = 0;
    Object.keys(store.read || {}).forEach(function (id) {
      var e = store.read[id];
      if (!e) return;
      if (data && !data.byId[id]) return;
      if (e.done) done++;
      seconds += e.seconds || 0;
      if (e.progress > 0 || e.seconds > 0) started++;
    });
    Object.keys(store.annotations || {}).forEach(function (id) {
      if (data && !data.byId[id]) return;
      annos += (store.annotations[id] || []).length;
    });
    return { done: done, seconds: seconds, annos: annos, started: started, available: !!data, total: READING_TOTAL };
  }
  function splitParagraphs(html) {
    var tmp = document.createElement("div");
    tmp.innerHTML = html || "";
    var out = [];
    var hasP = false;
    for (var i = 0; i < tmp.childNodes.length; i++) {
      var n = tmp.childNodes[i];
      if (n.nodeType === 1 && n.tagName === "P") { hasP = true; break; }
    }
    if (hasP) {
      for (var j = 0; j < tmp.childNodes.length; j++) {
        var c = tmp.childNodes[j];
        if (c.nodeType === 1 && c.tagName === "P") out.push(c.innerHTML);
        else if (c.nodeType === 3 && c.nodeValue.trim()) out.push(esc(c.nodeValue));
      }
    } else {
      out.push(html || "");
    }
    return out;
  }
  function collectTextNodes(node, inEm, list, counter) {
    if (node.nodeType === 3) {
      list.push({ node: node, start: counter.n, end: counter.n + node.nodeValue.length, inEm: inEm });
      if (!inEm) counter.n += node.nodeValue.length;
      return;
    }
    if (node.nodeType !== 1) return;
    var tag = node.tagName;
    if (tag === "SCRIPT" || tag === "STYLE") return;
    var nextEm = inEm || tag === "EM";
    for (var c = node.firstChild; c; c = c.nextSibling) collectTextNodes(c, nextEm, list, counter);
  }
  function buildParaHtml(innerHtml, paraIdx, annos) {
    var holder = document.createElement("div");
    holder.innerHTML = innerHtml || "";
    var textNodes = [];
    collectTextNodes(holder, false, textNodes, { n: 0 });
    var base = "";
    textNodes.forEach(function (t) { if (!t.inEm) base += t.node.nodeValue; });
    var spanMap = new Map();
    var spans = holder.querySelectorAll("span.gloss, span.term");
    for (var si = 0; si < spans.length; si++) {
      var el = spans[si];
      var inner = textNodes.filter(function (t) { return !t.inEm && el.contains(t.node); });
      if (inner.length) {
        var s0 = inner[0].start, e0 = inner[inner.length - 1].end;
        spanMap.set(el, { start: s0, end: e0, text: base.slice(s0, e0), valid: e0 > s0 });
      }
    }
    // 合并重叠标注区间
    var ivs = [];
    (annos || []).forEach(function (a) {
      if (!a) return;
      var s = Math.max(0, Math.min(base.length, parseInt(a.start, 10) || 0));
      var e = Math.max(0, Math.min(base.length, parseInt(a.end, 10) || 0));
      if (e > s) ivs.push({ start: s, end: e, ids: [a.id], noted: !!a.note });
    });
    ivs.sort(function (a, b) { return a.start - b.start || b.end - a.end; });
    var merged = [];
    ivs.forEach(function (iv) {
      var last = merged[merged.length - 1];
      if (last && iv.start < last.end) {
        last.end = Math.max(last.end, iv.end);
        last.noted = last.noted || iv.noted;
        iv.ids.forEach(function (id) { if (last.ids.indexOf(id) < 0) last.ids.push(id); });
      } else {
        merged.push({ start: iv.start, end: iv.end, ids: iv.ids.slice(), noted: iv.noted });
      }
    });
    var nodeRec = new Map();
    textNodes.forEach(function (t) { nodeRec.set(t.node, t); });
    function emitText(t) {
      var val = t.node.nodeValue;
      if (t.inEm) return esc(val);
      var out = "", pos = t.start;
      for (var k = 0; k < merged.length; k++) {
        var m = merged[k];
        if (m.end <= t.start) continue;
        if (m.start >= t.end) break;
        var a = Math.max(m.start, t.start), b = Math.min(m.end, t.end);
        if (a > pos) out += esc(val.slice(pos - t.start, a - t.start));
        out += '<mark class="k-anno' + (m.noted ? " has-note" : "") + '" data-anno="' + esc(m.ids.join(" ")) + '">' + esc(val.slice(a - t.start, b - t.start)) + "</mark>";
        pos = b;
      }
      if (pos < t.end) out += esc(val.slice(pos - t.start));
      return out;
    }
    function ser(node) {
      if (node.nodeType === 3) {
        var rec = nodeRec.get(node);
        return rec ? emitText(rec) : "";
      }
      if (node.nodeType !== 1) return "";
      var tag = node.tagName;
      if (tag === "BR") return "<br>";
      var cls = node.getAttribute("class") || "";
      var isTerm = /(^|\s)term(\s|$)/.test(cls);
      var isGloss = tag === "SPAN" && (isTerm || /(^|\s)gloss(\s|$)/.test(cls));
      if (isGloss) {
        var info = spanMap.get(node);
        var attrs = ' class="' + (isTerm ? "term" : "gloss") + '" data-gloss="' + esc(node.getAttribute("data-gloss") || "") + '"';
        if (info && info.valid) {
          attrs += ' data-para="' + paraIdx + '" data-gstart="' + info.start + '" data-gend="' + info.end + '" data-gtext="' + esc(info.text) + '"';
        }
        var innerHtml2 = "";
        for (var c1 = node.firstChild; c1; c1 = c1.nextSibling) {
          if (c1.nodeType === 1 && c1.tagName === "EM") {
            innerHtml2 += "<em>" + esc(c1.textContent) + "</em>";
          } else {
            innerHtml2 += ser(c1);
          }
        }
        return "<span" + attrs + ">" + innerHtml2 + "</span>";
      }
      var inner3 = "";
      for (var c2 = node.firstChild; c2; c2 = c2.nextSibling) inner3 += ser(c2);
      if (tag === "EM") return "<em>" + inner3 + "</em>";
      if (tag === "STRONG" || tag === "B" || tag === "I" || tag === "U") return "<" + tag.toLowerCase() + ">" + inner3 + "</" + tag.toLowerCase() + ">";
      return inner3;
    }
    return ser(holder);
  }
  function buildArticleBody(article, annos) {
    var paras = splitParagraphs(article.html || "");
    var all = annos || [];
    var out = [];
    for (var i = 0; i < paras.length; i++) {
      var own = [];
      for (var k = 0; k < all.length; k++) {
        if (all[k] && (parseInt(all[k].para, 10) || 0) === i) own.push(all[k]);
      }
      out.push('<p class="k-para" data-para="' + i + '">' + buildParaHtml(paras[i], i, own) + "</p>");
    }
    return out.join("");
  }
  function nodeToElement(node) {
    if (!node) return null;
    return node.nodeType === 1 ? node : node.parentElement;
  }
  function baseLenOfFragment(frag) {
    var n = 0;
    (function walk(node, inEm) {
      if (node.nodeType === 3) { if (!inEm) n += node.nodeValue.length; return; }
      if (node.nodeType !== 1 && node.nodeType !== 11) return;
      var tag = node.tagName;
      var nextEm = inEm || tag === "EM";
      for (var c = node.firstChild; c; c = c.nextSibling) walk(c, nextEm);
    })(frag, false);
    return n;
  }
  function baseOffsetInPara(paraEl, container, offset) {
    try {
      var r = document.createRange();
      r.setStart(paraEl, 0);
      r.setEnd(container, offset);
      var frag = r.cloneContents();
      return baseLenOfFragment(frag);
    } catch (e) { return 0; }
  }
  function paraBaseText(paraEl) {
    var n = "";
    (function walk(node, inEm) {
      if (node.nodeType === 3) { if (!inEm) n += node.nodeValue; return; }
      if (node.nodeType !== 1) return;
      var tag = node.tagName;
      var nextEm = inEm || tag === "EM";
      for (var c = node.firstChild; c; c = c.nextSibling) walk(c, nextEm);
    })(paraEl, false);
    return n;
  }
  function getSelectionInfo(articleEl) {
    var sel = window.getSelection ? window.getSelection() : null;
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
    var range = null;
    try { range = sel.getRangeAt(0); } catch (e) { return null; }
    if (!range || !String(range.toString() || "").trim()) return null;
    var startEl = nodeToElement(range.startContainer), endEl = nodeToElement(range.endContainer);
    if (!startEl || !endEl || !articleEl.contains(startEl) || !articleEl.contains(endEl)) return null;
    var sp = startEl.closest ? startEl.closest(".k-para") : null;
    var ep = endEl.closest ? endEl.closest(".k-para") : null;
    if (!sp || !ep) return null;
    var para = parseInt(sp.getAttribute("data-para"), 10);
    if (sp !== ep) return { crossPara: true, para: para, rect: selectionRect(range) };
    var start = baseOffsetInPara(sp, range.startContainer, range.startOffset);
    var end = baseOffsetInPara(sp, range.endContainer, range.endOffset);
    if (end < start) { var t = start; start = end; end = t; }
    var base = paraBaseText(sp);
    start = Math.max(0, Math.min(base.length, start));
    end = Math.max(0, Math.min(base.length, end));
    var text = base.slice(start, end);
    var lead = text.length - text.replace(/^\s+/, "").length;
    start += lead; text = text.slice(lead);
    var trail = text.length - text.replace(/\s+$/, "").length;
    end -= trail; text = text.slice(0, text.length - trail);
    if (!text || start >= end) return null;
    return { para: para, start: start, end: end, text: text, rect: selectionRect(range) };
  }
  function selectionRect(range) {
    try {
      var rects = range.getClientRects();
      if (rects && rects.length) {
        var first = rects[0], last = rects[rects.length - 1];
        return { left: last.left, right: last.right, top: first.top, bottom: last.bottom, width: last.width };
      }
      var r = range.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width };
    } catch (e) {
      return { left: 20, right: 60, top: 200, bottom: 230, width: 40 };
    }
  }
  function clearSelection() {
    try { if (window.getSelection) window.getSelection().removeAllRanges(); } catch (e) {}
  }
  function addAnnotation(articleId, info, note) {
    var store = getReadingsStore();
    if (!store.annotations) store.annotations = {};
    if (!store.annotations[articleId]) store.annotations[articleId] = [];
    var anno = {
      id: uid("an"),
      para: info.para,
      start: info.start,
      end: info.end,
      text: info.text,
      note: (note || "").slice(0, 200),
      createdAt: Date.now()
    };
    store.annotations[articleId].push(anno);
    saveStore("readings", true);
    return anno;
  }
  function findAnnotation(articleId, annoId) {
    var store = getReadingsStore();
    var list = (store.annotations && store.annotations[articleId]) || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === annoId) return list[i];
    return null;
  }
  function removeAnnotation(articleId, annoId) {
    var store = getReadingsStore();
    var list = (store.annotations && store.annotations[articleId]) || [];
    store.annotations[articleId] = list.filter(function (a) { return a.id !== annoId; });
    saveStore("readings", true);
  }
  function markReadDone(articleId, silentNoToast) {
    var store = getReadingsStore();
    var ent = ensureRead(store, articleId);
    if (ent.done) return;
    var now = Date.now();
    ent.done = true;
    ent.progress = 100;
    ent.doneAt = now;
    ent.lastAt = now;
    var d = todayStr();
    if (!store.daily) store.daily = {};
    if (!store.daily[d]) store.daily[d] = { reads: 0, seconds: 0 };
    store.daily[d].reads = (store.daily[d].reads || 0) + 1;
    saveStore("readings", true);
    var app = document.querySelector(".k-app");
    if (app) {
      var btn = app.querySelector('[data-k-action="mark-done"]');
      if (btn) { btn.disabled = true; btn.textContent = "已读完 ✓"; }
      var note = app.querySelector("[data-k-done-note]");
      if (note) note.textContent = "已标记为已读";
      var bar = app.querySelector("[data-k-progress-bar]");
      if (bar) bar.style.width = "100%";
      var pct = app.querySelector("[data-k-progress-pct]");
      if (pct) pct.textContent = "100%";
    }
    if (!silentNoToast) toast("已标记为已读");
  }
  function flushReader(immediate, skipFinalSave) {
    if (!readerState) return;
    var now = Date.now();
    var sec = (now - readerState.lastAt) / 1000;
    if (sec > 0.2) {
      var store = getReadingsStore();
      var ent = ensureRead(store, readerState.id);
      ent.seconds = Math.round(((ent.seconds || 0) + sec) * 10) / 10;
      ent.lastAt = now;
      readerState.lastAt = now;
      if (!skipFinalSave) saveStore("readings", !!immediate);
    }
  }

  /* =========================================================
   * 7. 弹层 / 抽屉 / 对话框基础
   * ========================================================= */
  function closeLayerDom() {
    var layer = layerEl();
    if (layer) layer.innerHTML = "";
    overlayKind = "";
    overlayOnClose = null;
    pendingSelection = null;
    glossCtx = null;
  }
  function closeOverlay() {
    var cb = overlayOnClose;
    closeLayerDom();
    if (typeof cb === "function") { try { cb(); } catch (e) {} }
  }
  function openCenter(html, onClose) {
    var layer = layerEl();
    if (!layer) return;
    layer.innerHTML = '<div class="k-mask" data-k-mask="1"></div><div class="k-center" role="dialog" aria-modal="true">' + html + "</div>";
    overlayKind = "center";
    overlayOnClose = onClose || null;
  }
  function openSheet(html, onClose, tall) {
    var layer = layerEl();
    if (!layer) return;
    layer.innerHTML = '<div class="k-mask" data-k-mask="1"></div><div class="k-sheet' + (tall ? " k-sheet-tall" : "") + '" role="dialog" aria-modal="true"><div class="k-grabber" aria-hidden="true"></div>' + html + "</div>";
    overlayKind = "sheet";
    overlayOnClose = onClose || null;
  }
  function showConfirm(opts) {
    confirmCtx = opts || {};
    var cancelText = esc(opts.cancelText || "取消");
    var okText = esc(opts.confirmText || "确定");
    openCenter(
      '<h3 class="k-dialog-title">' + esc(opts.title || "提示") + "</h3>" +
      '<div class="k-dialog-text">' + (opts.html || esc(opts.text || "")) + "</div>" +
      '<div class="k-dialog-actions"><button type="button" class="k-btn k-btn-outline" data-k-close="1">' + cancelText + "</button>" +
      '<button type="button" class="k-btn ' + (opts.danger ? "k-btn-danger" : "k-btn-primary") + '" data-k-action="confirm-ok">' + okText + "</button></div>",
      function () {
        var c = confirmCtx; confirmCtx = null;
        if (c && typeof c.onCancel === "function") c.onCancel();
      }
    );
  }
  function hideSelToolbar() {
    var layer = layerEl();
    if (!layer) return;
    var tb = layer.querySelector("[data-k-sel-toolbar]");
    if (tb && tb.parentNode) tb.parentNode.removeChild(tb);
    if (overlayKind === "toolbar") overlayKind = "";
  }

  /* =========================================================
   * 8. 渲染：公共部件
   * ========================================================= */
  function normalizeRoute(hash) {
    var h = String(hash == null ? "" : hash);
    if (h.charAt(0) === "#") h = h.slice(1);
    if (!h) return "#/kao/home";
    var qIdx = h.indexOf("?");
    var path = qIdx >= 0 ? h.slice(0, qIdx) : h;
    var query = qIdx >= 0 ? h.slice(qIdx) : "";
    if (path === "/kao" || path === "/kao/") return "#/kao/home";
    if (path === "/kao/politics" || path === "/kao/politics/") return "#/kao/politics/practice";
    if (path === "/kao/english" || path === "/kao/english/") return "#/kao/english/words";
    if (path.indexOf("/kao/") !== 0) return "#/kao/home";
    return "#" + path + query;
  }
  function parseHash(hash) {
    var h = normalizeRoute(hash);
    var s = h.charAt(0) === "#" ? h.slice(1) : h;
    var qIdx = s.indexOf("?");
    var query = {};
    if (qIdx >= 0) {
      s.slice(qIdx + 1).split("&").forEach(function (kv) {
        if (!kv) return;
        var p = kv.split("=");
        query[decodeURIComponent(p[0])] = decodeURIComponent(p.slice(1).join("=") || "");
      });
      s = s.slice(0, qIdx);
    }
    return { parts: s.split("/").filter(Boolean), query: query, hash: h };
  }
  function topbarBrand(rightHtml) {
    return '<header class="k-topbar k-topbar-brand">'
      + '<div class="k-brand"><span class="k-seal" aria-hidden="true">豫</span><span class="k-brand-name">豫考</span>'
      + '<button type="button" class="k-switch" data-yk-switch>考研 <span class="k-caret">▾</span></button></div>'
      + '<div class="k-top-right">' + (rightHtml || "") + "</div></header>";
  }
  function topbarSub(backHtml, title, rightHtml) {
    return '<header class="k-topbar k-topbar-sub">'
      + (backHtml || "")
      + '<h1 class="k-top-title">' + esc(title) + "</h1>"
      + '<div class="k-top-right">' + (rightHtml || "") + "</div></header>";
  }
  function renderTabbar(active) {
    var tabs = [
      ["home", "首页", "#/kao/home", "home"],
      ["politics", "政治", "#/kao/politics/practice", "politics"],
      ["english", "英语", "#/kao/english/words", "english"],
      ["me", "我的", "#/kao/me", "me"]
    ];
    return '<nav class="k-tabbar" aria-label="主导航">' + tabs.map(function (t) {
      return '<a class="k-tab' + (active === t[0] ? " is-active" : "") + '" href="' + t[2] + '" data-tab="' + t[0] + '">'
        + '<span class="k-tab-ic">' + ic(t[3], 23) + "</span><span class=\"k-tab-label\">" + t[1] + "</span></a>";
    }).join("") + "</nav>";
  }
  function pageHtml(page, top, body, opts) {
    opts = opts || {};
    return '<div class="k-app' + (opts.immersive ? " k-immersive" : "") + '" data-route="' + esc(opts.route || page) + '">'
      + (top || "")
      + '<main class="k-main' + (opts.mainClass ? " " + opts.mainClass : "") + '" data-page="' + esc(page) + '">' + body + "</main>"
      + (opts.extra || "")
      + (opts.tabs ? renderTabbar(opts.tab) : "")
      + '<div class="k-layer" data-k-layer></div>'
      + "</div>";
  }
  function emptyState(o) {
    o = o || {};
    return '<div class="k-empty"><div class="k-empty-icon">' + ic(o.icon || "info", 28) + "</div>"
      + '<div class="k-empty-title">' + esc(o.title || "暂无内容") + "</div>"
      + '<div class="k-empty-text">' + esc(o.text || "") + "</div>"
      + (o.actionHtml ? '<div class="k-empty-action">' + o.actionHtml + "</div>" : "")
      + "</div>";
  }
  function renderPoliticsSeg(active) {
    function item(key, label, href) {
      return '<a class="k-seg-item' + (active === key ? " is-active" : "") + '" href="' + href + '" data-seg="' + key + '">' + label + "</a>";
    }
    return '<nav class="k-seg" aria-label="政治分段">' + item("practice", "刷题", "#/kao/politics/practice") + item("papers", "真题", "#/kao/politics/papers") + item("wrong", "错题", "#/kao/politics/wrong") + "</nav>";
  }
  function renderEnglishSeg(active) {
    function item(key, label, href) {
      return '<a class="k-seg-item' + (active === key ? " is-active" : "") + '" href="' + href + '" data-seg="' + key + '">' + label + "</a>";
    }
    return '<nav class="k-seg" aria-label="英语分段">' + item("words", "单词", "#/kao/english/words") + item("reading", "阅读", "#/kao/english/reading") + item("writing", "作文", "#/kao/english/writing") + "</nav>";
  }
  function politicsTopRight() {
    var n = wrongPendingCount();
    return '<a class="k-wrong-entry" href="#/kao/politics/wrong" aria-label="错题本">错题本' + (n > 0 ? '<span class="k-badge">' + n + "</span>" : "") + "</a>";
  }
  function practicePool(data, sel) {
    return data.questions.filter(function (q) {
      if (sel.moduleId !== "all" && q.moduleId !== sel.moduleId) return false;
      if (sel.kind === "single" && q.kind !== "single") return false;
      if (sel.kind === "multiple" && q.kind !== "multiple") return false;
      return true;
    });
  }
  function countExamHistory(store, paperId) {
    var n = 0;
    (store.history || []).forEach(function (h) { if (h && h.type === "exam" && h.paperId === paperId) n++; });
    return n;
  }
  function shortPaperTitle(title) {
    return String(title || "真题考试").replace(/年考研政治真题（选择题）/, " 真题 · 选择题");
  }
  function countdownText(ex) {
    if (!ex) return "";
    var now = Date.now();
    if (ex.mode === "timed") {
      return fmtClock(Math.max(0, ((ex.deadlineAt || now) - now) / 1000));
    }
    return fmtClock(Math.max(0, (now - (ex.startedAt || now)) / 1000));
  }

  /* =========================================================
   * 9. 渲染：首页
   * ========================================================= */
  function recentReading(rdData, rdStore) {
    if (!rdData) return null;
    var id = rdStore.lastId;
    if (!id || !rdData.byId[id]) {
      var best = null, bestAt = -1;
      Object.keys(rdStore.read || {}).forEach(function (k) {
        var e = rdStore.read[k];
        if (e && rdData.byId[k] && (e.lastAt || 0) > bestAt) { bestAt = e.lastAt || 0; best = k; }
      });
      id = best;
    }
    if (!id) return null;
    return { article: rdData.byId[id], read: (rdStore.read && rdStore.read[id]) || null };
  }
  function homeHero() {
    var voc = vocabOverview();
    var polData = getPoliticsData();
    var polStore = getPoliticsStore();
    var rdData = getReadingsData();
    var rdStore = getReadingsStore();
    if (voc && voc.pending) {
      var hasSession = voc.hasSession && voc.session;
      var remain = hasSession && voc.session.queue ? voc.session.queue.length : 0;
      var dueTxt = voc.dueCount > 0 ? "待复习 " + voc.dueCount : "暂无到期复习";
      return '<section class="k-hero" data-hero="words">'
        + '<div class="k-hero-label">今日单词</div>'
        + '<div class="k-hero-main"><span class="k-hero-num">' + voc.todayNew + '</span><span class="k-hero-goal">/ ' + voc.goal + '</span></div>'
        + '<div class="k-hero-sub">已学 ' + voc.todayNew + ' / 目标 ' + voc.goal + " · " + dueTxt + (hasSession ? " · 进行中，剩 " + remain + " 词" : "") + "</div>"
        + '<div class="k-hero-foot"><span class="k-hero-meta">' + (hasSession ? "继续上次进度" : "复习优先 · 新词随后") + "</span>"
        + '<a class="k-btn k-btn-white" href="#/kao/english/words/study">' + (hasSession ? "继续背单词 →" : "开始背单词 →") + "</a></div>"
        + "</section>";
    }
    if (polData && polStore.practice && polStore.practice.qids && polStore.practice.qids.length) {
      var ps = polStore.practice;
      var answered = Object.keys(ps.answers || {}).length;
      return '<section class="k-hero" data-hero="practice">'
        + '<div class="k-hero-label">继续刷题</div>'
        + '<div class="k-hero-title">' + esc(ps.title || "专项刷题") + "</div>"
        + '<div class="k-hero-main"><span class="k-hero-num">' + answered + '</span><span class="k-hero-goal">/ ' + ps.qids.length + ' 题</span></div>'
        + '<div class="k-hero-sub">上次练习未完成，进度已保存，可继续作答</div>'
        + '<div class="k-hero-foot"><span class="k-hero-meta">政治 · 专项刷题</span>'
        + '<a class="k-btn k-btn-white" href="#/kao/politics/practice/quiz">继续答题 →</a></div></section>';
    }
    if (polData && polStore.exam) {
      var ex = polStore.exam;
      var paper = examPaper(polData, ex.paperId);
      var total = paper && paper.questionIds ? paper.questionIds.length : 33;
      var done = examAnsweredCount(polData, ex);
      return '<section class="k-hero" data-hero="exam">'
        + '<div class="k-hero-label">继续真题</div>'
        + '<div class="k-hero-title">' + esc(shortPaperTitle(ex.title || (paper ? paper.title : "真题"))) + "</div>"
        + '<div class="k-hero-main"><span class="k-hero-num">' + done + '</span><span class="k-hero-goal">/ ' + total + ' 题</span></div>'
        + '<div class="k-hero-sub">' + (ex.mode === "timed" ? "限时 60 分钟" : "不限时") + " · 已答进度自动保存" + (ex.mode === "timed" ? "，倒计时按绝对时间继续" : "") + "</div>"
        + '<div class="k-hero-foot"><span class="k-hero-meta">政治 · 历年真题</span>'
        + '<a class="k-btn k-btn-white" href="#/kao/politics/exam">继续考试 →</a></div></section>';
    }
    var rd = recentReading(rdData, rdStore);
    if (rd) {
      var r = rd.article, ent = rd.read;
      var prog = ent ? Math.min(100, Math.round(ent.progress || 0)) : 0;
      var doneTxt = ent && ent.done ? "已读完" : (prog > 0 ? "上次读到 " + prog + "%" : "还没有开始阅读");
      return '<section class="k-hero" data-hero="reading">'
        + '<div class="k-hero-label">继续阅读</div>'
        + '<div class="k-hero-title k-hero-title-en">' + esc(r.title) + "</div>"
        + '<div class="k-hero-sub">' + esc(r.topic || "") + " · " + esc(r.difficulty || "") + " · " + (r.wordCount || 0) + " 词 · " + doneTxt + "</div>"
        + '<div class="k-hero-foot"><span class="k-hero-meta">英语 · 阅读材料（只读，不做题）</span>'
        + '<a class="k-btn k-btn-white" href="#/kao/english/reader/' + encodeURIComponent(r.id) + '">' + (ent && ent.done ? "再读一遍 →" : "继续阅读 →") + "</a></div></section>";
    }
    if (voc) {
      var cta;
      if (polData) cta = '<button type="button" class="k-btn k-btn-white" data-nav="#/kao/politics/practice">去政治刷题 →</button>';
      else if (rdData) cta = '<button type="button" class="k-btn k-btn-white" data-nav="#/kao/english/reading">去英语阅读 →</button>';
      else cta = '<a class="k-btn k-btn-white" href="#/kao/english/words">查看单词</a>';
      return '<section class="k-hero" data-hero="guide">'
        + '<div class="k-hero-label">今日单词 · 已完成</div>'
        + '<div class="k-hero-main"><span class="k-hero-num">' + voc.todayNew + '</span><span class="k-hero-goal">/ ' + voc.goal + "</span></div>"
        + '<div class="k-hero-sub">已学 ' + voc.todayNew + " / 目标 " + voc.goal + " · 已掌握 " + voc.mastered + " 词 · 今日任务已完成</div>"
        + '<div class="k-hero-foot"><span class="k-hero-meta">按计划前进</span>' + cta + "</div></section>";
    }
    if (polData) {
      return '<section class="k-hero" data-hero="guide"><div class="k-hero-label">开始今天的学习</div><div class="k-hero-title">考研政治选择题</div>'
        + '<div class="k-hero-sub">按模块专项刷题，即时判分与解析；错题自动收集，答对 2 次订正。</div>'
        + '<div class="k-hero-foot"><span class="k-hero-meta">政治 · 刷题</span><a class="k-btn k-btn-white" href="#/kao/politics/practice">开始刷题 →</a></div></section>';
    }
    if (rdData) {
      return '<section class="k-hero" data-hero="guide"><div class="k-hero-label">开始今天的学习</div><div class="k-hero-title">英语阅读材料</div>'
        + '<div class="k-hero-sub">只读不做题，支持生词点按、行内术语提示、高亮与笔记。</div>'
        + '<div class="k-hero-foot"><span class="k-hero-meta">英语 · 阅读</span><a class="k-btn k-btn-white" href="#/kao/english/reading">去阅读 →</a></div></section>';
    }
    return '<section class="k-hero" data-hero="guide"><div class="k-hero-label">开始今天的学习</div><div class="k-hero-title">考研 · 政治 + 英语</div>'
      + '<div class="k-hero-sub">当前未检测到考研数据文件，请检查 data/kao-*.js。</div>'
      + '<div class="k-hero-foot"><span class="k-hero-meta">按计划前进</span><a class="k-btn k-btn-white" href="#/kao/me">查看我的</a></div></section>';
  }
  function homeRecent() {
    var list = [];
    var polStore = getPoliticsStore();
    (polStore.history || []).slice(0, 10).forEach(function (h) {
      if (!h) return;
      var href = h.type === "exam" ? "#/kao/politics/exam/report/" + encodeURIComponent(h.id) : (h.type === "redo" ? "#/kao/politics/wrong" : "#/kao/politics/practice");
      list.push({ at: h.at || 0, text: "政治 · " + historyLabel(h), href: href });
    });
    var voc = vocabRecentSummary();
    if (voc) {
      list.push({ at: voc.at || 0, text: "单词 · 新学 " + (voc.newCount || 0) + " · 复习 " + (voc.reviewCount || 0) + " · 认识 " + (voc.known || 0), href: "#/kao/english/words" });
    }
    var rdData = getReadingsData();
    var rdStore = getReadingsStore();
    if (rdData) {
      Object.keys(rdStore.read || {}).forEach(function (id) {
        var e = rdStore.read[id];
        var r = rdData.byId[id];
        if (!e || !r || !e.lastAt) return;
        list.push({
          at: e.lastAt,
          text: e.done ? "读完《" + truncate(r.title, 26) + "》" : "阅读《" + truncate(r.title, 26) + "》 " + Math.round(e.progress || 0) + "%",
          href: "#/kao/english/reader/" + encodeURIComponent(id)
        });
      });
    }
    list.sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
    return list.slice(0, 2);
  }
  function renderHomeHtml() {
    var top = topbarBrand("");
    var polData = getPoliticsData();
    var polStore = getPoliticsStore();
    var voc = vocabOverview();
    var rdData = getReadingsData();
    var rdStats = readingStats();
    var wData = getWritingData();
    var polTotal = polStore.stats ? polStore.stats.totalAnswered || 0 : 0;
    var polAcc = polTotal ? Math.round((polStore.stats.totalCorrect || 0) / polTotal * 100) + "%" : "—";
    var polWrong = wrongPendingCount();
    var tiles = "";
    tiles += '<a class="k-tile" href="#/kao/politics/practice" data-tile="politics"><div class="k-tile-label">政治刷题</div>'
      + '<div class="k-tile-num">' + (polData ? polTotal : "—") + (polData ? "<small> 题</small>" : "") + "</div>"
      + '<div class="k-tile-sub">' + (polData ? "正确率 " + polAcc + " · 错题 " + polWrong : "题库未加载") + "</div></a>";
    tiles += '<a class="k-tile" href="#/kao/english/reading" data-tile="reading"><div class="k-tile-label">英语阅读已读</div>'
      + '<div class="k-tile-num">' + (rdData ? rdStats.done : "—") + (rdData ? "<small> / " + READING_TOTAL + "</small>" : "") + "</div>"
      + '<div class="k-tile-sub">' + (rdData ? "累计时长 " + fmtMinutes(rdStats.seconds) : "数据未加载") + "</div></a>";
    tiles += '<a class="k-tile" href="#/kao/english/words" data-tile="words"><div class="k-tile-label">累计词汇已学</div>'
      + '<div class="k-tile-num">' + (voc ? voc.seen : "—") + (voc ? "<small> 词</small>" : "") + "</div>"
      + '<div class="k-tile-sub">' + (voc ? "已掌握 " + voc.mastered + " · 每日目标 " + voc.goal : "数据未加载") + "</div></a>";
    var wCount = 0;
    if (wData) wData.groups.forEach(function (g) { wCount += (g.items || []).length; });
    tiles += '<a class="k-tile" href="#/kao/english/writing" data-tile="writing"><div class="k-tile-label">作文模板</div>'
      + '<div class="k-tile-num">' + (wData ? wData.groups.length : "—") + (wData ? "<small> 组</small>" : "") + "</div>"
      + '<div class="k-tile-sub">' + (wData ? wCount + " 个模板 · 可复制句型" : "数据未加载") + "</div></a>";
    var recent = homeRecent();
    var recentHtml;
    if (recent.length) {
      recentHtml = '<div class="k-card k-recent">' + recent.map(function (it) {
        return '<a class="k-recent-row" href="' + it.href + '"><span class="k-recent-dot"></span><span class="k-recent-text">' + esc(it.text) + '</span><span class="k-recent-time">' + (it.at ? fmtTime(it.at) : "") + "</span></a>";
      }).join("") + "</div>";
    } else {
      recentHtml = '<div class="k-card k-recent-empty">还没有学习记录，从今天的小目标开始吧。</div>';
    }
    var wk = weekStats();
    var weekHtml = '<div class="k-card k-week">'
      + '<div class="k-week-item"><div class="k-week-num">' + wk.words + '</div><div class="k-week-label">单词（词）</div></div>'
      + '<div class="k-week-item"><div class="k-week-num">' + wk.questions + '</div><div class="k-week-label">刷题（题）</div></div>'
      + '<div class="k-week-item"><div class="k-week-num">' + wk.reads + '</div><div class="k-week-label">阅读（篇）</div></div>'
      + "</div>";
    var body = '<div class="k-greeting"><h1 class="k-greeting-title">' + greeting() + '</h1><p class="k-greeting-sub">' + todayLabel() + " · 考研政治 + 英语</p></div>"
      + homeHero()
      + '<div class="k-sec-head"><h2 class="k-sec-title">学习速览</h2></div>'
      + '<div class="k-tiles">' + tiles + "</div>"
      + '<div class="k-sec-head"><h2 class="k-sec-title">最近学习</h2></div>'
      + recentHtml
      + '<div class="k-sec-head"><h2 class="k-sec-title">本周</h2><span class="k-sec-more">周一至今天</span></div>'
      + weekHtml;
    return pageHtml("home", top, body, { tabs: true, tab: "home" });
  }

  /* =========================================================
   * 10. 渲染：政治（刷题 / 真题 / 错题 / 报告）
   * ========================================================= */
  function renderPoliticsPractice() {
    var data = getPoliticsData();
    var top = topbarBrand(politicsTopRight());
    var seg = renderPoliticsSeg("practice");
    if (!data) {
      return pageHtml("practice", top, seg + emptyState({
        icon: "politics", title: "政治题库未加载", text: "未找到政治题库数据（data/kao-politics.js），对应模块暂不可用，其余模块不受影响。",
        actionHtml: '<a class="k-btn k-btn-primary" href="#/kao/home">返回首页</a>'
      }), { tabs: true, tab: "politics" });
    }
    var store = getPoliticsStore();
    var sel = store.practiceSel || { moduleId: "all", kind: "mixed", size: 10 };
    var sess = store.practice;
    var resumeHtml = "";
    if (sess && sess.qids && sess.qids.length) {
      var answered = Object.keys(sess.answers || {}).length;
      var remain = Math.max(0, sess.qids.length - answered);
      resumeHtml = '<section class="k-card k-resume" data-resume="practice">'
        + '<div class="k-resume-label">上次练习未完成</div>'
        + '<div class="k-resume-title">' + esc(sess.title || "专项刷题") + "</div>"
        + '<div class="k-resume-sub">已答 ' + answered + " / " + sess.qids.length + " 题 · 还剩 " + remain + " 题</div>"
        + '<div class="k-bar k-resume-bar"><i style="width:' + Math.round(answered / Math.max(1, sess.qids.length) * 100) + '%"></i></div>'
        + '<div class="k-resume-actions"><a class="k-btn k-btn-primary" href="#/kao/politics/practice/quiz">继续答题</a><button type="button" class="k-btn-text" data-k-action="practice-abandon">放弃本次</button></div>'
        + "</section>";
    }
    var modulesHtml = '<button type="button" class="k-chip k-chip-lg' + (sel.moduleId === "all" ? " is-active" : "") + '" data-k-action="sel-module" data-value="all">全部</button>';
    data.modules.forEach(function (m) {
      modulesHtml += '<button type="button" class="k-chip k-chip-lg' + (sel.moduleId === m.id ? " is-active" : "") + '" data-k-action="sel-module" data-value="' + esc(m.id) + '">' + esc(m.short || m.name || m.id) + "</button>";
    });
    var kinds = [["mixed", "混合"], ["single", "单选"], ["multiple", "多选"]];
    var kindHtml = kinds.map(function (k) {
      return '<button type="button" class="k-chip k-chip-lg' + (sel.kind === k[0] ? " is-active" : "") + '" data-k-action="sel-kind" data-value="' + k[0] + '">' + k[1] + "</button>";
    }).join("");
    var sizes = [[10, "10 题"], [20, "20 题"], [0, "全部"]];
    var sizeHtml = sizes.map(function (s) {
      return '<button type="button" class="k-chip k-chip-lg' + (sel.size === s[0] ? " is-active" : "") + '" data-k-action="sel-size" data-value="' + s[0] + '">' + s[1] + "</button>";
    }).join("");
    var poolCount = practicePool(data, sel).length;
    var take = sel.size === 0 ? poolCount : Math.min(sel.size, poolCount);
    var mainHtml = seg + resumeHtml
      + '<section class="k-card k-setup">'
      + '<div class="k-setup-title">专项刷题</div>'
      + '<p class="k-setup-desc">按模块与题型随机抽题，答后即时判分并展示解析；答错的题自动收入错题本。</p>'
      + '<div class="k-field"><div class="k-field-label">模块</div><div class="k-chips">' + modulesHtml + "</div></div>"
      + '<div class="k-field"><div class="k-field-label">题型</div><div class="k-chips">' + kindHtml + "</div></div>"
      + '<div class="k-field"><div class="k-field-label">题量</div><div class="k-chips">' + sizeHtml + "</div></div>"
      + '<div class="k-setup-meta">当前题库符合条件 <b>' + poolCount + "</b> 题" + (poolCount && sel.size > 0 && poolCount > sel.size ? " · 将随机抽取 " + sel.size + " 题" : "") + "</div>"
      + '<button type="button" class="k-btn k-btn-primary k-btn-block" data-k-action="practice-start"' + (poolCount ? "" : " disabled") + ">"
      + (poolCount ? "开始练习（" + take + " 题）" : "当前筛选暂无题目") + "</button>"
      + "</section>";
    return pageHtml("practice", top, mainHtml, { tabs: true, tab: "politics" });
  }

  function renderQuiz(mode) {
    var data = getPoliticsData();
    var store = getPoliticsStore();
    var sess = mode === "redo" ? store.redo : store.practice;
    var backHash = mode === "redo" ? "#/kao/politics/wrong" : "#/kao/politics/practice";
    var title = sess ? (sess.title || (mode === "redo" ? "错题重做" : "专项刷题")) : (mode === "redo" ? "错题重做" : "专项刷题");
    var total = sess && sess.qids ? sess.qids.length : 0;
    var idx = sess ? Math.max(0, Math.min(total - 1, sess.index || 0)) : 0;
    var top = topbarSub(
      '<button type="button" class="k-iconbtn" data-k-action="quiz-exit" aria-label="退出">' + ic("back") + "</button>",
      title,
      sess ? '<span class="k-top-meta">' + (idx + 1) + " / " + total + "</span>" : ""
    );
    if (!data) {
      return pageHtml("quiz", top, emptyState({ icon: "politics", title: "政治题库未加载", text: "未找到政治题库数据（data/kao-politics.js）。", actionHtml: '<a class="k-btn k-btn-primary" href="#/kao/home">返回首页</a>' }), { immersive: true });
    }
    if (!sess || !sess.qids || !sess.qids.length) {
      return pageHtml("quiz", top, emptyState({ icon: "politics", title: "没有进行中的练习", text: "这次练习可能已完成或已放弃，返回重新开始吧。", actionHtml: '<a class="k-btn k-btn-primary" href="' + backHash + '">返回</a>' }), { immersive: true });
    }
    var qid = sess.qids[idx];
    var q = data.qMap[qid];
    if (!q) {
      return pageHtml("quiz", top, emptyState({ icon: "politics", title: "题目数据缺失", text: "该题在题库中不存在，可能数据已更新。请退出后重新开始练习。", actionHtml: '<a class="k-btn k-btn-primary" href="' + backHash + '">返回</a>' }), { immersive: true });
    }
    var ans = sess.answers ? sess.answers[qid] : null;
    var judged = !!(ans && typeof ans.correct === "boolean");
    var pending = Array.isArray(sess.pending) ? sess.pending : [];
    var selected = judged ? (q.kind === "multiple" ? (ans.choice || []) : [ans.choice]) : pending;
    var optsHtml = "";
    for (var i = 0; i < q.options.length; i++) {
      var isSel = selected.indexOf(i) >= 0;
      var cls = "k-opt";
      var mark = "";
      if (judged) {
        var isAns = q.kind === "multiple" ? (q.answer || []).indexOf(i) >= 0 : q.answer === i;
        if (isAns) { cls += " is-correct"; mark = "✓"; }
        else if (isSel) { cls += " is-wrong"; mark = "✕"; }
        else { cls += " is-dim"; }
      } else if (isSel) {
        cls += " is-selected";
        if (q.kind === "multiple") mark = "✓";
      }
      optsHtml += '<button type="button" class="' + cls + '" data-k-action="pick-opt" data-opt="' + i + '"' + (judged ? " disabled" : "") + ">"
        + '<span class="k-opt-key">' + LETTERS[i] + '</span><span class="k-opt-text">' + esc(q.options[i]) + "</span>"
        + (mark ? '<span class="k-opt-mark">' + mark + "</span>" : "") + "</button>";
    }
    var feedback = "";
    if (judged) {
      var ok = !!ans.correct;
      var head = '<div class="k-feedback-head"><span class="k-feedback-title">'
        + (ok ? "回答正确" : (q.kind === "multiple" ? "回答错误（少选、错选均不得分）" : "回答错误"))
        + '</span><span class="k-feedback-ans">正确答案：' + answerLetters(q) + "</span></div>";
      var redoNote = "";
      if (mode === "redo") {
        var w = store.wrong ? store.wrong[qid] : null;
        var rc = w ? Math.min(2, w.rightCount || 0) : 0;
        if (ok) {
          if (w && w.corrected) redoNote = '<div class="k-redo-note">已订正：累计答对 2 次，已移出错题本，可在「已订正」分组中查看或移回。</div>';
          else redoNote = '<div class="k-redo-note">答对：累计答对 ' + rc + " / 2 次，" + (rc >= 1 ? "再答对 1 次即标记「已订正」。" : "继续加油。") + "</div>";
        } else {
          redoNote = '<div class="k-redo-note k-redo-bad">答错：错误次数 +1（共 ' + (w ? w.count : 1) + " 次），已对次数保留（" + rc + " / 2 次）。</div>";
        }
      }
      feedback = '<div class="k-feedback ' + (ok ? "is-ok" : "is-bad") + '" data-feedback="' + (ok ? "ok" : "bad") + '">'
        + head + '<div class="k-explain">' + (q.explanation || "") + "</div>" + redoNote + "</div>";
    }
    var foot = "";
    if (!judged && q.kind === "multiple") {
      foot = '<div class="k-footbar"><span class="k-foot-hint">多选题 · 已选 ' + pending.length + " 项</span>"
        + '<button type="button" class="k-btn k-btn-primary" data-k-action="quiz-confirm"' + (pending.length ? "" : " disabled") + ">确定</button></div>";
    } else if (judged) {
      var last = idx >= total - 1;
      var label = last ? (mode === "redo" ? "查看小结" : "查看结果") : "下一题";
      foot = '<div class="k-footbar"><span class="k-foot-hint">已答 ' + Object.keys(sess.answers || {}).length + " / " + total + " 题</span>"
        + '<button type="button" class="k-btn k-btn-primary" data-k-action="quiz-next" data-last="' + (last ? "1" : "0") + '">' + label + "</button></div>";
    }
    var answeredCount = Object.keys(sess.answers || {}).length;
    var progPct = Math.round(((idx + (judged ? 1 : 0)) / total) * 100);
    var body = '<div class="k-quiz-progress"><span>第 ' + (idx + 1) + " / " + total + ' 题</span><div class="k-bar"><i style="width:' + progPct + '%"></i></div><span>' + (mode === "redo" ? "错题重做" : "专项刷题") + "</span></div>"
      + '<section class="k-card k-qcard" data-quiz-qid="' + esc(q.id) + '" data-kind="' + esc(q.kind) + '">'
      + '<div class="k-tags"><span class="k-tag k-tag-primary">' + esc(modShort(data, q.moduleId)) + "</span>"
      + '<span class="k-tag">' + esc(qSourceLine(q)) + "</span>"
      + '<span class="k-tag">' + qKindText(q) + " · " + qPoints(q) + " 分</span>"
      + (mode === "redo" ? '<span class="k-tag k-tag-warn">错题重做</span>' : "")
      + "</div>"
      + '<div class="k-stem">' + (q.stemHtml || "") + "</div>"
      + (judged ? "" : '<div class="k-qhint">' + (q.kind === "multiple" ? "多选题 · 选出所有正确选项后点「确定」" : "单选题 · 点选选项即判分") + "</div>")
      + '<div class="k-opts' + (q.kind === "multiple" ? " is-multi" : "") + '">' + optsHtml + "</div>"
      + feedback
      + "</section>"
      + '<p class="k-quiz-foot-note">已答 ' + answeredCount + " 题 · 退出后进度自动保存，可稍后继续</p>"
      + foot;
    return pageHtml("quiz", top, body, { immersive: true, mainClass: "k-main-foot" });
  }

  function renderPracticeResult() {
    var data = getPoliticsData();
    var store = getPoliticsStore();
    var res = store.lastPracticeResult;
    var top = topbarSub('<a class="k-iconbtn" href="#/kao/politics/practice" aria-label="返回">' + ic("back") + "</a>", "练习结果");
    if (!data || !res) {
      return pageHtml("practice-result", top, emptyState({ icon: "politics", title: "暂无练习结果", text: "完成一组专项刷题后，这里会显示正确率与各题型表现。", actionHtml: '<a class="k-btn k-btn-primary" href="#/kao/politics/practice">去刷题</a>' }), { immersive: true });
    }
    var pct = res.total ? Math.round(res.correct / res.total * 100) : 0;
    var sRate = res.single.total ? Math.round(res.single.correct / res.single.total * 100) : 0;
    var mRate = res.multiple.total ? Math.round(res.multiple.correct / res.multiple.total * 100) : 0;
    var wrongCount = (res.wrongQids || []).length;
    var body = '<section class="k-card k-result">'
      + '<div class="k-result-label">答对</div>'
      + '<div class="k-result-num">' + res.correct + "<small> / " + res.total + "</small></div>"
      + '<div class="k-result-rate">正确率 ' + pct + "% · " + esc(res.title || "专项刷题") + "</div>"
      + '<div class="k-result-again"><span class="k-tag">已完成</span><span class="k-tag">' + esc(fmtTime(res.at)) + "</span></div>"
      + "</section>"
      + '<div class="k-stat2">'
      + '<div data-stat="single"><div class="k-stat2-label">单选题</div><div class="k-stat2-num">' + res.single.correct + "<small> / " + res.single.total + "</small></div><div class=\"k-stat2-sub\">正确率 " + (res.single.total ? sRate + "%" : "—") + "</div></div>"
      + '<div data-stat="multiple"><div class="k-stat2-label">多选题</div><div class="k-stat2-num">' + res.multiple.correct + "<small> / " + res.multiple.total + "</small></div><div class=\"k-stat2-sub\">正确率 " + (res.multiple.total ? mRate + "%" : "—") + "</div></div>"
      + "</div>"
      + (wrongCount ? '<p class="k-result-note">答错的 ' + wrongCount + " 道题已自动收入错题本；重做时累计答对 2 次即可标记「已订正」。</p>" : '<p class="k-result-note">全部答对，没有新增错题。可以再来一组巩固一下。</p>')
      + '<div class="k-stack">'
      + (wrongCount ? '<button type="button" class="k-btn k-btn-primary k-btn-block" data-k-action="result-redo">重做错题（' + wrongCount + " 题）</button>" : "")
      + '<button type="button" class="k-btn ' + (wrongCount ? "k-btn-outline" : "k-btn-primary") + ' k-btn-block" data-k-action="result-again">再来一组</button>'
      + '<a class="k-btn k-btn-outline k-btn-block" href="#/kao/politics/practice">返回刷题首页</a>'
      + "</div>";
    return pageHtml("practice-result", top, body, { immersive: true });
  }

  function renderRedoResult() {
    var data = getPoliticsData();
    var store = getPoliticsStore();
    var res = store.lastRedoResult;
    var top = topbarSub('<a class="k-iconbtn" href="#/kao/politics/wrong" aria-label="返回错题本">' + ic("back") + "</a>", "重做小结");
    if (!data || !res) {
      return pageHtml("redo-result", top, emptyState({ icon: "politics", title: "暂无重做结果", text: "到错题本选择「重做错题」后，这里会显示订正情况。", actionHtml: '<a class="k-btn k-btn-primary" href="#/kao/politics/wrong">去错题本</a>' }), { immersive: true });
    }
    var pct = res.total ? Math.round(res.correct / res.total * 100) : 0;
    var pendingLeft = wrongPendingCount();
    var body = '<section class="k-card k-result">'
      + '<div class="k-result-label">本次重做答对</div>'
      + '<div class="k-result-num">' + res.correct + "<small> / " + res.total + "</small></div>"
      + '<div class="k-result-rate">正确率 ' + pct + "% · 错题重做</div>"
      + "</section>"
      + '<div class="k-stat2">'
      + '<div data-stat="corrected"><div class="k-stat2-label">本次新订正</div><div class="k-stat2-num">' + (res.newlyCorrected || 0) + ' <small>题</small></div><div class="k-stat2-sub">累计答对 2 次，已移出错题本</div></div>'
      + '<div data-stat="pending"><div class="k-stat2-label">仍待订正</div><div class="k-stat2-num">' + (res.stillPending || 0) + ' <small>题</small></div><div class="k-stat2-sub">答错错误次数 +1，已对次数保留</div></div>'
      + "</div>"
      + '<p class="k-result-note">' + (res.stillPending ? "还有 " + pendingLeft + " 道错题待订正，可继续重做；答对 1 次的题目再答对 1 次即完成订正。" : "本次涉及的错题已全部订正！" + (pendingLeft ? "错题本中还有 " + pendingLeft + " 道待订正。" : "错题本已全部订正。")) + "</p>"
      + '<div class="k-stack">'
      + '<a class="k-btn k-btn-primary k-btn-block" href="#/kao/politics/wrong">返回错题本</a>'
      + (pendingLeft ? '<button type="button" class="k-btn k-btn-outline k-btn-block" data-k-action="redo-continue">继续重做错题</button>' : "")
      + "</div>";
    return pageHtml("redo-result", top, body, { immersive: true });
  }

  function renderPapers() {
    var data = getPoliticsData();
    var store = getPoliticsStore();
    var top = topbarBrand(politicsTopRight());
    var seg = renderPoliticsSeg("papers");
    if (!data) {
      return pageHtml("papers", top, seg + emptyState({ icon: "politics", title: "政治题库未加载", text: "未找到政治题库数据（data/kao-politics.js）。", actionHtml: '<a class="k-btn k-btn-primary" href="#/kao/home">返回首页</a>' }), { tabs: true, tab: "politics" });
    }
    var best = examBestMap(store);
    var active = store.exam;
    var cards = "";
    data.papers.forEach(function (p) {
      var inProg = !!(active && active.paperId === p.id);
      var answered = inProg ? examAnsweredCount(data, active) : 0;
      var totalQ = (p.questionIds || []).length;
      var bestScore = best[p.id];
      var lastRep = examLastReport(store, p.id);
      var actions = "";
      if (inProg) {
        actions = '<a class="k-btn k-btn-primary" href="#/kao/politics/exam">继续考试</a><button type="button" class="k-btn k-btn-outline" data-k-action="exam-new" data-paper="' + esc(p.id) + '">重新开始</button>';
      } else {
        actions = '<button type="button" class="k-btn k-btn-primary" data-k-action="exam-start" data-paper="' + esc(p.id) + '">开始考试</button>';
        if (lastRep) actions += '<a class="k-btn k-btn-outline" href="#/kao/politics/exam/report/' + encodeURIComponent(lastRep.id) + '">查看报告</a>';
      }
      var pct = Math.round(answered / Math.max(1, totalQ) * 100);
      cards += '<article class="k-card k-paper" data-paper="' + esc(p.id) + '">'
        + '<div class="k-paper-head"><div class="k-paper-year">' + esc(p.year) + '</div><div class="k-paper-info">'
        + '<h2 class="k-paper-title">' + esc(p.title) + "</h2>"
        + '<p class="k-paper-meta">' + totalQ + " 题 · 单选 16 + 多选 17 · 满分 " + (p.fullScore || 50) + "</p></div></div>"
        + '<div class="k-paper-stats"><span>最好分 <b>' + (bestScore != null ? bestScore : "—") + (bestScore != null ? " / " + (p.fullScore || 50) : "") + "</b></span><span>已考 " + countExamHistory(store, p.id) + " 次</span><span>" + (p.minutes || 60) + " 分钟</span></div>"
        + (inProg ? '<div class="k-paper-prog"><div class="k-paper-prog-top"><span>进行中 · 已答 ' + answered + " / " + totalQ + "</span><span>" + pct + '%</span></div><div class="k-bar"><i style="width:' + pct + '%"></i></div></div>' : "")
        + '<div class="k-paper-actions">' + actions + "</div>"
        + "</article>";
    });
    var hist = (store.history || []).filter(function (h) { return h && h.type === "exam"; });
    var histHtml = "";
    if (hist.length) {
      histHtml = '<div class="k-card k-hist-list">' + hist.slice(0, 12).map(function (h) {
        return '<a class="k-hist-row" href="#/kao/politics/exam/report/' + encodeURIComponent(h.id) + '">'
          + '<span class="k-hist-main"><span class="k-hist-title">' + esc(h.title || "") + '</span><span class="k-hist-sub">' + esc(fmtFullTime(h.at)) + " · " + esc(historyTimeLabel(h)) + "</span></span>"
          + '<span class="k-hist-score">' + (h.score || 0) + "<small>/" + (h.fullScore || 50) + "</small></span></a>";
      }).join("") + "</div>";
    } else {
      histHtml = '<div class="k-card k-hist-empty">暂无考试记录，完成一套真题后会显示在这里。</div>';
    }
    var body = seg
      + '<div class="k-sec-head"><h2 class="k-sec-title">历年真题（选择题）</h2><span class="k-sec-more">2027 → 2022</span></div>'
      + '<p class="k-page-desc">近 ' + data.papers.length + ' 年真题选择题，每套 33 题（单选 16 + 多选 17），满分 50 分。可选限时 60 分钟或不限时，交卷后统一判分并生成报告。</p>'
      + cards
      + (data.papers.length < 6 ? '<p class="k-demo-tip">当前为 DEMO 数据，仅含 ' + data.papers.length + " 套示例卷；正式题库包含 2027–2022 共 6 套真题。</p>" : "")
      + '<div class="k-sec-head"><h2 class="k-sec-title">考试记录</h2><span class="k-sec-more">' + hist.length + " 次</span></div>"
      + histHtml;
    return pageHtml("papers", top, body, { tabs: true, tab: "politics" });
  }

  function renderExam() {
    var data = getPoliticsData();
    var store = getPoliticsStore();
    var ex = store.exam;
    var top = topbarSub(
      '<button type="button" class="k-iconbtn" data-k-action="exam-exit" aria-label="退出考试">' + ic("back") + "</button>",
      ex ? shortPaperTitle(ex.title) : "真题考试",
      ex ? '<span class="k-countdown" data-k-countdown>' + countdownText(ex) + "</span>" : ""
    );
    if (!data) {
      return pageHtml("exam", top, emptyState({ icon: "politics", title: "政治题库未加载", text: "未找到政治题库数据（data/kao-politics.js）。", actionHtml: '<a class="k-btn k-btn-primary" href="#/kao/home">返回首页</a>' }), { immersive: true });
    }
    if (!ex) {
      return pageHtml("exam", top, emptyState({ icon: "clock", title: "没有进行中的考试", text: "可返回真题列表，选择一套试卷开始考试。", actionHtml: '<a class="k-btn k-btn-primary" href="#/kao/politics/papers">返回真题列表</a>' }), { immersive: true });
    }
    var paper = examPaper(data, ex.paperId);
    if (!paper) {
      return pageHtml("exam", top, emptyState({ icon: "politics", title: "试卷数据不存在", text: "当前考试对应的试卷不在题库中，请返回真题列表重新选择。", actionHtml: '<a class="k-btn k-btn-primary" href="#/kao/politics/papers">返回真题列表</a>' }), { immersive: true });
    }
    var qids = (paper.questionIds || []).filter(function (id) { return !!data.qMap[id]; });
    if (!qids.length) {
      return pageHtml("exam", top, emptyState({ icon: "politics", title: "试卷题目缺失", text: "该套试卷的题目数据不完整。", actionHtml: '<a class="k-btn k-btn-primary" href="#/kao/politics/papers">返回真题列表</a>' }), { immersive: true });
    }
    var idx = Math.max(0, Math.min(qids.length - 1, ex.index || 0));
    var q = data.qMap[qids[idx]];
    var choice = ex.answers ? ex.answers[qids[idx]] : undefined;
    var answered = isAnsweredChoice(q, choice);
    var selected = answered ? (q.kind === "multiple" ? choice : [choice]) : [];
    var optsHtml = "";
    for (var i = 0; i < q.options.length; i++) {
      var isSel = selected.indexOf(i) >= 0;
      var cls = "k-opt" + (isSel ? " is-selected" : "");
      var mark = q.kind === "multiple" && isSel ? "✓" : "";
      optsHtml += '<button type="button" class="' + cls + '" data-k-action="exam-pick" data-opt="' + i + '">'
        + '<span class="k-opt-key">' + LETTERS[i] + '</span><span class="k-opt-text">' + esc(q.options[i]) + "</span>"
        + (mark ? '<span class="k-opt-mark">' + mark + "</span>" : "") + "</button>";
    }
    var answeredCount = examAnsweredCount(data, ex);
    var idxPct = Math.round(idx / qids.length * 100);
    var last = idx >= qids.length - 1;
    var body = '<div class="k-exam-bar"><span class="k-exam-pos">第 ' + (idx + 1) + " / " + qids.length + ' 题</span>'
      + '<div class="k-bar"><i style="width:' + idxPct + '%"></i></div>'
      + '<button type="button" class="k-textbtn k-card-open" data-k-action="open-card">答题卡</button></div>'
      + '<section class="k-card k-qcard" data-quiz-qid="' + esc(q.id) + '" data-kind="' + esc(q.kind) + '">'
      + '<div class="k-tags"><span class="k-tag k-tag-primary">' + esc(modShort(data, q.moduleId)) + "</span>"
      + '<span class="k-tag">' + qKindText(q) + " · " + qPoints(q) + " 分</span>"
      + '<span class="k-tag">第 ' + (idx + 1) + " 题</span></div>"
      + '<div class="k-stem">' + (q.stemHtml || "") + "</div>"
      + '<div class="k-qhint">' + (q.kind === "multiple" ? "多选题 · 可选多项，交卷后统一判分" : "单选题 · 选出最符合题意的一项，交卷后统一判分") + "</div>"
      + '<div class="k-opts' + (q.kind === "multiple" ? " is-multi" : "") + '">' + optsHtml + "</div>"
      + "</section>"
      + '<p class="k-quiz-foot-note">已答 ' + answeredCount + " / " + qids.length + " 题 · 答案自动保存" + (ex.mode === "timed" ? " · 限时 " + (ex.minutes || 60) + " 分钟" : " · 不限时") + (ex.mode === "timed" ? " · 时间到自动交卷" : "") + "</p>"
      + '<div class="k-footbar"><div class="k-foot-actions">'
      + '<button type="button" class="k-btn k-btn-outline" data-k-action="exam-prev"' + (idx === 0 ? " disabled" : "") + ">上一题</button>"
      + '<button type="button" class="k-btn k-btn-primary" data-k-action="exam-next">' + (last ? "去交卷" : "下一题") + "</button>"
      + "</div></div>";
    return pageHtml("exam", top, body, { immersive: true, mainClass: "k-main-foot", route: "exam" });
  }

  function renderReport(hid) {
    var data = getPoliticsData();
    var store = getPoliticsStore();
    var top = topbarSub('<a class="k-iconbtn" href="#/kao/politics/papers" aria-label="返回真题列表">' + ic("back") + "</a>", "考试报告");
    var rec = null;
    (store.history || []).forEach(function (h) { if (h && h.id === hid) rec = h; });
    if (!rec || rec.type !== "exam") {
      return pageHtml("report", top, emptyState({ icon: "politics", title: "未找到该考试报告", text: "记录可能已被清空，返回真题列表重新开始吧。", actionHtml: '<a class="k-btn k-btn-primary" href="#/kao/politics/papers">返回真题列表</a>' }), { immersive: true });
    }
    var qMap = data ? data.qMap : {};
    var full = rec.fullScore || 50;
    var pct = rec.total ? Math.round((rec.correct || 0) / rec.total * 100) : 0;
    var sRate = rec.single && rec.single.total ? Math.round(rec.single.correct / rec.single.total * 100) : 0;
    var mRate = rec.multiple && rec.multiple.total ? Math.round(rec.multiple.correct / rec.multiple.total * 100) : 0;
    var modeTxt = rec.mode === "timed" ? "限时 " + (rec.minutes || 60) + " 分钟" : "不限时";
    var body = '<section class="k-card k-report-hero">'
      + '<div class="k-report-label">得分</div>'
      + '<div class="k-report-score">' + (rec.score || 0) + "<small> / " + full + "</small></div>"
      + '<div class="k-report-rate">正确率 ' + pct + "% · 答对 " + (rec.correct || 0) + " / " + (rec.total || 0) + " 题 · 已答 " + (rec.answered || 0) + " 题</div>"
      + '<div class="k-report-meta"><span>' + esc(rec.title || "") + "</span><span>" + esc(fmtFullTime(rec.at)) + "</span><span>" + modeTxt + " · 用时 " + fmtClock((rec.elapsedMs || 0) / 1000) + "</span></div>"
      + "</section>"
      + '<div class="k-stat2">'
      + '<div data-stat="single"><div class="k-stat2-label">单选题（每题 1 分）</div><div class="k-stat2-num">' + (rec.single ? rec.single.correct : 0) + "<small> / " + (rec.single ? rec.single.total : 16) + '</small></div><div class="k-stat2-sub">正确率 ' + (rec.single && rec.single.total ? sRate + "%" : "—") + "</div></div>"
      + '<div data-stat="multiple"><div class="k-stat2-label">多选题（每题 2 分）</div><div class="k-stat2-num">' + (rec.multiple ? rec.multiple.correct : 0) + "<small> / " + (rec.multiple ? rec.multiple.total : 17) + '</small></div><div class="k-stat2-sub">正确率 ' + (rec.multiple && rec.multiple.total ? mRate + "%" : "—") + "</div></div>"
      + "</div>";
    var mods = rec.modules || [];
    if (mods.length) {
      body += '<div class="k-sec-head"><h2 class="k-sec-title">模块表现</h2></div><div class="k-card k-mod-list">' + mods.map(function (m) {
        var mp = m.total ? Math.round(m.correct / m.total * 100) : 0;
        return '<div class="k-mod-row"><div class="k-mod-top"><span class="k-mod-name">' + esc(m.short || modShort(data, m.id)) + '</span><span class="k-mod-val">' + m.correct + " / " + m.total + " · " + mp + '%</span></div><div class="k-bar"><i style="width:' + mp + '%"></i></div></div>';
      }).join("") + "</div>";
    }
    var byQid = {};
    (rec.details || []).forEach(function (d) { if (d && d.qid) byQid[d.qid] = d; });
    var qids = Array.isArray(rec.questionIds) && rec.questionIds.length ? rec.questionIds : (rec.details || []).map(function (d) { return d.qid; });
    var reviewHtml = "";
    qids.forEach(function (qid, i) {
      var q = qMap[qid];
      var d = byQid[qid] || {};
      if (!q) {
        reviewHtml += '<article class="k-card k-review-item" data-review="' + esc(qid) + '"><div class="k-review-head"><span class="k-review-num">' + pad2(i + 1) + '</span><span class="k-muted">题目数据缺失（' + esc(qid) + "）</span></div></article>";
        return;
      }
      var ans = d.choice;
      var hasAns = isAnsweredChoice(q, ans);
      var ok = !!d.correct;
      var status = hasAns ? (ok ? "正确" : "错误") : "未答";
      var userTxt = hasAns ? choiceLetters(ans, q) : "未答";
      reviewHtml += '<article class="k-card k-review-item ' + (ok ? "is-ok" : "is-bad") + '" data-review="' + esc(qid) + '">'
        + '<div class="k-review-head"><span class="k-review-num">' + pad2(i + 1) + "</span>"
        + '<span class="k-tag">' + esc(modShort(data, q.moduleId)) + '</span><span class="k-tag">' + qKindText(q) + '</span>'
        + '<span class="k-review-res ' + (ok ? "is-ok" : "is-bad") + '">' + status + "</span></div>"
        + '<div class="k-stem k-review-stem">' + (q.stemHtml || "") + "</div>"
        + '<div class="k-review-ans"><span>你的答案 <b>' + esc(userTxt) + '</b></span><span>正确答案 <b class="k-ok-text">' + answerLetters(q) + "</b></span></div>"
        + '<div class="k-expl-label">解析</div>'
        + '<div class="k-explain">' + (q.explanation || "") + "</div>"
        + "</article>";
    });
    body += '<div class="k-sec-head"><h2 class="k-sec-title">逐题回顾</h2><span class="k-sec-more">' + qids.length + " 题</span></div>"
      + (data ? "" : '<p class="k-demo-tip">政治题库数据未加载，仅能显示得分统计。</p>')
      + reviewHtml
      + '<div class="k-stack k-report-foot"><a class="k-btn k-btn-primary k-btn-block" href="#/kao/politics/papers">返回真题列表</a></div>';
    return pageHtml("report", top, body, { immersive: true });
  }

  function renderWrong() {
    var data = getPoliticsData();
    var store = getPoliticsStore();
    var top = topbarBrand(politicsTopRight());
    var seg = renderPoliticsSeg("wrong");
    if (!data) {
      return pageHtml("wrong", top, seg + emptyState({ icon: "politics", title: "政治题库未加载", text: "未找到政治题库数据（data/kao-politics.js），无法查看错题本。", actionHtml: '<a class="k-btn k-btn-primary" href="#/kao/home">返回首页</a>' }), { tabs: true, tab: "politics" });
    }
    var pendingAll = wrongPendingList(store, data);
    var correctedAll = [];
    Object.keys(store.wrong || {}).forEach(function (qid) {
      var w = store.wrong[qid];
      if (w && w.corrected && data.qMap[qid]) correctedAll.push({ qid: qid, q: data.qMap[qid], w: w });
    });
    correctedAll.sort(function (a, b) { return (b.w.correctedAt || 0) - (a.w.correctedAt || 0); });
    var tab = wrongFilters.tab === "corrected" ? "corrected" : "pending";
    function matchFilter(it) {
      var q = it.q;
      if (wrongFilters.module !== "all" && q.moduleId !== wrongFilters.module) return false;
      if (wrongFilters.source !== "all" && qSourceText(q) !== wrongFilters.source) return false;
      if (wrongFilters.kind !== "all" && q.kind !== wrongFilters.kind) return false;
      return true;
    }
    var pending = pendingAll.filter(matchFilter);
    var corrected = correctedAll.filter(matchFilter);
    var filterActive = wrongFilters.module !== "all" || wrongFilters.source !== "all" || wrongFilters.kind !== "all";
    var moduleChips = '<button type="button" class="k-chip' + (wrongFilters.module === "all" ? " is-active" : "") + '" data-k-action="wfilter-module" data-value="all">全部</button>'
      + data.modules.map(function (m) {
        return '<button type="button" class="k-chip' + (wrongFilters.module === m.id ? " is-active" : "") + '" data-k-action="wfilter-module" data-value="' + esc(m.id) + '">' + esc(m.short || m.name || m.id) + "</button>";
      }).join("");
    var sourceChips = [["all", "全部"], ["真题", "真题"], ["原创", "原创"]].map(function (s) {
      return '<button type="button" class="k-chip' + (wrongFilters.source === s[0] ? " is-active" : "") + '" data-k-action="wfilter-source" data-value="' + esc(s[0]) + '">' + s[1] + "</button>";
    }).join("");
    var kindChips = [["all", "全部"], ["single", "单选"], ["multiple", "多选"]].map(function (k) {
      return '<button type="button" class="k-chip' + (wrongFilters.kind === k[0] ? " is-active" : "") + '" data-k-action="wfilter-kind" data-value="' + k[0] + '">' + k[1] + "</button>";
    }).join("");
    var filtersHtml = '<div class="k-card k-filter-card">'
      + '<div class="k-filter-row"><span class="k-filter-label">模块</span><div class="k-chips">' + moduleChips + "</div></div>"
      + '<div class="k-filter-row"><span class="k-filter-label">来源</span><div class="k-chips">' + sourceChips + "</div></div>"
      + '<div class="k-filter-row"><span class="k-filter-label">题型</span><div class="k-chips">' + kindChips + "</div></div>"
      + "</div>";
    var tabsHtml = '<div class="k-subseg" role="tablist">'
      + '<button type="button" class="k-subseg-item' + (tab === "pending" ? " is-active" : "") + '" data-k-action="wrong-tab" data-value="pending">待订正 <span class="k-subseg-num">' + pendingAll.length + "</span></button>"
      + '<button type="button" class="k-subseg-item' + (tab === "corrected" ? " is-active" : "") + '" data-k-action="wrong-tab" data-value="corrected">已订正 <span class="k-subseg-num">' + correctedAll.length + "</span></button>"
      + "</div>";
    var list = tab === "pending" ? pending : corrected;
    var rowsHtml = "";
    list.forEach(function (it) {
      var q = it.q, w = it.w;
      var stem = truncate(stripTags(q.stemHtml), 120);
      var src = qSourceText(q);
      if (tab === "pending") {
        var rc = Math.min(2, w.rightCount || 0);
        rowsHtml += '<article class="k-wrong-item" data-qid="' + esc(q.id) + '">'
          + '<div class="k-wrong-top"><span class="k-wrong-count">×' + (w.count || 1) + "</span>"
          + '<span class="k-tag">' + esc(modShort(data, q.moduleId)) + '</span><span class="k-tag">' + esc(src) + '</span><span class="k-tag">' + qKindText(q) + "</span>"
          + '<span class="k-wrong-progress">已对 ' + rc + " / 2 次</span></div>"
          + '<div class="k-wrong-stem">' + esc(stem) + "</div>"
          + '<div class="k-wrong-meta">上次错选 <b>' + esc(w.lastWrongChoice || "未答") + "</b> · 正确答案 <b>" + answerLetters(q) + "</b> · " + (w.lastWrongAt ? fmtTime(w.lastWrongAt) : "") + "</div>"
          + '<div class="k-wrong-foot"><span class="k-wrong-tip">' + (rc === 1 ? "再答对 1 次即订正" : "重做答对累计 2 次订正") + '</span><button type="button" class="k-mini-btn" data-k-action="redo-one" data-qid="' + esc(q.id) + '">重做</button></div>'
          + "</article>";
      } else {
        rowsHtml += '<article class="k-wrong-item is-corrected" data-qid="' + esc(q.id) + '">'
          + '<div class="k-wrong-top"><span class="k-wrong-count">×' + (w.count || 1) + "</span>"
          + '<span class="k-tag">' + esc(modShort(data, q.moduleId)) + '</span><span class="k-tag">' + esc(src) + '</span><span class="k-tag">' + qKindText(q) + "</span>"
          + '<span class="k-tag k-tag-success k-wrong-done">已订正</span></div>'
          + '<div class="k-wrong-stem">' + esc(stem) + "</div>"
          + '<div class="k-wrong-meta">累计答对 2 次' + (w.correctedAt ? " · " + fmtTime(w.correctedAt) + " 订正" : "") + " · 正确答案 <b>" + answerLetters(q) + "</b></div>"
          + '<div class="k-wrong-foot"><span class="k-wrong-tip">已移出待订正列表</span><button type="button" class="k-mini-btn" data-k-action="wrong-restore" data-qid="' + esc(q.id) + '">移回错题本</button></div>'
          + "</article>";
      }
    });
    var actionHtml = "";
    if (tab === "pending") {
      if (pending.length) {
        actionHtml = '<div class="k-wrong-actions">'
          + '<button type="button" class="k-btn k-btn-primary k-btn-block" data-k-action="wrong-start">重做错题（' + pending.length + " 题）</button>"
          + (filterActive ? '<button type="button" class="k-btn-text" data-k-action="wfilter-clear">清除筛选</button>' : "")
          + "</div>";
      }
    } else if (filterActive && corrected.length === 0 && correctedAll.length > 0) {
      actionHtml = '<div class="k-wrong-actions"><button type="button" class="k-btn k-btn-outline k-btn-block" data-k-action="wfilter-clear">清除筛选</button></div>';
    }
    var emptyHtml = "";
    if (!list.length) {
      if (tab === "pending") {
        if (pendingAll.length === 0) {
          if (correctedAll.length === 0) {
            emptyHtml = emptyState({ icon: "check", title: "还没有错题", text: "专项刷题或真题中答错的题会自动收集到这里，答对 2 次即可订正移出。", actionHtml: '<a class="k-btn k-btn-primary" href="#/kao/politics/practice">去刷题</a>' });
          } else {
            emptyHtml = emptyState({
              icon: "check", title: "错题已全部订正", text: "共 " + correctedAll.length + " 道错题已累计答对 2 次并移出，可随时在「已订正」中查看或移回错题本。",
              actionHtml: '<button type="button" class="k-btn k-btn-primary" data-k-action="wrong-tab" data-value="corrected">查看已订正（' + correctedAll.length + "）</button>"
            });
          }
        } else {
          emptyHtml = emptyState({
            icon: "politics", title: "当前筛选下没有错题", text: "错题本中共有 " + pendingAll.length + " 道待订正题目，可清除筛选查看全部。",
            actionHtml: '<button type="button" class="k-btn k-btn-primary" data-k-action="wfilter-clear">清除筛选</button>'
          });
        }
      } else {
        if (correctedAll.length === 0) {
          emptyHtml = emptyState({ icon: "bookmark", title: "暂无已订正题目", text: "错题重做累计答对 2 次后会自动标记「已订正」并移到这里。", actionHtml: pendingAll.length ? '<button type="button" class="k-btn k-btn-primary" data-k-action="wrong-tab" data-value="pending">查看待订正（' + pendingAll.length + "）</button>" : "" });
        } else {
          emptyHtml = emptyState({
            icon: "politics", title: "当前筛选下没有已订正题目", text: "已订正分组共有 " + correctedAll.length + " 道题。",
            actionHtml: '<button type="button" class="k-btn k-btn-primary" data-k-action="wfilter-clear">清除筛选</button>'
          });
        }
      }
    }
    var body = seg
      + '<div class="k-wrong-head"><div><h2 class="k-wrong-title">错题本</h2><p class="k-wrong-desc">默认按「错误次数多 → 最近答错」排序。重做答对累计 2 次自动订正；答错错误次数 +1，已对次数保留。</p></div></div>'
      + tabsHtml
      + filtersHtml
      + actionHtml
      + rowsHtml
      + emptyHtml;
    return pageHtml("wrong", top, body, { tabs: true, tab: "politics" });
  }

  /* =========================================================
   * 11. 渲染：英语 · 单词
   * ========================================================= */
  function renderWords() {
    var data = getVocabData();
    var top = topbarBrand("");
    var seg = renderEnglishSeg("words");
    if (!data) {
      return pageHtml("words", top, seg + emptyState({
        icon: "english", title: "单词数据未加载", text: "未找到词库数据（data/kao-vocab.js），单词模块暂不可用，阅读与政治等其他模块不受影响。",
        actionHtml: '<a class="k-btn k-btn-primary" href="#/kao/home">返回首页</a>'
      }), { tabs: true, tab: "english" });
    }
    var ov = vocabOverview();
    var pct = Math.min(100, Math.round(ov.todayNew / Math.max(1, ov.goal) * 100));
    var session = ov.session;
    var remain = session && session.queue ? session.queue.length : 0;
    var btnHtml, stateText;
    if (session) {
      stateText = "进行中 · 本轮还剩 " + remain + " 词";
      btnHtml = '<a class="k-btn k-btn-primary k-btn-block" href="#/kao/english/words/study">继续学习</a>';
    } else if (ov.completedToday) {
      stateText = "今日任务已完成 ✓";
      btnHtml = '<a class="k-btn k-btn-primary k-btn-block" href="#/kao/english/words/study">查看今日小结</a>';
    } else if (ov.pending) {
      stateText = ov.dueCount > 0 ? "先复习到期词 " + ov.dueCount + " 个，再学新词" : "今日计划新学 " + Math.min(ov.remainingNew, ov.unseenCount) + " 词";
      btnHtml = '<a class="k-btn k-btn-primary k-btn-block" href="#/kao/english/words/study">开始学习</a>';
    } else {
      stateText = ov.mastered >= ov.total ? "全部单词已掌握" : "今日没有新词和到期复习";
      btnHtml = '<button type="button" class="k-btn k-btn-primary k-btn-block" disabled>今日暂无任务</button>';
    }
    var goalChips = data.goalOptions.map(function (g) {
      return '<button type="button" class="k-chip' + (ov.goal === g ? " is-active" : "") + '" data-k-action="goal-set" data-goal="' + g + '">' + g + " 词 / 天</button>";
    }).join("");
    var body = seg
      + '<section class="k-card k-words-today">'
      + '<div class="k-wt-head"><span class="k-wt-label">今日进度</span><span class="k-wt-state">' + esc(stateText) + "</span></div>"
      + '<div class="k-wt-num"><span class="k-num">' + ov.todayNew + "</span><small> / " + ov.goal + " 词</small></div>"
      + '<div class="k-bar"><i style="width:' + pct + '%"></i></div>'
      + '<div class="k-wt-stats">'
      + '<div><b class="k-num">' + ov.dueCount + "</b><span>待复习</span></div>"
      + '<div><b class="k-num">' + ov.mastered + "</b><span>已掌握</span></div>"
      + '<div><b class="k-num">' + (ov.total - ov.seen) + "</b><span>未学</span></div>"
      + "</div>"
      + btnHtml
      + "</section>"
      + '<a class="k-card k-entry" href="#/kao/english/words/list" data-entry="wordlist">'
      + '<span class="k-entry-icon">' + ic("bookopen", 22) + "</span>"
      + '<span class="k-entry-main"><span class="k-entry-title">单词表</span><span class="k-entry-sub">共 ' + ov.total + " 词 · 已学 " + ov.seen + " · 已掌握 " + ov.mastered + "</span></span>"
      + '<span class="k-chevron">' + ic("next", 18) + "</span></a>"
      + '<section class="k-card k-goal-card">'
      + '<div class="k-goal-head"><span class="k-entry-title">学习设置 · 每日目标</span><span class="k-goal-cur">' + ov.goal + " 词 / 天</span></div>"
      + '<div class="k-chips k-goal-chips">' + goalChips + "</div>"
      + '<p class="k-goal-note">每日目标只限制当天新词数量；到期复习词优先安排，不占目标额度。学习进度与队列实时保存，可随时退出续做。</p>'
      + "</section>"
      + '<p class="k-demo-tip">DEMO 数据：2 个 List、64 词（w0001 / w0033 / w0034 带可播放示例音频，w0003 为失效路径用于测试降级，其余无音频隐藏喇叭）；正式数据 5500 词均带内置音频。</p>';
    return pageHtml("words", top, body, { tabs: true, tab: "english" });
  }

  function renderWordStudy() {
    var data = getVocabData();
    var top = topbarSub('<a class="k-iconbtn" href="#/kao/english/words" aria-label="返回单词首页">' + ic("back") + "</a>", "今日单词", "");
    if (!data) {
      return pageHtml("study", top, emptyState({ icon: "english", title: "单词数据未加载", text: "未找到词库数据（data/kao-vocab.js）。", actionHtml: '<a class="k-btn k-btn-primary" href="#/kao/home">返回首页</a>' }), { immersive: true });
    }
    var res = ensureVocabSession();
    var store = getVocabStore();
    if (res.state === "done") {
      var s = res.summary || store.lastSummary || {};
      var title = s.empty ? "今日暂无任务" : "今日任务完成";
      var bodyDone = '<div class="k-study-done">'
        + '<div class="k-done-badge">' + ic("check", 30) + "</div>"
        + '<h2 class="k-done-title">' + title + "</h2>"
        + '<p class="k-done-sub">' + todayLabel() + " · 今日目标 " + store.goal + " 词</p>"
        + '<div class="k-card k-done-stats"><div class="k-done-grid">'
        + '<div><b class="k-num">' + (s.newCount || 0) + "</b><span>新学单词</span></div>"
        + '<div><b class="k-num">' + (s.reviewCount || 0) + "</b><span>复习单词</span></div>"
        + '<div><b class="k-num">' + (s.known || 0) + "</b><span>认识</span></div>"
        + '<div><b class="k-num">' + (s.fuzzy || 0) + "</b><span>模糊</span></div>"
        + '<div><b class="k-num">' + (s.unknown || 0) + "</b><span>不认识</span></div>"
        + "</div></div>"
        + '<p class="k-done-note">' + (s.empty ? "今天没有到期复习词，也没有可学的新词。可以调整每日目标，或去单词表复习已学词汇。" : "模糊与不认识的单词已安排优先复习，明天会再次到期出现；累计已掌握 " + (vocabOverview().mastered) + " 词。") + "</p>"
        + '<div class="k-done-actions"><a class="k-btn k-btn-primary k-btn-block" href="#/kao/english/words">返回单词首页</a><a class="k-btn k-btn-outline k-btn-block" href="#/kao/english/words/list">查看单词表</a></div>'
        + "</div>";
      return pageHtml("study", top, bodyDone, { immersive: true });
    }
    var sess = res.session;
    var queueLen = sess.queue ? sess.queue.length : 0;
    if (sess.summary) {
      var sm = sess.summary;
      var bodySum = '<div class="k-study-summary">'
        + '<div class="k-sum-head">阶段小结</div>'
        + '<h2 class="k-sum-title">已完成 30 词</h2>'
        + '<p class="k-sum-sub">本轮还剩 ' + queueLen + " 个词（含模糊 / 不认识重现）</p>"
        + '<div class="k-card k-sum-card"><div class="k-sum-grid">'
        + '<div class="k-sum-known"><b class="k-num">' + sm.known + "</b><span>认识</span></div>"
        + '<div class="k-sum-fuzzy"><b class="k-num">' + sm.fuzzy + "</b><span>模糊</span></div>"
        + '<div class="k-sum-unknown"><b class="k-num">' + sm.unknown + "</b><span>不认识</span></div>"
        + "</div></div>"
        + '<p class="k-done-note">模糊与不认识的单词会在本轮稍后再次出现，帮助加深记忆；不翻面也可以直接点「认识」。</p>'
        + '<button type="button" class="k-btn k-btn-primary k-btn-block" data-k-action="study-continue">继续学习（剩 ' + queueLen + " 词）</button>"
        + "</div>";
      return pageHtml("study", top, bodySum, { immersive: true });
    }
    var item = sess.queue && sess.queue[0];
    var w = item ? data.byId[item.id] : null;
    if (!w) {
      return pageHtml("study", top, emptyState({ icon: "english", title: "词条数据缺失", text: "队列中的单词在当前词库中不存在，请返回单词首页重新开始。", actionHtml: '<a class="k-btn k-btn-primary" href="#/kao/english/words">返回单词首页</a>' }), { immersive: true });
    }
    var judged = sess.judged || 0;
    var totalNow = judged + queueLen;
    var pct = totalNow > 0 ? Math.round(judged / totalNow * 100) : 0;
    var isReview = item.type === "review" || (item.repeat || 0) > 0;
    var wordCls = w.word.length > 12 ? " is-long" : "";
    var audioHtml = "";
    var speaker = "";
    if (w.audio) {
      audioHtml = '<audio class="k-audio" data-k-audio preload="none" src="' + esc(w.audio) + '"></audio>';
      speaker = '<button type="button" class="k-speaker" data-k-action="play-audio" aria-label="播放发音">' + ic("volume", 22) + "</button>";
    }
    var tags = (w.tags || []).map(function (t) {
      return '<span class="k-tag' + (t === "高频" ? " k-tag-primary" : (t === "熟词僻义" ? " k-tag-warn" : "")) + '">' + esc(t) + "</span>";
    }).join("");
    var typeTag = (item.repeat || 0) > 0 ? "本轮重现" : (isReview ? "复习" : "新词");
    var card = '<div class="k-wordcard" data-k-action="flip-card" data-wid="' + esc(w.id) + '" role="button" tabindex="0" aria-label="单词卡片，轻点翻面">'
      + '<div class="k-wordcard-inner">'
      + '<div class="k-face k-face-front">' + speaker + audioHtml
      + '<div class="k-front-center"><div class="k-word-main' + wordCls + '">' + esc(w.word) + "</div>"
      + '<div class="k-word-phonetic">' + esc(w.phonetic || "") + "</div>"
      + '<div class="k-word-tags"><span class="k-tag ' + (isReview ? "k-tag-warn" : "k-tag-primary") + '">' + typeTag + "</span>" + tags + "</div></div>"
      + '<div class="k-flip-hint">轻点卡片看释义</div>'
      + "</div>"
      + '<div class="k-face k-face-back">'
      + '<div class="k-back-word">' + esc(w.word) + ' <span class="k-back-phon">' + esc(w.phonetic || "") + "</span></div>"
      + '<div class="k-back-meaning">' + (w.pos ? '<span class="k-pos">' + esc(w.pos) + "</span> " : "") + esc(w.meaning || "") + "</div>"
      + (w.example ? '<div class="k-back-sec"><div class="k-back-label">例句</div><div class="k-back-ex">' + esc(w.example) + '</div><div class="k-back-exzh">' + esc(w.exampleZh || "") + "</div></div>" : "")
      + (w.phrase ? '<div class="k-back-sec"><div class="k-back-label">常见搭配</div><div class="k-back-phrase">' + esc(w.phrase) + "</div></div>" : "")
      + '<div class="k-back-sec"><div class="k-back-label">记忆盒</div><div class="k-back-phrase">' + vocabBoxDesc(store, w.id) + "</div></div>"
      + '<div class="k-flip-hint">轻点卡片返回正面</div>'
      + "</div></div></div>";
    var rateRow = '<div class="k-rate-row">'
      + '<button type="button" class="k-rate k-rate-unknown" data-k-action="rate" data-rate="unknown"><span class="k-rate-label"><i class="k-rate-dot"></i>不认识</span><span class="k-rate-sub">回到第 0 盒</span></button>'
      + '<button type="button" class="k-rate k-rate-fuzzy" data-k-action="rate" data-rate="fuzzy"><span class="k-rate-label"><i class="k-rate-dot"></i>模糊</span><span class="k-rate-sub">稍后再现</span></button>'
      + '<button type="button" class="k-rate k-rate-know" data-k-action="rate" data-rate="know"><span class="k-rate-label"><i class="k-rate-dot"></i>认识</span><span class="k-rate-sub">升一盒</span></button>'
      + "</div>";
    var body = '<div class="k-study-top"><span>今日 <b class="k-num">' + (store.today.newCount || 0) + "</b> / " + store.goal + ' 词</span><span>本轮进度 ' + judged + " / " + totalNow + "</span></div>"
      + '<div class="k-bar k-study-bar"><i style="width:' + pct + '%"></i></div>'
      + card + rateRow
      + '<p class="k-rate-tip">不翻面也可直接点「认识」。认识 → 升一盒（间隔 1 / 2 / 4 / 7 天；第 5 盒再答对即 15 天后巩固并标记已掌握）；模糊 → 留在当前盒并在本轮稍后再现；不认识 → 回到第 0 盒并在本轮重刷。</p>';
    return pageHtml("study", top, body, { immersive: true });
  }
  function vocabBoxDesc(store, id) {
    var rec = store.words[id];
    if (!rec || !rec.seen) return "新词 · 尚未学习";
    if (rec.mastered) return "已掌握 · 15 天后巩固（不再进入日常队列）";
    return "第 " + (rec.box || 0) + " 盒 · 下次复习 " + (rec.due || "—") + (rec.lastDay === todayStr() ? "（今日已学）" : "");
  }
  function renderWordList() {
    var data = getVocabData();
    var top = topbarSub('<a class="k-iconbtn" href="#/kao/english/words" aria-label="返回单词首页">' + ic("back") + "</a>", "单词表", data ? '<span class="k-top-meta">' + data.words.length + " 词</span>" : "");
    if (!data) {
      return pageHtml("wordlist", top, emptyState({ icon: "english", title: "单词数据未加载", text: "未找到词库数据（data/kao-vocab.js）。", actionHtml: '<a class="k-btn k-btn-primary" href="#/kao/home">返回首页</a>' }), { immersive: true });
    }
    var store = getVocabStore();
    ensureVocabDay(store);
    var counts = { all: 0, new: 0, mastered: 0, high: 0 };
    data.words.forEach(function (w) {
      var s = vocabWordState(store, w.id);
      counts.all++;
      if (s.status === "new") counts.new++;
      if (s.status === "mastered") counts.mastered++;
      if ((w.tags || []).indexOf("高频") >= 0) counts.high++;
    });
    var filters = [["all", "全部"], ["new", "未学"], ["mastered", "已掌握"], ["high", "高频"]];
    var chips = filters.map(function (f) {
      return '<button type="button" class="k-chip' + (wordListFilter === f[0] ? " is-active" : "") + '" data-k-action="wl-filter" data-value="' + f[0] + '">' + f[1] + " " + counts[f[0]] + "</button>";
    }).join("");
    var groupsHtml = "";
    data.lists.forEach(function (list) {
      var rows = "";
      list.wordIds.forEach(function (id) {
        var w = data.byId[id];
        if (!w) return;
        var s = vocabWordState(store, id);
        if (wordListFilter === "new" && s.status !== "new") return;
        if (wordListFilter === "mastered" && s.status !== "mastered") return;
        if (wordListFilter === "high" && (w.tags || []).indexOf("高频") < 0) return;
        var stateTxt = s.status === "mastered" ? "已掌握" : (s.status === "new" ? "未学" : "学习中");
        var stateCls = s.status === "mastered" ? " is-mastered" : (s.status === "new" ? "" : " is-learning");
        rows += '<button type="button" class="k-wl-row" data-k-action="word-detail" data-id="' + esc(id) + '" data-status="' + s.status + '">'
          + '<span class="k-wl-main"><span class="k-wl-word">' + esc(w.word) + '</span><span class="k-wl-sub">' + esc(w.phonetic || "") + " · " + esc(w.pos ? w.pos + " " : "") + esc(w.meaning || "") + "</span></span>"
          + '<span class="k-wl-state' + stateCls + '"><i class="k-wl-dot"></i>' + stateTxt + "</span></button>";
      });
      if (!rows) return;
      var listSeen = list.wordIds.filter(function (id) { return vocabWordState(store, id).seen; }).length;
      groupsHtml += '<section class="k-wl-group"><div class="k-wl-head"><span class="k-wl-name">' + esc(list.name) + '</span><span class="k-wl-meta">已学 ' + listSeen + " / " + list.wordIds.length + '</span></div><div class="k-wl-list">' + rows + "</div></section>";
    });
    var body = '<div class="k-wl-filter"><div class="k-chips">' + chips + "</div></div>"
      + '<p class="k-page-desc">按 List 分组浏览 · 共 ' + counts.all + " 词 · 已学 " + (counts.all - counts.new) + " · 已掌握 " + counts.mastered + "。点词查看详情与发音。</p>"
      + (groupsHtml || emptyState({ icon: "book", title: "没有符合条件的单词", text: "当前筛选下暂无词条，换个筛选条件试试。", actionHtml: '<button type="button" class="k-btn k-btn-primary" data-k-action="wl-filter" data-value="all">查看全部单词</button>' }));
    return pageHtml("wordlist", top, body, { immersive: true });
  }

  /* =========================================================
   * 12. 渲染：英语 · 阅读
   * ========================================================= */
  function renderReadingList() {
    var data = getReadingsData();
    var top = topbarBrand("");
    var seg = renderEnglishSeg("reading");
    if (!data) {
      return pageHtml("reading", top, seg + emptyState({
        icon: "english", title: "阅读数据未加载", text: "未找到阅读数据（data/kao-readings.js），阅读模块暂不可用，单词、政治等其他模块不受影响。",
        actionHtml: '<a class="k-btn k-btn-primary" href="#/kao/home">返回首页</a>'
      }), { tabs: true, tab: "english" });
    }
    var store = getReadingsStore();
    var stats = readingStats();
    var diffs = ["全部", "简单", "中等", "较难"];
    var diffMap = { "全部": "all" };
    var diffChips = diffs.map(function (d) {
      var v = d === "全部" ? "all" : d;
      return '<button type="button" class="k-chip' + (readingFilters.difficulty === v ? " is-active" : "") + '" data-k-action="rd-diff" data-value="' + v + '">' + d + "</button>";
    }).join("");
    var topicChips = '<button type="button" class="k-chip' + (readingFilters.topic === "all" ? " is-active" : "") + '" data-k-action="rd-topic" data-value="all">全部</button>'
      + data.topics.map(function (t) {
        return '<button type="button" class="k-chip' + (readingFilters.topic === t ? " is-active" : "") + '" data-k-action="rd-topic" data-value="' + esc(t) + '">' + esc(t) + "</button>";
      }).join("");
    var statusChips = [["all", "全部"], ["read", "已读"], ["unread", "未读"]].map(function (s) {
      return '<button type="button" class="k-chip' + (readingFilters.status === s[0] ? " is-active" : "") + '" data-k-action="rd-status" data-value="' + s[0] + '">' + s[1] + "</button>";
    }).join("");
    var filterActive = readingFilters.difficulty !== "all" || readingFilters.topic !== "all" || readingFilters.status !== "all";
    var filtered = data.readings.filter(function (r) {
      if (readingFilters.difficulty !== "all" && r.difficulty !== readingFilters.difficulty) return false;
      if (readingFilters.topic !== "all" && r.topic !== readingFilters.topic) return false;
      var e = store.read ? store.read[r.id] : null;
      var done = !!(e && e.done);
      if (readingFilters.status === "read" && !done) return false;
      if (readingFilters.status === "unread" && done) return false;
      return true;
    });
    var cards = filtered.map(function (r) {
      var e = store.read ? store.read[r.id] : null;
      var done = !!(e && e.done);
      var prog = e ? Math.max(0, Math.min(100, Math.round(e.progress || 0))) : 0;
      if (done) prog = 100;
      var diffCls = r.difficulty === "简单" ? " k-tag-d-simple" : (r.difficulty === "中等" ? " k-tag-d-mid" : " k-tag-d-hard");
      return '<a class="k-rcard" href="#/kao/english/reader/' + encodeURIComponent(r.id) + '" data-id="' + esc(r.id) + '">'
        + '<div class="k-tags"><span class="k-tag">' + esc(r.topic || "") + '</span><span class="k-tag' + diffCls + '">' + esc(r.difficulty || "") + "</span>"
        + (done ? '<span class="k-tag k-tag-success">已读 ✓</span>' : "")
        + "</div>"
        + '<div class="k-rcard-title" lang="en">' + esc(r.title) + "</div>"
        + '<div class="k-rcard-foot"><span>' + (r.wordCount || 0) + " 词 · 约 " + (r.minutes || 0) + " 分钟</span>"
        + "<span>" + (done ? "已读完" : (prog > 0 ? "已读 " + prog + "%" : "未读")) + "</span></div>"
        + (prog > 0 && !done ? '<div class="k-rcard-prog"><i style="width:' + prog + '%"></i></div>' : "")
        + "</a>";
    }).join("");
    var body = seg
      + '<div class="k-sec-head"><h2 class="k-sec-title">英语阅读</h2><span class="k-sec-more">已读 ' + stats.done + " / " + READING_TOTAL + "</span></div>"
      + '<p class="k-page-desc">只读材料：无题目、不打分。支持生词点按、行内术语提示、高亮与笔记、参考译文、英文阅读梗概；滚动到文末或点「读完了」即标记已读。</p>'
      + '<div class="k-card k-filter-card k-rd-filters">'
      + '<div class="k-filter-row"><span class="k-filter-label">难度</span><div class="k-chips">' + diffChips + "</div></div>"
      + '<div class="k-filter-row"><span class="k-filter-label">题材</span><div class="k-chips k-chips-scroll">' + topicChips + "</div></div>"
      + '<div class="k-filter-row"><span class="k-filter-label">状态</span><div class="k-chips">' + statusChips + "</div></div>"
      + "</div>"
      + '<div class="k-rd-result"><span>共 ' + filtered.length + " 篇" + (filterActive ? '（筛选自 ' + data.readings.length + " 篇）" : "") + "</span>"
      + (filterActive ? '<button type="button" class="k-textbtn" data-k-action="rd-clear">清除筛选</button>' : "") + "</div>"
      + (cards || emptyState({ icon: "book", title: "没有符合条件的文章", text: "换一个难度、题材或阅读状态试试。", actionHtml: '<button type="button" class="k-btn k-btn-primary" data-k-action="rd-clear">清除筛选</button>' }));
    return pageHtml("reading", top, body, { tabs: true, tab: "english" });
  }

  function renderReader(articleId) {
    var data = getReadingsData();
    var headTop = topbarSub('<a class="k-iconbtn" href="#/kao/english/reading" aria-label="返回阅读列表">' + ic("back") + "</a>", "阅读");
    if (!data) {
      return pageHtml("reader", headTop, emptyState({ icon: "english", title: "阅读数据未加载", text: "未找到阅读数据（data/kao-readings.js）。", actionHtml: '<a class="k-btn k-btn-primary" href="#/kao/home">返回首页</a>' }), { immersive: true });
    }
    var article = data.byId[articleId];
    if (!article) {
      return pageHtml("reader", headTop, emptyState({ icon: "book", title: "文章不存在", text: "未找到这篇文章，可能数据已更新或链接有误。", actionHtml: '<a class="k-btn k-btn-primary" href="#/kao/english/reading">返回阅读列表</a>' }), { immersive: true });
    }
    var store = getReadingsStore();
    var ent = ensureRead(store, articleId);
    var annos = (store.annotations && store.annotations[articleId]) || [];
    var fs = [0, 1, 2].indexOf(store.fontSize) >= 0 ? store.fontSize : 1;
    var hintsOn = store.termHints !== false;
    var transOpen = !!store.translationOpen;
    var bodyHtml = buildArticleBody(article, annos);
    var prog = ent.done ? 100 : Math.max(0, Math.min(100, Math.round(ent.progress || 0)));
    var head = '<header class="k-reader-head">'
      + '<div class="k-reader-head-row">'
      + '<a class="k-iconbtn k-reader-back" href="#/kao/english/reading" aria-label="返回阅读列表">' + ic("back") + "</a>"
      + '<div class="k-reader-title" title="' + esc(article.title) + '">' + esc(article.title) + "</div>"
      + '<button type="button" class="k-reader-anno-btn" data-k-action="open-annos">标注 (' + annos.length + ")</button>"
      + "</div>"
      + '<div class="k-reader-head-row k-reader-head-row2">'
      + '<div class="k-reader-meta">' + esc(article.topic || "") + " · " + esc(article.difficulty || "") + " · " + (article.wordCount || 0) + " 词 · 约 " + (article.minutes || 0) + " 分钟</div>"
      + '<div class="k-font-ctl"><span class="k-font-label">字号</span>'
      + '<button type="button" class="k-fontbtn" data-k-action="font-dec" aria-label="减小字号"' + (fs <= 0 ? " disabled" : "") + ">A−</button>"
      + '<button type="button" class="k-fontbtn" data-k-action="font-inc" aria-label="增大字号"' + (fs >= 2 ? " disabled" : "") + ">A+</button>"
      + "</div></div></header>";
    var articleHtml = '<div class="k-reader-wrap">'
      + '<article class="k-reader-body k-fs-' + fs + (hintsOn ? "" : " k-hints-off") + '" data-article="' + esc(article.id) + '">' + bodyHtml + "</article>"
      + '<section class="k-summary-card"><div class="k-summary-head"><span class="k-summary-title">SUMMARY · 阅读梗概</span><span class="k-tag k-tag-primary">英文梗概</span></div>'
      + '<p class="k-summary-en" lang="en">' + esc(article.englishSummary || "") + "</p>"
      + '<p class="k-summary-note">英文梗概，非原文段落；' + esc(article.sourceNote || "原创编写，非考研真题原文") + "</p></section>"
      + '<div class="k-done-wrap"><button type="button" class="k-btn k-btn-primary" data-k-action="mark-done"' + (ent.done ? " disabled" : "") + ">" + (ent.done ? "已读完 ✓" : "读完了") + '</button><p class="k-done-note" data-k-done-note>' + (ent.done ? "已标记为已读" : "滚动到文末或点击按钮即标记已读") + "</p></div>"
      + '<section class="k-translation-card" data-k-translation' + (transOpen ? "" : " hidden") + "><h3>参考译文</h3>" + (article.translationHtml || "") + "</section>"
      + '<p class="k-source-note">来源说明：' + esc(article.sourceNote || "原创编写，非考研真题原文") + "。本文无任何题目与打分，仅作英语阅读材料。</p>"
      + "</div>";
    var toolbar = '<div class="k-reader-toolbar">'
      + '<div class="k-reader-progress"><i data-k-progress-bar style="width:' + prog + '%"></i></div>'
      + '<div class="k-reader-tools">'
      + '<button type="button" class="k-toggle' + (hintsOn ? " is-on" : "") + '" role="switch" aria-checked="' + (hintsOn ? "true" : "false") + '" data-k-action="toggle-hints"><span class="k-toggle-track"><i></i></span>术语提示</button>'
      + '<button type="button" class="k-toggle' + (transOpen ? " is-on" : "") + '" role="switch" aria-checked="' + (transOpen ? "true" : "false") + '" data-k-action="toggle-translation"><span class="k-toggle-track"><i></i></span>查看译文</button>'
      + '<span class="k-reader-pct" data-k-progress-pct>' + prog + "%</span>"
      + "</div></div>";
    return pageHtml("reader", head, articleHtml, { immersive: true, mainClass: "k-main-reader", extra: toolbar, route: "reader/" + article.id });
  }

  /* =========================================================
   * 13. 渲染：英语 · 作文
   * ========================================================= */
  function renderWritingHome() {
    var data = getWritingData();
    var top = topbarBrand("");
    var seg = renderEnglishSeg("writing");
    if (!data) {
      return pageHtml("writing", top, seg + emptyState({
        icon: "pen", title: "作文模板未加载", text: "未找到作文模板数据（data/kao-writing.js），对应模块暂不可用，其余模块不受影响。",
        actionHtml: '<a class="k-btn k-btn-primary" href="#/kao/home">返回首页</a>'
      }), { tabs: true, tab: "english" });
    }
    var totalItems = 0;
    var cards = data.groups.map(function (g, i) {
      var items = g.items || [];
      totalItems += items.length;
      return '<a class="k-wgroup" href="#/kao/english/writing/' + encodeURIComponent(g.id) + '" data-group="' + esc(g.id) + '">'
        + '<span class="k-wgroup-idx">' + pad2(i + 1) + "</span>"
        + '<span class="k-wgroup-main"><span class="k-wgroup-name">' + esc(g.name) + "</span>"
        + '<span class="k-wgroup-subline"><span class="k-wgroup-sub">' + esc(g.subtitle || "") + '</span><span class="k-wgroup-count">' + items.length + " 个模板</span></span>"
        + '<span class="k-wgroup-desc">' + esc(g.description || "") + "</span></span>"
        + '<span class="k-chevron">' + ic("next", 18) + "</span></a>";
    }).join("");
    var body = seg
      + '<div class="k-sec-head"><h2 class="k-sec-title">作文句子模板</h2><span class="k-sec-more">' + data.groups.length + " 组 · " + totalItems + " 个模板</span></div>"
      + '<p class="k-page-desc">纯查阅资料：按分组浏览模板，分段句型中英对照，句子可一键复制英文。不保存进度、不批改、不打分。</p>'
      + cards;
    return pageHtml("writing", top, body, { tabs: true, tab: "english" });
  }
  function renderWritingGroup(gid) {
    var data = getWritingData();
    var g = data ? data.groupMap[gid] : null;
    var top = topbarSub('<a class="k-iconbtn" href="#/kao/english/writing" aria-label="返回作文模板">' + ic("back") + "</a>", g ? g.name : "作文模板");
    if (!data) {
      return pageHtml("writing-group", top, emptyState({ icon: "pen", title: "作文模板未加载", text: "未找到作文模板数据（data/kao-writing.js）。", actionHtml: '<a class="k-btn k-btn-primary" href="#/kao/home">返回首页</a>' }), { immersive: true });
    }
    if (!g) {
      return pageHtml("writing-group", top, emptyState({ icon: "pen", title: "分组不存在", text: "未找到该作文分组，可能数据已更新。", actionHtml: '<a class="k-btn k-btn-primary" href="#/kao/english/writing">返回作文模板</a>' }), { immersive: true });
    }
    var items = g.items || [];
    var intro = '<div class="k-wg-intro"><div class="k-wg-name">' + esc(g.name) + ' <span class="k-wg-sub">' + esc(g.subtitle || "") + "</span></div>"
      + '<p class="k-wg-desc">' + esc(g.description || "") + "</p></div>";
    var listHtml = items.length ? items.map(function (it, i) {
      return '<a class="k-card k-witem" href="#/kao/english/writing/' + encodeURIComponent(g.id) + "/" + encodeURIComponent(it.id) + '" data-item="' + esc(it.id) + '">'
        + '<span class="k-witem-idx">' + pad2(i + 1) + "</span>"
        + '<span class="k-witem-main"><span class="k-witem-name">' + esc(it.name) + '</span><span class="k-witem-scene">' + esc(it.scene || "") + "</span></span>"
        + '<span class="k-chevron">' + ic("next", 18) + "</span></a>";
    }).join("") : emptyState({ icon: "pen", title: "暂无模板", text: "该分组下暂时没有模板。" });
    return pageHtml("writing-group", top, intro + listHtml, { immersive: true });
  }
  function renderWritingItem(gid, iid) {
    var data = getWritingData();
    var g = data ? data.groupMap[gid] : null;
    var it = data && data.itemsMap[gid] ? data.itemsMap[gid][iid] : null;
    var backHref = "#/kao/english/writing" + (g ? "/" + encodeURIComponent(g.id) : "");
    var top = topbarSub('<a class="k-iconbtn" href="' + backHref + '" aria-label="返回模板列表">' + ic("back") + "</a>", it ? it.name : "作文模板", "");
    if (!data) {
      return pageHtml("writing-item", top, emptyState({ icon: "pen", title: "作文模板未加载", text: "未找到作文模板数据（data/kao-writing.js）。", actionHtml: '<a class="k-btn k-btn-primary" href="#/kao/home">返回首页</a>' }), { immersive: true });
    }
    if (!g || !it) {
      return pageHtml("writing-item", top, emptyState({ icon: "pen", title: "模板不存在", text: "未找到该作文模板，可能数据已更新。", actionHtml: '<a class="k-btn k-btn-primary" href="' + backHref + '">返回模板列表</a>' }), { immersive: true });
    }
    var partsHtml = (it.parts || []).map(function (part, pi) {
      var sentences = (part.sentences || []).map(function (s, si) {
        return '<div class="k-wsent">'
          + '<div class="k-wsent-text"><div class="k-wsent-en" lang="en">' + esc(s.en) + '</div><div class="k-wsent-zh">' + esc(s.zh || "") + "</div></div>"
          + '<button type="button" class="k-copybtn" data-k-action="copy-sentence" data-gid="' + esc(gid) + '" data-iid="' + esc(iid) + '" data-pi="' + pi + '" data-si="' + si + '" aria-label="复制英文句子">' + ic("copy", 15) + " 复制</button>"
          + "</div>";
      }).join("");
      return '<section class="k-card k-wpart"><h3 class="k-wpart-title"><span class="k-wpart-idx">' + pad2(pi + 1) + "</span>" + esc(part.label || "") + "</h3>" + sentences + "</section>";
    }).join("");
    var swapsHtml = (it.swaps && it.swaps.length) ? '<section class="k-card k-wblock"><h3 class="k-wblock-title">升格替换词</h3><div class="k-swaps">'
      + it.swaps.map(function (sw) {
        return '<div class="k-swap-row"><span class="k-swap-basic">' + esc(sw.basic) + '</span><span class="k-swap-arrow">→</span><span class="k-swap-better">' + esc(sw.better) + "</span></div>";
      }).join("") + "</div></section>" : "";
    var tipsHtml = (it.tips && it.tips.length) ? '<section class="k-card k-wblock"><h3 class="k-wblock-title">小贴士</h3><ol class="k-tips">'
      + it.tips.map(function (t) { return "<li>" + esc(t) + "</li>"; }).join("") + "</ol></section>" : "";
    var demoHtml = it.demo ? '<section class="k-card k-wblock k-wdemo"><div class="k-wblock-head"><h3 class="k-wblock-title">示例段落</h3><span class="k-tag">参考示例，非官方答案</span></div>'
      + '<div class="k-wdemo-text" lang="en">' + esc(it.demo) + "</div>"
      + '<div class="k-wdemo-foot"><button type="button" class="k-copybtn" data-k-action="copy-demo" data-gid="' + esc(gid) + '" data-iid="' + esc(iid) + '">' + ic("copy", 15) + " 复制示例</button></div></section>" : "";
    var body = '<section class="k-card k-wscene"><div class="k-wscene-label">适用场景</div><div class="k-wscene-text">' + esc(it.scene || "") + "</div>"
      + '<div class="k-wscene-meta"><span class="k-tag k-tag-primary">' + esc(g.name) + "</span>" + (g.subtitle ? '<span class="k-tag">' + esc(g.subtitle) + "</span>" : "") + "</div></section>"
      + partsHtml + swapsHtml + tipsHtml + demoHtml
      + '<p class="k-source-note">模板为学习用原创常用句型整理，非官方答案；仅提供查阅与复制，不保存进度、不批改、不打分。</p>';
    return pageHtml("writing-item", top, body, { immersive: true });
  }

  /* =========================================================
   * 14. 渲染：我的
   * ========================================================= */
  function renderMe() {
    var top = topbarBrand("");
    var voc = vocabOverview();
    var polData = getPoliticsData();
    var polStore = getPoliticsStore();
    var rdStats = readingStats();
    var rdData = getReadingsData();
    var polTotal = polStore.stats ? polStore.stats.totalAnswered || 0 : 0;
    var polAcc = polTotal ? Math.round((polStore.stats.totalCorrect || 0) / polTotal * 100) + "%" : "—";
    var pendingN = 0, correctedN = 0;
    if (polData) {
      Object.keys(polStore.wrong || {}).forEach(function (qid) {
        var w = polStore.wrong[qid];
        if (!w || !polData.qMap[qid]) return;
        if (w.corrected) correctedN++; else pendingN++;
      });
    }
    var wordCard = '<section class="k-card k-me-card">'
      + '<div class="k-me-head"><span class="k-me-title">单词统计</span><a class="k-me-link" href="#/kao/english/words">' + (voc ? "去背单词" : "查看") + " →</a></div>"
      + (voc
        ? '<div class="k-me-grid"><div><b class="k-num">' + voc.todayNew + '</b><span>今日已学（目标 ' + voc.goal + "）</span></div>"
          + '<div><b class="k-num">' + voc.seen + '</b><span>累计已学</span></div>'
          + '<div><b class="k-num">' + voc.mastered + "</b><span>已掌握</span></div></div>"
        : '<div class="k-me-empty">词库数据未加载</div>')
      + "</section>";
    var recentPol = (polStore.history || []).slice(0, 5);
    var polHistHtml = recentPol.length ? '<div class="k-me-hist">' + recentPol.map(function (h) {
      var inner = '<span class="k-me-hist-main"><span class="k-me-hist-title">' + esc(historyLabel(h)) + '</span><span class="k-me-hist-sub">' + esc(fmtTime(h.at)) + " · " + (h.type === "exam" ? "真题" : (h.type === "redo" ? "错题重做" : "专项刷题")) + "</span></span>"
        + (h.type === "exam" ? '<span class="k-chevron">' + ic("next", 16) + "</span>" : "");
      return h.type === "exam" ? '<a class="k-me-hist-row" href="#/kao/politics/exam/report/' + encodeURIComponent(h.id) + '">' + inner + "</a>" : '<div class="k-me-hist-row">' + inner + "</div>";
    }).join("") + "</div>" : '<div class="k-me-empty">暂无刷题记录，完成专项练习或真题后会记录在这里。</div>';
    var polCard = '<section class="k-card k-me-card">'
      + '<div class="k-me-head"><span class="k-me-title">政治刷题</span><a class="k-me-link" href="#/kao/politics/practice">去刷题 →</a></div>'
      + (polData
        ? '<div class="k-me-grid"><div><b class="k-num">' + polTotal + '</b><span>累计刷题</span></div>'
          + '<div><b class="k-num">' + polAcc + '</b><span>正确率</span></div>'
          + '<div><b class="k-num">' + pendingN + '</b><span>错题待订正</span></div>'
          + '<div><b class="k-num">' + correctedN + "</b><span>已订正</span></div></div>"
        : '<div class="k-me-empty">政治题库数据未加载</div>')
      + '<div class="k-me-entry-row"><a class="k-btn k-btn-outline" href="#/kao/politics/wrong" data-entry="wrongbook">错题本' + (pendingN ? "（待订正 " + pendingN + "）" : "") + '</a><a class="k-btn k-btn-outline" href="#/kao/politics/papers">真题与报告</a></div>'
      + '<div class="k-me-subtitle">最近刷题记录</div>'
      + polHistHtml
      + "</section>";
    var rdCard = '<section class="k-card k-me-card">'
      + '<div class="k-me-head"><span class="k-me-title">阅读统计</span><a class="k-me-link" href="#/kao/english/reading">' + (rdData ? "去阅读" : "查看") + " →</a></div>"
      + (rdData
        ? '<div class="k-me-grid"><div><b class="k-num">' + rdStats.done + " <small>/ " + READING_TOTAL + '</small></b><span>已读篇数</span></div>'
          + '<div><b class="k-num">' + fmtMinutes(rdStats.seconds) + '</b><span>总时长</span></div>'
          + '<div><b class="k-num">' + rdStats.annos + "</b><span>标注条数</span></div></div>"
        : '<div class="k-me-empty">阅读数据未加载</div>')
      + "</section>";
    var body = '<section class="k-card k-profile">'
      + '<div class="k-profile-seal">豫</div>'
      + '<div class="k-profile-main"><div class="k-profile-title">考研 · 政治 + 英语</div><div class="k-profile-sub">' + todayLabel() + " · 按计划前进，每天积累一点</div></div>"
      + "</section>"
      + wordCard + polCard + rdCard
      + '<section class="k-card k-me-card k-me-settings">'
      + '<div class="k-me-head"><span class="k-me-title">设置</span></div>'
      + '<div class="k-me-row"><div><div class="k-me-row-title">学习方向</div><div class="k-me-row-sub">当前：考研（政治 + 英语）</div></div>'
      + '<button type="button" class="k-btn k-btn-outline k-btn-sm" data-yk-switch>切换方向 ▾</button></div>'
      + '<div class="k-me-row"><div><div class="k-me-row-title">清空考研数据</div><div class="k-me-row-sub">仅清除单词、政治、阅读进度 / 错题 / 标注与备份，不影响考公数据及其他设置。</div></div>'
      + '<button type="button" class="k-btn k-btn-outline k-btn-sm k-btn-danger-outline" data-k-action="clear-data">清空数据</button></div>'
      + "</section>"
      + '<section class="k-card k-me-card k-about">'
      + '<div class="k-me-head"><span class="k-me-title">关于与免责声明</span></div>'
      + '<p class="k-about-p">豫考 V2.0 · 考研方向（政治选择题刷题 + 英语单词 / 阅读 / 作文句子模板）。独立开发页使用 DEMO 示例数据，集成时由正式题库整体替换。</p>'
      + '<p class="k-about-p">' + esc((polData && polData.raw.disclaimer) || "政治选择题由近年真题与原创模拟题整理编写，非官方原卷；仅供学习练习。") + "</p>"
      + '<p class="k-about-p">' + esc((getVocabData() && getVocabData().raw.disclaimer) || "词库依据考研英语大纲词汇整理，释义与例句为学习用原创简明编写。") + "</p>"
      + '<p class="k-about-p">' + esc((rdData && rdData.raw.disclaimer) || "阅读文章为原创或改编自公开资料，难度对标考研英语阅读，非考研真题原文，不含题目与打分。") + "</p>"
      + '<p class="k-about-p">' + esc((getWritingData() && getWritingData().raw.disclaimer) || "作文句子模板为学习用原创常用句型整理，非官方答案，不提供自动打分与批改。") + "</p>"
      + '<p class="k-about-p">本应用完全离线运行：无联网请求、无账号、不收集任何个人信息，所有学习数据仅保存在本机。</p>'
      + "</section>";
    return pageHtml("me", top, body, { tabs: true, tab: "me" });
  }
  function renderNotFound() {
    var top = topbarBrand("");
    return pageHtml("notfound", top, emptyState({
      icon: "info", title: "页面不存在", text: "没有找到这个考研页面，可能链接有误。",
      actionHtml: '<a class="k-btn k-btn-primary" href="#/kao/home">返回首页</a>'
    }), { tabs: true, tab: "" });
  }

  /* =========================================================
   * 15. 路由分发
   * ========================================================= */
  function render(hash) {
    var r = parseHash(hash);
    var p = r.parts;
    if (!p.length || p[0] !== "kao") return renderHomeHtml();
    var sec = p[1] || "home";
    if (sec === "home") return renderHomeHtml();
    if (sec === "politics") {
      var a = p[2] || "practice";
      if (a === "practice") {
        if (p[3] === "quiz") return renderQuiz("practice");
        if (p[3] === "result") return renderPracticeResult();
        return renderPoliticsPractice();
      }
      if (a === "papers") return renderPapers();
      if (a === "exam") {
        if (p[3] === "report") return renderReport(decodeURIComponent(p[4] || ""));
        return renderExam();
      }
      if (a === "wrong") {
        if (p[3] === "redo") return renderQuiz("redo");
        if (p[3] === "result") return renderRedoResult();
        return renderWrong();
      }
      return renderPoliticsPractice();
    }
    if (sec === "english") {
      var e = p[2] || "words";
      if (e === "words") {
        if (p[3] === "study") return renderWordStudy();
        if (p[3] === "list") return renderWordList();
        return renderWords();
      }
      if (e === "reading") return renderReadingList();
      if (e === "reader") return renderReader(decodeURIComponent(p[3] || ""));
      if (e === "writing") {
        if (p[3] && p[4]) return renderWritingItem(decodeURIComponent(p[3]), decodeURIComponent(p[4]));
        if (p[3]) return renderWritingGroup(decodeURIComponent(p[3]));
        return renderWritingHome();
      }
      return renderWords();
    }
    if (sec === "me") return renderMe();
    return renderNotFound();
  }

  /* =========================================================
   * 16. 生命周期：清理、渲染刷新、afterRender
   * ========================================================= */
  var redoSample = null;
  var examPanel = null;

  function trackCleanup(fn) { activeCleanups.push(fn); }
  function addDoc(target, type, fn, opts) {
    target.addEventListener(type, fn, opts || false);
    trackCleanup(function () { target.removeEventListener(type, fn, opts || false); });
  }
  function addTimer(fn, ms) {
    var id = setInterval(fn, ms);
    trackCleanup(function () { clearInterval(id); });
    return id;
  }
  function cleanupActive() {
    var list = activeCleanups.slice();
    activeCleanups = [];
    for (var i = list.length - 1; i >= 0; i--) {
      try { list[i](); } catch (e) {}
    }
    try { flushReader(true); } catch (e2) {}
    readerState = null;
    overlayKind = "";
    overlayOnClose = null;
    pendingSelection = null;
    glossCtx = null;
    noteCtx = null;
    confirmCtx = null;
    redoSample = null;
    examPanel = null;
  }
  function currentReaderId() {
    var r = parseHash(location.hash);
    if (r.parts[1] === "english" && r.parts[2] === "reader" && r.parts[3]) return decodeURIComponent(r.parts[3]);
    if (readerState && readerState.id) return readerState.id;
    return "";
  }
  function computeReadProgress() {
    var doc = document.documentElement, b = document.body;
    var full = Math.max(doc.scrollHeight, b.scrollHeight, doc.offsetHeight, b.offsetHeight);
    var y = window.scrollY || window.pageYOffset || doc.scrollTop || 0;
    var vh = window.innerHeight || doc.clientHeight;
    var max = Math.max(1, full - vh);
    var p = Math.max(0, Math.min(100, Math.round(y / max * 100)));
    return { p: p, atBottom: (y + vh) >= (full - 28) };
  }
  function updateProgressDom(app, p) {
    var bar = app.querySelector("[data-k-progress-bar]");
    if (bar) bar.style.width = p + "%";
    var pct = app.querySelector("[data-k-progress-pct]");
    if (pct) pct.textContent = p + "%";
  }
  function setupReader(app, r, hashChanged) {
    var data = getReadingsData();
    if (!data) return false;
    var articleId = decodeURIComponent(r.parts[3] || "");
    var article = data.byId[articleId];
    if (!article) return false;
    var store = getReadingsStore();
    var ent = ensureRead(store, articleId);
    store.lastId = articleId;
    saveStore("readings");
    var body = app.querySelector(".k-reader-body");
    if (!body) return false;
    var selTimer = null;
    function scheduleSel() {
      if (selTimer) clearTimeout(selTimer);
      selTimer = setTimeout(function () { selTimer = null; handleSelection(body); }, 60);
    }
    addDoc(document, "selectionchange", scheduleSel);
    var wrap = app.querySelector(".k-reader-wrap");
    if (wrap) {
      wrap.addEventListener("mouseup", function () { setTimeout(function () { handleSelection(body); }, 10); });
      wrap.addEventListener("touchend", function () { setTimeout(function () { handleSelection(body); }, 300); });
    }
    var scrollTimer = null;
    function onScroll() {
      if (overlayKind === "toolbar") hideSelToolbar();
      if (scrollTimer) return;
      scrollTimer = setTimeout(function () {
        scrollTimer = null;
        var rp = computeReadProgress();
        updateProgressDom(app, rp.p);
        var st = getReadingsStore();
        var e = ensureRead(st, articleId);
        if (!e.done) {
          e.progress = rp.p;
          e.lastAt = Date.now();
          saveStore("readings");
        }
        if (rp.atBottom) markReadDone(articleId, false);
      }, 90);
    }
    addDoc(window, "scroll", onScroll, { passive: true });
    trackCleanup(function () {
      if (scrollTimer) clearTimeout(scrollTimer);
      if (selTimer) clearTimeout(selTimer);
    });
    readerState = { id: articleId, lastAt: Date.now() };
    addTimer(function () { flushReader(false); }, 8000);
    if (hashChanged) {
      if (!ent.done && ent.progress > 1 && ent.progress < 95) {
        var max = Math.max(0, Math.max(document.documentElement.scrollHeight, document.body.scrollHeight) - window.innerHeight);
        window.scrollTo(0, Math.round(max * ent.progress / 100));
      } else {
        window.scrollTo(0, 0);
      }
    }
    return true;
  }
  function setupExam(app, hashChanged) {
    var data = getPoliticsData();
    var store = getPoliticsStore();
    var ex = store.exam;
    if (!data || !ex) { if (hashChanged) window.scrollTo(0, 0); return; }
    var cd = app.querySelector("[data-k-countdown]");
    if (ex.mode === "timed" && ex.deadlineAt) {
      if (Date.now() >= ex.deadlineAt) {
        submittingExam = false;
        submitExam(true);
        return;
      }
      var tick = function () {
        var remain = (ex.deadlineAt || 0) - Date.now();
        if (remain <= 0) {
          if (cd) cd.textContent = "00:00";
          submitExam(true);
          return;
        }
        if (cd) {
          cd.textContent = fmtClock(remain / 1000);
          if (remain <= 5 * 60000) cd.classList.add("is-warn");
        }
      };
      tick();
      addTimer(tick, 250);
    } else {
      addTimer(function () { if (cd) cd.textContent = countdownText(ex); }, 1000);
    }
    if (hashChanged) window.scrollTo(0, 0);
  }
  function afterRender(hash, root) {
    root = root || document.getElementById("app");
    if (!root) return;
    cleanupActive();
    var app = root.querySelector(".k-app");
    if (!app) return;
    var norm = normalizeRoute(hash || location.hash);
    var r = parseHash(norm);
    var prev = lastAfterHash;
    lastAfterHash = norm;
    var hashChanged = prev !== norm;
    var pageEl = app.querySelector("[data-page]");
    var page = pageEl ? pageEl.getAttribute("data-page") : "";
    if (page !== "exam") submittingExam = false;
    flushNotices();
    app.addEventListener("click", onAppClick);
    app.addEventListener("keydown", onAppKeydown);
    addDoc(document, "keydown", function (e) {
      if (e.key === "Escape" || e.keyCode === 27) {
        var layer = layerEl();
        if (layer && layer.children.length) closeOverlay();
      }
    });
    if (page === "reader") {
      var ok = setupReader(app, r, hashChanged);
      if (!ok && hashChanged) window.scrollTo(0, 0);
    } else if (page === "exam") {
      setupExam(app, hashChanged);
    } else if (hashChanged) {
      window.scrollTo(0, 0);
    }
  }
  function paint() {
    var root = document.getElementById("app");
    if (!root) return;
    cleanupActive();
    flushAllStores();
    lastAfterHash = null;
    var hash = normalizeRoute(location.hash);
    root.innerHTML = render(hash);
    afterRender(hash, root);
  }
  function refresh(opts) {
    opts = opts || {};
    var root = document.getElementById("app");
    if (!root) return;
    var y = window.scrollY || window.pageYOffset || 0;
    cleanupActive();
    flushAllStores();
    var hash = normalizeRoute(location.hash);
    root.innerHTML = render(hash);
    afterRender(hash, root);
    if (opts.scroll === "top") window.scrollTo(0, 0);
    else if (opts.scroll === "preserve") window.scrollTo(0, y);
  }
  function go(hash) {
    var h = normalizeRoute(hash);
    if (location.hash === h) refresh({ scroll: "top" });
    else location.hash = h;
  }

  /* =========================================================
   * 17. 阅读：选区工具条、生词卡、标注卡、笔记、抽屉
   * ========================================================= */
  function handleSelection(articleEl) {
    var app = document.querySelector(".k-app");
    if (!app || !articleEl || !document.body.contains(articleEl)) return;
    var info = getSelectionInfo(articleEl);
    if (!info) {
      pendingSelection = null;
      if (overlayKind === "toolbar") hideSelToolbar();
      return;
    }
    pendingSelection = info;
    showSelToolbar(info);
  }
  function showSelToolbar(info) {
    var layer = layerEl();
    if (!layer) return;
    layer.innerHTML = '<div class="k-sel-toolbar" data-k-sel-toolbar role="toolbar" aria-label="标注工具">'
      + '<button type="button" data-k-action="sel-highlight">高亮</button>'
      + '<button type="button" data-k-action="sel-note">笔记</button>'
      + '<button type="button" data-k-action="sel-cancel">取消</button></div>';
    overlayKind = "toolbar";
    overlayOnClose = null;
    var tb = layer.querySelector(".k-sel-toolbar");
    if (!tb) return;
    tb.addEventListener("mousedown", function (e) { e.preventDefault(); });
    tb.addEventListener("touchstart", function (e) { e.preventDefault(); }, { passive: false });
    var rect = info.rect || { left: 20, right: 80, top: 200, bottom: 230, width: 60 };
    var vw = window.innerWidth || 360, vh = window.innerHeight || 640;
    var tw = tb.offsetWidth || 204, th = tb.offsetHeight || 48;
    var w = rect.width || Math.max(0, (rect.right || 0) - (rect.left || 0)) || 0;
    var left = (rect.left || 0) + w / 2 - tw / 2;
    left = Math.max(8, Math.min(vw - tw - 8, left));
    var top = (rect.bottom || 0) + 10;
    if (top + th > vh - 100) top = Math.max(8, (rect.top || 0) - th - 10);
    tb.style.left = Math.round(left) + "px";
    tb.style.top = Math.round(top) + "px";
  }
  function openGlossCard(spanEl, readerBody) {
    var gid = spanEl.getAttribute("data-gloss") || "";
    var articleId = readerBody.getAttribute("data-article") || currentReaderId();
    var data = getReadingsData();
    var article = data && data.byId[articleId];
    var g = null;
    if (article && Array.isArray(article.glossary)) {
      for (var i = 0; i < article.glossary.length; i++) {
        if (article.glossary[i] && article.glossary[i].id === gid) { g = article.glossary[i]; break; }
      }
    }
    var isTerm = spanEl.classList.contains("term");
    var word = (g && g.word) || stripTags(spanEl.innerHTML);
    if (!g) g = { word: word, phonetic: "", meaning: "", kind: isTerm ? "term" : "word" };
    var para = parseInt(spanEl.getAttribute("data-para"), 10);
    var gs = parseInt(spanEl.getAttribute("data-gstart"), 10);
    var ge = parseInt(spanEl.getAttribute("data-gend"), 10);
    var canMark = isFinite(para) && isFinite(gs) && isFinite(ge) && ge > gs;
    var text = spanEl.getAttribute("data-gtext") || word;
    var store = getReadingsStore();
    var existing = null;
    ((store.annotations && store.annotations[articleId]) || []).forEach(function (a) {
      if (a.para === para && a.start === gs && a.end === ge) existing = a;
    });
    glossCtx = canMark ? { articleId: articleId, para: para, start: gs, end: ge, text: text, existingId: existing ? existing.id : null } : null;
    var kindTxt = g.kind === "term" ? "术语" : "生词";
    var html = '<div class="k-sheet-head"><div class="k-gc-title-wrap"><h3 class="k-sheet-title k-gc-word">' + esc(word) + '</h3><span class="k-tag ' + (g.kind === "term" ? "k-tag-primary" : "") + '">' + kindTxt + "</span></div>"
      + '<button type="button" class="k-iconbtn k-sheet-close" data-k-close="1" aria-label="关闭">' + ic("x") + "</button></div>"
      + '<div class="k-gc-phon">' + esc(g.phonetic || "") + "</div>"
      + '<div class="k-gc-meaning">' + esc(g.meaning || "") + "</div>"
      + (g.kind === "term" && g.hint ? '<div class="k-gc-hint">行内中文提示：' + esc(g.hint) + "</div>" : "")
      + '<div class="k-gc-note">' + (g.kind === "term" ? "专业词汇 / 难词：正文行内直接显示中文提示，可用底部「术语提示」开关隐藏；点按查看小卡。" : "普通生词：虚线下划线，点按查看释义。") + "</div>"
      + '<div class="k-gc-actions">'
      + (glossCtx ? (existing
        ? '<button type="button" class="k-btn k-btn-outline" data-k-action="open-anno-at">' + ic("note", 17) + " 查看标注</button>"
        : '<button type="button" class="k-btn k-btn-primary" data-k-action="mark-word">' + ic("bookmark", 17) + " 标记</button>")
        : "")
      + '<button type="button" class="k-btn k-btn-outline" data-k-close="1">关闭</button></div>';
    openSheet(html);
  }
  function openAnnoCard(annoOrEl) {
    var anno = null;
    if (annoOrEl && annoOrEl.getAttribute) {
      var ids = String(annoOrEl.getAttribute("data-anno") || "").split(/\s+/).filter(Boolean);
      var articleId = currentReaderId();
      for (var i = 0; i < ids.length; i++) {
        var a = findAnnotation(articleId, ids[i]);
        if (a) { anno = a; break; }
      }
    } else {
      anno = annoOrEl;
    }
    if (!anno) return;
    var html = '<div class="k-sheet-head"><h3 class="k-sheet-title">标注</h3><div class="k-sheet-head-right"><span class="k-tag k-tag-hl">高亮</span>'
      + '<button type="button" class="k-iconbtn k-sheet-close" data-k-close="1" aria-label="关闭">' + ic("x") + "</button></div></div>"
      + '<blockquote class="k-ac-quote">' + esc(anno.text) + "</blockquote>"
      + (anno.note ? '<div class="k-ac-note">' + esc(anno.note) + "</div>" : '<div class="k-ac-nonote">暂无笔记</div>')
      + '<div class="k-ac-time">' + fmtFullTime(anno.createdAt) + " · 第 " + (anno.para + 1) + " 段</div>"
      + '<div class="k-gc-actions"><button type="button" class="k-btn k-btn-primary" data-k-action="edit-anno" data-id="' + esc(anno.id) + '">' + ic("pen", 17) + " 编辑笔记</button>"
      + '<button type="button" class="k-btn k-btn-outline k-btn-danger-outline" data-k-action="delete-anno" data-id="' + esc(anno.id) + '">' + ic("trash", 17) + " 删除标注</button></div>";
    openSheet(html);
  }
  function openNoteSheet(info, editId, existingNote) {
    noteCtx = {
      articleId: info.articleId || currentReaderId(),
      para: info.para, start: info.start, end: info.end, text: info.text, editId: editId || null
    };
    var note = existingNote || "";
    var html = '<div class="k-sheet-head"><h3 class="k-sheet-title">' + (editId ? "编辑笔记" : "添加笔记") + "</h3>"
      + '<button type="button" class="k-iconbtn k-sheet-close" data-k-close="1" aria-label="关闭">' + ic("x") + "</button></div>"
      + '<blockquote class="k-ac-quote">' + esc(info.text) + "</blockquote>"
      + '<textarea class="k-note-input" data-k-note-input maxlength="200" rows="4" placeholder="写下你的理解、主旨或疑问（最多 200 字）">' + esc(note) + "</textarea>"
      + '<div class="k-note-count"><span data-k-note-count>' + note.length + "</span> / 200</div>"
      + '<div class="k-sheet-actions"><button type="button" class="k-btn k-btn-outline" data-k-close="1">取消</button><button type="button" class="k-btn k-btn-primary" data-k-action="note-save">保存</button></div>';
    openSheet(html);
    var layer = layerEl();
    var ta = layer ? layer.querySelector("[data-k-note-input]") : null;
    var cnt = layer ? layer.querySelector("[data-k-note-count]") : null;
    if (ta) {
      ta.addEventListener("input", function () {
        if (ta.value.length > 200) ta.value = ta.value.slice(0, 200);
        if (cnt) cnt.textContent = ta.value.length;
      });
      try { ta.focus(); } catch (e) {}
    }
  }
  function openAnnoDrawer() {
    var articleId = currentReaderId();
    var store = getReadingsStore();
    var list = ((store.annotations && store.annotations[articleId]) || []).slice().sort(function (a, b) {
      return (a.para - b.para) || (a.start - b.start) || ((a.createdAt || 0) - (b.createdAt || 0));
    });
    var items = list.length ? list.map(function (a) {
      return '<button type="button" class="k-anno-item" data-k-action="anno-jump" data-id="' + esc(a.id) + '">'
        + '<span class="k-anno-item-quote">“' + esc(truncate(a.text, 90)) + "”</span>"
        + (a.note ? '<span class="k-anno-item-note">' + esc(a.note) + "</span>" : '<span class="k-anno-item-nonote">（仅高亮，无笔记）</span>')
        + '<span class="k-anno-item-time">' + fmtFullTime(a.createdAt) + " · 第 " + (a.para + 1) + " 段</span></button>";
    }).join("") : '<div class="k-drawer-empty">' + ic("note", 28) + "<p>暂无标注</p><span>长按 / 双击选中文字即可高亮或写笔记；也可以点正文生词卡片里的「标记」。</span></div>";
    openSheet('<div class="k-sheet-head"><h3 class="k-sheet-title">本篇标注 (' + list.length + ")</h3>"
      + '<button type="button" class="k-iconbtn k-sheet-close" data-k-close="1" aria-label="关闭">' + ic("x") + "</button></div>" + items, null, true);
  }
  function openWordDetail(id) {
    var data = getVocabData();
    if (!data) return;
    var w = data.byId[id];
    if (!w) return;
    var store = getVocabStore();
    ensureVocabDay(store);
    var s = vocabWordState(store, id);
    var rec = s.raw;
    var audio = w.audio ? '<audio data-k-audio preload="none" src="' + esc(w.audio) + '"></audio>' : "";
    var speaker = w.audio ? '<button type="button" class="k-speaker k-speaker-inline" data-k-action="play-audio" aria-label="播放发音">' + ic("volume", 20) + "</button>" : "";
    var tags = (w.tags || []).map(function (t) { return '<span class="k-tag">' + esc(t) + "</span>"; }).join("");
    var statusTxt = s.status === "mastered" ? "已掌握" : (s.status === "new" ? "未学" : "学习中");
    var html = '<div class="k-sheet-head"><div class="k-gc-title-wrap"><h3 class="k-sheet-title k-gc-word">' + esc(w.word) + "</h3>" + speaker + audio + "</div>"
      + '<button type="button" class="k-iconbtn k-sheet-close" data-k-close="1" aria-label="关闭">' + ic("x") + "</button></div>"
      + '<div class="k-gc-phon">' + esc(w.phonetic || "") + "</div>"
      + '<div class="k-gc-meaning">' + (w.pos ? '<span class="k-pos">' + esc(w.pos) + "</span> " : "") + esc(w.meaning || "") + "</div>"
      + '<div class="k-wd-tags"><span class="k-tag k-tag-primary">' + statusTxt + "</span>" + tags + "</div>"
      + (w.example ? '<div class="k-back-sec"><div class="k-back-label">例句</div><div class="k-back-ex">' + esc(w.example) + '</div><div class="k-back-exzh">' + esc(w.exampleZh || "") + "</div></div>" : "")
      + (w.phrase ? '<div class="k-back-sec"><div class="k-back-label">常见搭配</div><div class="k-back-phrase">' + esc(w.phrase) + "</div></div>" : "")
      + '<div class="k-back-sec"><div class="k-back-label">学习记录</div><div class="k-back-phrase">' + vocabBoxDesc(store, id)
      + (rec && rec.seen ? " · 认识 " + (rec.know || 0) + " · 模糊 " + (rec.fuzzy || 0) + " · 不认识 " + (rec.unknown || 0) : "") + "</div></div>";
    openSheet(html);
  }
  function handlePlayAudio(btn) {
    var scope = btn.closest(".k-wordcard, .k-sheet, .k-wl-detail") || document;
    var audio = scope.querySelector("audio[data-k-audio]");
    if (!audio) { toast("暂无发音"); return; }
    if (audio.getAttribute("data-failed") === "1") {
      btn.classList.add("is-disabled");
      return;
    }
    var failed = false;
    function fail() {
      if (failed) return;
      failed = true;
      audio.setAttribute("data-failed", "1");
      btn.classList.add("is-disabled");
      btn.setAttribute("aria-disabled", "true");
      toast("发音加载失败，已停用喇叭");
    }
    if (!audio.__ykBound) {
      audio.__ykBound = true;
      audio.addEventListener("error", fail);
    }
    try {
      audio.currentTime = 0;
      var p = audio.play();
      if (p && typeof p.then === "function") {
        p.then(function () {
          btn.classList.add("is-playing");
          setTimeout(function () { btn.classList.remove("is-playing"); }, 420);
        }, fail);
      } else {
        btn.classList.add("is-playing");
        setTimeout(function () { btn.classList.remove("is-playing"); }, 420);
      }
    } catch (e) {
      fail();
    }
  }

  /* =========================================================
   * 18. 政治：弹层（重做错题 / 考试模式 / 答题卡 / 交卷确认）
   * ========================================================= */
  function pendingFilteredWrong(data, store) {
    return wrongPendingList(store, data).filter(function (it) {
      var q = it.q;
      if (wrongFilters.module !== "all" && q.moduleId !== wrongFilters.module) return false;
      if (wrongFilters.source !== "all" && qSourceText(q) !== wrongFilters.source) return false;
      if (wrongFilters.kind !== "all" && q.kind !== wrongFilters.kind) return false;
      return true;
    });
  }
  function redoPools() {
    var data = getPoliticsData();
    var store = getPoliticsStore();
    if (!data) return { all: [], filtered: [], filterActive: false };
    var all = wrongPendingList(store, data);
    var filtered = pendingFilteredWrong(data, store);
    var filterActive = wrongFilters.module !== "all" || wrongFilters.source !== "all" || wrongFilters.kind !== "all";
    return { all: all, filtered: filtered, filterActive: filterActive };
  }
  function openRedoSheet() {
    var pools = redoPools();
    if (!pools.all.length) { toast("暂无待订正错题"); return; }
    var allowFilter = pools.filterActive && pools.filtered.length > 0 && pools.filtered.length < pools.all.length;
    if (!redoSample || redoSample.__open !== true) {
      redoSample = { scope: (pools.filterActive && pools.filtered.length > 0 && pools.filtered.length < pools.all.length) ? "filtered" : "all", count: 10, __open: true };
    }
    if (!allowFilter) redoSample.scope = "all";
    if (redoSample.scope === "filtered" && !pools.filtered.length) redoSample.scope = "all";
    var pool = redoSample.scope === "filtered" ? pools.filtered : pools.all;
    var total = pool.length;
    var take = redoSample.count === 0 ? total : Math.min(redoSample.count, total);
    var scopeHtml = allowFilter ? '<div class="k-field"><div class="k-field-label">重做范围</div><div class="k-chips">'
      + '<button type="button" class="k-chip' + (redoSample.scope === "all" ? " is-active" : "") + '" data-k-action="redo-scope" data-value="all">全部待订正（' + pools.all.length + " 题）</button>"
      + '<button type="button" class="k-chip' + (redoSample.scope === "filtered" ? " is-active" : "") + '" data-k-action="redo-scope" data-value="filtered">仅当前筛选（' + pools.filtered.length + " 题）</button>"
      + "</div></div>" : "";
    var counts = [[10, "10 题"], [20, "20 题"], [0, "全部（" + total + " 题）"]];
    var countHtml = counts.map(function (c) {
      return '<button type="button" class="k-chip' + (redoSample.count === c[0] ? " is-active" : "") + '" data-k-action="redo-count" data-value="' + c[0] + '">' + c[1] + "</button>";
    }).join("");
    var html = '<div class="k-sheet-head"><h3 class="k-sheet-title">重做错题</h3>'
      + '<button type="button" class="k-iconbtn k-sheet-close" data-k-close="1" aria-label="关闭">' + ic("x") + "</button></div>"
      + '<p class="k-sheet-sub">重做采用即时判分与解析界面，随机顺序。答对累计答对 +1，累计 2 次自动标记「已订正」并移出错题本；答错错误次数 +1，已对次数保留。</p>'
      + scopeHtml
      + '<div class="k-field"><div class="k-field-label">重做数量</div><div class="k-chips">' + countHtml + "</div></div>"
      + '<p class="k-sheet-tip">待重做共 <b>' + total + "</b> 题，本次将随机抽取 <b>" + take + "</b> 题（不足时取全部）。</p>"
      + '<div class="k-sheet-actions"><button type="button" class="k-btn k-btn-outline" data-k-close="1">取消</button>'
      + '<button type="button" class="k-btn k-btn-primary" data-k-action="redo-start">开始重做（' + take + " 题）</button></div>";
    openSheet(html, function () { if (redoSample) redoSample.__open = false; });
  }
  function openExamModeSheet(paperId) {
    var data = getPoliticsData();
    var paper = examPaper(data, paperId);
    if (!paper) { toast("试卷不存在"); return; }
    examPanel = { paperId: paperId, mode: "timed" };
    var active = getPoliticsStore().exam;
    var warn = active && active.paperId !== paperId ? '<p class="k-sheet-warn">注意：当前有未完成的考试（' + esc(shortPaperTitle(active.title)) + "），开始新考试将放弃该次进度。</p>" : "";
    var html = '<div class="k-sheet-head"><h3 class="k-sheet-title">' + esc(paper.title) + "</h3>"
      + '<button type="button" class="k-iconbtn k-sheet-close" data-k-close="1" aria-label="关闭">' + ic("x") + "</button></div>"
      + '<p class="k-sheet-sub">' + (paper.questionIds ? paper.questionIds.length : 33) + " 题 · 单选 16 + 多选 17 · 满分 " + (paper.fullScore || 50) + " 分。一题一屏，支持答题卡与断点续做；交卷后统一判分并生成报告。</p>"
      + warn
      + '<div class="k-field"><div class="k-field-label">考试模式</div><div class="k-mode-list">'
      + '<button type="button" class="k-mode-card is-active" data-k-action="exam-mode" data-value="timed"><span class="k-mode-radio"></span><span class="k-mode-main"><span class="k-mode-title">限时 ' + (paper.minutes || 60) + ' 分钟</span><span class="k-mode-sub">倒计时结束自动交卷；退出或刷新后按绝对时间继续倒计时</span></span></button>'
      + '<button type="button" class="k-mode-card" data-k-action="exam-mode" data-value="untimed"><span class="k-mode-radio"></span><span class="k-mode-main"><span class="k-mode-title">不限时</span><span class="k-mode-sub">只记录用时，不自动交卷；适合慢慢做</span></span></button>'
      + "</div></div>"
      + '<div class="k-sheet-actions"><button type="button" class="k-btn k-btn-outline" data-k-close="1">取消</button>'
      + '<button type="button" class="k-btn k-btn-primary" data-k-action="exam-mode-start">开始考试</button></div>';
    openSheet(html);
  }
  function openAnswerSheet() {
    var data = getPoliticsData();
    var store = getPoliticsStore();
    var ex = store.exam;
    if (!data || !ex) return;
    var paper = examPaper(data, ex.paperId);
    if (!paper) return;
    var qids = (paper.questionIds || []).filter(function (id) { return !!data.qMap[id]; });
    var groups = { single: [], multiple: [] };
    qids.forEach(function (qid, i) {
      var q = data.qMap[qid];
      groups[q.kind === "multiple" ? "multiple" : "single"].push({ i: i, qid: qid, q: q });
    });
    function cell(g) {
      var answered = isAnsweredChoice(g.q, ex.answers ? ex.answers[g.qid] : undefined);
      var cur = g.i === (ex.index || 0);
      return '<button type="button" class="k-card-cell' + (answered ? " is-answered" : "") + (cur ? " is-current" : "") + '" data-k-action="exam-jump" data-index="' + g.i + '" aria-label="第 ' + (g.i + 1) + ' 题">' + (g.i + 1) + "</button>";
    }
    var answeredCount = examAnsweredCount(data, ex);
    var html = '<div class="k-sheet-head"><h3 class="k-sheet-title">答题卡</h3>'
      + '<button type="button" class="k-iconbtn k-sheet-close" data-k-close="1" aria-label="关闭">' + ic("x") + "</button></div>"
      + '<div class="k-card-legend"><span><i class="k-legend-dot is-answered"></i>已答 ' + answeredCount + '</span><span><i class="k-legend-dot"></i>未答 ' + (qids.length - answeredCount) + '</span><span><i class="k-legend-dot is-current"></i>当前</span></div>'
      + '<div class="k-card-group"><h4 class="k-card-gtitle">单选题（' + groups.single.length + ' 题）</h4><div class="k-card-grid">' + groups.single.map(cell).join("") + "</div></div>"
      + '<div class="k-card-group"><h4 class="k-card-gtitle">多选题（' + groups.multiple.length + ' 题）</h4><div class="k-card-grid">' + groups.multiple.map(cell).join("") + "</div></div>"
      + '<div class="k-sheet-actions"><button type="button" class="k-btn k-btn-outline" data-k-close="1">继续作答</button>'
      + '<button type="button" class="k-btn k-btn-primary" data-k-action="exam-submit">交卷</button></div>';
    openSheet(html, null, true);
    var layer = layerEl();
    var sheet = layer ? layer.querySelector(".k-sheet") : null;
    if (sheet) {
      var cur = sheet.querySelector(".k-card-cell.is-current");
      if (cur && cur.scrollIntoView) { try { cur.scrollIntoView({ block: "nearest" }); } catch (e) {} }
    }
  }
  function showSubmitConfirm() {
    var data = getPoliticsData();
    var store = getPoliticsStore();
    var ex = store.exam;
    if (!data || !ex) return;
    var paper = examPaper(data, ex.paperId);
    if (!paper) return;
    var qids = (paper.questionIds || []).filter(function (id) { return !!data.qMap[id]; });
    var answered = examAnsweredCount(data, ex);
    var un = Math.max(0, qids.length - answered);
    confirmCtx = {
      onConfirm: function () {
        submittingExam = false;
        submitExam(false);
      }
    };
    openCenter('<h3 class="k-dialog-title">确认交卷？</h3><p class="k-dialog-text">已答 <b>' + answered + "</b> 题，未答 <b>" + un + "</b> 题。交卷后不可修改答案，系统将统一判分并生成考试报告。</p>"
      + '<div class="k-dialog-actions"><button type="button" class="k-btn k-btn-outline" data-k-close="1">继续作答</button>'
      + '<button type="button" class="k-btn k-btn-primary" data-k-action="confirm-ok">确认交卷</button></div>',
      function () { confirmCtx = null; });
  }

  /* =========================================================
   * 19. 答题判分（专项刷题 / 错题重做）
   * ========================================================= */
  function judgeQuizAnswer(sess, q, choice, mode) {
    var store = getPoliticsStore();
    var normalized = q.kind === "multiple" ? choice.slice().sort(function (a, b) { return a - b; }) : choice;
    if (q.kind === "multiple" && (!Array.isArray(normalized) || !normalized.length)) {
      toast("请至少选择一项");
      return;
    }
    var ok = isCorrectChoice(q, normalized);
    if (!sess.answers) sess.answers = {};
    sess.answers[q.id] = { choice: normalized, correct: ok };
    sess.pending = [];
    recordPracticeAnswer(store, q, normalized, ok, mode);
    saveStore("politics", true);
    refresh({ scroll: "preserve" });
  }

  /* =========================================================
   * 20. 事件委托
   * ========================================================= */
  function onAppKeydown(e) {
    var key = e.key;
    if (key !== "Enter" && key !== " " && key !== "Spacebar") return;
    var t = e.target;
    if (t && t.classList && t.classList.contains("k-wordcard")) {
      e.preventDefault();
      t.classList.toggle("is-flipped");
    }
  }
  function onAppClick(e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var sw = t.closest("[data-yk-switch]");
    if (sw) {
      if (STANDALONE) {
        e.preventDefault();
        toast("切换方向：请在完整版中操作");
      }
      return;
    }
    if (t.closest("[data-k-mask]") || t.closest("[data-k-close]")) {
      closeOverlay();
      return;
    }
    var actEl = t.closest("[data-k-action]");
    if (actEl) {
      var act = actEl.getAttribute("data-k-action");
      if (dispatchAction(act, actEl, e)) {
        if (actEl.tagName === "A" && !actEl.getAttribute("href")) e.preventDefault();
      }
      return;
    }
    var navEl = t.closest("[data-nav]");
    if (navEl) {
      e.preventDefault();
      var nav = navEl.getAttribute("data-nav");
      if (location.hash === nav) refresh({ scroll: "top" });
      else location.hash = nav;
      return;
    }
    var readerBody = t.closest(".k-reader-body");
    if (readerBody) {
      var selNow = window.getSelection ? window.getSelection() : null;
      if (selNow && !selNow.isCollapsed) return;
      var annoEl = t.closest(".k-anno");
      if (annoEl) { openAnnoCard(annoEl); return; }
      var spanEl = t.closest(".gloss, .term");
      if (spanEl) { openGlossCard(spanEl, readerBody); return; }
    }
  }

  function dispatchAction(act, el, e) {
    var cur, data, store, sess, q, qid, articleId, i, fs;
    switch (act) {
      /* ---------- 通用 ---------- */
      case "confirm-ok": {
        var c = confirmCtx;
        confirmCtx = null;
        closeLayerDom();
        if (c && typeof c.onConfirm === "function") c.onConfirm();
        return true;
      }
      case "sel-module":
      case "sel-kind":
      case "sel-size": {
        store = getPoliticsStore();
        var curSel = store.practiceSel || { moduleId: "all", kind: "mixed", size: 10 };
        if (act === "sel-module") curSel.moduleId = el.getAttribute("data-value") || "all";
        else if (act === "sel-kind") curSel.kind = el.getAttribute("data-value") || "mixed";
        else curSel.size = parseInt(el.getAttribute("data-value"), 10) || 0;
        store.practiceSel = curSel;
        saveStore("politics");
        refresh({ scroll: "preserve" });
        return true;
      }
      case "practice-start": {
        data = getPoliticsData();
        if (!data) return true;
        store = getPoliticsStore();
        var sel = store.practiceSel || { moduleId: "all", kind: "mixed", size: 10 };
        var startFn = function () {
          if (createPracticeSession(data, sel)) go("#/kao/politics/practice/quiz");
          else toast("当前筛选下暂无题目");
        };
        if (store.practice && store.practice.qids && store.practice.qids.length) {
          var doneN = Object.keys(store.practice.answers || {}).length;
          showConfirm({
            title: "开始新练习？",
            text: "当前有未完成的练习（已答 " + doneN + " / " + store.practice.qids.length + " 题），开始新练习将放弃该进度。",
            confirmText: "放弃并开始", cancelText: "取消", onConfirm: startFn
          });
        } else startFn();
        return true;
      }
      case "practice-abandon": {
        showConfirm({
          title: "放弃本次练习？", text: "已答记录已计入统计，但本组未完成，之后需重新开始一组。", confirmText: "放弃并清空", cancelText: "取消", danger: true,
          onConfirm: function () {
            var st = getPoliticsStore();
            st.practice = null;
            saveStore("politics", true);
            refresh({ scroll: "preserve" });
          }
        });
        return true;
      }
      case "quiz-exit": {
        store = getPoliticsStore();
        cur = parseHash(location.hash);
        var isRedoExit = cur.parts[2] === "wrong";
        sess = isRedoExit ? store.redo : store.practice;
        if (!sess) { go(isRedoExit ? "#/kao/politics/wrong" : "#/kao/politics/practice"); return true; }
        var answeredExit = Object.keys(sess.answers || {}).length;
        showConfirm({
          title: isRedoExit ? "退出重做？" : "退出练习？",
          text: "已答 " + answeredExit + " / " + sess.qids.length + " 题。进度已保存，可稍后从" + (isRedoExit ? "错题本" : "刷题首页") + "继续。",
          confirmText: "退出并保存", cancelText: "继续答题",
          onConfirm: function () { location.hash = isRedoExit ? "#/kao/politics/wrong" : "#/kao/politics/practice"; }
        });
        return true;
      }
      case "pick-opt": {
        data = getPoliticsData();
        store = getPoliticsStore();
        cur = parseHash(location.hash);
        var isRedoPick = cur.parts[2] === "wrong";
        sess = isRedoPick ? store.redo : store.practice;
        if (!data || !sess || !sess.qids) return true;
        q = data.qMap[sess.qids[sess.index || 0]];
        if (!q) return true;
        if (sess.answers && sess.answers[q.id]) return true;
        var opt = parseInt(el.getAttribute("data-opt"), 10);
        if (q.kind === "single") {
          judgeQuizAnswer(sess, q, opt, isRedoPick ? "redo" : "practice");
        } else {
          var pend = Array.isArray(sess.pending) ? sess.pending.slice() : [];
          var pIdx = pend.indexOf(opt);
          if (pIdx >= 0) pend.splice(pIdx, 1); else pend.push(opt);
          pend.sort(function (a, b) { return a - b; });
          sess.pending = pend;
          saveStore("politics");
          refresh({ scroll: "preserve" });
        }
        return true;
      }
      case "quiz-confirm": {
        data = getPoliticsData();
        store = getPoliticsStore();
        cur = parseHash(location.hash);
        var isRedoC = cur.parts[2] === "wrong";
        sess = isRedoC ? store.redo : store.practice;
        if (!data || !sess || !sess.qids) return true;
        q = data.qMap[sess.qids[sess.index || 0]];
        if (!q) return true;
        if (sess.answers && sess.answers[q.id]) return true;
        var pendC = Array.isArray(sess.pending) ? sess.pending.slice() : [];
        if (!pendC.length) { toast("请至少选择一项"); return true; }
        judgeQuizAnswer(sess, q, pendC, isRedoC ? "redo" : "practice");
        return true;
      }
      case "quiz-next": {
        data = getPoliticsData();
        store = getPoliticsStore();
        cur = parseHash(location.hash);
        var isRedoN = cur.parts[2] === "wrong";
        sess = isRedoN ? store.redo : store.practice;
        if (!data || !sess || !sess.qids) return true;
        qid = sess.qids[sess.index || 0];
        if (!sess.answers || !sess.answers[qid]) return true;
        if ((sess.index || 0) >= sess.qids.length - 1) {
          if (isRedoN) {
            finishRedoSession(store, sess, data);
            go("#/kao/politics/wrong/result");
          } else {
            finishPracticeSession(store, sess, data);
            go("#/kao/politics/practice/result");
          }
        } else {
          sess.index = (sess.index || 0) + 1;
          sess.pending = [];
          saveStore("politics", true);
          refresh({ scroll: "top" });
        }
        return true;
      }
      case "result-redo": {
        store = getPoliticsStore();
        var resR = store.lastPracticeResult;
        if (!resR) return true;
        var idsR = (resR.wrongQids || []).filter(function (id) { var w = store.wrong[id]; return w && !w.corrected; });
        if (!idsR.length) { toast("错题已订正，无需重做"); return true; }
        if (createRedoSession(idsR, "错题重做")) go("#/kao/politics/wrong/redo");
        return true;
      }
      case "result-again": {
        data = getPoliticsData();
        store = getPoliticsStore();
        var resA = store.lastPracticeResult;
        if (!data || !resA) return true;
        if (createPracticeSession(data, { moduleId: resA.moduleId, kind: resA.kind, size: resA.size })) go("#/kao/politics/practice/quiz");
        return true;
      }
      case "redo-continue": {
        data = getPoliticsData();
        if (!data) return true;
        store = getPoliticsStore();
        var pendList = wrongPendingList(store, data).map(function (it) { return it.qid; });
        if (!pendList.length) { toast("错题已全部订正"); return true; }
        if (createRedoSession(pendList.slice(0, 10), "错题重做")) go("#/kao/politics/wrong/redo");
        return true;
      }
      case "wrong-tab": {
        wrongFilters.tab = el.getAttribute("data-value") === "corrected" ? "corrected" : "pending";
        refresh({ scroll: "top" });
        return true;
      }
      case "wfilter-module": wrongFilters.module = el.getAttribute("data-value") || "all"; refresh({ scroll: "preserve" }); return true;
      case "wfilter-source": wrongFilters.source = el.getAttribute("data-value") || "all"; refresh({ scroll: "preserve" }); return true;
      case "wfilter-kind": wrongFilters.kind = el.getAttribute("data-value") || "all"; refresh({ scroll: "preserve" }); return true;
      case "wfilter-clear": wrongFilters.module = "all"; wrongFilters.source = "all"; wrongFilters.kind = "all"; refresh({ scroll: "preserve" }); return true;
      case "wrong-start": openRedoSheet(); return true;
      case "redo-one": {
        qid = el.getAttribute("data-qid");
        if (qid && createRedoSession([qid], "错题重做")) go("#/kao/politics/wrong/redo");
        return true;
      }
      case "redo-scope": if (redoSample) { redoSample.scope = el.getAttribute("data-value") === "filtered" ? "filtered" : "all"; openRedoSheet(); } return true;
      case "redo-count": if (redoSample) { redoSample.count = parseInt(el.getAttribute("data-value"), 10) || 0; openRedoSheet(); } return true;
      case "redo-start": {
        var pools = redoPools();
        if (!pools.all.length) { toast("暂无待订正错题"); return true; }
        var scope = redoSample && redoSample.scope === "filtered" ? "filtered" : "all";
        var pool = scope === "filtered" && pools.filtered.length ? pools.filtered : pools.all;
        var count = redoSample ? redoSample.count : 10;
        var ids = shuffle(pool.map(function (it) { return it.qid; }));
        if (count > 0 && ids.length > count) ids = ids.slice(0, count);
        if (redoSample) redoSample.__open = false;
        if (createRedoSession(ids, "错题重做")) {
          closeLayerDom();
          go("#/kao/politics/wrong/redo");
        }
        return true;
      }
      case "wrong-restore": {
        store = getPoliticsStore();
        qid = el.getAttribute("data-qid");
        var wr = store.wrong ? store.wrong[qid] : null;
        if (!wr) return true;
        wr.corrected = false;
        wr.correctedAt = null;
        wr.rightCount = 0;
        saveStore("politics", true);
        refresh({ scroll: "preserve" });
        toast("已移回错题本，需重新累计答对 2 次");
        return true;
      }
      case "exam-start": openExamModeSheet(el.getAttribute("data-paper")); return true;
      case "exam-new": {
        var pidNew = el.getAttribute("data-paper");
        showConfirm({
          title: "重新开始考试？", text: "当前未完成的考试进度将被放弃，重新选择考试模式后从第 1 题开始。", confirmText: "重新开始", cancelText: "取消",
          onConfirm: function () { openExamModeSheet(pidNew); }
        });
        return true;
      }
      case "exam-mode": {
        if (!examPanel) return true;
        examPanel.mode = el.getAttribute("data-value") === "untimed" ? "untimed" : "timed";
        var layer = layerEl();
        if (layer) {
          var cards = layer.querySelectorAll(".k-mode-card");
          for (i = 0; i < cards.length; i++) {
            cards[i].classList.toggle("is-active", cards[i].getAttribute("data-value") === examPanel.mode);
          }
        }
        return true;
      }
      case "exam-mode-start": {
        data = getPoliticsData();
        if (!examPanel || !data) return true;
        var paperM = examPaper(data, examPanel.paperId);
        if (!paperM) { toast("试卷不存在"); return true; }
        var modeM = examPanel.mode;
        examPanel = null;
        startExamSession(data, paperM, modeM);
        closeLayerDom();
        go("#/kao/politics/exam");
        return true;
      }
      case "exam-exit": {
        data = getPoliticsData();
        store = getPoliticsStore();
        var exE = store.exam;
        if (!exE) { go("#/kao/politics/papers"); return true; }
        var paperE = examPaper(data, exE.paperId);
        var totalE = paperE && paperE.questionIds ? paperE.questionIds.filter(function (id) { return data && data.qMap[id]; }).length : 0;
        var ansE = examAnsweredCount(data, exE);
        showConfirm({
          title: "退出考试？",
          text: "已答 " + ansE + " / " + totalE + " 题。进度已自动保存" + (exE.mode === "timed" ? "，倒计时不会暂停" : "") + "，可稍后在真题页继续考试。",
          confirmText: "退出并保存", cancelText: "继续答题",
          onConfirm: function () { location.hash = "#/kao/politics/papers"; }
        });
        return true;
      }
      case "exam-pick": {
        data = getPoliticsData();
        store = getPoliticsStore();
        var exP = store.exam;
        if (!data || !exP) return true;
        var paperP = examPaper(data, exP.paperId);
        if (!paperP) return true;
        var qidsP = (paperP.questionIds || []).filter(function (id) { return !!data.qMap[id]; });
        var idxP = Math.max(0, Math.min(qidsP.length - 1, exP.index || 0));
        q = data.qMap[qidsP[idxP]];
        if (!q) return true;
        if (!exP.answers) exP.answers = {};
        var optP = parseInt(el.getAttribute("data-opt"), 10);
        if (q.kind === "single") {
          if (exP.answers[q.id] === optP) delete exP.answers[q.id];
          else exP.answers[q.id] = optP;
        } else {
          var arrP = Array.isArray(exP.answers[q.id]) ? exP.answers[q.id].slice() : [];
          var posP = arrP.indexOf(optP);
          if (posP >= 0) arrP.splice(posP, 1); else arrP.push(optP);
          arrP.sort(function (a, b) { return a - b; });
          if (arrP.length) exP.answers[q.id] = arrP; else delete exP.answers[q.id];
        }
        saveStore("politics", true);
        refresh({ scroll: "preserve" });
        return true;
      }
      case "exam-prev":
      case "exam-next": {
        data = getPoliticsData();
        store = getPoliticsStore();
        var exN = store.exam;
        if (!exN) return true;
        var paperN = examPaper(data, exN.paperId);
        var totalN = paperN && paperN.questionIds ? paperN.questionIds.filter(function (id) { return data && data.qMap[id]; }).length : 0;
        if (!totalN) return true;
        if (act === "exam-next" && (exN.index || 0) >= totalN - 1) {
          showSubmitConfirm();
          return true;
        }
        exN.index = Math.max(0, Math.min(totalN - 1, (exN.index || 0) + (act === "exam-next" ? 1 : -1)));
        saveStore("politics", true);
        refresh({ scroll: "top" });
        return true;
      }
      case "exam-jump": {
        store = getPoliticsStore();
        var exJ = store.exam;
        if (!exJ) return true;
        exJ.index = parseInt(el.getAttribute("data-index"), 10) || 0;
        saveStore("politics", true);
        closeLayerDom();
        refresh({ scroll: "top" });
        return true;
      }
      case "open-card": openAnswerSheet(); return true;
      case "exam-submit": showSubmitConfirm(); return true;

      /* ---------- 单词 ---------- */
      case "goal-set": {
        var g = parseInt(el.getAttribute("data-goal"), 10);
        if ([20, 30, 50].indexOf(g) < 0) return true;
        store = getVocabStore();
        if (store.goal === g) return true;
        store.goal = g;
        saveStore("vocab", true);
        refresh({ scroll: "preserve" });
        toast("每日目标已设为 " + g + " 词");
        return true;
      }
      case "study-continue": {
        store = getVocabStore();
        if (store.session) {
          store.session.summary = null;
          saveStore("vocab", true);
        }
        refresh({ scroll: "top" });
        return true;
      }
      case "flip-card": el.classList.toggle("is-flipped"); return true;
      case "play-audio": handlePlayAudio(el); return true;
      case "rate": rateVocabWord(el.getAttribute("data-rate")); return true;
      case "wl-filter": wordListFilter = el.getAttribute("data-value") || "all"; refresh({ scroll: "preserve" }); return true;
      case "word-detail": openWordDetail(el.getAttribute("data-id")); return true;

      /* ---------- 阅读 ---------- */
      case "rd-diff": readingFilters.difficulty = el.getAttribute("data-value") || "all"; refresh({ scroll: "preserve" }); return true;
      case "rd-topic": readingFilters.topic = el.getAttribute("data-value") || "all"; refresh({ scroll: "preserve" }); return true;
      case "rd-status": readingFilters.status = el.getAttribute("data-value") || "all"; refresh({ scroll: "preserve" }); return true;
      case "rd-clear": readingFilters = { difficulty: "all", topic: "all", status: "all" }; refresh({ scroll: "preserve" }); return true;
      case "font-dec":
      case "font-inc": {
        store = getReadingsStore();
        fs = [0, 1, 2].indexOf(store.fontSize) >= 0 ? store.fontSize : 1;
        fs = Math.max(0, Math.min(2, fs + (act === "font-inc" ? 1 : -1)));
        if (fs === store.fontSize) return true;
        store.fontSize = fs;
        saveStore("readings", true);
        refresh({ scroll: "preserve" });
        return true;
      }
      case "open-annos": openAnnoDrawer(); return true;
      case "toggle-hints": {
        store = getReadingsStore();
        store.termHints = !(store.termHints !== false);
        saveStore("readings", true);
        var appH = document.querySelector(".k-app");
        var bodyH = appH ? appH.querySelector(".k-reader-body") : null;
        if (bodyH) bodyH.classList.toggle("k-hints-off", !store.termHints);
        el.classList.toggle("is-on", store.termHints);
        el.setAttribute("aria-checked", store.termHints ? "true" : "false");
        if (overlayKind === "toolbar") hideSelToolbar();
        return true;
      }
      case "toggle-translation": {
        store = getReadingsStore();
        store.translationOpen = !store.translationOpen;
        saveStore("readings", true);
        var appT = document.querySelector(".k-app");
        var cardT = appT ? appT.querySelector("[data-k-translation]") : null;
        if (cardT) {
          if (store.translationOpen) cardT.removeAttribute("hidden");
          else cardT.setAttribute("hidden", "hidden");
        }
        el.classList.toggle("is-on", store.translationOpen);
        el.setAttribute("aria-checked", store.translationOpen ? "true" : "false");
        return true;
      }
      case "mark-done": {
        articleId = currentReaderId();
        if (articleId) markReadDone(articleId, false);
        return true;
      }
      case "sel-highlight": {
        var infoH = pendingSelection;
        if (!infoH) { toast("请先选中文字"); return true; }
        if (infoH.crossPara) { toast("请在同一段落内选择文字"); return true; }
        articleId = currentReaderId();
        if (!articleId) return true;
        addAnnotation(articleId, infoH, "");
        pendingSelection = null;
        clearSelection();
        refresh({ scroll: "preserve" });
        toast("已高亮");
        return true;
      }
      case "sel-note": {
        var infoN = pendingSelection;
        if (!infoN) { toast("请先选中文字"); return true; }
        if (infoN.crossPara) { toast("请在同一段落内选择文字"); return true; }
        openNoteSheet({ articleId: currentReaderId(), para: infoN.para, start: infoN.start, end: infoN.end, text: infoN.text }, null, "");
        return true;
      }
      case "sel-cancel": {
        pendingSelection = null;
        clearSelection();
        hideSelToolbar();
        if (overlayKind === "toolbar") overlayKind = "";
        return true;
      }
      case "mark-word": {
        if (!glossCtx) return true;
        if (glossCtx.existingId) {
          var exA = findAnnotation(glossCtx.articleId, glossCtx.existingId);
          if (exA) { openAnnoCard(exA); return true; }
        }
        addAnnotation(glossCtx.articleId, { para: glossCtx.para, start: glossCtx.start, end: glossCtx.end, text: glossCtx.text }, "");
        closeLayerDom();
        refresh({ scroll: "preserve" });
        toast("已加入标注");
        return true;
      }
      case "open-anno-at": {
        if (!glossCtx || !glossCtx.existingId) return true;
        var exA2 = findAnnotation(glossCtx.articleId, glossCtx.existingId);
        if (exA2) openAnnoCard(exA2);
        return true;
      }
      case "edit-anno": {
        articleId = currentReaderId();
        var editA = findAnnotation(articleId, el.getAttribute("data-id"));
        if (!editA) return true;
        openNoteSheet({ articleId: articleId, para: editA.para, start: editA.start, end: editA.end, text: editA.text }, editA.id, editA.note || "");
        return true;
      }
      case "delete-anno": {
        articleId = currentReaderId();
        removeAnnotation(articleId, el.getAttribute("data-id"));
        closeLayerDom();
        refresh({ scroll: "preserve" });
        toast("已删除标注");
        return true;
      }
      case "note-save": {
        var ctx = noteCtx;
        if (!ctx) return true;
        var layerN = layerEl();
        var ta = layerN ? layerN.querySelector("[data-k-note-input]") : null;
        var val = ta ? String(ta.value || "").replace(/\s+$/, "").slice(0, 200) : "";
        var msgNote;
        if (ctx.editId) {
          var edA = findAnnotation(ctx.articleId, ctx.editId);
          if (edA) edA.note = val;
          saveStore("readings", true);
          msgNote = "笔记已更新";
        } else {
          addAnnotation(ctx.articleId, { para: ctx.para, start: ctx.start, end: ctx.end, text: ctx.text }, val);
          msgNote = "已保存笔记";
        }
        noteCtx = null;
        pendingSelection = null;
        clearSelection();
        closeLayerDom();
        refresh({ scroll: "preserve" });
        toast(msgNote);
        return true;
      }
      case "anno-jump": {
        var targetId = el.getAttribute("data-id");
        closeLayerDom();
        var marks = document.querySelectorAll(".k-reader-body mark.k-anno");
        var target = null;
        for (i = 0; i < marks.length; i++) {
          var idStr = " " + (marks[i].getAttribute("data-anno") || "") + " ";
          if (idStr.indexOf(" " + targetId + " ") >= 0) { target = marks[i]; break; }
        }
        if (target) {
          var rectJ = target.getBoundingClientRect();
          var topJ = rectJ.top + (window.scrollY || window.pageYOffset || 0) - 150;
          window.scrollTo(0, Math.max(0, topJ));
          target.classList.add("is-flash");
          setTimeout(function () { target.classList.remove("is-flash"); }, 1600);
          var appJ = document.querySelector(".k-app");
          if (appJ) {
            var rpJ = computeReadProgress();
            updateProgressDom(appJ, rpJ.p);
            var stJ = getReadingsStore();
            var entJ = ensureRead(stJ, currentReaderId());
            if (!entJ.done) { entJ.progress = rpJ.p; entJ.lastAt = Date.now(); saveStore("readings"); }
          }
        } else {
          toast("未找到该标注位置");
        }
        return true;
      }

      /* ---------- 作文 ---------- */
      case "copy-sentence": {
        data = getWritingData();
        if (!data) return true;
        var gidW = el.getAttribute("data-gid"), iidW = el.getAttribute("data-iid");
        var piW = parseInt(el.getAttribute("data-pi"), 10), siW = parseInt(el.getAttribute("data-si"), 10);
        var itW = data.itemsMap[gidW] && data.itemsMap[gidW][iidW];
        var sW = itW && itW.parts && itW.parts[piW] && itW.parts[piW].sentences && itW.parts[piW].sentences[siW];
        if (sW && sW.en) copyText(sW.en);
        return true;
      }
      case "copy-demo": {
        data = getWritingData();
        if (!data) return true;
        var itD = data.itemsMap[el.getAttribute("data-gid")] && data.itemsMap[el.getAttribute("data-gid")][el.getAttribute("data-iid")];
        if (itD && itD.demo) copyText(itD.demo);
        return true;
      }

      /* ---------- 我的 ---------- */
      case "clear-data": {
        showConfirm({
          title: "清空考研数据？",
          html: "将清除考研方向的<b>单词进度、政治刷题记录 / 错题本、阅读进度 / 标注</b>及对应备份数据，操作不可恢复。<br>考公数据与其他设置不受影响。",
          confirmText: "确认清空", cancelText: "取消", danger: true,
          onConfirm: function () {
            clearKaoStorage();
            wrongFilters = { tab: "pending", module: "all", source: "all", kind: "all" };
            readingFilters = { difficulty: "all", topic: "all", status: "all" };
            wordListFilter = "all";
            notice("已清空考研数据");
            go("#/kao/home");
          }
        });
        return true;
      }
    }
    return false;
  }

  /* =========================================================
   * 21. 启动与导出
   * ========================================================= */
  window.YKKAO = { render: render, afterRender: afterRender };

  function onPageHide() {
    try { flushReader(true); } catch (e) {}
    flushAllStores();
  }
  window.addEventListener("pagehide", onPageHide);
  window.addEventListener("beforeunload", onPageHide);
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "hidden") onPageHide();
  });

  // 壳集成安全网：从考研路由切到其他方向路由（如 #/gong/home）时，清理文档级监听与计时器并落盘
  window.addEventListener("hashchange", function () {
    var h = location.hash || "";
    if (h.indexOf("#/kao") !== 0) {
      cleanupActive();
      flushAllStores();
    }
  });

  if (STANDALONE) {
    var handleHash = function () {
      var h = location.hash || "";
      if (!h || h === "#" || h.indexOf("#/kao") !== 0) {
        try { history.replaceState(null, "", "#/kao/home"); } catch (e) {}
      }
      paint();
    };
    window.addEventListener("hashchange", handleHash);
    handleHash();
  }
})();
