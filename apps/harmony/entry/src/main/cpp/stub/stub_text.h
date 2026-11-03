// C++ 桩的文字绘制：鸿蒙上用系统 native_drawing 排版把标题画进帧缓冲（预乘 BGRA）；
// 其他平台（Windows 本地测试）返回 false，调用方改画"文字条"。
#ifndef MOTU_STUB_TEXT_H
#define MOTU_STUB_TEXT_H

#include <cstdint>
#include <string>

#include "stub/raster.h"

namespace motu {

/** 在 (x, yCenter) 左对齐、垂直居中画一行文字；成功返回 true */
bool stubDrawText(uint8_t *buf, uint32_t width, uint32_t height, const std::string &text, float x, float yCenter,
                  float fontSizePx, Rgba color, bool bold);

}  // namespace motu

#endif  // MOTU_STUB_TEXT_H
