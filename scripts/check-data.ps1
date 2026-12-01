# 数据 / 资产一致性校验（发布守门脚本，也被 .github/workflows/deploy.yml 调用）
#
# 校验项：
#   [FAIL] index.html 加载了 data.js，且没有把数据数组又定义回自己体内（拆分后的契约）
#   [FAIL] index.html 加载了 app.css / app.js，且没有内联 <style> 或内联应用 <script> 回归
#   [FAIL] data.js 里每个顶层数组都导出到 window
#   [FAIL] sw.js 的 SHELL 列表包含 data.js / i18n.js / app.css / app.js（否则 PWA 首屏离线时拿不全）
#   [FAIL] i18n.js 的 en / zh 键不对齐，或模板用了字典里不存在的键（会直接把键名渲染到页面上）
#   [FAIL] data.js 里物品/角色/建筑/奖杯缺 zh 中文条目名，或 zh 里没有汉字
#   [FAIL] descZh / abilityZh 里的数字与英文字段对不上（数值错行就是静默的假攻略）
#   [FAIL] 效果标签或关卡名没有中英文字典，或 note / 非关卡解锁条件缺中文
#   [FAIL] 每个 img: '...' 都能在 images/ 找到文件
#   [FAIL] 物品 id 不重复
#   [FAIL] 演化配方 req: [['A','B']] 里的每个原料 id 都真实存在（写错会导致静默无法演化）
#   [FAIL] 条目的 dlc: 标记用了未登记进 dlcPacks 的扩展包名，或写了空值
#   [FAIL] 本体条目（无 dlc 标记）的配方引用了扩展包条目（隐藏 DLC 时会变成指向隐形原料的死配方）
#   [FAIL] manifest.json 声明的图标文件不存在
#   [WARN] images/ 里从未被引用的图片（孤儿资产）
#   [WARN] chars: ['The Warrior'] 里引用了不存在的角色名
#   [WARN] 两个物品共用同一个 zh 中文名
#   [WARN] dlcPacks 里登记了却没有任何条目使用的扩展包
#
# 用法：powershell -NoProfile -File scripts\check-data.ps1 [-WebDir <path>]
# 退出码：0 = 通过（可能含 WARN），1 = 有不一致

param([string]$WebDir = '')

if (-not $WebDir) { $WebDir = Join-Path (Split-Path -Parent $PSScriptRoot) 'www' }
$index = Join-Path $WebDir 'index.html'
$dataJs = Join-Path $WebDir 'data.js'
$i18nJs = Join-Path $WebDir 'i18n.js'
$swJs = Join-Path $WebDir 'sw.js'
$imgDir = Join-Path $WebDir 'images'

if (-not (Test-Path $index) -or -not (Test-Path $imgDir)) {
    Write-Host "找不到 $index 或 $imgDir" -ForegroundColor Red
    exit 1
}

# www/ 下全是 UTF-8 无 BOM，PS 5.1 的 Get-Content 默认按 ANSI(GBK) 解码会弄坏非 ASCII，必须显式指定
$html = Get-Content $index -Raw -Encoding UTF8
$data = if (Test-Path $dataJs) { Get-Content $dataJs -Raw -Encoding UTF8 } else { '' }
$i18n = if (Test-Path $i18nJs) { Get-Content $i18nJs -Raw -Encoding UTF8 } else { '' }
$sw = if (Test-Path $swJs) { Get-Content $swJs -Raw -Encoding UTF8 } else { '' }
$blob = $html + "`n" + $data          # 数据现在住在 data.js，查找要跨两个文件
$files = (Get-ChildItem $imgDir -File).Name
$fail = 0
$warn = 0
$zhDescCount = 0
$names = 'dlcPacks', 'baseBalls', 'evoBalls', 'basePassives', 'evoPassives', 'characters', 'buildings', 'trophies'

