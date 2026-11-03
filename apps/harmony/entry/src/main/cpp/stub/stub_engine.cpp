// C++ 桩引擎：实现 engine_api.h 的 C ABI，Rust 引擎（core/）产物不存在时编译进 libmotu_native.so。
//
// 能力（足够联调外壳）：
//   - 导图：右向树布局、增删改节点、折叠、选中、撤销 / 重做（快照）、键盘编辑（Tab / Enter / Space / Delete / 方向键）；
//   - 输入：pointer（笔写字、手指平移 / 点选、橡皮整笔擦、鼠标中键 / 右键平移）、wheel、gesture pinch、ink_point / ink_end；
//   - 素材：从 assets_root 读 导图模板/*.json、导图主题/*.json（主题颜色用于绘制）；
//   - 持久化：open_map_note(path) 时把模型存成 <path>.stub.json（Rust 引擎用 SQLite，不读这个文件）。
// 不做：文字排版（节点标题画成文字条；鸿蒙真机上由 text_ohos.cpp 用系统字体补画，见 MOTU_STUB_TEXT）、PDF、公式。
#include "engine_api.h"

#include <cmath>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <map>
#include <string>
#include <vector>

#include "common/fs_util.h"
#include "common/mini_json.h"
#include "stub/raster.h"
#include "stub/stub_text.h"

using motu::Json;
using motu::jsonQuote;
using motu::Rgba;

