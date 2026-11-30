# AGENTS.md — 在这个仓库干活的约束与踩坑台账

本仓库是 **纯静态 PWA（`www/`）**；APK 由 GitHub Actions 用 Capacitor 现场生成
（`android/` 不入库），站点本身零构建步骤。
下面的规则都是从既成事实倒推出来的，违反它们会让 Pages、APK、老用户链接三者之一悄悄坏掉。
具体数字（版本、体积、行数、环境路径）一律以工具实时输出为准（`npm run check`、CI artifact），
**不要写进本文件或 README-APK.md**——写死了就等着漂移。

## 边界与红线（不要做）

1. **不要引入 bundler / TypeScript / 任何构建步骤**。"克隆即可直接托管、直接打包" 是刻意选择。
2. **不要把机器专属的绝对路径写进被跟踪文件**。`org.gradle.java.home` 这类放
   `%GRADLE_USER_HOME%\gradle.properties`（仓库外），工程配置保持模板原样。
3. **不要把 `android/` 提交进仓库**。它是生成物（CI 里 `npx cap add android` 现场重建，
   `.gitignore` 已拦）；里面的手改会被下次 `cap add` / `cap sync` 静默覆盖。要改行为就去改
   `capacitor.config.json`、`www/` 或 `.github/workflows/build-apk.yml` 里的 sed 步骤，三者必须同步。
4. **不要改 localStorage key，也不要改 `SHARE_BASE_URL` 的语义**：老存档和已经散出去的分享链接都指着它们。
5. **游戏数据只写在 `www/data.js`**。`index.html` 里不得重新出现 `const baseBalls = [` 这类定义
   （`npm run check` 会拦）。同理，样式只在 `www/app.css`、应用逻辑只在 `www/app.js`，
   `index.html` 不得重现内联 `<style>` 或无 src 的内联 `<script>`（同样会被拦）。
6. **新增首屏静态文件要同时进 `sw.js` 的 `SHELL` 列表**，否则离线首屏拿不到它。
7. 不用 shell 命令删文件；不未经要求 `git commit`。

## 每次动手的流程

- 动手前 / 提交前：`npm run check`（= `scripts/check-data.ps1`，CI 里 `deploy.yml` 也跑它）
- 改了 `www/` 里任何东西：递增 `www/sw.js` 的 `VERSION`，否则网页版老用户拿到旧壳
- 要出包：push 后在 GitHub Actions 手动触发 **build-apk**（workflow_dispatch），从 artifact 下载；
  流程与排错对照见 README-APK.md 第 2 / 7 节

## 踩坑台账（症状 / 根因 / 规避 / 出处）

**1. PowerShell 里脚本中文输出乱码**
- 症状：`scripts/check-data.ps1` 的中文提示变成 `鏈槭` 之类。
- 根因：Windows PowerShell 5.1 按 ANSI（GBK）解码**无 BOM** 的 UTF-8 .ps1 文件。
- 规避：含非 ASCII 的 .ps1 一律存成 UTF-8 **with** BOM（`Set-Content -Encoding UTF8` 在 5.1 下会加 BOM）。
- 出处：`scripts/*.ps1`。

**2. `git show :path` 的比较结果出现假漂移**
- 症状：拿暂存区内容和工作区逐行比对，含 `—`、`'` 的行报成一堆差异。
- 根因：原生命令 stdout 经 PowerShell 管道时按 `[Console]::OutputEncoding` 解码，默认不是 UTF-8。
- 规避：比对前先 `[Console]::OutputEncoding = [Text.Encoding]::UTF8`。
- 出处：本次 `data.js` 抽取的零漂移验证。

**3. Capacitor 8 的 JDK 下限是 21，不是 17**（CI 已固定 `setup-java 21`；仅本机自装工具链时适用）
- 症状：`:capacitor-android:compileDebugJavaWithJavac` 报 "无效的源发行版：21"。
- 根因：`node_modules/@capacitor/android/capacitor/build.gradle` 写死 `JavaVersion.VERSION_21`。
- 规避：装 JDK 21，并用 `org.gradle.java.home` 指向它（放机器级 gradle.properties）。已实测该位置生效：
  把 `JAVA_HOME` 强设成 17、`gradlew --stop` 停掉全部 daemon 后重编，仍然成功。
- 出处：`.github/workflows/build-apk.yml` 的 setup-java 步骤；本机时代细节见 README-APK.md 第 7 节。

**4. Gradle transform 目录被锁（Windows 本机出包特有；CI 是 ubuntu，不会遇到）**
- 症状：`Could not move temporary workspace ... to immutable location`，根因 `AccessDeniedException`。
- 根因：多个文件系统 minifilter（杀软 + 透明加密 DLP）抢占 Gradle 刚建的临时目录。
- 规避：`--max-workers=1` + 重试（成功的 transform 会进缓存所以收敛）；换盘符**无效**。
- 出处：本机时代的 `scripts/build-apk-retry.ps1`（已随本地路线移除，归档在仓库外
  `%LOCALAPPDATA%\bxp-doc-archive\bxp-local-build-era.zip`）。

**5. "BUILD SUCCESSFUL in 2s" 不等于验证通过**
- 症状：改了 Gradle/资源配置，跑构建秒回成功。
- 根因：任务全部 up-to-date，或 daemon 复用了旧 JVM，你的改动根本没被执行。
- 规避：用 `--rerun`（单任务）或先 `gradlew --stop`；验证资源是否进包就直接查 APK 里的条目。
- 出处：该教训已固化为 `build-apk.yml` 的 “Verify APK contents” 步骤（解压 APK grep `assets/public/*`，
  缺文件即红）；最初来自 `data.js` 进包验证那一轮。
