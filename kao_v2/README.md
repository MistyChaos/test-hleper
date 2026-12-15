# 考试助手 V2.0 · 考研方向独立子应用（`kao_v2/`）

> 技术 2 · 考研界面代理交付物。天蓝主题（`html[data-direction="kao"]`），完全离线，无构建工具、无外部资源；可直接打开 `kao_v2/index.html` 独立运行，也可按 `V2_ARCH_SPEC.md` 并入 `app_v2/`。
> 当前数据为 **DEMO DATA**（`data/kao-*.js`，文件头已注明「集成时整体替换」），正式题库 / 词库 / 60 篇阅读 / 作文模板由资料代理产出后整体替换即可。

---

## 1. 目录结构

```
kao_v2/
├── index.html              独立开发页（lang=zh-CN、data-direction=kao、viewport 与 v1.1 一致；先设 YKKAO_STANDALONE=true 再加载 kao.js）
├── tokens.css              共享天蓝主题变量（主协调者创建，未改动）
├── kao.css                 考研全部样式（类名统一 .k- 前缀；颜色全部用 tokens.css 变量；Android 7+ WebView 安全写法）
├── kao.js                  考研全部逻辑（IIFE，暴露 window.YKKAO = { render, afterRender }；STANDALONE 时自启动）
├── data/
│   ├── kao-politics.js     DEMO：6 模块 + 36 道原创模拟题（每模块 6 题：4 单选 + 2 多选）+ 1 套 2026 示例卷（33 题：16 单选 + 17 多选，满分 50）
│   ├── kao-vocab.js        DEMO：2 个 List、64 词（w0001–w0064），全部字段齐全
│   ├── kao-readings.js     DEMO：6 篇（简单 2 / 中等 2 / 较难 2；题材 社会·健康·科技·经济·环境·心理）
│   └── kao-writing.js      DEMO：4 组（小作文 / 大作文·图画 / 大作文·图表 / 万能句型），共 6 个模板
├── qa/                     自测脚本、日志、截图（screens/ 54 张：360 / 390 / 412 三视口）
└── README.md
```

> 说明：`kao.css` 中一切组件样式均为 `.k-*` 前缀（仅 4 条全局基础规则：`box-sizing`、`html/body` margin 与 body 背景/字体、`[hidden]`、`button/a` 继承与点击高亮），不污染壳的 `.g-*` 样式；阅读正文内 `span.gloss` / `span.term` 为数据契约类名，样式作用域限定在 `.k-reader-body` 下，避免全局影响。

### 启动方式

- 直接双击 `kao_v2/index.html`（`file://` 可运行）；默认 hash `#/kao/home`，非 `#/kao` hash 自动回到 `#/kao/home`。
- 自测：Edge headless + CDP（端口 9222，独立 `--user-data-dir` 放 `qa/edge-profile`，测完已关闭并清理）。

---

## 2. 路由表（全部在 `#/kao` 前缀下）

