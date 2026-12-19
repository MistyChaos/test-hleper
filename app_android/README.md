# 考试助手 · Android 离线 WebView 壳

纯 Java、单 Activity、零第三方依赖（无 AndroidX、无 Kotlin 运行时）的离线 WebView 壳。
加载 `file:///android_asset/www/index.html`，清单中不声明任何权限（包括 `INTERNET`）。
**V2.0 已完成集成：双方向（考公橙红 / 考研天蓝）、4 Tab 新设计、考研题库（政治 1033 题，含 2027 回忆整理版 + 英语 5530 词/音频 + 阅读 60 篇 + 作文模板 26 个）全部打入 APK，当前工程中的 APK 就是最终版。**

- 包名：`com.yukao.xingce`
- App 名：考试助手（v1.1 及以前为「考试助手行测」）
- 版本：`2.1`（versionCode `4`；同签名可覆盖安装 v1.0 / v1.1 / v2.0，包名不变，本地数据自动迁移）
- minSdk：`24`
- compileSdk / targetSdk：`36`
- 方向：竖屏；强制浅色（不跟随系统深色）
- 启动视觉：墨色底（#1B2430）+ 白色「豫」字方印与橙红/天蓝双书签（v2.0 新品牌图标，PNG 自适应图标）；Android 12+ 使用 SplashScreen API，12 以下使用 `windowBackground`

## 交付物

| 路径 | 说明 |
| --- | --- |
| `C:\Users\32306\Desktop\national worker\考试助手.apk` | **V2.0 最终安装包（推荐直接用这个）** |
| `C:\Users\32306\Desktop\national worker\app_android\考试助手.apk` | 工程内同一安装包副本 |
| `C:\Users\32306\Desktop\national worker\考试助手行测.apk` | 旧版 v1.1 安装包（保留归档） |
| `C:\Users\32306\Desktop\national worker\app_android\app\build\outputs\apk\debug\app-debug.apk` | Gradle 原始构建产物（ASCII 路径，便于校验） |
| `C:\Users\32306\Desktop\national worker\app_android\app\src\main\assets\www\` | 已集成正式前端、真实题库与配图 |

APK 校验（v2.1 最终离线重建产物，2026-12-19）：

- 大小：`23086679` 字节（约 22.0 MiB）
- SHA-256：`e04c13bf2ccfcaef933875f0f43d23e1f7979554efccb3e607cf62f21afed919`
- 签名：Android Debug 证书，`apksigner verify` 通过，APK Signature Scheme v2
- 证书 SHA-256：`3d3f623e8e68db9e2149045661cdf9992e20997e79354a52888e0705399e822f`
- 合并清单权限数量：0
- 包内 `assets/www`：5649 个文件 —— 行测 5 套 ×120 题（104 张图）+ 申论 9 套 ×38 题 + 政治 1033 题（2027–2022 共 6 套真题卷）+ 英语词库 5530 词（5530 个 MP3 音频）+ 阅读 60 篇 + 作文模板 26 个 + 5 份数据脚本 + 双主题前端代码

## 构建环境（本机实测）

- Windows 11 + Git Bash / cmd
- JDK：`C:\Program Files\Android\Android Studio\jbr`（JBR 21.0.10）。系统 `java` 是 1.8，不能用于本工程；`gradle.properties` 已用 `org.gradle.java.home` 固定到 JBR。
- Gradle：9.4.1（wrapper，发行包已缓存；wrapper 配置沿用本机 Android Studio 项目的阿里云镜像 URL）
- AGP：9.2.1
- Android SDK：`C:\Users\32306\AppData\Local\Android\Sdk`
  - Platform：Android 16 / API 36（revision 2）
  - Build-Tools：36.0.0
  - Platform-Tools：37.0.3
  - SDK licenses 已通过官方 `sdkmanager` 接受
- 首次构建曾联网下载 AGP/SDK；已验证 `clean assembleDebug --offline` 在断网条件下重建成功。

## 复现构建

cmd（推荐）：

```bat
cd /d "C:\Users\32306\Desktop\national worker\app_android"
set "JAVA_HOME=C:\Program Files\Android\Android Studio\jbr"
gradlew.bat assembleDebug
```

离线全量重建：

```bat
gradlew.bat clean assembleDebug --offline
```

Git Bash（注意 cmd 不接受裸 `gradlew.bat` 时加 `.\`）：

```bash
cd "/c/Users/32306/Desktop/national worker/app_android"
export JAVA_HOME="/c/Program Files/Android/Android Studio/jbr"
/c/Windows/System32/cmd.exe //c '.\gradlew.bat assembleDebug'
```

产物：`app/build/outputs/apk/debug/app-debug.apk`。重新出包后请把 APK 复制成
`考试助手行测.apk`（或直接用 build 输出路径）。

## 以后更新前端（只替换 www）

本次已集成完成。以后如需更新，可：

1. 清空（保留目录本身）`app/src/main/assets/www/`。
2. 放入最终运行文件：`index.html`、`app.css`、`app.js`、`data/question-bank.js`、`figures/...`。
3. 重新执行 `gradlew.bat assembleDebug`，无需改 Java/资源。
4. 自检：APK 内必须存在 `assets/www/index.html`，所有资源引用为相对路径，不得含 `http://` / `https://` / 远程字体 / CDN。

