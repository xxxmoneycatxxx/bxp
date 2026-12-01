# 打包为离线 Android APK（CI 出包）

本项目是**纯静态站点（`www/`）**，APK 由 Capacitor 把 `www/` 塞进 WebView 壳产出，
运行期零网络请求。**出包已迁到 GitHub Actions**：`android/` 工程目录不入库，
由工作流每次从 `node_modules/@capacitor/android` 模板现场生成——仓库里只有一份真相（`www/`）。

## 1. 方案总览

```
bxp/
├── www/                    # 应用本体（APK 与 Pages 的唯一来源）
│   ├── index.html          #   纯模板（HTML 结构）
│   ├── app.css             #   全部样式
│   ├── app.js              #   Vue 应用逻辑（含 SHARE_BASE_URL、存档 key、SW 注册守卫）
│   ├── data.js             #   游戏数据（条目数组 + dlcPacks 注册表，img 引用数 npm run check 现查）
│   ├── vue.global.prod.js  #   本地 Vue（无 CDN 依赖）
│   ├── sw.js               #   PWA 缓存（SHELL 列表须含全部首屏静态文件）
│   ├── manifest.json / favicon.ico / images/
├── scripts/
│   ├── check-data.ps1      # 数据/资产一致性守门
│   └── check-logic.js      # 显示层逻辑守门（vm 里跑 app.js 的 computed/methods，零依赖）
├── .github/workflows/
│   ├── deploy.yml          # Pages 发布：两道守门 → 上传 www/
│   └── build-apk.yml       # APK 出包：workflow_dispatch 手动触发（见第 2 节）
├── capacitor.config.json   # appId / appName / webDir 的唯一来源（见第 8 节），.json 而非 .ts 免 typescript
└── package.json            # Capacitor 三件套 + Android 图标生成器；scripts 只有守门（`check` 串起两道）
```

- 为什么 CI 出包：本机 Windows 上那三类坑——Capacitor 8 写死 `JavaVersion.VERSION_21` 的 JDK
  硬下限、杀软/透明加密 DLP 的 minifilter 驱动锁住 Gradle transform 临时目录（`AccessDeniedException`）、
  `dl.google.com` 直连超时需要 Maven 镜像——在 GitHub ubuntu runner 上全部不存在
  （runner 自带 JDK 与 Android SDK，直连 `dl.google.com` 通畅）。
- 为什么 `android/` 不入库：它是纯生成物（`npx cap add android` 一条命令还原），
  入库的 42 个壳文件里真正的手改只有镜像 4 行和 `versionName`，CI 里已用
  `sed` 步骤固化，没有留在仓库里的必要。本机时代的工程文件已归档到仓库外
  `%LOCALAPPDATA%\bxp-doc-archive\bxp-local-build-era.zip`（含旧 `build-apk-retry.ps1`）。

## 2. 出 APK 的操作步骤

1. 把 `www/` 的改动 push 到 `main`（APK 内容 = 当时 HEAD 的 `www/`）。
2. GitHub 仓库页 → **Actions → build-apk → Run workflow**（`workflow_dispatch`）。
   可选填 `version_code`（默认 0 = 沿用模板的 1；要给已装过旧包的用户升级时才需要递增）。
3. 约几分钟后在 run 页面下载 artifact **`bxp-debug-apk`**，装到手机：
   `adb install -r <apk路径>`，或直接拷 APK 安装（需允许未知来源）。

工作流失败排查见第 7 节；`npm run check` 在本地就能跑，push 前先跑省一轮 CI。

## 3. 工作流内部做了什么（改 CI 前必读）

`build-apk.yml` 的链条，一步一判据：

1. `setup-node 22` + `setup-java temurin 21`（Capacitor 8 写死 `JavaVersion.VERSION_21`，17 编不动）；
2. `sdkmanager "platforms;android-36" "build-tools;35.0.0"`（对齐 `cap add` 生成工程的 `variables.gradle`：compileSdk/targetSdk=36、minSdk=24）；
3. `npm ci` → `npx cap add android` → 用 `www/images/Sun.png` 生成 Android 启动图标 → `npx cap sync android`（`www/` 整体复制进 `assets/public/`）；
4. `sed` 把 `versionName` 盖成 `package.json` 的 `version`（Gradle 不会自动读 package.json）；
5. `./gradlew assembleDebug --no-daemon`；
6. **产物校验**：解压 APK，`grep` 确认 `assets/public/` 里有 `index.html` / `app.css` / `app.js` / `data.js`，
   缺任何一个直接红。判据只信产物不信日志：任务全 up-to-date 时 `BUILD SUCCESSFUL` 会秒回，
   而你的改动其实根本没执行。

## 4. 装机后的离线验证清单

1. 手机开飞行模式启动 APK：物品图标全部显示、演化链计算正常、拖拽入库 / undo / redo、target 缺料提示。
2. 做一次进售后杀掉进程再重开，`localStorage` 应仍保留（存档 key 见第 8 节表格）。
3. APK 内不注册 Service Worker（`app.js` 末尾有 `!window.Capacitor` 守卫），网页版才走 PWA 缓存。

## 5. 与网页版的已知差异

