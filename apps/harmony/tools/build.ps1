# 墨图鸿蒙外壳：镜像构建脚本
#
# 为什么要镜像：hvigor 拒绝含中文的工程路径（报 00306003 Invalid project path），
# junction / subst 也绕不过（会解析成真实路径）。所以把 apps/harmony 用 robocopy 镜像到纯英文路径再构建。
#
# 用法（PowerShell 7）：
#   pwsh -File apps\harmony\tools\build.ps1                     # debug HAP
#   pwsh -File apps\harmony\tools\build.ps1 -BuildMode release
#   pwsh -File apps\harmony\tools\build.ps1 -Mirror E:\motu\harmony -DevEco 'C:\Program Files\Huawei\DevEco Studio'
#
# 产物：<Mirror>\entry\build\default\outputs\default\entry-default-*.hap
# 素材：构建前由 entry/hvigorfile.ts 的 syncMotuAssets 任务从仓库 素材/ 同步到 rawfile/motu-assets/
#       （镜像目录里没有 素材/，所以这里通过环境变量 MOTU_ASSETS_SRC 把真实路径告诉 hvigor）。
param(
  [string]$Mirror = 'D:\motu\harmony',
  [string]$DevEco = 'D:\APPS\DevEco Studio',
  [ValidateSet('debug', 'release')][string]$BuildMode = 'debug',
  [switch]$SkipInstall
)
$ErrorActionPreference = 'Stop'

$src = Resolve-Path (Join-Path $PSScriptRoot '..')
$repo = Resolve-Path (Join-Path $src '..\..')
$assets = Join-Path $repo '素材'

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

# ---- 先在源码树同步素材（刷新入库的图标资源 / IconData.ets）----
node (Join-Path $PSScriptRoot 'sync-assets.cjs')
if ($LASTEXITCODE -ne 0) { Write-Warning '素材同步失败（找不到 素材/？），继续用已有的生成文件' }

# ---- 镜像 ----
New-Item -ItemType Directory -Force $Mirror | Out-Null
$exclude = @('oh_modules', 'build', '.hvigor', '.preview', '.cxx', '.idea', 'node_modules')
robocopy $src $Mirror /MIR /NFL /NDL /NJH /NJS /NP /XD @exclude /XF 'local.properties' | Out-Null
if ($LASTEXITCODE -ge 8) { throw "robocopy 失败（$LASTEXITCODE）" }
Write-Host "已镜像 $src -> $Mirror"

# ---- 构建 ----
Push-Location $Mirror
try {
  if (-not $SkipInstall) {
    ohpm install --all
    if ($LASTEXITCODE -ne 0) { throw 'ohpm install 失败' }
  }
  hvigorw assembleHap --mode module -p module=entry@default -p product=default -p buildMode=$BuildMode --no-daemon
  if ($LASTEXITCODE -ne 0) { throw 'hvigorw assembleHap 失败' }
} finally { Pop-Location }

$haps = Get-ChildItem (Join-Path $Mirror 'entry\build\default\outputs\default') -Filter '*.hap' -ErrorAction SilentlyContinue
foreach ($h in $haps) { Write-Host "HAP: $($h.FullName)  ($([math]::Round($h.Length / 1KB)) KB)" }
