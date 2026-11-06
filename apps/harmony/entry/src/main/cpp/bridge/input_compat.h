// 兼容翻译（命令协议第 5 节）：引擎还不认输入层命令（pointer / wheel / gesture / set_tool / key）时，
// 把它们翻成引擎草案已有的低层命令（ink_point / ink_end / pan_by / zoom_at / select）。
#ifndef MOTU_INPUT_COMPAT_H
#define MOTU_INPUT_COMPAT_H

#include <string>
#include <vector>

#include "common/mini_json.h"
#include "engine_api.h"

namespace motu {

class InputCompat {
public:
    /** 输入层命令（可被翻译的那几种） */
    static bool isInputCmd(const std::string &cmd);
    /** 引擎返回"未知命令" */
    static bool isUnknown(const std::string &result);

    bool active() const { return active_; }
    void activate() { active_ = true; }

    /** 翻译并逐条交给引擎，返回协议格式的结果 JSON */
    std::string apply(MotuEngine *engine, const Json &cmd);

private:
    bool active_ = false;
    enum class Mode { None, Ink, Pan, Tap } mode_ = Mode::None;
    std::string tool_ = "pen";
    float lastX_ = 0, lastY_ = 0, downX_ = 0, downY_ = 0;
    float pinchLast_ = 1, pinchDx_ = 0, pinchDy_ = 0;

    static std::string call(MotuEngine *engine, const std::string &json);
    static std::string inkPoint(const Json &p, float fallbackPressure);
};

}  // namespace motu

#endif  // MOTU_INPUT_COMPAT_H
