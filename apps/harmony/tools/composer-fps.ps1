# 屏幕合成帧率采样：每 1.5 秒取一次 RenderService 合成器最近的帧时间戳（hidumper -s RenderService -a "composer fps"），
# 去重后按秒统计 fps 与帧间隔（P50 / P95 / 最大）。书写时屏幕只在有新墨迹时刷新，所以“书写中的秒”才有意义。
# 用法：pwsh apps/harmony/tools/composer-fps.ps1 [-Seconds 20] [-Out <文件>]
param(
    [string]$Device = '192.168.0.11:35311',
    [int]$Seconds = 20,
    [string]$Out = ''
)
$hdc = 'D:\APPS\DevEco Studio\sdk\default\openharmony\toolchains\hdc.exe'
$all = New-Object 'System.Collections.Generic.HashSet[long]'
$end = (Get-Date).AddSeconds($Seconds)
while ((Get-Date) -lt $end) {
    $o = & $hdc -t $Device shell "hidumper -s RenderService -a 'composer fps'" 2>&1
    foreach ($line in $o) {
        $v = 0L
        if ([long]::TryParse("$line".Trim(), [ref]$v) -and $v -gt 1000000000) { [void]$all.Add($v) }
    }
    Start-Sleep -Milliseconds 1500
}
$ts = @($all) | Sort-Object
if ($ts.Count -lt 2) { Write-Host '没有采到帧'; exit 1 }
$lines = @()
$t0 = $ts[0]
$bySec = $ts | Group-Object { [math]::Floor(($_ - $t0) / 1e9) }
foreach ($g in $bySec) {
    $arr = @($g.Group)
    $iv = @()
    for ($i = 1; $i -lt $arr.Count; $i++) { $iv += ($arr[$i] - $arr[$i - 1]) / 1e6 }
    $iv = $iv | Sort-Object
    $p50 = if ($iv.Count) { '{0:N1}' -f $iv[[math]::Floor($iv.Count * 0.5)] } else { '-' }
    $p95 = if ($iv.Count) { '{0:N1}' -f $iv[[math]::Min($iv.Count - 1, [math]::Floor($iv.Count * 0.95))] } else { '-' }
    $mx = if ($iv.Count) { '{0:N1}' -f $iv[-1] } else { '-' }
    $lines += "第 $($g.Name) 秒：$($arr.Count) 帧，间隔 P50 $p50 ms / P95 $p95 ms / 最大 $mx ms"
}
$lines | ForEach-Object { Write-Host $_ }
if ($Out) { $lines | Set-Content -Encoding utf8 $Out }
