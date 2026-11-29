// 见 card_canvas.h。尺寸与规则全部按 文档/05-导图交互设计.md（第 2–8 节）。
#include "stub/card_canvas.h"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <functional>
#include <chrono>
#include <set>

namespace motu {

namespace {

constexpr float kFont = 15, kLineH = 22, kPadY = 10, kBar = 3, kPadL = 12, kPadR = 12;
constexpr float kMinW = 120, kMinH = 42, kMaxW = 360, kMaxResizeW = 480, kMaxResizeH = 1200;
constexpr float kBodyFont = 13, kBodyGap = 4;  // 正文默认字号、与标题的间距
constexpr float kGrid = 8, kColGap = 72, kRowGap = 16;
/** 07 M2：zoom 低于它进入简化画法（LOD） */
constexpr float kLodZoom = 0.4f;
constexpr float kFrameBar = 32;
/** 移动把手：圆心在选中框顶上方 kHandleGap（视图 vp），半径 kHandleR，命中半径 kHandleHit（不与上连接点的 14 重叠） */
constexpr float kHandleGap = 36, kHandleR = 14, kHandleHit = 20;
/**
 * 加下一级的“＋”钮：圆心在选中卡片右边缘外 kAddGap（视图 vp）、垂直居中，半径 kAddR，命中半径 kAddHit。
 * 离右上 / 右下角把手至少 24 vp（卡片矮到 36 vp 时两者判定也不重叠）
 */
constexpr float kAddGap = 24, kAddR = 11, kAddHit = 16;
const char *kColorCycle[] = {"sky", "rose", "amber", "mint", "violet", "teal", "lemon", "pink"};

constexpr float kFormulaGap = 6;  // 标题与公式的间距

/** 粗略字宽：ASCII 0.56em，其余 1em（与 stub_engine 一致） */
float charW(unsigned char c, float fs) { return c < 0x80 ? fs * 0.56f : fs; }

size_t utf8Len(unsigned char c) { return c < 0x80 ? 1 : (c >> 5) == 0x6 ? 2 : (c >> 4) == 0xE ? 3 : 4; }

float textW(const std::string &s, float fs)
{
    float w = 0;
    for (size_t i = 0; i < s.size();) {
        const unsigned char c = static_cast<unsigned char>(s[i]);
        w += charW(c, fs);
        i += utf8Len(c);
    }
    return w;
}

std::vector<std::string> wrap(const std::string &s, float fs, float maxW)
{
    std::vector<std::string> out;
    std::string cur;
    float w = 0;
    for (size_t i = 0; i < s.size();) {
        const unsigned char c = static_cast<unsigned char>(s[i]);
        const size_t n = std::min(utf8Len(c), s.size() - i);
        const float cw = charW(c, fs);
        if (c == '\n' || (w + cw > maxW && !cur.empty())) {
            out.push_back(cur);
            cur.clear();
            w = 0;
            if (c == '\n') {
                i += 1;
                continue;
            }
        }
        cur.append(s, i, n);
        w += cw;
        i += n;
    }
    if (!cur.empty() || out.empty()) {
        out.push_back(cur);
    }
    return out;
}

std::string truncate(const std::string &s, float fs, float maxW)
{
    std::string out;
    float w = 0;
    for (size_t i = 0; i < s.size();) {
        const unsigned char c = static_cast<unsigned char>(s[i]);
        const size_t n = std::min(utf8Len(c), s.size() - i);
        if (c == '\n') {
            break;
        }
        if (w + charW(c, fs) > maxW - fs) {
            return out + "…";
        }
        out.append(s, i, n);
        w += charW(c, fs);
        i += n;
    }
    return out;
}

float snap(float v) { return std::round(v / kGrid) * kGrid; }

float distSeg(float px, float py, float ax, float ay, float bx, float by)
{
    const float dx = bx - ax, dy = by - ay;
    const float l2 = dx * dx + dy * dy;
    float t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
    t = std::max(0.0f, std::min(1.0f, t));
    return std::hypot(px - (ax + dx * t), py - (ay + dy * t));
}

void bez(const float p[8], float t, float &x, float &y)
{
    const float u = 1 - t;
    x = u * u * u * p[0] + 3 * u * u * t * p[2] + 3 * u * t * t * p[4] + t * t * t * p[6];
    y = u * u * u * p[1] + 3 * u * u * t * p[3] + 3 * u * t * t * p[5] + t * t * t * p[7];
}

const float kNormal[4][2] = {{0, -1}, {1, 0}, {0, 1}, {-1, 0}};

std::string quote(const std::string &s) { return jsonQuote(s); }

}  // namespace

// ---------------- 查询 ----------------

Card *CardCanvas::card(const std::string &id)
{
    for (auto &c : d->cards) {
        if (c.id == id) {
            return &c;
        }
    }
    return nullptr;
}

const Card *CardCanvas::card(const std::string &id) const
{
    for (const auto &c : d->cards) {
        if (c.id == id) {
            return &c;
        }
    }
    return nullptr;
}

Link *CardCanvas::link(const std::string &id)
{
    for (auto &l : d->links) {
        if (l.id == id) {
            return &l;
        }
    }
    return nullptr;
}

Frame *CardCanvas::frame(const std::string &id)
{
    for (auto &f : d->frames) {
        if (f.id == id) {
            return &f;
        }
    }
    return nullptr;
}

std::string CardCanvas::treeParent(const std::string &id) const
{
    for (const auto &l : d->links) {
        if (l.kind == "tree" && l.to == id) {
            return l.from;
        }
    }
    return "";
}

std::vector<std::string> CardCanvas::treeChildren(const std::string &id) const
{
    std::vector<std::string> out;
    for (const auto &l : d->links) {
        if (l.kind == "tree" && l.from == id && card(l.to) != nullptr) {
            out.push_back(l.to);
        }
    }
    // 按当前纵向位置排序（整理 / 大纲都用这个顺序）
    std::sort(out.begin(), out.end(), [this](const std::string &a, const std::string &b) {
        const Card *ca = card(a), *cb = card(b);
        return ca->y < cb->y;
    });
    return out;
}

int CardCanvas::descendantCount(const std::string &id) const
{
    int n = 0;
    std::set<std::string> seen;
    std::vector<std::string> stack = treeChildren(id);
    while (!stack.empty()) {
        const std::string c = stack.back();
        stack.pop_back();
        if (!seen.insert(c).second) {
            continue;
        }
        ++n;
        for (const auto &k : treeChildren(c)) {
            stack.push_back(k);
        }
    }
    return n;
}

bool CardCanvas::isAncestor(const std::string &anc, const std::string &id) const
{
    std::string cur = treeParent(id);
    int guard = 0;
    while (!cur.empty() && guard++ < 10000) {
        if (cur == anc) {
            return true;
        }
        cur = treeParent(cur);
    }
    return false;
}

bool CardCanvas::selected(const std::string &id) const
{
    return std::find(selCards.begin(), selCards.end(), id) != selCards.end();
}

/** 卡片标题字号与行高（字号可调：13 / 15 / 18 / 22 / 28，行高按默认 15 → 22 的比例） */
static float fontOf(const Card &c)
{
    return c.font > 0 ? std::max(10.0f, std::min(48.0f, c.font)) : kFont;
}
static float lineHOf(const Card &c)
{
    return std::round(fontOf(c) * kLineH / kFont);
}

/**
 * 近似排版（没有系统排版时，Windows 本地测试）：ASCII 0.56em、其余 1em，按字折行，行高 1.35 倍字号；
 * 公式段是占位框，按所在文字字号缩放。结果坐标 = (x, y) + 段内位置。
 */
static void approxRich(const std::vector<Run> &runs, float defSize, float scale, float maxW, float x, float y,
                       RichLayout &out)
{
    const RichLayout req = out;  // 光标 / 点选的输入
    out = RichLayout();
    // 每个 UTF-16 位置在第几行、行内 x（光标 / 点选用）
    std::vector<float> posX;
    std::vector<int> posLine;
    std::vector<float> lineTop, lineHt;
    struct Item {
        float x, w, h;
        int run;
        bool math;
    };
    std::vector<Item> line;
    float lx = 0, ly = 0, lastSize = defSize;
    auto flush = [&](float minH) {
        float lh = minH;
        for (const auto &it : line) {
            lh = std::max(lh, it.h);
        }
        for (const auto &it : line) {
            RichBox b;
            b.x = x + it.x;
            b.y = y + ly + (lh - it.h) / 2;
            b.w = it.w;
            b.h = it.h;
            if (it.math) {
                out.boxes.push_back(b);
            } else {
                out.textBars.push_back(b);
                out.textBarRun.push_back(it.run);
            }
        }
        out.w = std::max(out.w, lx);
        lineTop.push_back(ly);
        lineHt.push_back(lh);
        ly += lh;
        line.clear();
        lx = 0;
    };
    float lastLH = defSize * 1.35f * scale;
    for (size_t ri = 0; ri < runs.size(); ++ri) {
        const Run &r = runs[ri];
        if (r.math) {
            if (r.w <= 0 || r.h <= 0) {
                continue;
            }
            const float k = (r.size > 0 ? r.size : lastSize) / kMathBaseFont * scale;
            const float w = r.w * k, h = r.h * k;
            if (lx > 0 && lx + w > maxW) {
                flush(lastLH);
            }
            posX.push_back(lx);
            posLine.push_back(static_cast<int>(lineTop.size()));
            line.push_back(Item{lx, w, h, static_cast<int>(ri), true});
            lx += w;
            continue;
        }
        const float fs = r.size > 0 ? r.size : defSize;
        lastSize = fs;
        const float px = fs * scale;
        lastLH = px * 1.35f;
        for (size_t i = 0; i < r.s.size();) {
            const unsigned char c = static_cast<unsigned char>(r.s[i]);
            const size_t n = std::min(utf8Len(c), r.s.size() - i);
            if (c == '\n') {
                posX.push_back(lx);
                posLine.push_back(static_cast<int>(lineTop.size()));
                flush(lastLH);
                i += 1;
                continue;
            }
            const float cw = charW(c, px);
            if (lx > 0 && lx + cw > maxW) {
                flush(lastLH);
            }
            posX.push_back(lx);
            posLine.push_back(static_cast<int>(lineTop.size()));
            if (n == 4) {
                posX.push_back(lx);
                posLine.push_back(static_cast<int>(lineTop.size()));
            }
            if (!line.empty() && !line.back().math && line.back().run == static_cast<int>(ri)) {
                line.back().w += cw;
            } else {
                line.push_back(Item{lx, cw, lastLH, static_cast<int>(ri), false});
            }
            lx += cw;
            i += n;
        }
    }
    // 末尾的位置（最后一个字之后）
    posX.push_back(lx);
    posLine.push_back(static_cast<int>(lineTop.size()));
    const bool openLine = line.empty();  // 末尾是换行（或没有字）：最后一个位置在一条还没有字的新行上
    const float openTop = ly, openH = lastLH;
    if (!line.empty()) {
        flush(lastLH);
    }
    out.h = ly;
    auto topOf = [&](int li, float &t, float &h) {
        if (li < static_cast<int>(lineTop.size())) {
            t = lineTop[static_cast<size_t>(li)];
            h = lineHt[static_cast<size_t>(li)];
        } else {
            t = openLine ? openTop : ly;
            h = openH;
        }
    };
    const int total = static_cast<int>(posX.size()) - 1;
    if (req.caretIdx >= 0) {
        const int ci = std::min(req.caretIdx, total);
        float t = 0, h = 0;
        topOf(posLine[static_cast<size_t>(ci)], t, h);
        out.caretOk = true;
        out.caretX = x + posX[static_cast<size_t>(ci)];
        out.caretY = y + t;
        out.caretH = h;
    }
    if (req.selStart >= 0 && req.selEnd > req.selStart) {
        // 每个字位到下一个字位（同一行）是一格；换行处给一小格；同一行相邻的格合并
        const int se = std::min(req.selEnd, total);
        for (int i = std::max(0, req.selStart); i < se; ++i) {
            const int li = posLine[static_cast<size_t>(i)];
            float t = 0, h = 0;
            topOf(li, t, h);
            const float x0 = posX[static_cast<size_t>(i)];
            const float x1 = posLine[static_cast<size_t>(i + 1)] == li ? posX[static_cast<size_t>(i + 1)] : x0 + h * 0.3f;
            if (!out.selRects.empty() && std::fabs(out.selRects.back().y - (y + t)) < 0.01f &&
                std::fabs(out.selRects.back().x + out.selRects.back().w - (x + x0)) < 0.01f) {
                out.selRects.back().w += x1 - x0;
            } else {
                RichBox b;
                b.x = x + x0;
                b.y = y + t;
                b.w = x1 - x0;
                b.h = h;
                out.selRects.push_back(b);
            }
        }
    }
    if (req.hit) {
        // 先按 y 找行，再在这一行里找离 x 最近的字位
        const int nLines = static_cast<int>(lineTop.size()) + (openLine && total > 0 ? 1 : 0);
        int li = 0;
        for (int k = 0; k < std::max(1, nLines); ++k) {
            float t = 0, h = 0;
            topOf(k, t, h);
            if (req.hitY >= t) {
                li = k;
            }
        }
        int best = total;
        float bd = 1e9f;
        for (int i = 0; i <= total; ++i) {
            if (posLine[static_cast<size_t>(i)] != li) {
                continue;
            }
            const float d = std::fabs(posX[static_cast<size_t>(i)] - req.hitX);
            if (d < bd) {
                bd = d;
                best = i;
            }
        }
        out.hitIdx = best;
    }
}

std::vector<Run> CardCanvas::bodyRuns(const Card &c)
{
    if (!c.rich.empty()) {
        return c.rich;
    }
    std::vector<Run> v;
    if (!c.body.empty()) {
        Run r;
        r.s = c.body;
        v.push_back(r);
    }
    return v;
}

std::string CardCanvas::plainOf(const std::vector<Run> &runs)
{
    std::string o;
    for (const Run &r : runs) {
        o += r.math ? "$" + r.s + "$" : r.s;
    }
    return o;
}

std::string CardCanvas::runsJson(const std::vector<Run> &runs)
{
    std::string o = "[";
    char buf[96];
    for (size_t i = 0; i < runs.size(); ++i) {
        const Run &r = runs[i];
        o += i ? ",{" : "{";
        if (r.math) {
            std::snprintf(buf, sizeof(buf), ",\"w\":%.2f,\"h\":%.2f", r.w, r.h);
            o += "\"t\":\"math\",\"tex\":" + quote(r.s) + ",\"key\":" + quote(r.key) + buf;
        } else {
            o += "\"t\":\"text\",\"s\":" + quote(r.s);
        }
        if (r.size > 0) {
            std::snprintf(buf, sizeof(buf), ",\"size\":%.1f", r.size);
            o += buf;
        }
        if (!r.color.empty()) {
            o += ",\"color\":" + quote(r.color);
        }
        if (!r.family.empty()) {
            o += ",\"font\":" + quote(r.family);
        }
        if (r.bold) {
            o += ",\"bold\":true";
        }
        if (r.italic) {
            o += ",\"italic\":true";
        }
        if (r.underline) {
            o += ",\"underline\":true";
        }
        o += "}";
    }
    return o + "]";
}

std::vector<Run> CardCanvas::runsFromJson(const Json *arr)
{
    std::vector<Run> v;
    if (arr == nullptr || !arr->isArray()) {
        return v;
    }
    for (const auto &rj : arr->arr) {
        Run r;
        r.math = rj.str("t") == "math";
        r.s = r.math ? rj.str("tex") : rj.str("s");
        r.key = rj.str("key");
        r.w = static_cast<float>(rj.num("w"));
        r.h = static_cast<float>(rj.num("h"));
        const float fs = static_cast<float>(rj.num("size"));
        r.size = fs > 0 ? std::max(8.0f, std::min(72.0f, fs)) : 0;
        r.color = rj.str("color");
        r.family = rj.str("font");
        r.bold = rj.boolean("bold");
        r.italic = rj.boolean("italic");
        r.underline = rj.boolean("underline");
        if (r.s.empty()) {
            continue;
        }
        // 相邻同样式的文字段合成一段（编辑器给来的段常被光标切开）
        if (!v.empty() && !r.math && !v.back().math && v.back().size == r.size && v.back().color == r.color &&
            v.back().family == r.family && v.back().bold == r.bold && v.back().italic == r.italic &&
            v.back().underline == r.underline) {
            v.back().s += r.s;
            continue;
        }
        v.push_back(r);
    }
    return v;
}

RichLayout CardCanvas::layoutBody(const Card &c, float maxW)
{
    const std::vector<Run> runs = bodyRuns(c);
    const size_t sig = std::hash<std::string>()(runsJson(runs)) * 31 + static_cast<size_t>(std::lround(maxW * 4));
    const std::string ck = c.id + "@" + std::to_string(std::lround(maxW * 4));
    auto it = bodyCache_.find(ck);
    if (it != bodyCache_.end() && it->second.sig == sig) {
        bodyUsed_.insert(ck);
        return it->second.lay;
    }
    RichLayout lay;
    if (!richText || !richText(runs, kBodyFont, Rgba{}, 1.0f, maxW, nullptr, 0, 0, lay)) {
        approxRich(runs, kBodyFont, 1.0f, maxW, 0, 0, lay);
    }
    BodyCache &bc = bodyCache_[ck];
    bc.sig = sig;
    bc.lay = lay;
    bodyUsed_.insert(ck);
    return lay;
}

/** 公式在宽 w 的卡片里的缩放（放得下 = 1） */
static float formulaScale(const Card &c, float w)
{
    const float avail = w - kBar - kPadL - kPadR;
    return c.fw > avail && c.fw > 0 ? avail / c.fw : 1.0f;
}

/** 图片在宽 w 的卡片里的缩放（放得下 = 1） */
static float imageScale(const Card &c, float w)
{
    const float avail = w - kBar - kPadL - kPadR;
    return c.iw > avail && c.iw > 0 ? avail / c.iw : 1.0f;
}

static bool hasImageBlock(const Card &c) { return !c.image.empty() && c.iw > 0 && c.ih > 0; }

CardCanvas::CardParts CardCanvas::parts(const Card &c) const
{
    CardParts p;
    auto ls = lines.find(c.id);
    const size_t n = ls != lines.end() ? ls->second.size() : 0;
    p.titleB = kPadY + static_cast<float>(n) * lineHOf(c);
    float y = p.titleB;
    auto bl = bodyLay.find(c.id);
    if (c.density == 1 && bl != bodyLay.end() && bl->second.h > 0) {
        p.bodyY = y;
        p.bodyB = y + bl->second.h + kBodyGap;
        y = p.bodyB;
    }
    auto r = rects.find(c.id);
    if (!c.formula.empty() && c.fw > 0 && c.fh > 0) {
        const float k = r != rects.end() ? formulaScale(c, r->second.w) : 1.0f;
        p.formY = y + (n > 0 ? kFormulaGap : 0);
        p.formB = p.formY + c.fh * k;
        y = p.formB;
    }
    if (c.density == 1 && hasImageBlock(c)) {
        const float k = r != rects.end() ? imageScale(c, r->second.w) : 1.0f;
        p.imgY = y + (y > kPadY ? kFormulaGap : 0);
        p.imgB = p.imgY + c.ih * k;
    }
    return p;
}

std::string CardCanvas::partAt(const std::string &id, float cx, float cy) const
{
    (void)cx;
    const Card *c = card(id);
    auto r = rects.find(id);
    if (c == nullptr || r == rects.end()) {
        return "title";
    }
    const CardParts p = parts(*c);
    const float ly = cy - r->second.y;
    // 块与块之间的空隙按中线分给上下两块
    if (p.imgB > p.imgY && ly >= p.imgY - kFormulaGap / 2) {
        return "image";
    }
    if (p.formB > p.formY && ly >= p.formY - kFormulaGap / 2) {
        return "formula";
    }
    if (p.bodyB > p.bodyY && ly >= p.bodyY) {
        return "body";
    }
    return "title";
}

std::vector<int> CardCanvas::lineStarts(const std::string &title, const std::vector<std::string> &ls)
{
    // wrap 在折行处只吃掉换行符：下一行的起点 = 这一行起点 + 这一行长度（+1 若原文这里是换行）
    std::vector<int> st;
    int pos = 0;
    size_t byte = 0;
    for (const auto &line : ls) {
        st.push_back(pos);
        pos += u16Len(line);
        byte += line.size();
        if (byte < title.size() && title[byte] == '\n') {
            pos += 1;
            byte += 1;
        }
    }
    return st;
}

int CardCanvas::caretAt(const std::string &id, const std::string &part, float cx, float cy) const
{
    const Card *c = card(id);
    auto ri = rects.find(id);
    if (c == nullptr || ri == rects.end()) {
        return -1;
    }
    const CRect &r = ri->second;
    const float lx = cx - (r.x + kBar + kPadL);
    const CardParts p = parts(*c);
    if (part == "body") {
        auto bl = bodyLay.find(id);
        if (bl == bodyLay.end()) {
            return 0;
        }
        RichLayout q;
        q.hit = true;
        q.hitX = lx;
        q.hitY = cy - (r.y + p.bodyY + kBodyGap);
        const std::vector<Run> runs = bodyRuns(*c);
        const float maxW = r.w - kBar - kPadL - kPadR;
        if (!richText || !richText(runs, kBodyFont, Rgba{}, 1.0f, maxW, nullptr, 0, 0, q)) {
            approxRich(runs, kBodyFont, 1.0f, maxW, 0, 0, q);
        }
        return std::max(0, q.hitIdx);
    }
    if (part != "title") {
        return -1;
    }
    auto ls = lines.find(id);
    if (ls == lines.end() || ls->second.empty()) {
        return 0;
    }
    const float lineH = lineHOf(*c);
    const int n = static_cast<int>(ls->second.size());
    const int li = std::max(0, std::min(n - 1, static_cast<int>(std::floor((cy - r.y - kPadY) / lineH))));
    const std::vector<int> st = lineStarts(c->title, ls->second);
    const std::string &line = ls->second[static_cast<size_t>(li)];
    Run tr;
    tr.s = line;
    tr.size = fontOf(*c);
    tr.bold = c->tbold;
    tr.family = c->tfamily;
    RichLayout q;
    q.hit = true;
    q.hitX = lx;
    q.hitY = fontOf(*c) * 0.6f;
    if (!richText || !richText({tr}, fontOf(*c), Rgba{}, 1.0f, 1e5f, nullptr, 0, 0, q)) {
        approxRich({tr}, fontOf(*c), 1.0f, 1e5f, 0, 0, q);
    }
    return st[static_cast<size_t>(li)] + std::max(0, std::min(u16Len(line), q.hitIdx));
}

int CardCanvas::mathAt(const std::string &id, float cx, float cy) const
{
    const Card *c = card(id);
    auto ri = rects.find(id);
    auto bl = bodyLay.find(id);
    if (c == nullptr || ri == rects.end() || bl == bodyLay.end()) {
        return -1;
    }
    const CRect &r = ri->second;
    const CardParts p = parts(*c);
    const float lx = cx - (r.x + kBar + kPadL), ly = cy - (r.y + p.bodyY + kBodyGap);
    // 正文排版的第 i 个公式框对应第 i 个（有尺寸的）公式段；位置按 UTF-16 计、公式算 1
    int unit = 0;
    size_t bi = 0;
    for (const Run &run : bodyRuns(*c)) {
        if (!run.math) {
            unit += u16Len(run.s);
            continue;
        }
        if (run.w > 0 && run.h > 0 && bi < bl->second.boxes.size()) {
            const RichBox &b = bl->second.boxes[bi++];
            if (lx >= b.x - 2 && lx <= b.x + b.w + 2 && ly >= b.y - 2 && ly <= b.y + b.h + 2) {
                return unit;
            }
        }
        unit += 1;
    }
    return -1;
}

void CardCanvas::setImage(const std::string &key, const uint8_t *rgba, int w, int h)
{
    if (key.empty() || rgba == nullptr || w <= 0 || h <= 0) {
        return;
    }
    CardImage &img = images[key];
    img.w = w;
    img.h = h;
    img.px.resize(static_cast<size_t>(w) * h * 4);
    for (size_t i = 0; i < img.px.size(); i += 4) {
        img.px[i] = rgba[i + 2];
        img.px[i + 1] = rgba[i + 1];
        img.px[i + 2] = rgba[i];
        img.px[i + 3] = rgba[i + 3];
    }
}

void CardCanvas::relayout()
{
    rects.clear();
    lines.clear();
    autoH.clear();
    bodyLay.clear();
    bodyUsed_.clear();
    // 折叠：隐藏层级下游
    std::set<std::string> hidden;
    for (const auto &c : d->cards) {
        if (!c.collapsed) {
            continue;
        }
        std::vector<std::string> stack = treeChildren(c.id);
        while (!stack.empty()) {
            const std::string k = stack.back();
            stack.pop_back();
            if (hidden.insert(k).second) {
                for (const auto &g : treeChildren(k)) {
                    stack.push_back(g);
                }
            }
        }
    }
    for (const auto &c : d->cards) {
        if (hidden.count(c.id) != 0) {
            continue;
        }
        const bool hasFormula = !c.formula.empty() && c.fw > 0 && c.fh > 0;
        const float font = fontOf(c);
        // 自动宽度上限随字号放大（大字号的标题不至于一字一行），最宽 kMaxResizeW
        const float maxW = std::min(kMaxResizeW, kMaxW * std::max(1.0f, font / kFont));
        float w = c.w > 0 ? std::max(kMinW, std::min(kMaxResizeW, c.w))
                          : (c.title.empty()
                                 ? kMinW
                                 : std::max(kMinW, std::min(maxW, textW(c.title, font) + kBar + kPadL + kPadR + 2)));
        const float pads = kBar + kPadL + kPadR;
        const bool hasBody = c.density == 1 && (!c.rich.empty() || !c.body.empty());
        if (hasBody && c.w <= 0) {
            // 正文按自然宽度加宽卡片（最宽同标题的自动上限），再长就折行
            const float autoMax = std::max(maxW, kMaxW);
            const RichLayout nat = layoutBody(c, autoMax - pads);
            w = std::max(w, std::min(autoMax, nat.w + pads + 2));
        }
        if (hasFormula && c.w <= 0) {
            // 公式按原大小放得下就加宽卡片（最宽 kMaxResizeW），再宽就缩小公式
            w = std::max(w, std::min(kMaxResizeW, c.fw + kBar + kPadL + kPadR + 2));
        }
        const bool hasImage = c.density == 1 && hasImageBlock(c);
        if (hasImage && c.w <= 0) {
            // 图片同公式：放得下就加宽卡片，再宽就等比缩小
            w = std::max(w, std::min(kMaxResizeW, c.iw + pads + 2));
        }
        RichLayout body;
        if (hasBody) {
            body = layoutBody(c, w - pads);
        }
        // 没写标题、只有公式 / 正文 / 图片时不占标题行（手写编辑把标题并进正文 / 删空标题后，第一行就是正文，不留空白行）
        std::vector<std::string> ls = ((hasFormula || hasBody || hasImage) && c.title.empty())
                                          ? std::vector<std::string>()
                                          : wrap(c.title, font, w - kBar - kPadL - kPadR);
        float h = kPadY * 2 + static_cast<float>(ls.size()) * lineHOf(c);
        if (hasBody && body.h > 0) {
            h += body.h + kBodyGap;
            bodyLay[c.id] = body;
        }
        if (hasFormula) {
            h += formulaScale(c, w) * c.fh + (ls.empty() ? 0 : kFormulaGap);
        }
        if (hasImage) {
            const bool above = !ls.empty() || (hasBody && body.h > 0) || hasFormula;
            h += imageScale(c, w) * c.ih + (above ? kFormulaGap : 0);
        }
        h = std::max(kMinH, h);
        autoH[c.id] = h;
        h = std::max(h, c.h);  // 用户拉高过：留出手写的地方
        CRect r;
        r.x = c.x;
        r.y = c.y;
        r.w = w;
        r.h = h;
        rects[c.id] = r;
        lines[c.id] = ls;
    }
    for (auto it = bodyCache_.begin(); it != bodyCache_.end();) {
        it = bodyUsed_.count(it->first) != 0 ? std::next(it) : bodyCache_.erase(it);
    }
    // 选中里去掉已不存在 / 被折叠隐藏的
    std::vector<std::string> keep;
    for (const auto &id : selCards) {
        if (rects.count(id) != 0) {
            keep.push_back(id);
        }
    }
    selCards = keep;
    if (!selLink.empty()) {
        Link *l = link(selLink);
        if (l == nullptr || rects.count(l->from) == 0 || rects.count(l->to) == 0) {
            selLink.clear();
        }
    }
    if (!selFrame.empty() && frame(selFrame) == nullptr) {
        selFrame.clear();
    }
}

// ---------------- 命中 ----------------

std::string CardCanvas::hitCard(float cx, float cy) const
{
    for (auto it = d->cards.rbegin(); it != d->cards.rend(); ++it) {
        auto r = rects.find(it->id);
        if (r != rects.end() && r->second.hit(cx, cy)) {
            return it->id;
        }
    }
    return "";
}

std::string CardCanvas::hitCardContent(float cx, float cy) const
{
    const std::string id = hitCard(cx, cy);
    auto r = rects.find(id);
    auto a = autoH.find(id);
    if (id.empty() || r == rects.end() || a == autoH.end()) {
        return id;
    }
    return cy - r->second.y <= a->second ? id : "";
}

void CardCanvas::portPoint(const CRect &r, int side, float &px, float &py) const
{
    switch (side) {
        case 0: px = r.cx(); py = r.y; break;
        case 1: px = r.r(); py = r.cy(); break;
        case 2: px = r.cx(); py = r.b(); break;
        default: px = r.x; py = r.cy(); break;
    }
}

void CardCanvas::autoPorts(const CRect &a, const CRect &b, int &sa, int &sb, bool tree) const
{
    const float dx = b.cx() - a.cx(), dy = b.cy() - a.cy();
    // 层级线固定走左右两边（上游右 → 下游左，下游在左边时反过来）：挪卡片时连接点不跳到上下边，树形规整
    if (tree || std::fabs(dx) >= std::fabs(dy) * 0.8f) {
        sa = dx >= 0 ? 1 : 3;
        sb = dx >= 0 ? 3 : 1;
    } else {
        sa = dy >= 0 ? 2 : 0;
        sb = dy >= 0 ? 0 : 2;
    }
}

void CardCanvas::curve(const CRect &a, int sa, const CRect &b, int sb, float p[8]) const
{
    portPoint(a, sa, p[0], p[1]);
    portPoint(b, sb, p[6], p[7]);
    const float k = std::max(40.0f, std::hypot(p[6] - p[0], p[7] - p[1]) * 0.4f);
    p[2] = p[0] + kNormal[sa][0] * k;
    p[3] = p[1] + kNormal[sa][1] * k;
    p[4] = p[6] + kNormal[sb][0] * k;
    p[5] = p[7] + kNormal[sb][1] * k;
}

std::string CardCanvas::hitLink(float cx, float cy, float zoom) const
{
    const float thr = 12 / zoom;
    std::string best;
    float bestD = thr;
    for (const auto &l : d->links) {
        auto a = rects.find(l.from), b = rects.find(l.to);
        if (a == rects.end() || b == rects.end()) {
            continue;
        }
        float p[8];
        int sa = 1, sb = 3;
        autoPorts(a->second, b->second, sa, sb, l.kind == "tree");
        curve(a->second, sa, b->second, sb, p);
        // 先包围盒
        const float x0 = std::min(std::min(p[0], p[2]), std::min(p[4], p[6])) - thr;
        const float x1 = std::max(std::max(p[0], p[2]), std::max(p[4], p[6])) + thr;
        const float y0 = std::min(std::min(p[1], p[3]), std::min(p[5], p[7])) - thr;
        const float y1 = std::max(std::max(p[1], p[3]), std::max(p[5], p[7])) + thr;
        if (cx < x0 || cx > x1 || cy < y0 || cy > y1) {
            continue;
        }
        float px = p[0], py = p[1];
        for (int i = 1; i <= 16; ++i) {
            float qx = 0, qy = 0;
            bez(p, i / 16.0f, qx, qy);
            const float dd = distSeg(cx, cy, px, py, qx, qy);
            if (dd < bestD) {
                bestD = dd;
                best = l.id;
            }
            px = qx;
            py = qy;
        }
    }
    return best;
}

std::string CardCanvas::hitFrameBar(float cx, float cy) const
{
    for (auto it = d->frames.rbegin(); it != d->frames.rend(); ++it) {
        if (cx >= it->x && cx <= it->x + it->w && cy >= it->y && cy <= it->y + kFrameBar) {
            return it->id;
        }
    }
    return "";
}

std::string CardCanvas::hitPort(float cx, float cy, float zoom, int &side) const
{
    const float thr = 14 / zoom;
    for (const auto &id : selCards) {
        auto r = rects.find(id);
        if (r == rects.end()) {
            continue;
        }
        for (int s = 0; s < 4; ++s) {
            float px = 0, py = 0;
            portPoint(r->second, s, px, py);
            if (std::hypot(cx - px, cy - py) <= thr) {
                side = s;
                return id;
            }
        }
    }
    return "";
}

bool CardCanvas::moveHandle(float zoom, float &hx, float &hy) const
{
    float x0 = 1e30f, y0 = 1e30f, x1 = -1e30f;
    for (const auto &id : selCards) {
        auto r = rects.find(id);
        if (r == rects.end()) {
            continue;
        }
        x0 = std::min(x0, r->second.x);
        x1 = std::max(x1, r->second.r());
        y0 = std::min(y0, r->second.y);
    }
    if (x1 < x0) {
        return false;
    }
    hx = (x0 + x1) / 2;
    hy = y0 - kHandleGap / zoom;  // 视图上固定在框顶上方 kHandleGap，避开上连接点
    return true;
}

bool CardCanvas::hitMoveHandle(float cx, float cy, float zoom) const
{
    float hx = 0, hy = 0;
    return moveHandle(zoom, hx, hy) && std::hypot(cx - hx, cy - hy) <= kHandleHit / zoom;
}

bool CardCanvas::addChildBtn(float zoom, float &bx, float &by) const
{
    // 只选中一张卡片时才有；拖动、改大小、框选、选字时收起，免得跟着晃
    if (selCards.size() != 1 || !selLink.empty() || !selFrame.empty() || drag_ == Drag::CardMove ||
        drag_ == Drag::CardResize || drag_ == Drag::Box || drag_ == Drag::TextSel) {
        return false;
    }
    auto r = rects.find(selCards[0]);
    if (r == rects.end()) {
        return false;
    }
    bx = r->second.r() + kAddGap / std::max(zoom, 0.01f);
    by = r->second.y + r->second.h / 2;
    return true;
}

bool CardCanvas::addSiblingBtn(float zoom, float &bx, float &by) const
{
    // 只选中一张有上游父卡片的卡片时在底部显示“＋ 同级”；拖动、改大小、框选、选字时收起
    if (selCards.size() != 1 || !selLink.empty() || !selFrame.empty() || drag_ == Drag::CardMove ||
        drag_ == Drag::CardResize || drag_ == Drag::Box || drag_ == Drag::TextSel) {
        return false;
    }
    if (treeParent(selCards[0]).empty()) {
        return false;
    }
    auto r = rects.find(selCards[0]);
    if (r == rects.end()) {
        return false;
    }
    bx = r->second.cx();
    by = r->second.b() + kAddGap / std::max(zoom, 0.01f);
    return true;
}

bool CardCanvas::collapseBtn(const std::string &id, float &bx, float &by) const
{
    auto it = rects.find(id);
    if (it == rects.end() || treeChildren(id).empty()) {
        return false;
    }
    bx = it->second.x - 11;
    by = it->second.y + it->second.h / 2;
    return true;
}

std::string CardCanvas::hitCollapse(float cx, float cy, float zoom) const
{
    // 07 文档 M3：命中区 ≥ 32 px。视图上 18 vp 半径；缩得很小时不超过 22（内容坐标），免得盖住卡片本身
    const float rad = std::min(18 / std::max(zoom, 0.01f), 22.0f);
    std::string best;
    float bd = rad;
    for (const auto &kv : rects) {
        float bx = 0, by = 0;
        if (!collapseBtn(kv.first, bx, by)) {
            continue;
        }
        const float dd = std::hypot(cx - bx, cy - by);
        if (dd <= bd) {
            bd = dd;
            best = kv.first;
        }
    }
    return best;
}

bool CardCanvas::hitAddChild(float cx, float cy, float zoom) const
{
    float bx = 0, by = 0;
    return addChildBtn(zoom, bx, by) && std::hypot(cx - bx, cy - by) <= kAddHit / std::max(zoom, 0.01f);
}

bool CardCanvas::hitAddSibling(float cx, float cy, float zoom) const
{
    float bx = 0, by = 0;
    return addSiblingBtn(zoom, bx, by) && std::hypot(cx - bx, cy - by) <= kAddHit / std::max(zoom, 0.01f);
}

float CardCanvas::cornerThr(const CRect &r, float zoom)
{
    // 视图 14 逻辑像素，但不超过卡片短边的 1/5：画布缩小、卡片在屏幕上很小时，四角的判定范围不能盖住文字
    // （真机：缩到约 35% 时点第一行开头被当成拖左下角，光标定不过去）。外壳 C 层按状态里 ports 的第三个数用同一范围
    return std::min(14 / std::max(zoom, 0.01f), std::min(r.w, r.h) * 0.2f);
}

bool CardCanvas::cornerAt(float cx, float cy, float zoom, std::string &id, int &i, int &k) const
{
    for (const auto &sid : selCards) {
        auto it = rects.find(sid);
        if (it == rects.end()) {
            continue;
        }
        const CRect &r = it->second;
        const float thr = cornerThr(r, zoom);
        const float xs[2] = {r.x, r.r()}, ys[2] = {r.y, r.b()};
        for (int a = 0; a < 2; ++a) {
            for (int b = 0; b < 2; ++b) {
                if (std::hypot(cx - xs[a], cy - ys[b]) <= thr) {
                    id = sid;
                    i = a;
                    k = b;
                    return true;
                }
            }
        }
    }
    return false;
}

bool CardCanvas::hitResize(float cx, float cy, float zoom) const
{
    std::string id;
    int i = 0, k = 0;
    return cornerAt(cx, cy, zoom, id, i, k);
}

bool CardCanvas::layeredDrag() const
{
    return drag_ == Drag::CardMove || drag_ == Drag::CardResize || drag_ == Drag::FrameMove ||
           drag_ == Drag::LinkFromPort;
}

bool CardCanvas::moving(const std::string &cardId) const
{
    return (drag_ == Drag::CardMove || drag_ == Drag::CardResize || drag_ == Drag::FrameMove) &&
           dragOrig_.count(cardId) != 0;
}

void CardCanvas::beginMove()
{
    for (const auto &id : selCards) {
        if (const Card *k = card(id)) {
            dragOrig_[id] = {k->x, k->y};
        }
        if (withDownstream) {
            std::vector<std::string> stack = treeChildren(id);
            while (!stack.empty()) {
                const std::string g = stack.back();
                stack.pop_back();
                if (dragOrig_.count(g) == 0) {
                    const Card *gc = card(g);
                    dragOrig_[g] = {gc->x, gc->y};
                    for (const auto &h : treeChildren(g)) {
                        stack.push_back(h);
                    }
                }
            }
        }
    }
}

bool CardCanvas::bounds(float &x0, float &y0, float &x1, float &y1) const
{
    bool any = false;
    auto add = [&](float ax, float ay, float bx, float by) {
        if (!any) {
            x0 = ax;
            y0 = ay;
            x1 = bx;
            y1 = by;
            any = true;
            return;
        }
        x0 = std::min(x0, ax);
        y0 = std::min(y0, ay);
        x1 = std::max(x1, bx);
        y1 = std::max(y1, by);
    };
    for (const auto &kv : rects) {
        add(kv.second.x, kv.second.y, kv.second.r(), kv.second.b());
    }
    for (const auto &f : d->frames) {
        add(f.x, f.y, f.x + f.w, f.y + f.h);
    }
    return any;
}

// ---------------- 建卡 / 连线 ----------------

std::string CardCanvas::newId(const char *prefix)
{
    return std::string(prefix) + std::to_string(d->nextId++);
}

std::string CardCanvas::colorFor(const std::string &fromCard) const
{
    if (const Card *c = card(fromCard)) {
        if (!c->color.empty()) {
            return c->color;
        }
    }
    return kColorCycle[d->cards.size() % (sizeof(kColorCycle) / sizeof(kColorCycle[0]))];
}

std::string CardCanvas::addCard(float cx, float cy, const std::string &title, const std::string &color)
{
    Card c;
    c.id = newId("c");
    c.title = title;
    c.color = color;
    c.x = grid ? snap(cx) : cx;
    c.y = grid ? snap(cy) : cy;
    d->cards.push_back(c);
    relayout();
    assignFrame(c.id);
    return c.id;
}

std::string CardCanvas::addLink(const std::string &from, const std::string &to, const std::string &kind)
{
    if (from == to || card(from) == nullptr || card(to) == nullptr) {
        return "";
    }
    for (const auto &l : d->links) {
        if ((l.from == from && l.to == to) || (l.from == to && l.to == from)) {
            return "";  // 两张卡片之间只连一条
        }
    }
    Link l;
    l.id = newId("l");
    l.from = from;
    l.to = to;
    l.kind = kind;
    if (kind == "tree") {
        // 规则：层级线不成环；一张卡片只能有一条层级线进来
        if (isAncestor(to, from) || from == to) {
            l.kind = "rel";
            toast = "层级线不能成环，已改为关系线";
            ++toastRev;
        } else if (!treeParent(to).empty()) {
            l.kind = "rel";
            toast = "这张卡片已有上游，已改为关系线";
            ++toastRev;
        }
    }
    if (l.kind == "rel") {
        l.arrow = "to";
    }
    d->links.push_back(l);
    return l.id;
}

void CardCanvas::assignFrame(const std::string &cardId)
{
    Card *c = card(cardId);
    auto r = rects.find(cardId);
    if (c == nullptr || r == rects.end()) {
        return;
    }
    std::string best;
    float bestA = 1e30f;
    for (const auto &f : d->frames) {
        const float cx = r->second.cx(), cy = r->second.cy();
        if (cx >= f.x && cx <= f.x + f.w && cy >= f.y && cy <= f.y + f.h && f.w * f.h < bestA) {
            bestA = f.w * f.h;
            best = f.id;
        }
    }
    c->frame = best;
}

void CardCanvas::deleteCards(const std::vector<std::string> &ids)
{
    std::set<std::string> dead(ids.begin(), ids.end());
    d->cards.erase(std::remove_if(d->cards.begin(), d->cards.end(),
                                  [&](const Card &c) { return dead.count(c.id) != 0; }),
                   d->cards.end());
    d->links.erase(std::remove_if(d->links.begin(), d->links.end(),
                                  [&](const Link &l) { return dead.count(l.from) != 0 || dead.count(l.to) != 0; }),
                   d->links.end());
    selCards.clear();
    relayout();
}

void CardCanvas::tidy(const std::vector<std::string> &ids)
{
    relayout();
    std::set<std::string> s;
    for (const auto &id : ids) {
        if (rects.count(id) != 0) {
            s.insert(id);
        }
    }
    if (s.empty()) {
        return;
    }
    std::function<float(const std::string &)> subH = [&](const std::string &id) -> float {
        float sum = 0;
        int n = 0;
        for (const auto &k : treeChildren(id)) {
            if (s.count(k) != 0) {
                sum += subH(k);
                ++n;
            }
        }
        if (n > 0) {
            sum += kRowGap * static_cast<float>(n - 1);
        }
        return std::max(rects[id].h, sum);
    };
    std::function<void(const std::string &, float, float)> place = [&](const std::string &id, float x, float top) {
        Card *c = card(id);
        const float h = subH(id);
        c->x = snap(x);
        // y 不吸附网格：卡片高度不是 8 的倍数时吸附会让兄弟间距 8 / 16 / 24 交错（07 M4 要求等距）
        c->y = top + h / 2 - rects[id].h / 2;
        float sum = 0;
        std::vector<std::string> kids;
        for (const auto &k : treeChildren(id)) {
            if (s.count(k) != 0) {
                kids.push_back(k);
                sum += subH(k);
            }
        }
        if (!kids.empty()) {
            sum += kRowGap * static_cast<float>(kids.size() - 1);
        }
        float y = top + h / 2 - sum / 2;
        for (const auto &k : kids) {
            place(k, x + rects[id].w + kColGap, y);
            y += subH(k) + kRowGap;
        }
    };
    for (const auto &id : s) {
        const std::string p = treeParent(id);
        if (!p.empty() && s.count(p) != 0) {
            continue;  // 不是这一组的根
        }
        const CRect r = rects[id];
        place(id, r.x, r.cy() - subH(id) / 2);
    }
    relayout();
}

namespace {
constexpr double kAnimMs = 220;
double steadyMs()
{
    return std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now().time_since_epoch()).count();
}
}  // namespace

