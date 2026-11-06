// libmotu_native.so：ArkTS ↔ 内容引擎（Rust 静态库或 C++ 桩）的 NAPI 桥。
// 依据：
//   Node-API：https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/napi-guidelines
//   XComponent 原生接入（libraryname + OH_NATIVE_XCOMPONENT_OBJ）：
//     https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/napi-xcomponent-guidelines
//   线程安全函数 napi_create_threadsafe_function：https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/use-napi-thread-safety
//
// 同一个 .so 会被加载两次进入 Init：ArkTS `import` 时（导出函数），以及每个 XComponent（libraryname = motu_native）
// 创建时（exports 上带 __NATIVE_XCOMPONENT_OBJ__，据此注册原生触摸 / Surface 回调）。
//
// 视图绑定后（bindView）：触摸在 C 层处理、渲染走 GPU 线程、引擎调用走工作线程；ArkTS 的 applyCommand 改为
// "等排队命令做完再同步执行"，保证与笔迹 / 平移的顺序。未绑定视图时（模板目录实例等）直接同步调用引擎。
#include <ace/xcomponent/native_interface_xcomponent.h>

#include <map>
#include <memory>
#include <string>
#include <vector>

#include "napi/native_api.h"

#include "bridge/engine_instance.h"
#include "common/log.h"
#include "view/native_view.h"

using motu::EngineInstance;
using motu::NativeView;

