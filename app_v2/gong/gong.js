/* ============================================================
 * 豫考 V2.0 · 考公模块（gong.js）
 * 行测（5 套 ×120 整卷 / 6 模块分类 600 题）+ 申论（9 套 ×38 题）+ 模板
 * 路由： #/gong/home、#/gong/bank/...、#/gong/paper/:id、#/gong/module/:key、
 *        #/gong/exam、#/gong/practice、#/gong/result/:id、#/gong/shenlun/:paperId、
 *        #/gong/templates、#/gong/template/:typeKey、#/gong/me
 * 存储： yukao_gong_progress / yukao_gong_history / yukao_gong_shenlun（各带 _backup）
 *       首次读取时从 v1.1 旧键 yukao_progress_v1 / yukao_history_v1 / yukao_shenlun_v1 迁移。
 * 安全说明：
 *  - QUESTION_BANK 的 stem / options / explanation / materials，以及 SHENLUN_BANK 的
 *    materials[].html / stemHtml / requirementHtml / template.* 属于本地可信 HTML，
 *    只交给 bankHtml() 或 slRich() 渲染；其余数据一律 esc() 转义。
 *  - 用户草稿只按纯文本处理，永远不会作为 HTML 注入。
 *  - 所有图片均来自本地题库（figures/...）或内联 data URI。
 * ============================================================ */
