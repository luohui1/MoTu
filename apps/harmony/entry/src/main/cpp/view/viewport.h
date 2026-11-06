// 视口：内容坐标 w（引擎逻辑像素）→ 屏幕物理像素 p = (w * zoom + pan) * scale。
// 与 C++ 桩 / 引擎的 pan_by、zoom_at 公式一致，桥接层用它预测"引擎处理完排队命令后的视口"，
// 从而在引擎重绘完成前，先用 GPU 平移 / 缩放旧的内容纹理（不等 CPU 栅格化）。
#ifndef MOTU_VIEWPORT_H
#define MOTU_VIEWPORT_H

#include <algorithm>

namespace motu {

struct Viewport {
    float zoom = 1;
    float panX = 0;  // 逻辑像素
    float panY = 0;
    float scale = 1;  // vp → px

    float a() const { return zoom * scale; }
    float bx() const { return panX * scale; }
    float by() const { return panY * scale; }

    /** pan_by（逻辑像素） */
    void panBy(float dx, float dy)
    {
        panX += dx;
        panY += dy;
    }
    /** zoom_at（逻辑像素枢轴），缩放范围与桩一致 [0.25, 4] */
    float zoomAt(float x, float y, float factor)
    {
        const float nz = std::min(4.0f, std::max(0.25f, zoom * factor));
        const float f = nz / zoom;
        panX = x - (x - panX) * f;
        panY = y - (y - panY) * f;
        zoom = nz;
        return f;
    }
    /** 屏幕像素 → 内容坐标 */
    void toContent(float px, float py, float &wx, float &wy) const
    {
        wx = (px / scale - panX) / zoom;
        wy = (py / scale - panY) / zoom;
    }
};

}  // namespace motu

#endif  // MOTU_VIEWPORT_H
