// 导图 / 纸张 / 笔迹的 2D 绘制，输出预乘 BGRA8。
// 鸿蒙上走 ArkGraphics 2D Native Drawing（OH_Drawing_*，Skia 扫描线抗锯齿），画布绑定在同一块像素上；
// 其他平台（本机 MSVC 测试）用下面的软件实现（按 SDF 求覆盖率做 1px 抗锯齿，慢，只为联调）。
// 依据：OH_Drawing_Canvas* / Pen / Brush / Path / RoundRect（API 11 / 12，已对照 SDK native_drawing/*.h 核对）
//   https://developer.huawei.com/consumer/cn/doc/harmonyos-references/capi-drawing-canvas-h
#ifndef MOTU_STUB_RASTER_H
#define MOTU_STUB_RASTER_H

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <vector>

#if defined(__OHOS__) && !defined(MOTU_RASTER_SOFTWARE)
#define MOTU_RASTER_NDRAW 1
#include <native_drawing/drawing_bitmap.h>
#include <native_drawing/drawing_brush.h>
#include <native_drawing/drawing_canvas.h>
#include <native_drawing/drawing_path.h>
#include <native_drawing/drawing_pen.h>
#include <native_drawing/drawing_point.h>
#include <native_drawing/drawing_rect.h>
#include <native_drawing/drawing_round_rect.h>
#include <native_drawing/drawing_sampling_options.h>
#include <native_drawing/drawing_types.h>
#else
#define MOTU_RASTER_NDRAW 0
#endif

namespace motu {

struct Rgba {
    float r = 0, g = 0, b = 0, a = 1;  // 非预乘 0..1
};

inline Rgba rgbaFromHex(const char *hex, Rgba fallback)
{
    if (hex == nullptr || hex[0] != '#') {
        return fallback;
    }
    auto h = [](char c) -> int {
        if (c >= '0' && c <= '9') return c - '0';
        if (c >= 'a' && c <= 'f') return c - 'a' + 10;
        if (c >= 'A' && c <= 'F') return c - 'A' + 10;
        return -1;
    };
    size_t n = 0;
    while (hex[1 + n] != '\0') {
        ++n;
    }
    int v[8] = {0};
    for (size_t i = 0; i < n && i < 8; ++i) {
        v[i] = h(hex[1 + i]);
        if (v[i] < 0) {
            return fallback;
        }
    }
    Rgba c;
    if (n == 6) {
        c.r = (v[0] * 16 + v[1]) / 255.0f;
        c.g = (v[2] * 16 + v[3]) / 255.0f;
        c.b = (v[4] * 16 + v[5]) / 255.0f;
        c.a = 1;
    } else if (n == 8) {  // #AARRGGBB
        c.a = (v[0] * 16 + v[1]) / 255.0f;
        c.r = (v[2] * 16 + v[3]) / 255.0f;
        c.g = (v[4] * 16 + v[5]) / 255.0f;
        c.b = (v[6] * 16 + v[7]) / 255.0f;
    } else {
        return fallback;
    }
    return c;
}

inline Rgba withAlpha(Rgba c, float a)
{
    c.a *= a;
    return c;
}

class Raster {
public:
    Raster(uint8_t *px, int w, int h) : px_(px), w_(w), h_(h)
    {
#if MOTU_RASTER_NDRAW
        OH_Drawing_Image_Info info{w, h, COLOR_FORMAT_BGRA_8888, ALPHA_FORMAT_PREMUL};
        bitmap_ = OH_Drawing_BitmapCreateFromPixels(&info, px, static_cast<uint32_t>(w) * 4);
        if (bitmap_ != nullptr) {
            canvas_ = OH_Drawing_CanvasCreate();
            OH_Drawing_CanvasBind(canvas_, bitmap_);
            pen_ = OH_Drawing_PenCreate();
            OH_Drawing_PenSetAntiAlias(pen_, true);
            OH_Drawing_PenSetCap(pen_, LINE_ROUND_CAP);
            OH_Drawing_PenSetJoin(pen_, LINE_ROUND_JOIN);
            brush_ = OH_Drawing_BrushCreate();
            OH_Drawing_BrushSetAntiAlias(brush_, true);
            path_ = OH_Drawing_PathCreate();
        }
#endif
    }
    ~Raster()
    {
#if MOTU_RASTER_NDRAW
        if (path_ != nullptr) {
            OH_Drawing_PathDestroy(path_);
        }
        if (brush_ != nullptr) {
            OH_Drawing_BrushDestroy(brush_);
        }
        if (pen_ != nullptr) {
            OH_Drawing_PenDestroy(pen_);
        }
        if (canvas_ != nullptr) {
            OH_Drawing_CanvasDestroy(canvas_);
        }
        if (bitmap_ != nullptr) {
            OH_Drawing_BitmapDestroy(bitmap_);
        }
#endif
    }
    Raster(const Raster &) = delete;
    Raster &operator=(const Raster &) = delete;