float CardCanvas::animRemain(double nowMs) const
{
    if (anim_.empty()) {
        return 0;
    }
    const double t = (nowMs - animStart_) / kAnimMs;
    if (t >= 1) {
        return 0;
    }
    const float u = static_cast<float>(1 - std::max(0.0, t));
    return u * u * u;  // 缓出：剩余比例 (1 − t)³
}

bool CardCanvas::animate(double nowMs)
{
    const float k = animRemain(nowMs);
    if (k <= 0) {
        anim_.clear();
        return false;
    }
    for (const auto &kv : anim_) {
        auto it = rects.find(kv.first);
        if (it != rects.end()) {
            it->second.x += kv.second.first * k;
            it->second.y += kv.second.second * k;
        }
    }
    return true;
}

void CardCanvas::autoTidy(const std::string &id)
{
    // 往上找树根；遇到手动拖过的（pinned）卡片就停在它：它和它上面的都不动，只排它下面
    std::string root = id;
    std::set<std::string> seen{id};
    for (std::string p = treeParent(root); !p.empty() && seen.insert(p).second; p = treeParent(root)) {
        root = p;
        const Card *pc = card(p);
        if (pc != nullptr && pc->pinned) {
            break;
        }
    }
    // 组 = 组根 + 全部下游，跳过其他 pinned 卡片连同它们的下游（不动别的树和手动放过的卡片）
    std::vector<std::string> ids{root};
    std::set<std::string> in{root};
    for (size_t i = 0; i < ids.size(); ++i) {
        for (const auto &k : treeChildren(ids[i])) {
            const Card *kc = card(k);
            if (kc != nullptr && !kc->pinned && in.insert(k).second) {
                ids.push_back(k);
            }
        }
    }
    if (ids.size() <= 1) {
        return;
    }
    // 记下整理前的显示位置（上一段动画没走完的，从当前显示位置接着走）
    const double now = steadyMs();
    const float kPrev = animRemain(now);
    std::map<std::string, std::pair<float, float>> from;
    for (const auto &k : ids) {
        if (const Card *c = card(k)) {
            float fx = c->x, fy = c->y;
            auto a = anim_.find(k);
            if (a != anim_.end()) {
                fx += a->second.first * kPrev;
                fy += a->second.second * kPrev;
            }
            from[k] = {fx, fy};
        }
    }
    tidy(ids);
    if (!animOn) {
        anim_.clear();
        return;
    }
    std::map<std::string, std::pair<float, float>> next;
    for (const auto &kv : anim_) {
        if (from.count(kv.first) == 0 && card(kv.first) != nullptr && kPrev > 0) {
            next[kv.first] = {kv.second.first * kPrev, kv.second.second * kPrev};  // 别处还在走的，按当前位置重新起算
        }
    }
    for (const auto &kv : from) {
        const Card *c = card(kv.first);
        if (c == nullptr) {
            continue;
        }
        const float dx = kv.second.first - c->x, dy = kv.second.second - c->y;
        if (std::fabs(dx) + std::fabs(dy) > 0.5f) {
            next[kv.first] = {dx, dy};
        }
    }
    anim_ = next;
    animStart_ = now;
}

