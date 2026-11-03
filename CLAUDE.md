# 墨图（MoTu）项目规则

所有回答、注释、提交信息用中文。

## 当前阶段（2026-11-03 起）
- **只做鸿蒙端**（HarmonyOS NEXT，本机 SDK API 21 / 6.0.1），不考虑 Windows；Rust 引擎与 Windows 外壳分支已暂停。
- **优先级：1. 手写手感 2. UI 观感 3. 其他功能。**
- **全部走华为官方最成熟方案，不自造轮子**：手写用 Pen Kit `HandwriteComponent`；导图 / 画布绘图用 ArkGraphics 2D Native Drawing（`OH_Drawing_*`）；图标用系统 `SymbolGlyph`；界面用 ArkUI 系统组件 + 高级组件库（`@kit.ArkUI` 的 `SegmentButton`、`Chip`、`ToolBar`、`TreeView`、`Dialog`、`Popup`、`SplitLayout`）+ `Navigation` / `SideBarContainer` / `Tabs` / `bindSheet` / `bindMenu`；玻璃用 `backgroundBlurStyle`；存储用 `relationalStore`；社区库走 ohpm（Apache/MIT）。
- 书写时界面不得变灰、变淡、闪动。
- 素材库 `素材/` 是模板 / 主题 / 纸张 / 图形的唯一来源，用 `apps/harmony/tools/sync-assets` 同步，不复制副本。

## 原创图片素材
- 需要原创视觉素材时（应用图标、空状态 / 引导插画、启动页、纸张纹理、模板封面缩略图、宣传图），用 **async-imagegen MCP** 生成：`mcp__async-imagegen__async_imagegen_spawn` 提交任务（`output_dir` 指到项目 `images/`），再用 `async_imagegen_status` / `async_imagegen_wait` 取结果；子会话和子代理都可以直接用。
- 风格提示词要带上设计规范的关键词：清新、高亮度低饱和底色、强调色 #2F80ED、圆角、留白、无文字；深浅色各出一版。
- 生成结果经挑选后移入 `素材/图片/<用途>/`，在该目录 `LICENSES.md` 标"AI 生成，原创"，再由 `sync-assets` 同步进鸿蒙工程；不直接把生成文件塞进 `resources/`。
- 图标类仍优先 `SymbolGlyph`，生图只做图标做不了的插画类素材。

## 查文档
- 写任何鸿蒙 API 前先用 context7 查：`mcp__context7__query-docs`，库 ID `/websites/developer_huawei_consumer_cn_doc_harmonyos-references`（官方参考，7 万+ 片段）；示例代码查 `/linganmin/harmonyos_samples`；ArkUI 细节查 `/pei0912/arkui_docs`。查不到再 WebFetch developer.huawei.com。
- 本机 SDK 声明文件可直接读，以此为准核对签名（根 `D:\APPS\DevEco Studio\sdk\default`）：Pen Kit 在 `hms\ets\kits\@kit.Penkit.d.ts` 与 `hms\ets\api\`；系统组件在 `openharmony\ets\component\`；高级组件在 `openharmony\ets\api\@ohos.arkui.advanced.*.d.ets`；C 头文件在 `openharmony\native\sysroot\usr\include\`。细则见 skill `harmony-dev`。

## 构建与自测（必须）
- 工具链：`D:\APPS\DevEco Studio`；`hvigorw.bat` 在 `tools\hvigor\bin`，`ohpm.bat` 在 `tools\ohpm\bin`，`node.exe` 在 `tools\node`，`hdc.exe` 在 `sdk\default\openharmony\toolchains`。环境变量 `DEVECO_SDK_HOME=D:\APPS\DevEco Studio\sdk`、`NODE_HOME=D:\APPS\DevEco Studio\tools\node`。
- hvigor 拒绝含中文的路径：用 `apps/harmony/tools/build.ps1` 镜像到 `D:\motu\harmony` 再编译。
- 真机通过 hdc 连接（`hdc list targets`）。每轮改动必须：装机 → `uitest uiInput` 模拟操作 → `snapshot_display` 截图存 `apps/harmony/screenshots/` → `hidumper -s RenderService -a fps` 或 SmartPerf 取帧率 → 与华为笔记同机对照。**没有截图和帧率数字不得宣称"流畅 / 完成"。**
- ArkTS 自定义组件成员不得与通用属性同名（`size`、`width`、`height`、`enabled`、`toolbar`、`border`、`opacity`…）。
- `hvigorw assembleHap` 必须 0 错误 0 警告再提交。

## 目录
- `文档/`：PRD、设计规范、技术架构（以其中的"路线修订"为准）。
- `apps/harmony/`：鸿蒙工程；`环境搭建.md`、`手写方案.md`、`组件映射.md`。
- `素材/`：共用素材库，每目录有 `SCHEMA.md` 与 `LICENSES.md`。
- `调研/`：前期调研。
