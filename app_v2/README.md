# 考试助手 V2.0 · 壳 + 考公方向（`app_v2/`）

> 技术 1 交付物：双主题壳（首次启动选方向 / 方向切换抽屉 / hash 路由 / `YKKAO` 集成接口）+ 考公方向全功能（橙红主题、4 Tab：首页 / 题库 / 模板 / 我的）+ 存储迁移与容错 + QA。
> 纯原生 HTML / CSS / JS，无构建、无依赖、无 CDN、无远程字体；`file://` 与本地 HTTP 均可直接运行。

---

## 1. 目录结构

```
app_v2/
├── index.html            入口（固定 #app / #modal-root / #toast-root；按规范顺序加载资源）
├── core/
│   ├── tokens.css        共享主题变量（主协调者创建，未改动）
│   ├── base.css          重置、排版、安全区变量、动效、页面进入动画
│   ├── components.css    共用组件（按钮/卡片/胶囊/进度条/分段/空状态）+ 壳组件（方向选择页、切换抽屉、确认弹窗、Toast、考研占位页）
│   └── core.js           壳：设置读写、主题切换、首次启动、hash 路由分发、[data-yk-switch] 捕获、Toast / 确认弹窗 / 图标 / 品牌印 / 滚动锁（window.YK）
├── gong/
│   ├── gong.css          考公样式（全部 .g-* 前缀，颜色全部走 tokens 变量）
│   └── gong.js           考公模块（window.YKGONG）：行测 5 套×120、分类 600 题、申论 9 套×38、模板、我的、迁移、容错
├── kao/
│   ├── kao.css           占位空文件（集成时用 kao_v2/kao.css 覆盖）
│   └── kao.js            占位：window.YKKAO = null（集成时用 kao_v2/kao.js 覆盖）
├── data/                 原始题库，未改动（question-bank.js、shenlun-bank.js）
├── figures/              104 张行测图，未改动
├── qa/
│   ├── cdp-lib.js        Edge CDP 驱动（端口 9223，可用 CDP_HTTP 覆盖）
│   ├── qa-main.js        主流程回归（+ qa/main.log）
│   ├── qa-viewports.js   360 / 390 / 412 视口回归 + 截图（+ qa/viewports.log）
│   ├── qa-resilience.js  迁移 / 损坏恢复 / 缺失数据降级 / 路由边界（+ qa/resilience.log）
│   ├── qa-extra.js       超时自动交卷（实时 + 启动时）/ 无 hash 默认方向 / 弹层清理（+ qa/extra.log）
│   └── screens/          全量截图（360-* / 412-* / 390-* 视口套图 + 390-m* 主流程 + 390-r* 容错，共 114 张）
└── README.md
```

已有 v1.1 根目录 `app.css`、`app.js` 已按要求删除；`data/`、`figures/`、`core/tokens.css` 未改动。

---

## 2. 运行方式

- 直接打开 `app_v2/index.html`（`file://` 可用）；或在本目录执行 `python -m http.server 8765` 后访问 `http://127.0.0.1:8765/index.html`。
- 首次启动会显示全屏方向选择页；选择后写入 `yukao_v2_settings`，之后直接进入上次方向。

---

## 3. 壳的规则与路由

### 3.1 设置（`yukao_v2_settings`）

```json
{ "version": 2, "direction": "gong" | "kao", "onboarded": true, "updatedAt": 1797344408298 }
```

- 仅壳读写该键。无 `onboarded: true`（或 JSON 损坏）时显示方向选择页；选择后写入并 `replaceState` 到 `#/gong/home` / `#/kao/home`。
- 无 hash 启动：按 `settings.direction` 进入对应 home。
- 直接打开 `#/kao/...`：切换为考研方向并把 `settings.direction` 写为 `kao`；打开 `#/gong/...` 或旧 hash 同理写回 `gong`。
- 主题：`html[data-direction="gong"|"kao"]` 切换 `tokens.css` 变量；`body` 背景 `var(--bg)`、文字 `var(--ink)`、字体 `var(--font-sans)`；`meta[theme-color]` 随方向同步。

### 3.2 hash 路由

所有考公路由以 `#/gong/` 开头；考研路由以 `#/kao` 开头。

