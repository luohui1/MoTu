/*
 * libmotu_native.so 的 ArkTS 类型声明（实现见 ../../napi_init.cpp）。
 * 依据：https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/napi-guidelines
 *
 * 句柄是 C++ 侧注册表里的整数 id（不是裸指针），0 表示创建失败。
 * 命令 JSON 的格式见 apps/harmony/native/命令协议.md；坐标为 vp（逻辑像素），Surface 尺寸为物理像素。
 * 返回码：0 成功，<0 失败（-3 参数 / 句柄无效，-4 找不到，-100 内部错误）。
 */

/** 创建引擎；assetsRoot 为沙盒里的素材目录（filesDir/motu-assets），可为空串 */
export const engineNew: (assetsRoot: string) => number;

/** 释放引擎实例（会先解除绑定的 Surface） */
export const engineFree: (handle: number) => void;

/** 打开 / 新建笔记数据文件（Rust 引擎为 SQLite；C++ 桩会另存 <path>.stub.json） */
export const openNote: (handle: number, path: string) => number;

/** 新建空白导图（根节点为 title） */
export const newMapNote: (handle: number, title: string) => number;

/** 下发一条命令，返回引擎结果 JSON（{"ok":true} / {"ok":false,"error":...}） */
export const applyCommand: (handle: number, json: string) => string;

/** 逐条下发多条命令、最后只渲染一帧；返回成功条数（触摸一帧内的多个事件用这个） */
export const applyCommands: (handle: number, cmds: string[]) => number;

/** 命中测试（vp 坐标）；命中返回节点 id，否则空串 */
export const hitTest: (handle: number, x: number, y: number) => string;

/** 引擎状态快照 JSON */
export const getStateJson: (handle: number) => string;

/** 最近一次错误；无错误为空串 */
export const lastError: (handle: number) => string;

/** 绑定 XComponent 的 Surface（surfaceId 来自 XComponentController.getXComponentSurfaceId()） */
export const attachSurface: (handle: number, surfaceId: string, widthPx: number, heightPx: number,
  scale: number) => number;

/** Surface 尺寸变化（物理像素） */
export const resize: (handle: number, widthPx: number, heightPx: number, scale: number) => void;

/** 解除 Surface 绑定（onSurfaceDestroyed 时调用） */
export const detachSurface: (handle: number) => void;

/** 立即重绘一帧（apply 系列调用后会自动重绘，一般不需要） */
export const requestRender: (handle: number) => void;

/** 导图模板列表 JSON：[{"id","name","category","description","layout"}] */
export const listTemplates: (handle: number) => string;

/** 从模板新建导图；title 为空串时用模板根节点标题 */
export const newMapFromTemplate: (handle: number, templateId: string, title: string) => number;

/** 导图主题列表 JSON：[{"id","name","description"}] */
export const listThemes: (handle: number) => string;

/** 切换导图主题（dark = 深色变体） */
export const setTheme: (handle: number, themeId: string, dark: boolean) => number;

/** 编译进来的后端：{"engine":"rust"|"stub","render":"cpu"|"cpu+egl"} */
export const backendInfo: () => string;
