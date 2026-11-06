// 见 stub_text.h。
// 依据（鸿蒙）：
//   OH_Drawing_BitmapCreateFromPixels（API 12）/ OH_Drawing_CanvasBind：
//     https://developer.huawei.com/consumer/cn/doc/harmonyos-references/capi-drawing-bitmap-h
//   文本排版 OH_Drawing_CreateTypographyHandler / TypographyLayout / TypographyPaint；
//   占位 OH_Drawing_TypographyHandlerAddPlaceholder / TypographyGetRectsForPlaceholders（API 11）；
//   字体族 OH_Drawing_SetTextStyleFontFamilies（API 8）；系统字体配置 OH_Drawing_GetSystemFontConfigInfo（API 12）：
//     https://developer.huawei.com/consumer/cn/doc/harmonyos-references/capi-drawing-text-typography-h
// 函数名已对照 DevEco 6.0.1 SDK（API 21）头文件 native_drawing/*.h 核对。
#include "stub/stub_text.h"

#if defined(__OHOS__) && !defined(MOTU_STUB_NO_TEXT)
#include <cmath>
#include <set>
#include <native_drawing/drawing_bitmap.h>
#include <native_drawing/drawing_canvas.h>
#include <native_drawing/drawing_font_collection.h>
#include <native_drawing/drawing_text_typography.h>
#include <native_drawing/drawing_types.h>