# 0) 拆分后的跨文件契约
if ($data -eq '') {
    Write-Host '[FAIL] www/data.js 不存在（index.html 依赖它提供数据）' -ForegroundColor Red
    $fail++
}
if ($html -notmatch '<script src="data\.js"></script>') {
    Write-Host '[FAIL] index.html 没有加载 data.js' -ForegroundColor Red
    $fail++
}
$redefined = [regex]::Matches($html, "const ($($names -join '|'))\s*=\s*\[") | ForEach-Object { $_.Groups[1].Value } | Sort-Object -Unique
foreach ($r in $redefined) {
    Write-Host "[FAIL] index.html 里重新定义了数据数组 $r（应只存在于 data.js）" -ForegroundColor Red
    $fail++
}
foreach ($n in $names) {
    if ($data -match "const $n\s*=\s*\[" -and $data -notmatch "Object\.assign\(window,.*\b$n\b") {
        Write-Host "[FAIL] data.js 的 $n 没有导出到 window" -ForegroundColor Red
        $fail++
    }
}
# 0b) CSS / 应用逻辑外联后的跨文件契约（同 data.js 的套路）
foreach ($pair in @(
    @{ file = 'app.css'; probe = '<link[^>]*href="app.css"' },
    @{ file = 'app.js';  probe = '<script src="app.js"></script>' }
)) {
    if (-not (Test-Path (Join-Path $WebDir $pair.file))) {
        Write-Host "[FAIL] www/$($pair.file) 不存在（index.html 依赖它）" -ForegroundColor Red
        $fail++
    }
    if ($html -notmatch $pair.probe) {
        Write-Host "[FAIL] index.html 没有加载 $($pair.file)" -ForegroundColor Red
        $fail++
    }
}
if ($html -match '<style') {
    Write-Host '[FAIL] index.html 里重新出现了 <style>（样式应只存在于 app.css）' -ForegroundColor Red
    $fail++
}
$inlineScript = [regex]::Matches($html, '<script(?![^>]*\bsrc=)[^>]*>')
if ($inlineScript.Count -gt 0) {
    Write-Host '[FAIL] index.html 里重新出现了内联 <script>（应用逻辑应只存在于 app.js）' -ForegroundColor Red
    $fail++
}
foreach ($sh in 'data.js', 'i18n.js', 'app.css', 'app.js') {
    $shRe = [regex]::Escape($sh)
    if ($sw -and $sw -notmatch "SHELL\s*=\s*\[[^\]]*'${shRe}'") {
        Write-Host "[FAIL] sw.js 的 SHELL 列表缺 $sh，离线首屏会拿不全" -ForegroundColor Red
        $fail++
    }
}

