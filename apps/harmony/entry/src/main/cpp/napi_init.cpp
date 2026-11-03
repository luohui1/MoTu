// libmotu_native.so：ArkTS ↔ 内容引擎（Rust 静态库或 C++ 桩）的 NAPI 桥。
// 依据：
//   Node-API 开发：https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/napi-guidelines
//   模块注册 napi_module_register（DevEco "Native C++" 模板写法）：
//     https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/use-napi-process
// 导出函数与 ArkTS 类型声明一一对应：types/libmotu_native/Index.d.ts。
//
// 线程：所有导出函数都在 ArkTS 主线程被调用，引擎调用与 CPU 渲染也在主线程同步完成
// （引擎草案"只在 UI 线程调用"）；每次 apply 后若已绑定 Surface 就立刻 present 一帧。
#include <map>
#include <memory>
#include <string>
#include <vector>

#include "napi/native_api.h"

#include "bridge/input_compat.h"
#include "common/log.h"
#include "common/mini_json.h"
#include "engine_api.h"
#include "render/egl_context.h"
#include "render/surface_renderer.h"

namespace {

struct Instance {
    MotuEngine *engine = nullptr;
    motu::SurfaceRenderer renderer;
    motu::InputCompat compat;
    ~Instance()
    {
        renderer.detach();
        motu_engine_free(engine);
    }
};

std::map<int32_t, std::unique_ptr<Instance>> g_instances;
int32_t g_nextHandle = 1;

// ---------- 参数工具 ----------

bool getArgs(napi_env env, napi_callback_info info, size_t expect, napi_value *argv)
{
    size_t argc = expect;
    if (napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr) != napi_ok || argc < expect) {
        napi_throw_error(env, nullptr, "参数个数不足");
        return false;
    }
    return true;
}

std::string toString(napi_env env, napi_value v)
{
    size_t len = 0;
    if (napi_get_value_string_utf8(env, v, nullptr, 0, &len) != napi_ok) {
        return "";
    }
    std::string s(len, '\0');
    napi_get_value_string_utf8(env, v, s.data(), len + 1, &len);
    return s;
}

double toDouble(napi_env env, napi_value v)
{
    double d = 0;
    napi_get_value_double(env, v, &d);
    return d;
}

int32_t toInt(napi_env env, napi_value v)
{
    int32_t i = 0;
    napi_get_value_int32(env, v, &i);
    return i;
}

napi_value makeString(napi_env env, const std::string &s)
{
    napi_value v = nullptr;
    napi_create_string_utf8(env, s.c_str(), s.size(), &v);
    return v;
}

napi_value makeInt(napi_env env, int32_t i)
{
    napi_value v = nullptr;
    napi_create_int32(env, i, &v);
    return v;
}

napi_value undefinedValue(napi_env env)
{
    napi_value v = nullptr;
    napi_get_undefined(env, &v);
    return v;
}

/** 取走引擎返回的 char* 并释放 */
std::string takeString(char *s)
{
    std::string out = s != nullptr ? s : "";
    motu_string_free(s);
    return out;
}

Instance *lookup(napi_env env, napi_value handle)
{
    auto it = g_instances.find(toInt(env, handle));
    return it == g_instances.end() ? nullptr : it->second.get();
}

/** 统一的命令入口：先原样交给引擎；引擎不认输入层命令时切到兼容翻译（协议第 5 节） */
std::string applyJson(Instance *inst, const std::string &json)
{
    motu::Json j;
    const bool parsed = motu::parseJson(json, j) && j.isObject();
    const std::string cmd = parsed ? j.str("cmd") : "";
    if (parsed && inst->compat.active() && motu::InputCompat::isInputCmd(cmd)) {
        return inst->compat.apply(inst->engine, j);
    }
    std::string result = takeString(motu_engine_apply_json_command(inst->engine, json.c_str()));
    if (parsed && motu::InputCompat::isInputCmd(cmd) && motu::InputCompat::isUnknown(result)) {
        LOGW("引擎不认 %{public}s，切换到兼容翻译模式", cmd.c_str());
        inst->compat.activate();
        result = inst->compat.apply(inst->engine, j);
    }
    return result;
}

