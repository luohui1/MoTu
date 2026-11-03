# MathJax（公式渲染，文档/04 3.1）

| 项 | 值 |
|---|---|
| 来源 | npm 官方仓库 `mathjax@3.2.2`（https://registry.npmjs.org/mathjax/-/mathjax-3.2.2.tgz） |
| 文件 | `tex-svg.js` = 包内 `es5/tex-svg.js`，未改动 |
| SHA-256 | `D4295DC33744836935C1399FEECE5159577B34C5C8FFB9F1C6324CD82E03A882` |
| 许可 | Apache-2.0（见同目录 `LICENSE`） |
| 下载 | 2026-11-03，经用户同意 |

`render.html` 是墨图自己的页面：应用里常驻一个看不见的 `Web` 组件加载它，
`renderTex(id, tex, display, color, scale)` 用 MathJax 出 SVG，画到 canvas 上转成 PNG，
经 JavaScriptProxy `motuFormula.done(id, json)` 交回 ArkTS（`engine/FormulaService.ets`）。
MathJax 是代码库（Apache-2.0），所以放在工程 rawfile 里，不进只收视觉 / 数据素材的 `素材/`。
