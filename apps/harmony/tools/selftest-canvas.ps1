# 画布自测（真机）：打开「导图自测」（手指书写）→ 写几行 → 统计引擎重画各阶段耗时、
# GPU 帧统计（落笔→上屏）、合成器帧率，并截图。只在墨图窗口在前台时注入输入。
# 用法：pwsh apps/harmony/tools/selftest-canvas.ps1 [-Tag 18] [-Device 192.168.0.11:35311]
param(
    [string]$Device = '192.168.0.11:35311',
    [string]$Tag = (Get-Date -Format 'MMdd-HHmm')
)
$ErrorActionPreference = 'Stop'
$hdc = 'D:\APPS\DevEco Studio\sdk\default\openharmony\toolchains\hdc.exe'
$out = Join-Path $PSScriptRoot '..\screenshots'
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
function Stat([double[]]$a) {
    if ($a.Count -eq 0) { return '-' }
    $s = $a | Sort-Object
    return ('均 {0:N1} / P95 {1:N1} / 峰 {2:N1}' -f ($a | Measure-Object -Average).Average, $s[[math]::Min($s.Count - 1, [math]::Floor($s.Count * 0.95))], $s[-1])
}

# map-test-ink：打开「导图自测」并开手指书写（uinput 注入的笔在 C 层报成手指，开手指书写才走同一条书写路径）
Shell 'aa force-stop com.motu.notes' | Out-Null
Shell 'aa start -a EntryAbility -b com.motu.notes --ps motu.debugPage map-test-ink' | Out-Null
Start-Sleep -Seconds 4
Assert-Foreground
Shell 'hilog -r' | Out-Null

# 写 3 行折线
$job = Start-Job -ScriptBlock { param($p) pwsh -NoProfile -File $p -Seconds 8 } -ArgumentList (Join-Path $PSScriptRoot 'composer-fps.ps1')
Start-Sleep -Milliseconds 800
Assert-Foreground
for ($row = 0; $row -lt 3; $row++) {
    $y = 420 + $row * 150
    for ($k = 0; $k -lt 6; $k++) {
        $x1 = 1300 + $k * 160; $x2 = $x1 + 110
        Shell "uinput -S -m $x1 $y $x2 $($y + 80) 160" | Out-Null
        Shell "uinput -S -m $x2 $($y + 80) $($x2 + 40) $y 100" | Out-Null
    }
}
$fps = Receive-Job $job -Wait
Remove-Job $job
Snap 'canvas-written'

$log = Shell 'hilog -x' | Select-String -Pattern '引擎重画|帧统计|报点预测'
$draw = @(); $hand = @(); $alloc = @(); $lat = @(); $latMax = @(); $frames = @()
foreach ($l in $log) {
    if ($l.Line -match '绘制 ([\d.]+) / 状态 [\d.]+ / 比较 [\d.]+ / 申请(\(新\))? ([\d.]+) / 拷贝 ([\d.]+) / 交接 ([\d.]+)') {
        $draw += [double]$Matches[1]; $alloc += [double]$Matches[3]; $hand += ([double]$Matches[3] + [double]$Matches[4] + [double]$Matches[5])
    }
    if ($l.Line -match 'fps=([\d.]+) .*输入→上屏 均([\d.]+)/峰([\d.]+)ms') {
        $frames += [double]$Matches[1]; $lat += [double]$Matches[2]; $latMax += [double]$Matches[3]
    }
}
$report = @(
    "引擎重画 $($draw.Count) 次：绘制 $(Stat $draw) ms；申请+拷贝+交接 $(Stat $hand) ms（其中申请 $(Stat $alloc) ms）",
    "GPU 帧统计：fps $(Stat $frames)；落笔→上屏 均值 $(Stat $lat) ms，峰值 $(Stat $latMax) ms",
    ($log | Where-Object { $_.Line -match '报点预测' } | Select-Object -First 1 | ForEach-Object { '预测：' + ($_.Line -replace '.*MoTu: ', '') })
) + @('合成器：') + $fps
$report | Set-Content -Encoding utf8 (Join-Path $out "$Tag-canvas-perf.txt")
$report | ForEach-Object { Write-Host $_ }
