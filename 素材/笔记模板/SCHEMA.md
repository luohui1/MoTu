# 块式笔记模板 JSON 格式（motu.note-template/1）

一个模板 = 一个 `.json` 文件（UTF-8）。`index.json` 汇总所有模板的元数据供选择器使用。

## 顶层结构

与 `导图模板/SCHEMA.md` 对齐：顶层必有 `id`、`name`、`category`、`description`、`source`、`license` 六个字段（`id` 为小写英文连字符，与文件名一致）。颜色不出现在模板中（块的外观由主题/引擎决定）；尺寸（`ink`/`canvas` 的 `height`）为逻辑像素，PC 基准。

```jsonc
{
  "schema": "motu.note-template/1",
  "id": "cornell",                 // 唯一，kebab-case，同文件名
  "name": "康奈尔笔记",              // 显示名
  "category": "学习方法",            // 分类（选择器分组）
  "description": "…",              // 一句话说明
  "tags": ["课堂", "总结"],
  "paper": "cornell",              // 默认纸张，对应 素材/纸张/<paper>-light|dark.svg
  "icon": "columns-2",             // Lucide 图标名，对应 素材/图标/svg/<icon>.svg
  "title": "{{title}}",            // 新建笔记的默认标题，可含占位符
  "source": "原创整理",             // 内容来源（与导图模板同名字段）
  "license": "CC0-1.0",            // SPDX 标识
  "blocks": [ /* 块数组，见下 */ ]
}
```

## 块（blocks[]）

每个块都是对象，必有 `type`。可选通用字段：`placeholder`（块为空时的灰色引导文字，输入后消失，不写入正文）、`removable`（true 表示用户可一键删除，如「怎么用」说明）。

| type | 字段 | 说明 |
|---|---|---|
| `heading` | `level` 1–3, `text` | 标题 |
| `paragraph` | `text` | 段落；支持行内 Markdown 子集：`**粗**`、`*斜*`、`==高亮==`、`` `码` ``、`$行内公式$` |
| `list` | `style`: `bullet`/`ordered`, `items`: `[{text, children?:[item]}]` | 有序/无序列表，可嵌套 |
| `todo` | `items`: `[{text, checked}]` | 待办 |
| `quote` | `text`, `cite?` | 引用/摘录；`cite` 为出处 |
| `table` | `header`: string[], `rows`: string[][], `colWidths?`: number[]（占比，和为 1） | 表格；单元格文本，可含占位符 |
| `math` | `latex`, `display`: true | 公式块，LaTeX（KaTeX 子集） |
| `ink` | `height`（px）, `hint` | 手写区：嵌入一块手写画布，`hint` 为灰色提示，不写入内容 |
| `canvas` | `height`（px）, `hint`, `shapes?` | 嵌入式画布（图形/连线），`shapes` 可预置图形库中的图形：`[{shape, x, y, w, h, text}]` |
| `callout` | `kind`: `info`/`tip`/`warning`/`question`/`example`/`key`, `title`, `text`, `children?`: block[] | 标注块，可嵌套其他块 |

## 占位符语法

双花括号 `{{…}}`，在**创建笔记时**一次性展开（之后成为普通文本）。可用于 `title`、`text`、表格单元格。

| 占位符 | 展开为 |
|---|---|
| `{{date}}` | 创建日期，`YYYY-MM-DD` |
| `{{date+7d}}` / `{{date-1d}}` | 偏移日期（支持 d/w/m） |
| `{{date:格式}}` / `{{time:格式}}` | 自定义格式（Moment 风格：`YYYY年M月D日`、`HH:mm`），与 Obsidian 核心模板插件变量兼容 |
| `{{time}}` | 当前时间 `HH:mm` |
| `{{weekday}}` | 星期几，如「周一」 |
| `{{week}}` | 年度周次，如「2026 年第 45 周」 |
| `{{title}}` | 用户在新建对话框里输入的标题；为空时为「未命名笔记」 |
| `{{ask:标签\|默认值}}` | 创建时弹出输入框，标签为 `标签`，默认值为 `默认值`；多个 `ask` 合并为一个表单 |
| `{{cursor}}` | 创建后光标落点（只用第一个） |

规则：
- 未知占位符原样保留，不报错。
- 转义：需要字面 `{{` 时写 `\{{`。
- `placeholder` 字段**不展开**占位符。

## 约定

- 空 `text` 的 `paragraph`/`list`/`todo`/`quote` 表示「留给用户填」，通常配 `placeholder` 给出示例。
- 表格首行 `header` 单独存放；若要空白可编辑行，用 `""` 填充。
- `ink` / `canvas` 的内容在模板里为空，仅保留尺寸与提示。
- 所有模板原创，CC0-1.0。

## 最小示例

```json
{
  "schema": "motu.note-template/1",
  "id": "demo", "name": "示例", "category": "示例", "description": "", "tags": [],
  "paper": "blank", "icon": "file", "title": "{{date}} 随记",
  "blocks": [
    { "type": "heading", "level": 1, "text": "{{ask:主题|}}" },
    { "type": "callout", "kind": "tip", "title": "怎么用", "text": "…", "removable": true },
    { "type": "paragraph", "text": "", "placeholder": "在这里写……" }
  ]
}
```
