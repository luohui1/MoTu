# 富文本页自测（真机，文档/06 B1–B6）：打开「富文本自测」→ 清空 → 用 Markdown 行首快捷打出标题 / 列表 / 待办 / 引用 / 分割线 →
# 截图 → 等自动保存 → 关掉应用重开，核对内容还在。只在墨图窗口在前台时注入输入；只动「富文本自测」这一篇。
# 用法：pwsh apps/harmony/tools/selftest-rich.ps1 [-Tag 123] [-Device 192.168.0.11:38351] [-Install]
param(
    [string]$Device = '192.168.0.11:38351',
    [string]$Tag = (Get-Date -Format 'MMdd-HHmm'),
    [switch]$Install
)
$ErrorActionPreference = 'Stop'
$script:Device = $Device
. (Join-Path $PSScriptRoot 'rich-lib.ps1')

function Open-RichTest {
    Shell "aa start -a EntryAbility -b com.motu.notes --ps motu.debugPage rich-test" | Out-Null
    for ($i = 0; $i -lt 10; $i++) {
        Start-Sleep -Milliseconds 800
        $n = Find-Node (Get-Layout) '' 'RichEditor'
        if ($n) { return $n }
    }
    throw '没打开富文本自测'
}

if ($Install) {
    & $script:hdc -t $Device install -r 'D:\motu\harmony\entry\build\default\outputs\default\entry-default-signed.hap' | Select-Object -Last 1
}
Shell 'hilog -r' | Out-Null
$ed = Open-RichTest
Assert-Foreground
# 点进正文，等键盘起来再打字（键盘没起来时打的键会落到别的控件上）
Tap ($ed.X1 + 600) ($ed.Y1 + 200)
Start-Sleep -Milliseconds 1200
# 清空：Ctrl+A → 删除
Assert-Foreground; Shell 'uitest uiInput keyEvent 2072 2017' | Out-Null; Start-Sleep -Milliseconds 300
Key 2055
Start-Sleep -Milliseconds 400

TypeText '# Weekly plan'; Enter
TypeText 'Plain body text.'; Enter
TypeText '- first item'; Enter
TypeText 'second item'; Enter; Enter
TypeText '[] buy milk'; Enter
TypeText 'call Tom'; Enter; Enter
TypeText '> quoted words'; Enter; Enter
TypeText '---'; Enter
TypeText 'After the line'
Start-Sleep -Seconds 3
Snap "$Tag-rich-markdown"

# 重开：自动保存 2 秒 → 强停 → 再打开
Shell 'aa force-stop com.motu.notes' | Out-Null
Start-Sleep -Seconds 1
$ed = Open-RichTest
Start-Sleep -Seconds 1
Snap "$Tag-rich-reopen"
Logs '富文本' | Select-Object -Last 12 | ForEach-Object { $_.Line.Substring([Math]::Min(60, $_.Line.Length)) }
