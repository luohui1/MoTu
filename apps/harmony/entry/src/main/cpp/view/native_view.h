// NativeView：一个 XComponent（libraryname = motu_native）对应一个实例。
//   - 输入在 C 层收：OH_NativeXComponent_RegisterCallback 的 DispatchTouchEvent → GetTouchEvent / 工具类型 / 倾斜 / 历史点，
//     不再每个点经过 ArkTS 与 JSON；
//   - 笔迹：落笔中由 GlRenderer 直接画（GPU），抬笔后整笔打包成协议命令交给工作线程写入引擎；
//   - 平移 / 缩放：GPU 先变换旧内容纹理，手势结束才让引擎重绘；
//   - 引擎调用全部在工作线程串行执行（排队 + 合并重绘），UI 线程从不等 CPU 栅格化。
// GPU 不可用时回退到 CPU 位图路径（SurfaceRenderer），输入照常走 C 层。
#ifndef MOTU_NATIVE_VIEW_H
#define MOTU_NATIVE_VIEW_H

#include <algorithm>
#include <condition_variable>
#include <cstdint>
#include <deque>
#include <functional>
#include <map>
#include <memory>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

#include "bridge/engine_instance.h"
#include "render/surface_renderer.h"
#include "stub/brush.h"
#include "view/gl_renderer.h"
#include "view/viewport.h"

struct OH_NativeXComponent;

namespace motu {

/** 当前工具（从 set_tool / set_brush 命令里截获） */
struct ToolState {
    std::string tool = "pen";   // pen | eraser | lasso | select | hand | laser
    std::string brush = "pen";  // pen | ballpoint | pencil | highlighter
    float color[4] = {0.172f, 0.184f, 0.212f, 1};
    std::string colorHex = "#2C2F36";
    float width = 2.2f;
    /** 手指也能书写（“更多”菜单开关；自测时用它驱动同一条书写路径：uinput 注入的笔在 C 层报成手指） */
    bool fingerInk = false;
    /** 压感灵敏度 0–100（set_ink_options sensitivity，50 = 原样；书写中与引擎落盘都过 motu::pressureCurve） */
    float sens = 50;
    /** 荧光笔直线绘制（set_ink_options hl_straight）：只画起点到当前点 */
    bool hlStraight = false;
};

/** 激光笔淡出线程与视图之间的共享状态：视图析构后线程不再碰渲染器；每次落笔换代，旧的淡出作废 */
struct LaserFade {
    std::mutex mu;
    bool alive = true;
    uint64_t gen = 0;
};

class NativeView {
public:
    /** Pen Kit 报点预测的历史点（px），与 HMS_HandWrite_GetPredictPoint 的 HandWrite_HistoricalPoint 逐字段一致 */
    struct PredictPoint {
        float x;
        float y;
        int64_t timeStamp;
        float force;
    };
    using Emit = std::function<void(const std::string &json)>;

    explicit NativeView(const std::string &id);
    ~NativeView();

    // —— 注册表 ——
    static std::shared_ptr<NativeView> get(const std::string &id, bool create);
    static void remove(const std::string &id);
    static void registerComponent(const std::string &id, OH_NativeXComponent *component);

    // —— ArkTS 侧（NAPI）——
    void bind(std::shared_ptr<EngineInstance> engine, float scale);
    void unbind();
    bool bound() const { return engine_ != nullptr; }
    void setEmitter(Emit emit);
    /** ArkTS 下发的命令：先等工作线程把排队命令做完，保证顺序，再同步执行并返回结果 */
    std::string applySync(const std::string &json);
    /** 节点矩形（逻辑像素，JSON "[x,y,w,h]"，找不到为空串） */
    std::string nodeRect(const std::string &nodeId);
    RenderStats stats();

    // —— XComponent 回调（UI 线程）——
    void onSurfaceCreated(OH_NativeXComponent *component, void *window);
    void onSurfaceChanged(OH_NativeXComponent *component, void *window);
    void onSurfaceDestroyed();
    void onTouch(OH_NativeXComponent *component, void *window);

private:
    struct Job {
        std::vector<std::string> cmds;
        uint64_t seq = 0;
        bool render = true;
    };

    void startRendering();
    void stopRendering();
    void enqueue(std::vector<std::string> &&cmds, bool render, uint64_t seq);
    void workerLoop();
    void renderContentLocked(uint64_t seq);  // 持 engine_->mu
    void refreshPrediction();
    void interceptTool(const std::string &json);
    /** 下一个书写点的半径（内容坐标；按笔型随压力 / 速度 / 方向变化，见 stub/brush.h） */
    float strokeRadius(float x, float y, float pressure);
    motu::BrushWalker walker_;
    std::string pointerJson(const char *phase, int id, const char *tool, float x, float y, float pressure, float tiltX,
                            float tiltY, double tMs, const std::string &coalesced);
    void emit(const std::string &json);
    void readStateLocked();
    std::string hitNodeCached(float x, float y);

    std::string id_;
    OH_NativeXComponent *component_ = nullptr;
    OHNativeWindow *window_ = nullptr;
    uint64_t widthPx_ = 0, heightPx_ = 0;
    float scale_ = 1;
    std::shared_ptr<EngineInstance> engine_;
    GlRenderer gl_;
    SurfaceRenderer cpu_;
    bool gpu_ = false;
    Emit emit_;
    std::mutex emitMu_;

