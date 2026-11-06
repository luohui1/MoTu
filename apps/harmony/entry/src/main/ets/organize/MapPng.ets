/*
 * 导图 → PNG（06 计划 C3）：引擎离屏渲染。
 * 需要 NAPI `exportPng(handle, path, scale, padding)`（已向 ohos-shell 会话提出，由它在 C++ 桩 / napi_init.cpp 里加）；
 * 接口落地前这里返回 -2，导出菜单里的 PNG / PDF 会提示“等引擎接口”。接口到了只改本文件。
 */

/** 返回 0 成功，<0 失败（-2 = 引擎还没有离屏渲染接口） */
export function renderMapPng(handle: number, path: string, scale: number, padding: number): number {
  if (handle === 0 || path.length === 0 || scale <= 0 || padding < 0) {
    return -3;
  }
  return -2;
}

/** 引擎离屏渲染是否可用（设置页“关于”与导出菜单据此提示） */
export function mapPngAvailable(): boolean {
  return false;
}
