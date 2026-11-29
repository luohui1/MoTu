// C++ 桩引擎：实现 engine_api.h 的 C ABI，编译进 libmotu_native.so。
//
// 能力：
//   - 导图 = Visio 式卡片画布（stub/card_canvas.*，文档/05-导图交互设计.md）：卡片自由摆放、连接点拉线（贝塞尔，层级 / 关系）、
//     网格吸附、智能参考线、对齐、整理选中、容器、折叠；树关系只由层级线推导；
//   - 批注墨迹：笔落在卡片上附着该卡片，落在空白处是批注层；橡皮整笔擦、套索选中 / 移动 / 删除；
//   - 输入：pointer（笔 / 手指 / 鼠标）、wheel、gesture pinch、ink_point / ink_end、key；撤销 / 重做（快照）；
//   - 素材：assets_root 下 导图模板/*.json（树结构，加载时转成卡片 + 层级线并整理）、导图主题/*.json、纸张；
//   - 持久化：<path>.stub.json；旧版“节点树”文件读入时转换。
#include "engine_api.h"

#include <algorithm>
#include <cmath>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <map>
#include <set>
#if defined(__has_include)
#if __has_include(<zlib.h>)
#include <zlib.h>
#define MOTU_HAS_ZLIB 1
#endif
#endif
#include <string>
#include <vector>

#include "common/fs_util.h"
#include "stub/brush.h"
#include "common/mini_json.h"
#include "stub/card_canvas.h"
#include "stub/raster.h"
#include "stub/stub_text.h"
#include <chrono>
#if defined(__OHOS__)
#include "common/log.h"
#endif

using motu::Json;
using motu::jsonQuote;
using motu::Rgba;

namespace {

struct Pt {
    float x = 0, y = 0, p = 0.5f;
};

struct Stroke {
    std::vector<Pt> pts;
    std::string color = "#2C2F36";
    float width = 2.2f;
    std::string brush = "pen";
    /** 附着的卡片；非空时 pts 是相对该卡片左上角的坐标 */
    std::string node;
};

/** 进撤销快照的整体：卡片文档 + 批注墨迹 */
struct Model {
    motu::CardDoc doc;
    std::vector<Stroke> strokes;
};

struct Theme {
    std::string id = "default-fresh";
    bool dark = false;
    Rgba canvas = motu::rgbaFromHex("#F7F8FB", {});
    Rgba dot = motu::rgbaFromHex("#E3E7EE", {});
    float dotGap = 24;
    Rgba rootFill = motu::rgbaFromHex("#2F80ED", {});
    Rgba rootText = motu::rgbaFromHex("#FFFFFF", {});
    Rgba nodeFill = motu::rgbaFromHex("#FFFFFF", {});
    Rgba nodeText = motu::rgbaFromHex("#0F172A", {});
    Rgba selection = motu::rgbaFromHex("#2F80ED", {});
    std::vector<std::pair<std::string, Rgba>> branch = {
        {"rose", motu::rgbaFromHex("#F0586A", {})}, {"amber", motu::rgbaFromHex("#F59E0B", {})},
        {"lemon", motu::rgbaFromHex("#EAC54F", {})}, {"mint", motu::rgbaFromHex("#2DB47C", {})},
        {"teal", motu::rgbaFromHex("#14B8A6", {})}, {"sky", motu::rgbaFromHex("#3B82F6", {})},
        {"violet", motu::rgbaFromHex("#8B5CF6", {})}, {"pink", motu::rgbaFromHex("#EC4899", {})},
    };
    float rootFont = 20, level1Font = 16, levelNFont = 14;
};

char *dupStr(const std::string &s)
{
    char *p = static_cast<char *>(std::malloc(s.size() + 1));
    if (p != nullptr) {
        std::memcpy(p, s.c_str(), s.size() + 1);
    }
    return p;
}

std::string ok() { return "{\"ok\":true}"; }
std::string fail(const std::string &msg, int code)
{
    return "{\"ok\":false,\"error\":" + jsonQuote(msg) + ",\"code\":" + std::to_string(code) + "}";
}

}  // namespace

struct MotuEngine {
    std::string assets;
    std::string kind = "map";
    std::string savePath;
    Model m;
    motu::CardCanvas canvas{&m.doc};
    std::vector<Model> undo, redo;
    int rev = 0;
    // 视口：view = content * zoom + pan（逻辑像素）
    float zoom = 1, panX = 0, panY = 0;
    bool viewInit = false;
    float viewW = 0, viewH = 0;
    // 工具
    std::string tool = "pen";
    std::string brush = "pen";
    std::string inkColor = "#2C2F36";
    float inkWidth = 2.2f;
    std::string viewMode = "map";
    std::string paper = "blank";
    bool annotations = true;  // 批注层显示 / 隐藏
    // 指针状态
    enum class Drag { None, Ink, Pan, Erase, EraseLasso, Tap, Canvas, Lasso, MoveSel, Mini } drag = Drag::None;
    Stroke cur;
    std::vector<Pt> lasso;                 // 套索路径（内容坐标）
    std::vector<size_t> selStrokes;        // 套索选中的笔迹下标
    bool lassoRect = false;                // 矩形套索（set_lasso mode:"rect"）：按下点与当前点围成的矩形
    std::vector<float> dotBuf;             // 背景点阵坐标（每帧复用，免得反复申请）
    bool minimap = true;
    float miniInsetR = 0, miniInsetB = 0;  // 缩略图避开外壳的笔栏（右侧 / 底部停靠时）
    std::vector<Pt> predicted;
    float lastX = 0, lastY = 0, downX = 0, downY = 0;
    double downMs = 0;          // 本次按下的时间
    double lastInkEndMs = -1e9; // 上一笔落盘的时间（书写中的点是墨点，不当点选）
    bool erasedThisDrag = false;
    // 橡皮（set_eraser）：point 精准擦（方块擦头，只擦掉擦头下面的那一段，笔迹从断口切开）/
    // lasso 圈擦（画一圈，圈里的部分擦掉）/ stroke 整笔擦（碰到哪笔删哪笔）
    std::string eraseMode = "stroke";  // 没收到 set_eraser 时保持旧行为（整笔擦）；外壳选橡皮时会下发用户选的模式
    float eraseSize = 24;            // 擦头边长（屏幕逻辑像素，与缩放无关）
    bool eraseHlOnly = false;        // 仅擦荧光笔（set_eraser hl_only）：三种擦法都只动荧光笔，压在上面的字不受影响
    bool hlBelow = true;             // 荧光笔置底（set_ink_options hl_below）：先画荧光笔再画其余笔迹，字不被荧光盖灰
    float sens = 50;                 // 压感灵敏度 0–100（set_ink_options sensitivity）：落笔时压力过 motu::pressureCurve 再记
    bool hlStraight = false;         // 荧光笔直线绘制（set_ink_options hl_straight）：一笔只留起点和终点
    bool eraserShown = false;        // 擦头方块显示中（按下到抬起）
    float eraserX = 0, eraserY = 0;  // 擦头中心（内容坐标）
    float pinchLast = 1, pinchDx = 0, pinchDy = 0;
    Theme theme;
    std::string lastError;
    // 拖卡片时的静态层缓存（不动的卡片 / 线 / 笔迹画一次，之后每帧拷过来再叠动的部分）
    struct LayerCache {
        std::vector<uint8_t> buf;
        bool valid = false;
        uint64_t gen = 0;
        uint32_t w = 0, h = 0;
        float scale = 0, zoom = 0, panX = 0, panY = 0;
    } layer;
    MotuEngine() = default;
    MotuEngine(const MotuEngine &) = delete;
    MotuEngine &operator=(const MotuEngine &) = delete;
};

