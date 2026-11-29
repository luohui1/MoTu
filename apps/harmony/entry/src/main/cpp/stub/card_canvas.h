// Visio 式卡片画布（文档/05-导图交互设计.md）：卡片自由摆放，连线从卡片四边连接点手动拉出，只有三次贝塞尔曲线；
// 层级线（实线，参与折叠 / 大纲 / 导出）与关系线（虚线）；没有强制根节点；整洁靠 8px 网格吸附、智能参考线、
// 对齐工具和“整理选中”（向右逻辑图，一个动作，不是默认状态）；容器 Frame。树关系只由层级线推导，卡片没有 parentId。
// 本模块只管卡片 / 连线 / 容器（数据、命中、交互、命令、绘制、序列化）；批注墨迹、纸张、主题、撤销在 stub_engine.cpp。
#ifndef MOTU_STUB_CARD_CANVAS_H
#define MOTU_STUB_CARD_CANVAS_H

#include <cstdint>
#include <functional>
#include <map>
#include <set>
#include <string>
#include <vector>

#include "common/mini_json.h"
#include "stub/raster.h"
#include "stub/rich_run.h"

namespace motu {

struct Card {
    std::string id;
    std::string title;
    std::string body;       // 正文纯文字（行内公式写成 $LaTeX$）；大纲 / 导出 / 搜索用；没有 rich 时按它显示
    std::vector<Run> rich;  // 正文富文本（文字样式段 + 行内公式）；空 = 用 body 的纯文字
    std::string color;      // 语义色名（主题 branchColors 的键）
    std::string frame;      // 所属容器
    float x = 0, y = 0;     // 左上角（内容坐标）
    float w = 0;            // 0 = 按标题自动（120–360）
    float h = 0;            // 0 = 按内容自动；拖四角把手拉高后为卡片高度（给卡片里手写留地方，不低于内容）
    float font = 0;         // 标题字号（逻辑像素）；0 = 默认 15
    std::string tcolor;     // 标题颜色 "#RRGGBB"；空 = 主题文字色
    std::string tfamily;    // 标题字体族；空 = 系统默认
    bool tbold = false;     // 标题加粗
    int density = 1;        // 0 胶囊（只标题）| 1 卡片（标题 + 第一块内容）
    bool collapsed = false; // 折叠层级下游
    bool pinned = false;    // 手动拖过的位置：加层级自动整理时不动它（连同下游）；“整理”按钮会清掉
    // 07 M5 样式（参考 XMind“样式”）
    std::string shape;      // "" 圆角矩形 | rect 矩形 | pill 胶囊 | ellipse 椭圆 | underline 下划线 | none 无边框
    std::string fill;       // "" 浅色（卡片色混进底色）| none 无 | solid 实色（字变白）
    int border = -1;        // 边框 -1 = 默认 1px | 0 | 1 | 2
    bool lineDash = false;  // 进线（连到上游的层级线）虚线
    float lineW = 0;        // 进线粗细 1 / 2 / 3；0 = 默认 2
    // 公式（文档/04 3.1：外壳用 MathJax 渲染成图，经 motu_engine_set_image 按 fkey 交给引擎）
    std::string formula;    // LaTeX，空 = 没有
    std::string fkey;       // 图的键
    float fw = 0, fh = 0;   // 显示尺寸（逻辑像素）
    // 图片（文档/06 D1：拖入 / 插入的图片成卡片内容块）：笔记目录 images/ 里的文件名；
    // 像素由外壳解码后按 imageKey() 交给引擎（images_needed 里带 file 让外壳去读）
    std::string image;      // 文件名，空 = 没有
    float iw = 0, ih = 0;   // 显示尺寸（逻辑像素，卡片宽放不下时等比缩小）
    std::string imageKey() const { return image.empty() ? std::string() : "img:" + image; }
};

/** 外壳渲染好的图（预乘 BGRA），不进撤销快照、不存盘（打开笔记后外壳按 images_needed 重新交来） */
struct CardImage {
    int w = 0, h = 0;
    std::vector<uint8_t> px;
};

struct Link {
    std::string id, from, to;
    std::string kind = "tree";   // tree 层级线 | rel 关系线
    std::string arrow = "none";  // none | to | both（关系线默认 to）
    std::string label;
};

struct Frame {
    std::string id, title, color;
    float x = 0, y = 0, w = 480, h = 320;
};

/** 进撤销快照的部分 */
struct CardDoc {
    std::vector<Card> cards;
    std::vector<Link> links;
    std::vector<Frame> frames;
    int nextId = 1;
};

struct CRect {
    float x = 0, y = 0, w = 0, h = 0;
    float r() const { return x + w; }
    float b() const { return y + h; }
    float cx() const { return x + w / 2; }
    float cy() const { return y + h / 2; }
    bool hit(float px, float py, float m = 0) const { return px >= x - m && px <= x + w + m && py >= y - m && py <= y + h + m; }
};

/** 屏幕像素 = (内容 * zoom + pan) * scale；viewW / viewH 为逻辑像素 */
struct CView {
    float zoom = 1, panX = 0, panY = 0, scale = 1, viewW = 0, viewH = 0;
};

struct CardTheme {
    bool dark = false;
    Rgba cardFill, cardText, subText, line, accent, relLine;
    std::vector<std::pair<std::string, Rgba>> colors;  // 八个语义色
};

/** 系统字体画单行文字（鸿蒙上 Native Drawing Typography）；返回 false 时由画布画文字条兜底 */
using TextFn = std::function<bool(const std::string &text, float x, float yCenter, float fontPx, Rgba color, bool bold,
                                  const std::string &family)>;
/**
 * 系统排版一段富文本（鸿蒙上 Native Drawing Typography + 公式占位）：字号 / 公式尺寸 / maxW 乘 scale；
 * paint 为空只量不画；返回 false 时画布用近似排版兜底（Windows 本地测试）
 */
using RichFn = std::function<bool(const std::vector<Run> &runs, float defSize, Rgba defColor, float scale, float maxW,
                                  Raster *paint, float x, float y, RichLayout &out)>;

class CardCanvas {
public:
    explicit CardCanvas(CardDoc *doc) : d(doc) {}
    CardDoc *d;