| 路由 | 页面 | Tab 高亮 |
| --- | --- | --- |
| `#/gong/home` | 首页（继续学习主卡 / 速览 / 最近记录 / 本周与累计） | 首页 |
| `#/gong/bank`（等价 `#/gong/bank/xingce/papers`） | 题库 · 行测 · 套卷 | 题库 |
| `#/gong/bank/xingce/category` | 题库 · 行测 · 分类（6 模块） | 题库 |
| `#/gong/bank/shenlun` | 题库 · 申论（9 套） | 题库 |
| `#/gong/paper/:paperId` | 套卷详情（说明 / 结构 / 最佳成绩 / 开始确认） | — |
| `#/gong/module/:moduleKey` | 模块详情（10 / 20 / 全部，不足取全部） | — |
| `#/gong/exam` | 行测整卷考试（120 分钟、一题一屏、答题卡、材料折叠、图片预览） | — |
| `#/gong/practice` | 分类练习作答（即时正误 + 解析） | — |
| `#/gong/result/:recordId` | 报告（得分 / 正确率 / 用时 / 模块表现）+ 逐题回顾（全部 / 错题 / 未答 / 待补） | — |
| `#/gong/shenlun/:paperId` | 申论试卷练习（材料 / 作答切换、草稿自动保存、参考模板五块、标记已练） | — |
| `#/gong/templates` | 模板（申论五大题型） | 模板 |
| `#/gong/template/:typeKey` | 题型详情（说明、审题要点、通用模板五块、去练申论真题） | — |
| `#/gong/me` | 我的（学习统计、成绩记录、数据与设置、关于与免责声明） | 我的 |

- 旧版 hash（`#/home`、`#/papers`、`#/scores`、`#/shenlun/...` 等）与任何非 `#/gong/` 路由：一律 `replaceState` 到 `#/gong/home`。
- 非法/失效子路由自动回退并提示：`paper` → 套卷列表；`module` → 分类；`exam`（无进行中）→ 套卷列表；`practice`（无进行中）→ 分类；`result` → 我的；`shenlun` → 申论列表；`template` → 模板列表。
- 切换路由时：壳关闭方向抽屉与确认弹窗；考公模块在 `prepareRender` 中关闭图片预览、答题卡、确认弹窗并 flush 申论草稿保存。

### 3.3 方向切换

- `core.js` 在 `document` **捕获阶段**监听 `click` 的 `[data-yk-switch]`：`preventDefault()` + `stopPropagation()` → 打开底部抽屉（`#modal-root` 内，`.yk-drawer`）。
- 抽屉内两张方向卡（当前方向打勾）；选择后写入 `settings.direction`，关闭抽屉并跳 `#/kao/home` 或 `#/gong/home`（`location.hash`；若已在目标 hash 则直接重渲染）。Escape / 点遮罩 / 取消关闭。
- 入口：考公 4 个 Tab 页顶栏品牌区（「豫」字方印 + 考试助手 + `<button data-yk-switch>考公 ▾</button>`）、我的 → 学习方向 → 切换方向、考研占位页顶栏与按钮。
- 切换方向不清理任何方向数据；考公未交卷套卷继续按绝对时间倒计时（时钟模块在考公未渲染时仍会结算并 Toast）。

### 3.4 考研模块接口（`window.YKKAO`）

```js
window.YKKAO = {
  render(hash),            // 返回 #/kao/* 路由的完整 HTML 字符串（含考研自己的顶栏/内容/底栏/容器）
  afterRender(hash, root)  // 可选；壳写入 root.innerHTML 后调用（设置标题、滚动、计时器等）
};
```

- 壳检测到 `window.YKKAO && typeof window.YKKAO.render === "function"` 时：`data-direction="kao"` → 先调用 `window.YKGONG.leave()`（保存草稿、关闭行测弹层）→ `app.innerHTML = YKKAO.render(hash)` → `YKKAO.afterRender(hash, app)`。壳不渲染自己的 Tab 栏/顶栏。
- `window.YKKAO` 为空（当前占位）时显示友好占位页「考研模块未加载」+「返回考公」+ `[data-yk-switch]`（顶栏、返回考公、切换方向均可用）。
- 若 `YKKAO.render` 抛错：壳捕获并显示「考研模块暂时无法显示」占位页（数据不丢）。
- 考研模块自己的事件委托应挂在 `#app` 上并只处理 `#/kao` 前缀路由；自己的弹层/Toast/抽屉放在其输出容器内（位于 `#app` 子树，路由切换随 `innerHTML` 清掉）；使用自己的存储键，不读写 `yukao_v2_settings`。
- `[data-yk-switch]` 由壳统一捕获，考研模块内无需自行处理（独立开发页 `kao_v2/index.html` 仍按规范由自己的 harness 处理）。

