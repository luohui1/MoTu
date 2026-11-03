// 见 stub_text.h。
// 依据（鸿蒙）：
//   OH_Drawing_BitmapCreateFromPixels（API 12）/ OH_Drawing_CanvasBind：
//     https://developer.huawei.com/consumer/cn/doc/harmonyos-references/capi-drawing-bitmap-h
//   文本排版 OH_Drawing_CreateTypographyHandler / TypographyLayout / TypographyPaint：
//     https://developer.huawei.com/consumer/cn/doc/harmonyos-references/capi-drawing-text-typography-h
// 函数名已对照 DevEco 6.0.1 SDK（API 21）头文件 native_drawing/*.h 核对。
#include "stub/stub_text.h"

#if defined(__OHOS__) && !defined(MOTU_STUB_NO_TEXT)
#include <cmath>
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
    OH_Drawing_FontCollection *fonts = nullptr;
};
TextTarget g_target;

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
    if (g_target.fonts == nullptr) {
        g_target.fonts = OH_Drawing_CreateSharedFontCollection();
    }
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
}  // namespace

bool stubDrawText(uint8_t *buf, uint32_t width, uint32_t height, const std::string &text, float x, float yCenter,
                  float fontSizePx, Rgba color, bool bold)
{
    if (text.empty() || !bind(buf, width, height)) {
        return false;
    }
    OH_Drawing_TypographyStyle *ps = OH_Drawing_CreateTypographyStyle();
    OH_Drawing_SetTypographyTextMaxLines(ps, 1);
    OH_Drawing_TextStyle *ts = OH_Drawing_CreateTextStyle();
    OH_Drawing_SetTextStyleColor(ts, argb(color));
    OH_Drawing_SetTextStyleFontSize(ts, fontSizePx);
    OH_Drawing_SetTextStyleFontWeight(ts, bold ? FONT_WEIGHT_600 : FONT_WEIGHT_400);
    OH_Drawing_TypographyCreate *handler = OH_Drawing_CreateTypographyHandler(ps, g_target.fonts);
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

}  // namespace motu

#else

namespace motu {
bool stubDrawText(uint8_t *, uint32_t, uint32_t, const std::string &, float, float, float, Rgba, bool) { return false; }
}  // namespace motu

#endif