    // —— 选中与外壳请求（不进撤销）——
    std::vector<std::string> selCards;
    std::string selLink, selFrame;
    int selRev = 0;                  // 用户点选（外壳据此弹出气泡）
    std::string editCard;            // 请求外壳编辑这张卡片
    std::string editPart = "title";  // 编辑哪一块：title（标题框）/ body（正文面板）/ formula（公式面板）
    bool editFresh = false;          // 本次 edit_req 是否来自新建空白卡片（外壳只选中不强弹重面板）
    int editRev = 0;
    int editIndex = -1;              // 点中的字位（UTF-16，公式算 1；-1 = 不知道）
    int editMath = -1;               // 点中的是正文里的公式：它的位置（-1 = 没点中公式）
    // 手写编辑时卡片上的光标（外壳 set_caret / set_card 设；不进撤销、不存盘）
    std::string caretCard, caretPart;
    int caretIdx = -1;
    // 手写编辑时选中的文字：在编辑中的卡片文字上拖出来（或外壳 set_text_sel 设）；tsRev 每拖完一次 +1
    std::string tsCard, tsPart;
    int tsA = -1, tsB = -1, tsRev = 0;
    /** 手写面板实时改的卡片：连续的 set_card live 只在第一次打撤销快照（引擎打快照 / 撤销时清空） */
    std::string liveId;
    std::string toast;               // 请求外壳 Toast
    int toastRev = 0;
    bool grid = true;                // 8px 网格吸附
    bool withDownstream = false;     // 拖卡片时层级下游跟随（“连带下游”开关）
    /** 修改文档前回调（引擎在这里打撤销快照） */
    std::function<void()> beforeChange;
    /** 正文富文本排版（引擎创建时设好；没设 / 返回 false 用近似排版） */
    RichFn richText;
    /** 公式图：fkey → 图 */
    std::map<std::string, CardImage> images;
    /** 外壳交来一张图（预乘 RGBA，转成 BGRA 存） */
    void setImage(const std::string &key, const uint8_t *rgba, int w, int h);

