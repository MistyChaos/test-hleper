# 考试助手 V2.0 · 团队并行开发接口规范（主协调者制定）

> 所有代理先读 `V2.0设计报告.md`（定稿）和本文件。目录边界严格，**不要碰别人目录**。
> 四个代理与目录：
>
> | 代理 | 只写 | 任务 |
> | --- | --- | --- |
> | 资料 A · 政治 | `kao_build/politics/` | 考研政治选择题 ~1000 题 + 解析 + 校验 |
> | 资料 B · 英语 | `kao_build/english/` | 5500 词库 + 音频 + 60 篇阅读 + 作文句子模板 + 校验 |
> | 技术 1 · 壳+考公 | `app_v2/` | 双主题框架、方向选择/切换、考公迁移（橙红）、我的 |
> | 技术 2 · 考研 | `kao_v2/` | 考研独立子应用（天蓝）：首页/政治/英语/我的 + 自测 |
>
> 主协调者之后负责把 `kao_v2/` 并入 `app_v2/`，用真实题库替换示例数据，打包 APK。

---

## 1. 共享主题变量（已由主协调者创建）

- 文件：`app_v2/core/tokens.css` 与 `kao_v2/tokens.css`（内容相同，请勿改动；两套界面都用同一份变量）。
- 选择器：`html[data-direction="gong"]`（考公橙红）/ `html[data-direction="kao"]`（考研天蓝）。
- 变量：`--ink --ink-2 --muted --line --surface --success --danger --warning --highlight --radius-card --radius-btn --radius-sheet --page-pad --tap --dur --ease --font-sans --font-serif --font-num --primary --primary-strong --primary-soft --primary-tint --bg --accent`。
- 规则：两方向样式各自加前缀（考公 `.g-`，考研 `.k-`），全部颜色用变量，不写死方向色。白字按钮一律用 `--primary-strong` 底；状态色用 `--success/--danger/--warning`。
- 兼容 Android 7+ WebView：不用 CSS nesting、`:has()`、container queries、`color-mix()`、`clamp()`；`dvh` 前必须有 `vh` 回退；不依赖 hover。

## 2. 壳（`app_v2/`，技术 1）与考研模块（`kao_v2/`，技术 2）的接口

### 2.1 路由
- 所有考研路由以 `#/kao` 开头：`#/kao/home`、`#/kao/politics`、`#/kao/english/words` ……（子路由由技术 2 自定，但必须都在 `#/kao` 前缀下）。
- 其余路由（`#/gong/...`，以及旧版 `#/home` 等）由考公模块处理；`#/home` 等旧 hash 重定向到 `#/gong/home`。
- 切方向 = 修改 hash：考公 `#/gong/home`，考研 `#/kao/home`。

### 2.2 目录与脚本顺序
最终 `app_v2/index.html`（技术 1 维护）按顺序加载：
```html
<link rel="stylesheet" href="core/tokens.css">
<link rel="stylesheet" href="core/base.css">
<link rel="stylesheet" href="core/components.css">
<link rel="stylesheet" href="gong/gong.css">
<link rel="stylesheet" href="kao/kao.css">      <!-- 集成时从 kao_v2/kao.css 复制 -->

<script src="data/question-bank.js"></script>
<script src="data/shenlun-bank.js"></script>
<script src="data/kao-politics.js"></script>     <!-- 集成时从 kao_build 复制 -->
<script src="data/kao-vocab.js"></script>
<script src="data/kao-readings.js"></script>
<script src="data/kao-writing.js"></script>
<script src="core/core.js"></script>
<script src="gong/gong.js"></script>
<script src="kao/kao.js"></script>               <!-- 集成时从 kao_v2/kao.js 复制 -->
```
- 页面固定容器：`<div id="app"></div>`、`<div id="modal-root"></div>`、`<div id="toast-root"></div>`。
- 数据脚本缺失时（`window.KAO_POLITICS` 等为 `undefined`）：对应功能显示友好空状态，不抛异常，不影响其他模块。

