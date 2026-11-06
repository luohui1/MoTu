// 引擎实例封装：NAPI 句柄 → EngineInstance。引擎非线程安全，所有调用必须持 mu。
#ifndef MOTU_ENGINE_INSTANCE_H
#define MOTU_ENGINE_INSTANCE_H

#include <mutex>
#include <string>

#include "bridge/input_compat.h"
#include "common/log.h"
#include "common/mini_json.h"
#include "engine_api.h"

namespace motu {

struct EngineInstance {
    MotuEngine *engine = nullptr;
    std::mutex mu;
    InputCompat compat;

    ~EngineInstance()
    {
        if (engine != nullptr) {
            motu_engine_free(engine);
        }
    }

    static std::string take(char *s)
    {
        std::string out = s != nullptr ? s : "";
        motu_string_free(s);
        return out;
    }

    /** 下发一条命令（调用方持 mu）：引擎不认输入层命令时切到兼容翻译（命令协议第 5 节） */
    std::string apply(const std::string &json)
    {
        Json j;
        const bool parsed = parseJson(json, j) && j.isObject();
        const std::string cmd = parsed ? j.str("cmd") : "";
        if (parsed && compat.active() && InputCompat::isInputCmd(cmd)) {
            return compat.apply(engine, j);
        }
        std::string result = take(motu_engine_apply_json_command(engine, json.c_str()));
        if (parsed && InputCompat::isInputCmd(cmd) && InputCompat::isUnknown(result)) {
            LOGW("引擎不认 %{public}s，切换到兼容翻译模式", cmd.c_str());
            compat.activate();
            result = compat.apply(engine, j);
        }
        return result;
    }

    std::string state() { return take(motu_engine_get_state_json(engine)); }
};

}  // namespace motu

#endif  // MOTU_ENGINE_INSTANCE_H
