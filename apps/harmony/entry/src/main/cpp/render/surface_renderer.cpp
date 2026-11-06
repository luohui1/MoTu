// CPU 位图路径实现。
// 依据（函数名已对照 DevEco 6.0.1 SDK 头文件 native_window/external_window.h、native_buffer/native_buffer.h 核对）：
//   OH_NativeWindow_CreateNativeWindowFromSurfaceId（API 12）/ DestroyNativeWindow：
//     https://developer.huawei.com/consumer/cn/doc/harmonyos-references/capi-external-window-h
//   RequestBuffer → GetBufferHandleFromNative → mmap → FlushBuffer 的 CPU 绘制流程：
//     https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/canvas-get-result-draw-c
//
// 像素格式：引擎输出预乘 BGRA8，缓冲区设为 NATIVEBUFFER_PIXEL_FMT_BGRA_8888 直接逐行拷贝；
// 若某设备合成器不接受 BGRA（未核实），编译时加 -DMOTU_SURFACE_RGBA=1 改用 RGBA_8888 并在拷贝时交换 R/B。
#include "render/surface_renderer.h"

#include <algorithm>
#include <cerrno>
#include <cstdlib>
#include <cstring>
#include <sys/mman.h>
#include <unistd.h>

#include <native_buffer/native_buffer.h>
#include <native_window/external_window.h>

#include "common/log.h"

namespace motu {

SurfaceRenderer::~SurfaceRenderer() { detach(); }

bool SurfaceRenderer::attach(const std::string &surfaceId, uint32_t width, uint32_t height, float scale)
{
    detach();
    char *end = nullptr;
    const uint64_t id = std::strtoull(surfaceId.c_str(), &end, 10);
    if (end == surfaceId.c_str()) {
        LOGE("attach: surfaceId 非法 %{public}s", surfaceId.c_str());
        return false;
    }
    OHNativeWindow *win = nullptr;
    const int32_t ret = OH_NativeWindow_CreateNativeWindowFromSurfaceId(id, &win);
    if (ret != 0 || win == nullptr) {
        LOGE("CreateNativeWindowFromSurfaceId 失败 %{public}d", ret);
        return false;
    }
    if (!attachWindow(win, width, height, scale)) {
        return false;
    }
    ownsWindow_ = true;  // 由 surfaceId 创建的窗口归本类所有
    return true;
}

bool SurfaceRenderer::attachWindow(OHNativeWindow *win, uint32_t width, uint32_t height, float scale)
{
    if (win == nullptr) {
        return false;
    }
    window_ = win;
    ownsWindow_ = false;
#if MOTU_SURFACE_RGBA
    OH_NativeWindow_NativeWindowHandleOpt(window_, SET_FORMAT, NATIVEBUFFER_PIXEL_FMT_RGBA_8888);
#else
    OH_NativeWindow_NativeWindowHandleOpt(window_, SET_FORMAT, NATIVEBUFFER_PIXEL_FMT_BGRA_8888);
#endif
    const uint64_t usage = NATIVEBUFFER_USAGE_CPU_READ | NATIVEBUFFER_USAGE_CPU_WRITE | NATIVEBUFFER_USAGE_MEM_DMA;
    OH_NativeWindow_NativeWindowHandleOpt(window_, SET_USAGE, usage);
    resize(width, height, scale);
    LOGI("CPU 路径绑定窗口 %{public}ux%{public}u scale=%{public}.2f", width, height, scale);
    return true;
}

void SurfaceRenderer::resize(uint32_t width, uint32_t height, float scale)
{
    width_ = width;
    height_ = height;
    scale_ = scale > 0 ? scale : 1;
    if (window_ != nullptr && width > 0 && height > 0) {
        OH_NativeWindow_NativeWindowHandleOpt(window_, SET_BUFFER_GEOMETRY, static_cast<int32_t>(width),
                                              static_cast<int32_t>(height));
    }
    frame_.assign(static_cast<size_t>(width) * height * 4, 0);
}

void SurfaceRenderer::detach()
{
    if (window_ != nullptr) {
        if (ownsWindow_) {
            OH_NativeWindow_DestroyNativeWindow(window_);
        }
        window_ = nullptr;
        LOGI("Surface 已解绑");
    }
}

bool SurfaceRenderer::present(MotuEngine *engine)
{
    if (window_ == nullptr || engine == nullptr || width_ == 0 || height_ == 0) {
        return false;
    }
    if (motu_engine_render_rgba(engine, width_, height_, scale_, frame_.data(), frame_.size()) != 0) {
        LOGW("render_rgba 失败");
        return false;
    }
    OHNativeWindowBuffer *buffer = nullptr;
    int fenceFd = -1;
    if (OH_NativeWindow_NativeWindowRequestBuffer(window_, &buffer, &fenceFd) != 0 || buffer == nullptr) {
        LOGW("RequestBuffer 失败");
        return false;
    }
    if (fenceFd >= 0) {
        // 缓冲区仍被 GPU 使用：CPU 路径简单起见直接关闭 fence（官方要求用完关闭）。
        // TODO(PoC #1)：改为 poll(fenceFd) 等待就绪，避免撕裂。
        close(fenceFd);
    }
    BufferHandle *handle = OH_NativeWindow_GetBufferHandleFromNative(buffer);
    if (handle == nullptr) {
        OH_NativeWindow_NativeWindowAbortBuffer(window_, buffer);
        return false;
    }
    void *addr = mmap(handle->virAddr, static_cast<size_t>(handle->size), PROT_READ | PROT_WRITE, MAP_SHARED,
                      handle->fd, 0);
    if (addr == MAP_FAILED) {
        LOGE("mmap 失败 errno=%{public}d", errno);
        OH_NativeWindow_NativeWindowAbortBuffer(window_, buffer);
        return false;
    }
    const uint32_t rows = std::min<uint32_t>(height_, static_cast<uint32_t>(handle->height));
    const size_t rowBytes = std::min<size_t>(static_cast<size_t>(width_) * 4, static_cast<size_t>(handle->stride));
    auto *dst = static_cast<uint8_t *>(addr);
    for (uint32_t y = 0; y < rows; ++y) {
        uint8_t *d = dst + static_cast<size_t>(y) * handle->stride;
        const uint8_t *s = frame_.data() + static_cast<size_t>(y) * width_ * 4;
#if MOTU_SURFACE_RGBA
        for (size_t i = 0; i < rowBytes; i += 4) {
            d[i] = s[i + 2];
            d[i + 1] = s[i + 1];
            d[i + 2] = s[i];
            d[i + 3] = s[i + 3];
        }
#else
        std::memcpy(d, s, rowBytes);
#endif
    }
    munmap(addr, static_cast<size_t>(handle->size));
    Region region{nullptr, 0};  // 整帧刷新
    OH_NativeWindow_NativeWindowFlushBuffer(window_, buffer, -1, region);
    return true;
}

}  // namespace motu
