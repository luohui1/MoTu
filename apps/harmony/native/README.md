# 鸿蒙端原生桥与 Rust 引擎交叉编译

> 本目录放**鸿蒙外壳与 Rust 内容引擎之间**的东西：交叉编译说明、工具链包装脚本、命令协议、本地测试。
> 真正参与 HAP 构建的 C++ 代码在 `entry/src/main/cpp/`。
> 依据：Rust 官方 OHOS 目标说明 <https://doc.rust-lang.org/rustc/platform-support/openharmony.html>；
> OpenHarmony NDK 说明 <https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/ndk-development-overview>。

## 1. 架构

```
ArkTS（EngineView.ets）
   │  import nativeEngine from 'libmotu_native.so'
   ▼
libmotu_native.so（entry/src/main/cpp，CMake 构建，arm64-v8a / x86_64）
   ├─ napi_init.cpp        NAPI 导出：engineNew / engineFree / applyCommand / hitTest /
   │                       getStateJson / attachSurface / resize / detachSurface / requestRender
   ├─ render/surface_renderer.cpp   (a) CPU 位图路径：motu_engine_render_rgba → OHNativeWindow 缓冲区
   ├─ render/egl_context.cpp        (b) EGL + OpenGL ES 3 上下文（PoC #1，宏 MOTU_ENABLE_EGL）
   ├─ engine_api.h          引擎 C ABI 声明（与 core/ 的 motu-ffi 对齐）
   └─ 二选一（CMake 自动判断）：
        · third_party/motu_core/lib/<ABI>/libmotu_core.a   ← Rust 引擎静态库（MOTU_USE_RUST_CORE=1）
        · stub/stub_engine.cpp                              ← C++ 桩（画示例导图 + 当前笔迹）
```

CMake 判断逻辑：`entry/src/main/cpp/third_party/motu_core/lib/${OHOS_ARCH}/libmotu_core.a` 存在 → 链接 Rust；否则编译桩。模拟器（x86_64）没有 Rust 产物时自动用桩。

## 2. 准备 Rust 目标

```powershell
rustup target add aarch64-unknown-linux-ohos      # Tier 2，rustup 有预编译 std
rustup target add x86_64-unknown-linux-ohos       # 可选：模拟器
```

## 3. 工具链包装脚本（Windows 主机）

Rust 官方文档只给了 Linux 的 `.sh` 包装脚本；Windows 上用本目录的 `.cmd` 版本，作用相同：给 SDK 自带的 clang 加上 `-target aarch64-linux-ohos --sysroot=... -D__MUSL__`。

1. 设环境变量 `OHOS_NDK_HOME` 指向 SDK 的 native 目录：

   ```powershell
   [Environment]::SetEnvironmentVariable('OHOS_NDK_HOME', 'C:\Program Files\Huawei\DevEco Studio\sdk\default\openharmony\native', 'User')
   ```

2. 包装脚本（已在仓库里）：

   | 文件 | 内容 |
   |---|---|
   | `toolchain/aarch64-unknown-linux-ohos-clang.cmd` | `"%OHOS_NDK_HOME%\llvm\bin\clang.exe" -target aarch64-linux-ohos --sysroot="%OHOS_NDK_HOME%\sysroot" -D__MUSL__ %*` |
   | `toolchain/aarch64-unknown-linux-ohos-clang++.cmd` | 同上，`clang++.exe` |
   | `toolchain/aarch64-unknown-linux-ohos-clang.sh` | Linux / macOS CI 用（与 Rust 官方文档一致） |
   | `toolchain/aarch64-unknown-linux-ohos-clang++.sh` | 同上 |

## 4. `.cargo/config.toml`

放在 `core/.cargo/config.toml`（由引擎仓维护）或用户级 `%USERPROFILE%\.cargo\config.toml`。本目录的 [`cargo-config.example.toml`](cargo-config.example.toml) 是完整示例，复制后把路径换成本机路径：

```toml
# —— 鸿蒙 arm64（MatePad / 手机 / 鸿蒙电脑）——
[target.aarch64-unknown-linux-ohos]
linker = "D:/work/自建项目/跨平台笔记软件/apps/harmony/native/toolchain/aarch64-unknown-linux-ohos-clang.cmd"
ar     = "C:/Program Files/Huawei/DevEco Studio/sdk/default/openharmony/native/llvm/bin/llvm-ar.exe"

# —— 鸿蒙 x86_64 模拟器（可选）——
[target.x86_64-unknown-linux-ohos]
linker = "D:/work/自建项目/跨平台笔记软件/apps/harmony/native/toolchain/x86_64-unknown-linux-ohos-clang.cmd"
ar     = "C:/Program Files/Huawei/DevEco Studio/sdk/default/openharmony/native/llvm/bin/llvm-ar.exe"

[env]
# cc / cmake crate（rusqlite 捆绑 SQLite、skia-safe、pdfium 等 C/C++ 依赖）读取这些变量
CC_aarch64_unknown_linux_ohos  = "D:/work/自建项目/跨平台笔记软件/apps/harmony/native/toolchain/aarch64-unknown-linux-ohos-clang.cmd"
CXX_aarch64_unknown_linux_ohos = "D:/work/自建项目/跨平台笔记软件/apps/harmony/native/toolchain/aarch64-unknown-linux-ohos-clang++.cmd"
AR_aarch64_unknown_linux_ohos  = "C:/Program Files/Huawei/DevEco Studio/sdk/default/openharmony/native/llvm/bin/llvm-ar.exe"
# cmake crate：指向 SDK 自带的 OHOS 工具链文件
CMAKE_TOOLCHAIN_FILE_aarch64_unknown_linux_ohos = "C:/Program Files/Huawei/DevEco Studio/sdk/default/openharmony/native/build/cmake/ohos.toolchain.cmake"
OHOS_ARCH = "arm64-v8a"
```

