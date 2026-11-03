// 渲染路径（b）：EGL + OpenGL ES 3 上下文（技术架构 2.1：XComponent → OHNativeWindow → EGL → Skia GPU 后端）。
// 只在定义 MOTU_ENABLE_EGL 时编译（CMake 选项 -DMOTU_ENABLE_EGL=ON）；PoC #1 用它验证
// "XComponent + EGL + rust-skia 在 MatePad 上出图"。当前实现：建上下文 + 清屏出一帧纯色，证明链路通。
// Rust 引擎接入 GPU 后端后：把 EGLDisplay / EGLContext / 帧缓冲 0 交给 skia-safe 的 gpu::direct_contexts::make_gl。
#ifndef MOTU_EGL_CONTEXT_H
#define MOTU_EGL_CONTEXT_H

#include <cstdint>

struct NativeWindow;
typedef struct NativeWindow OHNativeWindow;

namespace motu {

class EglContext {
public:
    EglContext() = default;
    ~EglContext();
    EglContext(const EglContext &) = delete;
    EglContext &operator=(const EglContext &) = delete;

    /** 在 OHNativeWindow 上建 GLES3 窗口表面；失败返回 false（日志里有 eglGetError） */
    bool init(OHNativeWindow *window);
    void destroy();
    bool makeCurrent();
    bool swap();
    /** PoC：清成指定颜色并呈现一帧 */
    bool clearAndPresent(float r, float g, float b, float a, int32_t width, int32_t height);

private:
    [[maybe_unused]] void *display_ = nullptr;  // EGLDisplay（未启用 EGL 时不使用）
    [[maybe_unused]] void *context_ = nullptr;  // EGLContext
    [[maybe_unused]] void *surface_ = nullptr;  // EGLSurface
    [[maybe_unused]] void *config_ = nullptr;   // EGLConfig
};

}  // namespace motu

#endif  // MOTU_EGL_CONTEXT_H