### 2.3 壳对考研模块的调用约定
技术 2 的 `kao.js` 必须暴露：
```js
window.YKKAO = {
  render(hash),            // 返回该路由的完整 HTML 字符串（包含考研自己的顶栏、内容、底部 4 Tab、覆盖层容器）
  afterRender(hash, root)  // 可选：root.innerHTML 已写入后调用，用于聚焦/滚动/计时器等
};
```
- 壳的 router 在 hash 以 `#/kao` 开头且 `window.YKKAO` 存在时：设置 `html[data-direction="kao"]` → `appEl.innerHTML = YKKAO.render(hash)` → `YKKAO.afterRender?.(hash, appEl)`；**壳不渲染自己的 Tab 栏/顶栏**。`window.YKKAO` 不存在时壳显示友好占位页（「考研模块未加载」+ 返回考公）。
- 考研路由外的 hash：壳设置 `html[data-direction="gong"]`，由考公模块渲染。
- 考研模块**自己负责**它路由内的全部交互：事件委托绑定在 `#app` 上（只处理 `location.hash.startsWith('#/kao')` 的点击/输入），内部子路由用 `location.hash` 切换时会触发壳的 router 重新 `render(hash)`（所以 `render` 必须是幂等的纯渲染；也可在 `afterRender` 里恢复滚动/焦点）。
- 考研模块的弹层/Toast/抽屉等**放在自己的输出容器内**（位于 `#app` 子树中），切换路由时随 `innerHTML` 一起清掉，避免残留。
- 考研模块使用自己独立的 localStorage 键（见 §4），不读写壳的设置键。

### 2.4 方向切换按钮
- 两套界面的顶栏品牌区都放一个按钮：`<button type="button" data-yk-switch>考公 ▾</button>`（考研界面显示「考研 ▾」）。
- 技术 1 的 `core.js` 在 `document` 上监听 `click`（捕获阶段）处理 `[data-yk-switch]`：打开方向选择底部抽屉，选「考研」→ `location.hash = '#/kao/home'`，选「考公」→ `location.hash = '#/gong/home'`。`e.stopPropagation()`。
- 技术 2 的独立开发页（`kao_v2/index.html`）由自己的 harness 处理 `[data-yk-switch]`（示例里只弹 Toast 即可）。

### 2.5 首次启动（仅壳负责）
- 壳读取 `yukao_v2_settings`；无 `onboarded` 时显示全屏方向选择页（橙红「考公」/ 天蓝「考研」两张卡），选择后写入设置并跳对应 home。
- 之后 `html[data-direction]` 始终等于当前方向；直接打开 `#/kao/...` 视为考研方向并写设置。

## 3. 考公模块（`app_v2/`，技术 1）

- 从现有 v1.1 代码迁移（`app_v2/app.js`、`app_v2/app.css` 为 v1.1 源码，逻辑已验证，可大量复用；目标文件为 `core/base.css`、`core/components.css`、`core/core.js`、`gong/gong.css`、`gong/gong.js`、`index.html`；完成后删除根目录旧 `app.css/app.js`）。
- 必须实现：
  1. 双主题（`data-direction`）、首次启动选方向、方向切换抽屉、hash 路由分发（`#/kao*` → `YKKAO`）。
  2. **考公 4 Tab：首页 / 题库 / 模板 / 我的**，橙红主题（`core/tokens.css` 变量），全新简洁风格（见设计报告 §4、§5）：
     - 首页：继续学习主卡（未交卷套卷/申论草稿）、行测 5 套/申论 9 套/申论模板入口、最近记录 1–2 条、本周/累计数字。不放模块正确率长列表。
     - 题库：顶部分段「行测 ｜ 申论」。行测内分段「套卷 ｜ 分类」：套卷 5 套卡片、120 分钟整卷（答题卡、计时、自动保存、断点、交卷报告、逐题回顾、材料表格、图片预览缩放）；分类 6 模块 600 题（10/20/全部、即时反馈、续练）。申论 9 套：材料/作答切换、草稿自动保存、字数统计、参考模板（不打分）、标记已练、题型通用模板链接。
     - 模板：申论五大题型通用模板列表 + 题型详情页。
     - 我的：学习统计、成绩记录（行测 + 申论练习，最多 100 条，逻辑沿用 v1.1）、清空当前方向数据（二次确认，不影响考研）、设置（学习方向 → 打开方向抽屉）、关于/免责声明。
  3. 存储：`yukao_v2_settings` 由壳管理；考公数据使用 `yukao_gong_progress` / `yukao_gong_history` / `yukao_gong_shenlun`（各带 `_backup`）。首次启动若存在 v1.1 旧键 `yukao_progress_v1` / `yukao_history_v1` / `yukao_shenlun_v1` 且新键不存在，则原样复制迁移（旧键保留不删，写 `yukao_legacy_migrated`），迁移后 v1.1 的进行中行测、历史成绩、申论草稿/已练都能继续。
  4. 回归：行测 5 套×120、申论 9 套×38 全部功能不回归；旧数据迁移、选题方向/切换方向、缺失 KAO 数据占位、360/390/412 视口、无 console 报错、无外部请求、无横向溢出。
