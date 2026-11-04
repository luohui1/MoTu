# 素材库约定（所有平台共用一份）

> 这是 Windows、鸿蒙和 Rust 引擎共同遵守的素材契约。素材只在这里维护一份，任何平台都不得自带另一套模板、主题、纸张、图形或图标。

## 1. 目录与消费方

| 目录 | 内容 | 格式 | 谁读取 | 怎么打包 |
|---|---|---|---|---|
| `导图模板/` | 导图结构模板 | JSON（见其 `SCHEMA.md`） | **引擎**（新建导图时实例化为 MapNote） | 原样复制 |
| `导图主题/` | 导图外观主题，含 light / dark 变体 | JSON（见其 `SCHEMA.md`） | **引擎**（渲染时读取，不允许在渲染代码里硬编码颜色） | 原样复制 |
| `笔记模板/` | 块式笔记模板 | JSON（见其 `SCHEMA.md`） | **引擎**（新建富文本笔记时实例化） | 原样复制 |
| `纸张/` | 手写纸张底纹 | SVG，可平铺，浅 / 深各一 | **引擎**（手写页背景） | 原样复制 |
| `图形库/` | 画布图形 | JSON + SVG path（见其 `SCHEMA.md`） | **引擎**（画布 / 导图上的图形） | 原样复制 |
| `图标/` | 界面图标（Lucide 精选 + 自绘工具图标） | SVG + `index.json` | **两端外壳** | Windows：脚本生成 XAML 路径资源；鸿蒙：直接作为 `rawfile` / `media` 使用 |
| `示例文档/` | 公版示例文本与 PDF 来源清单 | Markdown | 外壳（首次启动的示例内容） | 原样复制 |
| `公式/` | 公式编辑面板的符号分组（LaTeX 片段） | JSON（见其 `SCHEMA.md`） | **两端外壳**（公式编辑面板） | 原样复制 |
| `图片/` | 界面插画：首页书架的笔记本封面（AI 生成、原创） | WebP，`-light`（可选 `-dark`，见其 `SCHEMA.md`） | **外壳** | 鸿蒙：同步为 `resources/base|dark/media/il_<名>.webp`（不进 rawfile） |

## 2. 打包方式

- 构建时把整个 `素材/` 目录复制进应用包，目录名统一为 **`motu-assets`**：
  - Windows：`apps/windows/.../Assets/motu-assets/`（MSBuild `Content` 项，`CopyToOutputDirectory`）
  - 鸿蒙：`entry/src/main/resources/rawfile/motu-assets/`
- 外壳在创建引擎时把这个目录的绝对路径传给引擎（`motu_engine_new(assets_root)`），引擎负责解析所有 JSON / SVG。
- 用户自定义的模板 / 主题放在工作空间目录下同名子目录，引擎按"内置 → 用户"顺序合并，用户同名覆盖内置。

## 3. 格式通用规则

- 颜色：优先用八个语义色名 `rose amber lemon mint teal sky violet pink`，或 `文档/02-设计规范.md` 的 token 名；只有主题文件允许写十六进制。
- 尺寸：逻辑像素，PC 基准；平板 / 手机由引擎按平台系数放大。
- 字体：只写名称回退序列，不随素材分发字体文件。
- 文本：UTF-8，中文为主。
- 每个目录必须有 `SCHEMA.md`（格式）和 `LICENSES.md`（来源与许可证）；只接受 CC0 / CC-BY / MIT / ISC / OFL。
  例外：`图片/` 为 AI 生成的原创插画，`LICENSES.md` 标“AI 生成，原创”（CLAUDE.md“原创图片素材”）。
- 所有 JSON 必须通过 `python -I -c "import json,glob;[json.load(open(f,encoding='utf-8')) for f in glob.glob('素材/**/*.json',recursive=True)]"`。

## 4. 版本

素材库有自己的版本号，写在 `素材/VERSION`（语义化版本）。引擎读到不认识的大版本时降级为内置默认主题并提示。
