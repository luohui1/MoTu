// 卡片正文的富文本：一串“段”，每段是带样式的文字，或一条行内公式（外壳渲染成图，按 key 交给引擎）。
// 鸿蒙上由系统排版（Native Drawing Typography，文字样式段 + 公式占位）排版和绘制，见 stub_text.cpp；
// 其他平台（Windows 本地测试）用 card_canvas.cpp 里的近似排版。
#ifndef MOTU_STUB_RICH_RUN_H
#define MOTU_STUB_RICH_RUN_H

#include <string>
#include <vector>

#include "stub/raster.h"

namespace motu {

/** 公式图按 15 逻辑像素字号渲染（rawfile/mathjax/render.html 的 em）；行内公式按所在文字字号等比缩放 */
constexpr float kMathBaseFont = 15;

struct Run {
    bool math = false;
    std::string s;          // 文字；公式段为 LaTeX
    std::string key;        // 公式图键（FormulaService.keyOf）
    float w = 0, h = 0;     // 公式图在 15 号字下的显示尺寸（逻辑像素）
    float size = 0;         // 字号（逻辑像素）；0 = 正文默认
    std::string color;      // "#RRGGBB"；空 = 主题正文色
    std::string family;     // 字体族名（系统字体配置里的名字）；空 = 系统默认
    bool bold = false, italic = false, underline = false;
};

/** 一段富文本排版的结果（坐标与排版时的比例一致） */
struct RichBox {
    float x = 0, y = 0, w = 0, h = 0;
};
struct RichLayout {
    float w = 0, h = 0;              // 最长一行的宽、总高
    std::vector<RichBox> boxes;      // 每个公式段的占位框（相对段落左上），按公式段出现的顺序
    std::vector<RichBox> textBars;   // 近似排版时文字所在的条（只在没有系统排版时用来画“文字条”）
    std::vector<int> textBarRun;     // textBars[i] 属于第几段
};

}  // namespace motu

#endif  // MOTU_STUB_RICH_RUN_H