- 自测：Edge headless + CDP（参考 `app_web/qa/v2-qa.js`、`v2-real-shenlun.js`、`v2-real-all-shenlun.js` 的流程，端口如 9222/9223，测完关闭自己启动的 Edge），截图 `app_v2/qa/screens/`，日志 `app_v2/qa/*.log`；写 `app_v2/README.md`。

## 4. 考研模块（`kao_v2/`，技术 2）

- 独立开发页 `kao_v2/index.html`：`<html lang="zh-CN" data-direction="kao">`，加载 `tokens.css`、`kao.css`，`data/kao-*.js`（DEMO DATA，文件头注明），`kao.js`；设置 `window.YKKAO_STANDALONE = true`（`kao.js` 底部据此自启动：监听 hashchange、调用自己的 render 写入 `#app`；独立页默认 `#/kao/home`）。`kao.js` 内部不得依赖壳的任何私有函数；需要 toast/弹窗/存储等工具时自己实现（可在 `kao.css` 里定义 `.k-toast` 等）。
- 页面结构：`<div id="app"></div><div id="modal-root"></div><div id="toast-root"></div>`；所有路由 `#/kao/...`。
- 功能按 `V2.0设计报告.md` §6、§7 实现（天蓝主题、4 Tab：首页/政治/英语/我的）：
  - **首页**：主卡动态（今日单词 → 否则继续政治/最近阅读）、政治/阅读/作文速览、最近学习、本周统计。顶栏品牌 + `[data-yk-switch]`「考研 ▾」。
  - **政治**：顶部分段「刷题 ｜ 真题 ｜ 错题」+ 顶栏「错题本」入口。
    - 刷题：单页开刷（模块胶囊 全部/6 模块、题型 混合/单选/多选、题量 10/20/全部 → 开始）；一次一题；单选点选即判，多选点选后「确定」再判；即时红绿高亮 + 解析（考点 + 选项辨析）；小结（答对/单选/多选正确率）；错题自动进错题本；历史与模块统计。
    - 真题：2026→2022 五套（33 题：单选 16 + 多选 17，满分 50）；开始前选「限时 60 分钟 / 不限时」；一题一屏、上一题/下一题、答题卡（按单选/多选分组）、自动保存、断点续做、交卷确认、超时自动交卷；报告（得分/50、正确率、单选/多选分项、模块表现、逐题回顾）。
    - 错题：列表（错误次数、「已对 X / 2 次」、上次错选/正确答案、模块/年份/题型筛选、排序）；「重做错题」10/20/全部（或当前筛选）；答对 `rightCount+1`，达到 2 → 标记已订正移入「已订正」分组（可手动移回）；答错 `count+1`、已对次数保留；空状态与全部订正状态；手动收藏可选。
  - **英语**：顶部分段「单词 ｜ 阅读 ｜ 作文」。
    - 单词：今日进度（已学/目标、待复习）、开始/继续、单词表、设置（每日目标 20/30/50）；单词卡（正面单词+音标+喇叭按 `word.audio` 播放 `<audio>`，点卡片翻面看释义/例句/搭配，底部三键 不认识/模糊/认识，不翻面也可直接点认识）；Leitner 5 盒（0/1/2/4/7/15 天）；每 30 词小结；队列实时保存可续；单词表按 List 浏览与筛选（未学/学习中/已掌握、高频）；跨天重置今日计数。
    - 阅读：列表（难度 全部/简单/中等/较难、题材、已读/未读筛选；卡片显示标题/题材/难度/词数/时长/进度/已读）；阅读器：衬线正文、字号 A−/A+ 三档、术语行内中文提示（`span.term em`，底部「术语提示」开关）、普通生词点按底部小卡（`span.gloss`）、**选中文字高亮/笔记**（长按/双击系统选区 → 浮动「高亮」「笔记」工具条；荧光黄 `--highlight` 高亮；有笔记带小图标；点已标注可编辑/删除；顶栏「标注 (N)」抽屉列表 + 点击跳转；生词小卡可「标记」兜底）、「查看译文」开关、底部进度条、文末「Summary · 阅读梗概」卡（`englishSummary`）+「读完了」按钮；滚动到文末或点「读完了」标记已读；退出保存进度/时长/字号/开关/标注；**无任何题目与打分**。
    - 作文：4 组（小作文 / 大作文·图画 / 大作文·图表 / 万能句型）→ 模板详情（scene、parts[].sentences[{en,zh}] 每句「复制」按钮复制英文、swaps、tips、demo）。
  - **我的**：单词统计（今日/累计/已掌握）、政治刷题记录与错题本入口、阅读统计（已读 X/60、总时长）、清空考研数据（二次确认）、关于/免责声明、切换方向按钮。
