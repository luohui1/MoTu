/*
 * 导图 → PNG（06 计划 C3）：引擎离屏渲染整图（不是当前视口）。
 * NAPI exportPng(handle, path, scale, padding)：zoom = 1、四周留 padding（逻辑像素），scale 为物理倍率，单边超过 8192 像素按比例缩小；
 * 卡片 / 连线 / 容器 / 笔迹都画，选中框、把手、缩略图、网格点不画；屏幕上的视口不变。实现见 cpp/stub/stub_engine.cpp motu_engine_export_png。
 */
import nativeEngine from 'libmotu_native.so';

/** 返回 0 成功，<0 失败（-3 参数 / 不是导图，-4 空导图，-5 写文件失败，-100 内存不够；详情 nativeEngine.lastError(handle)） */
export function renderMapPng(handle: number, path: string, scale: number, padding: number): number {
  if (handle === 0 || path.length === 0 || scale <= 0 || padding < 0) {
    return -3;
  }
  return nativeEngine.exportPng(handle, path, scale, padding);
}

/** 引擎离屏渲染是否可用（设置页“关于”与导出菜单据此提示） */
export function mapPngAvailable(): boolean {
  return true;
}