bool CardCanvas::reparent(const std::string &id, const std::string &parent)
{
    const Card *pc = card(parent);
    if (id == parent || card(id) == nullptr || pc == nullptr || isAncestor(id, parent)) {
        return false;
    }
    // 去掉原来进来的层级线，以及两张卡片之间已有的线（两张卡片之间只连一条）
    d->links.erase(std::remove_if(d->links.begin(), d->links.end(),
                                  [&](const Link &l) {
                                      return (l.kind == "tree" && l.to == id) || (l.from == parent && l.to == id) ||
                                             (l.from == id && l.to == parent);
                                  }),
                   d->links.end());
    addLink(parent, id, "tree");
    // 只摆放被拖的这张（连同它的下游）：排到新上一级右侧那一列、已有下一级的最下面；
    // 其他卡片不动（用户手摆的位置、所在容器都不变），想整体排齐用“整理”
    relayout();
    auto pr = rects.find(parent);
    auto mr = rects.find(id);
    Card *mc = card(id);
    if (pr != rects.end() && mr != rects.end() && mc != nullptr) {
        float colX = pr->second.r() + kColGap, bottom = -1e30f;
        bool any = false;
        for (const auto &k : treeChildren(parent)) {
            auto kr = rects.find(k);
            if (k == id || kr == rects.end()) {
                continue;
            }
            colX = any ? std::min(colX, kr->second.x) : kr->second.x;
            bottom = std::max(bottom, kr->second.b());
            any = true;
        }
        mc->x = snap(colX);
        mc->y = snap(any ? bottom + kRowGap : pr->second.cy() - mr->second.h / 2);
        std::vector<std::string> ids{id};
        for (size_t i = 0; i < ids.size(); ++i) {
            for (const auto &k : treeChildren(ids[i])) {
                ids.push_back(k);
            }
        }
        tidy(ids);  // 它自己的下游跟着排在它右侧
        // 压到别的卡片就整组往下挪，直到不重叠
        const std::set<std::string> mine(ids.begin(), ids.end());
        for (int guard = 0; guard < 40; ++guard) {
            relayout();
            float push = 0;
            for (const auto &k : ids) {
                auto kr = rects.find(k);
                if (kr == rects.end()) {
                    continue;
                }
                for (const auto &o : rects) {
                    const CRect &a = kr->second, &b = o.second;
                    if (mine.count(o.first) == 0 && a.x < b.r() && b.x < a.r() && a.y < b.b() && b.y < a.b()) {
                        push = std::max(push, b.b() - a.y + kRowGap);
                    }
                }
            }
            if (push <= 0) {
                break;
            }
            for (const auto &k : ids) {
                if (Card *kc = card(k)) {
                    kc->y = snap(kc->y + push);
                }
            }
        }
        for (const auto &k : ids) {
            assignFrame(k);
        }
    }
    toast = pc->title.empty() ? std::string("已挂到上一级下面") : "已挂到「" + pc->title + "」下面";
    ++toastRev;
    selCards = {id};
    selLink.clear();
    selFrame.clear();
    ++selRev;
    return true;
}

void CardCanvas::moveSelection(float dx, float dy, bool snapIt)
{
    for (const auto &id : selCards) {
        if (Card *c = card(id)) {
            c->x = snapIt ? snap(c->x + dx) : c->x + dx;
            c->y = snapIt ? snap(c->y + dy) : c->y + dy;
        }
    }
    relayout();
}

// ---------------- 指针 ----------------

bool CardCanvas::down(float cx, float cy, const std::string &device, const std::string &tool, double tMs, float zoom)
{
    (void)tMs;
    zoom_ = zoom;
    ++dragGen_;
    downX_ = lastX_ = curX_ = cx;
    downY_ = lastY_ = curY_ = cy;
    guideX_.clear();
    guideY_.clear();
    dragOrig_.clear();
    relayout();
    // 卡片右侧“＋”（下游）与底部“＋”（同级）：松手时还在钮上才新建（按下后滑走 = 取消）
    if (hitAddChild(cx, cy, zoom)) {
        drag_ = Drag::AddPress;
        dragId_ = primary();
        return true;
    }
    if (hitAddSibling(cx, cy, zoom)) {
        drag_ = Drag::AddSiblingPress;
        dragId_ = primary();
        return true;
    }
    // 卡片左侧折叠钮 ⊖：松手时还在钮上才折叠 / 展开（07 文档 M3：原来只画了钮，点了没反应）
    {
        const std::string cid = hitCollapse(cx, cy, zoom);
        if (!cid.empty()) {
            drag_ = Drag::CollapsePress;
            dragId_ = cid;
            return true;
        }
    }
    // 移动把手：按下即开始移动（不用先过 6 vp 阈值）
    if (hitMoveHandle(cx, cy, zoom)) {
        touch();
        dragId_ = primary();
        beginMove();
        drag_ = Drag::CardMove;
        return true;
    }
    // 四边连接点不再能拖着拉线：用户反馈“移动卡片很容易误触到四方节点导致引出线”。
    // 连线走卡片工具栏“连线”按钮 + 点目标卡片（命令 link_cards），按住卡片哪里拖都是移动。
    // 选中卡片的四角把手：改宽度和高度
    {
        std::string id;
        int i = 0, k = 0;
        if (cornerAt(cx, cy, zoom, id, i, k)) {
            const CRect &r = rects[id];
            drag_ = Drag::CardResize;
            dragId_ = id;
            resizeLeft_ = i == 0;
            resizeTop_ = k == 0;
            dragW0_ = r.w;
            dragH0_ = r.h;
            dragOrig_[id] = {r.x, r.y};
            return true;
        }
    }
    // 选中容器的右下角：改大小
    if (Frame *f = frame(selFrame)) {
        if (std::hypot(cx - (f->x + f->w), cy - (f->y + f->h)) <= 16 / zoom) {
            drag_ = Drag::FrameResize;
            dragId_ = f->id;
            dragOrig_[f->id] = {f->w, f->h};
            return true;
        }
    }
    const std::string c = hitCard(cx, cy);
    if (!c.empty()) {
        drag_ = Drag::CardPress;
        dragId_ = c;
        return true;
    }
    const std::string l = hitLink(cx, cy, zoom);
    if (!l.empty()) {
        drag_ = Drag::LinkPress;
        dragId_ = l;
        return true;
    }
    const std::string fb = hitFrameBar(cx, cy);
    if (!fb.empty()) {
        drag_ = Drag::FramePress;
        dragId_ = fb;
        return true;
    }
    if (device != "finger" && (tool == "select" || tool == "hand")) {
        drag_ = Drag::Box;  // 笔 / 鼠标在“选择”工具下框选（手指在空白处是平移）
        return true;
    }
    drag_ = Drag::None;
    return false;
}

