// 见 gl_renderer.h。
// 依据（函数名已对照 DevEco 6.0.1 SDK 头文件核对）：
//   EGL / GLES3：https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/opengles
//   OH_NativeVSync_Create / RequestFrame：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/capi-native-vsync-h
#include "view/gl_renderer.h"

#include <EGL/egl.h>
#include <EGL/eglext.h>
#include <GLES3/gl3.h>
#include <native_vsync/native_vsync.h>
#include <native_window/external_window.h>

#include <cmath>
#include <cstring>
#include <ctime>

#include "common/log.h"

namespace motu {

int64_t nowNs()
{
    timespec ts{};
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return static_cast<int64_t>(ts.tv_sec) * 1000000000LL + ts.tv_nsec;
}

namespace {

const char *kTexVs = R"(#version 300 es
layout(location = 0) in vec2 aPos;
uniform vec4 uRect;      // x, y, w, h（屏幕像素）
uniform vec2 uViewport;  // 屏幕尺寸
out vec2 vUv;
void main() {
    vec2 p = uRect.xy + aPos * uRect.zw;
    vUv = aPos;
    vec2 ndc = p / uViewport * 2.0 - 1.0;
    gl_Position = vec4(ndc.x, -ndc.y, 0.0, 1.0);
})";

// 引擎输出是预乘 BGRA 字节，按 RGBA 上传后在着色器里交换通道
const char *kTexFs = R"(#version 300 es
precision mediump float;
uniform sampler2D uTex;
in vec2 vUv;
out vec4 oColor;
void main() { oColor = texture(uTex, vUv).bgra; })";

// 胶囊线段：每段 6 个顶点，片元里求到线段的距离（半径沿段线性插值）
const char *kInkVs = R"(#version 300 es
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aSeg;   // p0.xy, p1.xy（内容坐标）
layout(location = 2) in vec2 aRad;   // r0, r1（内容坐标）
uniform vec3 uXform;                 // a, bx, by：屏幕 = 内容 * a + b
uniform vec2 uViewport;
out vec2 vPos;
flat out vec4 vSeg;
flat out vec2 vRad;
void main() {
    vec2 p0 = aSeg.xy * uXform.x + uXform.yz;
    vec2 p1 = aSeg.zw * uXform.x + uXform.yz;
    vec2 r = aRad * uXform.x;
    float R = max(r.x, r.y) + 1.5;
    vec2 d = p1 - p0;
    float len = length(d);
    vec2 dir = len > 1e-4 ? d / len : vec2(1.0, 0.0);
    vec2 nrm = vec2(-dir.y, dir.x);
    vec2 base = aCorner.x < 0.0 ? p0 - dir * R : p1 + dir * R;
    vec2 pos = base + nrm * R * aCorner.y;
    vPos = pos;
    vSeg = vec4(p0, p1);
    vRad = r;
    vec2 ndc = pos / uViewport * 2.0 - 1.0;
    gl_Position = vec4(ndc.x, -ndc.y, 0.0, 1.0);
})";

const char *kInkFs = R"(#version 300 es
precision highp float;
uniform vec4 uColor;   // 预乘
in vec2 vPos;
flat in vec4 vSeg;
flat in vec2 vRad;
out vec4 oColor;
void main() {
    vec2 pa = vPos - vSeg.xy;
    vec2 ba = vSeg.zw - vSeg.xy;
    float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
    float d = length(pa - ba * h) - mix(vRad.x, vRad.y, h);
    float a = clamp(0.5 - d, 0.0, 1.0);
    if (a <= 0.0) discard;
    oColor = uColor * a;
})";

GLuint compile(GLenum type, const char *src)
{
    GLuint s = glCreateShader(type);
    glShaderSource(s, 1, &src, nullptr);
    glCompileShader(s);
    GLint ok = 0;
    glGetShaderiv(s, GL_COMPILE_STATUS, &ok);
    if (!ok) {
        char log[512] = {0};
        glGetShaderInfoLog(s, sizeof(log), nullptr, log);
        LOGE("着色器编译失败：%{public}s", log);
    }
    return s;
}

