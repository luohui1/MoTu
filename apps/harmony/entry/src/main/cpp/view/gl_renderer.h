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

/** 内容层里变化的矩形（像素） */
struct DirtyRect {
    int x = 0, y = 0, w = 0, h = 0;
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

    /**
     * 引擎新内容（整帧预乘 BGRA，stride = w*4），附带视口、已包含的提交序号，以及与上一帧相比变化的矩形
     * （full = 视口 / 尺寸变了，整帧都算变化）。上传策略（避免一次传 20MB 卡帧）：
     *   同一视口的局部变化 → 排进脏区队列，每 vsync 按预算从最新一帧传进前台纹理；新帧到来只追加脏区，不会从头重来；
     *   视口变了 → 分批（每 vsync 若干行）传进后备纹理，传完再切换；期间到来的同视口变化，已传过的行记进脏区队列切换后补传。
     * 渲染线程还没取走上一帧时，两帧的脏区合并（不丢）。pixels 换回一块可复用的整帧缓冲（池里没有就是空的）。
     */
    void setContent(std::vector<uint8_t> &&pixels, int w, int h, const Viewport &vp, uint64_t includedSeq,
                    std::vector<DirtyRect> &&dirty, bool full);
    /** 当前（预测）视口：内容层与笔迹按它变换 */
    void setView(const Viewport &vp);
    void setLiveStroke(const InkStroke &s, int64_t inputNs);
    void clearLiveStroke();
    void addPendingStroke(InkStroke &&s);
    /**
     * 低清底图（07 M1）：覆盖约 3 倍视口的离屏画面（预乘 BGRA），先于内容层画；缩小 / 平移到内容纹理外时露出它而不是空白。
     * 整张一次上传（半分辨率，比内容层小得多）。
     */
    void setBackdrop(std::vector<uint8_t> &&pixels, int w, int h, const Viewport &vp);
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
    struct Upload {
        std::vector<uint8_t> pixels;
        int w = 0, h = 0;
        Viewport vp;
        uint64_t seq = 0;
        std::vector<DirtyRect> rects;
        bool full = true;
    };
    Upload incoming_;          // 工作线程交来的最新一帧（持 mu_）
    std::vector<std::vector<uint8_t>> pool_;  // 回收的整帧缓冲，setContent 时还给调用方复用（持 mu_，最多 3 块）
    bool contentNew_ = false;
    Viewport contentVp_;       // 当前显示纹理的视口（渲染线程）
    bool hasContent_ = false;
    uint64_t includedSeq_ = 0; // 当前显示纹理包含到的提交序号
    Viewport view_;
    InkStroke live_;
    bool liveOn_ = false;
    int64_t lastInputNs_ = 0;
    std::deque<InkStroke> pending_;
    float clear_[3] = {0.969f, 0.973f, 0.984f};
    // 底图（持 mu_ 交接）
    std::vector<uint8_t> bdIn_;
    int bdInW_ = 0, bdInH_ = 0;
    Viewport bdInVp_;
    bool bdNew_ = false;

    // —— vsync ——
    void *vsync_ = nullptr;  // OH_NativeVSync*
    std::mutex vsMu_;
    std::condition_variable vsCv_;
    bool vsFired_ = false;

    // —— GL 对象（仅渲染线程访问）——
    void *display_ = nullptr, *surface_ = nullptr, *context_ = nullptr;
    unsigned texProg_ = 0, inkProg_ = 0, quadVbo_ = 0, inkVbo_ = 0, vao_ = 0;
    unsigned tex_[2] = {0, 0};
    unsigned bdTex_ = 0;           // 底图纹理（渲染线程）
    int bdW_ = 0, bdH_ = 0;
    Viewport bdVp_;
    bool hasBd_ = false;
    int front_ = 0;
    int texW_ = 0, texH_ = 0;      // 前台纹理尺寸
    int backW_ = 0, backH_ = 0;    // 后备纹理尺寸
    // 上传状态（渲染线程私有）：cur_ 是最新一帧，分批上传 / 脏区队列都从它取像素
    Upload cur_;
    bool chunking_ = false;        // 正在把 cur_ 分批传进后备纹理
    int chunkRow_ = 0;
    std::deque<DirtyRect> queue_;  // 待传进前台纹理的脏区（分批上传期间暂存，切换后再传）
    bool settled_ = true;          // cur_ 已完整上屏（已据它丢掉待提交笔迹）
    bool processUpload();          // 返回 true 表示还要继续下一帧
    void recycle(std::vector<uint8_t> &buf);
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