    // —— 派生（relayout 计算）——
    std::map<std::string, CRect> rects;  // 可见卡片的内容矩形
    std::map<std::string, float> autoH;  // 卡片按内容的高度（拉高度时的下限）
    std::map<std::string, std::vector<std::string>> lines;  // 卡片标题折行
    std::map<std::string, RichLayout> bodyLay;               // 卡片正文排版（内容坐标，相对正文左上）
    /** 卡片正文要显示的段：有 rich 用 rich，否则 body 纯文字当一段 */
    static std::vector<Run> bodyRuns(const Card &c);
    /** 富文本 → 纯文字（公式写成 $LaTeX$） */
    static std::string plainOf(const std::vector<Run> &runs);
    static std::string runsJson(const std::vector<Run> &runs);
    static std::vector<Run> runsFromJson(const Json *arr);

    void relayout();
    Card *card(const std::string &id);
    const Card *card(const std::string &id) const;
    Link *link(const std::string &id);
    Frame *frame(const std::string &id);
    std::string treeParent(const std::string &id) const;
    std::vector<std::string> treeChildren(const std::string &id) const;
    int descendantCount(const std::string &id) const;
    bool isAncestor(const std::string &anc, const std::string &id) const;
    std::string primary() const { return selCards.empty() ? "" : selCards.back(); }
    bool selected(const std::string &id) const;

    // —— 命中（内容坐标）——
    std::string hitCard(float cx, float cy) const;
    /** 落在卡片的内容区（标题 / 正文 / 公式，不含拉高后多出来的手写区）：笔轻点在这里才算点选 */
    std::string hitCardContent(float cx, float cy) const;
    std::string hitLink(float cx, float cy, float zoom) const;
    std::string hitFrameBar(float cx, float cy) const;
    /** 选中卡片的连接点（0 上 1 右 2 下 3 左），返回卡片 id，side 写入 */
    std::string hitPort(float cx, float cy, float zoom, int &side) const;
    /** 移动把手：选中卡片包围框上方的四向箭头圆钮（视图半径 13 vp），按住拖动 = 移动选中的卡片 */
    bool moveHandle(float zoom, float &hx, float &hy) const;
    bool hitMoveHandle(float cx, float cy, float zoom) const;
    /** 加下一级的“＋”钮：只选中一张卡片时在它右侧（视图半径 11 vp），点一下 = 工具栏“下游” */
    bool addChildBtn(float zoom, float &bx, float &by) const;
    bool hitAddChild(float cx, float cy, float zoom) const;
    /** 加同级的“＋”钮：只选中一张有上游的卡片时在它底部（视图半径 11 vp），点一下 = 工具栏“同级” */
    bool addSiblingBtn(float zoom, float &bx, float &by) const;
    bool hitAddSibling(float cx, float cy, float zoom) const;
    /** 卡片左侧折叠钮 ⊖ 的圆心（内容坐标；与渲染同一位置：左边缘外 11、垂直居中）；没有下游的卡片没有 */
    bool collapseBtn(const std::string &id, float &bx, float &by) const;
    /** (cx, cy) 点中哪张卡片的折叠钮（命中半径 18 视图 vp，即 36 vp 宽；离得最近的那个），没有为空 */
    std::string hitCollapse(float cx, float cy, float zoom) const;
    /** 选中卡片的四角把手（视图半径 14 vp）：拖动改宽度和高度 */
    bool hitResize(float cx, float cy, float zoom) const;
    bool bounds(float &x0, float &y0, float &x1, float &y1) const;
    /** 卡片里各块的纵向范围（相对卡片顶，内容坐标）；没有正文 / 公式时对应区间为空 */
    struct CardParts {
        float titleB = 0;               // 标题行底（不含下内边距）
        float bodyY = 0, bodyB = 0;     // 正文
        float formY = 0, formB = 0;     // 公式图
        float imgY = 0, imgB = 0;       // 图片
    };
    CardParts parts(const Card &c) const;
    /** (cx, cy) 落在卡片的哪一块：title / body / formula / image */
    std::string partAt(const std::string &id, float cx, float cy) const;
    /** 四角改大小把手的判定半径（内容坐标） */
    static float cornerThr(const CRect &r, float zoom);
    /** 内容点 (cx, cy) 落在卡片标题 / 正文的第几个字前（UTF-16，公式算 1） */
    int caretAt(const std::string &id, const std::string &part, float cx, float cy) const;
    /** 内容点落在正文哪个行内公式上：返回它的位置（UTF-16，公式算 1），没点中返回 -1 */
    int mathAt(const std::string &id, float cx, float cy) const;
    /** 标题第几行从第几个字开始（UTF-16） */
    static std::vector<int> lineStarts(const std::string &title, const std::vector<std::string> &ls);