bool CardCanvas::move(float cx, float cy)
{
    curX_ = cx;
    curY_ = cy;
    const float moved = std::hypot(cx - downX_, cy - downY_);
    const float thr = 6 / zoom_;
    switch (drag_) {
        case Drag::CardPress:
            if (moved <= thr) {
                return false;
            }
            if (dragId_ == caretCard && caretIdx >= 0) {
                // 手写编辑中：在卡片文字上拖 = 选字（学 Word / Visio；移动卡片用上方的移动把手）
                const std::string part = partAt(dragId_, downX_, downY_);
                if (part == "title" || part == "body") {
                    drag_ = Drag::TextSel;
                    tsCard = dragId_;
                    tsPart = part;
                    tsA = caretAt(dragId_, part, downX_, downY_);
                    tsB = caretAt(dragId_, part, cx, cy);
                    return true;
                }
            }
            if (!selected(dragId_)) {
                selCards = {dragId_};
                selLink.clear();
                selFrame.clear();
            }
            touch();
            anim_.clear();  // 手拖接管位置，整理动画不再走
            relayout();
            beginMove();
            drag_ = Drag::CardMove;
            // fallthrough
        case Drag::CardMove: {
            const auto o = dragOrig_[dragId_];
            float nx = o.first + (cx - downX_), ny = o.second + (cy - downY_);
            if (grid) {
                nx = snap(nx);
                ny = snap(ny);
            }
            // 智能参考线：与其他卡片左 / 中 / 右、上 / 中 / 下对齐时吸附
            guideX_.clear();
            guideY_.clear();
            const CRect me = rects[dragId_];
            const float gthr = 6 / zoom_;
            float bestDx = gthr, bestDy = gthr, adjX = 0, adjY = 0, gx = 0, gy = 0;
            const float mine[3] = {nx, nx + me.w / 2, nx + me.w};
            const float mineY[3] = {ny, ny + me.h / 2, ny + me.h};
            for (const auto &kv : rects) {
                if (dragOrig_.count(kv.first) != 0) {
                    continue;
                }
                const float other[3] = {kv.second.x, kv.second.cx(), kv.second.r()};
                const float otherY[3] = {kv.second.y, kv.second.cy(), kv.second.b()};
                for (int i = 0; i < 3; ++i) {
                    for (int k = 0; k < 3; ++k) {
                        if (std::fabs(mine[i] - other[k]) < bestDx) {
                            bestDx = std::fabs(mine[i] - other[k]);
                            adjX = other[k] - mine[i];
                            gx = other[k];
                        }
                        if (std::fabs(mineY[i] - otherY[k]) < bestDy) {
                            bestDy = std::fabs(mineY[i] - otherY[k]);
                            adjY = otherY[k] - mineY[i];
                            gy = otherY[k];
                        }
                    }
                }
            }
            if (bestDx < gthr) {
                nx += adjX;
                guideX_.push_back(gx);
            }
            if (bestDy < gthr) {
                ny += adjY;
                guideY_.push_back(gy);
            }
            const float dx = nx - o.first, dy = ny - o.second;
            for (const auto &kv : dragOrig_) {
                if (Card *k = card(kv.first)) {
                    k->x = kv.second.first + dx;
                    k->y = kv.second.second + dy;
                }
            }
            relayout();
            // 拖一张卡片停在另一张卡片上：目标高亮，松手就挂到它下面（换上一级）；不能挂到自己的下游
            dropTarget_.clear();
            if (selCards.size() == 1) {
                for (auto it = d->cards.rbegin(); it != d->cards.rend(); ++it) {
                    auto r = rects.find(it->id);
                    if (dragOrig_.count(it->id) == 0 && r != rects.end() && r->second.hit(cx, cy) &&
                        !isAncestor(dragId_, it->id)) {
                        dropTarget_ = it->id;
                        break;
                    }
                }
            }
            return true;
        }
        case Drag::TextSel:
            tsB = caretAt(tsCard, tsPart, cx, cy);
            return true;
        case Drag::CardResize: {
            Card *k = card(dragId_);
            if (k == nullptr) {
                return false;
            }
            if (dragOrig_.size() == 1 && moved > 0) {
                touch();
                dragOrig_["_touched"] = {0, 0};
            }
            const auto o = dragOrig_[dragId_];
            // 宽 / 高各自挪过 4 vp 才改（只想拉高时不会顺带把宽度吸附变了，反之亦然）
            const float dx = cx - downX_;
            if (std::fabs(dx) > 4 / zoom_ || k->w > 0) {
                float w = dragW0_ + (resizeLeft_ ? -dx : dx);
                w = std::max(kMinW, std::min(kMaxResizeW, grid ? snap(w) : w));
                k->w = w;
                if (resizeLeft_) {
                    k->x = o.first + dragW0_ - w;
                }
            }
            // 高度不低于内容
            const float dy = cy - downY_;
            if (std::fabs(dy) > 4 / zoom_ || k->h > 0) {
                relayout();
                auto a = autoH.find(k->id);
                const float hmin = a != autoH.end() ? a->second : kMinH;
                float h = dragH0_ + (resizeTop_ ? -dy : dy);
                h = std::max(hmin, std::min(kMaxResizeH, grid ? snap(h) : h));
                k->h = h > hmin + 0.5f ? h : 0;  // 拉回到内容高度 = 恢复自动
                if (resizeTop_) {
                    k->y = o.second + dragH0_ - h;
                }
            }
            relayout();
            return true;
        }
        case Drag::LinkFromPort:
            linkTarget_ = hitCard(cx, cy);
            if (linkTarget_ == dragId_) {
                linkTarget_.clear();
            }
            return true;
        case Drag::FramePress:
            if (moved <= thr) {
                return false;
            }
            touch();
            if (const Frame *f = frame(dragId_)) {
                dragOrig_[dragId_] = {f->x, f->y};
            }
            for (const auto &c : d->cards) {
                if (c.frame == dragId_) {
                    dragOrig_[c.id] = {c.x, c.y};
                }
            }
            drag_ = Drag::FrameMove;
            // fallthrough
        case Drag::FrameMove: {
            float dx = cx - downX_, dy = cy - downY_;
            if (grid) {
                dx = snap(dx);
                dy = snap(dy);
            }
            for (const auto &kv : dragOrig_) {
                if (Frame *f = frame(kv.first)) {
                    f->x = kv.second.first + dx;
                    f->y = kv.second.second + dy;
                } else if (Card *k = card(kv.first)) {
                    k->x = kv.second.first + dx;
                    k->y = kv.second.second + dy;
                }
            }
            relayout();
            return true;
        }
        case Drag::FrameResize: {
            Frame *f = frame(dragId_);
            if (f == nullptr) {
                return false;
            }
            if (dragOrig_.size() == 1) {
                touch();
                dragOrig_["_touched"] = {0, 0};
            }
            const auto o = dragOrig_[dragId_];
            f->w = std::max(160.0f, grid ? snap(o.first + cx - downX_) : o.first + cx - downX_);
            f->h = std::max(120.0f, grid ? snap(o.second + cy - downY_) : o.second + cy - downY_);
            return true;
        }
        case Drag::Box:
            return true;
        default:
            return false;
    }
}

bool CardCanvas::up(float cx, float cy, bool cancel, double tMs)
{
    (void)tMs;
    const Drag drag = drag_;
    drag_ = Drag::None;
    guideX_.clear();
    guideY_.clear();
    bool changed = false;
    switch (drag) {
        case Drag::CollapsePress: {
            float bx = 0, by = 0;
            Card *cc = card(dragId_);
            if (cancel || cc == nullptr || !collapseBtn(dragId_, bx, by) ||
                std::hypot(cx - bx, cy - by) > std::min(18 / std::max(zoom_, 0.01f), 22.0f) * 1.5f) {
                break;
            }
            touch();
            cc->collapsed = !cc->collapsed;
            relayout();
            changed = true;
            break;
        }
        case Drag::AddPress: {
            // 卡片右侧“＋”：新建空白下一级，选中并标 fresh=true（不强弹重面板）
            float bx = 0, by = 0;
            if (cancel || card(dragId_) == nullptr || !addChildBtn(zoom_, bx, by) ||
                std::hypot(cx - bx, cy - by) > kAddHit / std::max(zoom_, 0.01f)) {
                break;
            }
            touch();
            if (Card *pc = card(dragId_); pc != nullptr && pc->collapsed) {
                pc->collapsed = false;  // 折叠着加下一级会看不见：先展开（与加卡片算一步撤销）
                relayout();
            }
            const std::string id = addChildCard(dragId_);
            autoTidy(id);  // 07 M4：加完就排好这一棵树
            selCards = {id};
            selLink.clear();
            selFrame.clear();
            ++selRev;
            relayout();
            editCard = id;
            editPart = "title";
            editIndex = 0;
            editMath = -1;
            editFresh = true;
            ++editRev;
            changed = true;
            break;
        }
        case Drag::AddSiblingPress: {
            // 卡片底部“＋”：新建空白同级卡片，选中并标 fresh=true
            float bx = 0, by = 0;
            if (cancel || card(dragId_) == nullptr || !addSiblingBtn(zoom_, bx, by) ||
                std::hypot(cx - bx, cy - by) > kAddHit / std::max(zoom_, 0.01f)) {
                break;
            }
            touch();
            const std::string id = addSiblingCard(dragId_);
            autoTidy(id);
            selCards = {id};
            selLink.clear();
            selFrame.clear();
            ++selRev;
            relayout();
            editCard = id;
            editPart = "title";
            editIndex = 0;
            editMath = -1;
            editFresh = true;
            ++editRev;
            changed = true;
            break;
        }
        case Drag::CardPress:
            if (!cancel) {
                tapCard(dragId_, downX_, downY_);
            }
            break;
        case Drag::TextSel:
            ++tsRev;  // 外壳据此读选区（起止相同 = 只是挪了光标）
            break;
        case Drag::CardMove:
            if (!cancel && !dropTarget_.empty()) {
                reparent(dragId_, dropTarget_);
                if (Card *mc = card(dragId_)) {
                    mc->pinned = false;  // 改挂到新上游：位置由排版决定
                }
            } else {
                for (const auto &kv : dragOrig_) {
                    assignFrame(kv.first);
                }
                if (!cancel) {
                    // 07 M4：手动拖过的卡片钉住，之后加层级自动整理时不动它
                    for (const auto &id : selCards) {
                        Card *mc = card(id);
                        auto o = dragOrig_.find(id);
                        if (mc != nullptr && o != dragOrig_.end() &&
                            (std::fabs(mc->x - o->second.first) > 0.5f || std::fabs(mc->y - o->second.second) > 0.5f)) {
                            mc->pinned = true;
                        }
                    }
                }
            }
            dropTarget_.clear();
            changed = true;
            break;
        case Drag::CardResize:
        case Drag::FrameMove:
        case Drag::FrameResize:
            changed = dragOrig_.size() > 1;
            break;
        case Drag::LinkFromPort: {
            if (cancel) {
                break;
            }
            if (!linkTarget_.empty()) {
                touch();
                if (!addLink(dragId_, linkTarget_, "tree").empty()) {
                    changed = true;
                }
            }
            // 松手在空白处什么都不做：用户反馈“手一动下一级就自己拖出来了”，新建下一级只用工具栏的“下游”按钮
            relayout();
            break;
        }
        case Drag::LinkPress:
            if (!cancel) {
                selLink = dragId_;
                selCards.clear();
                selFrame.clear();
                ++selRev;
            }
            break;
        case Drag::FramePress:
            if (!cancel) {
                selFrame = dragId_;
                selCards.clear();
                selLink.clear();
                ++selRev;
            }
            break;
        case Drag::Box: {
            const float x0 = std::min(downX_, cx), x1 = std::max(downX_, cx);
            const float y0 = std::min(downY_, cy), y1 = std::max(downY_, cy);
            selCards.clear();
            for (const auto &c : d->cards) {
                auto r = rects.find(c.id);
                if (r != rects.end() && r->second.r() >= x0 && r->second.x <= x1 && r->second.b() >= y0 && r->second.y <= y1) {
                    selCards.push_back(c.id);
                }
            }
            selLink.clear();
            selFrame.clear();
            ++selRev;
            break;
        }
        default:
            break;
    }
    linkTarget_.clear();
    dragOrig_.clear();
    return changed;
}

void CardCanvas::tapCard(const std::string &id, float cx, float cy)
{
    if (card(id) == nullptr) {
        return;
    }
    if (selCards.size() == 1 && selCards[0] == id && selLink.empty() && selFrame.empty()) {
        // 再点一下已选中的卡片 = 编辑点中的那一块（标题 / 正文 / 公式）
        editCard = id;
        editPart = partAt(id, cx, cy);
        editIndex = caretAt(id, editPart, cx, cy);
        editMath = editPart == "body" ? mathAt(id, cx, cy) : -1;
        editFresh = false;
        ++editRev;
        return;
    }
    selCards = {id};
    selLink.clear();
    selFrame.clear();
    ++selRev;
}

bool CardCanvas::tapEmpty(float cx, float cy, double tMs)
{
    const bool dbl = tMs - lastEmptyTap_ < 350 && std::hypot(cx - lastEmptyX_, cy - lastEmptyY_) < 24 / zoom_;
    if (dbl) {
        lastEmptyTap_ = -1e9;
        touch();
        const std::string id = addCard(cx - kMinW / 2, cy - kMinH / 2, "", colorFor(""));
        selCards = {id};
        selLink.clear();
        selFrame.clear();
        ++selRev;
        editCard = id;
        editPart = "title";
        editIndex = 0;
        editMath = -1;
        editFresh = false;  // 双击空白明确意图就是立即输入标题
        ++editRev;
        return true;
    }
    lastEmptyTap_ = tMs;
    lastEmptyX_ = cx;
    lastEmptyY_ = cy;
    if (!selCards.empty() || !selLink.empty() || !selFrame.empty()) {
        selCards.clear();
        selLink.clear();
        selFrame.clear();
        ++selRev;
    }
    return false;
}

std::string CardCanvas::addChildCard(const std::string &p)
{
    // 新建相连子卡片：放在右侧，排在已有子卡片下面
    const CRect r = rects[p];
    float y = r.y;
    for (const auto &c : treeChildren(p)) {
        if (rects.count(c) != 0) {
            y = std::max(y, rects[c].b() + kRowGap);
        }
    }
    const std::string id = addCard(r.r() + kColGap, y, "", colorFor(p));
    addLink(p, id, "tree");
    return id;
}

std::string CardCanvas::addSiblingCard(const std::string &p)
{
    // 同级 = 与当前卡片连到同一个上游卡片；没有上游就放在下方、不连线
    const CRect r = rects[p];
    const std::string up = treeParent(p);
    const std::string id = addCard(r.x, r.b() + kRowGap, "", colorFor(p));
    if (!up.empty()) {
        addLink(up, id, "tree");
        // 兄弟按纵向位置排序：放在当前卡片和下一个兄弟之间（不吸附网格，免得和下一个兄弟同高排错位）
        if (Card *nc = card(id)) {
            nc->y = r.b() + kRowGap * 0.5f;
        }
    }
    return id;
}

bool CardCanvas::key(const std::string &k, std::string &result)
{
    result = "{\"ok\":true}";
    relayout();
    const std::string p = primary();
    if (k == "Delete" || k == "Backspace") {
        if (!selCards.empty()) {
            touch();
            deleteCards(selCards);
            return true;
        }
        if (!selLink.empty()) {
            touch();
            d->links.erase(std::remove_if(d->links.begin(), d->links.end(), [&](const Link &l) { return l.id == selLink; }),
                           d->links.end());
            selLink.clear();
            return true;
        }
        return false;
    }
    if (p.empty()) {
        return false;
    }
    if (k == "Tab" || k == "Enter") {
        touch();
        const std::string id = k == "Tab" ? addChildCard(p) : addSiblingCard(p);
        autoTidy(id);  // 07 M4：加完就排好这一棵树（XMind / MindNode 都是加节点即排好）
        selCards = {id};
        ++selRev;
        relayout();
        result = "{\"ok\":true,\"node\":" + quote(id) + "}";
        return true;
    }
    if (k == " ") {
        if (!treeChildren(p).empty()) {
            touch();
            card(p)->collapsed = !card(p)->collapsed;
            relayout();
            return true;
        }
        return false;
    }
    const float step = kGrid;
    float dx = 0, dy = 0;
    if (k == "ArrowLeft") {
        dx = -step;
    } else if (k == "ArrowRight") {
        dx = step;
    } else if (k == "ArrowUp") {
        dy = -step;
    } else if (k == "ArrowDown") {
        dy = step;
    } else {
        return false;
    }
    touch();
    moveSelection(dx, dy, false);
    return true;
}

// ---------------- 命令 ----------------