GLuint link(const char *vs, const char *fs)
{
    GLuint p = glCreateProgram();
    GLuint v = compile(GL_VERTEX_SHADER, vs);
    GLuint f = compile(GL_FRAGMENT_SHADER, fs);
    glAttachShader(p, v);
    glAttachShader(p, f);
    glLinkProgram(p);
    glDeleteShader(v);
    glDeleteShader(f);
    GLint ok = 0;
    glGetProgramiv(p, GL_LINK_STATUS, &ok);
    if (!ok) {
        char log[512] = {0};
        glGetProgramInfoLog(p, sizeof(log), nullptr, log);
        LOGE("着色器链接失败：%{public}s", log);
    }
    return p;
}

}  // namespace

GlRenderer::~GlRenderer() { stop(); }

bool GlRenderer::start(OHNativeWindow *window, int width, int height)
{
    stop();
    {
        std::lock_guard<std::mutex> lk(mu_);
        width_ = width;
        height_ = height;
        stop_ = false;
        dirty_ = true;
    }
    startDone_ = false;
    running_ = true;
    thread_ = std::thread([this, window]() { loop(window); });
    std::unique_lock<std::mutex> lk(startMu_);
    startCv_.wait(lk, [this]() { return startDone_; });
    if (!glOk_) {
        lk.unlock();
        stop();
        return false;
    }
    return true;
}

void GlRenderer::stop()
{
    {
        std::lock_guard<std::mutex> lk(mu_);
        stop_ = true;
    }
    cv_.notify_all();
    {
        std::lock_guard<std::mutex> lk(vsMu_);
        vsFired_ = true;
    }
    vsCv_.notify_all();
    if (thread_.joinable()) {
        thread_.join();
    }
    running_ = false;
}

void GlRenderer::resize(int width, int height)
{
    {
        std::lock_guard<std::mutex> lk(mu_);
        width_ = width;
        height_ = height;
        sizeChanged_ = true;
        dirty_ = true;
    }
    cv_.notify_all();
}

void GlRenderer::setContent(std::vector<uint8_t> &&pixels, int w, int h, const Viewport &vp, uint64_t includedSeq,
                            std::vector<DirtyRect> &&dirty, bool full)
{
    {
        std::lock_guard<std::mutex> lk(mu_);
        if (contentNew_) {
            // 上一帧还没被渲染线程取走：它的脏区相对的是渲染线程手里那一帧，并进来，不能丢（丢了会留残影）
            incoming_.full = incoming_.full || full || incoming_.w != w || incoming_.h != h;
            if (incoming_.full) {
                incoming_.rects.clear();
            } else {
                incoming_.rects.insert(incoming_.rects.end(), dirty.begin(), dirty.end());
            }
        } else {
            incoming_.full = full;
            incoming_.rects = std::move(dirty);
        }
        incoming_.pixels.swap(pixels);
        // 调用方拿回一块可复用的整帧缓冲（上一份还没被取走就是它，否则从池里拿），
        // 避免重新申请 18MB（真机实测申请 + 清零 200–350ms，是导图卡顿的主因）
        if (pixels.empty() && !pool_.empty()) {
            pixels.swap(pool_.back());
            pool_.pop_back();
        }
        incoming_.w = w;
        incoming_.h = h;
        incoming_.vp = vp;
        incoming_.seq = includedSeq;
        contentNew_ = true;
        dirty_ = true;
    }
    cv_.notify_all();
}

namespace {
constexpr int kChunkRows = 160;  // 每帧最多上传的行数（2800 宽约 1.8MB，实测约 5ms）
constexpr size_t kMaxQueue = 96;  // 脏区队列太长就并成一个包围框
}

