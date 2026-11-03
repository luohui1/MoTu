/*
 * libmotu_native.so 的 ArkTS 类型声明（实现见 ../../napi_init.cpp）。
 * 依据：https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/napi-guidelines
 *
 * 句柄是 C++ 侧注册表里的整数 id（不是裸指针），0 表示无效。
 * 命令 JSON 的格式见 apps/harmony/native/命令协议.md。
 */

/** 新建引擎实例。kind：'map' | 'rich' | 'ink' | 'canvas' | 'studyset'；返回句柄，失败返回 0 */
export const engineNew: (kind: string, title: string) => number;

/** 释放引擎实例（会先解除绑定的 Surface） */
export const engineFree: (handle: number) => void;

/** 下发一条 JSON 命令；返回 0 成功，<0 失败（错误码见命令协议.md 第 6 节） */
export const applyCommand: (handle: number, json: string) => number;

/** 一次下发多条命令（JSON 数组字符串），减少跨语言调用次数；返回成功条数 */
export const applyCommands: (handle: number, jsonArray: string) => number;

/** 命中测试（视图像素坐标），返回 JSON，例如 {"kind":"node","id":"n3"} */
export const hitTest: (handle: number, x: number, y: number) => string;

/** 引擎状态快照 JSON（标题、可否撤销重做、选中节点等） */
export const getStateJson: (handle: number) => string;

/**
 * 绑定 XComponent 的 Surface。surfaceId 来自 XComponentController.getXComponentSurfaceId()（字符串形式的 uint64）。
 * width / height 为物理像素，scale 为 vp→px 倍率。返回 0 成功。
 */
export const attachSurface: (handle: number, surfaceId: string, width: number, height: number, scale: number) => number;

/** Surface 尺寸变化（物理像素） */
export const resize: (handle: number, width: number, height: number, scale: number) => void;

/** 解除 Surface 绑定（onSurfaceDestroyed 时调用） */
export const detachSurface: (handle: number) => void;

/** 请求重绘一帧（通常不需要手动调用，applyCommand 后会自动安排） */
export const requestRender: (handle: number) => void;

/** 当前编译进来的后端：'rust' | 'stub'；以及渲染路径：'cpu' | 'egl' */
export const backendInfo: () => string;