std::string CardCanvas::command(const Json &j, const CView &v, bool &changed)
{
    const std::string cmd = j.str("cmd");
    relayout();
    auto resolve = [&](const std::string &raw) -> std::string {
        if (raw == "$selection" || raw.empty()) {
            return primary();
        }
        if (raw == "$root") {
            return d->cards.empty() ? "" : d->cards[0].id;
        }
        return raw;
    };
    auto centerX = [&]() { return (v.viewW / 2 - v.panX) / v.zoom; };
    auto centerY = [&]() { return (v.viewH / 2 - v.panY) / v.zoom; };
    auto okNode = [](const std::string &id) { return "{\"ok\":true,\"node\":" + quote(id) + "}"; };

    if (cmd == "set_anim") {
        // 整理动画开关（07 M4）：关掉后加层级直接跳到排好的位置
        animOn = j.boolean("on", true);
        anim_.clear();
        return "{\"ok\":true}";
    }
    if (cmd == "debug_fill") {
        // 性能基线（文档/06 D6）：清空后铺 cards 张卡片（40 列网格）+ links 条线
        // （前 cards−1 条是层级线、每张挂 3 个下游成一棵树，其余为固定种子的随机关系线），只排一次版
        touch();
        const int n = std::max(1, std::min(5000, static_cast<int>(j.num("cards", 1000))));
        const int m = std::max(0, std::min(10000, static_cast<int>(j.num("links", 1500))));
        static const char *kCols[] = {"sky", "rose", "amber", "lemon", "mint", "teal", "violet", "pink"};
        d->cards.clear();
        d->links.clear();
        d->frames.clear();
        for (int i = 0; i < n; ++i) {
            Card c;
            c.id = newId("c");
            c.title = "卡片 " + std::to_string(i + 1);
            c.color = kCols[i % 8];
            c.x = static_cast<float>(i % 40) * 240.0f;
            c.y = static_cast<float>(i / 40) * 120.0f;
            d->cards.push_back(c);
        }
        int made = 0;
        for (int i = 1; i < n && made < m; ++i, ++made) {
            Link l;
            l.id = newId("l");
            l.from = d->cards[static_cast<size_t>((i - 1) / 3)].id;
            l.to = d->cards[static_cast<size_t>(i)].id;
            d->links.push_back(l);
        }
        unsigned seed = 12345u;
        while (made < m && n > 1) {
            seed = seed * 1103515245u + 12345u;
            const int a = static_cast<int>((seed >> 8) % static_cast<unsigned>(n));
            seed = seed * 1103515245u + 12345u;
            const int b = static_cast<int>((seed >> 8) % static_cast<unsigned>(n));
            if (a == b) {
                continue;
            }
            Link l;
            l.id = newId("l");
            l.from = d->cards[static_cast<size_t>(a)].id;
            l.to = d->cards[static_cast<size_t>(b)].id;
            l.kind = "rel";
            l.arrow = "to";
            d->links.push_back(l);
            ++made;
        }
        selCards.clear();
        selLink.clear();
        selFrame.clear();
        ++selRev;
        relayout();
        changed = true;
        return "{\"ok\":true}";
    }
    if (cmd == "add_card") {
        touch();
        float cx = centerX() - kMinW / 2, cy = centerY() - kMinH / 2;
        if (j.get("x") != nullptr) {
            cx = (static_cast<float>(j.num("x")) - v.panX) / v.zoom;
            cy = (static_cast<float>(j.num("y")) - v.panY) / v.zoom;
        }
        const std::string id = addCard(cx, cy, j.str("title"), colorFor(""));
        selCards = {id};
        selLink.clear();
        selFrame.clear();
        ++selRev;
        changed = true;
        return okNode(id);
    }
    if (cmd == "add_child" || cmd == "add_sibling") {
        const std::string ref = resolve(j.str(cmd == "add_child" ? "parent" : "node", "$selection"));
        if (ref.empty() || rects.count(ref) == 0) {
            if (cmd == "add_child") {
                touch();
                const std::string id = addCard(centerX() - kMinW / 2, centerY() - kMinH / 2, j.str("title"), colorFor(""));
                selCards = {id};
                ++selRev;
                changed = true;
                return okNode(id);
            }
            return "{\"ok\":false,\"error\":\"node not found\",\"code\":-4}";
        }
        selCards = {ref};
        std::string res;
        key(cmd == "add_child" ? "Tab" : "Enter", res);
        if (const Json *t = j.get("title")) {
            if (t->isString() && !t->s.empty()) {
                if (Card *c = card(primary())) {
                    c->title = t->s;
                    relayout();
                    autoTidy(c->id);
                }
            }
        }
        changed = true;
        return res;
    }
    if (cmd == "card_style") {
        // 整张卡片的文字样式（工具栏“开始”，没在编辑时）：标题和正文所有文字段一起改
        //   op = size（value +1 / -1 一档）| size_to（value = 标题字号，正文比标题小 2，07 M6 下拉）| color（"#RRGGBB"，空 = 默认）| font（空 = 默认）| bold / italic / underline（value true / false）
        std::vector<std::string> ids = selCards;
        if (j.get("node") != nullptr) {
            const std::string raw = j.str("node");
            if (!(raw == "$selection" || raw.empty()) || selCards.empty()) {
                ids = {resolve(raw)};
            }
        }
        if (ids.empty()) {
            return "{\"ok\":false,\"error\":\"no selection\",\"code\":-4}";
        }
        const std::string op = j.str("op");
        static const float steps[] = {10, 12, 14, 16, 18, 20, 24, 28, 36, 48};  // 与外壳 TextStyles.FONT_SIZES 一致
        auto step = [&](float cur, int dir) {
            const int n = static_cast<int>(sizeof(steps) / sizeof(steps[0]));
            if (dir > 0) {
                for (int i = 0; i < n; ++i) {
                    if (steps[i] > cur + 0.05f) {
                        return steps[i];
                    }
                }
                return steps[n - 1];
            }
            for (int i = n - 1; i >= 0; --i) {
                if (steps[i] < cur - 0.05f) {
                    return steps[i];
                }
            }
            return steps[0];
        };
        touch();
        for (const auto &id : ids) {
            Card *c = card(id);
            if (c == nullptr) {
                continue;
            }
            std::vector<Run> runs = bodyRuns(*c);
            if (op == "size_to") {
                const float t = std::max(10.0f, std::min(48.0f, static_cast<float>(j.num("value", kFont))));
                c->font = std::fabs(t - kFont) < 0.01f ? 0 : t;
                const float bs = std::max(10.0f, t - 2);  // 正文默认 13 比标题默认 15 小 2，保持层次
                for (Run &r : runs) {
                    if (!r.math) {
                        r.size = std::fabs(bs - kBodyFont) < 0.01f ? 0 : bs;
                    } else if (r.size > 0) {
                        r.size = bs;
                    }
                }
            } else if (op == "size") {
                const int dir = j.num("value") > 0 ? 1 : -1;
                const float t = step(fontOf(*c), dir);
                c->font = std::fabs(t - kFont) < 0.01f ? 0 : t;
                for (Run &r : runs) {
                    if (!r.math) {
                        const float ns = step(r.size > 0 ? r.size : kBodyFont, dir);
                        r.size = std::fabs(ns - kBodyFont) < 0.01f ? 0 : ns;
                    } else if (r.size > 0) {
                        r.size = step(r.size, dir);
                    }
                }
            } else if (op == "color") {
                c->tcolor = j.str("value");
                for (Run &r : runs) {
                    r.color = j.str("value");
                }
            } else if (op == "font") {
                c->tfamily = j.str("value");
                for (Run &r : runs) {
                    r.family = j.str("value");
                }
            } else if (op == "bold" || op == "italic" || op == "underline") {
                const bool on = j.boolean("value");
                if (op == "bold") {
                    c->tbold = on;
                }
                for (Run &r : runs) {
                    if (op == "bold") {
                        r.bold = on;
                    } else if (op == "italic") {
                        r.italic = on;
                    } else {
                        r.underline = on;
                    }
                }
            }
            if (!runs.empty()) {
                c->rich = runs;
                c->body = plainOf(runs);
            }
        }
        relayout();
        changed = true;
        return "{\"ok\":true}";
    }
    if (cmd == "set_text_sel") {
        // 手写编辑的选区：node + part + start / end（UTF-16，公式算 1）；start < 0 或 node 空 = 取消
        const std::string node = j.str("node");
        const int a = static_cast<int>(j.num("start", -1)), b = static_cast<int>(j.num("end", -1));
        if (node.empty() || a < 0 || b < 0) {
            tsCard.clear();
            tsA = tsB = -1;
        } else {
            tsCard = resolve(node);
            tsPart = j.str("part", "body");
            tsA = a;
            tsB = b;
        }
        return "{\"ok\":true}";
    }
    if (cmd == "set_caret") {
        // 手写编辑时卡片上的光标：node + part（title / body）+ index（UTF-16，公式算 1）；index < 0 或 node 空 = 不画
        const std::string node = j.str("node");
        const int idx = static_cast<int>(j.num("index", -1));
        if (node.empty() || idx < 0) {
            caretCard.clear();
            caretIdx = -1;
        } else {
            caretCard = resolve(node);
            caretPart = j.str("part", "body");
            caretIdx = idx;
        }
        return "{\"ok\":true}";
    }
    if (cmd == "get_outline") {
        // 大纲（文档/06 D4）：按层级线把卡片排成树；同一层按位置从上到下（同高从左到右）。没有标题的卡片用正文开头
        std::function<std::string(const std::string &, int)> nodeJson;
        auto byPos = [this](std::vector<std::string> &ids) {
            std::sort(ids.begin(), ids.end(), [this](const std::string &a, const std::string &b) {
                const Card *ca = card(a);
                const Card *cb = card(b);
                if (ca == nullptr || cb == nullptr) {
                    return a < b;
                }
                return std::fabs(ca->y - cb->y) > 1 ? ca->y < cb->y : ca->x < cb->x;
            });
        };
        nodeJson = [&](const std::string &id, int depth) -> std::string {
            const Card *c = card(id);
            if (c == nullptr) {
                return std::string();
            }
            std::string label = c->title;
            if (label.empty()) {
                label = c->body.substr(0, u8Offset(c->body, 40));
            }
            std::string o = "{\"id\":" + quote(c->id) + ",\"title\":" + quote(label) + ",\"children\":[";
            if (depth < 64) {
                std::vector<std::string> kids = treeChildren(id);
                byPos(kids);
                bool first = true;
                for (const auto &k : kids) {
                    const std::string kj = nodeJson(k, depth + 1);
                    if (!kj.empty()) {
                        o += (first ? "" : ",") + kj;
                        first = false;
                    }
                }
            }
            return o + "]}";
        };
        std::vector<std::string> roots;
        for (const auto &c : d->cards) {
            if (treeParent(c.id).empty()) {
                roots.push_back(c.id);
            }
        }
        byPos(roots);
        std::string o = "{\"ok\":true,\"roots\":[";
        for (size_t i = 0; i < roots.size(); ++i) {
            o += (i > 0 ? "," : "") + nodeJson(roots[i], 0);
        }
        return o + "]}";
    }
    if (cmd == "get_card") {
        // 就地编辑打开时取卡片的标题、标题样式、正文（不必等下一帧状态）
        const Card *c = card(resolve(j.str("node", "$selection")));
        if (c == nullptr) {
            return "{\"ok\":false,\"error\":\"node not found\",\"code\":-4}";
        }
        return "{\"ok\":true,\"id\":" + quote(c->id) + ",\"title\":" + quote(c->title) + ",\"color\":" + quote(c->color) +
               ",\"font_size\":" + std::to_string(static_cast<int>(fontOf(*c))) + ",\"title_color\":" + quote(c->tcolor) +
               ",\"title_font\":" + quote(c->tfamily) + ",\"title_bold\":" + (c->tbold ? "true" : "false") +
               ",\"rich\":" + runsJson(bodyRuns(*c)) + "}";
    }
    if (cmd == "set_title") {
        Card *c = card(resolve(j.str("node", "$selection")));
        if (c == nullptr) {
            return "{\"ok\":false,\"error\":\"node not found\",\"code\":-4}";
        }
        touch();
        c->title = j.str("title");
        relayout();
        changed = true;
        return "{\"ok\":true}";
    }
    if (cmd == "delete_node") {
        const std::string id = resolve(j.str("node", "$selection"));
        if (card(id) == nullptr) {
            return "{\"ok\":false,\"error\":\"node not found\",\"code\":-4}";
        }
        touch();
        deleteCards({id});
        changed = true;
        return "{\"ok\":true}";
    }
    if (cmd == "delete_selection") {
        std::string res;
        if (!selFrame.empty()) {
            Json k;
            parseJson("{\"cmd\":\"delete_frame\"}", k);
            return command(k, v, changed);
        }
        changed = key("Delete", res);
        return res;
    }
    if (cmd == "set_collapsed" || cmd == "toggle_collapsed") {
        Card *c = card(resolve(j.str("node", "$selection")));
        if (c == nullptr) {
            return "{\"ok\":false,\"error\":\"node not found\",\"code\":-4}";
        }
        touch();
        c->collapsed = cmd == "toggle_collapsed" ? !c->collapsed : j.boolean("collapsed");
        relayout();
        changed = true;
        return "{\"ok\":true}";
    }
    if (cmd == "select") {
        const Json *nj = j.get("node");
        selLink.clear();
        selFrame.clear();
        if (const Json *ns = j.get("nodes")) {
            // 多选：nodes 数组里存在的卡片都选上
            selCards.clear();
            for (const auto &n : ns->arr) {
                if (card(n.s) != nullptr) {
                    selCards.push_back(n.s);
                }
            }
        } else if (nj == nullptr || nj->isNull()) {
            selCards.clear();
        } else if (card(resolve(nj->s)) != nullptr) {
            selCards = {resolve(nj->s)};
        }
        ++selRev;
        return "{\"ok\":true}";
    }
    if (cmd == "set_card") {
        // node 为 $selection / 空时改全部选中的卡片（原来只改主卡片，多选改色只生效一张）
        std::vector<std::string> ids = selCards;
        if (j.get("node") != nullptr) {
            const std::string raw = j.str("node");
            if (!(raw == "$selection" || raw.empty()) || selCards.empty()) {
                ids = {resolve(raw)};
            }
        }
        if (ids.empty()) {
            return "{\"ok\":false,\"error\":\"no selection\",\"code\":-4}";
        }
        // live：手写面板停笔识别后实时改卡片，同一张卡片连续的 live 只在第一次打撤销快照（一次编辑 = 一步撤销）
        const bool live = j.boolean("live");
        if (!(live && ids.size() == 1 && ids[0] == liveId)) {
            touch();
        }
        liveId = live && ids.size() == 1 ? ids[0] : std::string();
        for (const auto &id : ids) {
            Card *c = card(id);
            if (c == nullptr) {
                continue;
            }
            if (j.get("color") != nullptr) {
                c->color = j.str("color");
            }
            if (j.get("title") != nullptr) {
                c->title = j.str("title");  // 就地编辑一次交回标题 + 正文 + 标题样式（一步撤销）
            }
            if (j.get("body") != nullptr) {
                c->body = j.str("body");
                c->rich.clear();
            }
            if (const Json *rj = j.get("rich")) {
                // 富文本正文：只剩一段默认样式的文字时存成纯文字
                std::vector<Run> runs = runsFromJson(rj);
                if (runs.size() == 1 && !runs[0].math && runs[0].size <= 0 && runs[0].color.empty() &&
                    runs[0].family.empty() && !runs[0].bold && !runs[0].italic && !runs[0].underline) {
                    const std::string only = runs[0].s;
                    runs.clear();
                    c->body = only;
                } else {
                    c->body = plainOf(runs);
                }
                while (!c->body.empty() && (c->body.back() == '\n' || c->body.back() == ' ')) {
                    c->body.pop_back();
                }
                c->rich = runs;
            }
            if (j.get("title_color") != nullptr) {
                c->tcolor = j.str("title_color");
            }
            // 07 M5 样式：形状 / 填充 / 边框 / 进线
            if (j.get("shape") != nullptr) {
                const std::string v = j.str("shape");
                c->shape = (v == "rect" || v == "pill" || v == "ellipse" || v == "underline" || v == "none") ? v : "";
            }
            if (j.get("fill") != nullptr) {
                const std::string v = j.str("fill");
                c->fill = (v == "none" || v == "solid") ? v : "";
            }
            if (j.get("border") != nullptr) {
                c->border = std::max(-1, std::min(2, static_cast<int>(j.num("border", -1))));
            }
            if (j.get("line_dash") != nullptr) {
                c->lineDash = j.boolean("line_dash");
            }
            if (j.get("line_w") != nullptr) {
                const float lw = static_cast<float>(j.num("line_w"));
                c->lineW = lw >= 1 && lw <= 3 ? std::round(lw) : 0;
            }
            if (j.get("title_font") != nullptr) {
                c->tfamily = j.str("title_font");
            }
            if (j.get("title_bold") != nullptr) {
                c->tbold = j.boolean("title_bold");
            }
            if (j.get("caret") != nullptr) {
                // 手写编辑：内容和光标一起交来（光标不进撤销）
                caretCard = c->id;
                caretPart = j.str("caret_part", "body");
                caretIdx = static_cast<int>(j.num("caret", -1));
            }
            if (j.get("formula") != nullptr) {
                // 公式：LaTeX + 图的键 + 显示尺寸（外壳渲染好后用 motu_engine_set_image 交图）；空串 = 去掉公式
                c->formula = j.str("formula");
                c->fkey = c->formula.empty() ? "" : j.str("formula_key");
                c->fw = c->formula.empty() ? 0 : static_cast<float>(j.num("formula_w"));
                c->fh = c->formula.empty() ? 0 : static_cast<float>(j.num("formula_h"));
            }
            if (j.get("image") != nullptr) {
                // 图片：笔记目录 images/ 里的文件名 + 显示尺寸（外壳解码后按 img:<文件名> 交像素）；空串 = 去掉图片
                c->image = j.str("image");
                c->iw = c->image.empty() ? 0 : static_cast<float>(j.num("image_w"));
                c->ih = c->image.empty() ? 0 : static_cast<float>(j.num("image_h"));
                if (!c->image.empty() && c->density == 0) {
                    c->density = 1;  // 胶囊卡片放了图片：展开成卡片，免得看不见
                }
            }
            if (j.get("font_size") != nullptr) {
                const float fs = static_cast<float>(j.num("font_size"));
                c->font = fs > 0 && std::fabs(fs - kFont) > 0.01f ? std::max(10.0f, std::min(48.0f, fs)) : 0;  // 15 / 0 = 默认
            }
            const std::string den = j.str("density");
            if (den == "capsule") {
                c->density = 0;
            } else if (den == "card") {
                c->density = 1;
            } else if (den == "toggle") {
                c->density = 1 - c->density;
            }
        }
        relayout();
        changed = true;
        return "{\"ok\":true}";
    }
    if (cmd == "copy_selection") {
        if (selCards.empty()) {
            return "{\"ok\":false,\"error\":\"no selection\",\"code\":-4}";
        }
        touch();
        std::map<std::string, std::string> map;
        std::vector<std::string> copies;
        for (const auto &id : selCards) {
            Card c = *card(id);
            c.id = newId("c");
            c.x += 24;
            c.y += 24;
            map[id] = c.id;
            copies.push_back(c.id);
            d->cards.push_back(c);
        }
        std::vector<Link> extra;
        for (const auto &l : d->links) {
            if (map.count(l.from) != 0 && map.count(l.to) != 0) {
                Link n = l;
                n.id = newId("l");
                n.from = map[l.from];
                n.to = map[l.to];
                extra.push_back(n);
            }
        }
        d->links.insert(d->links.end(), extra.begin(), extra.end());
        selCards = copies;
        ++selRev;
        relayout();
        changed = true;
        return "{\"ok\":true}";
    }
    if (cmd == "link_cards") {
        // 工具栏“连线”：from 连到 to，默认层级线（成环 / 目标已有上游时 addLink 自动改关系线并 toast）
        const std::string from = resolve(j.str("from", "$selection"));
        const std::string to = resolve(j.str("to"));
        if (card(from) == nullptr || card(to) == nullptr || from == to) {
            return "{\"ok\":false,\"error\":\"no card\",\"code\":-4}";
        }
        touch();
        const std::string id = addLink(from, to, j.str("kind", "tree"));
        if (id.empty()) {
            toast = "这两张卡片已经连着了";
            ++toastRev;
            return "{\"ok\":false,\"error\":\"already linked\",\"code\":-5}";
        }
        selCards = {to};
        selLink.clear();
        selFrame.clear();
        ++selRev;
        relayout();
        changed = true;
        return "{\"ok\":true,\"link\":" + quote(id) + "}";
    }
    if (cmd == "set_link") {
        Link *l = link(j.str("link", selLink));
        if (l == nullptr) {
            return "{\"ok\":false,\"error\":\"no link\",\"code\":-4}";
        }
        touch();
        std::string kind = j.str("kind");
        if (kind == "toggle") {
            kind = l->kind == "tree" ? "rel" : "tree";
        }
        if (kind == "tree" && l->kind != "tree") {
            const std::string other = treeParent(l->to);
            if (!other.empty() && other != l->from) {
                toast = "这张卡片已有上游，不能改成层级线";
                ++toastRev;
            } else if (isAncestor(l->to, l->from)) {
                toast = "层级线不能成环";
                ++toastRev;
            } else {
                l->kind = "tree";
                l->arrow = "none";
            }
        } else if (kind == "rel") {
            l->kind = "rel";
            if (l->arrow == "none") {
                l->arrow = "to";
            }
        }
        const std::string arrow = j.str("arrow");
        if (arrow == "cycle") {
            l->arrow = l->arrow == "none" ? "to" : (l->arrow == "to" ? "both" : "none");
        } else if (!arrow.empty()) {
            l->arrow = arrow;
        }
        if (j.get("label") != nullptr) {
            l->label = j.str("label");
        }
        relayout();
        changed = true;
        return "{\"ok\":true}";
    }
    if (cmd == "delete_link") {
        touch();
        const std::string id = j.str("link", selLink);
        d->links.erase(std::remove_if(d->links.begin(), d->links.end(), [&](const Link &l) { return l.id == id; }),
                       d->links.end());
        selLink.clear();
        relayout();
        changed = true;
        return "{\"ok\":true}";
    }
    if (cmd == "align") {
        if (selCards.size() < 2) {
            return "{\"ok\":false,\"error\":\"需要至少两张卡片\",\"code\":-3}";
        }
        touch();
        const std::string mode = j.str("mode");
        float x0 = 1e30f, y0 = 1e30f, x1 = -1e30f, y1 = -1e30f;
        for (const auto &id : selCards) {
            const CRect &r = rects[id];
            x0 = std::min(x0, r.x);
            y0 = std::min(y0, r.y);
            x1 = std::max(x1, r.r());
            y1 = std::max(y1, r.b());
        }
        std::vector<std::string> ids = selCards;
        if (mode == "hdist" || mode == "vdist") {
            const bool h = mode == "hdist";
            std::sort(ids.begin(), ids.end(), [&](const std::string &a, const std::string &b) {
                return h ? rects[a].x < rects[b].x : rects[a].y < rects[b].y;
            });
            float total = 0;
            for (const auto &id : ids) {
                total += h ? rects[id].w : rects[id].h;
            }
            const float gap = ((h ? x1 - x0 : y1 - y0) - total) / static_cast<float>(ids.size() - 1);
            float pos = h ? x0 : y0;
            for (const auto &id : ids) {
                Card *c = card(id);
                if (h) {
                    c->x = pos;
                    pos += rects[id].w + gap;
                } else {
                    c->y = pos;
                    pos += rects[id].h + gap;
                }
            }
        } else {
            const float sameW = rects[primary()].w;
            for (const auto &id : ids) {
                Card *c = card(id);
                const CRect &r = rects[id];
                if (mode == "left") {
                    c->x = x0;
                } else if (mode == "right") {
                    c->x = x1 - r.w;
                } else if (mode == "hcenter") {
                    c->x = (x0 + x1) / 2 - r.w / 2;
                } else if (mode == "top") {
                    c->y = y0;
                } else if (mode == "bottom") {
                    c->y = y1 - r.h;
                } else if (mode == "vcenter") {
                    c->y = (y0 + y1) / 2 - r.h / 2;
                } else if (mode == "samew") {
                    c->w = sameW;
                }
            }
        }
        relayout();
        changed = true;
        return "{\"ok\":true}";
    }
    if (cmd == "tidy") {
        std::vector<std::string> ids = selCards;
        if (ids.empty()) {
            for (const auto &c : d->cards) {
                ids.push_back(c.id);
            }
        }
        touch();
        for (const auto &id : ids) {
            if (Card *c = card(id)) {
                c->pinned = false;  // 用户主动整理：手动位置也一起排
            }
        }
        anim_.clear();
        tidy(ids);
        changed = true;
        return "{\"ok\":true}";
    }
    if (cmd == "add_frame") {
        touch();
        Frame f;
        f.id = newId("f");
        f.title = j.str("title", "容器");
        f.color = j.str("color", "sky");
        if (!selCards.empty()) {
            float x0 = 1e30f, y0 = 1e30f, x1 = -1e30f, y1 = -1e30f;
            for (const auto &id : selCards) {
                const CRect &r = rects[id];
                x0 = std::min(x0, r.x);
                y0 = std::min(y0, r.y);
                x1 = std::max(x1, r.r());
                y1 = std::max(y1, r.b());
            }
            f.x = snap(x0 - 24);
            f.y = snap(y0 - 24 - kFrameBar);
            f.w = snap(x1 - x0 + 48);
            f.h = snap(y1 - y0 + 48 + kFrameBar);
        } else {
            f.x = snap(centerX() - f.w / 2);
            f.y = snap(centerY() - f.h / 2);
        }
        // 容器画在卡片下面：插在最前
        d->frames.push_back(f);
        for (const auto &c : d->cards) {
            assignFrame(c.id);
        }
        selFrame = f.id;
        selCards.clear();
        selLink.clear();
        ++selRev;
        changed = true;
        return "{\"ok\":true,\"frame\":" + quote(f.id) + "}";
    }
    if (cmd == "set_frame") {
        Frame *f = frame(j.str("frame", selFrame));
        if (f == nullptr) {
            return "{\"ok\":false,\"error\":\"no frame\",\"code\":-4}";
        }
        touch();
        if (j.get("title") != nullptr) {
            f->title = j.str("title");
        }
        if (j.get("color") != nullptr) {
            f->color = j.str("color");
        }
        changed = true;
        return "{\"ok\":true}";
    }
    if (cmd == "dissolve_frame" || cmd == "delete_frame") {
        const std::string id = j.str("frame", selFrame);
        if (frame(id) == nullptr) {
            return "{\"ok\":false,\"error\":\"no frame\",\"code\":-4}";
        }
        touch();
        std::vector<std::string> members;
        for (auto &c : d->cards) {
            if (c.frame == id) {
                c.frame.clear();
                members.push_back(c.id);
            }
        }
        d->frames.erase(std::remove_if(d->frames.begin(), d->frames.end(), [&](const Frame &f) { return f.id == id; }),
                        d->frames.end());
        if (cmd == "delete_frame") {
            deleteCards(members);
        }
        selFrame.clear();
        ++selRev;
        relayout();
        changed = true;
        return "{\"ok\":true}";
    }
    if (cmd == "set_grid") {
        grid = j.boolean("on", !grid);
        return "{\"ok\":true}";
    }
    if (cmd == "set_downstream") {
        withDownstream = j.boolean("on", !withDownstream);
        return "{\"ok\":true}";
    }
    return "";
}

