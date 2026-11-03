# 图标

共 174 个 Lucide 图标（ISC），原样保存为单文件，`index.json` 提供「名称 → 中文名 → 用途 → 文件」索引。

## 使用注意

- 原图为 24×24 网格、`stroke="currentColor"`、`stroke-width="2"`。**设计规范要求 1.5 px 描边**：运行时给 `<svg>` 设 `stroke-width="1.5"`（CSS：`svg { stroke-width: 1.5 }`）即可覆盖，颜色用 `currentColor` 跟随文本色。
- 图标名以 Lucide 当前版本为准（2026-11 抓取；部分旧名已改名，如 `trash-2`→`trash`，`alert-triangle`→`triangle-alert`，索引里使用的是新名）。
- 数量比计划的约 120 个多，是为了覆盖编辑器格式工具栏、布局切换、同步状态等需要；开发可按需裁剪。
- 工具类图标（带颜色指示条的笔等）见 `自绘清单.md`，需要自绘，不在 `svg/` 内。
- **`index.json` 是两端外壳的唯一图标清单**，结构为数组：`{ "id", "file", "usage", "source", "license" }`；`id` 为 Lucide 名（自绘为小写英文连字符），`file` 为相对本目录的路径（Lucide 在 `svg/`，自绘在 `custom/`），`source` 为 `lucide` 或 `custom`，`usage` 为「中文名：用途」。
- 废弃的旧说明：`{"source", "icons":[{"name","label","usage","file"}]}`。

许可证见 `LICENSES.md`。

## 自绘图标（`custom/`）

已绘制 4 个：`pen-color`、`highlighter-color`、`eraser-stroke`、`lasso-dashed`，规格同 Lucide（24×24、描边 1.5、`currentColor`）。带颜色指示条的图标里，色条元素带 `data-role="color-bar"`，默认 `fill="currentColor"`，外壳在运行时把它的填充改成当前笔色（Windows 转 XAML 时把该 Path 单独绑定画刷；鸿蒙用 `fill` 属性覆盖）。其余待绘图标见 `自绘清单.md`。