namespace {

struct Node {
    std::string id;
    std::string title;
    std::string parent;
    std::vector<std::string> children;
    bool collapsed = false;
    std::string color;  // 语义色名（模板指定），空 = 按主题轮换
};

struct Pt {
    float x = 0, y = 0, p = 0.5f;
};

struct Stroke {
    std::vector<Pt> pts;
    std::string color = "#2C2F36";
    float width = 2.2f;
    std::string brush = "pen";
};

struct Model {
    std::vector<Node> nodes;
    std::vector<Stroke> strokes;
    std::string selection;
    int nextId = 1;
};

struct Box {
    float x = 0, y = 0, w = 0, h = 0;
    int depth = 0;
    int branch = -1;
    float fontSize = 14;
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

/** 粗略字宽：ASCII 0.56em，其余 1em */
float textWidth(const std::string &s, float fs)
{
    float w = 0;
    for (size_t i = 0; i < s.size();) {
        unsigned char c = static_cast<unsigned char>(s[i]);
        size_t n = c < 0x80 ? 1 : (c >> 5) == 0x6 ? 2 : (c >> 4) == 0xE ? 3 : 4;
        w += (n == 1) ? fs * 0.56f : fs;
        i += n;
    }
    return w;
}

}  // namespace

struct MotuEngine {
    std::string assets;
    std::string kind = "map";
    std::string savePath;
    Model m;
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
    // 指针状态
    enum class Drag { None, Ink, Pan, Erase, Tap } drag = Drag::None;
    Stroke cur;
    std::vector<Pt> predicted;
    float lastX = 0, lastY = 0, downX = 0, downY = 0;
    bool erasedThisDrag = false;
    float pinchLast = 1, pinchDx = 0, pinchDy = 0;
    Theme theme;
    std::map<std::string, Box> boxes;
    std::string lastError;
};

namespace {

Node *findNode(MotuEngine *e, const std::string &rawId)
{
    std::string id = rawId;
    if (id == "$selection") {
        id = e->m.selection.empty() ? "$root" : e->m.selection;
    }
    if (id == "$root") {
        return e->m.nodes.empty() ? nullptr : &e->m.nodes[0];
    }
    for (auto &n : e->m.nodes) {
        if (n.id == id) {
            return &n;
        }
    }
    return nullptr;
}

std::string newId(MotuEngine *e) { return "n" + std::to_string(e->m.nextId++); }

void snapshot(MotuEngine *e)
{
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

void resetMap(MotuEngine *e, const std::string &title)
{
    e->m = Model();
    Node root;
    root.id = newId(e);
    root.title = title.empty() ? "中心主题" : title;
    e->m.nodes.push_back(root);
    e->m.selection = root.id;
    e->undo.clear();
    e->redo.clear();
    e->viewInit = false;
}

std::string addChild(MotuEngine *e, Node *parent, const std::string &title, int index)
{
    Node n;
    n.id = newId(e);
    n.title = title.empty() ? "新节点" : title;
    n.parent = parent->id;
    const std::string pid = parent->id;
    parent->collapsed = false;
    auto &ch = parent->children;
    if (index < 0 || index > static_cast<int>(ch.size())) {
        ch.push_back(n.id);
    } else {
        ch.insert(ch.begin() + index, n.id);
    }
    e->m.nodes.push_back(n);  // 注意：push_back 可能使 parent 指针失效，之后不再使用它
    e->m.selection = n.id;
    (void)pid;
    return n.id;
}

void collectSubtree(MotuEngine *e, const std::string &id, std::vector<std::string> &out)
{
    out.push_back(id);
    Node *n = findNode(e, id);
    if (n == nullptr) {
        return;
    }
    std::vector<std::string> ch = n->children;
    for (const auto &c : ch) {
        collectSubtree(e, c, out);
    }
}

void deleteNode(MotuEngine *e, const std::string &id)
{
    Node *n = findNode(e, id);
    if (n == nullptr || n->parent.empty()) {
        return;  // 根节点不能删
    }
    const std::string parentId = n->parent;
    std::vector<std::string> doomed;
    collectSubtree(e, n->id, doomed);
    Node *p = findNode(e, parentId);
    if (p != nullptr) {
        auto &ch = p->children;
        for (size_t i = 0; i < ch.size(); ++i) {
            if (ch[i] == doomed[0]) {
                ch.erase(ch.begin() + static_cast<long>(i));
                break;
            }
        }
    }
    std::vector<Node> keep;
    for (auto &x : e->m.nodes) {
        bool dead = false;
        for (const auto &d : doomed) {
            if (x.id == d) {
                dead = true;
                break;
            }
        }
        if (!dead) {
            keep.push_back(x);
        }
    }
    e->m.nodes = keep;
    e->m.selection = parentId;
}

// ---------------- 布局 ----------------

float nodeFont(MotuEngine *e, int depth)
{
    return depth == 0 ? e->theme.rootFont : (depth == 1 ? e->theme.level1Font : e->theme.levelNFont);
}

void measure(MotuEngine *e, const Node &n, int depth, float &w, float &h)
{
    const float fs = nodeFont(e, depth);
    if (depth == 0) {
        w = std::max(96.0f, textWidth(n.title, fs) + 40);
        h = 48;
    } else {
        w = std::max(56.0f, textWidth(n.title, fs) + 31);
        h = 36;
    }
}

float subtreeH(MotuEngine *e, const Node &n, int depth)
{
    float w = 0, h = 0;
    measure(e, n, depth, w, h);
    if (n.collapsed || n.children.empty()) {
        return h;
    }
    float sum = 0;
    for (size_t i = 0; i < n.children.size(); ++i) {
        Node *c = findNode(e, n.children[i]);
        if (c != nullptr) {
            sum += subtreeH(e, *c, depth + 1) + (i > 0 ? 12.0f : 0.0f);
        }
    }
    return std::max(h, sum);
}

void place(MotuEngine *e, const Node &n, float x, float top, int depth, int branch)
{
    Box b;
    measure(e, n, depth, b.w, b.h);
    const float st = subtreeH(e, n, depth);
    b.x = x;
    b.y = top + st / 2 - b.h / 2;
    b.depth = depth;
    b.branch = branch;
    b.fontSize = nodeFont(e, depth);
    e->boxes[n.id] = b;
    if (n.collapsed) {
        return;
    }
    float sum = 0;
    for (const auto &cid : n.children) {
        Node *c = findNode(e, cid);
        if (c != nullptr) {
            sum += subtreeH(e, *c, depth + 1);
        }
    }
    sum += 12.0f * (n.children.empty() ? 0 : static_cast<float>(n.children.size() - 1));
    float y = top + st / 2 - sum / 2;
    for (size_t i = 0; i < n.children.size(); ++i) {
        Node *c = findNode(e, n.children[i]);
        if (c == nullptr) {
            continue;
        }
        const float ch = subtreeH(e, *c, depth + 1);
        place(e, *c, x + b.w + 56, y, depth + 1, depth == 0 ? static_cast<int>(i) : branch);
        y += ch + 12;
    }
}

void layout(MotuEngine *e)
{
    e->boxes.clear();
    if (e->kind != "map" && e->kind != "studyset") {
        return;
    }
    if (e->m.nodes.empty()) {
        return;
    }
    const Node &root = e->m.nodes[0];
    place(e, root, 0, -subtreeH(e, root, 0) / 2, 0, -1);
}

Rgba branchColor(MotuEngine *e, const Node &n, int branch)
{
    // 节点自带语义色（模板指定）优先，其次按一级分支序号轮换主题分支色
    const Node *cur = &n;
    while (cur != nullptr) {
        if (!cur->color.empty()) {
            for (const auto &kv : e->theme.branch) {
                if (kv.first == cur->color) {
                    return kv.second;
                }
            }
        }
        cur = cur->parent.empty() ? nullptr : findNode(e, cur->parent);
    }
    if (branch < 0 || e->theme.branch.empty()) {
        return e->theme.selection;
    }
    return e->theme.branch[static_cast<size_t>(branch) % e->theme.branch.size()].second;
}

void toContent(MotuEngine *e, float vx, float vy, float &cx, float &cy)
{
    cx = (vx - e->panX) / e->zoom;
    cy = (vy - e->panY) / e->zoom;
}

std::string hitNode(MotuEngine *e, float vx, float vy)
{
    layout(e);
    float cx = 0, cy = 0;
    toContent(e, vx, vy, cx, cy);
    for (const auto &kv : e->boxes) {
        const Box &b = kv.second;
        if (cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h) {
            return kv.first;
        }
    }
    return "";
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
    std::string o = "{\"kind\":" + jsonQuote(e->kind) + ",\"nextId\":" + std::to_string(e->m.nextId) + ",\"nodes\":[";
    for (size_t i = 0; i < e->m.nodes.size(); ++i) {
        const Node &n = e->m.nodes[i];
        o += (i ? "," : "");
        o += "{\"id\":" + jsonQuote(n.id) + ",\"title\":" + jsonQuote(n.title) + ",\"parent\":" + jsonQuote(n.parent) +
             ",\"collapsed\":" + (n.collapsed ? "true" : "false") + ",\"color\":" + jsonQuote(n.color) + ",\"children\":[";
        for (size_t j = 0; j < n.children.size(); ++j) {
            o += (j ? "," : "") + jsonQuote(n.children[j]);
        }
        o += "]}";
    }
    o += "],\"strokes\":[";
    for (size_t i = 0; i < e->m.strokes.size(); ++i) {
        const Stroke &s = e->m.strokes[i];
        o += (i ? "," : "");
        o += "{\"color\":" + jsonQuote(s.color) + ",\"width\":" + std::to_string(s.width) + ",\"brush\":" + jsonQuote(s.brush) +
             ",\"pts\":[";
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
    Model m;
    m.nextId = static_cast<int>(j.num("nextId", 1));
    if (const Json *nodes = j.get("nodes")) {
        for (const auto &nj : nodes->arr) {
            Node n;
            n.id = nj.str("id");
            n.title = nj.str("title");
            n.parent = nj.str("parent");
            n.collapsed = nj.boolean("collapsed");
            n.color = nj.str("color");
            if (const Json *ch = nj.get("children")) {
                for (const auto &c : ch->arr) {
                    n.children.push_back(c.s);
                }
            }
            m.nodes.push_back(n);
        }
    }
    if (const Json *strokes = j.get("strokes")) {
        for (const auto &sj : strokes->arr) {
            Stroke s;
            s.color = sj.str("color", "#2C2F36");
            s.width = static_cast<float>(sj.num("width", 2.2));
            s.brush = sj.str("brush", "pen");
            if (const Json *pts = sj.get("pts")) {
                for (size_t i = 0; i + 2 < pts->arr.size(); i += 3) {
                    Pt p;
                    p.x = static_cast<float>(pts->arr[i].n);
                    p.y = static_cast<float>(pts->arr[i + 1].n);
                    p.p = static_cast<float>(pts->arr[i + 2].n);
                    s.pts.push_back(p);
                }
            }
            m.strokes.push_back(s);
        }
    }
    e->kind = j.str("kind", "map");
    if (m.nodes.empty() && (e->kind == "map" || e->kind == "studyset")) {
        return false;
    }
    m.selection = m.nodes.empty() ? "" : m.nodes[0].id;
    e->m = m;
    return true;
}

// ---------------- 素材：模板 / 主题 ----------------

void buildFromTemplate(MotuEngine *e, const Json &jn, const std::string &parent)
{
    Node n;
    n.id = newId(e);
    n.title = jn.str("title", "节点");
    n.parent = parent;
    n.color = jn.str("color");
    const std::string id = n.id;
    e->m.nodes.push_back(n);
    if (!parent.empty()) {
        if (Node *p = findNode(e, parent)) {
            p->children.push_back(id);
        }
    }
    if (const Json *ch = jn.get("children")) {
        for (const auto &c : ch->arr) {
            buildFromTemplate(e, c, id);
        }
    }
}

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

void eraseAt(MotuEngine *e, float cx, float cy, float radius)
{
    std::vector<Stroke> keep;
    bool any = false;
    for (const auto &s : e->m.strokes) {
        bool hit = false;
        for (const auto &p : s.pts) {
            if (std::hypot(p.x - cx, p.y - cy) <= radius + s.width) {
                hit = true;
                break;
            }
        }
        if (hit) {
            any = true;
        } else {
            keep.push_back(s);
        }
    }
    if (any) {
        if (!e->erasedThisDrag) {
            snapshot(e);
            e->erasedThisDrag = true;
        }
        e->m.strokes = keep;
    }
}

void inkAdd(MotuEngine *e, float vx, float vy, float pressure)
{
    Pt p;
    toContent(e, vx, vy, p.x, p.y);
    p.p = pressure;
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

void inkEnd(MotuEngine *e, bool commit)
{
    if (commit && !e->cur.pts.empty()) {
        snapshot(e);
        e->m.strokes.push_back(e->cur);
        changed(e);
    }
    e->cur = Stroke();
    e->predicted.clear();
    e->drag = MotuEngine::Drag::None;
}

std::string onPointer(MotuEngine *e, const Json &j)
{
    const std::string phase = j.str("phase");
    const std::string device = j.str("tool", "unknown");
    const float x = static_cast<float>(j.num("x"));
    const float y = static_cast<float>(j.num("y"));
    const float pressure = static_cast<float>(j.num("pressure", 0.5));
    const int buttons = static_cast<int>(j.num("buttons", 1));
    if (phase == "down") {
        e->downX = e->lastX = x;
        e->downY = e->lastY = y;
        e->erasedThisDrag = false;
        const bool penLike = device == "pen" || device == "mouse";
        if (device == "eraser" || (penLike && e->tool == "eraser")) {
            e->drag = MotuEngine::Drag::Erase;
            float cx = 0, cy = 0;
            toContent(e, x, y, cx, cy);
            eraseAt(e, cx, cy, 8);
        } else if (device == "finger" || e->tool == "hand" || (buttons & 6) != 0 || device == "touchpad") {
            e->drag = MotuEngine::Drag::Tap;  // 移动超过阈值后变成平移
        } else if (penLike && e->tool == "pen") {
            inkBegin(e);
            inkAdd(e, x, y, pressure);
        } else {
            e->drag = MotuEngine::Drag::Tap;
        }
        return ok();
    }
    if (phase == "move") {
        if (e->drag == MotuEngine::Drag::Tap && std::hypot(x - e->downX, y - e->downY) > 6) {
            e->drag = MotuEngine::Drag::Pan;
        }
        if (e->drag == MotuEngine::Drag::Pan) {
            e->panX += x - e->lastX;
            e->panY += y - e->lastY;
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
            float cx = 0, cy = 0;
            toContent(e, x, y, cx, cy);
            eraseAt(e, cx, cy, 8);
        }
        e->lastX = x;
        e->lastY = y;
        return ok();
    }
    if (phase == "up" || phase == "cancel") {
        if (e->drag == MotuEngine::Drag::Ink) {
            // 导图上用笔轻点节点 = 选中，不留墨点
            const bool tap = std::hypot(x - e->downX, y - e->downY) < 3 && e->cur.pts.size() <= 3;
            const std::string hit = tap ? hitNode(e, x, y) : "";
            if (!hit.empty()) {
                inkEnd(e, false);
                e->m.selection = hit;
                ++e->rev;
            } else {
                inkEnd(e, phase == "up");
            }
        } else if (e->drag == MotuEngine::Drag::Tap && phase == "up") {
            const std::string hit = hitNode(e, x, y);
            e->m.selection = hit.empty() ? e->m.selection : hit;
            ++e->rev;
        } else if (e->drag == MotuEngine::Drag::Erase && e->erasedThisDrag) {
            changed(e);
        }
        e->drag = MotuEngine::Drag::None;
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
    Node *sel = findNode(e, "$selection");
    if (sel == nullptr || (e->kind != "map" && e->kind != "studyset")) {
        return ok();
    }
    if (key == "Tab") {
        snapshot(e);
        const std::string id = addChild(e, sel, "新节点", -1);
        changed(e);
        return "{\"ok\":true,\"node\":" + jsonQuote(id) + "}";
    }
    if (key == "Enter") {
        snapshot(e);
        Node *parent = sel->parent.empty() ? sel : findNode(e, sel->parent);
        int index = -1;
        if (!sel->parent.empty() && parent != nullptr) {
            for (size_t i = 0; i < parent->children.size(); ++i) {
                if (parent->children[i] == sel->id) {
                    index = static_cast<int>(i) + 1;
                }
            }
        }
        const std::string id = addChild(e, parent, "新节点", index);
        changed(e);
        return "{\"ok\":true,\"node\":" + jsonQuote(id) + "}";
    }
    if (key == " ") {
        if (!sel->children.empty()) {
            snapshot(e);
            sel->collapsed = !sel->collapsed;
            changed(e);
        }
        return ok();
    }
    if (key == "Delete" || key == "Backspace") {
        if (!sel->parent.empty()) {
            snapshot(e);
            deleteNode(e, sel->id);
            changed(e);
        }
        return ok();
    }
    Node *parent = sel->parent.empty() ? nullptr : findNode(e, sel->parent);
    if (key == "ArrowRight" && !sel->children.empty() && !sel->collapsed) {
        e->m.selection = sel->children[0];
    } else if (key == "ArrowLeft" && parent != nullptr) {
        e->m.selection = parent->id;
    } else if ((key == "ArrowUp" || key == "ArrowDown") && parent != nullptr) {
        auto &ch = parent->children;
        for (size_t i = 0; i < ch.size(); ++i) {
            if (ch[i] == sel->id) {
                if (key == "ArrowUp" && i > 0) {
                    e->m.selection = ch[i - 1];
                } else if (key == "ArrowDown" && i + 1 < ch.size()) {
                    e->m.selection = ch[i + 1];
                }
                break;
            }
        }
    }
    ++e->rev;
    return ok();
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
            u.type = Json::Type::Object;
            u.obj.emplace_back("cmd", Json());
            u.obj.back().second.type = Json::Type::String;
            u.obj.back().second.s = "undo";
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
        return ok();
    }
    if (cmd == "new_note") {
        e->kind = j.str("kind", "map");
        resetMap(e, j.str("title"));
        if (e->kind != "map" && e->kind != "studyset") {
            e->m.nodes.clear();
            e->m.selection.clear();
        }
        changed(e);
        return ok();
    }
    if (cmd == "undo" || cmd == "redo") {
        auto &from = cmd == "undo" ? e->undo : e->redo;
        auto &to = cmd == "undo" ? e->redo : e->undo;
        if (from.empty()) {
            return fail("nothing to " + cmd, -3);
        }
        to.push_back(e->m);
        e->m = from.back();
        from.pop_back();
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
        e->viewInit = false;
        return ok();
    }
    if (cmd == "set_layout") {
        return ok();
    }
    // ---- 模型命令（都需要导图） ----
    if (e->kind != "map" && e->kind != "studyset") {
        return fail("当前笔记类型不支持 " + cmd, -5);
    }
    if (cmd == "add_child" || cmd == "add_sibling") {
        const bool child = cmd == "add_child";
        Node *ref = findNode(e, j.str(child ? "parent" : "node", "$selection"));
        if (ref == nullptr) {
            return fail("node not found", -4);
        }
        snapshot(e);
        std::string id;
        if (child || ref->parent.empty()) {
            id = addChild(e, ref, j.str("title"), -1);
        } else {
            const std::string refId = ref->id;
            Node *parent = findNode(e, ref->parent);
            int index = -1;
            for (size_t i = 0; i < parent->children.size(); ++i) {
                if (parent->children[i] == refId) {
                    index = static_cast<int>(i) + 1;
                }
            }
            id = addChild(e, parent, j.str("title"), index);
        }
        changed(e);
        return "{\"ok\":true,\"node\":" + jsonQuote(id) + "}";
    }
    Node *n = findNode(e, j.str("node", "$selection"));
    if (cmd == "select") {
        const Json *nj = j.get("node");
        if (nj == nullptr || nj->isNull()) {
            e->m.selection.clear();
        } else if (n != nullptr) {
            e->m.selection = n->id;
        }
        ++e->rev;
        return ok();
    }
    if (n == nullptr) {
        return fail("node not found", -4);
    }
    if (cmd == "set_title") {
        snapshot(e);
        n->title = j.str("title");
        changed(e);
        return ok();
    }
    if (cmd == "set_collapsed" || cmd == "toggle_collapsed") {
        snapshot(e);
        n->collapsed = cmd == "toggle_collapsed" ? !n->collapsed : j.boolean("collapsed");
        changed(e);
        return ok();
    }
    if (cmd == "delete_node") {
        if (n->parent.empty()) {
            return fail("不能删除根节点", -3);
        }
        snapshot(e);
        deleteNode(e, n->id);
        changed(e);
        return ok();
    }
    if (cmd == "move_node") {
        const std::string nodeId = n->id;
        const std::string oldParent = n->parent;
        Node *np = findNode(e, j.str("new_parent"));
        if (np == nullptr || oldParent.empty()) {
            return fail("bad move", -3);
        }
        std::vector<std::string> sub;
        collectSubtree(e, nodeId, sub);
        for (const auto &s : sub) {
            if (s == np->id) {
                return fail("不能移到自己的子树里", -3);
            }
        }
        snapshot(e);
        const std::string npId = np->id;
        if (Node *op = findNode(e, oldParent)) {
            auto &ch = op->children;
            for (size_t i = 0; i < ch.size(); ++i) {
                if (ch[i] == nodeId) {
                    ch.erase(ch.begin() + static_cast<long>(i));
                    break;
                }
            }
        }
        Node *target = findNode(e, npId);
        const int index = static_cast<int>(j.num("index", -1));
        auto &ch = target->children;
        if (index < 0 || index > static_cast<int>(ch.size())) {
            ch.push_back(nodeId);
        } else {
            ch.insert(ch.begin() + index, nodeId);
        }
        findNode(e, nodeId)->parent = npId;
        changed(e);
        return ok();
    }
    return fail("unknown cmd: " + cmd, -2);
}

// ---------------- 绘制 ----------------

void drawPaper(MotuEngine *e, motu::Raster &r, float scale)
{
    const Rgba line = e->theme.dark ? motu::rgbaFromHex("#273049", {}) : motu::rgbaFromHex("#E2E8F0", {});
    const std::string &p = e->paper;
    float gap = 0;
    if (p.rfind("ruled-7mm", 0) == 0) {
        gap = 26;
    } else if (p.rfind("ruled-8mm", 0) == 0) {
        gap = 30;
    } else if (p.rfind("grid-5mm", 0) == 0 || p.rfind("dots-5mm", 0) == 0) {
        gap = 19;
    }
    if (gap <= 0) {
        return;
    }
    const float g = gap * e->zoom * scale;
    const float oy = std::fmod(e->panY * scale, g);
    const float ox = std::fmod(e->panX * scale, g);
    if (p.rfind("dots", 0) == 0) {
        for (float y = oy; y < r.height(); y += g) {
            for (float x = ox; x < r.width(); x += g) {
                r.fillCircle(x, y, 1.2f * scale, line);
            }
        }
        return;
    }
    for (float y = oy; y < r.height(); y += g) {
        r.segment(0, y, static_cast<float>(r.width()), y, scale, scale, line);
    }
    if (p.rfind("grid", 0) == 0) {
        for (float x = ox; x < r.width(); x += g) {
            r.segment(x, 0, x, static_cast<float>(r.height()), scale, scale, line);
        }
    }
}

void drawStroke(motu::Raster &r, const std::vector<Pt> &pts, const Stroke &s, float zoom, float panX, float panY,
                float scale, float alphaMul)
{
    Rgba c = motu::rgbaFromHex(s.color.c_str(), motu::rgbaFromHex("#2C2F36", {}));
    float base = s.width * zoom * scale;
    if (s.brush == "highlighter") {
        c.a *= 0.35f;
        base = std::max(base, 10 * zoom * scale);
    }
    c.a *= alphaMul;
    auto w = [&](float p) -> float {
        if (s.brush == "pen") {
            return base * (0.45f + 1.1f * p);
        }
        if (s.brush == "pencil") {
            return base * (0.7f + 0.5f * p);
        }
        return base;
    };
    auto vx = [&](const Pt &p) { return (p.x * zoom + panX) * scale; };
    auto vy = [&](const Pt &p) { return (p.y * zoom + panY) * scale; };
    if (pts.size() == 1) {
        r.fillCircle(vx(pts[0]), vy(pts[0]), w(pts[0].p) / 2, c);
        return;
    }
    for (size_t i = 1; i < pts.size(); ++i) {
        r.segment(vx(pts[i - 1]), vy(pts[i - 1]), vx(pts[i]), vy(pts[i]), w(pts[i - 1].p), w(pts[i].p), c);
    }
}

void drawMap(MotuEngine *e, motu::Raster &r, float scale, uint8_t *buf, uint32_t width, uint32_t height)
{
    layout(e);
    const float z = e->zoom;
    auto X = [&](float cx) { return (cx * z + e->panX) * scale; };
    auto Y = [&](float cy) { return (cy * z + e->panY) * scale; };
    // 连线
    for (const auto &n : e->m.nodes) {
        if (n.parent.empty()) {
            continue;
        }
        auto it = e->boxes.find(n.id);
        auto ip = e->boxes.find(n.parent);
        if (it == e->boxes.end() || ip == e->boxes.end()) {
            continue;
        }
        const Box &b = it->second, &p = ip->second;
        const float x0 = X(p.x + p.w), y0 = Y(p.y + p.h / 2), x3 = X(b.x), y3 = Y(b.y + b.h / 2);
        const float mx = (x0 + x3) / 2;
        const float lw = (b.depth == 1 ? 3.0f : (b.depth == 2 ? 2.0f : 1.5f)) * z * scale;
        r.cubic(x0, y0, mx, y0, mx, y3, x3, y3, lw, branchColor(e, n, b.branch));
    }
    // 节点
    for (const auto &n : e->m.nodes) {
        auto it = e->boxes.find(n.id);
        if (it == e->boxes.end()) {
            continue;
        }
        const Box &b = it->second;
        const float x = X(b.x), y = Y(b.y), w = b.w * z * scale, h = b.h * z * scale;
        if (x > r.width() || y > r.height() || x + w < 0 || y + h < 0) {
            continue;
        }
        const bool sel = n.id == e->m.selection;
        const Rgba bc = branchColor(e, n, b.branch);
        const float rad = (b.depth == 0 ? 20.0f : 14.0f) * z * scale;
        if (sel) {
            r.strokeRoundRect(x - 3 * scale, y - 3 * scale, w + 6 * scale, h + 6 * scale, rad + 3 * scale,
                              4 * z * scale, motu::withAlpha(e->theme.selection, 0.25f));
        }
        Rgba textColor = e->theme.nodeText;
        if (b.depth == 0) {
            r.fillRoundRect(x, y, w, h, rad, e->theme.rootFill);
            textColor = e->theme.rootText;
        } else {
            r.fillRoundRect(x, y, w, h, rad, e->theme.nodeFill);
            r.strokeRoundRect(x, y, w, h, rad, 1 * z * scale, motu::withAlpha(bc, 0.55f));
            r.fillRoundRect(x + 1.5f * z * scale, y + 8 * z * scale, 3 * z * scale, h - 16 * z * scale, 1.5f * z * scale, bc);
        }
        if (sel) {
            r.strokeRoundRect(x, y, w, h, rad, 2 * z * scale, e->theme.selection);
        }
        // 标题：真机上用系统字体；否则画文字条
        const float fs = b.fontSize * z * scale;
        const float tx = x + (b.depth == 0 ? 20 : 17) * z * scale;
        const float tw = textWidth(n.title, b.fontSize) * z * scale;
        if (!motu::stubDrawText(buf, width, height, n.title, tx, y + h / 2, fs, textColor, b.depth <= 1)) {
            r.fillRoundRect(tx, y + h / 2 - fs * 0.28f, tw, fs * 0.56f, fs * 0.28f, motu::withAlpha(textColor, 0.45f));
        }
        if (n.collapsed && !n.children.empty()) {
            r.fillCircle(x + w + 8 * z * scale, y + h / 2, 6 * z * scale, bc);
        }
    }
}

}  // namespace

// ======================= C ABI =======================

extern "C" {

MotuEngine *motu_engine_new(const char *assets_root_utf8)
{
    auto *e = new MotuEngine();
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
    if (!e->viewInit) {
        e->zoom = 1;
        e->panX = (e->kind == "map" || e->kind == "studyset") ? 48 : 0;
        e->panY = (e->kind == "map" || e->kind == "studyset") ? e->viewH / 2 : 0;
        e->viewInit = true;
    }
    motu::Raster r(out_buf, static_cast<int>(width), static_cast<int>(height));
    const bool isMap = e->kind == "map" || e->kind == "studyset";
    r.clear(isMap ? e->theme.canvas : (e->theme.dark ? motu::rgbaFromHex("#171C28", {}) : motu::rgbaFromHex("#FFFFFF", {})));
    if (isMap && e->theme.dot.a > 0) {
        const float g = e->theme.dotGap * e->zoom * scale;
        if (g >= 8) {
            const float ox = std::fmod(e->panX * scale, g), oy = std::fmod(e->panY * scale, g);
            for (float y = oy < 0 ? oy + g : oy; y < height; y += g) {
                for (float x = ox < 0 ? ox + g : ox; x < width; x += g) {
                    r.fillCircle(x, y, 1.2f * scale, e->theme.dot);
                }
            }
        }
    } else if (!isMap) {
        drawPaper(e, r, scale);
    }
    if (isMap) {
        drawMap(e, r, scale, out_buf, width, height);
    }
    for (const auto &s : e->m.strokes) {
        drawStroke(r, s.pts, s, e->zoom, e->panX, e->panY, scale, 1);
    }
    if (e->drag == MotuEngine::Drag::Ink) {
        drawStroke(r, e->cur.pts, e->cur, e->zoom, e->panX, e->panY, scale, 1);
        if (!e->predicted.empty() && !e->cur.pts.empty()) {
            std::vector<Pt> pr;
            pr.push_back(e->cur.pts.back());
            pr.insert(pr.end(), e->predicted.begin(), e->predicted.end());
            drawStroke(r, pr, e->cur, e->zoom, e->panX, e->panY, scale, 0.5f);
        }
    }
    return 0;
}

char *motu_engine_hit_test(MotuEngine *e, float x, float y)
{
    if (e == nullptr) {
        return nullptr;
    }
    const std::string id = hitNode(e, x, y);
    return id.empty() ? nullptr : dupStr(id);
}

char *motu_engine_get_state_json(MotuEngine *e)
{
    if (e == nullptr) {
        return nullptr;
    }
    std::string o = "{\"kind\":" + jsonQuote(e->kind) + ",\"engine\":\"stub\",\"rev\":" + std::to_string(e->rev) +
                     ",\"title\":" + jsonQuote(e->m.nodes.empty() ? "" : e->m.nodes[0].title) +
                     ",\"can_undo\":" + (e->undo.empty() ? "false" : "true") +
                     ",\"can_redo\":" + (e->redo.empty() ? "false" : "true") +
                     ",\"selection\":" + (e->m.selection.empty() ? "null" : jsonQuote(e->m.selection)) +
                     ",\"tool\":" + jsonQuote(e->tool) + ",\"theme\":" + jsonQuote(e->theme.id) +
                     ",\"writing\":" + (e->drag == MotuEngine::Drag::Ink ? "true" : "false") + ",\"viewport\":{\"pan_x\":" +
                     std::to_string(e->panX) + ",\"pan_y\":" + std::to_string(e->panY) + ",\"zoom\":" + std::to_string(e->zoom) +
                     "},\"stroke_count\":" + std::to_string(e->m.strokes.size()) + ",\"nodes\":[";
    layout(e);
    for (size_t i = 0; i < e->m.nodes.size(); ++i) {
        const Node &n = e->m.nodes[i];
        o += (i ? "," : "");
        o += "{\"id\":" + jsonQuote(n.id) + ",\"parent\":" + (n.parent.empty() ? "null" : jsonQuote(n.parent)) +
             ",\"title\":" + jsonQuote(n.title) + ",\"collapsed\":" + (n.collapsed ? "true" : "false");
        auto it = e->boxes.find(n.id);
        if (it != e->boxes.end()) {
            // 视图逻辑坐标（提议字段：外壳据此放标题编辑框、做命中缓存）
            const Box &b = it->second;
            char buf[128];
            snprintf(buf, sizeof(buf), ",\"rect\":[%.1f,%.1f,%.1f,%.1f]", b.x * e->zoom + e->panX, b.y * e->zoom + e->panY,
                     b.w * e->zoom, b.h * e->zoom);
            o += buf;
        }
        o += "}";
    }
    return dupStr(o + "]}");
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
    e->undo.clear();
    e->redo.clear();
    buildFromTemplate(e, *root, "");
    if (title_utf8 != nullptr && title_utf8[0] != '\0' && !e->m.nodes.empty()) {
        e->m.nodes[0].title = title_utf8;
    }
    e->m.selection = e->m.nodes.empty() ? "" : e->m.nodes[0].id;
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

}  // extern "C"