// ---------------- 绘制 ----------------

void CardCanvas::render(Raster &r, const CView &v, const CardTheme &t, const TextFn &text, Layer layer) const
{
    const float z = v.zoom, s = v.scale;
    // 分层：All 全画；Static 只画不动的；Moving 只画动的（被拖的卡片 / 容器、连到它们的线、橡皮筋、参考线）
    auto want = [&](bool isMoving) { return layer == Layer::All || (layer == Layer::Moving) == isMoving; };
    auto X = [&](float cx) { return (cx * z + v.panX) * s; };
    auto Y = [&](float cy) { return (cy * z + v.panY) * s; };
    auto S = [&](float len) { return len * z * s; };
    auto colorOf = [&](const std::string &name) -> Rgba {
        for (const auto &kv : t.colors) {
            if (kv.first == name) {
                return kv.second;
            }
        }
        return t.accent;
    };
    auto mix = [](Rgba a, Rgba b, float k) {
        return Rgba{a.r + (b.r - a.r) * k, a.g + (b.g - a.g) * k, a.b + (b.b - a.b) * k, a.a};
    };
    // 07 M2 LOD：缩得很小（< 0.4）时字小到读不出，卡片只画色块 + 一条标题占位，连线只画细实线（不排文字、不算虚线 / 箭头 / 标签）
    const bool lod = z < kLodZoom;
    auto drawText = [&](const std::string &str, float x, float yc, float fs, Rgba c, bool bold,
                        const std::string &family = std::string()) {
        if (!text(str, x, yc, fs, c, bold, family)) {
            r.fillRoundRect(x, yc - fs * 0.28f, textW(str, fs), fs * 0.56f, fs * 0.28f, withAlpha(c, 0.45f));
        }
    };

    // 1. 容器
    for (const auto &f : d->frames) {
        if (!want(drag_ == Drag::FrameMove && f.id == dragId_)) {
            continue;
        }
        const Rgba c = colorOf(f.color);
        const float fx = X(f.x), fy = Y(f.y), fw = S(f.w), fh = S(f.h);
        r.fillRoundRect(fx, fy, fw, fh, S(14), withAlpha(c, 0.08f));
        r.strokeRoundRect(fx, fy, fw, fh, S(14), S(1), withAlpha(c, f.id == selFrame ? 0.9f : 0.35f));
        drawText(f.title.empty() ? "容器" : f.title, fx + S(14), fy + S(kFrameBar / 2), S(13), withAlpha(c, 0.95f), true);
        if (f.id == selFrame) {
            r.strokeRoundRect(fx - S(2), fy - S(2), fw + S(4), fh + S(4), S(16), S(2), t.accent);
            r.fillRoundRect(fx + fw - S(7), fy + fh - S(7), S(14), S(14), S(3), t.cardFill);
            r.strokeRoundRect(fx + fw - S(7), fy + fh - S(7), S(14), S(14), S(3), S(1.5f), t.accent);
        }
    }

    // 2. 连线
    for (const auto &l : d->links) {
        auto a = rects.find(l.from), b = rects.find(l.to);
        if (a == rects.end() || b == rects.end() || !want(moving(l.from) || moving(l.to))) {
            continue;
        }
        float p[8];
        int sa = 1, sb = 3;
        autoPorts(a->second, b->second, sa, sb, l.kind == "tree");
        curve(a->second, sa, b->second, sb, p);
        if (l.kind == "tree") {
            // 下划线形状：层级线接到底边的下划线上（XMind 同样），不接卡片中线
            const Card *ua = card(l.from), *ub = card(l.to);
            if (ua != nullptr && ua->shape == "underline" && (sa == 1 || sa == 3)) {
                p[1] = p[3] = a->second.b() - 1.5f;
            }
            if (ub != nullptr && ub->shape == "underline" && (sb == 1 || sb == 3)) {
                p[7] = p[5] = b->second.b() - 1.5f;
            }
        }
        float q[8];
        for (int i = 0; i < 4; ++i) {
            q[i * 2] = X(p[i * 2]);
            q[i * 2 + 1] = Y(p[i * 2 + 1]);
        }
        // 07 M2 视口裁剪：贝塞尔整条落在 4 个控制点的凸包里，控制点包围盒（含标签 / 箭头余量）在画面外就不画
        {
            float bx0 = q[0], bx1 = q[0], by0 = q[1], by1 = q[1];
            for (int i = 1; i < 4; ++i) {
                bx0 = std::min(bx0, q[i * 2]);
                bx1 = std::max(bx1, q[i * 2]);
                by0 = std::min(by0, q[i * 2 + 1]);
                by1 = std::max(by1, q[i * 2 + 1]);
            }
            const float mg = S(l.label.empty() ? 12.0f : 80.0f);
            if (bx1 < -mg || by1 < -mg || bx0 > r.width() + mg || by0 > r.height() + mg) {
                continue;
            }
        }
        const bool sel = l.id == selLink;
        const Card *down = card(l.to);
        if (sel) {
            r.cubic(q[0], q[1], q[2], q[3], q[4], q[5], q[6], q[7], S(9), withAlpha(t.accent, 0.22f));
        }
        // 虚线贝塞尔（关系线；层级线选了虚线也走这里）
        auto dashed = [&](float w, Rgba c) {
            const float dash = S(7), gap = S(5);
            float acc = 0, px = q[0], py = q[1];
            bool on = true;
            std::vector<float> seg = {px, py};
            for (int i = 1; i <= 64; ++i) {
                float bx = 0, by = 0;
                bez(q, i / 64.0f, bx, by);
                acc += std::hypot(bx - px, by - py);
                if (on) {
                    seg.push_back(bx);
                    seg.push_back(by);
                }
                if (acc >= (on ? dash : gap)) {
                    if (on && seg.size() >= 4) {
                        std::vector<float> ws(seg.size() / 2, w);
                        r.polyline(seg.data(), ws.data(), seg.size() / 2, c);
                    }
                    on = !on;
                    acc = 0;
                    seg.assign({bx, by});
                }
                px = bx;
                py = by;
            }
            if (on && seg.size() >= 4) {
                std::vector<float> ws(seg.size() / 2, w);
                r.polyline(seg.data(), ws.data(), seg.size() / 2, c);
            }
        };
        if (lod) {
            // 1 物理像素：层级线实线、关系线虚线（不画箭头 / 标签 / 选中端点）
            if (l.kind == "tree") {
                r.cubic(q[0], q[1], q[2], q[3], q[4], q[5], q[6], q[7], sel ? 2.0f : 1.0f,
                        sel ? t.accent : colorOf(down != nullptr ? down->color : ""));
            } else {
                dashed(sel ? 2.0f : 1.0f, sel ? t.accent : t.relLine);
            }
            continue;
        }
        if (l.kind == "tree") {
            // 07 M5：进线样式跟着下游卡片（实线 / 虚线，粗细 1 / 2 / 3，默认 2）
            const float lw = down != nullptr && down->lineW > 0 ? down->lineW : 2.0f;
            const Rgba lc = colorOf(down != nullptr ? down->color : "");
            if (down != nullptr && down->lineDash) {
                dashed(S(sel ? lw + 1 : lw), lc);
            } else {
                r.cubic(q[0], q[1], q[2], q[3], q[4], q[5], q[6], q[7], S(sel ? lw + 1 : lw), lc);
            }
        } else {
            // 关系线：虚线 1.5px 灰
            const Rgba c = sel ? t.accent : t.relLine;
            const float w = S(sel ? 2.5f : 1.5f);
            dashed(w, c);
            auto arrowAt = [&](float tipX, float tipY, float fromX, float fromY) {
                const float ang = std::atan2(tipY - fromY, tipX - fromX), len = S(10);
                for (int sgn = -1; sgn <= 1; sgn += 2) {
                    const float a2 = ang + sgn * 0.45f;
                    r.segment(tipX, tipY, tipX - std::cos(a2) * len, tipY - std::sin(a2) * len, w, w, c);
                }
            };
            if (l.arrow == "to" || l.arrow == "both") {
                arrowAt(q[6], q[7], q[4], q[5]);
            }
            if (l.arrow == "both") {
                arrowAt(q[0], q[1], q[2], q[3]);
            }
        }
        if (!l.label.empty()) {
            float mx = 0, my = 0;
            bez(q, 0.5f, mx, my);
            const float fs = S(12), lw = textW(l.label, 12) * z * s + S(16);
            r.fillRoundRect(mx - lw / 2, my - S(11), lw, S(22), S(11), t.cardFill);
            r.strokeRoundRect(mx - lw / 2, my - S(11), lw, S(22), S(11), S(1), t.line);
            drawText(l.label, mx - lw / 2 + S(8), my, fs, t.subText, false);
        }
        if (sel) {
            r.fillCircle(q[0], q[1], S(5), t.accent);
            r.fillCircle(q[6], q[7], S(5), t.accent);
        }
    }

    // 3. 拉线中的橡皮筋
    if (drag_ == Drag::LinkFromPort && want(true)) {
        auto a = rects.find(dragId_);
        if (a != rects.end()) {
            float px = 0, py = 0;
            portPoint(a->second, dragSide_, px, py);
            const float k = std::max(40.0f, std::hypot(curX_ - px, curY_ - py) * 0.4f);
            r.cubic(X(px), Y(py), X(px + kNormal[dragSide_][0] * k), Y(py + kNormal[dragSide_][1] * k), X(curX_), Y(curY_),
                    X(curX_), Y(curY_), S(2), t.accent);
            r.fillCircle(X(curX_), Y(curY_), S(4), t.accent);
        }
    }

    // 4. 卡片
    for (const auto &c : d->cards) {
        auto it = rects.find(c.id);
        if (it == rects.end() || !want(moving(c.id))) {
            continue;
        }
        const CRect &b = it->second;
        const float x = X(b.x), y = Y(b.y), w = S(b.w), h = S(b.h);
        if (x > r.width() || y > r.height() || x + w + S(20) < 0 || y + h + S(20) < 0) {
            continue;
        }
        const Rgba cc = colorOf(c.color);
        const bool sel = selected(c.id);
        if (lod) {
            // 色块（按填充样式）+ 一条标题占位；选中描边照画
            const bool solidL = c.fill == "solid" && c.shape != "underline";
            const float radL = c.shape == "rect" ? S(2) : (c.shape == "pill" || c.shape == "ellipse" ? h / 2 : S(12));
            if (c.shape == "underline" || c.fill == "none") {
                r.fillRoundRect(x, y + h - S(3), w, S(3), S(1.5f), cc);
            } else {
                r.fillRoundRect(x, y, w, h, radL, solidL ? cc : mix(t.cardFill, cc, t.dark ? 0.22f : 0.16f));
            }
            const Rgba barC = solidL ? Rgba{1, 1, 1, 0.55f} : withAlpha(t.cardText, 0.28f);
            const float tw = std::min(w - S(24), S(textW(c.title.empty() ? "    " : c.title, fontOf(c))));
            if (tw > 0 && !c.title.empty()) {
                r.fillRoundRect(x + S(12), y + S(kPadY + lineHOf(c) / 2) - S(4), tw, S(8), S(4), barC);
            }
            if (sel) {
                r.strokeRoundRect(x, y, w, h, radL, std::max(1.5f, S(2)), t.accent);
            }
            continue;
        }
        // 07 M5 样式：形状 / 填充 / 边框（卡片颜色原来只画成 3px 左色条，看着像没生效：默认底色混一点卡片色、边线取卡片色）
        const bool ellipse = c.shape == "ellipse", underline = c.shape == "underline", bare = c.shape == "none";
        const float rad = c.shape == "rect" ? S(2) : (c.shape == "pill" ? h / 2 : S(12));
        const int fillMode = c.fill == "none" ? 0 : (c.fill == "solid" ? 2 : 1);
        const bool solid = fillMode == 2 && !underline;
        const float bw = c.border < 0 ? 1.0f : static_cast<float>(c.border);
        // 椭圆比卡片框外扩一点，免得四角的字露出去
        const float ox = ellipse ? S(8) : 0, oy = ellipse ? S(5) : 0;
        auto fillShape = [&](float fx, float fy, float fw, float fh, float fr, Rgba col) {
            if (ellipse) {
                r.fillEllipse(fx - ox, fy - oy, fw + 2 * ox, fh + 2 * oy, col);
            } else {
                r.fillRoundRect(fx, fy, fw, fh, fr, col);
            }
        };
        auto strokeShape = [&](float fx, float fy, float fw, float fh, float fr, float lw, Rgba col) {
            if (ellipse) {
                r.strokeEllipse(fx - ox, fy - oy, fw + 2 * ox, fh + 2 * oy, lw, col);
            } else {
                r.strokeRoundRect(fx, fy, fw, fh, fr, lw, col);
            }
        };
        if (!underline && fillMode != 0) {
            fillShape(x, y + S(2), w, h, rad, Rgba{0.06f, 0.09f, 0.16f, 0.05f});
        }
        if (sel) {
            strokeShape(x - S(3), y - S(3), w + S(6), h + S(6), rad + S(3), S(6), withAlpha(t.accent, 0.22f));
        }
        if (underline) {
            // 下划线：没有底色和边框，底边一条卡片色粗线（XMind 的下划线主题）
            r.fillRoundRect(x, y + h - S(3), w, S(3), S(1.5f), sel ? t.accent : cc);
        } else {
            if (fillMode != 0) {
                fillShape(x, y, w, h, rad, solid ? cc : mix(t.cardFill, cc, t.dark ? 0.16f : 0.09f));
            }
            const float lw = sel ? std::max(2.0f, bw) : (bare ? 0.0f : bw);
            if (lw > 0) {
                strokeShape(x, y, w, h, rad, S(lw), sel ? t.accent : (solid ? cc : mix(t.line, cc, 0.55f)));
            }
        }
        if ((c.shape.empty() || c.shape == "rect") && !solid && fillMode != 0) {
            r.fillRoundRect(x + S(1.5f), y + S(8), S(kBar), h - S(16), S(1.5f), cc);
        }
        // 实色填充时默认文字用白色（自己设过颜色的字不变）
        const Rgba textC = solid ? Rgba{1, 1, 1, 1} : t.cardText;
        // 标题
        auto ls = lines.find(c.id);
        const float tx = x + S(kBar + kPadL);
        const float font = fontOf(c), lineH = lineHOf(c);
        float ty = y + S(kPadY + lineH / 2);
        const Rgba titleC = c.tcolor.empty() ? textC : rgbaFromHex(c.tcolor.c_str(), textC);
        if (ls != lines.end()) {
            // 07 R8：空标题不画“新卡片”灰字（建好直接进编辑，空着就是空着）
            for (const auto &line : ls->second) {
                if (!line.empty()) {
                    drawText(line, tx, ty, S(font), titleC, c.tbold, c.tfamily);
                }
                ty += S(lineH);
            }
        }
        const bool caretHere = caretCard == c.id && caretIdx >= 0;
        const bool selHere = tsCard == c.id && tsA >= 0 && tsA != tsB;
        const int selA = std::min(tsA, tsB), selB = std::max(tsA, tsB);
        if (selHere && tsPart == "title" && ls != lines.end()) {
            // 标题选区：逐行求起止的 x（同样用系统排版量）
            const std::vector<int> st = lineStarts(c.title, ls->second);
            auto lineX = [&](const std::string &line, int in) {
                Run tr;
                tr.s = line;
                tr.size = font;
                tr.bold = c.tbold;
                tr.family = c.tfamily;
                RichLayout q;
                q.caretIdx = in;
                if (!richText || !richText({tr}, font, titleC, z * s, 1e5f, nullptr, 0, 0, q)) {
                    approxRich({tr}, font, z * s, 1e5f, 0, 0, q);
                }
                return q.caretOk ? q.caretX : S(textW(line.substr(0, u8Offset(line, in)), font));
            };
            for (size_t li = 0; li < ls->second.size() && li < st.size(); ++li) {
                const std::string &line = ls->second[li];
                const int l0 = st[li], l1 = st[li] + u16Len(line);
                const int a = std::max(selA, l0), bnd = std::min(selB, l1);
                if (a >= bnd) {
                    continue;
                }
                const float x0 = tx + lineX(line, a - l0), x1 = tx + lineX(line, bnd - l0);
                const float cyc = y + S(kPadY + lineH / 2 + static_cast<float>(li) * lineH);
                const float hh = S(font * 1.3f);
                r.fillRoundRect(x0, cyc - hh / 2, x1 - x0, hh, S(2), withAlpha(t.accent, 0.22f));
            }
        }
        if (caretHere && caretPart == "title") {
            // 标题光标：找到所在的行，用系统排版量出行内位置
            const std::vector<std::string> noLines;
            const std::vector<std::string> &tl = ls != lines.end() ? ls->second : noLines;
            const std::vector<int> st = lineStarts(c.title, tl);
            size_t li = 0;
            for (size_t k = 0; k < st.size(); ++k) {
                if (st[k] <= caretIdx) {
                    li = k;
                }
            }
            float cxp = tx;
            if (li < tl.size()) {
                const std::string &line = tl[li];
                const int in = std::max(0, std::min(u16Len(line), caretIdx - st[li]));
                Run tr;
                tr.s = line;
                tr.size = font;
                tr.bold = c.tbold;
                tr.family = c.tfamily;
                RichLayout q;
                q.caretIdx = in;
                if (!richText || !richText({tr}, font, titleC, z * s, 1e5f, nullptr, 0, 0, q)) {
                    approxRich({tr}, font, z * s, 1e5f, 0, 0, q);
                }
                cxp = tx + (q.caretOk ? q.caretX : S(textW(line.substr(0, u8Offset(line, in)), font)));
            }
            const float cyc = y + S(kPadY + lineH / 2 + static_cast<float>(li) * lineH);
            const float chh = S(font * 1.3f);
            r.fillRoundRect(cxp - S(1), cyc - chh / 2, S(2), chh, S(1), t.accent);
        }
        // 正文：富文本（文字样式段 + 行内公式），鸿蒙上系统排版，Windows 测试用近似排版画文字条
        auto bl = bodyLay.find(c.id);
        if (c.density == 1 && bl != bodyLay.end() && bl->second.h > 0) {
            const std::vector<Run> runs = bodyRuns(c);
            const float bx = tx, by = y + S(parts(c).bodyY + kBodyGap);
            const float avail = S(b.w - kBar - kPadL - kPadR);
            RichLayout lay;
            if (caretHere && caretPart == "body") {
                lay.caretIdx = caretIdx;
            }
            if (selHere && tsPart == "body") {
                lay.selStart = selA;
                lay.selEnd = selB;
            }
            if (!richText || !richText(runs, kBodyFont, textC, z * s, avail, &r, bx, by, lay)) {
                lay.caretIdx = caretHere && caretPart == "body" ? caretIdx : -1;
                lay.selStart = selHere && tsPart == "body" ? selA : -1;
                lay.selEnd = selHere && tsPart == "body" ? selB : -1;
                approxRich(runs, kBodyFont, z * s, avail, bx, by, lay);
                for (size_t i = 0; i < lay.textBars.size() && i < lay.textBarRun.size(); ++i) {
                    const RichBox &tb = lay.textBars[i];
                    const Run &run = runs[static_cast<size_t>(lay.textBarRun[i])];
                    const Rgba col = run.color.empty() ? textC : rgbaFromHex(run.color.c_str(), textC);
                    const float bh = tb.h * 0.4f;
                    r.fillRoundRect(tb.x, tb.y + (tb.h - bh) / 2, tb.w, bh, bh / 2, withAlpha(col, 0.45f));
                }
            }
            size_t bi = 0;
            for (const Run &run : runs) {
                if (!run.math || run.w <= 0 || run.h <= 0) {
                    continue;
                }
                if (bi >= lay.boxes.size()) {
                    break;
                }
                const RichBox &fb = lay.boxes[bi++];
                auto img = images.find(run.key);
                if (img != images.end()) {
                    r.drawImage(img->second.px.data(), img->second.w, img->second.h, fb.x, fb.y, fb.w, fb.h);
                } else {
                    r.fillRoundRect(fb.x, fb.y, fb.w, fb.h, S(3), withAlpha(t.subText, 0.16f));
                }
            }
            for (const RichBox &sbx : lay.selRects) {
                r.fillRoundRect(sbx.x, sbx.y, sbx.w, sbx.h, S(2), withAlpha(t.accent, 0.22f));
            }
            if (caretHere && caretPart == "body" && lay.caretOk) {
                r.fillRoundRect(lay.caretX - S(1), lay.caretY, S(2), lay.caretH, S(1), t.accent);
            }
        } else if (caretHere && caretPart == "body") {
            // 还没有正文：光标画在标题下面一行的开头
            const float chh = S(kBodyFont * 1.35f);
            r.fillRoundRect(tx - S(1), y + S(parts(c).titleB + kBodyGap) - chh * 0.15f, S(2), chh, S(1), t.accent);
        }
        // 公式图（外壳渲染后交来；还没到时先显示 LaTeX 原文）
        if (!c.formula.empty() && c.fw > 0 && c.fh > 0) {
            const float fy = parts(c).formY;
            const float k = formulaScale(c, b.w);
            auto img = images.find(c.fkey);
            if (img != images.end()) {
                r.drawImage(img->second.px.data(), img->second.w, img->second.h, tx, y + S(fy), S(c.fw * k), S(c.fh * k));
            } else {
                drawText(truncate(c.formula, kBodyFont, b.w - kBar - kPadL - kPadR), tx, y + S(fy + c.fh * k / 2),
                         S(kBodyFont), t.subText, false);
            }
        }
        // 图片（外壳解码后交来；还没到时画浅色占位框）；胶囊卡片不显示图片，右上角挂一个“图”角标
        if (hasImageBlock(c)) {
            if (c.density == 1) {
                const CardParts cp = parts(c);
                const float k = imageScale(c, b.w);
                auto img = images.find(c.imageKey());
                const float iw = S(c.iw * k), ih = S(c.ih * k);
                if (img != images.end()) {
                    r.drawImage(img->second.px.data(), img->second.w, img->second.h, tx, y + S(cp.imgY), iw, ih);
                } else {
                    r.fillRoundRect(tx, y + S(cp.imgY), iw, ih, S(6), motu::withAlpha(t.subText, 0.12f));
                    drawText("图片", tx + iw / 2 - S(13), y + S(cp.imgY) + ih / 2, S(kBodyFont), t.subText, false);
                }
            } else {
                const float bw = S(26), bh = S(16);
                r.fillRoundRect(x + w - bw - S(6), y - bh / 2, bw, bh, S(8), cc);
                drawText("图", x + w - bw - S(6) + S(7), y, S(11), t.cardFill, false);
            }
        }
        // 折叠钮（左侧色条外）+ 折叠后的下游数字角标
        if (!treeChildren(c.id).empty()) {
            const float bx = x - S(11), by = y + h / 2;
            r.fillCircle(bx, by, S(7), c.collapsed ? cc : t.cardFill);
            r.strokeRoundRect(bx - S(7), by - S(7), S(14), S(14), S(7), S(1.2f), cc);
            r.segment(bx - S(3.5f), by, bx + S(3.5f), by, S(1.5f), S(1.5f), c.collapsed ? t.cardFill : cc);
            if (c.collapsed) {
                r.segment(bx, by - S(3.5f), bx, by + S(3.5f), S(1.5f), S(1.5f), t.cardFill);
                const std::string n = std::to_string(descendantCount(c.id));
                const float bw = S(10) + textW(n, 11) * z * s;
                r.fillRoundRect(x + w - bw / 2, y - S(9), bw, S(18), S(9), cc);
                drawText(n, x + w - bw / 2 + S(5), y, S(11), t.cardFill, true);
            }
        }
        if (sel) {
            // 四边连接点不画了（不能拖着拉线，画出来反倒引人去按）；只画四角改大小的把手
            const float hx[2] = {x, x + w}, hy[2] = {y, y + h};
            for (int i = 0; i < 2; ++i) {
                for (int k = 0; k < 2; ++k) {
                    r.fillRoundRect(hx[i] - S(4), hy[k] - S(4), S(8), S(8), S(2), t.cardFill);
                    r.strokeRoundRect(hx[i] - S(4), hy[k] - S(4), S(8), S(8), S(2), S(1.5f), t.accent);
                }
            }
        }
    }

    // 4b. 移动把手（极简圆角胶囊抓手 + 3 个微圆点，视图上固定大小；保持中心点与命中区域不变）
    float hx = 0, hy = 0;
    if (want(moving(primary())) && drag_ != Drag::Box && moveHandle(z, hx, hy)) {
        const float cx = X(hx), cy = Y(hy);
        const bool active = drag_ == Drag::CardMove;
        const float pw = 26 * s, ph = 8 * s, pr = 4 * s;
        r.fillRoundRect(cx - pw / 2, cy - ph / 2 + 1.0f * s, pw, ph, pr, Rgba{0.06f, 0.09f, 0.16f, 0.08f});
        r.fillRoundRect(cx - pw / 2, cy - ph / 2, pw, ph, pr, active ? t.accent : t.cardFill);
        if (!active) {
            r.strokeRoundRect(cx - pw / 2, cy - ph / 2, pw, ph, pr, 1.0f * s, withAlpha(t.accent, 0.45f));
        }
        const Rgba dotC = active ? t.cardFill : withAlpha(t.accent, 0.85f);
        for (int k = -1; k <= 1; ++k) {
            r.fillCircle(cx + k * 5.0f * s, cy, 1.3f * s, dotC);
        }
    }

    // 4c. 加下一级的“＋”钮（选中一张卡片时在右侧，视图上固定大小）：一小段引线 + 强调色实心圆 + 白色加号
    float ax = 0, ay = 0;
    if (want(false) && addChildBtn(z, ax, ay)) {
        const float cx = X(ax), cy = Y(ay), R = kAddR * s;
        const bool pressed = drag_ == Drag::AddPress;
        const float edge = cx - kAddGap * s;  // 卡片右边缘（视图）
        r.segment(edge, cy, cx - R, cy, 0.9f * s, 0.9f * s, withAlpha(t.accent, 0.55f));
        r.fillCircle(cx, cy + 1.5f * s, R, Rgba{0.06f, 0.09f, 0.16f, 0.12f});
        r.fillCircle(cx, cy, pressed ? R * 0.9f : R, t.accent);
        const float a = 5 * s, hw = 1.3f * s;
        const Rgba white{1, 1, 1, 1};
        r.segment(cx - a, cy, cx + a, cy, hw, hw, white);
        r.segment(cx, cy - a, cx, cy + a, hw, hw, white);
    }

    // 4d. 加同级的“＋”钮（选中一张有上游的卡片时在底部，视图上固定大小）：一小段引线 + 白底强调色描边圆 + 强调色加号
    float sxp = 0, syp = 0;
    if (want(false) && addSiblingBtn(z, sxp, syp)) {
        const float cx = X(sxp), cy = Y(syp), R = kAddR * s;
        const bool pressed = drag_ == Drag::AddSiblingPress;
        const float edge = cy - kAddGap * s;  // 卡片下边缘（视图）
        r.segment(cx, edge, cx, cy - R, 0.9f * s, 0.9f * s, withAlpha(t.accent, 0.45f));
        r.fillCircle(cx, cy + 1.5f * s, R, Rgba{0.06f, 0.09f, 0.16f, 0.10f});
        const float rr = pressed ? R * 0.9f : R;
        r.fillCircle(cx, cy, rr, pressed ? withAlpha(t.accent, 0.14f) : t.cardFill);
        r.strokeRoundRect(cx - rr, cy - rr, rr * 2, rr * 2, rr, 1.4f * s, t.accent);
        const float a = 4.8f * s, hw = 1.3f * s;
        r.segment(cx - a, cy, cx + a, cy, hw, hw, t.accent);
        r.segment(cx, cy - a, cx, cy + a, hw, hw, t.accent);
    }

    // 5. 拉线目标高亮
    if (drag_ == Drag::LinkFromPort && !linkTarget_.empty() && want(true)) {
        auto it = rects.find(linkTarget_);
        if (it != rects.end()) {
            const CRect &b = it->second;
            r.strokeRoundRect(X(b.x) - S(3), Y(b.y) - S(3), S(b.w) + S(6), S(b.h) + S(6), S(13), S(2.5f), t.accent);
        }
    }
    // 5b. 拖卡片停在另一张卡片上：目标高亮（松手挂到它下面）
    if (drag_ == Drag::CardMove && !dropTarget_.empty() && want(true)) {
        auto it = rects.find(dropTarget_);
        if (it != rects.end()) {
            const CRect &b = it->second;
            r.fillRoundRect(X(b.x), Y(b.y), S(b.w), S(b.h), S(10), withAlpha(t.accent, 0.10f));
            r.strokeRoundRect(X(b.x) - S(4), Y(b.y) - S(4), S(b.w) + S(8), S(b.h) + S(8), S(14), S(3), t.accent);
            drawText("松手挂到这里", X(b.x), Y(b.b()) + S(14), S(12), t.accent, true);
        }
    }
    // 6. 框选
    if (drag_ == Drag::Box) {
        const float x0 = X(std::min(downX_, curX_)), y0 = Y(std::min(downY_, curY_));
        const float x1 = X(std::max(downX_, curX_)), y1 = Y(std::max(downY_, curY_));
        r.fillRoundRect(x0, y0, x1 - x0, y1 - y0, S(2), withAlpha(t.accent, 0.08f));
        r.strokeRoundRect(x0, y0, x1 - x0, y1 - y0, S(2), S(1), t.accent);
    }
    // 7. 智能参考线
    if (!want(true)) {
        return;
    }
    for (float gx : guideX_) {
        r.segment(X(gx), 0, X(gx), static_cast<float>(r.height()), s, s, withAlpha(t.accent, 0.8f));
    }
    for (float gy : guideY_) {
        r.segment(0, Y(gy), static_cast<float>(r.width()), Y(gy), s, s, withAlpha(t.accent, 0.8f));
    }
}