合并注意：

- WebView 已关闭 file 跨源访问（`setAllowFileAccessFromFileURLs(false)`）。按数据契约用普通
  `<script src="data/question-bank.js">` 加载 `window.QUESTION_BANK` 没问题；但用 `fetch()`/XHR
  读取本地 JSON、或使用 `type="module"` 的 ES module 可能被 Chromium 的 file:// CORS 规则拦截。
  如最终前端确实需要，可在 `MainActivity.configureWebView()` 中把
  `setAllowFileAccessFromFileURLs(false)` 改为 `true` 后重打包（本壳默认不放开）。
- 禁止外部导航：仅允许 `file:///android_asset/www/` 下的页面导航与 `about:blank`。
- 无 `INTERNET` 权限，任何远程资源都会加载失败；这是设计目标。

## 壳的实现要点

- **离线与权限**：`AndroidManifest.xml` 无任何 `<uses-permission>`；`settings.setBlockNetworkLoads(true)`；
  关闭 WebView Safe Browsing 与 metrics（meta-data）；关闭明文流量。
- **WebView 设置**：JavaScript、DOM Storage、Database 开启；`setAllowFileAccess(true)`；
  `setAllowContentAccess(false)`；不允许 file 跨源；禁止缩放、`textZoom=100`；混合内容禁止；
  锁定浅色渲染（主题 `forceDarkAllowed=false` + API 29/33 的 WebView 暗色开关关闭 + 配置强制 `UI_MODE_NIGHT_NO`）。
- **导航与错误**：`WebViewClient.shouldOverrideUrlLoading` 白名单；主框架加载失败显示本地错误页
  （“页面加载失败”+“重新加载”按钮，不会白屏）；渲染进程崩溃时返回 true 并显示错误/重建入口。
- **返回键**：WebView `canGoBack()` 时 `goBack()`，否则退出；同时注册 Android 13+ 的
  `OnBackInvokedCallback` 兜底（Manifest 显式 `enableOnBackInvokedCallback=false` 保留旧行为）。
- **对话框**：为 `alert` / `confirm` / `prompt` 提供原生 AlertDialog，确保前端交卷确认、清空记录二次确认可用。
- **状态栏 / 系统栏**：白色状态栏 + 深色图标，白/浅色导航栏；Android 15+ 强制 edge-to-edge 时
  通过 `WindowInsets` 给根布局加 padding，内容和错误页不会被状态栏/导航栏/输入法遮挡；旧版本交给系统 decor 处理，避免双重留白。
- **启动画面**：`values-v31/themes.xml` 使用 `windowSplashScreenBackground` / `windowSplashScreenAnimatedIcon`；
  12 以下 `windowBackground=launch_background`（蓝底 + 矢量标识），避免白屏闪烁。
- **图标**：`mipmap-anydpi-v26` 自适应图标（矢量蓝色背景 + 白色试卷/橙色折角/橙色对勾）；
  `mipmap-anydpi` 为 API 24–25 的矢量旧版方形/圆形图标，非默认安卓图标。
- **竖屏**：Manifest `screenOrientation="portrait"`。

## 验证记录（2026-12-10）

构建命令（离线全量）结果：`BUILD SUCCESSFUL`，34 tasks executed。

`aapt dump badging app-debug.apk`：

```
package: name='com.yukao.xingce' versionCode='4' versionName='2.1'
compileSdkVersion='36' compileSdkVersionCodename='16'
sdkVersion:'24'
targetSdkVersion:'36'
application-label:'考试助手行测'
launchable-activity: name='com.yukao.xingce.MainActivity'
```

权限检查：

- `aapt dump permissions app-debug.apk` 仅输出 `package: com.yukao.xingce`，无任何 uses-permission
- 合并后的 Manifest 中 `uses-permission` 计数为 0（无 INTERNET）

签名检查：

```
Verifies
Verified using v2 scheme (APK Signature Scheme v2): true
Signer #1 certificate DN: C=US, O=Android, CN=Android Debug
Signer #1 certificate SHA-256 digest: 3d3f623e8e68db9e2149045661cdf9992e20997e79354a52888e0705399e822f
```

