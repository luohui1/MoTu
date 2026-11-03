// C++ 桩用的极简软件光栅：预乘 BGRA8，按 SDF 求覆盖率做 1px 抗锯齿。
// 只为联调：真正的渲染在 Rust 引擎（Skia）里。
#ifndef MOTU_STUB_RASTER_H
#define MOTU_STUB_RASTER_H

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <vector>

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
    Raster(uint8_t *px, int w, int h) : px_(px), w_(w), h_(h) {}

    int width() const { return w_; }
    int height() const { return h_; }

    void clear(Rgba c)
    {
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
        const float cx = x + w / 2, cy = y + h / 2, hw = w / 2, hh = h / 2;
        forBox(x - 1, y - 1, x + w + 1, y + h + 1, [&](int px, int py) {
            float d = sdRoundRect(px + 0.5f - cx, py + 0.5f - cy, hw, hh, r);
            blend(px, py, c, clamp01(0.5f - d));
        });
    }

    void strokeRoundRect(float x, float y, float w, float h, float r, float lw, Rgba c)
    {
        r = std::min(r, std::min(w, h) / 2);
        const float cx = x + w / 2, cy = y + h / 2, hw = w / 2, hh = h / 2;
        forBox(x - lw - 1, y - lw - 1, x + w + lw + 1, y + h + lw + 1, [&](int px, int py) {
            float d = std::fabs(sdRoundRect(px + 0.5f - cx, py + 0.5f - cy, hw, hh, r)) - lw / 2;
            blend(px, py, c, clamp01(0.5f - d));
        });
    }

    void fillCircle(float cx, float cy, float rad, Rgba c)
    {
        forBox(cx - rad - 1, cy - rad - 1, cx + rad + 1, cy + rad + 1, [&](int px, int py) {
            float d = std::hypot(px + 0.5f - cx, py + 0.5f - cy) - rad;
            blend(px, py, c, clamp01(0.5f - d));
        });
    }

    /** 变宽线段（胶囊），w0 / w1 为两端线宽 */
    void segment(float x0, float y0, float x1, float y1, float w0, float w1, Rgba c)
    {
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

private:
    uint8_t *px_;
    int w_, h_;
    std::vector<uint8_t> mask_;  // polyline 半透明合成用的覆盖率缓冲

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