// ---------------- 序列化 ----------------

std::string CardCanvas::toJson() const
{
    std::string o = "{\"nextId\":" + std::to_string(d->nextId) + ",\"cards\":[";
    char buf[160];
    for (size_t i = 0; i < d->cards.size(); ++i) {
        const Card &c = d->cards[i];
        std::snprintf(buf, sizeof(buf), ",\"x\":%.1f,\"y\":%.1f,\"w\":%.1f,\"h\":%.1f,\"font\":%.1f,\"density\":%d,\"collapsed\":%s",
                      c.x, c.y, c.w, c.h, c.font, c.density, c.collapsed ? "true" : "false");
        std::string f;
        if (!c.formula.empty()) {
            char fb[96];
            std::snprintf(fb, sizeof(fb), ",\"fw\":%.2f,\"fh\":%.2f", c.fw, c.fh);
            f = ",\"formula\":" + quote(c.formula) + ",\"fkey\":" + quote(c.fkey) + fb;
        }
        if (!c.rich.empty()) {
            f += ",\"rich\":" + runsJson(c.rich);
        }
        if (!c.image.empty()) {
            char ib[96];
            std::snprintf(ib, sizeof(ib), ",\"iw\":%.1f,\"ih\":%.1f", c.iw, c.ih);
            f += ",\"image\":" + quote(c.image) + ib;
        }
        if (!c.tcolor.empty()) {
            f += ",\"tcolor\":" + quote(c.tcolor);
        }
        if (!c.tfamily.empty()) {
            f += ",\"tfont\":" + quote(c.tfamily);
        }
        if (c.tbold) {
            f += ",\"tbold\":true";
        }
        if (c.pinned) {
            f += ",\"pinned\":true";
        }
        if (!c.shape.empty()) {
            f += ",\"shape\":" + quote(c.shape);
        }
        if (!c.fill.empty()) {
            f += ",\"fill\":" + quote(c.fill);
        }
        if (c.border >= 0) {
            f += ",\"border\":" + std::to_string(c.border);
        }
        if (c.lineDash) {
            f += ",\"ldash\":true";
        }
        if (c.lineW > 0) {
            f += ",\"lw\":" + std::to_string(static_cast<int>(c.lineW));
        }
        o += std::string(i ? "," : "") + "{\"id\":" + quote(c.id) + ",\"title\":" + quote(c.title) + ",\"body\":" +
             quote(c.body) + ",\"color\":" + quote(c.color) + ",\"frame\":" + quote(c.frame) + buf + f + "}";
    }
    o += "],\"links\":[";
    for (size_t i = 0; i < d->links.size(); ++i) {
        const Link &l = d->links[i];
        o += std::string(i ? "," : "") + "{\"id\":" + quote(l.id) + ",\"from\":" + quote(l.from) + ",\"to\":" + quote(l.to) +
             ",\"kind\":" + quote(l.kind) + ",\"arrow\":" + quote(l.arrow) + ",\"label\":" + quote(l.label) + "}";
    }
    o += "],\"frames\":[";
    for (size_t i = 0; i < d->frames.size(); ++i) {
        const Frame &f = d->frames[i];
        std::snprintf(buf, sizeof(buf), ",\"x\":%.1f,\"y\":%.1f,\"w\":%.1f,\"h\":%.1f", f.x, f.y, f.w, f.h);
        o += std::string(i ? "," : "") + "{\"id\":" + quote(f.id) + ",\"title\":" + quote(f.title) + ",\"color\":" +
             quote(f.color) + buf + "}";
    }
    return o + "]}";
}

