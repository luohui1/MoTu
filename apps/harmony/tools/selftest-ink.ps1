# 手写自测（真机）：打开「手写自测」笔记 → 手写笔模拟划线 → SmartPerf 取帧率 → 截图 →
# 回桌面（触发保存）→ 强关 → 重开 → 截图核对内容还在。
# 用法：pwsh apps/harmony/tools/selftest-ink.ps1 [-Device 192.168.0.11:35311] [-Tag 0611] [-Bundle com.motu.notes]
# 结果：apps/harmony/screenshots/<Tag>-ink-*.jpeg、<Tag>-ink-fps.txt
# 注意：Pen Kit 不接收 uinput / uitest 注入的笔事件（实测，见 手写方案.md 5.2），这里的划线只能验证“不崩溃、不误触”；
#       书写帧率要在真笔书写时用 tools/composer-fps.ps1 采。
param(
    [string]$Device = '192.168.0.11:35311',
    [string]$Tag = (Get-Date -Format 'MMdd-HHmm'),
    [string]$Bundle = 'com.motu.notes',
    [string]$Ability = 'EntryAbility',
    [string]$DebugPage = 'ink-test',
    [int]$FpsSeconds = 10
)
$ErrorActionPreference = 'Stop'
$hdc = 'D:\APPS\DevEco Studio\sdk\default\openharmony\toolchains\hdc.exe'
$out = Join-Path $PSScriptRoot '..\screenshots'
New-Item -ItemType Directory -Force $out | Out-Null

function Shell([string]$cmd) { & $hdc -t $Device shell $cmd }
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
# 只在墨图是焦点窗口时注入输入（用户可能正在用平板做别的事，注入会点到别的应用）
function Assert-Foreground { Assert-MotuFocused }
function Snap([string]$name) {
    Shell 'snapshot_display -f /data/local/tmp/selftest.jpeg' | Out-Null
    $dst = Join-Path $out "$Tag-$name.jpeg"
    & $hdc -t $Device file recv /data/local/tmp/selftest.jpeg $dst | Out-Null
    Write-Host "截图 $dst"
}
function Start-App {
    $r = Shell "aa start -a $Ability -b $Bundle$(if ($DebugPage) { " --ps motu.debugPage $DebugPage" })"
    if ("$r" -match 'error|fail') { throw "启动失败：$r" }
}
# 手写笔划线：在画布中部写几行折线（uinput -S -m 是一笔直线，起落笔各一次）
function Write-Strokes([int]$rows = 4) {
    for ($row = 0; $row -lt $rows; $row++) {
        $y = 620 + $row * 170
        for ($k = 0; $k -lt 8; $k++) {
            $x1 = 640 + $k * 170; $x2 = $x1 + 120
            Shell "uinput -S -m $x1 $y $x2 $($y + 90) 120" | Out-Null
            Shell "uinput -S -m $x2 $($y + 90) $($x2 + 40) $y 80" | Out-Null
        }
    }
}

# 开始前墨图必须已经是焦点窗口：不在别的应用之上强关 / 拉起墨图
Assert-MotuFocused
Shell "aa force-stop $Bundle" | Out-Null
Start-App
Start-Sleep -Seconds 5
Snap 'ink-1-open'

# 帧率：书写期间 SmartPerf 每秒一条（-f：刷新帧率、抖动、屏幕刷新率）
$fpsFile = Join-Path $out "$Tag-ink-fps.txt"
$job = Start-Job -ScriptBlock { param($h, $d, $b, $n) & $h -t $d shell "SP_daemon -N $n -PKG $b -f" } -ArgumentList $hdc, $Device, $Bundle, $FpsSeconds
Start-Sleep -Milliseconds 800
Assert-Foreground
Write-Strokes 4
$fps = Receive-Job -Job $job -Wait
Remove-Job $job
$fps | Set-Content -Encoding utf8 $fpsFile
Write-Host "帧率 $fpsFile"
$fps | Select-String -Pattern '^fps|fpsJitters|refreshrate' | Select-Object -First 30 | ForEach-Object { Write-Host "  $_" }
Snap 'ink-2-written'

# 保存与重开：回桌面触发 onPageHide → flushAll；再强关、重开
Assert-Foreground
Shell 'uitest uiInput keyEvent Home' | Out-Null
Start-Sleep -Seconds 3
Shell "aa force-stop $Bundle" | Out-Null
Start-Sleep -Seconds 1
Start-App
Start-Sleep -Seconds 5
Snap 'ink-3-reopened'
Shell 'hilog -x' | Select-String -Pattern 'Pen Kit' | Select-Object -Last 10 | ForEach-Object { Write-Host "  $_" }
