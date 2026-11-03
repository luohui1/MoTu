# 公式符号面板（symbols.json）

公式编辑面板（文档/04 3.2）下方的符号面板数据，两端外壳共用。

```json
{
  "version": 1,
  "groups": [
    {
      "id": "calculus",          // 分组 id（英文，稳定）
      "name": "高数",            // 面板上的分组标签
      "items": [
        {
          "label": "定积分",      // 按钮下方 / 无障碍的中文名
          "glyph": "∫ₐᵇ",        // 按钮上显示的字符（Unicode 近似，不需要渲染）
          "latex": "\\int_{a}^{b} f(x) \\, \\mathrm{d}x"   // 点一下插入到光标处的 LaTeX
        }
      ]
    }
  ]
}
```

- `latex` 按 MathJax 3 默认 TeX 包（含 ams）能渲染为准；模板里的 `a`、`x`、`f(x)` 等是可改的占位。
- 分组顺序即面板 Tabs 顺序；`常用` 放第一个。
