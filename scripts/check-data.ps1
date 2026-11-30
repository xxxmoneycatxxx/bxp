# 数据 / 资产一致性校验（发布守门脚本，也被 .github/workflows/deploy.yml 调用）
#
# 校验项：
#   [FAIL] index.html 加载了 data.js，且没有把数据数组又定义回自己体内（拆分后的契约）
#   [FAIL] index.html 加载了 app.css / app.js，且没有内联 <style> 或内联应用 <script> 回归
#   [FAIL] data.js 里每个顶层数组都导出到 window
#   [FAIL] sw.js 的 SHELL 列表包含 data.js / app.css / app.js（否则 PWA 首屏离线时拿不全）
#   [FAIL] 每个 img: '...' 都能在 images/ 找到文件
#   [FAIL] 物品 id 不重复
#   [FAIL] 演化配方 req: [['A','B']] 里的每个原料 id 都真实存在（写错会导致静默无法演化）
#   [FAIL] manifest.json 声明的图标文件不存在
#   [WARN] images/ 里从未被引用的图片（孤儿资产）
#   [WARN] chars: ['The Warrior'] 里引用了不存在的角色名
#
# 用法：powershell -NoProfile -File scripts\check-data.ps1 [-WebDir <path>]
# 退出码：0 = 通过（可能含 WARN），1 = 有不一致

param([string]$WebDir = '')

if (-not $WebDir) { $WebDir = Join-Path (Split-Path -Parent $PSScriptRoot) 'www' }
$index = Join-Path $WebDir 'index.html'
$dataJs = Join-Path $WebDir 'data.js'
$swJs = Join-Path $WebDir 'sw.js'
$imgDir = Join-Path $WebDir 'images'

if (-not (Test-Path $index) -or -not (Test-Path $imgDir)) {
    Write-Host "找不到 $index 或 $imgDir" -ForegroundColor Red
    exit 1
}

$html = Get-Content $index -Raw
$data = if (Test-Path $dataJs) { Get-Content $dataJs -Raw } else { '' }
$sw = if (Test-Path $swJs) { Get-Content $swJs -Raw } else { '' }
$blob = $html + "`n" + $data          # 数据现在住在 data.js，查找要跨两个文件
$files = (Get-ChildItem $imgDir -File).Name
$fail = 0
$warn = 0
$names = 'baseBalls', 'evoBalls', 'basePassives', 'evoPassives', 'characters', 'buildings', 'trophies'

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
foreach ($sh in 'data.js', 'app.css', 'app.js') {
    $shRe = [regex]::Escape($sh)
    if ($sw -and $sw -notmatch "SHELL\s*=\s*\[[^\]]*'${shRe}'") {
        Write-Host "[FAIL] sw.js 的 SHELL 列表缺 $sh，离线首屏会拿不全" -ForegroundColor Red
        $fail++
    }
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

Write-Host ''
Write-Host ('汇总: 引用图片 {0} / 磁盘 {1} / 物品 id {2} / index {3} 行 / data {4} 行 / FAIL {5} / WARN {6}' -f `
        $refs.Count, $files.Count, $ids.Count, ($html -split "`n").Count, ($data -split "`n").Count, $fail, $warn)
if ($fail -gt 0) { Write-Host '校验未通过' -ForegroundColor Red; exit 1 }
Write-Host '校验通过' -ForegroundColor Green
exit 0

