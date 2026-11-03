# 导图主题 JSON 格式

一个主题 = 一个 `.json` 文件,内含 `light` 与 `dark` 两个变体。引擎根据系统/应用外观选择变体。主题只管外观,不含结构与内容。

```jsonc
{
  "id": "default-fresh",
  "name": "默认清新",
  "description": "…",
  "font": { "family": ["HarmonyOS Sans SC", "..."], "mono": ["JetBrains Mono"], "scale": 1.0 },
  "roughness": 1.2,                  // 可选:手绘抖动强度,缺省 0
  "variants": { "light": { /* Variant */ }, "dark": { /* Variant */ } },
  "source": "…", "license": "CC0-1.0"
}
```

## Variant

| 字段 | 说明 |
|---|---|
| `canvas` | `background` 画布底色;`pattern`:`none`/`dot`/`grid`/`paper`;`patternColor`;`patternGap`(px) |
| `root` | 根节点样式(NodeStyle) |
| `level1` `level2` `level3` | 一/二/三级节点样式(NodeStyle);四级及更深沿用 `level3` |
| `edge` | 连线:`style`:`curve`(三次贝塞尔)/`straight`/`elbow`(折线);`width`:`rootToLevel1`、`level1`、`deeper`;`color`:`"branch"`(取分支色)或十六进制;`opacity` |
| `branchColors` | 分支配色,键为 8 个语义色名 `rose amber lemon mint teal sky violet pink`;一级分支按此顺序循环分配(用户在模板里指定 `color` 时覆盖) |
| `branchSoftColors` | 各语义色对应的柔和底色,键同上 |
| `relation` | 关系线:`color`、`width`、`dash`(虚线数组)、`arrow`(`none`/`end`/`both`)、`labelFill`、`labelText`、`labelRadius` |
| `summary` | 概要(括住一组兄弟节点):`shape`:`brace`/`bracket`;`stroke`、`width`、`labelFill`、`labelText`、`labelRadius` |
| `selection` | 选中态:`stroke`、`strokeWidth`、`glow`(rgba 外发光) |
| `text` | 文本三级色:`primary`/`secondary`/`tertiary` |

### NodeStyle

| 字段 | 说明 |
|---|---|
| `fill` | 填充色;`"transparent"` 无填充;`"branch"` 取所属分支色;`"branchSoft"` 取分支柔和色 |
| `text` | 文字色 |
| `stroke` | 描边色;`"branch"` 取分支色;`null` 无描边 |
| `strokeWidth` | 描边粗细(px) |
| `radius` | 圆角(px) |
| `fontSize` / `fontWeight` | 字号(px,PC 基准)/ 字重 |
| `accentBar` | 左侧分支色条宽度(px),0 为无 |
| `paddingX` / `paddingY` | 内边距(px) |
| `minHeight` | 最小高度(px) |

## 约定

- 颜色一律十六进制或 `rgba()`;尺寸单位为逻辑像素,字号随设计规范「PC 基准」,平板由引擎按 `font.scale` 与平台系数放大。
- `font.family` 是回退序列,引擎取第一个可用字体。
- 与 `文档/02-设计规范.md` 2.1 节一致的 token 在 `default-fresh` 中原样使用;设计规范未定义的深色分支色为派生值,已在脚本注释和 LICENSES 中标注待设计确认。
- 不得引用第三方素材;字体仅以名称引用,不随素材分发。