    int width() const { return w_; }
    int height() const { return h_; }
    uint8_t *data() const { return px_; }

    void clear(Rgba c)
    {
#if MOTU_RASTER_NDRAW
        if (canvas_ != nullptr) {
            OH_Drawing_CanvasClear(canvas_, argb(c));
            return;
        }
#endif
        const uint8_t b = to8(c.b * c.a), g = to8(c.g * c.a), r = to8(c.r * c.a), a = to8(c.a);
        for (int i = 0; i < w_ * h_; ++i) {
            uint8_t *p = px_ + i * 4;
            p[0] = b;
            p[1] = g;
            p[2] = r;
            p[3] = a;
        }
    }

    /** 预乘 over 合成，cov 为覆盖率 0..1 */
    void blend(int x, int y, Rgba c, float cov)
    {
        if (x < 0 || y < 0 || x >= w_ || y >= h_ || cov <= 0) {
            return;
        }
        const float a = std::min(1.0f, c.a * cov);
        uint8_t *p = px_ + (static_cast<size_t>(y) * w_ + x) * 4;
        const float inv = 1 - a;
        p[0] = to8(c.b * a + p[0] / 255.0f * inv);
        p[1] = to8(c.g * a + p[1] / 255.0f * inv);
        p[2] = to8(c.r * a + p[2] / 255.0f * inv);
        p[3] = to8(a + p[3] / 255.0f * inv);
    }

    void fillRoundRect(float x, float y, float w, float h, float r, Rgba c)
    {
        r = std::min(r, std::min(w, h) / 2);
#if MOTU_RASTER_NDRAW
        if (canvas_ != nullptr) {
            OH_Drawing_BrushSetColor(brush_, argb(c));
            OH_Drawing_CanvasAttachBrush(canvas_, brush_);
            drawRoundRect(x, y, w, h, r);
            OH_Drawing_CanvasDetachBrush(canvas_);
            return;
        }
#endif
        const float cx = x + w / 2, cy = y + h / 2, hw = w / 2, hh = h / 2;
        forBox(x - 1, y - 1, x + w + 1, y + h + 1, [&](int px, int py) {
            float d = sdRoundRect(px + 0.5f - cx, py + 0.5f - cy, hw, hh, r);
            blend(px, py, c, clamp01(0.5f - d));
        });
    }

    void strokeRoundRect(float x, float y, float w, float h, float r, float lw, Rgba c)
    {
        r = std::min(r, std::min(w, h) / 2);
#if MOTU_RASTER_NDRAW
        if (canvas_ != nullptr) {
            setPen(lw, c);
            OH_Drawing_CanvasAttachPen(canvas_, pen_);
            drawRoundRect(x, y, w, h, r);
            OH_Drawing_CanvasDetachPen(canvas_);
            return;
        }
#endif
        const float cx = x + w / 2, cy = y + h / 2, hw = w / 2, hh = h / 2;
        forBox(x - lw - 1, y - lw - 1, x + w + lw + 1, y + h + lw + 1, [&](int px, int py) {
            float d = std::fabs(sdRoundRect(px + 0.5f - cx, py + 0.5f - cy, hw, hh, r)) - lw / 2;
            blend(px, py, c, clamp01(0.5f - d));
        });
    }

