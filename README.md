# 考试助手 · 考公考研离线备考 App

「考试助手」是一个**完全离线、无联网权限、无账号**的安卓备考 App：考公（河南省考行测 + 申论）与考研（政治 + 英语）双方向并行，橙红 / 天蓝双主题，本地保存进度与成绩。前端为原生 HTML / CSS / JS（无构建工具），安卓端为纯 Java 单 Activity WebView 壳（零第三方依赖）。

> **当前版本：V2.0**（`versionName 2.0` / `versionCode 3`，包名 `com.yukao.xingce`，minSdk 24 / targetSdk 36）

---

## ⚠️ 重要声明：本仓库只包含技术代码

**本仓库不包含任何题库、真题、答案、解析、词汇表、阅读文章、作文模板、音频、配图、APK 或第三方下载资料。** 这些内容因来源与版权原因不随仓库分发。

- 仓库只保留：前端源码（`app_v2/`）、安卓壳工程（`app_android/`）、考研独立开发页（`kao_v2/`）、资料构建与校验**脚本**、QA 脚本、设计文档。
- 直接克隆本仓库**无法开箱运行**完整的题库界面：需要自行准备合法来源的数据文件，按 `V2_ARCH_SPEC.md` / `V2.0设计报告.md` §8 的数据契约放入对应目录（见下文「运行与构建」）。
- 项目内所有真题/题库面向的是“公开资料整理、非官方、仅供学习”的定位；任何第三方内容的使用请自行确认合规性。

## 功能概览（V2.0）

| 方向 | 模块 | 功能 |
| --- | --- | --- |
| **考公**（橙红） | 行测 | 整卷模考（120 分钟倒计时、答题卡、断点续做、自动交卷、逐题回顾）、模块分类练习、图片预览、材料表格 |
| | 申论 | 真题练习（给定资料 / 作答切换、草稿自动保存与字数统计、字数超限提示）、逐题参考模板、五大题型通用模板（不打分） |
| | 我的 | 学习统计、成绩记录、清空数据、免责声明 |
| **考研**（天蓝） | 政治 | 选择题专项刷题（单选即时判分、多选全对得分、逐项解析）、历年真题选择题套卷（答题卡 / 限时 / 断点 / 报告）、错题重做（累计答对 2 次订正，可移回） |
| | 英语 · 单词 | 词库学习（单词卡、三键 不认识 / 模糊 / 认识、Leitner 5 盒间隔重复、每日目标 20/30/50、单词表、内置音频播放） |
| | 英语 · 阅读 | 纯阅读（不做题）：术语行内中文提示、生词点按释义、选中文字高亮/笔记、标注抽屉、参考译文、字号调节、文末英文阅读梗概、「读完了」已读 |
| | 英语 · 作文 | 作文句子模板（小作文 / 图画 / 图表 / 万能句型），中英对照，一键复制 |

**设计**：首次启动选择方向；顶栏或「我的」随时切换；两个方向进度互不影响；完全离线（Android 清单无任何权限，不声明 INTERNET）；纯浅色、系统字体、无 CDN / 远程资源。

## 目录结构（仓库内只含代码与文档）

```
.
├── app_v2/                     # ★ V2.0 合并后的最终前端源码（核心）
│   ├── index.html
│   ├── core/                   # 壳：tokens.css / base.css / components.css / core.js（双主题、路由、方向切换）
│   ├── gong/                   # 考公方向视图：gong.css / gong.js（行测 + 申论）
│   ├── kao/                    # 考研方向视图：kao.css / kao.js（政治 / 英语）
│   ├── qa/                     # Edge CDP 回归脚本（截图与日志不入库）
│   └── README.md
├── app_android/                # ★ 安卓 WebView 壳工程（Java，零依赖）
│   ├── app/src/main/java/com/yukao/xingce/MainActivity.java
│   ├── app/src/main/res/       # 主题、图标、启动页、错误页
│   ├── app/src/main/AndroidManifest.xml
│   ├── app/build.gradle 等
│   └── README.md
├── kao_v2/                     # 考研方向独立开发页（kao.js / kao.css / index.html + QA 脚本）
├── kao_build/                  # 考研资料构建脚本（政治 / 英语：校验、构建、音频转码脚本）
├── qb_build/tools/             # 行测题库解析 / 构建 / 校验脚本
├── sl_build/tools/             # 申论题库解析 / 构建 / 校验脚本
├── integration/                # 合并后全量联调 QA 脚本（qa_full.js / cdp.js）
├── V2.0设计报告.md              # V2.0 设计定稿（功能、交互、数据契约、路线图）
├── V2_ARCH_SPEC.md             # 壳与考研模块接口规范 / 目录 / 数据契约
├── SHENLUN_V2_SPEC.md          # 申论模块规格
├── APP_BUILD_SPEC.md           # 初版（行测）构建规格
└── 安装说明.md                  # 用户安装与使用说明
```

