# 纸张素材格式

- 文件名：`<名称>-light.svg` / `<名称>-dark.svg`，名称为小写英文连字符（如 `grid-5mm`），每种纸张必须成对出现。
- 每个 SVG 有 `viewBox`（毫米坐标），`width`/`height` 带 `mm` 单位；背景透明，只含线条；小于 10 KB。
- 可平铺的纸张，其单元尺寸即 `viewBox` 尺寸（见 `README.md` 清单表）；整页纸张（`cornell`、`weekly-planner`）为 A4 210×297 mm，不平铺。
- 颜色为 SVG 中允许出现十六进制的例外，对应 token 见 `README.md`「颜色与设计规范 token 的对应」。
- 笔记模板通过 `paper` 字段引用名称（不含 `-light/-dark` 后缀），引擎按当前外观选择变体。
