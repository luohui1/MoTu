// C++ 桩的文字绘制：鸿蒙上用系统 native_drawing 排版把标题、正文画进帧缓冲（预乘 BGRA）；
// 其他平台（Windows 本地测试）返回 false，调用方改画"文字条" / 用近似排版。
#ifndef MOTU_STUB_TEXT_H
#define MOTU_STUB_TEXT_H

#include <cstdint>
#include <string>
#include <vector>

#include "stub/raster.h"
#include "stub/rich_run.h"

namespace motu {

/** 在 (x, yCenter) 左对齐、垂直居中画一行文字；family 空 = 系统默认字体；成功返回 true */
bool stubDrawText(uint8_t *buf, uint32_t width, uint32_t height, const std::string &text, float x, float yCenter,
                  float fontSizePx, Rgba color, bool bold, const std::string &family = std::string());

/**
 * 富文本段落：文字样式段 + 行内公式占位（公式图由调用方按 out.boxes 画）。
 * 字号、公式尺寸、maxW 都乘 scale；buf 为空只排版不画（量高度）；结果坐标 = (x, y) + 段内位置。
 */
bool stubRichText(uint8_t *buf, uint32_t width, uint32_t height, const std::vector<Run> &runs, float defSize,
                  Rgba defColor, float scale, float maxW, float x, float y, RichLayout &out);

/** 系统字体配置里的字体族名（JSON 字符串数组）；拿不到为 "[]" */
std::string stubFontFamiliesJson();

}  // namespace motu

#endif  // MOTU_STUB_TEXT_H
