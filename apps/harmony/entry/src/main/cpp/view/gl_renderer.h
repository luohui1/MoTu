// GPU 渲染路径（OpenGL ES 3.0 / EGL，独立渲染线程，OH_NativeVSync 驱动，一个 vsync 只画一帧）。
//
// 分层：
//   1. 内容层：引擎整帧（纸张 / 导图 / 已完成笔迹）作为一张纹理，只在引擎内容变化时上传；
//      平移 / 缩放期间不等引擎，直接用 GPU 变换这张纹理（视口预测见 viewport.h）。
//   2. 待提交笔迹：抬笔后、引擎还没把它画进内容层之前，由 GPU 继续画（内容更新后自动丢弃）。
//   3. 当前笔迹：落笔中的线段，胶囊形 SDF（圆头、压感变宽、1px 抗锯齿），每帧只是几百个小四边形。
// 每帧工作量 = 一次全屏贴图 + 若干条笔迹的小四边形，与导图 / 历史笔迹规模无关。
#ifndef MOTU_GL_RENDERER_H
#define MOTU_GL_RENDERER_H

#include <atomic>
#include <condition_variable>
#include <cstdint>
#include <deque>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

#include "view/viewport.h"

struct NativeWindow;
typedef struct NativeWindow OHNativeWindow;

namespace motu {

struct InkPoint {
    float x = 0, y = 0;  // 内容坐标
    float r = 1;         // 半径（内容坐标）
};

struct InkStroke {
    std::vector<InkPoint> pts;
    float color[4] = {0.17f, 0.18f, 0.21f, 1};  // 预乘 RGBA
    bool translucent = false;                     // 荧光笔：同一笔内像素只叠一次（模板缓冲）
    uint64_t seq = 0;                             // 提交序号（引擎内容包含该序号后丢弃）
};

struct RenderStats {
    float fps = 0;
    float frameAvgMs = 0;
    float frameMaxMs = 0;
    float inputLatencyAvgMs = 0;  // 收到触摸点 → eglSwapBuffers 返回
    float inputLatencyMaxMs = 0;
    float uploadMaxMs = 0;        // 内容纹理上传
    uint64_t frames = 0;
    bool gpu = false;
};

class GlRenderer {
public:
    GlRenderer() = default;
    ~GlRenderer();

    /** 在渲染线程里创建 EGL 上下文；返回 false 表示 GPU 路径不可用（调用方回退 CPU 路径） */
    bool start(OHNativeWindow *window, int width, int height);
    void stop();
    bool running() const { return running_.load(); }
    void resize(int width, int height);

    /** 引擎新内容（预乘 BGRA，stride = w*4），附带其视口与已包含的提交序号 */
    void setContent(std::vector<uint8_t> &&pixels, int w, int h, const Viewport &vp, uint64_t includedSeq);
    /** 当前（预测）视口：内容层与笔迹按它变换 */
    void setView(const Viewport &vp);
    void setLiveStroke(const InkStroke &s, int64_t inputNs);
    void clearLiveStroke();
    void addPendingStroke(InkStroke &&s);
    /** 背景色（内容层没覆盖到的区域，平移时露出） */
    void setClearColor(float r, float g, float b);
    void requestFrame();
    RenderStats stats();

private:
    void loop(OHNativeWindow *window);
    bool initGl(OHNativeWindow *window);
    void destroyGl();
    void drawFrame();
    void drawStroke(const InkStroke &s, int stencilRef);
    void waitVsync();
    static void onVsync(long long timestamp, void *data);

    std::thread thread_;
    std::atomic<bool> running_{false};
    std::atomic<bool> glOk_{false};
    std::mutex startMu_;
    std::condition_variable startCv_;
    bool startDone_ = false;

    // —— 场景（UI 线程 / 工作线程写，渲染线程读）——
    std::mutex mu_;
    std::condition_variable cv_;
    bool dirty_ = false;
    bool stop_ = false;
    int width_ = 0, height_ = 0;
    bool sizeChanged_ = false;
    std::vector<uint8_t> contentPixels_;
    int contentW_ = 0, contentH_ = 0;
    bool contentNew_ = false;
    Viewport contentVp_;
    bool hasContent_ = false;
    uint64_t includedSeq_ = 0;
    Viewport view_;
    InkStroke live_;
    bool liveOn_ = false;
    int64_t lastInputNs_ = 0;
    std::deque<InkStroke> pending_;
    float clear_[3] = {0.969f, 0.973f, 0.984f};

    // —— vsync ——
    void *vsync_ = nullptr;  // OH_NativeVSync*
    std::mutex vsMu_;
    std::condition_variable vsCv_;
    bool vsFired_ = false;

    // —— GL 对象（仅渲染线程访问）——
    void *display_ = nullptr, *surface_ = nullptr, *context_ = nullptr;
    unsigned texProg_ = 0, inkProg_ = 0, tex_ = 0, quadVbo_ = 0, inkVbo_ = 0, vao_ = 0;
    int texW_ = 0, texH_ = 0;
    std::vector<float> inkVerts_;

    // —— 统计 ——
    std::mutex statMu_;
    RenderStats stats_;
    int64_t statWindowStart_ = 0;
    uint64_t statFrames_ = 0;
    double statFrameSum_ = 0, statFrameMax_ = 0, statLatSum_ = 0, statLatMax_ = 0, statUploadMax_ = 0;
    uint64_t statLatCount_ = 0;
};

int64_t nowNs();

}  // namespace motu

#endif  // MOTU_GL_RENDERER_H
