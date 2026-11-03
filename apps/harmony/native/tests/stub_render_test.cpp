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

#include "engine_api.h"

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

    std::printf("1. 新建导图 + 节点命令\n");
    MotuEngine *e = motu_engine_new(assets.empty() ? nullptr : assets.c_str());
    expect(e != nullptr, "motu_engine_new");
    expect(motu_engine_new_map_note(e, "民事法律行为") == 0, "new_map_note");
    std::string r = apply(e, R"({"cmd":"add_child","parent":"$root","title":"意思表示"})");
    expect(r.find("\"node\"") != std::string::npos, "add_child 返回新节点 id");
    apply(e, R"({"cmd":"add_child","parent":"$selection","title":"对话方式"})");
    apply(e, R"({"cmd":"add_sibling","node":"$selection","title":"非对话方式"})");
    apply(e, R"({"cmd":"add_child","parent":"$root","title":"生效要件"})");
    apply(e, R"({"cmd":"key","phase":"down","key":"Tab","mods":0})");
    apply(e, R"({"cmd":"set_title","node":"$selection","title":"行为能力"})");
    apply(e, R"({"cmd":"add_child","parent":"$root","title":"无效与可撤销"})");
    std::string st = state(e);
    expect(st.find("行为能力") != std::string::npos, "键盘 Tab 加子节点 + set_title");
    expect(st.find("\"can_undo\":true") != std::string::npos, "can_undo");

    std::printf("2. 笔迹（pointer 输入层）\n");
    // 外壳绑定 Surface 时会先渲染一帧确定视口，之后才有输入；这里照做
    motu_engine_render_rgba(e, W, H, scale, frame.data(), frame.size());
    apply(e, R"({"cmd":"set_brush","brush":"pen","color":"#F0586A","width":2.4})");
    apply(e, R"({"cmd":"pointer","phase":"down","id":0,"tool":"pen","x":120,"y":360,"pressure":0.3,"t_ms":0})");
    for (int i = 1; i <= 40; ++i) {
        char buf[256];
        std::snprintf(buf, sizeof(buf),
                      R"({"cmd":"pointer","phase":"move","id":0,"tool":"pen","x":%.1f,"y":%.1f,"pressure":%.2f,"t_ms":%d,"coalesced":[{"x":%.1f,"y":%.1f,"pressure":%.2f}]})",
                      120 + i * 6.0, 360 + 30 * std::sin(i / 4.0), 0.3 + i / 80.0, i * 8, 117 + i * 6.0,
                      360 + 30 * std::sin((i - 0.5) / 4.0), 0.3 + i / 80.0);
        apply(e, buf);
    }
    apply(e, R"({"cmd":"pointer","phase":"up","id":0,"tool":"pen","x":360,"y":360,"pressure":0,"t_ms":400})");
    expect(state(e).find("\"stroke_count\":1") != std::string::npos, "落笔-移动-抬笔生成 1 条笔迹");
    apply(e, R"({"cmd":"set_brush","brush":"highlighter","color":"#EAC54F","width":14})");
    apply(e, R"({"cmd":"ink_point","x":140,"y":420,"pressure":0.5,"tilt_x":0,"tilt_y":0,"t_ms":500})");
    apply(e, R"({"cmd":"ink_point","x":330,"y":420,"pressure":0.5,"tilt_x":0,"tilt_y":0,"t_ms":520})");
    apply(e, R"({"cmd":"ink_end","snap":true})");
    expect(state(e).find("\"stroke_count\":2") != std::string::npos, "低层 ink_point / ink_end");

    std::printf("3. 撤销 / 重做 / 选中 / 命中测试\n");
    apply(e, R"({"cmd":"undo"})");
    expect(state(e).find("\"stroke_count\":1") != std::string::npos, "undo 撤掉荧光笔");
    apply(e, R"({"cmd":"redo"})");
    expect(state(e).find("\"stroke_count\":2") != std::string::npos, "redo 恢复");
    motu_engine_render_rgba(e, W, H, scale, frame.data(), frame.size());
    char *hit = motu_engine_hit_test(e, 60, 250);
    expect(hit != nullptr, "hit_test 命中根节点");
    motu_string_free(hit);
    r = apply(e, R"({"cmd":"frobnicate"})");
    expect(r.find("unknown cmd") != std::string::npos && r.find("\"code\":-2") != std::string::npos, "未知命令返回 -2");

    std::printf("4. 渲染\n");
    expect(motu_engine_render_rgba(e, W, H, scale, frame.data(), frame.size()) == 0, "render_rgba");
    expect(writePng(outDir + "/frame_map.png", frame, W, H), "写 frame_map.png");

    if (!assets.empty()) {
        std::printf("5. 素材：模板 / 主题\n");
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
    motu_engine_free(e);
    std::printf(g_fail == 0 ? "全部通过\n" : "有 %d 项失败\n", g_fail);
    return g_fail == 0 ? 0 : 1;
}