# 0c) i18n 契约：UI 文案只能在 i18n.js，模板只能引用字典里存在的键
if ($i18n -eq '') {
    Write-Host '[FAIL] www/i18n.js 不存在（index.html 的 t() 依赖它）' -ForegroundColor Red
    $fail++
}
if ($html -notmatch '<script src="i18n\.js"></script>') {
    Write-Host '[FAIL] index.html 没有加载 i18n.js' -ForegroundColor Red
    $fail++
}
# 仍硬编码在模板里的界面文字（只看 <body>，排除符号与作者署名；head 的 title 由 app.js 动态覆写）
$appMarkup = if ($html -match '<body>') { $html.Substring($html.IndexOf('<body>')) } else { $html }
$visible = [regex]::Matches(($appMarkup -replace '(?s)<script.*?</script>', ''), '(?<=>)([A-Za-z][A-Za-z .,&-]{3,})(?=<)')
foreach ($v in $visible) {
    $txt = $v.Groups[1].Value.Trim()
    if ($txt -eq 'Emil007' -or $txt -match '^by ') { continue }
    Write-Host "[FAIL] index.html 里硬编码了界面文字: '$txt'（应放进 i18n.js 的字典）" -ForegroundColor Red
    $fail++
}
$localeKeys = @{}
foreach ($loc in 'en', 'zh') {
    $blk = [regex]::Match($i18n, "(?sm)\b${loc}\s*:\s*\{(.*?)^    \}")
    if (-not $blk.Success) {
        Write-Host "[FAIL] i18n.js 里找不到 $loc 字典块" -ForegroundColor Red
        $fail++
        continue
    }
    $localeKeys[$loc] = [regex]::Matches($blk.Groups[1].Value, "(?m)^\s+(\w+):") | ForEach-Object { $_.Groups[1].Value }
}
if ($localeKeys.ContainsKey('en') -and $localeKeys.ContainsKey('zh')) {
    foreach ($k in ($localeKeys['en'] | Where-Object { $localeKeys['zh'] -notcontains $_ })) {
        Write-Host "[FAIL] i18n.js 的 zh 缺键: $k" -ForegroundColor Red; $fail++
    }
    foreach ($k in ($localeKeys['zh'] | Where-Object { $localeKeys['en'] -notcontains $_ })) {
        Write-Host "[FAIL] i18n.js 的 en 缺键: $k" -ForegroundColor Red; $fail++
    }
    # zh 必须是汉字，漏填会直接把中文模式变成英文。两类合法例外：
    #   - 纯符号值（listSep 的 '、' 是标点，本来就不含汉字）——按 en 值是否含字母来判定“这是待译文案”
    #   - langBtn 这类“按钮显示的是目标语言名”的键，zh 模式下就该显示 EN
    $zhBad = @()
    foreach ($k in $localeKeys['zh']) {
        if ($k -eq 'langBtn') { continue }
        $enV = [regex]::Match($i18n, "(?sm)\ben\s*:\s*\{.*?^\s+${k}\s*:\s*'((?:[^'\\]|\\.)*)'").Groups[1].Value
        if ($enV -notmatch '[A-Za-z]') { continue }
        $zv = [regex]::Match($i18n, "(?sm)\bzh\s*:\s*\{.*?^\s+${k}\s*:\s*'((?:[^'\\]|\\.)*)'").Groups[1].Value
        if ($zv -notmatch '[\u4e00-\u9fff]') { $zhBad += $k }
    }
    foreach ($k in $zhBad) {
        Write-Host "[FAIL] i18n.js 的 zh 键 $k 没有中文" -ForegroundColor Red; $fail++
    }
    # en / zh 值完全一致 → 疑似忘了翻（同上，langBtn 豁免）
    foreach ($k in $localeKeys['en']) {
        if ($k -eq 'langBtn') { continue }
        $ev = [regex]::Match($i18n, "(?sm)\ben\s*:\s*\{.*?^\s+${k}\s*:\s*'((?:[^'\\]|\\.)*)'").Groups[1].Value
        $zv = [regex]::Match($i18n, "(?sm)\bzh\s*:\s*\{.*?^\s+${k}\s*:\s*'((?:[^'\\]|\\.)*)'").Groups[1].Value
        if ($ev -and $ev -eq $zv) {
            Write-Host "[WARN] i18n.js 的键 $k 两种语言同值，疑似漏翻译: $ev" -ForegroundColor Yellow; $warn++
        }
    }
}
$allKeys = @{}
foreach ($loc in $localeKeys.Keys) { foreach ($k in $localeKeys[$loc]) { $allKeys[$k] = $true } }
$used = @()
$used += [regex]::Matches($html, "\bt\('([^']+)'\)") | ForEach-Object { $_.Groups[1].Value }
$appJs = Join-Path $WebDir 'app.js'
if (Test-Path $appJs) {
    $used += [regex]::Matches((Get-Content $appJs -Raw), "this\.t\('([^']+)'\)") | ForEach-Object { $_.Groups[1].Value }
}
foreach ($k in ($used | Sort-Object -Unique)) {
    if (-not $allKeys.ContainsKey($k)) {
        Write-Host "[FAIL] 模板/逻辑引用了字典里不存在的 i18n 键: $k" -ForegroundColor Red
        $fail++
    }
}
foreach ($k in ($localeKeys['en'] | Where-Object { $used -notcontains $_ -and $_ -notin @('effects', 'stages') })) {
    Write-Host "[WARN] i18n.js 里的键没人用: $k" -ForegroundColor Yellow
    $warn++
}

# 1) 图片引用 vs 磁盘文件
$refs = [regex]::Matches($blob, "img:\s*'([^']+)'") | ForEach-Object { $_.Groups[1].Value } | Sort-Object -Unique
$missing = $refs | Where-Object { $files -notcontains $_ }
foreach ($m in $missing) { Write-Host "[FAIL] 数据引用了不存在的图片: $m" -ForegroundColor Red; $fail++ }

$orphans = $files | Where-Object { $refs -notcontains $_ }
foreach ($o in $orphans) { Write-Host "[WARN] 未被任何数据引用的图片: $o" -ForegroundColor Yellow; $warn++ }

# 2) 重复 id
$ids = [regex]::Matches($blob, "id:\s*'([^']+)'") | ForEach-Object { $_.Groups[1].Value }
$dups = $ids | Group-Object | Where-Object { $_.Count -gt 1 }
foreach ($d in $dups) { Write-Host "[FAIL] id 重复: $($d.Name) x$($d.Count)" -ForegroundColor Red; $fail++ }