| 路由 | 页面 | 顶栏 / Tab |
| --- | --- | --- |
| `#/kao/home` | 首页：动态主卡 → 速览 → 最近学习 → 本周 | 品牌顶栏 + 4 Tab（首页） |
| `#/kao/politics` | 别名 → `#/kao/politics/practice` | — |
| `#/kao/politics/practice` | 政治 · 刷题设置（模块 / 题型 / 题量 → 开始；有未完成练习时显示继续卡片） | 品牌顶栏（错题本角标）+ 分段 + Tab（政治） |
| `#/kao/politics/practice/quiz` | 专项刷题答题页（一次一题；即时判分 + 解析） | 沉浸式（返回退出确认） |
| `#/kao/politics/practice/result` | 专项刷题小结（答对 X/N、单选 / 多选正确率、重做错题 / 再来一组 / 返回） | 沉浸式 |
| `#/kao/politics/papers` | 政治 · 历年真题（2026→2022 卡片 + 考试记录） | 品牌顶栏 + 分段 + Tab（政治） |
| `#/kao/politics/exam` | 真题考试页（一题一屏 / 倒计时 / 答题卡 / 自动保存 / 断点续做 / 交卷） | 沉浸式 |
| `#/kao/politics/exam/report/{historyId}` | 真题报告（得分 / 正确率 / 单选多选分项 / 模块表现 / 33 题逐题回顾） | 沉浸式（返回真题列表） |
| `#/kao/politics/wrong` | 政治 · 错题本（待订正 / 已订正；模块 / 来源 / 题型筛选；重做 / 移回） | 品牌顶栏 + 分段 + Tab（政治） |
| `#/kao/politics/wrong/redo` | 错题重做答题页（复用刷题内核 + 订正进度提示） | 沉浸式 |
| `#/kao/politics/wrong/result` | 错题重做小结（本次新订正 / 仍待订正） | 沉浸式 |
| `#/kao/english` | 别名 → `#/kao/english/words` | — |
| `#/kao/english/words` | 英语 · 单词首页（今日进度 / 待复习 / 单词表 / 每日目标 20·30·50） | 品牌顶栏 + 分段 + Tab（英语） |
| `#/kao/english/words/study` | 单词学习（单词卡三键 / 阶段小结 / 今日完成 / 今日暂无任务） | 沉浸式 |
| `#/kao/english/words/list` | 单词表（按 List 分组；全部 / 未学 / 已掌握 / 高频筛选；点词详情 + 发音） | 沉浸式 |
| `#/kao/english/reading` | 英语 · 阅读列表（难度 / 题材 / 已读未读筛选） | 品牌顶栏 + 分段 + Tab（英语） |
| `#/kao/english/reader/{articleId}` | 阅读器（术语提示 / 查看译文 / 字号 A−A+ / 标注抽屉 / 选中高亮·笔记 / 生词小卡 / 梗概 / 读完了） | 沉浸式（独立双行阅读顶栏 + 底部工具条） |
| `#/kao/english/writing` | 英语 · 作文 4 组 | 品牌顶栏 + 分段 + Tab（英语） |
| `#/kao/english/writing/{groupId}` | 组内模板列表 | 沉浸式 |
| `#/kao/english/writing/{groupId}/{itemId}` | 模板详情（scene / parts + 复制 / swaps / tips / demo） | 沉浸式 |
| `#/kao/me` | 我的：统计 / 错题本入口 / 刷题记录 / 清空数据 / 设置 / 关于与免责声明 | 品牌顶栏 + Tab（我的） |
| 其他 `#/kao/...` | 「页面不存在」空状态 + 返回首页 | 品牌顶栏 + Tab |

Tab 栏只在 8 个一级页面显示（首页、政治-刷题/真题/错题、英语-单词/阅读/作文、我的）；其余为沉浸式子页，使用返回 / 退出按钮。

---

## 3. 存储键与容错

| 键 | 内容 |
| --- | --- |
| `yukao_kao_politics_v1`（+ `_backup`） | `practiceSel`、`practice`（进行中专项练习：`qids/index/answers/pending`）、`lastPracticeResult`、`redo`、`lastRedoResult`、`exam`（进行中真题：`paperId/mode/startedAt/deadlineAt/answers/index`）、`history[]`（practice / redo / exam，最多 120 条；exam 记录含 `details` 与 `modules` 用于报告回顾）、`wrong{ qid: {count,lastWrongAt,lastWrongChoice,rightCount,corrected,correctedAt} }`、`fav[]`（预留）、`stats{totalAnswered,totalCorrect,byModule}`、`daily{date:{answered,correct}}` |
| `yukao_kao_vocab_v1`（+ `_backup`） | `goal`（20/30/50）、`words{ id: {box(0–4), due(YYYY-MM-DD), seen, know, fuzzy, unknown, mastered, lastDay} }`、`today{date,newCount,reviewCount}`、`daily{date:{new,review}}`、`session{ queue[{id,type,repeat}], judged, chunk, stats, summary, totalPlanned, newPlanned, reviewPlanned }`（`summary` 为每 30 词阶段小结挂起状态）、`completedDate`、`lastSummary` |
| `yukao_kao_readings_v1`（+ `_backup`） | `read{ id: {progress(0–100), done, seconds, lastAt, doneAt} }`、`annotations{ id: [{id, para, start, end, text, note, createdAt}] }`、`fontSize`（0/1/2 = 15/17/19px）、`termHints`（默认 true）、`translationOpen`（默认 false）、`lastId`、`daily{date:{reads,seconds}}` |

- **写入**：主键与 `_backup` 同步写入（镜像）；普通写入 140ms 防抖，关键动作（判分、交卷、保存笔记、添加标注、完成学习等）立即落盘；路由切换、`pagehide`、`beforeunload`、`visibilitychange(hidden)` 时冲刷全部待写数据。
- **损坏恢复**：读取时主键 JSON 非法 → 尝试 `_backup`；备份有效则恢复主键并 Toast「数据已从备份恢复」；主键与备份均损坏 → 重置为默认值、写回主键与备份并 Toast「数据异常，已重置」。均不抛异常、不白屏。
- **清空考研数据**：二次确认后只删除所有 `yukao_kao_*` 键（含 `_backup`），不读写 `yukao_v2_settings`、`yukao_gong_*` 或其他任意键。
- 作文模板不写任何存储。