    // —— 指针（内容坐标；返回 true 表示画布接管这次拖动 / 点按）——
    bool down(float cx, float cy, const std::string &device, const std::string &tool, double tMs, float zoom);
    bool move(float cx, float cy);
    /** 抬起：返回 true 表示文档变了（需要存盘） */
    bool up(float cx, float cy, bool cancel, double tMs);
    bool dragging() const { return drag_ != Drag::None; }
    /** 在卡片上轻点（内容坐标）：选中 / 再点已选中的卡片 = 编辑点中的那一块 */
    void tapCard(const std::string &id, float cx, float cy);
    /** 手指 / 笔在空白处轻点：取消选中；双击新建卡片 */
    bool tapEmpty(float cx, float cy, double tMs);
    /** 方向键微调等 */
    bool key(const std::string &key, std::string &result);

    // —— 命令：认识的返回 JSON，不认识返回空串；changed 置 true 表示需要存盘 ——
    std::string command(const Json &j, const CView &v, bool &changed);

    // —— 绘制 ——
    /** 分层：拖动中外层把不动的部分（Static）缓存成一张图，每帧只画动的部分（Moving）叠上去 */
    enum class Layer { All, Static, Moving };
    void render(Raster &r, const CView &v, const CardTheme &t, const TextFn &text, Layer layer = Layer::All) const;
    /** 当前拖动可以分层画（移动卡片 / 改宽 / 拖容器 / 拉线）；dragGen 每次按下 +1，外层据此重建静态层 */
    bool layeredDrag() const;
    uint64_t dragGen() const { return dragGen_; }
    /** 这张卡片在本次拖动里会动：它、连到它的线、附着在它上面的笔迹都画在动的一层 */
    bool moving(const std::string &cardId) const;

    // —— 序列化 ——
    std::string toJson() const;
    void fromJson(const Json &j);
    /** 树结构（模板 root / 旧版节点树）→ 卡片 + 层级线，再整理一次 */
    void fromTree(const Json &root);
    /** 状态 JSON 片段（以逗号开头）：nodes（命中缓存 + 编辑框定位）、sel、ports、edit_req、toast */
    std::string stateJson(const CView &v) const;

