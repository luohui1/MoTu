# 交叉编译 Rust 引擎并拷入 HAP 工程
# 需 PowerShell 7（pwsh）：脚本为 UTF-8 无 BOM，Windows PowerShell 5.1 会按 ANSI 读取导致中文乱码
# 用法（仓库根目录）：powershell -File apps\harmony\native\build-core.ps1 -Crate motu-ffi
# 前提：已按 native/README.md 配好 rustup 目标、OHOS_NDK_HOME 与 .cargo/config.toml
param(
  [string]$Crate = 'motu-ffi',
  [string]$Target = 'aarch64-unknown-linux-ohos',
  [string]$Abi = 'arm64-v8a',
  [string]$Profile = 'release'
)
$ErrorActionPreference = 'Stop'
$repo = Resolve-Path (Join-Path $PSScriptRoot '..\..\..')
$core = Join-Path $repo 'core'
if (-not (Test-Path $core)) { throw "找不到 core/（$core）。Rust 引擎尚未合入本分支。" }
if (-not $env:OHOS_NDK_HOME) { throw '未设置 OHOS_NDK_HOME，见 native/README.md 第 3 节' }

Push-Location $core
try {
  $flag = if ($Profile -eq 'release') { '--release' } else { '' }
  cargo build $flag --target $Target -p $Crate
  if ($LASTEXITCODE -ne 0) { throw 'cargo build 失败' }
} finally { Pop-Location }

$libName = 'lib' + ($Crate -replace '-', '_') + '.a'
$src = Join-Path $core "target\$Target\$Profile\$libName"
if (-not (Test-Path $src)) { throw "没有生成 $src；确认 Cargo.toml 里 crate-type 含 staticlib" }

$dstRoot = Join-Path $PSScriptRoot '..\entry\src\main\cpp\third_party\motu_core'
$dstLib = Join-Path $dstRoot "lib\$Abi"
New-Item -ItemType Directory -Force $dstLib | Out-Null
Copy-Item $src (Join-Path $dstLib 'libmotu_core.a') -Force
Write-Host "已拷贝 $src -> $dstLib\libmotu_core.a"

# 引擎若用 cbindgen 生成了头文件，一并拷贝（优先于 cpp/engine_api.h）
$hdr = Get-ChildItem -Path $core -Recurse -Filter 'motu_engine.h' -ErrorAction SilentlyContinue | Select-Object -First 1
if ($hdr) {
  $dstInc = Join-Path $dstRoot 'include'
  New-Item -ItemType Directory -Force $dstInc | Out-Null
  Copy-Item $hdr.FullName (Join-Path $dstInc 'motu_engine.h') -Force
  Write-Host "已拷贝头文件 $($hdr.FullName)"
}