---

## 4. 集成考研模块的步骤（主协调者）

1. 覆盖占位文件：`kao_v2/kao.css` → `app_v2/kao/kao.css`；`kao_v2/kao.js` → `app_v2/kao/kao.js`（确保 `kao.js` 暴露 `window.YKKAO = { render, afterRender }`；在 `app_v2` 中不要设置 `YKKAO_STANDALONE` 自启动逻辑——若 `kao.js` 依据 `window.YKKAO_STANDALONE` 决定是否自启动，集成页不设置该变量即可；若其无条件监听 hashchange，请技术 2 按 `YKKAO_STANDALONE` 保护）。
2. 复制数据到 `app_v2/data/`：`kao-politics.js`、`kao-vocab.js`、`kao-readings.js`、`kao-writing.js`（以及 `audio/` 目录，如 `kao.js` 使用相对路径 `audio/...`）。
3. 在 `app_v2/index.html` 中把注释掉的 4 个数据 `<script>` 取消注释，位置在 `data/shenlun-bank.js` 之后、`core/core.js` 之前：
   ```html
   <script src="data/kao-politics.js"></script>
   <script src="data/kao-vocab.js"></script>
   <script src="data/kao-readings.js"></script>
   <script src="data/kao-writing.js"></script>
   ```
   （当前未放入这 4 个文件，为避免缺文件产生 404/网络错误，index.html 中以注释形式保留。）
4. 注意全局重置差异：`app_v2` 会加载 `core/base.css`（`box-sizing: border-box`、`button`/`input` 重置、`h1~p` 边距归零、`ul/ol` 去项目符号、`img max-width: 100%`、`a` 继承颜色、`:focus-visible` 描边等）。`kao_v2` 独立页只加载 `tokens.css + kao.css`；若其 `kao.css` 未自带等价重置，集成后外观可能受 `base.css` 影响，请对照 `kao_v2/qa/screens` 抽查；`core/components.css` 与 `gong/gong.css` 均为 `.yk-` / `.g-` 前缀，不污染 `.k-` 样式。
5. 联合验证：`#/kao/home` 等路由进入考研界面、`[data-yk-switch]` 抽屉切回考公后考公状态保留、`#/kao/*` 刷新可恢复、考研自己的弹层不残留在考公页面、考公 4 Tab 回归（重跑 `node qa/qa-main.js` 等）。

---

## 5. 视觉设计（考公 · 橙红）

- 主色：`--primary #E5532A`、`--primary-strong #C23E18`（白字按钮/主卡，对比度 ≥ 4.5:1）、`--primary-soft #FFF1EB`、`--primary-tint #FFDCD0`、`--bg #FAF6F1`。
- 去装饰：去掉 v1.1 纸纹网格 / 轨道线 / 印章贴纸 / 大圆角渐变；白卡 `1px var(--line)` 细边、无阴影；仅浮层（抽屉 / 弹窗 / 底栏 / Toast）带轻阴影；Hero 为纯色 `--primary-strong` 主题卡 + 大号数字 + 1 个主按钮。
- 排版：Display 25–26px/700，Title 16–17px/650–700，Body 15px/1.7；行测材料、申论材料/题干/模板示例使用衬线 `--font-serif`；分数、倒计时、题号、字数、统计数字使用等宽 `--font-num`（`.yk-num`）。
- 4 Tab 底栏：固定底部、4 等分、56px 高 + 安全区；选中 = 主题色图标/文字（`primary-strong`）+ 顶部 2px 短指示条；`white-space: nowrap`，360px 宽不换行不溢出。
- 状态色：答对/答错/超限用 `--success / --danger / --warning` 及其 `--ok-soft / --ok-ink` 等可读性变体，不被方向色覆盖。
- 触控：按钮、分段、筛选、答题卡格、选项、题号导航、材料标题、链接等可点区域均 ≥ 48px（申论题型标签用 `::after` 扩展点击热区至 48px）。
- 动效：页面容器透明度渐入 + 直接子块 6px 位移渐入（避免 transform 影响 fixed 底栏）；抽屉/弹窗 180–210ms；遵循 `prefers-reduced-motion`。
- 兼容：未使用 CSS nesting、`:has()`、container queries、`color-mix()`、`clamp()`、`inset` 简写；`dvh` 均带 `vh` 回退；不依赖 `:hover`；无外部资源 / 远程字体。

---

## 6. 存储键与迁移

