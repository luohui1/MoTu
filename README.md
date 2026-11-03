# 墨图（MoTu）· 跨平台笔记软件

> 代号临时。纯血鸿蒙（平板 / 电脑 / 手机）的结构化阅读学习工具：PDF 摘录 ↔ 思维导图 ↔ 笔记双向联动，手写、图形、公式一体，沿导图复习。
>
> **2026-11-03 决定：当前阶段只做鸿蒙端，不考虑 Windows。** 鸿蒙端全部走华为官方成熟方案（Pen Kit 手写、ArkGraphics 2D Native Drawing、系统组件与 ArkUI 高级组件库、SymbolGlyph 图标、ohpm 社区库）。Rust 共享引擎（分支 `claude/core-engine-766f8f`）与 Windows 外壳（分支 `claude/win-shell-df5429`）暂停，保留分支备用。

## 目录

| 路径 | 内容 | 状态 |
|---|---|---|
| `调研/00-调研总报告.md` | 竞品、市场、技术调研汇总（5 份分报告索引在文末） | 完成，部分"未核实"待真机核对 |
| `文档/01-PRD.md` | 产品需求：定位、用户、信息架构、功能清单（P0/P1/P2）、非功能、商业、里程碑 | v0.1 草案 |
| `文档/02-设计规范.md` | 清新液态玻璃风格：Token、材质配方、字体、布局、组件、平台差异 | v0.1 锁定 |
| `文档/03-技术架构.md` | 原生高性能路线：Rust 内容引擎（Skia / PDFium / 墨迹 / 公式 / 导图）+ ArkUI / WinUI 3 原生外壳；PoC 清单 | v0.1 草案 |
| `设计/style-guide.html` | 可在浏览器打开的样式指南与三端界面样稿，支持深浅色 | v0.1 |

## 鸿蒙外壳构建与运行

工程在 `apps/harmony/`（HarmonyOS NEXT，API 12+，Stage 模型，ArkTS + C++ NAPI），说明见 [apps/harmony/README.md](apps/harmony/README.md)。

1. 安装 DevEco Studio 5.0+（已验证 6.0.1，SDK API 21），装法见 [apps/harmony/环境搭建.md](apps/harmony/环境搭建.md)。
2. 构建（hvigor 不接受含中文的工程路径，脚本会先把工程镜像到 `D:\motu\harmony`，并在构建前把 `素材/` 同步进 `rawfile/motu-assets/`）：

   ```powershell
   pwsh -File apps\harmony\tools\build.ps1
   ```

   产物：`D:\motu\harmony\entry\build\default\outputs\default\entry-default-unsigned.hap`。
3. 真机（MatePad）：在 DevEco 打开镜像目录配置自动签名后运行，或 `hdc install -r <hap>`；开启开发者模式与 USB 调试的步骤见 `环境搭建.md` 第 6 节。
4. Previewer：打开 `entry/src/main/ets/pages/GalleryPage.ets`（控件陈列）或 `pages/Index.ets`（平板主布局），设备选 Tablet。
5. 内容引擎：默认编译 C++ 桩（示例导图 + 笔迹）；接入 Rust 引擎见 [apps/harmony/native/README.md](apps/harmony/native/README.md)，外壳与引擎的命令协议见 [apps/harmony/native/命令协议.md](apps/harmony/native/命令协议.md)（Windows 端遵守同一份）。

## 下一步

1. 确认产品名、团队规模与主语言（影响 `03-技术架构.md` 的分工）。
2. 按 `03-技术架构.md` 第 5 节顺序做技术验证（PoC），前三项通过后再开工程。
3. 真机核对调研中的"未核实"项（`调研/00-调研总报告.md` 第 9 节）。
4. 用 Figma / Pencil 把 `style-guide.html` 转成正式设计源文件与图标集。
