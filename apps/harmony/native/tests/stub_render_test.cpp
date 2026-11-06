// C++ 桩引擎本地测试（不需要鸿蒙 SDK）：回放一串命令，把帧写成 PNG，并检查状态 JSON。
// 编译（x64 Native Tools / vcvars64 环境）：
//   cl /std:c++17 /EHsc /utf-8 /O2 /I apps\harmony\entry\src\main\cpp apps\harmony\native\tests\stub_render_test.cpp
//      apps\harmony\entry\src\main\cpp\stub\stub_engine.cpp apps\harmony\entry\src\main\cpp\stub\stub_text.cpp
//      /Fe:apps\harmony\native\tests\out\stub_render_test.exe
// 运行：stub_render_test.exe <素材目录> <输出目录>
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <string>
#include <vector>

#include "common/mini_json.h"
#include "engine_api.h"
#include "stub/brush.h"

#ifdef _WIN32
#include <filesystem>
#endif

namespace {

// —— 不压缩的 PNG（deflate stored 块）——
uint32_t crcTable[256];
void initCrc()
{
    for (uint32_t n = 0; n < 256; ++n) {
        uint32_t c = n;
        for (int k = 0; k < 8; ++k) {
            c = (c & 1) ? 0xEDB88320u ^ (c >> 1) : c >> 1;
        }
        crcTable[n] = c;
    }
}
uint32_t crc(const std::vector<uint8_t> &d, size_t from)
{
    uint32_t c = 0xFFFFFFFFu;
    for (size_t i = from; i < d.size(); ++i) {
        c = crcTable[(c ^ d[i]) & 0xFF] ^ (c >> 8);
    }
    return c ^ 0xFFFFFFFFu;
}
void be32(std::vector<uint8_t> &o, uint32_t v)
{
    o.push_back(v >> 24);
    o.push_back((v >> 16) & 0xFF);
    o.push_back((v >> 8) & 0xFF);
    o.push_back(v & 0xFF);
}
void chunk(std::vector<uint8_t> &png, const char *type, const std::vector<uint8_t> &data)
{
    be32(png, static_cast<uint32_t>(data.size()));
    const size_t start = png.size();
    png.insert(png.end(), type, type + 4);
    png.insert(png.end(), data.begin(), data.end());
    be32(png, crc(png, start));
}
bool writePng(const std::string &path, const std::vector<uint8_t> &bgra, uint32_t w, uint32_t h)
{
    std::vector<uint8_t> raw;
    for (uint32_t y = 0; y < h; ++y) {
        raw.push_back(0);
        for (uint32_t x = 0; x < w; ++x) {
            const uint8_t *p = &bgra[(y * w + x) * 4];
            const float a = p[3] / 255.0f;
            auto un = [&](uint8_t v) -> uint8_t { return a > 0 ? static_cast<uint8_t>(std::min(255.0f, v / a)) : 0; };
            raw.push_back(un(p[2]));
            raw.push_back(un(p[1]));
            raw.push_back(un(p[0]));
            raw.push_back(p[3]);
        }
    }
    std::vector<uint8_t> z = {0x78, 0x01};
    uint32_t a = 1, b = 0;
    for (uint8_t c : raw) {
        a = (a + c) % 65521;
        b = (b + a) % 65521;
    }
    for (size_t i = 0; i < raw.size(); i += 65535) {
        const size_t n = std::min<size_t>(65535, raw.size() - i);
        z.push_back(i + n == raw.size() ? 1 : 0);
        z.push_back(n & 0xFF);
        z.push_back(n >> 8);
        z.push_back(~n & 0xFF);
        z.push_back((~n >> 8) & 0xFF);
        z.insert(z.end(), raw.begin() + static_cast<long>(i), raw.begin() + static_cast<long>(i + n));
    }
    be32(z, (b << 16) | a);
    std::vector<uint8_t> png = {0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A};
    std::vector<uint8_t> ihdr;
    be32(ihdr, w);
    be32(ihdr, h);
    ihdr.insert(ihdr.end(), {8, 6, 0, 0, 0});
    chunk(png, "IHDR", ihdr);
    chunk(png, "IDAT", z);
    chunk(png, "IEND", {});
#ifdef _WIN32
    FILE *f = _wfopen(std::filesystem::u8path(path).c_str(), L"wb");
#else
    FILE *f = fopen(path.c_str(), "wb");
#endif
    if (f == nullptr) {
        return false;
    }
    fwrite(png.data(), 1, png.size(), f);
    fclose(f);
    return true;
}

int g_fail = 0;
std::string apply(MotuEngine *e, const std::string &json)
{
    char *r = motu_engine_apply_json_command(e, json.c_str());
    std::string s = r != nullptr ? r : "";
    motu_string_free(r);
    if (s.find("\"ok\":true") == std::string::npos) {
        std::printf("  命令失败 %s -> %s\n", json.c_str(), s.c_str());
    }
    return s;
}
void expect(bool cond, const char *what)
{
    std::printf("  [%s] %s\n", cond ? "通过" : "失败", what);
    if (!cond) {
        ++g_fail;
    }
}
std::string state(MotuEngine *e)
{
    char *s = motu_engine_get_state_json(e);
    std::string out = s != nullptr ? s : "";
    motu_string_free(s);
    return out;
}

struct NodeInfo {
    std::string id, parent;
    bool collapsed = false;
    float x = 0, y = 0, w = 0, h = 0;  // 视图逻辑坐标
    bool found = false;
};
NodeInfo nodeByTitle(MotuEngine *e, const std::string &title)
{
    NodeInfo n;
    motu::Json st;
    if (!motu::parseJson(state(e), st)) {
        return n;
    }
    if (const motu::Json *nodes = st.get("nodes")) {
        for (const auto &j : nodes->arr) {
            if (j.str("title") != title) {
                continue;
            }
            n.id = j.str("id");
            n.parent = j.str("parent");
            n.collapsed = j.boolean("collapsed", false);
            if (const motu::Json *r = j.get("rect")) {
                if (r->arr.size() >= 4) {
                    n.x = static_cast<float>(r->arr[0].n);
                    n.y = static_cast<float>(r->arr[1].n);
                    n.w = static_cast<float>(r->arr[2].n);
                    n.h = static_cast<float>(r->arr[3].n);
                    n.found = true;
                }
            }
        }
    }
    return n;
}
double stateNum(MotuEngine *e, const char *key)
{
    motu::Json st;
    return motu::parseJson(state(e), st) ? st.num(key, -1) : -1;
}
double g_tMs = 1000;
void pointer(MotuEngine *e, const char *phase, const char *tool, float x, float y)
{
    g_tMs += 500;  // 每次 +500ms：连续两次点按不会被当成双击
    char buf[220];
    std::snprintf(buf, sizeof(buf), R"({"cmd":"pointer","phase":"%s","id":1,"tool":"%s","x":%.1f,"y":%.1f,"pressure":0.5,"t_ms":%.1f})",
                  phase, tool, x, y, g_tMs);
    apply(e, buf);
}
std::string selKind(MotuEngine *e)
{
    motu::Json st;
    if (!motu::parseJson(state(e), st) || st.get("sel") == nullptr) {
        return "";
    }
    return st.get("sel")->str("kind");
}
void dragLine(MotuEngine *e, const char *tool, float x0, float y0, float x1, float y1, int steps)
{
    pointer(e, "down", tool, x0, y0);
    for (int i = 1; i <= steps; ++i) {
        pointer(e, "move", tool, x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps);
    }
    pointer(e, "up", tool, x1, y1);
}

}  // namespace

