// EGL / GLES3 上下文（PoC #1 预留）。
// 依据：
//   XComponent + EGL 绘制指南：https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/napi-xcomponent-guidelines
//   OpenGL ES 接入：https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/opengles
// 链接：libEGL.so、libGLESv3.so（已对照 SDK sysroot/usr/lib/aarch64-linux-ohos 确认存在）。
#include "render/egl_context.h"

#ifdef MOTU_ENABLE_EGL
#include <EGL/egl.h>
#include <EGL/eglext.h>
#include <GLES3/gl3.h>

#include "common/log.h"

namespace motu {

EglContext::~EglContext() { destroy(); }

bool EglContext::init(OHNativeWindow *window)
{
    EGLDisplay display = eglGetDisplay(EGL_DEFAULT_DISPLAY);
    if (display == EGL_NO_DISPLAY || !eglInitialize(display, nullptr, nullptr)) {
        LOGE("eglInitialize 失败 0x%{public}x", eglGetError());
        return false;
    }
    const EGLint configAttribs[] = {EGL_SURFACE_TYPE, EGL_WINDOW_BIT, EGL_RED_SIZE, 8, EGL_GREEN_SIZE, 8,
                                    EGL_BLUE_SIZE, 8, EGL_ALPHA_SIZE, 8, EGL_STENCIL_SIZE, 8,
                                    EGL_RENDERABLE_TYPE, EGL_OPENGL_ES3_BIT, EGL_NONE};
    EGLConfig config = nullptr;
    EGLint num = 0;
    if (!eglChooseConfig(display, configAttribs, &config, 1, &num) || num == 0) {
        LOGE("eglChooseConfig 失败 0x%{public}x", eglGetError());
        return false;
    }
    EGLSurface surface = eglCreateWindowSurface(display, config, reinterpret_cast<EGLNativeWindowType>(window), nullptr);
    if (surface == EGL_NO_SURFACE) {
        LOGE("eglCreateWindowSurface 失败 0x%{public}x", eglGetError());
        return false;
    }
    const EGLint ctxAttribs[] = {EGL_CONTEXT_CLIENT_VERSION, 3, EGL_NONE};
    EGLContext context = eglCreateContext(display, config, EGL_NO_CONTEXT, ctxAttribs);
    if (context == EGL_NO_CONTEXT) {
        LOGE("eglCreateContext 失败 0x%{public}x", eglGetError());
        eglDestroySurface(display, surface);
        return false;
    }
    display_ = display;
    config_ = config;
    surface_ = surface;
    context_ = context;
    LOGI("EGL 上下文已创建（GLES3）");
    return makeCurrent();
}

void EglContext::destroy()
{
    if (display_ == nullptr) {
        return;
    }
    EGLDisplay display = static_cast<EGLDisplay>(display_);
    eglMakeCurrent(display, EGL_NO_SURFACE, EGL_NO_SURFACE, EGL_NO_CONTEXT);
    if (surface_ != nullptr) {
        eglDestroySurface(display, static_cast<EGLSurface>(surface_));
    }
    if (context_ != nullptr) {
        eglDestroyContext(display, static_cast<EGLContext>(context_));
    }
    display_ = context_ = surface_ = config_ = nullptr;
}

bool EglContext::makeCurrent()
{
    return display_ != nullptr &&
           eglMakeCurrent(static_cast<EGLDisplay>(display_), static_cast<EGLSurface>(surface_),
                          static_cast<EGLSurface>(surface_), static_cast<EGLContext>(context_)) == EGL_TRUE;
}

bool EglContext::swap()
{
    return display_ != nullptr &&
           eglSwapBuffers(static_cast<EGLDisplay>(display_), static_cast<EGLSurface>(surface_)) == EGL_TRUE;
}

bool EglContext::clearAndPresent(float r, float g, float b, float a, int32_t width, int32_t height)
{
    if (!makeCurrent()) {
        return false;
    }
    glViewport(0, 0, width, height);
    glClearColor(r, g, b, a);
    glClear(GL_COLOR_BUFFER_BIT);
    return swap();
}

}  // namespace motu

#else  // 未启用 EGL：空实现，保证接口可链接

namespace motu {
EglContext::~EglContext() {}
bool EglContext::init(OHNativeWindow *) { return false; }
void EglContext::destroy() {}
bool EglContext::makeCurrent() { return false; }
bool EglContext::swap() { return false; }
bool EglContext::clearAndPresent(float, float, float, float, int32_t, int32_t) { return false; }
}  // namespace motu

#endif