void CardCanvas::fromJson(const Json &j)
{
    CardDoc doc;
    doc.nextId = static_cast<int>(j.num("nextId", 1));
    if (const Json *cs = j.get("cards")) {
        for (const auto &cj : cs->arr) {
            Card c;
            c.id = cj.str("id");
            c.title = cj.str("title");
            c.body = cj.str("body");
            c.color = cj.str("color");
            c.frame = cj.str("frame");
            c.x = static_cast<float>(cj.num("x"));
            c.y = static_cast<float>(cj.num("y"));
            c.w = static_cast<float>(cj.num("w"));
            c.h = static_cast<float>(cj.num("h"));
            c.font = static_cast<float>(cj.num("font"));
            c.density = static_cast<int>(cj.num("density", 1));
            c.collapsed = cj.boolean("collapsed");
            c.pinned = cj.boolean("pinned");
            c.shape = cj.str("shape");
            c.fill = cj.str("fill");
            c.border = static_cast<int>(cj.num("border", -1));
            c.lineDash = cj.boolean("ldash");
            c.lineW = static_cast<float>(cj.num("lw"));
            c.formula = cj.str("formula");
            c.fkey = cj.str("fkey");
            c.fw = static_cast<float>(cj.num("fw"));
            c.fh = static_cast<float>(cj.num("fh"));
            c.rich = runsFromJson(cj.get("rich"));
            c.image = cj.str("image");
            c.iw = static_cast<float>(cj.num("iw"));
            c.ih = static_cast<float>(cj.num("ih"));
            c.tcolor = cj.str("tcolor");
            c.tfamily = cj.str("tfont");
            c.tbold = cj.boolean("tbold");
            doc.cards.push_back(c);
        }
    }
    if (const Json *ls = j.get("links")) {
        for (const auto &lj : ls->arr) {
            Link l;
            l.id = lj.str("id");
            l.from = lj.str("from");
            l.to = lj.str("to");
            l.kind = lj.str("kind", "tree");
            l.arrow = lj.str("arrow", "none");
            l.label = lj.str("label");
            doc.links.push_back(l);
        }
    }
    if (const Json *fs = j.get("frames")) {
        for (const auto &fj : fs->arr) {
            Frame f;
            f.id = fj.str("id");
            f.title = fj.str("title");
            f.color = fj.str("color", "sky");
            f.x = static_cast<float>(fj.num("x"));
            f.y = static_cast<float>(fj.num("y"));
            f.w = static_cast<float>(fj.num("w", 480));
            f.h = static_cast<float>(fj.num("h", 320));
            doc.frames.push_back(f);
        }
    }
    *d = doc;
    selCards.clear();
    selLink.clear();
    selFrame.clear();
    relayout();
}

void CardCanvas::fromTree(const Json &root)
{
    *d = CardDoc();
    std::vector<std::string> all;
    std::function<std::string(const Json &, const std::string &, int)> build = [&](const Json &n, const std::string &parent,
                                                                                    int branch) -> std::string {
        Card c;
        c.id = newId("c");
        c.title = n.str("title", "卡片");
        c.color = n.str("color");
        if (c.color.empty()) {
            c.color = parent.empty() ? "sky" : (branch >= 0 ? kColorCycle[branch % 8] : colorFor(parent));
        }
        const std::string id = c.id;
        d->cards.push_back(c);
        all.push_back(id);
        if (!parent.empty()) {
            addLink(parent, id, "tree");
        }
        if (const Json *ch = n.get("children")) {
            for (size_t i = 0; i < ch->arr.size(); ++i) {
                build(ch->arr[i], id, parent.empty() ? static_cast<int>(i) + 1 : -1);
            }
        }
        return id;
    };
    build(root, "", -1);
    tidy(all);
    selCards.clear();
}

std::string CardCanvas::stateJson(const CView &v) const
{
    auto vx = [&](float cx) { return cx * v.zoom + v.panX; };
    auto vy = [&](float cy) { return cy * v.zoom + v.panY; };
    char buf[200];
    std::string o = animating(steadyMs()) ? ",\"animating\":true,\"nodes\":[" : ",\"nodes\":[";
    bool first = true;
    for (const auto &c : d->cards) {
        auto it = rects.find(c.id);
        if (it == rects.end()) {
            continue;
        }
        const CRect &r = it->second;
        const float m = 16;  // 命中缓存外扩：连接点 / 把手 / 折叠钮都算在卡片上
        // title_h：标题行（含上下内边距）的高度，标题编辑框只盖这一条，不挡正文和公式；
        // content_h：内容区高度（拉高后多出来的是手写区，笔点在那里留墨、不当点选）
        const float th = std::min(r.h, parts(c).titleB + kPadY);
        auto ah = autoH.find(c.id);
        const float ch = ah != autoH.end() ? std::min(r.h, ah->second) : r.h;
        std::snprintf(buf, sizeof(buf),
                      ",\"rect\":[%.1f,%.1f,%.1f,%.1f],\"hit\":[%.1f,%.1f,%.1f,%.1f],\"title_h\":%.1f,\"content_h\":%.1f",
                      vx(r.x), vy(r.y), r.w * v.zoom, r.h * v.zoom, vx(r.x) - m, vy(r.y) - m, r.w * v.zoom + 2 * m,
                      r.h * v.zoom + 2 * m, th * v.zoom, ch * v.zoom);
        o += std::string(first ? "" : ",") + "{\"id\":" + quote(c.id) + ",\"title\":" + quote(c.title) +
             ",\"parent\":" + quote(treeParent(c.id)) + ",\"collapsed\":" + (c.collapsed ? "true" : "false") +
             (c.pinned ? ",\"pinned\":true" : "") + buf + "}";
        first = false;
    }
    for (const auto &f : d->frames) {
        std::snprintf(buf, sizeof(buf), ",\"rect\":[%.1f,%.1f,%.1f,%.1f]", vx(f.x), vy(f.y), f.w * v.zoom, kFrameBar * v.zoom);
        o += std::string(first ? "" : ",") + "{\"id\":" + quote("frame:" + f.id) + ",\"title\":" + quote(f.title) + buf + "}";
        first = false;
    }
    o += "]";
    // 选中：外壳据此放气泡 / 换底部工具条
    std::string kind = "none";
    float sx = 0, sy = 0, sw = 0, sh = 0;
    std::string extra;
    if (!selCards.empty()) {
        kind = selCards.size() == 1 ? "card" : "cards";
        float x0 = 1e30f, y0 = 1e30f, x1 = -1e30f, y1 = -1e30f;
        for (const auto &id : selCards) {
            auto it = rects.find(id);
            if (it == rects.end()) {
                continue;
            }
            x0 = std::min(x0, it->second.x);
            y0 = std::min(y0, it->second.y);
            x1 = std::max(x1, it->second.r());
            y1 = std::max(y1, it->second.b());
        }
        sx = vx(x0);
        sy = vy(y0);
        sw = (x1 - x0) * v.zoom;
        sh = (y1 - y0) * v.zoom;
        if (const Card *c = card(primary())) {
            extra = ",\"id\":" + quote(c->id) + ",\"color\":" + quote(c->color) + ",\"density\":" +
                    quote(c->density == 0 ? "capsule" : "card") + ",\"collapsed\":" + (c->collapsed ? "true" : "false") +
                    ",\"has_children\":" + (treeChildren(c->id).empty() ? "false" : "true") +
                    ",\"has_parent\":" + (treeParent(c->id).empty() ? "false" : "true") + ",\"body\":" + quote(c->body) +
                    ",\"formula\":" + quote(c->formula) + ",\"image\":" + quote(c->image) +
                    ",\"font_size\":" + std::to_string(static_cast<int>(fontOf(*c))) +
                    ",\"rich\":" + runsJson(bodyRuns(*c)) + ",\"title_color\":" + quote(c->tcolor) +
                    ",\"title_font\":" + quote(c->tfamily) + ",\"title_bold\":" + (c->tbold ? "true" : "false") +
                    ",\"shape\":" + quote(c->shape) + ",\"fill\":" + quote(c->fill) +
                    ",\"border\":" + std::to_string(c->border) + ",\"line_dash\":" + (c->lineDash ? "true" : "false") +
                    ",\"line_w\":" + std::to_string(static_cast<int>(c->lineW));
        }
    } else if (!selLink.empty()) {
        for (const auto &l : d->links) {
            if (l.id != selLink) {
                continue;
            }
            auto a = rects.find(l.from), b = rects.find(l.to);
            if (a != rects.end() && b != rects.end()) {
                float p[8];
                int sa = 1, sb = 3;
                autoPorts(a->second, b->second, sa, sb, l.kind == "tree");
                curve(a->second, sa, b->second, sb, p);
                float mx = 0, my = 0;
                bez(p, 0.5f, mx, my);
                kind = "link";
                sx = vx(mx);
                sy = vy(my);
                extra = ",\"id\":" + quote(l.id) + ",\"link_kind\":" + quote(l.kind) + ",\"arrow\":" + quote(l.arrow) +
                        ",\"label\":" + quote(l.label);
            }
        }
    } else if (!selFrame.empty()) {
        for (const auto &f : d->frames) {
            if (f.id == selFrame) {
                kind = "frame";
                sx = vx(f.x);
                sy = vy(f.y);
                sw = f.w * v.zoom;
                sh = f.h * v.zoom;
                extra = ",\"id\":" + quote(f.id) + ",\"frame_title\":" + quote(f.title) + ",\"color\":" + quote(f.color);
            }
        }
    }
    std::snprintf(buf, sizeof(buf), ",\"count\":%zu,\"rect\":[%.1f,%.1f,%.1f,%.1f]", selCards.size(), sx, sy, sw, sh);
    o += ",\"sel\":{\"kind\":" + quote(kind) + buf + extra + "}";
    // 选中卡片的四角把手（外壳 C 层：笔落在这些点上是改大小，不写字；四边连接点已不能拖，不再列）
    o += ",\"ports\":[";
    bool fp = true;
    for (const auto &id : selCards) {
        auto it = rects.find(id);
        if (it == rects.end()) {
            continue;
        }
        const CRect &r = it->second;
        const float pr = cornerThr(r, v.zoom) * v.zoom;  // 判定半径（视图逻辑像素）
        for (int sd = 0; sd < 4; ++sd) {
            const float px = (sd & 1) ? r.r() : r.x;
            const float py = (sd & 2) ? r.b() : r.y;
            std::snprintf(buf, sizeof(buf), "%s[%.1f,%.1f,%.1f]", fp ? "" : ",", vx(px), vy(py), pr);
            o += buf;
            fp = false;
        }
    }
    // 各卡片左侧的折叠钮 ⊖（只列视口内的）：笔点在上面折叠 / 展开，不出墨
    for (const auto &kv : rects) {
        float cbx = 0, cby = 0;
        if (!collapseBtn(kv.first, cbx, cby)) {
            continue;
        }
        const float px = vx(cbx), py = vy(cby);
        if (px < -40 || py < -40 || px > v.viewW + 40 || py > v.viewH + 40) {
            continue;
        }
        std::snprintf(buf, sizeof(buf), "%s[%.1f,%.1f,%.1f]", fp ? "" : ",", px, py, 18.0f);
        o += buf;
        fp = false;
    }
    // 加同级的“＋”钮（放加子级前面，保证数组末尾是 16.0 的加子级钮）
    float sbx = 0, sby = 0;
    if (addSiblingBtn(v.zoom, sbx, sby)) {
        std::snprintf(buf, sizeof(buf), "%s[%.1f,%.1f,%.1f]", fp ? "" : ",", vx(sbx), vy(sby), kAddHit);
        o += buf;
        fp = false;
    }
    // 加下一级的“＋”钮也列进来：外壳 C 层把笔落在这些点上交给引擎（不出墨），手指按上去也转发引擎
    float abx = 0, aby = 0;
    if (addChildBtn(v.zoom, abx, aby)) {
        std::snprintf(buf, sizeof(buf), "%s[%.1f,%.1f,%.1f]", fp ? "" : ",", vx(abx), vy(aby), kAddHit);
        o += buf;
        fp = false;
    }
    o += "]";
    // 移动把手（外壳 C 层：笔 / 手指按在上面交给引擎移动卡片）
    float hx = 0, hy = 0;
    if (moveHandle(v.zoom, hx, hy)) {
        std::snprintf(buf, sizeof(buf), ",\"handle\":[%.1f,%.1f]", vx(hx), vy(hy));
        o += buf;
    }
    // 还没拿到图的公式（打开笔记后 / 复制卡片后），外壳据此渲染并 setImage
    o += ",\"images_needed\":[";
    std::set<std::string> asked;
    auto ask = [&](const std::string &key, const std::string &tex) {
        if (tex.empty() || key.empty() || images.count(key) != 0 || !asked.insert(key).second) {
            return;
        }
        o += std::string(asked.size() > 1 ? "," : "") + "{\"key\":" + quote(key) + ",\"tex\":" + quote(tex) + "}";
    };
    for (const auto &c : d->cards) {
        ask(c.fkey, c.formula);
        for (const Run &r : c.rich) {
            if (r.math) {
                ask(r.key, r.s);
            }
        }
    }
    // 图片：带 file（笔记目录 images/ 里的文件名），外壳去读文件解码
    for (const auto &c : d->cards) {
        const std::string key = c.imageKey();
        if (key.empty() || images.count(key) != 0 || !asked.insert(key).second) {
            continue;
        }
        o += std::string(asked.size() > 1 ? "," : "") + "{\"key\":" + quote(key) + ",\"file\":" + quote(c.image) + "}";
    }
    o += "]";
    o += ",\"edit_req\":{\"id\":" + quote(editCard) + ",\"part\":" + quote(editPart) + ",\"index\":" +
         std::to_string(editIndex) + ",\"math\":" + std::to_string(editMath) + ",\"rev\":" + std::to_string(editRev) +
         ",\"fresh\":" + (editFresh ? "true" : "false") + "}";
    if (!caretCard.empty() && caretIdx >= 0) {
        o += ",\"caret\":{\"id\":" + quote(caretCard) + ",\"part\":" + quote(caretPart) + ",\"index\":" +
             std::to_string(caretIdx) + "}";
    }
    o += ",\"text_sel\":{\"id\":" + quote(tsA >= 0 ? tsCard : std::string()) + ",\"part\":" + quote(tsPart) +
         ",\"start\":" + std::to_string(std::min(tsA, tsB)) + ",\"end\":" + std::to_string(std::max(tsA, tsB)) +
         ",\"rev\":" + std::to_string(tsRev) + "}";
    o += ",\"toast\":{\"text\":" + quote(toast) + ",\"rev\":" + std::to_string(toastRev) + "}";
    o += std::string(",\"grid\":") + (grid ? "true" : "false") + ",\"downstream\":" + (withDownstream ? "true" : "false") +
         ",\"dragging\":" + (drag_ != Drag::None ? "true" : "false");
    return o;
}

}  // namespace motu