void GlRenderer::recycle(std::vector<uint8_t> &buf)
{
    if (buf.empty()) {
        return;
    }
    std::lock_guard<std::mutex> lk(mu_);
    if (pool_.size() < 3) {
        pool_.emplace_back();
        pool_.back().swap(buf);
    }
    buf.clear();
}

bool GlRenderer::processUpload()
{
    bool fresh = false;
    Upload in;
    {
        std::lock_guard<std::mutex> lk(mu_);
        if (contentNew_) {
            in = std::move(incoming_);
            incoming_ = Upload();
            contentNew_ = false;
            fresh = true;
        }
    }
    const int64_t u0 = nowNs();
    glPixelStorei(GL_UNPACK_ALIGNMENT, 4);
    if (fresh) {
        if (!hasContent_ || texW_ != in.w || texH_ != in.h) {
            // 第一帧 / 尺寸变了：直接整帧（只发生一次）
            glBindTexture(GL_TEXTURE_2D, tex_[front_]);
            glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, in.w, in.h, 0, GL_RGBA, GL_UNSIGNED_BYTE, in.pixels.data());
            texW_ = in.w;
            texH_ = in.h;
            chunking_ = false;
            queue_.clear();
            recycle(cur_.pixels);
            cur_ = std::move(in);
            std::lock_guard<std::mutex> lk(mu_);
            contentVp_ = cur_.vp;
            hasContent_ = true;
        } else if (in.full) {
            // 视口变了：分批传进后备纹理（期间继续显示旧纹理 + GPU 变换），排着的脏区作废
            recycle(cur_.pixels);
            cur_ = std::move(in);
            chunking_ = true;
            chunkRow_ = 0;
            queue_.clear();
        } else {
            // 同一视口的局部变化：换成最新像素，脏区排队（分批上传期间，还没传到的行会直接从新像素传，不用排）
            std::vector<DirtyRect> rects = std::move(in.rects);
            recycle(cur_.pixels);
            cur_ = std::move(in);
            for (const auto &r : rects) {
                if (!chunking_) {
                    queue_.push_back(r);
                } else if (r.y < chunkRow_) {
                    queue_.push_back({r.x, r.y, r.w, std::min(r.h, chunkRow_ - r.y)});
                }
            }
            if (queue_.size() > kMaxQueue) {
                int x0 = cur_.w, y0 = cur_.h, x1 = 0, y1 = 0;
                for (const auto &r : queue_) {
                    x0 = std::min(x0, r.x);
                    y0 = std::min(y0, r.y);
                    x1 = std::max(x1, r.x + r.w);
                    y1 = std::max(y1, r.y + r.h);
                }
                queue_.clear();
                queue_.push_back({x0, y0, x1 - x0, y1 - y0});
            }
        }
        settled_ = false;
    }
    if (chunking_) {
        const int back = 1 - front_;
        glBindTexture(GL_TEXTURE_2D, tex_[back]);
        if (backW_ != cur_.w || backH_ != cur_.h) {
            glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, cur_.w, cur_.h, 0, GL_RGBA, GL_UNSIGNED_BYTE, nullptr);
            backW_ = cur_.w;
            backH_ = cur_.h;
        }
        const int rows = std::min(kChunkRows, cur_.h - chunkRow_);
        glTexSubImage2D(GL_TEXTURE_2D, 0, 0, chunkRow_, cur_.w, rows, GL_RGBA, GL_UNSIGNED_BYTE,
                        cur_.pixels.data() + static_cast<size_t>(chunkRow_) * cur_.w * 4);
        chunkRow_ += rows;
        if (chunkRow_ >= cur_.h) {
            front_ = back;
            std::swap(texW_, backW_);
            std::swap(texH_, backH_);
            chunking_ = false;
            std::lock_guard<std::mutex> lk(mu_);
            contentVp_ = cur_.vp;  // 切换的这一帧起按新视口变换（排着的脏区同视口，下面接着传）
        }
    } else if (!queue_.empty()) {
        // 按预算传脏区，一律取最新像素；大块按行拆开，剩下的下一 vsync 接着传
        long budget = static_cast<long>(kChunkRows) * cur_.w;
        glBindTexture(GL_TEXTURE_2D, tex_[front_]);
        glPixelStorei(GL_UNPACK_ROW_LENGTH, cur_.w);
        while (!queue_.empty() && budget > 0) {
            DirtyRect r = queue_.front();
            const int x0 = std::max(0, r.x), y0 = std::max(0, r.y);
            const int x1 = std::min(cur_.w, r.x + r.w), y1 = std::min(cur_.h, r.y + r.h);
            if (x1 <= x0 || y1 <= y0) {
                queue_.pop_front();
                continue;
            }
            const int w = x1 - x0;
            int rows = y1 - y0;
            if (static_cast<long>(w) * rows > budget) {
                rows = static_cast<int>(std::max(1L, budget / w));
            }
            glPixelStorei(GL_UNPACK_SKIP_PIXELS, x0);
            glPixelStorei(GL_UNPACK_SKIP_ROWS, y0);
            glTexSubImage2D(GL_TEXTURE_2D, 0, x0, y0, w, rows, GL_RGBA, GL_UNSIGNED_BYTE, cur_.pixels.data());
            budget -= static_cast<long>(w) * rows;
            if (y0 + rows >= y1) {
                queue_.pop_front();
            } else {
                queue_.front() = {x0, y0 + rows, w, y1 - y0 - rows};
            }
        }
        glPixelStorei(GL_UNPACK_ROW_LENGTH, 0);
        glPixelStorei(GL_UNPACK_SKIP_PIXELS, 0);
        glPixelStorei(GL_UNPACK_SKIP_ROWS, 0);
    }
    if (!settled_ && !chunking_ && queue_.empty()) {
        // 这一帧已完整上屏：它包含的待提交笔迹交给内容层，GPU 不再单独画
        settled_ = true;
        std::lock_guard<std::mutex> lk(mu_);
        includedSeq_ = cur_.seq;
        while (!pending_.empty() && pending_.front().seq <= cur_.seq) {
            pending_.pop_front();
        }
    }
    const double ms = (nowNs() - u0) / 1e6;
    {
        std::lock_guard<std::mutex> lk(statMu_);
        statUploadMax_ = std::max(statUploadMax_, ms);
    }
    return chunking_ || !queue_.empty();
}

