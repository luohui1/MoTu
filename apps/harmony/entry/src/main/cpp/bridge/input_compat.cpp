// 见 input_compat.h 与 native/命令协议.md 第 5 节。
#include "bridge/input_compat.h"

#include <cmath>
#include <cstdio>
#include <cstdlib>

namespace motu {

bool InputCompat::isInputCmd(const std::string &cmd)
{
    return cmd == "pointer" || cmd == "wheel" || cmd == "gesture" || cmd == "set_tool" || cmd == "key" ||
           cmd == "set_view_mode" || cmd == "set_paper" || cmd == "new_note";
}

bool InputCompat::isUnknown(const std::string &result)
{
    return result.find("unknown cmd") != std::string::npos || result.find("\"code\":-2") != std::string::npos;
}

std::string InputCompat::call(MotuEngine *engine, const std::string &json)
{
    char *r = motu_engine_apply_json_command(engine, json.c_str());
    std::string out = r != nullptr ? r : "{\"ok\":false,\"error\":\"null result\"}";
    motu_string_free(r);
    return out;
}

std::string InputCompat::inkPoint(const Json &p, float fallbackPressure)
{
    char buf[256];
    std::snprintf(buf, sizeof(buf),
                  "{\"cmd\":\"ink_point\",\"x\":%.2f,\"y\":%.2f,\"pressure\":%.3f,\"tilt_x\":%.1f,\"tilt_y\":%.1f,\"t_ms\":%.3f}",
                  p.num("x"), p.num("y"), p.num("pressure", fallbackPressure), p.num("tilt_x"), p.num("tilt_y"),
                  p.num("t_ms"));
    return buf;
}

std::string InputCompat::apply(MotuEngine *engine, const Json &j)
{
    const std::string cmd = j.str("cmd");
    char buf[192];
    if (cmd == "set_tool") {
        tool_ = j.str("tool", "pen");
        return "{\"ok\":true,\"compat\":true}";
    }
    if (cmd == "pointer") {
        const std::string phase = j.str("phase");
        const std::string device = j.str("tool", "unknown");
        const float x = static_cast<float>(j.num("x")), y = static_cast<float>(j.num("y"));
        const int buttons = static_cast<int>(j.num("buttons", 1));
        const float pressure = static_cast<float>(j.num("pressure", 0.5));
        if (phase == "down") {
            downX_ = lastX_ = x;
            downY_ = lastY_ = y;
            const bool penLike = device == "pen" || device == "mouse";
            if (penLike && tool_ == "pen" && (buttons & 6) == 0) {
                mode_ = Mode::Ink;
                return call(engine, inkPoint(j, pressure));
            }
            // 手指 / 触控板 / 次键 / 非笔工具：先当"点按"，移动超过阈值再变平移
            mode_ = Mode::Tap;
            return "{\"ok\":true,\"compat\":true}";
        }
        if (phase == "move") {
            if (mode_ == Mode::Ink) {
                if (const Json *co = j.get("coalesced")) {
                    for (const auto &c : co->arr) {
                        call(engine, inkPoint(c, pressure));
                    }
                }
                lastX_ = x;
                lastY_ = y;
                return call(engine, inkPoint(j, pressure));
            }
            if (mode_ == Mode::Tap && std::hypot(x - downX_, y - downY_) > 6) {
                mode_ = Mode::Pan;
            }
            if (mode_ == Mode::Pan) {
                std::snprintf(buf, sizeof(buf), "{\"cmd\":\"pan_by\",\"dx\":%.2f,\"dy\":%.2f}", x - lastX_, y - lastY_);
                lastX_ = x;
                lastY_ = y;
                return call(engine, buf);
            }
            lastX_ = x;
            lastY_ = y;
            return "{\"ok\":true,\"compat\":true}";
        }
        if (phase == "up" || phase == "cancel") {
            const Mode m = mode_;
            mode_ = Mode::None;
            if (m == Mode::Ink) {
                return call(engine, phase == "up" ? "{\"cmd\":\"ink_end\",\"snap\":true}" : "{\"cmd\":\"ink_end\",\"snap\":false}");
            }
            if (m == Mode::Tap && phase == "up") {
                char *hit = motu_engine_hit_test(engine, x, y);
                std::string sel = hit != nullptr ? "{\"cmd\":\"select\",\"node\":" + jsonQuote(hit) + "}"
                                                 : "{\"cmd\":\"select\",\"node\":null}";
                motu_string_free(hit);
                return call(engine, sel);
            }
        }
        return "{\"ok\":true,\"compat\":true}";
    }
    if (cmd == "wheel") {
        if ((static_cast<int>(j.num("mods")) & 2) != 0) {
            std::snprintf(buf, sizeof(buf), "{\"cmd\":\"zoom_at\",\"x\":%.2f,\"y\":%.2f,\"factor\":%.5f}", j.num("x"),
                          j.num("y"), std::pow(1.0015, -j.num("dy")));
        } else {
            std::snprintf(buf, sizeof(buf), "{\"cmd\":\"pan_by\",\"dx\":%.2f,\"dy\":%.2f}", -j.num("dx"), -j.num("dy"));
        }
        return call(engine, buf);
    }
    if (cmd == "gesture") {
        const std::string phase = j.str("phase");
        if (j.str("kind") == "undo3") {
            return call(engine, "{\"cmd\":\"undo\"}");
        }
        if (phase == "begin") {
            pinchLast_ = 1;
            pinchDx_ = pinchDy_ = 0;
            return "{\"ok\":true,\"compat\":true}";
        }
        if (phase == "update") {
            const float scale = static_cast<float>(j.num("scale", 1));
            if (j.str("kind") == "pinch" && pinchLast_ > 0 && scale > 0) {
                std::snprintf(buf, sizeof(buf), "{\"cmd\":\"zoom_at\",\"x\":%.2f,\"y\":%.2f,\"factor\":%.5f}",
                              j.num("cx"), j.num("cy"), scale / pinchLast_);
                call(engine, buf);
                pinchLast_ = scale;
            }
            const float dx = static_cast<float>(j.num("dx")), dy = static_cast<float>(j.num("dy"));
            std::snprintf(buf, sizeof(buf), "{\"cmd\":\"pan_by\",\"dx\":%.2f,\"dy\":%.2f}", dx - pinchDx_, dy - pinchDy_);
            pinchDx_ = dx;
            pinchDy_ = dy;
            return call(engine, buf);
        }
        return "{\"ok\":true,\"compat\":true}";
    }
    // key / set_view_mode / set_paper / new_note：兼容模式下不翻译（等引擎支持）
    return "{\"ok\":true,\"compat\":true,\"ignored\":true}";
}

}  // namespace motu