    void fillCircle(float cx, float cy, float rad, Rgba c)
    {
#if MOTU_RASTER_NDRAW
        if (canvas_ != nullptr) {
            OH_Drawing_BrushSetColor(brush_, argb(c));
            OH_Drawing_CanvasAttachBrush(canvas_, brush_);
            OH_Drawing_Point *pt = OH_Drawing_PointCreate(cx, cy);
            OH_Drawing_CanvasDrawCircle(canvas_, pt, rad);
            OH_Drawing_PointDestroy(pt);
            OH_Drawing_CanvasDetachBrush(canvas_);
            return;
        }
#endif
        forBox(cx - rad - 1, cy - rad - 1, cx + rad + 1, cy + rad + 1, [&](int px, int py) {
            float d = std::hypot(px + 0.5f - cx, py + 0.5f - cy) - rad;
            blend(px, py, c, clamp01(0.5f - d));
        });
    }

    /** 变宽线段（胶囊），w0 / w1 为两端线宽 */
    void segment(float x0, float y0, float x1, float y1, float w0, float w1, Rgba c)
    {
#if MOTU_RASTER_NDRAW
        if (canvas_ != nullptr) {
            setPen((w0 + w1) / 2, c);
            OH_Drawing_CanvasAttachPen(canvas_, pen_);
            OH_Drawing_CanvasDrawLine(canvas_, x0, y0, x1, y1);
            OH_Drawing_CanvasDetachPen(canvas_);
            return;
        }
#endif
        const float m = std::max(w0, w1) / 2 + 1;
        const float bx = x1 - x0, by = y1 - y0;
        const float len2 = bx * bx + by * by;
        forBox(std::min(x0, x1) - m, std::min(y0, y1) - m, std::max(x0, x1) + m, std::max(y0, y1) + m,
               [&](int px, int py) {
                   const float ax = px + 0.5f - x0, ay = py + 0.5f - y0;
                   float t = len2 > 0 ? (ax * bx + ay * by) / len2 : 0;
                   t = clamp01(t);
                   const float d = std::hypot(ax - bx * t, ay - by * t) - (w0 + (w1 - w0) * t) / 2;
                   blend(px, py, c, clamp01(0.5f - d));
               });
    }

    /**
     * 变宽折线（xy 交错存放，ws 为各点线宽）。不透明时逐段画；半透明时先在包围盒里取每个像素的最大覆盖率，
     * 再合成一次，关节处不会叠色成“珠子”（荧光笔、聚焦模式变淡的笔迹 / 连线）。
     */
    void polyline(const float *xy, const float *ws, size_t n, Rgba c)
    {
        if (n == 0) {
            return;
        }
        if (n == 1) {
            fillCircle(xy[0], xy[1], ws[0] / 2, c);
            return;
        }
#if MOTU_RASTER_NDRAW
        if (canvas_ != nullptr) {
            polylineNd(xy, ws, n, c);
            return;
        }
#endif
        if (c.a >= 0.999f) {
            for (size_t i = 1; i < n; ++i) {
                segment(xy[i * 2 - 2], xy[i * 2 - 1], xy[i * 2], xy[i * 2 + 1], ws[i - 1], ws[i], c);
            }
            return;
        }
        float bx0 = xy[0], by0 = xy[1], bx1 = bx0, by1 = by0, wm = 0;
        for (size_t i = 0; i < n; ++i) {
            bx0 = std::min(bx0, xy[i * 2]);
            by0 = std::min(by0, xy[i * 2 + 1]);
            bx1 = std::max(bx1, xy[i * 2]);
            by1 = std::max(by1, xy[i * 2 + 1]);
            wm = std::max(wm, ws[i]);
        }
        const float m = wm / 2 + 1;
        const int ix0 = std::max(0, static_cast<int>(std::floor(bx0 - m)));
        const int iy0 = std::max(0, static_cast<int>(std::floor(by0 - m)));
        const int ix1 = std::min(w_ - 1, static_cast<int>(std::ceil(bx1 + m)));
        const int iy1 = std::min(h_ - 1, static_cast<int>(std::ceil(by1 + m)));
        if (ix1 < ix0 || iy1 < iy0) {
            return;
        }
        const int mw = ix1 - ix0 + 1, mh = iy1 - iy0 + 1;
        mask_.assign(static_cast<size_t>(mw) * mh, 0);
        for (size_t i = 1; i < n; ++i) {
            const float x0 = xy[i * 2 - 2], y0 = xy[i * 2 - 1], x1 = xy[i * 2], y1 = xy[i * 2 + 1];
            const float w0 = ws[i - 1], w1 = ws[i];
            const float sm = std::max(w0, w1) / 2 + 1;
            const float sx = x1 - x0, sy = y1 - y0, len2 = sx * sx + sy * sy;
            forBox(std::min(x0, x1) - sm, std::min(y0, y1) - sm, std::max(x0, x1) + sm, std::max(y0, y1) + sm,
                   [&](int px, int py) {
                       const float ax = px + 0.5f - x0, ay = py + 0.5f - y0;
                       const float t = len2 > 0 ? clamp01((ax * sx + ay * sy) / len2) : 0;
                       const float d = std::hypot(ax - sx * t, ay - sy * t) - (w0 + (w1 - w0) * t) / 2;
                       const uint8_t cov = to8(clamp01(0.5f - d));
                       uint8_t &dst = mask_[static_cast<size_t>(py - iy0) * mw + (px - ix0)];
                       dst = std::max(dst, cov);
                   });
        }
        for (int y = 0; y < mh; ++y) {
            for (int x = 0; x < mw; ++x) {
                const uint8_t cov = mask_[static_cast<size_t>(y) * mw + x];
                if (cov != 0) {
                    blend(ix0 + x, iy0 + y, c, cov / 255.0f);
                }
            }
        }
    }