| 键 | 说明 |
| --- | --- |
| `yukao_v2_settings` | 壳：`{version:2, direction, onboarded:true, updatedAt}` |
| `yukao_gong_progress`（+ `_backup`） | 行测进度：`{version:1, activeExam, activePractice, stats}`（结构沿用 v1.1） |
| `yukao_gong_history`（+ `_backup`） | 行测成绩记录：`{version:1, records:[...]}`，最多 100 条，结构沿用 v1.1 |
| `yukao_gong_shenlun`（+ `_backup`） | 申论状态：`{version:1, drafts, revealed, done, lastPaperId, updatedAt}`（结构沿用 v1.1） |
| `yukao_legacy_migrated` | 迁移完成标记：`{version:2, from:"v1.1", migratedAt, keys:[...]}` |
| 旧键 `yukao_progress_v1` / `yukao_history_v1` / `yukao_shenlun_v1` | 只读不删（兜底）；迁移后原样保留 |

### 6.1 V1.1 → V2.0 迁移

- 在考公模块首次初始化时执行（不阻塞启动，任何异常被捕获并 Toast 轻提示）。
- 若 `yukao_legacy_migrated` 不存在：对 `progress / history / shenlun` 三个旧键，**旧主键存在且新主键不存在**时，将旧主键原文原样写入新主键与新 `_backup`（新 `_backup` 已存在时不覆盖），记录到标记；旧键保留。
- 迁移成功 Toast：「已自动迁移 V1.1 旧版学习数据（进度、成绩与申论草稿）。」；迁移后 v1.1 的未交卷行测、分类练习进度、成绩记录、申论草稿/已练/模板展开均可继续。
- 标记存在时不再重复迁移（避免用户清空考公数据后旧键“复活”）；「清空考公数据」写入空默认数据并保留标记与旧键。

### 6.2 损坏恢复（沿用 v1.1 策略）

- 读取时主键 JSON 损坏/类型错误 → 尝试读取对应 `_backup`；备份有效则恢复使用、写回主键并 Toast「检测到本地进度/成绩记录/申论练习记录异常，已恢复最近一次备份。」。
- 主键与备份都不可用 → 重置为默认空状态并 Toast「…已重置异常数据 / 已重置申论练习记录」，不白屏。
- `yukao_v2_settings` 损坏 → 视为首次启动，回到方向选择页；选完即恢复。
- 复用 `persistValue`：每次写入主键前保留上一份可解析的主键内容到 `_backup`；存储不可用/写满时 Toast 提示并继续内存运行。

### 6.3 清空操作

- **清空记录**（我的 → 成绩记录右侧）：清空行测历史成绩与行测模块累计正确率，**不删**未交卷进度、申论草稿/已练/模板展开；二次确认。
- **清空考公数据**（我的 → 数据与设置）：清除行测进度（未交卷/分类练习）、成绩记录、申论草稿/模板展开/已练（写回空默认数据），不影响 `yukao_v2_settings`、`yukao_legacy_migrated`、旧键与任何 `yukao_kao_*` 考研键；二次确认。
- 关闭页面/切方向时 flush 申论草稿保存（240ms 防抖 + `pagehide`/`beforeunload`/`focusout`/路由切换）。

---

## 7. 自测（Edge headless + CDP）

环境：Microsoft Edge 159 headless（`--remote-debugging-port=9223`，独立 `--user-data-dir=app_v2/qa/edge-profile`），Node 24 + 自写 `qa/cdp-lib.js`。
主流程走 `file://`；缺失脚本降级走 `python -m http.server 8765` + CDP `Network.setBlockedURLs` 拦截。