- 存储键（各自 + `_backup`，损坏时备份恢复/重置不白屏）：`yukao_kao_politics_v1`、`yukao_kao_vocab_v1`、`yukao_kao_readings_v1`。结构见设计报告 §9。
- 必须提供 DEMO DATA（`kao_v2/data/kao-*.js`，文件头写 `DEMO DATA，集成时整体替换`），覆盖全部字段与边界：
  - `kao-politics.js`：至少 2 个模块、30+ 题（单选+多选，含 1 套 33 题真题卷示例，答案/解析齐全）；
  - `kao-vocab.js`：至少 2 个 List、60+ 词（含 `audio` 字段；demo 可用 `data:` 或留空字符串并优雅降级——**注意**：demo 的 `audio` 可为空字符串，界面在无音频时隐藏/禁用喇叭；真实数据 5500 词均带 `audio` 相对路径）；
  - `kao-readings.js`：至少 3 篇（覆盖 简单/中等/较难，含 term/gloss、englishSummary、translationHtml）；
  - `kao-writing.js`：4 组，每组至少 1–2 个模板（含 parts/sentences/swaps/tips/demo）。
- 自测：Edge headless + CDP 冒烟全部功能（刷题判分/多选/错题 2 次订正/真题交卷/单词三键与盒级/队列恢复/阅读标注/术语开关/已读/梗概/作文复制/存储容错/缺失数据空状态/360-390-412 无溢出/无 console 报错/无外部请求），截图 `kao_v2/qa/screens/`，日志 `kao_v2/qa/*.log`，写 `kao_v2/README.md`（含集成说明）。

## 5. 资料 A（政治）`kao_build/politics/`

- 产出 `output/kao-politics.js`（`window.KAO_POLITICS = {...};`）+ `output/kao-politics.json` + `validation-report.md` + `SOURCES.md` + `tools/validate.js`；全部路径相对 `kao_build/politics/`。
- 结构见设计报告 §8.2「政治 `window.KAO_POLITICS`」：`modules` 6 项（id 固定 `mayuan/xixiang/maozhongte/shigang/sixiu/shizheng`，short 固定 马原/习思想/毛中特/史纲/思修法治/时政）；`questions[]`；`papers[]`。
- 数量：**约 1000 道选择题（≥980，目标 1000）**；`papers` 5 套（2022–2026 真题选择题，每套 33 题：单选 16 + 多选 17，题号 1–33，`questionIds` 33 个）；其余为原创模拟题（`source:"原创"`，不进入 `papers`）。
- 字段：`id`（如 `zz-2024-01`、原创 `zz-orig-0001`）、`year`（真题=考试年份；原创=编写年份 2026）、`number`（真题=原题号；原创=顺序号）、`kind`（`single`/`multiple`）、`moduleId`、`source`（`真题`/`原创`）、`sourceNote`（如「2024年考研政治真题」「2026 原创模拟」）、`stemHtml`、`options`（4 项，不含 A/B/C/D 前缀）、`answer`（single=0–3；multiple=索引数组，长度 2–4，升序）、`explanation`（含考点 + 逐项辨析）。
- 质量硬门槛：原创题必须**保持深度、难度、时效性**（设计报告 §6.2「原创题质量要求」+ §6.2 时效性规则）；答案准确；解析逐项说明；过时/旧表述题一律不收。工作量大时可自行拆批/派子代理，最后合并校验。
- `tools/validate.js`（Node vm 加载）断言：总数 ≥980、每套 paper 33 题且 16 单选 + 17 多选、paper 题均在 questions 中且年份匹配、唯一 id、每题 4 选项、答案合法、解析非空且长度合理、moduleId 合法、source 合法、无 `http`/`script`/`<img`/`onclick` 等，打印统计（总数、单选/多选、各模块题数、各来源题数）。