(function () {
  "use strict";

  /* ------------------------------------------------------------------ *
   * 常量
   * ------------------------------------------------------------------ */

  const HISTORY_LIMIT = 100;
  const DRAFT_MAX_LENGTH = 50000;
  const STORAGE = {
    progress: "yukao_gong_progress",
    progressBackup: "yukao_gong_progress_backup",
    history: "yukao_gong_history",
    historyBackup: "yukao_gong_history_backup",
    shenlun: "yukao_gong_shenlun",
    shenlunBackup: "yukao_gong_shenlun_backup",
    legacyMarker: "yukao_legacy_migrated"
  };
  const LEGACY = {
    progress: "yukao_progress_v1",
    progressBackup: "yukao_progress_v1_backup",
    history: "yukao_history_v1",
    historyBackup: "yukao_history_v1_backup",
    shenlun: "yukao_shenlun_v1",
    shenlunBackup: "yukao_shenlun_v1_backup"
  };
  const MODULE_ORDER = [
    "政治理论",
    "常识判断",
    "言语理解与表达",
    "数量关系",
    "判断推理",
    "资料分析"
  ];
  const OPTION_LETTERS = ["A", "B", "C", "D", "E", "F", "G", "H"];
  const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  const SL_TYPE_KEYS = ["guina", "fenxi", "duice", "guanche", "wenzhang"];
  const SL_TYPE_NAMES = {
    guina: "归纳概括",
    fenxi: "综合分析",
    duice: "提出对策",
    guanche: "贯彻执行",
    wenzhang: "文章论述"
  };

  const appEl = document.getElementById("app");
  const scratch = document.createElement("div");

  let initialized = false;
  let catalog = null;
  let fatalMode = null;
  let rawBank = null;
  let currentRoute = { name: "home", parts: [] };
  let pendingMeta = null;
  let bootMessages = [];
  let storageReady = true;
  let storageErrorShown = false;
  let clockHandle = null;
  let examSubmitting = false;
  let practiceSubmitting = false;
  let lastAutoSubmitAttempt = 0;
  let eventsBound = false;
  let imagePreviewEl = null;
  let sheetCloseHandle = null;

  let slCatalog = null;
  let slLoadFailed = false;
  let slState = defaultShenlunState();
  let slSaveHandle = null;
  let slSavePending = false;

  const ui = {
    practiceSizes: Object.create(null),
    reviewFilter: "all",
    historyLimit: 20,
    slPaperId: null,
    slView: "materials",
    slReturnQ: null,
    slPendingScroll: null
  };

  const store = {
    activeExam: null,
    activePractice: null,
    stats: defaultStats(),
    history: []
  };

  /* ------------------------------------------------------------------ *
   * 壳工具代理（Toast / Dialog / 图标 / 品牌印）
   * ------------------------------------------------------------------ */

  function yk() {
    return window.YK || null;
  }

  function icon(name, className) {
    const api = yk();
    if (api && typeof api.icon === "function") return api.icon(name, className);
    return "";
  }

  function brandMark() {
    const api = yk();
    return api && typeof api.brandMark === "function" ? api.brandMark() : "";
  }

  function toast(message, tone, duration) {
    const api = yk();
    if (api && typeof api.toast === "function") {
      api.toast(message, tone, duration);
    } else if (window.console) {
      console.log("[toast]", message);
    }
  }

  function openDialog(options) {
    const api = yk();
    if (api && typeof api.openDialog === "function") return api.openDialog(options);
    return Promise.resolve(window.confirm(options && options.title ? options.title : "请确认"));
  }

  function lockScroll(key, on) {
    const api = yk();
    if (api && typeof api.lockScroll === "function") api.lockScroll(key, on);
  }

  /* ------------------------------------------------------------------ *
   * 通用工具
   * ------------------------------------------------------------------ */

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
      }[ch];
    });
  }

  /** 仅用于 QUESTION_BANK / SHENLUN_BANK 中的可信 HTML 字段。 */
  function bankHtml(value) {
    return typeof value === "string" ? value : "";
  }

  function plainTextFromHtml(html) {
    scratch.innerHTML = bankHtml(html);
    const text = (scratch.textContent || "").replace(/\s+/g, " ").trim();
    scratch.innerHTML = "";
    return text;
  }

  function snippet(html, maxLength) {
    const text = plainTextFromHtml(html);
    const limit = maxLength || 56;
    return text.length > limit ? text.slice(0, limit) + "…" : text;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function toInteger(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) ? Math.round(n) : fallback;
  }

  function nonNegativeInt(value, fallback) {
    const n = toInteger(value, fallback == null ? 0 : fallback);
    return n >= 0 ? n : (fallback == null ? 0 : fallback);
  }

  function normalizeSectionName(value) {
    return String(value == null ? "" : value).trim().replace(/\s+/g, " ") || "未分类";
  }

  function normalizeChoice(value, optionCount) {
    if (typeof value !== "number" && typeof value !== "string") return null;
    const n = Number(value);
    return Number.isInteger(n) && n >= 0 && n < optionCount ? n : null;
  }

  function letterFor(index) {
    return OPTION_LETTERS[index] || String(index + 1);
  }

  function materialLabel(id) {
    const match = /^m(\d+)$/i.exec(String(id || ""));
    if (!match) return "材料";
    const names = ["一", "二", "三", "四", "五", "六", "七", "八", "九"];
    const index = Number(match[1]);
    return "材料" + (names[index - 1] || index);
  }

  function countAnswers(answers) {
    if (!answers || typeof answers !== "object") return 0;
    return Object.keys(answers).filter(function (key) {
      return Number.isInteger(answers[key]) && answers[key] >= 0;
    }).length;
  }

  function getWeekStartKey(date) {
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const day = d.getDay() || 7;
    d.setDate(d.getDate() - day + 1);
    return formatDateKey(d);
  }

  function formatDateKey(d) {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  function ensureWeek() {
    const key = getWeekStartKey(new Date());
    if (!store.stats || typeof store.stats !== "object") store.stats = defaultStats();
    if (store.stats.weekStart !== key) {
      store.stats.weekStart = key;
      store.stats.weekAnswered = 0;
    }
  }

  function toTimestamp(value) {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value) {
      const parsed = Date.parse(value);
      if (Number.isFinite(parsed)) return parsed;
    }
    return NaN;
  }

  function formatDateTime(value) {
    const ms = toTimestamp(value);
    if (!Number.isFinite(ms)) return "时间未知";
    const d = new Date(ms);
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" +
      String(d.getDate()).padStart(2, "0") + " " + String(d.getHours()).padStart(2, "0") +
      ":" + String(d.getMinutes()).padStart(2, "0");
  }

  function formatShortDateTime(value) {
    const ms = toTimestamp(value);
    if (!Number.isFinite(ms)) return "时间未知";
    const d = new Date(ms);
    return (d.getMonth() + 1) + "月" + d.getDate() + "日 " +
      String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  }

  function formatHomeDate() {
    const d = new Date();
    return (d.getMonth() + 1) + "月" + d.getDate() + "日 · " + WEEKDAYS[d.getDay()];
  }

  function greetingText() {
    const h = new Date().getHours();
    if (h < 5) return "夜深了，注意休息";
    if (h < 9) return "早上好，稳扎稳打";
    if (h < 12) return "上午好，稳扎稳打";
    if (h < 14) return "中午好，稳扎稳打";
    if (h < 18) return "下午好，稳扎稳打";
    return "晚上好，稳扎稳打";
  }

  function formatDuration(totalSeconds) {
    const sec = Math.max(0, Math.round(Number(totalSeconds) || 0));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    if (h > 0) return h + "小时" + String(m).padStart(2, "0") + "分";
    if (m > 0) return m + "分" + String(sec % 60).padStart(2, "0") + "秒";
    return sec + "秒";
  }

  function formatCountdown(ms) {
    const total = Math.max(0, Math.ceil(Number(ms) / 1000));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (h > 0) return h + ":" + String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
    return String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
  }

  function percent(correct, denominator) {
    if (!denominator || denominator <= 0) return null;
    return Math.round((correct / denominator) * 100);
  }

  function rateText(correct, denominator) {
    const p = percent(correct, denominator);
    return p == null ? "—" : p + "%";
  }

  function titleCaseMode(mode) {
    return mode === "exam" ? "行测整卷" : "分类练习";
  }

  function idleCallback(fn) {
    if (typeof window.requestAnimationFrame === "function") {
      window.requestAnimationFrame(function () {
        window.requestAnimationFrame(fn);
      });
    } else {
      setTimeout(fn, 32);
    }
  }

  /* ------------------------------------------------------------------ *
   * 数据索引与校验（行测）
   * ------------------------------------------------------------------ */

  function buildCatalog(bank) {
    if (!bank || typeof bank !== "object" || !Array.isArray(bank.papers)) {
      throw new Error("QUESTION_BANK 缺少 papers 数组");
    }

    const papers = [];
    const paperById = new Map();
    const moduleMap = new Map();
    let moduleSequence = 0;
    let totalQuestions = 0;

    bank.papers.forEach(function (rawPaper, paperIndex) {
      if (!rawPaper || typeof rawPaper !== "object" || !Array.isArray(rawPaper.sections)) return;

      const paperId = String(rawPaper.id || "paper-" + (paperIndex + 1));
      const rawMaterials = rawPaper.materials && typeof rawPaper.materials === "object" ? rawPaper.materials : {};
      const paper = {
        id: paperId,
        year: rawPaper.year != null ? rawPaper.year : "",
        title: String(rawPaper.title || (rawPaper.year ? rawPaper.year + "年河南省考行测" : "行测套卷")),
        subtitle: String(rawPaper.subtitle || ""),
        minutes: Math.max(1, nonNegativeInt(rawPaper.minutes, 120)),
        sections: [],
        questions: [],
        questionMap: new Map(),
        materials: rawMaterials
      };

      const sectionMap = new Map();
      rawPaper.sections.forEach(function (rawSection, sectionIndex) {
        if (!rawSection || typeof rawSection !== "object" || !Array.isArray(rawSection.questions)) return;
        const sectionName = normalizeSectionName(rawSection.name);
        const sectionKey = sectionName;
        let section = sectionMap.get(sectionKey);
        if (!section) {
          section = {
            id: String(rawSection.id || "section-" + (sectionIndex + 1)),
            name: sectionName,
            questions: []
          };
          sectionMap.set(sectionKey, section);
          paper.sections.push(section);
        }

        rawSection.questions.forEach(function (rawQuestion) {
          if (!rawQuestion || typeof rawQuestion !== "object") return;
          const number = rawQuestion.number != null ? rawQuestion.number : paper.questions.length + 1;
          const qid = String(rawQuestion.id || paperId + "-q" + (paper.questions.length + 1));
          const options = Array.isArray(rawQuestion.options)
            ? rawQuestion.options.map(function (option) { return typeof option === "string" ? option : String(option == null ? "" : option); })
            : [];
          const answer = normalizeChoice(rawQuestion.answer, options.length);
          const materialId = typeof rawQuestion.materialId === "string" && rawQuestion.materialId
            ? rawQuestion.materialId
            : null;
          const question = {
            id: qid,
            uid: paperId + "::" + qid,
            paperId: paperId,
            paperTitle: paper.title,
            paperYear: paper.year,
            sectionName: sectionName,
            sectionId: section.id,
            number: number,
            index: paper.questions.length,
            stem: typeof rawQuestion.stem === "string" ? rawQuestion.stem : "",
            options: options,
            answer: answer,
            explanation: typeof rawQuestion.explanation === "string" ? rawQuestion.explanation : "",
            materialId: materialId,
            material: materialId && typeof rawMaterials[materialId] === "string" ? rawMaterials[materialId] : ""
          };

          if (paper.questionMap.has(qid)) {
            console.warn("题库中存在重复题目 ID，可能影响进度保存：", paperId, qid);
          }
          paper.questionMap.set(qid, question);
          paper.questions.push(question);
          section.questions.push(question);

          if (!moduleMap.has(sectionKey)) {
            moduleMap.set(sectionKey, {
              key: sectionKey,
              name: sectionName,
              questions: [],
              paperCounts: new Map(),
              order: moduleSequence++
            });
          }
          const module = moduleMap.get(sectionKey);
          module.questions.push(question);
          module.paperCounts.set(paperId, (module.paperCounts.get(paperId) || 0) + 1);
          question.moduleKey = sectionKey;
        });
      });

      paper.sections = paper.sections.filter(function (section) { return section.questions.length > 0; });
      if (!paper.questions.length) return;

      papers.push(paper);
      paperById.set(paperId, paper);
      totalQuestions += paper.questions.length;
    });

    if (!papers.length || !totalQuestions) {
      throw new Error("题库中没有可用题目");
    }

    const modules = Array.from(moduleMap.values()).map(function (module) {
      return {
        key: module.key,
        name: module.name,
        questions: module.questions,
        order: module.order,
        paperCounts: Array.from(module.paperCounts.entries()).map(function (entry) {
          return { paperId: entry[0], count: entry[1] };
        })
      };
    }).sort(function (a, b) {
      const ai = MODULE_ORDER.indexOf(a.name);
      const bi = MODULE_ORDER.indexOf(b.name);
      if (ai >= 0 || bi >= 0) {
        if (ai < 0) return 1;
        if (bi < 0) return -1;
        return ai - bi;
      }
      return a.order - b.order;
    });

    return {
      title: String(bank.title || "豫考行测"),
      disclaimer: String(bank.disclaimer || ""),
      papers: papers,
      paperById: paperById,
      modules: modules,
      moduleByKey: new Map(modules.map(function (module) { return [module.key, module]; })),
      totalQuestions: totalQuestions
    };
  }

  function paperForActiveExam() {
    if (!store.activeExam || !catalog) return null;
    return catalog.paperById.get(store.activeExam.paperId) || null;
  }

  function paperPendingAnswerCount(paper) {
    return paper.questions.filter(function (q) { return q.answer == null; }).length;
  }

  function activeExamAnsweredCount(exam, paper) {
    if (!exam || !paper) return 0;
    let count = 0;
    paper.questions.forEach(function (q) {
      if (normalizeChoice(exam.answers && exam.answers[q.id], q.options.length) !== null) count++;
    });
    return count;
  }

  function activePracticeModule() {
    if (!store.activePractice) return null;
    return catalog.moduleByKey.get(store.activePractice.sectionKey) || null;
  }

  function activePracticeItem(index) {
    const practice = store.activePractice;
    if (!practice || !practice.items[index]) return null;
    const entry = practice.items[index];
    const paper = catalog.paperById.get(entry[0]);
    const question = paper ? paper.questionMap.get(entry[1]) : null;
    if (!paper || !question) return null;
    return { paper: paper, question: question };
  }

  /* ------------------------------------------------------------------ *
   * 本地存储（含 v1.1 旧键迁移与损坏恢复）
   * ------------------------------------------------------------------ */

  function defaultStats() {
    return {
      totalAnswered: 0,
      weekStart: getWeekStartKey(new Date()),
      weekAnswered: 0,
      modules: {}
    };
  }

  function defaultProgress() {
    return {
      version: 1,
      activeExam: null,
      activePractice: null,
      stats: defaultStats()
    };
  }

  function safeGetItem(key) {
    if (!storageReady) return null;
    try {
      return localStorage.getItem(key);
    } catch (err) {
      console.warn("读取 localStorage 失败", err);
      return null;
    }
  }

  function parseStoredJson(raw) {
    if (!raw) return { ok: false, value: null };
    try {
      return { ok: true, value: JSON.parse(raw) };
    } catch (err) {
      return { ok: false, value: null };
    }
  }

  function checkStorage() {
    try {
      const key = "yukao_storage_check";
      localStorage.setItem(key, "1");
      localStorage.removeItem(key);
      storageReady = true;
    } catch (err) {
      storageReady = false;
      console.warn("localStorage 不可用，本次进度只保存在内存中。", err);
    }
  }

  function notifyStorageFailure() {
    if (!storageErrorShown) {
      storageErrorShown = true;
      toast(storageReady ? "本地存储空间不足，记录可能无法保存。" : "本地存储不可用，本次记录只能保存在内存中。", "error", 4200);
    }
  }

  function persistValue(primaryKey, backupKey, value) {
    if (!storageReady) {
      notifyStorageFailure();
      return false;
    }
    let serialized;
    try {
      serialized = JSON.stringify(value);
    } catch (err) {
      console.error("序列化本地数据失败", err);
      notifyStorageFailure();
      return false;
    }
    const previous = safeGetItem(primaryKey);
    try {
      localStorage.setItem(primaryKey, serialized);
    } catch (err) {
      console.warn("写入 localStorage 失败", err);
      notifyStorageFailure();
      return false;
    }
    if (previous) {
      const parsed = parseStoredJson(previous);
      if (parsed.ok) {
        try {
          localStorage.setItem(backupKey, previous);
        } catch (err) {
          console.warn("写入备份数据失败", err);
        }
      }
    }
    return true;
  }

  function progressPayload() {
    ensureWeek();
    return {
      version: 1,
      activeExam: store.activeExam,
      activePractice: store.activePractice,
      stats: store.stats
    };
  }

  function saveProgress() {
    return persistValue(STORAGE.progress, STORAGE.progressBackup, progressPayload());
  }

  function historyPayload(records) {
    return {
      version: 1,
      records: records
    };
  }

  function saveHistory(records) {
    return persistValue(STORAGE.history, STORAGE.historyBackup, historyPayload(records));
  }

  /**
   * V1.1 → V2.0 旧数据迁移：
   * yukao_progress_v1 / yukao_history_v1 / yukao_shenlun_v1 → yukao_gong_*（原样复制）
   * 同时写入 _backup 与 yukao_legacy_migrated；旧键保留不删；失败不阻塞启动。
   */
  function migrateLegacyData() {
    if (!storageReady) return;
    let migrationFailed = false;
    const migrated = [];
    try {
      if (safeGetItem(STORAGE.legacyMarker)) return;
      const pairs = [
        { name: "progress", from: LEGACY.progress, to: STORAGE.progress, toBackup: STORAGE.progressBackup },
        { name: "history", from: LEGACY.history, to: STORAGE.history, toBackup: STORAGE.historyBackup },
        { name: "shenlun", from: LEGACY.shenlun, to: STORAGE.shenlun, toBackup: STORAGE.shenlunBackup }
      ];
      pairs.forEach(function (pair) {
        try {
          const oldMain = localStorage.getItem(pair.from);
          const newMain = localStorage.getItem(pair.to);
          if (oldMain != null && oldMain !== "" && newMain == null) {
            localStorage.setItem(pair.to, oldMain);
            if (localStorage.getItem(pair.toBackup) == null) {
              localStorage.setItem(pair.toBackup, oldMain);
            }
            migrated.push(pair.name);
          }
        } catch (err) {
          console.warn("迁移旧版数据失败：" + pair.name, err);
          migrationFailed = true;
        }
      });
      if (migrated.length) {
        try {
          localStorage.setItem(STORAGE.legacyMarker, JSON.stringify({
            version: 2,
            from: "v1.1",
            migratedAt: new Date().toISOString(),
            keys: migrated
          }));
        } catch (err) {
          console.warn("写入旧数据迁移标记失败", err);
          migrationFailed = true;
        }
        bootMessages.push({ message: "已自动迁移 V1.1 旧版学习数据（进度、成绩与申论草稿）。", tone: "info" });
      }
    } catch (err) {
      console.warn("旧版数据迁移失败", err);
      migrationFailed = true;
    }
    if (migrationFailed) {
      bootMessages.push({ message: "部分旧版学习数据迁移未完成，已跳过，不影响继续使用。", tone: "info" });
    }
  }

  function loadState() {
    let needsRepair = false;
    let usedBackup = false;

    let progress = null;
    let progressRaw = safeGetItem(STORAGE.progress);
    if (progressRaw) {
      const parsed = parseStoredJson(progressRaw);
      if (!parsed.ok || !parsed.value || typeof parsed.value !== "object") {
        needsRepair = true;
      } else {
        progress = parsed.value;
      }
    }
    if (!progress) {
      const backupRaw = safeGetItem(STORAGE.progressBackup);
      if (backupRaw) {
        const parsedBackup = parseStoredJson(backupRaw);
        if (parsedBackup.ok && parsedBackup.value && typeof parsedBackup.value === "object") {
          progress = parsedBackup.value;
          usedBackup = true;
          bootMessages.push("检测到本地进度异常，已恢复最近一次备份。");
          needsRepair = true;
        }
      }
    }
    if (!progress) progress = defaultProgress();

    store.stats = normalizeStats(progress.stats);
    store.activeExam = normalizeActiveExam(progress.activeExam);
    store.activePractice = normalizeActivePractice(progress.activePractice);
    ensureWeek();

    let historyRecords = null;
    let historyRaw = safeGetItem(STORAGE.history);
    if (historyRaw) {
      const parsed = parseStoredJson(historyRaw);
      if (!parsed.ok) {
        needsRepair = true;
      } else {
        const maybeRecords = Array.isArray(parsed.value)
          ? parsed.value
          : (parsed.value && Array.isArray(parsed.value.records) ? parsed.value.records : null);
        if (maybeRecords) historyRecords = maybeRecords;
        else needsRepair = true;
      }
    }
    if (!historyRecords) {
      const historyBackupRaw = safeGetItem(STORAGE.historyBackup);
      if (historyBackupRaw) {
        const parsedBackup = parseStoredJson(historyBackupRaw);
        if (parsedBackup.ok) {
          const maybeRecords = Array.isArray(parsedBackup.value)
            ? parsedBackup.value
            : (parsedBackup.value && Array.isArray(parsedBackup.value.records) ? parsedBackup.value.records : null);
          if (maybeRecords) {
            historyRecords = maybeRecords;
            usedBackup = true;
            bootMessages.push("检测到成绩记录异常，已恢复最近一次备份。");
            needsRepair = true;
          }
        }
      }
    }
    const rawHistoryCount = Array.isArray(historyRecords) ? historyRecords.length : 0;
    store.history = normalizeHistory(historyRecords || []);
    if (store.history.length > HISTORY_LIMIT) store.history = store.history.slice(0, HISTORY_LIMIT);
    const needsHistoryRewrite = store.history.length !== rawHistoryCount;

    if (!storageReady) {
      bootMessages.push("浏览器本地存储不可用，本次进度无法跨重启保存。");
    } else if (needsRepair && bootMessages.length === 0) {
      bootMessages.push(usedBackup ? "检测到本地数据异常，已恢复最近一次备份。" : "检测到本地数据异常，已重置异常数据。");
    }

    if (needsRepair && storageReady) {
      saveProgress();
      saveHistory(store.history);
    } else if (needsHistoryRewrite && storageReady) {
      saveHistory(store.history);
    }
  }

  function normalizeStats(raw) {
    const stats = defaultStats();
    if (!raw || typeof raw !== "object") return stats;
    stats.totalAnswered = nonNegativeInt(raw.totalAnswered, 0);
    stats.weekAnswered = nonNegativeInt(raw.weekAnswered, 0);
    stats.weekStart = typeof raw.weekStart === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.weekStart)
      ? raw.weekStart
      : getWeekStartKey(new Date());
    stats.modules = {};
    if (raw.modules && typeof raw.modules === "object") {
      Object.keys(raw.modules).slice(0, 60).forEach(function (name) {
        const entry = raw.modules[name];
        if (!entry || typeof entry !== "object") return;
        const attempted = nonNegativeInt(entry.attempted, 0);
        const correct = clamp(nonNegativeInt(entry.correct, 0), 0, attempted);
        if (attempted > 0) {
          stats.modules[normalizeSectionName(name)] = { attempted: attempted, correct: correct };
        }
      });
    }
    return stats;
  }

  function normalizeActiveExam(raw) {
    if (!raw || typeof raw !== "object" || !catalog) return null;
    const paper = catalog.paperById.get(String(raw.paperId || ""));
    if (!paper) return null;
    const startedAt = toTimestamp(raw.startedAt);
    const now = Date.now();
    const validStart = Number.isFinite(startedAt) ? startedAt : now;
    let endAt = toTimestamp(raw.endAt);
    if (!Number.isFinite(endAt) || endAt <= validStart) {
      endAt = validStart + paper.minutes * 60 * 1000;
    }
    const answers = {};
    if (raw.answers && typeof raw.answers === "object") {
      paper.questions.forEach(function (q) {
        const choice = normalizeChoice(raw.answers[q.id], q.options.length);
        if (choice !== null) answers[q.id] = choice;
      });
    }
    const current = clamp(nonNegativeInt(raw.current, 0), 0, Math.max(0, paper.questions.length - 1));
    return {
      paperId: paper.id,
      startedAt: validStart,
      endAt: endAt,
      current: current,
      answers: answers
    };
  }

  function normalizeActivePractice(raw) {
    if (!raw || typeof raw !== "object" || !catalog) return null;
    if (!Array.isArray(raw.items) || !raw.items.length) return null;
    const rawAnswers = Array.isArray(raw.answers) ? raw.answers : [];
    const items = [];
    const answers = [];
    raw.items.forEach(function (entry, index) {
      if (!Array.isArray(entry) || entry.length < 2) return;
      const paper = catalog.paperById.get(String(entry[0]));
      const question = paper ? paper.questionMap.get(String(entry[1])) : null;
      if (!paper || !question) return;
      items.push([paper.id, question.id]);
      answers.push(normalizeChoice(rawAnswers[index], question.options.length));
    });
    if (!items.length) return null;
    const firstPaper = catalog.paperById.get(items[0][0]);
    const firstQuestion = firstPaper ? firstPaper.questionMap.get(items[0][1]) : null;
    let sectionKey = typeof raw.sectionKey === "string" ? raw.sectionKey : (firstQuestion ? firstQuestion.moduleKey : "");
    let sectionName = typeof raw.sectionName === "string" ? raw.sectionName : (firstQuestion ? firstQuestion.sectionName : "分类练习");
    const module = catalog.moduleByKey.get(sectionKey);
    if (module) {
      sectionName = module.name;
    } else if (firstQuestion) {
      sectionKey = firstQuestion.moduleKey;
      sectionName = firstQuestion.sectionName;
    }
    const current = clamp(nonNegativeInt(raw.index, 0), 0, items.length - 1);
    const startedAt = toTimestamp(raw.startedAt);
    return {
      sectionKey: sectionKey,
      sectionName: sectionName,
      target: Math.max(1, nonNegativeInt(raw.target, items.length)),
      items: items,
      answers: answers,
      index: current,
      startedAt: Number.isFinite(startedAt) ? startedAt : Date.now()
    };
  }

  function normalizeHistory(rawRecords) {
    if (!Array.isArray(rawRecords)) return [];
    const seen = new Set();
    const records = [];
    rawRecords.forEach(function (raw) {
      if (!raw || typeof raw !== "object") return;
      if (raw.mode !== "exam" && raw.mode !== "category") return;
      const items = [];
      if (Array.isArray(raw.items)) {
        raw.items.forEach(function (entry) {
          if (!Array.isArray(entry) || entry.length < 2) return;
          const paperId = String(entry[0] || "");
          const qid = String(entry[1] || "");
          if (!paperId || !qid) return;
          const chosenNumber = entry[2];
          const chosen = typeof chosenNumber === "number" && Number.isInteger(chosenNumber) && chosenNumber >= 0
            ? chosenNumber
            : null;
          items.push([paperId, qid, chosen]);
        });
      }
      if (!items.length) return;
      let id = String(raw.id || "");
      if (!id) id = "r_" + (toTimestamp(raw.submittedAt) || Date.now()) + "_" + records.length;
      if (seen.has(id)) {
        id += "_" + records.length;
      }
      seen.add(id);
      const total = items.length;
      const answered = items.filter(function (item) { return item[2] !== null; }).length;
      const storedTotal = clamp(nonNegativeInt(raw.total, total), 1, total);
      const effectiveTotal = storedTotal || total;
      const scorable = clamp(nonNegativeInt(raw.scorable, effectiveTotal), 0, effectiveTotal);
      const graded = clamp(nonNegativeInt(raw.graded, Math.min(answered, scorable)), 0, Math.min(answered, scorable));
      const correct = clamp(nonNegativeInt(raw.correct, 0), 0, graded);
      const submittedAt = toTimestamp(raw.submittedAt);
      const startedAt = toTimestamp(raw.startedAt);
      const modules = Array.isArray(raw.modules)
        ? raw.modules.filter(function (m) { return m && typeof m === "object"; }).map(function (m) {
            const moduleTotal = nonNegativeInt(m.total, 0);
            const moduleAnswered = clamp(nonNegativeInt(m.answered, 0), 0, moduleTotal);
            const moduleScorable = clamp(nonNegativeInt(m.scorable, moduleTotal), 0, moduleTotal);
            const moduleGraded = clamp(nonNegativeInt(m.graded, Math.min(moduleAnswered, moduleScorable)), 0, Math.min(moduleAnswered, moduleScorable));
            const moduleCorrect = clamp(nonNegativeInt(m.correct, 0), 0, moduleGraded);
            return {
              name: normalizeSectionName(m.name),
              total: moduleTotal,
              answered: moduleAnswered,
              scorable: moduleScorable,
              graded: moduleGraded,
              correct: moduleCorrect
            };
          })
        : [];
      const scoreRaw = Number(raw.score);
      const score = Number.isFinite(scoreRaw) && scoreRaw >= 0 && scoreRaw <= 100
        ? Math.round(scoreRaw)
        : (scorable > 0 ? Math.round((correct / scorable) * 100) : null);
      records.push({
        id: id,
        mode: raw.mode,
        title: String(raw.title || (raw.mode === "exam" ? "整卷模考" : "分类练习")),
        paperId: raw.paperId ? String(raw.paperId) : null,
        sectionName: raw.sectionName ? normalizeSectionName(raw.sectionName) : "",
        submittedAt: Number.isFinite(submittedAt) ? new Date(submittedAt).toISOString() : new Date().toISOString(),
        startedAt: Number.isFinite(startedAt) ? new Date(startedAt).toISOString() : null,
        durationSec: nonNegativeInt(raw.durationSec, 0),
        autoSubmitted: raw.autoSubmitted === true,
        total: effectiveTotal,
        answered: answered,
        scorable: scorable,
        graded: graded,
        correct: correct,
        score: score,
        modules: modules,
        items: items
      });
    });

    records.sort(function (a, b) {
      return toTimestamp(b.submittedAt) - toTimestamp(a.submittedAt);
    });
    return records.slice(0, HISTORY_LIMIT);
  }

  /* ------------------------------------------------------------------ *
   * 成绩统计（行测）
   * ------------------------------------------------------------------ */

  function applyRecordToStats(record) {
    ensureWeek();
    store.stats.totalAnswered += nonNegativeInt(record.answered, 0);
    store.stats.weekAnswered += nonNegativeInt(record.answered, 0);
    (record.modules || []).forEach(function (module) {
      const name = normalizeSectionName(module.name);
      const attempted = nonNegativeInt(module.graded, 0);
      if (!attempted) return;
      if (!store.stats.modules[name]) store.stats.modules[name] = { attempted: 0, correct: 0 };
      store.stats.modules[name].attempted += attempted;
      store.stats.modules[name].correct += clamp(nonNegativeInt(module.correct, 0), 0, attempted);
    });
  }

  function moduleStatsFor(name) {
    return store.stats.modules[normalizeSectionName(name)] || null;
  }

  function bestExamRecord() {
    let best = null;
    store.history.forEach(function (record) {
      if (record.mode !== "exam" || record.score == null) return;
      if (!best || record.score > best.score || (record.score === best.score && toTimestamp(record.submittedAt) > toTimestamp(best.submittedAt))) {
        best = record;
      }
    });
    return best;
  }

  function bestRecordForPaper(paperId) {
    let best = null;
    store.history.forEach(function (record) {
      if (record.mode !== "exam" || record.paperId !== paperId || record.score == null) return;
      if (!best || record.score > best.score) best = record;
    });
    return best;
  }

  function recordById(id) {
    return store.history.find(function (record) { return record.id === id; }) || null;
  }

  function pendingAnswerCountForRecord(record) {
    let count = 0;
    if (!record) return count;
    record.items.forEach(function (item) {
      const paper = catalog.paperById.get(item[0]);
      const question = paper ? paper.questionMap.get(item[1]) : null;
      if (!question || question.answer == null) count++;
    });
    return count;
  }

  /* ------------------------------------------------------------------ *
   * 申论：数据索引、状态与文本工具
   * ------------------------------------------------------------------ */

  function defaultShenlunState() {
    return {
      version: 1,
      drafts: {},
      revealed: {},
      done: {},
      lastPaperId: null,
      updatedAt: 0
    };
  }

  function slAsString(value) {
    return typeof value === "string" ? value : (value == null ? "" : String(value));
  }

  function slStringList(raw, limit) {
    if (!Array.isArray(raw)) return [];
    const list = [];
    raw.forEach(function (item) {
      const text = slAsString(item);
      if (text.trim()) list.push(text);
    });
    return list.slice(0, limit || 30);
  }

  function normalizeSlTemplate(raw) {
    const source = raw && typeof raw === "object" ? raw : {};
    const structure = Array.isArray(source.structure) ? source.structure.filter(function (step) {
      return step && typeof step === "object";
    }).map(function (step) {
      return {
        label: slAsString(step.label),
        guide: slAsString(step.guide),
        pattern: slAsString(step.pattern),
        chars: slAsString(step.chars)
      };
    }).filter(function (step) {
      return step.label || step.guide || step.pattern || step.chars;
    }) : [];
    return {
      approach: slAsString(source.approach),
      structure: structure,
      keyPoints: slStringList(source.keyPoints, 20),
      pitfalls: slStringList(source.pitfalls, 12),
      sample: slAsString(source.sample)
    };
  }

  function buildShenlunCatalog(bank) {
    if (!bank || typeof bank !== "object" || !Array.isArray(bank.papers)) {
      throw new Error("SHENLUN_BANK 缺少 papers 数组");
    }

    const types = [];
    const typeByKey = new Map();
    const rawTypes = Array.isArray(bank.types) ? bank.types : [];
    rawTypes.forEach(function (rawType) {
      if (!rawType || typeof rawType !== "object") return;
      const key = slAsString(rawType.key).trim();
      if (!key || typeByKey.has(key)) return;
      const type = {
        key: key,
        name: slAsString(rawType.name) || SL_TYPE_NAMES[key] || "申论题型",
        subtitle: slAsString(rawType.subtitle),
        description: slAsString(rawType.description),
        examTips: slStringList(rawType.examTips, 10),
        template: normalizeSlTemplate(rawType.template)
      };
      types.push(type);
      typeByKey.set(key, type);
    });
    if (!types.length) {
      SL_TYPE_KEYS.forEach(function (key) {
        const type = {
          key: key,
          name: SL_TYPE_NAMES[key],
          subtitle: "",
          description: "",
          examTips: [],
          template: normalizeSlTemplate(null)
        };
        types.push(type);
        typeByKey.set(key, type);
      });
    }

    const papers = [];
    const paperById = new Map();
    const questionById = new Map();
    let totalQuestions = 0;

    bank.papers.forEach(function (rawPaper, paperIndex) {
      if (!rawPaper || typeof rawPaper !== "object") return;
      const paperId = slAsString(rawPaper.id).trim() || ("sl-paper-" + (paperIndex + 1));
      if (paperById.has(paperId)) return;

      const materials = [];
      const materialById = new Map();
      if (Array.isArray(rawPaper.materials)) {
        rawPaper.materials.forEach(function (rawMaterial, materialIndex) {
          if (!rawMaterial || typeof rawMaterial !== "object") return;
          const mid = slAsString(rawMaterial.id).trim() || ("m" + (materialIndex + 1));
          if (materialById.has(mid)) return;
          const material = {
            id: mid,
            label: slAsString(rawMaterial.label) || ("材料" + (materialIndex + 1)),
            html: bankHtml(rawMaterial.html),
            order: materialIndex
          };
          materials.push(material);
          materialById.set(mid, material);
        });
      }

      const questions = [];
      const seenQuestionIds = new Set();
      const rawQuestions = Array.isArray(rawPaper.questions) ? rawPaper.questions : [];
      rawQuestions.forEach(function (rawQuestion, questionIndex) {
        if (!rawQuestion || typeof rawQuestion !== "object") return;
        const numberValue = Number(rawQuestion.number);
        const number = Number.isFinite(numberValue) && numberValue > 0 ? numberValue : questionIndex + 1;
        let qid = slAsString(rawQuestion.id).trim() || (paperId + "-q" + number);
        if (seenQuestionIds.has(qid)) qid = qid + "-" + questionIndex;
        seenQuestionIds.add(qid);
        const typeKey = slAsString(rawQuestion.typeKey).trim() || "guina";
        const typeInfo = typeByKey.get(typeKey);
        const typeName = slAsString(rawQuestion.typeName) || (typeInfo ? typeInfo.name : "") || SL_TYPE_NAMES[typeKey] || "申论题";
        const rawScore = Number(rawQuestion.score);
        const rawLimit = rawQuestion.wordLimit;
        const limitNumber = rawLimit === null || rawLimit === undefined || rawLimit === "" ? NaN : Number(rawLimit);
        const wordLimit = Number.isFinite(limitNumber) && limitNumber > 0 ? Math.round(limitNumber) : null;
        const materialIds = Array.isArray(rawQuestion.materialIds)
          ? rawQuestion.materialIds.map(function (id) { return slAsString(id); }).filter(Boolean)
          : [];
        const question = {
          id: qid,
          uid: paperId + "::" + qid,
          paperId: paperId,
          number: number,
          index: questionIndex,
          typeKey: typeKey,
          typeName: typeName,
          score: Number.isFinite(rawScore) && rawScore >= 0 ? rawScore : null,
          wordLimit: wordLimit,
          wordLimitText: slAsString(rawQuestion.wordLimitText) || (wordLimit ? "不超过" + wordLimit + "字" : ""),
          stemHtml: bankHtml(rawQuestion.stemHtml),
          requirementHtml: slAsString(rawQuestion.requirementHtml),
          materialIds: materialIds,
          template: normalizeSlTemplate(rawQuestion.template)
        };
        questions.push(question);
      });

      if (!questions.length) return;

      const yearNumber = Number(rawPaper.year);
      const minutesNumber = Number(rawPaper.minutes);
      const paper = {
        id: paperId,
        year: Number.isFinite(yearNumber) && yearNumber > 0 ? yearNumber : slAsString(rawPaper.year),
        level: slAsString(rawPaper.level),
        title: slAsString(rawPaper.title) || ((rawPaper.year ? rawPaper.year + "年" : "") + "河南申论真题"),
        shortTitle: slAsString(rawPaper.shortTitle) || (slAsString(rawPaper.year) + " " + (slAsString(rawPaper.level) || "申论") + "卷"),
        minutes: Number.isFinite(minutesNumber) && minutesNumber > 0 ? Math.round(minutesNumber) : 150,
        totalScore: Number.isFinite(Number(rawPaper.totalScore)) ? Number(rawPaper.totalScore) : null,
        sourceUrl: slAsString(rawPaper.sourceUrl),
        materials: materials,
        materialById: materialById,
        questions: questions,
        order: paperIndex
      };
      papers.push(paper);
      paperById.set(paperId, paper);
      questions.forEach(function (question) {
        questionById.set(question.id, { question: question, paper: paper });
      });
      totalQuestions += questions.length;
    });

    if (!papers.length) {
      throw new Error("申论题库中没有可用试卷");
    }

    papers.sort(function (a, b) {
      const ay = Number(a.year) || 0;
      const by = Number(b.year) || 0;
      if (ay !== by) return by - ay;
      return a.order - b.order;
    });

    return {
      title: slAsString(bank.title) || "河南申论真题",
      disclaimer: slAsString(bank.disclaimer) || "申论真题与参考模板仅供学习练习，非官方答案，不提供自动打分。",
      papers: papers,
      paperById: paperById,
      types: types,
      typeByKey: typeByKey,
      questionById: questionById,
      totalQuestions: totalQuestions
    };
  }

  function initShenlunCatalog() {
    slCatalog = null;
    slLoadFailed = false;
    const bank = window.SHENLUN_BANK;
    if (!bank) return;
    try {
      slCatalog = buildShenlunCatalog(bank);
    } catch (err) {
      slLoadFailed = true;
      slCatalog = null;
      console.warn("申论题库解析失败，申论模块暂不可用：", err && err.message ? err.message : err);
    }
  }

  function normalizeShenlunState(raw) {
    const state = defaultShenlunState();
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return state;
    if (raw.drafts && typeof raw.drafts === "object" && !Array.isArray(raw.drafts)) {
      Object.keys(raw.drafts).slice(0, 4000).forEach(function (qid) {
        const value = raw.drafts[qid];
        if (typeof value === "string" && value.length) {
          state.drafts[qid] = value.length > DRAFT_MAX_LENGTH ? value.slice(0, DRAFT_MAX_LENGTH) : value;
        }
      });
    }
    ["revealed", "done"].forEach(function (field) {
      const source = raw[field];
      if (!source || typeof source !== "object" || Array.isArray(source)) return;
      Object.keys(source).slice(0, 4000).forEach(function (qid) {
        if (source[qid] === true) state[field][qid] = true;
      });
    });
    state.lastPaperId = typeof raw.lastPaperId === "string" && raw.lastPaperId ? raw.lastPaperId : null;
    state.updatedAt = typeof raw.updatedAt === "number" && Number.isFinite(raw.updatedAt) ? raw.updatedAt : 0;
    return state;
  }

  function shenlunPayload() {
    return {
      version: 1,
      drafts: slState.drafts,
      revealed: slState.revealed,
      done: slState.done,
      lastPaperId: slState.lastPaperId || null,
      updatedAt: slState.updatedAt || Date.now()
    };
  }

  function updateSlSaveStatus(mode) {
    const nodes = document.querySelectorAll(".js-sl-save-status");
    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i];
      el.classList.toggle("is-saving", mode === "saving");
      el.classList.toggle("is-error", mode === "error");
      el.textContent = mode === "saving" ? "正在保存…" : (mode === "error" ? "未能保存到本机" : "已自动保存到本机");
    }
  }

  function persistShenlun() {
    slState.updatedAt = Date.now();
    const ok = persistValue(STORAGE.shenlun, STORAGE.shenlunBackup, shenlunPayload());
    updateSlSaveStatus(ok ? "saved" : "error");
    return ok;
  }

  function flushShenlunSave() {
    if (slSaveHandle) {
      clearTimeout(slSaveHandle);
      slSaveHandle = null;
    }
    if (!slSavePending) return;
    slSavePending = false;
    persistShenlun();
  }

  function saveShenlunNow() {
    if (slSaveHandle) {
      clearTimeout(slSaveHandle);
      slSaveHandle = null;
    }
    slSavePending = false;
    return persistShenlun();
  }

  function scheduleShenlunSave() {
    slState.updatedAt = Date.now();
    slSavePending = true;
    updateSlSaveStatus("saving");
    if (slSaveHandle) clearTimeout(slSaveHandle);
    slSaveHandle = setTimeout(function () {
      slSaveHandle = null;
      flushShenlunSave();
    }, 240);
  }

  function loadShenlunState() {
    let needsRepair = false;
    let usedBackup = false;
    let restored = null;

    const raw = safeGetItem(STORAGE.shenlun);
    if (raw) {
      const parsed = parseStoredJson(raw);
      if (parsed.ok && parsed.value && typeof parsed.value === "object" && !Array.isArray(parsed.value)) {
        restored = parsed.value;
      } else {
        needsRepair = true;
      }
    }
    if (!restored) {
      const backupRaw = safeGetItem(STORAGE.shenlunBackup);
      if (backupRaw) {
        const parsedBackup = parseStoredJson(backupRaw);
        if (parsedBackup.ok && parsedBackup.value && typeof parsedBackup.value === "object" && !Array.isArray(parsedBackup.value)) {
          restored = parsedBackup.value;
          usedBackup = true;
          needsRepair = true;
          bootMessages.push("检测到申论练习记录异常，已恢复最近一次备份。");
        }
      }
    }
    if (!restored) {
      if (raw && !usedBackup) {
        bootMessages.push("检测到申论练习记录异常，已重置申论练习记录。");
        needsRepair = true;
      }
      restored = defaultShenlunState();
    }

    slState = normalizeShenlunState(restored);
    if (needsRepair && storageReady) {
      slSavePending = false;
      if (slSaveHandle) { clearTimeout(slSaveHandle); slSaveHandle = null; }
      persistShenlun();
    }
  }

  function validateShenlunReferences() {
    if (!slCatalog) return;
    if (slState.lastPaperId && !slCatalog.paperById.get(slState.lastPaperId)) {
      slState.lastPaperId = null;
      saveShenlunNow();
    }
  }

  /** 仅用于 SHENLUN_BANK 的可信文本字段；无标签时转义并保留换行。 */
  function slRich(value) {
    const text = slAsString(value);
    if (!text) return "";
    if (/<\/?[a-z][a-z0-9-]*(\s[^>]*)?>/i.test(text)) return bankHtml(text);
    return esc(text).replace(/\r?\n/g, "<br>");
  }

  function countDraftChars(text) {
    return slAsString(text).replace(/\s+/g, "").length;
  }

  function hasDraftText(text) {
    return countDraftChars(text) > 0;
  }

  function paperShenlunStats(paper) {
    let done = 0;
    let draftCount = 0;
    if (paper && Array.isArray(paper.questions)) {
      paper.questions.forEach(function (q) {
        if (slState.done[q.id] === true) done++;
        if (hasDraftText(slState.drafts[q.id])) draftCount++;
      });
    }
    const total = paper && paper.questions ? paper.questions.length : 0;
    const allDone = total > 0 && done === total;
    return {
      total: total,
      done: done,
      draftCount: draftCount,
      percent: total ? Math.round((done / total) * 100) : 0,
      allDone: allDone,
      hasProgress: done > 0 || draftCount > 0,
      status: allDone ? "done" : ((done > 0 || draftCount > 0) ? "active" : "idle")
    };
  }

  function shenlunStats() {
    if (!slCatalog) {
      return {
        available: false,
        total: 0,
        done: 0,
        draftCount: 0,
        completed: 0,
        inProgress: 0,
        papersCount: 0,
        percent: 0,
        lastPaper: null
      };
    }
    let total = 0;
    let done = 0;
    let draftCount = 0;
    let completed = 0;
    let inProgress = 0;
    slCatalog.papers.forEach(function (paper) {
      const stats = paperShenlunStats(paper);
      total += stats.total;
      done += stats.done;
      draftCount += stats.draftCount;
      if (stats.allDone) completed++;
      else if (stats.hasProgress) inProgress++;
    });
    const lastPaper = slState.lastPaperId ? (slCatalog.paperById.get(slState.lastPaperId) || null) : null;
    return {
      available: true,
      total: total,
      done: done,
      draftCount: draftCount,
      completed: completed,
      inProgress: inProgress,
      papersCount: slCatalog.papers.length,
      percent: total ? Math.round((done / total) * 100) : 0,
      lastPaper: lastPaper
    };
  }

  function slQuestionNumber(qid) {
    if (!slCatalog) return "";
    const entry = slCatalog.questionById.get(String(qid || ""));
    if (!entry) return "";
    return entry.question.number;
  }

  function slLevelLabel(paper) {
    const level = slAsString(paper && paper.level).trim();
    if (!level) return "申论卷";
    return level.slice(-1) === "卷" ? level : level + "卷";
  }

  function slTypeIndex(type) {
    if (!slCatalog) return 0;
    for (let i = 0; i < slCatalog.types.length; i++) {
      if (slCatalog.types[i].key === type.key) return i;
    }
    return 0;
  }

  /** 首页/速览：优先上次申论卷（未完成），否则任意有进度的未完成卷 */
  function slResumeCandidate() {
    if (!slCatalog) return null;
    const last = slState.lastPaperId ? slCatalog.paperById.get(slState.lastPaperId) : null;
    if (last) {
      const st = paperShenlunStats(last);
      if (!st.allDone) return { paper: last, stats: st };
    }
    for (let i = 0; i < slCatalog.papers.length; i++) {
      const paper = slCatalog.papers[i];
      const st = paperShenlunStats(paper);
      if (st.hasProgress && !st.allDone) return { paper: paper, stats: st };
    }
    return null;
  }

  /* ------------------------------------------------------------------ *
   * 路由解析、校验与渲染入口
   * ------------------------------------------------------------------ */

  function routeHash(path) {
    return "#/gong/" + String(path || "").replace(/^#?\/+/, "").replace(/^gong\/?/, "");
  }

  function silentlySetRoute(path) {
    const target = routeHash(path);
    try {
      window.history.replaceState(null, "", target);
    } catch (err) {
      window.location.hash = target;
    }
  }

  function navigate(path, options) {
    const opts = options || {};
    const target = routeHash(path);
    if (opts.replace) {
      silentlySetRoute(path);
      renderRoute();
      return;
    }
    if (window.location.hash === target) {
      renderRoute();
      return;
    }
    window.location.hash = target;
  }

  function parseGongRoute(hash) {
    const raw = String(hash || "").replace(/^#\/?/, "");
    const parts = raw.split("?")[0].split("/").filter(Boolean).map(function (piece) {
      try { return decodeURIComponent(piece); } catch (err) { return piece; }
    });
    if (parts[0] !== "gong") return { name: "home", parts: [], tab: "home", focus: false, corrected: "home" };
    parts.shift();
    if (!parts.length) return { name: "home", parts: [], tab: "home", focus: false };
    const name = parts[0];
    const rest = parts.slice(1);
    if (name === "home") return { name: "home", parts: [], tab: "home", focus: false };
    if (name === "me") return { name: "me", parts: [], tab: "me", focus: false };
    if (name === "templates") return { name: "templates", parts: [], tab: "templates", focus: false };
    if (name === "template") return { name: "template", parts: rest, tab: "templates", focus: true };
    if (name === "bank") {
      if (!rest.length) return { name: "bank", parts: ["xingce", "papers"], segment: "xingce", mode: "papers", tab: "bank", focus: false };
      if (rest[0] === "shenlun" && rest.length === 1) {
        return { name: "bank", parts: ["shenlun"], segment: "shenlun", mode: null, tab: "bank", focus: false };
      }
      if (rest[0] === "xingce" && rest.length <= 2) {
        const mode = rest[1] || "papers";
        if (mode === "papers" || mode === "category") {
          return { name: "bank", parts: ["xingce", mode], segment: "xingce", mode: mode, tab: "bank", focus: false };
        }
      }
      return { name: "bank", parts: ["xingce", "papers"], segment: "xingce", mode: "papers", tab: "bank", focus: false, corrected: "bank/xingce/papers" };
    }
    if (name === "paper") return { name: "paper", parts: rest, tab: "bank", focus: true };
    if (name === "module") return { name: "module", parts: rest, tab: "bank", focus: true };
    if (name === "exam") return { name: "exam", parts: [], tab: null, focus: true };
    if (name === "practice") return { name: "practice", parts: [], tab: null, focus: true };
    if (name === "result") return { name: "result", parts: rest, tab: null, focus: true };
    if (name === "shenlun") return { name: "shenlun", parts: rest, tab: null, focus: true };
    return { name: "home", parts: [], tab: "home", focus: false, corrected: "home" };
  }

  function resolveRoute(route) {
    let corrected = route.corrected || null;
    if (route.name === "home" || route.name === "me" || route.name === "templates") {
      // ok
    } else if (route.name === "bank") {
      // ok（申论缺失也渲染在题库页内，不跳转）
    } else if (route.name === "template") {
      if (!route.parts[0]) {
        corrected = "templates";
      } else if (slCatalog && !slCatalog.typeByKey.get(route.parts[0])) {
        toast("没有找到对应的题型模板。", "info");
        corrected = "templates";
      }
    } else if (route.name === "shenlun") {
      if (!route.parts[0]) {
        corrected = "bank/shenlun";
      } else if (slCatalog && !slCatalog.paperById.get(route.parts[0])) {
        toast("没有找到对应的申论试卷。", "info");
        corrected = "bank/shenlun";
      }
    } else if (route.name === "paper") {
      if (!route.parts[0] || !catalog.paperById.get(route.parts[0])) {
        toast("没有找到对应的套卷。", "info");
        corrected = "bank/xingce/papers";
      }
    } else if (route.name === "module") {
      if (!route.parts[0] || !catalog.moduleByKey.get(route.parts[0])) {
        toast("没有找到对应的练习模块。", "info");
        corrected = "bank/xingce/category";
      }
    } else if (route.name === "exam") {
      if (!(store.activeExam && paperForActiveExam())) {
        toast("当前没有可继续的整卷考试。", "info");
        corrected = "bank/xingce/papers";
      }
    } else if (route.name === "practice") {
      if (!(store.activePractice && activePracticeItem(store.activePractice.index))) {
        toast("当前没有可继续的分类练习。", "info");
        corrected = "bank/xingce/category";
      }
    } else if (route.name === "result") {
      if (!route.parts[0] || !recordById(route.parts[0])) {
        toast("这条成绩记录已不存在。", "info");
        corrected = "me";
      }
    }
    if (corrected) {
      silentlySetRoute(corrected);
      return parseGongRoute(routeHash(corrected));
    }
    return route;
  }

  function checkExpiredExam(route) {
    if (!store.activeExam || examSubmitting) return route;
    if (Date.now() < store.activeExam.endAt) return route;
    const record = finalizeActiveExam(true, { quiet: true, doNotNavigate: true });
    if (!record) return route;
    bootMessages.push("上次考试时间已到，系统已自动交卷。");
    if (route.name === "exam") {
      silentlySetRoute("result/" + record.id);
      return parseGongRoute(routeHash("result/" + record.id));
    }
    return route;
  }

  function isGongActive() {
    const api = yk();
    if (api && typeof api.getDirection === "function" && api.getDirection() !== "gong") return false;
    return /^#\/gong(\/|$)/.test(window.location.hash || "") || !window.location.hash;
  }

  function prepareRender(hash) {
    ensureInit();
    closeActiveOverlaysForNavigation();
    if (fatalMode || !catalog) {
      const fm = fatalMode || { title: "行测题库还没有加载", message: "请确认题库文件已随应用一起安装。", detail: "题库不可用" };
      return { fatal: true, html: renderFatalPage(fm.title, fm.message, fm.detail), title: "题库加载失败" };
    }
    flushShenlunSave();
    let route = parseGongRoute(hash);
    route = checkExpiredExam(route);
    route = resolveRoute(route);
    currentRoute = route;
    if (route.name === "result") ui.reviewFilter = "all";
    let html = "";
    let pageTitle = "";
    try {
      switch (route.name) {
        case "home":
          html = renderHomePage();
          pageTitle = "首页";
          break;
        case "bank":
          html = renderBankPage(route);
          pageTitle = "题库";
          break;
        case "paper":
          html = renderPaperDetailPage(route.parts[0]);
          pageTitle = "套卷详情";
          break;
        case "module":
          html = renderModuleDetailPage(route.parts[0]);
          pageTitle = "模块练习";
          break;
        case "exam":
          html = renderExamPage();
          pageTitle = "模拟考试";
          break;
        case "practice":
          html = renderPracticePage();
          pageTitle = "分类练习";
          break;
        case "result":
          html = renderResultPage(route.parts[0]);
          pageTitle = "考试报告";
          break;
        case "shenlun":
          html = renderShenlunRoute(route);
          pageTitle = shenlunPageTitle(route);
          break;
        case "templates":
          html = renderTemplatesPage();
          pageTitle = "模板";
          break;
        case "template":
          html = renderTemplateDetailPage(route.parts[0]);
          pageTitle = templatePageTitle(route);
          break;
        case "me":
          html = renderMePage();
          pageTitle = "我的";
          break;
        default:
          html = renderHomePage();
          pageTitle = "首页";
      }
    } catch (err) {
      console.error("页面渲染失败", err);
      return {
        fatal: true,
        html: renderFatalPage("页面暂时无法显示", "渲染页面时遇到问题，你的本地记录不会因此丢失。请重新加载后再试。", err && err.message ? err.message : ""),
        title: "页面出错"
      };
    }
    return { fatal: false, route: route, html: html, title: pageTitle };
  }

  function postRender(meta, opts) {
    const options = opts || {};
    if (!meta) return;
    if (meta.fatal) {
      document.title = (meta.title ? meta.title + " · " : "") + "豫考";
      window.scrollTo(0, 0);
      flushBootMessages();
      return;
    }
    document.title = (meta.title ? meta.title + " · " : "") + "豫考";
    enhanceRichContent(appEl);
    if (!options.preserveScroll) window.scrollTo(0, 0);
    applyPendingSlScroll();
    updateExamTimerDisplay();
    flushBootMessages();
  }

  function renderRoute(options) {
    const meta = prepareRender(window.location.hash || "");
    if (meta.fatal) {
      appEl.innerHTML = meta.html;
      postRender(meta);
      return;
    }
    appEl.innerHTML = meta.html;
    postRender(meta, options || {});
  }

  function render(hash) {
    const meta = prepareRender(hash || window.location.hash || "");
    pendingMeta = meta;
    return meta.html;
  }

  function afterRender(hash, root) {
    const meta = pendingMeta;
    pendingMeta = null;
    if (!meta) return;
    postRender(meta);
  }

  function leave() {
    flushShenlunSave();
    closeActiveOverlaysForNavigation();
  }

  /* ------------------------------------------------------------------ *
   * 启动
   * ------------------------------------------------------------------ */

  function ensureInit() {
    if (initialized) return;
    initialized = true;
    bindGlobalEvents();
    rawBank = window.QUESTION_BANK;
    if (!rawBank) {
      fatalMode = {
        title: "行测题库还没有加载",
        message: "请确认 data/question-bank.js 已随应用一起安装。若只是本地预览，请检查文件名和路径是否正确。",
        detail: "题库文件缺失"
      };
      return;
    }
    try {
      catalog = buildCatalog(rawBank);
    } catch (err) {
      fatalMode = {
        title: "行测题库暂时无法读取",
        message: "行测题库文件内容存在异常，应用未能读取题库。请重新集成题库文件后再试。",
        detail: err && err.message ? err.message : "QUESTION_BANK 解析失败"
      };
      return;
    }
    checkStorage();
    migrateLegacyData();
    initShenlunCatalog();
    loadState();
    loadShenlunState();
    validateStoredReferences();
    validateShenlunReferences();
    startClock();
  }

  function validateStoredReferences() {
    if (!catalog) return;
    let changed = false;
    if (store.activeExam && !catalog.paperById.get(store.activeExam.paperId)) {
      store.activeExam = null;
      changed = true;
      bootMessages.push("未完成套卷对应的题库内容已变化，无法继续该进度。");
    }
    if (store.activePractice) {
      const module = catalog.moduleByKey.get(store.activePractice.sectionKey);
      const stillValid = store.activePractice.items.every(function (item) {
        const paper = catalog.paperById.get(item[0]);
        return !!(paper && paper.questionMap.get(item[1]));
      });
      if (!module || !stillValid) {
        store.activePractice = null;
        changed = true;
        bootMessages.push("未完成的分类练习对应的题库内容已变化，已清除该进度。");
      }
    }
    if (changed) saveProgress();
  }

  function flushBootMessages() {
    if (!bootMessages.length) return;
    const item = bootMessages.shift();
    const message = typeof item === "string" ? item : item.message;
    const tone = typeof item === "string" ? "info" : (item.tone || "info");
    toast(message, tone, 4200);
    if (bootMessages.length) {
      setTimeout(function () {
        if (isGongActive()) flushBootMessages();
        else bootMessages = [];
      }, 1300);
    }
  }

  function renderFatalPage(title, message, detail) {
    return '<main class="g-fatal">' +
      '<div class="g-card g-fatal-card">' +
        '<div class="g-fatal-mark">' + brandMark() + '</div>' +
        '<span class="g-fatal-kicker">豫考 · 考公</span>' +
        '<h1>' + esc(title) + '</h1>' +
        '<p>' + esc(message) + '</p>' +
        '<div class="g-fatal-detail">' + esc(detail || "QUESTION_BANK 不可用") + '</div>' +
        '<button type="button" class="g-btn g-btn--primary g-btn--block" data-action="reload-app">重新加载</button>' +
        '<p class="g-fatal-foot">应用不会发起任何网络请求，所有题库与成绩都保存在本机。</p>' +
      '</div>' +
    '</main>';
  }

  /* ------------------------------------------------------------------ *
   * 全局事件与时钟
   * ------------------------------------------------------------------ */

  function bindGlobalEvents() {
    if (eventsBound) return;
    eventsBound = true;
    appEl.addEventListener("click", handleAppClick);
    appEl.addEventListener("input", handleAppInput);
    appEl.addEventListener("focusout", handleAppFocusOut);
    document.addEventListener("keydown", handleKeydown);
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) {
        tickClock();
        updateExamTimerDisplay();
      }
    });
    window.addEventListener("pagehide", function () { flushShenlunSave(); });
    window.addEventListener("beforeunload", function () { flushShenlunSave(); });
  }

  function handleKeydown(event) {
    if (!isGongActive()) return;
    if (event.key === "Escape") {
      const api = yk();
      if (api && typeof api.isDialogOpen === "function" && api.isDialogOpen()) return;
      if (imagePreviewEl) {
        closeImagePreview();
        event.preventDefault();
        return;
      }
      if (isAnswerSheetOpen()) {
        closeAnswerSheet();
        event.preventDefault();
      }
    }
  }

  function startClock() {
    if (clockHandle) clearInterval(clockHandle);
    clockHandle = setInterval(function () {
      tickClock();
      updateExamTimerDisplay();
    }, 1000);
  }

  function tickClock() {
    if (!store.activeExam) return;
    if (examSubmitting) return;
    if (Date.now() >= store.activeExam.endAt) {
      const now = Date.now();
      if (now - lastAutoSubmitAttempt < 8000) return;
      lastAutoSubmitAttempt = now;
      const record = finalizeActiveExam(true, { quiet: true });
      if (record) {
        if (!isGongActive()) {
          toast("未完成行测套卷的答题时间已到，已自动交卷。", "info", 3600);
          return;
        }
        closeActiveOverlaysForNavigation();
        if (currentRoute.name === "exam") {
          toast("考试时间到，已自动交卷。", "info", 3000);
          navigate("result/" + record.id, { replace: true });
        } else {
          toast("未完成套卷的答题时间已到，已自动交卷。", "info", 3600);
          if (["home", "me", "bank", "paper", "module"].indexOf(currentRoute.name) >= 0) {
            renderRoute({ preserveScroll: true });
          }
        }
      }
    }
  }

  function updateExamTimerDisplay() {
    const timerEl = document.querySelector("[data-exam-timer]");
    if (!timerEl) return;
    if (!store.activeExam) {
      timerEl.textContent = "--:--";
      return;
    }
    const remaining = store.activeExam.endAt - Date.now();
    const valueEl = timerEl.querySelector(".js-timer-value");
    if (valueEl) valueEl.textContent = formatCountdown(Math.max(0, remaining));
    timerEl.classList.toggle("is-warning", remaining > 0 && remaining <= 10 * 60 * 1000);
    timerEl.classList.toggle("is-danger", remaining <= 5 * 60 * 1000);
    timerEl.setAttribute("aria-label", "考试剩余时间 " + formatCountdown(Math.max(0, remaining)));
  }

  /* ------------------------------------------------------------------ *
   * 弹层：答题卡 / 图片预览
   * ------------------------------------------------------------------ */

  function isAnswerSheetOpen() {
    const layer = document.getElementById("answer-sheet");
    return !!(layer && !layer.hidden);
  }

  function openAnswerSheet() {
    const layer = document.getElementById("answer-sheet");
    if (!layer) return;
    renderAnswerSheetGroups();
    if (sheetCloseHandle) { clearTimeout(sheetCloseHandle); sheetCloseHandle = null; }
    layer.hidden = false;
    lockScroll("sheet", true);
    idleCallback(function () {
      if (layer) layer.classList.add("is-open");
      const closeBtn = layer.querySelector(".g-sheet-close");
      if (closeBtn) {
        try { closeBtn.focus({ preventScroll: true }); } catch (err) { /* noop */ }
      }
    });
  }

  function closeAnswerSheet(immediate) {
    const layer = document.getElementById("answer-sheet");
    if (!layer || layer.hidden) return;
    if (sheetCloseHandle) { clearTimeout(sheetCloseHandle); sheetCloseHandle = null; }
    if (immediate) {
      layer.classList.remove("is-open");
      layer.hidden = true;
      lockScroll("sheet", false);
      return;
    }
    layer.classList.remove("is-open");
    sheetCloseHandle = setTimeout(function () {
      sheetCloseHandle = null;
      const current = document.getElementById("answer-sheet");
      if (current && !current.classList.contains("is-open")) {
        current.hidden = true;
        lockScroll("sheet", false);
      }
    }, 190);
  }

  function renderAnswerSheetGroups() {
    const paper = paperForActiveExam();
    const exam = store.activeExam;
    const host = document.getElementById("sheet-groups");
    if (!paper || !exam || !host) return;
    host.innerHTML = paper.sections.map(function (section) {
      const buttons = section.questions.map(function (q) {
        const selected = normalizeChoice(exam.answers && exam.answers[q.id], q.options.length) !== null;
        const isCurrent = q.index === exam.current;
        const classes = "g-sheet-num" + (selected ? " is-answered" : "") + (isCurrent ? " is-current" : "");
        return '<button type="button" class="' + classes + '" data-action="jump-question" data-index="' + q.index + '" aria-label="第 ' + esc(q.number) + ' 题，' + (selected ? "已作答" : "未作答") + (isCurrent ? "，当前题" : "") + '"' + (isCurrent ? ' aria-current="true"' : "") + ">" + esc(q.number) + "</button>";
      }).join("");
      return '<section class="g-sheet-section">' +
        '<div class="g-sheet-section-head"><span>' + esc(section.name) + "</span><em>" + section.questions.length + " 题</em></div>" +
        '<div class="g-sheet-grid">' + buttons + "</div>" +
      "</section>";
    }).join("");

    const answered = activeExamAnsweredCount(exam, paper);
    const answeredEl = document.querySelector("[data-sheet-answered]");
    if (answeredEl) answeredEl.textContent = answered + " / " + paper.questions.length;
    const submitHint = document.querySelector("[data-sheet-hint]");
    if (submitHint) {
      const left = paper.questions.length - answered;
      submitHint.textContent = left > 0 ? "还有 " + left + " 题未作答，交卷后不可修改。" : "全部题目已作答，交卷后不可修改。";
    }
  }

  function openImagePreview(img) {
    if (!img) return;
    closeImagePreview();
    const src = img.getAttribute("src") || "";
    if (!src) return;
    const alt = img.getAttribute("alt") || "题目配图";
    imagePreviewEl = document.createElement("div");
    imagePreviewEl.className = "g-image-preview";
    imagePreviewEl.setAttribute("role", "dialog");
    imagePreviewEl.setAttribute("aria-modal", "true");
    imagePreviewEl.setAttribute("aria-label", "查看大图");
    imagePreviewEl.innerHTML =
      '<div class="g-image-preview-bar">' +
        '<button type="button" class="g-image-preview-zoom" aria-pressed="false">查看原图</button>' +
        '<button type="button" class="g-image-preview-close" aria-label="关闭大图">' + icon("close") + "</button>" +
      "</div>" +
      '<div class="g-image-preview-stage"><img src="' + esc(src) + '" alt="' + esc(alt) + '"></div>' +
      '<p class="g-image-preview-caption">' + esc(alt) + "</p>";
    imagePreviewEl.addEventListener("click", function (event) {
      const zoomBtn = event.target.closest(".g-image-preview-zoom");
      if (zoomBtn) {
        const stage = imagePreviewEl.querySelector(".g-image-preview-stage");
        if (stage) {
          const actualSize = stage.classList.toggle("is-actual");
          zoomBtn.textContent = actualSize ? "适应屏幕" : "查看原图";
          zoomBtn.setAttribute("aria-pressed", actualSize ? "true" : "false");
          stage.scrollTop = 0;
          stage.scrollLeft = 0;
        }
        return;
      }
      if (event.target === imagePreviewEl || event.target.classList.contains("g-image-preview-bar") || event.target.closest(".g-image-preview-close")) {
        closeImagePreview();
      }
    });
    document.body.appendChild(imagePreviewEl);
    lockScroll("preview", true);
    const closeBtn = imagePreviewEl.querySelector(".g-image-preview-close");
    if (closeBtn) {
      try { closeBtn.focus({ preventScroll: true }); } catch (err) { /* noop */ }
    }
  }

  function closeImagePreview() {
    if (!imagePreviewEl) return;
    const el = imagePreviewEl;
    imagePreviewEl = null;
    if (el.parentNode) el.parentNode.removeChild(el);
    lockScroll("preview", false);
  }

  function closeActiveOverlaysForNavigation() {
    closeImagePreview();
    closeAnswerSheet(true);
    const api = yk();
    if (api && typeof api.isDialogOpen === "function" && api.isDialogOpen() && typeof api.closeDialog === "function") {
      try { api.closeDialog(false); } catch (err) { /* noop */ }
    }
  }

  /* ------------------------------------------------------------------ *
   * 公共视图：品牌栏 / 底部 Tab / 富文本增强
   * ------------------------------------------------------------------ */

  function topBar() {
    return '<header class="g-topbar">' +
      '<div class="yk-brand g-brand">' + brandMark() + '<strong class="yk-brand-name">豫考</strong></div>' +
      '<button type="button" class="yk-switch-pill" data-yk-switch aria-label="切换学习方向，当前考公">考公' + icon("chevronDown") + "</button>" +
    "</header>";
  }

  function renderTabbar(active) {
    const tabs = [
      { key: "home", label: "首页", icon: "home", href: "#/gong/home" },
      { key: "bank", label: "题库", icon: "bank", href: "#/gong/bank" },
      { key: "templates", label: "模板", icon: "template", href: "#/gong/templates" },
      { key: "me", label: "我的", icon: "user", href: "#/gong/me" }
    ];
    return '<nav class="g-tabbar" aria-label="主导航">' +
      tabs.map(function (tab) {
        const isActive = tab.key === active;
        return '<a class="g-tabbar-item' + (isActive ? " is-active" : "") + '" href="' + tab.href + '" data-tab="' + tab.key + '"' + (isActive ? ' aria-current="page"' : "") + ">" +
          '<span class="g-tabbar-ico">' + icon(tab.icon) + "</span>" +
          '<span class="g-tabbar-label">' + tab.label + "</span>" +
        "</a>";
      }).join("") +
    "</nav>";
  }

  function enhanceRichContent(root) {
    if (!root) return;
    root.querySelectorAll(".g-rich").forEach(function (container) {
      container.querySelectorAll("img").forEach(function (img) {
        img.setAttribute("loading", "lazy");
        img.setAttribute("decoding", "async");
      });
      container.querySelectorAll("table").forEach(function (table) {
        if (table.parentElement && table.parentElement.classList.contains("g-table-wrap")) return;
        const wrapper = document.createElement("div");
        wrapper.className = "g-table-wrap";
        table.parentNode.insertBefore(wrapper, table);
        wrapper.appendChild(table);
      });
    });
  }

  function pageHead(title, subtitle) {
    return '<header class="g-page-head"><h1>' + esc(title) + "</h1>" + (subtitle ? "<p>" + esc(subtitle) + "</p>" : "") + "</header>";
  }

  /* ------------------------------------------------------------------ *
   * 首页
   * ------------------------------------------------------------------ */

  function homeCounts() {
    let inProgressAnswered = 0;
    const paper = paperForActiveExam();
    if (store.activeExam && paper) inProgressAnswered += activeExamAnsweredCount(store.activeExam, paper);
    if (store.activePractice) {
      inProgressAnswered += store.activePractice.answers.filter(function (value) { return value !== null; }).length;
    }
    return {
      week: (store.stats.weekAnswered || 0) + inProgressAnswered,
      total: (store.stats.totalAnswered || 0) + inProgressAnswered,
      inProgressAnswered: inProgressAnswered
    };
  }

  function heroContinueExam(paper) {
    const exam = store.activeExam;
    const answered = activeExamAnsweredCount(exam, paper);
    const total = paper.questions.length;
    const progress = total ? Math.round((answered / total) * 100) : 0;
    const remain = Math.max(0, exam.endAt - Date.now());
    return '<section class="g-hero" aria-label="继续未完成的套卷">' +
      '<div class="g-hero-top"><span class="g-hero-kicker"><i class="g-dot" aria-hidden="true"></i>继续学习 · 行测套卷</span><span class="g-hero-tag">已自动保存</span></div>' +
      '<h2 class="g-hero-title">' + esc(paper.title) + "</h2>" +
      '<p class="g-hero-sub">已答 ' + answered + " / " + total + ' 题 · 剩余 <b class="yk-num">' + formatCountdown(remain) + "</b></p>" +
      '<div class="g-progress g-progress--oncolor g-hero-progress" aria-hidden="true"><span style="width:' + progress + '%"></span></div>' +
      '<div class="g-hero-foot">' +
        '<button type="button" class="g-btn g-btn--oncolor" data-action="continue-exam">继续答题' + icon("arrowRight") + "</button>" +
        '<span class="g-hero-meta">' + esc(paper.year) + " 年真题 · " + paper.minutes + " 分钟</span>" +
      "</div>" +
    "</section>";
  }

  function heroContinueShenlun(candidate) {
    const paper = candidate.paper;
    const stats = candidate.stats;
    return '<section class="g-hero" aria-label="继续申论练习">' +
      '<div class="g-hero-top"><span class="g-hero-kicker"><i class="g-dot" aria-hidden="true"></i>继续学习 · 申论</span><span class="g-hero-tag">不打分</span></div>' +
      '<h2 class="g-hero-title">' + esc(paper.shortTitle) + "</h2>" +
      '<p class="g-hero-sub">已练 ' + stats.done + " / " + stats.total + " 题" + (stats.draftCount ? " · 草稿 " + stats.draftCount + " 题" : "") + " · 上次练到这份卷</p>" +
      '<div class="g-progress g-progress--oncolor g-hero-progress" aria-hidden="true"><span style="width:' + stats.percent + '%"></span></div>' +
      '<div class="g-hero-foot">' +
        '<a class="g-btn g-btn--oncolor" href="#/gong/shenlun/' + encodeURIComponent(paper.id) + '">继续申论' + icon("arrowRight") + "</a>" +
        '<span class="g-hero-meta">' + paper.questions.length + " 题 · " + paper.materials.length + " 则材料</span>" +
      "</div>" +
    "</section>";
  }

  function heroStart() {
    const firstPaper = catalog.papers[0];
    return '<section class="g-hero" aria-label="开始第一套">' +
      '<div class="g-hero-top"><span class="g-hero-kicker"><i class="g-dot" aria-hidden="true"></i>开始学习 · 行测套卷</span><span class="g-hero-tag">离线可用</span></div>' +
      "<h2 class=\"g-hero-title\">从第一套行测真题开始</h2>" +
      '<p class="g-hero-sub">' + (firstPaper ? esc(firstPaper.year) + " 年真题 · " + firstPaper.questions.length + " 题 · 限时 " + firstPaper.minutes + " 分钟" : "行测真题与分类练习") + "</p>" +
      '<div class="g-hero-foot">' +
        (firstPaper
          ? '<button type="button" class="g-btn g-btn--oncolor" data-action="open-paper" data-paper-id="' + esc(firstPaper.id) + '">开始第一套' + icon("arrowRight") + "</button>"
          : '<a class="g-btn g-btn--oncolor" href="#/gong/bank/xingce/papers">查看套卷' + icon("arrowRight") + "</a>") +
        '<a class="g-hero-link" href="#/gong/bank/xingce/category">按模块练习</a>' +
      "</div>" +
    "</section>";
  }

  function renderGlance() {
    const sl = shenlunStats();
    const resume = slResumeCandidate();
    const slLink = resume ? "#/gong/shenlun/" + encodeURIComponent(resume.paper.id) : "#/gong/bank/shenlun";
    function cell(label, valueHtml, href) {
      return '<a class="g-glance-cell" href="' + href + '">' +
        '<span class="g-glance-label">' + label + "</span>" +
        '<span class="g-glance-value">' + valueHtml + "</span>" +
      "</a>";
    }
    return '<div class="g-card g-glance">' +
      cell("行测真题", '<strong class="yk-num">' + catalog.papers.length + "</strong><small>套</small>", "#/gong/bank/xingce/papers") +
      cell("申论真题", sl.available ? '<strong class="yk-num">' + sl.papersCount + "</strong><small>套</small>" : '<strong class="g-glance-word">未加载</strong>', "#/gong/bank/shenlun") +
      cell("申论模板", sl.available ? '<strong class="yk-num">' + slCatalog.types.length + "</strong><small>类</small>" : '<strong class="g-glance-word">未加载</strong>', "#/gong/templates") +
      cell("申论已练", sl.available ? '<strong class="yk-num">' + sl.done + '</strong><small>/ ' + sl.total + " 题</small>" : '<strong class="g-glance-word">—</strong>', slLink) +
    "</div>";
  }

  function collectRecentItems() {
    const items = [];
    store.history.forEach(function (r) {
      items.push({ type: "record", time: toTimestamp(r.submittedAt) || 0, record: r });
    });
    if (slCatalog) {
      slCatalog.papers.forEach(function (paper) {
        const st = paperShenlunStats(paper);
        if (!st.hasProgress) return;
        const isLast = slState.lastPaperId === paper.id;
        items.push({ type: "shenlun", time: isLast && slState.updatedAt ? slState.updatedAt : 0, paper: paper, stats: st, isLast: isLast });
      });
    }
    items.sort(function (a, b) {
      if (b.time !== a.time) return b.time - a.time;
      return (a.type === "record" ? 0 : 1) - (b.type === "record" ? 0 : 1);
    });
    return items;
  }

  function recordRowHtml(item) {
    if (item.type === "shenlun") {
      const p = item.paper;
      const st = item.stats;
      const time = item.isLast && slState.updatedAt ? formatShortDateTime(slState.updatedAt) : "有练习记录";
      return '<a class="g-recent-row" href="#/gong/shenlun/' + encodeURIComponent(p.id) + '">' +
        '<span class="g-recent-main">' +
          '<span class="g-recent-top"><span class="g-pill g-pill--soft">申论练习</span><span class="g-recent-date">' + esc(time) + "</span></span>" +
          '<strong class="g-recent-title">' + esc(p.shortTitle) + "</strong>" +
          '<span class="g-recent-meta">已练 ' + st.done + " / " + st.total + " 题" + (st.draftCount ? " · 草稿 " + st.draftCount + " 题" : "") + (st.allDone ? " · 已完成" : "") + "</span>" +
        "</span>" +
        '<span class="g-recent-score g-recent-score--text"><strong class="yk-num">' + st.done + "<small>/" + st.total + "</small></strong></span>" +
        '<span class="g-chevron">' + icon("chevron") + "</span>" +
      "</a>";
    }
    const r = item.record;
    const missing = r.score == null;
    const unit = r.mode === "exam" ? "分" : "%";
    return '<a class="g-recent-row" href="#/gong/result/' + encodeURIComponent(r.id) + '">' +
      '<span class="g-recent-main">' +
        '<span class="g-recent-top"><span class="g-pill g-pill--soft">' + titleCaseMode(r.mode) + '</span><span class="g-recent-date">' + formatShortDateTime(r.submittedAt) + "</span></span>" +
        '<strong class="g-recent-title">' + esc(r.title) + "</strong>" +
        '<span class="g-recent-meta">答对 ' + r.correct + " / " + r.total + " 题 · 用时 " + formatDuration(r.durationSec) + "</span>" +
      "</span>" +
      '<span class="g-recent-score' + (missing ? " is-muted" : "") + '"><strong class="yk-num">' + (missing ? "待补" : r.score) + "</strong>" + (missing ? "" : "<small>" + unit + "</small>") + "</span>" +
      '<span class="g-chevron">' + icon("chevron") + "</span>" +
    "</a>";
  }

  function renderHomePage() {
    ensureWeek();
    const paper = paperForActiveExam();
    const activeExam = store.activeExam && paper;
    const resumeSl = slResumeCandidate();
    const hero = activeExam ? heroContinueExam(paper) : (resumeSl ? heroContinueShenlun(resumeSl) : heroStart());
    const recent = collectRecentItems().slice(0, 2);
    const counts = homeCounts();
    const sl = shenlunStats();
    const recentHtml = recent.length
      ? recent.map(recordRowHtml).join("")
      : '<div class="g-empty"><div class="g-empty-icon">' + icon("trend") + '</div><strong>还没有练习记录</strong><p>完成一套整卷、一组分类练习或申论练笔后，这里会显示最近记录。</p><a class="g-link" href="#/gong/bank/xingce/papers">去题库看看' + icon("chevron") + "</a></div>";
    const weekNote = (counts.inProgressAnswered > 0 ? "含当前未交卷进度" : "已完成练习") +
      (sl.available ? " · 申论已练 " + sl.done + " / " + sl.total + " 题" : "");
    return '<div class="g-page g-page--tab g-home" data-g-page="home">' +
      topBar() +
      '<section class="g-home-hello">' +
        '<p class="g-home-date">' + formatHomeDate() + "</p>" +
        "<h1>" + greetingText() + "</h1>" +
      "</section>" +
      hero +
      '<section class="g-section g-glance-section">' + renderGlance() + "</section>" +
      '<section class="g-section">' +
        '<div class="g-section-head"><h2>最近记录</h2><a class="g-link" href="#/gong/me">全部记录' + icon("chevron") + "</a></div>" +
        '<div class="g-card g-recent-list">' + recentHtml + "</div>" +
      "</section>" +
      '<section class="g-section">' +
        '<div class="g-section-head"><h2>本周与累计</h2></div>' +
        '<div class="g-card g-week">' +
          '<div class="g-week-cell"><span>本周做题</span><strong><b class="yk-num">' + counts.week + "</b><small>题</small></strong></div>" +
          '<div class="g-week-cell"><span>累计做题</span><strong><b class="yk-num">' + counts.total + "</b><small>题</small></strong></div>" +
        "</div>" +
        '<p class="g-note g-week-note">' + weekNote + "</p>" +
      "</section>" +
      '<footer class="g-foot"><p>' + esc(catalog.disclaimer || "题库仅供学习练习。") + "</p><span>豫考 · 完全离线</span></footer>" +
      renderTabbar("home") +
    "</div>";
  }

  /* ------------------------------------------------------------------ *
   * 题库：套卷 / 分类 / 申论
   * ------------------------------------------------------------------ */

  function paperCardHtml(paper) {
    const active = store.activeExam && store.activeExam.paperId === paper.id;
    const best = bestRecordForPaper(paper.id);
    let state = "";
    if (active) {
      const answered = activeExamAnsweredCount(store.activeExam, paper);
      const pct = paper.questions.length ? Math.round((answered / paper.questions.length) * 100) : 0;
      state = '<span class="g-paper-state"><span class="g-pill g-pill--solid">继续上次</span><span class="g-paper-state-sub">已答 ' + answered + " / " + paper.questions.length + " 题</span></span>" +
        '<span class="g-progress g-progress--slim"><span style="width:' + pct + '%"></span></span>';
    } else if (best) {
      state = '<span class="g-paper-state"><span class="g-paper-best">最佳 <strong class="yk-num">' + best.score + '</strong> 分</span><span class="g-paper-state-sub">' + formatShortDateTime(best.submittedAt) + " 交卷</span></span>";
    } else {
      state = '<span class="g-paper-state"><span class="g-paper-state-sub">尚未开始 · 进度自动保存</span></span>';
    }
    return '<a class="g-paper-card' + (active ? " is-active" : "") + '" href="#/gong/paper/' + encodeURIComponent(paper.id) + '">' +
      '<span class="g-paper-year"><strong class="yk-num">' + esc(paper.year) + "</strong><small>年度</small></span>" +
      '<span class="g-paper-main">' +
        '<span class="g-paper-top"><strong class="g-paper-title">' + esc(paper.title) + "</strong>" + (paper.subtitle ? '<span class="g-paper-sub">' + esc(paper.subtitle) + "</span>" : "") + "</span>" +
        '<span class="g-paper-meta"><span>' + paper.questions.length + " 题</span><i></i><span>" + paper.minutes + " 分钟</span><i></i><span>" + paper.sections.length + " 个模块</span></span>" +
        state +
      "</span>" +
      '<span class="g-chevron">' + icon("chevron") + "</span>" +
    "</a>";
  }

  function renderResumeStrip(moduleName) {
    const practice = store.activePractice;
    if (!practice) return "";
    const answered = practice.answers.filter(function (value) { return value !== null; }).length;
    return '<div class="g-card g-resume">' +
      '<span class="g-resume-icon">' + icon("play") + "</span>" +
      '<span class="g-resume-copy"><strong>上次分类练习 · ' + esc(moduleName || practice.sectionName) + "</strong><span>已答 " + answered + " / " + practice.items.length + " 题</span></span>" +
      '<a class="g-btn g-btn--soft g-btn--sm" href="#/gong/practice">继续</a>' +
    "</div>";
  }

  function moduleCardHtml(module) {
    const stat = moduleStatsFor(module.name);
    const attempted = stat ? stat.attempted : 0;
    const rate = stat ? percent(stat.correct, stat.attempted) : null;
    const active = store.activePractice && store.activePractice.sectionKey === module.key;
    return '<a class="g-module-card' + (active ? " is-active" : "") + '" href="#/gong/module/' + encodeURIComponent(module.key) + '">' +
      '<span class="g-module-glyph" aria-hidden="true">' + esc(module.name.slice(0, 1)) + "</span>" +
      '<span class="g-module-main">' +
        '<span class="g-module-top"><strong>' + esc(module.name) + "</strong>" + (active ? '<span class="g-pill g-pill--solid">进行中</span>' : "") + "<em>" + module.questions.length + " 题</em></span>" +
        '<span class="g-module-meta">已练 <b class="yk-num">' + attempted + '</b> 题 · 正确率 <b class="yk-num">' + (rate == null ? "—" : rate + "%") + "</b></span>" +
        '<span class="g-progress g-progress--slim"><span style="width:' + (rate == null ? 0 : rate) + '%"></span></span>' +
      "</span>" +
      '<span class="g-chevron">' + icon("chevron") + "</span>" +
    "</a>";
  }

  function slCardHtml(paper) {
    const stats = paperShenlunStats(paper);
    const isLast = slState.lastPaperId === paper.id;
    const isDone = stats.allDone;
    const isActive = stats.hasProgress && !isDone;
    const statusPill = isDone
      ? '<span class="g-pill g-pill--success">已完成</span>'
      : (isActive ? '<span class="g-pill g-pill--soft">继续</span>' : '<span class="g-pill g-pill--muted">未开始</span>');
    const flag = isLast && stats.hasProgress ? '<span class="g-pill g-pill--line">上次练到</span>' : "";
    return '<a class="g-sl-card' + (isActive ? " is-active" : "") + (isDone ? " is-done" : "") + (isLast ? " is-last" : "") + '" href="#/gong/shenlun/' + encodeURIComponent(paper.id) + '" data-paper-id="' + esc(paper.id) + '">' +
      '<span class="g-sl-year"><strong class="yk-num">' + esc(paper.year) + "</strong><small>" + esc(slLevelLabel(paper)) + "</small></span>" +
      '<span class="g-sl-main">' +
        '<span class="g-sl-top">' + flag + statusPill + "</span>" +
        '<strong class="g-sl-title">' + esc(paper.title) + "</strong>" +
        '<span class="g-sl-meta">' + paper.questions.length + " 题 · " + paper.materials.length + " 则材料 · " + paper.minutes + " 分钟参考</span>" +
        '<span class="g-sl-progress"><span class="g-progress g-progress--slim"><span style="width:' + stats.percent + '%"></span></span><em>已练 ' + stats.done + " / " + stats.total + " 题</em></span>" +
      "</span>" +
      '<span class="g-chevron">' + icon("chevron") + "</span>" +
    "</a>";
  }

  function renderBankPage(route) {
    const isSl = route.segment === "shenlun";
    const mode = route.mode || "papers";
    const xingceHref = "#/gong/bank/xingce/" + (route.segment === "xingce" && mode === "category" ? "category" : "papers");
    let body = "";
    if (isSl) {
      if (slCatalog) {
        const stats = shenlunStats();
        body = '<div class="g-sl-overview-inline"><span>已练 <strong class="yk-num">' + stats.done + '</strong> / ' + stats.total + " 题</span><i></i><span>完成 <strong class=\"yk-num\">" + stats.completed + '</strong> / ' + stats.papersCount + ' 套</span><i></i><span>草稿 <strong class="yk-num">' + stats.draftCount + "</strong> 题</span></div>" +
          '<div class="g-sl-list">' + slCatalog.papers.map(slCardHtml).join("") + "</div>" +
          '<p class="g-note g-list-note">' + esc(slCatalog.disclaimer) + "</p>";
      } else {
        body = renderSlUnavailableCard("bank", route);
      }
    } else {
      const subseg = '<div class="g-subseg" role="group" aria-label="行测练习模式">' +
        '<a class="g-subseg-btn' + (mode === "papers" ? " is-active" : "") + '" href="#/gong/bank/xingce/papers"' + (mode === "papers" ? ' aria-current="page"' : "") + ">套卷</a>" +
        '<a class="g-subseg-btn' + (mode === "category" ? " is-active" : "") + '" href="#/gong/bank/xingce/category"' + (mode === "category" ? ' aria-current="page"' : "") + ">分类</a>" +
      "</div>";
      if (mode === "category") {
        const activeModule = activePracticeModule();
        body = subseg +
          (activeModule ? renderResumeStrip(activeModule.name) : "") +
          '<p class="g-list-lead">按模块随机抽题 · 每次可选 10 / 20 / 全部 · 作答后即时显示正误与解析</p>' +
          '<div class="g-module-list">' + catalog.modules.map(moduleCardHtml).join("") + "</div>" +
          '<p class="g-note g-list-note">共 ' + catalog.totalQuestions + " 题 · " + catalog.modules.length + " 个模块；完成分类练习后计入历史记录与模块正确率。</p>";
      } else {
        body = subseg +
          '<div class="g-paper-list">' + catalog.papers.map(paperCardHtml).join("") + "</div>" +
          '<p class="g-note g-list-note">' + esc(catalog.disclaimer || "题库仅供学习练习。") + "</p>";
      }
    }
    return '<div class="g-page g-page--tab g-bank" data-g-page="bank">' +
      topBar() +
      pageHead("题库", "行测整卷、分类练习与申论真题") +
      '<nav class="g-tabs" aria-label="科目">' +
        '<a class="g-tab' + (!isSl ? " is-active" : "") + '" href="' + xingceHref + '"' + (!isSl ? ' aria-current="page"' : "") + ">行测</a>" +
        '<a class="g-tab' + (isSl ? " is-active" : "") + '" href="#/gong/bank/shenlun"' + (isSl ? ' aria-current="page"' : "") + ">申论</a>" +
      "</nav>" +
      body +
      renderTabbar("bank") +
    "</div>";
  }

  /* ------------------------------------------------------------------ *
   * 套卷详情
   * ------------------------------------------------------------------ */

  function renderPaperDetailPage(paperId) {
    const paper = catalog.paperById.get(paperId);
    if (!paper) return renderHomePage();
    const active = store.activeExam;
    const activeSame = active && active.paperId === paper.id;
    const otherPaper = active && !activeSame ? catalog.paperById.get(active.paperId) : null;
    const best = bestRecordForPaper(paper.id);
    const pending = paperPendingAnswerCount(paper);
    const answered = activeSame ? activeExamAnsweredCount(active, paper) : 0;
    const remaining = activeSame ? Math.max(0, active.endAt - Date.now()) : 0;

    const sections = paper.sections.map(function (section) {
      return '<div class="g-struct-row"><span>' + esc(section.name) + '</span><em><b class="yk-num">' + section.questions.length + "</b> 题</em></div>";
    }).join("");

    const activeBlock = activeSame
      ? '<section class="g-card g-active-exam">' +
          '<div class="g-active-exam-top"><span class="g-pill g-pill--solid"><i class="g-dot" aria-hidden="true"></i>进行中</span><span class="g-active-exam-left">剩余 <b class="yk-num">' + formatCountdown(remaining) + "</b></span></div>" +
          "<h3>你有一场未完成的考试</h3>" +
          "<p>已答 " + answered + " / " + paper.questions.length + " 题，退出后计时仍会继续。</p>" +
          '<span class="g-progress g-progress--slim"><span style="width:' + (paper.questions.length ? Math.round(answered / paper.questions.length * 100) : 0) + '%"></span></span>' +
          '<button type="button" class="g-text-btn g-text-btn--danger g-active-exam-restart" data-action="restart-exam" data-paper-id="' + esc(paper.id) + '">' + icon("refresh") + "放弃进度，重新开始</button>" +
        "</section>"
      : "";

    const otherWarning = otherPaper
      ? '<div class="g-notice">' + icon("alert") + "<p>你还有未交卷的《" + esc(otherPaper.title) + "》，开始本卷会替换该进度。</p></div>"
      : "";

    const bestBlock = best
      ? '<a class="g-card g-best-inline" href="#/gong/result/' + encodeURIComponent(best.id) + '">' +
          '<div><span class="g-best-label">本卷最佳成绩</span><strong class="g-best-value"><b class="yk-num">' + best.score + "</b><small>分</small></strong><p>" + formatShortDateTime(best.submittedAt) + " 交卷 · 答对 " + best.correct + " / " + best.total + " 题</p></div>" +
          '<span class="g-link">查看答卷' + icon("chevron") + "</span>" +
        "</a>"
      : "";

    return '<div class="g-focus-page g-detail-page" data-g-page="paper">' +
      '<header class="g-subhead">' +
        '<a class="g-icon-btn" href="#/gong/bank/xingce/papers" aria-label="返回套卷列表">' + icon("arrowLeft") + "</a>" +
        '<span class="g-subhead-title">套卷详情</span>' +
        '<span class="g-subhead-balance"></span>' +
      "</header>" +
      '<main class="g-submain">' +
        '<section class="g-card g-detail-hero">' +
          '<div class="g-detail-kicker"><span class="g-pill g-pill--soft">河南省考 · 行测</span><span class="g-pill g-pill--line">' + esc(paper.year) + "</span></div>" +
          "<h1>" + esc(paper.title) + "</h1>" +
          '<p class="g-detail-sub">' + esc(paper.subtitle || "行测真题套卷") + "</p>" +
          '<div class="g-meta-grid">' +
            '<div><span>题量</span><strong><b class="yk-num">' + paper.questions.length + "</b><small>题</small></strong></div>" +
            '<div><span>限时</span><strong><b class="yk-num">' + paper.minutes + "</b><small>分钟</small></strong></div>" +
            '<div><span>模块</span><strong><b class="yk-num">' + paper.sections.length + "</b><small>个</small></strong></div>" +
          "</div>" +
          (pending ? '<div class="g-data-note">' + icon("alert") + "<span>本卷有 " + pending + " 道题答案待补，不计入练习得分</span></div>" : "") +
        "</section>" +
        otherWarning +
        activeBlock +
        '<section class="g-card g-info-card">' +
          '<div class="g-card-head"><h2>考试说明</h2><span class="g-card-head-note">开始前请确认</span></div>' +
          '<ol class="g-rule-list">' +
            "<li><strong>限时 " + paper.minutes + " 分钟</strong><span>开始后立即计时，倒计时归零自动交卷；退出后计时不会暂停。</span></li>" +
            "<li><strong>每题自动保存</strong><span>即使关闭应用，重新打开也可继续未交卷的套卷。</span></li>" +
            "<li><strong>练习得分</strong><span>交卷后按可判题每题等分生成百分制分数，未答题目计错。</span></li>" +
          "</ol>" +
        "</section>" +
        '<section class="g-card g-info-card">' +
          '<div class="g-card-head"><h2>试卷结构</h2><span class="g-card-head-note">' + paper.questions.length + " 题</span></div>" +
          '<div class="g-struct-list">' + sections + "</div>" +
        "</section>" +
        bestBlock +
        '<p class="g-note g-detail-disc">' + esc(catalog.disclaimer || "题库仅供学习练习。") + "</p>" +
      "</main>" +
      '<footer class="g-fixed-foot"><div class="g-fixed-foot-inner">' +
        (activeSame
          ? '<button type="button" class="g-btn g-btn--primary g-btn--block" data-action="continue-exam">继续答题' + icon("arrowRight") + "</button>"
          : '<button type="button" class="g-btn g-btn--primary g-btn--block" data-action="start-exam" data-paper-id="' + esc(paper.id) + '">开始整卷' + icon("arrowRight") + "</button>") +
        '<p class="g-foot-hint">' + (activeSame ? "答题进度已自动保存" : "开始后计时 " + paper.minutes + " 分钟，时间到自动交卷") + "</p>" +
      "</div></footer>" +
    "</div>";
  }

  /* ------------------------------------------------------------------ *
   * 分类：模块详情
   * ------------------------------------------------------------------ */

  function getRequestedPracticeSize(module) {
    const stored = ui.practiceSizes[module.key];
    if (stored === 10 || stored === 20 || stored === 0) return stored;
    return 10;
  }

  function actualPracticeCount(module, requested) {
    if (!module.questions.length) return 0;
    if (!requested) return module.questions.length;
    return Math.min(requested, module.questions.length);
  }

  function practiceSizeNote(module, requested) {
    const actual = actualPracticeCount(module, requested);
    if (!requested) return "本次将练习全部 " + actual + " 道题。";
    if (module.questions.length < requested) {
      return "本模块共 " + module.questions.length + " 题，不足 " + requested + " 题，将按全部 " + actual + " 题练习。";
    }
    return "本次将从 " + module.questions.length + " 道题中随机抽取 " + actual + " 道。";
  }

  function renderModuleDetailPage(moduleKey) {
    const module = catalog.moduleByKey.get(moduleKey);
    if (!module) return renderHomePage();
    const stat = moduleStatsFor(module.name);
    const rate = stat ? percent(stat.correct, stat.attempted) : null;
    const requested = getRequestedPracticeSize(module);
    const actual = actualPracticeCount(module, requested);
    const activeSame = store.activePractice && store.activePractice.sectionKey === module.key;
    const activeOther = store.activePractice && !activeSame;
    const coverage = module.paperCounts.map(function (entry) {
      const paper = catalog.paperById.get(entry.paperId);
      const label = paper ? (paper.year + " 年 · " + entry.count + " 题") : (entry.paperId + " · " + entry.count + " 题");
      return '<span class="g-pill g-pill--line">' + esc(label) + "</span>";
    }).join("");
    const sizes = [
      { value: 10, label: "10 题", hint: module.questions.length < 10 ? "实际 " + module.questions.length + " 题" : "随机抽取" },
      { value: 20, label: "20 题", hint: module.questions.length < 20 ? "实际 " + module.questions.length + " 题" : "随机抽取" },
      { value: 0, label: "全部", hint: module.questions.length + " 题" }
    ].map(function (size) {
      const selected = requested === size.value;
      return '<button type="button" class="g-size-opt' + (selected ? " is-selected" : "") + '" data-action="select-practice-size" data-size="' + size.value + '" aria-pressed="' + selected + '">' +
        "<strong>" + size.label + "</strong><span>" + size.hint + "</span>" +
      "</button>";
    }).join("");

    return '<div class="g-focus-page g-detail-page" data-g-page="module">' +
      '<header class="g-subhead">' +
        '<a class="g-icon-btn" href="#/gong/bank/xingce/category" aria-label="返回分类练习">' + icon("arrowLeft") + "</a>" +
        '<span class="g-subhead-title">模块练习</span>' +
        '<span class="g-subhead-balance"></span>' +
      "</header>" +
      '<main class="g-submain">' +
        '<section class="g-card g-detail-hero g-module-hero">' +
          '<span class="g-module-glyph g-module-glyph--lg" aria-hidden="true">' + esc(module.name.slice(0, 1)) + "</span>" +
          "<div>" +
            '<span class="g-pill g-pill--soft">专项练习</span>' +
            "<h1>" + esc(module.name) + "</h1>" +
            "<p>共 " + module.questions.length + " 题 · " + (rate == null ? "尚无练习记录" : "已练 " + stat.attempted + " 题，正确率 " + rate + "%") + "</p>" +
          "</div>" +
        "</section>" +
        (activeSame ? renderResumeStrip(module.name) : "") +
        (activeOther ? '<div class="g-notice">' + icon("alert") + "<p>开始本组练习会替换你尚未完成的《" + esc(store.activePractice.sectionName) + "》练习。</p></div>" : "") +
        '<section class="g-card g-size-card">' +
          '<div class="g-card-head"><div><h2>选择练习量</h2><p>随机顺序 · 逐题解析</p></div><span class="g-pill g-pill--line">共 ' + module.questions.length + " 题</span></div>" +
          '<div class="g-size-opts">' + sizes + "</div>" +
          '<p class="g-size-note js-size-note">' + practiceSizeNote(module, requested) + "</p>" +
        "</section>" +
        '<section class="g-card g-info-card">' +
          '<div class="g-card-head"><h2>题目来源</h2><span class="g-card-head-note">按模块汇总</span></div>' +
          '<div class="g-coverage">' + coverage + "</div>" +
          '<ul class="g-points">' +
            "<li>" + icon("check") + "<span>每题选择后立即判定正误并展开解析</span></li>" +
            "<li>" + icon("check") + "<span>练习进度自动保存，可稍后继续</span></li>" +
            "<li>" + icon("check") + "<span>完成一组后计入模块正确率与历史记录</span></li>" +
          "</ul>" +
        "</section>" +
      "</main>" +
      '<footer class="g-fixed-foot"><div class="g-fixed-foot-inner">' +
        '<button type="button" class="g-btn g-btn--primary g-btn--block" data-action="begin-practice" data-module-key="' + esc(module.key) + '">' +
          (activeSame ? "开始新练习" : "开始练习") + ' · <span class="js-begin-count">' + actual + "</span> 题" + icon("arrowRight") +
        "</button>" +
        '<p class="g-foot-hint">作答后即时显示正误与解析</p>' +
      "</div></footer>" +
    "</div>";
  }

  /* ------------------------------------------------------------------ *
   * 题目与材料组件
   * ------------------------------------------------------------------ */

  function renderMaterial(question) {
    if (!question || !question.material) return "";
    const hasImages = /<img[\s>]/i.test(question.material);
    return '<details class="g-material" open>' +
      '<summary class="g-material-sum">' +
        '<span class="g-material-title">' + icon("book") + "<strong>阅读材料</strong>" + (question.materialId ? "<em>" + esc(materialLabel(question.materialId)) + "</em>" : "") + "</span>" +
        '<span class="g-material-fold">展开 / 收起' + icon("chevronDown") + "</span>" +
      "</summary>" +
      '<div class="g-material-body g-rich">' + bankHtml(question.material) +
        (hasImages ? '<p class="g-material-img-hint">图片可轻点放大，在大图内切换原图大小。</p>' : "") +
      "</div>" +
    "</details>";
  }

  function renderExamOptions(question, selected, actionName) {
    const act = actionName || "choose-exam";
    if (!question.options.length) {
      return '<div class="g-option-empty">本题选项暂缺，题干与材料仍可阅读。</div>';
    }
    return '<div class="g-options" role="group" aria-label="选择答案">' +
      question.options.map(function (option, index) {
        const isSelected = selected === index;
        return '<button type="button" class="g-option' + (isSelected ? " is-selected" : "") + '" data-action="' + act + '" data-index="' + index + '" aria-pressed="' + isSelected + '">' +
          '<span class="g-option-letter">' + letterFor(index) + "</span>" +
          '<span class="g-option-text g-rich">' + (option ? bankHtml(option) : '<span class="g-option-missing">选项内容待补</span>') + "</span>" +
          '<span class="g-option-mark">' + (isSelected ? icon("check") : "") + "</span>" +
        "</button>";
      }).join("") +
    "</div>";
  }

  function renderRevealedOptions(question, chosen) {
    if (!question.options.length) {
      return '<div class="g-option-empty">本题选项暂缺。</div>';
    }
    return '<div class="g-options g-options--review" role="group" aria-label="答案选项">' +
      question.options.map(function (option, index) {
        const isAnswer = question.answer !== null && question.answer === index;
        const isChosen = chosen === index;
        let classes = "g-option g-option--static";
        let tag = "";
        if (isAnswer) {
          classes += " is-correct";
          tag = '<span class="g-option-tag is-correct">正确答案</span>';
        } else if (isChosen && question.answer !== null) {
          classes += " is-wrong";
          tag = '<span class="g-option-tag is-wrong">你的选择</span>';
        } else if (isChosen) {
          classes += " is-selected";
          tag = '<span class="g-option-tag is-neutral">你的选择</span>';
        }
        return '<div class="' + classes + '">' +
          '<span class="g-option-letter">' + letterFor(index) + "</span>" +
          '<span class="g-option-text g-rich">' + (option ? bankHtml(option) : '<span class="g-option-missing">选项内容待补</span>') + "</span>" +
          '<span class="g-option-mark">' + (isAnswer ? icon("check") : (isChosen && !isAnswer ? icon("close") : "")) + tag + "</span>" +
        "</div>";
      }).join("") +
    "</div>";
  }

  function renderAnswerCompare(question, chosen) {
    const hasAnswer = question.answer !== null;
    const isCorrect = hasAnswer && chosen !== null && chosen === question.answer;
    const chosenText = chosen === null ? "未答" : letterFor(chosen);
    const answerText = hasAnswer ? letterFor(question.answer) : "待补";
    return '<div class="g-answer-compare">' +
      '<span>你的答案 <strong class="' + (chosen !== null ? (isCorrect ? "is-correct" : (hasAnswer ? "is-wrong" : "is-neutral")) : "is-muted") + '">' + chosenText + "</strong></span>" +
      '<span>正确答案 <strong class="' + (hasAnswer ? "is-correct" : "is-pending") + '">' + answerText + "</strong></span>" +
    "</div>";
  }

  function renderFeedback(question, chosen) {
    if (chosen === null) return "";
    const hasAnswer = question.answer !== null;
    const isCorrect = hasAnswer && chosen === question.answer;
    const title = !hasAnswer ? "答案待补" : (isCorrect ? "回答正确" : "回答错误");
    const sub = !hasAnswer
      ? "本题暂无可靠答案，已保留你的选择，不计入正确率。"
      : (isCorrect ? "正确答案是 " + letterFor(question.answer) + "。" : "正确答案是 " + letterFor(question.answer) + "，再看一遍解析吧。");
    const tone = !hasAnswer ? "pending" : (isCorrect ? "correct" : "wrong");
    const fbIcon = !hasAnswer ? icon("alert") : (isCorrect ? icon("circleCheck") : icon("circleX"));
    return '<section class="g-card g-feedback g-feedback--' + tone + ' js-feedback" role="status" aria-live="polite">' +
      '<span class="g-feedback-icon">' + fbIcon + "</span>" +
      '<div class="g-feedback-copy"><strong>' + title + "</strong><p>" + sub + "</p></div>" +
    "</section>" +
    '<section class="g-card g-analysis-card">' +
      '<div class="g-analysis-head"><span class="g-analysis-ico">' + icon("edit") + "</span><h2>解析</h2></div>" +
      '<div class="g-analysis-body g-rich">' + (question.explanation ? bankHtml(question.explanation) : '<p class="g-analysis-empty">暂无解析。可以结合材料与选项自行复盘。</p>') + "</div>" +
      (hasAnswer ? renderAnswerCompare(question, chosen) : "") +
    "</section>";
  }

  /* ------------------------------------------------------------------ *
   * 整卷考试
   * ------------------------------------------------------------------ */

  function renderExamPage() {
    const paper = paperForActiveExam();
    const exam = store.activeExam;
    const current = clamp(exam.current, 0, paper.questions.length - 1);
    const question = paper.questions[current];
    const selected = normalizeChoice(exam.answers && exam.answers[question.id], question.options.length);
    const answered = activeExamAnsweredCount(exam, paper);
    const unanswered = paper.questions.length - answered;
    const isLast = current >= paper.questions.length - 1;
    const progressPercent = paper.questions.length ? ((current + 1) / paper.questions.length) * 100 : 0;
    const remaining = Math.max(0, exam.endAt - Date.now());

    return '<div class="g-focus-page g-exam-page" data-g-page="exam">' +
      '<header class="g-exam-head">' +
        '<div class="g-exam-head-row">' +
          '<button type="button" class="g-icon-btn g-icon-btn--plain g-exam-back" data-action="exit-exam" aria-label="保存并退出考试">' + icon("arrowLeft") + "</button>" +
          '<div class="g-exam-head-copy"><span>行测整卷模考</span><strong>' + esc(paper.year) + " 河南省考行测</strong></div>" +
          '<div class="g-exam-timer' + (remaining <= 5 * 60 * 1000 ? " is-danger" : (remaining <= 10 * 60 * 1000 ? " is-warning" : "")) + '" data-exam-timer aria-label="考试剩余时间">' +
            icon("clock") + '<span class="yk-num js-timer-value">' + formatCountdown(remaining) + "</span>" +
          "</div>" +
        "</div>" +
        '<div class="g-exam-subbar">' +
          '<span class="g-pill g-pill--soft">' + esc(question.sectionName) + "</span>" +
          '<span class="g-exam-position">第 <b class="yk-num">' + (current + 1) + "</b> / " + paper.questions.length + " 题</span>" +
          '<span class="g-exam-answered">已答 <strong class="yk-num js-answered-count">' + answered + "</strong> / " + paper.questions.length + "</span>" +
        "</div>" +
        '<div class="g-progress g-progress--slim g-exam-progress" aria-hidden="true"><span class="js-exam-progress" style="width:' + progressPercent + '%"></span></div>' +
      "</header>" +
      '<main class="g-exam-main">' +
        '<article class="g-card g-question-card g-question-card--exam">' +
          renderMaterial(question) +
          '<div class="g-q-topline">' +
            '<span class="g-q-number">第 ' + esc(question.number) + " 题</span>" +
            '<span class="g-pill g-pill--line">单项选择</span>' +
          "</div>" +
          '<div class="g-q-stem g-rich">' + (question.stem ? bankHtml(question.stem) : "<p>题干内容待补。</p>") + "</div>" +
          renderExamOptions(question, selected, "choose-exam") +
          '<p class="g-skip-hint" data-skip-hint>' + (selected === null ? "不会做？可以直接进入下一题，作答会自动保存。" : "已选择 " + letterFor(selected) + "，可继续修改。") + "</p>" +
        "</article>" +
      "</main>" +
      '<footer class="g-exam-foot"><div class="g-exam-foot-inner">' +
        '<button type="button" class="g-btn g-btn--ghost g-exam-prev" data-action="prev-question"' + (current === 0 ? " disabled" : "") + ">" + icon("arrowLeft") + "<span>上一题</span></button>" +
        '<button type="button" class="g-exam-sheet-btn" data-action="open-sheet"><span class="g-exam-sheet-main">' + icon("grid") + "<b>答题卡</b></span><em class=\"js-sheet-unanswered\">" + unanswered + " 未答</em></button>" +
        '<button type="button" class="g-btn g-btn--primary g-exam-next" data-action="next-question">' +
          (isLast ? icon("flag") + "<span>交卷</span>" : "<span>下一题</span>" + icon("arrowRight")) +
        "</button>" +
      "</div></footer>" +
      '<div class="g-sheet-layer" id="answer-sheet" hidden>' +
        '<div class="g-sheet-backdrop" data-action="close-sheet"></div>' +
        '<section class="g-sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">' +
          '<div class="g-sheet-handle" aria-hidden="true"></div>' +
          '<header class="g-sheet-head">' +
            '<div><span class="g-sheet-kicker">答题情况</span><h2 id="sheet-title">答题卡</h2></div>' +
            '<div class="g-sheet-head-right"><span class="g-sheet-count yk-num" data-sheet-answered>' + answered + " / " + paper.questions.length + '</span><button type="button" class="g-icon-btn g-icon-btn--plain g-sheet-close" data-action="close-sheet" aria-label="关闭答题卡">' + icon("close") + "</button></div>" +
          "</header>" +
          '<div class="g-sheet-legend"><span><i class="is-answered"></i>已答</span><span><i class="is-unanswered"></i>未答</span><span><i class="is-current"></i>当前</span></div>' +
          '<div class="g-sheet-groups" id="sheet-groups"></div>' +
          '<footer class="g-sheet-foot">' +
            "<p data-sheet-hint>" + (unanswered ? "还有 " + unanswered + " 题未作答，交卷后不可修改。" : "全部题目已作答，交卷后不可修改。") + "</p>" +
            '<button type="button" class="g-btn g-btn--primary g-btn--block" data-action="request-submit">' + icon("flag") + "交卷并查看成绩</button>" +
          "</footer>" +
        "</section>" +
      "</div>" +
    "</div>";
  }

  /* ------------------------------------------------------------------ *
   * 分类练习作答页
   * ------------------------------------------------------------------ */

  function renderPracticePage() {
    const practice = store.activePractice;
    const module = activePracticeModule();
    const item = activePracticeItem(practice.index);
    const question = item.question;
    const paper = item.paper;
    const chosen = normalizeChoice(practice.answers[practice.index], question.options.length);
    const isLast = practice.index >= practice.items.length - 1;
    const answered = practice.answers.filter(function (value) { return value !== null; }).length;
    const progress = practice.items.length ? ((practice.index + (chosen !== null ? 1 : 0)) / practice.items.length) * 100 : 0;

    return '<div class="g-focus-page g-practice-page" data-g-page="practice">' +
      '<header class="g-practice-head">' +
        '<button type="button" class="g-icon-btn g-icon-btn--plain" data-action="exit-practice" aria-label="退出分类练习">' + icon("close") + "</button>" +
        '<div class="g-practice-copy"><span>分类练习</span><strong>' + esc(module ? module.name : practice.sectionName) + "</strong></div>" +
        '<span class="g-practice-counter yk-num">' + (practice.index + 1) + "<small>/" + practice.items.length + "</small></span>" +
      "</header>" +
      '<div class="g-progress g-progress--slim g-practice-progress" aria-hidden="true"><span style="width:' + clamp(progress, 0, 100) + '%"></span></div>' +
      '<main class="g-practice-main">' +
        '<div class="g-practice-source">' +
          '<span class="g-pill g-pill--line">' + esc(paper.year) + " 年真题</span>" +
          '<span class="g-practice-src-no">第 ' + esc(question.number) + " 题</span>" +
          "<em>" + (chosen === null ? "选择后立即看解析" : "已作答") + "</em>" +
        "</div>" +
        '<article class="g-card g-question-card">' +
          renderMaterial(question) +
          '<div class="g-q-stem g-rich">' + (question.stem ? bankHtml(question.stem) : "<p>题干内容待补。</p>") + "</div>" +
          (chosen === null ? renderExamOptions(question, null, "choose-practice") : renderRevealedOptions(question, chosen)) +
          (chosen === null ? '<p class="g-skip-hint">请选择一个答案。选定后会立即显示正误与解析。</p>' : "") +
        "</article>" +
        (chosen !== null ? renderFeedback(question, chosen) : "") +
      "</main>" +
      '<footer class="g-practice-foot"><div class="g-practice-foot-inner">' +
        '<span class="g-practice-answered">已答 <strong class="yk-num">' + answered + "</strong> / " + practice.items.length + " 题</span>" +
        '<button type="button" class="g-btn g-btn--primary g-practice-next" data-action="next-practice"' + (chosen === null ? " disabled" : "") + ">" +
          (chosen === null ? "选择后继续" : (isLast ? "完成练习" : "下一题")) + icon("arrowRight") +
        "</button>" +
      "</div></footer>" +
    "</div>";
  }

  /* ------------------------------------------------------------------ *
   * 成绩报告与逐题回顾
   * ------------------------------------------------------------------ */

  function resolveRecordEntries(record) {
    return record.items.map(function (item, index) {
      const paper = catalog.paperById.get(item[0]);
      const question = paper ? paper.questionMap.get(item[1]) : null;
      let chosen = null;
      if (question) {
        chosen = normalizeChoice(item[2], question.options.length);
      } else if (typeof item[2] === "number") {
        chosen = item[2];
      }
      let status = "unavailable";
      if (question) {
        if (chosen === null) status = "unanswered";
        else if (question.answer === null) status = "pending";
        else status = question.answer === chosen ? "correct" : "wrong";
      }
      return {
        index: index,
        paperId: item[0],
        qid: item[1],
        paper: paper,
        question: question,
        chosen: chosen,
        status: status
      };
    });
  }

  function reviewStatusMeta(status) {
    if (status === "correct") return { text: "答对", icon: "circleCheck", cls: "correct" };
    if (status === "wrong") return { text: "答错", icon: "circleX", cls: "wrong" };
    if (status === "unanswered") return { text: "未答", icon: "skip", cls: "unanswered" };
    if (status === "pending") return { text: "答案待补", icon: "alert", cls: "pending" };
    return { text: "题目不可用", icon: "alert", cls: "unavailable" };
  }

  function filterEntries(entries, filter) {
    if (filter === "wrong") return entries.filter(function (entry) { return entry.status === "wrong"; });
    if (filter === "unanswered") return entries.filter(function (entry) { return entry.status === "unanswered"; });
    if (filter === "pending") return entries.filter(function (entry) { return entry.status === "pending" || entry.status === "unavailable"; });
    return entries;
  }

  function renderReviewItem(entry) {
    const meta = reviewStatusMeta(entry.status);
    const q = entry.question;
    if (!q) {
      return '<details class="g-review-item g-review-item--unavailable">' +
        '<summary class="g-review-summary">' +
          '<span class="g-review-index yk-num">' + String(entry.index + 1).padStart(2, "0") + "</span>" +
          '<span class="g-review-copy"><span class="g-review-meta">来源已失效</span><span class="g-review-snippet">本题在当前题库中无法找到，可能经过题库更新。</span></span>' +
          '<span class="g-review-status is-' + meta.cls + '">' + icon(meta.icon) + "<span>" + meta.text + "</span></span>" +
          '<span class="g-review-expand">' + icon("chevronDown") + "</span>" +
        "</summary>" +
        '<div class="g-review-body"><p class="g-review-unavailable">无法还原这道题的题干与解析。</p></div>' +
      "</details>";
    }

    const sourceMeta = esc(normalizeSectionName(q.sectionName)) + " · " + esc(q.paperYear) + " 年第 " + esc(q.number) + " 题";
    let answerNote = "";
    if (entry.status === "unanswered") {
      answerNote = '<p class="g-review-note">本题交卷时未作答。</p>';
    } else if (entry.status === "pending") {
      answerNote = '<p class="g-review-note g-review-note--pending">本题暂无可靠答案，不参与正误判定与正确率统计。</p>';
    }

    return '<details class="g-review-item g-review-item--' + meta.cls + '">' +
      '<summary class="g-review-summary">' +
        '<span class="g-review-index yk-num">' + String(entry.index + 1).padStart(2, "0") + "</span>" +
        '<span class="g-review-copy">' +
          '<span class="g-review-meta">' + sourceMeta + "</span>" +
          '<span class="g-review-snippet">' + esc(snippet(q.stem, 62) || "题干内容待补") + "</span>" +
        "</span>" +
        '<span class="g-review-status is-' + meta.cls + '">' + icon(meta.icon) + "<span>" + meta.text + "</span></span>" +
        '<span class="g-review-expand">' + icon("chevronDown") + "</span>" +
      "</summary>" +
      '<div class="g-review-body">' +
        renderAnswerCompare(q, entry.chosen) +
        renderMaterial(q) +
        '<div class="g-q-stem g-q-stem--review g-rich">' + (q.stem ? bankHtml(q.stem) : "<p>题干内容待补。</p>") + "</div>" +
        renderRevealedOptions(q, entry.chosen) +
        answerNote +
        '<section class="g-analysis-card g-analysis-card--review">' +
          '<div class="g-analysis-head"><span class="g-analysis-ico">' + icon("edit") + "</span><h3>解析</h3></div>" +
          '<div class="g-analysis-body g-rich">' + (q.explanation ? bankHtml(q.explanation) : '<p class="g-analysis-empty">暂无解析。</p>') + "</div>" +
        "</section>" +
      "</div>" +
    "</details>";
  }

  function renderReviewRegion(record) {
    const entries = resolveRecordEntries(record);
    const counts = {
      all: entries.length,
      wrong: entries.filter(function (entry) { return entry.status === "wrong"; }).length,
      unanswered: entries.filter(function (entry) { return entry.status === "unanswered"; }).length,
      pending: entries.filter(function (entry) { return entry.status === "pending" || entry.status === "unavailable"; }).length
    };
    if (["all", "wrong", "unanswered", "pending"].indexOf(ui.reviewFilter) < 0) ui.reviewFilter = "all";
    const visible = filterEntries(entries, ui.reviewFilter);
    const filters = [
      { value: "all", label: "全部", count: counts.all },
      { value: "wrong", label: "错题", count: counts.wrong },
      { value: "unanswered", label: "未答", count: counts.unanswered },
      { value: "pending", label: "待补", count: counts.pending }
    ].map(function (filter) {
      const active = ui.reviewFilter === filter.value;
      return '<button type="button" class="g-filter' + (active ? " is-active" : "") + '" data-action="filter-review" data-filter="' + filter.value + '" aria-pressed="' + active + '">' + filter.label + '<em class="yk-num">' + filter.count + "</em></button>";
    }).join("");

    const list = visible.length
      ? visible.map(renderReviewItem).join("")
      : '<div class="g-card"><div class="g-empty"><div class="g-empty-icon">' + icon("circleCheck") + "</div><strong>这个分类下没有题目</strong><p>切换上方筛选，继续查看本次答卷。</p></div></div>";

    return '<div class="g-filters" role="group" aria-label="筛选题目">' + filters + '</div><div class="g-review-list">' + list + "</div>";
  }

  function renderResultPage(recordId) {
    const record = recordById(recordId);
    if (!record) return renderHomePage();
    const scoreMissing = record.score == null;
    const isExam = record.mode === "exam";
    const scoreUnit = isExam ? "分" : "%";
    const scoreLabel = isExam ? "练习得分" : "练习正确率";
    const scoreCaption = isExam ? "每题等分 · 满分 100" : "按可判题统计";
    const accuracy = rateText(record.correct, record.graded);
    const unanswered = Math.max(0, record.total - record.answered);
    const pending = Math.max(0, record.total - record.scorable);
    const accuracyNote = record.graded > 0 ? "按已作答统计" : "暂无可判题";
    const moduleRows = (record.modules || []).map(function (module) {
      const rate = percent(module.correct, module.graded);
      return '<div class="g-module-result-row">' +
        '<div class="g-module-result-top"><span>' + esc(module.name) + "</span><strong class=\"yk-num\">" + (rate == null ? "—" : rate + "%") + "</strong></div>" +
        '<div class="g-progress g-progress--slim"><span style="width:' + (rate == null ? 0 : rate) + '%"></span></div>' +
        "<p>已答 " + module.answered + " / " + module.total + " 题 · 答对 " + module.correct + " 题</p>" +
      "</div>";
    }).join("");

    const subnotes = [];
    if (pending > 0) subnotes.push("含 " + pending + " 道答案待补题，不计入" + scoreLabel + "。");
    if (unanswered > 0 && record.scorable > 0) subnotes.push("未作答 " + unanswered + " 题，已按错误计入" + scoreLabel + "。");

    return '<div class="g-focus-page g-result-page" data-g-page="result">' +
      '<header class="g-subhead">' +
        '<a class="g-icon-btn" href="#/gong/me" aria-label="返回成绩记录">' + icon("arrowLeft") + "</a>" +
        '<span class="g-subhead-title">' + (isExam ? "考试报告" : "练习报告") + "</span>" +
        '<span class="g-subhead-balance"></span>' +
      "</header>" +
      '<main class="g-submain">' +
        (record.autoSubmitted ? '<div class="g-notice g-notice--info">' + icon("clock") + "<p>考试时间到，系统已自动交卷。</p></div>" : "") +
        '<section class="g-card g-result-hero">' +
          '<div class="g-result-top"><span class="g-pill g-pill--soft">' + titleCaseMode(record.mode) + '</span><span class="g-result-date">' + formatDateTime(record.submittedAt) + "</span></div>" +
          '<h1 class="g-result-title">' + esc(record.title) + "</h1>" +
          '<div class="g-result-score">' +
            (scoreMissing
              ? '<div class="g-score-big is-missing"><strong>待补</strong></div>'
              : '<div class="g-score-big"><strong class="yk-num">' + record.score + "</strong><small>" + scoreUnit + "</small></div>") +
            '<div class="g-score-side"><strong>' + scoreLabel + "</strong><span>" + scoreCaption + "</span></div>" +
          "</div>" +
          '<div class="g-result-stats">' +
            '<div><span>已答正确率</span><strong class="yk-num">' + accuracy + "</strong><em>" + accuracyNote + "</em></div>" +
            '<div><span>用时</span><strong class="g-result-dur">' + formatDuration(record.durationSec) + "</strong><em>" + (record.mode === "exam" ? "限时模考" : "分类练习") + "</em></div>" +
            '<div><span>答对</span><strong><b class="yk-num">' + record.correct + "</b><small>/" + record.total + "</small></strong><em>题目总数</em></div>" +
          "</div>" +
          (subnotes.length ? '<p class="g-result-footnote">' + subnotes.join(" ") + "</p>" : "") +
        "</section>" +
        '<section class="g-card g-module-result">' +
          '<div class="g-card-head"><div><h2>模块表现</h2><p>正确率按已作答题目统计</p></div><span class="g-pill g-pill--line">' + record.total + " 题</span></div>" +
          (moduleRows || '<p class="g-analysis-empty">暂无模块统计。</p>') +
        "</section>" +
        '<section class="g-review-section">' +
          '<div class="g-card-head"><div><h2>逐题回顾</h2><p>点开任意题目，查看你的答案、正确答案与解析</p></div></div>' +
          '<div id="review-region">' + renderReviewRegion(record) + "</div>" +
        "</section>" +
        '<div class="g-result-actions">' +
          '<a class="g-btn g-btn--primary g-btn--block" href="#/gong/me">返回成绩记录</a>' +
          '<a class="g-btn g-btn--ghost g-btn--block" href="#/' + (record.mode === "exam" ? "gong/bank/xingce/papers" : "gong/bank/xingce/category") + '">' + (record.mode === "exam" ? "再练一套" : "再练一组") + "</a>" +
        "</div>" +
      "</main>" +
    "</div>";
  }

  /* ------------------------------------------------------------------ *
   * 申论：页面渲染
   * ------------------------------------------------------------------ */

  function shenlunPageTitle(route) {
    if (!slCatalog) return "申论";
    if (!route.parts.length) return "申论练习";
    const paper = slCatalog.paperById.get(route.parts[0]);
    return paper ? paper.shortTitle : "申论练习";
  }

  function templatePageTitle(route) {
    if (!slCatalog) return "通用模板";
    const type = route.parts[0] ? slCatalog.typeByKey.get(route.parts[0]) : null;
    return type ? type.name + "模板" : "通用模板";
  }

  function renderSlUnavailableCard(context, route) {
    const title = slLoadFailed ? "申论题库暂时无法读取" : "申论题库暂未加载";
    const desc = slLoadFailed
      ? "申论题库文件内容存在异常，应用已跳过申论模块。行测题库、整卷模考、分类练习与成绩记录不受影响，仍可正常使用。"
      : "请确认 data/shenlun-bank.js 已随应用一起安装。行测题库、整卷模考、分类练习与成绩记录不受影响，仍可正常使用。";
    let actions = "";
    if (context === "bank" || context === "templates") {
      actions =
        '<a class="g-btn g-btn--primary g-btn--block" href="#/gong/bank/xingce/papers">去做行测套卷</a>' +
        '<a class="g-btn g-btn--ghost g-btn--block" href="#/gong/bank/xingce/category">去做行测分类练习</a>' +
        '<button type="button" class="g-btn g-btn--ghost g-btn--block" data-action="reload-app">重新加载</button>';
    } else if (route && route.name === "template") {
      actions =
        '<a class="g-btn g-btn--primary g-btn--block" href="#/gong/home">返回首页</a>' +
        '<a class="g-btn g-btn--ghost g-btn--block" href="#/gong/templates">返回模板列表</a>' +
        '<button type="button" class="g-btn g-btn--ghost g-btn--block" data-action="reload-app">重新加载</button>';
    } else {
      actions =
        '<a class="g-btn g-btn--primary g-btn--block" href="#/gong/home">返回首页</a>' +
        '<a class="g-btn g-btn--ghost g-btn--block" href="#/gong/bank/shenlun">申论列表</a>' +
        '<button type="button" class="g-btn g-btn--ghost g-btn--block" data-action="reload-app">重新加载</button>';
    }
    return '<section class="g-card g-unavail" data-sl-unavailable="1">' +
      '<div class="g-unavail-icon">' + icon("pen") + "</div>" +
      '<span class="g-pill g-pill--soft">申论模块</span>' +
      "<h2>" + esc(title) + "</h2>" +
      "<p>" + esc(desc) + "</p>" +
      '<div class="g-unavail-actions">' + actions + "</div>" +
      '<p class="g-note">申论模块仅提供真题练习与参考模板，不提供自动打分；题库缺失不会影响行测使用。</p>' +
    "</section>";
  }

  function renderSlUnavailableFor(route) {
    const isTpl = route && route.name === "template";
    const back = isTpl ? "#/gong/templates" : "#/gong/bank/shenlun";
    return '<div class="g-focus-page g-detail-page" data-g-page="unavailable">' +
      '<header class="g-subhead">' +
        '<a class="g-icon-btn" href="' + back + '" aria-label="返回">' + icon("arrowLeft") + "</a>" +
        '<span class="g-subhead-title">' + (isTpl ? "通用模板" : "申论练习") + "</span>" +
        '<span class="g-subhead-balance"></span>' +
      "</header>" +
      '<main class="g-submain">' + renderSlUnavailableCard("subpage", route) + "</main>" +
    "</div>";
  }

  function renderShenlunRoute(route) {
    if (!slCatalog) return renderSlUnavailableFor(route);
    const paper = slCatalog.paperById.get(route.parts[0]);
    if (!paper) return renderBankPage({ name: "bank", segment: "shenlun", mode: null });
    return renderShenlunPaper(paper);
  }

  function renderTemplateBlocks(template, options) {
    const opts = options || {};
    const t = template || {};
    const structureTitle = opts.structureTitle || "作答结构";
    const keyPointsTitle = opts.keyPointsTitle || "要点方向";
    const parts = [];
    let counter = 0;
    function nextNo() {
      counter += 1;
      return String(counter).padStart(2, "0");
    }
    function block(title, body, extra) {
      return '<section class="g-tpl-block">' +
        '<h3 class="g-tpl-title"><span class="g-tpl-no yk-num">' + nextNo() + "</span><span>" + esc(title) + "</span>" + (extra || "") + "</h3>" +
        body +
      "</section>";
    }
    if (t.approach) {
      parts.push(block("审题思路", '<div class="g-tpl-prose g-rich">' + slRich(t.approach) + "</div>"));
    }
    if (Array.isArray(t.structure) && t.structure.length) {
      const steps = t.structure.map(function (step, i) {
        return '<li class="g-tpl-step">' +
          '<span class="g-tpl-step-no yk-num">' + String(i + 1).padStart(2, "0") + "</span>" +
          '<div class="g-tpl-step-main">' +
            '<div class="g-tpl-step-head"><strong>' + esc(step.label || "要点") + "</strong>" + (step.chars ? "<em>" + esc(step.chars) + "</em>" : "") + "</div>" +
            (step.guide ? '<p class="g-tpl-step-guide g-rich">' + slRich(step.guide) + "</p>" : "") +
            (step.pattern ? '<div class="g-tpl-pattern"><span>句式骨架</span><p class="g-rich">' + slRich(step.pattern) + "</p></div>" : "") +
          "</div>" +
        "</li>";
      }).join("");
      parts.push(block(structureTitle, '<ol class="g-tpl-structure">' + steps + "</ol>"));
    }
    if (Array.isArray(t.keyPoints) && t.keyPoints.length) {
      const items = t.keyPoints.map(function (point) {
        return '<li><span class="g-tpl-mark">' + icon("check") + '</span><div class="g-rich">' + slRich(point) + "</div></li>";
      }).join("");
      parts.push(block(keyPointsTitle, '<ul class="g-tpl-list g-tpl-list--points">' + items + "</ul>"));
    }
    if (Array.isArray(t.pitfalls) && t.pitfalls.length) {
      const items = t.pitfalls.map(function (point) {
        return '<li><span class="g-tpl-mark">' + icon("alert") + '</span><div class="g-rich">' + slRich(point) + "</div></li>";
      }).join("");
      parts.push(block("避坑提示", '<ul class="g-tpl-list g-tpl-list--pitfalls">' + items + "</ul>"));
    }
    if (t.sample) {
      parts.push(block("参考示例", '<div class="g-tpl-sample g-rich yk-serif">' + slRich(t.sample) + "</div>", '<span class="g-pill g-pill--line g-tpl-extra">非官方答案</span>'));
    }
    if (!parts.length) return '<p class="g-analysis-empty">本题参考模板待补充。</p>';
    return '<div class="g-tpl-blocks">' + parts.join("") + "</div>";
  }

  function renderSlMaterials(paper) {
    const relatedMap = {};
    paper.questions.forEach(function (q) {
      q.materialIds.forEach(function (mid) {
        if (!relatedMap[mid]) relatedMap[mid] = [];
        if (relatedMap[mid].indexOf(q.number) < 0) relatedMap[mid].push(q.number);
      });
    });
    const returnEntry = ui.slReturnQ ? slCatalog.questionById.get(ui.slReturnQ) : null;
    const returnQ = returnEntry && returnEntry.paper.id === paper.id ? returnEntry.question : null;
    const banner = returnQ
      ? '<div class="g-sl-return">' +
          '<span>正在查看第 <strong class="yk-num">' + esc(returnQ.number) + "</strong> 题对应的材料</span>" +
          '<button type="button" class="g-btn g-btn--soft g-btn--sm" data-action="sl-switch-view" data-view="answer" data-return="1">返回作答' + icon("arrowRight") + "</button>" +
        "</div>"
      : "";
    const cards = paper.materials.map(function (material) {
      const nums = relatedMap[material.id] || [];
      const relatedText = nums.length ? "对应第 " + nums.join("、") + " 题" : "通读材料";
      return '<details class="g-card g-sl-material" data-material-id="' + esc(material.id) + '" open>' +
        '<summary class="g-sl-material-sum">' +
          '<span class="g-sl-material-label"><em class="yk-num">' + String(material.order + 1).padStart(2, "0") + "</em><strong>" + esc(material.label) + "</strong></span>" +
          '<span class="g-sl-material-fold">展开 / 收起' + icon("chevronDown") + "</span>" +
        "</summary>" +
        '<div class="g-sl-material-body g-rich yk-serif">' + bankHtml(material.html) + "</div>" +
        '<footer class="g-sl-material-foot"><span>' + esc(material.label) + "</span><span>" + esc(relatedText) + "</span></footer>" +
      "</details>";
    }).join("");
    return '<section class="g-sl-materials" aria-label="给定资料">' +
      banner +
      '<div class="g-sl-hint"><span class="g-sl-hint-ico">' + icon("book") + '</span><p><strong>先读材料，再看题目</strong>轻点材料标题可折叠；在作答页点击“材料”标签，可直接跳回对应材料。</p></div>' +
      '<div class="g-sl-material-list">' + cards + "</div>" +
      '<div class="g-sl-materials-foot">' +
        '<button type="button" class="g-btn g-btn--primary g-btn--block" data-action="sl-switch-view" data-view="answer">进入作答 · 共 ' + paper.questions.length + " 题" + icon("arrowRight") + "</button>" +
        '<p class="g-note">每道题均可展开参考模板；模板与示例为非官方答案，不参与打分。</p>' +
      "</div>" +
      '<p class="g-note g-sl-disclaimer">' + esc(slCatalog.disclaimer) + "</p>" +
    "</section>";
  }

  function renderSlCounterInner(chars, limit, over) {
    if (limit == null) {
      return '已写 <strong class="yk-num">' + chars + '</strong> 字 <span class="g-sl-counter-sub">未标注字数上限</span>';
    }
    if (over) {
      return '已写 <strong class="yk-num">' + chars + "</strong> / " + limit + ' 字 <span class="g-sl-counter-sub">超出 ' + (chars - limit) + " 字</span>";
    }
    return '已写 <strong class="yk-num">' + chars + "</strong> / " + limit + ' 字 <span class="g-sl-counter-sub">还可写 ' + (limit - chars) + " 字</span>";
  }

  function renderSlWarningText(chars, limit) {
    if (limit == null || chars <= limit) return "";
    return "已超出字数限制 " + (chars - limit) + " 字，建议精简表述；草稿会完整保留，仍可继续修改。";
  }

  function renderSlQuestionCard(paper, question) {
    const qid = question.id;
    const serial = question.index + 1;
    const draft = typeof slState.drafts[qid] === "string" ? slState.drafts[qid] : "";
    const chars = countDraftChars(draft);
    const limit = question.wordLimit;
    const over = limit != null && chars > limit;
    const done = slState.done[qid] === true;
    const revealed = slState.revealed[qid] === true;
    const draftId = "sl-draft-" + serial;
    const panelId = "sl-tpl-" + serial;
    const counterId = "sl-counter-" + serial;
    const warningId = "sl-warning-" + serial;
    const materialChips = question.materialIds.map(function (mid) {
      const material = paper.materialById.get(mid);
      if (!material) return "";
      return '<button type="button" class="g-sl-mchip" data-action="sl-jump-material" data-material-id="' + esc(material.id) + '" data-qid="' + esc(qid) + '" aria-label="查看' + esc(material.label) + '">' + esc(material.label) + icon("chevron") + "</button>";
    }).join("");
    const scoreText = question.score == null ? "—" : esc(question.score);
    const wordText = question.wordLimitText || (limit ? "不超过" + limit + "字" : "字数不限");
    const hasType = !!(slCatalog.typeByKey.get(question.typeKey));
    const typeTag = hasType
      ? '<a class="g-pill g-pill--soft g-sl-typetag" href="#/gong/template/' + encodeURIComponent(question.typeKey) + '">' + esc(question.typeName) + "</a>"
      : '<span class="g-pill g-pill--soft">' + esc(question.typeName) + "</span>";
    const rows = question.typeKey === "wenzhang" ? 11 : 7;
    const doneBtnHtml = (done ? icon("circleCheck") : icon("check")) + '<span class="js-sl-done-label">' + (done ? "已练" : "标记已练") + "</span>";
    return '<article class="g-card g-sl-qcard' + (done ? " is-done" : "") + '" id="sl-q-' + serial + '" data-sl-question="' + esc(qid) + '">' +
      '<header class="g-sl-qhead">' +
        '<div class="g-sl-qhead-main">' +
          '<span class="g-sl-qno">第 <strong class="yk-num">' + String(question.number).padStart(2, "0") + "</strong> 题</span>" +
          typeTag +
          '<span class="g-pill g-pill--success g-sl-doneflag"' + (done ? "" : " hidden") + ">" + icon("check") + "已练</span>" +
        "</div>" +
        '<div class="g-sl-qmeta">' +
          '<span class="g-pill g-pill--line"><strong class="yk-num">' + scoreText + "</strong> 分</span>" +
          '<span class="g-pill g-pill--line">' + esc(wordText) + "</span>" +
        "</div>" +
      "</header>" +
      '<div class="g-sl-stem g-rich yk-serif">' + (question.stemHtml ? bankHtml(question.stemHtml) : "<p>题干内容待补。</p>") + "</div>" +
      (question.requirementHtml
        ? '<div class="g-sl-req"><span class="g-sl-req-label">作答要求</span><div class="g-sl-req-body g-rich">' + slRich(question.requirementHtml) + "</div></div>"
        : "") +
      '<div class="g-sl-qmats">' +
        '<span class="g-sl-qmats-label">' + icon("book") + " 对应材料</span>" +
        '<div class="g-sl-mchips">' + (materialChips || '<span class="g-sl-muted">本题未标注对应材料</span>') + "</div>" +
      "</div>" +
      '<div class="g-sl-draft">' +
        '<div class="g-sl-draft-head">' +
          '<label class="g-sl-draft-label" for="' + draftId + '">' + icon("edit") + " 作答草稿</label>" +
          '<span class="g-sl-draft-tip">纯文本 · 自动保存</span>' +
        "</div>" +
        '<textarea id="' + draftId + '" class="g-sl-textarea' + (over ? " is-over" : "") + '" data-sl-draft="' + esc(qid) + '" data-word-limit="' + (limit == null ? "" : limit) + '" rows="' + rows + '" placeholder="在这里写下你的作答提纲或完整答案……" spellcheck="false" autocapitalize="off" autocomplete="off" aria-describedby="' + counterId + " " + warningId + '">' + esc(draft) + "</textarea>" +
        '<div class="g-sl-draft-foot">' +
          '<div class="g-sl-counter' + (over ? " is-over" : "") + '" id="' + counterId + '">' + renderSlCounterInner(chars, limit, over) + "</div>" +
          '<span class="g-sl-wordreq">' + esc(wordText) + "</span>" +
        "</div>" +
        '<p class="g-sl-warning" id="' + warningId + '" role="status"' + (over ? "" : " hidden") + ">" + esc(renderSlWarningText(chars, limit)) + "</p>" +
      "</div>" +
      '<div class="g-sl-qa">' +
        '<button type="button" class="g-btn g-btn--ghost g-sl-tplbtn" data-action="sl-toggle-template" data-qid="' + esc(qid) + '" aria-expanded="' + revealed + '" aria-controls="' + panelId + '">' +
          icon("eye") + '<span class="js-sl-tpl-label">' + (revealed ? "收起参考模板" : "查看参考模板") + "</span>" +
        "</button>" +
        '<button type="button" class="g-btn g-btn--ghost g-sl-donebtn' + (done ? " is-done" : "") + '" data-action="sl-toggle-done" data-qid="' + esc(qid) + '" aria-pressed="' + done + '">' +
          doneBtnHtml +
        "</button>" +
      "</div>" +
      '<section class="g-sl-tpl" id="' + panelId + '" data-sl-template="' + esc(qid) + '" aria-label="参考模板"' + (revealed ? "" : " hidden") + ">" +
        '<div class="g-sl-tpl-head">' +
          '<div><span class="g-tpl-eyebrow">REFERENCE · 参考模板</span><h3>答题参考模板</h3></div>' +
          '<span class="g-pill g-pill--line">非官方答案</span>' +
        "</div>" +
        '<p class="g-sl-tpl-note">建议先独立作答，再对照思路与结构修改。以下内容为学习参考，不是标准答案，也不参与打分。</p>' +
        renderTemplateBlocks(question.template, { structureTitle: "作答结构", keyPointsTitle: "要点方向" }) +
        '<div class="g-sl-tpl-foot">' +
          (hasType
            ? '<a class="g-link" href="#/gong/template/' + encodeURIComponent(question.typeKey) + '"><span>查看「' + esc(question.typeName) + "」通用模板</span>" + icon("chevron") + "</a>"
            : "") +
        "</div>" +
      "</section>" +
    "</article>";
  }

  function renderShenlunPaper(paper) {
    const entering = ui.slPaperId !== paper.id;
    if (entering) {
      ui.slPaperId = paper.id;
      ui.slReturnQ = null;
      const hasRevealed = paper.questions.some(function (q) { return slState.revealed[q.id] === true; });
      ui.slView = (paperShenlunStats(paper).hasProgress || hasRevealed) ? "answer" : "materials";
      if (ui.slPendingScroll && ui.slPendingScroll.paperId && ui.slPendingScroll.paperId !== paper.id) {
        ui.slPendingScroll = null;
      }
    }
    if (slState.lastPaperId !== paper.id) {
      slState.lastPaperId = paper.id;
      saveShenlunNow();
    }
    const stats = paperShenlunStats(paper);
    const view = ui.slView === "answer" ? "answer" : "materials";
    const qnav = paper.questions.map(function (q) {
      const done = slState.done[q.id] === true;
      const hasDraft = hasDraftText(slState.drafts[q.id]);
      const cls = "g-sl-qnav-btn" + (done ? " is-done" : "") + (hasDraft ? " has-draft" : "");
      const label = done ? "已练" : (hasDraft ? "草稿" : "未练");
      return '<button type="button" class="' + cls + '" data-action="sl-jump-question" data-qid="' + esc(q.id) + '" aria-label="第 ' + esc(q.number) + " 题，" + label + '"><span class="yk-num">' + esc(q.number) + "</span><small>" + label + "</small></button>";
    }).join("");
    const cards = paper.questions.map(function (q) { return renderSlQuestionCard(paper, q); }).join("");
    const answerView = '<section class="g-sl-answer" aria-label="作答">' +
      '<div class="g-sl-hint"><span class="g-sl-hint-ico">' + icon("edit") + '</span><p><strong>共 ' + paper.questions.length + " 题 · 只练不打分</strong>点击题号可快速定位。草稿、模板展开与已练状态自动保存在本机，参考答案模板可在每题下方展开。</p></div>" +
      '<nav class="g-sl-qnav" aria-label="题目导航">' + qnav + "</nav>" +
      '<div class="g-sl-question-list">' + cards + "</div>" +
      '<div class="g-sl-answer-end">' +
        "<p>申论不设自动打分、对错判定与强制交卷；题目分值仅作考试参考。全部练完后，可返回题库查看进度。</p>" +
        '<a class="g-btn g-btn--ghost g-btn--block" href="#/gong/bank/shenlun">返回申论列表</a>' +
      "</div>" +
      '<p class="g-note g-sl-disclaimer">' + esc(slCatalog.disclaimer) + "</p>" +
    "</section>";
    return '<div class="g-focus-page g-sl-page" data-g-page="shenlun" data-sl-paper="' + esc(paper.id) + '">' +
      '<header class="g-sl-pagetop">' +
        '<div class="g-sl-topbar">' +
          '<a class="g-icon-btn" href="#/gong/bank/shenlun" aria-label="返回申论列表">' + icon("arrowLeft") + "</a>" +
          '<div class="g-sl-heading"><span>申论真题 · ' + esc(slLevelLabel(paper)) + '</span><strong class="g-sl-paper-short">' + esc(paper.shortTitle) + "</strong></div>" +
          '<div class="g-sl-done" aria-label="已练题数"><span>已练</span><strong class="yk-num js-sl-done-count">' + stats.done + '</strong><span>/ ' + stats.total + "</span></div>" +
        "</div>" +
        '<div class="g-sl-meta-line">' +
          "<span>" + icon("clock") + paper.minutes + " 分钟参考</span>" +
          "<span>" + icon("file") + paper.questions.length + " 题</span>" +
          "<span>" + icon("book") + paper.materials.length + " 则材料</span>" +
          '<span class="g-pill g-pill--soft">不打分</span>' +
        "</div>" +
        '<div class="g-sl-subline">' +
          '<h1 class="g-sl-fulltitle">' + esc(paper.title) + "</h1>" +
          '<span class="g-sl-save-status js-sl-save-status">草稿自动保存</span>' +
        "</div>" +
      "</header>" +
      '<div class="g-sl-segbar">' +
        '<div class="g-sl-seg" role="tablist" aria-label="材料与作答切换">' +
          '<button type="button" role="tab" id="sl-tab-materials" class="g-sl-seg-btn' + (view === "materials" ? " is-active" : "") + '" data-action="sl-switch-view" data-view="materials" aria-selected="' + (view === "materials") + '" aria-controls="sl-panel">' +
            icon("book") + "<span>给定资料</span><em>" + paper.materials.length + "</em>" +
          "</button>" +
          '<button type="button" role="tab" id="sl-tab-answer" class="g-sl-seg-btn' + (view === "answer" ? " is-active" : "") + '" data-action="sl-switch-view" data-view="answer" aria-selected="' + (view === "answer") + '" aria-controls="sl-panel">' +
            icon("edit") + "<span>作答</span><em>" + paper.questions.length + " 题</em>" +
          "</button>" +
        "</div>" +
        '<div class="g-progress g-progress--slim g-sl-top-progress" aria-hidden="true"><span class="js-sl-top-progress" style="width:' + stats.percent + '%"></span></div>' +
      "</div>" +
      '<main class="g-sl-main" id="sl-panel" role="tabpanel" aria-labelledby="' + (view === "materials" ? "sl-tab-materials" : "sl-tab-answer") + '">' +
        (view === "materials" ? renderSlMaterials(paper) : answerView) +
      "</main>" +
    "</div>";
  }

  function findSlQuestionCard(qid) {
    const cards = document.querySelectorAll(".g-sl-qcard");
    for (let i = 0; i < cards.length; i++) {
      if (cards[i].getAttribute("data-sl-question") === qid) return cards[i];
    }
    return null;
  }

  function findSlQnavBtn(qid) {
    const buttons = document.querySelectorAll(".g-sl-qnav-btn");
    for (let i = 0; i < buttons.length; i++) {
      if (buttons[i].getAttribute("data-qid") === qid) return buttons[i];
    }
    return null;
  }

  function applyPendingSlScroll() {
    const pending = ui.slPendingScroll;
    if (!pending) return;
    ui.slPendingScroll = null;
    let tries = 0;
    function run() {
      const isMaterial = pending.type === "material";
      const selector = isMaterial ? ".g-sl-material" : ".g-sl-qcard";
      const attr = isMaterial ? "data-material-id" : "data-sl-question";
      const nodes = document.querySelectorAll(selector);
      let target = null;
      for (let i = 0; i < nodes.length; i++) {
        if (nodes[i].getAttribute(attr) === pending.id) { target = nodes[i]; break; }
      }
      if (!target && tries < 6) {
        tries++;
        requestAnimationFrame(run);
        return;
      }
      if (!target) return;
      if (isMaterial && target.tagName === "DETAILS") target.setAttribute("open", "");
      let offset = isMaterial ? 92 : 92;
      if (isMaterial) {
        const banner = document.querySelector(".g-sl-return");
        if (banner) offset += Math.ceil(banner.getBoundingClientRect().height) + 8;
      }
      const top = target.getBoundingClientRect().top + window.pageYOffset - offset;
      window.scrollTo(0, Math.max(0, top));
      target.classList.add("is-flash");
      setTimeout(function () { target.classList.remove("is-flash"); }, 1500);
    }
    if (typeof window.requestAnimationFrame === "function") {
      window.requestAnimationFrame(function () { window.requestAnimationFrame(run); });
    } else {
      setTimeout(run, 30);
    }
  }

  /* ------------------------------------------------------------------ *
   * 申论：交互动作
   * ------------------------------------------------------------------ */

  function handleAppInput(event) {
    if (!isGongActive()) return;
    const input = event.target;
    if (!input || !input.getAttribute) return;
    const qid = input.getAttribute("data-sl-draft");
    if (!qid) return;
    handleSlDraftInput(input, qid);
  }

  function handleAppFocusOut(event) {
    if (!isGongActive()) return;
    const input = event.target;
    if (input && input.getAttribute && input.getAttribute("data-sl-draft")) {
      flushShenlunSave();
    }
  }

  function handleSlDraftInput(input, qid) {
    let value = input.value;
    if (value.length > DRAFT_MAX_LENGTH) {
      value = value.slice(0, DRAFT_MAX_LENGTH);
      input.value = value;
    }
    if (value === "") delete slState.drafts[qid];
    else slState.drafts[qid] = value;
    const limitRaw = input.getAttribute("data-word-limit");
    const parsedLimit = limitRaw === null || limitRaw === "" ? NaN : Number(limitRaw);
    const limit = Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : null;
    const chars = countDraftChars(value);
    const over = limit != null && chars > limit;
    input.classList.toggle("is-over", over);
    const card = input.closest(".g-sl-qcard");
    if (card) {
      const counter = card.querySelector(".g-sl-counter");
      if (counter) {
        counter.classList.toggle("is-over", over);
        counter.innerHTML = renderSlCounterInner(chars, limit, over);
      }
      const warning = card.querySelector(".g-sl-warning");
      if (warning) {
        if (over) {
          warning.hidden = false;
          warning.textContent = renderSlWarningText(chars, limit);
        } else {
          warning.hidden = true;
          warning.textContent = "";
        }
      }
    }
    const navBtn = findSlQnavBtn(qid);
    if (navBtn) {
      const hasDraft = hasDraftText(value);
      navBtn.classList.toggle("has-draft", hasDraft);
      if (slState.done[qid] !== true) {
        const small = navBtn.querySelector("small");
        if (small) small.textContent = hasDraft ? "草稿" : "未练";
      }
      const baseLabel = slQuestionNumber(qid);
      const done = slState.done[qid] === true;
      navBtn.setAttribute("aria-label", "第 " + baseLabel + " 题，" + (done ? "已练" : (hasDraft ? "草稿" : "未练")));
    }
    scheduleShenlunSave();
  }

  function toggleSlTemplate(qid) {
    if (!slCatalog || !slCatalog.questionById.get(qid)) return;
    const open = slState.revealed[qid] !== true;
    if (open) slState.revealed[qid] = true;
    else delete slState.revealed[qid];
    saveShenlunNow();
    const card = findSlQuestionCard(qid);
    if (!card) return;
    const panel = card.querySelector(".g-sl-tpl");
    const button = card.querySelector('[data-action="sl-toggle-template"]');
    const label = card.querySelector(".js-sl-tpl-label");
    if (panel) panel.hidden = !open;
    if (button) button.setAttribute("aria-expanded", String(open));
    if (label) label.textContent = open ? "收起参考模板" : "查看参考模板";
  }

  function toggleSlDone(qid) {
    if (!slCatalog) return;
    const entry = slCatalog.questionById.get(qid);
    if (!entry) return;
    const next = slState.done[qid] !== true;
    if (next) slState.done[qid] = true;
    else delete slState.done[qid];
    saveShenlunNow();
    const card = findSlQuestionCard(qid);
    if (card) {
      card.classList.toggle("is-done", next);
      const button = card.querySelector('[data-action="sl-toggle-done"]');
      if (button) {
        button.classList.toggle("is-done", next);
        button.setAttribute("aria-pressed", String(next));
        button.innerHTML = (next ? icon("circleCheck") : icon("check")) + '<span class="js-sl-done-label">' + (next ? "已练" : "标记已练") + "</span>";
      }
      const flag = card.querySelector(".g-sl-doneflag");
      if (flag) flag.hidden = !next;
    }
    const navBtn = findSlQnavBtn(qid);
    if (navBtn) {
      navBtn.classList.toggle("is-done", next);
      const small = navBtn.querySelector("small");
      if (small) small.textContent = next ? "已练" : (hasDraftText(slState.drafts[qid]) ? "草稿" : "未练");
      const baseLabel = slQuestionNumber(qid);
      navBtn.setAttribute("aria-label", "第 " + baseLabel + " 题，" + (next ? "已练" : (hasDraftText(slState.drafts[qid]) ? "草稿" : "未练")));
    }
    const stats = paperShenlunStats(entry.paper);
    document.querySelectorAll(".js-sl-done-count").forEach(function (el) { el.textContent = String(stats.done); });
    document.querySelectorAll(".js-sl-top-progress").forEach(function (el) { el.style.width = stats.percent + "%"; });
    toast(next ? "已标记为已练，进度已更新。" : "已取消已练标记。", next ? "success" : "info", 1800);
  }

  function switchSlView(view, returnToQuestion) {
    if (!slCatalog || !ui.slPaperId) return;
    if (view !== "materials" && view !== "answer") return;
    ui.slView = view;
    if (view === "answer" && returnToQuestion && ui.slReturnQ) {
      ui.slPendingScroll = { type: "question", id: ui.slReturnQ };
      ui.slReturnQ = null;
    } else {
      ui.slPendingScroll = null;
      if (view === "answer") ui.slReturnQ = null;
    }
    renderRoute();
  }

  function jumpSlMaterial(materialId, qid) {
    if (!slCatalog || !ui.slPaperId || !materialId) return;
    const entry = qid ? slCatalog.questionById.get(qid) : null;
    ui.slView = "materials";
    ui.slReturnQ = entry && entry.paper.id === ui.slPaperId ? qid : null;
    ui.slPendingScroll = { type: "material", id: materialId };
    renderRoute();
  }

  function jumpSlQuestion(qid) {
    if (!slCatalog || !ui.slPaperId || !qid) return;
    if (ui.slView !== "answer") {
      ui.slView = "answer";
      ui.slPendingScroll = { type: "question", id: qid };
      renderRoute();
      return;
    }
    const card = findSlQuestionCard(qid);
    if (!card) return;
    const top = card.getBoundingClientRect().top + window.pageYOffset - 92;
    window.scrollTo(0, Math.max(0, top));
    card.classList.add("is-flash");
    setTimeout(function () { card.classList.remove("is-flash"); }, 1300);
  }

  /* ------------------------------------------------------------------ *
   * 模板 Tab 与题型详情
   * ------------------------------------------------------------------ */

  function renderTemplatesPage() {
    const head = topBar() + pageHead("模板", "申论五大题型通用答题模板");
    if (!slCatalog) {
      return '<div class="g-page g-page--tab g-templates" data-g-page="templates">' + head +
        '<div class="g-tab-spacer"></div>' + renderSlUnavailableCard("templates") + renderTabbar("templates") + "</div>";
    }
    const cards = slCatalog.types.map(function (type, index) {
      const tips = type.examTips.length;
      const steps = type.template.structure.length;
      return '<a class="g-card g-type-card" href="#/gong/template/' + encodeURIComponent(type.key) + '" data-type="' + esc(type.key) + '">' +
        '<span class="g-type-no yk-num">' + String(index + 1).padStart(2, "0") + "</span>" +
        '<span class="g-type-main">' +
          '<span class="g-type-name"><strong>' + esc(type.name) + "</strong>" + (type.subtitle ? "<em>" + esc(type.subtitle) + "</em>" : "") + "</span>" +
          '<span class="g-type-desc">' + esc(type.description) + "</span>" +
          '<span class="g-type-foot"><span>' + (tips ? tips + " 条审题要点" : "通用审题方法") + "</span><i></i><span>" + (steps ? steps + " 步作答结构" : "作答结构模板") + "</span></span>" +
        "</span>" +
        '<span class="g-chevron">' + icon("chevron") + "</span>" +
      "</a>";
    }).join("");
    return '<div class="g-page g-page--tab g-templates" data-g-page="templates">' + head +
      '<div class="g-type-list">' + cards + "</div>" +
      '<div class="g-card g-tpl-hint"><span class="g-tpl-hint-ico">' + icon("book") + "</span><p><strong>怎么用模板</strong>先看审题思路，明确题目在问什么；再用作答结构搭骨架；写完对照要点方向与避坑提示自查。模板是思考的拐杖，不要机械照抄。</p></div>" +
      '<p class="g-note g-list-note">以上模板为通用答题思路与原创示例，非官方标准答案，不提供自动打分。</p>' +
      renderTabbar("templates") +
    "</div>";
  }

  function renderTemplateDetailPage(typeKey) {
    if (!slCatalog) return renderSlUnavailableFor({ name: "template", parts: [typeKey] });
    const type = slCatalog.typeByKey.get(typeKey);
    if (!type) return renderTemplatesPage();
    const index = slTypeIndex(type);
    const tipsHtml = type.examTips.length
      ? '<section class="g-card g-tips-card">' +
          '<div class="g-card-head"><div><h2>审题要点</h2><p>动笔前先确认这几件事</p></div><span class="g-pill g-pill--line">' + type.examTips.length + " 条</span></div>" +
          '<ol class="g-tips-list">' +
            type.examTips.map(function (tip, i) {
              return '<li><span class="g-tip-no yk-num">' + String(i + 1).padStart(2, "0") + '</span><div class="g-rich">' + slRich(tip) + "</div></li>";
            }).join("") +
          "</ol>" +
        "</section>"
      : "";
    return '<div class="g-focus-page g-template-page" data-g-page="template">' +
      '<header class="g-subhead">' +
        '<a class="g-icon-btn" href="#/gong/templates" aria-label="返回模板列表">' + icon("arrowLeft") + "</a>" +
        '<span class="g-subhead-title">通用模板</span>' +
        '<span class="g-subhead-balance"></span>' +
      "</header>" +
      '<main class="g-submain">' +
        '<section class="g-type-hero">' +
          '<div class="g-type-hero-top"><span class="g-pill g-pill--soft">申论题型 · 通用模板</span><span class="g-type-hero-no yk-num">' + String(index + 1).padStart(2, "0") + " / " + String(slCatalog.types.length).padStart(2, "0") + "</span></div>" +
          "<h1>" + esc(type.name) + "</h1>" +
          (type.subtitle ? '<p class="g-type-hero-sub">' + esc(type.subtitle) + "</p>" : "") +
          (type.description ? '<p class="g-type-hero-desc g-rich">' + slRich(type.description) + "</p>" : "") +
        "</section>" +
        tipsHtml +
        '<section class="g-card g-tpl-card">' +
          '<div class="g-card-head"><div><span class="g-tpl-eyebrow">REFERENCE · 参考模板</span><h2>答题框架</h2></div><span class="g-pill g-pill--line">非官方答案</span></div>' +
          '<p class="g-sl-tpl-note">以下框架用于帮助梳理解题步骤与表达结构，并非标准答案；请结合具体材料和题目灵活调整。</p>' +
          renderTemplateBlocks(type.template, { structureTitle: "作答结构", keyPointsTitle: "要点方向" }) +
        "</section>" +
        '<div class="g-detail-actions">' +
          '<a class="g-btn g-btn--primary g-btn--block" href="#/gong/bank/shenlun">去练申论真题' + icon("arrowRight") + "</a>" +
          '<a class="g-btn g-btn--ghost g-btn--block" href="#/gong/templates">查看其他题型</a>' +
        "</div>" +
        '<p class="g-note g-detail-disc">参考模板为通用答题思路与原创示例，非官方标准答案；申论练习不提供自动打分。</p>' +
      "</main>" +
    "</div>";
  }

  /* ------------------------------------------------------------------ *
   * 我的
   * ------------------------------------------------------------------ */

  function renderMePage() {
    ensureWeek();
    const sl = shenlunStats();
    const counts = homeCounts();
    const best = bestExamRecord();
    const entries = collectRecentItems();
    const visibleCount = Math.min(ui.historyLimit, entries.length);
    const visible = entries.slice(0, visibleCount);
    const rows = visible.map(recordRowHtml).join("");
    const historyTotal = entries.length;

    const recordsHtml = entries.length
      ? '<div class="g-card g-record-list">' + rows + "</div>" +
        (historyTotal > visibleCount
          ? '<button type="button" class="g-btn g-btn--ghost g-btn--block g-load-more" data-action="load-more-history">加载更多（还有 ' + (historyTotal - visibleCount) + " 条）</button>"
          : "")
      : '<div class="g-card"><div class="g-empty"><div class="g-empty-icon">' + icon("chart") + '</div><strong>还没有练习记录</strong><p>完成行测套卷、分类练习或申论练笔后，都会在这里留下记录。</p><a class="g-link" href="#/gong/bank">去题库看看' + icon("chevron") + "</a></div></div>";

    return '<div class="g-page g-page--tab g-me" data-g-page="me">' +
      topBar() +
      pageHead("我的", "学习统计、成绩记录与设置") +
      '<section class="g-card g-me-stats" aria-label="学习统计">' +
        '<div class="g-me-stat"><span>本周做题</span><strong><b class="yk-num">' + counts.week + "</b><small>题</small></strong></div>" +
        '<div class="g-me-stat"><span>累计做题</span><strong><b class="yk-num">' + counts.total + "</b><small>题</small></strong></div>" +
        '<div class="g-me-stat"><span>行测最佳</span><strong>' + (best ? '<b class="yk-num">' + best.score + "</b><small>分</small>" : '<b class="g-me-stat-empty">—</b>') + "</strong></div>" +
        '<div class="g-me-stat"><span>申论已练</span><strong>' + (sl.available ? '<b class="yk-num">' + sl.done + "</b><small>/ " + sl.total + " 题</small>" : '<b class="g-me-stat-empty">未加载</b>') + "</strong></div>" +
      "</section>" +
      '<section class="g-section">' +
        '<div class="g-section-head"><h2>成绩记录<span class="g-count">' + historyTotal + "</span></h2>" +
          (store.history.length ? '<button type="button" class="g-text-btn g-text-btn--danger" data-action="clear-history">' + icon("trash") + "清空记录</button>" : "") +
        "</div>" +
        recordsHtml +
        '<p class="g-note">行测成绩最多保留最近 100 条；申论记录按套显示已练与草稿进度。清空记录仅清除行测成绩，不影响申论草稿、已练与未交卷进度。</p>' +
      "</section>" +
      '<section class="g-section">' +
        '<div class="g-section-head"><h2>数据与设置</h2></div>' +
        '<div class="g-card g-setting-list">' +
          '<div class="g-setting-row">' +
            '<span class="g-setting-ico">' + icon("target") + "</span>" +
            '<div class="g-setting-main"><strong>学习方向</strong><span>当前：考公 · 河南省考</span></div>' +
            '<button type="button" class="g-btn g-btn--soft g-btn--sm" data-yk-switch>切换方向</button>' +
          "</div>" +
          '<div class="g-setting-row">' +
            '<span class="g-setting-ico g-setting-ico--danger">' + icon("trash") + "</span>" +
            '<div class="g-setting-main"><strong>清空考公数据</strong><span>清除行测进度、成绩与申论草稿/已练，不影响考研。</span></div>' +
            '<button type="button" class="g-btn g-btn--danger-ghost g-btn--sm" data-action="clear-gong-data">清空</button>' +
          "</div>" +
        "</div>" +
      "</section>" +
      '<section class="g-section">' +
        '<div class="g-section-head"><h2>关于与免责声明</h2></div>' +
        '<div class="g-card g-about">' +
          '<div class="g-about-brand">' + brandMark() + "<div><strong>豫考</strong><span>V2.0 · 考公 + 考研离线题库</span></div></div>" +
          "<p>完全离线运行，不联网、不收集任何数据；学习进度与记录只保存在本机浏览器。</p>" +
          "<p>行测与申论真题为网友回忆版整理，仅供学习练习；申论参考模板与示例为原创学习参考，非官方答案，不提供自动打分。</p>" +
          '<p class="g-about-meta">豫考 V2.0 · 本地离线版</p>' +
        "</div>" +
      "</section>" +
      '<footer class="g-foot"><p>考公方向：河南省考行测 + 申论 · 数据仅保存在本机</p><span>豫考 · 完全离线</span></footer>' +
      renderTabbar("me") +
    "</div>";
  }

  /* ------------------------------------------------------------------ *
   * 记录构建、提交与持久化
   * ------------------------------------------------------------------ */

  function makeRecordId() {
    const base = "r_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7);
    if (!recordById(base)) return base;
    return base + "_" + Math.random().toString(36).slice(2, 4);
  }

  function buildRecordFromEntries(entries, meta) {
    const items = [];
    const moduleMap = new Map();
    let answered = 0;
    let scorable = 0;
    let graded = 0;
    let correct = 0;

    entries.forEach(function (entry) {
      const q = entry.question;
      if (!q) return;
      const chosen = normalizeChoice(entry.chosen, q.options.length);
      items.push([q.paperId, q.id, chosen]);
      const moduleName = normalizeSectionName(q.sectionName);
      if (!moduleMap.has(moduleName)) {
        moduleMap.set(moduleName, { name: moduleName, total: 0, answered: 0, scorable: 0, graded: 0, correct: 0 });
      }
      const module = moduleMap.get(moduleName);
      module.total++;
      if (chosen !== null) {
        answered++;
        module.answered++;
      }
      if (q.answer !== null) {
        scorable++;
        module.scorable++;
        if (chosen !== null) {
          graded++;
          module.graded++;
          if (chosen === q.answer) {
            correct++;
            module.correct++;
          }
        }
      }
    });

    const total = items.length;
    const submittedAtMs = meta.submittedAtMs || Date.now();
    return {
      id: makeRecordId(),
      mode: meta.mode,
      title: meta.title,
      paperId: meta.paperId || null,
      sectionName: meta.sectionName || "",
      submittedAt: new Date(submittedAtMs).toISOString(),
      startedAt: Number.isFinite(meta.startedAt) ? new Date(meta.startedAt).toISOString() : null,
      durationSec: Math.max(0, Math.round(meta.durationSec || 0)),
      autoSubmitted: meta.autoSubmitted === true,
      total: total,
      answered: answered,
      scorable: scorable,
      graded: graded,
      correct: correct,
      score: scorable > 0 ? Math.round((correct / scorable) * 100) : null,
      modules: Array.from(moduleMap.values()),
      items: items
    };
  }

  function examRecord(active, paper, autoSubmitted) {
    const submittedAtMs = Date.now();
    const entries = paper.questions.map(function (q) {
      return {
        paper: paper,
        question: q,
        chosen: normalizeChoice(active.answers && active.answers[q.id], q.options.length)
      };
    });
    const elapsed = Math.max(0, Math.round((submittedAtMs - active.startedAt) / 1000));
    return buildRecordFromEntries(entries, {
      mode: "exam",
      title: paper.title,
      paperId: paper.id,
      sectionName: "",
      submittedAtMs: submittedAtMs,
      startedAt: active.startedAt,
      durationSec: Math.min(paper.minutes * 60, elapsed),
      autoSubmitted: autoSubmitted
    });
  }

  function practiceRecord(active) {
    const submittedAtMs = Date.now();
    const entries = [];
    active.items.forEach(function (item, index) {
      const paper = catalog.paperById.get(item[0]);
      const question = paper ? paper.questionMap.get(item[1]) : null;
      if (!paper || !question) return;
      entries.push({
        paper: paper,
        question: question,
        chosen: normalizeChoice(active.answers[index], question.options.length)
      });
    });
    return buildRecordFromEntries(entries, {
      mode: "category",
      title: active.sectionName + " · 分类练习",
      paperId: null,
      sectionName: active.sectionName,
      submittedAtMs: submittedAtMs,
      startedAt: active.startedAt,
      durationSec: Math.max(0, Math.round((submittedAtMs - active.startedAt) / 1000)),
      autoSubmitted: false
    });
  }

  function commitHistoryRecord(record) {
    const nextHistory = [record].concat(store.history).slice(0, HISTORY_LIMIT);
    if (!saveHistory(nextHistory)) return false;
    store.history = nextHistory;
    applyRecordToStats(record);
    return true;
  }

  function finalizeActiveExam(autoSubmitted, options) {
    const opts = options || {};
    if (examSubmitting) return null;
    if (!store.activeExam) return null;
    const paper = paperForActiveExam();
    if (!paper) {
      store.activeExam = null;
      saveProgress();
      return null;
    }
    examSubmitting = true;
    let record = null;
    try {
      record = examRecord(store.activeExam, paper, !!autoSubmitted);
      if (!commitHistoryRecord(record)) {
        return null;
      }
      store.activeExam = null;
      if (!saveProgress()) {
        console.warn("考试记录已保存，但进度状态写入失败。");
      }
      if (!opts.quiet) {
        toast(autoSubmitted ? "考试时间到，已自动交卷。" : "交卷成功，成绩已保存。", autoSubmitted ? "info" : "success");
      }
      return record;
    } catch (err) {
      console.error("交卷失败", err);
      toast("交卷失败，请稍后重试。", "error");
      return null;
    } finally {
      examSubmitting = false;
    }
  }

  async function finishActivePractice() {
    if (practiceSubmitting) return;
    const active = store.activePractice;
    if (!active) return;
    if (active.answers.some(function (value) { return value == null; })) {
      toast("还有题目未作答，完成后才能生成练习报告。", "info");
      return;
    }
    practiceSubmitting = true;
    try {
      const record = practiceRecord(active);
      if (!commitHistoryRecord(record)) {
        practiceSubmitting = false;
        return;
      }
      store.activePractice = null;
      if (!saveProgress()) {
        console.warn("练习记录已保存，但进度状态写入失败。");
      }
      practiceSubmitting = false;
      toast("练习完成，报告已生成。", "success");
      navigate("result/" + record.id, { replace: true });
    } catch (err) {
      console.error("完成分类练习失败", err);
      practiceSubmitting = false;
      toast("生成练习报告失败，请重试。", "error");
    }
  }

  /* ------------------------------------------------------------------ *
   * 事件分发
   * ------------------------------------------------------------------ */

  function handleAppClick(event) {
    if (!isGongActive()) return;
    if (!(event.target instanceof Element)) return;

    const richImage = event.target.closest(".g-rich img");
    if (richImage && appEl.contains(richImage) && !richImage.closest("button")) {
      event.preventDefault();
      openImagePreview(richImage);
      return;
    }

    const richLink = event.target.closest(".g-rich a");
    if (richLink) {
      const href = richLink.getAttribute("href") || "";
      if (/^(https?:)?\/\//i.test(href)) {
        event.preventDefault();
        toast("离线模式不会打开外部链接。", "info");
        return;
      }
    }

    const target = event.target.closest("[data-action]");
    if (!target || target.disabled) return;
    const action = target.getAttribute("data-action");

    switch (action) {
      case "reload-app":
        window.location.reload();
        break;
      case "open-paper": {
        const paperId = target.getAttribute("data-paper-id");
        if (paperId) navigate("paper/" + encodeURIComponent(paperId));
        break;
      }
      case "start-exam": {
        const paperId = target.getAttribute("data-paper-id");
        if (paperId) requestStartExam(paperId, false).catch(handleActionError);
        break;
      }
      case "restart-exam": {
        const paperId = target.getAttribute("data-paper-id");
        if (paperId) requestStartExam(paperId, true).catch(handleActionError);
        break;
      }
      case "continue-exam":
        if (store.activeExam) navigate("exam");
        else toast("当前没有可继续的考试。", "info");
        break;
      case "exit-exam":
        requestExitExam().catch(handleActionError);
        break;
      case "choose-exam": {
        const index = Number(target.getAttribute("data-index"));
        chooseExamOption(index);
        break;
      }
      case "prev-question":
        moveExamQuestion(-1);
        break;
      case "next-question":
        moveExamQuestion(1);
        break;
      case "open-sheet":
        openAnswerSheet();
        break;
      case "close-sheet":
        closeAnswerSheet();
        break;
      case "jump-question": {
        const index = Number(target.getAttribute("data-index"));
        jumpToExamQuestion(index);
        break;
      }
      case "request-submit":
        requestSubmitExam().catch(handleActionError);
        break;
      case "select-practice-size": {
        const size = Number(target.getAttribute("data-size"));
        selectPracticeSize(size);
        break;
      }
      case "begin-practice": {
        const moduleKey = target.getAttribute("data-module-key");
        if (moduleKey) requestStartPractice(moduleKey).catch(handleActionError);
        break;
      }
      case "choose-practice": {
        const index = Number(target.getAttribute("data-index"));
        choosePracticeOption(index);
        break;
      }
      case "next-practice":
        handleNextPractice();
        break;
      case "exit-practice":
        requestExitPractice().catch(handleActionError);
        break;
      case "clear-history":
        requestClearHistory().catch(handleActionError);
        break;
      case "clear-gong-data":
        requestClearGongData().catch(handleActionError);
        break;
      case "filter-review": {
        const filter = target.getAttribute("data-filter");
        if (filter) setReviewFilter(filter);
        break;
      }
      case "load-more-history":
        ui.historyLimit += 20;
        renderRoute({ preserveScroll: true });
        break;
      case "sl-switch-view":
        switchSlView(target.getAttribute("data-view"), target.getAttribute("data-return") === "1");
        break;
      case "sl-jump-material":
        jumpSlMaterial(target.getAttribute("data-material-id"), target.getAttribute("data-qid"));
        break;
      case "sl-jump-question":
        jumpSlQuestion(target.getAttribute("data-qid"));
        break;
      case "sl-toggle-template":
        toggleSlTemplate(target.getAttribute("data-qid"));
        break;
      case "sl-toggle-done":
        toggleSlDone(target.getAttribute("data-qid"));
        break;
      default:
        break;
    }
  }

  function handleActionError(err) {
    console.error("操作失败", err);
    toast("操作没有完成，请稍后重试。", "error");
  }

  /* ------------------------------------------------------------------ *
   * 考试与练习动作
   * ------------------------------------------------------------------ */

  async function requestStartExam(paperId, restart) {
    const paper = catalog.paperById.get(paperId);
    if (!paper) return;
    if (examSubmitting) return;
    if (!restart && store.activeExam && store.activeExam.paperId === paper.id) {
      navigate("exam");
      return;
    }
    const activeOther = store.activeExam && store.activeExam.paperId !== paper.id;
    const activeSame = store.activeExam && store.activeExam.paperId === paper.id;
    const otherTitle = activeOther && catalog.paperById.get(store.activeExam.paperId)
      ? catalog.paperById.get(store.activeExam.paperId).title
      : "其他套卷";
    const warning = activeSame
      ? '<p class="yk-modal-warn">重新开始会清除这场考试当前的全部作答。</p>'
      : (activeOther ? '<p class="yk-modal-warn">你还有未交卷的《' + esc(otherTitle) + "》，开始本卷会替换该进度。</p>" : "");
    const confirmed = await openDialog({
      kicker: activeSame ? "重新开始" : "开始考试",
      title: paper.title,
      messageHtml: '<p class="yk-modal-intro">本卷共 <strong>' + paper.questions.length + "</strong> 题，限时 <strong>" + paper.minutes + "</strong> 分钟。</p>" +
        '<ul class="yk-modal-list"><li>开始后立即计时，时间到自动交卷</li><li>中途退出后计时不会暂停</li><li>每题自动保存，可关闭应用后再继续</li></ul>' +
        warning,
      confirmText: "开始计时",
      cancelText: "稍后再说",
      tone: (activeSame || activeOther) ? "danger" : "primary"
    });
    if (!confirmed) return;
    const now = Date.now();
    store.activeExam = {
      paperId: paper.id,
      startedAt: now,
      endAt: now + paper.minutes * 60 * 1000,
      current: 0,
      answers: {}
    };
    saveProgress();
    lastAutoSubmitAttempt = 0;
    navigate("exam");
  }

  async function requestExitExam() {
    closeAnswerSheet(true);
    const confirmed = await openDialog({
      kicker: "离开考场",
      title: "保存并退出本次考试？",
      messageHtml: '<p class="yk-modal-intro">当前作答会自动保存，你可以从首页或套卷页继续。考试计时不会暂停。</p><p class="yk-modal-muted">倒计时仍在继续，请留意剩余时间。</p>',
      confirmText: "保存并退出",
      cancelText: "继续答题"
    });
    if (confirmed) {
      navigate("home");
    }
  }

  function chooseExamOption(index) {
    const paper = paperForActiveExam();
    const exam = store.activeExam;
    if (!paper || !exam || examSubmitting) return;
    const question = paper.questions[exam.current];
    if (!question) return;
    if (!Number.isInteger(index) || index < 0 || index >= question.options.length) return;
    exam.answers[question.id] = index;
    saveProgress();

    const card = document.querySelector(".g-question-card--exam");
    if (!card) return;
    card.querySelectorAll(".g-option[data-action='choose-exam']").forEach(function (option) {
      const optionIndex = Number(option.getAttribute("data-index"));
      const isSelected = optionIndex === index;
      option.classList.toggle("is-selected", isSelected);
      option.setAttribute("aria-pressed", String(isSelected));
      const state = option.querySelector(".g-option-mark");
      if (state) state.innerHTML = isSelected ? icon("check") : "";
    });
    const answered = activeExamAnsweredCount(exam, paper);
    const unanswered = paper.questions.length - answered;
    document.querySelectorAll(".js-answered-count").forEach(function (el) { el.textContent = String(answered); });
    document.querySelectorAll(".js-sheet-unanswered").forEach(function (el) { el.textContent = unanswered + " 未答"; });
    const skipHint = document.querySelector("[data-skip-hint]");
    if (skipHint) skipHint.textContent = "已选择 " + letterFor(index) + "，可继续修改。";
  }

  function moveExamQuestion(delta) {
    const exam = store.activeExam;
    const paper = paperForActiveExam();
    if (!exam || !paper) return;
    const current = clamp(exam.current, 0, paper.questions.length - 1);
    if (delta > 0 && current >= paper.questions.length - 1) {
      requestSubmitExam().catch(handleActionError);
      return;
    }
    const target = current + delta;
    if (target < 0 || target >= paper.questions.length) return;
    exam.current = target;
    saveProgress();
    renderRoute();
  }

  function jumpToExamQuestion(index) {
    const exam = store.activeExam;
    const paper = paperForActiveExam();
    if (!exam || !paper) return;
    if (!Number.isInteger(index) || index < 0 || index >= paper.questions.length) return;
    exam.current = index;
    saveProgress();
    closeAnswerSheet(true);
    renderRoute();
  }

  async function requestSubmitExam() {
    const exam = store.activeExam;
    const paper = paperForActiveExam();
    if (!exam || !paper || examSubmitting) return;
    closeAnswerSheet(true);
    closeImagePreview();
    const answered = activeExamAnsweredCount(exam, paper);
    const left = paper.questions.length - answered;
    const confirmed = await openDialog({
      kicker: "交卷确认",
      title: left > 0 ? "还有题目未完成" : "确认交卷？",
      messageHtml: '<p class="yk-modal-intro">已答 <strong>' + answered + "</strong> / " + paper.questions.length + " 题。" +
        (left > 0 ? "还有 <strong>" + left + "</strong> 题未作答，未答题目将按错误计入练习得分。" : "全部题目已作答。") +
        '</p><p class="yk-modal-muted">交卷后不能再修改答案，但可以逐题查看解析。</p>',
      confirmText: "确认交卷",
      cancelText: "继续检查",
      tone: left > 0 ? "danger" : "primary"
    });
    if (!confirmed) return;
    const record = finalizeActiveExam(false, { quiet: true });
    if (record) {
      toast("交卷成功，成绩已保存。", "success");
      navigate("result/" + record.id, { replace: true });
    }
  }

  function selectPracticeSize(size) {
    if (currentRoute.name !== "module") return;
    const module = catalog.moduleByKey.get(currentRoute.parts[0]);
    if (!module) return;
    if (size !== 10 && size !== 20 && size !== 0) return;
    ui.practiceSizes[module.key] = size;
    const actual = actualPracticeCount(module, size);
    document.querySelectorAll(".g-size-opt").forEach(function (button) {
      const selected = Number(button.getAttribute("data-size")) === size;
      button.classList.toggle("is-selected", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
    const countEl = document.querySelector(".js-begin-count");
    if (countEl) countEl.textContent = String(actual);
    const noteEl = document.querySelector(".js-size-note");
    if (noteEl) noteEl.textContent = practiceSizeNote(module, size);
  }

  async function requestStartPractice(moduleKey) {
    const module = catalog.moduleByKey.get(moduleKey);
    if (!module) return;
    const requested = getRequestedPracticeSize(module);
    const count = actualPracticeCount(module, requested);
    if (!count) {
      toast("这个模块暂时没有可练习的题目。", "info");
      return;
    }
    if (store.activePractice) {
      const same = store.activePractice.sectionKey === module.key;
      const confirmed = await openDialog({
        kicker: same ? "重新开始" : "替换练习",
        title: "开始一组新的分类练习？",
        messageHtml: '<p class="yk-modal-intro">你有一组未完成的《' + esc(store.activePractice.sectionName) + "》练习，已答 " +
          store.activePractice.answers.filter(function (value) { return value !== null; }).length +
          " / " + store.activePractice.items.length + ' 题。</p><p class="yk-modal-warn">开始新练习会清除这组未完成进度。</p>',
        confirmText: "开始新练习",
        cancelText: "取消",
        tone: "danger"
      });
      if (!confirmed) return;
    }
    startNewPractice(module, count);
  }

  function startNewPractice(module, count) {
    const shuffled = module.questions.slice();
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const temp = shuffled[i];
      shuffled[i] = shuffled[j];
      shuffled[j] = temp;
    }
    const selected = shuffled.slice(0, count);
    store.activePractice = {
      sectionKey: module.key,
      sectionName: module.name,
      target: count,
      items: selected.map(function (q) { return [q.paperId, q.id]; }),
      answers: selected.map(function () { return null; }),
      index: 0,
      startedAt: Date.now()
    };
    saveProgress();
    navigate("practice");
  }

  function choosePracticeOption(index) {
    const practice = store.activePractice;
    if (!practice || practiceSubmitting) return;
    const item = activePracticeItem(practice.index);
    if (!item) return;
    if (practice.answers[practice.index] !== null) return;
    const question = item.question;
    if (!Number.isInteger(index) || index < 0 || index >= question.options.length) return;
    practice.answers[practice.index] = index;
    saveProgress();
    renderRoute();
    setTimeout(function () {
      const feedback = document.querySelector(".js-feedback");
      if (feedback && typeof feedback.scrollIntoView === "function") {
        try { feedback.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (err) { /* noop */ }
      }
    }, 60);
  }

  function handleNextPractice() {
    const practice = store.activePractice;
    if (!practice) return;
    if (practice.answers[practice.index] == null) return;
    if (practice.index >= practice.items.length - 1) {
      finishActivePractice().catch(handleActionError);
      return;
    }
    practice.index += 1;
    saveProgress();
    renderRoute();
  }

  async function requestExitPractice() {
    const confirmed = await openDialog({
      kicker: "暂时离开",
      title: "退出这组分类练习？",
      messageHtml: '<p class="yk-modal-intro">已作答的题目和当前进度会自动保存，下次可从分类页继续。</p>',
      confirmText: "保存并退出",
      cancelText: "继续练习"
    });
    if (confirmed) {
      navigate("bank/xingce/category");
    }
  }

  async function requestClearHistory() {
    const confirmed = await openDialog({
      kicker: "清空记录",
      title: "清空行测成绩记录？",
      messageHtml: '<p class="yk-modal-intro">行测历史成绩与累计模块正确率将一并清空。</p><p class="yk-modal-warn">此操作无法撤销。未交卷的考试进度、申论草稿与已练记录不受影响。</p>',
      confirmText: "确认清空",
      cancelText: "取消",
      tone: "danger"
    });
    if (!confirmed) return;
    if (!saveHistory([])) return;
    store.history = [];
    store.stats = defaultStats();
    if (!saveProgress()) {
      console.warn("历史记录已清空，但统计数据写入失败。");
    }
    ui.historyLimit = 20;
    toast("成绩记录已清空，申论草稿与已练记录已保留。", "success");
    renderRoute();
  }

  async function requestClearGongData() {
    const confirmed = await openDialog({
      kicker: "清空数据",
      title: "清空考公方向全部数据？",
      messageHtml: '<p class="yk-modal-intro">将清除考公方向的行测未交卷进度、分类练习进度、成绩记录，以及申论草稿、模板展开与已练记录。</p><p class="yk-modal-warn">此操作无法撤销。考研方向的数据与当前学习方向设置不受影响。</p>',
      confirmText: "确认清空",
      cancelText: "取消",
      tone: "danger"
    });
    if (!confirmed) return;
    let ok = true;
    store.activeExam = null;
    store.activePractice = null;
    store.stats = defaultStats();
    store.history = [];
    ui.practiceSizes = Object.create(null);
    ui.historyLimit = 20;
    ui.reviewFilter = "all";
    ui.slPaperId = null;
    ui.slView = "materials";
    ui.slReturnQ = null;
    ui.slPendingScroll = null;
    if (!saveProgress()) ok = false;
    if (!saveHistory([])) ok = false;
    slState = defaultShenlunState();
    slSavePending = false;
    if (slSaveHandle) { clearTimeout(slSaveHandle); slSaveHandle = null; }
    if (!persistShenlun()) ok = false;
    if (!ok) {
      toast("部分数据未能写入本机存储，请检查存储空间。", "error", 3600);
      return;
    }
    toast("考公方向数据已清空，考研数据不受影响。", "success");
    renderRoute();
  }

  function setReviewFilter(filter) {
    if (currentRoute.name !== "result") return;
    const record = recordById(currentRoute.parts[0]);
    if (!record) return;
    if (["all", "wrong", "unanswered", "pending"].indexOf(filter) < 0) return;
    ui.reviewFilter = filter;
    const region = document.getElementById("review-region");
    if (!region) return;
    region.innerHTML = renderReviewRegion(record);
    enhanceRichContent(region);
  }

  /* ------------------------------------------------------------------ *
   * 对外接口（壳调用）
   * ------------------------------------------------------------------ */

  window.YKGONG = {
    render: render,
    afterRender: afterRender,
    leave: leave,
    storageKeys: {
      progress: STORAGE.progress,
      history: STORAGE.history,
      shenlun: STORAGE.shenlun,
      legacyMarker: STORAGE.legacyMarker
    }
  };
})();
