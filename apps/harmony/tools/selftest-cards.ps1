# 卡片画布自测（真机，文档/05-导图交互设计.md）：打开「导图自测」→ 底部 ToolBar「选择」→ 卡片工具栏「新卡片」
# 在视口中央建卡（标题编辑框自动获得焦点）→ 输入标题回车 → 「下游」建子卡片并输入标题 → 点回第一张 →
# 按住移动把手（四向箭头）来回拖，同时取合成器帧率与引擎重画耗时 → 「整理」。每步截图存 screenshots/<Tag>-*.jpeg。
# 只在墨图窗口在前台时注入输入。注入的触摸走手指路径：按在卡片 / 把手上转发引擎，空白处是平移 / 点按。
# 用法：pwsh apps/harmony/tools/selftest-cards.ps1 [-Tag 31] [-Device 192.168.0.11:35311]
param(
    [string]$Device = '192.168.0.11:35311',
    [string]$Tag = (Get-Date -Format 'MMdd-HHmm')
)
$ErrorActionPreference = 'Stop'
$hdc = 'D:\APPS\DevEco Studio\sdk\default\openharmony\toolchains\hdc.exe'
$out = Join-Path $PSScriptRoot '..\screenshots'
$tmp = Join-Path ([IO.Path]::GetTempPath()) 'motu-selftest'
New-Item -ItemType Directory -Force $tmp | Out-Null
function Shell([string]$cmd) { & $hdc -t $Device shell $cmd }
function Assert-Foreground {
    $wins = Shell "hidumper -s WindowManagerService -a '-a'"
    $visible = @()
    foreach ($l in $wins) { if ("$l" -match '^-{20,}$' -and $visible.Count -gt 0) { break }; $visible += "$l" }
    if (-not ($visible -match '^notes\d')) { throw '墨图不在前台，停止注入输入' }
}
function Snap([string]$name) {
    Shell 'snapshot_display -f /data/local/tmp/selftest.jpeg' | Out-Null
    & $hdc -t $Device file recv /data/local/tmp/selftest.jpeg (Join-Path $out "$Tag-$name.jpeg") | Out-Null
}
function Tap([double]$x, [double]$y) { Assert-Foreground; Shell "uitest uiInput click $([int]$x) $([int]$y)" | Out-Null }
function Swipe([double]$x1, [double]$y1, [double]$x2, [double]$y2, [int]$v = 600) {
    Assert-Foreground; Shell "uitest uiInput swipe $([int]$x1) $([int]$y1) $([int]$x2) $([int]$y2) $v" | Out-Null
}
function TypeTitle([string]$text) {
    Start-Sleep -Milliseconds 900
    Assert-Foreground
    Shell "uitest uiInput text $text" | Out-Null
    Shell 'uitest uiInput keyEvent 2054' | Out-Null  # 回车提交
    Start-Sleep -Milliseconds 700
}

# 控件树：按 text / 无障碍文字找控件中心（物理像素）
function Get-Layout {
    Shell 'uitest dumpLayout -p /data/local/tmp/selftest-layout.json' | Out-Null
    $f = Join-Path $tmp 'layout.json'
    & $hdc -t $Device file recv /data/local/tmp/selftest-layout.json $f | Out-Null
    return Get-Content $f -Raw -Encoding utf8 | ConvertFrom-Json -Depth 200
}
function Find-Node($node, [string]$text, [string]$type = '') {
    $a = $node.attributes
    if ($a -and (($text.Length -gt 0 -and ($a.text -eq $text -or $a.description -eq $text -or $a.accessibilityText -eq $text)) -or
            ($type.Length -gt 0 -and $a.type -eq $type))) {
        if ($a.bounds -match '\[(\d+),(\d+)\]\[(\d+),(\d+)\]') {
            return [pscustomobject]@{ X1 = [int]$Matches[1]; Y1 = [int]$Matches[2]; X2 = [int]$Matches[3]; Y2 = [int]$Matches[4]
                X = ([int]$Matches[1] + [int]$Matches[3]) / 2; Y = ([int]$Matches[2] + [int]$Matches[4]) / 2 }
        }
    }
    foreach ($c in $node.children) { $r = Find-Node $c $text $type; if ($r) { return $r } }
    return $null
}
function Find([string]$text) {
    $n = Find-Node (Get-Layout) $text
    if (-not $n) { throw "找不到控件「$text」" }
    return $n
}

Shell 'aa force-stop com.motu.notes' | Out-Null
Shell 'aa start -a EntryAbility -b com.motu.notes --ps motu.debugPage map-test' | Out-Null
Start-Sleep -Seconds 4
Assert-Foreground
Snap 'cards-open'

# 1. 底部 ToolBar「选择」→ 卡片工具栏出现
$sel = Find '选择'
Tap $sel.X $sel.Y
Start-Sleep -Milliseconds 700
$layout = Get-Layout
$canvas = Find-Node $layout '' 'XComponent'
$add = Find-Node $layout '新卡片'
if (-not $canvas -or -not $add) { throw '没找到画布或卡片工具栏' }
$px = ($add.X2 - $add.X1) / 54  # 工具按钮宽 54 vp
$cx = ($canvas.X1 + $canvas.X2) / 2; $cy = ($canvas.Y1 + $canvas.Y2) / 2
Write-Host ("画布中心 ({0},{1})，1 vp = {2:N2} px" -f $cx, $cy, $px)

# 2. 新卡片：视口中央建卡，编辑框自动获得焦点
Tap $add.X $add.Y
TypeTitle '甲'
Snap 'cards-added'

# 3. 下游：在“甲”右侧建子卡片并编辑
$child = Find '下游'
Tap $child.X $child.Y
TypeTitle '乙'
Snap 'cards-child'

# 4. 点回“甲”，按住它上方的移动把手（框顶上方 36 vp；卡片高 44 vp）来回拖，同时采帧率
Tap $cx $cy
Start-Sleep -Milliseconds 600
$hx = $cx; $hy = $cy - (22 + 36) * $px
Shell 'hilog -r' | Out-Null
$job = Start-Job -ScriptBlock { param($p, $d) pwsh -NoProfile -File $p -Seconds 7 -Device $d } -ArgumentList (Join-Path $PSScriptRoot 'composer-fps.ps1'), $Device
Start-Sleep -Milliseconds 700
Swipe $hx $hy ($hx + 300 * $px) ($hy + 120 * $px) 500
Swipe ($hx + 300 * $px) ($hy + 120 * $px) $hx $hy 500
Swipe $hx $hy ($hx - 200 * $px) ($hy - 80 * $px) 500
$fps = Receive-Job $job -Wait
Remove-Job $job
Snap 'cards-dragged'
$draw = Shell 'hilog -x' | Select-String -Pattern '引擎重画' | Select-Object -Last 12 | ForEach-Object { $_.Line -replace '.*MoTu: ', '' }

# 5. 整理
$tidy = Find '整理'
Tap $tidy.X $tidy.Y
Start-Sleep -Milliseconds 900
Snap 'cards-tidy'

$report = @('卡片拖动时合成器：') + $fps + @('', '引擎重画（最近 12 帧）：') + $draw
$report | Set-Content -Encoding utf8 (Join-Path $out "$Tag-cards-perf.txt")
$report | ForEach-Object { Write-Host $_ }
