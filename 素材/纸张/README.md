# 纸张底纹

矢量 SVG 纸张底纹，每种各有浅色（`-light`）与深色（`-dark`）两套，共 26 个文件，单文件均小于 10 KB。

## 颜色与设计规范 token 的对应

纸张 SVG 是素材契约中允许出现十六进制的例外，对应关系如下：

| SVG 颜色 | 用途 | 对应 token（`文档/02-设计规范.md`） |
|---|---|---|
| `#E2E8F0`（浅）| 主线条 | `line.subtle` |
| `#273049`（深）| 主线条 | `line.subtle` 的深色对应色（规范未单列，沿用任务指定值，待设计确认） |
| `#CBD5E1`（浅）/ `#364163`（深）| 强调结构线 | 规范中**没有**对应 token，为 `line.subtle` 的加深派生值，待设计确认后可并入 token |

## 约定

- 每个 SVG 都有 `viewBox`（毫米坐标）。单位为毫米：`width/height` 带 `mm` 单位，`viewBox` 以毫米为坐标。1 mm = 96/25.4 ≈ 3.7795 CSS px。
- **背景透明**：只画线条，纸色由引擎填充（浅色 `bg.canvas`，深色对应色）。这样同一底纹可叠加在任意纸色上。
- 颜色：浅色主线 `#E2E8F0`（`line.subtle`），深色主线 `#273049`；需要强调的结构线（康奈尔分栏、五线谱、格子外框、坐标纸 10 mm 大格、周计划外框）用稍深的 `#CBD5E1`（浅）/ `#364163`（深）。
- 线宽 0.08–0.4 mm，打印和屏幕均清晰。

## 清单与平铺尺寸

| 名称 | 文件 | 单元尺寸 / 用法 |
|---|---|---|
| 空白 | `blank-light.svg` / `blank-dark.svg` | 10x10mm (无内容) |
| 横线 7mm | `ruled-7mm-light.svg` / `ruled-7mm-dark.svg` | 7x7mm |
| 横线 8mm | `ruled-8mm-light.svg` / `ruled-8mm-dark.svg` | 8x8mm |
| 方格 5mm | `grid-5mm-light.svg` / `grid-5mm-dark.svg` | 5x5mm |
| 点阵 5mm | `dots-5mm-light.svg` / `dots-5mm-dark.svg` | 5x5mm |
| 康奈尔(左栏+底栏) | `cornell-light.svg` / `cornell-dark.svg` | 210x297mm (A4 整页,不平铺) |
| 五线谱 | `staff-light.svg` / `staff-dark.svg` | 210x24mm (纵向平铺) |
| 田字格 | `tianzige-light.svg` / `tianzige-dark.svg` | 20x20mm |
| 米字格 | `mizige-light.svg` / `mizige-dark.svg` | 20x20mm |
| 英语四线三格 | `english-4line-light.svg` / `english-4line-dark.svg` | 210x20mm (纵向平铺) |
| 坐标纸 | `coordinate-light.svg` / `coordinate-dark.svg` | 10x10mm |
| 等距点阵 | `isometric-dots-light.svg` / `isometric-dots-dark.svg` | 5x8.66mm |
| 周计划表 | `weekly-planner-light.svg` / `weekly-planner-dark.svg` | 210x297mm (A4 整页,不平铺) |

## 用法

- **可平铺类**（横线、方格、点阵、田字格、米字格、坐标纸、等距点阵、五线谱、四线三格）：作为一个平铺单元，横向/纵向按单元尺寸重复。
  - 横线、方格、点阵、田字格、米字格、坐标纸、等距点阵：双向平铺。
  - 五线谱（210×24 mm）、英语四线三格（210×20 mm）：单元已是整行宽度，仅**纵向**平铺；页面宽度不是 210 mm 时，引擎把单元横向拉伸或裁切即可（线条为水平线，拉伸无失真）。
  - 横线的线画在单元**底边**，方格线画在单元**右、下边**，平铺后首行顶部无线，适合页边留白；引擎若需要顶部线可整体偏移半个线宽。
- **整页类**（康奈尔、周计划表）：A4 210×297 mm 整页，不平铺；其他纸张尺寸由引擎按比例缩放或仅取视口范围。康奈尔：顶部 25 mm 标题区，左栏 55 mm（x=10–65），底栏 60 mm（y=237–287），其余为 8 mm 横线。
- **空白**：无内容，仅便于纸张选择器统一处理。
- CSS 平铺示例：

```css
.paper-grid {
  background-image: url("grid-5mm-light.svg");
  background-size: 5mm 5mm;      /* 与单元尺寸一致 */
  background-repeat: repeat;
}
```

- 深色模式：按 `prefers-color-scheme` 或应用主题切换到 `-dark` 文件。

## 原创声明

全部为手写 SVG 路径（由脚本按几何公式生成），原创，CC0。见 `LICENSES.md`。
