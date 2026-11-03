// libmotu_native.so NAPI 入口（骨架版，第 5 项替换为完整实现）
// 依据：https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/napi-guidelines
#include "napi/native_api.h"

EXTERN_C_START
static napi_value Init(napi_env env, napi_value exports)
{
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

extern "C" __attribute__((constructor)) void RegisterMotuNativeModule(void)
{
    napi_module_register(&g_motuModule);
}