    // —— 视口预测 ——
    std::mutex vpMu_;
    Viewport baseVp_;      // 引擎最近一次报告的视口
    uint64_t baseSeq_ = 0; // 它包含到哪个提交序号
    struct VpOp {
        uint64_t seq;
        bool zoom;
        float a, b, c;  // pan: dx, dy；zoom: x, y, factor（逻辑像素）
    };
    std::deque<VpOp> vpOps_;
    Viewport liveVp_;      // = baseVp_ + vpOps_ + 当前手势
    float gestureDx_ = 0, gestureDy_ = 0;            // 单指平移（逻辑像素）
    float pinchScale_ = 1, pinchCx_ = 0, pinchCy_ = 0;
    bool pinching_ = false;
    // 捏合中途已交给引擎的部分（缩放倍数、位移）；剩下的仍由 GPU 预测
    float pinchBaseScale_ = 1, pinchBaseDx_ = 0, pinchBaseDy_ = 0;
    int64_t lastPinchCommitNs_ = 0;
    void commitPinch(bool final);
    uint64_t nextSeq_ = 1;

    // —— 输入状态（UI 线程）——
    enum class Mode { None, Ink, Forward, Pan, Tap };
    Mode mode_ = Mode::None;
    int activeId_ = -1;
    bool penDown_ = false;
    float downX_ = 0, downY_ = 0, lastX_ = 0, lastY_ = 0;  // 逻辑像素
    InkStroke live_;
    std::vector<std::string> strokeCmds_;
    /** 这一笔是激光笔：书写中照常画，抬笔不交引擎、0.4 s 后 0.6 s 淡出（第二轮 A8） */
    bool laserStroke_ = false;
    std::shared_ptr<LaserFade> laser_ = std::make_shared<LaserFade>();
    void startLaserFade(const InkStroke &s);
    /** 当前这一笔按直线画（荧光笔 + 直线绘制开着） */
    bool straightNow() const { return !laserStroke_ && tool_.hlStraight && tool_.brush == "highlighter"; }
    ToolState tool_;
    float engineZoom_ = 1;
    struct NodeBox {
        std::string id;
        float x, y, w, h;  // 命中框（卡片外扩一圈），内容坐标
        float tx, ty, tw, th;  // 笔轻点算点选的区域：卡片内容区（不含拉高后的手写区）/ 容器标题栏，内容坐标
    };
    std::vector<NodeBox> nodeBoxes_;  // 最近一次引擎状态里的节点框（命中测试缓存，持 vpMu_）
    int64_t penDownNs_ = 0;    // 本次落笔时间
    int64_t lastInkUpNs_ = 0;  // 上一笔留墨抬笔的时间（书写中的点不当点选）
    /** 笔抬起时判定这一下是不是点选（与引擎同一规则）：是就不画这一笔，"tap" 字段告诉引擎 */
    bool penTap(float x, float y, int64_t nowNs);
    std::vector<std::pair<float, float>> ports_;  // 选中卡片的连接点（内容坐标，持 vpMu_）
    std::vector<float> portsR_;                    // 每个点的判定半径（内容坐标）
    bool hasHandle_ = false;                      // 选中卡片的移动把手（内容坐标，持 vpMu_）
    bool animating_ = false;                      // 引擎状态 animating（整理动画中）：工作线程画完接着排下一帧（持 engine_->mu）
    bool darkInk_ = false;                        // 引擎是深色主题：书写中的墨色也按 motu::inkForTheme 翻亮（持 vpMu_）
    float handleX_ = 0, handleY_ = 0;
    /** 落在连接点 / 移动把手上：笔不出墨、手指不平移，交给引擎 */
    bool nearPortCached(float x, float y);
    // 最近一次引擎状态原文（持 stateMu_），随 state 事件发给外壳
    std::mutex stateMu_;
    std::string stateJson_;
    float miniRect_[4] = {0, 0, 0, 0};  // 缩略图面板（视图逻辑坐标，持 vpMu_）；宽为 0 表示没有
    bool inMinimap(float x, float y);

    // —— 工作线程 ——
    std::thread worker_;
    std::mutex jobMu_;
    std::condition_variable jobCv_;
    std::deque<Job> jobs_;
    bool busy_ = false;
    bool stopWorker_ = false;
    std::vector<uint8_t> frame_;
    std::vector<uint8_t> prevFrame_;  // 上一帧，用来算脏矩形
    std::vector<uint8_t> spare_;      // 交给 GPU 的那份（与渲染线程 swap 交接，旧缓冲换回来复用）
    // —— 当前一笔的压力（历史点插值用）与统计（抬笔时打日志，真笔复现“写完变细”用）——
    float lastPressure_ = 0;
    struct InkStats {
        int mainN = 0, histN = 0, histMissing = 0;
        float mainMin = 1, mainMax = 0, mainSum = 0, histMin = 1, histMax = 0, histSum = 0;
        void addMain(float p)
        {
            ++mainN;
            mainSum += p;
            mainMin = std::min(mainMin, p);
            mainMax = std::max(mainMax, p);
        }
        void addHist(float raw, float used)
        {
            ++histN;
            if (raw <= 0) {
                ++histMissing;
            }
            histSum += used;
            histMin = std::min(histMin, used);
            histMax = std::max(histMax, used);
        }
        float mainAvg() const { return mainN > 0 ? mainSum / mainN : 0; }
        float histAvg() const { return histN > 0 ? histSum / histN : 0; }
    };
    InkStats inkStats_;
    static constexpr size_t kPredictHistory = 12;
    std::vector<PredictPoint> predictHist_;  // 当前一笔最近的原始报点
    Viewport prevVp_;
    // —— 低清底图（07 M1）：视口变了 / 内容变了一阵子后，工作线程空闲时画一张覆盖 3 倍视口的半分辨率画面给 GPU 垫底 ——
    bool backdropStale_ = true;
    int64_t lastBackdropNs_ = 0;
    std::vector<uint8_t> backdrop_;
    void renderBackdropLocked();  // 持 engine_->mu
};

}  // namespace motu

#endif  // MOTU_NATIVE_VIEW_H