namespace {

struct HandleEntry {
    std::shared_ptr<EngineInstance> inst;
    std::weak_ptr<NativeView> view;
};

std::map<int32_t, HandleEntry> g_handles;
int32_t g_nextHandle = 1;

struct Listener {
    napi_threadsafe_function tsfn = nullptr;
};
std::map<std::string, Listener> g_listeners;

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

HandleEntry *lookup(napi_env env, napi_value handle)
{
    auto it = g_handles.find(toInt(env, handle));
    return it == g_handles.end() ? nullptr : &it->second;
}

/** 命令入口：有绑定视图走视图（排队保序 + 异步重绘），否则直接同步调用引擎 */
std::string applyJson(HandleEntry *h, const std::string &json)
{
    if (auto v = h->view.lock()) {
        if (v->bound()) {
            return v->applySync(json);
        }
    }
    std::lock_guard<std::mutex> lk(h->inst->mu);
    return h->inst->apply(json);
}

/** 未绑定视图时的同步重绘（目录实例无 Surface，什么也不做） */
void refresh(HandleEntry *h)
{
    if (auto v = h->view.lock()) {
        if (v->bound()) {
            v->applySync("{\"cmd\":\"noop\"}");
        }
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
    HandleEntry entry;
    entry.inst = std::make_shared<EngineInstance>();
    entry.inst->engine = e;
    const int32_t h = g_nextHandle++;
    g_handles[h] = entry;
    LOGI("engineNew handle=%{public}d assets=%{public}s", h, assets.c_str());
    return makeInt(env, h);
}

/** engineFree(handle) */
napi_value EngineFree(napi_env env, napi_callback_info info)
{
    napi_value argv[1] = {nullptr};
    if (getArgs(env, info, 1, argv)) {
        auto it = g_handles.find(toInt(env, argv[0]));
        if (it != g_handles.end()) {
            if (auto v = it->second.view.lock()) {
                v->unbind();
            }
            g_handles.erase(it);
        }
    }
    return undefinedValue(env);
}

/** openNote(handle, path): number */
napi_value OpenNote(napi_env env, napi_callback_info info)
{
    napi_value argv[2] = {nullptr};
    if (!getArgs(env, info, 2, argv)) {
        return nullptr;
    }
    HandleEntry *h = lookup(env, argv[0]);
    if (h == nullptr) {
        return makeInt(env, -3);
    }
    int32_t r = 0;
    {
        std::lock_guard<std::mutex> lk(h->inst->mu);
        r = motu_engine_open_map_note(h->inst->engine, toString(env, argv[1]).c_str());
    }
    refresh(h);
    return makeInt(env, r);
}

/** newMapNote(handle, title): number */
napi_value NewMapNote(napi_env env, napi_callback_info info)
{
    napi_value argv[2] = {nullptr};
    if (!getArgs(env, info, 2, argv)) {
        return nullptr;
    }
    HandleEntry *h = lookup(env, argv[0]);
    if (h == nullptr) {
        return makeInt(env, -3);
    }
    int32_t r = 0;
    {
        std::lock_guard<std::mutex> lk(h->inst->mu);
        r = motu_engine_new_map_note(h->inst->engine, toString(env, argv[1]).c_str());
    }
    refresh(h);
    return makeInt(env, r);
}

/** applyCommand(handle, json): string */
napi_value ApplyCommand(napi_env env, napi_callback_info info)
{
    napi_value argv[2] = {nullptr};
    if (!getArgs(env, info, 2, argv)) {
        return nullptr;
    }
    HandleEntry *h = lookup(env, argv[0]);
    if (h == nullptr) {
        return makeString(env, "{\"ok\":false,\"error\":\"bad handle\",\"code\":-3}");
    }
    return makeString(env, applyJson(h, toString(env, argv[1])));
}

/** applyCommands(handle, cmds: string[]): number —— 返回成功条数 */
napi_value ApplyCommands(napi_env env, napi_callback_info info)
{
    napi_value argv[2] = {nullptr};
    if (!getArgs(env, info, 2, argv)) {
        return nullptr;
    }
    HandleEntry *h = lookup(env, argv[0]);
    if (h == nullptr) {
        return makeInt(env, 0);
    }
    uint32_t n = 0;
    napi_get_array_length(env, argv[1], &n);
    int32_t okCount = 0;
    for (uint32_t i = 0; i < n; ++i) {
        napi_value item = nullptr;
        napi_get_element(env, argv[1], i, &item);
        if (applyJson(h, toString(env, item)).find("\"ok\":true") != std::string::npos) {
            ++okCount;
        }
    }
    return makeInt(env, okCount);
}

/** hitTest(handle, x, y): string */
napi_value HitTest(napi_env env, napi_callback_info info)
{
    napi_value argv[3] = {nullptr};
    if (!getArgs(env, info, 3, argv)) {
        return nullptr;
    }
    HandleEntry *h = lookup(env, argv[0]);
    if (h == nullptr) {
        return makeString(env, "");
    }
    std::lock_guard<std::mutex> lk(h->inst->mu);
    return makeString(env, EngineInstance::take(motu_engine_hit_test(h->inst->engine,
                                                                     static_cast<float>(toDouble(env, argv[1])),
                                                                     static_cast<float>(toDouble(env, argv[2])))));
}

/** getStateJson(handle): string */
napi_value GetStateJson(napi_env env, napi_callback_info info)
{
    napi_value argv[1] = {nullptr};
    if (!getArgs(env, info, 1, argv)) {
        return nullptr;
    }
    HandleEntry *h = lookup(env, argv[0]);
    if (h == nullptr) {
        return makeString(env, "{}");
    }
    std::lock_guard<std::mutex> lk(h->inst->mu);
    return makeString(env, h->inst->state());
}

/** lastError(handle): string */
napi_value LastError(napi_env env, napi_callback_info info)
{
    napi_value argv[1] = {nullptr};
    if (!getArgs(env, info, 1, argv)) {
        return nullptr;
    }
    HandleEntry *h = lookup(env, argv[0]);
    if (h == nullptr) {
        return makeString(env, "bad handle");
    }
    std::lock_guard<std::mutex> lk(h->inst->mu);
    return makeString(env, EngineInstance::take(motu_engine_last_error(h->inst->engine)));
}

/** exportPng(handle, path, scale, padding): number —— 导图整图离屏渲染成 PNG（文档/06 C3） */
napi_value ExportPng(napi_env env, napi_callback_info info)
{
    napi_value argv[4] = {nullptr};
    if (!getArgs(env, info, 4, argv)) {
        return nullptr;
    }
    HandleEntry *h = lookup(env, argv[0]);
    if (h == nullptr) {
        return makeInt(env, -3);
    }
    const std::string path = toString(env, argv[1]);
    const float scale = static_cast<float>(toDouble(env, argv[2]));
    const float padding = static_cast<float>(toDouble(env, argv[3]));
    int32_t r = 0;
    {
        std::lock_guard<std::mutex> lk(h->inst->mu);
        r = motu_engine_export_png(h->inst->engine, path.c_str(), scale, padding);
    }
    return makeInt(env, r);
}

/** bindView(handle, viewId, scale): number —— 把引擎接到某个 XComponent（id 相同） */
napi_value BindView(napi_env env, napi_callback_info info)
{
    napi_value argv[3] = {nullptr};
    if (!getArgs(env, info, 3, argv)) {
        return nullptr;
    }
    HandleEntry *h = lookup(env, argv[0]);
    if (h == nullptr) {
        return makeInt(env, -3);
    }
    auto view = NativeView::get(toString(env, argv[1]), true);
    view->bind(h->inst, static_cast<float>(toDouble(env, argv[2])));
    h->view = view;
    return makeInt(env, 0);
}

/** unbindView(viewId) */
napi_value UnbindView(napi_env env, napi_callback_info info)
{
    napi_value argv[1] = {nullptr};
    if (!getArgs(env, info, 1, argv)) {
        return nullptr;
    }
    const std::string id = toString(env, argv[0]);
    NativeView::remove(id);  // 解绑并从注册表删除（XComponent 随 EngineView 一起销毁）
    auto it = g_listeners.find(id);
    if (it != g_listeners.end()) {
        if (it->second.tsfn != nullptr) {
            napi_release_threadsafe_function(it->second.tsfn, napi_tsfn_release);
        }
        g_listeners.erase(it);
    }
    return undefinedValue(env);
}

void CallJs(napi_env env, napi_value jsCb, void *context, void *data)
{
    auto *payload = static_cast<std::string *>(data);
    if (env != nullptr && jsCb != nullptr && payload != nullptr) {
        napi_value arg = makeString(env, *payload);
        napi_value undef = undefinedValue(env);
        napi_call_function(env, undef, jsCb, 1, &arg, nullptr);
    }
    delete payload;
}

/** setViewListener(viewId, cb: (json: string) => void)：原生事件（writing / edit / state / render）回调到 ArkTS */
napi_value SetViewListener(napi_env env, napi_callback_info info)
{
    napi_value argv[2] = {nullptr};
    if (!getArgs(env, info, 2, argv)) {
        return nullptr;
    }
    const std::string id = toString(env, argv[0]);
    napi_value name = makeString(env, "motuViewListener");
    napi_threadsafe_function tsfn = nullptr;
    if (napi_create_threadsafe_function(env, argv[1], nullptr, name, 0, 1, nullptr, nullptr, nullptr, CallJs, &tsfn) !=
        napi_ok) {
        return makeInt(env, -100);
    }
    auto &l = g_listeners[id];
    if (l.tsfn != nullptr) {
        napi_release_threadsafe_function(l.tsfn, napi_tsfn_release);
    }
    l.tsfn = tsfn;
    auto view = NativeView::get(id, true);
    view->setEmitter([tsfn](const std::string &json) {
        napi_call_threadsafe_function(tsfn, new std::string(json), napi_tsfn_nonblocking);
    });
    return makeInt(env, 0);
}

/** nodeRect(handle, nodeId): string —— {"id","title","rect":[x,y,w,h]}（逻辑像素），找不到为空串 */
napi_value NodeRect(napi_env env, napi_callback_info info)
{
    napi_value argv[2] = {nullptr};
    if (!getArgs(env, info, 2, argv)) {
        return nullptr;
    }
    HandleEntry *h = lookup(env, argv[0]);
    if (h == nullptr) {
        return makeString(env, "");
    }
    if (auto v = h->view.lock()) {
        if (v->bound()) {
            return makeString(env, v->nodeRect(toString(env, argv[1])));
        }
    }
    return makeString(env, "");
}

/** renderStats(viewId): string */
napi_value RenderStatsFn(napi_env env, napi_callback_info info)
{
    napi_value argv[1] = {nullptr};
    if (!getArgs(env, info, 1, argv)) {
        return nullptr;
    }
    auto v = NativeView::get(toString(env, argv[0]), false);
    if (!v) {
        return makeString(env, "{}");
    }
    const motu::RenderStats s = v->stats();
    char buf[320];
    snprintf(buf, sizeof(buf),
             "{\"gpu\":%s,\"fps\":%.1f,\"frameAvgMs\":%.2f,\"frameMaxMs\":%.2f,\"inputLatencyAvgMs\":%.2f,"
             "\"inputLatencyMaxMs\":%.2f,\"uploadMaxMs\":%.2f,\"frames\":%llu}",
             s.gpu ? "true" : "false", s.fps, s.frameAvgMs, s.frameMaxMs, s.inputLatencyAvgMs, s.inputLatencyMaxMs,
             s.uploadMaxMs, static_cast<unsigned long long>(s.frames));
    return makeString(env, buf);
}

/** listTemplates(handle): string */
napi_value ListTemplates(napi_env env, napi_callback_info info)
{
    napi_value argv[1] = {nullptr};
    if (!getArgs(env, info, 1, argv)) {
        return nullptr;
    }
    HandleEntry *h = lookup(env, argv[0]);
    if (h == nullptr) {
        return makeString(env, "[]");
    }
    std::lock_guard<std::mutex> lk(h->inst->mu);
    return makeString(env, EngineInstance::take(motu_engine_list_templates(h->inst->engine)));
}

/** newMapFromTemplate(handle, templateId, title): number */
napi_value NewMapFromTemplate(napi_env env, napi_callback_info info)
{
    napi_value argv[3] = {nullptr};
    if (!getArgs(env, info, 3, argv)) {
        return nullptr;
    }
    HandleEntry *h = lookup(env, argv[0]);
    if (h == nullptr) {
        return makeInt(env, -3);
    }
    int32_t r = 0;
    {
        std::lock_guard<std::mutex> lk(h->inst->mu);
        r = motu_engine_new_map_from_template(h->inst->engine, toString(env, argv[1]).c_str(),
                                              toString(env, argv[2]).c_str());
    }
    refresh(h);
    return makeInt(env, r);
}

/** listThemes(handle): string */
napi_value ListThemes(napi_env env, napi_callback_info info)
{
    napi_value argv[1] = {nullptr};
    if (!getArgs(env, info, 1, argv)) {
        return nullptr;
    }
    HandleEntry *h = lookup(env, argv[0]);
    if (h == nullptr) {
        return makeString(env, "[]");
    }
    std::lock_guard<std::mutex> lk(h->inst->mu);
    return makeString(env, EngineInstance::take(motu_engine_list_themes(h->inst->engine)));
}

/** setTheme(handle, themeId, dark): number */
napi_value SetTheme(napi_env env, napi_callback_info info)
{
    napi_value argv[3] = {nullptr};
    if (!getArgs(env, info, 3, argv)) {
        return nullptr;
    }
    HandleEntry *h = lookup(env, argv[0]);
    if (h == nullptr) {
        return makeInt(env, -3);
    }
    bool dark = false;
    napi_get_value_bool(env, argv[2], &dark);
    int32_t r = 0;
    {
        std::lock_guard<std::mutex> lk(h->inst->mu);
        r = motu_engine_set_theme(h->inst->engine, toString(env, argv[1]).c_str(), dark ? 1 : 0);
    }
    refresh(h);
    return makeInt(env, r);
}

/** setImage(handle, key, rgba: ArrayBuffer, width, height): number —— 外壳渲染的公式图交给引擎 */
napi_value SetImage(napi_env env, napi_callback_info info)
{
    napi_value argv[5] = {nullptr};
    if (!getArgs(env, info, 5, argv)) {
        return nullptr;
    }
    HandleEntry *h = lookup(env, argv[0]);
    if (h == nullptr) {
        return makeInt(env, -3);
    }
    void *data = nullptr;
    size_t len = 0;
    if (napi_get_arraybuffer_info(env, argv[2], &data, &len) != napi_ok || data == nullptr) {
        return makeInt(env, -3);
    }
    const int32_t w = toInt(env, argv[3]), hgt = toInt(env, argv[4]);
    if (w <= 0 || hgt <= 0) {
        return makeInt(env, -3);
    }
    int32_t r = 0;
    {
        std::lock_guard<std::mutex> lk(h->inst->mu);
        r = motu_engine_set_image(h->inst->engine, toString(env, argv[1]).c_str(), static_cast<const uint8_t *>(data), len,
                                  static_cast<uint32_t>(w), static_cast<uint32_t>(hgt));
    }
    refresh(h);
    return makeInt(env, r);
}

/** requestRender(handle) */
napi_value RequestRender(napi_env env, napi_callback_info info)
{
    napi_value argv[1] = {nullptr};
    if (getArgs(env, info, 1, argv)) {
        if (HandleEntry *h = lookup(env, argv[0])) {
            refresh(h);
        }
    }
    return undefinedValue(env);
}

/** backendInfo(): string */
napi_value BackendInfo(napi_env env, napi_callback_info info)
{
#if MOTU_USE_RUST_CORE
    const char *backend = "rust";
#else
    const char *backend = "stub";
#endif
    return makeString(env, std::string("{\"engine\":\"") + backend + "\",\"render\":\"gpu|cpu\",\"input\":\"native\"}");
}

void registerXComponent(napi_env env, napi_value exports)
{
    napi_value exportInstance = nullptr;
    if (napi_get_named_property(env, exports, OH_NATIVE_XCOMPONENT_OBJ, &exportInstance) != napi_ok) {
        return;
    }
    OH_NativeXComponent *component = nullptr;
    if (napi_unwrap(env, exportInstance, reinterpret_cast<void **>(&component)) != napi_ok || component == nullptr) {
        return;  // 普通 import，不是 XComponent 加载
    }
    char id[OH_XCOMPONENT_ID_LEN_MAX + 1] = {0};
    uint64_t size = OH_XCOMPONENT_ID_LEN_MAX + 1;
    if (OH_NativeXComponent_GetXComponentId(component, id, &size) != OH_NATIVEXCOMPONENT_RESULT_SUCCESS) {
        return;
    }
    NativeView::registerComponent(id, component);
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
        {"bindView", nullptr, BindView, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"unbindView", nullptr, UnbindView, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"setViewListener", nullptr, SetViewListener, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"nodeRect", nullptr, NodeRect, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"renderStats", nullptr, RenderStatsFn, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"requestRender", nullptr, RequestRender, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"listTemplates", nullptr, ListTemplates, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"newMapFromTemplate", nullptr, NewMapFromTemplate, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"exportPng", nullptr, ExportPng, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"listThemes", nullptr, ListThemes, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"setTheme", nullptr, SetTheme, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"setImage", nullptr, SetImage, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"backendInfo", nullptr, BackendInfo, nullptr, nullptr, nullptr, napi_default, nullptr},
    };
    napi_define_properties(env, exports, sizeof(desc) / sizeof(desc[0]), desc);
    registerXComponent(env, exports);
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