void present(Instance *inst)
{
    if (inst->renderer.attached()) {
        inst->renderer.present(inst->engine);
    }
}

// ---------- 导出函数 ----------

/** engineNew(assetsRoot: string): number */
napi_value EngineNew(napi_env env, napi_callback_info info)
{
    napi_value argv[1] = {nullptr};
    if (!getArgs(env, info, 1, argv)) {
        return nullptr;
    }
    const std::string assets = toString(env, argv[0]);
    MotuEngine *e = motu_engine_new(assets.empty() ? nullptr : assets.c_str());
    if (e == nullptr) {
        return makeInt(env, 0);
    }
    auto inst = std::make_unique<Instance>();
    inst->engine = e;
    const int32_t h = g_nextHandle++;
    g_instances[h] = std::move(inst);
    LOGI("engineNew handle=%{public}d assets=%{public}s", h, assets.c_str());
    return makeInt(env, h);
}

/** engineFree(handle) */
napi_value EngineFree(napi_env env, napi_callback_info info)
{
    napi_value argv[1] = {nullptr};
    if (getArgs(env, info, 1, argv)) {
        g_instances.erase(toInt(env, argv[0]));
    }
    return undefinedValue(env);
}

/** openNote(handle, path): number —— 打开 / 新建笔记数据文件 */
napi_value OpenNote(napi_env env, napi_callback_info info)
{
    napi_value argv[2] = {nullptr};
    if (!getArgs(env, info, 2, argv)) {
        return nullptr;
    }
    Instance *inst = lookup(env, argv[0]);
    if (inst == nullptr) {
        return makeInt(env, -3);
    }
    const std::string path = toString(env, argv[1]);
    const int32_t r = motu_engine_open_map_note(inst->engine, path.c_str());
    present(inst);
    return makeInt(env, r);
}

/** newMapNote(handle, title): number */
napi_value NewMapNote(napi_env env, napi_callback_info info)
{
    napi_value argv[2] = {nullptr};
    if (!getArgs(env, info, 2, argv)) {
        return nullptr;
    }
    Instance *inst = lookup(env, argv[0]);
    if (inst == nullptr) {
        return makeInt(env, -3);
    }
    const int32_t r = motu_engine_new_map_note(inst->engine, toString(env, argv[1]).c_str());
    present(inst);
    return makeInt(env, r);
}

/** applyCommand(handle, json): string */
napi_value ApplyCommand(napi_env env, napi_callback_info info)
{
    napi_value argv[2] = {nullptr};
    if (!getArgs(env, info, 2, argv)) {
        return nullptr;
    }
    Instance *inst = lookup(env, argv[0]);
    if (inst == nullptr) {
        return makeString(env, "{\"ok\":false,\"error\":\"bad handle\",\"code\":-3}");
    }
    const std::string r = applyJson(inst, toString(env, argv[1]));
    present(inst);
    return makeString(env, r);
}

/** applyCommands(handle, cmds: string[]): number —— 逐条下发，最后只渲染一帧；返回成功条数 */
napi_value ApplyCommands(napi_env env, napi_callback_info info)
{
    napi_value argv[2] = {nullptr};
    if (!getArgs(env, info, 2, argv)) {
        return nullptr;
    }
    Instance *inst = lookup(env, argv[0]);
    if (inst == nullptr) {
        return makeInt(env, 0);
    }
    uint32_t n = 0;
    napi_get_array_length(env, argv[1], &n);
    int32_t okCount = 0;
    for (uint32_t i = 0; i < n; ++i) {
        napi_value item = nullptr;
        napi_get_element(env, argv[1], i, &item);
        const std::string r = applyJson(inst, toString(env, item));
        if (r.find("\"ok\":true") != std::string::npos) {
            ++okCount;
        }
    }
    present(inst);
    return makeInt(env, okCount);
}

