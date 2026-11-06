# 墨图鸿蒙外壳：镜像构建 / 装机脚本
#
# 为什么要镜像：hvigor 拒绝含中文的工程路径（报 00306003 Invalid project path），
# junction / subst 也绕不过（会解析成真实路径）。所以把 apps/harmony 用 robocopy 镜像到纯英文路径再构建。
#
# 用法（PowerShell 7）：
#   pwsh -File apps\harmony\tools\build.ps1                                   # 构建 debug HAP
#   pwsh -File apps\harmony\tools\build.ps1 -Deploy -Device 192.168.0.11:35311  # 构建后装到平板并启动
#   pwsh -File apps\harmony\tools\build.ps1 -Deploy -Device 192.168.0.11:35311 -Watch   # 改代码自动重装（约 30–40 秒一轮）
#   pwsh -File apps\harmony\tools\build.ps1 -BuildMode release
#   pwsh -File apps\harmony\tools\build.ps1 -Mirror E:\motu\harmony -DevEco 'C:\Program Files\Huawei\DevEco Studio'
#
# 签名：真机只认签名包。在 DevEco Studio 打开镜像目录 <Mirror>，File → Project Structure → Signing Configs →
#       勾选 Automatically generate signature（需登录华为账号）。脚本会把镜像里的 signingConfigs 存到
#       <Mirror>\..\motu-signing.json5，之后每次镜像都重新注入，不会被源码里的空配置覆盖（签名信息不进 git）。
# 产物：<Mirror>\entry\build\default\outputs\default\entry-default-signed.hap（已签名）/ -unsigned.hap
# 素材：构建前由 entry/hvigorfile.ts 的 syncMotuAssets 任务从仓库 素材/ 同步到 rawfile/motu-assets/
#       （镜像目录里没有 素材/，所以这里通过环境变量 MOTU_ASSETS_SRC 把真实路径告诉 hvigor）。
param(
  [string]$Mirror = 'D:\motu\harmony',
  [string]$DevEco = 'D:\APPS\DevEco Studio',
  [ValidateSet('debug', 'release')][string]$BuildMode = 'debug',
  [switch]$SkipInstall,
  [switch]$Deploy,
  [string]$Device = '',
  [switch]$Watch
)
$ErrorActionPreference = 'Stop'

$src = Resolve-Path (Join-Path $PSScriptRoot '..')
$repo = Resolve-Path (Join-Path $src '..\..')
$assets = Join-Path $repo '素材'
$signingStore = Join-Path (Split-Path $Mirror -Parent) 'motu-signing.json5'
$bundle = 'com.motu.notes'

# ---- 工具链环境 ----
$env:DEVECO_SDK_HOME = Join-Path $DevEco 'sdk'
$env:NODE_HOME = Join-Path $DevEco 'tools\node'
$env:Path = @(
  (Join-Path $DevEco 'tools\hvigor\bin'),
  (Join-Path $DevEco 'tools\ohpm\bin'),
  (Join-Path $DevEco 'tools\node'),
  (Join-Path $DevEco 'sdk\default\openharmony\toolchains'),
  $env:Path
) -join ';'
$env:MOTU_ASSETS_SRC = $assets
foreach ($tool in @('hvigorw', 'ohpm', 'node')) {
  if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) { throw "找不到 $tool，检查 -DevEco 路径（当前 $DevEco）" }
}
if ($Deploy -and -not (Get-Command hdc -ErrorAction SilentlyContinue)) { throw '找不到 hdc' }