> 未核实：`skia-safe` 是否已有 `aarch64-unknown-linux-ohos` 的预编译二进制；没有的话 `SKIA_BUILD_FROM_SOURCE=1` 从源码构建，需要 Python 3 + ninja，耗时较长（PoC #1 的一部分）。

## 5. 构建引擎静态库并接入 HAP

引擎 crate 需在 `Cargo.toml` 里声明 `crate-type = ["staticlib"]`（C ABI 导出见下节）。

```powershell
# 在仓库根目录
cd core
cargo build --release --target aarch64-unknown-linux-ohos -p motu-ffi
# 查看 Rust 静态库需要额外链接的系统库（填进 CMake 的 MOTU_CORE_EXTRA_LIBS）
cargo rustc --release --target aarch64-unknown-linux-ohos -p motu-ffi -- --print native-static-libs
cd ..
# 拷到 HAP 工程（脚本做同样的事，并检查 C 头文件）
powershell -File apps\harmony\native\build-core.ps1 -Crate motu-ffi
```

拷贝位置（已在 `.gitignore`，不进仓）：

```
apps/harmony/entry/src/main/cpp/third_party/motu_core/
  ├─ include/motu_engine.h          （若引擎用 cbindgen 生成；没有则用 cpp/engine_api.h）
  └─ lib/arm64-v8a/libmotu_core.a
```

之后正常 `hvigorw assembleHap`，CMake 会打印 `MoTu: 使用 Rust 引擎 …`。

链接注意（**未核实**，PoC 时确认）：
- Rust `staticlib` 自带 `compiler_builtins`，与 clang 的 compiler-rt 偶有重复符号；出现时在 CMake 里加 `-Wl,--allow-multiple-definition` 或改用 `cdylib`（`libmotu_core.so` 放 `entry/libs/arm64-v8a/`，C++ 侧 `dlopen`）。
- `--print native-static-libs` 一般输出 `-lunwind -lc -lm -ldl`，前两项 OHOS clang 默认已带。

## 6. C ABI 约定（外壳期望，需与 core/ 对齐）

外壳侧声明在 [`entry/src/main/cpp/engine_api.h`](../entry/src/main/cpp/engine_api.h)。核心约定：

| 函数 | 约定 |
|---|---|
| `MotuEngine* motu_engine_new(void)` | 创建空引擎；失败返回 NULL |
| `void motu_engine_free(MotuEngine*)` | 释放；NULL 安全 |
| `int32_t motu_engine_new_map_note(MotuEngine*, const char* title_utf8)` | 新建一篇空白导图笔记，根节点为 title；0 = 成功 |
| `int32_t motu_engine_apply_json_command(MotuEngine*, const char* json_utf8)` | 见 [命令协议.md](命令协议.md)；0 = 成功，<0 错误码 |
| `int32_t motu_engine_render_rgba(MotuEngine*, uint32_t w, uint32_t h, float scale, uint8_t* buf)` | 整帧绘制到 `buf`（w×h×4 字节，行跨度 w×4，**预乘 BGRA**，原点左上）；返回 1 = 画了新内容，0 = 无变化，<0 错误 |
| `char* motu_engine_hit_test(MotuEngine*, float x, float y)` | 视图像素坐标命中测试，返回 JSON（`{"kind":"node","id":"…"}`），用 `motu_string_free` 释放 |
| `char* motu_engine_get_state_json(MotuEngine*)` | 外壳需要的状态快照 JSON，用 `motu_string_free` 释放 |
| `void motu_string_free(char*)` | 释放引擎返回的字符串 |

线程模型：同一 `MotuEngine*` 不要求线程安全，外壳用互斥锁串行化（`apply` 在 JS 线程，`render` 在渲染线程）。

## 7. 本地测试 C++ 桩（不需要鸿蒙 SDK）

`tests/stub_render_test.cpp` 直接链接桩引擎，回放一串命令（新建导图、加节点、落笔写字），把帧写成 PNG：

```powershell
# x64 Native Tools Command Prompt（MSVC）
cl /std:c++17 /EHsc /utf-8 /I apps\harmony\entry\src\main\cpp ^
   apps\harmony\native\tests\stub_render_test.cpp apps\harmony\entry\src\main\cpp\stub\stub_engine.cpp ^
   /Fe:apps\harmony\native\tests\out\stub_render_test.exe
apps\harmony\native\tests\out\stub_render_test.exe apps\harmony\native\tests\out\frame.png
```
