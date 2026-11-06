# 性能基线（真机，文档/06 D6，作合并门禁）：
#   1) 打开「性能基线」导图（第一次打开时引擎铺 1000 张卡片 + 1500 条线，aa start ... --ps motu.debugPage perf-test）；
#   2) 冷启动：强停后再启动，从系统拉起进程到 EngineView 打开这篇笔记的时间（hilog 时间戳差）；
#   3) 手指平移画布 5 下，同时取合成器帧率（composer-fps.ps1 的同一套统计）；
#   4) 截图 + 结果写 screenshots/perf-baseline.txt。只在墨图在前台时注入输入；只动「性能基线」这一篇。
# 用法：pwsh apps/harmony/tools/perf-baseline.ps1 [-Device 192.168.0.11:38351]
param(
    [string]$Device = '192.168.0.11:38351'
)
$ErrorActionPreference = 'Stop'
$script:Device = $Device
. (Join-Path $PSScriptRoot 'rich-lib.ps1')
$out = Join-Path $PSScriptRoot '..\screenshots\perf-baseline.txt'

function Start-Perf {
    Shell "aa start -a EntryAbility -b com.motu.notes --ps motu.debugPage perf-test" | Out-Null
    for ($i = 0; $i -lt 15; $i++) {
        Start-Sleep -Milliseconds 800
        if (Logs 'EngineView 打开') { return }
    }
    throw '没打开性能基线笔记'
}

# 1) 先打开一次（第一次会铺卡片），等存盘
Shell 'hilog -r' | Out-Null
Start-Perf
Start-Sleep -Seconds 4
Assert-Foreground
Snap 'perf-1000-open'

# 2) 冷启动
Shell 'aa force-stop com.motu.notes' | Out-Null
Start-Sleep -Seconds 2
Shell 'hilog -r' | Out-Null
Start-Perf
Start-Sleep -Seconds 2
$lines = Shell 'hilog -x'
$t0 = $null; $t1 = $null
foreach ($l in $lines) {
    if ($l -match '^(\d\d-\d\d \d\d:\d\d:\d\d\.\d\d\d)') {
        $ts = [datetime]::ParseExact($Matches[1], 'MM-dd HH:mm:ss.fff', $null)
        if ($null -eq $t0 -and $l -match 'com\.motu\.notes' -and $l -match 'AppKit|AbilityMgr|AMS|AppMS') { $t0 = $ts }
        if ($null -eq $t1 -and $l -match 'EngineView 打开') { $t1 = $ts }
    }
}
$cold = if ($t0 -and $t1) { [int]($t1 - $t0).TotalMilliseconds } else { -1 }
Assert-Foreground
Snap 'perf-1000-cold'

# 3) 平移帧率：画布中部左右 / 上下拖 5 下
$fpsFile = Join-Path $script:tmp 'perf-fps.txt'
Remove-Item $fpsFile -ErrorAction SilentlyContinue
$job = Start-Job -ScriptBlock {
    param($dev, $tools, $f)
    pwsh -File (Join-Path $tools 'composer-fps.ps1') -Device $dev -Seconds 9 -Out $f | Out-Null
} -ArgumentList $Device, $PSScriptRoot, $fpsFile
Start-Sleep -Milliseconds 800
$moves = @(@(1900, 1000, 900, 1000), @(900, 1000, 1900, 1000), @(1400, 1300, 1400, 700), @(1400, 700, 1400, 1300), @(1900, 1200, 900, 800))
foreach ($m in $moves) {
    Assert-Foreground
    Shell "uitest uiInput swipe $($m[0]) $($m[1]) $($m[2]) $($m[3]) 1200" | Out-Null
}
Wait-Job $job | Out-Null
$fps = if (Test-Path $fpsFile) { Get-Content $fpsFile -Encoding utf8 } else { @('没有采到帧') }
Snap 'perf-1000-panned'

$report = @(
    "性能基线（真机 MatePad 11.5 S，横屏，$((Shell 'date "+%Y-%m-%d %H:%M"') -join '')（平板时间）；1000 张卡片 + 1500 条线，tools/perf-baseline.ps1）",
    "冷启动（系统拉起进程 → EngineView 打开这篇笔记）：$cold ms",
    '手指平移 5 下时的合成器帧率（每秒一行，只看有拖动的那几秒）：'
) + ($fps | ForEach-Object { "  $_" })
$report | Set-Content -Encoding utf8 $out
$report