---

## 4. 功能实现要点

### 4.1 视觉与通用

- 天蓝主题：页面底 `--bg #F3F9FE`、主色 `--primary / --primary-strong` 渐变 Hero、白卡细边（`1px --line`）+ 几乎无阴影（仅固定底栏/弹层按设计带轻阴影）；大标题 `--accent` 深海军蓝；选中/标签用 `--primary-soft`；状态色固定用 `--success / --danger / --warning`。
- 品牌区：墨色「豫」方印（右下角主题色书签角）+「考试助手」+ `<button data-yk-switch>考研 ▾</button>`；独立页点击该按钮只弹 Toast「切换方向：请在完整版中操作」。
- 4 Tab 等宽不换行（≥48px 触控，顶部 2px 短指示条）；主按钮/选项/三键/卡片格等主要触控目标 ≥48px（部分小胶囊视觉 38–42px，用 `::after` 将可点区域扩展到 48px）。
- 弹层 / Toast / 选中工具条全部放在 `#app` 子树内 `.k-app > .k-layer` 中，随 `render` 重绘自动清空；自带 `toast / openCenter / openSheet / showConfirm`。
- 动效仅 180ms 页面 6px 淡入与 180ms 抽屉/Toast；支持 `prefers-reduced-motion`；不依赖 `hover`。
- 兼容：不使用 CSS nesting / `:has()` / container queries / `color-mix()` / `clamp()` / `inset` / flex `gap`；`dvh` 未使用（仅 `vh` 与 `env(safe-area-inset-bottom)` 回退）；无外部字体、图片、脚本请求。

### 4.2 首页 `#/kao/home`

- 动态主卡优先级：**今日单词（未完成 / 有待复习 / 有进行中队列）→ 未完成专项刷题 → 未完成真题 → 最近阅读 → 引导卡**（今日单词已完成时引导去政治刷题 / 英语阅读）。
- 速览 2×2：政治（累计题数 / 正确率 / 错题数）、英语阅读（已读 X/60 / 累计时长）、累计词汇（已学 / 已掌握 / 每日目标）、作文模板（组数 / 模板数）。
- 最近学习 1–2 条（合并政治历史、单词小结、阅读记录，按时间倒序）；本周统计：单词（新学 + 复习）、刷题（daily 累计作答，含重做与真题）、阅读（本周读完篇数），周起始为周一。
- 数据文件缺失时对应速览显示「— / 未加载」，不影响其他模块。

### 4.3 政治

- **专项刷题**：模块胶囊（全部 + 6 模块）、题型（混合 / 单选 / 多选）、题量（10 / 20 / 全部，不足取全部）；随机抽题；选择保存在 `practiceSel`。
- **答题页**：一题一屏；题头标签（模块 · 来源年份 · 题号 · 单选/多选 · 分值）；单选点选即判，多选方形多选框 + 「确定」判分；判后选项红/绿高亮（正确项绿框 ✓，错选项红框 ✕，其余淡化）并显示「正确答案 + 解析」；底部「下一题 / 查看结果（查看小结）」；中途退出弹确认框并保存队列，可从刷题首页 / 首页主卡续做；`pending` 多选暂存也持久化。
- **计分与收集**：单选 1 分、多选 2 分（全对才得分，少选 / 错选 0 分）；专项刷题与错题重做按“答对题数”统计（多选答对计 1 题），真题按分值计分（满分 50）。每次判分立即更新 `stats`（总题数、正确率、模块统计）与 `daily`；答错立即写入错题本（`count+1`、记录 `lastWrongAt / lastWrongChoice`，新错题 `rightCount:0`）。
- **错题本**：待订正 / 已订正两个分组；默认排序「错误次数多 → 最近答错」；支持模块 / 来源（真题·原创）/ 题型筛选；每行显示错误次数（×N）、标签、题干首行、「上次错选 X · 正确答案 Y」、订正进度「已对 X / 2 次」、单题「重做」。
  - 重做弹层：「重做范围」（筛选有效且收窄时出现：全部待订正 / 仅当前筛选）+ 数量 10 / 20 / 全部；随机顺序；复用刷题判分界面。
  - **答对**：`rightCount+1`；达到 2 → `corrected:true, correctedAt`，移入已订正分组；仅 1 次留在待订正并显示「已对 1 / 2 次」。**答错**：`count+1`、记录上次错选、`rightCount` 保留。重做小结显示「本次新订正 / 仍待订正」，结果计入 `history`（type `redo`）与模块 / 总统计。
  - 「已订正」可手动「移回错题本」。**约定**：手动移回时 `rightCount` 重置为 0、`corrected=false`（需重新累计 2 次）；已订正题若在普通刷题 / 真题中再次答错，同样重新打开（`corrected=false, rightCount=0, count+1`），保证“待订正”中的进度始终可解释。
  - 待订正为空且存在已订正 → 空状态「错题已全部订正」+「查看已订正」；完全没有错题 → 「还没有错题」+ 去刷题；筛选无结果 → 「当前筛选下没有错题」+ 清除筛选。