namespace motu {

namespace {
struct TextTarget {
    uint8_t *buf = nullptr;
    uint32_t w = 0, h = 0;
    OH_Drawing_Bitmap *bitmap = nullptr;
    OH_Drawing_Canvas *canvas = nullptr;
};
TextTarget g_target;
OH_Drawing_FontCollection *g_fonts = nullptr;

OH_Drawing_FontCollection *fonts()
{
    if (g_fonts == nullptr) {
        g_fonts = OH_Drawing_CreateSharedFontCollection();
    }
    return g_fonts;
}

bool bind(uint8_t *buf, uint32_t w, uint32_t h)
{
    if (g_target.buf == buf && g_target.w == w && g_target.h == h && g_target.canvas != nullptr) {
        return true;
    }
    if (g_target.canvas != nullptr) {
        OH_Drawing_CanvasDestroy(g_target.canvas);
        g_target.canvas = nullptr;
    }
    if (g_target.bitmap != nullptr) {
        OH_Drawing_BitmapDestroy(g_target.bitmap);
        g_target.bitmap = nullptr;
    }
    OH_Drawing_Image_Info info{static_cast<int32_t>(w), static_cast<int32_t>(h), COLOR_FORMAT_BGRA_8888,
                               ALPHA_FORMAT_PREMUL};
    g_target.bitmap = OH_Drawing_BitmapCreateFromPixels(&info, buf, w * 4);
    if (g_target.bitmap == nullptr) {
        return false;
    }
    g_target.canvas = OH_Drawing_CanvasCreate();
    OH_Drawing_CanvasBind(g_target.canvas, g_target.bitmap);
    g_target.buf = buf;
    g_target.w = w;
    g_target.h = h;
    return true;
}

uint32_t argb(Rgba c)
{
    auto b8 = [](float v) -> uint32_t { return static_cast<uint32_t>(std::lround((v < 0 ? 0 : (v > 1 ? 1 : v)) * 255)); };
    return (b8(c.a) << 24) | (b8(c.r) << 16) | (b8(c.g) << 8) | b8(c.b);
}

void setFamily(OH_Drawing_TextStyle *ts, const std::string &family)
{
    if (!family.empty()) {
        const char *fam[1] = {family.c_str()};
        OH_Drawing_SetTextStyleFontFamilies(ts, 1, fam);
    }
}
}  // namespace

bool stubDrawText(uint8_t *buf, uint32_t width, uint32_t height, const std::string &text, float x, float yCenter,
                  float fontSizePx, Rgba color, bool bold, const std::string &family)
{
    if (text.empty() || !bind(buf, width, height)) {
        return false;
    }
    OH_Drawing_TypographyStyle *ps = OH_Drawing_CreateTypographyStyle();
    OH_Drawing_SetTypographyTextMaxLines(ps, 1);
    OH_Drawing_TextStyle *ts = OH_Drawing_CreateTextStyle();
    OH_Drawing_SetTextStyleColor(ts, argb(color));
    OH_Drawing_SetTextStyleFontSize(ts, fontSizePx);
    OH_Drawing_SetTextStyleFontWeight(ts, bold ? FONT_WEIGHT_700 : FONT_WEIGHT_400);
    setFamily(ts, family);
    OH_Drawing_TypographyCreate *handler = OH_Drawing_CreateTypographyHandler(ps, fonts());
    OH_Drawing_TypographyHandlerPushTextStyle(handler, ts);
    OH_Drawing_TypographyHandlerAddText(handler, text.c_str());
    OH_Drawing_Typography *ty = OH_Drawing_CreateTypography(handler);
    OH_Drawing_TypographyLayout(ty, fontSizePx * 40);
    const double h = OH_Drawing_TypographyGetHeight(ty);
    OH_Drawing_TypographyPaint(ty, g_target.canvas, x, yCenter - h / 2);
    OH_Drawing_DestroyTypography(ty);
    OH_Drawing_DestroyTypographyHandler(handler);
    OH_Drawing_DestroyTextStyle(ts);
    OH_Drawing_DestroyTypographyStyle(ps);
    return true;
}

bool stubRichText(uint8_t *buf, uint32_t width, uint32_t height, const std::vector<Run> &runs, float defSize,
                  Rgba defColor, float scale, float maxW, float x, float y, RichLayout &out)
{
    const RichLayout req = out;  // 光标 / 点选的输入
    out = RichLayout();
    if (runs.empty()) {
        if (req.caretIdx >= 0) {
            out.caretOk = true;
            out.caretX = x;
            out.caretY = y;
            out.caretH = defSize * scale * 1.35f;
        }
        out.hitIdx = req.hit ? 0 : -1;
        return true;
    }
    if (buf != nullptr && !bind(buf, width, height)) {
        return false;
    }
    OH_Drawing_TypographyStyle *ps = OH_Drawing_CreateTypographyStyle();
    OH_Drawing_SetTypographyTextAlign(ps, TEXT_ALIGN_LEFT);
    // 中英混排：英文单词尽量整词换行，单词比一行还长时再断开
    OH_Drawing_SetTypographyTextWordBreakType(ps, WORD_BREAK_TYPE_BREAK_WORD);
    OH_Drawing_TypographyCreate *handler = OH_Drawing_CreateTypographyHandler(ps, fonts());
    std::vector<OH_Drawing_TextStyle *> styles;
    // 每个 UTF-16 位置是不是换行（光标落在换行后要画到下一行开头）；公式占位算 1
    std::vector<uint8_t> nl;
    // 公式占位的高度参照它前面文字的字号（行内公式跟着周围文字缩放）
    float lastSize = defSize;
    for (const Run &r : runs) {
        if (r.math) {
            const float fs = r.size > 0 ? r.size : lastSize;
            const float k = fs / kMathBaseFont * scale;
            if (r.w <= 0 || r.h <= 0) {
                continue;
            }
            OH_Drawing_PlaceholderSpan ph{r.w * k, r.h * k, ALIGNMENT_CENTER_OF_ROW_BOX, TEXT_BASELINE_ALPHABETIC, 0};
            OH_Drawing_TypographyHandlerAddPlaceholder(handler, &ph);
            nl.push_back(0);
            continue;
        }
        if (r.s.empty()) {
            continue;
        }
        for (size_t i = 0; i < r.s.size();) {
            const size_t k = u8CharLen(static_cast<unsigned char>(r.s[i]));
            nl.push_back(r.s[i] == '\n' ? 1 : 0);
            if (k == 4) {
                nl.push_back(0);
            }
            i += k;
        }
        const float fs = r.size > 0 ? r.size : defSize;
        lastSize = fs;
        OH_Drawing_TextStyle *ts = OH_Drawing_CreateTextStyle();
        OH_Drawing_SetTextStyleColor(ts, argb(r.color.empty() ? defColor : rgbaFromHex(r.color.c_str(), defColor)));
        OH_Drawing_SetTextStyleFontSize(ts, fs * scale);
        OH_Drawing_SetTextStyleFontHeight(ts, 1.35);
        OH_Drawing_SetTextStyleFontWeight(ts, r.bold ? FONT_WEIGHT_700 : FONT_WEIGHT_400);
        OH_Drawing_SetTextStyleFontStyle(ts, r.italic ? FONT_STYLE_ITALIC : FONT_STYLE_NORMAL);
        if (r.underline) {
            OH_Drawing_SetTextStyleDecoration(ts, TEXT_DECORATION_UNDERLINE);
        }
        setFamily(ts, r.family);
        OH_Drawing_TypographyHandlerPushTextStyle(handler, ts);
        OH_Drawing_TypographyHandlerAddText(handler, r.s.c_str());
        OH_Drawing_TypographyHandlerPopTextStyle(handler);
        styles.push_back(ts);
    }
    OH_Drawing_Typography *ty = OH_Drawing_CreateTypography(handler);
    OH_Drawing_TypographyLayout(ty, maxW > 1 ? maxW : 1);
    out.h = static_cast<float>(OH_Drawing_TypographyGetHeight(ty));
    out.w = static_cast<float>(OH_Drawing_TypographyGetLongestLine(ty));
    OH_Drawing_TextBox *tb = OH_Drawing_TypographyGetRectsForPlaceholders(ty);
    if (tb != nullptr) {
        const size_t n = OH_Drawing_GetSizeOfTextBox(tb);
        for (size_t i = 0; i < n; ++i) {
            const int k = static_cast<int>(i);
            RichBox b;
            b.x = x + OH_Drawing_GetLeftFromTextBox(tb, k);
            b.y = y + OH_Drawing_GetTopFromTextBox(tb, k);
            b.w = OH_Drawing_GetRightFromTextBox(tb, k) - OH_Drawing_GetLeftFromTextBox(tb, k);
            b.h = OH_Drawing_GetBottomFromTextBox(tb, k) - OH_Drawing_GetTopFromTextBox(tb, k);
            out.boxes.push_back(b);
        }
        OH_Drawing_TypographyDestroyTextBox(tb);
    }
    const int total = static_cast<int>(nl.size());
    if (req.caretIdx >= 0) {
        // 光标：前一个字的右边；在开头 / 换行之后取后一个字的左边；末尾是换行时画到新一行开头
        auto rectOf = [&](int i, float &l, float &t, float &r, float &b) {
            OH_Drawing_TextBox *cb = OH_Drawing_TypographyGetRectsForRange(ty, static_cast<size_t>(i), static_cast<size_t>(i + 1),
                                                                           RECT_HEIGHT_STYLE_MAX, RECT_WIDTH_STYLE_TIGHT);
            bool ok = false;
            if (cb != nullptr) {
                const size_t n = OH_Drawing_GetSizeOfTextBox(cb);
                if (n > 0) {
                    const int k = static_cast<int>(n) - 1;
                    l = OH_Drawing_GetLeftFromTextBox(cb, k);
                    t = OH_Drawing_GetTopFromTextBox(cb, k);
                    r = OH_Drawing_GetRightFromTextBox(cb, k);
                    b = OH_Drawing_GetBottomFromTextBox(cb, k);
                    ok = b > t;
                }
                OH_Drawing_TypographyDestroyTextBox(cb);
            }
            return ok;
        };
        const int ci = std::min(req.caretIdx, total);
        float l = 0, t = 0, r = 0, b = 0;
        if (total == 0) {
            out.caretOk = true;
            out.caretX = x;
            out.caretY = y;
            out.caretH = defSize * scale * 1.35f;
        } else if (ci > 0 && nl[static_cast<size_t>(ci - 1)] == 0 && rectOf(ci - 1, l, t, r, b)) {
            out.caretOk = true;
            out.caretX = x + r;
            out.caretY = y + t;
            out.caretH = b - t;
        } else if (ci < total && rectOf(ci, l, t, r, b)) {
            out.caretOk = true;
            out.caretX = x + l;
            out.caretY = y + t;
            out.caretH = b - t;
        } else if (ci > 0 && rectOf(ci - 1, l, t, r, b)) {
            out.caretOk = true;
            out.caretX = x;
            out.caretY = y + b;
            out.caretH = b - t;
        }
    }
    if (req.selStart >= 0 && req.selEnd > req.selStart) {
        OH_Drawing_TextBox *sb = OH_Drawing_TypographyGetRectsForRange(ty, static_cast<size_t>(req.selStart),
                                                                       static_cast<size_t>(std::min(req.selEnd, total)),
                                                                       RECT_HEIGHT_STYLE_MAX, RECT_WIDTH_STYLE_TIGHT);
        if (sb != nullptr) {
            const size_t n = OH_Drawing_GetSizeOfTextBox(sb);
            for (size_t i = 0; i < n; ++i) {
                const int k = static_cast<int>(i);
                RichBox b;
                b.x = x + OH_Drawing_GetLeftFromTextBox(sb, k);
                b.y = y + OH_Drawing_GetTopFromTextBox(sb, k);
                b.w = OH_Drawing_GetRightFromTextBox(sb, k) - OH_Drawing_GetLeftFromTextBox(sb, k);
                b.h = OH_Drawing_GetBottomFromTextBox(sb, k) - OH_Drawing_GetTopFromTextBox(sb, k);
                if (b.w > 0 && b.h > 0) {
                    out.selRects.push_back(b);
                }
            }
            OH_Drawing_TypographyDestroyTextBox(sb);
        }
    }
    if (req.hit) {
        // 系统接口没给释放 PositionAndAffinity 的函数（只在点按时调用一次）
        OH_Drawing_PositionAndAffinity *pa = OH_Drawing_TypographyGetGlyphPositionAtCoordinateWithCluster(ty, req.hitX, req.hitY);
        out.hitIdx = pa != nullptr ? std::max(0, std::min(total, static_cast<int>(OH_Drawing_GetPositionFromPositionAndAffinity(pa))))
                                   : total;
    }
    if (buf != nullptr) {
        OH_Drawing_TypographyPaint(ty, g_target.canvas, x, y);
    }
    OH_Drawing_DestroyTypography(ty);
    OH_Drawing_DestroyTypographyHandler(handler);
    for (auto *ts : styles) {
        OH_Drawing_DestroyTextStyle(ts);
    }
    OH_Drawing_DestroyTypographyStyle(ps);
    return true;
}

std::string stubFontFamiliesJson()
{
    OH_Drawing_FontConfigInfoErrorCode err = SUCCESS_FONT_CONFIG_INFO;
    OH_Drawing_FontConfigInfo *info = OH_Drawing_GetSystemFontConfigInfo(&err);
    if (info == nullptr) {
        return "[]";
    }
    std::set<std::string> seen;
    std::string o = "[";
    auto add = [&](const char *name) {
        if (name == nullptr || name[0] == '\0' || !seen.insert(name).second) {
            return;
        }
        std::string q = "\"";
        for (const char *p = name; *p != '\0'; ++p) {
            if (*p == '"' || *p == '\\') {
                q += '\\';
            }
            q += *p;
        }
        o += (seen.size() > 1 ? "," : "") + q + "\"";
    };
    for (size_t i = 0; i < info->fontGenericInfoSize; ++i) {
        add(info->fontGenericInfoSet[i].familyName);
    }
    for (size_t g = 0; g < info->fallbackGroupSize; ++g) {
        const OH_Drawing_FontFallbackGroup &grp = info->fallbackGroupSet[g];
        for (size_t i = 0; i < grp.fallbackInfoSize; ++i) {
            add(grp.fallbackInfoSet[i].familyName);
        }
    }
    OH_Drawing_DestroySystemFontConfigInfo(info);
    return o + "]";
}

}  // namespace motu

#else

namespace motu {
bool stubDrawText(uint8_t *, uint32_t, uint32_t, const std::string &, float, float, float, Rgba, bool, const std::string &)
{
    return false;
}
bool stubRichText(uint8_t *, uint32_t, uint32_t, const std::vector<Run> &, float, Rgba, float, float, float, float,
                  RichLayout &)
{
    return false;
}
std::string stubFontFamiliesJson() { return "[]"; }
}  // namespace motu

#endif