# 3) 演化配方原料必须是已知 id
$idSet = @{}
foreach ($i in $ids) { $idSet[$i] = $true }
foreach ($line in ($blob -split "`n")) {
    if ($line -match "id:\s*'([^']+)'") { $owner = $Matches[1] } else { continue }
    if ($line -match "req:\s*(\[\[.*?\]\])") {
        foreach ($mm in [regex]::Matches($Matches[1], "'([^']+)'")) {
            if (-not $idSet.ContainsKey($mm.Groups[1].Value)) {
                Write-Host "[FAIL] 演化 $($owner) 的原料 '$($mm.Groups[1].Value)' 不是任何物品 id" -ForegroundColor Red
                $fail++
            }
        }
    }
}

# 4) 角色引用（characters 数组用 name: 字段，这里只做 WARN）
$nameList = [regex]::Matches($blob, "name:\s*'([^']+)'") | ForEach-Object { $_.Groups[1].Value } | Sort-Object -Unique
foreach ($line in ($blob -split "`n")) {
    if ($line -notmatch "chars:\s*\[") { continue }
    foreach ($mm in [regex]::Matches([regex]::Match($line, "chars:\s*\[[^\]]*\]").Value, "'([^']+)'")) {
        if ($nameList -notcontains $mm.Groups[1].Value) {
            Write-Host "[WARN] 引用了未知角色名: $($mm.Groups[1].Value)" -ForegroundColor Yellow
            $warn++
        }
    }
}