内容检查：APK 内 `assets/www` 共 5649 个文件（`index.html` + `core/`、`gong/`、`kao/` + `data/` 6 份题库 + `figures/` 104 张 + `audio/` 5530 个 MP3），
`index.html` / `data/question-bank.js` / `data/shenlun-bank.js` 的 SHA-256 与集成源一致；含 `classes.dex`、`resources.arsc`、
自适应图标与布局资源；不含 QA 截图、README 或远程资源。

v2.0 联调（Edge 159 headless，`file://`，390×844 / 360×800 / 412×915）：
首次启动选方向 → 考研首页（真实数据 1000 题 / 5530 词 / 60 篇 / 26 模板）→ 政治专项刷题（10 题即时判分、错题自动收集）→ 错题重做（累计答对 2 次订正、移回）→ 2026 真题限时卷（33 格答题卡、刷新恢复、交卷报告 1/50）→ 单词卡真实音频加载播放与三键学词 → 阅读 rd-12（术语行内提示、生词小卡、术语提示开关、译文、英文梗概、读完了、选中高亮标注 + 标注抽屉）→ 作文模板复制 → 我的 → 方向抽屉切考公/切回考研状态保留 → 三视口无横向溢出；`FULL_INTEGRATION_QA_PASS`、`MAIN_QA_PASS`（合并后考公主流程回归）、无 console 报错/异常/外部请求。

v1.1 历史联调（Edge 159 headless，`file://`，390×844 / 360×800 / 412×915）：
行测回归 5 套卷均 120 题、答题卡 120 格、断点恢复、交卷成绩、120 题回顾、6 模块/600 题分类练习、图片选项与图片预览全部通过，104 张图片加载成功；
申论 9 套 ×38 题 + 5 个题型页面全部渲染通过（190 个模板块展开、草稿保存/恢复、字数超限、标记已练、清空历史不影响草稿、存储容错、缺失题库友好提示）；
无 console exception、无外部网络请求、无横向页面溢出（日志 `app_web/qa/v2-integration-*.log`）。
启动图/图标按矢量路径渲染预览，墨蓝 + 白纸 + 朱橙对勾清晰可辨。

设备安装测试：**未执行**。`adb devices -l` 无任何设备/模拟器，按约定未强行创建模拟器。
APK 已通过签名与清单静态校验，可安装；建议在有设备后执行：

```bat
adb install -r app_android\app\build\outputs\apk\debug\app-debug.apk
adb shell am start -n com.yukao.xingce/.MainActivity
```

## 已知问题 / 注意事项

1. 这是 **debug** APK，使用本机 Android Debug 证书；正式发布需另建 release 签名。调试签名可安装、可覆盖升级同包名同签名版本。
2. 未在真机/模拟器上实际启动（本机无设备）；WebView 行为、系统栏适配、启动画面在 OEM 上可能存在差异。
3. Windows 自带 `aapt.exe` 对中文文件名路径存在代码页问题（会报 Illegal byte sequence）；
   请对 `app/build/outputs/apk/debug/app-debug.apk` 这个 ASCII 路径做 badging/二次校验。APK 本身与中文名副本校验和一致。
4. 默认关闭 file 跨源、未实现文件选择/下载/`window.open` 新窗口；若正式前端依赖这些能力需扩展壳。
5. `allowBackup=false`，卸载或清除应用数据会丢失 localStorage 进度；仅适合本机离线使用。
6. targetSdk 36：Android 15/16 强制 edge-to-edge 已做 insets 适配；旧版 Android 由系统 decor 留出状态栏。
7. 应用无 `INTERNET` 权限，任何 CDN、远程字体或接口请求都会失败，这是有意为之；正式前端必须完全本地化。
8. 当前 `assets/www` 已集成正式界面和真实题库；2024–2022 年题目只有公开答案、没有逐题解析，界面会显示“暂无解析”。

## 目录结构

```
app_android/
  app/
    build.gradle
    src/main/
      AndroidManifest.xml
      assets/www/                    # 正式前端、题库与 figures/ 配图
      java/com/yukao/xingce/MainActivity.java
      res/
        drawable/                    # 启动背景、图标前景/背景、启动标识、错误页装饰
        layout/activity_main.xml     # WebView + 进度条 + 错误页
        mipmap-anydpi/               # API 24-25 矢量图标（方形/圆形）
        mipmap-anydpi-v26/           # 自适应图标
        values/                      # 颜色、字符串、基础主题
        values-v31/                  # Android 12+ 启动画面主题
  gradle/wrapper/                    # Gradle 9.4.1 wrapper
  build.gradle                       # AGP 9.2.1
  settings.gradle
  gradle.properties                  # 固定 JBR 21，关闭配置缓存
  local.properties                   # 本机 SDK 路径
  考试助手行测-debug.apk                  # 交付 APK
  README.md
```