运行时数据目录（**不在仓库内，需自备**）：

```
app_v2/data/question-bank.js      # 行测题库（window.QUESTION_BANK）
app_v2/data/shenlun-bank.js       # 申论题库（window.SHENLUN_BANK）
app_v2/data/kao-politics.js       # 政治题库（window.KAO_POLITICS）
app_v2/data/kao-vocab.js          # 英语词库（window.KAO_VOCAB）
app_v2/data/kao-readings.js       # 英语阅读（window.KAO_READINGS）
app_v2/data/kao-writing.js        # 作文模板（window.KAO_WRITING）
app_v2/figures/                   # 行测配图（相对路径 figures/...）
app_v2/audio/                     # 单词音频（相对路径 audio/...，词条 audio 字段指向）
```

各数据文件的字段结构见 `V2.0设计报告.md` §8 与 `V2_ARCH_SPEC.md`。数据文件缺失时，对应模块会显示友好空状态，不会白屏。

## 运行与构建

### 1. 前端（浏览器 / file:// 直接运行）

1. 准备上述运行时数据文件，按路径放入 `app_v2/`（参考 `kao_v2/data/` 需要自行创建，DEMO 数据不入库）。
2. 直接打开 `app_v2/index.html`（`file://` 已验证可用），或 `cd app_v2 && python -m http.server 8765`。
3. 首次启动选择方向即可使用。无任何网络请求。

### 2. 安卓 APK

```bat
:: 1) 将前端运行文件同步到壳的 assets（data/ figures/ audio/ 由你放入 app_v2 后再复制）
xcopy /E /I app_v2 app_android\app\src\main\assets\www
:: 2) 构建（需要 JDK 17+ 与 Android SDK Platform/Build-Tools 36；本机可用 Android Studio 自带 JBR）
cd app_android
gradlew.bat assembleDebug
```

- 产物：`app_android/app/build/outputs/apk/debug/app-debug.apk`
- 壳特性：`file:///android_asset/www/index.html`，JS/DOM Storage 开启，禁止网络加载（`blockNetworkLoads(true)`），Manifest 无任何权限（含 INTERNET），返回键先网页后退，仅允许 `assets/www/` 本地导航，锁定浅色与竖屏。细节见 `app_android/README.md`。

### 3. 资料构建脚本（可选）

脚本只负责解析 / 生成 / 校验，**不包含题源数据**；需要自行准备合法来源的原始资料：

- `qb_build/tools/`：行测 docx / 网页解析、题库构建与校验脚本。
- `sl_build/tools/`：申论网页解析、模板合并、校验脚本。
- `kao_build/politics/tools/`：政治题库分片构建、交叉检查、校验、报告脚本。
- `kao_build/english/tools/`：词库预处理、导出、阅读 / 作文校验、音频生成与转码脚本（PowerShell SAPI → WAV，Node + lamejs → 32 kbps MP3）。

## 测试与质量

- QA 采用本机 Edge headless + CDP 脚本（`app_v2/qa/`、`kao_v2/qa/`、`integration/`），覆盖主流程、容错、存储迁移、三视口（360 / 390 / 412）无横向溢出、无 console 报错、无外部请求。截图与日志不纳入仓库。
- 已交付的 V2.0 APK 通过：签名校验、0 权限、包内资源哈希核对、真实数据全流程联调与合并后考公回归。

## 设计系统速查

| | 考公（`data-direction="gong"`） | 考研（`data-direction="kao"`） |
| --- | --- | --- |
| 主色 `--primary` | `#E5532A` | `#1E9BE9` |
| 按钮/强调 `--primary-strong` | `#C23E18` | `#0A74BD` |
| 浅底 `--primary-soft` | `#FFF1EB` | `#EAF6FE` |
| 页面底色 `--bg` | `#FAF6F1` | `#F3F9FE` |

共享变量定义在 `app_v2/core/tokens.css`（与 `kao_v2/tokens.css` 相同）。存储键：`yukao_v2_settings`、考公 `yukao_gong_progress / _history / _shenlun`、考研 `yukao_kao_politics_v1 / _vocab_v1 / _readings_v1`（均带 `_backup`；旧版 v1.1 的 `yukao_progress_v1` 等会自动迁移）。

## 许可证

- 本仓库中的**技术代码与文档**采用 [MIT License](LICENSE)。
- 本仓库**不包含**任何题库、音频、文章、配图等数据内容；如你自行获取或生成数据，请自行确认其来源与授权，本仓库的 MIT 许可不适用于任何第三方数据。