void GlRenderer::setView(const Viewport &vp)
{
    {
        std::lock_guard<std::mutex> lk(mu_);
        view_ = vp;
        dirty_ = true;
    }
    cv_.notify_all();
}

void GlRenderer::setLiveStroke(const InkStroke &s, int64_t inputNs)
{
    {
        std::lock_guard<std::mutex> lk(mu_);
        live_ = s;
        liveOn_ = true;
        lastInputNs_ = inputNs;
        dirty_ = true;
    }
    cv_.notify_all();
}

void GlRenderer::clearLiveStroke()
{
    {
        std::lock_guard<std::mutex> lk(mu_);
        liveOn_ = false;
        live_.pts.clear();
        dirty_ = true;
    }
    cv_.notify_all();
}

void GlRenderer::addPendingStroke(InkStroke &&s)
{
    {
        std::lock_guard<std::mutex> lk(mu_);
        if (s.seq > includedSeq_) {
            pending_.push_back(std::move(s));
        }
        dirty_ = true;
    }
    cv_.notify_all();
}

void GlRenderer::setBackdrop(std::vector<uint8_t> &&pixels, int w, int h, const Viewport &vp)
{
    {
        std::lock_guard<std::mutex> lk(mu_);
        bdIn_.swap(pixels);
        bdInW_ = w;
        bdInH_ = h;
        bdInVp_ = vp;
        bdNew_ = true;
        dirty_ = true;
    }
    cv_.notify_all();
}