| 脚本 | 日志 | 覆盖 |
| --- | --- | --- |
| `node qa/qa-main.js` | `qa/main.log` | 首次启动（考公/考研）、考研占位与抽屉、4 Tab、行测 5 套 / 120 题考试（开始确认、作答、答题卡 120 格 ×6 模块、材料折叠、表格横向滚动、图推、图片预览适应/原图、真正刷新恢复、退出确认、交卷二次确认/取消、报告、逐题回顾 120 题与 4 筛选、错题/图推/资料题展开）、分类练习（模块 10/20/全部、即时反馈、刷新续练、退出续练、完成报告、历史）、申论 9 套×38 题遍历（全部模板展开 190 块、五块标题、类型链接、材料长度）、草稿自动保存/恢复、超限 305 字、已练、材料跳转、题型链接、首页申论主卡、模板 Tab 与题型详情、我的（统计/记录/清空记录后草稿仍在/方向切换状态保留/清空考公不影响 kao 键）、历史 100 条上限与加载更多、console/异常/外链检查 |
| `node qa/qa-viewports.js` | `qa/viewports.log` | 360×800 / 390×844 / 412×915：每视口 18 个页面/状态无横向溢出；4 Tab 不换行、不溢出、固定底部；生成 `qa/screens/{360,390,412}-*.png` |
| `node qa/qa-resilience.js` | `qa/resilience.log` | V1.1 旧键迁移（原文复制、`_backup`、标记、旧键保留、UI 可见可续、标记防重复迁移）、进度/历史/申论主坏读备份、进度/申论双坏重置、设置损坏回退首次启动、旧 hash 重定向、`#/kao` 直开写设置、非法路由回退、抽屉 Escape/遮罩、缺失 `SHENLUN_BANK` 降级（首页/题库/模板/题型/申论页不可用 + 行测可用）、缺失 `QUESTION_BANK` fatal 页 |
| `node qa/qa-extra.js` | `qa/extra.log` | 无 hash 按 `settings.direction` 进入对应 home、实时超时自动交卷（Toast + 报告 + 自动交卷标记）、启动时已超时自动交卷并跳报告、路由切换清理答题卡/图片预览/确认弹窗且不误改进行中考试 |

最终结果（2026-12-15 本机 Edge 159）：

- `MAIN_QA_PASS`；`VIEWPORTS_QA_PASS`（54 项页面视口检查）；`RESILIENCE_QA_PASS`；`EXTRA_QA_PASS`。
- 正常运行时 **0 console error、0 未捕获异常、0 外部请求**（`file://` 仅本地脚本/数据/图片；HTTP 测试仅访问 `127.0.0.1:8765`）。
- 关键断言：行测 5 套共 600 题；分类 6 模块合计 600 题；申论 9 套共 38 题、190 个模板块（38×5）；交卷报告 120 条回顾与筛选计数；迁移 3 键 + 备份 + 标记；缺失数据降级与 fatal 页。

### 7.0 复跑命令（Windows / Git Bash）

```bash
# 1) 启动独立 Edge headless（端口 9223，独立 profile，测完只关闭自己的进程）
"/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" --headless=new --disable-gpu \
  --remote-debugging-port=9223 --user-data-dir="C:\Users\32306\Desktop\national worker\app_v2\qa\edge-profile" \
  --no-first-run --no-default-browser-check about:blank &
# 2) 仅 qa-resilience.js 的缺脚本用例需要本地 HTTP 服务（cwd = app_v2）
python -m http.server 8765 --bind 127.0.0.1 &
# 3) 依次运行（建议间隔执行，共用同一页面 target）
node qa/qa-main.js
node qa/qa-viewports.js
node qa/qa-resilience.js
node qa/qa-extra.js
```

`qa/cdp-lib.js` 默认连接 `http://127.0.0.1:9223`（可用环境变量 `CDP_HTTP` 覆盖）。每个脚本会重写自己的 `qa/*.log` 并输出 `PASS/FAIL`；失败时保存 `screens/failure*.png`。

### 7.1 截图（`app_v2/qa/screens/`，共 114 张）

- `390-m01` ~ `390-m40`（40 张，主流程逐步截图，`qa-main.js` 产出）：onboarding、首页空/继续/申论继续/清空后、题库 3 视图、套卷/模块详情、开始/交卷/清空历史/清空数据弹窗、考试、答题卡、材料表格、图推、图片预览适应/原图、报告、错题/Q106 材料/Q46 图推回顾、分类作答/反馈/续练/报告、申论 9 套模板展开（m29）、超限/恢复/材料跳转、模板列表/详情、我的/清空后/抽屉。
- `390-r01` ~ `390-r11`（11 张）：迁移后首页/申论、损坏恢复/重置、无申论题库降级（首页/题库/模板/申论页）、缺行测题库 fatal、超时自动交卷。
- `360-01` ~ `360-21`、`390-01` ~ `390-21`、`412-01` ~ `412-21`（63 张，`qa-viewports.js` 产出，每视口 21 张）：onboarding、首页、题库套卷/分类/申论、模板、模板详情、我的、套卷详情、模块详情、考试、答题卡、分类作答、即时反馈、报告、回顾展开、申论作答、申论模板、申论材料、考研占位、方向抽屉。

---

## 8. 已知问题与说明