- **历年真题**：按年份倒序（DEMO 仅 1 套 2026 示例卷，附 DEMO 提示；正式数据 5 套自动排列）；卡片显示年份、33 题结构、满分 50、最好分、已考次数、进行中进度、开始 / 继续 / 重新开始 / 查看报告；下方「考试记录」。
  - 开始前选择「限时 60 分钟 / 不限时」；限时按绝对时间 `deadlineAt = startedAt + 60min` 计时，退出 / 刷新 / 切换后继续倒计时，到点自动交卷（报告页 Toast「考试时间到，已自动交卷」）；不限时只计用时。
  - 考试页：一题一屏、上一题 / 下一题（末题「去交卷」）、答题卡抽屉（按单选 1–16 / 多选 17–33 分组，已答 / 未答 / 当前，点号跳转）、答案即时保存、刷新恢复（含当前题号与已选）、退出确认、交卷二次确认、超时自动交卷；考试中不显示对错。
  - 报告：得分 X/50、正确率、用时 / 模式、单选 / 多选分项（题数、正确率）、模块表现条、逐题回顾（题干、你的答案、正确答案、解析）；未答不计入错题本，答错（含多选少选 / 错选）自动收集错题。历史记录可回看报告。
- 顶栏右侧「错题本」带待订正数量角标，点击直达错题分段。

### 4.4 英语 · 单词

- 每日目标 20 / 30 / 50（默认 30），修改即保存并 Toast，下一组任务生效；今日进度 = 今日新学 / 目标；待复习 = 已学未掌握且 `due <= 今天` 且今日尚未处理（`lastDay !== 今天`）。
- 今日队列 = 到期复习（优先，按 due 升序）→ 新词（最多 `目标 - 今日已学` 个未学词）。
- 单词卡：正面单词（32px 粗体；超长词自动缩为 27px）+ 音标 + 喇叭（仅 `word.audio` 非空时渲染 `<audio src>` 与按钮）+ 类型 / 标签；点击卡片（或键盘 Enter/Space）3D 翻面看词性释义、例句 + 译文、常见搭配、记忆盒；**不翻面也可直接点三键**。
- 音频：调用 `audio.play()`；为空不显示喇叭；播放失败（`error` 事件或 `play()` reject）→ 按钮禁用 + Toast「发音加载失败，已停用喇叭」。DEMO 中 w0001 / w0033 / w0034 为可播放 data URI 短音，w0003 为不存在的相对路径（降级用例），其余为空。
- 三键与 Leitner 5 盒（0–4 → 0 / 1 / 2 / 4 / 7 天）：**认识** 升一盒并 `due = 今天 + 间隔`；盒 4 再答对 → `mastered:true, due = 今天 + 15 天`，不再进入日常队列；**模糊** 留在当前盒、`due = 今天`，本轮稍后再现；**不认识** 回到盒 0、`due = 今天`，本轮重刷。同一词在本轮最多重现一次（`repeat` 标记），避免死循环；`lastDay` 记录最近学习日。
- 每 30 词阶段小结（认识 / 模糊 / 不认识 + 剩余词数，可继续）；全部完成显示今日小结（新学 / 复习 / 三键计数）；今日无任务显示「今日暂无任务」。
- 队列、已答、`visited`、阶段小结挂起状态实时保存（立即写），刷新 / 退出续做；跨天（本地日期变化）自动重置 `today.newCount / reviewCount`、清理过期 `session / completedDate`，到期词重新进入复习队列。
- 单词表：按 List 分组；筛选「全部 / 未学 / 已掌握 / 高频」（附计数）；每行单词 + 音标 + 释义 + 状态（未学灰 / 学习中主题色 / 已掌握绿）；点行弹底部详情卡（大字、音标、发音、状态、标签、释义、例句、搭配、记忆盒与三键计数）。

### 4.5 英语 · 阅读