# 5) manifest 图标
$manifestPath = Join-Path $WebDir 'manifest.json'
if (Test-Path $manifestPath) {
    $manifest = Get-Content $manifestPath -Raw | ConvertFrom-Json
    foreach ($icon in $manifest.icons) {
        if (-not (Test-Path (Join-Path $WebDir ($icon.src -replace '/', '\')))) {
            Write-Host "[FAIL] manifest.json 图标缺失: $($icon.src)" -ForegroundColor Red
            $fail++
        }
    }
}

# 6) 条目中文名：所有数据条目必须带 zh，且值里得有汉字
$zhNames = @()
$zhCount = 0
foreach ($line in ($data -split "`n")) {
    $entryMatch = [regex]::Match($line, "^\s*\{\s*(?:id|name):\s*(?:`"([^`"]+)`"|'([^']+)')")
    $entry = if ($entryMatch.Groups[1].Success) { $entryMatch.Groups[1].Value } else { $entryMatch.Groups[2].Value }
    if (-not $entry) { continue }
    if ($line -notmatch "zh:\s*'([^']*)'") {
        Write-Host "[FAIL] 条目 $entry 缺少 zh 中文条目名" -ForegroundColor Red
        $fail++
        continue
    }
    $zv = $Matches[1]
    if ($zv -notmatch '[\u4e00-\u9fff]') {
        Write-Host "[FAIL] 条目 $entry 的 zh 不含汉字: '$zv'" -ForegroundColor Red
        $fail++
        continue
    }
    if ($zv -match "'") {
        Write-Host "[FAIL] 条目 $entry 的 zh 含单引号，会撕碎 data.js 字符串" -ForegroundColor Red
        $fail++
    }
    $zhCount++
    $zhNames += $zv

    # 所有条目的描述都必须翻译；角色/建筑/奖杯的其他元数据也不能漏。
    $requiredZh = @()
    if ($line -match "^\s*\{\s*id:") { $requiredZh += 'descZh' }
    if ($line -match "\bloc:\s*") { $requiredZh += 'descZh' }
    if ($line -match "\bability:\s*") { $requiredZh += 'abilityZh' }
    if ($line -match "\bloc:\s*") { $requiredZh += 'locZh' }
    if ($line -match "\bnote:\s*") { $requiredZh += 'noteZh' }
    if ($line -match "\bunlock:\s*'Unlock condition") { $requiredZh += 'unlockZh' }
    foreach ($field in $requiredZh) {
        if ($line -notmatch "\b${field}:\s*'([^']+)'" -or $Matches[1] -notmatch '[\u4e00-\u9fff]') {
            Write-Host "[FAIL] 条目 $entry 缺少含汉字的 $field" -ForegroundColor Red
            $fail++
        }
    }
}
foreach ($d in ($zhNames | Group-Object | Where-Object { $_.Count -gt 1 })) {
    Write-Host "[WARN] 中文名重复: $($d.Name) x$($d.Count)" -ForegroundColor Yellow
    $warn++
}

# 7) 译文数值契约：中文只能是英文的翻译，不能改数字
#    按多重集比（中文常把“造成 X 伤害、持续 Y 秒”语序调换），所以能拦填错值，
#    拦不了两个同位类型互换——那一类必须人工抽查（上游 effectCn 自己就把 Soul Reaver 写反过）
foreach ($line in ($data -split "`n")) {
    $entryMatch = [regex]::Match($line, "^\s*\{\s*(?:id|name):\s*(?:`"([^`"]+)`"|'([^']+)')")
    $entry = if ($entryMatch.Groups[1].Success) { $entryMatch.Groups[1].Value } else { $entryMatch.Groups[2].Value }
    if (-not $entry) { continue }
    foreach ($pair in @(@('desc', 'descZh'), @('ability', 'abilityZh'))) {
        $enField, $zhField = $pair
        if ($line -notmatch "${zhField}:\s*'([^']*)'") { continue }
        $zv = $Matches[1]
        if ($zv -notmatch '[\u4e00-\u9fff]') { Write-Host "[FAIL] 条目 $entry 的 $zhField 不含汉字" -ForegroundColor Red; $fail++ }
        if ($zv -match '[{}]') { Write-Host "[FAIL] 条目 $entry 的 $zhField 残留占位符" -ForegroundColor Red; $fail++ }
        $enMatch = [regex]::Match($line, "$($enField):\s*(?:`"([^`"]*)`"|'([^']*)')")
        if (-not $enMatch.Success) { Write-Host "[FAIL] 条目 $entry 有 $zhField 却没有 $enField" -ForegroundColor Red; $fail++; continue }
        $ev = if ($enMatch.Groups[1].Success) { $enMatch.Groups[1].Value } else { $enMatch.Groups[2].Value }
        $dn = (([regex]::Matches($ev, '\d+(?:\.\d+)?') | ForEach-Object { $_.Value }) | Sort-Object) -join ','
        $zn = (([regex]::Matches($zv, '\d+(?:\.\d+)?') | ForEach-Object { $_.Value }) | Sort-Object) -join ','
        if ($dn -ne $zn) {
            Write-Host "[FAIL] 条目 $entry 的 $zhField 数字与 $enField 不一致: en[$dn] vs zh[$zn]" -ForegroundColor Red
            $fail++
        }
        if ($enField -eq 'desc') { $zhDescCount++ }
    }
}

# 8) 效果标签与关卡名的字典覆盖：新增数据时必须同步翻译
$effects = @{}
$stages = @{}
foreach ($loc in 'en', 'zh') {
    $blk = [regex]::Match($i18n, "(?sm)\b${loc}\s*:\s*\{(.*?)^    \}").Groups[1].Value
    $effects[$loc] = @{}
    $stages[$loc] = @{}
    foreach ($map in @('effects', 'stages')) {
        $body = [regex]::Match($blk, "(?s)\b$map\s*:\s*\{([^}]*)\}").Groups[1].Value
        foreach ($mm in [regex]::Matches($body, "'([^']+)'\s*:\s*'([^']*)'")) {
            if ($map -eq 'effects') { $effects[$loc][$mm.Groups[1].Value] = $mm.Groups[2].Value }
            else { $stages[$loc][$mm.Groups[1].Value] = $mm.Groups[2].Value }
        }
    }
}
$fxValues = [regex]::Matches($data, "\bfx:\s*\[([^\]]*)\]") | ForEach-Object {
    [regex]::Matches($_.Groups[1].Value, "'([^']+)'") | ForEach-Object { $_.Groups[1].Value }
} | Sort-Object -Unique
foreach ($fx in $fxValues) {
    foreach ($loc in 'en', 'zh') {
        if (-not $effects[$loc].ContainsKey($fx)) { Write-Host "[FAIL] i18n.js 的 $loc effects 缺标签: $fx" -ForegroundColor Red; $fail++ }
    }
    if ($effects['zh'][$fx] -notmatch '[\u4e00-\u9fff]') { Write-Host "[FAIL] 效果标签 $fx 没有中文" -ForegroundColor Red; $fail++ }
}
$stageValues = @()
$stageValues += [regex]::Matches($data, "\bloc:\s*'([^']+)'") | ForEach-Object { $_.Groups[1].Value }
$stageValues += [regex]::Matches($data, "\bunlock:\s*'Clear (The [^']+)'") | ForEach-Object { $_.Groups[1].Value }
foreach ($stage in ($stageValues | Sort-Object -Unique)) {
    foreach ($loc in 'en', 'zh') {
        if (-not $stages[$loc].ContainsKey($stage)) { Write-Host "[FAIL] i18n.js 的 $loc stages 缺关卡: $stage" -ForegroundColor Red; $fail++ }
    }
    if ($stages['zh'][$stage] -notmatch '[\u4e00-\u9fff]') { Write-Host "[FAIL] 关卡 $stage 没有中文" -ForegroundColor Red; $fail++ }
}

# 9) 扩展包（DLC）标记契约：dlc 只能是 dlcPacks 里登记过的包名，且隐藏时不会留下隐形配方
if ($data -notmatch "const dlcPacks\s*=\s*\[") {
    Write-Host '[FAIL] data.js 缺 dlcPacks 声明（扩展包标记的白名单，没数据也得留空数组）' -ForegroundColor Red
    $fail++
}
$packBlock = [regex]::Match($data, "(?s)const dlcPacks\s*=\s*\[(.*?)\]").Groups[1].Value
$packNames = @(if ($packBlock) { [regex]::Matches($packBlock, "'([^']+)'") | ForEach-Object { $_.Groups[1].Value } })
$dlcEntries = @{}
$dlcMarked = 0
$packHits = @{}
foreach ($line in ($data -split "`n")) {
    $entryMatch = [regex]::Match($line, "^\s*\{\s*(?:id|name):\s*(?:`"([^`"]+)`"|'([^']+)')")
    if (-not $entryMatch.Success) { continue }
    $entry = if ($entryMatch.Groups[1].Success) { $entryMatch.Groups[1].Value } else { $entryMatch.Groups[2].Value }
    if ($line -notmatch "\bdlc:\s*'([^']*)'") { continue }
    $pack = $Matches[1]
    $dlcMarked++
    $dlcEntries[$entry] = $true
    if ($pack -eq '') {
        Write-Host "[FAIL] 条目 $entry 的 dlc 是空值（要标包名，不标就删字段）" -ForegroundColor Red
        $fail++
    } else {
        $packHits[$pack] = 1 + [int]$packHits[$pack]
        if ($packNames -notcontains $pack) {
            Write-Host "[FAIL] 条目 $entry 标了未登记的扩展包 '$pack'（先加进 data.js 的 dlcPacks）" -ForegroundColor Red
            $fail++
        }
    }
}
foreach ($p in $packNames) {
    if (-not $packHits.ContainsKey($p)) {
        Write-Host "[WARN] 扩展包 $p 登记在 dlcPacks 里但没有任何条目使用" -ForegroundColor Yellow
        $warn++
    }
}
# 本体条目的配方若引用扩展包条目，默认隐藏时玩家会看到一个缺料却永远买不到原料的目标
foreach ($line in ($data -split "`n")) {
    $entryMatch = [regex]::Match($line, "^\s*\{\s*(?:id|name):\s*(?:`"([^`"]+)`"|'([^']+)')")
    if (-not $entryMatch.Success) { continue }
    $entry = if ($entryMatch.Groups[1].Success) { $entryMatch.Groups[1].Value } else { $entryMatch.Groups[2].Value }
    if ($line -match "\bdlc:\s*'") { continue }
    if ($line -notmatch "req:\s*(\[\[.*?\]\])") { continue }
    foreach ($mm in [regex]::Matches($Matches[1], "'([^']+)'")) {
        if ($dlcEntries.ContainsKey($mm.Groups[1].Value)) {
            Write-Host "[FAIL] 本体条目 $entry 的配方引用了扩展包原料 $($mm.Groups[1].Value)（该条目也必须标 dlc）" -ForegroundColor Red
            $fail++
        }
    }
}

Write-Host ''
Write-Host ('汇总: 引用图片 {0} / 磁盘 {1} / 物品 id {2} / 中文名 {7} / 中文描述 {9} / i18n 键 {3} / 扩展包 {10} / DLC 条目 {11} / index {4} 行 / data {5} 行 / FAIL {6} / WARN {8}' -f `
        $refs.Count, $files.Count, $ids.Count, $localeKeys['en'].Count, ($html -split "`n").Count, ($data -split "`n").Count, $fail, $zhCount, $warn, $zhDescCount, $packNames.Count, $dlcMarked)
if ($fail -gt 0) { Write-Host '校验未通过' -ForegroundColor Red; exit 1 }
Write-Host '校验通过' -ForegroundColor Green
exit 0