#ifdef _WIN32
// Windows 的 argv 是 ANSI 代码页（中文系统为 GBK），引擎要 UTF-8：用 wmain 取宽字符参数再转 UTF-8
int wmain(int argc, wchar_t **wargv)
{
    std::vector<std::string> args;
    for (int i = 0; i < argc; ++i) {
        args.push_back(std::filesystem::path(wargv[i]).u8string());
    }
#else
int main(int argc, char **argv)
{
    std::vector<std::string> args(argv, argv + argc);
#endif
    setvbuf(stdout, nullptr, _IONBF, 0);
    initCrc();
    const std::string assets = argc > 1 ? args[1] : "";
    const std::string outDir = argc > 2 ? args[2] : ".";
    const uint32_t W = 1600, H = 1000;
    const float scale = 2.0f;
    std::vector<uint8_t> frame(W * H * 4);

    std::printf("1. 新建导图 + 卡片命令\n");
    MotuEngine *e = motu_engine_new(assets.empty() ? nullptr : assets.c_str());
    expect(e != nullptr, "motu_engine_new");
    expect(motu_engine_new_map_note(e, "民事法律行为") == 0, "new_map_note");
    motu_engine_render_rgba(e, W, H, scale, frame.data(), frame.size());
    std::string r = apply(e, R"({"cmd":"add_child","parent":"$root","title":"意思表示"})");
    expect(r.find("\"node\"") != std::string::npos, "add_child 返回新卡片 id");
    apply(e, R"({"cmd":"add_child","parent":"$selection","title":"对话方式"})");
    apply(e, R"({"cmd":"add_sibling","node":"$selection","title":"非对话方式"})");
    apply(e, R"({"cmd":"add_child","parent":"$root","title":"生效要件"})");
    apply(e, R"({"cmd":"key","phase":"down","key":"Tab","mods":0})");
    apply(e, R"({"cmd":"set_title","node":"$selection","title":"行为能力"})");
    apply(e, R"({"cmd":"add_child","parent":"$root","title":"无效与可撤销"})");
    std::string st = state(e);
    expect(st.find("行为能力") != std::string::npos, "键盘 Tab 加相连子卡片 + set_title");
    expect(stateNum(e, "card_count") == 7 && stateNum(e, "link_count") == 6, "7 张卡片、6 条层级线");
    expect(nodeByTitle(e, "非对话方式").parent == nodeByTitle(e, "意思表示").id, "同级 = 连到同一个上游");
    expect(st.find("\"can_undo\":true") != std::string::npos, "can_undo");
    apply(e, R"({"cmd":"tidy"})");
    motu_engine_render_rgba(e, W, H, scale, frame.data(), frame.size());
    {
        NodeInfo root = nodeByTitle(e, "民事法律行为"), k1 = nodeByTitle(e, "意思表示");
        expect(k1.x > root.x + root.w, "整理：向右逻辑图，子卡片在上游右侧");
    }

    std::printf("2. 笔迹（批注层 + 附着卡片）\n");
    apply(e, R"({"cmd":"set_brush","brush":"pen","color":"#F0586A","width":2.4})");
    apply(e, R"({"cmd":"fit"})");
    motu_engine_render_rgba(e, W, H, scale, frame.data(), frame.size());
    pointer(e, "down", "pen", 60, 900 / 2 + 300);
    for (int i = 1; i <= 30; ++i) {
        pointer(e, "move", "pen", 60 + i * 6.0f, 750 + 20 * std::sin(i / 4.0f));
    }
    pointer(e, "up", "pen", 240, 750);
    expect(stateNum(e, "stroke_count") == 1, "空白处写一笔 = 批注层墨迹");
    apply(e, R"({"cmd":"set_brush","brush":"highlighter","color":"#EAC54F","width":14})");
    apply(e, R"({"cmd":"ink_point","x":140,"y":420,"pressure":0.5,"tilt_x":0,"tilt_y":0,"t_ms":500})");
    apply(e, R"({"cmd":"ink_point","x":330,"y":420,"pressure":0.5,"tilt_x":0,"tilt_y":0,"t_ms":520})");
    apply(e, R"({"cmd":"ink_end","snap":true})");
    expect(stateNum(e, "stroke_count") == 2, "低层 ink_point / ink_end");

    std::printf("2b. 笔型（stub/brush.h：书写中和落盘共用的笔宽计算器）\n");
    {
        // 书法平头笔：顺着笔尖（45°）最细、垂直最粗、水平居中
        auto calli = [](float ux, float uy) {
            motu::BrushWalker w("calligraphy", 10);
            float d = 0;
            for (int i = 0; i < 12; ++i) {
                d = w.next(ux * 3 * i, uy * 3 * i, 0.5f);
            }
            return d;
        };
        const float along = calli(0.7071f, 0.7071f), across = calli(-0.7071f, 0.7071f), horiz = calli(1, 0);
        expect(along < horiz && horiz < across && across > along * 3, "书法笔：45° 最细、135° 最粗、水平居中");
        // 毛笔：重压比轻压粗得多；快写比慢写细；起笔一小段渐粗
        auto brush = [](float p, float step, int n) {
            motu::BrushWalker w("brush", 6);
            float d = 0;
            for (int i = 0; i < n; ++i) {
                d = w.next(step * i, 0, p);
            }
            return d;
        };
        expect(brush(0.9f, 2, 30) > brush(0.2f, 2, 30) * 4, "毛笔：压感强（重压是轻压的 4 倍以上）");
        expect(brush(0.6f, 10, 30) < brush(0.6f, 2, 30), "毛笔：越快越细");
        motu::BrushWalker w0("brush", 6);
        const float first = w0.next(0, 0, 0.6f);
        float later = 0;
        for (int i = 1; i < 20; ++i) {
            later = w0.next(2.0f * i, 0, 0.6f);
        }
        expect(first < later * 0.5f, "毛笔：起笔渐粗");
        // 旧笔型的宽度与原来的公式一致（不影响已有笔迹）
        motu::BrushWalker pen("pen", 2), ball("ballpoint", 3), pencil("pencil", 4), hl("highlighter", 4);
        expect(std::fabs(pen.next(0, 0, 0.6f) - 2 * (0.45f + 1.1f * 0.6f)) < 1e-4f && std::fabs(ball.next(0, 0, 0.9f) - 3) < 1e-4f &&
                   std::fabs(pencil.next(0, 0, 0.6f) - 4 * (0.7f + 0.5f * 0.6f)) < 1e-4f && std::fabs(hl.next(0, 0, 0.5f) - 10) < 1e-4f,
               "钢笔 / 圆珠笔 / 铅笔 / 荧光笔宽度与原公式一致");
    }

    std::printf("2c. 橡皮：精准擦 / 圈擦 / 整笔擦（set_eraser）\n");
    {
        MotuEngine *ee = motu_engine_new(nullptr);
        apply(ee, R"({"cmd":"new_note","kind":"ink","title":"eraser"})");
        motu_engine_render_rgba(ee, W, H, scale, frame.data(), frame.size());
        apply(ee, R"({"cmd":"set_brush","brush":"pen","color":"#2C2F36","width":3})");
        dragLine(ee, "pen", 100, 300, 500, 300, 40);
        expect(stateNum(ee, "stroke_count") == 1, "写一条横线");
        // 精准擦：竖着划过横线中间 → 切成左右两段
        apply(ee, R"({"cmd":"set_tool","tool":"eraser"})");
        apply(ee, R"({"cmd":"set_eraser","mode":"point","size":24})");
        pointer(ee, "down", "pen", 300, 270);
        pointer(ee, "move", "pen", 300, 300);
        expect(motu_engine_render_rgba(ee, W, H, scale, frame.data(), frame.size()) == 0, "擦除中画方块擦头");
        writePng(outDir + "/frame_eraser_point.png", frame, W, H);
        pointer(ee, "move", "pen", 300, 330);
        pointer(ee, "up", "pen", 300, 330);
        expect(stateNum(ee, "stroke_count") == 2, "精准擦：从中间切成两段");
        apply(ee, R"({"cmd":"undo"})");
        expect(stateNum(ee, "stroke_count") == 1, "一次擦除 = 一步撤销");
        apply(ee, R"({"cmd":"redo"})");
        expect(stateNum(ee, "stroke_count") == 2, "重做恢复切开的两段");
        // 精准擦没碰到的地方不动
        dragLine(ee, "pen", 300, 600, 320, 600, 2);
        expect(stateNum(ee, "stroke_count") == 2, "精准擦：空白处不擦");
        // 整笔擦：碰到左段就删整段
        apply(ee, R"({"cmd":"set_eraser","mode":"stroke","size":24})");
        dragLine(ee, "pen", 150, 300, 152, 300, 1);
        expect(stateNum(ee, "stroke_count") == 1, "整笔擦：碰到即删整段");
        // 圈擦：再写一条线，圈住中间一段 → 圈外两头留着
        apply(ee, R"({"cmd":"set_tool","tool":"pen"})");
        dragLine(ee, "pen", 100, 500, 500, 500, 40);
        expect(stateNum(ee, "stroke_count") == 2, "再写一条横线");
        apply(ee, R"({"cmd":"set_tool","tool":"eraser"})");
        apply(ee, R"({"cmd":"set_eraser","mode":"lasso"})");
        pointer(ee, "down", "pen", 250, 460);
        pointer(ee, "move", "pen", 350, 460);
        pointer(ee, "move", "pen", 350, 540);
        expect(motu_engine_render_rgba(ee, W, H, scale, frame.data(), frame.size()) == 0, "圈擦中画圈");
        writePng(outDir + "/frame_eraser_lasso.png", frame, W, H);
        pointer(ee, "move", "pen", 250, 540);
        pointer(ee, "move", "pen", 250, 462);
        pointer(ee, "up", "pen", 250, 462);
        expect(stateNum(ee, "stroke_count") == 3, "圈擦：圈里那段擦掉，两头各留一段");
        // 圈擦：整笔都在圈里 → 整笔没了
        pointer(ee, "down", "pen", 290, 250);
        pointer(ee, "move", "pen", 560, 250);
        pointer(ee, "move", "pen", 560, 350);
        pointer(ee, "move", "pen", 290, 350);
        pointer(ee, "up", "pen", 290, 252);
        expect(stateNum(ee, "stroke_count") == 2, "圈擦：整笔在圈里就整笔擦掉");
        motu_engine_render_rgba(ee, W, H, scale, frame.data(), frame.size());
        writePng(outDir + "/frame_eraser_after.png", frame, W, H);
        motu_engine_free(ee);
    }

    std::printf("2d. 荧光笔置底 / 仅擦荧光笔（第二轮 A8）、深色模式笔迹翻亮（A9）\n");
    {
        MotuEngine *ee = motu_engine_new(assets.empty() ? nullptr : assets.c_str());
        apply(ee, R"({"cmd":"new_note","kind":"ink","title":"hl"})");
        motu_engine_render_rgba(ee, W, H, scale, frame.data(), frame.size());
        // 先写一条黑色竖线（字），再用荧光笔横着划过它（后写的荧光笔）
        apply(ee, R"({"cmd":"set_brush","brush":"pen","color":"#000000","width":4})");
        dragLine(ee, "pen", 300, 200, 300, 400, 30);
        apply(ee, R"({"cmd":"set_brush","brush":"highlighter","color":"#EAC54F","width":16})");
        dragLine(ee, "pen", 200, 300, 400, 300, 30);
        expect(stateNum(ee, "stroke_count") == 2, "一条字 + 一条荧光笔");
        auto px = [&](float x, float y) {
            const uint8_t *p = frame.data() + (static_cast<size_t>(y * scale) * W + static_cast<size_t>(x * scale)) * 4;
            return static_cast<int>(p[0]) + p[1] + p[2];  // BGR 之和：越小越黑
        };
        motu_engine_render_rgba(ee, W, H, scale, frame.data(), frame.size());
        const int below = px(300, 300);
        apply(ee, R"({"cmd":"set_ink_options","hl_below":false})");
        motu_engine_render_rgba(ee, W, H, scale, frame.data(), frame.size());
        const int above = px(300, 300);
        expect(below < 60 && above > below + 60, "置底时交叉处是字的黑色；关掉置底，后写的荧光盖在字上");
        apply(ee, R"({"cmd":"set_ink_options","hl_below":true})");
        // 仅擦荧光笔：精准擦划过交叉处，字不动、荧光笔切成两段
        apply(ee, R"({"cmd":"set_tool","tool":"eraser"})");
        apply(ee, R"({"cmd":"set_eraser","mode":"point","size":24,"hl_only":true})");
        dragLine(ee, "pen", 300, 280, 300, 320, 6);
        expect(stateNum(ee, "stroke_count") == 3, "仅擦荧光笔：荧光笔切两段，字完整");
        // 整笔擦也只删荧光笔
        apply(ee, R"({"cmd":"set_eraser","mode":"stroke","size":24,"hl_only":true})");
        dragLine(ee, "pen", 250, 300, 252, 300, 1);
        expect(stateNum(ee, "stroke_count") == 2, "仅擦荧光笔：整笔擦删掉碰到的荧光段");
        dragLine(ee, "pen", 300, 380, 302, 380, 1);
        expect(stateNum(ee, "stroke_count") == 2, "仅擦荧光笔：碰到字不删");
        apply(ee, R"({"cmd":"set_eraser","mode":"stroke","size":24,"hl_only":false})");
        dragLine(ee, "pen", 300, 380, 302, 380, 1);
        expect(stateNum(ee, "stroke_count") == 1, "关掉后整笔擦照常删字");
        // A9 深色模式：深色墨水翻亮显示（黑 → 近白），亮色（荧光笔）不动；只改显示，存盘颜色不变
        {
            float r = 0, g = 0, b = 0;
            motu::inkForTheme(r, g, b, true);
            float yr = 0xEA / 255.0f, yg = 0xC5 / 255.0f, yb = 0x4F / 255.0f;
            const float yr0 = yr;
            motu::inkForTheme(yr, yg, yb, true);
            float br = 0x1E / 255.0f, bgc = 0x3A / 255.0f, bb = 0x8A / 255.0f;
            motu::inkForTheme(br, bgc, bb, true);
            float lr = 0, lg = 0, lb = 0;
            motu::inkForTheme(lr, lg, lb, false);
            expect(r > 0.9f && std::fabs(r - g) < 1e-4f && yr == yr0 && bb > 0.6f && bb > br + 0.2f && lr == 0,
                   "inkForTheme：黑 → 近白、亮黄不变、深蓝 → 浅蓝、浅色模式不动");
        }
        if (!assets.empty()) {
            apply(ee, R"({"cmd":"set_tool","tool":"pen"})");
            apply(ee, R"({"cmd":"set_brush","brush":"pen","color":"#000000","width":4})");
            dragLine(ee, "pen", 500, 200, 500, 400, 30);
            motu_engine_render_rgba(ee, W, H, scale, frame.data(), frame.size());
            const int light = px(500, 300);
            expect(motu_engine_set_theme(ee, "dark-night", 1) == 0, "切深色主题");
            motu_engine_render_rgba(ee, W, H, scale, frame.data(), frame.size());
            const int dark = px(500, 300);
            writePng(outDir + "/frame_dark_ink.png", frame, W, H);
            expect(light < 60 && dark > 600, "深色模式黑字显示成浅色");
        }
        motu_engine_free(ee);
    }

    std::printf("2e. 套索后的操作 / 矩形套索（第二轮 A5）\n");
    {
        MotuEngine *ee = motu_engine_new(nullptr);
        apply(ee, R"({"cmd":"new_note","kind":"ink","title":"lasso"})");
        motu_engine_render_rgba(ee, W, H, scale, frame.data(), frame.size());
        apply(ee, R"({"cmd":"set_brush","brush":"ballpoint","color":"#000000","width":2})");
        dragLine(ee, "pen", 200, 300, 400, 300, 30);
        dragLine(ee, "pen", 200, 340, 400, 340, 30);
        auto bounds = [&](float &x0, float &y0, float &x1, float &y1) {
            motu::Json st;
            x0 = y0 = x1 = y1 = 0;
            if (!motu::parseJson(state(ee), st)) {
                return false;
            }
            const motu::Json *b = st.get("sel_bounds");
            if (b == nullptr || b->arr.size() < 4) {
                return false;
            }
            x0 = static_cast<float>(b->arr[0].n);
            y0 = static_cast<float>(b->arr[1].n);
            x1 = static_cast<float>(b->arr[2].n);
            y1 = static_cast<float>(b->arr[3].n);
            return true;
        };
        auto lassoBox = [&](float x0, float y0, float x1, float y1) {
            pointer(ee, "down", "pen", x0, y0);
            pointer(ee, "move", "pen", x1, y0);
            pointer(ee, "move", "pen", x1, y1);
            pointer(ee, "move", "pen", x0, y1);
            pointer(ee, "up", "pen", x0, y0 + 2);
        };
        apply(ee, R"({"cmd":"set_tool","tool":"lasso"})");
        lassoBox(180, 280, 420, 360);
        float x0 = 0, y0 = 0, x1 = 0, y1 = 0;
        expect(stateNum(ee, "selected_strokes") == 2 && bounds(x0, y0, x1, y1) && std::fabs((x1 - x0) - 200) < 2,
               "自由套索选中两笔，state 报 sel_bounds");
        apply(ee, R"({"cmd":"lasso_op","op":"scale","factor":2})");
        float a0 = 0, b0 = 0, a1 = 0, b1 = 0;
        bounds(a0, b0, a1, b1);
        expect(std::fabs((a1 - a0) - 400) < 3 && std::fabs((a0 + a1) / 2 - 300) < 2, "缩放 2 倍：以选区中心放大");
        apply(ee, R"({"cmd":"undo"})");
        apply(ee, R"({"cmd":"set_tool","tool":"lasso"})");
        lassoBox(180, 280, 420, 360);
        bounds(a0, b0, a1, b1);
        expect(std::fabs((a1 - a0) - 200) < 2, "缩放一步撤销");
        auto pxc = [&](float x, float y, int ch) {
            return static_cast<int>(frame[(static_cast<size_t>(y * scale) * W + static_cast<size_t>(x * scale)) * 4 + ch]);
        };
        apply(ee, R"({"cmd":"lasso_op","op":"color","color":"#E84026"})");
        motu_engine_render_rgba(ee, W, H, scale, frame.data(), frame.size());
        expect(pxc(300, 300, 2) > 180 && pxc(300, 300, 0) < 100, "改色：两笔变红");
        const int before = pxc(300, 303, 2) + pxc(300, 303, 1);
        apply(ee, R"({"cmd":"lasso_op","op":"width","factor":4})");
        motu_engine_render_rgba(ee, W, H, scale, frame.data(), frame.size());
        expect(before > 400 && pxc(300, 303, 1) < 120, "粗细 × 4：线变粗（离中线 3 vp 处也有墨）");
        apply(ee, R"({"cmd":"lasso_op","op":"copy"})");
        bounds(a0, b0, a1, b1);
        expect(stateNum(ee, "stroke_count") == 4 && stateNum(ee, "selected_strokes") == 2 && a0 > x0 + 10,
               "复制：多出两笔并选中复制出来的（错开 16）");
        apply(ee, R"({"cmd":"lasso_op","op":"delete"})");
        expect(stateNum(ee, "stroke_count") == 2, "删除选中");
        // 矩形套索：按下点与抬起点围成的矩形
        apply(ee, R"({"cmd":"set_lasso","mode":"rect"})");
        pointer(ee, "down", "pen", 180, 280);
        pointer(ee, "move", "pen", 300, 320);
        pointer(ee, "move", "pen", 420, 360);
        pointer(ee, "up", "pen", 420, 360);
        expect(stateNum(ee, "selected_strokes") == 2, "矩形套索：两点拉框选中两笔");
        expect(apply(ee, R"({"cmd":"lasso_op","op":"attach"})").find("\"ok\":false") != std::string::npos,
               "手写笔记没有卡片：收进卡片报错");
        // A8：压感灵敏度曲线；荧光笔直线绘制（折线写下去只留起点和终点）
        expect(std::fabs(motu::pressureCurve(0.25f, 100) - 0.5f) < 1e-4f &&
                   std::fabs(motu::pressureCurve(0.5f, 0) - 0.25f) < 1e-4f &&
                   std::fabs(motu::pressureCurve(0.7f, 50) - 0.7f) < 1e-6f,
               "pressureCurve：100 → p^0.5、0 → p^2、50 原样");
        apply(ee, R"({"cmd":"lasso_op","op":"delete"})");
        apply(ee, R"({"cmd":"set_ink_options","hl_straight":true})");
        apply(ee, R"({"cmd":"set_tool","tool":"pen"})");
        apply(ee, R"({"cmd":"set_brush","brush":"highlighter","color":"#EAC54F","width":12})");
        pointer(ee, "down", "pen", 200, 500);
        pointer(ee, "move", "pen", 300, 560);
        pointer(ee, "move", "pen", 400, 500);
        pointer(ee, "up", "pen", 400, 500);
        apply(ee, R"({"cmd":"set_ink_options","hl_straight":false})");
        apply(ee, R"({"cmd":"set_tool","tool":"lasso"})");
        apply(ee, R"({"cmd":"set_lasso","mode":"rect"})");
        pointer(ee, "down", "pen", 180, 470);
        pointer(ee, "move", "pen", 420, 590);
        pointer(ee, "up", "pen", 420, 590);
        bounds(a0, b0, a1, b1);
        expect(stateNum(ee, "selected_strokes") == 1 && std::fabs(b1 - b0) < 2 && std::fabs((a1 - a0) - 200) < 2,
               "荧光笔直线绘制：折线写下去是起点到终点的直线");
        motu_engine_free(ee);
        // 导图：卡片旁边写一笔，套索后“收进最近卡片”
        MotuEngine *em = motu_engine_new(nullptr);
        apply(em, R"({"cmd":"new_note","kind":"map","title":"收纳"})");
        motu_engine_render_rgba(em, W, H, scale, frame.data(), frame.size());
        const NodeInfo root = nodeByTitle(em, "收纳");
        apply(em, R"({"cmd":"set_tool","tool":"pen"})");
        apply(em, R"({"cmd":"set_brush","brush":"ballpoint","color":"#000000","width":2})");
        const float sy = root.y + root.h + 30;
        dragLine(em, "pen", root.x, sy, root.x + 80, sy, 20);
        apply(em, R"({"cmd":"set_tool","tool":"lasso"})");
        pointer(em, "down", "pen", root.x - 10, sy - 12);
        pointer(em, "move", "pen", root.x + 95, sy - 12);
        pointer(em, "move", "pen", root.x + 95, sy + 12);
        pointer(em, "move", "pen", root.x - 10, sy + 12);
        pointer(em, "up", "pen", root.x - 10, sy - 10);
        const std::string ar = apply(em, R"({"cmd":"lasso_op","op":"attach"})");
        expect(root.found && stateNum(em, "selected_strokes") == 1 && ar.find("\"node\":\"" + root.id + "\"") != std::string::npos,
               "导图：套索选中的笔迹收进最近的卡片");
        motu_engine_free(em);
    }

    std::printf("3. 撤销 / 重做 / 命中测试\n");
    apply(e, R"({"cmd":"undo"})");
    expect(stateNum(e, "stroke_count") == 1, "undo 撤掉荧光笔");
    apply(e, R"({"cmd":"redo"})");
    expect(stateNum(e, "stroke_count") == 2, "redo 恢复");
    motu_engine_render_rgba(e, W, H, scale, frame.data(), frame.size());
    {
        NodeInfo root = nodeByTitle(e, "民事法律行为");
        char *hit = motu_engine_hit_test(e, root.x + root.w / 2, root.y + root.h / 2);
        expect(hit != nullptr, "hit_test 命中卡片");
        motu_string_free(hit);
    }
    r = apply(e, R"({"cmd":"frobnicate"})");
    expect(r.find("unknown cmd") != std::string::npos && r.find("\"code\":-2") != std::string::npos, "未知命令返回 -2");

    std::printf("4. 卡片画布交互（05 文档）\n");
    apply(e, R"({"cmd":"set_tool","tool":"select"})");
    motu_engine_render_rgba(e, W, H, scale, frame.data(), frame.size());
    {
        // a. 手指拖卡片：自由移动 + 8px 网格吸附，下游不跟随
        NodeInfo w = nodeByTitle(e, "无效与可撤销"), root0 = nodeByTitle(e, "民事法律行为");
        dragLine(e, "finger", w.x + w.w / 2, w.y + w.h / 2, w.x + w.w / 2 + 37, w.y + w.h / 2 + 61, 8);
        motu_engine_render_rgba(e, W, H, scale, frame.data(), frame.size());
        NodeInfo w2 = nodeByTitle(e, "无效与可撤销");
        expect(std::fabs(w2.x - w.x) > 20 && std::fabs(w2.y - w.y) > 30, "拖动卡片移动");
        motu::Json stj;
        motu::parseJson(state(e), stj);
        const double zoom = stj.get("viewport")->num("zoom", 1);
        const double panX = stj.get("viewport")->num("pan_x", 0);
        const double cxContent = (w2.x - panX) / zoom;
        expect(std::fabs(cxContent - std::round(cxContent / 8) * 8) < 0.6, "卡片左上角吸附 8px 网格");
        expect(std::fabs(nodeByTitle(e, "民事法律行为").x - root0.x) < 0.5, "上游不跟着动");

        // b. 选中后从右侧连接点拖到空白处：什么都不做（用户反馈“手一动下一级就自己拖出来”）；新建下一级走“下游”按钮
        NodeInfo k = nodeByTitle(e, "行为能力");
        pointer(e, "down", "finger", k.x + k.w / 2, k.y + k.h / 2);
        pointer(e, "up", "finger", k.x + k.w / 2, k.y + k.h / 2);
        expect(selKind(e) == "card", "点卡片 = 选中");
        const double cards0 = stateNum(e, "card_count"), links0 = stateNum(e, "link_count");
        dragLine(e, "finger", k.x + k.w, k.y + k.h / 2, k.x + k.w + 160, k.y + k.h / 2 + 10, 10);
        expect(stateNum(e, "card_count") == cards0 && stateNum(e, "link_count") == links0, "连接点拉到空白处不新建卡片");
        apply(e, R"({"cmd":"add_child","parent":"$selection","title":"完全行为能力"})");
        expect(stateNum(e, "card_count") == cards0 + 1 && stateNum(e, "link_count") == links0 + 1, "“下游”按钮新建下一级 + 层级线");

        // b1. 选中卡片右侧的“＋”（右边缘外 24 vp、垂直居中）：笔点一下 = 新建下一级 + 层级线，不留墨；
        //     新卡片选中并请求编辑标题；按下滑走不建；一步撤销回去。验完撤销、重新选中“完全行为能力”（后面用例依赖）
        {
            // 卡片可能在视口右边外：先记下视口、居中到它，验完还原（后面的用例依赖原视口）
            float vpx = 0, vpy = 0, vz = 1;
            {
                const std::string s0 = state(e);
                const size_t vi = s0.find("\"viewport\":{\"pan_x\":");
                if (vi != std::string::npos) {
                    std::sscanf(s0.c_str() + vi, "\"viewport\":{\"pan_x\":%f,\"pan_y\":%f,\"zoom\":%f", &vpx, &vpy, &vz);
                }
            }
            apply(e, R"({"cmd":"focus","node":"$selection"})");
            const NodeInfo par = nodeByTitle(e, "完全行为能力");
            const float bx = par.x + par.w + 24, by = par.y + par.h / 2;
            motu_engine_render_rgba(e, W, H, scale, frame.data(), frame.size());
            {
                // 钮上避开加号的一点（右上 45° 方向 8 vp）应是强调色 #2F80ED（BGRA：B 大、R 小）
                const int px = static_cast<int>((bx + 6) * scale), py = static_cast<int>((by - 6) * scale);
                const bool in = px >= 0 && py >= 0 && px < static_cast<int>(W) && py < static_cast<int>(H);
                const uint8_t *p = in ? frame.data() + (static_cast<size_t>(py) * W + px) * 4 : nullptr;
                expect(p != nullptr && p[0] > 180 && p[2] < 120, "选中卡片右侧画出“＋”钮");
                writePng(outDir + "/frame_add_child_btn.png", frame, W, H);
            }
            expect(state(e).find(",\"ports\":[") != std::string::npos &&
                       state(e).find(",16.0]]") != std::string::npos,
                   "“＋”列进 ports（外壳据此不出墨、转发引擎）");
            const double c0 = stateNum(e, "card_count"), l0 = stateNum(e, "link_count"), s0 = stateNum(e, "stroke_count");
            pointer(e, "down", "pen", bx, by);
            pointer(e, "move", "pen", bx + 40, by + 40);
            pointer(e, "up", "pen", bx + 40, by + 40);
            expect(stateNum(e, "card_count") == c0 && stateNum(e, "stroke_count") == s0, "按在“＋”上滑走：不建卡片、不留墨");
            pointer(e, "down", "pen", bx, by);
            pointer(e, "up", "pen", bx, by);
            expect(stateNum(e, "card_count") == c0 + 1 && stateNum(e, "link_count") == l0 + 1 &&
                       stateNum(e, "stroke_count") == s0,
                   "笔点“＋” = 新建下一级 + 层级线，不留墨");
            motu::Json st;
            std::string newId, newParent, selId, editPart;
            if (motu::parseJson(state(e), st)) {
                if (const motu::Json *er = st.get("edit_req")) {
                    newId = er->str("id");
                    editPart = er->str("part");
                }
                if (const motu::Json *sl = st.get("sel")) {
                    selId = sl->str("id");
                }
                if (const motu::Json *nodes = st.get("nodes")) {
                    for (const auto &j : nodes->arr) {
                        if (j.str("id") == newId) {
                            newParent = j.str("parent");
                        }
                    }
                }
            }
            expect(!newId.empty() && newParent == par.id && selId == newId && editPart == "title",
                   "新卡片挂在被点的卡片下、选中、请求编辑标题");
            // 手指点也一样（新卡片现在是选中的那张，它右侧的“＋”）
            const NodeInfo kid = nodeByTitle(e, "");
            pointer(e, "down", "finger", kid.x + kid.w + 24, kid.y + kid.h / 2);
            pointer(e, "up", "finger", kid.x + kid.w + 24, kid.y + kid.h / 2);
            expect(stateNum(e, "card_count") == c0 + 2, "手指点“＋”也新建下一级");
            apply(e, R"({"cmd":"undo"})");
            apply(e, R"({"cmd":"undo"})");
            expect(stateNum(e, "card_count") == c0 && stateNum(e, "link_count") == l0, "每次“＋”一步撤销");
            const NodeInfo back = nodeByTitle(e, "完全行为能力");
            auto selIdNow = [&]() {
                motu::Json s2;
                return motu::parseJson(state(e), s2) && s2.get("sel") != nullptr ? s2.get("sel")->str("id") : std::string();
            };
            if (selIdNow() != back.id) {
                pointer(e, "down", "finger", back.x + back.w / 2, back.y + back.h / 2);
                pointer(e, "up", "finger", back.x + back.w / 2, back.y + back.h / 2);
            }
            expect(selIdNow() == back.id, "撤销后重新选中“完全行为能力”");
            char vpCmd[160];
            std::snprintf(vpCmd, sizeof(vpCmd), "{\"cmd\":\"set_viewport\",\"pan_x\":%.3f,\"pan_y\":%.3f,\"zoom\":%.4f}", vpx, vpy, vz);
            apply(e, vpCmd);
        }

        // b2. 移动把手：笔按在选中卡片上方的四向箭头上拖动 = 移动卡片（笔工具下也不写字）；拖动中分层绘制，连画两帧一致
        motu_engine_render_rgba(e, W, H, scale, frame.data(), frame.size());
        {
            const std::string st = state(e);
            const size_t hi = st.find("\"handle\":[");
            expect(hi != std::string::npos, "选中卡片有移动把手");
            float hx = 0, hy = 0;
            if (hi != std::string::npos) {
                std::sscanf(st.c_str() + hi + 10, "%f,%f", &hx, &hy);
            }
            const NodeInfo before = nodeByTitle(e, "完全行为能力");
            const double strokes0 = stateNum(e, "stroke_count");
            pointer(e, "down", "pen", hx, hy);
            pointer(e, "move", "pen", hx + 40, hy + 30);
            std::vector<uint8_t> f1(frame.size()), f2(frame.size());
            motu_engine_render_rgba(e, W, H, scale, f1.data(), f1.size());
            motu_engine_render_rgba(e, W, H, scale, f2.data(), f2.size());
            expect(f1 == f2, "拖动中静态层缓存重用，连画两帧一致");
            pointer(e, "move", "pen", hx + 80, hy + 60);
            pointer(e, "up", "pen", hx + 80, hy + 60);
            motu_engine_render_rgba(e, W, H, scale, frame.data(), frame.size());
            const NodeInfo after = nodeByTitle(e, "完全行为能力");
            expect(std::fabs(after.x - before.x - 80) < 12 && std::fabs(after.y - before.y - 60) < 12,
                   "按住把手拖动 = 移动卡片");
            expect(stateNum(e, "stroke_count") == strokes0, "把手上拖动不留笔迹");
        }

        // b3. 公式：卡片挂上 LaTeX + 图键 + 尺寸 → 卡片加高、state 报 images_needed；交图后清掉并画出来
        {
            const NodeInfo before = nodeByTitle(e, "完全行为能力");
            apply(e, R"({"cmd":"set_card","node":"$selection","formula":"\\sum_{n=1}^{\\infty} \\frac{1}{n^2}","formula_key":"fx1","formula_w":90,"formula_h":36})");
            motu_engine_render_rgba(e, W, H, scale, frame.data(), frame.size());
            const NodeInfo withF = nodeByTitle(e, "完全行为能力");
            expect(withF.h >= before.h + 30, "挂公式后卡片加高");
            expect(state(e).find("\"images_needed\":[{\"key\":\"fx1\"") != std::string::npos, "没交图前报 images_needed");
            std::vector<uint8_t> red(90 * 2 * 36 * 2 * 4);
            for (size_t i = 0; i < red.size(); i += 4) {
                red[i] = 230;  // R（预乘 RGBA）
                red[i + 1] = 20;
                red[i + 2] = 20;
                red[i + 3] = 255;
            }
            expect(motu_engine_set_image(e, "fx1", red.data(), red.size(), 180, 72) == 0, "交图");
            // 前面拖动后卡片可能在视口外：先记下视口，居中到卡片验完再还原（后面的用例依赖原视口）
            float vpx = 0, vpy = 0, vz = 1;
            {
                const std::string s0 = state(e);
                const size_t vi = s0.find("\"viewport\":{\"pan_x\":");
                if (vi != std::string::npos) {
                    std::sscanf(s0.c_str() + vi, "\"viewport\":{\"pan_x\":%f,\"pan_y\":%f,\"zoom\":%f", &vpx, &vpy, &vz);
                }
            }
            apply(e, R"({"cmd":"focus","node":"$selection"})");
            motu_engine_render_rgba(e, W, H, scale, frame.data(), frame.size());
            expect(state(e).find("\"images_needed\":[]") != std::string::npos, "交图后 images_needed 清空");
            // 公式区中心附近应是红色（BGRA：B 小、R 大）
            const NodeInfo nf = nodeByTitle(e, "完全行为能力");
            const int px = static_cast<int>((nf.x + 30) * scale), py = static_cast<int>((nf.y + nf.h - 22) * scale);
            const uint8_t *p = frame.data() + (static_cast<size_t>(py) * W + px) * 4;
            expect(px >= 0 && py >= 0 && px < static_cast<int>(W) && py < static_cast<int>(H) && p[2] > 180 && p[0] < 80,
                   "公式图画在卡片里");
            const std::string js = state(e);
            expect(js.find("\"formula\":\"\\\\sum") != std::string::npos, "选中信息带公式原文");
            // 再点已选中的卡片：点公式区 = 编辑公式，点标题行 = 编辑标题；标题框只盖标题行
            pointer(e, "down", "finger", nf.x + 30, nf.y + nf.h - 22);
            pointer(e, "up", "finger", nf.x + 30, nf.y + nf.h - 22);
            expect(state(e).find("\"part\":\"formula\"") != std::string::npos, "点卡片公式区 = 请求编辑公式");
            pointer(e, "down", "finger", nf.x + 30, nf.y + 14);
            pointer(e, "up", "finger", nf.x + 30, nf.y + 14);
            expect(state(e).find("\"part\":\"title\"") != std::string::npos, "点卡片标题行 = 请求编辑标题");
            {
                const std::string sj = state(e);
                const size_t ti = sj.find("\"title_h\":", sj.find("\"title\":\"完全行为能力\""));
                float th = 0;
                if (ti != std::string::npos) {
                    std::sscanf(sj.c_str() + ti + 10, "%f", &th);
                }
                expect(th >= 30 && th < nf.h - 30, "title_h 只含标题行");
            }
            char vpCmd[160];
            std::snprintf(vpCmd, sizeof(vpCmd), "{\"cmd\":\"set_viewport\",\"pan_x\":%.3f,\"pan_y\":%.3f,\"zoom\":%.4f}", vpx, vpy, vz);
            apply(e, vpCmd);
            motu_engine_render_rgba(e, W, H, scale, frame.data(), frame.size());
        }

        // c. 画面底部空白处新建 P → 子卡片 Q，再新建 R；从 R 的右边缘拖：只是移动 R，不再引出线（四边连接点已不能拖）；
        //    工具栏“连线”（link_cards）把 R 连到 Q（已有上游）：自动降为关系线 + Toast
        apply(e, R"({"cmd":"add_card","x":40,"y":440,"title":"P"})");
        apply(e, R"({"cmd":"add_child","parent":"$selection","title":"Q"})");
        apply(e, R"({"cmd":"add_card","x":40,"y":380,"title":"R"})");
        motu_engine_render_rgba(e, W, H, scale, frame.data(), frame.size());
        NodeInfo rr = nodeByTitle(e, "R"), q = nodeByTitle(e, "Q");
        const double links1 = stateNum(e, "link_count");
        dragLine(e, "finger", rr.x + rr.w - 2, rr.y + rr.h / 2, rr.x + rr.w + 40, rr.y + rr.h / 2 + 30, 8);
        const NodeInfo rr2 = nodeByTitle(e, "R");
        expect(stateNum(e, "link_count") == links1 && std::fabs(rr2.x - rr.x) > 20, "按住卡片右边缘拖 = 移动卡片，不引出线");
        {
            char lc[160];
            std::snprintf(lc, sizeof(lc), R"({"cmd":"link_cards","from":"%s","to":"%s"})", rr.id.c_str(), q.id.c_str());
            apply(e, lc);
        }
        expect(state(e).find("已有上游，已改为关系线") != std::string::npos, "第二条层级线进来自动变关系线（Toast）");
        expect(stateNum(e, "link_count") == links1 + 1, "工具栏连线：关系线已建立");
        {
            char dn[120];
            std::snprintf(dn, sizeof(dn), R"({"cmd":"delete_node","node":"%s"})", rr.id.c_str());
            apply(e, dn);
        }

        // d. 点连线 = 选中连线，切换层级 / 关系，再删除
        motu_engine_render_rgba(e, W, H, scale, frame.data(), frame.size());
        NodeInfo root = nodeByTitle(e, "民事法律行为"), yi = nodeByTitle(e, "意思表示");
        const float lx = root.x + root.w + (yi.x - root.x - root.w) * 0.5f;
        const float ly = (root.y + root.h / 2 + yi.y + yi.h / 2) / 2;
        pointer(e, "down", "finger", lx, ly);
        pointer(e, "up", "finger", lx, ly);
        const bool linkSel = selKind(e) == "link";
        expect(linkSel, "点曲线中段 = 选中连线");
        if (linkSel) {
            apply(e, R"({"cmd":"set_link","kind":"toggle"})");
            expect(state(e).find("\"link_kind\":\"rel\"") != std::string::npos, "层级线 → 关系线");
            apply(e, R"({"cmd":"set_link","kind":"toggle"})");
            expect(state(e).find("\"link_kind\":\"tree\"") != std::string::npos, "关系线 → 层级线");
        }

        // e. 鼠标在“选择”工具下框选两张卡片，左对齐
        motu_engine_render_rgba(e, W, H, scale, frame.data(), frame.size());
        NodeInfo a1 = nodeByTitle(e, "对话方式"), a2 = nodeByTitle(e, "非对话方式");
        const float bx0 = std::min(a1.x, a2.x) - 10, by0 = std::min(a1.y, a2.y) - 10;
        const float bx1 = std::max(a1.x + a1.w, a2.x + a2.w) + 10, by1 = std::max(a1.y + a1.h, a2.y + a2.h) + 10;
        dragLine(e, "mouse", bx0, by0, bx1, by1, 6);
        expect(selKind(e) == "cards", "框选 2 张卡片");
        apply(e, R"({"cmd":"set_card","density":"toggle"})");
        apply(e, R"({"cmd":"set_card","density":"toggle"})");
        apply(e, R"({"cmd":"align","mode":"right"})");
        motu_engine_render_rgba(e, W, H, scale, frame.data(), frame.size());
        a1 = nodeByTitle(e, "对话方式");
        a2 = nodeByTitle(e, "非对话方式");
        expect(std::fabs((a1.x + a1.w) - (a2.x + a2.w)) < 0.6, "右对齐");

        // f. 加容器（框住选中的两张），拖容器标题栏：卡片一起走
        apply(e, R"({"cmd":"add_frame"})");
        expect(stateNum(e, "frame_count") == 1 && selKind(e) == "frame", "框选后加容器");
        motu_engine_render_rgba(e, W, H, scale, frame.data(), frame.size());
        motu::Json sj;
        motu::parseJson(state(e), sj);
        const motu::Json *srect = sj.get("sel")->get("rect");
        const float fx = static_cast<float>(srect->arr[0].n) + 40, fy = static_cast<float>(srect->arr[1].n) + 8;
        const NodeInfo before1 = nodeByTitle(e, "对话方式");
        dragLine(e, "finger", fx, fy, fx + 80, fy + 40, 8);
        motu_engine_render_rgba(e, W, H, scale, frame.data(), frame.size());
        const NodeInfo after1 = nodeByTitle(e, "对话方式");
        expect(std::fabs(after1.x - before1.x) > 30, "拖容器：里面的卡片一起走");

        // g. 折叠中心主题：下游隐藏
        apply(e, R"({"cmd":"toggle_collapsed","node":"$root"})");
        motu_engine_render_rgba(e, W, H, scale, frame.data(), frame.size());
        expect(!nodeByTitle(e, "意思表示").found, "折叠后层级下游隐藏");
        writePng(outDir + "/frame_cards_collapsed.png", frame, W, H);
        apply(e, R"({"cmd":"toggle_collapsed","node":"$root"})");

        // h. 双击空白：新建卡片
        const double c0 = stateNum(e, "card_count");
        apply(e, R"({"cmd":"pointer","phase":"down","id":1,"tool":"finger","x":12,"y":12,"pressure":0.5,"t_ms":90000})");
        apply(e, R"({"cmd":"pointer","phase":"up","id":1,"tool":"finger","x":12,"y":12,"pressure":0.5,"t_ms":90050})");
        apply(e, R"({"cmd":"pointer","phase":"down","id":1,"tool":"finger","x":13,"y":13,"pressure":0.5,"t_ms":90200})");
        apply(e, R"({"cmd":"pointer","phase":"up","id":1,"tool":"finger","x":13,"y":13,"pressure":0.5,"t_ms":90250})");
        expect(stateNum(e, "card_count") == c0 + 1, "双击空白新建卡片");

        // i. 笔写在卡片上：附着卡片，拖卡片后在新位置能擦掉
        apply(e, R"({"cmd":"set_tool","tool":"pen"})");
        motu_engine_render_rgba(e, W, H, scale, frame.data(), frame.size());
        NodeInfo t = nodeByTitle(e, "完全行为能力");
        const double s0 = stateNum(e, "stroke_count");
        dragLine(e, "pen", t.x + 12, t.y + t.h / 2, t.x + t.w - 12, t.y + t.h / 2, 10);
        expect(stateNum(e, "stroke_count") == s0 + 1, "在卡片上写一笔");
        dragLine(e, "finger", t.x + t.w / 2, t.y + t.h / 2 - 6, t.x + t.w / 2 + 90, t.y + t.h / 2 + 120, 10);
        motu_engine_render_rgba(e, W, H, scale, frame.data(), frame.size());
        NodeInfo t2 = nodeByTitle(e, "完全行为能力");
        apply(e, R"({"cmd":"set_tool","tool":"eraser"})");
        dragLine(e, "pen", t2.x + t2.w / 2 - 4, t2.y + t2.h / 2, t2.x + t2.w / 2 + 4, t2.y + t2.h / 2, 2);
        expect(stateNum(e, "stroke_count") == s0, "附着笔迹跟随卡片（在新位置擦掉）");
        apply(e, R"({"cmd":"set_tool","tool":"pen"})");
        motu_engine_render_rgba(e, W, H, scale, frame.data(), frame.size());

        // j. 真笔轻点（14 个报点、没挪动、110ms）= 点选，不留墨点；紧接着上一笔点下去的仍是墨点（i 的点、顿号）
        {
            auto penTap = [&](float px, float py, double gapMs) {
                const double t0 = g_tMs + gapMs;
                char b[220];
                for (int i = 0; i <= 13; ++i) {
                    const char *ph = i == 0 ? "down" : (i == 13 ? "up" : "move");
                    std::snprintf(b, sizeof(b),
                                  R"({"cmd":"pointer","phase":"%s","id":1,"tool":"pen","x":%.1f,"y":%.1f,"pressure":0.4,"t_ms":%.1f})",
                                  ph, px + 0.4f * (i % 2), py, t0 + i * 8.5);
                    apply(e, b);
                }
                g_tMs = t0 + 13 * 8.5;
            };
            auto selId = [&]() {
                motu::Json st;
                motu::parseJson(state(e), st);
                return st.get("sel") != nullptr ? st.get("sel")->str("id") : std::string();
            };
            NodeInfo root = nodeByTitle(e, "民事法律行为");
            const double s1 = stateNum(e, "stroke_count");
            penTap(root.x + root.w / 2, root.y + root.h / 2, 2000);
            expect(stateNum(e, "stroke_count") == s1, "真笔轻点卡片不留墨点");
            expect(selId() == root.id, "真笔轻点 = 选中卡片");
            NodeInfo t3 = nodeByTitle(e, "完全行为能力");
            dragLine(e, "pen", t3.x + 12, t3.y + t3.h / 2, t3.x + t3.w / 2, t3.y + t3.h / 2, 6);
            penTap(t3.x + t3.w / 2 + 10, t3.y + t3.h / 2, 300);
            expect(stateNum(e, "stroke_count") == s1 + 2, "书写中紧接着点的点仍是墨点");
            // 找一处空白：不压卡片 / 连线 / 容器（hit_test 为空），也不在缩略图里
            float bx = -1, by = -1;
            {
                motu::Json st;
                motu::parseJson(state(e), st);
                float mm[4] = {0, 0, 0, 0};
                if (const motu::Json *m = st.get("minimap_rect")) {
                    for (size_t i = 0; i < 4 && i < m->arr.size(); ++i) {
                        mm[i] = static_cast<float>(m->arr[i].n);
                    }
                }
                for (float gy = 40; gy < H / scale - 40 && bx < 0; gy += 37) {
                    for (float gx = 40; gx < W / scale - 40; gx += 41) {
                        const bool inMini = gx >= mm[0] - 20 && gx <= mm[0] + mm[2] + 20 && gy >= mm[1] - 20 && gy <= mm[1] + mm[3] + 20;
                        char *h = motu_engine_hit_test(e, gx, gy);
                        const bool blank = h == nullptr;
                        motu_string_free(h);
                        if (blank && !inMini) {
                            bx = gx;
                            by = gy;
                            break;
                        }
                    }
                }
            }
            penTap(bx, by, 2000);
            expect(stateNum(e, "stroke_count") == s1 + 3 && selId() == root.id, "停顿后在空白处点的点是墨点（不取消选中）");
            // 外壳 C 层已判定（"tap" 字段）时照用：判成墨点就留墨，哪怕落在卡片内容区
            {
                g_tMs += 2000;
                char b[220];
                std::snprintf(b, sizeof(b), R"({"cmd":"pointer","phase":"down","id":1,"tool":"pen","x":%.1f,"y":%.1f,"pressure":0.4,"t_ms":%.1f})",
                              root.x + 20, root.y + root.h / 2, g_tMs);
                apply(e, b);
                std::snprintf(b, sizeof(b), R"({"cmd":"pointer","phase":"up","id":1,"tool":"pen","x":%.1f,"y":%.1f,"pressure":0.4,"t_ms":%.1f,"tap":false})",
                              root.x + 20, root.y + root.h / 2, g_tMs + 60);
                apply(e, b);
                g_tMs += 60;
                expect(stateNum(e, "stroke_count") == s1 + 4, "外壳判成墨点（tap:false）就留墨");
            }

            // k. 拖选中卡片右下角往下：卡片变高（给卡片里手写留地方），宽度不变；笔在把手上往上拖回 = 恢复按内容
            penTap(root.x + root.w / 2, root.y + root.h / 2, 2000);
            apply(e, R"({"cmd":"set_tool","tool":"select"})");
            const NodeInfo a = nodeByTitle(e, "民事法律行为");
            dragLine(e, "finger", a.x + a.w, a.y + a.h, a.x + a.w, a.y + a.h + 120, 8);
            const NodeInfo b = nodeByTitle(e, "民事法律行为");
            expect(b.h >= a.h + 100 && std::fabs(b.w - a.w) < 1, "拖右下角往下 = 卡片变高，宽度不变");
            expect(std::fabs(b.y - a.y) < 1, "拉高时卡片顶部不动");
            apply(e, R"({"cmd":"set_tool","tool":"pen"})");
            {
                const double sH = stateNum(e, "stroke_count");
                penTap(b.x + b.w / 2, b.y + b.h - 30, 2000);
                expect(stateNum(e, "stroke_count") == sH + 1, "卡片拉高后的手写区里笔点留墨");
                const std::string sj = state(e);
                const size_t ci = sj.find("\"content_h\":", sj.find("\"title\":\"民事法律行为\""));
                float chv = 0;
                if (ci != std::string::npos) {
                    std::sscanf(sj.c_str() + ci + 12, "%f", &chv);
                }
                expect(chv > 0 && chv < b.h - 90, "content_h 只含内容区（不含手写区）");
            }
            const double s2 = stateNum(e, "stroke_count");
            dragLine(e, "pen", b.x + b.w, b.y + b.h, b.x + b.w, b.y + b.h - 400, 8);
            const NodeInfo c = nodeByTitle(e, "民事法律行为");
            expect(stateNum(e, "stroke_count") == s2, "笔在四角把手上拖动不写字");
            expect(std::fabs(c.h - a.h) < 1, "拖回去低于内容 = 恢复按内容的高度");
        }

        // l. 拖一张卡片到另一张卡片上松手 = 挂到它下面（换上一级），并整理到它右侧；m. 字号
        {
            apply(e, R"({"cmd":"set_tool","tool":"select"})");
            apply(e, R"({"cmd":"add_card","x":4000,"y":4000,"title":"父甲"})");
            apply(e, R"({"cmd":"add_card","x":4000,"y":4200,"title":"子乙"})");
            apply(e, R"({"cmd":"focus","node":"$selection"})");
            motu_engine_render_rgba(e, W, H, scale, frame.data(), frame.size());
            const NodeInfo pa = nodeByTitle(e, "父甲"), ch = nodeByTitle(e, "子乙");
            dragLine(e, "finger", ch.x + ch.w / 2, ch.y + ch.h / 2, pa.x + pa.w / 2, pa.y + pa.h / 2, 10);
            const NodeInfo ch2 = nodeByTitle(e, "子乙");
            expect(ch2.parent == pa.id, "拖到另一张卡片上松手 = 挂到它下面");
            expect(state(e).find("已挂到「父甲」下面") != std::string::npos, "换上一级有提示");
            expect(ch2.x > pa.x + pa.w, "换上一级后整理到上一级右侧");
            // 不能挂到自己的下游：把父甲拖到子乙上不成环
            const NodeInfo pa2 = nodeByTitle(e, "父甲");
            dragLine(e, "finger", pa2.x + pa2.w / 2, pa2.y + pa2.h / 2, ch2.x + ch2.w / 2, ch2.y + ch2.h / 2, 10);
            expect(nodeByTitle(e, "父甲").parent.empty() && nodeByTitle(e, "子乙").parent == pa.id, "不能挂到自己的下游");

            const NodeInfo f0 = nodeByTitle(e, "父甲");
            apply(e, R"({"cmd":"set_card","node":"$selection","font_size":28})");
            motu_engine_render_rgba(e, W, H, scale, frame.data(), frame.size());
            const NodeInfo f1 = nodeByTitle(e, "父甲");
            expect(f1.h > f0.h + 10 && state(e).find("\"font_size\":28") != std::string::npos, "字号 28：卡片变高、选中信息带字号");
            apply(e, R"({"cmd":"set_card","node":"$selection","font_size":15})");
            expect(std::fabs(nodeByTitle(e, "父甲").h - f0.h) < 1, "字号改回 15 = 恢复默认");

            // n. 正文富文本：文字和行内公式混排，文字可设字号 / 颜色 / 字体 / 粗斜体；标题颜色 / 字体 / 加粗
            apply(e, R"({"cmd":"set_card","node":"$selection","rich":[{"t":"text","s":"速度 "},)"
                     R"({"t":"math","tex":"v=\\frac{s}{t}","key":"fk_test1","w":60,"h":40},)"
                     R"({"t":"text","s":" 很重要","size":20,"color":"#E5484D","bold":true,"font":"Noto Serif CJK SC"}]})");
            motu_engine_render_rgba(e, W, H, scale, frame.data(), frame.size());
            const NodeInfo r1 = nodeByTitle(e, "父甲");
            const std::string st = state(e);
            expect(r1.h > f0.h + 30, "正文里有行内公式：卡片按公式和大字号变高");
            expect(st.find("\"t\":\"math\",\"tex\":\"v=\\\\frac{s}{t}\"") != std::string::npos &&
                       st.find("\"color\":\"#E5484D\"") != std::string::npos && st.find("\"bold\":true") != std::string::npos,
                   "选中信息带富文本段（公式、颜色、加粗）");
            expect(st.find("\"body\":\"速度 $v=\\\\frac{s}{t}$ 很重要\"") != std::string::npos, "纯文字正文里公式写成 $LaTeX$");
            expect(st.find("\"key\":\"fk_test1\",\"tex\"") != std::string::npos, "行内公式的图进 images_needed");
            const std::string rgba(64, '\x80');
            motu_engine_set_image(e, "fk_test1", reinterpret_cast<const uint8_t *>(rgba.data()), rgba.size(), 4, 4);
            expect(state(e).find("\"key\":\"fk_test1\",\"tex\"") == std::string::npos, "交图后不再要");
            apply(e, R"({"cmd":"set_card","node":"$selection","title_color":"#2F80ED","title_font":"Noto Sans CJK SC","title_bold":true})");
            expect(state(e).find("\"title_color\":\"#2F80ED\",\"title_font\":\"Noto Sans CJK SC\",\"title_bold\":true") !=
                       std::string::npos,
                   "标题颜色 / 字体 / 加粗");
            // 只剩一段默认样式的文字 = 存成纯文字
            apply(e, R"({"cmd":"set_card","node":"$selection","rich":[{"t":"text","s":"普通内容"}]})");
            expect(state(e).find("\"rich\":[{\"t\":\"text\",\"s\":\"普通内容\"}]") != std::string::npos &&
                       state(e).find("\"body\":\"普通内容\"") != std::string::npos,
                   "一段默认样式 = 纯文字正文");
            apply(e, R"({"cmd":"set_card","node":"$selection","rich":[{"t":"text","s":"甲","italic":true},{"t":"text","s":"乙","italic":true},{"t":"text","s":"丙"}]})");
            expect(state(e).find("[{\"t\":\"text\",\"s\":\"甲乙\",\"italic\":true},{\"t\":\"text\",\"s\":\"丙\"}]") !=
                       std::string::npos,
                   "相邻同样式的段合并");
            apply(e, R"({"cmd":"set_card","node":"$selection","rich":[{"t":"text","s":"长"},{"t":"math","tex":"x^2","key":"fk_test2","w":30,"h":20}]})");
            const std::string saved = state(e);
            expect(saved.find("fk_test2") != std::string::npos, "富文本正文改了再改");
            expect(apply(e, R"({"cmd":"font_families"})").find("\"families\":[") != std::string::npos, "font_families 有回应");

            // o. 就地编辑：标题 + 正文一次交回 = 一步撤销；编辑前把卡片放大到 100% 并挪到指定位置
            apply(e, R"({"cmd":"set_card","node":"$selection","title":"合并标题","font_size":18,"rich":[{"t":"text","s":"一并交回"}]})");
            expect(nodeByTitle(e, "合并标题").id == pa.id && state(e).find("\"body\":\"一并交回\"") != std::string::npos,
                   "set_card 一次改标题和正文");
            apply(e, R"({"cmd":"undo"})");
            expect(nodeByTitle(e, "父甲").id == pa.id, "标题 + 正文一步撤销");
            const std::string gc = apply(e, R"({"cmd":"get_card","node":"$selection"})");
            expect(gc.find("\"title\":\"父甲\"") != std::string::npos && gc.find("\"rich\":[") != std::string::npos &&
                       gc.find("\"font_size\":15") != std::string::npos,
                   "get_card 返回标题、字号、正文");
            apply(e, R"({"cmd":"focus","node":"$selection","zoom":1,"x":120,"y":96})");
            // p. 整张卡片的文字样式：字号一档、颜色、加粗同时作用于标题和正文所有文字段
            apply(e, R"({"cmd":"set_card","node":"$selection","rich":[{"t":"text","s":"正文"},{"t":"math","tex":"x","key":"fk_s","w":10,"h":12}]})");
            const float hs0 = nodeByTitle(e, "父甲").h;
            apply(e, R"({"cmd":"card_style","op":"size","value":1})");
            const std::string cs = state(e);
            expect(cs.find("\"font_size\":16") != std::string::npos && cs.find("\"s\":\"正文\",\"size\":14.0") != std::string::npos &&
                       nodeByTitle(e, "父甲").h > hs0,
                   "card_style size：标题 15→16、正文 13→14、卡片变高");
            apply(e, R"({"cmd":"card_style","op":"color","value":"#E5484D"})");
            apply(e, R"({"cmd":"card_style","op":"bold","value":true})");
            const std::string cs2 = state(e);
            expect(cs2.find("\"title_color\":\"#E5484D\"") != std::string::npos && cs2.find("\"title_bold\":true") != std::string::npos &&
                       cs2.find("\"color\":\"#E5484D\",\"bold\":true") != std::string::npos,
                   "card_style color / bold：标题和正文一起");
            apply(e, R"({"cmd":"undo"})");
            const std::string gu = ::apply(e, "{\"cmd\":\"get_card\",\"node\":\"" + pa.id + "\"}");
            // 标题在前面的测试里已经加粗；撤销后正文段不再加粗、颜色还在
            expect(gu.find(",\"bold\":true") == std::string::npos && gu.find("\"title_color\":\"#E5484D\"") != std::string::npos &&
                       gu.find("\"s\":\"正文\",\"size\":14.0,\"color\":\"#E5484D\"}") != std::string::npos,
                   "card_style 可撤销（撤销加粗，颜色还在）");
            const NodeInfo fz = nodeByTitle(e, "父甲");
            expect(std::fabs(fz.x - 120) < 1 && std::fabs(fz.y - 96) < 1 && state(e).find("\"zoom\":1.0") != std::string::npos,
                   "focus 带 zoom / x / y：100% 且卡片左上角到指定位置");
            // q. 手写面板实时改卡片（set_card live）：连续几次只算一步撤销；中间插进别的改动就重新算
            apply(e, R"({"cmd":"set_card","node":"$selection","title":"实时甲","live":true})");
            apply(e, R"({"cmd":"set_card","node":"$selection","title":"实时甲乙","live":true})");
            apply(e, R"({"cmd":"set_card","node":"$selection","title":"实时甲乙丙","live":true})");
            expect(state(e).find("实时甲乙丙") != std::string::npos, "live 改标题");
            apply(e, R"({"cmd":"undo"})");
            expect(state(e).find("实时甲") == std::string::npos && state(e).find("父甲") != std::string::npos,
                   "连续 live 只算一步撤销");
            apply(e, R"({"cmd":"set_card","node":"$selection","title":"实时一","live":true})");
            apply(e, R"({"cmd":"card_style","op":"bold","value":true})");
            apply(e, R"({"cmd":"set_card","node":"$selection","title":"实时二","live":true})");
            apply(e, R"({"cmd":"undo"})");
            expect(state(e).find("实时一") != std::string::npos, "live 之间有别的改动：重新打快照");
            apply(e, R"({"cmd":"undo"})");
            apply(e, R"({"cmd":"undo"})");
            expect(state(e).find("实时") == std::string::npos && state(e).find("父甲") != std::string::npos,
                   "撤回到 live 之前");
            // r. 手写编辑的光标：再点已选中的卡片，编辑请求带上点中的字位（UTF-16）；set_caret / set_card caret 画光标
            //    用一张单独放在空白处的卡片（父甲附近已挂了别的卡片，点标题会点到它们）
            apply(e, R"({"cmd":"add_card","x":620,"y":40,"title":"光标甲"})");
            apply(e, R"({"cmd":"set_card","node":"$selection","rich":[{"t":"text","s":"ab
cd"}]})");
            motu_engine_render_rgba(e, W, H, scale, frame.data(), frame.size());
            const NodeInfo pc = nodeByTitle(e, "光标甲");
            // 正文从 标题行底（10 + 22）+ 4 开始，近似排版行高 13 × 1.35；点第二行开头
            pointer(e, "down", "finger", pc.x + 16, pc.y + 36 + 17.55f + 8);
            pointer(e, "up", "finger", pc.x + 16, pc.y + 36 + 17.55f + 8);
            expect(state(e).find("\"part\":\"body\",\"index\":3") != std::string::npos, "点第二行开头：正文第 3 位（a b 换行之后）");
            pointer(e, "down", "finger", pc.x + 16, pc.y + 10 + 11);
            pointer(e, "up", "finger", pc.x + 16, pc.y + 10 + 11);
            expect(state(e).find("\"part\":\"title\",\"index\":0") != std::string::npos, "点标题开头：标题第 0 位");
            pointer(e, "down", "finger", pc.x + 15 + 16, pc.y + 10 + 11);
            pointer(e, "up", "finger", pc.x + 15 + 16, pc.y + 10 + 11);
            expect(state(e).find("\"part\":\"title\",\"index\":1") != std::string::npos, "点标题第二个字前：标题第 1 位");
            pointer(e, "down", "finger", pc.x + 15 + 30, pc.y + 36 + 8);
            pointer(e, "up", "finger", pc.x + 15 + 30, pc.y + 36 + 8);
            expect(state(e).find("\"part\":\"body\",\"index\":2") != std::string::npos, "点第一行末尾右边：第 2 位（换行前）");
            apply(e, R"({"cmd":"set_caret","node":"$selection","part":"body","index":3})");
            motu_engine_render_rgba(e, W, H, scale, frame.data(), frame.size());
            expect(state(e).find("\"caret\":{\"id\":\"" + pc.id + "\",\"part\":\"body\",\"index\":3}") != std::string::npos,
                   "set_caret 记下光标");
            apply(e, R"({"cmd":"set_card","node":"$selection","title":"光标甲","caret_part":"title","caret":1,"live":true})");
            motu_engine_render_rgba(e, W, H, scale, frame.data(), frame.size());
            expect(state(e).find("\"part\":\"title\",\"index\":1}") != std::string::npos, "set_card 顺带设光标（标题）");
            // t. 编辑中在卡片文字上拖 = 选字（卡片不动）：从正文第一行开头拖到第二行末尾 = [0, 5)
            {
                const NodeInfo p0 = nodeByTitle(e, "光标甲");
                pointer(e, "down", "finger", p0.x + 16, p0.y + 36 + 8);
                pointer(e, "move", "finger", p0.x + 30, p0.y + 36 + 17.55f + 8);
                pointer(e, "move", "finger", p0.x + 60, p0.y + 36 + 17.55f + 8);
                pointer(e, "up", "finger", p0.x + 60, p0.y + 36 + 17.55f + 8);
                motu_engine_render_rgba(e, W, H, scale, frame.data(), frame.size());
                const NodeInfo p1 = nodeByTitle(e, "光标甲");
                expect(state(e).find("\"text_sel\":{\"id\":\"" + pc.id + "\",\"part\":\"body\",\"start\":0,\"end\":5") !=
                           std::string::npos &&
                           std::fabs(p1.x - p0.x) < 0.5f && std::fabs(p1.y - p0.y) < 0.5f,
                       "编辑中在文字上拖：选中正文 [0,5)，卡片不动");
                apply(e, R"({"cmd":"set_text_sel","node":"","start":-1,"end":-1})");
                expect(state(e).find("\"text_sel\":{\"id\":\"\"") != std::string::npos, "set_text_sel 取消选区");
                // u. 点中正文里的公式：编辑请求带上公式的位置（ab + 公式 + cd → 公式在第 2 位）
                apply(e, R"({"cmd":"set_card","node":"$selection","rich":[{"t":"text","s":"ab"},{"t":"math","tex":"x","key":"fk_u","w":20,"h":12},{"t":"text","s":"cd"}]})");
                motu_engine_render_rgba(e, W, H, scale, frame.data(), frame.size());
                const NodeInfo p2 = nodeByTitle(e, "光标甲");
                // 公式框：x 从 a b 之后（2 × 13 × 0.56）开始、宽 20 × 13 / 15；行高 13 × 1.35，公式垂直居中
                pointer(e, "down", "finger", p2.x + 15 + 22, p2.y + 36 + 9);
                pointer(e, "up", "finger", p2.x + 15 + 22, p2.y + 36 + 9);
                expect(state(e).find("\"math\":2,") != std::string::npos, "点中公式：edit_req.math = 2");
                pointer(e, "down", "finger", p2.x + 15 + 3, p2.y + 36 + 9);
                pointer(e, "up", "finger", p2.x + 15 + 3, p2.y + 36 + 9);
                expect(state(e).find("\"math\":-1,") != std::string::npos, "点文字：edit_req.math = -1");
                apply(e, R"({"cmd":"undo"})");
            }
            apply(e, R"({"cmd":"set_caret","node":"","index":-1})");
            expect(state(e).find("\"caret\":") == std::string::npos, "set_caret -1 收起光标");
            // s. 标题删空、还有正文：不留空白标题行，点卡片顶部就是正文第 0 位
            apply(e, R"({"cmd":"set_card","node":"$selection","title":""})");
            motu_engine_render_rgba(e, W, H, scale, frame.data(), frame.size());
            pointer(e, "down", "finger", pc.x + 16, pc.y + 10 + 6);
            pointer(e, "up", "finger", pc.x + 16, pc.y + 10 + 6);
            expect(state(e).find("\"part\":\"body\",\"index\":0") != std::string::npos, "标题删空：顶上一行就是正文开头");
            apply(e, R"({"cmd":"undo"})");
            apply(e, R"({"cmd":"undo"})");
            apply(e, R"({"cmd":"undo"})");
            apply(e, R"({"cmd":"undo"})");
        }
        writePng(outDir + "/frame_cards.png", frame, W, H);
    }

    std::printf("4b. 存盘 / 读回 / 旧版节点树转换\n");
    {
        const std::string note = outDir + "/cards_note";
        MotuEngine *e2 = motu_engine_new(assets.empty() ? nullptr : assets.c_str());
        motu_engine_open_map_note(e2, note.c_str());
        apply(e2, R"({"cmd":"add_child","parent":"$root","title":"甲"})");
        apply(e2, R"({"cmd":"add_child","parent":"$root","title":"乙"})");
        apply(e2, R"({"cmd":"set_card","node":"$selection","title_color":"#E5484D","rich":[{"t":"text","s":"混排 "},)"
                  R"({"t":"math","tex":"a^2","key":"fk_save","w":20,"h":16},{"t":"text","s":"后","size":18}]})");
        motu_engine_free(e2);
        MotuEngine *e3 = motu_engine_new(assets.empty() ? nullptr : assets.c_str());
        motu_engine_open_map_note(e3, note.c_str());
        expect(stateNum(e3, "card_count") == 3 && stateNum(e3, "link_count") == 2, "存盘后读回：3 张卡片 2 条线");
        expect(state(e3).find("\"key\":\"fk_save\",\"tex\":\"a^2\"") != std::string::npos, "读回后正文行内公式要图");
        motu_engine_free(e3);
        const std::string legacy = outDir + "/legacy_note";
#ifdef _WIN32
        FILE *lf = _wfopen(std::filesystem::u8path(legacy + ".stub.json").c_str(), L"wb");
#else
        FILE *lf = fopen((legacy + ".stub.json").c_str(), "wb");
#endif
        const char *lj = R"({"kind":"map","nextId":4,"nodes":[{"id":"n1","title":"根","parent":"","children":["n2","n3"]},)"
                         R"({"id":"n2","title":"子一","parent":"n1","children":[]},{"id":"n3","title":"子二","parent":"n1","children":[]}],)"
                         R"("strokes":[{"color":"#000","width":2,"brush":"pen","node":"n2","pts":[1,2,0.5,10,2,0.5]}]})";
        std::fwrite(lj, 1, std::strlen(lj), lf);
        std::fclose(lf);
        MotuEngine *e4 = motu_engine_new(assets.empty() ? nullptr : assets.c_str());
        motu_engine_open_map_note(e4, legacy.c_str());
        expect(stateNum(e4, "card_count") == 3 && stateNum(e4, "link_count") == 2 && stateNum(e4, "stroke_count") == 1,
               "旧版节点树 → 卡片 + 层级线，附着笔迹保留");
        motu_engine_free(e4);
    }

    std::printf("5. 渲染\n");
    expect(motu_engine_render_rgba(e, W, H, scale, frame.data(), frame.size()) == 0, "render_rgba");
    expect(writePng(outDir + "/frame_map.png", frame, W, H), "写 frame_map.png");

    if (!assets.empty()) {
        std::printf("6. 素材：模板 / 主题\n");
        char *t = motu_engine_list_templates(e);
        std::string tl = t != nullptr ? t : "";
        motu_string_free(t);
        expect(tl.find("\"category\"") != std::string::npos, "list_templates 读到模板");
        char *th = motu_engine_list_themes(e);
        std::string thl = th != nullptr ? th : "";
        motu_string_free(th);
        expect(thl.find("default-fresh") != std::string::npos, "list_themes 读到主题");
        expect(motu_engine_new_map_from_template(e, "feynman", "") == 0, "new_map_from_template(feynman)");
        expect(motu_engine_set_theme(e, "dark-night", 1) == 0, "set_theme(dark-night, dark)");
        motu_engine_render_rgba(e, W, H, scale, frame.data(), frame.size());
        writePng(outDir + "/frame_template_dark.png", frame, W, H);
        std::printf("  模板数：%zu 字节的列表\n", tl.size());
    }
    {
        const char *papers[] = {"tianzige-light", "mizige-light", "english-4line-light", "staff-light", "cornell-light",
                                "weekly-planner-light", "coordinate-light", "isometric-dots-light"};
        apply(e, R"({"cmd":"new_note","kind":"ink","title":"paper"})");
        for (const char *pp : papers) {
            apply(e, std::string(R"({"cmd":"set_paper","id":")").append(pp).append("\"}").c_str());
            expect(motu_engine_render_rgba(e, W, H, scale, frame.data(), frame.size()) == 0, pp);
            writePng(outDir + "/paper_" + pp + ".png", frame, W, H);
        }
    }
    motu_engine_free(e);
    std::printf(g_fail == 0 ? "全部通过\n" : "有 %d 项失败\n", g_fail);
    return g_fail == 0 ? 0 : 1;
}