/** hitTest(handle, x, y): string（未命中为空串） */
napi_value HitTest(napi_env env, napi_callback_info info)
{
    napi_value argv[3] = {nullptr};
    if (!getArgs(env, info, 3, argv)) {
        return nullptr;
    }
    Instance *inst = lookup(env, argv[0]);
    if (inst == nullptr) {
        return makeString(env, "");
    }
    return makeString(env, takeString(motu_engine_hit_test(inst->engine, static_cast<float>(toDouble(env, argv[1])),
                                                           static_cast<float>(toDouble(env, argv[2])))));
}

/** getStateJson(handle): string */
napi_value GetStateJson(napi_env env, napi_callback_info info)
{
    napi_value argv[1] = {nullptr};
    if (!getArgs(env, info, 1, argv)) {
        return nullptr;
    }
    Instance *inst = lookup(env, argv[0]);
    return makeString(env, inst == nullptr ? "{}" : takeString(motu_engine_get_state_json(inst->engine)));
}

/** lastError(handle): string */
napi_value LastError(napi_env env, napi_callback_info info)
{
    napi_value argv[1] = {nullptr};
    if (!getArgs(env, info, 1, argv)) {
        return nullptr;
    }
    Instance *inst = lookup(env, argv[0]);
    return makeString(env, inst == nullptr ? "bad handle" : takeString(motu_engine_last_error(inst->engine)));
}

/** attachSurface(handle, surfaceId, widthPx, heightPx, scale): number */
napi_value AttachSurface(napi_env env, napi_callback_info info)
{
    napi_value argv[5] = {nullptr};
    if (!getArgs(env, info, 5, argv)) {
        return nullptr;
    }
    Instance *inst = lookup(env, argv[0]);
    if (inst == nullptr) {
        return makeInt(env, -3);
    }
    const bool ok = inst->renderer.attach(toString(env, argv[1]), static_cast<uint32_t>(toDouble(env, argv[2])),
                                          static_cast<uint32_t>(toDouble(env, argv[3])),
                                          static_cast<float>(toDouble(env, argv[4])));
    present(inst);
    return makeInt(env, ok ? 0 : -100);
}

/** resize(handle, widthPx, heightPx, scale) */
napi_value Resize(napi_env env, napi_callback_info info)
{
    napi_value argv[4] = {nullptr};
    if (!getArgs(env, info, 4, argv)) {
        return nullptr;
    }
    Instance *inst = lookup(env, argv[0]);
    if (inst != nullptr) {
        inst->renderer.resize(static_cast<uint32_t>(toDouble(env, argv[1])), static_cast<uint32_t>(toDouble(env, argv[2])),
                              static_cast<float>(toDouble(env, argv[3])));
        present(inst);
    }
    return undefinedValue(env);
}

/** detachSurface(handle) */
napi_value DetachSurface(napi_env env, napi_callback_info info)
{
    napi_value argv[1] = {nullptr};
    if (getArgs(env, info, 1, argv)) {
        if (Instance *inst = lookup(env, argv[0])) {
            inst->renderer.detach();
        }
    }
    return undefinedValue(env);
}

/** requestRender(handle) */
napi_value RequestRender(napi_env env, napi_callback_info info)
{
    napi_value argv[1] = {nullptr};
    if (getArgs(env, info, 1, argv)) {
        if (Instance *inst = lookup(env, argv[0])) {
            present(inst);
        }
    }
    return undefinedValue(env);
}

/** listTemplates(handle): string（JSON 数组） */
napi_value ListTemplates(napi_env env, napi_callback_info info)
{
    napi_value argv[1] = {nullptr};
    if (!getArgs(env, info, 1, argv)) {
        return nullptr;
    }
    Instance *inst = lookup(env, argv[0]);
    return makeString(env, inst == nullptr ? "[]" : takeString(motu_engine_list_templates(inst->engine)));
}