    void cubic(float x0, float y0, float x1, float y1, float x2, float y2, float x3, float y3, float w, Rgba c)
    {
#if MOTU_RASTER_NDRAW
        if (canvas_ != nullptr) {
            OH_Drawing_PathReset(path_);
            OH_Drawing_PathMoveTo(path_, x0, y0);
            OH_Drawing_PathCubicTo(path_, x1, y1, x2, y2, x3, y3);
            setPen(w, c);
            OH_Drawing_CanvasAttachPen(canvas_, pen_);
            OH_Drawing_CanvasDrawPath(canvas_, path_);
            OH_Drawing_CanvasDetachPen(canvas_);
            return;
        }
#endif
        const int n = 24;
        float xy[(n + 1) * 2], ws[n + 1];
        for (int i = 0; i <= n; ++i) {
            const float t = static_cast<float>(i) / n, u = 1 - t;
            xy[i * 2] = u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3;
            xy[i * 2 + 1] = u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3;
            ws[i] = w;
        }
        polyline(xy, ws, n + 1, c);
    }

    /** 贴一张预乘 BGRA 图（iw×ih）到 (x, y, dw, dh)，双线性缩放（导图卡片里的公式图） */
    void drawImage(const uint8_t *bgra, int iw, int ih, float x, float y, float dw, float dh)
    {
        if (bgra == nullptr || iw <= 0 || ih <= 0 || dw <= 0 || dh <= 0) {
            return;
        }
#if MOTU_RASTER_NDRAW
        if (canvas_ != nullptr) {
            OH_Drawing_Image_Info info{iw, ih, COLOR_FORMAT_BGRA_8888, ALPHA_FORMAT_PREMUL};
            OH_Drawing_Bitmap *bmp =
                OH_Drawing_BitmapCreateFromPixels(&info, const_cast<uint8_t *>(bgra), static_cast<uint32_t>(iw) * 4);
            if (bmp != nullptr) {
                OH_Drawing_Rect *dst = OH_Drawing_RectCreate(x, y, x + dw, y + dh);
                OH_Drawing_SamplingOptions *so = OH_Drawing_SamplingOptionsCreate(FILTER_MODE_LINEAR, MIPMAP_MODE_NONE);
                OH_Drawing_CanvasDrawBitmapRect(canvas_, bmp, nullptr, dst, so);
                OH_Drawing_SamplingOptionsDestroy(so);
                OH_Drawing_RectDestroy(dst);
                OH_Drawing_BitmapDestroy(bmp);
            }
            return;
        }
#endif
        const int x0 = std::max(0, static_cast<int>(std::floor(x))), y0 = std::max(0, static_cast<int>(std::floor(y)));
        const int x1 = std::min(w_, static_cast<int>(std::ceil(x + dw))), y1 = std::min(h_, static_cast<int>(std::ceil(y + dh)));
        for (int py = y0; py < y1; ++py) {
            const float v = (py + 0.5f - y) / dh * ih - 0.5f;
            const int iy = std::max(0, std::min(ih - 1, static_cast<int>(std::floor(v))));
            const int iy2 = std::min(ih - 1, iy + 1);
            const float fy = std::max(0.0f, std::min(1.0f, v - iy));
            for (int px = x0; px < x1; ++px) {
                const float u = (px + 0.5f - x) / dw * iw - 0.5f;
                const int ix = std::max(0, std::min(iw - 1, static_cast<int>(std::floor(u))));
                const int ix2 = std::min(iw - 1, ix + 1);
                const float fx = std::max(0.0f, std::min(1.0f, u - ix));
                float s[4];
                for (int k = 0; k < 4; ++k) {
                    auto at = [&](int ax, int ay) { return bgra[(static_cast<size_t>(ay) * iw + ax) * 4 + k] / 255.0f; };
                    s[k] = (at(ix, iy) * (1 - fx) + at(ix2, iy) * fx) * (1 - fy) + (at(ix, iy2) * (1 - fx) + at(ix2, iy2) * fx) * fy;
                }
                uint8_t *p = px_ + (static_cast<size_t>(py) * w_ + px) * 4;
                const float inv = 1 - s[3];
                for (int k = 0; k < 4; ++k) {
                    p[k] = to8(s[k] + p[k] / 255.0f * inv);
                }
            }
        }
    }

private:
    uint8_t *px_;
    int w_, h_;
    std::vector<uint8_t> mask_;  // polyline 半透明合成用的覆盖率缓冲
#if MOTU_RASTER_NDRAW
    OH_Drawing_Bitmap *bitmap_ = nullptr;
    OH_Drawing_Canvas *canvas_ = nullptr;
    OH_Drawing_Pen *pen_ = nullptr;
    OH_Drawing_Brush *brush_ = nullptr;
    OH_Drawing_Path *path_ = nullptr;