- 列表：难度（全部 / 简单 / 中等 / 较难）、题材（全部 + 数据内题材，横向滚动 chip）、状态（全部 / 已读 / 未读）联合筛选；卡片显示题材 / 难度 / 已读 ✓、标题（衬线，两行截断）、词数 · 时长、进度 / 已读、进度条。
- 阅读器：衬线正文 17px / 1.9（A−/A+ 三档 15 / 17 / 19px，禁用边界按钮，持久化）；术语提示开关默认开（CSS 隐藏 `.term em`，不改 DOM 文本与偏移）；查看译文开关（默认关，持久化）；底部固定工具条含 3px 进度条与百分比。
- `span.gloss` 点按弹底部生词卡（单词、音标、释义、「生词」标签、「标记」/「查看标注」、关闭）；`span.term` 同样弹卡并带「术语」标签与行内提示说明。
- **标注**（定位 = 段落序号 + 段内基础字符偏移，基础文本不含 `term` 内 `<em>` 提示文字，因此开关术语提示不影响偏移）：
  - 选区：`selectionchange`（防抖 60ms）+ `mouseup` / `touchend` 处理系统选区；选区附近浮出深色胶囊「高亮 / 笔记 / 取消」（按钮 `mousedown/touchstart` 阻止默认以保留选区，位置自动上下翻转并钳制在视口内）。跨段落选区提示「请在同一段落内选择文字」。
  - 高亮：添加 `{id, para, start, end, text, note:"", createdAt}`，以 `--highlight` 荧光黄 `<mark class="k-anno">` 渲染；笔记：弹底部输入框（`maxlength=200` + 输入截断 + 实时计数），保存后同一高亮带 `.has-note`（`::after` 显示 ✎ 小图标）。
  - 渲染：每次渲染按当前段落偏移重建包裹，不修改原文；同段多标注按偏移排序，重叠区间合并为一个 `<mark>`（`data-anno` 携带全部重叠 id）；跨生词 / 术语 span 时自然分段为多个 `<mark>`。
  - 点已有高亮弹标注小卡（原文摘录、笔记 / 暂无笔记、时间、段落，编辑笔记 / 删除标注）；删除即时重绘。
  - 顶栏「标注 (N)」打开底部抽屉：原文摘要 + 笔记 + 时间；点条目收起抽屉并滚动定位到对应高亮（闪烁 1.6s）；空状态提示长按 / 双击选中文字高亮或写笔记（另可点生词卡片「标记」兜底）。
  - 标注随 `yukao_kao_readings_v1` 即时保存，刷新恢复。
- 文末「SUMMARY · 阅读梗概」卡（英文梗概 + 「英文梗概」标签 + 「非原文段落；原创编写，非考研真题原文」）；「读完了」按钮；滚动到文末（距底 ≤28px）或点击按钮即标记已读（`done:true, progress:100, doneAt`，按钮变「已读完 ✓」并 Toast）；退出 / 路由切换 / 刷新保存进度、时长、字号、开关、标注；进入阅读器若此前进度在 1%–95% 且未读完，则自动恢复滚动位置；每 8 秒及退出时累计阅读时长。**无任何题目、选项与打分 UI**。

### 4.6 英语 · 作文

- 4 组卡片 → 组内模板列表 → 模板详情（适用场景；分段句型：英文衬线 + 中文译文 + 「复制」；升格替换词；小贴士；示例段落 + 「参考示例，非官方答案」+ 复制示例）。
- 复制：优先 `navigator.clipboard.writeText`，不可用或 reject 时用隐藏 textarea + `execCommand('copy')` 兜底；成功 Toast「已复制」，失败 Toast「复制失败，请长按选择复制」。不存储进度、不打分；纯查阅页面不写 localStorage。

### 4.7 我的

- 单词统计（今日已学 / 目标、累计已学、已掌握）；政治（累计刷题、正确率、错题待订正、已订正、错题本按钮带数量、真题与报告入口、最近 5 条刷题记录，真题记录可点入报告）；阅读（已读 X/60、总时长、标注条数）；设置（学习方向 + `data-yk-switch` 切换方向按钮；清空考研数据二次确认）；关于与免责声明（读取各数据文件 `disclaimer`，缺失时用内置文案）。

---

## 5. 壳集成说明（`app_v2/`）

### 5.1 接口约定（已满足）

```js
window.YKKAO = {
  render(hash),            // 纯渲染：返回 .k-app 完整 HTML（含考研顶栏、内容、4 Tab 或底部工具条、.k-layer 弹层容器）
  afterRender(hash, root)  // root=#app，innerHTML 写入后调用：绑定事件、滚动复位/恢复、计时器、选区监听等
};
```