/** newMapFromTemplate(handle, templateId, title): number */
napi_value NewMapFromTemplate(napi_env env, napi_callback_info info)
{
    napi_value argv[3] = {nullptr};
    if (!getArgs(env, info, 3, argv)) {
        return nullptr;
    }
    Instance *inst = lookup(env, argv[0]);
    if (inst == nullptr) {
        return makeInt(env, -3);
    }
    const int32_t r = motu_engine_new_map_from_template(inst->engine, toString(env, argv[1]).c_str(),
                                                        toString(env, argv[2]).c_str());
    present(inst);
    return makeInt(env, r);
}

/** listThemes(handle): string（JSON 数组） */
napi_value ListThemes(napi_env env, napi_callback_info info)
{
    napi_value argv[1] = {nullptr};
    if (!getArgs(env, info, 1, argv)) {
        return nullptr;
    }
    Instance *inst = lookup(env, argv[0]);
    return makeString(env, inst == nullptr ? "[]" : takeString(motu_engine_list_themes(inst->engine)));
}

/** setTheme(handle, themeId, dark: boolean): number */
napi_value SetTheme(napi_env env, napi_callback_info info)
{
    napi_value argv[3] = {nullptr};
    if (!getArgs(env, info, 3, argv)) {
        return nullptr;
    }
    Instance *inst = lookup(env, argv[0]);
    if (inst == nullptr) {
        return makeInt(env, -3);
    }
    bool dark = false;
    napi_get_value_bool(env, argv[2], &dark);
    const int32_t r = motu_engine_set_theme(inst->engine, toString(env, argv[1]).c_str(), dark ? 1 : 0);
    present(inst);
    return makeInt(env, r);
}

/** backendInfo(): string */
napi_value BackendInfo(napi_env env, napi_callback_info info)
{
#if MOTU_USE_RUST_CORE
    const char *backend = "rust";
#else
    const char *backend = "stub";
#endif
#ifdef MOTU_ENABLE_EGL
    const char *path = "cpu+egl";
#else
    const char *path = "cpu";
#endif
    return makeString(env, std::string("{\"engine\":\"") + backend + "\",\"render\":\"" + path + "\"}");
}

}  // namespace

EXTERN_C_START
static napi_value Init(napi_env env, napi_value exports)
{
    napi_property_descriptor desc[] = {
        {"engineNew", nullptr, EngineNew, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"engineFree", nullptr, EngineFree, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"openNote", nullptr, OpenNote, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"newMapNote", nullptr, NewMapNote, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"applyCommand", nullptr, ApplyCommand, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"applyCommands", nullptr, ApplyCommands, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"hitTest", nullptr, HitTest, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"getStateJson", nullptr, GetStateJson, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"lastError", nullptr, LastError, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"attachSurface", nullptr, AttachSurface, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"resize", nullptr, Resize, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"detachSurface", nullptr, DetachSurface, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"requestRender", nullptr, RequestRender, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"listTemplates", nullptr, ListTemplates, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"newMapFromTemplate", nullptr, NewMapFromTemplate, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"listThemes", nullptr, ListThemes, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"setTheme", nullptr, SetTheme, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"backendInfo", nullptr, BackendInfo, nullptr, nullptr, nullptr, napi_default, nullptr},
    };
    napi_define_properties(env, exports, sizeof(desc) / sizeof(desc[0]), desc);
    return exports;
}
EXTERN_C_END

static napi_module g_motuModule = {
    .nm_version = 1,
    .nm_flags = 0,
    .nm_filename = nullptr,
    .nm_register_func = Init,
    .nm_modname = "motu_native",
    .nm_priv = nullptr,
    .reserved = {0},
};

extern "C" __attribute__((constructor)) void RegisterMotuNativeModule(void) { napi_module_register(&g_motuModule); }
