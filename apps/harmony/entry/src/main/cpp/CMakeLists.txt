# libmotu_native.so 构建脚本（骨架版，第 5 项会替换为完整版）
# 依据：https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/ide-ndk-build
cmake_minimum_required(VERSION 3.5.0)
project(motu_native)

set(NATIVERENDER_ROOT_PATH ${CMAKE_CURRENT_SOURCE_DIR})
include_directories(${NATIVERENDER_ROOT_PATH})

add_library(motu_native SHARED napi_init.cpp)
target_link_libraries(motu_native PUBLIC libace_napi.z.so libhilog_ndk.z.so)