void GlRenderer::setClearColor(float r, float g, float b)
{
    std::lock_guard<std::mutex> lk(mu_);
    clear_[0] = r;
    clear_[1] = g;
    clear_[2] = b;
}

void GlRenderer::requestFrame()
{
    {
        std::lock_guard<std::mutex> lk(mu_);
        dirty_ = true;
    }
    cv_.notify_all();
}

RenderStats GlRenderer::stats()
{
    std::lock_guard<std::mutex> lk(statMu_);
    RenderStats s = stats_;
    s.gpu = glOk_;
    return s;
}

void GlRenderer::onVsync(long long, void *data)
{
    auto *self = static_cast<GlRenderer *>(data);
    {
        std::lock_guard<std::mutex> lk(self->vsMu_);
        self->vsFired_ = true;
    }
    self->vsCv_.notify_all();
}

void GlRenderer::waitVsync()
{
    if (vsync_ == nullptr) {
        return;
    }
    {
        std::lock_guard<std::mutex> lk(vsMu_);
        vsFired_ = false;
    }
    if (OH_NativeVSync_RequestFrame(static_cast<OH_NativeVSync *>(vsync_), &GlRenderer::onVsync, this) != 0) {
        return;
    }
    std::unique_lock<std::mutex> lk(vsMu_);
    vsCv_.wait_for(lk, std::chrono::milliseconds(50), [this]() { return vsFired_; });
}

bool GlRenderer::initGl(OHNativeWindow *window)
{
    EGLDisplay display = eglGetDisplay(EGL_DEFAULT_DISPLAY);
    if (display == EGL_NO_DISPLAY || !eglInitialize(display, nullptr, nullptr)) {
        LOGE("eglInitialize 失败 0x%{public}x", eglGetError());
        return false;
    }
    const EGLint cfgAttr[] = {EGL_SURFACE_TYPE, EGL_WINDOW_BIT, EGL_RED_SIZE, 8, EGL_GREEN_SIZE, 8, EGL_BLUE_SIZE, 8,
                              EGL_ALPHA_SIZE, 8, EGL_STENCIL_SIZE, 8, EGL_RENDERABLE_TYPE, EGL_OPENGL_ES3_BIT, EGL_NONE};
    EGLConfig config = nullptr;
    EGLint num = 0;
    if (!eglChooseConfig(display, cfgAttr, &config, 1, &num) || num == 0) {
        LOGE("eglChooseConfig 失败 0x%{public}x", eglGetError());
        return false;
    }
    EGLSurface surface = eglCreateWindowSurface(display, config, reinterpret_cast<EGLNativeWindowType>(window), nullptr);
    if (surface == EGL_NO_SURFACE) {
        LOGE("eglCreateWindowSurface 失败 0x%{public}x", eglGetError());
        return false;
    }
    const EGLint ctxAttr[] = {EGL_CONTEXT_CLIENT_VERSION, 3, EGL_NONE};
    EGLContext context = eglCreateContext(display, config, EGL_NO_CONTEXT, ctxAttr);
    if (context == EGL_NO_CONTEXT || !eglMakeCurrent(display, surface, surface, context)) {
        LOGE("eglCreateContext / MakeCurrent 失败 0x%{public}x", eglGetError());
        eglDestroySurface(display, surface);
        return false;
    }
    eglSwapInterval(display, 0);  // 帧节奏由 OH_NativeVSync 控制，交换不再额外等待
    display_ = display;
    surface_ = surface;
    context_ = context;

    texProg_ = link(kTexVs, kTexFs);
    inkProg_ = link(kInkVs, kInkFs);
    glGenVertexArrays(1, &vao_);
    glBindVertexArray(vao_);
    const float quad[] = {0, 0, 1, 0, 0, 1, 1, 1};
    glGenBuffers(1, &quadVbo_);
    glBindBuffer(GL_ARRAY_BUFFER, quadVbo_);
    glBufferData(GL_ARRAY_BUFFER, sizeof(quad), quad, GL_STATIC_DRAW);
    glGenBuffers(1, &inkVbo_);
    glGenTextures(2, tex_);
    glGenTextures(1, &bdTex_);
    const unsigned all[3] = {tex_[0], tex_[1], bdTex_};
    for (unsigned t : all) {
        glBindTexture(GL_TEXTURE_2D, t);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
    }
    vsync_ = OH_NativeVSync_Create("motu_ink", 8);
    LOGI("GPU 渲染路径就绪（GLES3，%{public}s）", reinterpret_cast<const char *>(glGetString(GL_RENDERER)));
    return true;
}

