// 渲染路径（a）CPU 位图：motu_engine_render_rgba 整帧 → OHNativeWindow 缓冲区。
// 渲染路径（b）EGL / OpenGL ES 3：见 egl_context.h（PoC #1，宏 MOTU_ENABLE_EGL）。
#ifndef MOTU_SURFACE_RENDERER_H
#define MOTU_SURFACE_RENDERER_H

#include <cstdint>
#include <string>
#include <vector>

#include "engine_api.h"

struct NativeWindow;
typedef struct NativeWindow OHNativeWindow;

namespace motu {

class SurfaceRenderer {
public:
    SurfaceRenderer() = default;
    ~SurfaceRenderer();
    SurfaceRenderer(const SurfaceRenderer &) = delete;
    SurfaceRenderer &operator=(const SurfaceRenderer &) = delete;

    /** surfaceId 为 XComponentController.getXComponentSurfaceId() 返回的十进制字符串 */
    bool attach(const std::string &surfaceId, uint32_t width, uint32_t height, float scale);
    /** 直接用 XComponent 回调给的窗口（不归本类所有，detach 时不销毁） */
    bool attachWindow(OHNativeWindow *window, uint32_t width, uint32_t height, float scale);
    void resize(uint32_t width, uint32_t height, float scale);
    void detach();
    bool attached() const { return window_ != nullptr; }

    /** 让引擎画一帧并提交到 Surface；返回 false 表示未绑定或缓冲区申请失败 */
    bool present(MotuEngine *engine);

    uint32_t width() const { return width_; }
    uint32_t height() const { return height_; }
    float scale() const { return scale_; }

private:
    OHNativeWindow *window_ = nullptr;
    bool ownsWindow_ = true;
    uint32_t width_ = 0;
    uint32_t height_ = 0;
    float scale_ = 1;
    std::vector<uint8_t> frame_;  // 引擎输出（stride = width*4），再按缓冲区 stride 拷贝
};

}  // namespace motu

#endif  // MOTU_SURFACE_RENDERER_H