    static uint32_t argb(Rgba c)
    {
        auto b8 = [](float v) -> uint32_t { return static_cast<uint32_t>(std::lround(clamp01(v) * 255)); };
        return (b8(c.a) << 24) | (b8(c.r) << 16) | (b8(c.g) << 8) | b8(c.b);
    }
    void setPen(float width, Rgba c)
    {
        OH_Drawing_PenSetWidth(pen_, std::max(0.5f, width));
        OH_Drawing_PenSetColor(pen_, argb(c));
    }
    void drawRoundRect(float x, float y, float w, float h, float r)
    {
        OH_Drawing_Rect *rect = OH_Drawing_RectCreate(x, y, x + w, y + h);
        OH_Drawing_RoundRect *rr = OH_Drawing_RoundRectCreate(rect, r, r);
        OH_Drawing_CanvasDrawRoundRect(canvas_, rr);
        OH_Drawing_RoundRectDestroy(rr);
        OH_Drawing_RectDestroy(rect);
    }
    /**
     * 折线：等宽时一条路径一次描边（半透明也不会在关节叠色）。
     * 变宽（压感）时与书写中的 GPU 胶囊（view/gl_renderer.cpp kInkFs）同一几何：每个点一个半径 w/2 的圆，
     * 每段一个两端半宽分别为 w0/2、w1/2 的四边形，全部按同一方向放进一条路径一次填充（非零环绕 = 并集）。
     * 原来每段用两端平均宽度画圆头线：相邻点压力有起伏时（真笔 240/360 Hz 报点、一帧多个历史点），
     * 粗的点撑不起轮廓，抬笔后整笔比书写中细（2026-11-03 用户真机反馈“写完会变细”，手写方案.md 5.4）。
     */
    void polylineNd(const float *xy, const float *ws, size_t n, Rgba c)
    {
        float wmin = ws[0], wmax = ws[0];
        float x0 = xy[0], y0 = xy[1], x1 = x0, y1 = y0;
        for (size_t i = 0; i < n; ++i) {
            wmin = std::min(wmin, ws[i]);
            wmax = std::max(wmax, ws[i]);
            x0 = std::min(x0, xy[i * 2]);
            y0 = std::min(y0, xy[i * 2 + 1]);
            x1 = std::max(x1, xy[i * 2]);
            y1 = std::max(y1, xy[i * 2 + 1]);
        }
        if (wmax - wmin < 0.25f) {
            OH_Drawing_PathReset(path_);
            OH_Drawing_PathMoveTo(path_, xy[0], xy[1]);
            for (size_t i = 1; i < n; ++i) {
                OH_Drawing_PathLineTo(path_, xy[i * 2], xy[i * 2 + 1]);
            }
            setPen((wmin + wmax) / 2, c);
            OH_Drawing_CanvasAttachPen(canvas_, pen_);
            OH_Drawing_CanvasDrawPath(canvas_, path_);
            OH_Drawing_CanvasDetachPen(canvas_);
            return;
        }
        (void)x0;
        (void)y0;
        (void)x1;
        (void)y1;
        OH_Drawing_PathReset(path_);
        OH_Drawing_PathSetFillType(path_, PATH_FILL_TYPE_WINDING);
        for (size_t i = 0; i < n; ++i) {
            const float r = std::max(0.25f, ws[i] / 2);
            OH_Drawing_PathAddCircle(path_, xy[i * 2], xy[i * 2 + 1], r, PATH_DIRECTION_CW);
        }
        for (size_t i = 1; i < n; ++i) {
            const float ax = xy[i * 2 - 2], ay = xy[i * 2 - 1], bx = xy[i * 2], by = xy[i * 2 + 1];
            const float dx = bx - ax, dy = by - ay, len = std::hypot(dx, dy);
            if (len < 1e-3f) {
                continue;  // 两点重合：圆已经覆盖
            }
            const float nx = -dy / len, ny = dx / len;
            const float r0 = std::max(0.25f, ws[i - 1] / 2), r1 = std::max(0.25f, ws[i] / 2);
            float qx[4] = {ax + nx * r0, bx + nx * r1, bx - nx * r1, ax - nx * r0};
            float qy[4] = {ay + ny * r0, by + ny * r1, by - ny * r1, ay - ny * r0};
            // 与圆同为顺时针（y 向下坐标里有向面积为正），非零环绕下才是并集，不会互相抵消出空洞
            float area = 0;
            for (int k = 0; k < 4; ++k) {
                area += qx[k] * qy[(k + 1) % 4] - qx[(k + 1) % 4] * qy[k];
            }
            if (area < 0) {
                std::swap(qx[1], qx[3]);
                std::swap(qy[1], qy[3]);
            }
            OH_Drawing_PathMoveTo(path_, qx[0], qy[0]);
            for (int k = 1; k < 4; ++k) {
                OH_Drawing_PathLineTo(path_, qx[k], qy[k]);
            }
            OH_Drawing_PathClose(path_);
        }
        // 一次填充：半透明的笔整笔只合成一次，不再需要 SaveLayer
        OH_Drawing_BrushSetColor(brush_, argb(c));
        OH_Drawing_CanvasAttachBrush(canvas_, brush_);
        OH_Drawing_CanvasDrawPath(canvas_, path_);
        OH_Drawing_CanvasDetachBrush(canvas_);
    }
#endif

    static uint8_t to8(float v) { return static_cast<uint8_t>(std::lround(clamp01(v) * 255.0f)); }
    static float clamp01(float v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
    static float sdRoundRect(float px, float py, float hw, float hh, float r)
    {
        const float qx = std::fabs(px) - hw + r, qy = std::fabs(py) - hh + r;
        return std::hypot(std::max(qx, 0.0f), std::max(qy, 0.0f)) + std::min(std::max(qx, qy), 0.0f) - r;
    }
    template <typename F>
    void forBox(float x0, float y0, float x1, float y1, F fn)
    {
        const int ix0 = std::max(0, static_cast<int>(std::floor(x0)));
        const int iy0 = std::max(0, static_cast<int>(std::floor(y0)));
        const int ix1 = std::min(w_ - 1, static_cast<int>(std::ceil(x1)));
        const int iy1 = std::min(h_ - 1, static_cast<int>(std::ceil(y1)));
        for (int y = iy0; y <= iy1; ++y) {
            for (int x = ix0; x <= ix1; ++x) {
                fn(x, y);
            }
        }
    }
};

}  // namespace motu

#endif  // MOTU_STUB_RASTER_H