void GlRenderer::destroyGl()
{
    if (vsync_ != nullptr) {
        OH_NativeVSync_Destroy(static_cast<OH_NativeVSync *>(vsync_));
        vsync_ = nullptr;
    }
    if (display_ == nullptr) {
        return;
    }
    EGLDisplay display = static_cast<EGLDisplay>(display_);
    glDeleteTextures(2, tex_);
    glDeleteTextures(1, &bdTex_);
    bdTex_ = 0;
    hasBd_ = false;
    glDeleteBuffers(1, &quadVbo_);
    glDeleteBuffers(1, &inkVbo_);
    glDeleteVertexArrays(1, &vao_);
    glDeleteProgram(texProg_);
    glDeleteProgram(inkProg_);
    eglMakeCurrent(display, EGL_NO_SURFACE, EGL_NO_SURFACE, EGL_NO_CONTEXT);
    eglDestroySurface(display, static_cast<EGLSurface>(surface_));
    eglDestroyContext(display, static_cast<EGLContext>(context_));
    display_ = surface_ = context_ = nullptr;
    texW_ = texH_ = backW_ = backH_ = 0;
    chunking_ = false;
    queue_.clear();
}

void GlRenderer::loop(OHNativeWindow *window)
{
    glOk_ = initGl(window);
    {
        std::lock_guard<std::mutex> lk(startMu_);
        startDone_ = true;
    }
    startCv_.notify_all();
    if (!glOk_) {
        destroyGl();
        return;
    }
    statWindowStart_ = nowNs();
    while (true) {
        {
            std::unique_lock<std::mutex> lk(mu_);
            cv_.wait(lk, [this]() { return dirty_ || stop_; });
            if (stop_) {
                break;
            }
        }
        waitVsync();
        drawFrame();
    }
    destroyGl();
}

void GlRenderer::drawStroke(const InkStroke &s, int stencilRef)
{
    if (s.pts.empty()) {
        return;
    }
    inkVerts_.clear();
    static const float corners[6][2] = {{-1, -1}, {1, -1}, {-1, 1}, {-1, 1}, {1, -1}, {1, 1}};
    auto pushSeg = [&](const InkPoint &a, const InkPoint &b) {
        for (const auto &c : corners) {
            inkVerts_.insert(inkVerts_.end(), {c[0], c[1], a.x, a.y, b.x, b.y, a.r, b.r});
        }
    };
    if (s.pts.size() == 1) {
        pushSeg(s.pts[0], s.pts[0]);
    }
    for (size_t i = 1; i < s.pts.size(); ++i) {
        pushSeg(s.pts[i - 1], s.pts[i]);
    }
    glBindBuffer(GL_ARRAY_BUFFER, inkVbo_);
    glBufferData(GL_ARRAY_BUFFER, static_cast<GLsizeiptr>(inkVerts_.size() * sizeof(float)), inkVerts_.data(),
                 GL_STREAM_DRAW);
    const GLsizei stride = 8 * sizeof(float);
    glEnableVertexAttribArray(0);
    glVertexAttribPointer(0, 2, GL_FLOAT, GL_FALSE, stride, reinterpret_cast<void *>(0));
    glEnableVertexAttribArray(1);
    glVertexAttribPointer(1, 4, GL_FLOAT, GL_FALSE, stride, reinterpret_cast<void *>(2 * sizeof(float)));
    glEnableVertexAttribArray(2);
    glVertexAttribPointer(2, 2, GL_FLOAT, GL_FALSE, stride, reinterpret_cast<void *>(6 * sizeof(float)));
    glUniform4fv(glGetUniformLocation(inkProg_, "uColor"), 1, s.color);
    if (s.translucent) {
        // 同一笔的像素只画一次，避免相邻胶囊重叠处颜色变深
        glEnable(GL_STENCIL_TEST);
        glStencilFunc(GL_NOTEQUAL, stencilRef, 0xFF);
        glStencilOp(GL_KEEP, GL_KEEP, GL_REPLACE);
    }
    glDrawArrays(GL_TRIANGLES, 0, static_cast<GLsizei>(inkVerts_.size() / 8));
    if (s.translucent) {
        glDisable(GL_STENCIL_TEST);
    }
    glDisableVertexAttribArray(1);
    glDisableVertexAttribArray(2);
}