* **存档不互通**：APK 是独立 origin，网页版 `localStorage` 带不过来，卸载 APK 也会清空。
* **没有自动更新**：同步 wiki 新数据后要重新走一遍 CI 出包并手动分发。
* **应用图标**：APK 图标不走 `manifest.json`；CI 在 `npx cap add android` 后运行
  `npx capacitor-assets generate --android`，素材直接复制自 `www/images/Sun.png`，
  因此与 Web 的 manifest / Apple touch icon 同源，背景色统一为 `#0a0a0c`。
* **返回键**：默认直接退出，不做页面回退；要接管需加 `@capacitor/app` 依赖并监听 `backButton`。
* **版权提示**：图标素材属 BALL x PIT 开发方（fan content / fair use）；分发安装包比托管网页观感风险更高。

## 6. 正式发布（release + 签名）

debug 包带 debug 证书，不能上商店。正式化需要：本机或 CI 生成 keystore（**绝不入库**，
`.gitignore` 已拦 `*.keystore` / `*.jks`），把 `storeFile` / `signingConfig` 以 secrets 注入
`android/app/build.gradle`，工作流加 `assembleRelease`。**密码不要写进任何被跟踪文件**；
密钥库丢失 = 同一 appId 永久无法更新，动手前先确认备份方案。

## 7. 排错对照

| 症状 | 根因 | 处理 |
| --- | --- | --- |
| CI 里 `sdkmanager` 报 license 错 | 新 runner 镜像偶发未预接受协议 | `yes \| sdkmanager ...` 已内置；仍失败就换 `android-actions/setup-android` |
| `无效的源发行版：21` | `setup-java` 没生效、Gradle 挑错 JDK | 确认 workflow 里 java-version 是 21；`--no-daemon` 已避免旧 daemon 复用 |
| artifact 里没有 APK | 构建任务全 up-to-date 的假成功 | 看 Verify APK contents 步骤是否红；重跑时改任一 workflow 输入强制重建 |
| 装机后图标缺 / 数据旧 | `www/` 改动没 push，或 SW 缓存旧壳 | 先核对 HEAD 的 `www/`；网页版则确认 `sw.js` 的 `VERSION` 已递增 |
| 覆盖安装被拒 | `versionCode` 没递增 | 重跑 workflow 并填更大的 `version_code` |

## 8. 单一真相与守门

| 事项 | 唯一来源 | 备注 |
| --- | --- | --- |
| 产品版本 | `package.json` 的 `version` | CI 出包时自动盖进 `versionName`；`versionCode` 只增不减，走 workflow 输入 |
| 缓存版本 | `www/sw.js` 的 `VERSION` | PWA 缓存 key，与产品版本无关，值不写进文档；改 `www/` 任何静态文件必须递增 |
| appId / 应用名 | `capacitor.config.json` | `cap add` / `cap sync` 生成到 android 工程，改配置即改产物 |
| APK 应用图标 | `www/images/Sun.png` | CI 通过 `@capacitor/assets` 生成 Android 图标，不维护第二份图标源 |
| 底色 | `capacitor.config.json` `backgroundColor` + `www/manifest.json` `theme_color` | 两处独立，不会自动同步 |
| 分享链接 base | `www/app.js` 顶部 `SHARE_BASE_URL` | 全仓仅此一处；换域名只改它 |
| 游戏数据 | `www/data.js` 的 7 个数组 | `index.html` 不得再定义同名数组，也不得去掉 `<script src="data.js">` |
| 样式 / 逻辑 | `www/app.css` / `www/app.js` | `index.html` 不得重现内联 `<style>` 或无 src 内联 `<script>` |
| 存档 | `www/app.js` 里的 localStorage key `ballxpit_vue_v1` | 改 key 等于让所有老用户丢档 |

守门：`npm run check`，它串起两道——`scripts/check-data.ps1`（数据/资产）与
`scripts/check-logic.js`（显示层逻辑，无需浏览器）。`deploy.yml` 发布前两道都跑，
口径与本机一致。校验项与 FAIL/WARN 语义以脚本头部注释和实时输出为准，不在本文档复制。
APK 侧的进包校验已固化进 `build-apk.yml` 的 Verify 步骤（见第 3 节）。

两条一次性手工步骤**已完成**（2026-11-30 实测），记录如下以免重复排查：

1. **Pages Source 已切**：Settings → Pages → Build and deployment → Source = `GitHub Actions`。
   切之前 `deploy.yml` 在 `actions/configure-pages@v5` 这步红，报错正文是
   `Get Pages site failed. Please verify that the repository has Pages enabled and configured
   to build using GitHub Actions`；切完 Re-run 同一个 run 即转绿。
   注意：`configure-pages` 的 `enablement` 参数能自动开启 Pages，但它要求传入
   `GITHUB_TOKEN` 之外的 token，本仓库工作流用默认 token，所以这条路不可用——只能 UI 点。
2. **CI 出包已跑通**：`build-apk` 手动触发一次成功，产物 artifact `bxp-debug-apk`。
   版本口径、体积等一律以 CI 实时输出为准，不写进本文档。

仍待你亲手做的：

- **真机验证**：按第 4 节清单装一次（历次验证都是静态/产物级的，尚无真机记录）。
  日常更新：改 `www/` 后 push `main` 会自动发站点；APK 需手动 Run workflow。