- 独立页在加载 `kao.js` 前设置 `window.YKKAO_STANDALONE = true`，`kao.js` 自挂 `hashchange` 并写入 `#app`；**集成时不要设置该变量**，`kao.js` 不会自启动，只等待壳调用。
- 所有 DOM id / 类名 / 弹层 / Toast 均为考研自有（`.k-*`、`.k-layer`），不依赖壳的任何函数、`#modal-root`、`#toast-root` 或 `#tabbar`；不读写 `yukao_v2_settings`。
- 模块内部子路由切换使用 `location.hash`（`#/kao/...`）；同路由内的判分 / 翻面 / 筛选 / 标注等由模块自行重绘 `#app.innerHTML = YKKAO.render(hash); YKKAO.afterRender(hash, root)`（与壳 router 的写法完全一致，不额外依赖壳状态）。壳的 router 在 `#/kao` 变化时照常调用 `render + afterRender` 即可。
- 事件：`afterRender` 内把点击 / 键盘委托绑在新生成的 `.k-app` 上（每次重绘自动替换，无重复绑定）；文档级 `selectionchange / keydown / scroll` 与 `setInterval` 通过清理栈在下次 `afterRender` 前统一移除。额外监听 `hashchange`：当 hash 离开 `#/kao` 时立即清理文档监听 / 计时器并冲刷存储，避免切到考公方向后残留计时。
- 滚动：`afterRender` 在 hash 变化（非阅读器）时 `scrollTo(0,0)`；阅读器按进度恢复；模块内部刷新会显式 `scrollTo(0, y)` 或 `scrollTo(0,0)`。
- 方向切换按钮：顶栏与「我的」均有 `<button type="button" data-yk-switch>考研 ▾</button>`。独立页内模块自行弹 Toast；集成后由壳在 `document` 捕获阶段处理（`stopPropagation`）。若壳未拦截，模块在非独立模式下不会 `preventDefault`，仅直接返回。
- 数据缺失：任一 `window.KAO_*` 为 `undefined` 时对应模块渲染友好空状态，其余模块正常，不抛异常。

### 5.2 合并步骤

1. 复制 `kao_v2/kao.css` → `app_v2/kao/kao.css`；`kao_v2/kao.js` → `app_v2/kao/kao.js`。
2. 复制正式数据：`kao_build` 产出的 `kao-politics.js` / `kao-vocab.js` / `kao-readings.js` / `kao-writing.js` → `app_v2/data/`（字段契约与 §8.2 一致，无需改代码；正式音频放 `app_v2/audio/...`，`word.audio` 为相对路径，`<audio src>` 直接读取，需保证 APK 打包包含 `audio/` 资源）。
3. `app_v2/index.html` 按 `V2_ARCH_SPEC.md §2.2` 顺序加载：`core/tokens.css` → … → `kao/kao.css`；`data/kao-*.js`（4 个）→ … → `kao/kao.js`；**不要在壳里设置 `YKKAO_STANDALONE`**。
4. 壳 router：`hash.startsWith('#/kao')` 且 `window.YKKAO` 存在时设置 `html[data-direction="kao"]` → `app.innerHTML = YKKAO.render(hash)` → `YKKAO.afterRender(hash, app)`；否则按考公流程。
5. 注意点：
   - `kao.css` 顶部含 4 条全局基础规则（`box-sizing`、`html/body` margin 与 body 背景/字体、`[hidden]`、`button/a` 基础），加载顺序在 `base.css` 之后；如壳的全局样式有冲突可仅保留 `.k-*` 规则（独立页需要这些基础规则）。
   - `.k-app` 限制 `max-width: 520px` 并居中；移动端（≤412px）为全宽。壳若已有居中容器，可按需覆盖 `.k-app { max-width: none; }`。
   - 正式数据若某篇阅读为 60 篇，首页 / 我的「已读 X / 60」固定分母 60（可用 `KAO_READINGS.total` 覆盖；DEMO 6 篇时仍显示 /60 以保持产品口径一致）。
   - 壳若希望在切换方向时保留滚动位置或做方向过渡动画，可自行在调用 `afterRender` 前后处理；本模块在 `hashChanged` 时会复位滚动（阅读器除外）。
   - 正式真题 5 套（2022–2026）只要按 §8.2 放入 `papers[]`，真题页会自动按年份倒序渲染并去掉 DEMO 提示。

---

## 6. 自测（QA）

环境：Edge headless（`Edg/159`，`--headless=new --remote-debugging-port=9222 --user-data-dir=kao_v2/qa/edge-profile --autoplay-policy=no-user-gesture-required --allow-file-access-from-files`），Node 24 + 原生 WebSocket CDP 驱动；`file://` 加载 `kao_v2/index.html`；每个脚本独立清空 localStorage 后从干净状态开始。

