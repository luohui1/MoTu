// 笔型：每个点的笔宽怎么随压力 / 速度 / 方向变化。书写中（原生层 GPU 实时画）和抬笔后（引擎落盘重画）共用这一份，
// 按同样的点序列算出同样的宽度，抬笔后笔迹不会变样。全部在内容坐标里算（与缩放无关）。
// 只看当前点和它之前的点（书写中不知道后面的点），所以不做收笔渐细：收笔变细靠压力自然变小。
//
// 笔型（命令 set_brush 的 brush）：
//   pen 钢笔：压感变宽 0.45–1.55 倍（与 Pen Kit 钢笔校准过，见 PenCatalog.ets）
//   ballpoint 圆珠笔 / fineliner 针管笔 / marker 马克笔：等宽（马克笔的半透明在颜色里）
//   pencil 铅笔：压感小幅变宽 0.7–1.2 倍
//   highlighter 荧光笔：等宽、至少 10，半透明 0.35（整笔叠一次色）
//   brush 毛笔：压感强（轻压很细、重压很粗）、越快越细、起笔一小段渐粗
//   calligraphy 书法平头笔：笔尖 45° 斜放，顺着笔尖方向最细、垂直方向最粗；压感小幅变宽
// 依据：Concepts 笔刷手册（钢笔随速度、书法笔随方向）https://concepts.app/manual/brushesandtools ；
//       Goodnotes 毛笔“压感强”的做法（社区对比文章）
#ifndef MOTU_STUB_BRUSH_H
#define MOTU_STUB_BRUSH_H

#include <algorithm>
#include <cmath>
#include <string>

namespace motu {

/** 荧光笔最小宽度（内容坐标） */
constexpr float kHighlighterMinW = 10;

/** 整笔透明度（乘到颜色上）：荧光笔 0.35，其余 1（马克笔 / 铅笔的半透明由颜色自带） */
inline float brushAlpha(const std::string &brush) { return brush == "highlighter" ? 0.35f : 1.0f; }

/** 一笔的宽度计算器：按书写顺序喂点，返回该点的直径（内容坐标） */
class BrushWalker {
public:
    BrushWalker() = default;
    BrushWalker(const std::string &brush, float base) : brush_(brush), base_(base) {}

    float next(float x, float y, float p)
    {
        p = std::min(1.0f, std::max(0.0f, p));
        float seg = 0, ux = 0, uy = 0;
        if (has_) {
            const float dx = x - px_, dy = y - py_;
            seg = std::hypot(dx, dy);
            if (seg > 1e-4f) {
                ux = dx / seg;
                uy = dy / seg;
            }
        }
        // 速度：相邻两点的间距（报点频率固定，间距 ∝ 速度），指数平滑免得一跳一跳
        spd_ = has_ ? spd_ * 0.7f + seg * 0.3f : 0;
        dist_ += seg;
        // 方向：单位向量平滑（短于 0.3 的抖动不算）
        if (seg > 0.3f) {
            if (!dir_) {
                dx_ = ux;
                dy_ = uy;
                dir_ = true;
            } else {
                dx_ = dx_ * 0.5f + ux * 0.5f;
                dy_ = dy_ * 0.5f + uy * 0.5f;
                const float l = std::hypot(dx_, dy_);
                if (l > 1e-4f) {
                    dx_ /= l;
                    dy_ /= l;
                }
            }
        }
        has_ = true;
        px_ = x;
        py_ = y;
        return width(p);
    }

private:
    float width(float p) const
    {
        const float b = base_;
        if (brush_ == "ballpoint" || brush_ == "fineliner" || brush_ == "marker") {
            return b;
        }
        if (brush_ == "pencil") {
            return b * (0.7f + 0.5f * p);
        }
        if (brush_ == "highlighter") {
            return std::max(b, kHighlighterMinW);
        }
        if (brush_ == "brush") {
            // 毛笔：压感强；越快越细（快写时间距 6 → 约 0.8 倍，最细 0.55 倍）；起笔 1.5 个笔宽内从 0.35 渐粗
            const float press = 0.15f + 1.9f * std::pow(p, 1.3f);
            const float fast = std::max(0.55f, 1.0f / (1.0f + 0.06f * std::max(0.0f, spd_ - 1.5f)));
            const float start = 0.35f + 0.65f * std::min(1.0f, dist_ / (1.5f * b + 2.0f));
            return b * press * fast * start;
        }
        if (brush_ == "calligraphy") {
            // 平头笔尖 45°：笔迹方向与笔尖平行最细（0.22），垂直最粗（1）；还没有方向时取中间
            float k = 0.6f;
            if (dir_) {
                const float ang = std::atan2(dy_, dx_);
                k = 0.22f + 0.78f * std::fabs(std::sin(ang - 0.7853982f));
            }
            return b * k * (0.75f + 0.5f * p);
        }
        return b * (0.45f + 1.1f * p);  // 钢笔
    }

    std::string brush_ = "pen";
    float base_ = 2.2f;
    bool has_ = false;
    float px_ = 0, py_ = 0;
    float dist_ = 0, spd_ = 0;
    bool dir_ = false;
    float dx_ = 0, dy_ = 0;
};

}  // namespace motu

#endif  // MOTU_STUB_BRUSH_H
