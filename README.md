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
| `文档/04-页面与功能设计.md` | 鸿蒙端页面与功能设计：笔记本 / 文件夹 / 标签组织模型与数据表、首页与各子页面、编辑页外壳、公式（MathJax 渲染、符号面板、端侧 Pix2Text 手写识别）、插入图片 / 视频 / 录音转写 / 文件 / 网页、流畅性指标与规则、待核实清单、排期 | v0.1 草案 |
| `文档/05-导图交互设计.md` | 导图交互模型：Visio 式卡片画布，连接点手动拉曲线（层级线 / 关系线）、自由移动 + 网格吸附 + 参考线、容器、笔的分工、数据模型；取代"树 + 自动布局"默认机制 | v0.1 草案 |
| `文档/06-第二轮迭代计划.md` | 第一轮盘点（已做 / 占位）与第二轮清单：手写收尾、富文本页、搜索 / 标签 / 导出、导图补齐、UI 收口；第三轮放画布 / 学习集 / 录音 / 复习；分派建议 | v0.1 草案 |
| `文档/07-打磨清单.md` | 真机截图逐张盘点的乱与不统一（顶栏两套、新建入口四个、工具栏跳动、笔栏两套、按钮四种、开发项外露…）、十条统一规则 R1–R10、逐页改法、验收与分派 | v0.1 |
| `设计/style-guide.html` | 可在浏览器打开的样式指南与三端界面样稿，支持深浅色 | v0.1 |

## Web 端构建与在线预览（`apps/web/`）

Web 端完整复用根目录 `素材/` 的全部导图主题、模板、手写纸张与封面插画，采用 IndexedDB 本地持久化，并支持导出 2x 高清 PNG 与 JSON 备份：

```powershell
cd apps/web
npm install
npm run dev     # 自动同步素材并启动本地开发服务器 http://127.0.0.1:5173
```

构建生产静态包：

```powershell
cd apps/web
npm run build   # 产出 apps/web/dist/
```

推送 `master` 分支时，GitHub Actions（[.github/workflows/deploy-web.yml](.github/workflows/deploy-web.yml)）会自动构建并发布到 GitHub Pages。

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

第一轮（首页组织、Pen Kit 手写页、导图卡片画布、公式、笔刷）已合入 master（2026-11-05）。**2026-11-06 决定：产品只做手写笔记 + 思维导图，富文本彻底不做**（画布 / 学习集 / PDF 暂不出现在新建流程）。第二轮按 `文档/06-第二轮迭代计划.md`：手写收尾、搜索 / 标签 / 导出（已合入）、UI 收口（已合入）、导图补齐。