| 脚本 | 覆盖内容 | 结果 | 日志 |
| --- | --- | --- | --- |
| `qa/validate-data.js` | 4 份 DEMO 数据：模块 / 题量 / 答案合法性 / 解析 / 33 题卷结构 / 词库字段 / 音频降级用例 / 阅读字数·梗概词数·注释与术语数·gloss 对应 / 作文 4 组字段 | 50 断言通过 | `qa/qa-validate-data.log` |
| `qa/qa-politics.js` | 首页初始 / 切换 Toast；专项刷题（筛选、单选即判、多选确定与待选切换、红绿高亮、解析、退出确认、刷新续做、小结、再来一组、放弃）；错题本（排序、筛选、单题重做、重做弹层范围与数量、答对 1 次留 / 答错加次数且保留已对 / 2 次订正、已订正移回、全部订正空状态、重做小结）；真题（不限时 / 限时、答题卡 16+17 分组与跳转、答案保存、刷新恢复、退出续做、交卷确认、得分计算（多选全对 2 分 / 少选 0 分）、逐题回顾、错题收集、历史与最好分、超时自动交卷、报告缺失）；首页速览 / 最近 / 本周与存储一致 | 437 断言通过 | `qa/qa-politics.log` |
| `qa/qa-vocab.js` | 单词首页 / 目标 20·30·50 设置与持久化；学习卡翻面、不翻面直接点认识、音频播放与失效降级（w0003）；三键改盒级 / due；刷新续做；30 词阶段小结（认识 28 / 模糊 1 / 不认识 1）；本轮重现（模糊/不认识）；今日完成与统计；单词表 4 种筛选、2 个 List、详情与发音；盒 4 → 已掌握（15 天）与已掌握筛选；跨天重置今日计数、到期复习优先于新词、复习不占新词额度；首页进行中主卡 / 速览 | 179 断言通过 | `qa/qa-vocab.log` |
| `qa/qa-reading-writing.js` | 阅读列表难度 / 题材 / 状态联合筛选；阅读器衬线排版、17px/1.9、术语提示开关（隐藏 em 与持久化）、译文开关与持久化、字号三档与持久化、英文梗概 60–100 词、无题目 UI；生词小卡 + 标记兜底、术语小卡；程序化系统选区 → 工具条定位 → 高亮 → 笔记（200 字限制与计数）→ 点击高亮卡 → 编辑笔记 → 重叠合并（多 id 合并 mark）→ 标注抽屉条目与滚动定位 + 闪烁 → 删除标注 → 刷新后标注恢复；读完了 / 滚到底已读；进度与时长保存恢复；作文 4 组 6 个模板遍历、详情字段、复制（clipboard 路径 + reject 后 execCommand 兜底 + 示例复制）、不写存储 | 264 断言通过 | `qa/qa-reading-writing.log` |
| `qa/qa-me-storage.js` | 我的：种子数据下单词 / 政治 / 阅读统计、最近刷题记录、真题记录进报告、切换方向 Toast、免责声明；清空数据（取消保留 / 确认后仅清 `yukao_kao_*` 与备份、保留其他键、重置首页）；首页动态主卡全链路（今日单词 → 完成引导 → 继续刷题 → 继续真题 → 最近阅读）；防抖写入与备份镜像；主键损坏读备份并提示（3 个键）；双损坏重置并提示（3 个键）；逐一屏蔽 `window.KAO_*`（等价于对应数据脚本缺失）时：对应模块友好空状态、其余模块正常、不报错、首页速览占位 | 158 断言通过 | `qa/qa-me-storage.log` |
| `qa/qa-screens.js` | 360×800 / 390×844 / 412×915 三视口：种子数据 + 18 个主要页面（含阅读器梗概滚动态）共 54 张截图；每页横向溢出检查（document 与 .k-app）；4 Tab 等宽不换行 / 标签不截断 / 触控高度；主按钮 / 选项 / 卡片 / 三键 / 答题卡格触控高度；console / Runtime 异常与外部请求监控 | 276 断言通过，54 张截图 | `qa/qa-screens.log` |

**最终自测汇总：6 个脚本共 1364 条断言全部通过（validate 50 + politics 437 + vocab 179 + reading-writing 264 + me-storage 158 + screens 276）；最后一次全量运行时各脚本 console error / Runtime exception 均为 0，外部请求均为 0。**

- 截图目录：`kao_v2/qa/screens/`（命名 `{视口}-{页面}.png`，如 `390-home.png`、`360-reader-summary.png`、`412-exam-report.png`，共 54 张）。
- 全程监控：console error / Runtime exception 0 条；外部请求（http/https）0 条；仅读取 `kao_v2/` 本地文件与 data URI 示例音频（w0003 失效路径的预期文件不存在日志已单独过滤并验证被降级处理）。