    // —— 建卡 ——
    std::string addCard(float cx, float cy, const std::string &title, const std::string &color);
    std::string addLink(const std::string &from, const std::string &to, const std::string &kind);
    void tidy(const std::vector<std::string> &ids);
    /** 07 M4：加下游 / 同级 / ＋ 后把新卡片所在的这棵树按向右逻辑图排好（跳过 pinned，组根不动），220 ms 缓出动画 */
    void autoTidy(const std::string &id);
    /**
     * 整理动画：文档里存的是终点，显示位置 = 终点 + 偏移 × 剩余比例（(1 − t)³，220 ms）。
     * 画之前调 animate：把动画中的卡片矩形挪到当前显示位置；返回 false = 动画已结束（偏移清空）。
     * 状态 JSON 先 relayout，报的仍是终点（外壳覆盖层、命中缓存不跟着晃）。
     */
    bool animate(double nowMs);
    bool animating(double nowMs) const { return animRemain(nowMs) > 0; }
    std::map<std::string, std::pair<float, float>> anim_;
    double animStart_ = 0;
    /** 整理动画开关（set_anim；关掉 = 直接跳到终点，给“减弱动态效果”和像素测试用） */
    bool animOn = true;
    float animRemain(double nowMs) const;
    /** 换上一级：id 挂到 parent 下面（去掉原来进来的层级线），再把 parent 整棵子树整理一遍 */
    bool reparent(const std::string &id, const std::string &parent);
    /** 正在拖的卡片停在哪张卡片上（松手就挂到它下面），没有为空 */
    const std::string &dropTarget() const { return dropTarget_; }

private:
    enum class Drag { None, CardPress, CardMove, CardResize, LinkPress, LinkFromPort, FramePress, FrameMove, FrameResize, Box, TextSel,
                      AddPress, AddSiblingPress, CollapsePress };
    Drag drag_ = Drag::None;
    std::string dragId_;
    /** 在卡片 p 右侧新建一张下一级并连上层级线（排在已有下一级下面），返回新卡片 id；不存撤销点、不改选中 */
    std::string addChildCard(const std::string &p);
    /** 在卡片 p 下方新建一张同级（与 p 连到同一个上游）并置于紧邻下方，返回新卡片 id；不存撤销点、不改选中 */
    std::string addSiblingCard(const std::string &p);
    int dragSide_ = 0;
    bool resizeLeft_ = false;
    float downX_ = 0, downY_ = 0, lastX_ = 0, lastY_ = 0, curX_ = 0, curY_ = 0;
    float zoom_ = 1;
    std::map<std::string, std::pair<float, float>> dragOrig_;  // 拖动开始时各卡片 / 容器的位置
    float dragW0_ = 0, dragH0_ = 0;
    bool resizeTop_ = false;
    /** 按在哪张选中卡片的哪个角上（i：0 左 1 右，k：0 上 1 下） */
    bool cornerAt(float cx, float cy, float zoom, std::string &id, int &i, int &k) const;
    std::string linkTarget_;
    std::string dropTarget_;  // 拖卡片时手指 / 笔下面的另一张卡片
    std::vector<float> guideX_, guideY_;  // 智能参考线（内容坐标）
    double lastEmptyTap_ = -1e9;
    float lastEmptyX_ = 0, lastEmptyY_ = 0;
    uint64_t dragGen_ = 0;
    /** 开始移动选中的卡片：记下原位（打开“带上下游”时连同层级下游） */
    void beginMove();
    std::string newId(const char *prefix);
    std::string colorFor(const std::string &fromCard) const;
    void touch() { if (beforeChange) { beforeChange(); } }
    void deleteCards(const std::vector<std::string> &ids);
    void moveSelection(float dx, float dy, bool snap);
    void portPoint(const CRect &r, int side, float &px, float &py) const;
    void autoPorts(const CRect &a, const CRect &b, int &sa, int &sb, bool tree = false) const;
    void curve(const CRect &a, int sa, const CRect &b, int sb, float p[8]) const;
    void assignFrame(const std::string &cardId);
    /** 正文排版（内容坐标，scale 1），按内容签名缓存 */
    RichLayout layoutBody(const Card &c, float maxW);
    struct BodyCache {
        size_t sig = 0;
        RichLayout lay;
    };
    std::map<std::string, BodyCache> bodyCache_;
    std::set<std::string> bodyUsed_;  // 本次 relayout 用到的缓存项（其余清掉）
};

}  // namespace motu

#endif  // MOTU_STUB_CARD_CANVAS_H
