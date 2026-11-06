// hilog 封装：domain 0xA0F0，tag "MoTu"（与 ArkTS common/Log.ets 一致）。
// 依据：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/capi-log-h
#ifndef MOTU_LOG_H
#define MOTU_LOG_H

#include <hilog/log.h>

#undef LOG_DOMAIN
#undef LOG_TAG
#define LOG_DOMAIN 0xA0F0
#define LOG_TAG "MoTu"

#define LOGI(...) OH_LOG_Print(LOG_APP, LOG_INFO, LOG_DOMAIN, LOG_TAG, __VA_ARGS__)
#define LOGW(...) OH_LOG_Print(LOG_APP, LOG_WARN, LOG_DOMAIN, LOG_TAG, __VA_ARGS__)
#define LOGE(...) OH_LOG_Print(LOG_APP, LOG_ERROR, LOG_DOMAIN, LOG_TAG, __VA_ARGS__)

#endif  // MOTU_LOG_H
