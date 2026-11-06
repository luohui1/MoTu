# 真机自测的公共函数（dot-source：. $PSScriptRoot\motu-lib.ps1）：前台检查、截图、点按 / 打字、按文字找控件、读日志。
# 只在墨图窗口在前台时注入输入；控件按文字 / 无障碍文字从 uitest dumpLayout 里找。
param()
$script:hdc = 'D:\APPS\DevEco Studio\sdk\default\openharmony\toolchains\hdc.exe'
if (-not $script:Device) { $script:Device = '192.168.0.11:38351' }
$script:shots = Join-Path $PSScriptRoot '..\screenshots'
$script:tmp = Join-Path ([IO.Path]::GetTempPath()) 'motu-rich'
New-Item -ItemType Directory -Force $script:tmp | Out-Null

function Shell([string]$cmd) { & $script:hdc -t $script:Device shell $cmd }
function Assert-Foreground {
    $wins = Shell "hidumper -s WindowManagerService -a '-a'"
    $visible = @()
    foreach ($l in $wins) { if ("$l" -match '^-{20,}$' -and $visible.Count -gt 0) { break }; $visible += "$l" }
    if (-not ($visible -match '^notes\d')) { throw '墨图不在前台，停止注入输入' }
}
function Snap([string]$name) {
    Shell 'snapshot_display -f /data/local/tmp/rich.jpeg' | Out-Null
    & $script:hdc -t $script:Device file recv /data/local/tmp/rich.jpeg (Join-Path $script:shots "$name.jpeg") | Out-Null
}
function Tap([double]$x, [double]$y) { Assert-Foreground; Shell "uitest uiInput click $([int]$x) $([int]$y)" | Out-Null; Start-Sleep -Milliseconds 400 }
function TypeText([string]$text) { Assert-Foreground; Shell "uitest uiInput text '$text'" | Out-Null; Start-Sleep -Milliseconds 500 }
function Key([int]$code) { Assert-Foreground; Shell "uitest uiInput keyEvent $code" | Out-Null; Start-Sleep -Milliseconds 300 }
function Enter { Key 2054 }
function Get-Layout {
    Shell 'uitest dumpLayout -p /data/local/tmp/rich-layout.json' | Out-Null
    $f = Join-Path $script:tmp 'layout.json'
    & $script:hdc -t $script:Device file recv /data/local/tmp/rich-layout.json $f | Out-Null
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
function Find([string]$text, [string]$type = '') {
    $n = Find-Node (Get-Layout) $text $type
    if (-not $n) { throw "找不到控件「$text$type」" }
    return $n
}
function TapText([string]$text) { $n = Find $text; Tap $n.X $n.Y; return $n }
function Logs([string]$pattern) { Shell 'hilog -x' | Select-String -Pattern $pattern }