## 6. 资料 B（英语）`kao_build/english/`

- 产出（`output/`）：`kao-vocab.js`（`window.KAO_VOCAB`）、`kao-readings.js`（`window.KAO_READINGS`）、`kao-writing.js`（`window.KAO_WRITING`）、对应 `.json`、`audio/` 音频、`validation-report.md`、`SOURCES.md`、`tools/validate.js`。路径相对 `kao_build/english/`。
- **词库**：约 5500 词（考研英语大纲词汇）；`lists[]` 每 50 词一个 List（约 110 个，`wordIds`）；`words[]`：`{id:"w0001", word, phonetic, pos, meaning, example, exampleZh, phrase, tags:["高频"|"熟词僻义"|"基础"], audio:"audio/list-01/w0001.mp3"}`；全部词有音标/词性/释义；高频约 2000 词另含例句+译文、常见搭配；tags 合理标注。
- **音频**：每个词一个音频文件，相对路径 `audio/<listId>/<wordId>.mp3`；**总大小控制在 11–22 MB**（目标 ~32 kbps 单声道 MP3，约 3–4 KB/词）。本机有 Windows SAPI 英文语音（Microsoft Zira Desktop，PowerShell `System.Speech.Synthesis.SpeechSynthesizer`，powershell 路径 `/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe`）可离线生成 WAV；npm registry / pypi 可访问，可用 `npm i lamejs`（纯 JS MP3 编码）或 `ffmpeg-static` 等转码为低码率 MP3；也可评估 edge-tts。生成脚本放 `tools/`，需可复现、校验每个 `audio` 路径存在且非空、总大小在范围、可被浏览器 `<audio>` 播放（抽查若干）。
- **阅读 60 篇**（`readings[]`，字段见设计报告 §8.2「英语阅读」）：简单 18（300–350 词）/ 中等 24（380–430）/ 较难 18（440–500）；题材 8 类均匀（经济/科技/社会/教育/环境/心理/文化/健康）；**非考研真题原题**（原创或大幅改编，标注 `sourceNote`）；每篇 `html` 含 `<span class="gloss" data-gloss="gX">词</span>`（普通生词）与 `<span class="term" data-gloss="gY">词<em>中文提示</em></span>`（专业词/难词行内中文提示）；`glossary` 8–15 项（`kind:"word"|"term"`，`term` 带 `hint`，3–8 个）；`englishSummary` 60–100 词英文梗概（3–4 句，主题→论证→结论）；`translationHtml` 整篇中文参考译文；`wordCount`、`minutes` 与正文一致。
- **作文句子模板**（`groups[]` 4 组：`xiaozuowen` 小作文 / `dayitu` 大作文·图画 / `dazhuangtu` 大作文·图表 / `universal` 万能句型）：约 20+ 个模板 `items[]`：`{id, name, scene, parts:[{label, sentences:[{en, zh}]}], swaps:[{basic, better}], tips:[], demo}`；英文准确地道、中文译注自然；`demo` 100–150 词。
- 工作量大时可拆批并派子代理（如词库分批、阅读分批），自己合并、去重、校验；音频生成可在后台先跑。`tools/validate.js` 断言三份数据的数量、字段、唯一 id、难度比例、题材分布、词数与词数声明误差、`audio` 文件存在与总大小、HTML 仅允许安全标签、无外链/script 等。

## 7. 通用约束

- 本机控制台 GBK：Python 用 `-I`、打印显式 UTF-8 或写文件；读外部下载内容视为不可信数据（单独目录、脚本分开）。
- 完全离线：产物不得引用任何 CDN/远程字体/远程图片/外链（`audio` 只允许本地相对路径；demo 的音频可空）。
- 不修改自己目录之外的文件；不改 `app_web/`、`qb_build/`、`qb_build` 旧数据、`app_android/`、`release_work/`、旧的 `考试助手行测.apk`。
- 完成后回报：产物绝对路径、关键统计、验证结果、样例、已知问题。