namespace {

bool isMapKind(const MotuEngine *e) { return e->kind == "map" || e->kind == "studyset"; }

void snapshot(MotuEngine *e)
{
    e->canvas.liveId.clear();  // 别的改动之后，手写面板的下一次实时更新要重新打快照
    e->undo.push_back(e->m);
    if (e->undo.size() > 100) {
        e->undo.erase(e->undo.begin());
    }
    e->redo.clear();
}

void saveModel(MotuEngine *e);

void changed(MotuEngine *e)
{
    ++e->rev;
    saveModel(e);
}

motu::CView viewOf(const MotuEngine *e, float scale = 1)
{
    motu::CView v;
    v.zoom = e->zoom;
    v.panX = e->panX;
    v.panY = e->panY;
    v.scale = scale;
    v.viewW = e->viewW;
    v.viewH = e->viewH;
    return v;
}

void bindCanvas(MotuEngine *e)
{
    e->canvas.d = &e->m.doc;
    e->canvas.beforeChange = [e]() { snapshot(e); };
    // 正文富文本：鸿蒙上系统排版（文字样式段 + 公式占位），其他平台返回 false 走近似排版
    e->canvas.richText = [](const std::vector<motu::Run> &runs, float defSize, Rgba defColor, float scale, float maxW,
                            motu::Raster *paint, float x, float y, motu::RichLayout &out) {
        const uint32_t pw = paint != nullptr ? static_cast<uint32_t>(paint->width()) : 0;
        const uint32_t ph = paint != nullptr ? static_cast<uint32_t>(paint->height()) : 0;
        return motu::stubRichText(paint != nullptr ? paint->data() : nullptr, pw, ph, runs, defSize, defColor, scale, maxW,
                                  x, y, out);
    };
}

void resetMap(MotuEngine *e, const std::string &title)
{
    e->m = Model();
    bindCanvas(e);
    e->canvas.selCards.clear();
    e->canvas.selLink.clear();
    e->canvas.selFrame.clear();
    const bool blankTitle = title.empty() || title == "未命名" || title == "未命名导图";
    const std::string rootId = e->canvas.addCard(0, -24, blankTitle ? "" : title, "sky");
    e->canvas.selCards = {rootId};
    e->undo.clear();
    e->redo.clear();
    e->viewInit = false;
}

void toContent(MotuEngine *e, float vx, float vy, float &cx, float &cy)
{
    cx = (vx - e->panX) / e->zoom;
    cy = (vy - e->panY) / e->zoom;
}

void zoomAt(MotuEngine *e, float x, float y, float factor)
{
    const float nz = std::min(4.0f, std::max(0.25f, e->zoom * factor));
    const float f = nz / e->zoom;
    e->panX = x - (x - e->panX) * f;
    e->panY = y - (y - e->panY) * f;
    e->zoom = nz;
}

// ---------------- 持久化（桩专用 JSON） ----------------

void saveModel(MotuEngine *e)
{
    if (e->savePath.empty()) {
        return;
    }
    std::string o = "{\"kind\":" + jsonQuote(e->kind) + ",\"version\":2,\"map\":" + e->canvas.toJson() + ",\"strokes\":[";
    for (size_t i = 0; i < e->m.strokes.size(); ++i) {
        const Stroke &s = e->m.strokes[i];
        o += (i ? "," : "");
        o += "{\"color\":" + jsonQuote(s.color) + ",\"width\":" + std::to_string(s.width) + ",\"brush\":" + jsonQuote(s.brush) +
             ",\"node\":" + jsonQuote(s.node) + ",\"pts\":[";
        for (size_t j = 0; j < s.pts.size(); ++j) {
            char buf[64];
            snprintf(buf, sizeof(buf), "%s%.1f,%.1f,%.2f", j ? "," : "", s.pts[j].x, s.pts[j].y, s.pts[j].p);
            o += buf;
        }
        o += "]}";
    }
    o += "]}";
#ifdef _WIN32
    std::ofstream out(std::filesystem::u8path(e->savePath), std::ios::binary | std::ios::trunc);
#else
    std::ofstream out(e->savePath, std::ios::binary | std::ios::trunc);
#endif
    out << o;
}

/** 旧版“节点树”（nodes[] 带 parent / children）→ 卡片 + 层级线（保留原 id，附着笔迹不丢），再整理一次 */
void convertLegacyTree(MotuEngine *e, const Json &nodes)
{
    motu::CardDoc &d = e->m.doc;
    int maxId = 0;
    for (const auto &nj : nodes.arr) {
        motu::Card c;
        c.id = nj.str("id");
        c.title = nj.str("title");
        c.color = nj.str("color");
        c.collapsed = nj.boolean("collapsed");
        d.cards.push_back(c);
        const std::string digits = c.id.size() > 1 ? c.id.substr(1) : "";
        maxId = std::max(maxId, std::atoi(digits.c_str()));
    }
    d.nextId = maxId + 1;
    int branch = 0;
    for (const auto &nj : nodes.arr) {
        const std::string parent = nj.str("parent");
        if (!parent.empty()) {
            e->canvas.addLink(parent, nj.str("id"), "tree");
        } else if (const Json *ch = nj.get("children")) {
            for (const auto &c : ch->arr) {
                if (motu::Card *k = e->canvas.card(c.s)) {
                    if (k->color.empty()) {
                        static const char *cycle[] = {"rose", "amber", "mint", "violet", "teal", "lemon", "pink", "sky"};
                        k->color = cycle[branch++ % 8];
                    }
                }
            }
        }
    }
    for (auto &c : d.cards) {
        if (c.color.empty()) {
            const std::string p = e->canvas.treeParent(c.id);
            const motu::Card *pc = p.empty() ? nullptr : e->canvas.card(p);
            c.color = pc != nullptr && !pc->color.empty() ? pc->color : "sky";
        }
    }
    std::vector<std::string> all;
    for (const auto &c : d.cards) {
        all.push_back(c.id);
    }
    e->canvas.tidy(all);
}

bool loadModel(MotuEngine *e)
{
    std::string text;
    if (!motu::readTextFile(e->savePath, text)) {
        return false;
    }
    Json j;
    if (!motu::parseJson(text, j) || !j.isObject()) {
        return false;
    }
    e->m = Model();
    bindCanvas(e);
    e->kind = j.str("kind", "map");
    if (const Json *map = j.get("map")) {
        e->canvas.fromJson(*map);
    } else if (const Json *nodes = j.get("nodes")) {
        convertLegacyTree(e, *nodes);
    }
    if (const Json *strokes = j.get("strokes")) {
        for (const auto &sj : strokes->arr) {
            Stroke s;
            s.color = sj.str("color", "#2C2F36");
            s.width = static_cast<float>(sj.num("width", 2.2));
            s.brush = sj.str("brush", "pen");
            s.node = sj.str("node");
            if (const Json *pts = sj.get("pts")) {
                for (size_t i = 0; i + 2 < pts->arr.size(); i += 3) {
                    Pt p;
                    p.x = static_cast<float>(pts->arr[i].n);
                    p.y = static_cast<float>(pts->arr[i + 1].n);
                    p.p = static_cast<float>(pts->arr[i + 2].n);
                    s.pts.push_back(p);
                }
            }
            e->m.strokes.push_back(s);
        }
    }
    if (e->m.doc.cards.empty() && isMapKind(e)) {
        return false;
    }
    e->canvas.relayout();
    return true;
}

// ---------------- 素材：模板 / 主题 ----------------

bool loadTheme(MotuEngine *e, const std::string &id, bool dark)
{
    std::string text;
    if (e->assets.empty() || !motu::readTextFile(e->assets + "/导图主题/" + id + ".json", text)) {
        return false;
    }
    Json j;
    if (!motu::parseJson(text, j)) {
        return false;
    }
    const Json *variants = j.get("variants");
    const Json *v = variants != nullptr ? variants->get(dark ? "dark" : "light") : nullptr;
    if (v == nullptr) {
        return false;
    }
    Theme t;
    t.id = id;
    t.dark = dark;
    auto col = [](const Json *o, const char *k, Rgba def) -> Rgba {
        if (o == nullptr) {
            return def;
        }
        const Json *x = o->get(k);
        return (x != nullptr && x->isString()) ? motu::rgbaFromHex(x->s.c_str(), def) : def;
    };
    const Json *canvas = v->get("canvas");
    t.canvas = col(canvas, "background", t.canvas);
    t.dot = col(canvas, "patternColor", t.dot);
    if (canvas != nullptr) {
        t.dotGap = static_cast<float>(canvas->num("patternGap", 24));
        if (canvas->str("pattern", "dot") == "none") {
            t.dot.a = 0;
        }
    }
    const Json *root = v->get("root");
    t.rootFill = col(root, "fill", t.rootFill);
    t.rootText = col(root, "text", t.rootText);
    if (root != nullptr) {
        t.rootFont = static_cast<float>(root->num("fontSize", 20));
    }
    const Json *l1 = v->get("level1");
    t.nodeFill = col(l1, "fill", t.nodeFill);
    t.nodeText = col(l1, "text", t.nodeText);
    if (l1 != nullptr) {
        t.level1Font = static_cast<float>(l1->num("fontSize", 16));
    }
    if (const Json *l2 = v->get("level2")) {
        t.levelNFont = static_cast<float>(l2->num("fontSize", 14));
    }
    t.selection = col(v->get("selection"), "stroke", t.selection);
    if (const Json *bc = v->get("branchColors")) {
        t.branch.clear();
        for (const auto &kv : bc->obj) {
            if (kv.second.isString()) {
                t.branch.emplace_back(kv.first, motu::rgbaFromHex(kv.second.s.c_str(), t.selection));
            }
        }
    }
    e->theme = t;
    return true;
}

std::string listJsonDir(MotuEngine *e, const std::string &sub, bool templates)
{
    std::string o = "[";
    bool first = true;
    if (!e->assets.empty()) {
        for (const auto &name : motu::listFiles(e->assets + "/" + sub, ".json")) {
            std::string text;
            Json j;
            if (!motu::readTextFile(e->assets + "/" + sub + "/" + name, text) || !motu::parseJson(text, j)) {
                continue;
            }
            const std::string id = name.substr(0, name.size() - 5);
            o += first ? "" : ",";
            first = false;
            o += "{\"id\":" + jsonQuote(id) + ",\"name\":" + jsonQuote(j.str("name", id)) +
                 ",\"description\":" + jsonQuote(j.str("description"));
            if (templates) {
                o += ",\"category\":" + jsonQuote(j.str("category", "通用")) + ",\"layout\":" +
                     jsonQuote(j.str("layout", "logic-right"));
            }
            o += "}";
        }
    }
    return o + "]";
}

// ---------------- 输入 ----------------

/** 附着笔迹的偏移（节点框左上角，内容坐标）；未附着为 0 */
bool strokeOrigin(MotuEngine *e, const Stroke &st, float &ox, float &oy)
{
    ox = oy = 0;
    if (st.node.empty()) {
        return true;
    }
    auto it = e->canvas.rects.find(st.node);
    if (it == e->canvas.rects.end()) {
        return false;  // 附着的节点被折叠隐藏
    }
    ox = it->second.x;
    oy = it->second.y;
    return true;
}

void eraseAt(MotuEngine *e, float cx, float cy, float radius)
{
    e->canvas.relayout();
    std::vector<Stroke> keep;
    bool any = false;
    for (const auto &st : e->m.strokes) {
        float ox = 0, oy = 0;
        bool hit = false;
        if (!strokeOrigin(e, st, ox, oy) || (e->eraseHlOnly && st.brush != "highlighter")) {
            keep.push_back(st);
            continue;
        }
        for (const auto &p : st.pts) {
            if (std::hypot(p.x + ox - cx, p.y + oy - cy) <= radius + st.width) {
                hit = true;
                break;
            }
        }
        if (hit) {
            any = true;
        } else {
            keep.push_back(st);
        }
    }
    if (any) {
        if (!e->erasedThisDrag) {
            snapshot(e);
            e->erasedThisDrag = true;
        }
        e->m.strokes = keep;
        e->selStrokes.clear();
    }
}

/** 把笔迹加密到相邻点间距不超过 step（只用于被擦到的笔迹，切口才准）；压力线性插值 */
std::vector<Pt> densify(const std::vector<Pt> &pts, float step)
{
    std::vector<Pt> out;
    if (pts.empty()) {
        return out;
    }
    out.reserve(pts.size() * 2);
    out.push_back(pts[0]);
    for (size_t i = 1; i < pts.size(); ++i) {
        const Pt &a = pts[i - 1];
        const Pt &b = pts[i];
        const float d = std::hypot(b.x - a.x, b.y - a.y);
        const int n = std::max(1, static_cast<int>(std::ceil(d / step)));
        for (int k = 1; k <= n; ++k) {
            const float t = static_cast<float>(k) / static_cast<float>(n);
            Pt q;
            q.x = a.x + (b.x - a.x) * t;
            q.y = a.y + (b.y - a.y) * t;
            q.p = a.p + (b.p - a.p) * t;
            out.push_back(q);
        }
    }
    return out;
}

/**
 * 按“哪些点要擦掉”切开笔迹：区域外框（内容坐标）碰不到的笔迹原样保留；碰到的先加密，再把要擦的点去掉，
 * 留下的每一段连续点各成一笔（同色、同宽、同笔型、同附着卡片）。返回有没有擦到东西。
 * inside(x, y, halfWidth)：内容坐标下这个点（算上笔迹半宽）是否在擦除区域里。
 */
template <typename F>
bool cutStrokes(MotuEngine *e, float rx0, float ry0, float rx1, float ry1, float step, F inside)
{
    e->canvas.relayout();
    std::vector<Stroke> out;
    out.reserve(e->m.strokes.size() + 4);
    bool any = false;
    for (const auto &st : e->m.strokes) {
        float ox = 0, oy = 0;
        if (!strokeOrigin(e, st, ox, oy) || st.pts.empty() || (e->eraseHlOnly && st.brush != "highlighter")) {
            out.push_back(st);
            continue;
        }
        const float hw = st.width * 0.5f;
        float bx0 = st.pts[0].x, by0 = st.pts[0].y, bx1 = bx0, by1 = by0;
        for (const auto &q : st.pts) {
            bx0 = std::min(bx0, q.x);
            by0 = std::min(by0, q.y);
            bx1 = std::max(bx1, q.x);
            by1 = std::max(by1, q.y);
        }
        if (bx1 + ox + hw < rx0 || bx0 + ox - hw > rx1 || by1 + oy + hw < ry0 || by0 + oy - hw > ry1) {
            out.push_back(st);
            continue;
        }
        const std::vector<Pt> dense = densify(st.pts, step);
        std::vector<bool> gone(dense.size(), false);
        bool hit = false;
        for (size_t i = 0; i < dense.size(); ++i) {
            if (inside(dense[i].x + ox, dense[i].y + oy, hw)) {
                gone[i] = true;
                hit = true;
            }
        }
        if (!hit) {
            out.push_back(st);
            continue;
        }
        any = true;
        Stroke piece = st;
        piece.pts.clear();
        for (size_t i = 0; i <= dense.size(); ++i) {
            if (i == dense.size() || gone[i]) {
                // 切剩的单个点（断口边上的残点）不留
                if (piece.pts.size() >= 2) {
                    out.push_back(piece);
                }
                piece.pts.clear();
            } else {
                piece.pts.push_back(dense[i]);
            }
        }
    }
    if (any) {
        if (!e->erasedThisDrag) {
            snapshot(e);
            e->erasedThisDrag = true;
        }
        e->m.strokes.swap(out);
        e->selStrokes.clear();
    }
    return any;
}

/** 精准擦：方块擦头（边长 eraseSize 屏幕像素）盖住的墨迹擦掉 */
bool erasePoint(MotuEngine *e, float cx, float cy)
{
    const float half = e->eraseSize * 0.5f / e->zoom;
    return cutStrokes(e, cx - half, cy - half, cx + half, cy + half, 1.5f / e->zoom,
                      [&](float x, float y, float hw) {
                          return std::fabs(x - cx) <= half + hw && std::fabs(y - cy) <= half + hw;
                      });
}

/** 擦头落在一点：按模式精准擦或整笔擦 */
void eraseHere(MotuEngine *e, float cx, float cy)
{
    if (e->eraseMode == "stroke") {
        eraseAt(e, cx, cy, e->eraseSize * 0.5f / e->zoom);
    } else {
        erasePoint(e, cx, cy);
    }
}

/** 擦头从上一位置扫到 (cx, cy)：按半个擦头的间距补点，快速划过也不漏 */
void eraseSweep(MotuEngine *e, float cx, float cy)
{
    const float half = std::max(0.5f, e->eraseSize * 0.5f / e->zoom);
    const float d = std::hypot(cx - e->eraserX, cy - e->eraserY);
    const int n = std::max(1, static_cast<int>(std::ceil(d / half)));
    const float x0 = e->eraserX, y0 = e->eraserY;
    for (int k = 1; k <= n; ++k) {
        const float t = static_cast<float>(k) / static_cast<float>(n);
        eraseHere(e, x0 + (cx - x0) * t, y0 + (cy - y0) * t);
    }
    e->eraserX = cx;
    e->eraserY = cy;
}

bool pointInPolygon(const std::vector<Pt> &poly, float x, float y);

/** 圈擦：圈里的墨迹擦掉（跨在圈上的笔迹从圈边切开，圈外的部分留着） */
bool eraseInLasso(MotuEngine *e)
{
    if (e->lasso.size() < 3) {
        return false;
    }
    float x0 = e->lasso[0].x, y0 = e->lasso[0].y, x1 = x0, y1 = y0;
    for (const auto &q : e->lasso) {
        x0 = std::min(x0, q.x);
        y0 = std::min(y0, q.y);
        x1 = std::max(x1, q.x);
        y1 = std::max(y1, q.y);
    }
    const std::vector<Pt> &poly = e->lasso;
    return cutStrokes(e, x0, y0, x1, y1, 1.5f / e->zoom,
                      [&](float x, float y, float) { return pointInPolygon(poly, x, y); });
}

void inkAdd(MotuEngine *e, float vx, float vy, float pressure)
{
    Pt p;
    toContent(e, vx, vy, p.x, p.y);
    // 记下的是过了灵敏度曲线的压力（原生层书写中按同一 sensitivity 算），之后改灵敏度不影响旧笔迹
    p.p = motu::pressureCurve(pressure, e->sens);
    if (e->hlStraight && e->cur.brush == "highlighter" && e->cur.pts.size() >= 2) {
        e->cur.pts.back() = p;  // 荧光笔直线：起点 + 当前点
        return;
    }
    e->cur.pts.push_back(p);
}

void inkBegin(MotuEngine *e)
{
    e->cur = Stroke();
    e->cur.color = e->inkColor;
    e->cur.width = e->inkWidth;
    e->cur.brush = e->brush;
    e->predicted.clear();
    e->drag = MotuEngine::Drag::Ink;
}

/** 笔落在卡片内容区：笔迹附着到该卡片（随卡片移动、折叠时隐藏）；落在空白处是批注层（05 文档第 6 节） */
void attachToNode(MotuEngine *e, Stroke &st)
{
    if ((e->kind != "map" && e->kind != "studyset") || st.pts.empty()) {
        return;
    }
    e->canvas.relayout();
    float x0 = st.pts[0].x, y0 = st.pts[0].y, x1 = x0, y1 = y0;
    for (const auto &p : st.pts) {
        x0 = std::min(x0, p.x);
        y0 = std::min(y0, p.y);
        x1 = std::max(x1, p.x);
        y1 = std::max(y1, p.y);
    }
    const float cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    std::string best;
    float bestD = 1e9f;
    for (const auto &kv : e->canvas.rects) {
        const motu::CRect &b = kv.second;
        const float m = 16;
        if (cx >= b.x - m && cx <= b.x + b.w + m && cy >= b.y - m && cy <= b.y + b.h + m) {
            const float d = std::hypot(cx - (b.x + b.w / 2), cy - (b.y + b.h / 2));
            if (d < bestD) {
                bestD = d;
                best = kv.first;
            }
        }
    }
    if (best.empty()) {
        return;
    }
    const motu::CRect &b = e->canvas.rects[best];
    for (auto &p : st.pts) {
        p.x -= b.x;
        p.y -= b.y;
    }
    st.node = best;
}

void inkEnd(MotuEngine *e, bool commit)
{
    if (commit && !e->cur.pts.empty()) {
        snapshot(e);
        Stroke st = e->cur;
        attachToNode(e, st);
        e->m.strokes.push_back(st);
        changed(e);
    }
    e->cur = Stroke();
    e->predicted.clear();
    e->drag = MotuEngine::Drag::None;
}

bool pointInPolygon(const std::vector<Pt> &poly, float x, float y)
{
    bool in = false;
    for (size_t i = 0, j = poly.size() - 1; i < poly.size(); j = i++) {
        if (((poly[i].y > y) != (poly[j].y > y)) &&
            (x < (poly[j].x - poly[i].x) * (y - poly[i].y) / (poly[j].y - poly[i].y + 1e-6f) + poly[i].x)) {
            in = !in;
        }
    }
    return in;
}

/** 套索选中：笔迹 60% 以上的点落在套索多边形内 */
void lassoSelect(MotuEngine *e)
{
    e->selStrokes.clear();
    if (e->lasso.size() < 3) {
        return;
    }
    e->canvas.relayout();
    for (size_t i = 0; i < e->m.strokes.size(); ++i) {
        const Stroke &st = e->m.strokes[i];
        float ox = 0, oy = 0;
        if (!strokeOrigin(e, st, ox, oy)) {
            continue;
        }
        size_t inside = 0;
        for (const auto &p : st.pts) {
            if (pointInPolygon(e->lasso, p.x + ox, p.y + oy)) {
                ++inside;
            }
        }
        if (!st.pts.empty() && inside * 10 >= st.pts.size() * 6) {
            e->selStrokes.push_back(i);
        }
    }
}

bool selectionBounds(MotuEngine *e, float &x0, float &y0, float &x1, float &y1);
std::string onKey(MotuEngine *e, const Json &j);

/** 状态片段：套索选中笔迹的包围盒（视图逻辑坐标 [x0,y0,x1,y1]，外壳据此把套索菜单放在选区旁边）；没选中时为空串 */
std::string selBoundsJson(MotuEngine *e)
{
    float x0 = 0, y0 = 0, x1 = 0, y1 = 0;
    if (e->selStrokes.empty() || !selectionBounds(e, x0, y0, x1, y1)) {
        return "";
    }
    char buf[120];
    std::snprintf(buf, sizeof(buf), ",\"sel_bounds\":[%.1f,%.1f,%.1f,%.1f]", x0 * e->zoom + e->panX,
                  y0 * e->zoom + e->panY, x1 * e->zoom + e->panX, y1 * e->zoom + e->panY);
    return buf;
}

/**
 * 套索选中后的操作（第二轮 A5，照华为笔记套索菜单）：每次一步撤销。
 *   copy 复制一份（视图上错开 16，选中复制出来的）/ color 改色（color）/ width 粗细 × factor /
 *   scale 以选区中心缩放 factor（点和笔宽一起）/ attach 收进离选区中心最近的卡片（之后跟着卡片移动、折叠）/ delete 删除
 */
std::string lassoOp(MotuEngine *e, const Json &j)
{
    if (e->selStrokes.empty()) {
        return fail("没有选中的笔迹", -4);
    }
    const std::string op = j.str("op");
    e->canvas.relayout();
    float x0 = 0, y0 = 0, x1 = 0, y1 = 0;
    if (!selectionBounds(e, x0, y0, x1, y1)) {
        return fail("选中的笔迹不可见", -4);
    }
    const float cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    std::vector<Stroke> &ss = e->m.strokes;
    if (op == "delete") {
        Json k;
        motu::parseJson(R"({"phase":"down","key":"Delete"})", k);
        return onKey(e, k);
    }
    if (op == "copy") {
        snapshot(e);
        const float d = 16 / std::max(e->zoom, 0.01f);
        std::vector<size_t> fresh;
        for (size_t idx : e->selStrokes) {
            if (idx >= ss.size()) {
                continue;
            }
            Stroke c = ss[idx];
            for (auto &q : c.pts) {
                q.x += d;
                q.y += d;
            }
            ss.push_back(c);
            fresh.push_back(ss.size() - 1);
        }
        e->selStrokes = fresh;
    } else if (op == "color") {
        const std::string c = j.str("color");
        if (c.empty()) {
            return fail("缺少 color", -1);
        }
        snapshot(e);
        for (size_t idx : e->selStrokes) {
            if (idx < ss.size()) {
                ss[idx].color = c;
            }
        }
    } else if (op == "width") {
        const float k = std::max(0.2f, std::min(5.0f, static_cast<float>(j.num("factor", 1))));
        snapshot(e);
        for (size_t idx : e->selStrokes) {
            if (idx < ss.size()) {
                ss[idx].width = std::max(0.3f, std::min(120.0f, ss[idx].width * k));
            }
        }
    } else if (op == "scale") {
        const float k = std::max(0.1f, std::min(10.0f, static_cast<float>(j.num("factor", 1))));
        snapshot(e);
        for (size_t idx : e->selStrokes) {
            if (idx >= ss.size()) {
                continue;
            }
            Stroke &st = ss[idx];
            float ox = 0, oy = 0;
            strokeOrigin(e, st, ox, oy);
            for (auto &q : st.pts) {
                q.x = cx + (q.x + ox - cx) * k - ox;
                q.y = cy + (q.y + oy - cy) * k - oy;
            }
            st.width = std::max(0.3f, std::min(120.0f, st.width * k));
        }
    } else if (op == "attach") {
        // 离选区中心最近的卡片（到卡片矩形的距离，中心落在卡片里为 0）
        std::string best;
        float bestD = 1e30f;
        for (const auto &kv : e->canvas.rects) {
            const auto &r = kv.second;
            const float dx = std::max(0.0f, std::max(r.x - cx, cx - r.r()));
            const float dy = std::max(0.0f, std::max(r.y - cy, cy - r.b()));
            const float dd = dx * dx + dy * dy;
            if (dd < bestD) {
                bestD = dd;
                best = kv.first;
            }
        }
        if (best.empty()) {
            return fail("附近没有卡片", -4);
        }
        const auto &r = e->canvas.rects[best];
        snapshot(e);
        for (size_t idx : e->selStrokes) {
            if (idx >= ss.size()) {
                continue;
            }
            Stroke &st = ss[idx];
            float ox = 0, oy = 0;
            strokeOrigin(e, st, ox, oy);
            for (auto &q : st.pts) {
                q.x += ox - r.x;
                q.y += oy - r.y;
            }
            st.node = best;
        }
        changed(e);
        return "{\"ok\":true,\"node\":" + jsonQuote(best) + "}";
    } else {
        return fail("unknown lasso op: " + op, -2);
    }
    changed(e);
    return ok();
}

/** 选中笔迹的包围盒（内容坐标） */
bool selectionBounds(MotuEngine *e, float &x0, float &y0, float &x1, float &y1)
{
    bool any = false;
    for (size_t idx : e->selStrokes) {
        if (idx >= e->m.strokes.size()) {
            continue;
        }
        const Stroke &st = e->m.strokes[idx];
        float ox = 0, oy = 0;
        if (!strokeOrigin(e, st, ox, oy)) {
            continue;
        }
        for (const auto &p : st.pts) {
            if (!any) {
                x0 = x1 = p.x + ox;
                y0 = y1 = p.y + oy;
                any = true;
            }
            x0 = std::min(x0, p.x + ox);
            y0 = std::min(y0, p.y + oy);
            x1 = std::max(x1, p.x + ox);
            y1 = std::max(y1, p.y + oy);
        }
    }
    return any;
}

/** 折叠按钮（节点右侧小圆点）命中 */
/** 缩略图在视图里的位置（逻辑坐标，右下角 160×110） */
bool minimapRect(MotuEngine *e, float &x, float &y, float &w, float &h)
{
    if (!e->minimap || (e->kind != "map" && e->kind != "studyset") || e->viewW < 360 || e->viewH < 300) {
        return false;
    }
    w = 160;
    h = 110;
    x = e->viewW - w - 16 - e->miniInsetR;
    y = e->viewH - h - 16 - e->miniInsetB;
    return true;
}

/** 导图内容的包围盒（内容坐标） */
bool contentBounds(MotuEngine *e, float &x0, float &y0, float &x1, float &y1)
{
    e->canvas.relayout();
    return e->canvas.bounds(x0, y0, x1, y1);
}

/** 缩略图的映射：内容坐标 → 视图逻辑坐标 */
struct MiniMap {
    float x = 0, y = 0, w = 0, h = 0;  // 面板
    float s = 1, ox = 0, oy = 0;       // view = content * s + o
};

bool miniMap(MotuEngine *e, MiniMap &m)
{
    float x0 = 0, y0 = 0, x1 = 0, y1 = 0;
    if (!minimapRect(e, m.x, m.y, m.w, m.h) || !contentBounds(e, x0, y0, x1, y1)) {
        return false;
    }
    const float pad = 10;
    const float bw = std::max(1.0f, x1 - x0), bh = std::max(1.0f, y1 - y0);
    m.s = std::min((m.w - pad * 2) / bw, (m.h - pad * 2) / bh);
    m.ox = m.x + (m.w - bw * m.s) / 2 - x0 * m.s;
    m.oy = m.y + (m.h - bh * m.s) / 2 - y0 * m.s;
    return true;
}

/** 点在缩略图上：把该处居中（返回 true 表示命中缩略图） */
bool miniNavigate(MotuEngine *e, float vx, float vy)
{
    MiniMap m;
    if (!miniMap(e, m) || vx < m.x || vy < m.y || vx > m.x + m.w || vy > m.y + m.h) {
        return false;
    }
    const float cx = (vx - m.ox) / m.s, cy = (vy - m.oy) / m.s;
    e->panX = e->viewW / 2 - cx * e->zoom;
    e->panY = e->viewH / 2 - cy * e->zoom;
    e->viewInit = true;
    ++e->rev;
    return true;
}


std::string onPointer(MotuEngine *e, const Json &j)
{
    const std::string phase = j.str("phase");
    const std::string device = j.str("tool", "unknown");
    const float x = static_cast<float>(j.num("x"));
    const float y = static_cast<float>(j.num("y"));
    const float pressure = static_cast<float>(j.num("pressure", 0.5));
    const int buttons = static_cast<int>(j.num("buttons", 1));
    const double tMs = j.num("t_ms");
    const bool isMap = isMapKind(e);
    float cx = 0, cy = 0;
    toContent(e, x, y, cx, cy);
    if (phase == "down") {
        e->downX = e->lastX = x;
        e->downY = e->lastY = y;
        e->downMs = tMs;
        e->erasedThisDrag = false;
        const bool penLike = device == "pen" || device == "mouse";
        MiniMap mm;
        if (isMap && miniMap(e, mm) && x >= mm.x && y >= mm.y && x <= mm.x + mm.w && y <= mm.y + mm.h) {
            e->drag = MotuEngine::Drag::Mini;  // 缩略图：点按 / 拖动定位
            miniNavigate(e, x, y);
        } else if (device == "eraser" || (penLike && e->tool == "eraser")) {
            if (e->eraseMode == "lasso") {
                e->drag = MotuEngine::Drag::EraseLasso;  // 圈擦：先画圈，抬笔时擦掉圈里的
                e->selStrokes.clear();
                e->lasso.clear();
                Pt q;
                q.x = cx;
                q.y = cy;
                e->lasso.push_back(q);
            } else {
                e->drag = MotuEngine::Drag::Erase;
                e->eraserShown = true;
                e->eraserX = cx;
                e->eraserY = cy;
                eraseHere(e, cx, cy);
            }
        } else if (penLike && e->tool == "lasso") {
            float x0 = 0, y0 = 0, x1 = 0, y1 = 0;
            if (!e->selStrokes.empty() && selectionBounds(e, x0, y0, x1, y1) && cx >= x0 - 10 && cx <= x1 + 10 &&
                cy >= y0 - 10 && cy <= y1 + 10) {
                snapshot(e);
                e->drag = MotuEngine::Drag::MoveSel;  // 按在选区里：拖动选中的笔迹
            } else {
                e->selStrokes.clear();
                e->lasso.clear();
                Pt p;
                p.x = cx;
                p.y = cy;
                e->lasso.push_back(p);
                e->drag = MotuEngine::Drag::Lasso;
            }
        } else if (isMap && penLike && e->tool == "pen" &&
                   (e->canvas.hitAddChild(cx, cy, e->zoom) || !e->canvas.hitCollapse(cx, cy, e->zoom).empty() ||
                    e->canvas.hitMoveHandle(cx, cy, e->zoom) || e->canvas.hitResize(cx, cy, e->zoom)) &&
                   e->canvas.down(cx, cy, device, e->tool, tMs, e->zoom)) {
            // 笔落在“＋”上加下一级、⊖ 上折叠 / 展开、移动把手上移动卡片、四角把手上改大小，不写字（连接点已不能拖）
            e->drag = MotuEngine::Drag::Canvas;
        } else if (penLike && e->tool == "pen") {
            inkBegin(e);
            inkAdd(e, x, y, pressure);
        } else if (isMap && e->canvas.down(cx, cy, device, e->tool, tMs, e->zoom)) {
            e->drag = MotuEngine::Drag::Canvas;
        } else {
            (void)buttons;
            e->drag = MotuEngine::Drag::Tap;  // 移动超过阈值后变成平移
        }
        return ok();
    }
    if (phase == "move") {
        const float d = std::hypot(x - e->downX, y - e->downY);
        if (e->drag == MotuEngine::Drag::Tap && d > 6) {
            e->drag = MotuEngine::Drag::Pan;
        }
        if (e->drag == MotuEngine::Drag::Pan) {
            e->panX += x - e->lastX;
            e->panY += y - e->lastY;
        } else if (e->drag == MotuEngine::Drag::Canvas) {
            if (e->canvas.move(cx, cy)) {
                ++e->rev;
            }
        } else if (e->drag == MotuEngine::Drag::Ink) {
            if (const Json *co = j.get("coalesced")) {
                for (const auto &c : co->arr) {
                    inkAdd(e, static_cast<float>(c.num("x")), static_cast<float>(c.num("y")),
                           static_cast<float>(c.num("pressure", pressure)));
                }
            }
            inkAdd(e, x, y, pressure);
            e->predicted.clear();
            if (const Json *pr = j.get("predicted")) {
                for (const auto &c : pr->arr) {
                    Pt p;
                    toContent(e, static_cast<float>(c.num("x")), static_cast<float>(c.num("y")), p.x, p.y);
                    p.p = pressure;
                    e->predicted.push_back(p);
                }
            }
        } else if (e->drag == MotuEngine::Drag::Erase) {
            eraseSweep(e, cx, cy);
        } else if (e->drag == MotuEngine::Drag::EraseLasso) {
            Pt q;
            q.x = cx;
            q.y = cy;
            e->lasso.push_back(q);
        } else if (e->drag == MotuEngine::Drag::Mini) {
            miniNavigate(e, x, y);
        } else if (e->drag == MotuEngine::Drag::Lasso) {
            Pt p;
            p.x = cx;
            p.y = cy;
            if (e->lassoRect && !e->lasso.empty()) {
                // 矩形套索：起点与当前点围成的矩形（四个角，顺时针）
                const Pt a = e->lasso[0];
                Pt b = a, d = a;
                b.x = cx;
                d.y = cy;
                e->lasso = {a, b, p, d};
            } else {
                e->lasso.push_back(p);
            }
        } else if (e->drag == MotuEngine::Drag::MoveSel) {
            const float dx = (x - e->lastX) / e->zoom, dy = (y - e->lastY) / e->zoom;
            for (size_t idx : e->selStrokes) {
                if (idx < e->m.strokes.size()) {
                    for (auto &p : e->m.strokes[idx].pts) {
                        p.x += dx;
                        p.y += dy;
                    }
                }
            }
        }
        e->lastX = x;
        e->lastY = y;
        return ok();
    }
    if (phase == "up" || phase == "cancel") {
        const bool up = phase == "up";
        const MotuEngine::Drag drag = e->drag;
        e->drag = MotuEngine::Drag::None;
        if (drag == MotuEngine::Drag::Ink) {
            e->drag = MotuEngine::Drag::Ink;
            // 笔轻点卡片内容区（标题 / 正文 / 公式）或容器标题栏：不留墨点，当作点选 / 编辑。
            // 空白处、卡片拉高后的手写区一律留墨（停顿后写的点、“主”字上那一点不会被吞；取消选中用手指点空白）。
            // 外壳 C 层抬笔时已按同一规则判定并据此决定画不画这一笔（"tap" 字段），这里照用，两边一致才不闪
            bool tap = false;
            if (const Json *tj = j.get("tap")) {
                tap = tj->b;
            } else {
                float spread = 0;  // 各点离第一点的最远距离（视图 vp）；真笔点一下有十几个报点，按“没挪动 + 短”判断
                for (const auto &p : e->cur.pts) {
                    spread = std::max(spread, std::hypot(p.x - e->cur.pts[0].x, p.y - e->cur.pts[0].y) * e->zoom);
                }
                float dcx = 0, dcy = 0;
                toContent(e, e->downX, e->downY, dcx, dcy);
                const bool still = std::hypot(x - e->downX, y - e->downY) < 3 && spread < 3;
                const bool quick = e->cur.pts.size() <= 3 || (tMs - e->downMs < 250 && tMs - e->lastInkEndMs > 700);
                const bool target = !e->canvas.hitCardContent(dcx, dcy).empty() || !e->canvas.hitFrameBar(dcx, dcy).empty();
                tap = still && quick && target;
            }
            if (tap && isMap) {
                inkEnd(e, false);
                float dcx = 0, dcy = 0;
                toContent(e, e->downX, e->downY, dcx, dcy);
                bool ch = false;
                if (e->canvas.down(dcx, dcy, "mouse", "select", tMs, e->zoom)) {
                    ch = e->canvas.up(dcx, dcy, false, tMs);
                } else {
                    e->canvas.up(dcx, dcy, true, tMs);
                    ch = e->canvas.tapEmpty(dcx, dcy, tMs);
                }
                if (ch) {
                    changed(e);
                } else {
                    ++e->rev;
                }
            } else {
                inkEnd(e, up);
                e->lastInkEndMs = tMs;
            }
        } else if (drag == MotuEngine::Drag::Canvas) {
            if (e->canvas.up(cx, cy, !up, tMs)) {
                changed(e);
            } else {
                ++e->rev;
            }
        } else if (drag == MotuEngine::Drag::Tap && up) {
            if (isMap && e->canvas.tapEmpty(cx, cy, tMs)) {
                changed(e);
            } else {
                e->selStrokes.clear();
                ++e->rev;
            }
        } else if (drag == MotuEngine::Drag::Erase) {
            e->eraserShown = false;
            if (e->erasedThisDrag) {
                changed(e);
            } else {
                ++e->rev;
            }
        } else if (drag == MotuEngine::Drag::EraseLasso) {
            const bool cut = up && eraseInLasso(e);
            e->lasso.clear();
            if (cut) {
                changed(e);
            } else {
                ++e->rev;
            }
        } else if (drag == MotuEngine::Drag::Lasso) {
            lassoSelect(e);
            e->lasso.clear();
            ++e->rev;
        } else if (drag == MotuEngine::Drag::MoveSel) {
            changed(e);
        }
        return ok();
    }
    return ok();  // hover
}

std::string onKey(MotuEngine *e, const Json &j)
{
    if (j.str("phase") != "down") {
        return ok();
    }
    const std::string key = j.str("key");
    if ((key == "Delete" || key == "Backspace") && !e->selStrokes.empty()) {
        snapshot(e);
        std::vector<Stroke> keep;
        for (size_t i = 0; i < e->m.strokes.size(); ++i) {
            if (std::find(e->selStrokes.begin(), e->selStrokes.end(), i) == e->selStrokes.end()) {
                keep.push_back(e->m.strokes[i]);
            }
        }
        e->m.strokes = keep;
        e->selStrokes.clear();
        changed(e);
        return ok();
    }
    if (!isMapKind(e)) {
        return ok();
    }
    std::string result;
    if (e->canvas.key(key, result)) {
        changed(e);
    } else {
        ++e->rev;
    }
    return result.empty() ? ok() : result;
}

/** 适应全图：卡片、容器和批注墨迹都放进视口（最大 1.5 倍） */
void fitRect(MotuEngine *e, float x0, float y0, float x1, float y1, float left = 0);

/** 全部内容（卡片 / 容器 + 笔迹）的范围，内容坐标；空导图返回 false */
bool sceneBounds(MotuEngine *e, float &x0, float &y0, float &x1, float &y1)
{
    e->canvas.relayout();
    bool any = e->canvas.bounds(x0, y0, x1, y1);
    for (const auto &s : e->m.strokes) {
        float ox = 0, oy = 0;
        if (!strokeOrigin(e, s, ox, oy)) {
            continue;
        }
        for (const auto &p : s.pts) {
            if (!any) {
                x0 = x1 = p.x + ox;
                y0 = y1 = p.y + oy;
                any = true;
            }
            x0 = std::min(x0, p.x + ox);
            y0 = std::min(y0, p.y + oy);
            x1 = std::max(x1, p.x + ox);
            y1 = std::max(y1, p.y + oy);
        }
    }
    return any;
}

void fitAll(MotuEngine *e)
{
    float x0 = 0, y0 = 0, x1 = 0, y1 = 0;
    if (!sceneBounds(e, x0, y0, x1, y1) || e->viewW <= 0) {
        e->viewInit = false;
        return;
    }
    fitRect(e, x0, y0, x1, y1);
}

/** 把内容范围 [x0,x1]×[y0,y1] 放进视图（四周留 64，底部再让出工具条，最大 150%） */
void fitRect(MotuEngine *e, float x0, float y0, float x1, float y1, float left)
{
    // left：视图左侧被外壳面板（大纲栏）盖住的宽度，内容放在剩下的区域里
    const float m = 64;
    const float vw = std::max(120.0f, e->viewW - left);
    const float z = std::min(1.5f, std::min((vw - m * 2) / std::max(1.0f, x1 - x0), (e->viewH - m * 2 - 120) / std::max(1.0f, y1 - y0)));
    e->zoom = std::max(0.25f, z);
    e->panX = left + vw / 2 - (x0 + x1) / 2 * e->zoom;
    e->panY = (e->viewH - 120) / 2 - (y0 + y1) / 2 * e->zoom;
    e->viewInit = true;
}

/** 聚焦分支（文档/06 D3）：视图放下这张卡片和它看得见的全部下游 */
bool fitBranch(MotuEngine *e, const std::string &rootId, float left)
{
    e->canvas.relayout();
    std::vector<std::string> stack{rootId};
    std::set<std::string> seen;
    bool any = false;
    float x0 = 0, y0 = 0, x1 = 0, y1 = 0;
    while (!stack.empty()) {
        const std::string id = stack.back();
        stack.pop_back();
        if (!seen.insert(id).second) {
            continue;
        }
        auto it = e->canvas.rects.find(id);
        if (it == e->canvas.rects.end()) {
            continue;  // 折叠后看不见的下游没有矩形，不算
        }
        const auto &r = it->second;
        if (!any) {
            x0 = r.x;
            y0 = r.y;
            x1 = r.x + r.w;
            y1 = r.y + r.h;
            any = true;
        }
        x0 = std::min(x0, r.x);
        y0 = std::min(y0, r.y);
        x1 = std::max(x1, r.x + r.w);
        y1 = std::max(y1, r.y + r.h);
        for (const auto &c : e->canvas.treeChildren(id)) {
            stack.push_back(c);
        }
    }
    if (!any || e->viewW <= 0) {
        return false;
    }
    fitRect(e, x0, y0, x1, y1, left);
    return true;
}

std::string applyOne(MotuEngine *e, const Json &j)
{
    const std::string cmd = j.str("cmd");
    if (cmd == "pointer") {
        return onPointer(e, j);
    }
    if (cmd == "key") {
        return onKey(e, j);
    }
    if (cmd == "wheel") {
        const int mods = static_cast<int>(j.num("mods"));
        if ((mods & 2) != 0) {
            zoomAt(e, static_cast<float>(j.num("x")), static_cast<float>(j.num("y")),
                   static_cast<float>(std::pow(1.0015, -j.num("dy"))));
        } else {
            e->panX -= static_cast<float>(j.num("dx"));
            e->panY -= static_cast<float>(j.num("dy"));
        }
        return ok();
    }
    if (cmd == "gesture") {
        const std::string kind = j.str("kind");
        const std::string phase = j.str("phase");
        if (kind == "undo3") {
            Json u;
            motu::parseJson("{\"cmd\":\"undo\"}", u);
            return applyOne(e, u);
        }
        if (phase == "begin") {
            e->pinchLast = 1;
            e->pinchDx = 0;
            e->pinchDy = 0;
            return ok();
        }
        if (phase == "update") {
            const float scale = static_cast<float>(j.num("scale", 1));
            const float dx = static_cast<float>(j.num("dx")), dy = static_cast<float>(j.num("dy"));
            if (kind == "pinch" && e->pinchLast > 0) {
                zoomAt(e, static_cast<float>(j.num("cx")), static_cast<float>(j.num("cy")), scale / e->pinchLast);
                e->pinchLast = scale;
            }
            e->panX += dx - e->pinchDx;
            e->panY += dy - e->pinchDy;
            e->pinchDx = dx;
            e->pinchDy = dy;
        }
        return ok();
    }
    if (cmd == "set_tool") {
        e->tool = j.str("tool", "pen");
        return ok();
    }
    if (cmd == "set_eraser") {
        const std::string mode = j.str("mode", e->eraseMode);
        e->eraseMode = mode == "lasso" || mode == "stroke" ? mode : "point";
        e->eraseSize = std::max(6.0f, std::min(120.0f, static_cast<float>(j.num("size", e->eraseSize))));
        e->eraseHlOnly = j.boolean("hl_only", e->eraseHlOnly);
        return ok();
    }
    if (cmd == "set_ink_options") {
        // 笔迹选项（笔栏属性里的开关）：hl_below 荧光笔置底 / sensitivity 压感灵敏度 / hl_straight 荧光笔直线
        const bool below = j.boolean("hl_below", e->hlBelow);
        if (below != e->hlBelow) {
            e->hlBelow = below;
            ++e->rev;
        }
        e->sens = std::max(0.0f, std::min(100.0f, static_cast<float>(j.num("sensitivity", e->sens))));
        e->hlStraight = j.boolean("hl_straight", e->hlStraight);
        return ok();
    }
    if (cmd == "set_brush") {
        e->brush = j.str("brush", "pen");
        e->inkColor = j.str("color", e->inkColor);
        e->inkWidth = static_cast<float>(j.num("width", e->inkWidth));
        e->tool = "pen";
        return ok();
    }
    if (cmd == "set_view_mode") {
        e->viewMode = j.str("mode", "map");
        return ok();
    }
    if (cmd == "set_paper") {
        e->paper = j.str("id", "blank");
        ++e->rev;
        return ok();
    }
    if (cmd == "new_note") {
        e->kind = j.str("kind", "map");
        resetMap(e, j.str("title"));
        if (!isMapKind(e)) {
            e->m.doc = motu::CardDoc();
            e->canvas.relayout();
        }
        changed(e);
        return ok();
    }
    if (cmd == "undo" || cmd == "redo") {
        e->selStrokes.clear();
        e->canvas.liveId.clear();
        auto &from = cmd == "undo" ? e->undo : e->redo;
        auto &to = cmd == "undo" ? e->redo : e->undo;
        if (from.empty()) {
            return fail("nothing to " + cmd, -3);
        }
        to.push_back(e->m);
        e->m = from.back();
        from.pop_back();
        bindCanvas(e);
        e->canvas.relayout();
        changed(e);
        return ok();
    }
    if (cmd == "ink_point") {
        if (e->drag != MotuEngine::Drag::Ink) {
            inkBegin(e);
        }
        inkAdd(e, static_cast<float>(j.num("x")), static_cast<float>(j.num("y")), static_cast<float>(j.num("pressure", 0.5)));
        return ok();
    }
    if (cmd == "ink_end") {
        inkEnd(e, true);
        return ok();
    }
    if (cmd == "set_viewport") {
        e->panX = static_cast<float>(j.num("pan_x", e->panX));
        e->panY = static_cast<float>(j.num("pan_y", e->panY));
        e->zoom = static_cast<float>(j.num("zoom", e->zoom));
        e->viewInit = true;
        return ok();
    }
    if (cmd == "zoom_at") {
        zoomAt(e, static_cast<float>(j.num("x")), static_cast<float>(j.num("y")), static_cast<float>(j.num("factor", 1)));
        return ok();
    }
    if (cmd == "pan_by") {
        e->panX += static_cast<float>(j.num("dx"));
        e->panY += static_cast<float>(j.num("dy"));
        return ok();
    }
    if (cmd == "fit") {
        fitAll(e);
        ++e->rev;
        return ok();
    }
    if (cmd == "fit_branch") {
        std::string id = j.str("node", "$selection");
        if (id == "$selection") {
            id = e->canvas.primary();
        }
        if (id.empty() || !fitBranch(e, id, std::max(0.0f, static_cast<float>(j.num("left", 0))))) {
            return fail("node not found", -4);
        }
        ++e->rev;
        return ok();
    }
    if (cmd == "focus") {
        e->canvas.relayout();
        std::string id = j.str("node", "$selection");
        if (id == "$selection") {
            id = e->canvas.primary();
        }
        auto it = e->canvas.rects.find(id);
        if (it == e->canvas.rects.end()) {
            return fail("node not found", -4);
        }
        // 可选 zoom：先缩放到这个比例；可选 x / y（视图逻辑坐标）：卡片左上角放到那里，否则居中
        if (j.get("zoom") != nullptr) {
            e->zoom = std::min(4.0f, std::max(0.25f, static_cast<float>(j.num("zoom", 1))));
        }
        if (j.get("x") != nullptr && j.get("y") != nullptr) {
            e->panX = static_cast<float>(j.num("x")) - it->second.x * e->zoom;
            e->panY = static_cast<float>(j.num("y")) - it->second.y * e->zoom;
        } else {
            e->panX = e->viewW / 2 - it->second.cx() * e->zoom;
            e->panY = e->viewH / 2 - it->second.cy() * e->zoom;
        }
        e->viewInit = true;
        ++e->rev;
        return ok();
    }
    if (cmd == "font_families") {
        // 系统字体配置里的字体族（外壳据此决定字体菜单里哪些可选）
        return "{\"ok\":true,\"families\":" + motu::stubFontFamiliesJson() + "}";
    }
    if (cmd == "set_minimap") {
        e->minimap = j.boolean("on", !e->minimap);
        ++e->rev;
        return ok();
    }
    if (cmd == "set_minimap_inset") {
        // 外壳的笔栏停在右侧 / 底部时，缩略图往里让（视图逻辑像素）
        e->miniInsetR = std::max(0.0f, static_cast<float>(j.num("right", 0)));
        e->miniInsetB = std::max(0.0f, static_cast<float>(j.num("bottom", 0)));
        ++e->rev;
        return ok();
    }
    if (cmd == "set_annotations") {
        e->annotations = j.boolean("on", !e->annotations);
        ++e->rev;
        return ok();
    }
    if (cmd == "set_focus_mode" || cmd == "set_layout") {
        return ok();
    }
    if (cmd == "set_lasso") {
        e->lassoRect = j.str("mode", e->lassoRect ? "rect" : "free") == "rect";
        return ok();
    }
    if (cmd == "lasso_op") {
        return lassoOp(e, j);
    }
    if (cmd == "delete_selection" && !e->selStrokes.empty()) {
        Json k;
        motu::parseJson(R"({"phase":"down","key":"Delete"})", k);
        return onKey(e, k);
    }
    // ---- 卡片画布命令（都需要导图） ----
    if (!isMapKind(e)) {
        return fail("当前笔记类型不支持 " + cmd, -5);
    }
    bool ch = false;
    const std::string r = e->canvas.command(j, viewOf(e), ch);
    if (r.empty()) {
        return fail("unknown cmd: " + cmd, -2);
    }
    if (ch) {
        changed(e);
    } else {
        ++e->rev;
    }
    return r;
}

// ---------------- 绘制 ----------------

/**
 * 纸张（素材/纸张/ 下各 svg 的近似画法；桩里没有 SVG 渲染器，按各 SVG 的图案参数画线）。
 * 1mm = 3.78 逻辑像素（96dpi）；平铺图案随视口平移 / 缩放，A4 版式（康奈尔、周计划）沿纵向一页接一页。
 */
void drawPaper(MotuEngine *e, motu::Raster &r, float scale)
{
    const bool dk = e->theme.dark;
    const Rgba faint = motu::rgbaFromHex(dk ? "#273049" : "#E2E8F0", {});
    const Rgba strong = motu::rgbaFromHex(dk ? "#34405C" : "#CBD5E1", {});
    const std::string &p = e->paper;
    const float mm = 3.78f * e->zoom * scale;  // 1mm 的屏幕像素
    const float ox = e->panX * scale, oy = e->panY * scale;
    const float W = static_cast<float>(r.width()), H = static_cast<float>(r.height());
    auto lw = [&](float widthMm) { return std::max(0.8f * scale, widthMm * mm); };
    auto is = [&](const char *prefix) { return p.rfind(prefix, 0) == 0; };
    // 第一个 >= from 的 o + k*period
    auto first = [](float o, float period, float from) { return o + std::ceil((from - o) / period) * period; };
    auto hline = [&](float y, float x0, float x1, float w, Rgba c) { r.segment(x0, y, x1, y, w, w, c); };
    auto vline = [&](float x, float y0, float y1, float w, Rgba c) { r.segment(x, y0, x, y1, w, w, c); };
    auto dashed = [&](float x0, float y0, float x1, float y1, float on, float off, float w, Rgba c) {
        const float len = std::hypot(x1 - x0, y1 - y0);
        if (len <= 0 || on + off <= 0.5f) {
            r.segment(x0, y0, x1, y1, w, w, c);
            return;
        }
        const float ux = (x1 - x0) / len, uy = (y1 - y0) / len;
        for (float t = 0; t < len; t += on + off) {
            const float t1 = std::min(len, t + on);
            r.segment(x0 + ux * t, y0 + uy * t, x0 + ux * t1, y0 + uy * t1, w, w, c);
        }
    };
    if (is("ruled-7mm") || is("ruled-8mm")) {
        const float g = (is("ruled-7mm") ? 7.0f : 8.0f) * mm;
        for (float y = first(oy, g, 0); y < H; y += g) {
            hline(y, 0, W, lw(0.15f), faint);
        }
    } else if (is("grid-5mm")) {
        const float g = 5 * mm;
        for (float y = first(oy, g, 0); y < H; y += g) {
            hline(y, 0, W, lw(0.15f), faint);
        }
        for (float x = first(ox, g, 0); x < W; x += g) {
            vline(x, 0, H, lw(0.15f), faint);
        }
    } else if (is("dots-5mm")) {
        const float g = 5 * mm;
        for (float y = first(oy, g, 0); y < H; y += g) {
            for (float x = first(ox, g, 0); x < W; x += g) {
                r.fillCircle(x, y, std::max(1.0f * scale, 0.3f * mm), strong);
            }
        }
    } else if (is("isometric-dots")) {
        const float gx = 5 * mm, gy = 8.66f * mm;
        for (float y = first(oy, gy / 2, 0); y < H; y += gy / 2) {
            const bool odd = static_cast<long>(std::lround((y - oy) / (gy / 2))) % 2 != 0;
            for (float x = first(ox + (odd ? gx / 2 : 0), gx, 0); x < W; x += gx) {
                r.fillCircle(x, y, std::max(1.0f * scale, 0.3f * mm), strong);
            }
        }
    } else if (is("coordinate")) {
        if (mm >= 4) {
            for (float y = first(oy, mm, 0); y < H; y += mm) {
                hline(y, 0, W, lw(0.08f), faint);
            }
            for (float x = first(ox, mm, 0); x < W; x += mm) {
                vline(x, 0, H, lw(0.08f), faint);
            }
        }
        const float g = 10 * mm;
        for (float y = first(oy, g, 0); y < H; y += g) {
            hline(y, 0, W, lw(0.25f), strong);
        }
        for (float x = first(ox, g, 0); x < W; x += g) {
            vline(x, 0, H, lw(0.25f), strong);
        }
    } else if (is("tianzige") || is("mizige")) {
        const float g = 20 * mm, dash = std::max(2.0f, 1 * mm);
        const bool mi = is("mizige");
        for (float y = first(oy, g, -g); y < H; y += g) {
            for (float x = first(ox, g, -g); x < W; x += g) {
                dashed(x + g / 2, y, x + g / 2, y + g, dash, dash, lw(0.2f), faint);
                dashed(x, y + g / 2, x + g, y + g / 2, dash, dash, lw(0.2f), faint);
                if (mi) {
                    dashed(x, y, x + g, y + g, dash, dash, lw(0.2f), faint);
                    dashed(x + g, y, x, y + g, dash, dash, lw(0.2f), faint);
                }
            }
        }
        for (float y = first(oy, g, 0); y < H; y += g) {
            hline(y, 0, W, lw(0.3f), strong);
        }
        for (float x = first(ox, g, 0); x < W; x += g) {
            vline(x, 0, H, lw(0.3f), strong);
        }
    } else if (is("english-4line")) {
        const float g = 20 * mm, dash = std::max(2.0f, 1.2f * mm);
        for (float y = first(oy, g, -g); y < H; y += g) {
            hline(y + 3 * mm, 0, W, lw(0.2f), strong);
            dashed(0, y + 7 * mm, W, y + 7 * mm, dash, dash * 0.67f, lw(0.2f), faint);
            hline(y + 11 * mm, 0, W, lw(0.2f), strong);
            hline(y + 15 * mm, 0, W, lw(0.2f), strong);
        }
    } else if (is("staff")) {
        const float g = 24 * mm;
        for (float y = first(oy, g, -g); y < H; y += g) {
            for (int k = 0; k < 5; ++k) {
                hline(y + (8 + 2 * k) * mm, 0, W, lw(0.15f), strong);
            }
        }
    } else if (is("cornell") || is("weekly-planner")) {
        // A4 版式：页宽 210mm，从内容原点开始，页与页之间留 8mm 空隙
        const float pw = 210 * mm, ph = 297 * mm, gap = 8 * mm;
        const Rgba sheet = dk ? motu::rgbaFromHex("#1B2131", {}) : motu::rgbaFromHex("#FFFFFF", {});
        const bool cornell = is("cornell");
        for (float py = first(oy, ph + gap, -(ph + gap)); py < H; py += ph + gap) {
            const float px = ox;
            if (px > W || px + pw < 0) {
                continue;
            }
            r.fillRoundRect(px, py, pw, ph, 2 * scale, sheet);
            r.strokeRoundRect(px, py, pw, ph, 2 * scale, 1 * scale, faint);
            auto X = [&](float v) { return px + v * mm; };
            auto Y = [&](float v) { return py + v * mm; };
            if (cornell) {
                for (float v = 33; v <= 233.5f; v += 8) {
                    hline(Y(v), X(65), X(200), lw(0.15f), faint);
                }
                for (float v = 245; v <= 285.5f; v += 8) {
                    hline(Y(v), X(10), X(200), lw(0.15f), faint);
                }
                hline(Y(25), X(10), X(200), lw(0.4f), strong);
                hline(Y(237), X(10), X(200), lw(0.4f), strong);
                vline(X(65), Y(25), Y(237), lw(0.4f), strong);
                vline(X(10), Y(25), Y(287), lw(0.4f), strong);
                vline(X(200), Y(25), Y(287), lw(0.4f), strong);
                hline(Y(287), X(10), X(200), lw(0.4f), strong);
            } else {
                const float rows[5] = {28, 92.75f, 157.5f, 222.25f, 287};
                for (float v : rows) {
                    hline(Y(v), X(10), X(200), lw(0.4f), strong);
                }
                vline(X(10), Y(28), Y(287), lw(0.4f), strong);
                vline(X(105), Y(28), Y(287), lw(0.4f), strong);
                vline(X(200), Y(28), Y(287), lw(0.4f), strong);
                for (int b = 0; b < 4; ++b) {
                    for (int k = 0; k < 7; ++k) {
                        const float v = rows[b] + 12 + 8 * k;
                        hline(Y(v), X(13), X(102), lw(0.15f), faint);
                        hline(Y(v), X(108), X(197), lw(0.15f), faint);
                    }
                }
            }
        }
    }
}

/** 本次渲染画了几笔 / 几个点（分项计时日志用） */
size_t g_drawnStrokes = 0, g_drawnPts = 0;
/** 本次渲染是深色主题：深色墨水按 motu::inkForTheme 翻亮显示（存盘颜色不变，第二轮 A9） */
bool g_darkInk = false;

void drawStroke(motu::Raster &r, const std::vector<Pt> &pts, const Stroke &s, float zoom, float panX, float panY,
                float scale, float alphaMul)
{
    if (pts.empty()) {
        return;
    }
    // 整笔在画布外就不画（缩放后导图很大时，大部分笔迹在屏幕外）
    {
        float x0 = pts[0].x, y0 = pts[0].y, x1 = x0, y1 = y0;
        for (const auto &p : pts) {
            x0 = std::min(x0, p.x);
            y0 = std::min(y0, p.y);
            x1 = std::max(x1, p.x);
            y1 = std::max(y1, p.y);
        }
        const float k = zoom * scale, m = (std::max(s.width, motu::kHighlighterMinW) * 2 + 2) * k;
        const float sx0 = (x0 * zoom + panX) * scale - m, sy0 = (y0 * zoom + panY) * scale - m;
        const float sx1 = (x1 * zoom + panX) * scale + m, sy1 = (y1 * zoom + panY) * scale + m;
        if (sx1 < 0 || sy1 < 0 || sx0 > static_cast<float>(r.width()) || sy0 > static_cast<float>(r.height())) {
            return;
        }
    }
    ++g_drawnStrokes;
    g_drawnPts += pts.size();
    Rgba c = motu::rgbaFromHex(s.color.c_str(), motu::rgbaFromHex("#2C2F36", {}));
    motu::inkForTheme(c.r, c.g, c.b, g_darkInk);
    c.a *= motu::brushAlpha(s.brush) * alphaMul;
    // 笔宽：与书写中（原生层）同一个计算器，按内容坐标逐点算，再换到屏幕（stub/brush.h）
    motu::BrushWalker wk(s.brush, s.width);
    const float k = zoom * scale;
    std::vector<float> xy(pts.size() * 2), ws(pts.size());
    for (size_t i = 0; i < pts.size(); ++i) {
        xy[i * 2] = (pts[i].x * zoom + panX) * scale;
        xy[i * 2 + 1] = (pts[i].y * zoom + panY) * scale;
        ws[i] = wk.next(pts[i].x, pts[i].y, pts[i].p) * k;
    }
    r.polyline(xy.data(), ws.data(), pts.size(), c);
}

/** 套索路径、笔迹选区框 */
void drawSelection(MotuEngine *e, motu::Raster &r, float scale)
{
    const Rgba ac = e->theme.selection;
    auto X = [&](float cx) { return (cx * e->zoom + e->panX) * scale; };
    auto Y = [&](float cy) { return (cy * e->zoom + e->panY) * scale; };
    const bool eraseLasso = e->drag == MotuEngine::Drag::EraseLasso;
    if ((e->drag == MotuEngine::Drag::Lasso || eraseLasso) && e->lasso.size() > 1) {
        // 圈擦的圈用暖红色，和选择套索区分开
        const Rgba lc = eraseLasso ? motu::rgbaFromHex("#F0586A", ac) : ac;
        for (size_t i = 1; i < e->lasso.size(); ++i) {
            r.segment(X(e->lasso[i - 1].x), Y(e->lasso[i - 1].y), X(e->lasso[i].x), Y(e->lasso[i].y), 1.5f * scale,
                      1.5f * scale, lc);
        }
        r.segment(X(e->lasso.back().x), Y(e->lasso.back().y), X(e->lasso[0].x), Y(e->lasso[0].y), 1.0f * scale,
                  1.0f * scale, motu::withAlpha(lc, 0.4f));
    }
    if (e->eraserShown && e->drag == MotuEngine::Drag::Erase) {
        // 擦头：白色方块 + 描边（精准擦灰边、整笔擦红边），中心在笔尖
        const float hs = e->eraseSize * 0.5f * scale;
        const float ex = X(e->eraserX), ey = Y(e->eraserY);
        r.fillRoundRect(ex - hs, ey - hs, hs * 2, hs * 2, 3 * scale, motu::withAlpha(motu::rgbaFromHex("#FFFFFF", ac), 0.7f));
        r.strokeRoundRect(ex - hs, ey - hs, hs * 2, hs * 2, 3 * scale, 1.2f * scale,
                          motu::rgbaFromHex(e->eraseMode == "stroke" ? "#F0586A" : "#8A94A6", ac));
    }
    float x0 = 0, y0 = 0, x1 = 0, y1 = 0;
    if (!e->selStrokes.empty() && selectionBounds(e, x0, y0, x1, y1)) {
        const float px = X(x0) - 8 * scale, py = Y(y0) - 8 * scale;
        const float pw = X(x1) - X(x0) + 16 * scale, ph = Y(y1) - Y(y0) + 16 * scale;
        r.fillRoundRect(px, py, pw, ph, 8 * scale, motu::withAlpha(ac, 0.06f));
        r.strokeRoundRect(px, py, pw, ph, 8 * scale, 1.5f * scale, ac);
        // 四角控制点
        for (int k = 0; k < 4; ++k) {
            const float hx = (k & 1) ? px + pw : px, hy = (k & 2) ? py + ph : py;
            r.fillCircle(hx, hy, 4.5f * scale, e->theme.nodeFill);
            r.strokeRoundRect(hx - 4.5f * scale, hy - 4.5f * scale, 9 * scale, 9 * scale, 4.5f * scale, 1.5f * scale, ac);
        }
    }
}

/** 缩略图：面板 + 卡片色块 + 当前视口（accent 描边） */
void drawMinimap(MotuEngine *e, motu::Raster &r, float scale)
{
    MiniMap m;
    if (!miniMap(e, m)) {
        return;
    }
    const float S = scale;
    const Rgba panel = motu::withAlpha(e->theme.nodeFill, 0.94f);
    const Rgba border = e->theme.dark ? motu::rgbaFromHex("#2A3247", {}) : motu::rgbaFromHex("#E2E8F0", {});
    r.fillRoundRect((m.x) * S, (m.y + 2) * S, m.w * S, m.h * S, 12 * S, motu::rgbaFromHex("#0F0F172A", {}));
    r.fillRoundRect(m.x * S, m.y * S, m.w * S, m.h * S, 12 * S, panel);
    r.strokeRoundRect(m.x * S, m.y * S, m.w * S, m.h * S, 12 * S, 1 * S, border);
    for (const auto &c : e->m.doc.cards) {
        auto it = e->canvas.rects.find(c.id);
        if (it == e->canvas.rects.end()) {
            continue;
        }
        const motu::CRect &b = it->second;
        Rgba col = e->theme.selection;
        for (const auto &kv : e->theme.branch) {
            if (kv.first == c.color) {
                col = kv.second;
            }
        }
        const float bw = std::max(2.0f, b.w * m.s), bh = std::max(1.5f, b.h * m.s);
        r.fillRoundRect((b.x * m.s + m.ox) * S, (b.y * m.s + m.oy) * S, bw * S, bh * S, std::min(bh / 2, 2.0f) * S,
                        motu::withAlpha(col, 0.75f));
    }
    // 视口
    float vx0 = (-e->panX / e->zoom) * m.s + m.ox, vy0 = (-e->panY / e->zoom) * m.s + m.oy;
    float vx1 = vx0 + e->viewW / e->zoom * m.s, vy1 = vy0 + e->viewH / e->zoom * m.s;
    vx0 = std::max(vx0, m.x + 2);
    vy0 = std::max(vy0, m.y + 2);
    vx1 = std::min(vx1, m.x + m.w - 2);
    vy1 = std::min(vy1, m.y + m.h - 2);
    if (vx1 > vx0 && vy1 > vy0) {
        r.fillRoundRect(vx0 * S, vy0 * S, (vx1 - vx0) * S, (vy1 - vy0) * S, 4 * S, motu::withAlpha(e->theme.selection, 0.08f));
        r.strokeRoundRect(vx0 * S, vy0 * S, (vx1 - vx0) * S, (vy1 - vy0) * S, 4 * S, 1.5f * S, e->theme.selection);
    }
}

motu::CardTheme cardTheme(const MotuEngine *e)
{
    motu::CardTheme t;
    t.dark = e->theme.dark;
    t.cardFill = e->theme.dark ? motu::rgbaFromHex("#1E2435", {}) : motu::rgbaFromHex("#FFFFFF", {});
    // 浅色主题的卡片底色取主题的一级节点底色（护眼纸张是暖白）；深色底色（单色商务的蓝底）配不上这里固定的灰字，仍用白底
    if (!e->theme.dark) {
        const Rgba nf = e->theme.nodeFill;
        const float lum = 0.2126f * nf.r + 0.7152f * nf.g + 0.0722f * nf.b;  // 通道 0..1
        if (nf.a > 0 && lum > 0.85f) {
            t.cardFill = nf;
        }
    }
    t.cardText = e->theme.nodeText;
    t.subText = e->theme.dark ? motu::rgbaFromHex("#8A94AD", {}) : motu::rgbaFromHex("#64748B", {});
    t.line = e->theme.dark ? motu::rgbaFromHex("#2A3247", {}) : motu::rgbaFromHex("#E2E8F0", {});
    t.accent = e->theme.selection;
    t.relLine = e->theme.dark ? motu::rgbaFromHex("#6B7690", {}) : motu::rgbaFromHex("#94A3B8", {});
    t.colors = e->theme.branch;
    return t;
}

/** 画一层：All 整帧；拖动中 Static（底色、网格、不动的卡片 / 线 / 笔迹）与 Moving（动的部分 + 缩略图）分开画 */
void renderScene(MotuEngine *e, uint8_t *buf, uint32_t width, uint32_t height, float scale,
                 motu::CardCanvas::Layer layer)
{
    using Layer = motu::CardCanvas::Layer;
    const bool isMap = isMapKind(e);
    using Clock = std::chrono::steady_clock;
    const auto tb = Clock::now();
    motu::Raster r(buf, static_cast<int>(width), static_cast<int>(height));
    size_t dots = 0;
    if (layer != Layer::Moving) {
        r.clear(isMap ? e->theme.canvas
                      : (e->theme.dark ? motu::rgbaFromHex("#171C28", {}) : motu::rgbaFromHex("#FFFFFF", {})));
        if (isMap && e->theme.dot.a > 0) {
            // 缩小时点阵变稀：屏幕上点距不到 32 像素就按 2 倍加大（白板类软件通行做法），满屏最多五千来个点；
            // 只影响显示，网格吸附仍按内容坐标（真机：缩到约 0.3 倍时 1.7 万个点，光点阵 41 ms）
            float g = e->theme.dotGap * e->zoom * scale;
            while (g > 0 && g < 32) {
                g *= 2;
            }
            if (g >= 8) {
                // 点阵一次画完（Raster::fillDots），不再逐个画圆
                const float ox = std::fmod(e->panX * scale, g), oy = std::fmod(e->panY * scale, g);
                std::vector<float> &xy = e->dotBuf;
                xy.clear();
                for (float y = oy < 0 ? oy + g : oy; y < height; y += g) {
                    for (float x = ox < 0 ? ox + g : ox; x < width; x += g) {
                        xy.push_back(x);
                        xy.push_back(y);
                    }
                }
                dots = xy.size() / 2;
                r.fillDots(xy.data(), dots, 1.2f * scale, e->theme.dot);
            }
        } else if (!isMap) {
            drawPaper(e, r, scale);
        }
    }
    const auto t0 = Clock::now();
    if (isMap) {
        const motu::TextFn text = [&](const std::string &s, float x, float yc, float fs, Rgba c, bool bold,
                                      const std::string &family) {
            return motu::stubDrawText(buf, width, height, s, x, yc, fs, c, bold, family);
        };
        e->canvas.render(r, viewOf(e, scale), cardTheme(e), text, layer);
    }
    const auto t1 = Clock::now();
    g_drawnStrokes = 0;
    g_drawnPts = 0;
    g_darkInk = e->theme.dark;
    // 荧光笔置底：第一遍只画荧光笔，第二遍画其余笔迹（各自保持书写先后）；关掉时一遍按书写先后全画
    for (int pass = 0; pass < (e->hlBelow ? 2 : 1); ++pass) {
        for (const auto &s : e->m.strokes) {
            if (e->hlBelow && (s.brush == "highlighter") != (pass == 0)) {
                continue;
            }
            // 附着在被拖卡片上的笔迹跟着卡片动，属于动的一层；批注层笔迹不动
            const bool mv = isMap && !s.node.empty() && e->canvas.moving(s.node);
            if (layer != Layer::All && (layer == Layer::Moving) != mv) {
                continue;
            }
            float ox = 0, oy = 0;
            if (!strokeOrigin(e, s, ox, oy)) {
                continue;
            }
            if (isMap && s.node.empty() && !e->annotations) {
                continue;  // 批注层隐藏
            }
            drawStroke(r, s.pts, s, e->zoom, e->panX + ox * e->zoom, e->panY + oy * e->zoom, scale, 1);
        }
    }
    const auto t2 = Clock::now();
#if defined(__OHOS__)
    {
        const double bgMs = std::chrono::duration<double, std::milli>(t0 - tb).count();
        const double cardsMs = std::chrono::duration<double, std::milli>(t1 - t0).count();
        const double inkMs = std::chrono::duration<double, std::milli>(t2 - t1).count();
        LOGI("[引擎分项] 底色+点阵 %{public}.1f（%{public}d 点）/ 卡片 %{public}.1f / 笔迹 %{public}.1f ms"
             "（画了 %{public}d 笔 %{public}d 点，共 %{public}d 笔）",
             bgMs, static_cast<int>(dots), cardsMs, inkMs, static_cast<int>(g_drawnStrokes),
             static_cast<int>(g_drawnPts), static_cast<int>(e->m.strokes.size()));
    }
#else
    (void)t2;
    (void)tb;
    (void)dots;
#endif
    if (layer != Layer::Moving) {
        drawSelection(e, r, scale);
    }
    if (layer == Layer::All && e->drag == MotuEngine::Drag::Ink) {
        drawStroke(r, e->cur.pts, e->cur, e->zoom, e->panX, e->panY, scale, 1);
        if (!e->predicted.empty() && !e->cur.pts.empty()) {
            std::vector<Pt> pr;
            pr.push_back(e->cur.pts.back());
            pr.insert(pr.end(), e->predicted.begin(), e->predicted.end());
            drawStroke(r, pr, e->cur, e->zoom, e->panX, e->panY, scale, 0.5f);
        }
    }
    if (isMap && layer != Layer::Static) {
        drawMinimap(e, r, scale);
    }
#if defined(__OHOS__)
    LOGI("[引擎分项] 选区+书写中+缩略图 %{public}.1f ms",
         std::chrono::duration<double, std::milli>(Clock::now() - t2).count());
#endif
}


// —— 导出 PNG（文档/06 C3）：预乘 BGRA → 直通 RGBA，zlib 压缩（Windows 本地测试没有 zlib 时用不压缩的 stored 块）——
void pngChunk(std::string &out, const char *type, const std::string &data)
{
    const uint32_t n = static_cast<uint32_t>(data.size());
    const char len[4] = {static_cast<char>(n >> 24), static_cast<char>(n >> 16), static_cast<char>(n >> 8), static_cast<char>(n)};
    out.append(len, 4);
    std::string td(type, 4);
    td += data;
    out += td;
    uint32_t c = 0xFFFFFFFFu;
    for (unsigned char ch : td) {
        c ^= ch;
        for (int k = 0; k < 8; ++k) {
            c = (c >> 1) ^ (0xEDB88320u & (0u - (c & 1u)));
        }
    }
    c ^= 0xFFFFFFFFu;
    const char crc[4] = {static_cast<char>(c >> 24), static_cast<char>(c >> 16), static_cast<char>(c >> 8), static_cast<char>(c)};
    out.append(crc, 4);
}

/** zlib 流：有 zlib 用 compress2，没有就 stored 块 + adler32 */
std::string zlibPack(const std::string &raw)
{
#if MOTU_HAS_ZLIB
    {
        uLongf cap = compressBound(static_cast<uLong>(raw.size()));
        std::string z(cap, '\0');
        if (compress2(reinterpret_cast<Bytef *>(&z[0]), &cap, reinterpret_cast<const Bytef *>(raw.data()),
                      static_cast<uLong>(raw.size()), 6) == Z_OK) {
            z.resize(cap);
            return z;
        }
    }
#endif
    std::string z = "\x78\x01";
    size_t pos = 0;
    do {
        const size_t blk = std::min<size_t>(65535, raw.size() - pos);
        const bool last = pos + blk >= raw.size();
        z += static_cast<char>(last ? 1 : 0);
        z += static_cast<char>(blk & 0xFF);
        z += static_cast<char>((blk >> 8) & 0xFF);
        z += static_cast<char>(~blk & 0xFF);
        z += static_cast<char>((~blk >> 8) & 0xFF);
        z.append(raw, pos, blk);
        pos += blk;
    } while (pos < raw.size());
    uint32_t a = 1, b = 0;
    for (unsigned char ch : raw) {
        a = (a + ch) % 65521u;
        b = (b + a) % 65521u;
    }
    const uint32_t ad = (b << 16) | a;
    z += static_cast<char>(ad >> 24);
    z += static_cast<char>(ad >> 16);
    z += static_cast<char>(ad >> 8);
    z += static_cast<char>(ad);
    return z;
}

bool writePngBgra(const std::string &path, const uint8_t *bgra, uint32_t w, uint32_t h, std::string &err)
{
    std::string raw;
    raw.resize((static_cast<size_t>(w) * 4 + 1) * h);
    size_t o = 0;
    for (uint32_t y = 0; y < h; ++y) {
        raw[o++] = 0;  // 不做行滤波
        const uint8_t *row = bgra + static_cast<size_t>(y) * w * 4;
        for (uint32_t x = 0; x < w; ++x) {
            const uint8_t bb = row[x * 4], gg = row[x * 4 + 1], rr = row[x * 4 + 2], aa = row[x * 4 + 3];
            auto un = [aa](uint8_t c) -> char {
                return static_cast<char>(aa == 0 ? 0 : (aa == 255 ? c : std::min(255, c * 255 / aa)));
            };
            raw[o++] = un(rr);
            raw[o++] = un(gg);
            raw[o++] = un(bb);
            raw[o++] = static_cast<char>(aa);
        }
    }
    std::string png = "\x89PNG\r\n\x1a\n";
    std::string ihdr;
    for (uint32_t v : {w, h}) {
        ihdr += static_cast<char>(v >> 24);
        ihdr += static_cast<char>(v >> 16);
        ihdr += static_cast<char>(v >> 8);
        ihdr += static_cast<char>(v);
    }
    ihdr += std::string("\x08\x06\x00\x00\x00", 5);  // 8 位、RGBA、默认压缩 / 滤波、不隔行
    pngChunk(png, "IHDR", ihdr);
    pngChunk(png, "IDAT", zlibPack(raw));
    pngChunk(png, "IEND", std::string());
    std::ofstream f(path, std::ios::binary | std::ios::trunc);
    if (!f) {
        err = "无法写入 " + path;
        return false;
    }
    f.write(png.data(), static_cast<std::streamsize>(png.size()));
    if (!f) {
        err = "写入失败 " + path;
        return false;
    }
    return true;
}

}  // namespace