# ---- 签名配置：从镜像里取出 / 注入 ----
function Get-SigningArray([string]$text) {
  # 取 "signingConfigs": [ ... ] 里方括号之间的完整文本（按括号配对，跳过字符串）
  $m = [regex]::Match($text, '"signingConfigs"\s*:\s*\[')
  if (-not $m.Success) { return $null }
  $start = $m.Index + $m.Length - 1
  $depth = 0; $inStr = $false
  for ($i = $start; $i -lt $text.Length; $i++) {
    $c = $text[$i]
    if ($inStr) {
      if ($c -eq '\') { $i++; continue }
      if ($c -eq '"') { $inStr = $false }
      continue
    }
    if ($c -eq '"') { $inStr = $true; continue }
    if ($c -eq '[') { $depth++ }
    elseif ($c -eq ']') {
      $depth--
      if ($depth -eq 0) { return $text.Substring($start, $i - $start + 1) }
    }
  }
  return $null
}

function Save-Signing {
  $bp = Join-Path $Mirror 'build-profile.json5'
  if (-not (Test-Path $bp)) { return }
  $arr = Get-SigningArray (Get-Content $bp -Raw -Encoding utf8)
  if ($arr -and ($arr -replace '\s', '') -ne '[]') {
    Set-Content -Path $signingStore -Value $arr -Encoding utf8 -NoNewline
    Write-Host "已保存签名配置 -> $signingStore"
  }
}

function Restore-Signing {
  if (-not (Test-Path $signingStore)) { return $false }
  $bp = Join-Path $Mirror 'build-profile.json5'
  $text = Get-Content $bp -Raw -Encoding utf8
  $arr = Get-SigningArray $text
  if ($null -eq $arr) { return $false }
  $saved = Get-Content $signingStore -Raw -Encoding utf8
  $idx = $text.IndexOf($arr, [StringComparison]::Ordinal)
  $text = $text.Substring(0, $idx) + $saved + $text.Substring($idx + $arr.Length)
  Set-Content -Path $bp -Value $text -Encoding utf8 -NoNewline
  return $true
}

function Invoke-Build([bool]$syncSource, [bool]$install) {
  if ($syncSource) {
    # 先在源码树同步素材（刷新入库的图标资源 / IconData.ets）
    node (Join-Path $PSScriptRoot 'sync-assets.cjs') | Out-Host
    if ($LASTEXITCODE -ne 0) { Write-Warning '素材同步失败（找不到 素材/？），继续用已有的生成文件' }
  }
  New-Item -ItemType Directory -Force $Mirror | Out-Null
  Save-Signing
  $exclude = @('oh_modules', 'build', '.hvigor', '.preview', '.cxx', '.idea', 'node_modules')
  robocopy $src $Mirror /MIR /NFL /NDL /NJH /NJS /NP /XD @exclude /XF 'local.properties' | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "robocopy 失败（$LASTEXITCODE）" }
  # 告诉镜像里的 syncMotuAssets 去哪找素材（DevEco 直接打开镜像构建时没有 MOTU_ASSETS_SRC）
  Set-Content -Path (Join-Path $Mirror '.motu-assets-src') -Value $assets -Encoding utf8 -NoNewline
  $signed = Restore-Signing
  Write-Host "已镜像 $src -> $Mirror（签名：$(if ($signed) { '已注入' } else { '无，产物未签名' })）"

  Push-Location $Mirror
  try {
    if ($install) {
      ohpm install --all | Out-Host
      if ($LASTEXITCODE -ne 0) { throw 'ohpm install 失败' }
    }
    hvigorw assembleHap --mode module -p module=entry@default -p product=default -p buildMode=$BuildMode --no-daemon | Out-Host
    if ($LASTEXITCODE -ne 0) { throw 'hvigorw assembleHap 失败' }
  } finally { Pop-Location }

  $out = Join-Path $Mirror 'entry\build\default\outputs\default'
  $haps = Get-ChildItem $out -Filter '*.hap' -ErrorAction SilentlyContinue
  foreach ($h in $haps) { Write-Host "HAP: $($h.FullName)  ($([math]::Round($h.Length / 1KB)) KB)" }
  return (Join-Path $out 'entry-default-signed.hap')
}

function Invoke-Deploy([string]$hap) {
  if (-not (Test-Path $hap)) {
    throw '没有签名包（entry-default-signed.hap）。先在 DevEco 打开镜像目录生成自动签名，见脚本开头说明。'
  }
  $target = @()
  if ($Device.Length -gt 0) {
    if ($Device -match ':\d+$') { hdc tconn $Device | Out-Host }
    $target = @('-t', $Device)
  }
  hdc @target install -r $hap | Out-Host
  hdc @target shell aa force-stop $bundle | Out-Null
  $start = (hdc @target shell aa start -a EntryAbility -b $bundle) -join "`n"
  if ($start -match 'failed|error') {
    Write-Warning "已安装，但启动失败（平板锁屏时开发者模式不能自动解锁，解锁后点桌面图标即可）：`n$start"
  } else {
    Write-Host "已装到设备并启动 $bundle（日志：hdc $($target -join ' ') hilog | Select-String MoTu）"
  }
}

$hap = Invoke-Build $true (-not $SkipInstall)
if ($Deploy) { Invoke-Deploy $hap }

if ($Watch) {
  if (-not $Deploy) { throw '-Watch 需要和 -Deploy 一起用' }
  # 只看源码改动；忽略构建产物和素材同步生成的文件，避免自己触发自己
  $ignore = '\\(build|oh_modules|\.hvigor|\.preview|\.cxx|rawfile|native\\tests\\out)\\|\\resources\\base\\media\\ic_|IconData\.ets$'
  $fsw = New-Object System.IO.FileSystemWatcher $src.Path
  $fsw.IncludeSubdirectories = $true
  $fsw.NotifyFilter = [System.IO.NotifyFilters]'FileName, LastWrite, DirectoryName'
  Write-Host "监视 $src 中的改动，保存后自动重装到设备（Ctrl+C 结束）…"
  while ($true) {
    $r = $fsw.WaitForChanged([System.IO.WatcherChangeTypes]::All, 1000)
    if ($r.TimedOut -or (('\' + $r.Name) -match $ignore)) { continue }
    Start-Sleep -Milliseconds 1500  # 合并连续保存
    Write-Host "检测到改动：$($r.Name)，重新构建…"
    try {
      $hap = Invoke-Build $false $false
      Invoke-Deploy $hap
    } catch {
      Write-Warning "本轮失败：$($_.Exception.Message)"
    }
  }
}
