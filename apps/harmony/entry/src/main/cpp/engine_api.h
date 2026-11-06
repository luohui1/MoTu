// 墨图内容引擎 C ABI（外壳侧声明）
//
// 来源：引擎会话的接口草案（共享笔记 core-ffi-draft.md，最终以 core/ffi/motu.h 为准）+ 素材接口约定（素材/README.md）。
// 引擎产物接入后，若 third_party/motu_core/include/motu_engine.h 存在，CMake 会改用那份头文件（宏 MOTU_HAS_CORE_HEADER），
// 本文件只作为桩与外壳的共同约定；两者不一致时以引擎头文件为准并同步修改这里和 native/命令协议.md。
//
// 约定：
//   - 字符串一律 UTF-8；引擎返回的 char* 用 motu_string_free 释放；
//   - 坐标为视图逻辑像素（鸿蒙 vp / Windows DIP），render_rgba 的 width/height 为物理像素；
//   - 同一 MotuEngine* 非线程安全，外壳在 UI 线程串行调用。
#ifndef MOTU_ENGINE_API_H
#define MOTU_ENGINE_API_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef struct MotuEngine MotuEngine;

/** 创建引擎。assets_root：素材目录（motu-assets）的绝对路径，引擎从中读取模板 / 主题 / 纸张 / 图形；可为 NULL（用内置默认） */
MotuEngine *motu_engine_new(const char *assets_root_utf8);
void motu_engine_free(MotuEngine *e);

/** 打开 / 新建一个 SQLite 学习集文件，载入第一张导图（没有就新建）。0 = 成功，<0 失败（motu_engine_last_error） */
int32_t motu_engine_open_map_note(MotuEngine *e, const char *path_utf8);
/** 内存中新建一张空白导图（只有根节点） */
int32_t motu_engine_new_map_note(MotuEngine *e, const char *title_utf8);

/** 命令（见 native/命令协议.md），返回 JSON：{"ok":true,...} / {"ok":false,"error":"..."} */
char *motu_engine_apply_json_command(MotuEngine *e, const char *json_utf8);

/** 整帧 CPU 栅格化：预乘 BGRA8，stride = width*4，out_len >= width*height*4。0 = 成功 */
int32_t motu_engine_render_rgba(MotuEngine *e, uint32_t width, uint32_t height, float scale, uint8_t *out_buf,
                                size_t out_len);

/**
 * 导图整图导出 PNG（不是视口）：zoom = 1、四周留 padding（逻辑像素），scale 为物理倍率（单边超过 8192 像素按比例缩小）；
 * 离屏画卡片 / 连线 / 容器 / 笔迹，不画选中框、把手、缩略图、网格点；屏幕上的视口不变。0 = 成功，<0 失败（错误见 last_error）
 */
int32_t motu_engine_export_png(MotuEngine *e, const char *path_utf8, float scale, float padding);

/**
 * 低清底图（07 打磨清单 M1）：以当前视口中心为中心、覆盖 cover 倍视口宽高的离屏画面，width × height 像素（scale 为它的 vp → px），
 * 不画选中框 / 把手 / 缩略图；屏幕上的视口不变。实际用的 zoom / pan（逻辑像素）写回 out_zoom / out_pan_x / out_pan_y。
 * 缩小 / 平移时 GPU 把它垫在清晰内容层下面，视口外不露空白。只有导图有（其他返回 -5）；还没画过第一帧返回 -4。
 */
int32_t motu_engine_render_backdrop(MotuEngine *e, uint32_t width, uint32_t height, float scale, float cover,
                                    uint8_t *out_buf, size_t out_len, float *out_zoom, float *out_pan_x, float *out_pan_y);

/** 命中测试（逻辑像素）：命中返回节点 id，否则 NULL */
char *motu_engine_hit_test(MotuEngine *e, float x, float y);
/** 状态快照 JSON：节点列表、选中、视口、can_undo / can_redo */
char *motu_engine_get_state_json(MotuEngine *e);
/** 最近一次错误；无错误返回 NULL */
char *motu_engine_last_error(MotuEngine *e);
void motu_string_free(char *s);

// ---------- 素材接口（素材/README.md；协议第 9 节） ----------

/** 导图模板列表 JSON 数组：[{"id","name","category","description","layout"}]，按 category 分组由外壳处理 */
char *motu_engine_list_templates(MotuEngine *e);
/** 从模板新建导图；title 为空时用模板根节点标题。0 = 成功 */
int32_t motu_engine_new_map_from_template(MotuEngine *e, const char *template_id, const char *title_utf8);
/** 导图主题列表 JSON 数组：[{"id","name","description"}] */
char *motu_engine_list_themes(MotuEngine *e);
/** 切换主题；dark != 0 用 dark 变体。0 = 成功 */
int32_t motu_engine_set_theme(MotuEngine *e, const char *theme_id, int32_t dark);

/**
 * 提议：外壳交给引擎一张渲染好的图（导图卡片里的公式，外壳用 MathJax 渲染）。
 * key 与卡片的 formula_key 对应；rgba 为预乘 RGBA8，len >= width*height*4；同 key 再传则覆盖。0 = 成功
 */
int32_t motu_engine_set_image(MotuEngine *e, const char *key_utf8, const uint8_t *rgba, size_t len, uint32_t width,
                              uint32_t height);

#ifdef __cplusplus
}
#endif

#endif  // MOTU_ENGINE_API_H
