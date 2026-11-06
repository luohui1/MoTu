// 见 native_view.h。
// 依据（函数与结构体已对照 DevEco 6.0.1 SDK ace/xcomponent/native_interface_xcomponent.h 核对）：
//   OH_NativeXComponent_RegisterCallback / GetTouchEvent / GetTouchPointToolType / GetTouchPointTiltX,Y /
//   GetHistoricalPoints / GetXComponentSize：
//     https://developer.huawei.com/consumer/cn/doc/harmonyos-references/capi-native-interface-xcomponent-h
#include "view/native_view.h"

#include <ace/xcomponent/native_interface_xcomponent.h>

#include <algorithm>
#include <chrono>
#include <cmath>
#include <dlfcn.h>
#include <cstdio>
#include <cstring>

#include "common/log.h"
#include "common/mini_json.h"
#include "stub/brush.h"

namespace motu {

namespace {

std::mutex g_viewsMu;
std::map<std::string, std::shared_ptr<NativeView>> g_views;
std::map<OH_NativeXComponent *, std::string> g_componentIds;

std::shared_ptr<NativeView> viewOf(OH_NativeXComponent *component)
{
    std::lock_guard<std::mutex> lk(g_viewsMu);
    auto it = g_componentIds.find(component);
    if (it == g_componentIds.end()) {
        return nullptr;
    }
    auto v = g_views.find(it->second);
    return v == g_views.end() ? nullptr : v->second;
}

void cbCreated(OH_NativeXComponent *c, void *w)
{
    if (auto v = viewOf(c)) {
        v->onSurfaceCreated(c, w);
    }
}
void cbChanged(OH_NativeXComponent *c, void *w)
{
    if (auto v = viewOf(c)) {
        v->onSurfaceChanged(c, w);
    }
}
void cbDestroyed(OH_NativeXComponent *c, void *)
{
    if (auto v = viewOf(c)) {
        v->onSurfaceDestroyed();
    }
}
void cbTouch(OH_NativeXComponent *c, void *w)
{
    if (auto v = viewOf(c)) {
        v->onTouch(c, w);
    }
}

OH_NativeXComponent_Callback g_callback = {cbCreated, cbChanged, cbDestroyed, cbTouch};

// 颜色解析与引擎（stub/raster.h rgbaFromHex）一致：#RRGGBB 或 #AARRGGBB（笔参数面板的不透明度）。
// 只认 #RRGGBB 时，带透明度的笔书写中会退回默认墨色、抬笔后才变成真实颜色。
// dark：深色主题时按 motu::inkForTheme 翻亮（与引擎落盘重画同一规则，第二轮 A9），否则写的时候是黑、抬笔才变亮。
void hexToPremul(const std::string &hex, float alpha, float out[4], bool dark)
{
    unsigned r = 0x2C, g = 0x2F, b = 0x36, a = 0xFF;
    if (hex.size() == 7 && hex[0] == '#') {
        std::sscanf(hex.c_str() + 1, "%02x%02x%02x", &r, &g, &b);
    } else if (hex.size() == 9 && hex[0] == '#') {
        std::sscanf(hex.c_str() + 1, "%02x%02x%02x%02x", &a, &r, &g, &b);
    }
    float rf = r / 255.0f, gf = g / 255.0f, bf = b / 255.0f;
    motu::inkForTheme(rf, gf, bf, dark);
    alpha *= a / 255.0f;
    out[0] = rf * alpha;
    out[1] = gf * alpha;
    out[2] = bf * alpha;
    out[3] = alpha;
}

}  // namespace

// ---------------- 注册表 ----------------

NativeView::NativeView(const std::string &id) : id_(id) {}

NativeView::~NativeView()
{
    {
        std::lock_guard<std::mutex> lk(laser_->mu);
        laser_->alive = false;  // 还在淡出的激光笔线程不再碰 gl_
    }
    unbind();
}

std::shared_ptr<NativeView> NativeView::get(const std::string &id, bool create)
{
    std::lock_guard<std::mutex> lk(g_viewsMu);
    auto it = g_views.find(id);
    if (it != g_views.end()) {
        return it->second;
    }
    if (!create) {
        return nullptr;
    }
    auto v = std::make_shared<NativeView>(id);
    g_views[id] = v;
    return v;
}

void NativeView::remove(const std::string &id)
{
    std::shared_ptr<NativeView> v;
    {
        std::lock_guard<std::mutex> lk(g_viewsMu);
        auto it = g_views.find(id);
        if (it == g_views.end()) {
            return;
        }
        v = it->second;
        g_views.erase(it);
    }
    v->unbind();
}

void NativeView::registerComponent(const std::string &id, OH_NativeXComponent *component)
{
    {
        std::lock_guard<std::mutex> lk(g_viewsMu);
        g_componentIds[component] = id;
        if (g_views.find(id) == g_views.end()) {
            g_views[id] = std::make_shared<NativeView>(id);
        }
    }
    OH_NativeXComponent_RegisterCallback(component, &g_callback);
    LOGI("XComponent %{public}s 已注册原生回调", id.c_str());
}

// ---------------- 绑定引擎 ----------------

void NativeView::bind(std::shared_ptr<EngineInstance> engine, float scale)
{
    engine_ = std::move(engine);
    scale_ = scale > 0 ? scale : 1;
    {
        std::lock_guard<std::mutex> lk(jobMu_);
        stopWorker_ = false;
    }
    if (!worker_.joinable()) {
        worker_ = std::thread([this]() { workerLoop(); });
    }
    if (window_ != nullptr) {
        startRendering();
    }
}

void NativeView::unbind()
{
    stopRendering();
    {
        std::lock_guard<std::mutex> lk(jobMu_);
        stopWorker_ = true;
    }
    jobCv_.notify_all();
    if (worker_.joinable()) {
        worker_.join();
    }
    jobs_.clear();
    engine_.reset();
    std::lock_guard<std::mutex> lk(emitMu_);
    emit_ = nullptr;
}

void NativeView::setEmitter(Emit emit)
{
    std::lock_guard<std::mutex> lk(emitMu_);
    emit_ = std::move(emit);
}

void NativeView::emit(const std::string &json)
{
    std::lock_guard<std::mutex> lk(emitMu_);
    if (emit_) {
        emit_(json);
    }
}

RenderStats NativeView::stats()
{
    if (gpu_) {
        return gl_.stats();
    }
    RenderStats s;
    s.gpu = false;
    return s;
}

// ---------------- Surface ----------------

void NativeView::onSurfaceCreated(OH_NativeXComponent *component, void *window)
{
    component_ = component;
    window_ = static_cast<OHNativeWindow *>(window);
    OH_NativeXComponent_GetXComponentSize(component, window, &widthPx_, &heightPx_);
    LOGI("Surface 创建 %{public}s %{public}llux%{public}llu", id_.c_str(), static_cast<unsigned long long>(widthPx_),
         static_cast<unsigned long long>(heightPx_));
    if (engine_) {
        startRendering();
    }
}

void NativeView::onSurfaceChanged(OH_NativeXComponent *component, void *window)
{
    uint64_t w = 0, h = 0;
    OH_NativeXComponent_GetXComponentSize(component, window, &w, &h);
    if (w == widthPx_ && h == heightPx_) {
        return;
    }
    widthPx_ = w;
    heightPx_ = h;
    if (gpu_) {
        gl_.resize(static_cast<int>(w), static_cast<int>(h));
    } else if (cpu_.attached()) {
        cpu_.resize(static_cast<uint32_t>(w), static_cast<uint32_t>(h), scale_);
    }
    enqueue({}, true, 0);
}

void NativeView::onSurfaceDestroyed()
{
    stopRendering();
    window_ = nullptr;
    component_ = nullptr;
}

void NativeView::startRendering()
{
    if (window_ == nullptr || widthPx_ == 0 || heightPx_ == 0) {
        return;
    }
    gpu_ = gl_.start(window_, static_cast<int>(widthPx_), static_cast<int>(heightPx_));
    if (!gpu_) {
        LOGW("GPU 路径不可用，回退 CPU 位图路径");
        cpu_.attachWindow(window_, static_cast<uint32_t>(widthPx_), static_cast<uint32_t>(heightPx_), scale_);
    }
    enqueue({}, true, 0);
    emit(std::string("{\"event\":\"render\",\"gpu\":") + (gpu_ ? "true" : "false") + "}");
}

void NativeView::stopRendering()
{
    // 先让工作线程停手再拆渲染器（工作线程会调 gl_.setContent / cpu_.present）
    {
        std::unique_lock<std::mutex> lk(jobMu_);
        jobCv_.wait(lk, [this]() { return !busy_; });
        jobs_.clear();
    }
    gl_.stop();
    cpu_.detach();
    gpu_ = false;
}

// ---------------- 工作线程：串行调用引擎 + 合并重绘 ----------------

void NativeView::enqueue(std::vector<std::string> &&cmds, bool render, uint64_t seq)
{
    {
        std::lock_guard<std::mutex> lk(jobMu_);
        Job j;
        j.cmds = std::move(cmds);
        j.render = render;
        j.seq = seq;
        jobs_.push_back(std::move(j));
    }
    jobCv_.notify_all();
}

void NativeView::workerLoop()
{
    while (true) {
        std::deque<Job> batch;
        {
            std::unique_lock<std::mutex> lk(jobMu_);
            jobCv_.wait(lk, [this]() { return stopWorker_ || !jobs_.empty(); });
            if (stopWorker_) {
                break;
            }
            batch.swap(jobs_);
            busy_ = true;
        }
        bool render = false;
        uint64_t seq = 0;
        auto engine = engine_;
        if (engine) {
            std::lock_guard<std::mutex> lk(engine->mu);
            for (const auto &j : batch) {
                for (const auto &c : j.cmds) {
                    engine->apply(c);
                }
                render = render || j.render;
                seq = std::max(seq, j.seq);
            }
            if (seq == 0) {
                std::lock_guard<std::mutex> vlk(vpMu_);
                seq = nextSeq_ - 1;  // 没带序号的批次：视为包含之前全部已提交操作
            }
            if (render) {
                renderContentLocked(seq);
                if (animating_) {
                    enqueue({}, true, 0);  // 07 M4：整理动画还在走，接着出下一帧（220 ms 内）
                }
            }
            // 低清底图：排队的活都做完了才画（不耽误手势后的清晰重画）
            bool idle = false;
            {
                std::lock_guard<std::mutex> lk(jobMu_);
                idle = jobs_.empty();
            }
            if (idle && backdropStale_ && gpu_) {
                renderBackdropLocked();
            }
        }
        {
            std::lock_guard<std::mutex> lk(jobMu_);
            busy_ = false;
        }
        jobCv_.notify_all();
        if (render) {
            std::string s;
            {
                std::lock_guard<std::mutex> lk(stateMu_);
                s = stateJson_;
            }
            emit("{\"event\":\"state\",\"state\":" + (s.empty() ? std::string("null") : s) + "}");
        }
    }
}

void NativeView::readStateLocked()
{
    // 原样留一份随 state 事件发给外壳：外壳不用再调 getStateJson（它要拿引擎锁，会在 UI 线程上等工作线程画完，
    // 拖动时连带拖慢触摸事件）
    std::string raw = engine_->state();
    Json st;
    const bool parsed = parseJson(raw, st);
    {
        std::lock_guard<std::mutex> lk(stateMu_);
        stateJson_.swap(raw);
    }
    if (!parsed) {
        return;
    }
    Viewport vp;
    vp.scale = scale_;
    if (const Json *v = st.get("viewport")) {
        vp.zoom = static_cast<float>(v->num("zoom", 1));
        vp.panX = static_cast<float>(v->num("pan_x", 0));
        vp.panY = static_cast<float>(v->num("pan_y", 0));
    }
    float mini[4] = {0, 0, 0, 0};
    if (const Json *m = st.get("minimap_rect")) {
        for (size_t i = 0; i < 4 && i < m->arr.size(); ++i) {
            mini[i] = static_cast<float>(m->arr[i].n);
        }
    }
    std::vector<NodeBox> boxes;
    if (const Json *nodes = st.get("nodes")) {
        for (const auto &n : nodes->arr) {
            // hit 是卡片框外扩一圈（含连接点），手指按在上面要交给引擎；没有就用卡片框
            const Json *r = n.get("hit");
            if (r == nullptr || r->arr.size() < 4) {
                r = n.get("rect");
            }
            if (r == nullptr || r->arr.size() < 4) {
                continue;
            }
            NodeBox b;
            b.id = n.str("id");
            // rect 是视图逻辑坐标，换成内容坐标缓存
            b.x = (static_cast<float>(r->arr[0].n) - vp.panX) / vp.zoom;
            b.y = (static_cast<float>(r->arr[1].n) - vp.panY) / vp.zoom;
            b.w = static_cast<float>(r->arr[2].n) / vp.zoom;
            b.h = static_cast<float>(r->arr[3].n) / vp.zoom;
            b.tx = b.ty = b.tw = b.th = 0;
            if (const Json *rc = n.get("rect"); rc != nullptr && rc->arr.size() >= 4) {
                b.tx = (static_cast<float>(rc->arr[0].n) - vp.panX) / vp.zoom;
                b.ty = (static_cast<float>(rc->arr[1].n) - vp.panY) / vp.zoom;
                b.tw = static_cast<float>(rc->arr[2].n) / vp.zoom;
                b.th = static_cast<float>(n.num("content_h", rc->arr[3].n)) / vp.zoom;
            }
            boxes.push_back(b);
        }
    }
    std::vector<std::pair<float, float>> ports;
    std::vector<float> portsR;
    if (const Json *ps = st.get("ports")) {
        for (const auto &p : ps->arr) {
            if (p.arr.size() >= 2) {
                ports.emplace_back((static_cast<float>(p.arr[0].n) - vp.panX) / vp.zoom,
                                   (static_cast<float>(p.arr[1].n) - vp.panY) / vp.zoom);
                // 第三个数：判定半径（视图逻辑像素；卡片在屏幕上很小时比 14 小）
                portsR.push_back((p.arr.size() >= 3 ? static_cast<float>(p.arr[2].n) : 14.0f) / vp.zoom);
            }
        }
    }
    bool hasHandle = false;
    float hx = 0, hy = 0;
    if (const Json *hd = st.get("handle")) {
        if (hd->arr.size() >= 2) {
            hasHandle = true;
            hx = (static_cast<float>(hd->arr[0].n) - vp.panX) / vp.zoom;
            hy = (static_cast<float>(hd->arr[1].n) - vp.panY) / vp.zoom;
        }
    }
    std::lock_guard<std::mutex> lk(vpMu_);
    baseVp_ = vp;
    engineZoom_ = vp.zoom;
    nodeBoxes_.swap(boxes);
    ports_.swap(ports);
    portsR_.swap(portsR);
    hasHandle_ = hasHandle;
    handleX_ = hx;
    handleY_ = hy;
    darkInk_ = st.boolean("dark", false);
    animating_ = st.boolean("animating", false);
    std::copy(mini, mini + 4, miniRect_);
}

void NativeView::renderContentLocked(uint64_t seq)
{
    const uint32_t w = static_cast<uint32_t>(widthPx_), h = static_cast<uint32_t>(heightPx_);
    if (w == 0 || h == 0) {
        return;
    }
    if (!gpu_) {
        if (cpu_.attached()) {
            cpu_.present(engine_->engine);
        }
        readStateLocked();
        return;
    }
    frame_.resize(static_cast<size_t>(w) * h * 4);
    const int64_t t0 = nowNs();
    if (motu_engine_render_rgba(engine_->engine, w, h, scale_, frame_.data(), frame_.size()) != 0) {
        return;
    }
    const int64_t t1 = nowNs();
    readStateLocked();
    const int64_t t2 = nowNs();
    Viewport vp;
    {
        std::lock_guard<std::mutex> lk(vpMu_);
        vp = baseVp_;
        baseSeq_ = seq;
        while (!vpOps_.empty() && vpOps_.front().seq <= seq) {
            vpOps_.pop_front();
        }
    }
    // 脏区：与上一帧逐行比较，每 kBand 行一段各取一个横向范围（拖卡片时变化分散在卡片和连线附近，
    // 比整帧一个包围框传得少得多）；视口变了就整帧
    const bool sameVp = prevFrame_.size() == frame_.size() && prevVp_.zoom == vp.zoom && prevVp_.panX == vp.panX &&
                        prevVp_.panY == vp.panY;
    std::vector<DirtyRect> rects;
    long dirtyArea = sameVp ? 0 : static_cast<long>(w) * h;
    if (sameVp) {
        // 横向范围按 64 像素一块用 memcmp 找（逐像素比较在大块变化时要 15–20ms）
        constexpr uint32_t kBand = 48;
        constexpr int kChunk = 64;
        const size_t stride = static_cast<size_t>(w) * 4;
        const int chunks = (static_cast<int>(w) + kChunk - 1) / kChunk;
        auto chunkDiffers = [&](const uint8_t *a, const uint8_t *b, int c) {
            const int x = c * kChunk;
            const int n = std::min(kChunk, static_cast<int>(w) - x);
            return std::memcmp(a + static_cast<size_t>(x) * 4, b + static_cast<size_t>(x) * 4,
                               static_cast<size_t>(n) * 4) != 0;
        };
        for (uint32_t b0 = 0; b0 < h; b0 += kBand) {
            const uint32_t b1 = std::min(h, b0 + kBand);
            int y0 = -1, y1 = -1, c0 = chunks, c1 = -1;
            for (uint32_t y = b0; y < b1; ++y) {
                const uint8_t *a = frame_.data() + y * stride;
                const uint8_t *b = prevFrame_.data() + y * stride;
                if (std::memcmp(a, b, stride) == 0) {
                    continue;
                }
                if (y0 < 0) {
                    y0 = static_cast<int>(y);
                }
                y1 = static_cast<int>(y);
                for (int c = 0; c < c0; ++c) {
                    if (chunkDiffers(a, b, c)) {
                        c0 = c;
                        break;
                    }
                }
                for (int c = chunks - 1; c > c1; --c) {
                    if (chunkDiffers(a, b, c)) {
                        c1 = c;
                        break;
                    }
                }
            }
            if (y0 < 0) {
                continue;
            }
            const int x0 = c0 * kChunk, x1 = std::min(static_cast<int>(w), (c1 + 1) * kChunk);
            DirtyRect r{x0, y0, x1 - x0, y1 - y0 + 1};
            // 和上一段上下相接、并起来也不多传多少，就并成一块（少几次上传调用）
            if (!rects.empty()) {
                DirtyRect &p = rects.back();
                const int ux0 = std::min(p.x, r.x), ux1 = std::max(p.x + p.w, r.x + r.w);
                const long merged = static_cast<long>(ux1 - ux0) * (r.y + r.h - p.y);
                if (p.y + p.h == r.y && merged <= (static_cast<long>(p.w) * p.h + static_cast<long>(r.w) * r.h) * 5 / 4) {
                    p.x = ux0;
                    p.w = ux1 - ux0;
                    p.h = r.y + r.h - p.y;
                    continue;
                }
            }
            rects.push_back(r);
        }
        for (const auto &r : rects) {
            dirtyArea += static_cast<long>(r.w) * r.h;
        }
    }
    const size_t rectCount = rects.size();
    // 视口变了，或内容变了且底图已超过 3 秒没更新：空闲时重画底图
    if (!sameVp || (dirtyArea > 0 && nowNs() - lastBackdropNs_ > 3000000000LL)) {
        backdropStale_ = true;
    }
    const int64_t t3 = nowNs();
    // 三块缓冲轮换，不再每次分配 / 拷两份整帧：
    //   prevFrame_ ← 本帧（下次比较用），frame_ ← 上一帧的旧内存（下次渲染目标），
    //   交给 GPU 的那份从 spare_ 拷一次；setContent 用 swap 交接，旧的 incoming 缓冲换回 spare_ 复用
    std::swap(prevFrame_, frame_);
    prevVp_ = vp;
    // 背景色取左上角像素（BGRA）
    gl_.setClearColor(prevFrame_[2] / 255.0f, prevFrame_[1] / 255.0f, prevFrame_[0] / 255.0f);
    // 没有变化也照拷一份：渲染线程可能正在分批上传，交给它的缓冲必须是完整一帧
    const bool fresh = spare_.size() != prevFrame_.size();
    spare_.resize(prevFrame_.size());
    const int64_t t3a = nowNs();
    std::memcpy(spare_.data(), prevFrame_.data(), prevFrame_.size());
    const int64_t t3b = nowNs();
    gl_.setContent(std::move(spare_), static_cast<int>(w), static_cast<int>(h), vp, seq, std::move(rects), !sameVp);
    const int64_t t4 = nowNs();
    LOGI("[引擎重画] 绘制 %{public}.1f / 状态 %{public}.1f / 比较 %{public}.1f / 申请%{public}s %{public}.1f / 拷贝 %{public}.1f / "
         "交接 %{public}.1f ms，脏区 %{public}s%{public}zu 块 %{public}ld 像素",
         (t1 - t0) / 1e6, (t2 - t1) / 1e6, (t3 - t2) / 1e6, fresh ? "(新)" : "", (t3a - t3) / 1e6, (t3b - t3a) / 1e6,
         (t4 - t3b) / 1e6, sameVp ? "" : "整帧 ", rectCount, dirtyArea);
    refreshPrediction();
}

void NativeView::renderBackdropLocked()
{
    backdropStale_ = false;
    const uint32_t w = static_cast<uint32_t>(widthPx_ / 2), h = static_cast<uint32_t>(heightPx_ / 2);
    if (w == 0 || h == 0 || engine_ == nullptr) {
        return;
    }
    backdrop_.resize(static_cast<size_t>(w) * h * 4);
    float zb = 0, px = 0, py = 0;
    const int64_t t0 = nowNs();
    if (motu_engine_render_backdrop(engine_->engine, w, h, scale_ / 2, 3.0f, backdrop_.data(), backdrop_.size(), &zb, &px,
                                    &py) != 0) {
        return;
    }
    Viewport vp;
    vp.zoom = zb;
    vp.panX = px;
    vp.panY = py;
    vp.scale = scale_ / 2;
    lastBackdropNs_ = nowNs();
    LOGI("[底图] %{public}ux%{public}u 覆盖 3 倍视口，%{public}.1f ms", w, h, (lastBackdropNs_ - t0) / 1e6);
    // setBackdrop 用 swap 交接：backdrop_ 换回上一张没被取走的缓冲（或空的），下次 resize 复用
    gl_.setBackdrop(std::move(backdrop_), static_cast<int>(w), static_cast<int>(h), vp);
}

void NativeView::refreshPrediction()
{
    Viewport vp;
    {
        std::lock_guard<std::mutex> lk(vpMu_);
        vp = baseVp_;
        for (const auto &op : vpOps_) {
            if (op.seq <= baseSeq_) {
                continue;
            }
            if (op.zoom) {
                vp.zoomAt(op.a, op.b, op.c);
            } else {
                vp.panBy(op.a, op.b);
            }
        }
        if (pinching_) {
            vp.zoomAt(pinchCx_ + pinchBaseDx_, pinchCy_ + pinchBaseDy_, pinchScale_ / std::max(pinchBaseScale_, 0.0001f));
        }
        vp.panBy(gestureDx_ - pinchBaseDx_, gestureDy_ - pinchBaseDy_);
        liveVp_ = vp;
    }
    if (gpu_) {
        gl_.setView(vp);
    }
}

std::string NativeView::hitNodeCached(float x, float y)
{
    std::lock_guard<std::mutex> lk(vpMu_);
    float wx = 0, wy = 0;
    liveVp_.toContent(x * scale_, y * scale_, wx, wy);
    for (const auto &b : nodeBoxes_) {
        if (wx >= b.x && wx <= b.x + b.w && wy >= b.y && wy <= b.y + b.h) {
            return b.id;
        }
    }
    return "";
}

bool NativeView::penTap(float x, float y, int64_t nowNs)
{
    // 与引擎（stub_engine.cpp 笔轻点）同一规则：各点都在 3 vp 内、< 250 ms、距上一笔留墨 > 700 ms，
    // 且落在卡片内容区 / 容器标题栏上；空白处和卡片手写区一律是墨点
    if (live_.pts.empty() || std::hypot(x - downX_, y - downY_) >= 3 || nowNs - penDownNs_ >= 250000000LL ||
        nowNs - lastInkUpNs_ <= 700000000LL) {
        return false;
    }
    std::lock_guard<std::mutex> lk(vpMu_);
    const float z = std::max(liveVp_.zoom, 0.01f);
    for (const auto &p : live_.pts) {
        if (std::hypot(p.x - live_.pts[0].x, p.y - live_.pts[0].y) * z >= 3) {
            return false;
        }
    }
    float wx = 0, wy = 0;
    liveVp_.toContent(downX_ * scale_, downY_ * scale_, wx, wy);
    for (const auto &b : nodeBoxes_) {
        if (b.tw > 0 && wx >= b.tx && wx <= b.tx + b.tw && wy >= b.ty && wy <= b.ty + b.th) {
            return true;
        }
    }
    return false;
}

bool NativeView::nearPortCached(float x, float y)
{
    std::lock_guard<std::mutex> lk(vpMu_);
    float wx = 0, wy = 0;
    liveVp_.toContent(x * scale_, y * scale_, wx, wy);
    const float z = std::max(liveVp_.zoom, 0.01f);
    // 与引擎同一阈值：四角把手视图 14 逻辑像素（state.ports 只剩四角，四边连接点已不能拖），移动把手 20
    if (hasHandle_ && std::hypot(wx - handleX_, wy - handleY_) <= 20 / z) {
        return true;
    }
    for (size_t i = 0; i < ports_.size(); ++i) {
        const float r = i < portsR_.size() ? portsR_[i] : 14 / z;
        if (std::hypot(wx - ports_[i].first, wy - ports_[i].second) <= r) {
            return true;
        }
    }
    return false;
}

// ---------------- ArkTS 下发的命令 ----------------

void NativeView::interceptTool(const std::string &json)
{
    Json j;
    if (!parseJson(json, j)) {
        return;
    }
    const std::string cmd = j.str("cmd");
    if (cmd == "set_tool") {
        tool_.tool = j.str("tool", "pen");
    } else if (cmd == "set_finger_ink") {
        tool_.fingerInk = j.boolean("on", false);
    } else if (cmd == "set_brush") {
        tool_.brush = j.str("brush", "pen");
        tool_.colorHex = j.str("color", tool_.colorHex);
        tool_.width = static_cast<float>(j.num("width", tool_.width));
        tool_.tool = "pen";
    } else if (cmd == "set_ink_options") {
        tool_.sens = static_cast<float>(j.num("sensitivity", tool_.sens));
        tool_.hlStraight = j.boolean("hl_straight", tool_.hlStraight);
    }
}

void NativeView::commitPinch(bool final)
{
    // 已提交到 (base) 的部分之外还剩：以 (中心 + 已提交平移) 缩放 scale / baseScale，再平移剩下的位移
    const float zx = pinchCx_ + pinchBaseDx_, zy = pinchCy_ + pinchBaseDy_;
    const float k = pinchScale_ / std::max(pinchBaseScale_, 0.0001f);
    const float pdx = gestureDx_ - pinchBaseDx_, pdy = gestureDy_ - pinchBaseDy_;
    const uint64_t zseq = nextSeq_++;
    const uint64_t pseq = nextSeq_++;
    char z[160], p[128];
    std::snprintf(z, sizeof(z), "{\"cmd\":\"zoom_at\",\"x\":%.3f,\"y\":%.3f,\"factor\":%.5f}", zx, zy, k);
    std::snprintf(p, sizeof(p), "{\"cmd\":\"pan_by\",\"dx\":%.3f,\"dy\":%.3f}", pdx, pdy);
    {
        std::lock_guard<std::mutex> lk(vpMu_);
        vpOps_.push_back({zseq, true, zx, zy, k});
        vpOps_.push_back({pseq, false, pdx, pdy, 0});
    }
    if (final) {
        pinching_ = false;
        pinchScale_ = 1;
        pinchBaseScale_ = 1;
        pinchBaseDx_ = pinchBaseDy_ = 0;
        gestureDx_ = gestureDy_ = 0;
    } else {
        pinchBaseScale_ = pinchScale_;
        pinchBaseDx_ = gestureDx_;
        pinchBaseDy_ = gestureDy_;
    }
    lastPinchCommitNs_ = nowNs();
    refreshPrediction();
    enqueue({z, p}, true, pseq);
}

std::string NativeView::applySync(const std::string &json)
{
    Json j;
    const bool parsed = parseJson(json, j) && j.isObject();
    const std::string cmd = parsed ? j.str("cmd") : "";
    if (cmd == "gesture") {
        // 捏合：GPU 先变换，手势结束再交引擎
        const std::string phase = j.str("phase");
        const float cx = static_cast<float>(j.num("cx")), cy = static_cast<float>(j.num("cy"));
        if (j.str("kind") == "undo3") {
            enqueue({"{\"cmd\":\"undo\"}"}, true, 0);
            return "{\"ok\":true}";
        }
        if (phase == "begin") {
            pinching_ = true;
            pinchScale_ = 1;
            pinchCx_ = cx;
            pinchCy_ = cy;
            pinchBaseScale_ = 1;
            pinchBaseDx_ = pinchBaseDy_ = 0;
            gestureDx_ = gestureDy_ = 0;
            lastPinchCommitNs_ = nowNs();
            mode_ = Mode::None;
        } else if (phase == "update" && pinching_) {
            pinchScale_ = static_cast<float>(j.num("scale", 1));
            gestureDx_ = cx - pinchCx_;
            gestureDy_ = cy - pinchCy_;
            // 07 M1：捏合中途不交引擎重画（原来每 150ms 交一次，1000 张卡片一次整帧要 150ms+，捏着就卡）；
            // 全程只做 GPU 变换旧内容纹理，缩小露出的地方由低清底图垫着，松手再按新 zoom 重画一次
            refreshPrediction();
        } else if ((phase == "end" || phase == "cancel") && pinching_) {
            commitPinch(true);
        }
        return "{\"ok\":true}";
    }
    interceptTool(json);
    if (cmd == "set_finger_ink") {
        return "{\"ok\":true}";  // 只影响 C 层输入判定，不进引擎
    }
    // 等排队的命令做完，保证与笔迹 / 平移的先后顺序
    {
        std::unique_lock<std::mutex> lk(jobMu_);
        jobCv_.wait(lk, [this]() { return jobs_.empty() && !busy_; });
    }
    std::string result;
    {
        std::lock_guard<std::mutex> lk(engine_->mu);
        result = engine_->apply(json);
        readStateLocked();
        std::lock_guard<std::mutex> vlk(vpMu_);
        baseSeq_ = nextSeq_ - 1;
        vpOps_.clear();
    }
    refreshPrediction();
    enqueue({}, true, 0);
    return result;
}

std::string NativeView::nodeRect(const std::string &nodeId)
{
    {
        std::unique_lock<std::mutex> lk(jobMu_);
        jobCv_.wait(lk, [this]() { return jobs_.empty() && !busy_; });
    }
    Json st;
    {
        std::lock_guard<std::mutex> lk(engine_->mu);
        if (!parseJson(engine_->state(), st)) {
            return "";
        }
    }
    if (const Json *nodes = st.get("nodes")) {
        for (const auto &n : nodes->arr) {
            const Json *r = n.get("rect");
            if (n.str("id") == nodeId && r != nullptr && r->arr.size() >= 4) {
                char buf[96];
                std::snprintf(buf, sizeof(buf), "\"rect\":[%.1f,%.1f,%.1f,%.1f],\"title_h\":%.1f}", r->arr[0].n,
                              r->arr[1].n, r->arr[2].n, r->arr[3].n, n.num("title_h", r->arr[3].n));
                return "{\"id\":" + jsonQuote(nodeId) + ",\"title\":" + jsonQuote(n.str("title")) + "," + buf;
            }
        }
    }
    return "";
}

// ---------------- 触摸（C 层，UI 线程） ----------------

float NativeView::strokeRadius(float x, float y, float p)
{
    // 与引擎落盘同一个计算器（stub/brush.h），按内容坐标逐点喂，书写中和抬笔后宽度一样；
    // 压力先过灵敏度曲线（引擎 inkAdd 用同一个 sensitivity）
    return walker_.next(x, y, motu::pressureCurve(p, tool_.sens)) / 2;
}

void NativeView::startLaserFade(const InkStroke &s)
{
    std::shared_ptr<LaserFade> lf = laser_;
    uint64_t gen = 0;
    {
        std::lock_guard<std::mutex> lk(lf->mu);
        gen = ++lf->gen;
    }
    GlRenderer *gl = &gl_;
    std::thread([lf, gl, s, gen]() {
        // 抬笔后停 0.4 s，再分 6 步 0.6 s 淡出；期间又落笔（换代）或视图没了就停
        std::this_thread::sleep_for(std::chrono::milliseconds(400));
        for (int k = 5; k >= 0; --k) {
            {
                std::lock_guard<std::mutex> lk(lf->mu);
                if (!lf->alive || lf->gen != gen) {
                    return;
                }
                if (k == 0) {
                    gl->clearLiveStroke();
                    return;
                }
                InkStroke f = s;
                const float a = static_cast<float>(k) / 6.0f;
                for (float &c : f.color) {
                    c *= a;  // 预乘颜色整体乘 a = 透明度乘 a
                }
                gl->setLiveStroke(f, nowNs());
            }
            std::this_thread::sleep_for(std::chrono::milliseconds(100));
        }
    }).detach();
}

std::string NativeView::pointerJson(const char *phase, int id, const char *tool, float x, float y, float pressure,
                                    float tiltX, float tiltY, double tMs, const std::string &coalesced)
{
    char buf[320];
    std::snprintf(buf, sizeof(buf),
                  "{\"cmd\":\"pointer\",\"phase\":\"%s\",\"id\":%d,\"tool\":\"%s\",\"x\":%.2f,\"y\":%.2f,"
                  "\"pressure\":%.3f,\"tilt_x\":%.1f,\"tilt_y\":%.1f,\"t_ms\":%.3f,\"buttons\":1,\"mods\":0",
                  phase, id, tool, x, y, pressure, tiltX, tiltY, tMs);
    std::string s = buf;
    if (!coalesced.empty()) {
        s += ",\"coalesced\":[" + coalesced + "]";
    }
    return s + "}";
}

namespace {
// Pen Kit 报点预测 C 接口（hms/native/sysroot/usr/include/handwrite/native_handwrite_api.h，6.0.0(20) 起，
// 库 libhandwrite_ndk.z.so）。工程最低兼容 API 12，所以运行时 dlopen：系统没有这个库就不做预测。
// 结构体与头文件里的 HandWrite_HistoricalPoint 逐字段一致。
// 依据：https://developer.huawei.com/consumer/cn/doc/doccenter-references/api/pen-handwrite-c
using PredictFn = int32_t (*)(const NativeView::PredictPoint *, int32_t, float *, float *);

PredictFn predictFn()
{
    static PredictFn fn = []() -> PredictFn {
        void *lib = dlopen("libhandwrite_ndk.z.so", RTLD_NOW | RTLD_LOCAL);
        if (lib == nullptr) {
            LOGW("Pen Kit 报点预测不可用（没有 libhandwrite_ndk.z.so）");
            return nullptr;
        }
        auto f = reinterpret_cast<PredictFn>(dlsym(lib, "HMS_HandWrite_GetPredictPoint"));
        LOGI("Pen Kit 报点预测 %{public}s", f != nullptr ? "已接入" : "缺少 HMS_HandWrite_GetPredictPoint");
        return f;
    }();
    return fn;
}
}  // namespace

bool NativeView::inMinimap(float x, float y)
{
    std::lock_guard<std::mutex> lk(vpMu_);
    return miniRect_[2] > 0 && x >= miniRect_[0] && y >= miniRect_[1] && x <= miniRect_[0] + miniRect_[2] &&
           y <= miniRect_[1] + miniRect_[3];
}

void NativeView::onTouch(OH_NativeXComponent *component, void *window)
{
    if (!engine_) {
        return;
    }
    OH_NativeXComponent_TouchEvent ev{};
    if (OH_NativeXComponent_GetTouchEvent(component, window, &ev) != 0) {
        return;
    }
    uint32_t index = 0;
    for (uint32_t i = 0; i < ev.numPoints && i < OH_MAX_TOUCH_POINTS_NUMBER; ++i) {
        if (ev.touchPoints[i].id == ev.id) {
            index = i;
            break;
        }
    }
    OH_NativeXComponent_TouchPointToolType toolType = OH_NATIVEXCOMPONENT_TOOL_TYPE_UNKNOWN;
    OH_NativeXComponent_GetTouchPointToolType(component, index, &toolType);
    float tiltX = 0, tiltY = 0;
    OH_NativeXComponent_GetTouchPointTiltX(component, index, &tiltX);
    OH_NativeXComponent_GetTouchPointTiltY(component, index, &tiltY);
    const int64_t recvNs = nowNs();
    const float x = ev.x / scale_, y = ev.y / scale_;  // 协议用逻辑像素
    float pressure = std::min(1.0f, std::max(0.0f, ev.force));
    const double tMs = static_cast<double>(ev.timeStamp) / 1e6;
    const bool stylus = toolType == OH_NATIVEXCOMPONENT_TOOL_TYPE_PEN || toolType == OH_NATIVEXCOMPONENT_TOOL_TYPE_PENCIL ||
                        toolType == OH_NATIVEXCOMPONENT_TOOL_TYPE_BRUSH || toolType == OH_NATIVEXCOMPONENT_TOOL_TYPE_AIRBRUSH;
    const bool rubber = toolType == OH_NATIVEXCOMPONENT_TOOL_TYPE_RUBBER;
    const bool mouse = toolType == OH_NATIVEXCOMPONENT_TOOL_TYPE_MOUSE;
    // 手指书写开着时，单指按笔处理（多指仍是捏合 / 撤销手势）
    const bool fingerAsPen = tool_.fingerInk && !stylus && !rubber && !mouse && ev.numPoints <= 1 && !pinching_ &&
                             (mode_ == Mode::None || mode_ == Mode::Ink || activeId_ == ev.id);
    if (fingerAsPen && pressure <= 0) {
        pressure = 0.5f;  // 手指没有压力，按中等压力
    }
    const bool pen = stylus || fingerAsPen;
    const bool finger = !pen && !rubber && !mouse;
    if (ev.type == OH_NATIVEXCOMPONENT_DOWN) {
        LOGI("[输入] 落下 工具类型=%{public}d 压力=%{public}.2f 当前工具=%{public}s", static_cast<int>(toolType), pressure,
             tool_.tool.c_str());
    }

    // 历史点（两次回调之间被合并的中间点）
    std::vector<OH_NativeXComponent_HistoricalPoint> history;
    {
        int32_t n = 0;
        OH_NativeXComponent_HistoricalPoint *pts = nullptr;
        if (ev.type == OH_NATIVEXCOMPONENT_MOVE &&
            OH_NativeXComponent_GetHistoricalPoints(component, window, &n, &pts) == 0 && pts != nullptr) {
            for (int32_t i = 0; i < n; ++i) {
                if (pts[i].id == ev.id) {
                    history.push_back(pts[i]);
                }
            }
        }
    }

    // “浏览”工具下笔 / 鼠标按手指处理：平移走 GPU 变换，点选 / 拖节点转发引擎（不逐帧 CPU 重画）
    const bool penAsFinger = (pen || mouse) && tool_.tool == "hand";

    // ---- 笔 / 笔尾橡皮 / 鼠标 ----
    if ((pen || rubber || mouse) && !penAsFinger) {
        const char *toolName = rubber ? "eraser" : (mouse ? "mouse" : "pen");
        if (ev.type == OH_NATIVEXCOMPONENT_DOWN) {
            activeId_ = ev.id;
            penDown_ = true;
            downX_ = lastX_ = x;
            downY_ = lastY_ = y;
            penDownNs_ = ev.timeStamp;
            emit("{\"event\":\"writing\",\"on\":true}");
            // 笔落在选中卡片的连接点上是拉线，交给引擎，不出墨
            const bool laser = tool_.tool == "laser";
            if (!rubber && (tool_.tool == "pen" || laser) && gpu_ && !inMinimap(x, y) && !nearPortCached(x, y)) {
                mode_ = Mode::Ink;
                live_ = InkStroke();
                laserStroke_ = laser;
                {
                    std::lock_guard<std::mutex> lk(laser_->mu);
                    ++laser_->gen;  // 还在淡出的激光笔作废，不覆盖这一笔
                }
                const bool hl = !laser && tool_.brush == "highlighter";
                bool dark = false;
                {
                    std::lock_guard<std::mutex> lk(vpMu_);
                    dark = darkInk_;
                }
                if (laser) {
                    // 激光笔：固定红色细线（等宽），不随笔型、深色模式变化
                    hexToPremul("#FF3B30", 1, live_.color, false);
                    walker_ = motu::BrushWalker("ballpoint", 2.6f);
                } else {
                    hexToPremul(tool_.colorHex, motu::brushAlpha(tool_.brush), live_.color, dark);
                    walker_ = motu::BrushWalker(tool_.brush, tool_.width);
                }
                // 半透明的笔：同一笔内像素只叠一次（引擎落盘时整笔一次合成，书写中也要一样，否则关节处更深）
                live_.translucent = hl || live_.color[3] < 0.999f;
                InkPoint p;
                {
                    std::lock_guard<std::mutex> lk(vpMu_);
                    liveVp_.toContent(ev.x, ev.y, p.x, p.y);
                }
                p.r = strokeRadius(p.x, p.y, pressure);
                live_.pts.push_back(p);
                lastPressure_ = pressure;
                inkStats_ = InkStats();
                inkStats_.addMain(pressure);
                predictHist_.clear();
                predictHist_.push_back({ev.x, ev.y, ev.timeStamp, pressure});
                strokeCmds_.clear();
                strokeCmds_.push_back(pointerJson("down", ev.id, toolName, x, y, pressure, tiltX, tiltY, tMs, ""));
                gl_.setLiveStroke(live_, recvNs);
            } else {
                mode_ = Mode::Forward;
                enqueue({pointerJson("down", ev.id, toolName, x, y, pressure, tiltX, tiltY, tMs, "")}, true, 0);
            }
            return;
        }
        if (ev.id != activeId_) {
            return;
        }
        if (ev.type == OH_NATIVEXCOMPONENT_MOVE) {
            std::string co;
            // 历史点压力：与当前点同样夹到 0–1；手指书写没有压力按 0.5；真笔历史点没报压力（≤0）时
            // 在上一个点和当前点之间按顺序插值，不让一帧里的几个点忽粗忽细。书写中显示和交给引擎的是同一组数。
            std::vector<float> hp(history.size());
            for (size_t i = 0; i < history.size(); ++i) {
                float f = history[i].force;
                if (f <= 0) {
                    if (fingerAsPen) {
                        f = 0.5f;
                    } else if (stylus && pressure > 0) {
                        f = lastPressure_ + (pressure - lastPressure_) * static_cast<float>(i + 1) /
                                                static_cast<float>(history.size() + 1);
                    }
                }
                hp[i] = std::min(1.0f, std::max(0.0f, f));
                if (mode_ == Mode::Ink) {
                    inkStats_.addHist(history[i].force, hp[i]);
                }
            }
            if (mode_ == Mode::Ink) {
                std::lock_guard<std::mutex> lk(vpMu_);
                for (size_t i = 0; i < history.size(); ++i) {
                    const auto &h = history[i];
                    InkPoint p;
                    liveVp_.toContent(h.x, h.y, p.x, p.y);
                    p.r = strokeRadius(p.x, p.y, hp[i]);
                    live_.pts.push_back(p);
                }
                inkStats_.addMain(pressure);
                lastPressure_ = pressure;
                InkPoint p;
                liveVp_.toContent(ev.x, ev.y, p.x, p.y);
                p.r = strokeRadius(p.x, p.y, pressure);
                live_.pts.push_back(p);
                if (straightNow() && live_.pts.size() > 2) {
                    // 荧光笔直线绘制：只留起点和当前点（与引擎 inkAdd 同一规则）
                    const InkPoint a = live_.pts.front(), b = live_.pts.back();
                    live_.pts = {a, b};
                }
                for (const auto &h : history) {
                    predictHist_.push_back({h.x, h.y, h.timeStamp, h.force});
                }
                predictHist_.push_back({ev.x, ev.y, ev.timeStamp, pressure});
                if (predictHist_.size() > kPredictHistory) {
                    predictHist_.erase(predictHist_.begin(),
                                       predictHist_.begin() + static_cast<long>(predictHist_.size() - kPredictHistory));
                }
            }
            for (size_t i = 0; i < history.size(); ++i) {
                const auto &h = history[i];
                char b[128];
                std::snprintf(b, sizeof(b), "%s{\"x\":%.2f,\"y\":%.2f,\"pressure\":%.3f,\"t_ms\":%.3f}",
                              co.empty() ? "" : ",", h.x / scale_, h.y / scale_, hp[i], h.timeStamp / 1e6);
                co += b;
            }
            const std::string cmd = pointerJson("move", ev.id, toolName, x, y, pressure, tiltX, tiltY, tMs, co);
            if (mode_ == Mode::Ink) {
                strokeCmds_.push_back(cmd);
                // 预测点只接在显示用的副本末端，不写进笔迹；下一次报点到来就被真实点替换
                PredictFn predict = predictFn();
                float px = 0, py = 0;
                if (predict != nullptr && !straightNow() && predictHist_.size() >= 3 &&
                    predict(predictHist_.data(), static_cast<int32_t>(predictHist_.size()), &px, &py) == 0 &&
                    std::hypot(px - ev.x, py - ev.y) < 80 * scale_) {
                    InkStroke shown = live_;
                    InkPoint tip;
                    {
                        std::lock_guard<std::mutex> lk(vpMu_);
                        liveVp_.toContent(px, py, tip.x, tip.y);
                    }
                    tip.r = live_.pts.back().r;
                    shown.pts.push_back(tip);
                    gl_.setLiveStroke(shown, recvNs);
                } else {
                    gl_.setLiveStroke(live_, recvNs);
                }
            } else {
                enqueue({cmd}, true, 0);
            }
            lastX_ = x;
            lastY_ = y;
            return;
        }
        // UP / CANCEL
        const char *phase = ev.type == OH_NATIVEXCOMPONENT_CANCEL ? "cancel" : "up";
        std::string cmd = pointerJson(phase, ev.id, toolName, x, y, pressure, tiltX, tiltY, tMs, "");
        if (mode_ == Mode::Ink && laserStroke_) {
            // 激光笔：不交引擎、不落盘，抬笔后淡出
            laserStroke_ = false;
            strokeCmds_.clear();
            startLaserFade(live_);
        } else if (mode_ == Mode::Ink) {
            // 轻点卡片 / 容器 = 点选：这一笔不交 GPU 画（不会先出一个点再消失），"tap" 告诉引擎按点选处理
            const bool tap = ev.type != OH_NATIVEXCOMPONENT_CANCEL && penTap(x, y, ev.timeStamp);
            cmd.insert(cmd.size() - 1, tap ? ",\"tap\":true" : ",\"tap\":false");
            strokeCmds_.push_back(cmd);
            if (tap) {
                gl_.clearLiveStroke();
                enqueue(std::move(strokeCmds_), true, 0);
            } else {
                // 每笔一行压力统计（手写方案.md 5.4 真笔复现用）：主点 / 历史点 / 历史点里没报压力的个数
                LOGI("[笔迹] 工具类型=%{public}d 主点 %{public}d 压力 %{public}.2f/%{public}.2f/%{public}.2f，"
                     "历史点 %{public}d（无压力 %{public}d）压力 %{public}.2f/%{public}.2f/%{public}.2f（最小/平均/最大）",
                     static_cast<int>(toolType), inkStats_.mainN, inkStats_.mainMin, inkStats_.mainAvg(), inkStats_.mainMax,
                     inkStats_.histN, inkStats_.histMissing, inkStats_.histMin, inkStats_.histAvg(), inkStats_.histMax);
                lastInkUpNs_ = ev.timeStamp;
                const uint64_t seq = nextSeq_++;
                live_.seq = seq;
                InkStroke done = live_;
                gl_.addPendingStroke(std::move(done));
                gl_.clearLiveStroke();
                enqueue(std::move(strokeCmds_), true, seq);
            }
            strokeCmds_.clear();
        } else {
            enqueue({cmd}, true, 0);
        }
        mode_ = Mode::None;
        activeId_ = -1;
        penDown_ = false;
        emit("{\"event\":\"writing\",\"on\":false}");
        return;
    }

    // ---- 手指：平移 / 点选 / 拖节点（笔在写时丢弃，过渡期掌压拒绝） ----
    if ((!finger && !penAsFinger) || penDown_) {
        return;
    }
    if (ev.numPoints >= 2 || pinching_) {
        // 多指交给 ArkTS 的捏合手势；正在进行的单指平移先提交
        if (mode_ == Mode::Pan && (gestureDx_ != 0 || gestureDy_ != 0)) {
            const uint64_t seq = nextSeq_++;
            char p[128];
            std::snprintf(p, sizeof(p), "{\"cmd\":\"pan_by\",\"dx\":%.3f,\"dy\":%.3f}", gestureDx_, gestureDy_);
            {
                std::lock_guard<std::mutex> lk(vpMu_);
                vpOps_.push_back({seq, false, gestureDx_, gestureDy_, 0});
            }
            gestureDx_ = gestureDy_ = 0;
            enqueue({p}, true, seq);
            emit("{\"event\":\"pan\",\"on\":false}");
        } else if (mode_ == Mode::Forward) {
            enqueue({pointerJson("cancel", activeId_, "finger", x, y, 0.5f, 0, 0, tMs, "")}, true, 0);
        }
        mode_ = Mode::None;
        activeId_ = -1;
        refreshPrediction();
        return;
    }
    if (ev.type == OH_NATIVEXCOMPONENT_DOWN) {
        activeId_ = ev.id;
        downX_ = lastX_ = x;
        downY_ = lastY_ = y;
        const std::string hit = hitNodeCached(x, y);
        if (!hit.empty() || inMinimap(x, y) || nearPortCached(x, y)) {
            mode_ = Mode::Forward;  // 按在卡片 / 连接点 / 移动把手 / 缩略图上：交给引擎（选中、拖动、拉线、定位）
            enqueue({pointerJson("down", ev.id, "finger", x, y, 0.5f, 0, 0, tMs, "")}, true, 0);
        } else {
            mode_ = Mode::Tap;
        }
        return;
    }
    if (ev.id != activeId_) {
        return;
    }
    if (ev.type == OH_NATIVEXCOMPONENT_MOVE) {
        if (mode_ == Mode::Tap && std::hypot(x - downX_, y - downY_) > 6) {
            mode_ = Mode::Pan;
            emit("{\"event\":\"pan\",\"on\":true}");  // 外壳据此收起节点气泡
        }
        if (mode_ == Mode::Pan) {
            gestureDx_ += x - lastX_;
            gestureDy_ += y - lastY_;
            refreshPrediction();
        } else if (mode_ == Mode::Forward) {
            enqueue({pointerJson("move", ev.id, "finger", x, y, 0.5f, 0, 0, tMs, "")}, true, 0);
        }
        lastX_ = x;
        lastY_ = y;
        return;
    }
    // UP / CANCEL
    if (mode_ == Mode::Pan) {
        const uint64_t seq = nextSeq_++;
        char p[128];
        std::snprintf(p, sizeof(p), "{\"cmd\":\"pan_by\",\"dx\":%.3f,\"dy\":%.3f}", gestureDx_, gestureDy_);
        {
            std::lock_guard<std::mutex> lk(vpMu_);
            vpOps_.push_back({seq, false, gestureDx_, gestureDy_, 0});
        }
        gestureDx_ = gestureDy_ = 0;
        refreshPrediction();
        enqueue({p}, true, seq);
        emit("{\"event\":\"pan\",\"on\":false}");
    } else if (mode_ == Mode::Forward || mode_ == Mode::Tap) {
        const bool cancel = ev.type == OH_NATIVEXCOMPONENT_CANCEL;
        std::vector<std::string> cmds;
        if (mode_ == Mode::Tap) {
            cmds.push_back(pointerJson("down", ev.id, "finger", downX_, downY_, 0.5f, 0, 0, tMs, ""));
        }
        cmds.push_back(pointerJson(cancel ? "cancel" : "up", ev.id, "finger", x, y, 0.5f, 0, 0, tMs, ""));
        // 双击卡片编辑：引擎在第二下点按时发 edit_req（带点中的是标题 / 正文 / 公式），这里不再另发
        enqueue(std::move(cmds), true, 0);
    }
    mode_ = Mode::None;
    activeId_ = -1;
}

}  // namespace motu
