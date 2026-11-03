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
    /** 附着的节点（PRD X10：节点移动笔迹跟随）；非空时 pts 是相对该节点框左上角的坐标 */
    std::string node;
};

struct Model {
    std::vector<Node> nodes;
    std::vector<Stroke> strokes;
    std::string selection;
    int nextId = 1;
    /** 导图在画布上的位置（中心主题左缘中点，内容坐标）：导图是画布上的一个元素，拖中心主题整体移动 */
    float originX = 0, originY = 0;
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
    enum class Drag { None, Ink, Pan, Erase, Tap, NodeCandidate, NodeDrag, MoveMap, Lasso, MoveSel, Mini } drag = Drag::None;
    Stroke cur;
    std::string dragNode, dropTarget;
    float dragVX = 0, dragVY = 0;          // 拖节点时指针位置（视图逻辑坐标）
    std::vector<Pt> lasso;                 // 套索路径（内容坐标）
    std::vector<size_t> selStrokes;        // 套索选中的笔迹下标
    bool focusMode = false;                // 聚焦模式：非当前分支 20% 透明（设计规范 5.2）
    int selRev = 0;                        // 用户点选节点的次数（外壳据此弹出节点操作气泡，同一节点再点也算）
    bool minimap = true;                   // 缩略图（组件规范 Minimap：160×110，视口矩形 accent 描边）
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
    std::vector<Stroke> inks;
    for (const auto &st : e->m.strokes) {
        bool dead = false;
        for (const auto &d : doomed) {
            if (st.node == d) {
                dead = true;
                break;
            }
        }
        if (!dead) {
            inks.push_back(st);
        }
    }
    e->m.strokes = inks;
    e->selStrokes.clear();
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
    place(e, root, e->m.originX, e->m.originY - subtreeH(e, root, 0) / 2, 0, -1);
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
    std::string o = "{\"kind\":" + jsonQuote(e->kind) + ",\"nextId\":" + std::to_string(e->m.nextId) +
                    ",\"originX\":" + std::to_string(e->m.originX) + ",\"originY\":" + std::to_string(e->m.originY) +
                    ",\"nodes\":[";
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
    m.originX = static_cast<float>(j.num("originX", 0));
    m.originY = static_cast<float>(j.num("originY", 0));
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

/** 附着笔迹的偏移（节点框左上角，内容坐标）；未附着为 0 */
bool strokeOrigin(MotuEngine *e, const Stroke &st, float &ox, float &oy)
{
    ox = oy = 0;
    if (st.node.empty()) {
        return true;
    }
    auto it = e->boxes.find(st.node);
    if (it == e->boxes.end()) {
        return false;  // 附着的节点被折叠隐藏
    }
    ox = it->second.x;
    oy = it->second.y;
    return true;
}

void eraseAt(MotuEngine *e, float cx, float cy, float radius)
{
    layout(e);
    std::vector<Stroke> keep;
    bool any = false;
    for (const auto &st : e->m.strokes) {
        float ox = 0, oy = 0;
        bool hit = false;
        if (!strokeOrigin(e, st, ox, oy)) {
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

/** 写在导图上的笔迹附着到最近的节点（笔迹中心落在节点框外扩 16 以内） */
void attachToNode(MotuEngine *e, Stroke &st)
{
    if ((e->kind != "map" && e->kind != "studyset") || st.pts.empty()) {
        return;
    }
    layout(e);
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
    for (const auto &kv : e->boxes) {
        const Box &b = kv.second;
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
    const Box &b = e->boxes[best];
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
    layout(e);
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
std::string hitCollapse(MotuEngine *e, float vx, float vy)
{
    layout(e);
    float cx = 0, cy = 0;
    toContent(e, vx, vy, cx, cy);
    for (const auto &n : e->m.nodes) {
        if (n.children.empty()) {
            continue;
        }
        auto it = e->boxes.find(n.id);
        if (it == e->boxes.end()) {
            continue;
        }
        const Box &b = it->second;
        if (std::hypot(cx - (b.x + b.w + 9), cy - (b.y + b.h / 2)) <= 11) {
            return n.id;
        }
    }
    return "";
}

/** 缩略图在视图里的位置（逻辑坐标，右下角 160×110） */
bool minimapRect(MotuEngine *e, float &x, float &y, float &w, float &h)
{
    if (!e->minimap || (e->kind != "map" && e->kind != "studyset") || e->viewW < 360 || e->viewH < 300) {
        return false;
    }
    w = 160;
    h = 110;
    x = e->viewW - w - 16;
    y = e->viewH - h - 16;
    return true;
}

/** 导图内容的包围盒（内容坐标） */
bool contentBounds(MotuEngine *e, float &x0, float &y0, float &x1, float &y1)
{
    layout(e);
    bool any = false;
    for (const auto &kv : e->boxes) {
        const Box &b = kv.second;
        if (!any) {
            x0 = b.x;
            y0 = b.y;
            x1 = b.x + b.w;
            y1 = b.y + b.h;
            any = true;
        }
        x0 = std::min(x0, b.x);
        y0 = std::min(y0, b.y);
        x1 = std::max(x1, b.x + b.w);
        y1 = std::max(y1, b.y + b.h);
    }
    return any;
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

bool inSubtree(MotuEngine *e, const std::string &root, const std::string &id)
{
    std::vector<std::string> sub;
    collectSubtree(e, root, sub);
    for (const auto &x : sub) {
        if (x == id) {
            return true;
        }
    }
    return false;
}

std::string onPointer(MotuEngine *e, const Json &j)
{
    const std::string phase = j.str("phase");
    const std::string device = j.str("tool", "unknown");
    const float x = static_cast<float>(j.num("x"));
    const float y = static_cast<float>(j.num("y"));
    const float pressure = static_cast<float>(j.num("pressure", 0.5));
    const int buttons = static_cast<int>(j.num("buttons", 1));
    const bool isMap = e->kind == "map" || e->kind == "studyset";
    if (phase == "down") {
        e->downX = e->lastX = x;
        e->downY = e->lastY = y;
        e->erasedThisDrag = false;
        const bool penLike = device == "pen" || device == "mouse";
        float cx = 0, cy = 0;
        toContent(e, x, y, cx, cy);
        MiniMap mm;
        if (isMap && miniMap(e, mm) && x >= mm.x && y >= mm.y && x <= mm.x + mm.w && y <= mm.y + mm.h) {
            e->drag = MotuEngine::Drag::Mini;  // 缩略图：点按 / 拖动定位
            miniNavigate(e, x, y);
        } else if (device == "eraser" || (penLike && e->tool == "eraser")) {
            e->drag = MotuEngine::Drag::Erase;
            eraseAt(e, cx, cy, 8);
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
        } else if (isMap && (device == "finger" || (penLike && e->tool == "hand") || (device == "mouse" && e->tool != "pen")) && !hitNode(e, x, y).empty()) {
            e->drag = MotuEngine::Drag::NodeCandidate;  // 按在节点上：点按选中 / 拖动换父节点
            e->dragNode = hitNode(e, x, y);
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
        const float d = std::hypot(x - e->downX, y - e->downY);
        if (e->drag == MotuEngine::Drag::Tap && d > 6) {
            e->drag = MotuEngine::Drag::Pan;
        }
        if (e->drag == MotuEngine::Drag::NodeCandidate && d > 6 && !e->dragNode.empty()) {
            if (findNode(e, e->dragNode)->parent.empty()) {
                snapshot(e);
                e->drag = MotuEngine::Drag::MoveMap;  // 拖中心主题：整张导图作为一个元素移动
            } else {
                e->drag = MotuEngine::Drag::NodeDrag;
            }
        }
        if (e->drag == MotuEngine::Drag::MoveMap) {
            e->m.originX += (x - e->lastX) / e->zoom;
            e->m.originY += (y - e->lastY) / e->zoom;
            ++e->rev;
        }
        if (e->drag == MotuEngine::Drag::Pan) {
            e->panX += x - e->lastX;
            e->panY += y - e->lastY;
        } else if (e->drag == MotuEngine::Drag::NodeDrag) {
            e->dragVX = x;
            e->dragVY = y;
            const std::string t = hitNode(e, x, y);
            e->dropTarget = (!t.empty() && !inSubtree(e, e->dragNode, t)) ? t : "";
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
        } else if (e->drag == MotuEngine::Drag::Mini) {
            miniNavigate(e, x, y);
        } else if (e->drag == MotuEngine::Drag::Lasso) {
            Pt p;
            toContent(e, x, y, p.x, p.y);
            e->lasso.push_back(p);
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
            // 导图上用笔轻点节点 = 选中，不留墨点；轻点折叠按钮 = 折叠 / 展开
            const bool tap = std::hypot(x - e->downX, y - e->downY) < 3 && e->cur.pts.size() <= 3;
            const std::string fold = tap && isMap ? hitCollapse(e, x, y) : "";
            const std::string hit = tap && isMap ? hitNode(e, x, y) : "";
            if (!fold.empty()) {
                inkEnd(e, false);
                snapshot(e);
                findNode(e, fold)->collapsed = !findNode(e, fold)->collapsed;
                changed(e);
            } else if (!hit.empty()) {
                inkEnd(e, false);
                e->m.selection = hit;
                ++e->selRev;
                ++e->rev;
            } else {
                inkEnd(e, up);
            }
        } else if (drag == MotuEngine::Drag::MoveMap) {
            changed(e);
            e->dragNode.clear();
        } else if (drag == MotuEngine::Drag::NodeDrag) {
            if (up && !e->dropTarget.empty()) {
                // 拖到另一个节点上：换父节点（PRD 4.2）
                snapshot(e);
                const std::string nodeId = e->dragNode;
                Node *n = findNode(e, nodeId);
                if (Node *op = findNode(e, n->parent)) {
                    auto &ch = op->children;
                    for (size_t i = 0; i < ch.size(); ++i) {
                        if (ch[i] == nodeId) {
                            ch.erase(ch.begin() + static_cast<long>(i));
                            break;
                        }
                    }
                }
                Node *target = findNode(e, e->dropTarget);
                target->children.push_back(nodeId);
                target->collapsed = false;
                findNode(e, nodeId)->parent = target->id;
                e->m.selection = nodeId;
                changed(e);
            }
            e->dragNode.clear();
            e->dropTarget.clear();
        } else if (drag == MotuEngine::Drag::Mini) {
            miniNavigate(e, x, y);
        } else if ((drag == MotuEngine::Drag::Tap || drag == MotuEngine::Drag::NodeCandidate) && up) {
            const std::string fold = isMap ? hitCollapse(e, x, y) : "";
            if (!fold.empty()) {
                snapshot(e);
                findNode(e, fold)->collapsed = !findNode(e, fold)->collapsed;
                changed(e);
            } else {
                const std::string hit = isMap ? hitNode(e, x, y) : "";
                e->m.selection = hit;  // 点空白取消选中（节点操作气泡随之收起）
                e->selStrokes.clear();
                ++e->selRev;
                ++e->rev;
            }
            e->dragNode.clear();
        } else if (drag == MotuEngine::Drag::Erase && e->erasedThisDrag) {
            changed(e);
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
    if ((key == "Delete" || key == "Backspace") && !e->selStrokes.empty()) {
        snapshot(e);
        std::vector<Stroke> keep;
        for (size_t i = 0; i < e->m.strokes.size(); ++i) {
            bool chosen = false;
            for (size_t idx : e->selStrokes) {
                if (idx == i) {
                    chosen = true;
                }
            }
            if (!chosen) {
                keep.push_back(e->m.strokes[i]);
            }
        }
        e->m.strokes = keep;
        e->selStrokes.clear();
        changed(e);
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
        ++e->rev;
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
        e->selStrokes.clear();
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
    if (cmd == "focus") {
        // 视口居中到节点（默认当前选中）
        layout(e);
        Node *n = findNode(e, j.str("node", "$selection"));
        if (n == nullptr || e->boxes.find(n->id) == e->boxes.end()) {
            return fail("node not found", -4);
        }
        const Box &b = e->boxes[n->id];
        e->panX = e->viewW / 2 - (b.x + b.w / 2) * e->zoom;
        e->panY = e->viewH / 2 - (b.y + b.h / 2) * e->zoom;
        e->viewInit = true;
        ++e->rev;
        return ok();
    }
    if (cmd == "set_focus_mode") {
        e->focusMode = j.boolean("on", !e->focusMode);
        ++e->rev;
        return ok();
    }
    if (cmd == "set_minimap") {
        e->minimap = j.boolean("on", !e->minimap);
        ++e->rev;
        return ok();
    }
    if (cmd == "delete_selection") {
        Json k;
        motu::parseJson(R"({"phase":"down","key":"Delete"})", k);
        return onKey(e, k);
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
    std::vector<float> xy(pts.size() * 2), ws(pts.size());
    for (size_t i = 0; i < pts.size(); ++i) {
        xy[i * 2] = (pts[i].x * zoom + panX) * scale;
        xy[i * 2 + 1] = (pts[i].y * zoom + panY) * scale;
        ws[i] = w(pts[i].p);
    }
    r.polyline(xy.data(), ws.data(), pts.size(), c);
}

/** 聚焦模式下当前分支（选中节点的祖先 + 子树）之外的节点透明度 20%；拖动中的子树 35% */
float nodeAlpha(MotuEngine *e, const std::string &id)
{
    if (!e->dragNode.empty() && e->drag == MotuEngine::Drag::NodeDrag && inSubtree(e, e->dragNode, id)) {
        return 0.35f;
    }
    if (!e->focusMode || e->m.selection.empty()) {
        return 1;
    }
    Node *sel = findNode(e, e->m.selection);
    if (sel == nullptr || sel->parent.empty()) {
        return 1;  // 选中中心主题：全图都是当前分支
    }
    if (inSubtree(e, sel->id, id)) {
        return 1;
    }
    for (Node *a = findNode(e, sel->parent); a != nullptr; a = a->parent.empty() ? nullptr : findNode(e, a->parent)) {
        if (a->id == id) {
            return 1;
        }
    }
    return 0.2f;
}

void drawNode(MotuEngine *e, motu::Raster &r, const Node &n, const Box &b, float x, float y, float scale, float alpha,
              uint8_t *buf, uint32_t width, uint32_t height)
{
    const float z = e->zoom;
    const float w = b.w * z * scale, h = b.h * z * scale;
    const bool sel = n.id == e->m.selection;
    const Rgba bc = motu::withAlpha(branchColor(e, n, b.branch), alpha);
    const float rad = (b.depth == 0 ? 20.0f : 14.0f) * z * scale;
    if (sel) {
        r.strokeRoundRect(x - 3 * scale, y - 3 * scale, w + 6 * scale, h + 6 * scale, rad + 3 * scale, 4 * z * scale,
                          motu::withAlpha(e->theme.selection, 0.25f * alpha));
    }
    Rgba textColor = motu::withAlpha(e->theme.nodeText, alpha);
    if (b.depth == 0) {
        r.fillRoundRect(x, y, w, h, rad, motu::withAlpha(e->theme.rootFill, alpha));
        textColor = motu::withAlpha(e->theme.rootText, alpha);
    } else {
        r.fillRoundRect(x, y, w, h, rad, motu::withAlpha(e->theme.nodeFill, alpha));
        r.strokeRoundRect(x, y, w, h, rad, 1 * z * scale, motu::withAlpha(bc, 0.55f));
        r.fillRoundRect(x + 1.5f * z * scale, y + 8 * z * scale, 3 * z * scale, h - 16 * z * scale, 1.5f * z * scale, bc);
    }
    if (sel) {
        r.strokeRoundRect(x, y, w, h, rad, 2 * z * scale, motu::withAlpha(e->theme.selection, alpha));
    }
    // 标题：真机上用系统字体；否则画文字条
    const float fs = b.fontSize * z * scale;
    const float tx = x + (b.depth == 0 ? 20 : 17) * z * scale;
    const float tw = textWidth(n.title, b.fontSize) * z * scale;
    if (!motu::stubDrawText(buf, width, height, n.title, tx, y + h / 2, fs, textColor, b.depth <= 1)) {
        r.fillRoundRect(tx, y + h / 2 - fs * 0.28f, tw, fs * 0.56f, fs * 0.28f, motu::withAlpha(textColor, 0.45f));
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
        r.cubic(x0, y0, mx, y0, mx, y3, x3, y3, lw, motu::withAlpha(branchColor(e, n, b.branch), nodeAlpha(e, n.id)));
    }
    // 节点
    for (const auto &n : e->m.nodes) {
        auto it = e->boxes.find(n.id);
        if (it == e->boxes.end()) {
            continue;
        }
        const Box &b = it->second;
        const float x = X(b.x), y = Y(b.y), w = b.w * z * scale, h = b.h * z * scale;
        if (x > r.width() || y > r.height() || x + w + 20 * scale < 0 || y + h < 0) {
            continue;
        }
        const float alpha = nodeAlpha(e, n.id);
        drawNode(e, r, n, b, x, y, scale, alpha, buf, width, height);
        if (n.id == e->dropTarget) {
            // 拖放目标：accent 粗描边
            const float rad = (b.depth == 0 ? 20.0f : 14.0f) * z * scale;
            r.strokeRoundRect(x - 4 * scale, y - 4 * scale, w + 8 * scale, h + 8 * scale, rad + 4 * scale, 3 * scale,
                              e->theme.selection);
        }
        // 折叠 / 展开按钮：折叠时实心圆 + 子节点数；选中且展开时空心圆 + 减号
        if (!n.children.empty()) {
            const Rgba bc = motu::withAlpha(branchColor(e, n, b.branch), alpha);
            const float cx = x + w + 9 * z * scale, cy = y + h / 2;
            if (n.collapsed) {
                r.fillCircle(cx, cy, 8 * z * scale, bc);
                const std::string cnt = std::to_string(n.children.size());
                const float fs = 10 * z * scale;
                if (!motu::stubDrawText(buf, width, height, cnt, cx - fs * 0.3f * static_cast<float>(cnt.size()), cy, fs,
                                        motu::rgbaFromHex("#FFFFFF", {}), true)) {
                    r.fillCircle(cx, cy, 2.5f * z * scale, motu::rgbaFromHex("#FFFFFF", {}));
                }
            } else if (n.id == e->m.selection && !n.parent.empty()) {
                r.fillCircle(cx, cy, 7 * z * scale, e->theme.nodeFill);
                r.strokeRoundRect(cx - 7 * z * scale, cy - 7 * z * scale, 14 * z * scale, 14 * z * scale, 7 * z * scale,
                                  1.2f * z * scale, bc);
                r.segment(cx - 3.5f * z * scale, cy, cx + 3.5f * z * scale, cy, 1.5f * z * scale, 1.5f * z * scale, bc);
            }
        }
    }
    // 拖动中的节点：跟手的半透明副本
    if (e->drag == MotuEngine::Drag::NodeDrag && !e->dragNode.empty()) {
        Node *n = findNode(e, e->dragNode);
        auto it = e->boxes.find(e->dragNode);
        if (n != nullptr && it != e->boxes.end()) {
            const Box &b = it->second;
            const float gx = (e->dragVX - 12) * scale, gy = e->dragVY * scale - b.h * z * scale / 2;
            drawNode(e, r, *n, b, gx, gy, scale, 0.85f, buf, width, height);
        }
    }
}

/** 套索路径、笔迹选区框 */
void drawSelection(MotuEngine *e, motu::Raster &r, float scale)
{
    const Rgba ac = e->theme.selection;
    auto X = [&](float cx) { return (cx * e->zoom + e->panX) * scale; };
    auto Y = [&](float cy) { return (cy * e->zoom + e->panY) * scale; };
    if (e->drag == MotuEngine::Drag::Lasso && e->lasso.size() > 1) {
        for (size_t i = 1; i < e->lasso.size(); ++i) {
            r.segment(X(e->lasso[i - 1].x), Y(e->lasso[i - 1].y), X(e->lasso[i].x), Y(e->lasso[i].y), 1.5f * scale,
                      1.5f * scale, ac);
        }
        r.segment(X(e->lasso.back().x), Y(e->lasso.back().y), X(e->lasso[0].x), Y(e->lasso[0].y), 1.0f * scale,
                  1.0f * scale, motu::withAlpha(ac, 0.4f));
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

/** 缩略图：面板 + 节点色块 + 当前视口（accent 描边） */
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
    for (const auto &n : e->m.nodes) {
        auto it = e->boxes.find(n.id);
        if (it == e->boxes.end()) {
            continue;
        }
        const Box &b = it->second;
        const Rgba c = b.depth == 0 ? e->theme.rootFill : motu::withAlpha(branchColor(e, n, b.branch), 0.75f);
        const float bw = std::max(2.0f, b.w * m.s), bh = std::max(1.5f, b.h * m.s);
        r.fillRoundRect((b.x * m.s + m.ox) * S, (b.y * m.s + m.oy) * S, bw * S, bh * S, std::min(bh / 2, 2.0f) * S, c);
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
        float ox = 0, oy = 0;
        if (!strokeOrigin(e, s, ox, oy)) {
            continue;
        }
        const float alpha = isMap && !s.node.empty() ? nodeAlpha(e, s.node) : (e->focusMode && isMap ? 0.2f : 1.0f);
        drawStroke(r, s.pts, s, e->zoom, e->panX + ox * e->zoom, e->panY + oy * e->zoom, scale, alpha);
    }
    drawSelection(e, r, scale);
    if (e->drag == MotuEngine::Drag::Ink) {
        drawStroke(r, e->cur.pts, e->cur, e->zoom, e->panX, e->panY, scale, 1);
        if (!e->predicted.empty() && !e->cur.pts.empty()) {
            std::vector<Pt> pr;
            pr.push_back(e->cur.pts.back());
            pr.insert(pr.end(), e->predicted.begin(), e->predicted.end());
            drawStroke(r, pr, e->cur, e->zoom, e->panX, e->panY, scale, 0.5f);
        }
    }
    if (isMap) {
        drawMinimap(e, r, scale);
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
                     ",\"sel_rev\":" + std::to_string(e->selRev) +
                     ",\"root\":" + jsonQuote(e->m.nodes.empty() ? "" : e->m.nodes[0].id) +
                     ",\"tool\":" + jsonQuote(e->tool) + ",\"theme\":" + jsonQuote(e->theme.id) +
                     ",\"writing\":" + (e->drag == MotuEngine::Drag::Ink ? "true" : "false") + ",\"viewport\":{\"pan_x\":" +
                     std::to_string(e->panX) + ",\"pan_y\":" + std::to_string(e->panY) + ",\"zoom\":" + std::to_string(e->zoom) +
                     "},\"stroke_count\":" + std::to_string(e->m.strokes.size()) +
                     ",\"selected_strokes\":" + std::to_string(e->selStrokes.size()) +
                     ",\"focus_mode\":" + (e->focusMode ? "true" : "false") +
                     ",\"minimap\":" + (e->minimap ? "true" : "false");
    {
        float mx = 0, my = 0, mw = 0, mh = 0;
        if (minimapRect(e, mx, my, mw, mh)) {
            char mb[96];
            snprintf(mb, sizeof(mb), ",\"minimap_rect\":[%.1f,%.1f,%.1f,%.1f]", mx, my, mw, mh);
            o += mb;
        }
    }
    o += ",\"nodes\":[";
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