void GlRenderer::drawFrame()
{
    const int64_t t0 = nowNs();
    const bool more = processUpload();
    // 取场景快照（拷贝笔迹，避免长时间持锁）
    int w = 0, h = 0;
    Viewport view, cvp;
    bool hasContent = false, liveOn = false, sizeChanged = false;
    InkStroke live;
    std::deque<InkStroke> pending;
    int64_t inputNs = 0;
    float clr[3];
    std::vector<uint8_t> bdPx;
    int bdW = 0, bdH = 0;
    Viewport bdVp;
    bool bdNew = false;
    {
        std::lock_guard<std::mutex> lk(mu_);
        if (bdNew_) {
            bdPx.swap(bdIn_);
            bdW = bdInW_;
            bdH = bdInH_;
            bdVp = bdInVp_;
            bdNew = true;
            bdNew_ = false;
        }
        dirty_ = more || contentNew_;  // 分批上传没完成：下一 vsync 继续
        w = width_;
        h = height_;
        sizeChanged = sizeChanged_;
        sizeChanged_ = false;
        cvp = contentVp_;
        view = view_;
        hasContent = hasContent_;
        liveOn = liveOn_;
        if (liveOn) {
            live = live_;
        }
        pending = pending_;
        inputNs = lastInputNs_;
        lastInputNs_ = 0;
        std::memcpy(clr, clear_, sizeof(clr));
    }
    (void)sizeChanged;

    glViewport(0, 0, w, h);
    glClearColor(clr[0], clr[1], clr[2], 1);
    glClearStencil(0);
    glClear(GL_COLOR_BUFFER_BIT | GL_STENCIL_BUFFER_BIT);
    glEnable(GL_BLEND);
    glBlendFunc(GL_ONE, GL_ONE_MINUS_SRC_ALPHA);  // 预乘
    glBindVertexArray(vao_);

    // 底图：新的一张整张上传（半分辨率，几 MB 以内）
    if (bdNew && bdW > 0 && bdH > 0 && bdPx.size() >= static_cast<size_t>(bdW) * bdH * 4) {
        glBindTexture(GL_TEXTURE_2D, bdTex_);
        glPixelStorei(GL_UNPACK_ROW_LENGTH, 0);
        glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, bdW, bdH, 0, GL_RGBA, GL_UNSIGNED_BYTE, bdPx.data());
        bdW_ = bdW;
        bdH_ = bdH;
        bdVp_ = bdVp;
        hasBd_ = true;
    }

    // 纹理像素 p 来自 tvp，显示到 view：p' = k * p + off（内容层、底图同一变换）
    auto drawTex = [&](unsigned tex, int tw, int th, const Viewport &tvp) {
        const float k = view.a() / tvp.a();
        const float offX = view.bx() - k * tvp.bx();
        const float offY = view.by() - k * tvp.by();
        glUseProgram(texProg_);
        glUniform4f(glGetUniformLocation(texProg_, "uRect"), offX, offY, tw * k, th * k);
        glUniform2f(glGetUniformLocation(texProg_, "uViewport"), static_cast<float>(w), static_cast<float>(h));
        glActiveTexture(GL_TEXTURE0);
        glBindTexture(GL_TEXTURE_2D, tex);
        glUniform1i(glGetUniformLocation(texProg_, "uTex"), 0);
        glBindBuffer(GL_ARRAY_BUFFER, quadVbo_);
        glEnableVertexAttribArray(0);
        glVertexAttribPointer(0, 2, GL_FLOAT, GL_FALSE, 2 * sizeof(float), nullptr);
        glDisable(GL_BLEND);
        glDrawArrays(GL_TRIANGLE_STRIP, 0, 4);
        glEnable(GL_BLEND);
    };
    // 0. 底图（07 M1）：缩小 / 平移到内容纹理外的地方先有个低清画面，不露空白
    if (hasBd_ && hasContent && bdW_ > 0) {
        drawTex(bdTex_, bdW_, bdH_, bdVp_);
    }
    // 1. 内容层
    if (hasContent && texW_ > 0) {
        drawTex(tex_[front_], texW_, texH_, cvp);
    }

    // 2/3. 待提交笔迹 + 当前笔迹
    glUseProgram(inkProg_);
    glUniform3f(glGetUniformLocation(inkProg_, "uXform"), view.a(), view.bx(), view.by());
    glUniform2f(glGetUniformLocation(inkProg_, "uViewport"), static_cast<float>(w), static_cast<float>(h));
    int ref = 1;
    for (const auto &s : pending) {
        drawStroke(s, ref);
        ref = ref % 250 + 1;
    }
    if (liveOn) {
        drawStroke(live, ref);
    }
    eglSwapBuffers(static_cast<EGLDisplay>(display_), static_cast<EGLSurface>(surface_));

    // 统计
    const int64_t t1 = nowNs();
    std::lock_guard<std::mutex> lk(statMu_);
    const double frameMs = (t1 - t0) / 1e6;
    if (statFrames_ == 0) {
        statWindowStart_ = t0;  // 空闲后的第一帧重新起算，fps 只统计连续出帧的时段
    }
    ++statFrames_;
    statFrameSum_ += frameMs;
    statFrameMax_ = std::max(statFrameMax_, frameMs);
    if (inputNs > 0) {
        const double lat = (t1 - inputNs) / 1e6;
        statLatSum_ += lat;
        statLatMax_ = std::max(statLatMax_, lat);
        ++statLatCount_;
    }
    ++stats_.frames;
    const double windowS = (t1 - statWindowStart_) / 1e9;
    if (windowS >= 1.0) {
        stats_.fps = static_cast<float>(statFrames_ / windowS);
        stats_.frameAvgMs = static_cast<float>(statFrameSum_ / std::max<uint64_t>(1, statFrames_));
        stats_.frameMaxMs = static_cast<float>(statFrameMax_);
        stats_.inputLatencyAvgMs = statLatCount_ ? static_cast<float>(statLatSum_ / statLatCount_) : 0;
        stats_.inputLatencyMaxMs = static_cast<float>(statLatMax_);
        stats_.uploadMaxMs = static_cast<float>(statUploadMax_);
        if (statLatCount_ > 0) {
            LOGI("[帧统计] fps=%{public}.1f 帧耗时 均%{public}.2f/峰%{public}.2fms 输入→上屏 均%{public}.2f/峰%{public}.2fms "
                 "纹理上传峰%{public}.2fms",
                 stats_.fps, stats_.frameAvgMs, stats_.frameMaxMs, stats_.inputLatencyAvgMs, stats_.inputLatencyMaxMs,
                 stats_.uploadMaxMs);
        }
        statWindowStart_ = t1;
        statFrames_ = 0;
        statFrameSum_ = statFrameMax_ = statLatSum_ = statLatMax_ = statUploadMax_ = 0;
        statLatCount_ = 0;
    }
}

}  // namespace motu