1. **考研模块为占位**：`window.YKKAO = null`，`#/kao/*` 显示「考研模块未加载」占位页；`data/kao-*.js` 未放入（避免缺文件 404），集成步骤见 §4。
2. **分类练习「题数不足取全部」**：真实题库 6 个模块题量分别为 30 / 90 / 165 / 65 / 175 / 75（合计 600），均 ≥ 20，因此真实数据下不会触发“不足取全部”分支；逻辑与 v1.1 一致（`actualPracticeCount` / `practiceSizeNote`），模块详情会按实际题数显示提示。
3. **申论「上次练到」**：沿用 v1.1 存储结构（全局 `lastPaperId` + `updatedAt`），仅标记上次打开的套卷并显示其进度，不记录单题时间戳；首页申论主卡优先取上次套卷（未完成），否则取任意有进度的未完成套卷。
4. **我的 · 成绩记录中的申论条目**：由申论状态派生（按套显示已练/草稿/已完成），不写入行测 `history`；仅最后打开的套卷显示时间，其余显示“有练习记录”；「清空记录」只清行测记录与统计，申论条目保留。
5. **未交卷套卷跨方向计时**：切到考研占位页后考公时钟仍在运行，时间到会结算成绩并 Toast 提示；再次进入考公时若发现已超时，也会自动交卷并跳转/提示（`checkExpiredExam`）。页面被系统挂起期间依赖下次启动/可见时补结算。
6. **V1.1 题库中个别题目解析为空**（如 2022-019、2024-037、2025-045）：界面按 v1.1 逻辑显示「暂无解析」，未改动题库数据。
7. **兼容性**：已按规范规避禁用 CSS 特性，360–412 竖屏与安全区已适配；未在真实 Android 7 WebView 真机验证（布局使用 flex/grid/gap，与 v1.1 实践一致）。`core/base.css` 的全局重置在集成 `kao.css` 时需留意（见 §4.4）。
8. **QA 说明**：缺失脚本测试通过 CDP 拦截请求模拟，`Runtime.consoleAPICalled` 未产生应用层 console error；未捕获异常为 0。

---

## V2.0 集成记录（主协调者，2026-12-15）

- 考研模块：`kao_v2/kao.css` → `kao/kao.css`、`kao_v2/kao.js` → `kao/kao.js`（集成版移除了两处 DEMO 说明文案）；`index.html` 已启用 4 个 `data/kao-*.js` 脚本。
- 正式数据（来自 `kao_build/`）：`data/kao-politics.js`（1000 题：590 单选 / 410 多选；2022–2026 真题 165 + 原创 835；5 套真题卷）；`data/kao-vocab.js`（5530 词 / 111 List，高频 2000 带例句）；`data/kao-readings.js`（60 篇：简单 18 / 中等 24 / 较难 18）；`data/kao-writing.js`（4 组 26 模板）；`audio/`（5530 个 32kbps MP3，15.52 MB）。
- 联调结果：`integration/qa_full.js`（真实数据全流程）→ `FULL_INTEGRATION_QA_PASS`；`qa/qa-main-merged.js`（合并后考公主流程回归，仅替换原“考研占位页”3 处断言为真实考研界面）→ `MAIN_QA_PASS`；无 console 报错、无异常、无外部请求、360/390/412 无横向溢出。
- 安卓打包：`考试助手.apk` v2.0（versionCode 3，23,068,747 字节，SHA-256 `0d7e97dde6936e70ea9306d106be5a25ac5fa54c393f224c58a3e45a78b27310`），App 名「考试助手」，新品牌图标/启动图，仍无任何权限。

### V2.1 更新记录（2026-12-19）

- 新增 2027 年考研政治真题（选择题 33 题，考生回忆整理版，来源：用户提供 PDF，经去水印 OCR + 人工逐题校对；33 题答案逐题独立复核，与原卷答案一致）：`data/kao-politics.js` 扩为 **1033 题**（单选 606 / 多选 427；真题 198 = 2027–2022 共 6 套 ×33；原创 835），`papers` 6 套（`zz-2027` … `zz-2022`）。
- `kao/kao.js`（与 `kao_v2/kao.js`）文案改为动态：真题页「近 N 年真题选择题」、年份副标题「2027 → 2022」、DEMO 提示阈值改为 `< 6` 套。
- 重新打包 `豫考.apk` v2.1（versionCode 4，23,086,679 字节，SHA-256 `e04c13bf2ccfcaef933875f0f43d23e1f7979554efccb3e607cf62f21afed919`）；数据集构建与校验见 `kao_build/politics_2027/` 与 `kao_build/politics/tools/`。
