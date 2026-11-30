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
   界面文案只在 `www/i18n.js`，条目中文名只在 `www/data.js` 的 `zh` 字段——两边不能串门：
   中文名属于游戏数据（本条前半句），文案属于界面（本条后半句）。
6. **新增首屏静态文件要同时进 `sw.js` 的 `SHELL` 列表**，否则离线首屏拿不到它。
7. **i18n 只动显示层，不许动身份层**：物品的 `id` 是存档与分享链接的寻址键，加语言不得改它；
   语言偏好另立 `bxp_lang` 键，**不得**塞进 `ballxpit_vue_v1` 那个存档 blob（否则又回到红线 4）。
   渲染一律走 `nm()` / `nmFull()` / `ds()`（分别镜像原先的 `name||id`、`full||name||id`、`desc`），
   模板里直接写 `item.name` 会绕过中文。中文描述只给“数值映射可自证”的物品（`data.js` 里的 `descZh`），
   其余自动回退英文；角色/建筑/奖杯名与描述均尚未翻译。
8. **从别的项目搬成段文本 / 素材前，先看清对方有没有许可证**。中文条目名词表参考自
   `LayneHsu/ballxpit-query-tool`，该仓库**没有 LICENSE 文件**——官方物品名的短词直译独创性低，
   README 里也已致谢，但致谢不等于拿到授权。再往里搬成段描述、图片或代码，先取得授权或等对方补许可。
9. 不用 shell 命令删文件；不未经要求 `git commit`。

## 每次动手的流程

- 动手前 / 提交前：`npm run check`（= `scripts/check-data.ps1`，CI 里 `deploy.yml` 也跑它）
- 给 `check-data.ps1` 加新断言时，顺手做一次变异测试（改 `www/` 的副本而非本体）——
  断言没拦住往往不是断言写错，而是变异根本没打上靶；用码点/字节探针确认目标串真的被改掉。
  用例还要能**归因**：只松一处的变异应该只触发对应那条规则，否则你不确定拦住它的是哪条。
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

**6. PS 5.1 读数据文件也会 GBK 误解码（不止 .ps1 自身）**
- 症状：`check-data.ps1` 报“i18n.js 的 en 键没有中文”之类，可文件里明明白白是对的；
  被点名的值恰好全含 `✕` `—` `🔗` 这类非 ASCII。
- 根因：`Get-Content -Raw` 不带 `-Encoding UTF8` 时按 ANSI(GBK) 解码，非 ASCII 全乱，正则断言随即误报。
  这是踩坑 1 的同一根因换到了**读数据文件**这一侧；此前检查项全是纯 ASCII，所以一直没暴露。
- 规避：读 `www/` 下的 .js / .html 一律显式 `-Encoding UTF8`（脚本自己存 BOM 不够，管不到被读的文件）。
- 出处：`scripts/check-data.ps1` 顶部那几个 `Get-Content`；i18n 契约首次上线那轮。

**7. 上游数据自身有错，自动校验永远拦不住**
- 症状：`Soul Reaver` 的中文回填把“击杀回 1 点血 / 溢出治疗 30% 效率”变成了“回 30% / （1 效率）”，
  而数字多重集校验全部通过。
- 根因：上游 `gameData.js` 自己的 `effectCn` 模板就把 `{[kill_heal]}` 与 `{[overheal_efficiency]}` 写反了。
  按占位符名称回填是正确的，错在它的中文。两边数字集合相同 → 任何“只比数字”的门都监不到换位。
- 规避：把“占位符顺序与英文模板不一致”的条目单独拉出来逐条人看（本次 9 条，其中 8 条是正常语序调整）；
  宁缺勿滥，确认有错的那条直接不入 `descZh`。
- 出处：本轮描述中文化的抽查环节。