// ======================= C ABI =======================

extern "C" {

MotuEngine *motu_engine_new(const char *assets_root_utf8)
{
    auto *e = new MotuEngine();
    bindCanvas(e);
    if (assets_root_utf8 != nullptr) {
        e->assets = assets_root_utf8;
    }
    loadTheme(e, "default-fresh", false);
    resetMap(e, "中心主题");
    return e;
}

void motu_engine_free(MotuEngine *e) { delete e; }

int32_t motu_engine_open_map_note(MotuEngine *e, const char *path_utf8)
{
    if (e == nullptr || path_utf8 == nullptr) {
        return -3;
    }
    e->savePath = std::string(path_utf8) + ".stub.json";
    if (!loadModel(e)) {
        resetMap(e, "中心主题");
    }
    e->viewInit = false;
    ++e->rev;
    return 0;
}

int32_t motu_engine_new_map_note(MotuEngine *e, const char *title_utf8)
{
    if (e == nullptr) {
        return -3;
    }
    e->kind = "map";
    resetMap(e, title_utf8 != nullptr ? title_utf8 : "");
    changed(e);
    return 0;
}

char *motu_engine_apply_json_command(MotuEngine *e, const char *json_utf8)
{
    if (e == nullptr || json_utf8 == nullptr) {
        return dupStr(fail("null", -3));
    }
    Json j;
    if (!motu::parseJson(json_utf8, j) || !j.isObject()) {
        e->lastError = "JSON 解析失败";
        return dupStr(fail("json parse error", -1));
    }
    return dupStr(applyOne(e, j));
}

int32_t motu_engine_render_rgba(MotuEngine *e, uint32_t width, uint32_t height, float scale, uint8_t *out_buf,
                                size_t out_len)
{
    if (e == nullptr || out_buf == nullptr || out_len < static_cast<size_t>(width) * height * 4 || scale <= 0) {
        return -3;
    }
    e->viewW = width / scale;
    e->viewH = height / scale;
    const bool isMap = isMapKind(e);
    if (!e->viewInit) {
        e->zoom = 1;
        if (isMap) {
            fitAll(e);
            if (e->zoom > 1) {
                const float k = 1 / e->zoom;
                zoomAt(e, e->viewW / 2, (e->viewH - 120) / 2, k);
            }
        } else {
            e->panX = 0;
            e->panY = 0;
        }
        e->viewInit = true;
    }
    using Layer = motu::CardCanvas::Layer;
    if (isMap) {
        e->canvas.relayout();
        // 07 M4 整理动画：按时间把动画中的卡片挪到当前显示位置（文档里是终点）
        e->canvas.animate(std::chrono::duration<double, std::milli>(
                              std::chrono::steady_clock::now().time_since_epoch()).count());
    }
    const size_t n = static_cast<size_t>(width) * height * 4;
    if (isMap && e->canvas.layeredDrag()) {
        // 拖动中：静态层（不动的部分）只在拖动开始 / 视口变了时画一次，之后每帧拷贝 + 只画动的部分
        MotuEngine::LayerCache &c = e->layer;
        if (!c.valid || c.gen != e->canvas.dragGen() || c.w != width || c.h != height || c.scale != scale ||
            c.zoom != e->zoom || c.panX != e->panX || c.panY != e->panY || c.buf.size() != n) {
            c.buf.resize(n);
            renderScene(e, c.buf.data(), width, height, scale, Layer::Static);
            c.valid = true;
            c.gen = e->canvas.dragGen();
            c.w = width;
            c.h = height;
            c.scale = scale;
            c.zoom = e->zoom;
            c.panX = e->panX;
            c.panY = e->panY;
        }
        std::memcpy(out_buf, c.buf.data(), n);
        renderScene(e, out_buf, width, height, scale, Layer::Moving);
        return 0;
    }
    if (isMap && e->layer.buf.size() != n) {
        e->layer.buf.resize(n);  // 先备好静态层缓冲，第一次拖动时不用现申请 18MB（真机曾耗 200ms）
    }
    e->layer.valid = false;
    renderScene(e, out_buf, width, height, scale, Layer::All);
    return 0;
}

int32_t motu_engine_render_backdrop(MotuEngine *e, uint32_t width, uint32_t height, float scale, float cover,
                                    uint8_t *out_buf, size_t out_len, float *out_zoom, float *out_pan_x, float *out_pan_y)
{
    if (e == nullptr || out_buf == nullptr || out_len < static_cast<size_t>(width) * height * 4 || scale <= 0 ||
        cover < 1) {
        return -3;
    }
    if (!isMapKind(e)) {
        return -5;
    }
    if (!e->viewInit || e->viewW <= 0 || e->viewH <= 0) {
        return -4;
    }
    // 视口中心（内容坐标）不变，zoom 缩小 cover 倍：同样的逻辑尺寸看到 cover 倍宽高的内容
    const float oz = e->zoom, opx = e->panX, opy = e->panY, ovw = e->viewW, ovh = e->viewH;
    const bool omini = e->minimap;
    const std::vector<std::string> oSelCards = e->canvas.selCards;
    const std::string oSelLink = e->canvas.selLink, oSelFrame = e->canvas.selFrame;
    const float cx = (ovw / 2 - opx) / oz, cy = (ovh / 2 - opy) / oz;
    const float lw = width / scale, lh = height / scale;
    const float zb = oz / cover;
    e->zoom = zb;
    e->panX = lw / 2 - cx * zb;
    e->panY = lh / 2 - cy * zb;
    e->viewW = lw;
    e->viewH = lh;
    e->minimap = false;
    e->canvas.selCards.clear();
    e->canvas.selLink.clear();
    e->canvas.selFrame.clear();
    e->canvas.relayout();
    renderScene(e, out_buf, width, height, scale, motu::CardCanvas::Layer::All);
    if (out_zoom != nullptr) {
        *out_zoom = e->zoom;
    }
    if (out_pan_x != nullptr) {
        *out_pan_x = e->panX;
    }
    if (out_pan_y != nullptr) {
        *out_pan_y = e->panY;
    }
    e->zoom = oz;
    e->panX = opx;
    e->panY = opy;
    e->viewW = ovw;
    e->viewH = ovh;
    e->minimap = omini;
    e->canvas.selCards = oSelCards;
    e->canvas.selLink = oSelLink;
    e->canvas.selFrame = oSelFrame;
    e->layer.valid = false;
    return 0;
}

int32_t motu_engine_export_png(MotuEngine *e, const char *path, float scale, float padding)
{
    if (e == nullptr || path == nullptr || path[0] == '\0' || scale <= 0 || padding < 0) {
        return -3;
    }
    if (!isMapKind(e)) {
        e->lastError = "只有导图能导出 PNG";
        return -3;
    }
    float x0 = 0, y0 = 0, x1 = 0, y1 = 0;
    if (!sceneBounds(e, x0, y0, x1, y1)) {
        e->lastError = "导图是空的";
        return -4;
    }
    // 整图（不是视口）：zoom = 1，四周留 padding；单边超过 8192 像素时按比例缩小倍率
    const float lw = (x1 - x0) + padding * 2, lh = (y1 - y0) + padding * 2;
    float s = scale;
    const float kMaxSide = 8192;
    if (lw * s > kMaxSide || lh * s > kMaxSide) {
        s = std::min(kMaxSide / lw, kMaxSide / lh);
    }
    const uint32_t W = std::max<uint32_t>(1, static_cast<uint32_t>(std::ceil(lw * s)));
    const uint32_t H = std::max<uint32_t>(1, static_cast<uint32_t>(std::ceil(lh * s)));
    std::vector<uint8_t> buf;
    try {
        buf.resize(static_cast<size_t>(W) * H * 4);
    } catch (...) {
        e->lastError = "图太大，内存不够";
        return -100;
    }
    // 存下屏幕上的视口、选中、缩略图开关、网格点，离屏画完原样还原（屏幕上的画面不动）
    const float oz = e->zoom, opx = e->panX, opy = e->panY, ovw = e->viewW, ovh = e->viewH;
    const bool omini = e->minimap, oinit = e->viewInit;
    const std::vector<std::string> oSelCards = e->canvas.selCards;
    const std::string oSelLink = e->canvas.selLink, oSelFrame = e->canvas.selFrame;
    const motu::Rgba odot = e->theme.dot;
    e->zoom = 1;
    e->panX = padding - x0;
    e->panY = padding - y0;
    e->viewW = W / s;
    e->viewH = H / s;
    e->viewInit = true;
    e->minimap = false;
    e->canvas.selCards.clear();
    e->canvas.selLink.clear();
    e->canvas.selFrame.clear();
    e->theme.dot.a = 0;
    renderScene(e, buf.data(), W, H, s, motu::CardCanvas::Layer::All);
    e->zoom = oz;
    e->panX = opx;
    e->panY = opy;
    e->viewW = ovw;
    e->viewH = ovh;
    e->viewInit = oinit;
    e->minimap = omini;
    e->canvas.selCards = oSelCards;
    e->canvas.selLink = oSelLink;
    e->canvas.selFrame = oSelFrame;
    e->theme.dot = odot;
    e->layer.valid = false;
    std::string err;
    if (!writePngBgra(path, buf.data(), W, H, err)) {
        e->lastError = err;
        return -5;
    }
    return 0;
}

char *motu_engine_hit_test(MotuEngine *e, float x, float y)
{
    if (e == nullptr) {
        return nullptr;
    }
    e->canvas.relayout();
    float cx = 0, cy = 0;
    toContent(e, x, y, cx, cy);
    const std::string id = e->canvas.hitCard(cx, cy);
    return id.empty() ? nullptr : dupStr(id);
}

char *motu_engine_get_state_json(MotuEngine *e)
{
    if (e == nullptr) {
        return nullptr;
    }
    e->canvas.relayout();
    const std::string first = e->m.doc.cards.empty() ? "" : e->m.doc.cards[0].id;
    const std::string sel = e->canvas.primary();
    std::string o = "{\"kind\":" + jsonQuote(e->kind) + ",\"engine\":\"stub\",\"rev\":" + std::to_string(e->rev) +
                    ",\"title\":" + jsonQuote(e->m.doc.cards.empty() ? "" : e->m.doc.cards[0].title) +
                    ",\"can_undo\":" + (e->undo.empty() ? "false" : "true") +
                    ",\"can_redo\":" + (e->redo.empty() ? "false" : "true") +
                    ",\"selection\":" + (sel.empty() ? "null" : jsonQuote(sel)) +
                    ",\"sel_rev\":" + std::to_string(e->canvas.selRev) + ",\"root\":" + jsonQuote(first) +
                    ",\"tool\":" + jsonQuote(e->tool) + ",\"theme\":" + jsonQuote(e->theme.id) +
                    ",\"dark\":" + (e->theme.dark ? "true" : "false") +
                    ",\"writing\":" + (e->drag == MotuEngine::Drag::Ink ? "true" : "false") + ",\"viewport\":{\"pan_x\":" +
                    std::to_string(e->panX) + ",\"pan_y\":" + std::to_string(e->panY) + ",\"zoom\":" + std::to_string(e->zoom) +
                    "},\"stroke_count\":" + std::to_string(e->m.strokes.size()) +
                    ",\"selected_strokes\":" + std::to_string(e->selStrokes.size()) + selBoundsJson(e) +
                    ",\"card_count\":" + std::to_string(e->m.doc.cards.size()) +
                    ",\"link_count\":" + std::to_string(e->m.doc.links.size()) +
                    ",\"frame_count\":" + std::to_string(e->m.doc.frames.size()) +
                    ",\"annotations\":" + (e->annotations ? "true" : "false") +
                    ",\"minimap\":" + (e->minimap ? "true" : "false");
    {
        float mx = 0, my = 0, mw = 0, mh = 0;
        if (minimapRect(e, mx, my, mw, mh)) {
            char mb[96];
            snprintf(mb, sizeof(mb), ",\"minimap_rect\":[%.1f,%.1f,%.1f,%.1f]", mx, my, mw, mh);
            o += mb;
        }
    }
    if (isMapKind(e)) {
        o += e->canvas.stateJson(viewOf(e));
    } else {
        o += ",\"nodes\":[]";
    }
    return dupStr(o + "}");
}

char *motu_engine_last_error(MotuEngine *e)
{
    if (e == nullptr || e->lastError.empty()) {
        return nullptr;
    }
    return dupStr(e->lastError);
}

void motu_string_free(char *s) { std::free(s); }

char *motu_engine_list_templates(MotuEngine *e)
{
    return e == nullptr ? nullptr : dupStr(listJsonDir(e, "导图模板", true));
}

int32_t motu_engine_new_map_from_template(MotuEngine *e, const char *template_id, const char *title_utf8)
{
    if (e == nullptr || template_id == nullptr) {
        return -3;
    }
    std::string text;
    Json j;
    if (!motu::readTextFile(e->assets + "/导图模板/" + template_id + ".json", text) || !motu::parseJson(text, j)) {
        e->lastError = std::string("读取模板失败：") + template_id;
        return -4;
    }
    const Json *root = j.get("root");
    if (root == nullptr) {
        e->lastError = "模板缺少 root";
        return -3;
    }
    e->kind = "map";
    e->m = Model();
    bindCanvas(e);
    e->undo.clear();
    e->redo.clear();
    e->canvas.fromTree(*root);
    if (title_utf8 != nullptr && title_utf8[0] != '\0' && !e->m.doc.cards.empty()) {
        e->m.doc.cards[0].title = title_utf8;
        e->canvas.relayout();
    }
    e->viewInit = false;
    changed(e);
    return 0;
}

char *motu_engine_list_themes(MotuEngine *e)
{
    return e == nullptr ? nullptr : dupStr(listJsonDir(e, "导图主题", false));
}

int32_t motu_engine_set_theme(MotuEngine *e, const char *theme_id, int32_t dark)
{
    if (e == nullptr || theme_id == nullptr) {
        return -3;
    }
    if (!loadTheme(e, theme_id, dark != 0)) {
        e->lastError = std::string("读取主题失败：") + theme_id;
        return -4;
    }
    ++e->rev;
    return 0;
}

int32_t motu_engine_set_image(MotuEngine *e, const char *key_utf8, const uint8_t *rgba, size_t len, uint32_t width,
                              uint32_t height)
{
    if (e == nullptr || key_utf8 == nullptr || rgba == nullptr || width == 0 || height == 0 ||
        len < static_cast<size_t>(width) * height * 4) {
        return -3;
    }
    e->canvas.setImage(key_utf8, rgba, static_cast<int>(width), static_cast<int>(height));
    e->layer.valid = false;  // 图换了，拖动中的静态层缓存也要重画
    ++e->rev;
    return 0;
}

}  // extern "C"
