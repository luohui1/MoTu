# 真笔手感对照（需要人用真笔写）：平板依次打开 ① 墨图手写页（Pen Kit）② 华为笔记 ③ 墨图导图页（自研画布），
# 每个页面打开后等 3 秒，再采 12 秒合成器帧率；书写者看到页面切换就开始连续写，直到下一个页面出现。
# 结果：screenshots/<Tag>-compare-*.txt / .jpeg，最后打印对比表。
# 用法：pwsh apps/harmony/tools/compare-pen.ps1 [-Tag 23] [-Seconds 12]
param(
    [string]$Device = '192.168.0.11:35311',
    [string]$Tag = (Get-Date -Format 'MMdd-HHmm'),
    [int]$Seconds = 12
)
$hdc = 'D:\APPS\DevEco Studio\sdk\default\openharmony\toolchains\hdc.exe'
$out = Join-Path $PSScriptRoot '..\screenshots'
function Shell([string]$cmd) { & $hdc -t $Device shell $cmd }

$cases = @(
    @{ key = 'motu-penkit'; label = '墨图手写页（Pen Kit）'; start = 'aa start -a EntryAbility -b com.motu.notes --ps motu.debugPage ink-test'; wait = 3 },
    @{ key = 'hinote'; label = '华为笔记（请打开任意一页）'; start = 'aa start -b com.huawei.hmos.hinote -a HiNotePcMainAbility'; wait = 8 },
    @{ key = 'motu-canvas'; label = '墨图导图页（自研画布）'; start = 'aa start -a EntryAbility -b com.motu.notes --ps motu.debugPage map-test'; wait = 3 }
)
$summary = @()
foreach ($c in $cases) {
    Shell $c.start | Out-Null
    Start-Sleep -Seconds (4 + $c.wait)
    $file = Join-Path $out "$Tag-compare-$($c.key).txt"
    $lines = pwsh -NoProfile -File (Join-Path $PSScriptRoot 'composer-fps.ps1') -Device $Device -Seconds $Seconds -Out $file
    Shell 'snapshot_display -f /data/local/tmp/cmp.jpeg' | Out-Null
    & $hdc -t $Device file recv /data/local/tmp/cmp.jpeg (Join-Path $out "$Tag-compare-$($c.key).jpeg") | Out-Null
    # 只看“在写”的秒（≥30 帧），取帧数与 P95 的中位数
    $busy = @()
    foreach ($l in $lines) {
        if ("$l" -match '：(\d+) 帧，间隔 P50 ([\d.]+) ms / P95 ([\d.]+) ms') {
            if ([int]$Matches[1] -ge 30) { $busy += , @([int]$Matches[1], [double]$Matches[2], [double]$Matches[3]) }
        }
    }
    if ($busy.Count -gt 0) {
        $fr = ($busy | ForEach-Object { $_[0] } | Sort-Object)[[math]::Floor($busy.Count / 2)]
        $p95 = ($busy | ForEach-Object { $_[2] } | Sort-Object)[[math]::Floor($busy.Count / 2)]
        $summary += "$($c.label)：书写中 $($busy.Count) 秒，每秒帧数中位 $fr，帧间隔 P95 中位 $p95 ms"
    } else {
        $summary += "$($c.label)：没有采到书写中的秒（≥30 帧）"
    }
}
$summary | Set-Content -Encoding utf8 (Join-Path $out "$Tag-compare-summary.txt")
$summary | ForEach-Object { Write-Host $_ }
