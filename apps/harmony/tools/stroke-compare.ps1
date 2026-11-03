# 书写中 / 抬笔后笔迹对比（真机）：用测试包 entry_test 的 PenInject#wave 注入一笔慢速手写笔正弦波，
# 书写中途截一张、抬笔后再截一张，裁同一区域并排放大，并量笔迹平均粗细（tools/stroke-measure.py）。
# 前提：已装 entry 与 entry_test。aa test 会先把测试运行器的页面拉到前台，所以由测试用例按 -Start 把目标页面拉回来：
#   -Start penlab：测试模块的 Pen Kit 实验页（-Side 左侧留白 vp、-Top 顶部留白 vp、-WidthRatio / -HeightRatio；
#                  -Side2：拉起 1.5 秒后把左侧留白改成它，模拟侧栏展开 / 收起时组件不重建只改尺寸）；
#   -Start entry：墨图主界面（-Page 传 motu.debugPage，如 ink-test）；不传 = 不切换（目标页面要自己保证在最上面）。
#   -Tap x,y：拉起后、注入前先用手指点一下（导图页先点底栏“笔”）。
# 用法：pwsh apps/harmony/tools/stroke-compare.ps1 -Tag 1103-penkit -Start penlab -Side 320 [-X 700 -Y 900 -W 1400 -H 100 -Speed 300 -Pressure 0.6 -MidMs 9000]
# 真笔模式：-Manual（不注入；倒数 3 秒后请用真笔在 -X/-Y/-W/-H 框住的区域里慢慢写一笔横向的线，-Burst 张连拍期间写完抬笔），
#   例：pwsh apps/harmony/tools/stroke-compare.ps1 -Tag 1103-real-ink -Manual -Burst 14 -X 700 -Y 900 -W 1400 -H 150
# 结果：apps/harmony/screenshots/<Tag>-mid.jpeg、<Tag>-after.jpeg、<Tag>-compare.png（上：书写中，下：抬笔后）、<Tag>-width.txt
param(
    [string]$Device = '192.168.0.11:35311',
    [Parameter(Mandatory = $true)][string]$Tag,
    [int]$X = 700, [int]$Y = 900, [int]$W = 1400, [int]$H = 100,
    [int]$Speed = 300, [double]$Pressure = 0.6, [int]$MidMs = 9000, [double]$Periods = 3,
    # 书写中连拍张数（设备端循环 snapshot_display，约 0.2 秒一张）；0 = 只在 MidMs 拍一张
    [int]$Burst = 0,
    # 真笔模式：不注入，人用真笔写
    [switch]$Manual,
    [string]$Start = '', [string]$Page = '', [string]$Tap = '', [double]$Side = 0, [double]$Side2 = -1, [double]$Top = 0, [double]$WidthRatio = -1, [double]$HeightRatio = -1,
    [string]$Bundle = 'com.motu.notes'
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$hdc = 'D:\APPS\DevEco Studio\sdk\default\openharmony\toolchains\hdc.exe'
$out = Resolve-Path (Join-Path $PSScriptRoot '..\screenshots')

function Shell([string]$cmd) { & $hdc -t $Device shell $cmd }
function Snap([string]$name) {
    Shell "snapshot_display -f /data/local/tmp/sc-$name.jpeg" | Out-Null
    $dst = Join-Path $out "$Tag-$name.jpeg"
    & $hdc -t $Device file recv "/data/local/tmp/sc-$name.jpeg" $dst | Out-Null
    return $dst
}
# 焦点窗口必须是墨图（notesN）：窗口列表里有 notesN 不代表它在前台，要按 “Focus window: <窗口号>” 找到那一行。
# 平板是共用的，用户可能正在别的应用里（比如浏览器里计时做题），这时一律不装机、不拉起、不注入。
function Get-FocusWindowName {
    $wins = & $hdc -t $Device shell "hidumper -s WindowManagerService -a '-a'"
    $m = $wins | Select-String -Pattern '^Focus window:\s*(\d+)' | Select-Object -First 1
    if (-not $m) { return '' }
    $fid = $m.Matches[0].Groups[1].Value
    foreach ($l in $wins) {
        $c = "$l".Trim() -split '\s+'
        if ($c.Count -ge 4 -and $c[3] -eq $fid) { return $c[0] }
    }
    return ''
}
function Assert-MotuFocused {
    $name = Get-FocusWindowName
    if ($name -notmatch '^notes\d') { throw "焦点窗口是 '$name'，不是墨图，停止（用户可能正在用平板）" }
}
# 平板共用：有别的自测在跑就不注入
$busy = Shell "ps -ef | grep -E 'uitest|SP_daemon' | grep -v grep"
if ("$busy".Trim().Length -gt 0) { throw "平板上有别的自测在跑：$busy" }
# 带 -Start 也要求墨图已经在前台：用例会 startAbility，不能盖到用户正在用的应用上
Assert-MotuFocused
$targs = "-s motu_x $X -s motu_y $Y -s motu_w $W -s motu_h $H -s motu_speed $Speed -s motu_pressure $Pressure -s motu_periods $Periods -s motu_hold $(if ($Burst -gt 0) { 20000 } else { 4000 })"
if ($Start) { $targs += " -s motu_start $Start -s motu_side $Side -s motu_side2 $Side2 -s motu_top $Top -s motu_wr $WidthRatio -s motu_hr $HeightRatio" }
if ($Page) { $targs += " -s motu_page $Page" }
if ($Tap) { $targs += " -s motu_tap $Tap" }
Shell 'hilog -r' | Out-Null
$job = $null
if ($Manual) {
    if ($Burst -le 0) { $Burst = 14 }
    foreach ($n in 3, 2, 1) { Write-Host "真笔模式：$n 秒后开始连拍，请在框内慢慢写一笔横线，连拍结束前抬笔"; Start-Sleep 1 }
} else {
    $job = Start-Job -ScriptBlock { param($h, $d, $b, $a)
        & $h -t $d shell "aa test -b $b -m entry_test -s unittest OpenHarmonyTestRunner -s class PenInject#wave $a -s timeout 120000"
    } -ArgumentList $hdc, $Device, $Bundle, $targs
    Start-Sleep -Milliseconds $MidMs
}
$mids = @()
if ($Burst -gt 0) {
    $loop = (1..$Burst | ForEach-Object { "snapshot_display -f /data/local/tmp/sc-b$_.jpeg >/dev/null" }) -join '; '
    Shell $loop | Out-Null
    foreach ($i in 1..$Burst) {
        $dst = Join-Path $out "$Tag-b$i.jpeg"
        & $hdc -t $Device file recv "/data/local/tmp/sc-b$i.jpeg" $dst | Out-Null
        $mids += $dst
    }
} else {
    $mids += Snap 'mid'
}
# 抬笔后：等日志出现 MOTU_STROKE_DONE 再过 1.5 秒截图（测试结束后应用进程会被收掉，不能等到 aa test 返回）
$deadline = (Get-Date).AddSeconds($(if ($Manual) { 0 } else { 90 }))
while ((Get-Date) -lt $deadline) {
    if ((Shell 'hilog -x' | Select-String -SimpleMatch 'MOTU_STROKE_DONE')) { break }
    Start-Sleep -Milliseconds 400
}
Start-Sleep -Milliseconds 1500
$after = Snap 'after'
$log = @()
if ($job) {
    $log = Receive-Job -Job $job -Wait
    Remove-Job $job
}
($log | Select-String -Pattern 'OHOS_REPORT_STATUS: (stream|test)|Tests run|OHOS_REPORT_RESULT' | Select-Object -Last 4) | ForEach-Object { Write-Host "  $_" }
$m = 40
$py = Join-Path $PSScriptRoot 'stroke-measure.py'
$env:PYTHONIOENCODING = 'utf-8'
$report = @()
foreach ($mid in $mids) {
    $name = [IO.Path]::GetFileNameWithoutExtension($mid)
    $report += "== $name"
    $report += (python -I $py $mid $after ($X - $m) ($Y - $H - $m) ($X + $W + $m) ($Y + $H + $m) (Join-Path $out "$name-compare.png"))
}
$report | Set-Content -Encoding utf8 (Join-Path $out "$Tag-width.txt")
$report | ForEach-Object { Write-Host $_ }
