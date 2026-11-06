# libmotu_native.so 构建脚本
# 依据：
#   https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/ide-ndk-build
#   系统库名已对照 DevEco 6.0.1 SDK sysroot/usr/lib/aarch64-linux-ohos 核对：
#   libace_napi.z.so libhilog_ndk.z.so libnative_window.so libnative_drawing.so libEGL.so libGLESv3.so
#
# 引擎二选一（自动判断）：
#   third_party/motu_core/lib/${OHOS_ARCH}/libmotu_core.a 存在 → 链接 Rust 引擎（MOTU_USE_RUST_CORE=1）
#   否则 → 编译 C++ 桩 stub/stub_engine.cpp
# 选项：
#   -DMOTU_ENABLE_EGL=ON      编译 EGL / GLES3 上下文（PoC #1）
#   -DMOTU_SURFACE_RGBA=ON    Surface 用 RGBA_8888（默认 BGRA_8888）
#   -DMOTU_CORE_EXTRA_LIBS=…  Rust 静态库需要的额外系统库（cargo rustc -- --print native-static-libs）
cmake_minimum_required(VERSION 3.5.0)
project(motu_native CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

option(MOTU_ENABLE_EGL "编译 EGL/GLES3 上下文示例（PoC #1，render/egl_context）" ON)
option(MOTU_SURFACE_RGBA "Surface 使用 RGBA_8888" OFF)
set(MOTU_CORE_EXTRA_LIBS "" CACHE STRING "Rust 静态库额外依赖")

set(MOTU_ROOT ${CMAKE_CURRENT_SOURCE_DIR})
set(MOTU_CORE_DIR ${MOTU_ROOT}/third_party/motu_core)
if(NOT OHOS_ARCH)
  set(OHOS_ARCH arm64-v8a)
endif()
set(MOTU_CORE_LIB ${MOTU_CORE_DIR}/lib/${OHOS_ARCH}/libmotu_core.a)

set(MOTU_SOURCES
  napi_init.cpp
  bridge/input_compat.cpp
  render/surface_renderer.cpp
  render/egl_context.cpp
  view/gl_renderer.cpp
  view/native_view.cpp
)

if(EXISTS ${MOTU_CORE_LIB})
  message(STATUS "MoTu: 使用 Rust 引擎 ${MOTU_CORE_LIB}")
  set(MOTU_USE_RUST_CORE 1)
else()
  message(STATUS "MoTu: 未找到 Rust 引擎（${MOTU_CORE_LIB}），编译 C++ 桩")
  set(MOTU_USE_RUST_CORE 0)
  list(APPEND MOTU_SOURCES stub/stub_engine.cpp stub/card_canvas.cpp stub/stub_text.cpp)
endif()

add_library(motu_native SHARED ${MOTU_SOURCES})
target_include_directories(motu_native PRIVATE ${MOTU_ROOT})
target_compile_definitions(motu_native PRIVATE MOTU_USE_RUST_CORE=${MOTU_USE_RUST_CORE})
target_compile_options(motu_native PRIVATE -Wall -Wno-unused-parameter)

# 视图：原生 XComponent 触摸（libace_ndk）、VSync、GLES3（GPU 渲染路径常开，失败时运行期回退 CPU 路径）
target_link_libraries(motu_native PUBLIC
  libace_napi.z.so
  libace_ndk.z.so
  libhilog_ndk.z.so
  libnative_window.so
  libnative_vsync.so
  libnative_drawing.so
  libz.so
  libEGL.so
  libGLESv3.so
)

if(MOTU_USE_RUST_CORE)
  if(EXISTS ${MOTU_CORE_DIR}/include/motu_engine.h)
    target_include_directories(motu_native BEFORE PRIVATE ${MOTU_CORE_DIR}/include)
    target_compile_definitions(motu_native PRIVATE MOTU_HAS_CORE_HEADER=1)
  endif()
  # 未核实：Rust staticlib 与 compiler-rt 可能有重复符号，出现时打开下一行
  # target_link_options(motu_native PRIVATE -Wl,--allow-multiple-definition)
  target_link_libraries(motu_native PRIVATE ${MOTU_CORE_LIB} ${MOTU_CORE_EXTRA_LIBS})
endif()

if(MOTU_ENABLE_EGL)
  target_compile_definitions(motu_native PRIVATE MOTU_ENABLE_EGL=1)
endif()

if(MOTU_SURFACE_RGBA)
  target_compile_definitions(motu_native PRIVATE MOTU_SURFACE_RGBA=1)
else()
  target_compile_definitions(motu_native PRIVATE MOTU_SURFACE_RGBA=0)
endif()