复跑方式（任意目录启动独立 Edge 后用 Node 直接运行脚本）：

```bash
"/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" --headless=new --remote-debugging-port=9222 \
  --user-data-dir="C:\\Users\\32306\\Desktop\\national worker\\kao_v2\\qa\\edge-profile" \
  --no-first-run --no-default-browser-check --disable-gpu --autoplay-policy=no-user-gesture-required \
  --allow-file-access-from-files --window-size=390,844 about:blank &
cd kao_v2/qa && node validate-data.js && node qa-politics.js && node qa-vocab.js && node qa-reading-writing.js && node qa-me-storage.js && node qa-screens.js
```

（自测结束后已关闭本次启动的 Edge 进程并删除约 450MB 的 `qa/edge-profile` 临时目录；其他端口 / 其他 Edge 进程未触碰。）

---

## 7. DEMO 数据说明与边界

- **politics**：6 模块（`mayuan / xixiang / maozhongte / shigang / sixiu / shizheng`）+ 36 道原创模拟题（每模块 6 题：4 单选 + 2 多选，均带「考点 + 逐项辨析」解析）+ 1 套 `zz-2026` 示例卷（33 题：单选 16 + 多选 17，满分 50，`questionIds` 与题目 id 一一对应）。原创题与示例卷均为界面联调内容，非官方真题原卷。
- **vocab**：2 个 List × 32 词 = 64 词；全部含音标 / 词性 / 释义 / 例句 / 译文 / 搭配 / 标签；`audio` 空 59、可播放 data URI 短音 4（w0001 / w0033 / w0034，其中 w0033、w0034 同音）、失效路径 1（w0003 `audio/list-01/w0003.mp3`，用于测试降级）。正式数据替换后全部带相对音频路径。
- **readings**：6 篇原创文章（简单 2 / 中等 2 / 较难 2；321 / 314 / 409 / 397 / 451 / 455 词；对应 5 / 5 / 7 / 7 / 9 / 9 分钟）；每篇 9–11 个词汇注释（其中术语 4 个，带 `hint` 行内提示）、`englishSummary` 77–86 词、完整中文参考译文、`sourceNote`。均标注「原创编写，非考研真题原文」。
- **writing**：4 组 6 个模板（小作文 2：建议信 / 通知；大作文·图画 1；大作文·图表 1；万能句型 2），每模板 3–4 段、7–13 句（英文 + 中文）、3–5 个替换词、3 条小贴士、98–152 词示例段落。
- 首页 / 我的阅读分母固定为 60、真题页在 `papers.length < 5` 时显示 DEMO 提示，正式数据替换后自动消失。

---

## 8. 已知问题 / 实现取舍

1. **未做的可选项**（设计文档标为可选）：错题手动收藏（`fav` 字段已预留，未提供 UI）；真题页「随机组一套模拟卷」未做；错题本仅默认排序，未提供排序切换。
2. **规则约定**（设计未细化处的实现选择，已在上文第 4 节写明）：手动移回错题本 / 已订正题再次答错会把 `rightCount` 归零重新累计；同一词本轮最多重现一次（模糊 / 不认识再次评价后不再入队，但 `due` 仍为当天，次日重新到期）；多选「确定」只需至少选 1 项（少选 / 错选判错并展示解析）；标注仅支持单段内选择；已读完的文章再次打开从顶部开始（不恢复 100% 进度）。
3. **标注渲染**：跨生词 / 术语 span 的一条标注会渲染为多个相邻 `<mark>`（同一 `data-anno` id），本地渲染正确、抽屉 / 点击 / 删除按 id 工作；不支持跨段落标注（会提示）。
4. **长按选区**：桌面 / 无头环境通过 `selectionchange` + `mouseup` 验证；真机 ROM 的长按手感差异按设计保留「生词小卡 → 标记」兜底，但未在真实 Android 7 设备上回归（建议合包后真机抽验一次长按选区与音频播放）。
5. **`kao.css` 全局基础规则**：为使独立页可直接运行包含少量全局 reset / body 规则（见 §5.2 注意点），与壳样式合并后需确认加载顺序（应位于 `base.css` 之后）。
6. **`fav` / 模块正确率长列表**：`stats.byModule` 已随每次作答维护并落盘，但当前 UI 只在真题报告展示「模块表现」；「我的」展示总计与最近记录（符合设计「不放模块正确率长列表」）。
7. DEMO 阅读的 `minutes` 按难度表（简单 5、中等 7、较难 9）标注，与 300–500 词的估算一致；正式 60 篇数据将按 §6.4 表替换。
