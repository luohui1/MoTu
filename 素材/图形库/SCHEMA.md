# 图形库 JSON 格式（motu.shapelib/1）

单文件 `shapes.json`，UTF-8，结构如下。顶层必有 `id`、`name`、`category`、`description`、`source`、`license` 六个字段，与 `导图模板/SCHEMA.md` 对齐；图形的颜色不写进素材（`role` 决定由用户填充色/描边色渲染），尺寸为逻辑像素，PC 基准。

```jsonc
{
  "schema": "motu.shapelib/1",
  "id": "motu-basic-shapes",       // 小写英文连字符
  "name": "墨图基础图形库",
  "category": "图形",
  "description": "…",
  "source": "原创手绘",
  "license": "CC0-1.0",
  "categories": [ { "id": "basic", "name": "基础" } ],
  "shapes": [
    {
      "id": "fc-decision",            // 全局唯一，kebab-case；分类前缀见下
      "name": "判断",                  // 中文名（界面显示）
      "nameEn": "Decision",           // 英文名（搜索/无障碍）
      "category": "flowchart",        // 对应 categories[].id
      "viewBox": [120, 80],           // 图形自身坐标系 [宽, 高]，原点在左上，单位 px
      "defaultSize": [120, 80],       // 插入画布时的默认尺寸 [宽, 高]（px，100% 缩放）
      "paths": [ { "d": "M60 0 L120 40 L60 80 L0 40 Z", "role": "body" } ],
      "anchors": [ { "id": "t", "x": 0.5, "y": 0, "dir": "n" } ]
    }
  ]
}
```

## 字段说明

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | string | 唯一标识。分类前缀：基础无前缀，流程图 `fc-`，UML `uml-`，数学/学习无前缀（名称已区分） |
| `viewBox` | [w, h] | 路径坐标范围 `0..w`、`0..h`。渲染时 SVG `viewBox="0 0 w h"`，按目标尺寸等比或非等比缩放 |
| `defaultSize` | [w, h] | 默认插入尺寸，目前等于 `viewBox` |
| `paths[].d` | string | SVG path 数据（仅使用 M L H V C Q A Z 绝对命令） |
| `paths[].role` | enum | 绘制角色，见下表 |
| `anchors[]` | array | 连线锚点（关系线、连接线的吸附点） |

### `paths[].role`

| role | 渲染方式 |
|---|---|
| `body` | 闭合形体：应用用户的**填充色 + 描边** |
| `line` | 仅描边，不填充（装饰线、符号笔画、开放曲线） |
| `solid` | 用**描边色**填充（实心点、初始状态圆点） |
| `dash` | 虚线描边（如生命线），虚线样式 `6 5`（线宽 2 时） |

同一图形的多个 path 按数组顺序自下而上绘制。描边应使用 `stroke-linejoin="round"`、`stroke-linecap="round"`，建议 `vector-effect="non-scaling-stroke"` 以便缩放时线宽不变。

### `anchors[]`

- `x`、`y`：**归一化**坐标（0–1，相对 `viewBox`），实际位置 = `(x*w, y*h)`；因此缩放图形时锚点自动跟随。
- `dir`：连线离开锚点的法线方向，`n`/`e`/`s`/`w` 表示上/右/下/左，`c` 表示中心（无方向）。连线路由用它决定首段走向。
- `id`：常用 `t`/`r`/`b`/`l`（上/右/下/左）；特殊图形可有别的 id（如坐标轴的 `o` 原点）。
- 每个图形至少有 4 个锚点，缺省位于四条边的中点；三角形、心形、旗帜等非矩形形体已手工调整到形体边缘。

## 约定

- 所有图形原创，路径为手工几何绘制，CC0。
- 不使用 `transform`、`style`、渐变；颜色全部由应用在渲染时决定。
- 数学/学习类中有些图形只有 `line`（如括号、积分号、对勾），无可填充区域，填充色设置对其无效。
